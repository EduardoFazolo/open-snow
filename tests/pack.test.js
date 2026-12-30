import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/ground.js';
import { Heights } from '../src/heights.js';

test('the packed ground is the same ground: a millimetre on slopes, a few on cliffs', () => {
  const w = 300, h = 260, make = () => {
    const d = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = 2000 + i * 0.6 - j * 0.35 + 3 * Math.sin(i / 7) * Math.cos(j / 9) + (i > 200 && j > 150 ? 400 : 0);
    return new Ground({ width: w, height: h, step: 2, west: -100, north: 50 }, d, new Uint8Array(w * h));
  };
  const plain = make(), packed = make().pack();
  assert.equal(packed.data, null);
  let gentle = 0, cliff = 0, slope = 0;
  for (let k = 0; k < 40000; k++) {
    const x = -110 + ((k * 0.754877) % 1) * 620, z = 40 + ((k * 0.569840) % 1) * 540, a = { ...plain.sample(x, z) }, b = packed.sample(x, z), off = Math.abs(a.y - b.y);
    if (x > 128 && z > 160) cliff = Math.max(cliff, off);
    else {
      gentle = Math.max(gentle, off);
      slope = Math.max(slope, Math.abs(a.gx - b.gx), Math.abs(a.gz - b.gz));
    }
  }
  assert.ok(gentle < 0.0015, `gentle ${gentle}`);
  assert.ok(cliff < 0.006, `cliff ${cliff}`);
  assert.ok(slope < 0.001, `slope ${slope}`);
  // The same mountain 2400 m higher up, above 4096 m, counted from a height below its valley.
  const high = make(); high.data = high.data.map(v => v + 2400);
  const top = high.at(299, 259); high.pack(4000);
  assert.ok(top > 4800 && Math.abs(high.at(299, 259) - top) < 0.006 && Math.abs(high.sample(0, 60).y - plain.sample(0, 60).y - 2400) < 0.0015);
  for (const [i, j] of [[0, 0], [63, 64], [64, 63], [299, 259], [128, 1]]) assert.ok(Math.abs(plain.at(i, j) - packed.at(i, j)) < 0.006);
});

const w = 300, h = 263, hill = () => Float32Array.from({ length: w * h }, (_, o) => 900 + (o % w) * 0.8 + Math.floor(o / w) * 0.3 + 5 * Math.sin((o % w) / 6) * Math.cos(o / w / 8)),
  meta = { width: w, height: h, step: 2, west: 0, north: 0 };
test('the heights are the same whichever way they come in: in one piece, in crumbs, out of turn, twice', () => {
  const raw = hill(), bytes = new Uint8Array(raw.buffer), all = new Ground(meta, raw.slice(), null).pack();
  const same = g => (assert.ok(g.whole), assert.deepEqual(g.tiles, all.tiles), assert.deepEqual(g.low.data, all.low.data));
  const crumbs = new Heights(meta);
  for (let at = 0, n = 1; at < bytes.length; at += n, n = (n * 7 + 3) % 5001) crumbs.put(at, bytes.subarray(at, at + n));
  same(crumbs);
  const turns = new Heights(meta), P = 30001, order = [2, 0, 1, 1, 5, 4, 0, 3, 7, 6, 10, 9, 8];
  const cup = new Uint8Array(P); // the piece is only good until put returns
  for (const k of order) {
    const piece = bytes.subarray(k * P, (k + 1) * P);
    cup.set(piece);
    turns.put(k * P, cup.subarray(0, piece.length));
    cup.fill(7);
  }
  assert.equal(turns.early.size, 0);
  same(turns);
  const again = new Heights(meta);
  again.put(0, bytes.subarray(0, 99999).map(v => v ^ 1)); // the file changed on the way
  again.begin();
  again.put(0, bytes);
  same(again);
});
test('heights laid anew: the same as if they had been there before the packing, also at the seams of the tiles', () => {
  const raw = hill(), late = new Ground(meta, raw.slice(), null).pack(), first = new Ground(meta, raw, null);
  for (const g of [first, late]) {
    for (const [i, j, y] of [[63, 63, 700], [64, 0, 1000], [65, 130, 905], [0, 262, 1200], [299, 200, 990], [150, 127, 880.25], [100, 100, 930]]) {
      g.lay(i, j, y);
      assert.ok(Math.abs(g.at(i, j) - y) < 1e-4);
    }
    g.settle();
  }
  first.pack();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) assert.ok(Math.abs(first.at(i, j) - late.at(i, j)) < 0.012, `${i} ${j}: ${first.at(i, j)} ${late.at(i, j)}`);
  for (let z = 1; z < 2 * h; z += 3.1) for (let x = 1; x < 2 * w; x += 3.7) assert.ok(Math.abs(first.height(x, z) - late.height(x, z)) < 0.012);
  first.low.data.forEach((v, o) => assert.ok(Math.abs(v - late.low.data[o]) < 0.012));
});
