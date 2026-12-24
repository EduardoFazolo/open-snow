import test from 'node:test';
import assert from 'node:assert/strict';
import { SnowHistory, snowMap, strips, closeSpan, midSpan, wideSpan } from '../src/replay/snow-history.js';
import { SnowPaths, STRIDE } from '../src/replay/snow-paths.js';

test('the two new strips cover exactly the part of the window that moved, including negative world positions', () => {
  const n = snowMap().image.width;
  const level = {};
  assert.deepEqual(strips(level, -n, -16), [[-n, -16, n, n]]);
  assert.deepEqual(strips(level, -n, -16), []);
  assert.deepEqual(strips(level, -n + 16, -48), [
    [0, -48, 16, n],
    [-n + 16, -48, n - 16, 32],
  ]);
  assert.deepEqual(strips(level, -n, -16), [
    [-n, -16, 16, n],
    [-n + 16, n - 48, n - 16, 32],
  ]);
  assert.deepEqual(strips(level, 0, -16), [[0, -16, n, n]]);
});

test('the same tracks cross strip boundaries after a seek, in time order and with fewer riders in the morning', () => {
  const g = {
    w: 512,
    west: -512,
    north: -512,
    sample: () => ({ gx: 0, gz: 0.24 }),
    surface: (x, z) => (Math.abs(x) < 35 && Math.abs(z) < 128 ? 1 : 0),
  };
  const lanes = new Float32Array(128 * 128 * 2);
  for (let i = 0; i < lanes.length; i += 2) lanes[i] = ((i / 2) % 128) * 8 - 508;
  const paths = new SnowPaths(g, lanes);
  const rect = [-10, -8, 20, 16];
  const day = paths.collect(...rect, 1);
  const morning = paths.collect(...rect, 0.5);
  assert.ok(day.length > 100 && morning.length > 0 && morning.length < day.length);
  assert.deepEqual(
    morning,
    day.filter(p => p.age < 0.5),
  );
  assert.ok(day.every((p, i) => !i || p.age >= day[i - 1].age));
  const edge = paths.collect(-2, -8, 4, 16, 1);
  assert.ok(edge.length > 20 && edge.every(p => day.includes(p)));
  assert.ok(day.some(p => p.data[12] === 0) && day.some(p => p.data[12] > 0));
  let light = 0,
    hard = 0,
    sweeps = 0,
    stops = 0;
  for (const { data } of day) {
    for (let i = 0; i < data.length; i += STRIDE) {
      const width = 2 * data[i + 7];
      const load = data[i + 9];
      const step = data[i + 15];
      assert.ok(width > 0 && width <= 2.1);
      if (load < 0.2) light++;
      if (load > 0.9) hard++;
      if (width >= 0.5 && load > 0.5) sweeps++;
      if (step < 0) {
        assert.equal(i + STRIDE, data.length);
        stops++;
      }
      assert.equal(Math.abs(step), i / STRIDE + 1);
    }
    for (let i = STRIDE; i < data.length; i += STRIDE) {
      assert.equal(data[i + 8], data[i - STRIDE + 9]);
      assert.equal(data[i + 10], data[i - STRIDE + 11]);
      for (let k = 0; k < 4; k++) assert.equal(data[i + k], data[i - STRIDE + 4 + k]);
    }
  }
  assert.ok(light > hard && hard > 0);
  assert.ok(sweeps > 0 && stops > 0);
  paths.trim(1500, 1500, 160);
  assert.equal(paths.cells.size, 0);
  paths.trim(0, 0, 160);
  paths.advance();
  assert.equal(paths.cells.size, 1);
  while (paths.upcoming.length) paths.advance();
  assert.deepEqual(paths.collect(...rect, 1), day);
  assert.equal(paths.collect(...rect, 0).length, 0);
});

test('overlapping updates can wait one frame inside the unused border, but a seek redraws every map', () => {
  const history = Object.create(SnowHistory.prototype);
  const n = snowMap().image.width;
  history.levels = [closeSpan, midSpan, wideSpan].map(span => ({ pixel: span / n }));
  history.paths = { advance() {}, trim() {} };
  const drawn = [];
  history.draw = level => drawn.push(history.levels.indexOf(level));
  const go = x => {
    history.follow({ x, z: 0 }, {});
    return drawn.splice(0);
  };
  assert.deepEqual(go(0), [0, 1, 2]);
  assert.deepEqual(go(0.35), [0]);
  assert.deepEqual(go(0.35), [1]);
  assert.deepEqual(go(0.35), []);
  assert.deepEqual(go(1.6), [0, 1]);
  assert.deepEqual(go(1.6), [2]);
  assert.deepEqual(go(-1000), [0, 1, 2]);
  assert.deepEqual(go(-1000), []);
});
