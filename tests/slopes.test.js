// The sums of the fast map's worker (site/map/slopes.js) against the plain way of writing them: the same bytes, or the light on the land changes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { CELLS as H, EXTRA as M, ROOT, WIDE as W } from '../site/map/gl.js';
import { finer, halves, leans } from '../site/map/slopes.js';

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer); // prettier-ignore
function half(v) {
  f32[0] = v;
  const x = u32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; // prettier-ignore
  if (e <= 0) return s;
  return e > 30 ? s | 0x7bff : s | (e << 10) | ((x >> 13) & 1023);
}
function plain(h, cell) {
  const all = [];
  let n = H, a = new Float32Array(n * n * 2); // prettier-ignore
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const o = (y + M) * W + x + M, p = h[o], q = h[o + 1], r = h[o + W], s = h[o + W + 1]; // prettier-ignore
      a[(y * n + x) * 2] = (q + s - p - r) / 2 / cell;
      a[(y * n + x) * 2 + 1] = (r + s - p - q) / 2 / cell;
    }
  for (;;) {
    all.push(Uint16Array.from(a, half));
    if (n === 1) return all;
    const m = n >> 1, b = new Float32Array(m * m * 2); // prettier-ignore
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 2; c++) { const o = (y * 2 * n + x * 2) * 2 + c; b[(y * m + x) * 2 + c] = (a[o] + a[o + 2] + a[o + n * 2] + a[o + n * 2 + 2]) / 4; } // prettier-ignore
    [n, a] = [m, b];
  }
}
const same = (h, cell) => assert.deepEqual(leans(h, cell), plain(h, cell));

test('numbers for the chip: every kind of number there is', () => {
  const odd = [0, -0, 1, -1, 65504, 65520, 1e9, -1e9, Infinity, -Infinity, NaN, 6.1e-5, 6.1036e-5, 5.9e-8, 1e-40, -1e-40, 0.33333334, 2047.9999];
  let x = 1;
  const a = Float32Array.from({ length: 200000 }, (_, i) => odd[i] ?? (u32[0] = x = Math.imul(x, 48271) ^ (x >>> 7), f32[0]));
  assert.deepEqual(halves(a), Uint16Array.from(a, half));
});
test('slopes of made up land: rough, flat, steep as a wall', () => {
  let x = 7;
  const dice = () => (x = (x * 48271) % 2147483647) / 2147483647;
  same(Float32Array.from({ length: W * W }, () => 4000 * dice()), 2);
  same(new Float32Array(W * W).fill(1234.5), 512);
  same(Float32Array.from({ length: W * W }, (_, i) => (i % W > 130 ? 1e6 : -1e6)), 0.001);
});
const at = 'public/maps/les-2-alpes/t/';
test('slopes of the real land, one tile under the other', { skip: !existsSync(at + '0/0_0.bin') }, () => {
  let was = null, n = 0; // prettier-ignore
  for (let l = 0, x = 0, y = 0; l < 9; l++) {
    const next = [0, 1, 2, 3].map(k => [2 * x + (k & 1), 2 * y + (k >> 1)]).find(([x, y]) => l && existsSync(`${at}${l}/${x}_${y}.bin`));
    if (l && !next) break;
    if (l) [x, y] = next;
    const b = readFileSync(`${at}${l}/${x}_${y}.bin`), long = b.readUInt32LE(0), q = b.readFloatLE(8), got = inflateRawSync(b.subarray(16, 16 + long)); // prettier-ignore
    const h = was ? finer(was, x & 1, y & 1) : new Float32Array(W * W);
    for (let i = 0, k = W * W; i < W * W; i++) {
      const r = got.readInt8(i);
      h[i] += q * (r === -128 ? got.readInt16LE((k += 2) - 2) : r);
    }
    same(h, ROOT / 2 ** l / H);
    const lo = h.reduce((a, v) => Math.min(a, v)), by = Math.max(h.reduce((a, v) => Math.max(a, v)) - lo, 1) / 65535; // prettier-ignore
    was = { v: Uint16Array.from(h, v => (v - lo) / by + 0.5), lo, by };
    n++;
  }
  assert.ok(n > 4);
});
