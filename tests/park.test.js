import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Ground } from '../src/ground.js';
import { Rider } from '../src/rider.js';
import { kickers, park, rampAt } from '../src/resort/park.js';
const D = new URL('../data/baked/', import.meta.url),
  read = n => fs.readFileSync(new URL(n, D)),
  meta = JSON.parse(read('terrain.json')),
  raw = (b => new Float32Array(b.buffer, b.byteOffset, b.length / 4))(read('height_2m.f32')),
  cover = read('control_4m.rgba'),
  fresh = () => new Ground(meta, raw.slice(), cover);
const before = fresh(),
  ground = fresh(),
  jumps = park(ground);

test('the four real mounds of Freestyle Land are found in the ground itself', () => {
  assert.equal(jumps.length, 4);
  for (let i = 1; i < 4; i++) {
    const [a, b] = [jumps[i - 1], jumps[i]],
      far = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(far > 60 && far < 90, `${far} m apart`);
  }
});
test('a smooth hill has no jumps', () => {
  const hill = { height: (x, z) => 2000 + z * 0.3 + 3 * Math.sin(z / 60) };
  assert.deepEqual(kickers(hill, { name: '', wide: 8, pts: [[0, 0], [0, -400]] }), []);
});
test('only the ramps change, by less than a man is tall, and there is no step to ride into', () => {
  let changed = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === ground.data[i]) continue;
    changed++;
    assert.ok(Math.abs(raw[i] - ground.data[i]) < 1.9, `${ground.data[i] - raw[i]} m`);
  }
  assert.ok(changed > 100 && changed < 600, `${changed} of the map's squares`);
  for (const k of jumps) {
    for (let u = -k.run - 4; u < -1.5; u += 0.5) {
      const s = ground.sample(k.x + k.dx * u, k.z + k.dz * u),
        rise = Math.atan(s.gx * k.dx + s.gz * k.dz);
      assert.ok(rise < k.angle + 0.03 && rise > -0.45, `${rise} at ${u}`);
    }
    assert.ok(Math.abs(rampAt(k, -k.run) - k.base) < 1e-9);
  }
  assert.equal(before.jump, null);
});
/** Rides at one jump alone: where he leaves the snow, how long he flies, how hard it is. */
const ride = (k, v, line = 0) => {
  const r = new Rider(ground),
    way = Math.atan2(k.dx, -k.dz);
  let from = null,
    fell = false,
    air = 0;
  r.place(k.x - k.dx * 30 - k.dz * line, k.z - k.dz * 30 + k.dx * line, way, v);
  r.onCrash = () => (fell = true);
  for (let i = 0; i < 120 * 9; i++) {
    const u = (r.pos.x - k.x) * k.dx + (r.pos.z - k.z) * k.dz,
      x = k.x + k.dx * (u + 15) - k.dz * line,
      z = k.z + k.dz * (u + 15) + k.dx * line,
      e = Math.atan2(x - r.pos.x, -(z - r.pos.z)) - r.heading,
      was = r.grounded;
    r.input.tuck = 1;
    r.input.steer = was ? Math.max(-0.6, Math.min(0.6, Math.atan2(Math.sin(e), Math.cos(e)) * 2)) : 0;
    r.step(1 / 120);
    if (was && !r.grounded) from = u;
    if (!r.grounded) air += 1 / 120;
    if (!was && r.grounded && air > 0.15) return { from, air, far: u - from, fell };
    if (!was && r.grounded) air = 0;
  }
  return { from: null, air: 0, far: 0, fell };
};
test('at an easy speed every jump lets him fly from its lip and sets him down unhurt', () => {
  for (const k of jumps) {
    const r = ride(k, 15);
    assert.ok(r.from > -2.5 && r.from < 3, `leaves ${r.from} m from the lip at ${k.z}`);
    assert.ok(r.air > 0.5 && r.air < 2.2, `${r.air} s`);
    assert.ok(!r.fell);
  }
});
test('beside the ramp the mound is as it was', () => {
  for (const k of jumps)
    for (const s of [-1, 1]) {
      const x = k.x - k.dz * s * 8.5,
        z = k.z + k.dx * s * 8.5;
      assert.ok(Math.abs(ground.height(x, z) - before.height(x, z)) < 0.05);
      assert.equal(ground.jump(x, z), 0);
    }
});
