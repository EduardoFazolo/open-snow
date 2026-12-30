import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../src/lay.js';

// A summit plateau, then a slope of 30 in 100 towards the south, then a flat valley.
const height = (x, z) => 3000 - Math.max(0, Math.min(z, 1500) - 500) * 0.3 - z * 0.002,
  line = (z0, z1, x = 0) => Array.from({ length: Math.abs(z1 - z0) / 25 + 1 }, (_, i) => [x, z0 + Math.sign(z1 - z0) * i * 25]),
  ground = { height, west: -2000, north: -2000, w: 2000, h: 2000, step: 2 };
test('he begins where a run really goes down, not on the flat top above it', () => {
  const at = start(ground, { pistes: [{ kind: 'downhill', pts: line(0, 2000) }, { kind: 'skitour', pts: line(400, 900, 300) }] });
  assert.ok(at.z >= 440 && at.z <= 540, `${at.z}`);
  assert.equal(at.x, 0);
  assert.ok(Math.abs(Math.abs(at.yaw) - Math.PI) < 1e-6); // south
});
test('of several runs the highest; without any steep enough, the highest point of all', () => {
  const side = (x, z) => height(x, z) + (x > 100 ? 200 : 0),
    at = start({ ...ground, height: side }, { pistes: [{ kind: 'downhill', pts: line(0, 2000) }, { kind: 'downhill', pts: line(900, 1500, 400) }] });
  assert.equal(at.x, 400);
  assert.deepEqual(start({ ...ground, height: (x, z) => 2000 - z * 0.01 }, { pistes: [{ kind: 'downhill', pts: line(0, 2000) }] }), { x: 0, z: 0, yaw: null });
});
