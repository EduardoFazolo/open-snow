// The clouds in plain numbers: their shapes, where they stand, what they know of a mountain, and the way back from a finished picture to light.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.GPUTextureUsage ??= {};
globalThis.GPUBufferUsage ??= {};
globalThis.location ??= new URL('http://localhost/');
globalThis.fetch = async url => new Response(readFileSync('.' + new URL(url, location).pathname));
const { CLEAR, LOBES, apart, boxes, lie, lobes, packed, quilt, strew } = await import('../src/clouds/forms.js'),
  { REACH, TILES, walk } = await import('../src/clouds/heaps.wgsl.js'),
  look = readFileSync('src/wobble/look.js', 'utf8');
const wide = 32000,
  here = [-2400, -300],
  sky = { here, wide, scale: 800, foot: 3760, seed: 5 },
  sea = { wide, scale: 450, foot: 1090 };

test('a form has its lobes, always the same ones, inside its box', () => {
  for (const kind of ['heaped', 'sea'])
    for (const seed of [18, 29, 40, 51]) {
      const { out, n } = lobes(kind, seed), { span, middle } = boxes[kind];
      assert.ok(n > 100 && n <= LOBES, `${kind} ${seed}: ${n} lobes`);
      assert.deepEqual(out, lobes(kind, seed).out);
      for (let i = 0; i < n; i++) {
        const [x, y, z, , a, b, c] = out.subarray(i * 8, i * 8 + 8);
        assert.ok(a > 0 && b > 0 && c > 0);
        if (kind === 'heaped') assert.ok(Math.abs(x) < span[0] / 2 && Math.abs(y - middle) < span[1] / 2 && Math.abs(z) < span[2] / 2, `lobe ${i} of ${seed} outside`);
      }
    }
});
test('no square of the sky has more clouds than it can remember, whatever the dice say', () => {
  for (const seed of [5, 1, 2, 3, 4]) assert.equal(packed(strew({ ...sky, seed }), { wide, tiles: TILES, reach: REACH }).lost, 0, `seed ${seed}`);
  assert.equal(packed(quilt(sea), { wide, tiles: TILES, reach: REACH }).lost, 0);
});
test('every cloud is known to the square it stands in', () => {
  const all = strew(sky), { lists, clouds } = packed(all, { wide, tiles: TILES, reach: REACH });
  assert.equal(clouds.length, all.length * 12);
  all.forEach((c, i) => {
    const [x, z] = c.at.map(v => Math.floor(((((v + wide / 2) % wide) + wide) % wide) / (wide / TILES))), t = x + z * TILES;
    assert.ok(lists.subarray(t * REACH, (t + 1) * REACH).includes(i + 1), `cloud ${i}`);
  });
});
test('where he starts the noon sun is free of large clouds', () => {
  for (const c of strew(sky)) {
    const x = c.at[0] - here[0], z = c.at[1] - here[1];
    assert.ok(!(z > 1200 && Math.abs(x) < z * 0.9 && Math.hypot(x, z) < 9500 && c.k > 0.2), `a cloud of ${c.k.toFixed(2)} at ${c.at}`);
  }
});
test('how far the next run is: as if every point had asked every place', () => {
  const places = Array.from({ length: 60 }, (_, i) => [((i * 2654.435) % 9000) - 6000, ((i * 1610.612) % 7000) - 2000]), far = apart(places, 32768), cell = 32768 / CLEAR;
  for (let i = 7; i < far.length; i += 911) {
    const x = ((i % CLEAR) + 0.5) * cell - 16384, z = (Math.floor(i / CLEAR) + 0.5) * cell - 16384;
    assert.ok(Math.abs(far[i] - Math.min(...places.map(p => Math.hypot(p[0] - x, p[1] - z)))) < cell, `${x}, ${z}`);
  }
});
test('a mountain says how high its runs go, and a run nobody skis down does not count', () => {
  const ground = { height: (x, z) => 2000 + x * 0.1 }, run = (kind, a, b) => ({ kind, pts: Array.from({ length: 201 }, (_, i) => [a + ((b - a) * i) / 200, 0]) }),
    l = lie(ground, { pistes: [run('downhill', 9000, 1000), run('nordic', -9000, 0)], lifts: [] }, 32768);
  assert.ok(l.top === 2900 && l.low >= 2100 && l.low < 2130, `${l.low} to ${l.top}`);
  assert.equal(l.clear.length, CLEAR * CLEAR);
});
test('the way back through the camera ends where it began', () => {
  // the curve of the game (wbSqueeze) and what the clouds make of it: both must be changed together
  assert.match(look, /let y = min\(vec3<f32>\(1\.0\), by\.z \* x \/ \(x \+ by\.y\)\)/);
  assert.match(walk, /pow\(y \* H\.by\.y \/ \(H\.by\.z - y\), vec3<f32>\(1\.0 \/ H\.by\.x\)\)/);
  const by = [1.25, 0.42, 1.05], there = c => { const x = c ** by[0], y = Math.min(1, (by[2] * x) / (x + by[1])); return y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055; },
    back = e => { const y = e < 0.04045 ? e / 12.92 : ((e + 0.055) / 1.055) ** 2.4; return ((y * by[1]) / (by[2] - y)) ** (1 / by[0]); };
  for (const e of [0.02, 0.2, 0.5, 0.8, 0.99]) assert.ok(Math.abs(there(back(e)) - e) < 1e-6, `${e} became ${there(back(e))}`);
});
