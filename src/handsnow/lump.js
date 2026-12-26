// A lump of snow that hands can work: pressed, pulled, torn, packed, joined. It knows nothing of this game, of graphics or of time.
// A small box of distances to the surface (below 0: snow). Every touch moves or changes these numbers once and for all, so nothing in it can swing,
// spring back or lag behind the hand. Nobody touches it: it costs nothing.
const { min, max, abs, sqrt, floor, round, hypot, cos, sin } = Math;
export const N = 64; // cells each way
const NN = N * N,
  ALL = N * N * N,
  FAR = 3.5; // cells beyond which a distance is just "far"
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const bump = t => (t >= 1 ? 0 : (1 - t * t) ** 2);
/** Smooth noise, -1..1, the same for the same place and seed. */
function hash(i, j, k, s) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647) ^ Math.imul(s + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}
export function noise(x, y, z, s = 0) {
  const i = floor(x), j = floor(y), k = floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h);
  const a = (b, c) => hash(i, j + b, k + c, s) * (1 - u) + hash(i + 1, j + b, k + c, s) * u;
  return (a(0, 0) * (1 - v) + a(1, 0) * v) * (1 - w) + (a(0, 1) * (1 - v) + a(1, 1) * v) * w;
}
/** Lumpy like broken snow: big forms, then smaller ones. */
const rough = (x, y, z, s) => 0.6 * noise(x / 0.045, y / 0.045, z / 0.045, s) + 0.3 * noise(x / 0.019, y / 0.019, z / 0.019, s + 1) + 0.16 * noise(x / 0.0095, y / 0.0095, z / 0.0095, s + 2);
const spare = new Float32Array(ALL);
const V = 60000;
const place = new Float32Array(3 * V), tilt = new Float32Array(3 * V), light = new Float32Array(V), faces = new Uint32Array(6 * V), who = new Int32Array(ALL);

export class Lump {
  /** cell: metres. The box is 64 cells wide and its middle is the lump's own zero. */
  constructor(cell = 0.0045) {
    this.cell = cell;
    this.f = new Float32Array(ALL).fill(FAR * cell);
    this.lo = [N, N, N]; // the cells that hold something
    this.hi = [-1, -1, -1];
    this.changed = true;
  }
  /** Nobody touches it: it keeps an eighth of the numbers' room. */
  sleep() {
    if (!this.f) return this;
    const k = 127 / (FAR * this.cell), s = (this.small = new Int8Array(ALL));
    for (let i = 0; i < ALL; i++) s[i] = round(clamp(this.f[i] * k, -127, 127));
    this.f = null;
    return this;
  }
  awake() {
    if (this.f) return this;
    const k = (FAR * this.cell) / 127, s = this.small, f = (this.f = new Float32Array(ALL));
    for (let i = 0; i < ALL; i++) f[i] = s[i] * k;
    this.small = null;
    return this;
  }
  /** Half the width of the box. */
  get half() { return ((N - 1) / 2) * this.cell; }
  #box(x, y, z, r) {
    const c = this.cell, m = (N - 1) / 2, a = v => clamp(floor((v - r) / c + m), 1, N - 2), b = v => clamp(Math.ceil((v + r) / c + m), 1, N - 2);
    return [a(x), a(y), a(z), b(x), b(y), b(z)];
  }
  #grow([a, b, c, d, e, f]) {
    const { lo, hi } = this;
    lo[0] = min(lo[0], a); lo[1] = min(lo[1], b); lo[2] = min(lo[2], c);
    hi[0] = max(hi[0], d); hi[1] = max(hi[1], e); hi[2] = max(hi[2], f);
    this.changed = true;
  }
  /** Distance to the surface at a place in metres; below 0 inside. */
  at(x, y, z) {
    const m = (N - 1) / 2, u = clamp(x / this.cell + m, 0, N - 1.001), v = clamp(y / this.cell + m, 0, N - 1.001), w = clamp(z / this.cell + m, 0, N - 1.001);
    return this.#read(this.f, u, v, w);
  }
  #read(F, u, v, w) {
    const i = u | 0, j = v | 0, k = w | 0, f = u - i, g = v - j, h = w - k, o = i + N * j + NN * k;
    const a = F[o] + (F[o + 1] - F[o]) * f, b = F[o + N] + (F[o + N + 1] - F[o + N]) * f, c = F[o + NN] + (F[o + NN + 1] - F[o + NN]) * f, d = F[o + NN + N] + (F[o + NN + N + 1] - F[o + NN + N]) * f;
    return (a + (b - a) * g) * (1 - h) + (c + (d - c) * g) * h;
  }
  /** The way out of the snow at a place. */
  normal(x, y, z, out = [0, 0, 0]) {
    const e = this.cell, a = this.at(x + e, y, z) - this.at(x - e, y, z), b = this.at(x, y + e, z) - this.at(x, y - e, z), c = this.at(x, y, z + e) - this.at(x, y, z - e), l = hypot(a, b, c) || 1;
    out[0] = a / l; out[1] = b / l; out[2] = c / l;
    return out;
  }
  /** Where a line meets the snow, in metres along it, or -1. d has length 1. */
  ray(px, py, pz, dx, dy, dz, far = 2) {
    const h = this.half * 0.97;
    let t0 = 0, t1 = far;
    for (const [p, d] of [[px, dx], [py, dy], [pz, dz]]) {
      if (abs(d) < 1e-6) { if (abs(p) > h) return -1; continue; }
      const a = (-h - p) / d, b = (h - p) / d;
      t0 = max(t0, min(a, b)); t1 = min(t1, max(a, b));
    }
    for (let t = t0; t < t1; ) {
      const d = this.at(px + dx * t, py + dy * t, pz + dz * t);
      if (d < 0) { // came through it on this step
        let a = max(t - this.cell, 0), b = t;
        for (let i = 0; i < 6; i++) { const m = (a + b) / 2; this.at(px + dx * m, py + dy * m, pz + dz * m) < 0 ? (b = m) : (a = m); }
        return b;
      }
      t += clamp(d * 0.6, this.cell * 0.4, this.cell * 2);
    }
    return -1;
  }
  /** Puts snow on: a ball, joined softly with what is there. lumpy: how broken it is, 0..1; flat: lower than wide. */
  add(x, y, z, r, seed = 0, lumpy = 1, flat = 1) {
    const b = this.#box(x, y, z, r * 1.35 + 0.012), c = this.cell, m = (N - 1) / 2, F = this.f, k = 0.35 * r, most = FAR * c;
    for (let K = b[2]; K <= b[5]; K++) for (let J = b[1]; J <= b[4]; J++) for (let I = b[0]; I <= b[3]; I++) {
      const X = (I - m) * c, Y = (J - m) * c, Z = (K - m) * c, dx = X - x, dy = (Y - y) / flat, dz = Z - z;
      const d = hypot(dx, dy, dz) - r + (lumpy ? lumpy * 0.2 * r * rough(X, Y, Z, seed) : 0), o = I + N * J + NN * K, a = F[o], h = max(k - abs(a - d), 0) / k;
      F[o] = clamp(min(a, d) - (a < most * 0.99 ? h * h * k * 0.25 : 0), -most, most);
    }
    this.#grow(b);
    return this;
  }
  /** Snow that is taken away: a bite with a torn edge. */
  cut(x, y, z, r, seed = 0, torn = 1) {
    const b = this.#box(x, y, z, r * 1.3), c = this.cell, m = (N - 1) / 2, F = this.f, most = FAR * c;
    for (let K = b[2]; K <= b[5]; K++) for (let J = b[1]; J <= b[4]; J++) for (let I = b[0]; I <= b[3]; I++) {
      const X = (I - m) * c, Y = (J - m) * c, Z = (K - m) * c, d = r - hypot(X - x, Y - y, Z - z) + torn * 0.25 * r * rough(X, Y, Z, seed), o = I + N * J + NN * K;
      F[o] = clamp(max(F[o], d), -most, most);
    }
    this.#grow(b);
    return this;
  }
  /** The snow round a hand goes along with it and stays there. p: where the hand was, d: how it moved, r: how far round it the snow comes along. */
  drag(px, py, pz, dx, dy, dz, r) {
    const len = hypot(dx, dy, dz);
    if (len < 1e-6) return this;
    const steps = Math.ceil(len / (r * 0.3)), F = this.f, c = this.cell, m = (N - 1) / 2;
    dx /= steps; dy /= steps; dz /= steps;
    for (let s = 0; s < steps; s++) {
      const x = px + dx * (s + 0.5), y = py + dy * (s + 0.5), z = pz + dz * (s + 0.5), b = this.#box(x, y, z, r);
      for (let K = b[2] - 1; K <= b[5] + 1; K++) for (let J = b[1] - 1; J <= b[4] + 1; J++) { const o = N * J + NN * K; spare.set(F.subarray(o, o + N), o); }
      for (let K = b[2]; K <= b[5]; K++) for (let J = b[1]; J <= b[4]; J++) for (let I = b[0]; I <= b[3]; I++) {
        const w = bump(hypot((I - m) * c - x, (J - m) * c - y, (K - m) * c - z) / r);
        if (w <= 0) continue;
        const u = I - (dx * w) / c, v = J - (dy * w) / c, q = K - (dz * w) / c, i = u | 0, j = v | 0, k = q | 0;
        if (i < b[0] - 1 || j < b[1] - 1 || k < b[2] - 1 || i > b[3] || j > b[4] || k > b[5]) continue;
        F[I + N * J + NN * K] = this.#read(spare, u, v, q);
      }
      this.#grow(b);
    }
    return this;
  }
  /** A hand rubs over it: what sticks out goes flat. much 0..1 */
  rub(x, y, z, r, much = 0.5) {
    const b = this.#box(x, y, z, r), F = this.f, c = this.cell, m = (N - 1) / 2;
    for (let K = b[2] - 1; K <= b[5] + 1; K++) for (let J = b[1] - 1; J <= b[4] + 1; J++) { const o = N * J + NN * K; spare.set(F.subarray(o, o + N), o); }
    for (let K = b[2]; K <= b[5]; K++) for (let J = b[1]; J <= b[4]; J++) for (let I = b[0]; I <= b[3]; I++) {
      const o = I + N * J + NN * K;
      if (abs(F[o]) >= 0.999 * FAR * c) continue;
      const w = much * bump(sqrt(((I - m) * c - x) ** 2 + ((J - m) * c - y) ** 2 + ((K - m) * c - z) ** 2) / r);
      if (w <= 0) continue;
      F[o] += w * ((spare[o - 1] + spare[o + 1] + spare[o - N] + spare[o + N] + spare[o - NN] + spare[o + NN]) / 6 - spare[o]);
    }
    this.changed = true;
    return this;
  }
  /** Both hands press it together: rounder, smoother and a little smaller. */
  pack(much = 0.25) {
    const s = this.measure(), F = this.f, c = this.cell, m = (N - 1) / 2;
    if (!s.volume) return this;
    const R = s.radius * (1 - 0.05 * much), b = this.#box(s.x, s.y, s.z, s.reach + 4 * c), most = FAR * c;
    this.rub(s.x, s.y, s.z, s.reach + 0.05, much);
    for (let K = b[2]; K <= b[5]; K++) for (let J = b[1]; J <= b[4]; J++) for (let I = b[0]; I <= b[3]; I++) {
      const o = I + N * J + NN * K, X = (I - m) * c, Y = (J - m) * c, Z = (K - m) * c;
      let d = sqrt((X - s.x) ** 2 + (Y - s.y) ** 2 + (Z - s.z) ** 2) - R;
      if ((d > most + 0.004 && F[o] >= most * 0.999) || (d < -most - 0.004 && F[o] <= -most * 0.999)) continue;
      d += 0.0035 * noise(X / 0.05, Y / 0.05, Z / 0.05, 5); // never as round as a billiard ball
      F[o] += much * (clamp(d, -most, most) - F[o]);
    }
    this.#grow(b);
    return this;
  }
  /** How much there is and where its middle lies: litres, metres. */
  measure() {
    const { lo, hi, f: F, cell: c } = this, m = (N - 1) / 2;
    let n = 0, x = 0, y = 0, z = 0;
    for (let K = max(lo[2], 0); K <= hi[2]; K++) for (let J = lo[1]; J <= hi[1]; J++) for (let I = lo[0]; I <= hi[0]; I++) {
      const w = clamp(0.5 - F[I + N * J + NN * K] / c, 0, 1);
      if (w > 0) (n += w), (x += w * I), (y += w * J), (z += w * K);
    }
    if (!n) return { volume: 0, x: 0, y: 0, z: 0, radius: 0, reach: 0 };
    x = (x / n - m) * c; y = (y / n - m) * c; z = (z / n - m) * c;
    let reach = 0;
    for (let K = lo[2]; K <= hi[2]; K++) for (let J = lo[1]; J <= hi[1]; J++) for (let I = lo[0]; I <= hi[0]; I++)
      if (F[I + N * J + NN * K] < 0) reach = max(reach, hypot((I - m) * c - x, (J - m) * c - y, (K - m) * c - z));
    return { volume: n * c ** 3 * 1000, x, y, z, radius: ((n * c ** 3 * 3) / (4 * Math.PI)) ** (1 / 3), reach };
  }
  /** Moves the snow in its box, so that a place becomes the middle: room to pull on every side. */
  center(x, y, z) {
    const c = this.cell, [i, j, k] = [round(x / c), round(y / c), round(z / c)];
    if (!i && !j && !k) return [0, 0, 0];
    spare.set(this.f);
    this.f.fill(FAR * c);
    for (let K = 0; K < N; K++) for (let J = 0; J < N; J++) {
      const Q = K + k, P = J + j;
      if (Q < 0 || P < 0 || Q >= N || P >= N) continue;
      const a = max(0, i), b = min(N, N + i), o = N * P + NN * Q;
      this.f.set(spare.subarray(o + a, o + b), a - i + N * J + NN * K);
    }
    const s = [i, j, k];
    for (let a = 0; a < 3; a++) (this.lo[a] = clamp(this.lo[a] - s[a], 1, N - 2)), (this.hi[a] = clamp(this.hi[a] - s[a], 1, N - 2));
    this.changed = true;
    return [i * c, j * c, k * c];
  }
  /** Bits that no longer hang on the biggest piece fall off. Returns them as [{ x, y, z, r }]. */
  loose() {
    const { lo, hi, f: F, cell: c } = this, m = (N - 1) / 2, parts = [], stack = [];
    who.fill(0);
    for (let K = lo[2]; K <= hi[2]; K++) for (let J = lo[1]; J <= hi[1]; J++) for (let I = lo[0]; I <= hi[0]; I++) {
      const o = I + N * J + NN * K;
      if (F[o] >= 0 || who[o]) continue;
      const p = { id: parts.length + 1, n: 0, x: 0, y: 0, z: 0 };
      parts.push(p);
      stack.push(o);
      who[o] = p.id;
      while (stack.length) {
        const q = stack.pop();
        p.n++; p.x += q % N; p.y += ((q / N) | 0) % N; p.z += (q / NN) | 0;
        for (const s of [1, -1, N, -N, NN, -NN]) if (q + s >= 0 && q + s < ALL && F[q + s] < 0 && !who[q + s]) (who[q + s] = p.id), stack.push(q + s);
      }
    }
    if (parts.length < 2) return [];
    const big = parts.reduce((a, b) => (b.n > a.n ? b : a)), out = FAR * c;
    // the cells round a fallen bit still know of it: they forget it too
    for (let o = NN + N + 1; o < ALL - NN - N - 1; o++) {
      if (who[o] && who[o] !== big.id) F[o] = out;
      else if (!who[o] && F[o] < out) {
        let near = false, mine = false;
        for (let k = -2; k <= 2 && !mine; k++) for (let j = -2; j <= 2 && !mine; j++) for (let i = -2; i <= 2; i++) { const q = o + i + N * j + NN * k; if (q < 0 || q >= ALL || !who[q]) continue; if (who[q] === big.id) { mine = true; break; } near = true; }
        if (near && !mine) F[o] = out;
      }
    }
    this.changed = true;
    return parts.filter(p => p !== big).map(p => ({ x: (p.x / p.n - m) * c, y: (p.y / p.n - m) * c, z: (p.z / p.n - m) * c, r: ((p.n * c ** 3 * 3) / (4 * Math.PI)) ** (1 / 3) }));
  }
  /** Another lump becomes part of this one. to(x, y, z, out): a place of this box in the box of the other. */
  join(other, to) {
    const F = this.f, c = this.cell, m = (N - 1) / 2, k = 0.008, h = other.half * 0.98, q = [0, 0, 0], most = FAR * c;
    for (let K = 1; K < N - 1; K++) for (let J = 1; J < N - 1; J++) for (let I = 1; I < N - 1; I++) {
      to((I - m) * c, (J - m) * c, (K - m) * c, q);
      if (abs(q[0]) > h || abs(q[1]) > h || abs(q[2]) > h) continue;
      const d = other.at(q[0], q[1], q[2]), o = I + N * J + NN * K, a = F[o];
      if (d >= FAR * other.cell * 0.98) continue;
      const s = max(k - abs(a - d), 0) / k;
      F[o] = clamp(min(a, d) - (a < most * 0.99 ? s * s * k * 0.25 : 0), -most, most);
    }
    this.lo = [1, 1, 1];
    this.hi = [N - 2, N - 2, N - 2];
    this.changed = true;
    return this;
  }
  /** Its surface, one corner to a cell, as near to smooth as the cells allow. Arrays are shared: copy what must stay. light: how open each corner lies, 0..1. */
  skin() {
    const { f: F, cell: c, lo, hi } = this, m = (N - 1) / 2, a = lo.map(v => max(v - 1, 1)), b = hi.map(v => min(v + 1, N - 3)), deep = 0.98 * FAR * c;
    let n = 0, t = 0;
    for (let K = a[2]; K <= b[2]; K++) for (let J = a[1]; J <= b[1]; J++) for (let I = a[0]; I <= b[0]; I++) {
      const o = I + N * J + NN * K;
      who[o] = -1;
      const v0 = F[o], s0 = v0 < 0;
      if (v0 >= deep || v0 <= -deep) continue; // far from any surface
      const v1 = F[o + 1], v2 = F[o + N], v3 = F[o + N + 1], v4 = F[o + NN], v5 = F[o + NN + 1], v6 = F[o + NN + N], v7 = F[o + NN + N + 1];
      if ((v1 < 0 === s0 && v2 < 0 === s0 && v3 < 0 === s0 && v4 < 0 === s0 && v5 < 0 === s0 && v6 < 0 === s0 && v7 < 0 === s0) || n >= V) continue;
      let x = 0, y = 0, z = 0, e = 0;
      // the twelve edges of the cell: along x, y, z
      if (v0 < 0 !== v1 < 0) (x += v0 / (v0 - v1)), e++;
      if (v2 < 0 !== v3 < 0) (x += v2 / (v2 - v3)), y++, e++;
      if (v4 < 0 !== v5 < 0) (x += v4 / (v4 - v5)), z++, e++;
      if (v6 < 0 !== v7 < 0) (x += v6 / (v6 - v7)), y++, z++, e++;
      if (v0 < 0 !== v2 < 0) (y += v0 / (v0 - v2)), e++;
      if (v1 < 0 !== v3 < 0) (y += v1 / (v1 - v3)), x++, e++;
      if (v4 < 0 !== v6 < 0) (y += v4 / (v4 - v6)), z++, e++;
      if (v5 < 0 !== v7 < 0) (y += v5 / (v5 - v7)), x++, z++, e++;
      if (v0 < 0 !== v4 < 0) (z += v0 / (v0 - v4)), e++;
      if (v1 < 0 !== v5 < 0) (z += v1 / (v1 - v5)), x++, e++;
      if (v2 < 0 !== v6 < 0) (z += v2 / (v2 - v6)), y++, e++;
      if (v3 < 0 !== v7 < 0) (z += v3 / (v3 - v7)), x++, y++, e++;
      const X = I + x / e, Y = J + y / e, Z = K + z / e, k = 3 * n;
      place[k] = (X - m) * c; place[k + 1] = (Y - m) * c; place[k + 2] = (Z - m) * c;
      const g = 0.9, nx = this.#read(F, X + g, Y, Z) - this.#read(F, X - g, Y, Z), ny = this.#read(F, X, Y + g, Z) - this.#read(F, X, Y - g, Z), nz = this.#read(F, X, Y, Z + g) - this.#read(F, X, Y, Z - g), l = hypot(nx, ny, nz) || 1;
      tilt[k] = nx / l; tilt[k + 1] = ny / l; tilt[k + 2] = nz / l;
      // In a dent less sky is seen: three looks outwards.
      let open = 0;
      for (let i = 0, s = 1.6; i < 3; i++, s *= 1.95) { const U = X + (nx / l) * s, Q = Y + (ny / l) * s, W = Z + (nz / l) * s; open += U > 0 && Q > 0 && W > 0 && U < N - 1 && Q < N - 1 && W < N - 1 ? clamp(this.#read(F, U, Q, W) / (min(s, FAR * 0.9) * c), 0, 1) : 1; }
      light[n] = open / 3;
      who[o] = n++;
    }
    for (let K = a[2]; K <= b[2]; K++) for (let J = a[1]; J <= b[1]; J++) for (let I = a[0]; I <= b[0]; I++) {
      const o = I + N * J + NN * K, s = F[o] < 0;
      if (F[o] >= deep || F[o] <= -deep) continue;
      for (let d = 0; d < 3; d++) {
        const one = d === 0 ? 1 : d === 1 ? N : NN, p = d === 0 ? N : d === 1 ? NN : 1, q = d === 0 ? NN : d === 1 ? 1 : N;
        if (F[o + one] < 0 === s) continue;
        const A = who[o], B = who[o - p], C = who[o - p - q], D = who[o - q];
        if (A < 0 || B < 0 || C < 0 || D < 0 || t > 6 * V - 6) continue;
        if (s) (faces[t++] = A), (faces[t++] = B), (faces[t++] = C), (faces[t++] = A), (faces[t++] = C), (faces[t++] = D);
        else (faces[t++] = A), (faces[t++] = C), (faces[t++] = B), (faces[t++] = A), (faces[t++] = D), (faces[t++] = C);
      }
    }
    this.changed = false;
    return { corners: n, place, tilt, light, count: t, faces };
  }
}
/** A few shapes for crumbs, as corner lists. */
export function crumb(seed, r = 1) {
  const p = [], T = [];
  const G = (1 + sqrt(5)) / 2, v = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(a => a.map(x => x / hypot(1, G)));
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]], mids = new Map();
  const mid = (a, b) => { const k = a < b ? a * 99 + b : b * 99 + a; if (!mids.has(k)) { const m = v[a].map((x, i) => x + v[b][i]), l = hypot(...m); mids.set(k, v.push(m.map(x => x / l)) - 1); } return mids.get(k); };
  for (const [a, b, c] of f) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); T.push(a, x, z, b, y, x, c, z, y, x, y, z); }
  for (const [x, y, z] of v) { const k = r * (1 + 0.42 * noise(x * 1.3 + seed * 7, y * 1.3, z * 1.3, seed) + 0.2 * noise(x * 3, y * 3 + seed * 3, z * 3, seed + 4)); p.push(x * k, y * k * (0.7 + 0.25 * cos(seed)), z * k * (0.85 + 0.2 * sin(seed * 2))); }
  return { place: p, faces: T };
}
