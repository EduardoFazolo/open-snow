// What the houses of a mountain are made of where nobody wrote it down (src/resort/homes.js), and how high its air lies (tools/mountain/foot.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { walls } from '../src/resort/homes.js';
import { TIMBER } from '../src/resort/architecture.js';
import { foot } from '../tools/mountain/foot.mjs';

const house = (seed, x, z, size, high) => [[0, 0], [size, 0], [size, size], [0, size]].flatMap(([a, b]) => [x + a, 100 + high, z + b, 1, 0, 0, 0, high, 0, seed]); // prettier-ignore
const village = () => { const v = []; for (let i = 0; i < 400; i++) v.push(...house((i + 1) / 512, (i % 20) * 25, Math.floor(i / 20) * 25, 12, i % 4 ? 5.5 : 16)); return v; }; // prettier-ignore

test('a village is no row of the same timber houses, and a house keeps its walls', () => {
  const v = new Float32Array(village()), a = walls(v), b = walls(v), small = new Set(), big = new Set(); // prettier-ignore
  assert.equal(a.size, 400);
  for (const [seed, kind] of a) (Math.round(seed * 512 - 1) % 4 ? small : big).add(kind), assert.equal(b.get(seed), kind);
  assert.ok(small.size >= 5 && big.size >= 5, `${small.size} ${big.size}`);
  assert.ok(![...a.values()].includes(7), 'a house is no lift hall');
});

test('a lone house up on the mountain is a timber hut', () => {
  assert.equal(walls(new Float32Array([...village(), ...house(0.9, 5000, 5000, 12, 5.5)])).get(new Float32Array([0.9])[0]), TIMBER);
});

test('a mountain says itself what its houses are made of', () => {
  const only = k => Array.from({ length: 10 }, (_, i) => +(i === k)), kinds = walls(new Float32Array(village()), { small: only(8), big: only(3) }); // prettier-ignore
  for (const [seed, kind] of kinds) assert.equal(kind, Math.round(seed * 512 - 1) % 4 ? 8 : 3);
});

test('its air begins where a twentieth of the runs lies lower', () => {
  const at = mkdtempSync(join(tmpdir(), 'foot-')), own = join(at, 'mountain.json'), N = 101;
  writeFileSync(own, '{\n  "name": "X",\n  "maps": {}\n}\n');
  writeFileSync(join(at, 'terrain.json'), JSON.stringify({ width: N, height: N, west: 0, north: 0 }));
  writeFileSync(join(at, 'height_2m.f32'), Buffer.from(Float32Array.from({ length: N * N }, (_, i) => 3000 - 10 * Math.floor(i / N)).buffer)); // 10 m down with every row
  writeFileSync(join(at, 'resort.json'), JSON.stringify({ pistes: [{ pts: Array.from({ length: 101 }, (_, i) => [50, i * 2]) }] }));
  assert.equal(foot(own, at), 2050);
  assert.equal(JSON.parse(readFileSync(own)).foot, 2050);
  assert.equal(foot(own, at), null, 'a number somebody wrote stays');
  rmSync(at, { recursive: true });
}); // prettier-ignore
