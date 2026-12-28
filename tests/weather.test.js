import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { days, EVERYDAY, misty } from '../src/weather.js';
import { decodeRide } from '../src/replay/format.js';

test('the misty day films build on keeps its numbers, and free riding starts with it under softer light', () => {
  assert.equal(EVERYDAY, 'misty');
  const { white, fill: sky, glow, sea, back, grade: look, warmth, skylight, ...same } = days.misty;
  assert.deepEqual({ ...misty, ...same }, misty);
  assert.deepEqual([misty.white, misty.fill, misty.glow, misty.sea, misty.back, misty.grade], [1, 1, 0, 0, 0, null]);
  assert.deepEqual([misty.warmth, misty.skylight], [[1, 1, 1], [1, 1, 1]]); // films carry their own colours of sun and sky
  assert.ok(warmth[0] > warmth[2] && skylight[2] < 1); // a warm sun, and no violet in the shade
  assert.ok(white < 1.35 && sky > 1 && glow > 0 && look.contrast < 0); // sunlit snow stays below white, shade on snow is never black
  const { air, mist, pure, high, colour, blue, sun, fill, clouds, grade, snowLine } = misty;
  assert.deepEqual([air, mist, pure, high, colour, blue, sun, fill, clouds, grade, snowLine], [1, 1, 0, 1, 0.8, 0, 1, 1, null, null, 0]);
});
test('a day says something about everything', () => {
  for (const d of Object.values(days)) assert.deepEqual(Object.keys(d), Object.keys(misty));
});
test('films bring the air of their own day', () => {
  const [day] = decodeRide(new Uint8Array(readFileSync('public/films/demo.firn'))).weather;
  assert.ok(day.air > 0 && day.air < 1 && day.clouds);
});
