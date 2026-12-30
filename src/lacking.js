// The maps a mountain does not have (`files` in its mountain.json says which it has), made at the start from what is there: its ground, its runs and its trees. A new mountain runs with a ground,
// a list of runs and lifts and nothing else; every map baked from real data (docs/MOUNTAINS.md) then takes the place of a rule from here. Only mountains with `files` ever load this.
import { HALF, QUADS, STEPS } from './far-tiles.js';
import { belt, mountain } from './mountain.js';

const WIDE = 20000, // metres the wide map reaches each way, 10 m a point; the far one: 50000, 25 m
  FAR = 50000,
  GROOMED = { novice: 13, easy: 13, intermediate: 14, advanced: 12, expert: 10 }; // half the width of a run, as in tools/snow.py
const unit = v => Math.min(Math.max(v, 0), 1),
  soft = v => unit(v) ** 2 * (3 - 2 * unit(v)),
  /** Folds the axis up like a paper strip n long: over the edge the same land comes back mirrored, so nothing breaks there. */
  fold = (i, n) => ((i = ((i % (2 * n)) + 2 * n) % (2 * n)) < n ? i : 2 * n - 1 - i);

/** Takes and gives the list of src/maps.js. */
export function fill([meta, h, control, far, peak, cover, tiles, rock, stone, crags, pages, bv, bi, bb, tr, tc, lanes, roads, st, ss, data, ways, things]) {
  const near = control && peak && far && tiles ? null : h.raw(),
    cells = Math.ceil(meta.width / 100) * Math.ceil(meta.height / 100),
    none = new ArrayBuffer(0);
  data = { lifts: [], pistes: [], ...data };
  if (!tr) (tr = none), (tc = new ArrayBuffer(4 * (cells + 1)));
  if (!bv) bv = bi = bb = none;
  const runs = data.pistes.filter(p => !p.area && p.pts.length > 1 && p.level !== 'freeride' && ['downhill', 'connection', 'snow_park', 'sled'].includes(p.kind)).map(drawn);
  lanes ??= lanesOf(meta, runs);
  control ??= controlOf(meta, near, runs, new Float32Array(tr));
  roads ??= new ArrayBuffer((meta.width >> 1) * (meta.height >> 1) * 2);
  pages ??= new ArrayBuffer(Math.ceil(meta.width / 32) * Math.ceil(meta.height / 32) * 2); // no page of measured rock anywhere
  crags ??= new Uint8Array(16320 * 68).fill(128).buffer;
  const land = near && beyond(meta, near);
  peak ??= heights(land, WIDE, 10, mountain.maps.wide);
  far ??= heights(land, FAR, 25, mountain.maps.far);
  rock ??= steepness(new Uint16Array(peak), mountain.maps.wide[1]);
  cover ??= coverOf(meta, new Uint8Array(control), new Uint8Array(rock), new Uint16Array(peak));
  if (!stone) for (let i = 2, s = new Uint8Array((stone = new ArrayBuffer(16e6))); i < s.length; i += 4) s[i] = s[i + 1] = 128; // rock without layers
  tiles ??= tilesOf(meta, near, new Uint16Array(peak), new Uint16Array(far));
  return [meta, h, control, far, peak, cover, tiles, rock, stone, crags, pages, bv, bi, bb, tr, tc, lanes, roads, st, ss, data, ways, things];
}

/** A run as a groomer drives it: a point every 3 m with its direction and the way along it. */
function drawn({ pts, kind, level }) {
  const at = [];
  let along = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, L = Math.hypot(dx, dz);
    if (L < 0.1) continue;
    for (let t = at.length * 3 - along; t < L; t += 3) at.push([ax + (dx * t) / L, az + (dz * t) / L]);
    along += L;
  }
  const mean = at.map((_, i) => [0, 1].map(k => { let sum = 0; for (let o = -5; o < 6; o++) sum += at[Math.min(Math.max(i + o, 0), at.length - 1)][k]; return sum / 11; })); // corners bend
  return { half: kind === 'downhill' ? (GROOMED[level] ?? 10) : 5, points: mean.map(([x, z], i) => { const a = mean[Math.max(i - 1, 0)], b = mean[Math.min(i + 1, mean.length - 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x, z, (b[0] - a[0]) / L, (b[1] - a[1]) / L]; }) }; // prettier-ignore
}
/** Calls back for every cell of `size` metres whose middle lies within `reach` of a point of the runs: number of the cell, the point, from it to the cell, metres along all runs. */
function around({ west, north, width, height }, runs, size, reach, tell) {
  const W = (width * 2) / size, H = (height * 2) / size;
  let along = 0;
  for (const run of runs) {
    for (const p of run.points) {
      for (let j = Math.max(Math.ceil((p[1] - reach - north) / size - 0.5), 0); j < H && north + (j + 0.5) * size < p[1] + reach; j++)
        for (let i = Math.max(Math.ceil((p[0] - reach - west) / size - 0.5), 0); i < W && west + (i + 0.5) * size < p[0] + reach; i++) tell(j * W + i, p, west + (i + 0.5) * size - p[0], north + (j + 0.5) * size - p[1], along, run);
      along += 3;
    }
    along += 137; // the pattern of one run does not go on in the next
  }
}
/** For every 8 m: metres beside the middle of the nearest run, and along it (tools/bake_lanes.py). */
function lanesOf(meta, runs) {
  const out = new Float32Array((meta.width >> 2) * (meta.height >> 2) * 2), best = new Float32Array(out.length / 2).fill(3600);
  for (let i = 0; i < out.length; i += 2) out[i] = 999;
  around(meta, runs, 8, 60, (o, [, , ux, uz], x, z, along) => {
    const d = x * x + z * z;
    if (d < best[o]) (best[o] = d), (out[o * 2] = ux * z - uz * x), (out[o * 2 + 1] = along + x * ux + z * uz);
  });
  return out.buffer;
}
/** For every 4 m: groomed, bare rock, woods, glacier (0 to 255). */
function controlOf(meta, near, runs, trees) {
  const W = meta.width >> 1, H = meta.height >> 1, out = new Uint8Array(W * H * 4);
  around(meta, runs, 4, 18, (o, p, x, z, along, { half }) => (out[o * 4] = Math.max(out[o * 4], 255 * unit((half + 2 - Math.hypot(x, z)) / 4))));
  for (let j = 1; j < H - 1; j++)
    for (let i = 1; i < W - 1; i++) {
      const o = (j * 2 * meta.width + i * 2), steep = Math.atan(Math.hypot(near[o + 2] - near[o - 2], near[o + 2 * meta.width] - near[o - 2 * meta.width]) / 8) * 57.3; // prettier-ignore
      out[(j * W + i) * 4 + 1] = 255 * unit((steep - 40) / 16) * (1 - out[(j * W + i) * 4] / 255);
    }
  for (let k = 0; k < trees.length; k += 4) {
    const i = Math.floor((trees[k] - meta.west) / 4), j = Math.floor((trees[k + 2] - meta.north) / 4), wood = 255 * unit(trees[k + 3] / 30);
    for (let b = Math.max(j - 1, 0); b < Math.min(j + 2, H); b++)
      for (let a = Math.max(i - 1, 0); a < Math.min(i + 2, W); a++) out[(b * W + a) * 4 + 2] = Math.max(out[(b * W + a) * 4 + 2], a === i && b === j ? wood : wood / 2);
  }
  return out.buffer;
}
/** The land at x, z, also outside the near map: there the same mountain comes back mirrored, now lower and now higher, so that no two of them are alike. */
function beyond({ west, north, width: W, height: H }, near) {
  const low = near.reduce((a, b) => Math.min(a, b)), east = west + 2 * W, south = north + 2 * H;
  return (x, z) => {
    const i = Math.floor((x - west) / 2), j = Math.floor((z - north) / 2), y = near[fold(j, H) * W + fold(i, W)],
      d = Math.hypot(Math.max(west - x, x - east, 0), Math.max(north - z, z - south, 0));
    return d ? low + (y - low) * (1 + soft(d / 2500) * (0.45 * Math.sin(x / 2900 + 1.3 * Math.sin(z / 5100)) * Math.cos(z / 2300 + 0.7) - 0.4)) : y;
  };
}
/** The land as 16 bits, 4000 by 4000, `size` metres a point. */
function heights(land, half, size, [low, step]) {
  const out = new Uint16Array(16e6);
  for (let j = 0, o = 0; j < 4000; j++) for (let i = 0; i < 4000; i++, o++) out[o] = Math.min(Math.max((land((i + 0.5) * size - half, (j + 0.5) * size - half) - low) / step, 0), 65535) + 0.5;
  return out.buffer;
}
/** How much bare rock each 10 m show: where it is steep. */
function steepness(peak, step) {
  const out = new Uint8Array(16e6), least = (Math.tan(40 / 57.3) * 20) / step, k = 255 / ((Math.tan(56 / 57.3) * 20) / step - least);
  for (let o = 4001; o < 16e6 - 4001; o++) out[o] = Math.min(Math.max((Math.hypot(peak[o + 1] - peak[o - 1], peak[o + 4000] - peak[o - 4000]) - least) * k, 0), 255);
  return out.buffer;
}
/** For every 20 m of the wide map: woods, open sky, bare rock, broken ground. */
function coverOf({ west, north, width, height }, control, rock, peak) {
  const out = new Uint8Array(16e6), W = Math.floor(width / 10), H = Math.floor(height / 10), wood = new Float32Array(W * H), end = (belt(2150) - mountain.maps.wide[0]) / mountain.maps.wide[1];
  for (let j = 0; j < H * 5; j++) for (let i = 0; i < W * 5; i++) wood[Math.floor(j / 5) * W + Math.floor(i / 5)] += control[(j * (width >> 1) + i) * 4 + 2] / 10; // full where trees of 12 m stand close
  for (let j = 0, o = 0; j < 2000; j++)
    for (let i = 0; i < 2000; i++, o += 4) {
      const at = (j * 2 * 4000 + i * 2), a = fold(Math.floor((i * 20 + 10 - WIDE - west) / 20), W), b = fold(Math.floor((j * 20 + 10 - WIDE - north) / 20), H); // prettier-ignore
      out[o] = Math.min(wood[b * W + a], 255) * unit((end - peak[at]) * mountain.maps.wide[1] / 150);
      out[o + 1] = 235;
      out[o + 2] = rock[at];
      out[o + 3] = rock[at] >> 1;
    }
  return out.buffer;
}
/** How finely each square of the ground must be drawn (tools/bake_tiles.py measures it to the point; this looks at the middle of every edge): fault in cm, lowest and highest in half metres. */
function tilesOf({ west, north, width: W, height: H }, near, peak, far) {
  const [w0, w1] = mountain.maps.wide, [f0, f1] = mountain.maps.far, east = west + 2 * W, south = north + 2 * H,
    read = (m, half, size, x, z) => m[Math.min(Math.floor((z + half) / size), 3999) * 4000 + Math.min(Math.floor((x + half) / size), 3999)],
    land = (x, z) =>
      x >= west && z >= north && x < east && z < south ? near[Math.floor((z - north) / 2) * W + Math.floor((x - west) / 2)]
      : Math.max(Math.abs(x), Math.abs(z)) < 19300 ? read(peak, WIDE, 10, x, z) * w1 + w0
      : read(far, FAR, 25, x, z) * f1 + f0; // prettier-ignore
  const root = QUADS * STEPS[0], many = (2 * HALF) / root, level = STEPS.map(s => { const n = (2 * HALF) / (QUADS * s); return { n, fault: new Float32Array(n * n), low: new Float32Array(n * n).fill(1e9), high: new Float32Array(n * n).fill(-1e9) }; });
  /** Measures a square of the ground, its corner at x, z: `n` steps of `size` metres each way, for the levels `from` to `to`; a step of a level is an even number of these. */
  const square = (x0, z0, n, size, from, to) => {
    const y = new Float32Array((n + 1) ** 2), R = n + 1;
    for (let j = 0, o = 0; j < R; j++) for (let i = 0; i < R; i++, o++) y[o] = land(x0 + i * size + 0.01, z0 + j * size + 0.01);
    for (let l = from; l <= to; l++) {
      const { n: N, fault, low, high } = level[l], k = STEPS[l] / size, m = k / 2, wide = QUADS * STEPS[l], left = (x0 + HALF) / wide, top = (z0 + HALF) / wide;
      for (let j = 0; j < n; j += k)
        for (let i = 0; i < n; i += k) {
          const o = j * R + i, a = y[o], b = y[o + k], c = y[o + k * R], d = y[o + k * R + k],
            miss = Math.max(Math.abs(y[o + m] - (a + b) / 2), Math.abs(y[o + m * R] - (a + c) / 2), Math.abs(y[o + m * R + m] - (a + d) / 2), Math.abs(y[o + m * R + m] - (b + c) / 2)),
            t = Math.floor(top + (j * size) / wide) * N + Math.floor(left + (i * size) / wide);
          if (miss > fault[t]) fault[t] = miss;
        }
      if (l < to) continue;
      for (let j = 0, o = 0; j < R; j++) for (let i = 0; i < R; i++, o++) { const t = Math.min(Math.floor(top + (j * size) / wide), N - 1) * N + Math.min(Math.floor(left + (i * size) / wide), N - 1); if (y[o] < low[t]) low[t] = y[o]; if (y[o] > high[t]) high[t] = y[o]; } // prettier-ignore
    }
  };
  const L = STEPS.indexOf(32), last = STEPS.length - 1;
  for (let j = 0; j < many; j++) for (let i = 0; i < many; i++) square(i * root - HALF, j * root - HALF, root / 16, 16, 0, L);
  // Finer than 32 m: a quarter of the fault for half the step, as in any smooth bend; where the near map lies it is measured.
  for (let l = L + 1; l <= last; l++) {
    const a = level[l - 1], b = level[l];
    for (let j = 0, o = 0; j < b.n; j++) for (let i = 0; i < b.n; i++, o++) { const t = (j >> 1) * a.n + (i >> 1); (b.fault[o] = a.fault[t] / 4), (b.low[o] = a.low[t]), (b.high[o] = a.high[t]); } // prettier-ignore
  }
  const fine = QUADS * STEPS[L + 1];
  for (let z = Math.floor(north / fine) * fine; z < south; z += fine) for (let x = Math.floor(west / fine) * fine; x < east; x += fine) square(x, z, fine / 2, 2, L + 1, last);
  const out = new ArrayBuffer(level.reduce((sum, { n }) => sum + n * n * 6, 0));
  for (let l = last - 1; l >= 0; l--) { // a large tile is never better, lower or higher than what lies in it
    const a = level[l], b = level[l + 1];
    for (let j = 0, o = 0; j < b.n; j++) for (let i = 0; i < b.n; i++, o++) { const t = (j >> 1) * a.n + (i >> 1); (a.fault[t] = Math.max(a.fault[t], b.fault[o])), (a.low[t] = Math.min(a.low[t], b.low[o])), (a.high[t] = Math.max(a.high[t], b.high[o])); } // prettier-ignore
  }
  let at = 0;
  for (const { n, fault, low, high } of level) {
    const f = new Uint16Array(out, at, n * n * 3), y = new Int16Array(out, at, n * n * 3);
    for (let t = 0; t < n * n; t++) (f[t * 3] = Math.min(Math.ceil(fault[t] * 100), 65535)), (y[t * 3 + 1] = Math.floor(low[t] * 2) - 4), (y[t * 3 + 2] = Math.ceil(high[t] * 2) + 4);
    at += n * n * 6;
  }
  return out;
}
