// What the walls of a house are made of where nobody wrote it down (the first mountain has a list, `houses` in its resort.json). By rule from its size and its neighbours, always the same for the same house:
// a lone house up on the mountain is a timber hut, a small one in a village plaster and wood in one of several ways, a tall or broad one a block. `walls` in mountain.json says how often each kind
// (src/resort/architecture.js) stands there, as looked up in photographs; this is the usual in the Alps.
import { TIMBER } from './architecture.js';

const USUAL = { small: [3, 2, 0, 0, 3, 0, 1.5, 0, 0.5, 1], big: [2, 0, 1.5, 2, 2, 1, 0, 0, 2, 0] },
  TALL = 9.5, // metres of wall, or
  BROAD = 48, // metres from corner to corner: no longer a house for one family
  NEAR = 120,
  FEW = 5; // so many others within so many metres, and it is no lone house

/** v: ten numbers a corner (tools/bake_resort.py), all corners of a house in one row. Gives a map from its own number to its kind of wall. */
export function walls(v, mix = {}) {
  const shares = { ...USUAL, ...mix },
    all = [],
    squares = new Map(),
    square = (x, z) => Math.floor(x / NEAR) * 65536 + Math.floor(z / NEAR);
  for (let a = 0; a < v.length; ) {
    const seed = v[a + 9];
    let [w, e, n, s, high] = [Infinity, -Infinity, Infinity, -Infinity, 0];
    for (; a < v.length && v[a + 9] === seed; a += 10) {
      if (v[a + 8] !== 0) continue;
      ((w = Math.min(w, v[a])), (e = Math.max(e, v[a])), (n = Math.min(n, v[a + 2])), (s = Math.max(s, v[a + 2])), (high = Math.max(high, v[a + 7])));
    }
    if (e < w) continue;
    const at = { seed, x: (w + e) / 2, z: (n + s) / 2, big: high > TALL || Math.hypot(e - w, s - n) > BROAD },
      k = square(at.x, at.z);
    all.push(at);
    squares.has(k) ? squares.get(k).push(at) : squares.set(k, [at]);
  }
  const kinds = new Map();
  for (const { seed, x, z, big } of all) {
    let others = -1;
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const o of squares.get(square(x + i * NEAR, z + j * NEAR)) ?? []) others += Math.hypot(o.x - x, o.z - z) < NEAR;
    if (others < FEW && !big) {
      kinds.set(seed, TIMBER);
      continue;
    }
    const share = shares[big ? 'big' : 'small'];
    let left = (((seed * 7919.37) % 1) + 1) % 1 * share.reduce((sum, n) => sum + n, 0),
      kind = 0;
    while (kind < share.length - 1 && (left -= share[kind]) >= 0) kind++;
    kinds.set(seed, kind);
  }
  return kinds;
}
