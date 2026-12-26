// Real needles for the boughs next to the eye. A sheet with needles painted on it is fine from some 3 m on; closer, one dot of the picture is wider than a needle
// and the bough turns into cut paper. This file grows the numbers for the real thing: every needle its place and direction round its shoot, the shoots as round
// wood, and crumbs of snow along them. They stand on the very twigs the pictures were taken of (public/trees/shoots.json, from tools/trees/shoots.py), so one
// melts into the other. Numbers only: forest.js chooses and draws them, tests/needles.test.js checks them.
export const ROWS = 5, // so many places along a sheet say how it bends
  PACK = 64, // needles are drawn by the pack
  SPAN = ROWS * 2; // four-number entries a sheet takes in the table

/** Chance numbers that are the same at every start. */
const dice = seed => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(e => e / l); },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Everything on one twig, in metres of the twig: z along it, y up, x across. Three lists of eight numbers an entry:
      wood     where, -1 or -2 (which half of a flat piece), -3 (the end of a shoot, a point) | the way to its end, how thick
      needles  where, its own shade 0 to 1 | the way to its tip, how thick. In mixed order, as the snow: the first n of them are a thinner twig, not a shorter one
      snow     a point on a shoot, chance | the way the shoot runs, how big */
export function grow({ leaf, levels }, twig, seed = 11) {
  const r = dice(seed), bell = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()), wood = [], needles = [], snow = [];
  for (const [lv, ...q] of twig.shoots) {
    const l = levels[lv], P = [0, 1, 2, 3].map(i => q.slice(i * 3, i * 3 + 3).map(v => v / 1e4)), seg = [0, 1, 2].map(i => P[i + 1].map((v, a) => v - P[i][a])), long = seg.map(s => Math.hypot(...s)), all = long[0] + long[1] + long[2];
    const at = t => { let i = 0; while (i < 2 && t > long[i]) t -= long[i++]; const f = Math.min(t / long[i], 1); return [P[i].map((v, a) => v + seg[i][a] * f), unit(seg[i])]; };
    seg.forEach((s, i) => { for (const half of i < 2 ? [-1, -2] : [-3]) wood.push([...P[i], half, ...s, l.thick[0] + (l.thick[1] - l.thick[0]) * ((i + 0.5) / 3)]); });
    const bundle = leaf.bundle ?? 1, foot = l.bare * all, n = Math.max(1, Math.round(((all - foot) * l.leaves) / bundle));
    for (let j = 0; j < n; j++) {
      const t = foot + r() * (all - foot), [p, d] = at(t), side = unit(cross(d, [0, 1, 0])), up = cross(side, d), a0 = r() * 6.2832, tip = Math.min((all - t) / 0.03, 1), lean = bundle > 1 ? 0.22 * bell() : 0.16 * bell();
      for (let b = 0; b < bundle; b++) {
        const a = a0 + (bundle > 1 ? 0.16 * bell() : 0), e = unit(side.map((v, i) => v * Math.cos(a) + up[i] * Math.max(Math.sin(a), -leaf.lift))), w = leaf.tilt * (1 + lean + (bundle > 1 ? 0.1 * bell() : 0)) * (0.35 + 0.65 * tip),
          way = unit(d.map((v, i) => v * Math.cos(w) + e[i] * Math.sin(w) + 0.06 * bell())), len = leaf.length * (1 + 0.14 * bell()) * (0.75 + 0.25 * tip);
        needles.push([...p, r() < leaf.brown ? 2 : r(), ...way.map(v => v * len), leaf.width]);
      }
    }
    for (let t = foot * 0.6 + 0.004; t < all; t += 0.0075 * (0.7 + 0.6 * r())) { const [p, d] = at(t); snow.push([...p, r(), ...d, Math.min(leaf.length * 0.42, 0.013) * (0.75 + 0.6 * r())]); }
  }
  for (const list of [needles, snow]) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return { wood, needles, snow };
}

/** How the sheets of one bough lie: for ROWS places along each the middle, and the way across for one metre of twig. P, UV: corners as stored, three a row
    (left, middle, right); size: metres of a whole number in P; find(w, h): which twig has a picture of so many dots. null: this bough has no needles. */
export function sheets({ P, UV, first, corners, count }, size, find) {
  const dots = v => [Math.round(((UV[(first + v[1]) * 2] - UV[(first + v[0]) * 2]) / 65535) * 4096), Math.round(((UV[(first + v[1]) * 2 + 1] - UV[(first + v[0]) * 2 + 1]) / 65535) * 2048)];
  const bends = [4, 5].find(n => corners % ((n + 1) * 3) === 0 && (corners / ((n + 1) * 3)) * n * 12 === count);
  if (!bends) return null;
  const per = (bends + 1) * 3, out = [];
  for (let c = 0; c < corners; c += per) {
    const twig = find(...dots([c, c + per - 1]));
    if (!twig) return null;
    const p = (row, k) => [0, 1, 2].map(a => (P[(first + c + row * 3 + k) * 4 + a] * size) / 32767), rows = [];
    let fold = 0;
    for (let i = 0; i < ROWS; i++) {
      const g = (i / (ROWS - 1)) * bends, j = Math.min(Math.floor(g), bends - 1), f = g - j, at = k => { const a = p(j, k), b = p(j + 1, k); return a.map((v, e) => v + (b[e] - v) * f); };
      const L = at(0), M = at(1), R = at(2), S = L.map((v, e) => (R[e] - v) / 2 / twig.half), A = p(j, 1), B = p(j + 1, 1), up = unit(cross(B.map((v, e) => v - A[e]), S)), deep = M.map((v, e) => (v - (L[e] + R[e]) / 2) / twig.half);
      fold += (up[0] * deep[0] + up[1] * deep[1] + up[2] * deep[2]) / Math.hypot(...S) / ROWS;
      rows.push([M, S]);
    }
    out.push({ twig, rows, fold, corner: first + c });
  }
  return out;
}

/** One table for the graphics chip, four numbers an entry: first every sheet (SPAN entries: middle | across, and in the free fourth numbers fold, place along the
    bough, openness, twig), then every twig's wood, needles and snow (two entries each).
    book: per bough which sheet comes first, how many, its first corner in the store and how many corners a sheet has,
    and these two once more for the second level of detail, where the same sheets bend less finely; twigs: per twig where its lists start, how long they are,
    and up to how many metres it is worth it: long needles are seen as single ones from further away. */
export function table(species, boughs, { P, UV, what, size }) {
  const twigs = [], data = [];
  for (const name in species) for (const t of species[name].twigs) twigs.push({ name, ...t, reach: 1.5 + species[name].leaf.length * 20, ...grow(species[name], t, 11 + twigs.length) });
  let sheet = 0;
  const book = boughs.map(b => {
    const mine = species[b.species], [, count, first] = b.lod[0].leaf, made = mine && sheets({ P, UV, first, corners: b.lod[0].solid[2] - first, count }, size, (w, h) => twigs.find(t => t.name === b.species && Math.abs(t.w - w) < 2 && Math.abs(t.h - h) < 2));
    if (!made) return [0, 0, 0, 1, 0, 1];
    for (const c of made) {
      const more = [c.fold, what[c.corner * 4 + 2] / 255, what[c.corner * 4 + 3] / 255, twigs.indexOf(c.twig), 0];
      c.rows.forEach(([M, S], i) => data.push(...M, more[i], ...S, 0));
    }
    return [(sheet += made.length) - made.length, made.length, first, made[1].corner - made[0].corner, b.lod[1].leaf[2], (b.lod[1].solid[2] - b.lod[1].leaf[2]) / made.length];
  });
  for (const t of twigs) {
    t.at = data.length / 4;
    for (const list of [t.wood, t.needles, t.snow]) for (const e of list) data.push(...e);
    t.leaves = t.needles.length;
    t.pieces = t.wood.length;
    t.crumbs = t.snow.length;
    t.wood = t.needles = t.snow = null;
  }
  return { data: new Float32Array(data), book, twigs };
}
