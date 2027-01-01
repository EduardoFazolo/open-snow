// What he leaves in the snow, by kind of ground and by craft: he rides, and the finished track is seen from straight above, along it, and beside what he stands on.
// node tools/feel/tracks.mjs <port> <prefix> name=x:z:heading:hour:m/s:ride[:seconds],... ['&query']   '&day=clear': with the ice and the wet snow of such a day. ride: long short carve stop plough skate glide pivot skid straight
// WEAR=skis | board. SEE=top,along,by,behind,eyes,close (which pictures; close: the last metre and a half from above). PAGE=<path>: another page than index.html. TRY='js': run before each ride, to leave one thing out (snow: globalThis.newSnow); AFTER='js': the same when he has ridden, before the pictures. Pictures: shots/tracks/<prefix>_<name>.jpg, one strip for each ride.
import puppeteer from '../chrome.mjs';
import { NAMES } from '../../src/surface/kinds.js';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5199', pre = 'a', rides = '', query = ''] = process.argv, D = 'shots/tracks/', see = (process.env.SEE ?? 'top,along,by').split(',');
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1000,1000'], defaultViewport: { width: 1000, height: 1000, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('response', a => a.status() >= 500 && (console.log('the page does not load', a.url()), b.close(), process.exit(1))); p.on('console', m => (m.type() === 'error' || /WebGPU|validation/i.test(m.text())) && !/404/.test(m.text()) && console.log('>', m.text().slice(0, 1500)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${D}${pre}_${n}.jpg`, Buffer.from(d, 'base64')));
  const list = rides.split(',').map(s => { const [name, rest] = s.split('='), [x, z, h, hour, v, how, s1 = 3] = rest.split(':'); return { name, x: +x, z: +z, h: +h, hour: +hour, v: +v, how, s: +s1 }; }).sort((a, c) => a.hour - c.hour); let hour;
  for (const c of list) {
    if (hour !== c.hour) { hour = c.hour; await p.goto(`http://localhost:${port}/${process.env.PAGE ?? 'index.html'}?test&scale=1&hour=${hour}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 }); }
    console.log(c.name, await p.evaluate(async (c, see, wear, day, names, look, after) => {
      const g = game, P = g.play, r = P.rider, G = g.ground, device = g.renderer.backend.device; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
      const raf = () => new Promise(requestAnimationFrame), sheet = new OffscreenCanvas(1000 * see.length, 1000), x = sheet.getContext('2d'); x.imageSmoothingQuality = 'high';
      const how = { straight: () => ({}), glide: () => ({ tuck: 1 }), carve: t => ({ steer: Math.sin(t * 2.6), tuck: 1 }), long: t => ({ steer: Math.sin(t * 1.5), tuck: 1 }), short: t => ({ steer: Math.sin(t * 5) }), skid: t => ({ steer: t < 0.6 ? 0 : -0.9, brake: t < 0.6 ? 0 : 0.5 }), stop: t => ({ brake: t > 0.7 ? 1 : 0 }), pivot: t => ({ steer: t > 0.7 ? 1 : 0, brake: t > 0.7 ? 0.6 : 0 }), plough: t => ({ brake: t > 0.5 ? 0.8 : 0 }), skate: () => ({ tuck: 1 }) }[c.how];
      P.start(c.x, c.z, (c.h * Math.PI) / 180, 0); if (r.craft?.name !== wear && P.wear) P.wear(wear);
      if (day) { const S = g.snowState, now = { hour: c.hour, x: c.x, z: c.z, day }; S.begin(day); for (let k = 0; k < 700; k++) S.step(0.001, now); g.terrain.ice?.follow(S); } const under = {};
      { const n = globalThis.newSnow; n.trail.clear(); n.relaid();  if (look) new Function('game', 'newSnow', look)(g, n); } P.start(c.x, c.z, (c.h * Math.PI) / 180, c.v); if (P.first) P.toggleView(); const way = [];
      for (let i = 0; i < c.s * 60; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0 }, how(i / 60)); if (P.falling) return 'fell'; g.sim(1 / 60); way.push([P.at.x, P.at.z]); r.under?.shares.forEach((v, k) => (under[k] = (under[k] ?? 0) + v / (c.s * 60))); await raf(); g.frame(); }
      if (after) new Function('game', 'newSnow', after)(g, globalThis.newSnow);
      const q = way.at(-1), back = m => [...way].reverse().find(a => Math.hypot(a[0] - q[0], a[1] - q[1]) > m) ?? way[0], m = back(5), dx = q[0] - m[0], dz = q[1] - m[1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      const at = { top: () => [m[0] - 0.01 * ux, 6, m[1] - 0.01 * uz, m[0], m[1]], along: () => [q[0] - ux * 0.6 - uz * 0.9, 1.7, q[1] - uz * 0.6 + ux * 0.9, m[0] - ux * 1.5, m[1] - uz * 1.5], close: () => [q[0] - ux * 0.91, 2.4, q[1] - uz * 0.91, q[0] - ux * 0.9, q[1] - uz * 0.9], by: () => [q[0] - ux * 1.5 + uz * 1.5, 1.35, q[1] - uz * 1.5 - ux * 1.5, q[0], q[1]] };
      for (const [i, s] of see.entries()) {
        if (at[s]) { const [ex, up, ez, tx, tz] = at[s](); g.cam.position.set(ex, G.height(ex, ez) + up, ez); g.cam.up.set(0, s === 'top' || s === 'close' ? 0 : 1, 0); if (s === 'top' || s === 'close') g.cam.up.set(ux, 0, uz); g.cam.lookAt(tx, G.height(tx, tz), tz); g.cam.updateMatrixWorld(); }
        else { if (P.first !== (s === 'eyes')) P.toggleView(); for (let k = 0; k < 40; k++) g.sim(1e-4); }
        for (let k = 0; k < 20; k++) { await raf(); g.frame(); if (k % 6 === 0) await device.queue.onSubmittedWorkDone(); } device.queue.submit([]); x.drawImage(g.renderer.domElement, 1000 * i, 0, 1000, 1000);
      }
      const u = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(c.name, btoa(t));
      const f = (v, n = 2) => (v === undefined ? '-' : (+v).toFixed(n)); return `${(r.vel.length() * 3.6).toFixed(0)} km/h, ${Object.entries(under).filter(e => e[1] > 0.04).map(([k, v]) => `${names[k]} ${(v * 100).toFixed(0)} %`).join(' ')} | soft ${f(r.under?.soft)} ice ${f(r.under?.ice)}, sink ${f(r.sink * 100, 1)} cm, less ${f((newSnow.less ?? 0) * 100, 1)}${wear === 'skis' ? ' | ' + r.skis.map(k => `edge ${f((k.edge * 180) / Math.PI, 0)} press ${f(k.press)} slip ${f(k.slip)} sunk ${f((k.sunk ?? 0) * 100, 1)}`).join(' | ') : ''}`;
    }, c, see, process.env.WEAR ?? 'board', /day=(\w+)/.exec(query)?.[1], NAMES, process.env.TRY, process.env.AFTER));
  }
} finally { await b.close(); }
process.exit(0);
