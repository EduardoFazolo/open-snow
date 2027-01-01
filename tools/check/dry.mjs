// Does `ground.dry(x, z)` (src/dry/) say what the picture shows? He looks down on rocky ground under a grey sky, where nothing throws a shadow: whatever is dark there is no snow. Every dot is laid back
// onto the mountain by its depth and compared with the answer for that place.
//   bash tools/turn.sh node tools/check/dry.mjs <port> <prefix> [8 | name=x:z,...] ['&mountain=zermatt']        8: so many places by dice (SEED=1), where the map of rock knows some
// In numbers for every place: how much is dark in the picture, how much bare ground the answer gives, how many dots agree, and how many agree with an answer from no more than 20 cm beside.
// PAGE=shots/old/index.html: another version that lies in a folder of the same server. Pictures in shots/<prefix>_<name>.jpg: left as it is, right with the answer laid over it (red rock, yellow scree, green grass).
import puppeteer from '../chrome.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list = '8', query = ''] = process.argv, seed = +(process.env.SEED ?? 1), up = +(process.env.UP ?? 7), tilt = +(process.env.TILT ?? 62);
mkdirSync('shots', { recursive: true });
setTimeout(() => (console.log('too long'), process.exit(3)), 150e3);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 140000, args: ['--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 900, height: 700, deviceScaleFactor: 1 } });
let sum = [0, 0, 0, 0];
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300))); p.on('console', m => /error/i.test(m.type()) && console.log('CON', m.text().slice(0, 300)));
  await p.goto(`http://localhost:${port}/${process.env.PAGE ?? ''}?test&level=ultra&scale=1&people=0&day=${process.env.DAY ?? 'misty'}${query}`); await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  const seats = /=/.test(list) ? list.split(',').map(s => { const [n, v] = s.split('='); return [n, ...v.split(':').map(Number)]; }) : await p.evaluate((n, seed) => {
    const { ground: G } = game, out = [], rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 9; i++) rnd();
    for (let k = 0; k < 4e5 && out.length < n; k++) { const x = G.west + 1500 + rnd() * (G.w * G.step - 3000), z = G.north + 1500 + rnd() * (G.h * G.step - 3000), s = G.sample(x, z); if (Math.hypot(s.gx, s.gz) > 1.1) continue;
      const i = Math.floor((x - G.west) / 4), j = Math.floor((z - G.north) / 4), c = G.control, r = c.of ? c.of(i, j, 1) : c[(j * G.cw + i) * 4 + 1]; if (r > 50) out.push([`d${out.length}`, Math.round(x), Math.round(z)]); }
    return out; }, +list, seed);
  for (const [name, x, z] of seats) {
    const [pic, told] = await p.evaluate(async (x, z, up, tilt) => {
      const g = game, { cam, play: P, ground: G } = g; g.ui.show('ride'); P.manual = true; P.start(x, z, 0, 0); P.figure.root.visible = false; P.paused = true; g.size.smooth = 1; g.size.scene = 1; g.aa.mayRest = false; g.resize(); g.sharp(1); g.setHour(12);
      const s = { ...G.sample(x, z) }, a = Math.atan2(s.gx, -s.gz) || 0, e = (tilt * Math.PI) / 180, y = s.y + up, back = up / Math.tan(e), X = x - Math.sin(a) * back, Z = z + Math.cos(a) * back; // from below, up the slope
      for (let i = 0; i < 60 || (g.terrain.walls?.waiting > 0 && i < 400); i++) { cam.position.set(X, y, Z); P.at?.set(X, y, Z); cam.fov = 60; cam.updateProjectionMatrix(); cam.lookAt(x, s.y, z); cam.updateMatrixWorld(); if (i < 2) g.setHour(12), g.terrain.light(g.sky, g.renderer, true); g.resort.update(0, cam.position); await new Promise(requestAnimationFrame); g.frame(); }
      const d = g.renderer.backend.device; d.queue.submit([]); // the picture is only there in the step that made it
      const from = g.renderer.domElement, W = from.width, H = from.height, c = new OffscreenCanvas(W * 2 + 6, H), cc = c.getContext('2d'); cc.drawImage(from, 0, 0); const im = cc.getImageData(0, 0, W, H), px = im.data;
      const tex = g.renderer.backend.get(g.aa.depthNode.value).texture, row = Math.ceil(tex.width / 64) * 256, buf = d.createBuffer({ size: row * tex.height, usage: 9 }), en = d.createCommandEncoder(); en.copyTextureToBuffer({ texture: tex, aspect: tex.format.startsWith('depth') ? 'depth-only' : 'all' }, { buffer: buf, bytesPerRow: row }, [tex.width, tex.height]); d.queue.submit([en.finish()]); await buf.mapAsync(1);
      const deep = new Float32Array(buf.getMappedRange()), inv = cam.projectionMatrixInverse.clone().premultiply(cam.matrixWorld), v = cam.position.clone(), lum = [];
      for (let i = 0; i < W * H; i += 7) lum.push(px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11); lum.sort((p, q) => p - q); const white = lum[(lum.length * 0.95) | 0], line = +(globalThis.LINE ?? 0.6) * white;
      let n = 0, dark = 0, bare = 0, same = 0, close = 0;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const D = deep[(((j + 0.5) * tex.height) / H | 0) * row / 4 + (((i + 0.5) * tex.width) / W | 0)]; if (!(D > 0)) continue;
        v.set(((i + 0.5) / W) * 2 - 1, 1 - ((j + 0.5) / H) * 2, D).applyMatrix4(inv); const q = (j * W + i) * 4, l = px[q] * 0.3 + px[q + 1] * 0.59 + px[q + 2] * 0.11, t = G.dry(v.x, v.z), C = t.turf > 0.5 ? [60, 200, 60] : t.scree > 0.5 ? [240, 200, 40] : [235, 50, 40], much = t.stone + t.scree + t.turf, no = l < line, yes = much > 0.5;
        if (i % 6 === 0 && j % 6 === 0) { n++; dark += no; bare += yes; same += no === yes; let near = no === yes; for (const r of [0.1, 0.2]) for (let k = 0; k < 8 && !near; k++) { const o = G.dry(v.x + r * Math.cos(k * 0.785), v.z + r * Math.sin(k * 0.785)); near = no === o.stone + o.scree + o.turf > 0.5; } close += near; }
        if (yes) for (let e = 0; e < 3; e++) px[q + e] = px[q + e] * 0.45 + C[e] * 0.55;
      }
      cc.putImageData(im, W + 6, 0); buf.unmap(); buf.destroy(); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let t = ''; for (let k = 0; k < u.length; k += 32768) t += String.fromCharCode(...u.subarray(k, k + 32768));
      return [btoa(t), [dark / n, bare / n, same / n, close / n]];
    }, x, z, up, tilt);
    writeFileSync(`shots/${pre}_${name}.jpg`, Buffer.from(pic, 'base64')); sum = sum.map((v, k) => v + told[k] / seats.length);
    const say = t => `dark ${(t[0] * 100).toFixed(0)} %, bare by the answer ${(t[1] * 100).toFixed(0)} %, agree ${(t[2] * 100).toFixed(1)} %, within 20 cm ${(t[3] * 100).toFixed(1)} %`; console.log(`${name}=${x}:${z}`, say(told)); if (seats.at(-1)[0] === name) console.log('all', say(sum));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
