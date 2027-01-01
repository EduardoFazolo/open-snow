// Does his trail come back as it was cut? He rides, a picture is taken of his trail, he is set down a kilometre away and then beside his trail again: the maps lay all of it anew from its cause (src/wobble/trail.js), and the same picture is taken.
// node tools/feel/again.mjs <port> <prefix> carve,stop,skid,slide,pivot [x z heading hour] ['&query']   ONCE=1: only how it was cut, from close by. PAGE=<path>: another page than index.html. WEAR=skis: on skis, with plough, skate, pole, short and long turns too. Pictures: shots/again/<prefix>_<ride>_<near|wide|high>_<was|now>.jpg, and how far the two differ.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5199', pre = 'again', cases = 'carve,stop', X = '2440', Z = '40', H = '200', hour = '14.6', query = ''] = process.argv, D = 'shots/again/';
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1300,800'], defaultViewport: { width: 1300, height: 800, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => (m.type() === 'error' || /WebGPU|validation/i.test(m.text())) && !/404/.test(m.text()) && console.log('>', m.text().slice(0, 500)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/${process.env.PAGE ?? 'index.html'}?test&scale=1&hour=${hour}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${D}${pre}_${n}.jpg`, Buffer.from(d, 'base64')));
  const t0 = Date.now();
  for (const c of cases.split(',')) console.log(c, await p.evaluate(async (cs, X, Z, H, once, wear) => {
    const g = game, P = g.play, r = P.rider, G = g.ground, device = g.renderer.backend.device; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
    const raf = () => new Promise(requestAnimationFrame), pixels = {}, shot = async name => {
      const c = new OffscreenCanvas(1300, 800), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1300, 800); pixels[name] = x.getImageData(0, 0, 1300, 800).data; if (!pixels[name].some((v, i) => i % 4 === 1 && v > 20)) throw new Error('an empty picture: nothing was compared');
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(t));
    };
    const how = { carve: t => ({ steer: Math.sin(t * 2.6), tuck: 1 }), glide: () => ({ tuck: 1 }), skid: t => ({ steer: t < 0.6 ? 0 : -0.9, brake: t < 0.6 ? 0 : 0.5 }), stop: t => ({ brake: t > 0.7 ? 1 : 0 }), slide: t => ({ tuck: 1, slide: t > 0.6 ? 1 : 0 }), pivot: t => ({ steer: t > 0.7 ? 1 : 0, brake: t > 0.7 ? 0.6 : 0 }), long: t => ({ steer: Math.sin(t * 1.5), tuck: 1 }), short: t => ({ steer: Math.sin(t * 5) }), plough: t => ({ brake: t > 0.5 ? 0.8 : 0 }), skate: () => ({ tuck: 1 }) }, v0 = { pivot: 8, carve: 9, glide: 12, skid: 9, stop: 9, slide: 11, long: 13, short: 8, plough: 4.4, skate: 2 };
    if (wear) { P.start(X, Z, (H * Math.PI) / 180, 0); P.wear(wear); }
    { const n = globalThis.newSnow; if (n?.trail?.clear) { n.trail.clear(); n.relaid(); } } P.start(X, Z, (H * Math.PI) / 180, v0[cs]); if (P.first) P.toggleView(); const way = [];
    for (let i = 0; i < 180; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0 }, how[cs](i / 60)); if (P.falling) return 'fell'; g.sim(1 / 60); way.push([P.at.x, P.at.z]); await raf(); g.frame(); }
    const q = way.at(-1), back = m => [...way].reverse().find(a => Math.hypot(a[0] - q[0], a[1] - q[1]) > m) ?? way[0], m = back(3.5), dx = q[0] - m[0], dz = q[1] - m[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, side = [q[0] - uz * 3.5, q[1] + ux * 3.5];
    const look = async (n, ex, ez, up, tx, tz) => { g.cam.position.set(ex, G.height(ex, ez) + up, ez); g.cam.up.set(0, 1, 0); g.cam.lookAt(tx, G.height(tx, tz), tz); g.cam.updateMatrixWorld(); for (let i = 0; i < 24; i++) { await raf(); g.frame(); if (i % 6 === 0) await device.queue.onSubmittedWorkDone(); } await raf(); g.frame(); device.queue.submit([]); await shot(n); };
    const clock = globalThis.newSnow.terrain.snowDay.clock, hour = clock?.hour; if (clock) clock.rate = 0;
    const set = async when => { if (clock) clock.hour = hour;
      const f = back(22); await look(`${cs}_near_${when}`, m[0] + uz * 1.6, m[1] - ux * 1.6, 1.7, m[0] - ux * 0.6, m[1] - uz * 0.6);
      await look(`${cs}_wide_${when}`, q[0] + ux * 4 + uz * 3, q[1] + uz * 4 - ux * 3, 4.5, f[0] * 0.5 + m[0] * 0.5, f[1] * 0.5 + m[1] * 0.5); await look(`${cs}_high_${when}`, q[0] + uz * 14, q[1] - ux * 14, 22, f[0] * 0.6 + q[0] * 0.4, f[1] * 0.6 + q[1] * 0.4);
    };
    const put = async (x, z) => { P.start(x, z, (H * Math.PI) / 180, 0); r.vel.set(0, 0, 0); r.input.steer = r.input.tuck = 0; r.input.brake = 1; for (let i = 0; i < 6; i++) { g.sim(1 / 600); await raf(); g.frame(); } };
    await put(...side); if (once) { await look(`${cs}_near_was`, m[0] + uz * 1.6, m[1] - ux * 1.6, 1.7, m[0] - ux * 0.6, m[1] - uz * 0.6); return `${(r.sink * 100).toFixed(0)} cm deep`; } await set('was');
    await put(q[0] + 900, q[1] + 300); await put(...side); await set('now');
    const far = n => { const a = pixels[`${cs}_${n}_was`], b = pixels[`${cs}_${n}_now`]; let sum = 0, much = 0; const all = p => { let v = 0; for (let i = 1; i < p.length; i += 4) v += p[i]; return v; }, k = all(a) / all(b); /* the eye has grown used to the light: that is no difference of the snow */ for (let i = 0; i < a.length; i += 4) { const d = Math.abs(a[i + 1] - b[i + 1] * k); sum += d; if (d > 12) much++; } return `${n}: middle ${(sum / (a.length / 4)).toFixed(2)} of 255, ${((400 * much) / a.length).toFixed(2)} % of the picture off by more than 12`; };
    const { trail } = globalThis.newSnow; return `${way.length / 60} s, ${trail?.count} knots, ${['near', 'wide', 'high'].map(far).join('; ')}`;
  }, c, +X, +Z, +H, !!process.env.ONCE, process.env.WEAR), `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
} finally { await b.close(); }
process.exit(0);
