// Getting up after a fall, on the real mountain, measured on the skin he is drawn with. All 48 falls: node tools/rider/getup.mjs 48 --list
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../tools/rider/getup.mjs';

test('he gets up without a stall, a jump or a whipping arm, on the snow and not in it', async () => {
  // steep and flat, groomed and deep, slow and fast; the measured worst of all 48 stands behind each number, and what it was before
  for (const i of [0, 4, 9, 14, 20, 28, 34, 37]) {
    const o = await judge(i), late = (l, k) => (l[k] && l[k][1] > 0.25 ? l[k][0] : 0);
    assert.ok(o.time > 1.4 && o.time < 5, `fall ${i}: ${o.time.toFixed(2)} s from lying still to riding`); // 1.55 to 3.82
    assert.ok(o.stall < 0.15, `fall ${i}: nothing moves for ${o.stall.toFixed(2)} s`); // 0.07
    assert.ok(o.pop < 0.075, `fall ${i}: jumps ${(100 * o.pop).toFixed(1)} cm as he begins`); // 5.9, was 13.4
    assert.ok(o.jerk < 6, `fall ${i}: jerks ${o.jerk.toFixed(1)} m/s in one picture, ${o.jerkAt}`); // 5.3, was 7.5
    for (const k of ['elbow0', 'elbow1']) if (o.spin[k]?.[1] < 1) assert.ok(o.spin[k][0] < 15, `fall ${i}: ${k} turns ${o.spin[k][0].toFixed(0)} rad/s`); // 13, was 28
    for (const k of ['seat', 'hand 0', 'hand 1', 'knee 0', 'knee 1', 'board']) assert.ok(late(o.deep, k) < 0.05, `fall ${i}: ${k} ${(100 * late(o.deep, k)).toFixed(1)} cm in the snow`); // 3.9, the board was 51
  }
});
