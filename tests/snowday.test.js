import test from 'node:test';
import assert from 'node:assert/strict';
import { filmSnow, SnowDay } from '../src/snowday.js';
import { decodeRide, encodeRide } from '../src/replay/format.js';

const afternoon = filmSnow(14);

test('the afternoon surface is lazy, reversible and leaves the underlying mountain paint intact', () => {
  const level = [{ x: 9 }, { x: 7 }];
  const snow = new SnowDay({ paint: { level } });
  const morning = snow.state;
  assert.deepEqual(filmSnow(8), morning);
  assert.ok(filmSnow(12).tracked > 0 && filmSnow(12).tracked < 1);
  assert.equal(snow.bed.value.image.width, 1);
  snow.set(afternoon);
  assert.ok(snow.bed.value.image.width > 1);
  assert.deepEqual(
    level.map(l => l.x),
    [9, 7],
  );
  const bed = snow.bed.value;
  const cached = (snow.history = { levels: [{ x: 4 }, { x: 5 }] });
  level[0].x = 3;
  snow.set({ tracked: 1.5, fresh: -1 });
  assert.equal(level[0].x, 3);
  assert.deepEqual(snow.state, afternoon);
  snow.set({ fresh: 0.5, lumps: NaN });
  assert.deepEqual(snow.state, { ...afternoon, fresh: 0.5 });
  assert.equal(snow.bed.value, bed);
  assert.equal(cached.levels[0].x, 4);
  snow.set({ tracked: 0.5 });
  assert.deepEqual(
    cached.levels.map(l => l.x),
    [null, null],
  );
  snow.set(morning);
  assert.deepEqual(snow.state, morning);
});

test('a ride can carry all four snow settings separately from its camera and hour', () => {
  const ride = { duration: 1, snowDay: afternoon, tracks: { hour: { hz: 1, values: [11, 12] } } };
  assert.deepEqual(decodeRide(encodeRide(ride)).snowDay, afternoon);
});
