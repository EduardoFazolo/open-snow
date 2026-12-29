// Does the same piece of snow change its look as he comes nearer? It is seen from far and from close by, and every view is turned into the picture from straight above:
//   bash tools/turn.sh node tools/check/nearing.mjs <port> <prefix> name=x:z:heading:hour,... ['now=;;shade=js of g, N'] ['&query']      FAR=60,40,28,20,14,10,7,5  WIDE=12 (metres across) UP=3 (eye over the snow)
// Sheets in shots/<prefix>_<name>_<way>.png: a column for every distance (far left). Under it in numbers: how bright it is on average, and how much it changes from the view before in forms wider than 0.4 m and 1.5 m (of 255).
// The eye's exposure is held, so what changes is the snow itself: a jump between two columns is what one sees "happen" on the ground while riding.
import puppeteer from '../chrome.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, ways = 'now=', query = '&day=bright'] = process.argv, E = process.env, far = (E.FAR ?? '60,40,28,20,14,10,7,5').split(',').map(Number), WIDE = +(E.WIDE ?? 12), UP = +(E.UP ?? 3);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300))); p.on('console', m => /error/i.test(m.type()) && console.log('CON', m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&level=ultra&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  for (const one of list.split(',')) for (const way of ways.split(';;')) {
    const [name, v] = one.split('='), i = way.indexOf('='), out = await p.evaluate(async ([tx, tz, head, hour], js, far, WIDE, UP) => {
      const g = game, cam = g.cam, P = g.play, N = globalThis.newSnow, a = head * Math.PI / 180, wait = () => new Promise(requestAnimationFrame), M = 240, held = (globalThis.HELD ??= {});
      g.ui.show('ride'); P.manual = true; g.size.smooth = 1; g.size.scene = 1; g.aa.mayRest = false; g.resize(); g.sharp(1);
      const canvas = g.renderer.domElement, sheet = new OffscreenCanvas((M + 6) * far.length, M), s = sheet.getContext('2d'), told = []; let last = null;
      const hold = k => { const u = k.split('.').reduce((o, n) => o[n], N), v = (held[k + hour] ??= u.value); Object.defineProperty(u, 'value', { get: () => v, set() {}, configurable: true }); }, free = k => { const u = k.split('.').reduce((o, n) => o[n], N); Object.defineProperty(u, 'value', { value: held[k + hour], writable: true, configurable: true, enumerable: true }); };
      const keys = ['exposure', 'look.scale', 'look.filled'];
      for (const [n, D] of far.entries()) {
        const x = tx - Math.sin(a) * D, z = tz + Math.cos(a) * D, frames = n ? 34 : 60;
        P.start(x, z, a, 0); g.setHour(hour); P.figure.root.visible = false; if (js) new Function('g', 'N', js)(g, N);
        const y = g.ground.height(x, z) + UP, ty = g.ground.height(tx, tz);
        for (let i = 0; i < frames; i++) { await wait(); g.sim(0); cam.position.set(x, y, z); cam.fov = 71; cam.updateProjectionMatrix(); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); if (i < 2) g.setHour(hour); if (N) N.fast = true; g.terrain.light(g.sky, g.renderer, i < 2); g.frame(); }
        if (!n) for (const k of keys) hold(k);
        const c = new OffscreenCanvas(canvas.width, canvas.height), cc = c.getContext('2d'); cc.drawImage(canvas, 0, 0); const W = c.width, H = c.height, px = cc.getImageData(0, 0, W, H).data, im = new ImageData(M, M), lum = new Float32Array(M * M).fill(NaN), v3 = cam.position.clone();
        // Where every dot really lies, from the depth of the picture: heaps and hollows would stand elsewhere on flat paper from every distance.
        const d = g.renderer.backend.device, tex = g.renderer.backend.get(g.aa.depthNode.value).texture, row = Math.ceil(tex.width / 64) * 256, buf = d.createBuffer({ size: row * tex.height, usage: 9 }), en = d.createCommandEncoder(); en.copyTextureToBuffer({ texture: tex, aspect: 'depth-only' }, { buffer: buf, bytesPerRow: row }, [tex.width, tex.height]); d.queue.submit([en.finish()]); await buf.mapAsync(1);
        const deep = new Float32Array(buf.getMappedRange()), sum = new Float32Array(M * M * 5), inv = cam.projectionMatrixInverse.clone().premultiply(cam.matrixWorld);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const z = deep[(((j + 0.5) * tex.height / H) | 0) * row / 4 + (((i + 0.5) * tex.width / W) | 0)]; if (!(z > 0)) continue; v3.set((i + 0.5) / W * 2 - 1, 1 - (j + 0.5) / H * 2, z).applyMatrix4(inv);
          const X = v3.x - tx, Z = v3.z - tz, r = X * Math.cos(a) + Z * Math.sin(a), f = X * Math.sin(a) - Z * Math.cos(a), u = (r / WIDE + 0.5) * M, w = (0.5 - f / WIDE) * M, far1 = v3.distanceTo(cam.position), wideR = Math.max(0.5, far1 * 0.0008 / WIDE * M), wideF = Math.max(0.5, Math.min(wideR * far1 / UP, 8)); if (u < 0 || w < 0 || u >= M || w >= M) continue;
          const q = (j * W + i) * 4; for (let y = Math.max(0, Math.round(w - wideF)); y <= Math.min(M - 1, Math.round(w + wideF)); y++) for (let x = Math.max(0, Math.round(u - wideR)); x <= Math.min(M - 1, Math.round(u + wideR)); x++) { const o = (y * M + x) * 5, k = 1 / (0.05 + ((x - u) / wideR) ** 2 + ((y - w) / wideF) ** 2); sum[o] += px[q] * k; sum[o + 1] += px[q + 1] * k; sum[o + 2] += px[q + 2] * k; sum[o + 3] += k; }
        }
        buf.unmap(); buf.destroy();
        for (let k = 0; k < M * M; k++) { const n = sum[k * 5 + 3]; im.data[k * 4 + 3] = 255; if (!n) { im.data[k * 4] = 90; continue; } for (let e = 0; e < 3; e++) im.data[k * 4 + e] = sum[k * 5 + e] / n; lum[k] = im.data[k * 4] * 0.3 + im.data[k * 4 + 1] * 0.59 + im.data[k * 4 + 2] * 0.11; }
        const soft = R => { const S = Math.round((R / WIDE) * M), out = []; for (let j = 0; j + S <= M; j += S) for (let k = 0; k + S <= M; k += S) { let t = 0, c = 0; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = lum[(j + y) * M + k + x]; if (v === v) (t += v), c++; } out.push(c > S * S * 0.9 ? t / c : NaN); } return out; }, now = [soft(0.4), soft(1.5)], mean = lum.reduce((a, v) => (v === v ? [a[0] + v, a[1] + 1] : a), [0, 0]);
        const change = last && now.map((A, i) => { let t = 0, c = 0; A.forEach((v, k) => { const w = v - last[i][k]; if (w === w) (t += w * w), c++; }); return Math.sqrt(t / c); }); last = now;
        told.push(`${D} m: ${(mean[0] / mean[1]).toFixed(1)}${change ? ` (${change.map(v => v.toFixed(1)).join(' / ')})` : ''}`); s.putImageData(im, n * (M + 6), 0);
      }
      for (const k of keys) free(k);
      const u = new Uint8Array(await (await sheet.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return [btoa(t), told.join('   ')];
    }, v.split(':').map(Number), way.slice(i + 1), far, WIDE, UP);
    const file = `shots/${pre}_${name}_${way.slice(0, i)}.png`; writeFileSync(file, Buffer.from(out[0], 'base64')); console.log(file, out[1]);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
