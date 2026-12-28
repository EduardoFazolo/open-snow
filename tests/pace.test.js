import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/pace.js';
const HOW = { steps: [0.77, 0.85, 1], first: 1 };
/** n pictures on a screen that shows one every `tick` ms: a picture that takes `ms` waits for the next tick, but the rest of the time is not lost. */
const run = (p, n, ms, tick = 1000 / 120, more) => {
  const said = [];
  let ready = 0, shown = 0;
  for (let i = 0; i < n; i++) {
    ready = Math.max(ready, shown - tick) + (typeof ms === 'function' ? ms(p.share) : ms);
    const at = Math.max(Math.ceil(ready / tick - 1e-6) * tick, shown + tick);
    const a = p.took(at - shown, more); shown = at;
    if (a && a !== 'spare') said.push(a);
  }
  return said;
};
test('95 pictures a second on a screen of 120 Hz keep their sharpness', () => {
  const p = new Pace(HOW);
  assert.deepEqual(run(p, 6000, 10.5), []);
  assert.equal(p.share, 0.85);
});
test('too slow: it goes down, and comes back seconds after the other program has gone', () => {
  const p = new Pace(HOW);
  assert.deepEqual(run(p, 600, 15), ['down']);
  assert.deepEqual(run(p, 1100, 10.5), ['up']);
  assert.equal(p.share, 0.85);
});
test('a single long halt changes nothing', () => {
  const p = new Pace(HOW);
  run(p, 600, 10);
  p.took(180);
  assert.deepEqual(run(p, 400, 10), []);
});
test('room to spare: it gets sharper, and a step that does not hold is tried less and less often', () => {
  const p = new Pace(HOW), cost = s => (s < 1 ? 7 : 14);
  const said = run(p, 24000, cost);
  assert.equal(said[0], 'up');
  assert.ok(said.length <= 12, `${said.length} changes in four minutes`);
  const q = new Pace(HOW);
  run(q, 6000, 7);
  assert.equal(q.share, 1);
});
test('a screen of 60 Hz is not a slow computer', () => {
  const p = new Pace(HOW);
  assert.ok(!run(p, 6000, 9, 1000 / 60).includes('down'));
});
