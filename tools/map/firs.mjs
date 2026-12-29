// firs.mjs <port> <folder>: the trees of the fast map (site/map/woods.js), taken from the pictures the game itself makes of its trees when it starts (`#film` in src/trees/forest.js).
// Two sheets for all mountains: firs_a.webp (how bright needles and wood are, loose snow, thick snow | where there is a tree), firs_b.webp (which way it faces, how open it lies | the same).
// Rows: seen level, seen from above. Columns: KINDS, each from two sides. Prints how wide and high a picture is for a tree one metre tall: `SHAPE` in woods.js.
import { writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const KINDS = ['spruce_tall', 'spruce_slim', 'spruce_open', 'spruce_young', 'larch_tall', 'larch_mid', 'pine_mid', 'broad_mid'],
  VIEWS = [1, 6], // of the twelve sides
  W = 64, H = 128; // prettier-ignore
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 640, height: 400 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; }); // prettier-ignore
  await p.goto(`http://localhost:${process.argv[2]}/?test&level=ultra&people=0`);
  await p.waitForFunction('window.game?.ready', { timeout: 100000 });
  const got = await p.evaluate(async (KINDS, VIEWS, W, H) => {
    const g = game, F = g.resort.forest, { film } = F, lib = await import('/src/trees/library.js'), SIDES = 12, RISES = 2, tw = 128, th = 256; // prettier-ignore
    const NK = lib.kinds.length, PILES = Math.ceil((NK * RISES * 256) / 8192), PILE = Math.ceil(NK / PILES); // as in forest.js
    if (film.width !== PILES * SIDES * tw || film.height !== PILE * RISES * th) throw new Error(`the film is ${film.width} x ${film.height}`);
    const cols = KINDS.length * VIEWS.length, sheets = [new Float32Array(cols * W * H * 2 * 4), new Float32Array(cols * W * H * 2 * 4)], shape = {}; // prettier-ignore
    for (const [i, name] of KINDS.entries()) {
      const k = lib.kinds.findIndex(q => q.name === name), K = lib.kinds[k], pile = Math.floor(k / PILE), shelf = k % PILE; // prettier-ignore
      shape[name] = { wide: (K.reach * 1.32) / K.H, high: (K.top * 0.53) / K.H, middle: (K.top * 0.5) / K.H, far: K.far, tone: K.tone, tall: K.H };
      for (const [j, side] of VIEWS.entries()) for (let row = 0; row < RISES; row++) for (const s of [0, 1]) {
        const x0 = (pile * SIDES + side) * tw, y0 = (shelf * RISES + row) * th, a = await g.renderer.readRenderTargetPixelsAsync(film, x0, y0, tw, th, s), out = sheets[s], long = a.length / th; // prettier-ignore
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const o = ((row * H + y) * cols * W + (i * VIEWS.length + j) * W + x) * 4;
          for (let c = 0; c < 4; c++) {
            let v = 0;
            for (let e = 0; e < 4; e++) v += a[(y * 2 + (e >> 1)) * long + (x * 2 + (e & 1)) * 4 + c];
            out[o + c] = v / 4 / (a instanceof Uint8Array ? 255 : 1);
          }
        }
      }
    }
    // Colours are kept as they are where there is a tree and carried on into the empty dots round it, or the rim of every tree would turn dark when it is drawn small.
    const wide = cols * W, high = H * 2, cover = new Float32Array(wide * high); // prettier-ignore
    for (let i = 0; i < cover.length; i++) cover[i] = sheets[0][i * 4 + 3];
    const spread = a => {
      let A = new Float32Array(a.length); // colour times cover, cover
      for (let i = 0; i < cover.length; i++) for (let c = 0; c < 4; c++) A[i * 4 + c] = a[i * 4 + c]; // the film is made of colour times cover already
      const full = new Float32Array(cover.length * 3), done = new Uint8Array(cover.length);
      let now = A, w = cover.slice();
      for (let r = 0; r < 7; r++) {
        const next = new Float32Array(now.length), nw = new Float32Array(w.length), d = r ? 2 ** (r - 1) : 0; // prettier-ignore
        for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
          const i = y * wide + x, cx = Math.floor(x / W) * W, cy = Math.floor(y / H) * H; // prettier-ignore
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const u = x + dx * d, v = y + dy * d; // prettier-ignore
            if (u < cx || v < cy || u >= cx + W || v >= cy + H) continue;
            const j = v * wide + u;
            nw[i] += w[j];
            for (let c = 0; c < 3; c++) next[i * 4 + c] += now[j * 4 + c];
          }
          if (!done[i] && nw[i] > 0.02) { done[i] = 1; for (let c = 0; c < 3; c++) full[i * 3 + c] = next[i * 4 + c] / nw[i]; } // prettier-ignore
        }
        now = next;
        w = nw;
      }
      return full;
    };
    const pic = async (full, order) => {
      const c = new OffscreenCanvas(wide, high), q = c.getContext('2d', { colorSpace: 'srgb' }), d = q.createImageData(wide, high); // prettier-ignore
      for (let i = 0; i < cover.length; i++) {
        for (let k = 0; k < 3; k++) d.data[i * 4 + k] = Math.round(255 * Math.min(Math.max(order(full, i, k), 0), 1));
        d.data[i * 4 + 3] = 255;
      }
      q.putImageData(d, 0, 0);
      return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())];
    };
    const A = spread(sheets[0]), B4 = sheets[1], open = new Float32Array(cover.length); // prettier-ignore
    for (let i = 0; i < cover.length; i++) (open[i] = B4[i * 4 + 3]), (B4[i * 4 + 2] = open[i]);
    const B = spread(B4);
    const mask = { length: cover.length };
    return { shape, wide, high, a: await pic(A, (f, i, k) => (k ? f[i * 3 + k] : Math.sqrt(f[i * 3]))), b: await pic(B, (f, i, k) => f[i * 3 + k]), m: await pic(null, (f, i) => cover[i]) };
  }, KINDS, VIEWS, W, H); // prettier-ignore
  for (const k of ['a', 'b', 'm']) writeFileSync(`${process.argv[3]}/firs_${k}.png`, Buffer.from(got[k]));
  console.log(got.wide, got.high);
  for (const [k, s] of Object.entries(got.shape)) console.log(k, JSON.stringify(s));
} finally {
  await b.close();
}
process.exit(0);
