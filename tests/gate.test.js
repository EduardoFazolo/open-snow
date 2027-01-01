import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedRatios } from '../tools/check/clock.mjs';

test('a missing time gives neither build a free picture and leaves other pairs in order', () => {
  // The clock returns NaN, the browser sends it as null.
  const old = JSON.parse(JSON.stringify([2, NaN, 3, 4, 5, 7]));
  const now = JSON.parse(JSON.stringify([3, 5, NaN, 2, NaN, 7]));
  assert.deepEqual(pairedRatios(old, now), [1.5, 0.5, 1]);
  assert.deepEqual(pairedRatios(now, old), [2 / 3, 2, 1]);
  assert.deepEqual(pairedRatios([0, 2, Infinity, NaN], [1, 0, 1, 1]), []);
});
