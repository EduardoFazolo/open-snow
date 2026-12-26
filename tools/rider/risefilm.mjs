// The falls of getup.mjs as sheets of pictures from the side and from behind, on their own piece of slope.   node tools/rider/risefilm.mjs <port> <prefix> 0,3,9 [side,behind] [pictures between two shown, 9]
// Exactly the bodies that getup.mjs measures. Writes shots/<prefix>_<fall>_<view>.jpg, from just before he gets up until he rides. Needs a running vite.
// Recording takes a second and no graphics: node tools/rider/risefilm.mjs save <file.json> 0,3,9 keeps the falls as they are now, and @<file.json> in place of the numbers draws them later.
// draw in place of the port needs no browser at all (sketch.mjs): poses and timing in seconds, without the moving clothes.
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Figure, THREE } from './headless.mjs';
import { getUp } from './getup.mjs';
const [, , port, prefix, list, views = 'side,behind', every = '9'] = process.argv;
mkdirSync('shots', { recursive: true });
const falls = list[0] === '@' ? JSON.parse(readFileSync(list.slice(1))) : [];
if (list[0] !== '@') for (const i of list.split(',')) {
  const all = [];
  let hill, start = 0, dir;
  const o = await getUp(+i, (fig, dt, t, ground, after) => {
    const f = fig.ragdoll;
    if (f.phase === 'rise' && !dir) ((start = all.length), (dir = new THREE.Vector3(f.up === 'kneel' ? -1 : 1, 0, 0).applyQuaternion(f.q).setY(0).normalize().toArray()));
    if (after > 0.75) return;
    hill = ground;
    all.push({ row: fig.save(new Array(Figure.size).fill(0)), note: `${t.toFixed(2)} s ${f.active ? (f.phase === 'rise' ? (f.got / f.long).toFixed(2) : f.phase) : 'rides'}` });
  });
  const first = Math.max(0, start - 40), kept = all.slice(first), [x0, y0, z0] = all[start].row, n = 220, y = [];
  // the piece of hill under his whole way, however far he slides
  const span = k => { const l = kept.map(o => o.row[k]); return [Math.min(...l), Math.max(...l)]; }, [ax, bx] = span(0), [az, bz] = span(2), step = Math.max(0.08, (Math.max(bx - ax, bz - az) + 9) / n);
  const x = (ax + bx) / 2 - x0 - (n * step) / 2, z = (az + bz) / 2 - z0 - (n * step) / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) y.push(+(hill.height(x0 + x + i * step, z0 + z + j * step) - y0).toFixed(4));
  falls.push({ i: +i, info: o, rows: kept.map(k => { const r = k.row.slice(); r[0] -= x0; r[1] -= y0; r[2] -= z0; return r.map(v => +v.toFixed(5)); }), notes: kept.map(k => k.note), dt: 1 / 60, from: Math.max(0, start - first - 9), dir, ground: { n, step, x, z, y } });
}
if (port === 'save') (writeFileSync(prefix, JSON.stringify(falls)), process.exit(0));
if (port === 'draw') {
  const { sheet } = await import('./sketch.mjs');
  for (const f of falls) for (const view of views.split(',')) (writeFileSync(`shots/${prefix}_${f.i}_${view}.png`, sheet(f, view, +every)), console.log(`shots/${prefix}_${f.i}_${view}.png`, f.info.kind, f.info.kmh, 'km/h'));
  process.exit(0);
}
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal'], defaultViewport: { width: 400, height: 340, deviceScaleFactor: 1.5 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
  await p.goto(`http://localhost:${port}/tools/rider/rise.html`);
  await p.waitForFunction('window.ready', { timeout: 60000 });
  for (const f of falls) for (const view of views.split(',')) {
    const jpg = await p.evaluate((f, view, every) => play(f, view, every), f, view, +every);
    writeFileSync(`shots/${prefix}_${f.i}_${view}.jpg`, Buffer.from(jpg.split(',')[1], 'base64'));
    console.log(`shots/${prefix}_${f.i}_${view}.jpg`, f.info.kind, f.info.kmh, 'km/h');
  }
} finally {
  await b.close();
}
