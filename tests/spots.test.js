import test from 'node:test';
import assert from 'node:assert/strict';
import { anyNear, gun } from '../src/people/spots.js';

test('looking up what stands near gives the same answers as going through all of it, also after more has come', () => {
  let n = 7;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647, place = () => ({ x: rnd() * 160 - 80, z: rnd() * 160 - 80 }), list = Array.from({ length: 300 }, place);
  let yes = 0;
  for (let i = 0; i < 6000; i++) {
    if (i === 3000) list.push(...Array.from({ length: 200 }, place));
    const { x, z } = place(), r2 = [1.7, 2, 7, 9, 16][i % 5], all = list.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < r2);
    assert.equal(anyNear(list, gun, x, z, r2), all);
    yes += all;
  }
  assert.ok(yes > 300 && yes < 5700);
});
