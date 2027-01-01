import test from 'node:test';
import assert from 'node:assert/strict';
import { FarTiles, HALF, STEPS, QUADS } from '../src/far-tiles.js';

// A flat world with one rough spot: a single tile chain at x, z = 10000 needs the finest triangles.
const world = () => {
  const n = STEPS.map(s => (2 * HALF) / (QUADS * s)),
    b = new ArrayBuffer(n.reduce((a, v) => a + v * v * 6, 0));
  let o = 0;
  n.forEach((v, l) => {
    const a = new Uint16Array(b, o, v * v * 3),
      i = Math.floor((10000 + HALF) / (QUADS * STEPS[l]));
    if (l < STEPS.length - 1) a[(i * v + i) * 3] = 60000;
    o += v * v * 6;
  });
  return b;
};
const open = new Float64Array(20).map((_, i) => (i % 4 === 3 ? 1 : 0));

test('far tiles cover the whole ground once, and are fine only where the shape needs it', () => {
  const t = new FarTiles(world()),
    n = t.choose(0, 10, 0, open, 0, 0, 0, 0.001, 1, 0);
  let area = 0,
    finest = 1e9,
    at = null;
  for (let i = 0; i < n; i++) {
    const [x, z, s] = t.list.subarray(i * 4, i * 4 + 3);
    area += (s * QUADS) ** 2;
    if (s < finest) ((finest = s), (at = [x, z]));
  }
  assert.equal(area, (2 * HALF) ** 2);
  assert.equal(finest, 4);
  assert.ok(Math.abs(at[0] - 10000) < 512 && Math.abs(at[1] - 10000) < 512);
  assert.ok(n < 100);
});

test('a wall that would be far off gets triangles down to a third of the usual least size, but only where the faults were counted by what one sees', () => {
  const least = seen => {
    const t = new FarTiles(world(), seen), n = t.choose(0, 10, 0, open, 0, 0, 0, 0.001, 1, 3); // 14 km away a triangle measures at least 42 m, or a third of it
    return Math.min(...Array.from({ length: n }, (_, i) => t.list[i * 4 + 2]));
  }; // prettier-ignore
  assert.equal(least(false), 64);
  assert.equal(least(true), 16);
});

test('a high ridge hides what lies low behind it, never what rises above it', () => {
  const t = new FarTiles(world());
  t.horizon((x, z) => (Math.abs(x - 2000) < 150 ? 900 : 0), 0, 10, 0);
  const seen = () => {
    const n = t.choose(0, 10, 0, open, 0, 0, 0, 0.001, 1, 0);
    return Array.from({ length: n }, (_, i) => t.list[i * 4]).some(x => x > 8000 && x < 12000);
  };
  assert.equal(seen(), false);
  for (const L of t.level) for (let i = 2; i < L.low.length; i += 3) L.low[i] = 16000;
  assert.equal(seen(), true);
});

test('somewhere else, and at once somewhere else again: nothing seen from the last place hides anything here', () => {
  const t = new FarTiles(world()),
    ridge = (x, z) => (Math.abs(x - 2000) < 150 ? 900 : 0),
    flat = () => 0,
    seen = () => {
      const n = t.choose(0, 10, 0, open, 0, 0, 0, 0.001, 1, 0);
      return Array.from({ length: n }, (_, i) => t.list[i * 4]).some(x => x > 8000 && x < 12000);
    };
  t.horizon(flat, 0, 10, 0);
  for (let i = 0; i < 6; i++) t.horizon(ridge, 0, 10, 5000); // there, but not long enough to know the whole skyline
  t.horizon(flat, 0, 10, 0);
  assert.equal(seen(), true);
});

test('on the way up over the mountain nothing is missing in any picture, however fast; standing still costs nothing', () => {
  const t = new FarTiles(world()), ridge = (x, z) => (Math.hypot(x, z) > 1900 && Math.hypot(x, z) < 2100 ? 400 : 0); // a ring of mountains, and flat land behind it
  const seen = () => { const n = t.choose(0, y, 0, open, 0, 0, 0, 0.001, 1, 0); return Array.from({ length: n }, (_, i) => t.list[i * 4]).some(x => x > 8000 && x < 12000); }; // prettier-ignore
  let y = 10, looked = 0;
  const height = (x, z) => (looked++, ridge(x, z));
  t.horizon(height, 0, y, 0);
  assert.equal(seen(), false);
  looked = 0;
  for (let i = 0; i < 20; i++) t.horizon(height, 0, y, 0);
  assert.equal(looked, 0);
  for (const step of [2, 5, 17, 39, 200]) {
    y = 10;
    for (let i = 0; i < 40; i++) t.horizon(height, 0, y, 0);
    assert.equal(seen(), false, 'he stands down there again');
    while (y < 520) {
      y += step;
      t.horizon(height, 0, y, 0);
      if (y > 510) assert.equal(seen(), true, `${step} m a picture`); // from 500 m on one sees over the ring
    }
  }
});

test('where the ground in front hides even the highest mountain, nobody looks what stands behind it, and the skyline is the same', () => {
  const t = new FarTiles(world()), all = new FarTiles(world()), land = (x, z) => 300 * Math.sin(x / 700) + 500 * Math.cos(z / 1900) + (Math.hypot(x, z) > 20000 ? 700 : 0);
  let looked = 0;
  t.peak = 1500;
  all.peak = Infinity;
  for (let i = 0; i < 80; i++) t.horizon((x, z) => (looked++, land(x, z)), i * 0.3, -400, i * 0.1), all.horizon(land, i * 0.3, -400, i * 0.1);
  assert.deepEqual(t.rise, all.rise);
  assert.ok(looked < 0.8 * 110 * (720 + 79 * 29), `${looked} questions`);
});
