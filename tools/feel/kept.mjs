// Is his trail still there after the game was closed and opened again, and what do new snow and the groomers do to it? He turns and stops, the page is closed, another one opened: the same picture. Then it snows a little, then the machines go out (20:30).
// node tools/feel/kept.mjs <port> <prefix> [x z heading hour]   Pictures: shots/again/<prefix>_0before|1cut|2opened|3snow|4groomed.jpg. Fails when the trail does not come back, or when the groomers leave it on a run.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5199', pre = 'kept', X = '-4132', Z = '232', H = '335', hour = '15.5'] = process.argv, D = 'shots/again/';
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1300,800'], defaultViewport: { width: 1300, height: 800, deviceScaleFactor: 2 } });
const open = async () => {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/index.html?test&trail=1&scale=1&hour=${hour}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${D}${pre}_${n}.jpg`, Buffer.from(d, 'base64')));
  await p.evaluate(() => {
    const g = game, P = g.play, r = P.rider, G = g.ground, device = g.renderer.backend.device; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none'; const clock = newSnow.terrain.snowDay.clock; clock.rate = 0;
    globalThis.raf = () => new Promise(requestAnimationFrame);
    globalThis.see = async (name, [mx, mz, ux, uz, sx, sz], h) => { // he stands beside it, the eye looks down on it
      P.start(sx, sz, h, 0); if (P.first) P.toggleView(); r.vel.set(0, 0, 0); Object.assign(r.input, { steer: 0, tuck: 0, brake: 1 }); for (let i = 0; i < 6; i++) { g.sim(1 / 600); await raf(); g.frame(); }
      const ex = mx + uz * 2.4, ez = mz - ux * 2.4; g.cam.position.set(ex, G.height(ex, ez) + 2.6, ez); g.cam.up.set(0, 1, 0); g.cam.lookAt(mx - ux * 0.8, G.height(mx, mz), mz - uz * 0.8); g.cam.updateMatrixWorld(); g.terrain.light(g.sky, g.renderer, true);
      for (let i = 0; i < 40; i++) { await raf(); g.frame(); if (i % 6 === 0) await device.queue.onSubmittedWorkDone(); } device.queue.submit([]);
      const c = new OffscreenCanvas(1300, 800), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1300, 800); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(t));
      const { trail, wind } = newSnow; return { knots: trail.count, here: trail.touching(mx - 1, mz - 1, mx + 1, mz + 1, wind.due).length };
    };
  });
  return p;
};
let bad = 0; const say = (what, ok, is) => { console.log(ok ? 'ok ' : 'BAD', what, JSON.stringify(is)); if (!ok) bad++; };
try {
  let p = await open();
  const [spot, h] = await p.evaluate(async (X, Z, H) => {
    const g = game, P = g.play, r = P.rider; newSnow.trail.clear(); P.start(X, Z, H, 9); if (P.first) P.toggleView(); const way = [];
    for (let i = 0; i < 220; i++) { const t = i / 60; Object.assign(r.input, { steer: t < 2.4 ? Math.sin(t * 2.6) : 0, tuck: t < 2.4 ? 1 : 0, brake: t > 2.4 ? 1 : 0, jump: false, pitch: 0, grab: '', slide: 0 }); g.sim(1 / 60); way.push([P.at.x, P.at.z]); await raf(); g.frame(); }
    const q = way.at(-1), m = [...way].reverse().find(a => Math.hypot(a[0] - q[0], a[1] - q[1]) > 2.5) ?? way[0], l = Math.hypot(q[0] - m[0], q[1] - m[1]), ux = (q[0] - m[0]) / l, uz = (q[1] - m[1]) / l; return [[...m, ux, uz, q[0] - uz * 3.5, q[1] + ux * 3.5], H];
  }, +X, +Z, (+H * Math.PI) / 180);
  const see = name => p.evaluate((n, s, h) => see(n, s, h), name, spot, h), cut = await see('1cut'); say('as he cut it', cut.here > 0, cut);
  await p.evaluate(async () => { newSnow.trail.lift(); await newSnow.shelf.save(); newSnow.trail.clear(); newSnow.relaid(); }); await see('0before'); await p.goto('about:blank'); await p.close();
  p = await open(); const again = await see('2opened'); say('the game closed and opened again', again.here >= cut.here - 1 && Math.abs(again.knots - cut.knots) < 2, again);
  await p.evaluate(async () => { for (let i = 0; i < 90; i++) { newSnow.wind.due += 0.004; game.sim(1 / 600); await raf(); game.frame(); } }); say('a little new snow', true, await see('3snow'));
  await p.evaluate(async () => { const c = newSnow.terrain.snowDay.clock, was = c.hour; c.hour = 20.4; for (let i = 0; i < 4; i++) { game.sim(1 / 600); await raf(); game.frame(); } c.hour = 20.6; for (let i = 0; i < 4; i++) { game.sim(1 / 600); await raf(); game.frame(); } c.hour = was; });
  say('after the groomers', (await see('4groomed')).here === 0 || !(await p.evaluate(([x, z]) => newSnow.trail.groomed(x, z) > 0.5, spot)), await p.evaluate(([x, z]) => ({ groomed: newSnow.trail.groomed(x, z), wiped: newSnow.trail.wiped }), spot));
} finally { await b.close(); }
console.log(bad ? `${bad} faults` : 'his trail stays'); process.exit(bad ? 1 : 0);
