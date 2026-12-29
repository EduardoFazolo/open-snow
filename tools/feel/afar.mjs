// His trail from far off: he rides for twenty seconds, then the camera looks back at it from the slope, from the air and from ever further away, while he himself stands where it was cut, and once more after he was set down a kilometre and a half from it (then only the thin lines of src/wobble/trail-far.js show it).
// node tools/feel/afar.mjs <port> <prefix> [x z heading hour] ['&query']   SECONDS=20, EYES=60,200,500 (metres). Pictures: shots/afar/<prefix>_<by|gone>_<metres>.jpg
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5199', pre = 'afar', X = '2440', Z = '40', H = '200', hour = '14.6', query = ''] = process.argv, D = 'shots/afar/', seconds = +(process.env.SECONDS ?? 20), eyes = (process.env.EYES ?? '60,200,500').split(',').map(Number);
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1300,800'], defaultViewport: { width: 1300, height: 800, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => (m.type() === 'error' || /WebGPU|validation/i.test(m.text())) && !/404/.test(m.text()) && console.log('>', m.text().slice(0, 900)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/index.html?test&scale=1&hour=${hour}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${D}${pre}_${n}.jpg`, Buffer.from(d, 'base64')));
  console.log(await p.evaluate(async (X, Z, H, seconds, eyes) => {
    const g = game, P = g.play, r = P.rider, G = g.ground, device = g.renderer.backend.device, snow = globalThis.newSnow; g.ui.show('ride'); P.manual = true; document.getElementById('tip').style.display = 'none';
    const raf = () => new Promise(requestAnimationFrame), shot = async name => { await raf(); g.frame(); device.queue.submit([]); const c = new OffscreenCanvas(1300, 800), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(g.renderer.domElement, 0, 0, 1300, 800); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); await keep(name, btoa(t)); };
    snow.trail.clear(); snow.relaid(); P.start(X, Z, (H * Math.PI) / 180, 9); if (P.first) P.toggleView();
    const way = []; let falls = 0;
    for (let i = 0; i < seconds * 60; i++) {
      const t = i / 60, some = t % 9; Object.assign(r.input, { steer: some < 6.5 ? Math.sin(t * 1.7) * 0.9 : 0, tuck: some > 6.5 && some < 8 ? 1 : 0, brake: some > 8.2 ? 0.8 : 0, jump: false, pitch: 0, grab: '', slide: 0 });
      if (P.falling) { falls++; const q = way.at(-1); P.start(q[0], q[1], (H * Math.PI) / 180, 4); }
      g.sim(1 / 60); way.push([P.at.x, P.at.z]); if (i % 3 === 2) { await raf(); g.frame(); }
    }
    snow.trail.lift(); const xs = way.map(a => a[0]), zs = way.map(a => a[1]), mid = way[way.length >> 1], a = way[0], q = way.at(-1), l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, ux = (q[0] - a[0]) / l, uz = (q[1] - a[1]) / l;
    const from = async (when, m) => { // beside its middle and high up, as from a lift or on the way to the map
      const ex = mid[0] + ux * m * 0.35 + uz * m * 0.5, ez = mid[1] + uz * m * 0.35 - ux * m * 0.5, y = Math.max(G.height(ex, ez) + 3, G.height(mid[0], mid[1]) + m * 0.8);
      g.cam.position.set(ex, y, ez); g.cam.up.set(0, 1, 0); g.cam.lookAt(mid[0], G.height(mid[0], mid[1]), mid[1]); g.cam.updateMatrixWorld(); for (let i = 0; i < 12; i++) { await raf(); g.frame(); if (i % 6 === 0) await device.queue.onSubmittedWorkDone(); } await shot(`${when}_${m}`); };
    const put = async (x, z) => { P.start(x, z, (H * Math.PI) / 180, 0); r.vel.set(0, 0, 0); r.input.steer = r.input.tuck = 0; r.input.brake = 1; for (let i = 0; i < 6; i++) { g.sim(1 / 600); await raf(); g.frame(); } };
    await put(mid[0] + uz * 6, mid[1] - ux * 6); for (const m of eyes) await from('by', m);
    await put(mid[0] - ux * 200 + uz * 1500, mid[1] - uz * 200 - ux * 1500); for (const m of eyes) await from('gone', m);
    return `${falls} falls, ${Math.round(way.reduce((s, w, i) => s + (i ? Math.hypot(w[0] - way[i - 1][0], w[1] - way[i - 1][1]) : 0), 0))} m, ${snow.trail.count} knots, ${snow.far.count} points far off, ${Math.round(Math.max(...xs) - Math.min(...xs))} x ${Math.round(Math.max(...zs) - Math.min(...zs))} m`;
  }, +X, +Z, +H, seconds, eyes));
} finally { await b.close(); }
process.exit(0);
