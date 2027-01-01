// Moments of a ride through his own eyes, sharp, and the same moment drawn several ways (g is the game; what the js returns puts it back):
//   HOUR=13 bash tools/turn.sh node tools/feel/eyes.mjs <port> <prefix> <ride of rides.mjs> 2.3,4.3 ["now=;;bare=newSnow.own=0"] ['&day=clear']
// BACK=1: from behind. EVERY=1: every picture of the ride is drawn, as in the game (else ten a second until just before the moment). INIT="js": once before the ride. WEAR=skis: on skis. BIG=2: twice as sharp, to look at the man himself. Pictures: shots/<prefix>_<name>_<second>.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { RIDES } from './rides.mjs';
const [, , port, pre, name, times, vars = 'now=', query = '&day=clear'] = process.argv, R = RIDES[name], T = times.split(',').map(Number), end = Math.max(...T), BIG = +(process.env.BIG ?? 1);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 800 * BIG, height: 450 * BIG, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|invalid/i.test(m.text()) && console.log(m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${process.env.PAGE ?? ''}?test&scale=${process.env.SCALE ?? 1}&hour=${process.env.HOUR ?? 13}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`shots/${pre}_${n}.jpg`, Buffer.from(d, 'base64')));
  await p.evaluate(async (at, keys, steer, T, vars, back, hour, init, big, every, wear) => {
    const g = game, P = g.play, r = P.rider, c = new OffscreenCanvas(1600 * big, 900 * big), k = c.getContext('2d'); g.ui.show('ride'); if (!back) P.toggleView(); document.getElementById('tip').style.display = 'none'; P.manual = true;
    if (wear) { P.start(at[0], at[1], 0, 0); P.wear(wear); } const [x, z, a, v] = at, nn = g.ground.normal(x, z, r.vel.clone()); P.start(x, z, a === null ? Math.atan2(nn.x, -nn.z) : a * Math.PI / 180, v); g.setHour(hour);
    if (init) new Function('g', init)(g);
    const shoot = async n => { k.drawImage(g.renderer.domElement, 0, 0, 1600 * big, 900 * big); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .95 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(n, btoa(t)); };
    const end = Math.max(...T);
    for (let i = 0; i <= end * 60; i++) { const s = i / 60; Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' });
      keys.forEach(([f, t, inp], n) => { if (s >= f && s < t) { for (const q in inp) if (inp[q] !== undefined) r.input[q] = q === 'jump' ? !!inp[q] : inp[q]; const st = steer[n]; if (st != null) r.input.steer = Array.isArray(st) ? st[i] : st; } });
      g.sim(1 / 60); const near = T.some(t => s <= t && s > t - 0.35), hit = T.find(t => Math.abs(s - t) < 1 / 121); if (!near && i % every) continue;
      await new Promise(requestAnimationFrame); g.frame(); if (hit === undefined) continue;
      for (const [n, js] of vars) { const undo = js ? new Function('g', js)(g) : null; if (js) for (let q = 0; q < 3; q++) { await new Promise(requestAnimationFrame); g.frame(); } await shoot(`${n}_${hit}`); undo?.(); } } 
  }, R.at, R.keys.map(([a, b, k]) => [a, b, { ...k, steer: undefined }]), R.keys.map(([a, , k]) => typeof k.steer === 'function' ? Array.from({ length: Math.ceil(end * 60) + 2 }, (_, i) => k.steer(i / 60 - a)) : k.steer ?? null), T, vars.split(';;').map(v => { const i = v.indexOf('='); return [v.slice(0, i), v.slice(i + 1)]; }), !!process.env.BACK, +(process.env.HOUR ?? 13), process.env.INIT, BIG, +(process.env.EVERY ?? 6), process.env.WEAR);
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(); // a finished run must not go on holding its turn
