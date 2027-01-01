// The lamps handed to the ground (src/snow/lamps.js): whatever reaches snow they still serve is among them, wherever he stands, and nothing jumps when he moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Lamps, MOST } from '../src/snow/lamps.js';
import { chalets } from '../src/resort/farlamps.js';
import { lampsOut } from '../tools/resort/measured.mjs';
import { HIGH, LAMPS, LOW, REACH, head, level, read } from '../src/resort/lampfile.js';

const file = n => { const b = readFileSync(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, real = existsSync('data/baked/lamps.f32');

test('every lamp that reaches snow served by single lamps is in the list', { skip: !real }, () => {
  const list = read(file('mountains/les-2-alpes/town/lamps.bin')), L = new Lamps();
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
test('every square round the eye knows all the lamps whose light reaches into it', () => {
  const L = new Lamps(), dice = (i, n) => (Math.imul(i + 7, 2654435761) >>> 0) % n; // the same lamps every time
  for (let i = 0; i < 60; i++) L.all.push([100 + dice(i, 160), 1657, -300 + dice(i + 900, 160), i % 2]);
  for (const [x, z] of [[180, -220], [101.3, -299.2], [97, -140]]) {
    L.gather(x, z);
    const near = L.near.array.slice(0, L.many.value), asked = (a, b) => { const k = 16 * (Math.floor((b - z) / 12) + 8) + Math.floor((a - x) / 12) + 8; return L.cells.array[k >> 2].getComponent(k & 3); };
    assert.ok(near.length > 8);
    let most = 0;
    for (let a = x - 95; a < x + 95; a += 3.7) for (let b = z - 95; b < z + 95; b += 3.7) {
      const bits = asked(a, b); most = Math.max(most, bits.toString(2).replaceAll('0', '').length);
      near.forEach((l, i) => { if (Math.hypot(l.x - a, l.z - b) < REACH) assert.ok((bits >>> i) & 1, `lamp ${i} is not asked at ${a} ${b}`); });
    }
    assert.ok(most < near.length, 'every square asks every lamp: nothing is saved');
  }
});
test('the survey keeps its lamps; high ones hang over a main street, low ones stand between them', { skip: !real }, () => {
  const was = new Float32Array(file('data/baked/lamps.f32')), list = read(file('mountains/les-2-alpes/town/lamps.bin')), n = was.length / 3, high = list.filter(l => l.kind === HIGH);
  assert.ok(list.length >= n && list.length < n + 200);
  const moved = lampsOut(was.slice()); // on the streets that were measured they stand where the asphalt ends (tools/resort/measured.mjs)
  for (let i = 0; i < n; i++) assert.ok(list[i].x === moved[3 * i] && list[i].z === moved[3 * i + 2]);
  assert.ok(list.every(l => l.kind === HIGH || l.kind === LOW) && high.length > 200);
  high.forEach((l, i) => high.slice(0, i).forEach(o => assert.ok(Math.hypot(l.x - o.x, l.z - o.z) >= 19.9)));
  const pair = l => high.some(h => h.x === l.x && h.z === l.z); assert.ok(list.slice(n).filter(pair).length > 5); // globes half way up a high post
  list.slice(n).forEach((l, i) => { assert.equal(l.kind, LOW); if (!pair(l)) list.slice(0, n + i).forEach(o => assert.ok(Math.hypot(l.x - o.x, l.z - o.z) > 10.9, 'two lamps side by side')); });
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
test('a far window shines only on the wall of a real house, never up where only stations stand', { skip: !real }, () => {
  const boxes = new Float32Array(file('data/baked/buildings.box.f32')), at = chalets(boxes, () => 1650);
  assert.ok(at.length / 4 > 2000 && at.length / 4 < 8000);
  assert.deepEqual(at, chalets(boxes, () => 1650));
  assert.equal(chalets(boxes, () => 2300).length, 0);
  for (let i = 0; i < at.length; i += 40) {
    let near = false;
    for (let k = 0; k < boxes.length && !near; k += 6) { const [x, z, a, w, d] = boxes.subarray(k, k + 5), c = Math.cos(a), s = Math.sin(a), u = Math.abs((at[i] - x) * c + (at[i + 2] - z) * s) - w, v = Math.abs((at[i + 2] - z) * c - (at[i] - x) * s) - d; near = Math.abs(Math.max(u, v) - 0.1) < 0.01; }
    assert.ok(near, 'a window in the air');
  }
});
