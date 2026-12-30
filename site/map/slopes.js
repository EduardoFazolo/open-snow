// The sums of worker.js, hundreds of thousands for every tile: a phone waits for them before it sees anything. Numbers only (tests/slopes.test.js holds them against the plain way of writing them).
import { CELLS as H, EXTRA as M, WIDE as W } from './gl.js';
/** The quarter (qx, qy) of a tile, twice as fine, on a smooth curve between its heights. */
export function finer(a, qx, qy) {
  const { v, lo, by } = a, ox = (qx * H) / 2, oy = (qy * H) / 2, n = H / 2 + 2 * M + 1, mid = new Float32Array(W * n), out = new Float32Array(W * W), k = M / 2; // prettier-ignore
  for (let x = 0; x < n; x++)
    for (let y = 0; y < W; y++) {
      const i = k + (y >> 1), at = j => v[(oy + j) * W + ox + x]; // prettier-ignore
      mid[y * n + x] = lo + by * (y & 1 ? (9 * (at(i) + at(i + 1)) - at(i - 1) - at(i + 2)) / 16 : at(i));
    }
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const o = y * n + k + (x >> 1);
      out[y * W + x] = x & 1 ? (9 * (mid[o] + mid[o + 1]) - mid[o - 1] - mid[o + 2]) / 16 : mid[o];
    }
  return out;
}
/** Numbers as the graphics chip takes them, two bytes each: cut, not rounded. Read as the bits they are, all in one loop: asked one by one they took six times as long as all the rest of a tile. */
export function halves(a) {
  const bits = new Int32Array(a.buffer, a.byteOffset, a.length), out = new Uint16Array(a.length); // prettier-ignore
  for (let i = 0; i < out.length; i++) {
    const x = bits[i], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; // prettier-ignore
    out[i] = e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >> 13) & 1023);
  }
  return out;
}
/** How the land leans in the middle of every cell, and the same coarser and coarser. */
export function leans(h, cell) {
  const all = [];
  let n = H, a = new Float32Array(n * n * 2); // prettier-ignore
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0, o = (y + M) * W + M; x < n; x++, o++, i += 2) {
      const p = h[o], q = h[o + 1], r = h[o + W], s = h[o + W + 1]; // prettier-ignore
      a[i] = (q + s - p - r) / 2 / cell;
      a[i + 1] = (r + s - p - q) / 2 / cell;
    }
  for (;;) {
    all.push(halves(a));
    if (n === 1) return all;
    const m = n >> 1, b = new Float32Array(m * m * 2), row = n * 2; // prettier-ignore
    for (let y = 0, i = 0; y < m; y++)
      for (let x = 0, o = y * 2 * row; x < m; x++, o += 4, i += 2) {
        b[i] = (a[o] + a[o + 2] + a[o + row] + a[o + row + 2]) / 4;
        b[i + 1] = (a[o + 1] + a[o + 3] + a[o + row + 1] + a[o + row + 3]) / 4;
      }
    [n, a] = [m, b];
  }
}
