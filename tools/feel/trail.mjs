// The finished trail seen close from beside it, not from the riding camera: carve, skid, stop, turn. It must be one soft valley: no ribs, steps or scratches.
// node tools/feel/trail.mjs <prefix> <port> <page> carve,skid,stop,spin,slide,half [x z heading hour]   (deep snow by default; the run: -4231 331 350 15.5)
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [, , pre = 'tr', port = '5199', page = 'index.html', cases = 'carve,skid,stop,spin', X = '2440', Z = '40', H = '200', hour = '14.6'] = process.argv, D = 'shots/trail/', files = [];
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1300,800'], defaultViewport: { width: 1300, height: 800, deviceScaleFactor: 2 } });
try { const p = await b.newPage(); p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 600)); if (/SyntaxError/.test(String(e))) { b.close(); process.exit(1); } }); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 6000)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${page}?test&scale=1&hour=${hour}`); await p.waitForFunction('window.game?.ready', { timeout: 70000 });
  await p.exposeFunction('keep', (n, d) => { const f = `${D}${pre}_${n}.jpg`; files.push(f); writeFileSync(f, Buffer.from(d, 'base64')); });
  for (const c of cases.split(',')) console.log(c, await p.evaluate(async (cs, X, Z, H) => { const g = game, P = g.play, r = P.rider, T = P.tracks; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none'; 
    const raf = () => new Promise(requestAnimationFrame), shot = async name => { const c = new OffscreenCanvas(1000, 615), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1000, 615); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(t)); };
    const how = { carve: t => ({ steer: Math.sin(t * 2.6), tuck: 1 }), skid: t => ({ steer: t < .6 ? 0 : -.9, brake: t < .6 ? 0 : .5 }), stop: t => ({ brake: t > .7 ? 1 : 0 }), spin: t => ({ steer: t > .5 ? 1 : 0 }), slide: t => ({ tuck: 1, slide: t > .6 ? 1 : 0 }), half: t => ({ tuck: 1, slide: t > .6 ? -.5 : 0 }) }, v0 = { carve: 9, skid: 9, stop: 9, spin: 3, slide: 11, half: 11 };
    T.ox = T.oz = T.fx = T.fz = null; T.jobs.length = 0; { const n = globalThis.newSnow; if (n?.trail?.clear) { n.trail.clear(); n.relaid(); } } P.start(X, Z, H * Math.PI / 180, v0[cs]); if (P.first) P.toggleView(); const way = [];
    for (let i = 0; i < 150; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0 }, how[cs](i / 60)); if (P.falling) return 'fell'; g.sim(1 / 60); way.push([P.at.x, P.at.z]); await raf(); g.frame(); }
    const q = way.at(-1), m = [...way].reverse().find(a => Math.hypot(a[0] - q[0], a[1] - q[1]) > (cs === 'carve' ? 7 : 2.6)) ?? way[0], G = g.ground, dx = q[0] - m[0], dz = q[1] - m[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    const look = async (n, ex, ez, up, tx, tz) => { g.cam.position.set(ex, G.height(ex, ez) + up, ez); g.cam.up.set(0, 1, 0); g.cam.lookAt(tx, G.height(tx, tz), tz); g.cam.updateMatrixWorld(); for (let i = 0; i < 20; i++) { await raf(); g.frame(); } await shot(`${cs}_${n}`); };
    await look('near', m[0] - uz * 1.1, m[1] + ux * 1.1, 1.7, m[0] + ux * .8, m[1] + uz * .8); await look('board', q[0] - ux * 1.6 - uz * 1.3, q[1] - uz * 1.6 + ux * 1.3, 1.6, q[0], q[1]);
    return `${(r.vel.length() * 3.6).toFixed(0)} km/h, sunk ${(r.sink * 100).toFixed(0)} cm, firm ${G.surface(r.pos.x, r.pos.z, 0).toFixed(2)}`; }, c, +X, +Z, +H));
} finally { await b.close(); }
const w = cases.split(',').length * 2 > 4 ? 4 : cases.split(',').length * 2;
execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', `xstack=inputs=${files.length}:layout=${files.map((_, i) => `${i % w ? Array(i % w).fill('w0').join('+') : 0}_${i >= w ? Array(i / w | 0).fill('h0').join('+') : 0}`).join('|')},scale=2000:-1`, '-q:v', '3', D + pre + '.jpg']);
process.exit(0);
