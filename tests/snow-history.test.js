import test from 'node:test';
import assert from 'node:assert/strict';
import { snowMap, strips } from '../src/replay/snow-history.js';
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
  for (const { data } of day) {
    for (let i = STRIDE; i < data.length; i += STRIDE) {
      for (let k = 0; k < 4; k++) assert.equal(data[i + k], data[i - STRIDE + 4 + k]);
    }
  }
  paths.trim(1500, 1500, 160);
  assert.equal(paths.cells.size, 0);
  paths.trim(0, 0, 160);
  paths.advance();
  assert.equal(paths.cells.size, 1);
  while (paths.upcoming.length) paths.advance();
  assert.deepEqual(paths.collect(...rect, 1), day);
  assert.equal(paths.collect(...rect, 0).length, 0);
});
