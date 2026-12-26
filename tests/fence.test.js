import test from 'node:test';
import assert from 'node:assert/strict';
import { Fences } from '../src/resort/fence.js';
const DT = 1 / 120,
  flat = () => 0;
/** Rides from one place with one speed for a while; the net takes away what goes into it. */
function ride(f, x, z, vx, vz, y = 0, t = 2) {
  const p = { x, y, z },
    v = { x: vx, z: vz };
  let met = 0;
  for (let i = 0; i < t / DT; i++) {
    p.x += v.x * DT;
    p.z += v.z * DT;
    f.hold(p, v, DT, (nx, nz, depth) => {
      met++;
      p.x += nx * depth;
      p.z += nz * depth;
      const into = -(v.x * nx + v.z * nz);
      if (into > 0) (v.x += nx * into), (v.z += nz * into);
    });
  }
  return { p, v, met };
}
const f = new Fences();
f.plant([{ pts: [[-20, 0], [0, 0], [15, 10]], high: 1.5, soft: true }], flat);
test('nobody gets through a net, slow, fast, straight or at a slant, from either side', () => {
  for (const speed of [1, 8, 20, 35, 45])
    for (const a of [90, 60, 20, 8])
      for (const side of [1, -1]) {
        const r = ride(f, -18, side * 3, speed * Math.cos((a * Math.PI) / 180), -side * speed * Math.sin((a * Math.PI) / 180), 0, Math.min(2, 14 / speed / Math.cos((a * Math.PI) / 180)));
        assert.ok(r.p.z * side > 0.2, `${speed} m/s, ${a} degrees, from ${side}: ended at ${r.p.z}`);
      }
});
test('he jumps over it, rides round its end and stands beside it untouched', () => {
  assert.equal(ride(f, -10, 3, 0, -10, 1.6).met, 0);
  assert.equal(ride(f, -21, 3, 0, -10).met, 0);
  assert.equal(ride(f, -10, 0.4, 0, 0).met, 0);
});
test('riding away from it or along it costs nothing', () => {
  const r = ride(f, -18, 0.31, 6, 5);
  assert.deepEqual([r.v.x, r.v.z], [6, 5]);
});
