import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/ground.js';

test('a ridge hides what stands behind it, and nothing that shows', () => {
  const n = 256,
    h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 1000 + Math.max(0, 40 - Math.abs(i * 2 + 1 - 256)); // a ridge 40 m high, running north at x = 256
  const g = new Ground({ width: n, height: n, step: 2, west: 0, north: 0 }, h, new Uint8Array((n / 2) ** 2 * 4)).pack(),
    eye = { x: 100, y: 1002, z: 256 };
  assert.equal(g.hides(eye, 400, 1005, 256, 11), true, 'low behind the ridge');
  assert.equal(g.hides(eye, 400, 1120, 256, 11), false, 'high above it');
  assert.equal(g.hides(eye, 180, 1005, 256, 11), false, 'in front of it');
  assert.equal(g.hides({ x: 100, y: 1200, z: 256 }, 400, 1005, 256, 11), false, 'seen from above');
  for (let k = 0; k < 400; k++) {
    // never hides what a fine look along the true ground can see
    const x = 262 + ((k * 37) % 230),
      y = 1000 + ((k * 13) % 90),
      z = 40 + ((k * 71) % 430),
      e = { x: 20 + ((k * 17) % 200), y: 1002 + ((k * 7) % 60), z: 30 + ((k * 29) % 450) };
    if (!g.hides(e, x, y, z, 11)) continue;
    let clear = true;
    for (let f = 0.005; f < 1; f += 0.005) if (1000 + Math.max(0, 40 - Math.abs(e.x + (x - e.x) * f - 256)) > e.y + (y + 11 - e.y) * f) clear = false;
    assert.equal(clear, false);
  }
});
