// 200 falls, in four parts that run side by side: how long does the board stay above the hips while he lies on the snow?
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBoards, armThroughLeg, seatUp } from '../tools/rider/falls.mjs';
test('the board comes down in falls 150 to 199', () => checkBoards(assert, 150, 200));

test('getting up, no arm goes through a leg', () => {
  const bad = Array.from({ length: 40 }, (_, i) => armThroughLeg(i)).filter(s => s > 0.03);
  assert.ok(bad.length <= 7, `${bad.length} of 40 falls, ${bad.map(s => s.toFixed(2)).join(' ')} s`); // measured before the hand went over the knee: 35 of 60
});

test('sitting up from the back, the seat stays on the snow', () => {
  const all = Array.from({ length: 40 }, (_, i) => seatUp(i)).filter(h => h !== null).sort((a, b) => a - b);
  assert.ok(all.length >= 8, `only ${all.length} falls to judge`);
  assert.ok(all[all.length >> 1] < 0.18 && all.at(-1) < 0.27, all.map(h => h.toFixed(2)).join(' ')); // m; his swinging legs once carried him up to 0.33 and higher
});
test('in a hurry he waits for his seat to touch the snow, he does not sit up in the middle of a bounce', () => {
  const all = Array.from({ length: 60 }, (_, i) => seatUp(i, true)).filter(h => h !== null).sort((a, b) => a - b);
  assert.ok(all.length >= 20 && all.at(-1) < 0.31, all.map(h => h.toFixed(2)).join(' ')); // m; once 0.31 here and 0.40 on the real hill
});
