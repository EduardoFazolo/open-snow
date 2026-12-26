// The real needles of the nearest boughs: do they stand on the same twigs as the pictures, and does every sheet find its own?
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grow, table, ROWS, SPAN } from '../src/trees/needles.js';

const read = f => readFileSync(new URL('../public/trees/' + f, import.meta.url)), plan = JSON.parse(read('forest.json')), shoots = JSON.parse(read('shoots.json')), raw = read('forest.bin'), bin = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  part = (n, A) => new A(bin, ...plan.parts[n]), made = table(shoots, plan.boughs, { P: part('pos', Int16Array), UV: part('uv', Uint16Array), what: part('mix', Uint8Array), size: plan.size });

test('every evergreen bough finds the twig of each of its sheets, the others keep their pictures', () => {
  plan.boughs.forEach((b, i) => {
    const mine = shoots[b.species] && !b.name.startsWith('dead');
    assert.equal(made.book[i][1] > 0, !!mine, b.name);
    if (mine) assert.ok(made.book[i][1] <= 192, `${b.name}: ${made.book[i][1]} twigs`);
  });
});
test('sheets bend smoothly and are as wide as their twig', () => {
  const D = made.data;
  for (const [first, count] of made.book) for (let c = first; c < first + count; c++) {
    const at = i => D.subarray((c * SPAN + i) * 4, (c * SPAN + i) * 4 + 4);
    for (let i = 0; i < ROWS; i++) { const l = Math.hypot(...at(i * 2 + 1).subarray(0, 3)); assert.ok(l > 0.3 && l < 2.5, `scale ${l}`); }
    assert.ok(Math.abs(at(0)[3]) < 1, `fold ${at(0)[3]}`);
    assert.ok(at(6)[3] >= 0 && at(6)[3] < made.twigs.length);
  }
});
test('needles start on a shoot, are as long as the recipe says and stand all round it', () => {
  for (const name in shoots) for (const t of shoots[name].twigs) {
    const { needles, wood } = grow(shoots[name], t), L = shoots[name].leaf.length;
    let up = 0;
    for (const n of needles) {
      const l = Math.hypot(n[4], n[5], n[6]);
      assert.ok(l > L * 0.3 && l < L * 1.7, `${name}: ${l}`);
      const near = Math.min(...wood.map(w => { const d = [4, 5, 6].map(i => w[i]), q = [0, 1, 2].map(i => n[i] - w[i]), s = Math.min(Math.max((d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0), 1); return Math.hypot(...q.map((v, i) => v - d[i] * s)); }));
      assert.ok(near < 2e-4, `${near} m off its shoot`);
      if (Math.abs(n[5]) > l * 0.35) up++;
    }
    assert.ok(up > needles.length * 0.25, `${name}: ${up} of ${needles.length} leave the plane`);
  }
});
test('the same numbers at every start, and little memory', () => {
  const a = grow(shoots.pine, shoots.pine.twigs[0]), b = grow(shoots.pine, shoots.pine.twigs[0]);
  assert.deepEqual(a, b);
  assert.ok(made.data.byteLength < 700e3, `${made.data.byteLength} bytes`);
});
