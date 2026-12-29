// Where the trees stand and what they are, worked out the quick way at every start, against the plain way: not one bit may differ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.fetch = async u => new Response(readFileSync(new URL((u.startsWith('/mountains/') ? '..' : '../public') + u, import.meta.url)));
globalThis.createImageBitmap = async () => ({ width: 2250, height: 2000 });
// a forest map with every kind of stand, and open ground between them
globalThis.OffscreenCanvas = class {
  getContext = () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).map((_, i) => (((i >> 7) * 7 + (i >> 16)) % 12) << 4) }) });
};
const { stand } = await import('../src/resort/forest.js'), { kinds } = await import('../src/trees/library.js'), { pruning } = await import('../src/resort/trees.js'), { kindAt } = await import('../src/resort/species.js');

const WALL = Math.tan((55 * Math.PI) / 180), LEDGE = Math.tan((48 * Math.PI) / 180);
/** No tree grows out of a wall. Where the ground is steeper than 55 degrees it takes root on the nearest ledge within 4.5 m. Without a ledge, or where
    another tree already stands there, it is left out: on sheer rock the laser often took the wall itself for a crown. */
function rooted(resort) {
  const T = resort.trees, g = resort.ground, taken = new Set(), spot = (x, z) => Math.round(x / 1.6) * 100003 + Math.round(z / 1.6), slope = (x, z) => { const s = g.sample(x, z); return Math.hypot(s.gx, s.gz); }, steep = [];
  for (let o = 0; o < T.length; o += 4) slope(T[o], T[o + 2]) > WALL ? steep.push(o) : taken.add(spot(T[o], T[o + 2]));
  let ledge = 0;
  for (const o of steep) {
    const x = T[o], z = T[o + 2], cell = resort.cellAt(x, z)?.[0];
    let found = false;
    for (let r = 1.5; r < 4.6 && !found; r += 1.5)
      for (let k = 0; k < 8 && !found; k++) {
        const X = x + Math.cos(k * 0.7854 + r) * r, Z = z + Math.sin(k * 0.7854 + r) * r;
        if (slope(X, Z) > LEDGE || taken.has(spot(X, Z)) || resort.cellAt(X, Z)?.[0] !== cell) continue;
        T[o] = X;
        T[o + 2] = Z;
        taken.add(spot(X, Z));
        found = true;
        ledge++;
      }
    if (!found) T[o + 3] = 0; // kept in the list, so every number stays valid, but not there
  }
  return { steep: steep.length, ledge, gone: steep.length - ledge };
}

/** How many trees of its own size stand within 6 m: in a closed stand the lower boughs die for want of light. */
function crowd(resort, i) {
  const T = resort.trees, x = T[i * 4], z = T[i * 4 + 2], h = T[i * 4 + 3], c = resort.cellAt(x, z);
  let n = 0;
  if (c) for (let k = c[0]; k < c[1]; k++) if (k !== i && (T[k * 4] - x) ** 2 + (T[k * 4 + 2] - z) ** 2 < 49 && T[k * 4 + 3] > h * 0.62) n++;
  return n;
}
function plainly(resort) {
  const T = resort.trees,
    n = T.length / 4,
    g = resort.ground,
    trim = pruning(resort),
    moved = rooted(resort),
    info = new Float32Array(n * 4);
  // Roots follow the snow you really see, whatever was baked. The trunk itself reaches well below it.
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      h = T[o + 3];
    T[o + 1] = g.height(T[o], T[o + 2]) - 0.04;
    if (!h) T[o + 3] = 0.01; // left out: too small to see, to touch or to count
    const s = Math.sin(T[o] * 12.9898 + T[o + 2] * 78.233) * 43758.5453,
      u = s - Math.floor(s),
      v = (u * 57.31) % 1,
      w = (u * 913.7) % 1,
      room = trim[i * 3 + 2],
      near = crowd(resort, i),
      closed = Math.min(near / 3, 1),
      k = kindAt(T[o] + 9000, T[o + 2] + 8000, T[o + 1], h, (u * 211.3) % 1, v, near),
      high = Math.min(Math.max((T[o + 1] - 1150) / 750, 0), 1); // the higher it stands, the more snow it carries
    info[o] = k + 0.9 * closed;
    info[o + 1] = (0.88 + 0.26 * w) * (room ? Math.min(1, Math.max(room / ((kinds[k].reach * h) / kinds[k].H), 0.2)) : 1);
    info[o + 2] = u;
    info[o + 3] = (0.3 + 0.36 * high + (w - 0.5) * 0.55) * (kinds[k].evergreen ? 1 : 0.35); // bare twigs hold little: in the reference film larches are brown with a few white crumbs, next to spruces with full loads
  }
  return { info, moved };
}

/** Trees in cells of 200 m, thick in some and thin in others, on ground with cliffs, and houses among them. */
function place(seed, count) {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, west = -9000, north = -8000, cells = new Uint32Array(90 * 80 + 1), list = [];
  for (let c = 0; c < 90 * 80; c++) {
    cells[c] = list.length / 4;
    if (c % 90 < 40 || c % 90 > 43 || c < 90 * 30 || c > 90 * 33) continue;
    const wide = [200, 60, 20][c % 3]; // the smaller, the closer they stand
    for (let i = 0; i < count; i++) list.push(west + (c % 90) * 200 + rnd() * wide, 1200, north + Math.floor(c / 90) * 200 + rnd() * wide, i % 50 ? 1.5 + rnd() * 25 : 0);
  }
  cells[90 * 80] = list.length / 4;
  const at = { y: 0, gx: 0, gz: 0 }, ground = {
    west, north,
    sample(x, z) {
      const a = 5 * Math.sin(x / 31) * Math.sin(z / 47);
      at.y = 1600 + 90 * Math.sin(x / 31) + a, at.gx = 1.55 * Math.sin(x / 11) * Math.cos(z / 13), at.gz = 1.1 * Math.cos(z / 9);
      return at;
    },
    height: (x, z) => ground.sample(x, z).y,
  };
  const boxes = Float32Array.from({ length: 60 }, (_, i) => [west + 8000 + rnd() * 800, north + 6000 + rnd() * 700, rnd() * 6, 4 + rnd() * 9, 4 + rnd() * 9, 0][i % 6]), bg = new Map();
  for (let i = 0; i < boxes.length; i += 6)
    for (let x = Math.floor((boxes[i] - 30) / 40); x <= (boxes[i] + 30) / 40; x++) for (let z = Math.floor((boxes[i + 1] - 30) / 40); z <= (boxes[i + 1] + 30) / 40; z++) bg.set(x * 4096 + z, [...(bg.get(x * 4096 + z) ?? []), i]);
  return {
    ground, cells, boxes, bg, trees: Float32Array.from(list),
    cellAt(x, z) {
      const i = Math.floor((x - west) / 200), j = Math.floor((z - north) / 200);
      return i < 0 || j < 0 || i >= 90 || j >= 80 ? null : [cells[j * 90 + i], cells[j * 90 + i + 1]];
    },
  };
}
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer)) === 0;
test('every tree stands in the same place and is the same tree as worked out the plain way', () => {
  for (const [seed, count] of [[1, 900], [2, 150], [3, 3]]) {
    const a = place(seed, count), b = place(seed, count), quick = stand(a), slow = plainly(b);
    assert.ok(same(a.trees, b.trees), 'places');
    assert.ok(same(quick.info, slow.info), 'kinds');
    assert.deepEqual(quick.moved, slow.moved);
    assert.ok(slow.moved.steep > 0 && (count < 100 || (slow.moved.ledge > 0 && slow.moved.gone > 0)), 'some stood on a wall, some found a ledge, some did not');
  }
});
test('a mountain without trees, and trees beyond the edge of the map', () => {
  const none = { ...place(1, 1), trees: new Float32Array(0) };
  assert.equal(stand(none).info.length, 0);
  const put = r => ((r.trees = Float32Array.from([-9500, 0, -9000, 9, 9600, 0, 100, 5, 0, 0, 9000, 0])), r), a = put(place(1, 1)), b = put(place(1, 1)), quick = stand(a), slow = plainly(b);
  assert.ok(same(a.trees, b.trees) && same(quick.info, slow.info));
});
