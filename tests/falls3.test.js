// 200 falls, in four parts that run side by side: how long does the board stay above the hips while he lies on the snow?
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBoards, bySpeed } from '../tools/rider/falls.mjs';
test('the board comes down in falls 100 to 149', () => checkBoards(assert, 100, 150));

test('a hard fall costs more time than a slip, and he does not get up the same way every time', async () => {
  const [slip, crash] = await bySpeed([8, 25], 40), middle = o => o.falls.map(f => f.t).sort((a, b) => a - b)[20]; // 12 falls were a lottery: one group in eight lay over the limit with a true middle of 3.45 s
  assert.ok(middle(slip) < 3.8, `a slip costs ${middle(slip).toFixed(1)} s`);
  assert.ok(middle(crash) > middle(slip) + 1.2, `${middle(slip).toFixed(1)} s after a slip, ${middle(crash).toFixed(1)} s after a crash`);
  const ways = new Set([...slip.falls, ...crash.falls].map(f => f.way));
  assert.ok(ways.size >= 3, `only ${[...ways].join(', ')}`);
});
