// How clean are edges while he moves? He rides once, and the way of his eye is written down. Then the world stands still and only the eye goes that way again. Where the measured pictures are taken it stops until the picture is as good as it gets: that is the truth
// every moving picture is held against, dot for dot. Told apart: dots at an outline (a thing before another by depth) and all others.
//   bash tools/turn.sh node tools/check/edges.mjs <port> <prefix> x:z:heading:hour[:km/h[:steer]],more places
// far: how far from the truth, of 255. wiggle: how much of that is new in every picture (what flickers and crawls). teeth: how much more it changes from one dot to the next than the truth does (combs, stairs).
// Env: WAYS=file.mjs (export default { name: { smooth: source => source, run: 'js of g', still: the eye does not move } }, to compare ways of smoothing in one browser), SCALE=0.5, N=6 pictures, SHOW=x,y,w,h (cut that is written, else the worst place), DAY, FIRST=0, HIDE='js of g'
import puppeteer from '../chrome.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const [, , port = 5191, prefix = 'edges', places = '-4231:331:350:11:36'] = process.argv, E = process.env;
const ways = E.WAYS ? (await import(pathToFileURL(resolve(E.WAYS)))).default : { now: {} };
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
mkdirSync('shots', { recursive: true });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 400))); p.on('console', m => /error/i.test(m.type()) && console.log('CON', m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&level=ultra&scale=${E.SCALE ?? 0.5}&hour=${places.split(',')[0].split(':')[3]}&day=${E.DAY ?? 'bright'}${E.QUERY ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  await p.evaluate((first, share) => {
    const g = game, T = (globalThis.edges = {}), d = g.renderer.backend.device, wait = () => new Promise(r => requestAnimationFrame(r)), W = (T.W = g.renderer.domElement.width), H = (T.H = g.renderer.domElement.height);
    g.ui.show('ride'); g.play.manual = true; if (g.play.first !== first) g.play.toggleView(); g.resize(); T.share = share;
    T.take = () => { d.queue.submit([]); const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(g.renderer.domElement, 0, 0); return x.getImageData(0, 0, W, H).data; };
    T.grey = p => { const o = new Uint8Array(W * H); for (let i = 0, j = 0; i < o.length; i++, j += 4) o[i] = (p[j] * 54 + p[j + 1] * 183 + p[j + 2] * 19) >> 8; return o; };
    T.png = async (p, x, y, w, h) => { const c = new OffscreenCanvas(w, h), t = c.getContext('2d'), im = t.createImageData(w, h); for (let r = 0; r < h; r++) im.data.set(p.subarray(((y + r) * W + x) * 4, ((y + r) * W + x + w) * 4), r * w * 4); t.putImageData(im, 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(s); };
    const put = (x, z, a, v) => g.play.start(x, z, (a * Math.PI) / 180, v / 3.6);
    T.set = async (x, z, a, v, steer, many, hide) => { // the ride at 45 pictures a second; then he waits where he began, behind the eye
      put(x, z, a, v); T.way = []; for (let i = 0; i < many; i++) { Object.assign(g.play.rider.input, { steer, tuck: 0, brake: 0 }); g.sim(1 / 45); await wait(); g.frame(); T.way.push([g.cam.position.clone(), g.cam.quaternion.clone()]); }
      put(x, z, a, v); g.sim(1 / 45); g.terrain.light(g.sky, g.renderer, true); if (hide) (0, eval)(`(g=>{${hide}})`)(g); };
    T.look = i => { const c = g.cam, [p, q] = T.way[i]; c.position.copy(p); c.quaternion.copy(q); c.updateMatrixWorld(); };
    T.one = async i => { T.look(i); await wait(); g.frame(); };
    // where a thing stands before another: from the depth of the scene, one more point round it
    T.outlines = async () => {
      const t = g.renderer.backend.get(g.aa.depthNode.value).texture, w = t.width, h = t.height, row = Math.ceil((w * 4) / 256) * 256, u = d.createBuffer({ size: row * h, usage: 9 }), e = d.createCommandEncoder(); e.copyTextureToBuffer({ texture: t, aspect: 'depth-only' }, { buffer: u, bytesPerRow: row }, [w, h]); d.queue.submit([e.finish()]); await u.mapAsync(1);
      const f = new Float32Array(u.getMappedRange().slice(0)), n = row / 4, m = new Uint8Array(w * h), o = new Uint8Array(W * H); u.destroy();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let lo = 9, hi = -1; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = f[(y + j) * n + x + i]; if (v < lo) lo = v; if (v > hi) hi = v; } m[y * w + x] = hi > lo * 1.25 ? 1 : 0; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = m[Math.floor((y * h) / H) * w + Math.floor((x * w) / W)];
      return o;
    };
  }, E.FIRST !== '0', +(E.SCALE ?? 0.5));
  for (const [k, place] of places.split(',').entries()) {
    const [x, z, a, hour, v = 36, steer = 0] = place.split(':').map(Number), n = +(E.N ?? 6), first = +(E.FROM ?? 40);
    await p.evaluate(async (x, z, a, v, steer, n, first, hide) => {
      const T = edges, g = game; g.sharp(1); await T.set(x, z, a, v, steer, first + n, hide); T.true = []; T.where = [];
      for (let i = 0; i < n; i++) { for (let j = 0; j < 40; j++) await T.one(first + i); const p = T.take(); T.true.push([p, T.grey(p)]); T.where.push(await T.outlines()); }
      g.sharp(T.share);
    }, x, z, a, v, steer, n, first, E.HIDE ?? '');
    for (const [name, way] of Object.entries(ways)) {
      const out = await p.evaluate(async (n, first, smooth, run, show, still) => {
        const T = edges, g = game, { W, H } = T; g.aa._squares.change(smooth ? (0, eval)(`(${smooth})`) : undefined); if (run) (0, eval)(`(g=>{${run}})`)(g);
        g.aa._jitterIndex = 0; for (let j = 0; j < 4; j++) await T.one(first - 32);
        const all = []; for (let i = first - 32; i < first + n; i++) { await T.one(still ? first : i); if (i >= first) { const p = T.take(); all.push([p, T.grey(p)]); } else await g.renderer.backend.device.queue.onSubmittedWorkDone(); }
        const s = { edge: [0, 0, 0, 0], rest: [0, 0, 0, 0] }, worst = new Float64Array(Math.ceil(W / 40) * Math.ceil(H / 40));
        for (let i = 0; i < n; i++) { const p = all[i][1], t = T.true[i][1], w = T.where[i], q = i && all[i - 1][1], u = i && T.true[i - 1][1];
          for (let y = 4; y < H - 4; y++) for (let x = 4, o = y * W + 4; x < W - 4; x++, o++) { const r = w[o] ? s.edge : s.rest, e = p[o] - t[o]; r[0] += Math.abs(e); r[3]++; if (i) r[1] += Math.abs(e - (q[o] - u[o]));
            r[2] += Math.max(0, Math.abs(2 * p[o] - p[o - 1] - p[o + 1]) - Math.abs(2 * t[o] - t[o - 1] - t[o + 1])) + Math.max(0, Math.abs(2 * p[o] - p[o - W] - p[o + W]) - Math.abs(2 * t[o] - t[o - W] - t[o + W])); if (w[o]) worst[Math.floor(y / 40) * Math.ceil(W / 40) + Math.floor(x / 40)] += Math.abs(e); } }
        const tell = r => [r[0] / r[3], (r[1] / r[3]) * (n / Math.max(1, n - 1)), r[2] / r[3]].map(v => +v.toFixed(2)); let j = 0; worst.forEach((v, i) => { if (v > worst[j]) j = i; }); const C = Math.ceil(W / 40);
        const cut = show ?? [Math.min(W - 360, Math.max(0, (j % C) * 40 - 160)), Math.min(H - 220, Math.max(0, Math.floor(j / C) * 40 - 90)), 360, 220]; T.cut ??= cut;
        const shots = []; for (let i = 0; i < Math.min(3, n); i++) shots.push(await T.png(all[n - 1 - i][0], ...T.cut)); shots.push(await T.png(T.true[n - 1][0], ...T.cut)); const whole = await T.png(all[n - 1][0], 0, 0, W, H), truth = await T.png(T.true[n - 1][0], 0, 0, W, H);
        return { edge: tell(s.edge), rest: tell(s.rest), share: +((100 * s.edge[3]) / (s.edge[3] + s.rest[3])).toFixed(1), cut: T.cut, shots, whole, truth };
      }, n, first, way.smooth?.toString(), way.run, E.SHOW?.split(',').map(Number) ?? null, !!way.still);
      console.log(`${place}  ${name.padEnd(12)} at outlines (${out.share} %): far ${out.edge[0]} wiggle ${out.edge[1]} teeth ${out.edge[2]}   elsewhere: far ${out.rest[0]} wiggle ${out.rest[1]} teeth ${out.rest[2]}   cut ${out.cut}`);
      out.shots.forEach((s, i) => writeFileSync(`shots/${prefix}_${k}_${name}_${i === 3 ? 'true' : i}.png`, Buffer.from(s, 'base64')));
      writeFileSync(`shots/${prefix}_${k}_${name}_whole.png`, Buffer.from(out.whole, 'base64')); writeFileSync(`shots/${prefix}_${k}_true_whole.png`, Buffer.from(out.truth, 'base64'));
    }
    await p.evaluate(() => { edges.cut = null; });
  }
} finally { await b.close(); }
