import { Forest as Trees } from '../trees/forest.js';
import { kinds } from '../trees/library.js';
import { pruning } from './trees.js';
import { kindAt } from './species.js';
// The forest of Les 2 Alpes: where every tree stands, what it is and how it keeps clear of rock and walls. How trees look and are drawn is in src/trees/,
// which knows nothing of this place.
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
export class Forest extends Trees {
  constructor(resort) {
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
        k = kindAt(T[o], T[o + 2], T[o + 1], h, (u * 211.3) % 1, v, near),
        high = Math.min(Math.max((T[o + 1] - 1150) / 750, 0), 1); // the higher it stands, the more snow it carries
      info[o] = k + 0.9 * closed;
      info[o + 1] = (0.88 + 0.26 * w) * (room ? Math.min(1, Math.max(room / ((kinds[k].reach * h) / kinds[k].H), 0.2)) : 1);
      info[o + 2] = u;
      info[o + 3] = (0.3 + 0.36 * high + (w - 0.5) * 0.55) * (kinds[k].evergreen ? 1 : 0.35); // bare twigs hold little: in the reference film larches are brown with a few white crumbs, next to spruces with full loads
    }
    super({ trees: T, info, cells: { west: g.west, north: g.north, size: 200, at: (x, z) => resort.cellAt(x, z) }, normal: (x, z, out) => g.normal(x, z, out) }, resort.t, resort.group);
    this.moved = moved;
  }
}
