// 200 falls, in four parts that run side by side: how long does the board stay above the hips while he lies on the snow?
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBoards, armThroughLeg, seatUp, tumbles } from '../tools/rider/falls.mjs';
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
  // One worst fall of forty is luck: of 480 falls 1 to 2 of a hundred come over 0.31 m, whatever pose he falls out of. So: seldom, and never standing on it.
  assert.ok(all.length >= 20 && all.filter(h => h > 0.3).length <= 0.08 * all.length && all.at(-1) < 0.4, all.map(h => h.toFixed(2)).join(' ')); // m; once 0.40 on the real hill
});

test('tumbling over his feet he folds and rolls on, or catches it and rides away: he never stands there and drops', async () => {
  const all = await tumbles(140, 140), stood = all.filter(o => o.stood > 0.3), caught = all.filter(o => o.caught);
  assert.ok(stood.length <= 4, `${stood.length} of ${all.length} stand for a moment: ${stood.map(o => `${o.k}: ${o.stood.toFixed(2)} s`).join(', ')}`); // 20 of 140 before his knees gave way
  assert.ok(caught.length, 'nobody ever catches it'); // rare: 8 of the falls 0 to 400, by luck none of the first 140
  assert.ok(caught.every(o => o.speed > 1), caught.map(o => o.speed.toFixed(1)).join(' ')); // m/s: he rides away with it
});
