import test from 'node:test';
import assert from 'node:assert/strict';
import { Bending } from '../src/resort/bend.js';
const ride = (speed, aside = 0, height = 0, fps = 60) => {
  const b = new Bending(),
    p = { x: aside, y: height, z: -5 },
    seen = [];
  let hits = 0,
    speedAt = 0,
    most = 0,
    back = 0;
  b.plant(new Float32Array([0, 0, 0, 1, 40, 0, 0, 1]), 2);
  for (let i = 0; i < 6 * fps; i++) {
    p.z += speed / fps;
    const h = b.push(p, 1 / fps);
    if (h) (hits++, (speedAt = h.speed));
    const l = b.live.get(0),
      lean = l?.z ?? 0;
    most = Math.max(most, Math.hypot(l?.x ?? 0, lean));
    back = Math.min(back, lean);
    seen.push(lean);
  }
  return { hits, speedAt, most, back, seen, live: b.live.size };
};
test('a pole is pushed over the way he rides, once, and stands again', () => {
  for (const speed of [4, 9, 15, 28])
    for (const fps of [30, 60, 120]) {
      const r = ride(speed, 0.02, 0, fps);
      assert.equal(r.hits, 1);
      assert.ok(Math.abs(r.speedAt - speed) < 0.1 * speed, `${r.speedAt} at ${speed}`);
      assert.ok(r.most > 0.6 && r.most < 1.56, `leans ${r.most} at ${speed}`);
      assert.ok(r.back < -0.1 && r.back > -0.9, `swings back ${r.back} at ${speed}`);
      assert.equal(r.live, 0);
    }
});
test('a pole he only brushes gives a little, one he passes or jumps over not at all', () => {
  const soft = ride(12, 0.28);
  assert.equal(soft.hits, 1);
  assert.ok(soft.most > 0.02 && soft.most < 0.8, `${soft.most}`);
  assert.equal(ride(12, 0.6).most, 0);
  assert.equal(ride(12, 0, 2.2).most, 0);
});
test('standing next to a pole or being set down elsewhere moves nothing', () => {
  const b = new Bending();
  b.plant(new Float32Array([0, 0, 0, 1]), 1);
  b.push({ x: 0, y: 0, z: -200 }, 1 / 60);
  assert.equal(b.push({ x: 0, y: 0, z: 200 }, 1 / 60), null);
  assert.equal(b.live.size, 0);
  for (let i = 0; i < 60; i++) b.push({ x: 0.5, y: 0, z: 200 }, 1 / 60);
  assert.equal(b.live.size, 0);
});
