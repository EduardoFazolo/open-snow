// The baked noise is made without garbage. It must stay the very same noise, byte for byte: snow, rock and trees are all drawn with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noiseTexture, NOISE_PERIOD } from '../src/noise.js';

/** The plain way to write it down: every point on its own. */
function plain() {
  const S = 96, C = NOISE_PERIOD, lat = new Float32Array(C ** 3), out = new Uint8Array(S ** 3 * 4), k = C / S;
  let s = 1234567;
  for (let i = 0; i < lat.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    lat[i] = (s >>> 8) / 16777216;
  }
  const at = (x, y, z) => lat[((z % C) * C + (y % C)) * C + (x % C)], mx = (a, b, t) => a + (b - a) * t;
  for (let z = 0, o = 0; z < S; z++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++, o += 4) {
        const p = [x, y, z].map(v => (v + 0.5) * k), i = p.map(Math.floor), f = p.map((v, q) => v - i[q]);
        const u = f.map(t => t * t * t * (t * (t * 6 - 15) + 10)), d = f.map(t => 30 * t * t * (t * (t - 2) + 1)), c = [];
        for (let n = 0; n < 8; n++) c.push(at(i[0] + (n & 1), i[1] + ((n >> 1) & 1), i[2] + (n >> 2)));
        const y0 = mx(mx(c[0], c[1], u[0]), mx(c[2], c[3], u[0]), u[1]), y1 = mx(mx(c[4], c[5], u[0]), mx(c[6], c[7], u[0]), u[1]);
        out[o] = mx(y0, y1, u[2]) * 255;
        out[o + 1] = 127.5 + d[0] * mx(mx(c[1] - c[0], c[3] - c[2], u[1]), mx(c[5] - c[4], c[7] - c[6], u[1]), u[2]) * 63;
        out[o + 2] = 127.5 + d[1] * mx(mx(c[2] - c[0], c[3] - c[1], u[0]), mx(c[6] - c[4], c[7] - c[5], u[0]), u[2]) * 63;
        out[o + 3] = 127.5 + d[2] * (y1 - y0) * 63;
      }
  return out;
}

test('the noise is the same, byte for byte, as when every point is worked out on its own', () => {
  const { data, width, height, depth } = noiseTexture().image;
  assert.deepEqual([width, height, depth], [96, 96, 96]);
  assert.equal(Buffer.compare(Buffer.from(data.buffer), Buffer.from(plain().buffer)), 0);
});
