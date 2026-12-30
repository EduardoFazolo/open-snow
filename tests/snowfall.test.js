import test from 'node:test';
import assert from 'node:assert/strict';
import { between, days, seeThrough } from '../src/weather.js';
import { rooms } from '../src/indoors.js';

test('it snows on one day only, the last in the order', () => {
  assert.equal(Object.keys(days).at(-1), 'snowing');
  assert.deepEqual(Object.keys(days).filter(k => days[k].snowing), ['snowing']);
});
test('from one day to snowfall every number goes its way without a jump, and the air closes in even steps', () => {
  const { misty: a, snowing: b } = days;
  assert.deepEqual(Object.keys(between(a, b, 0.5)).sort(), Object.keys(b).sort());
  for (const key in b) if (typeof b[key] === 'number') {
    assert.ok(Math.abs(between(a, b, 0)[key] - a[key]) < 1e-9, key);
    assert.ok(Math.abs(between(a, b, 1)[key] - b[key]) < 1e-9, key);
  }
  const air = [0, 0.25, 0.5, 0.75, 1].map(f => between(a, b, f).air),
    steps = air.slice(1).map((v, i) => v / air[i]);
  assert.ok(Math.max(...steps) / Math.min(...steps) < 1.001);
  assert.ok(between(b, days.bright, 0.5).grade.contrast < 0);
});
test('from above one sees through the snowfall, beside him not, and on other days nothing changes', () => {
  assert.equal(seeThrough(days.snowing, 3), days.snowing.air);
  assert.ok(seeThrough(days.snowing, 3000) < days.snowing.air / 20);
  for (const k of ['misty', 'clear', 'bright', 'sea']) assert.equal(seeThrough(days[k], 3000), days[k].air);
});
test('no snow in his cabin nor in a hall close by; far halls do not count', () => {
  const hall = x => ({ ua: -4, ub: 6, rear: -10, far: 20, floor: 100, ceil: 106, side: [1, 0], place: (u, v) => [x + u, v] }),
    eye = { x: 0, y: 102, z: 0 },
    own = { at: [0, 100, 0], axis: [1, 0], half: [1, 1, 1] },
    [h] = rooms(eye, null, [hall(500), hall(5)]);
  assert.deepEqual(h.at, [6, 103, 5]);
  assert.deepEqual([h.half[0], h.half[2]], [5, 15]);
  assert.equal(rooms(eye, own, [hall(5), hall(9)]).length, 2);
  assert.equal(rooms(eye, own, [])[0], own);
});
