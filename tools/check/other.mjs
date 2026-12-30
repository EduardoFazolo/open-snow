// Does the game stand on another mountain than the first one? node tools/mountain/example.mjs, then node tools/check/other.mjs <port> <prefix> [mountain]
// RUN=<name>: down that run instead of from the top. SECONDS=90: longer than 45.
// Real mouse and keys: title, map, a ride from the top to the valley, pause. Says what the page asked for that belongs to another mountain, and every error; pictures of all of it in shots/.
import { mkdirSync, readFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port = 5216, pre = 'other', id = 'example'] = process.argv, bad = [], foreign = new Set(),
  first = JSON.parse(readFileSync(new URL('../../mountains/index.json', import.meta.url)))[0], theirs = [`/mountains/${first}/`, JSON.parse(readFileSync(new URL(`../../mountains/${first}/mountain.json`, import.meta.url))).maps.at]; // prettier-ignore
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--mute-audio', '--window-size=1512,900', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: +(process.env.DPR ?? 1) } }); // prettier-ignore
try {
  const p = await b.newPage(), wait = ms => new Promise(r => setTimeout(r, ms)), shot = n => p.screenshot({ path: `shots/${pre}_${n}.png` }),
    calm = () => p.waitForFunction('!game.ui.sight.flying', { timeout: 20000 }).catch(() => bad.push('a flight never ends')),
    now = () => p.evaluate(() => { const { pos, vel } = game.play.rider; return { mode: game.ui.mode, x: Math.round(pos.x), z: Math.round(pos.z), high: Math.round(pos.y), kmh: Math.round(vel.length() * 3.6) }; }); // prettier-ignore
  p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 700)));
  p.on('console', m => (m.type() === 'error' || (m.type() === 'warn' && process.env.WARN)) && bad.push(m.text().slice(0, 500)));
  p.on('request', r => theirs.some(t => new URL(r.url()).pathname.startsWith(t)) && foreign.add(new URL(r.url()).pathname));
  const begun = Date.now();
  await p.goto(`http://localhost:${port}/?mountain=${id}&hour=${process.env.HOUR ?? 11.5}`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  console.log(`ready after ${((Date.now() - begun) / 1000).toFixed(1)} s`);
  await wait(1500), await shot('title');
  await p.keyboard.press('m'), await wait(500), await calm(), await wait(1200), await shot('map');
  await p.keyboard.press('Escape'), await wait(500), await calm();
  if ((await now()).mode === 'title') await p.click('#go');
  await p.waitForFunction("game.ui.mode === 'ride' && !game.ui.sight.on", { timeout: 20000 }).catch(() => bad.push('he never gets to ride'));
  const top = await now(), run = process.env.RUN;
  if (run) await p.evaluate(name => { // down one run of that name, its longest piece
    const long = q => q.reduce((a, c, k) => a + (k && Math.hypot(c[0] - q[k - 1][0], c[1] - q[k - 1][1])), 0), of = game.resort.data.pistes.filter(r => r.name === name).map(r => r.pts).sort((a, c) => long(c) - long(a))[0];
    if (!of) throw new Error(`no run called ${name}`);
    const g = game.ground, q = g.height(...of[0]) < g.height(...of.at(-1)) ? of.toReversed() : of, k = Math.min(3, q.length - 1);
    game.play.start(...q[0], Math.atan2(q[k][0] - q[0][0], q[0][1] - q[k][1]), 4);
  }, run), await wait(300), Object.assign(top, await now()); // prettier-ignore
  await p.keyboard.down('w');
  for (let i = 0, was = 'd'; i < +(process.env.SECONDS ?? 45); i++) {
    // He steers for the middle of the run as a player would: towards a point of it 40 m ahead.
    const key = await p.evaluate(name => {
      const { rider } = game.play, pistes = game.resort.data.pistes.filter(r => !name || r.name === name), { x, z } = rider.pos, at = pistes.flatMap(r => r.pts.map((q, k) => [Math.hypot(q[0] - x, q[1] - z), r.pts[Math.min(k + 3, r.pts.length - 1)]])).sort((a, c) => a[0] - c[0])[0][1],
        want = Math.atan2(at[0] - x, -(at[1] - z)), way = Math.atan2(rider.vel.x, -rider.vel.z), off = Math.atan2(Math.sin(want - way), Math.cos(want - way));
      return Math.abs(off) < 0.12 ? '' : off > 0 ? 'd' : 'a';
    }, run); // prettier-ignore
    if (key) await p.keyboard.down((was = key));
    await wait(key ? 350 : 100);
    if (key) await p.keyboard.up(was);
    await wait(key ? 650 : 900);
    if ([3, 8, 14, 22, 32, 44, 60, 80, 100, 120].includes(i)) console.log(JSON.stringify(await now())), await shot(`ride${i}`);
  }
  await p.keyboard.up('w');
  const end = await now();
  if (!p.url().includes(`mountain=${id}&at=`)) bad.push(`the address of this place forgets the mountain: ${p.url()}`);
  if (top.high - end.high < 60) bad.push(`he only came down ${top.high - end.high} m`);
  await p.keyboard.press('Escape'), await wait(1200), await shot('pause');
  if ((await now()).mode !== 'pause') bad.push(`Escape while riding: ${(await now()).mode}`);
} finally {
  await b.close();
}
if (foreign.size) bad.push(`asked for files of ${first}: ${[...foreign].join(', ')}`);
console.log(bad.length ? bad.join('\n') : `${id} ok, nothing of ${first} asked for`);
process.exit(bad.length ? 1 : 0);
