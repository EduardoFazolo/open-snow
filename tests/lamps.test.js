// The lamps handed to the ground (src/snow/lamps.js): whatever reaches snow they still serve is among them, wherever he stands, and nothing jumps when he moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Lamps, MOST } from '../src/snow/lamps.js';
import { HIGH, LAMPS, LOW, REACH, head, level, read } from '../src/resort/lampfile.js';

const file = n => { const b = readFileSync(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, real = existsSync('data/baked/lamps.f32');

test('every lamp that reaches snow served by single lamps is in the list', { skip: !real }, () => {
  const list = read(file('public/resort/lamps.bin')), L = new Lamps();
  L.hang(list, () => 1650);
  assert.equal(L.all.length, list.length);
  let was = null;
  for (let s = 0; s < 2000; s++) {
    const x = -6041 + 0.4 * s * 0.4, z = -900 + s; // down through the whole village
    L.gather(x, z);
    const { z: from, w: end } = L.eye.value, n = L.many.value, near = L.near.array.slice(0, n);
    assert.ok(n <= MOST && from < end && end >= 50, `at ${x} ${z} they serve only ${end} m`);
    assert.ok(near.every(l => Math.abs(l.y - 1650 - LAMPS[l.w].hang) < 1e-3));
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
test('the survey keeps its lamps; high ones hang over a main street, low ones stand between them', { skip: !real }, () => {
  const was = new Float32Array(file('data/baked/lamps.f32')), list = read(file('public/resort/lamps.bin')), n = was.length / 3, high = list.filter(l => l.kind === HIGH);
  assert.ok(list.length >= n && list.length < n + 200);
  for (let i = 0; i < n; i++) assert.ok(list[i].x === was[3 * i] && list[i].z === was[3 * i + 2]);
  assert.ok(list.every(l => l.kind === HIGH || l.kind === LOW) && high.length > 200);
  high.forEach((l, i) => high.slice(0, i).forEach(o => assert.ok(Math.hypot(l.x - o.x, l.z - o.z) >= 19.9)));
  list.slice(n).forEach((l, i) => { assert.equal(l.kind, LOW); list.slice(0, n + i).forEach(o => assert.ok(Math.hypot(l.x - o.x, l.z - o.z) > 10.9, 'two lamps side by side')); });
  const [x, y, z] = head({ x: 10, z: 20, a: Math.PI / 2, kind: HIGH }, () => 100);
  assert.ok(x > 11 && Math.abs(z - 20) < 1e-9 && y === 100 + LAMPS[HIGH].hang);
});
test('the snow at the foot of a lamp is lit, not burnt, and the light ends softly', () => {
  for (const kind of [HIGH, LOW]) {
    const [least, most] = kind === HIGH ? [1.2, 2.2] : [0.08, 0.4]; // the reference walk: 250 208 144 under an orange lamp, a small pale pool at a globe
    assert.ok(level(kind, 0) > least && level(kind, 0) < most, `${kind}: ${level(kind, 0)}`);
    for (let r = 0; r < REACH + 2; r += 0.5) assert.ok(level(kind, r) >= level(kind, r + 0.5));
    assert.equal(level(kind, REACH), 0);
  }
  assert.ok(level(HIGH, 0) > 6 * level(HIGH, 12), 'the hood gathers the light: dark between the lamps');
});
