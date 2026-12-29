// His own outline while he rides, against the same moment frozen and painted at every dot: how far off, how many teeth, how much too soft. `edges.mjs` does the same for the world that stands still.
//   bash tools/turn.sh node tools/check/him.mjs <port> <prefix> [ways.mjs]      ONLY=fast,stop,trees,eyes  SCALE=0.5
// ways.mjs: export default { name: { smooth: text => text, run: 'js of g', last: text => text } }: the same ride with the smoothing's program changed. Pictures: shots/<prefix>_<place>_<way>.png and ..._true.png: look at them, the numbers alone have been wrong.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const [, , port, prefix, file] = process.argv, E = process.env, ways = file ? (await import(pathToFileURL(resolve(file)))).default : { now: {} };
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
mkdirSync('shots', { recursive: true });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300))); p.on('console', m => m.type() === 'error' && console.log('CON', m.text().slice(0, 400)));
  await p.evaluateOnNewDocument(() => { let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  const open = async () => { await p.goto(`http://localhost:${port}/?test&level=ultra&scale=${E.SCALE ?? 0.5}&day=clear&people=0`); await p.waitForFunction('window.game?.ready', { timeout: 100000 }); };
  const sum = {};
  for (const [name, x, z, h, kmh, hour, first, n, act, cut] of [
    ['fast', -3980, 695, 352, 95, 14.5, 0, 60, 'i.steer=Math.sin(k/10)*0.9', [1150, 700, 700, 800]], ['stop', -3980, 695, 352, 60, 14.5, 0, 62, 'if(k>40)i.brake=1', [1150, 700, 700, 800]],
    ['trees', -4592, -585, 354, 60, 14, 0, 60, 'i.steer=Math.sin(k/10)*0.9', [1150, 700, 700, 800]], ['eyes', -3980, 695, 352, 60, 14.5, 1, 62, 'i.steer=k>30?1:0', [600, 700, 1800, 1000]],
  ]) {
    if (E.ONLY && !E.ONLY.split(',').includes(name)) continue;
    for (const [way, w] of Object.entries(ways)) {
      await open();
      const r = await p.evaluate(async ([x, z, h, kmh, hour, first, n, act, cut], smooth, run, share, last) => {
        const g = game, d = g.renderer.backend.device, wait = () => new Promise(requestAnimationFrame), f = new Function('i', 'k', act); let s = 11; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        g.sharp(share); g.ui.show('ride'); if (!!g.play.first !== !!first) g.play.toggleView(); g.play.manual = true; g.aa._squares.change(smooth ? (0, eval)(`(${smooth})`) : undefined); if (run) (0, eval)(`(g=>{${run}})`)(g);
        g.setHour(hour); g.play.start(x, z, (h * Math.PI) / 180, kmh / 3.6); g.setHour(hour); g.terrain.light(g.sky, g.renderer, true); for (const k in g.play.rider.input) if (typeof g.play.rider.input[k] === 'number') g.play.rider.input[k] = 0; g.aa._jitterIndex = 0;
        const [X, Y, W, H] = cut, take = () => { d.queue.submit([]); const c = new OffscreenCanvas(W, H), t = c.getContext('2d', { willReadFrequently: true }); t.drawImage(g.renderer.domElement, -X, -Y); return [c, t.getImageData(0, 0, W, H).data]; };
        const png = async c => { const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t); };
        for (let k = 0; k < n; k++) { if (k === n - 1 && last) g.aa._squares.change((0, eval)(`(${last})`)); await wait(); f(g.play.rider.input, k); g.sim(1 / 60); g.frame(); if (k % 4 === 3 && k < n - 1) await d.queue.onSubmittedWorkDone(); }
        const now = take(); g.aa._squares.change(s => s.replace('let two = top > low * APART + 0.00001;', 'let two = false;')); g.sharp(1); for (let k = 0; k < 40; k++) { await wait(); g.frame(); if (k % 4 === 3 && k < 39) await d.queue.onSubmittedWorkDone(); } const tru = take();
        const t = g.renderer.backend.get(g.aa.depthNode.value).texture, w = t.width, hh = t.height, row = Math.ceil((w * 4) / 256) * 256, u = d.createBuffer({ size: row * hh, usage: 9 }), e = d.createCommandEncoder(); e.copyTextureToBuffer({ texture: t, aspect: 'depth-only' }, { buffer: u, bytesPerRow: row }, [w, hh]); d.queue.submit([e.finish()]); await u.mapAsync(1); const D = new Float32Array(u.getMappedRange().slice(0)), rn = row / 4; u.destroy();
        const P = now[1], T = tru[1], L = (a, o) => a[o * 4] * 0.212 + a[o * 4 + 1] * 0.715 + a[o * 4 + 2] * 0.072, C = (a, o, c) => a[o * 4 + c]; let far = 0, teeth = 0, soft = 0, m = 0, near = 0; const NEAR = first ? 0.03 : 0.012, sx = w / g.renderer.domElement.width;
        for (let y = 3; y < H - 3; y++) for (let q = 3; q < W - 3; q++) { let lo = 9, hi = -1; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = D[Math.floor((Y + y + j) * sx) * rn + Math.floor((X + q + i) * sx)]; if (v < lo) lo = v; if (v > hi) hi = v; }
          if (hi < NEAR) continue; near++; if (hi < lo * 1.15) continue; const o = y * W + q; m++; for (let c = 0; c < 3; c++) { far += Math.abs(C(P, o, c) - C(T, o, c)) / 3; for (const s of [1, W]) { const a = Math.abs(2 * C(P, o, c) - C(P, o - s, c) - C(P, o + s, c)), b = Math.abs(2 * C(T, o, c) - C(T, o - s, c) - C(T, o + s, c)); teeth += Math.max(0, a - b) / 3; soft += Math.max(0, b - a) / 3; } } }
        return { far: far / m, teeth: teeth / m, soft: soft / m, m, near, a: await png(now[0]), b: await png(tru[0]) };
      }, [x, z, h, kmh, hour, first, n, act, cut], w.smooth?.toString(), w.run, +(E.SCALE ?? 0.5), w.last?.toString());
      writeFileSync(`shots/${prefix}_${name}_${way}.png`, Buffer.from(r.a, 'base64')); writeFileSync(`shots/${prefix}_${name}_${way}_true.png`, Buffer.from(r.b, 'base64'));
      console.log(name.padEnd(6), way.padEnd(10), `far ${r.far.toFixed(2)} teeth ${r.teeth.toFixed(2)} too soft ${r.soft.toFixed(2)}  dots ${r.m} of ${r.near}`);
    }
  }
} finally { await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
