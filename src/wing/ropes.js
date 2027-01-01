import { Vector3 } from 'three';
// What hangs and stands in the air for whoever flies: the ropes of the lifts and the masts that carry them, out of the very lines that are drawn (src/resort/rope.js).
// Nothing is laid out before somebody flies for the first time.
const CELL = 48, key = (i, j) => i * 65536 + j, a = new Vector3(), b = new Vector3(), d = new Vector3(), { floor, min, max, hypot } = Math;
export class Ropes {
  #cells = null;
  /** strands: lists of points, one after the other along each rope. masts: { p: [x, y, z], h, saddles? }. */
  constructor(strands = [], masts = []) {
    this.strands = strands;
    this.masts = masts;
  }
  #lay() {
    const cells = (this.#cells = new Map()), put = (x0, z0, x1, z1, thing) => {
      for (let i = floor(min(x0, x1) / CELL); i <= floor(max(x0, x1) / CELL); i++)
        for (let j = floor(min(z0, z1) / CELL); j <= floor(max(z0, z1) / CELL); j++) {
          const k = key(i, j), c = cells.get(k);
          c ? c.push(thing) : cells.set(k, [thing]);
        }
    };
    for (const p of this.strands) for (let i = 1; i < p.length; i++) put(p[i - 1].x, p[i - 1].z, p[i].x, p[i].z, { a: p[i - 1], b: p[i], r: 0.03, mast: false });
    for (const m of this.masts) {
      const r = m.saddles ? 3.4 : m.heavy === false ? 0.14 : 0.42, foot = new Vector3(...m.p);
      put(foot.x - r, foot.z - r, foot.x + r, foot.z + r, { a: foot, b: new Vector3(foot.x, foot.y + m.h, foot.z), r, mast: true });
    }
  }
  /** The nearest of them within reach (m): { far: metres of air between, nx, ny, nz: from it to him, mast }, or null. */
  near(p, reach, out = {}) {
    if (!this.#cells) this.#lay();
    let hit = null;
    for (let i = floor((p.x - reach) / CELL); i <= floor((p.x + reach) / CELL); i++)
      for (let j = floor((p.z - reach) / CELL); j <= floor((p.z + reach) / CELL); j++)
        for (const s of this.#cells.get(key(i, j)) ?? []) {
          a.subVectors(p, s.a);
          b.subVectors(s.b, s.a);
          const t = min(max(a.dot(b) / b.lengthSq(), 0), 1), long = d.copy(a).addScaledVector(b, -t).length(), far = long - s.r;
          if (far > reach || (hit && far > hit.far)) continue;
          hit = out;
          Object.assign(out, { far, nx: d.x / (long || 1), ny: d.y / (long || 1), nz: d.z / (long || 1), mast: s.mast });
        }
    return hit;
  }
}
/** Trunks beside his way: metres of air to the nearest one within reach, or null. forest: src/trees/forest.js. */
export function trunk(forest, p, reach, out = {}) {
  let hit = null;
  forest?.around?.(p.x, p.z, reach + 1, (k, T) => {
    const o = 4 * k, up = p.y - T[o + 1], h = T[o + 3];
    if (up > h || up < -3) return;
    const dx = p.x - T[o], dz = p.z - T[o + 2], long = hypot(dx, dz) || 1e-3, far = long - 0.16 * (h - max(up, 0)); // the boughs of a spruce, as wide as it is high above him
    if (far > reach || (hit && far > hit.far)) return;
    hit = out;
    Object.assign(out, { far: max(far, 0), nx: dx / long, ny: 0, nz: dz / long, tree: k });
  });
  return hit;
}
