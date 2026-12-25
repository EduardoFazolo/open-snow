import test from 'node:test';
import assert from 'node:assert/strict';
import { leaveIslands } from '../src/snow/islands.js';

const field = () => ({ control: new Uint8Array(100 * 100 * 4).fill(255), cw: 100, ch: 100, west: 0, north: 0, step: 2 });
const at = (g, x, z) => g.control[(Math.floor(z / 4) * 100 + Math.floor(x / 4)) * 4];
const line = [[20, 0, 200], [200, 0, 200], [236, 0, 200], [380, 0, 200]];

test('untouched snow stays round pylons and between two that stand close', () => {
  const g = field();
  assert.ok(leaveIslands(g, { lifts: [{ kind: 'chair_lift', pts: line }], pistes: [] }) > 0);
  assert.equal(at(g, 201, 201), 0);
  assert.equal(at(g, 218, 201), 0);
  assert.equal(at(g, 201, 230), 255);
  assert.equal(at(g, 100, 201), 255);
  assert.equal(g.control[(50 * 100 + 50) * 4 + 1], 255); // only the grooming changes
});
test('a run leading through stays groomed, and so does the ground under a drag lift', () => {
  const g = field();
  leaveIslands(g, { lifts: [{ kind: 'chair_lift', pts: line }], pistes: [{ pts: [[218, 20], [218, 380]] }] });
  assert.equal(at(g, 218, 201), 255);
  const h = field();
  assert.equal(leaveIslands(h, { lifts: [{ kind: 'platter', pts: line }], pistes: [] }), 0);
});
test('nobody skis through an island', async () => {
  const { SnowPaths, STRIDE } = await import('../src/replay/snow-paths.js');
  const inside = (x, z) => Math.abs(x) < 8 && Math.abs(z) < 14;
  const make = fence =>
    new SnowPaths(
      {
        w: 512,
        west: -512,
        north: -512,
        surface: (x, z, k) => (k === 3 ? +(fence && inside(x, z)) : k === 0 ? 1 : 0),
        sample: (x, z) => ({ gx: 0, gz: 0.18, y: z * 0.18 }),
      },
      new Float32Array(128 * 128 * 2),
    ).collect(-30, -30, 60, 60, 1);
  const count = list => list.reduce((n, { data }) => { for (let i = 0; i < data.length; i += STRIDE) n += inside(data[i + 4], data[i + 5]) && inside(data[i], data[i + 1]); return n; }, 0);
  assert.ok(count(make(false)) > 50);
  assert.equal(count(make(true)), 0);
});
