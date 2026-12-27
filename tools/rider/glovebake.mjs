// The shape of his gloves, worked out as one smooth body: metacarpals and fingers as round cones that flow into each other, the ball of the thumb, padding on the back, the seam between back and palm.
//   node tools/rider/glovebake.mjs [try]      three seconds; puts both hands into public/rider/shell.bin in place of what was there, then run thin.mjs. Look: glove.mjs
// Written for the hand with bones 12 and 22 to 25: x to the thumb, y up the arm, z out of the back of the hand. The other hand is its mirror image in z.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as M } from 'three/addons/libs/meshopt_simplifier.module.js';
await M.ready;
const { hypot, sin, cos, min, max, abs, sqrt, floor, exp, PI } = Math, clamp = (x, a, b) => min(b, max(a, x)), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), mix = (a, b, t) => a + (b - a) * t;
const FILE = 'public/rider/shell.bin', CELL = 0.0012, TRIANGLES = 2430;
const KNUCKLE = -0.095; // as in src/motion/dress.js: the fingers turn about (0, KNUCKLE, -0.003)
/** Finger by finger from the thumb: place of the knuckle, length, how far it is bent as it is modelled, the way it points (dress.js turns them together again by -0.075 to 0.085), thickness at root and tip. */
const FINGERS = [
  { x: 0.0395, z: -0.004, long: 0.078, bend: 0.62, aside: 0.07, r: [0.0136, 0.0116] },
  { x: 0.0135, z: -0.0005, long: 0.088, bend: 0.7, aside: 0.028, r: [0.0139, 0.0118] },
  { x: -0.0125, z: -0.0015, long: 0.082, bend: 0.78, aside: -0.025, r: [0.0135, 0.0115] },
  { x: -0.0372, z: -0.006, long: 0.064, bend: 0.86, aside: -0.06, r: [0.0127, 0.0106] },
];
const SPREAD = [0.17, 0.055, -0.055, -0.17]; // while the shape is worked out the fingers stand apart, or neighbours would grow together
const THUMB = (points => { // a smooth curve through four places, with its thickness
  const at = i => points[clamp(i, 0, 3)];
  return Array.from({ length: 10 }, (_, n) => { const u = n / 3, i = min(2, floor(u)), t = u - i, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; return b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)); });
})([[0.02, -0.036, -0.014, 0.0185], [0.0435, -0.066, -0.026, 0.0168], [0.056, -0.095, -0.0375, 0.0147], [0.0565, -0.121, -0.0475, 0.0122]]);
/** Distance to a round cone from a to b, and how far along it the nearest point lies. */
function cone(px, py, pz, a, b) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, x = px - a[0], y = py - a[1], z = pz - a[2], t = clamp((x * bx + y * by + z * bz) / l2, 0, 1);
  return [hypot(x - bx * t, y - by * t, z - bz * t) - mix(a[3], b[3], t), t];
}
const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - (h * h * k) / 4; };
const turned = (x, y, a) => { const dy = y - KNUCKLE; return [x * cos(a) - dy * sin(a), x * sin(a) + dy * cos(a) + KNUCKLE]; };
const STEPS = 7;
const chain = FINGERS.map((f, k) => Array.from({ length: STEPS + 1 }, (_, i) => {
  const t = i / STEPS, w = t * f.bend, l = f.long - f.r[1], x = f.x + sin(f.aside) * l * t, y = KNUCKLE - (l * sin(w)) / f.bend, z = f.z - (l * (1 - cos(w))) / f.bend;
  // a little thicker over the two joints: there the lining bunches up
  const [X, Y] = turned(x, y, SPREAD[k]);
  return [X, Y, z, mix(...f.r, t ** 1.4) + 0.0006 * exp(-(((t - 0.42) / 0.1) ** 2)) - 0.0003 * exp(-(((t - 0.62) / 0.08) ** 2)), w];
}));
const palmZ = (x, y) => -0.004 - 0.0025 * soft(y, -0.09, -0.05) - 3 * x * x;
/** Distance to the whole hand; also which finger is nearest, and on which side of the seam a point lies (above 0: back of the hand). */
// round: how much further it is over the skin than straight across, m, so the weave runs evenly down the sides.
const said = { finger: -1, side: 0, t: 0, round: 0 };
const aside = (d, wide, high, s) => Math.tanh(d / wide) * max(0, high - abs(s));
function hand(x, y, z) {
  let body = 1;
  for (const f of FINGERS) body = join(body, cone(x, y, z, [f.x * 0.56, -0.03, -0.004, 0.0175], [f.x * 0.98, -0.088, f.z - 0.001, 0.0172])[0], 0.016);
  // the thick lining round the wrist, the ball of the thumb and the edge of the hand
  const wrist = max((hypot(x / 0.042, z / 0.0345) - 1) * 0.038, y + 0.008, -0.05 - y);
  body = join(body, wrist, 0.03);
  body = join(body, (hypot((x - 0.022) / 0.019, (y + 0.058) / 0.03, (z + 0.017) / 0.0145) - 1) * 0.0145, 0.012);
  body = join(body, (hypot((x + 0.03) / 0.018, (y + 0.062) / 0.034, (z + 0.014) / 0.0145) - 1) * 0.0145, 0.012);
  let near = 1, which = -1, side = 0, along = 0, beside = 0;
  chain.forEach((c, k) => {
    for (let i = 0; i < STEPS; i++) {
      const [d, t] = cone(x, y, z, c[i], c[i + 1]);
      if (d >= near) continue;
      near = d, which = k, along = (i + t) / STEPS, beside = x - mix(c[i][0], c[i + 1][0], t);
      const w = mix(c[i][4], c[i + 1][4], t), cy = mix(c[i][1], c[i + 1][1], t), cz = mix(c[i][2], c[i + 1][2], t);
      side = (z - cz) * cos(w) - (y - cy) * sin(w);
    }
  });
  let thumb = 1, over = 0, off = 0;
  for (let i = 0; i < 9; i++) { const [d, t] = cone(x, y, z, THUMB[i], THUMB[i + 1]); if (d < thumb) (thumb = d), (off = x - mix(THUMB[i][0], THUMB[i + 1][0], t)), (over = (x - mix(THUMB[i][0], THUMB[i + 1][0], t)) * 0.7 + (y - mix(THUMB[i][1], THUMB[i + 1][1], t)) * -0.1 + (z - mix(THUMB[i][2], THUMB[i + 1][2], t)) * 0.7); }
  const fingers = soft(body - near, -0.004, 0.004);
  let s = mix(z - palmZ(x, y), side, fingers);
  // padding: three soft bars over the back of the hand towards the knuckles, a plate on every finger, a thick patch in the palm
  let pad = 0;
  const palm = join(body, near, 0.007), back = soft(s, 0.004, 0.012);
  if (back > 0 && thumb > palm) {
    const bar = (a, b) => soft(y, a, a + 0.0045) * soft(-y, -b, -b + 0.0045);
    pad = back * (1 - fingers) * soft(-abs(x), -0.05, -0.044) * (0.0021 * bar(-0.1005, -0.0815) + 0.0011 * bar(-0.0785, -0.0675) + 0.0011 * bar(-0.0645, -0.054));
    if (which >= 0) pad += back * fingers * 0.0013 * (soft(along, 0.1, 0.15) * soft(-along, -0.4, -0.35) + soft(along, 0.48, 0.53) * soft(-along, -0.88, -0.8));
  }
  // nothing stands out beyond the strap: there everything runs together into the round of the wrist
  const wide = max(0, -0.047 - y) * 1.25, strap = (hypot(x / (0.0432 + wide), z / (0.0362 + wide)) - 1) * (0.039 + wide);
  const all = -join(-join(palm - pad, thumb, 0.011), -strap, 0.006), t = soft(palm - thumb, -0.007, 0.007);
  said.finger = near < thumb ? which : -1, said.side = mix(s, over, t), said.t = along;
  said.round = mix(mix(aside(x, 0.02, 0.02, s), aside(beside, 0.005, 0.013, s), fingers), aside(off, 0.006, 0.014, over), t);
  return all;
}
// The surface: in every cell it runs through, one corner where its edges are cut, in the mean.
const low = [-0.082, -0.212, -0.09], size = [0.18, 0.206, 0.145].map(v => Math.ceil(v / CELL)), [nx, ny, nz] = size, value = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) value[id(i, j, k)] = hand(low[0] + i * CELL, low[1] + j * CELL, low[2] + k * CELL);
const TOP = -0.034, corners = [], index = [], at = new Int32Array(nx * ny * nz).fill(-1);
const EDGES = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) EDGES.push([a, a | b]);
for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
  const v = Array.from({ length: 8 }, (_, q) => value[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]), inside = v.reduce((m, d) => m + (d < 0), 0);
  if (!inside || inside === 8) continue;
  let n = 0; const p = [0, 0, 0];
  for (const [a, b] of EDGES) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); for (let q = 0; q < 3; q++) p[q] += mix((a >> q) & 1, (b >> q) & 1, t); n++; }
  at[id(i, j, k)] = corners.length;
  corners.push([low[0] + (i + p[0] / n) * CELL, low[1] + (j + p[1] / n) * CELL, low[2] + (k + p[2] / n) * CELL]);
}
for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
  const v = value[id(i, j, k)] < 0;
  for (const [da, db, on] of [[[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]]) {
    if (value[id(i + on[0], j + on[1], k + on[2])] < 0 === v) continue;
    const c = (a, b) => at[id(i - a * da[0] - b * db[0], j - a * da[1] - b * db[1], k - a * da[2] - b * db[2])], q = [c(0, 0), c(1, 0), c(1, 1), c(0, 1)];
    if (q.some(n => n < 0)) continue;
    if (!v) q.reverse();
    index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
  }
}
const slope = ([x, y, z]) => { const e = 0.0004, n = [hand(x + e, y, z) - hand(x - e, y, z), hand(x, y + e, z) - hand(x, y - e, z), hand(x, y, z + e) - hand(x, y, z - e)], l = hypot(...n) || 1; return n.map(v => v / l); };
const settle = p => { for (let i = 0; i < 4; i++) { const n = slope(p), d = hand(...p); p = p.map((v, q) => v - 0.9 * d * n[q]); } return p; };
const dense = corners.map(settle), flat = new Float32Array(dense.flat()), light = new Float32Array(dense.flatMap(slope));
const kept = index.filter((_, i) => { const t = i - (i % 3); return [0, 1, 2].some(q => dense[index[t + q]][1] < TOP); });
const [fewer, off] = M.simplifyWithAttributes(Uint32Array.from(kept), flat, 3, light, 3, [0.006, 0.006, 0.006], null, TRIANGLES * 3, 0.02, ['ErrorAbsolute']);
// Cut along the seam between back and palm, so each side has its own cloth and the border is a clean line.
const P = [], T = [], place = new Map();
const add = i => { if (!place.has(i)) { hand(...dense[i]); place.set(i, P.length); P.push({ p: dense[i], s: said.side }); } return place.get(i); }, cuts = new Map();
const between = (a, b) => { const n = a < b ? `${a},${b}` : `${b},${a}`; if (!cuts.has(n)) { const A = P[a], B = P[b], t = A.s / (A.s - B.s), p = A.p.map((v, q) => mix(v, B.p[q], t)); cuts.set(n, P.length); P.push({ p, s: 0 }); } return cuts.get(n); };
for (let i = 0; i < fewer.length; i += 3) {
  const t = [add(fewer[i]), add(fewer[i + 1]), add(fewer[i + 2])], up = t.map(k => P[k].s >= 0), many = up.filter(Boolean).length;
  if (many === 0 || many === 3) { T.push([many === 3, ...t]); continue; }
  const lone = up.findIndex(u => u === (many === 1)), [a, b, c] = [t[lone], t[(lone + 1) % 3], t[(lone + 2) % 3]], ab = between(a, b), ac = between(a, c);
  T.push([many === 1, a, ab, ac], [many !== 1, ab, b, c], [many !== 1, ab, c, ac]);
}
// Light, shade between the fingers, bones; and the fingers go back beside each other.
const rows = [], number = new Map(), faces = [];
const corner = (k, back) => {
  const key = 2 * k + back; if (number.has(key)) return number.get(key);
  let p = P[k].p.slice(), n = slope(p); hand(...p);
  const round = said.round, f = said.finger, root = f < 0 ? 0 : 1 - soft(-p[1], 0.096, 0.112), bone = f >= 0 && p[1] < KNUCKLE ? 22 + f : 12;
  let open = 1; for (const d of [0.004, 0.009, 0.018]) open -= (max(0, d - hand(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d)) / d) * 0.36;
  const seam = 0.72 + 0.28 * soft(abs(P[k].s), 0, 0.0025);
  if (bone > 12) { const a = -SPREAD[f] * (1 - root); [p[0], p[1]] = turned(p[0], p[1], a); [n[0], n[1]] = [n[0] * cos(a) - n[1] * sin(a), n[0] * sin(a) + n[1] * cos(a)]; }
  const u = clamp(0.04 - p[1] / 0.26, 0.01, 0.99), v = clamp(0.5 + (p[0] + round) / 0.24, 0.01, 0.99), m = back ? 0 : 8;
  rows.push([...p, ...n, ((m % 4) + 0.014 + 0.972 * u) / 4, (floor(m / 4) + 0.014 + 0.972 * v) / 4, clamp(open, 0.25, 1) * seam, bone, bone, 0]); // the second bone is its own again: so src/figure.js knows a hand from its strap
  number.set(key, rows.length - 1);
  return rows.length - 1;
};
for (const [back, ...t] of T) faces.push(t.map(k => corner(k, +back)));
console.log(`one glove: ${dense.length} corners -> ${rows.length}, ${kept.length / 3} triangles -> ${faces.length}, off by ${(1000 * off).toFixed(2)} mm`);

// Into the model: out goes every piece of a hand that reaches below the strap.
const bytes = readFileSync(FILE), b = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), [count, gearEnd, bodyEnd] = new Uint32Array(b, 0, 3), data = new Float32Array(b, 12, count * 12), old = new Uint16Array(b, 12 + count * 48);
const isHand = v => v === 11 || v === 12 || v >= 18, own = Int32Array.from({ length: count }, (_, i) => i), top = i => { while (own[i] !== i) i = own[i] = own[own[i]]; return i; };
for (let i = 0; i < old.length; i += 3) (own[top(old[i])] = top(old[i + 1])), (own[top(old[i + 1])] = top(old[i + 2]));
const deep = new Map(); for (let i = 0; i < count; i++) if (isHand(data[12 * i + 9])) deep.set(top(i), min(deep.get(top(i)) ?? 9, data[12 * i + 1]));
const gone = i => (deep.get(top(i)) ?? 9) < -0.05, to = new Int32Array(count).fill(-1), all = [];
for (let i = 0; i < count; i++) if (!gone(i)) (to[i] = all.length / 12), all.push(...data.subarray(12 * i, 12 * i + 12));
const list = [], ends = []; let put = false;
for (let i = 0; i <= old.length; i += 3) {
  if (i === gearEnd || i === bodyEnd) ends.push(list.length);
  if (i === old.length) break;
  if (!gone(old[i])) { list.push(to[old[i]], to[old[i + 1]], to[old[i + 2]]); continue; }
  if (put) continue; put = true;
  for (const side of [0, 1]) {
    const first = all.length / 12;
    for (const r of rows) { const c = r.slice(); if (!side) (c[2] *= -1), (c[5] *= -1), (c[9] = c[10] = c[9] === 12 ? 11 : c[9] - 4); all.push(...c); }
    for (const [x, y, z] of faces) list.push(first + x, first + (side ? z : y), first + (side ? y : z));
  }
}
const n = all.length / 12; if (n > 65535) throw new Error(`${n} corners: more than sixteen bits can count`);
console.log(`corners ${count} -> ${n}, triangles ${old.length / 3} -> ${list.length / 3}`);
if (!process.argv.includes('try')) {
  const out = Buffer.alloc(12 + n * 48 + list.length * 2);
  out.writeUInt32LE(n, 0), out.writeUInt32LE(ends[0], 4), out.writeUInt32LE(ends[1], 8);
  Buffer.from(new Float32Array(all).buffer).copy(out, 12), Buffer.from(new Uint16Array(list).buffer).copy(out, 12 + n * 48);
  writeFileSync(FILE, out);
}
