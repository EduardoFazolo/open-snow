import test from 'node:test';
import assert from 'node:assert/strict';
import { between, days, seeThrough } from '../src/weather.js';
import { LAYERS, developed, rooms, wrap } from '../src/snowfall.js';

test('it snows on one day only, the last in the order', () => {
  assert.equal(Object.keys(days).at(-1), 'snowing');
  assert.deepEqual(Object.keys(days).filter(k => days[k].snowing), ['snowing']);
});
test('a place in the box stays in it, also west and north of the middle of the map', () => {
  for (const { box } of LAYERS)
    for (const x of [-8093.37, -box, -0.001, 0, 0.5, box, 12000.1]) {
      const w = wrap(x, box), k = (x - w) / box;
      assert.ok(w >= 0 && w < box);
      assert.ok(Math.abs(k - Math.round(k)) < 1e-6);
    }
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
test('a flake is drawn as the camera draws: brighter light is brighter, grey stays grey, and a night with the camera open is not black', () => {
  const grey = [0.02, 0.18, 0.5, 1.5, 6].map(v => developed([v, v, v]));
  for (const c of grey) assert.ok(Math.max(...c) - Math.min(...c) < 0.02);
  for (let i = 1; i < grey.length; i++) assert.ok(grey[i][1] > grey[i - 1][1]);
  assert.ok(grey[4][1] > 0.93 && grey[4][1] <= 1);
  assert.ok(developed([0.32, 0.33, 0.36])[1] > 0.5);
  const [r, , b] = developed([0.4, 0.3, 0.2]);
  assert.ok(r > b);
});
