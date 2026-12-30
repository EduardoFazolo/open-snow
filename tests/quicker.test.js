// What was written again to run quicker gives the same numbers as the plain way, on heights of every kind.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DataUtils } from 'three/webgpu';
import { Ground } from '../src/ground.js';
import { halves } from '../src/halves.js';

const dice = (x => () => (x = (x * 48271) % 2147483647) / 2147483647)(11);
/** `pack` of src/ground.js, one tile after the other. */
function plain(data, w, h, base) {
  const across = Math.ceil(w / 64), down = Math.ceil(h / 64), W = across * 68, tiles = new Uint16Array(W * down * 68); // prettier-ignore
  for (let b = 0; b < down; b++)
    for (let a = 0; a < across; a++) {
      const v = (i, j) => data[Math.min(Math.max(b * 64 - 1 + j, 0), h - 1) * w + Math.min(Math.max(a * 64 - 1 + i, 0), w - 1)], at = b * 68 * W + a * 68; // prettier-ignore
      let low = Infinity, high = -Infinity; // prettier-ignore
      for (let j = 0; j < 67; j++) for (let i = 0; i < 67; i++) (low = Math.min(low, v(i, j))), (high = Math.max(high, v(i, j)));
      const l = Math.max(Math.floor((low - base) * 16), 0), rise = Math.max(Math.ceil((high - base) * 16) - l, 1), k = 65535 / (rise / 16); // prettier-ignore
      for (let j = 0; j < 67; j++) for (let i = 0; i < 67; i++) tiles[at + j * W + i] = (v(i, j) - (l / 16 + base)) * k + 0.5;
      tiles[at + 67] = l;
      tiles[at + W + 67] = rise;
    }
  return tiles;
}
test('heights in two bytes: any size of map, steep, flat, and below the lowest that can be told', () => {
  for (const [w, h, base, rough, up] of [[256, 128, 0, 30, 1500], [200, 131, 700, 400, 900], [64, 64, 0, 0, 1234.5], [65, 63, 100, 3000, 90], [130, 300, 0, 0.01, 2]]) { // prettier-ignore
    const data = Float32Array.from({ length: w * h }, (_, i) => up + rough * dice() + (i % w) * 0.7);
    const g = new Ground({ width: w, height: h, step: 2, west: 0, north: 0 }, data, null).pack(base);
    assert.deepEqual(g.tiles, plain(data, w, h, base), `${w} x ${h}`);
  }
});
test('numbers for the chip are those of three.js', () => {
  const a = Float32Array.from({ length: 50000 }, (_, i) => [0, -0, 1, 65504, 6.1e-5, 5.97e-8, 1e-40, -3.5, 2047.99][i] ?? (dice() - 0.3) * 10 ** (dice() * 12 - 7.5));
  assert.deepEqual(halves(a), Uint16Array.from(a, v => DataUtils.toHalfFloat(v)));
});
