import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/ground.js';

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
