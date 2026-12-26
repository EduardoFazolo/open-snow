// The lamps handed to the ground (src/snow/lamps.js): whatever reaches snow they still serve is among them, wherever he stands, and nothing jumps when he moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { HANG, Lamps, MOST, REACH } from '../src/snow/lamps.js';

test('every lamp that reaches snow served by single lamps is in the list', { skip: !existsSync('data/baked/lamps.f32') }, () => {
  const b = readFileSync('data/baked/lamps.f32'), points = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), L = new Lamps();
  L.hang(points, () => 1650);
  assert.equal(L.all.length, points.length / 3);
  let was = null;
  for (let s = 0; s < 2000; s++) {
    const x = -6041 + 0.4 * s * 0.4, z = -900 + s; // down through the whole village
    L.gather(x, z);
    const { z: from, w: end } = L.eye.value, n = L.many.value, near = L.near.array.slice(0, n);
    assert.ok(n <= MOST && from < end && end >= 50, `at ${x} ${z} they serve only ${end} m`);
    assert.ok(near.every(l => Math.abs(l.y - 1650 - HANG) < 1e-3));
    const must = L.all.filter(l => Math.hypot(l[0] - x, l[2] - z) < end + REACH - 1e-3).length;
    assert.ok(must <= n, 'a lamp is missing');
    if (was) assert.ok(Math.abs(end - was) < 1.2, 'the reach jumps');
    was = end;
  }
  // Looking north from the avenue: whoever lights a point he sees stays in the list.
  const at = [-6041, -305], s = Math.SQRT1_2, sides = [[s, 0, -s, -s * at[0] + s * at[1]], [-s, 0, -s, s * at[0] + s * at[1]]];
  L.gather(...at, sides);
  const kept = L.near.array.slice(0, L.many.value), { w: end } = L.eye.value;
  assert.ok(kept.length < MOST);
  for (let d = 1; d < end; d += 3) for (let u = -d; u <= d; u += 2) if (Math.hypot(u, d) < end) {
    const x = at[0] + u, z = at[1] - d;
    for (const l of L.all) if (Math.hypot(l[0] - x, l[2] - z) < REACH) assert.ok(kept.some(k => k.x === l[0] && k.z === l[2]), 'a lamp he sees the light of was left out');
  }
  L.gather(0, 0);
  assert.equal(L.many.value, 0);
});
