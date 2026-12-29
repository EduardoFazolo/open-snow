import { belt } from '../mountain.js';
import { Forest as Trees } from '../trees/forest.js';
import { kinds, layFingers } from '../trees/library.js';
import { pruning } from './trees.js';
import { kindAt } from './species.js';
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { lies } from '../trees/lying.js';
// The forest of the mountain: where every tree stands, what it is and how it keeps clear of rock and walls. How trees look and are drawn is in src/trees/,
// which knows nothing of this place.
const WALL = Math.tan((55 * Math.PI) / 180), LEDGE = Math.tan((48 * Math.PI) / 180);
/** Which squares of 1.6 m have a tree: one bit each. */
class Taken {
  constructor(T) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let o = 0; o < T.length; o += 4) (x0 = Math.min(x0, T[o])), (x1 = Math.max(x1, T[o])), (z0 = Math.min(z0, T[o + 2])), (z1 = Math.max(z1, T[o + 2]));
    // a rim of 8 m: a tree looks for its ledge no further than 4.5 m away
    this.i = Math.round(x0 / 1.6) - 5;
    this.j = Math.round(z0 / 1.6) - 5;
    this.w = Math.round(z1 / 1.6) + 6 - this.j;
    this.bits = new Uint8Array(T.length ? ((Math.round(x1 / 1.6) + 6 - this.i) * this.w + 7) >> 3 : 0);
  }
  at(x, z) {
    return (Math.round(x / 1.6) - this.i) * this.w + Math.round(z / 1.6) - this.j;
  }
  add(x, z) {
    const k = this.at(x, z);
    this.bits[k >> 3] |= 1 << (k & 7);
  }
  has(x, z) {
    const k = this.at(x, z);
    return (this.bits[k >> 3] >> (k & 7)) & 1;
  }
}
/** No tree grows out of a wall. Where the ground is steeper than 55 degrees it takes root on the nearest ledge within 4.5 m. Without a ledge, or where
    another tree already stands there, it is left out: on sheer rock the laser often took the wall itself for a crown. high: how high the ground is under every tree. */
function rooted(resort) {
  const T = resort.trees, g = resort.ground, taken = new Taken(T), steep = [], high = new Float64Array(T.length / 4), surely = WALL * WALL * (1 - 1e-9);
  for (let o = 0; o < T.length; o += 4) {
    const s = g.sample(T[o], T[o + 2]);
    high[o / 4] = s.y;
    if (s.gx * s.gx + s.gz * s.gz > surely && Math.hypot(s.gx, s.gz) > WALL) steep.push(o);
    else taken.add(T[o], T[o + 2]);
  }
  let ledge = 0;
  for (const o of steep) {
    const x = T[o], z = T[o + 2], cell = resort.cellAt(x, z)?.[0];
    let found = false;
    for (let r = 1.5; r < 4.6 && !found; r += 1.5)
      for (let k = 0; k < 8 && !found; k++) {
        const X = x + Math.cos(k * 0.7854 + r) * r, Z = z + Math.sin(k * 0.7854 + r) * r, s = g.sample(X, Z);
        if (Math.hypot(s.gx, s.gz) > LEDGE || taken.has(X, Z) || resort.cellAt(X, Z)?.[0] !== cell) continue;
        T[o] = X;
        T[o + 2] = Z;
        high[o / 4] = g.height(T[o], T[o + 2]);
        taken.add(X, Z);
        found = true;
        ledge++;
      }
    if (!found) T[o + 3] = 0; // kept in the list, so every number stays valid, but not there
  }
  return { high, moved: { steep: steep.length, ledge, gone: steep.length - ledge } };
}

/** How many trees of its own size stand within 7 m: in a closed stand the lower boughs die for want of light. Returns the question for tree i.
    The trees of one cell of the map are laid out in boxes of 8 m, so a tree asks only the nine boxes round it. */
export function crowds(resort) {
  const T = resort.trees, N = 26, first = new Int32Array(N * N), next = new Int32Array(T.length / 4), box = v => Math.min(Math.max(Math.floor(v / 8), 0), N - 1);
  let from = -1, to = -1, west = 0, north = 0;
  return i => {
    const x = T[i * 4], z = T[i * 4 + 2], h = T[i * 4 + 3] * 0.62, c = resort.cellAt(x, z);
    if (!c) return 0;
    if (c[0] !== from || c[1] !== to) {
      [from, to] = c;
      first.fill(-1);
      west = north = Infinity;
      for (let k = from; k < to; k++) (west = Math.min(west, T[k * 4])), (north = Math.min(north, T[k * 4 + 2]));
      for (let k = from; k < to; k++) {
        const b = box(T[k * 4 + 2] - north) * N + box(T[k * 4] - west);
        next[k] = first[b];
        first[b] = k;
      }
    }
    const a = box(x - west), b = box(z - north);
    let n = 0;
    for (let q = Math.max(b - 1, 0); q <= b + 1 && q < N; q++)
      for (let p = Math.max(a - 1, 0); p <= a + 1 && p < N; p++)
        for (let k = first[q * N + p]; k >= 0; k = next[k]) if (k !== i && (T[k * 4] - x) ** 2 + (T[k * 4 + 2] - z) ** 2 < 49 && T[k * 4 + 3] > h) n++;
    return n;
  };
}
const FIR = kinds.findIndex(k => k.name === 'spruce_open'); // the tree on the roundabout (town/things.bin)
/** What stands where: puts every tree on the ground and says what it is, four numbers a tree (see src/trees/forest.js). */
export function stand(resort) {
  const T = resort.trees,
    n = T.length / 4,
    trim = pruning(resort),
    { high, moved } = rooted(resort),
    crowd = crowds(resort),
    info = new Float32Array(n * 4);
  // Roots follow the snow you really see, whatever was baked. The trunk itself reaches well below it.
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      h = T[o + 3];
    T[o + 1] = high[i] - 0.04;
    if (!h) T[o + 3] = 0.01; // left out: too small to see, to touch or to count
    const s = Math.sin(T[o] * 12.9898 + T[o + 2] * 78.233) * 43758.5453,
      u = s - Math.floor(s),
      v = part(u * 57.31),
      w = part(u * 913.7),
      room = trim[i * 3 + 2],
      near = crowd(i),
      closed = Math.min(near / 3, 1),
      k = resort.firs?.some(f => Math.hypot(f.x - T[o], f.z - T[o + 2]) < 0.5) ? FIR : kindAt(T[o] - resort.ground.west, T[o + 2] - resort.ground.north, T[o + 1], h, part(u * 211.3), v, near),
      up = Math.min(Math.max((T[o + 1] - belt(1150)) / 750, 0), 1); // the higher it stands, the more snow it carries
    info[o] = k + 0.9 * closed;
    info[o + 1] = (0.88 + 0.26 * w) * (room ? Math.min(1, Math.max(room / ((kinds[k].reach * h) / kinds[k].H), 0.2)) : 1);
    info[o + 2] = u;
    info[o + 3] = (0.3 + 0.36 * up + (w - 0.5) * 0.55) * (kinds[k].evergreen ? 1 : 0.35); // bare twigs hold little: in the reference film larches are brown with a few white crumbs, next to spruces with full loads
  }
  return { info, moved };
}
const part = v => v - Math.floor(v); // of a number that is not negative: the same as v % 1, and quicker
export class Forest extends Trees {
  constructor(resort) {
    const T = resort.trees,
      g = resort.ground,
      { info, moved } = stand(resort), snow = globalThis.newSnow;
    if (snow?.look && resort.t.noise3 && new URLSearchParams(location.search).get('wobtrees') !== '0') { // snow on trees is that of wobble-fx, in the light of the ground (src/wobble/). ?wobtrees=0: without, to compare
      layFingers();
      for (let o = 0; o < info.length; o += 4) info[o + 3] = 0.8 + 0.32 * part(info[o + 2] * 913.7); // every tree is laden, whatever its kind; how much altogether: `laden`
      resort.t.lies = lies({ laden: +(new URLSearchParams(location.search).get('laden') ?? 0.85), look: snow.look, by: resort.t.noise3, heights: texture(Object.assign(new THREE.ExternalTexture(snow.clods.heights), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false })) });
    }
    super({ trees: T, info, cells: { west: g.west, north: g.north, size: 200, at: (x, z) => resort.cellAt(x, z) }, normal: (x, z, out) => g.normal(x, z, out) }, resort.t, resort.group);
    this.moved = moved;
  }
}
