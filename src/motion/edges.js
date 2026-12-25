// Where cloth ends it is turned in and sewn down: a rolled edge, as thick as the fabric makes it. Done once when an outfit is put on, on the model itself, so it costs nothing in the ride.
import { fabricOf } from './wardrobe.js';

const { atan2, hypot, floor, max, min, PI, abs } = Math;
/** The open ends: the bones of each, whether the edge is its lowest or highest line, what counts as near it, and the middle it runs round. */
const ENDS = [
  { bones: [16], way: 1, near: (x, y) => y < -0.05, mid: -0.009, part: 'jacket' },
  ...[7, 9].map(b => ({ bones: [b], way: 1, near: (x, y) => y < 0.05, mid: 0, part: 'jacket' })),
  ...[3, 5].map(b => ({ bones: [b], way: 1, near: (x, y) => y < 0.09, mid: 0, part: 'trousers' })),
  { bones: [14, 16], way: -1, near: (x, y, z) => y > 0.52 && hypot(x, z) > 0.11, mid: 0, part: 'jacket' }, // the collar
  { bones: [17], way: -1, near: (x, y) => y > 0.44, mid: -0.13, part: 'jacket' },
];
const BINS = 32, ROLL = 0.013, OUT = 0.029; // full thickness this far from the edge, none beyond that, metres
/** The height of an end all the way round. */
const line = (e, sewn) => {
  const at = new Float64Array(BINS).fill(e.way * 9);
  for (let j = 0; j < sewn.length; j += 12) {
    const x = sewn[j], y = sewn[j + 1], z = sewn[j + 2];
    if (!e.bones.includes(sewn[j + 9]) || !e.near(x, y, z)) continue;
    const k = floor(((atan2(z, x - e.mid) + PI) / (2 * PI)) * BINS) % BINS;
    at[k] = e.way > 0 ? min(at[k], y) : max(at[k], y);
  }
  return at;
};
/** sewn: the model as it was made, data: the same one cut for the outfit; 12 numbers a corner, place, light. Rolls every open end by what its fabric says. */
export function roll(outfit, sewn, data) {
  for (const e of ENDS) {
    const thick = fabricOf(outfit, e.part).thick, at = line(e, sewn);
    if (!(thick > 0)) continue;
    for (let j = 0; j < sewn.length; j += 12) {
      const x = sewn[j], y = sewn[j + 1], z = sewn[j + 2];
      if (!e.bones.includes(sewn[j + 9]) || !e.near(x, y, z)) continue;
      const a = ((atan2(z, x - e.mid) + PI) / (2 * PI)) * BINS - 0.5, k = floor(a), l = at[(k + BINS) % BINS], r = at[(k + 1) % BINS];
      const edge = abs(l) > 8 ? r : abs(r) > 8 ? l : l + (r - l) * (a - k), t = min(1, max(0, (abs(y - edge) - ROLL) / (OUT - ROLL))), high = thick * (1 - t * t * (3 - 2 * t));
      if (high <= 0) continue;
      const nx = data[j + 3], ny = data[j + 4], nz = data[j + 5];
      (data[j] += nx * high), (data[j + 1] += ny * high), (data[j + 2] += nz * high);
      // the light on the step down to the cloth
      const tilt = ((e.way * thick * 6 * t * (1 - t)) / (OUT - ROLL)) * (1 - abs(ny)), s = 1 / hypot(nx, ny + tilt, nz);
      (data[j + 3] = nx * s), (data[j + 4] = (ny + tilt) * s), (data[j + 5] = nz * s);
    }
  }
}
/** The trousers were a single sheet, and from below one looked up into nothing: an underside for the open end, a piece of lining, and dark cloth from there to the shin. The new corners belong to the legs and come before `at` in the index. */
export function linedLegs(data, index, at) {
  const old = data.length / 12, corners = [], faces = [], IN = 0.004, UP = 0.015;
  const place = i => [0, 1, 2].map(k => Math.round(data[12 * i + k] * 5000)).join() + '|' + data[12 * i + 9];
  const edges = new Map();
  for (let i = 0; i < at; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (!t.every(k => (data[12 * k + 9] === 3 || data[12 * k + 9] === 5) && data[12 * k + 1] < 0.09)) continue;
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3], pa = place(a), pb = place(b), n = pa < pb ? pa + pb : pb + pa;
      edges.set(n, edges.has(n) ? null : [a, b]);
    }
  }
  // Every new corner keeps the light of the corner it comes from: so it moves with the same fold, and nothing tears open. Its own shade makes it an inside.
  const corner = (i, inward, up, shade = 0.3) => {
    const j = 12 * i, c = [...data.subarray(j, j + 12)], r = hypot(c[0], c[2]) || 1, k = (r - inward) / r;
    (c[0] *= k), (c[2] *= k), (c[1] += up);
    c[8] *= shade;
    corners.push(...c);
    return old + corners.length / 12 - 1;
  };
  const shin = i => { const n = corner(i, hypot(data[12 * i], data[12 * i + 2]) - 0.05, 0.05, 0.12), c = 12 * (n - old); return (corners[c + 10] = corners[c + 9]), (corners[c + 11] = 0), n; };
  let many = 0;
  for (const e of edges.values()) {
    if (!e || data[12 * e[0] + 1] > 0.05 || data[12 * e[1] + 1] > 0.05 || (data[12 * e[0] + 6] * 4) % 4 >= 1) continue; // the band round the end, not the sheet under it
    const [a, b] = e, o1 = corner(a, 0, 0, 0.8), o2 = corner(b, 0, 0, 0.8), i1 = corner(a, IN, 0, 0.6), i2 = corner(b, IN, 0, 0.6), u1 = corner(a, IN, UP), u2 = corner(b, IN, UP), s1 = shin(a), s2 = shin(b);
    faces.push(o2, o1, i1, o2, i1, i2, i2, i1, u1, i2, u1, u2, u2, u1, s1, u2, s1, s2);
    many++;
  }
  const more = new Float32Array(data.length + corners.length), total = index.length + faces.length, all = more.length / 12 > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  more.set(data);
  more.set(corners, data.length);
  all.set(index.subarray(0, at));
  all.set(faces, at);
  all.set(index.subarray(at), at + faces.length);
  return { data: more, index: all, at: at + faces.length, many };
}
