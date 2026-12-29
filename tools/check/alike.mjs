// Does a tree change its look where its model melts into its picture? bash tools/turn.sh node tools/check/alike.mjs <port> <prefix> [kind,kind] [hour] [sun: front,side,back]
// One tree of every kind, alone, seen from just where it changes: once as the model, once as the picture. What is told is the picture against the model: how much of the view it covers, how bright it is, red, green and blue one by one,
// how far bright and dark lie apart (contrast: over single dots, over 8), how far its middle is shifted (in dots), the mean difference of all dots (0 to 1), and how much model and picture change by themselves from one picture to the next (in thousandths). The best is 1.00 everywhere, and 0 in the last ones.
// shots/<prefix>_<kind>_<sun>.png: model, picture, the two enlarged. D=1.5: another distance, times the one at which it changes. JS='js of g': set something first. FULL=6: the model as from six times closer.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre = 'alike', only = '', hour = '13', suns = 'front,side,back'] = process.argv, E = process.env;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 900, height: 700, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300)));
  p.on('console', m => m.type() === 'error' && console.log('CON', m.text().slice(0, 400)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&day=${E.DAY ?? 'clear'}&people=0&scale=${E.SCALE ?? 0.56}${E.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  const names = await p.evaluate(async (hour, js) => {
    const g = game; g.ui.show('ride'); g.play.manual = true; g.play.paused = true; g.play.figure.root.visible = false; g.setHour(hour); if (js) new Function('g', js)(g);
    window.lib = await import('/src/trees/library.js'); return lib.kinds.map(k => k.name);
  }, +hour, E.JS ?? '');
  const all = {};
  for (const name of only ? only.split(',') : names) for (const sun of suns.split(',')) {
    const got = await p.evaluate(async (name, sun, times, full) => {
      const g = game, F = g.resort.forest, { T, I } = F, k = lib.kinds.findIndex(q => q.name === name), raf = () => new Promise(requestAnimationFrame), d8 = g.renderer.backend.device, S = g.sky.key, H = Math.hypot(S.x, S.z), G = g.ground;
      if (window.moved) { for (const [i, y] of moved) T[i * 4 + 1] = y; window.moved = null; }
      const sunny = (x, z) => { const y = G.height(x, z) + 3; for (let t = 4; t < 6000; t *= 1.15) if (G.height(x + (S.x / H) * t, z + (S.z / H) * t) > y + (S.y / H) * t) return false; return Math.hypot(G.height(x + 9, z) - G.height(x - 9, z), G.height(x, z + 9) - G.height(x, z - 9)) < 7; };
      let best = -1, score = -1e9;
      for (let i = 0; i < F.n; i += 3) {
        if ((I[i * 4] | 0) !== k || Math.abs(T[i * 4 + 2]) > 7200 || Math.abs(T[i * 4]) > 8200 || T[i * 4 + 1] < 1100) continue;
        const s = -Math.abs(Math.log(T[i * 4 + 3] / lib.kinds[k].H)) * 8 - Math.abs(I[i * 4 + 1] - 1) * 10 - (I[i * 4] % 1) * 4; if (s < score || !sunny(T[i * 4], T[i * 4 + 2])) continue; score = s; best = i;
      }
      if (best < 0) return null;
      const x = T[best * 4], z = T[best * 4 + 2], h = T[best * 4 + 3], u = I[best * 4 + 2], zoom = (g.cam.fov = 71, g.cam.updateProjectionMatrix(), await raf(), g.frame(), F.zoom.value), frac = v => v - Math.floor(v);
      window.moved = []; F.around(x, z, 130, i => { if (i !== best) { moved.push([i, T[i * 4 + 1]]); T[i * 4 + 1] -= 4000; } }); F.trees.needsUpdate = true;
      const reach = v => { F.far = F.thick = F.want = F.hold = F.lod.value = F.stay.value = v; }, from = (zoom * (frac(u * 7.31) * 12 + Math.min(Math.max(h * 3.3, 30), 42)) + 2.5 - 0.6) * times, turn = Math.atan2(S.x, S.z) + { front: 0.35, side: 1.6, back: 2.9 }[sun];
      const cx = x + Math.sin(turn) * from, cz = z + Math.cos(turn) * from, foot = T[best * 4 + 1], cy = Math.max(G.height(cx, cz) + 1.7, foot + h * 0.2);
      g.cam.position.set(cx, cy, cz); g.cam.fov = 71; g.cam.updateProjectionMatrix(); g.cam.lookAt(x, foot + h * 0.5, z); g.cam.updateMatrixWorld(); g.play.at.set(cx, cy, cz);
      const shot = async n => { for (let i = 0; i < n; i++) { await raf(); g.cam.position.set(cx, cy, cz); g.cam.lookAt(x, foot + h * 0.5, z); g.cam.updateMatrixWorld(); g.frame(); } d8.queue.submit([]); const el = g.renderer.domElement, c = new OffscreenCanvas(el.width, el.height), q = c.getContext('2d', { willReadFrequently: true }); q.drawImage(el, 0, 0); return { c, q }; };
      g.resort.update(0, g.cam.position); g.terrain.light(g.sky, g.renderer, true); reach(1); await shot(3); g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
      const V = g.cam.position.clone(), see = (dx, y) => { V.set(x + Math.cos(turn) * dx, y, z - Math.sin(turn) * dx).project(g.cam); const e = g.renderer.domElement; return [(V.x * 0.5 + 0.5) * e.width, (0.5 - V.y * 0.5) * e.height]; }, wide = (lib.kinds[k].reach * h) / lib.kinds[k].H * I[best * 4 + 1] * 1.25;
      const [x0] = see(-wide, foot), [x1] = see(wide, foot), [, y1] = see(0, foot + h * 0.06), [, y0] = see(0, foot + h * 1.12), box = [Math.floor(Math.min(x0, x1)), Math.floor(y0), Math.ceil(Math.abs(x1 - x0)), Math.ceil(y1 - y0)];
      const read = s => s.q.getImageData(...box).data;
      reach(full); const model = await shot(26), M = read(model), M2 = read(await shot(1)); reach(0.01); const card = await shot(26), C = read(card), C2 = read(await shot(1)); T[best * 4 + 1] -= 4000; F.trees.needsUpdate = true; const none = await shot(26), N = read(none); T[best * 4 + 1] += 4000; F.trees.needsUpdate = true; reach(1);
      const lin = v => (v / 255) ** 2.2, stats = A => {
        const [w, hh] = [box[2], box[3]], L = new Float32Array(w * hh), on = new Uint8Array(w * hh); let n = 0, r = 0, gg = 0, bb = 0, mx = 0, my = 0;
        for (let i = 0; i < w * hh; i++) { const j = i * 4; L[i] = lin(A[j]) * 0.3 + lin(A[j + 1]) * 0.6 + lin(A[j + 2]) * 0.1; if (Math.abs(A[j] - N[j]) + Math.abs(A[j + 1] - N[j + 1]) + Math.abs(A[j + 2] - N[j + 2]) > 24) { on[i] = 1; n++; r += lin(A[j]); gg += lin(A[j + 1]); bb += lin(A[j + 2]); mx += i % w; my += (i / w) | 0; } }
        const mean = (r * 0.3 + gg * 0.6 + bb * 0.1) / n; let fine = 0, m = 0, broad = 0, bn = 0;
        for (let y = 0; y < hh - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; if (on[i] && on[i + 1] && on[i + w]) { fine += Math.abs(L[i] - L[i + 1]) + Math.abs(L[i] - L[i + w]); m += 2; } }
        for (let y = 0; y + 8 <= hh; y += 8) for (let x = 0; x + 8 <= w; x += 8) { let s = 0, c = 0; for (let a = 0; a < 64; a++) { const i = (y + (a >> 3)) * w + x + (a & 7); if (on[i]) { s += L[i]; c++; } } if (c > 40) { broad += (s / c - mean) ** 2; bn++; } }
        return { cover: n / (w * hh), light: mean, r: r / n, g: gg / n, b: bb / n, fine: fine / m, broad: Math.sqrt(broad / Math.max(bn, 1)), mx: mx / n, my: my / n };
      };
      const a = stats(M), c = stats(C); let off = 0; for (let i = 0; i < M.length; i += 4) off += Math.abs(lin(M[i + 1]) - lin(C[i + 1])); off /= (M.length / 4) * a.cover;
      const zoomed = Math.max(1, Math.floor(1100 / box[3])), out = new OffscreenCanvas(box[2] * zoomed * 2 + 10, box[3] * zoomed), q = out.getContext('2d'); q.imageSmoothingEnabled = false; [model, card].forEach((s, i) => q.drawImage(s.c, ...box, i * (box[2] * zoomed + 10), 0, box[2] * zoomed, box[3] * zoomed));
      const by = new Uint8Array(await (await out.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < by.length; i += 32768) t += String.fromCharCode(...by.subarray(i, i + 32768));
      const restless = (A, B, s) => { let v = 0; for (let i = 0; i < A.length; i += 4) v += Math.abs(lin(A[i + 1]) - lin(B[i + 1])); return (v / ((A.length / 4) * s.cover)) * 1000; };
      return { h: +h.toFixed(1), d: +from.toFixed(1), restless: [restless(M, M2, a), restless(C, C2, c)], model: a, card: c, off, picture: btoa(t) };
    }, name, sun, +(E.D ?? 1), +(E.FULL ?? 1));
    if (!got) { console.log(name.padEnd(18), 'none stands in the sun'); break; }
    if (![got.model, got.card].every(s => s.cover > 0 && s.fine > 0 && s.broad > 0)) { console.log(name.padEnd(18), sun, 'something stands before it: left out'); continue; }
    writeFileSync(`shots/${pre}_${name}_${sun}.png`, Buffer.from(got.picture, 'base64'));
    const { model: m, card: c } = got, r = k => (c[k] / m[k]).toFixed(2); (all[sun] ??= []).push(got);
    console.log(`${name.padEnd(18)} ${sun.padEnd(6)} ${String(got.h).padStart(5)} m high, ${String(got.d).padStart(5)} m off: covers ${r('cover')}  light ${r('light')} (${r('r')} ${r('g')} ${r('b')})  contrast ${r('fine')} ${r('broad')}  shifted ${(+c.mx - m.mx).toFixed(1)} ${(+c.my - m.my).toFixed(1)}  apart ${(+got.off).toFixed(3)}   model ${(+m.light).toFixed(3)}  restless ${got.restless.map(v => v.toFixed(1)).join(' ')}`);
  }
  for (const [sun, L] of Object.entries(all)) { const mid = f => { const v = L.map(f).sort((a, b) => a - b); return v[v.length >> 1].toFixed(2); }; console.log(`${sun.padEnd(6)} in the middle: covers ${mid(g => g.card.cover / g.model.cover)}, light ${mid(g => g.card.light / g.model.light)}, contrast ${mid(g => g.card.fine / g.model.fine)} ${mid(g => g.card.broad / g.model.broad)}, apart ${mid(g => g.off)}`); }
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
