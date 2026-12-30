// The camera of the fast map (site/map/eye.js) without a page: wherever it flies, at whatever pace the pictures come, its place is a number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Eye } from '../site/map/eye.js';
const make = () => {
  const e = new Eye({ style: {}, addEventListener() {} }, (x, z) => 1800 + 500 * Math.sin(x / 900) * Math.cos(z / 700), [-9000, -9000, 9000, 9000]);
  e.size(1080, 2560);
  e.set({ x: 0, z: 0, d: 9000, a: 0.4, p: 0.52 });
  return e;
};
globalThis.addEventListener ??= () => {}; // the keys of a page

test('a flight never loses the camera, not even in its last moment', () => {
  // Just before the end the way flown is 1.0000000000000002 of the whole: a root of what is left was no number, and the picture stayed empty ever after.
  let over = 0;
  for (let i = 0; i < 4000; i++) {
    const e = make(), to = 1 - i * 2.5e-9; // prettier-ignore
    e.fly({ x: 1500, z: -900, d: 4200, a: 1.2, p: 0.62 }, 1);
    e.flight.t = to;
    const w = to ** 3 * (to * (to * 6 - 15) + 10);
    if (w > 1) over++;
    e.update(0);
    e.update(0.016);
    assert.ok([e.x, e.y, e.z, e.raised, e.now.x, e.now.y, e.now.z, e.now.d].every(Number.isFinite), `at ${to}`);
  }
  assert.ok(over > 0, 'the moment that went wrong is among them');
});
test('at any pace of the pictures it arrives where it was sent', () => {
  for (const dt of [0.004, 1 / 120, 1 / 60, 0.033, 0.05]) {
    const e = make();
    e.fly({ x: 1500, z: -900, d: 4200, a: 1.2, p: 0.62 }, 2.2);
    for (let t = 0; t < 4; t += dt) e.update(dt);
    assert.ok(!e.flight && Math.hypot(e.now.x - 1500, e.now.z + 900) < 1 && Math.abs(e.now.d - 4200) < 1);
  }
});
