// Is a tree the same when it is a model and when it is a picture? Same spot, same light, drawn both ways. node melt.mjs <port> <prefix> kind:metres,...   Use the hand-over distance: 3.3 times the height, 30 to 42 m.
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [, , port, pre, list] = process.argv;
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1600, height: 1000 } });
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e).slice(0, 400)); process.exit(1); });
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
for (const n of list.split(',')) {
  const r = await p.evaluate(async n => {
    const g = game, F = g.resort.forest, P = g.play, lib = await import('/src/resort/tree-library.js'), [name, m] = n.split(':'), k = lib.kinds.findIndex(q => q.name === name), T = F.T, I = F.I, G = g.ground, kd = lib.kinds[k];
    g.ui.show('ride'); P.manual = P.paused = true; P.figure.root.visible = false; g.spray.mesh.visible = false; g.setHour(12.5);
    const s = g.sky.key, a = Math.atan2(s.x, s.z) + 0.9, d = +m; let best = -1, score = -1e9;
    for (let i = 0; i < F.n; i += 3) {
      if (I[i * 4] !== k || Math.abs(T[i * 4 + 2]) > 7000 || Math.abs(T[i * 4]) > 8000) continue;
      const x = T[i * 4], z = T[i * 4 + 2], y = T[i * 4 + 1], v = -Math.abs(Math.log(T[i * 4 + 3] / kd.H)) * 6; if (v < score) continue;
      let ok = true; for (let t = 6; t < 5000 && ok; t *= 1.15) ok = G.height(x + s.x * t, z + s.z * t) < y + 2 + s.y * t;
      for (let t = 2; t <= d && ok; t += 3) ok = G.height(x + Math.sin(a) * t, z + Math.cos(a) * t) < y + 1.5 + ((G.height(x + Math.sin(a) * d, z + Math.cos(a) * d) + 2 - y) * t) / d;
      if (!ok) continue; let c = 0; for (let t = 4; t < d; t += 5) F.around(x + Math.sin(a) * t, z + Math.cos(a) * t, 4, q => { if (q !== i) c++; });
      if (v - c > score) { score = v - c; best = i; }
    }
    const x = T[best * 4], z = T[best * 4 + 2], h = T[best * 4 + 3], cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
    g.cam.position.set(cx, G.height(cx, cz) + 2, cz); g.cam.fov = 71; g.cam.updateProjectionMatrix(); g.cam.lookAt(x, T[best * 4 + 1] + h / 2, z); g.cam.updateMatrixWorld(); P.at.copy(g.cam.position);
    g.terrain.light(g.sky, g.renderer, true); g.resort.update(0, g.cam.position); g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
    const c = new OffscreenCanvas(1600, 1000), X = c.getContext('2d', { willReadFrequently: true }), H = Math.min((h / d / Math.tan((71 * Math.PI) / 360)) * 500, 960), W = (H * kd.reach * 1.5) / kd.H, out = [], stat = [];
    // Just far enough stretched that this tree is still a model: the detail shown is then what the game itself shows at the hand-over.
    for (const want of [Math.max((d + 2) / Math.min(Math.max(h * 3.3, 30), 42), 0.6), 0.05]) {
      F.wait = 1e9; F.want = F.lod.value = want;
      for (let i = 0; i < 40; i++) { F.lod.value = want; await new Promise(requestAnimationFrame); g.frame(); }
      X.drawImage(g.renderer.domElement, 0, 0, 1600, 1000); const D = X.getImageData(800 - W / 2, 500 - H / 2, W, H).data; let m = [0, 0, 0], dark = 0, bright = 0, q = 0;
      for (let i = 0; i < D.length; i += 4) { const l = D[i] * 0.3 + D[i + 1] * 0.6 + D[i + 2] * 0.1; for (let j = 0; j < 3; j++) m[j] += D[i + j]; dark += l < 80; bright += l > 170; q++; }
      stat.push(`${m.map(v => (v / q).toFixed(0)).join(' ')} dark ${((100 * dark) / q).toFixed(0)}% white ${((100 * bright) / q).toFixed(0)}%`);
      const crop = new OffscreenCanvas(700, 700), Y = crop.getContext('2d'), w = Math.max(H * 1.15, 100); Y.drawImage(c, 800 - w / 2, 500 - w / 2, w, w, 0, 0, 700, 700); out.push(crop);
    }
    const both = new OffscreenCanvas(1400, 700), Y = both.getContext('2d'); Y.drawImage(out[0], 0, 0); Y.drawImage(out[1], 700, 0);
    const u = new Uint8Array(await (await both.convertToBlob()).arrayBuffer()); let str = ''; for (let i = 0; i < u.length; i += 8192) str += String.fromCharCode(...u.subarray(i, i + 8192));
    return { stat, png: btoa(str) };
  }, n);
  (await import('node:fs')).writeFileSync(`shots/${pre}_${n.replace(':', '_')}.png`, Buffer.from(r.png, 'base64'));
  console.log(n.padEnd(16), 'model', r.stat[0], '| picture', r.stat[1]);
}
await b.close();
process.exit(0);
