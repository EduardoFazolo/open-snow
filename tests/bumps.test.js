import test from 'node:test';
import assert from 'node:assert/strict';
import { Bumps } from '../src/wobble/bumps.js';
import { drift } from '../src/wobble/drift.js';

const run = { surface: (x, z, k) => (k ? 0 : 1) }; // a groomed run, no rock
function ride(kmh, fps, used, secs = 60) {
  const b = new Bumps(), v = kmh / 3.6, r = { pos: { x: -3980, z: 695 }, vel: { length: () => v }, skid: 0 }, dt = 1 / fps, blows = []; let over = 0, last = -9, raised = 0;
  for (let t = 0; t < secs; t += dt) {
    r.pos.z -= v * dt; r.pos.x += 0.2 * v * dt;
    // as `carries` in src/wobble/game.js has it: the board lies on three places along its length and takes them up in 70 cm of way
    const { x, z } = r.pos, goal = [-0.55, 0, 0.55].reduce((h, a) => h + drift(x + 0.2 * a, z - 0.98 * a, 0), 0) / 3;
    raised += (goal - raised) * (t ? 1 - Math.exp(-(3 + v / 0.7) * dt) : 1);
    b.step(dt, raised, t < 0.5, r, run, used);
    over = Math.max(over, Math.abs(b.over));
    if (b.knock) { assert.ok(t - last > 0.19, 'two blows on top of each other'); last = t; blows.push(b.knock); }
  }
  return { rate: blows.length / secs, hard: Math.max(0, ...blows), over };
}
test('the bumps of a run are felt at speed, hardly when rolling, and alike at any speed of the pictures', () => {
  for (const fps of [30, 60, 120]) {
    const slow = ride(8, fps, 1), fast = ride(50, fps, 1);
    assert.ok(slow.rate < 0.6, `${fps}: ${slow.rate} a second when rolling`);
    assert.ok(fast.rate > 1.2 && fast.rate < 4.2, `${fps}: ${fast.rate} a second at 50 km/h`);
    assert.ok(fast.hard <= 1 && fast.over < 0.2, `${fast.hard} ${fast.over}`);
  }
});
test('in the air and after being set down elsewhere nothing knocks', () => {
  const b = new Bumps(), r = { pos: { x: 0, z: 0 }, vel: { length: () => 14 }, skid: 0 };
  for (let i = 0; i < 90; i++) { r.pos.x += 0.23; b.step(1 / 60, 0.3 * Math.sin(i), true, r, run, 1); assert.equal(b.knock, 0); }
  b.step(1 / 60, 5, false, r, run, 0);
  assert.ok(Math.abs(b.over) < 0.01);
});
test('a rounded rise presses once, a flat run and a turn never', () => {
  for (const fps of [30, 60, 120]) {
    const b = new Bumps(), r = { pos: { x: 0, z: 0 }, vel: { length: () => 14 }, skid: 0, load: 1 }, got = [];
    for (let t = 0; t < 12; t += 1 / fps) { r.load = 1 + (t % 4 > 2 && t % 4 < 2.6 ? 1.1 * Math.sin(((t % 4) - 2) / 0.6 * Math.PI) : 0); b.step(1 / fps, 0, false, r, run, 0); if (b.heave) got.push(t % 4); }
    assert.equal(got.length, 3, `${fps}: ${got}`); assert.ok(got.every(t => t > 2.2 && t < 2.6), `${fps}: ${got}`);
  }
});
