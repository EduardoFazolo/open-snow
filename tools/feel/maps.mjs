// What the travelling maps of the snow hold of his trail, from straight above with light from the side: nothing of the drawing in between. Near, middle and wide map under each other, the same square of the mountain.
// node tools/feel/maps.mjs <port> <prefix> carve,stop [x z heading hour] ['&query']   AGAIN=1: once more after they have laid it anew; AGAIN='js;;js': one more for each, with that done first (N: the snow). ONLY=near. WIDE=8: metres. BACK=5: metres behind him. Pictures: shots/maps/<prefix>_<ride>.png
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = '5199', pre = 'maps', cases = 'carve,stop', X = '2440', Z = '40', H = '200', hour = '14.6', query = ''] = process.argv, D = 'shots/maps/', { AGAIN, WIDE = '8', BACK = '4', SECONDS = '3', ONLY = '' } = process.env;
mkdirSync(D, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=640,400'], defaultViewport: { width: 640, height: 400, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => (m.type() === 'error' || /WebGPU|validation/i.test(m.text())) && !/404/.test(m.text()) && console.log('>', m.text().slice(0, 500)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/index.html?test&scale=0.5&hour=${hour}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${D}${pre}_${n}.png`, Buffer.from(d, 'base64')));
  for (const c of cases.split(',')) console.log(c, await p.evaluate(async (cs, X, Z, H, wide, back, again, seconds, only) => {
    const g = game, P = g.play, r = P.rider, N = globalThis.newSnow, device = g.renderer.backend.device, raf = () => new Promise(requestAnimationFrame); g.ui.show('ride'); P.manual = true;
    const how = { carve: t => ({ steer: Math.sin(t * 2.6), tuck: 1 }), glide: () => ({ tuck: 1 }), skid: t => ({ steer: t < 0.6 ? 0 : -0.9, brake: t < 0.6 ? 0 : 0.5 }), stop: t => ({ brake: t > 0.7 ? 1 : 0 }), slide: t => ({ tuck: 1, slide: t > 0.6 ? 1 : 0 }), spin: t => ({ steer: t > 0.5 ? 1 : 0 }), pivot: t => ({ steer: t > 0.7 ? 1 : 0, brake: t > 0.7 ? 0.6 : 0 }) }, v0 = { pivot: 8, carve: 9, glide: 12, skid: 9, stop: 9, slide: 11, spin: 3 };
    if (N.trail?.clear) { N.trail.clear(); N.relaid(); }
    P.start(X, Z, (H * Math.PI) / 180, v0[cs]); const way = [];
    for (let i = 0; i < seconds * 60; i++) { Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0 }, how[cs](i / 60)); if (P.falling) return 'fell'; g.sim(1 / 60); way.push([P.at.x, P.at.z]); await raf(); g.frame(); }
    const q = way.at(-1), m = [...way].reverse().find(a => Math.hypot(a[0] - q[0], a[1] - q[1]) > back) ?? way[0], names = ['near', 'mid', 'wide'].filter(n => N[n] && (!only || n === only)), fields = names.map(n => N[n]), more = again ? again.split(';;') : [], S = 720, out = new OffscreenCanvas(S * (1 + more.length), S * fields.length), k = out.getContext('2d'), said = [];
    const draw = async col => { for (const [j, f] of fields.entries()) {
      const { n, cell } = f, w = Math.round(wide / cell), x0 = Math.floor(m[0] / cell - w / 2), z0 = Math.floor(m[1] / cell - w / 2), all = n * n * 8, read = device.createBuffer({ size: all, usage: 1 | 8 }), e = device.createCommandEncoder(); e.copyBufferToBuffer(f.tracks, 0, read, 0, all); device.queue.submit([e.finish()]); await read.mapAsync(1);
      const v = new Float32Array(read.getMappedRange()), u = new Uint16Array(v.buffer), s = f.hasShape, at = (x, z) => (x < s[0] || z < s[1] || x >= s[2] || z >= s[3] ? NaN : v[(((z & (n - 1)) * n) + (x & (n - 1))) * 2]);
      const pic = new ImageData(w, w); let low = 0, high = 0; for (let z = 0; z < w; z++) for (let x = 0; x < w; x++) { const h = at(x0 + x, z0 + z), o = (z * w + x) * 4; low = Math.min(low, h || 0); high = Math.max(high, h || 0); const l = 165 + (90 * ((at(x0 + x + 1, z0 + z) - at(x0 + x - 1, z0 + z)) * 0.8 + (at(x0 + x, z0 + z + 1) - at(x0 + x, z0 + z - 1)) * 0.55)) / (2 * cell); pic.data.set(h === h ? [l + h * 150, l, l - h * 150, 255] : [90, 40, 40, 255], o); }
      read.unmap(); read.destroy(); const t = new OffscreenCanvas(w, w); t.getContext('2d').putImageData(pic, 0, 0); k.imageSmoothingEnabled = false; k.drawImage(t, col * S, j * S, S, S); said.push(`${names[j]} ${(low * 100).toFixed(0)}..${(high * 100).toFixed(0)} cm`);
    } };
    await draw(0);
    for (const [i, js] of more.entries()) { const undo = js === '1' ? null : new Function('N', js)(N); N.trail.lift(); N.relaid(); for (let i = 0; i < 40; i++) { await raf(); g.frame(); } await draw(i + 1); undo?.(); }
    const a = new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < a.length; j += 32768) t += String.fromCharCode(...a.subarray(j, j + 32768)); await keep(cs, btoa(t)); return said.join(', ');
  }, c, +X, +Z, +H, +WIDE, +BACK, AGAIN, +SECONDS, ONLY));
} finally { await b.close(); }
process.exit(0);
