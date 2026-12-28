// Snow that lies on a bough as in wobble-fx (after genBough in world/bough.mjs, MIT, see src/wobble/LICENSE). There the twigs are made up; ours are the twigs our boughs
// really have. Boughs with needles (spruce, pine) carry one soft pad: clumps of very different size on the bough and on every twig that is flat enough, melted together,
// that breaks up into fingers towards the tips. Boughs without needles carry a lumpy roll on the wood and on each twig.
// Numbers only, made once at the start; library.js puts them in place of the round cushions.
const dice = a => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const DEEP = 0.12; // metres that count as 1 in the thickness every corner carries
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = p => Math.hypot(p.at(-1)[0] - p[0][0], p.at(-1)[2] - p[0][2]);
const along = points => t => { const g = Math.min(Math.max(t, 0), 1) * (points.length - 1), i = Math.min(Math.floor(g), points.length - 2), f = g - i; return points[i].map((v, a) => v + (points[i + 1][a] - v) * f); };

/** L: how long the bough is, metres. axis: points along its middle, twigs: points along each side twig, all [x, y, z] with z along the bough and y up.
    heavy: a full load, or a light one with more gaps. Gives for each level of detail corners and triangles:
    P place, N direction, bare height of the bough under it, deep thickness (0 at the rim), I triangles. */
export const fingers = o => (o.species === 'spruce' || o.species === 'pine' ? pad(o) : rolls(o));

const PADS = { spruce: [0.092, 0.84], pine: [0.088, 1.2] }, TRIANGLES = [3100, 2000, 1050, 320, 110]; // how wide a clump near the trunk is (half, in lengths of the bough); how steep a twig may be and still hold snow
function pad({ L, axis, twigs, heavy, seed, species }) {
  const [WIDE, STEEP] = PADS[species], r = dice(seed), B = Math.min(Math.max(WIDE * L, 0.055), 0.2), clumps = [], vary = () => Math.exp((r() - 0.5) * 1.4), main = along(axis);
  for (let t = 0.05; t < 0.97;) { // the middle of the bough
    const R = B * (1 - 0.62 * t) * vary(), p = main(t); t += (R * 0.75) / L;
    if (r() > (heavy ? 0.05 : 0.3)) clumps.push([p[0] + (r() - 0.5) * R * 1.1, p[1] + 0.008 * L, p[2], R]);
  }
  for (const twig of twigs) {
    const at = along(twig), long = flat(twig), root = twig[0][2] / L;
    for (let t = 0.06; t < 1;) {
      const R = Math.min(B * 0.66 * (1 - 0.4 * root) * (1 - 0.6 * t) * vary(), 0.15), p = at(t), q = at(t + 0.12), o = at(t - 0.12); t += (R * 0.85) / Math.max(long, 0.05);
      if (Math.abs(q[1] - o[1]) > STEEP * Math.hypot(q[0] - o[0], q[2] - o[2])) break; // from here on it hangs, and holds nothing
      if (r() > (heavy ? 0.1 : 0.38) + (t > 0.55 ? 0.22 : 0)) clumps.push([p[0], p[1], p[2], R]);
    }
  }
  if (clumps.length < 3) return TRIANGLES.map(() => ({ P: [], N: [], bare: [], deep: [], I: [] }));
  // how much snow (its square, so clumps have round shoulders) and how high the bough lies under it, once on a fine grid
  let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
  for (const [x, , z, R] of clumps) (x0 = Math.min(x0, x - R * 1.4)), (x1 = Math.max(x1, x + R * 1.4)), (z0 = Math.min(z0, z - R * 1.4)), (z1 = Math.max(z1, z + R * 1.4));
  const step = Math.max(L / 64, 0.014), nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, top = new Float32Array(nx * nz).fill(-0.002), low = new Float32Array(nx * nz), melt = B * B * 0.16, soft = (0.05 * L + 0.02) ** 2,
    holes = Array.from({ length: Math.round(L * (heavy ? 5 : 9)) }, () => [(r() - 0.5) * L * 0.4, (0.15 + 0.8 * r()) * L, B * (0.16 + 0.3 * r())]);
  let area = 0; const C = Float64Array.from(clumps.flat()), O = Float64Array.from(holes.flat()); // flat lists: this is asked at every point of the grid
  for (let j = 0, i = 0; j < nz; j++) for (let k = 0; k < nx; k++, i++) {
    const x = x0 + k * step, z = z0 + j * step; let sum = 0, all = 0, a = -B * B * 0.5;
    for (let m = 0; m < C.length; m += 4) {
      const dx = x - C[m], cy = C[m + 1], dz = z - C[m + 2], R = C[m + 3], d = dx * dx + dz * dz, e = d + soft, w = (R * R) / (e * e * e); sum += w * cy; all += w;
      if (d < R * R * 2.5) { const b = R * R - d, h = Math.max(melt - Math.abs(a - b), 0) / melt; a = Math.max(a, b) + h * h * melt * 0.25; }
    }
    for (let m = 0; m < O.length; m += 3) { const hx = x - O[m], hz = z - O[m + 1], w = O[m + 2], d = (hx * hx + hz * hz) / (w * w); if (d < 6) a -= B * B * 0.8 * Math.exp(-d); }
    top[i] = a; low[i] = sum / all; if (a > 0) area += step * step;
  }
  const read = (f, x, z) => { const u = Math.min(Math.max((x - x0) / step, 0), nx - 1.001), v = Math.min(Math.max((z - z0) / step, 0), nz - 1.001), k = Math.floor(u), j = Math.floor(v), p = u - k, q = v - j, i = j * nx + k; return (f[i] * (1 - p) + f[i + 1] * p) * (1 - q) + (f[i + nx] * (1 - p) + f[i + nx + 1] * p) * q; },
    depth = (x, z) => Math.sqrt(Math.max(read(top, x, z), 0)) * 0.95;
  return TRIANGLES.map(most => {
    const out = { P: [], N: [], bare: [], deep: [], I: [] }, cell = Math.sqrt((area * 5.4) / (most * Math.min(1, (L / 2.4) ** 0.5))), columns = Math.max(2, Math.ceil((x1 - x0) / cell)), rows = Math.max(3, Math.ceil((z1 - z0) / cell)), line = columns + 1, cells = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) { const x = x0 + ((x1 - x0) * i) / columns, z = z0 + ((z1 - z0) * j) / rows; cells.push({ x, z, raw: read(top, x, z) }); }
    // corners just outside the snow are pulled onto its edge, so the outline runs smoothly
    const moved = cells.map((c, q) => {
      if (c.raw > 0) return { x: c.x, z: c.z, on: true };
      const j = Math.floor(q / line), i = q % line; let sx = 0, sz = 0, m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const o = i + di < 0 || i + di > columns ? null : cells[(j + dj) * line + i + di];
        if (o?.raw > 0) { const t = c.raw / (c.raw - o.raw); sx += c.x + (o.x - c.x) * t; sz += c.z + (o.z - c.z) * t; m++; }
      }
      return m ? { x: sx / m, z: sz / m, on: false } : { x: c.x, z: c.z, on: false };
    });
    const of = new Map(), e = Math.max(cell * 0.45, step), corner = (q, upper) => {
      const { x, z, on } = moved[q], key = on ? q * 2 + upper : q * 2; if (of.has(key)) return of.get(key); // above and below share the rim
      const side = upper || !on ? 1 : -0.1, y = read(low, x, z), d = on ? depth(x, z) : 0, lie = (a, b) => read(low, a, b) + side * depth(a, b), slope = v => Math.min(Math.max(v / (2 * e), -2.4), 2.4),
        gx = slope(lie(x + e, z) - lie(x - e, z)), gz = slope(lie(x, z + e) - lie(x, z - e)), l = Math.hypot(gx, 1, gz), u = side > 0 ? 1 : -1;
      out.P.push([x, y + side * d, z]); out.N.push([(-gx * u) / l, u / l, (-gz * u) / l]); out.bare.push(y); out.deep.push(d);
      of.set(key, out.P.length - 1); return out.P.length - 1;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const a = j * line + i, q = [a, a + 1, a + line, a + line + 1];
      if (!q.some(c => moved[c].on)) continue;
      const [A, D, C, F] = q.map(c => corner(c, 1)), [E, G, H, K] = q.map(c => corner(c, 0));
      for (const t of [[A, C, D], [D, C, F], [E, G, H], [G, K, H]]) if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) out.I.push(...t);
    }
    return out;
  });
}

// half as wide as the snow on the middle of the bough and on its twigs, in lengths of the bough; how steep a twig may be and still hold snow; how far apart their tips are
const KIND = { larch: [0.033, 0.0105, 0.7, 0.07], broad: [0.03, 0.012, 1.3, 0.08] };
// per level of detail: corners around, how far apart the rings are (in half widths), at most so many pieces
const ROUND = [8, 7, 6, 5, 4], STEP = [1, 1.4, 2.2, 3.4, 5], MOST = [60, 38, 22, 12, 6];
function rolls({ L, axis, twigs, heavy, seed, species }) {
  const [MAIN, SIDE, STEEP, APART] = KIND[species] ?? KIND.larch, r = dice(seed), paths = [], tips = [];
  const run = (points, wide, wood, lift, side) => { // side: a twig. Its snow starts wide on the bough, so the pieces melt together there, and thins out quickly
    const long = points.slice(1).reduce((sum, p, i) => sum + far(p, points[i]), 0), lumps = Array.from({ length: Math.ceil(long / wide / 1.3) + 3 }, () => (side ? 0.2 + 1.25 * r() ** 1.5 : 0.4 + r() ** 1.2));
    let from = side && r() < 0.75 ? -0.12 : 0.02 + 0.08 * r();
    while (from < 0.95) { // pieces with bare wood between them
      const to = Math.min(from + (heavy ? (side ? 0.2 + 0.55 * r() : 0.35 + 0.8 * r()) : 0.14 + 0.3 * r()), side ? 0.55 + 0.42 * r() : 0.97); if (to <= from) break;
      if ((to - from) * long > wide * 2.6) paths.push({ at: along(points), long, wide, wood, lift, lumps, from, to, side });
      if (side) break; // further out no wood is drawn that it could lie on
      from = to + (heavy ? 0.03 + 0.08 * r() : 0.12 + 0.25 * r());
    }
  };
  run(axis, MAIN * L * (heavy ? 1 : 0.8), 0.01 * L, 1.15);
  for (const twig of [...twigs].sort((p, q) => flat(q) - flat(p))) {
    const wide = flat(twig), rise = Math.abs(twig.at(-1)[1] - twig[0][1]) / wide, tip = twig.at(-1);
    if (wide < 0.05 * L || rise > STEEP || tips.some(q => far(q, tip) < Math.max(APART * L, 0.09))) continue; // what hangs down holds nothing; twigs side by side share their snow
    tips.push(tip);
    if (r() > (heavy ? 0.2 : 0.5)) run(twig, (SIDE * L * (0.55 + 0.75 * r()) * (heavy ? 1 : 0.8)) / (1 + 0.35 * rise), 0.002 * L, 0.9, true);
  }
  return ROUND.map((M, level) => {
    const out = { P: [], N: [], bare: [], deep: [], I: [] }, fewer = Math.min(Math.max(paths.length / MOST[level], 1) ** 0.35, 1.5); // fewer pieces, each a little wider
    for (const { at, long, wide: narrow, wood, lift, lumps, from, to, side } of paths.slice(0, MOST[level])) {
      const wide = Math.max(narrow, 0.012) * fewer, n = Math.max(3 - (level > 2), Math.ceil(((to - from) * long) / (Math.max(wide, 0.03) * STEP[level]))), first = out.P.length;
      for (let i = 0; i <= n; i++) {
        const t = from + ((to - from) * i) / n, p = at(t), q = at(t + 0.06), o = at(t - 0.06), dx = q[0] - o[0], dz = q[2] - o[2], l = Math.hypot(dx, dz) || 1, steep = Math.abs(q[1] - o[1]) / l,
          ends = Math.min(((t - from) * long) / wide / 2.4, ((to - t) * long) / wide / 2.4, 1), round = Math.max(1 - (1 - ends) ** 2, 0) ** 0.7, holds = Math.min(Math.max((2 - steep) / 1.2, 0.1), 1),
          g = Math.max((t * long) / narrow / 1.3, 0), j = Math.floor(g), e = (g - j) ** 2 * (3 - 2 * (g - j)), lump = lumps[j] + (lumps[j + 1] - lumps[j]) * e,
          w = wide * (side ? (1 + 1.6 * Math.exp(-Math.max(t, 0) * 8)) * (1 - 0.55 * t) : 1 - 0.4 * t) * lump * round * holds, h = w * lift * (1.25 - 0.25 * lump), y = p[1] + wood * (1 - 0.7 * t), nose = i === 0 ? -1 : i === n ? 1 : 0;
        for (let m = 0; m < M; m++) {
          const under = m === M - 1, a = (Math.PI * m) / (M - 2), c = under ? 0 : Math.cos(a), s = under ? -0.05 : Math.sin(a), ny = under ? -1 : s + 0.08, k = Math.hypot(c, ny, nose * 0.9) || 1;
          out.P.push([p[0] + (dz / l) * c * w, y + s * h, p[2] - (dx / l) * c * w]);
          out.N.push([((dz / l) * c + (dx / l) * nose * 0.9) / k, ny / k, ((-dx / l) * c + (dz / l) * nose * 0.9) / k]);
          out.bare.push(y); out.deep.push(Math.max(s, 0) * h);
        }
      }
      for (let i = 0; i < n; i++) for (let m = 0; m < M; m++) { const a = first + i * M + m, b = first + i * M + ((m + 1) % M); out.I.push(a, b, a + M, b, b + M, a + M); }
    }
    return out;
  });
}
