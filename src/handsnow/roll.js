// A ball that is rolled over the snow and grows. It knows nothing of this game or of graphics.
// Its shape is one distance from the middle for each of some thousand directions. Where it stands in the snow, snow sticks to it: a layer with torn edges,
// that is taken along and pressed flat the next time it comes round. So it grows where it rolls: always the same way gives a drum, turned now and then a ball.
// Nobody touches it: it costs nothing. It can do what a Lump (lump.js) can, so hands take, carry, throw and set it down like any other piece.
import { noise } from './lump.js';

const { min, max, abs, sqrt, hypot, PI, cbrt, acos, sin, cos } = Math;
const N = 65, V = N * N, M = N - 1; // directions: the eight sides of an octahedron folded out into a square
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), smooth = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
const dirs = new Float32Array(3 * V), same = new Uint16Array(V), share = new Float32Array(V);
let faces, next, from; // triangles; the neighbours of corner i are next[from[i]] .. next[from[i + 1] - 1]
{
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (2 * i) / M - 1, v = (2 * j) / M - 1, y = 1 - abs(u) - abs(v), s = a => (a < 0 ? -1 : 1), x = y < 0 ? (1 - abs(v)) * s(u) : u, z = y < 0 ? (1 - abs(u)) * s(v) : v, l = hypot(x, y, z), o = i + N * j;
    dirs[3 * o] = x / l; dirs[3 * o + 1] = y / l; dirs[3 * o + 2] = z / l;
    // along its edge the square meets itself, folded in the middle of each side
    const a = i === 0 || i === M ? min(o, i + N * (M - j)) : o, b = j === 0 || j === M ? min(o, M - i + N * j) : o;
    same[o] = min(a, b);
  }
  same[M] = same[N * M] = same[V - 1] = 0; // all four corners are one place
  const list = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const a = same[i + N * j], b = same[i + 1 + N * j], c = same[i + N * j + N], d = same[i + 1 + N * j + N], along = i < M / 2 === j < M / 2; // the folds must be edges
    for (const t of along ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]]) if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) list.push(...t);
  }
  faces = Uint32Array.from(list);
  const near = Array.from({ length: V }, () => new Set());
  for (let t = 0; t < list.length; t += 3) {
    const [a, b, c] = [list[t], list[t + 1], list[t + 2]], p = k => [dirs[3 * k], dirs[3 * k + 1], dirs[3 * k + 2]], [A, B, C] = [p(a), p(b), p(c)], u = B.map((x, i) => x - A[i]), v = C.map((x, i) => x - A[i]);
    const s = hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 18; // its part of the volume of a ball of radius 1
    for (const k of [a, b, c]) share[k] += s;
    near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b);
  }
  from = new Uint32Array(V + 1);
  for (let i = 0; i < V; i++) from[i + 1] = from[i] + near[i].size;
  next = Uint16Array.from(near.flatMap(s => [...s]));
}
/** How far the surface lies in a direction (of any length). */
export function reachTo(radii, x, y, z) {
  const l = abs(x) + abs(y) + abs(z) || 1;
  let u = x / l, v = z / l;
  if (y < 0) { const a = (1 - abs(v)) * (u < 0 ? -1 : 1); v = (1 - abs(u)) * (v < 0 ? -1 : 1); u = a; }
  const a = min((u + 1) * 0.5 * M, M - 1e-4), b = min((v + 1) * 0.5 * M, M - 1e-4), i = a | 0, j = b | 0, f = a - i, g = b - j, o = i + N * j;
  return (radii[o] * (1 - f) + radii[o + 1] * f) * (1 - g) + (radii[o + N] * (1 - f) + radii[o + N + 1] * f) * g;
}
/** Turns q by an angle about an axis of the world. */
function turnBy(q, x, y, z, a) {
  const s = sin(a / 2), w = cos(a / 2), X = x * s, Y = y * s, Z = z * s, { x: i, y: j, z: k, w: l } = q, A = w * i + X * l + Y * k - Z * j, B = w * j - X * k + Y * l + Z * i, C = w * k + X * j - Y * i + Z * l, D = w * l - X * i - Y * j - Z * k, m = hypot(A, B, C, D) || 1;
  q.x = A / m; q.y = B / m; q.z = C / m; q.w = D / m;
}
const place = new Float32Array(3 * V), tilt = new Float32Array(3 * V), light = new Float32Array(V), bins = new Float64Array(64);

export class Roll {
  round = 0; // how often it has gone round
  changed = true;
  even = 0; // above 0: nothing on it stands out or lies in by more than this share of its radius: round, with a rough crust (the snow of src/wobble/)
  constructor(r = 0.055, seed = 0) {
    this.seed = seed;
    this.r = new Float32Array(V);
    for (let i = 0; i < V; i++) { const k = 3 * same[i]; this.r[i] = r * (1 + 0.1 * noise(dirs[k] * 1.7 + seed, dirs[k + 1] * 1.7, dirs[k + 2] * 1.7, 3) + 0.06 * noise(dirs[k] * 5, dirs[k + 1] * 5 + seed, dirs[k + 2] * 5, 4)); }
    this.grain = new Float32Array(V); // its own lumps: they show where nothing rolls over them
    for (let i = 0; i < V; i++) { const k = 3 * i, x = dirs[k], y = dirs[k + 1], z = dirs[k + 2]; this.grain[i] = 0.09 * noise(x * 3.1, y * 3.1 + seed, z * 3.1, 5) + 0.06 * noise(x * 7.3 + seed, y * 7.3, z * 7.3, 6) + 0.035 * noise(x * 15, y * 15, z * 15 + seed, 7); }
    this.measure();
  }
  awake() { return this; }
  sleep() { return this; }
  get half() { return this.size.reach + 0.02; }
  at(x, y, z) { return hypot(x, y, z) - reachTo(this.r, x, y, z); }
  normal(x, y, z, out = [0, 0, 0]) {
    const e = 0.012, a = this.at(x + e, y, z) - this.at(x - e, y, z), b = this.at(x, y + e, z) - this.at(x, y - e, z), c = this.at(x, y, z + e) - this.at(x, y, z - e), l = hypot(a, b, c) || 1;
    out[0] = a / l; out[1] = b / l; out[2] = c / l;
    return out;
  }
  /** Where a line meets the snow, in metres along it, or -1. d has length 1. */
  ray(px, py, pz, dx, dy, dz, far = 2) {
    const b = px * dx + py * dy + pz * dz, q = b * b - (px * px + py * py + pz * pz) + this.half ** 2;
    if (q < 0) return -1;
    for (let t = max(-b - sqrt(q), 0), end = min(-b + sqrt(q), far); t < end; ) {
      const d = this.at(px + dx * t, py + dy * t, pz + dz * t);
      if (d < 0.0015) return t;
      t += max(d * 0.6, 0.002);
    }
    return -1;
  }
  measure() {
    let v = 0, reach = 0;
    for (let i = 0; i < V; i++) if (share[i]) (v += share[i] * this.r[i] ** 3), (reach = max(reach, this.r[i]));
    return (this.size = { volume: v * 1000, x: 0, y: 0, z: 0, radius: cbrt((3 * v) / (4 * PI)), reach });
  }
  /** How high its middle stands over a floor: it sinks in until enough of it lies on the snow to carry it, a single lump that sticks out does not. d: the way down, in its own axes. */
  stand(dx, dy, dz) {
    const R = this.r, r = this.size.radius, low = r * 0.6, wide = (this.size.reach - low) / 64 || 1e-6, need = 0.16 * r * r;
    bins.fill(0);
    for (let i = 0; i < V; i++) {
      if (!share[i]) continue;
      const h = R[i] * (dirs[3 * i] * dx + dirs[3 * i + 1] * dy + dirs[3 * i + 2] * dz);
      if (h > low) bins[min(((h - low) / wide) | 0, 63)] += share[i] * 3 * R[i] * R[i];
    }
    let sum = 0, k = 63;
    for (; k > 0 && sum + bins[k] < need; k--) sum += bins[k];
    return low + (k + 1 - (need - sum) / (bins[k] || need)) * wide;
  }
  /** It rolls on by (dx, dz) metres over snow whose way out is n, standing `deep` in it; `layer` metres of snow stick to it each time a place comes round.
      q: how it lies, { x, y, z, w }, is turned with it. A drum stands badly on its edge and tips over to where it is lower: so it becomes round by itself. */
  go(q, dx, dz, n, deep, layer) {
    const way = hypot(dx, dz);
    if (way < 1e-6) return this.high;
    const down = (a = 0) => { // the way down in its own axes, tipped to the side by a
      const s = sin(a), c = cos(a), sx = (-dz / way) * s, sz = (dx / way) * s, x = -n.x * c + sx, y = -n.y * c, z = -n.z * c + sz;
      const tx = 2 * (q.z * y - q.y * z), ty = 2 * (q.x * z - q.z * x), tz = 2 * (q.y * x - q.x * y);
      return [x + q.w * tx + q.z * ty - q.y * tz, y + q.w * ty + q.x * tz - q.z * tx, z + q.w * tz + q.y * tx - q.x * ty];
    };
    const d = down(), high = this.stand(...d), angle = way / high, tip = clamp(((this.stand(...down(-0.35)) - this.stand(...down(0.35))) / high) * 6, -1, 1) * min(angle * 0.24, 0.05);
    this.turn(d[0], d[1], d[2], high, deep, layer, angle);
    turnBy(q, dz / way, 0, -dx / way, angle);
    turnBy(q, dx / way, 0, dz / way, tip);
    this.measure();
    return (this.high = high);
  }
  /** It has rolled on by an angle and stands `deep` in the snow. d: the way down, in its own axes; high: how high its middle is over the floor; layer: how thick the snow
      sticks to it each time a place comes round. Gaps are filled first, and what stands out is pressed flat by its weight. */
  turn(dx, dy, dz, high, deep, layer, angle) {
    const R = this.r, r = this.size.radius, edge = min((high - deep) / high, 0.9), span = 2 * acos(edge), s = r / 0.05, t = this.round * 3.1 + this.seed, part = min(angle / span, 0.5);
    this.round += angle / (2 * PI);
    for (let i = 0; i < V; i++) {
      if (!share[i]) continue;
      const x = dirs[3 * i], y = dirs[3 * i + 1], z = dirs[3 * i + 2], c = x * dx + y * dy + z * dz;
      if (c < edge) {
        // the hollow sides of a drum fill up from their rim, with crumbs and under his hands
        const low = (this.even ? 1 + this.even * (4 * this.grain[i] - 0.3) : 0.88 + this.grain[i]) * r - R[i];
        if (low > 0) {
          let m = 0;
          for (let k = from[i]; k < from[i + 1]; k++) m += R[next[k]];
          R[i] += (m / (from[i + 1] - from[i]) - R[i]) * min(angle * 0.8, 0.3) + low * min(angle * 0.25, 0.3);
        }
        continue;
      }
      // whole scales come off the ground, some places stay bare until the next time
      const rag = 0.5 + 0.5 * noise(x * s + t, y * s, z * s, 21) + 0.35 * noise(x * s * 2.7, y * s * 2.7 + t, z * s * 2.7, 22);
      R[i] += layer * part * 1.7 * smooth(rag, 0.2, 0.7) * smooth(c, edge, edge + 0.3 * (1 - edge)) * clamp((1.3 * r - R[i]) / (0.3 * r), 0, 1.7);
      if (R[i] * c > high) R[i] += (high / c - R[i]) * min(part * 4, 0.6);
      // neighbours hold on to each other: no needles, no pits
      let m = 0;
      for (let k = from[i]; k < from[i + 1]; k++) m += R[next[k]];
      m /= from[i + 1] - from[i];
      R[i] += (m - R[i]) * min(part * 0.9, 0.4);
    }
    if (this.even) this.#rounder(Math.min(angle * 5, 0.6));
    this.#seam();
  }
  /** What stands out is worn down, what lies in is filled: the more, the further it is from round. Small lumps stay. */
  #rounder(much) {
    const R = this.r, r = this.size.radius, e = this.even;
    let was = 0, now = 0;
    for (let i = 0; i < V; i++) if (share[i]) { was += share[i] * R[i] ** 3; const off = R[i] / r - 1; R[i] += (r * (1 + e * Math.tanh(off / e)) - R[i]) * much; now += share[i] * R[i] ** 3; }
    const k = cbrt(was / now); // none of the snow is lost
    for (let i = 0; i < V; i++) R[i] *= k;
  }
  #seam() {
    for (let k = 0; k < N; k++) for (const o of [k, k + N * M, N * k, N * k + M]) this.r[o] = this.r[same[o]];
    this.changed = true;
  }
  /** Both hands press it together: rounder and smoother. */
  pack(much = 0.25) {
    const R = this.r, was = R.slice(), r = this.size.radius;
    for (let i = 0; i < V; i++) {
      if (!share[i]) continue;
      let m = 0;
      for (let k = from[i]; k < from[i + 1]; k++) m += was[next[k]];
      m /= from[i + 1] - from[i];
      R[i] += much * (0.8 * (m - was[i]) + 0.25 * (r - was[i]));
    }
    this.#seam();
    this.measure();
    return this;
  }
  /** A handful that sticks to it. */
  add(x, y, z, r, seed = 0) {
    const l = hypot(x, y, z) || 1;
    for (let i = 0; i < V; i++) {
      const k = 3 * same[i], d = hypot(dirs[k] * l - x, dirs[k + 1] * l - y, dirs[k + 2] * l - z) / r;
      if (d < 1.2) this.r[i] = max(this.r[i], l + r * 0.8 * (sqrt(max(1 - (d / 1.2) ** 2, 0)) - 0.35) * (1 + 0.4 * noise(dirs[k] * 14, dirs[k + 1] * 14, dirs[k + 2] * 14, seed)));
    }
    this.changed = true;
    this.measure();
    return this;
  }
  /** Its surface, as Lump.skin(). Arrays are shared: copy what must stay. */
  skin() {
    const R = this.r;
    tilt.fill(0);
    for (let i = 0; i < V; i++) { const r = R[i]; place[3 * i] = dirs[3 * i] * r; place[3 * i + 1] = dirs[3 * i + 1] * r; place[3 * i + 2] = dirs[3 * i + 2] * r; }
    for (let t = 0; t < faces.length; t += 3) {
      const a = 3 * faces[t], b = 3 * faces[t + 1], c = 3 * faces[t + 2], x = place[a], y = place[a + 1], z = place[a + 2], ux = place[b] - x, uy = place[b + 1] - y, uz = place[b + 2] - z, vx = place[c] - x, vy = place[c + 1] - y, vz = place[c + 2] - z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      tilt[a] += nx; tilt[a + 1] += ny; tilt[a + 2] += nz; tilt[b] += nx; tilt[b + 1] += ny; tilt[b + 2] += nz; tilt[c] += nx; tilt[c + 1] += ny; tilt[c + 2] += nz;
    }
    for (let i = 0; i < V; i++) {
      if (!share[i]) continue;
      const k = 3 * i, l = hypot(tilt[k], tilt[k + 1], tilt[k + 2]) || 1;
      tilt[k] /= l; tilt[k + 1] /= l; tilt[k + 2] /= l;
      let m = 0;
      for (let j = from[i]; j < from[i + 1]; j++) m += R[next[j]];
      light[i] = clamp(0.95 - (m / (from[i + 1] - from[i]) - R[i]) * 55, 0.35, 1); // a gap between two scales sees less sky
    }
    this.changed = false;
    return { corners: V, place, tilt, light, count: faces.length, faces };
  }
}
