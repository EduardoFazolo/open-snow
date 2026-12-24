import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { days, EVERYDAY, misty } from '../src/weather.js';

test('the approved misty look keeps its numbers and stays what the game starts with', () => {
  assert.equal(EVERYDAY, 'misty');
  assert.equal(days.misty, misty);
  const { air, mist, pure, high, colour, blue, sun, fill, clouds, grade, snowLine } = misty;
  assert.deepEqual([air, mist, pure, high, colour, blue, sun, fill, clouds, grade, snowLine], [1, 1, 0, 1, 0.8, 0, 1, 1, null, null, 0]);
});
test('a day says something about everything', () => {
  for (const d of Object.values(days)) assert.deepEqual(Object.keys(d), Object.keys(misty));
});
test('films keep the air measured from their own picture', () => {
  const [day] = JSON.parse(readFileSync('tools/replay/weather/r9.json'));
  assert.ok(day.air > 0 && day.air < 1 && day.clouds);
});
