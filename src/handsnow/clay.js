// Snow on the ground that hands can work like clay: heaped up, pulled, pressed, patted, smoothed, dug. It knows nothing of this game or of graphics.
// The ground itself is the clay. Space is cut into blocks of 16 cells; a block is only kept once a hand has changed something in it, everywhere else the
// untouched ground answers. So it has no edge and no size, and costs nothing where nobody was. Numbers are distances to the surface, below 0 is snow.
// Every touch changes them once and for all: nothing in it can swing, spring back or lag behind the hand.

import { reachTo } from './roll.js';
import { snap } from './steps.js';

const { min, max, abs, floor, round, hypot, sqrt } = Math;
export const B = 16; // cells to a block, each way
const BB = B * B, BBB = BB * B, FAR = 3.5, BIG = 96;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const bump = t => (t >= 1 ? 0 : (1 - t * t) ** 2);
// How broken snow is: one cube of 64 cells of unevenness that repeats, made once; reading it costs nothing.
let cube;
function crumbs() {
  if (cube) return cube;
  cube = new Float32Array(64 ** 3);
  const hash = (i, j, k, s) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177) ^ Math.imul(s, 974634777); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  for (const [per, much, s] of [[8, 0.62, 1], [20, 0.34, 2], [32, 0.2, 3]]) {
    const at = new Int32Array(64), to = new Int32Array(64), f = new Float32Array(64), g = new Float32Array(per ** 3);
    for (let i = 0; i < 64; i++) { const u = (i * per) / 64, w = u - floor(u); at[i] = floor(u); to[i] = (at[i] + 1) % per; f[i] = w * w * (3 - 2 * w); }
    for (let k = 0; k < per; k++) for (let j = 0; j < per; j++) for (let i = 0; i < per; i++) g[i + per * (j + per * k)] = hash(i, j, k, s);
    for (let k = 0, o = 0; k < 64; k++) for (let j = 0; j < 64; j++) {
      const a = per * (at[j] + per * at[k]), b = per * (to[j] + per * at[k]), c = per * (at[j] + per * to[k]), d = per * (to[j] + per * to[k]);
      for (let i = 0; i < 64; i++, o++) {
        const p = at[i], q = to[i], t = f[i], A = g[a + p] + (g[a + q] - g[a + p]) * t, D = g[b + p] + (g[b + q] - g[b + p]) * t, E = g[c + p] + (g[c + q] - g[c + p]) * t, G = g[d + p] + (g[d + q] - g[d + p]) * t;
        cube[o] += much * ((A + (D - A) * f[j]) * (1 - f[k]) + (E + (G - E) * f[j]) * f[k]);
      }
    }
  }
  return cube;
}
const ROUND = [0, 1, 2, 3, 4, 5].flatMap(q => { const a = (q * Math.PI) / 3, r = q % 2 ? 0.13 : 0.07; return [Math.cos(a) * r, r * 0.6, Math.sin(a) * r]; });
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const key = (i, j, k) => ((i + 131072) * 262144 + (k + 131072)) * 131072 + (j + 65536);
/** Blocks are kept, saved and let go in places of 32 x 32 of them, 4 m wide (keep.js). i, k: a block, or a column of blocks. */
export const tileOf = (i, k) => ((i >> 5) + 4096) * 8192 + (k >> 5) + 4096, tileAt = t => [floor(t / 8192) - 4096, (t % 8192) - 4096];
let S = new Float32Array(BIG ** 3), T = new Float32Array(BIG ** 3); // the box being worked on, and how it was before
const H = new Float32Array(BIG * BIG);
const V = 6000, place = new Float32Array(3 * V), tilt = new Float32Array(3 * V), light = new Float32Array(3 * V), faces = new Uint32Array(6 * V);

/** The untouched ground, measured as it is drawn: squares of 64 cm with a height every 16 mm. */
export const SQUARE = 0.64, FINE = 0.016, SIDE = 41;
/** How far shaped snow throws its shadow on the ground (m), and from where on it fades. */
export const REACH = 8, PALE = 5;

export class Floor {
  squares = new Map();
  /** other(x, z): the height where nothing was measured. */
  constructor(other = () => -1e4) { this.height = (x, z) => this.#at(x, z, other); }
  #name(i, k) { return (i + 65536) * 131072 + k + 65536; }
  has(i, k) { return this.squares.has(this.#name(i, k)); }
  get(i, k) { return this.squares.get(this.#name(i, k))?.data; }
  delete(i, k) { this.squares.delete(this.#name(i, k)); this.last = null; }
  put(i, k, data) { this.squares.set(this.#name(i, k), { i, k, data }); this.last = null; }
  #at(x, z, other) {
    const u = x / SQUARE, w = z / SQUARE, i = floor(u), k = floor(w);
    let q = this.last;
    if (!q || q.i !== i || q.k !== k) { q = this.squares.get(this.#name(i, k)); if (!q) return other(x, z); this.last = q; }
    const a = (u - i) * 40, b = (w - k) * 40, I = min(a | 0, 39), K = min(b | 0, 39), f = a - I, g = b - K, o = I + SIDE * K, d = q.data;
    return (d[o] * (1 - f) + d[o + 1] * f) * (1 - g) + (d[o + SIDE] * (1 - f) + d[o + SIDE + 1] * f) * g;
  }
}

export class Clay {
  blocks = new Map();
  near = new Array(32768).fill(null); // the same blocks, found without searching
  tops = new Map(); // the highest block over each place
  tiles = new Map(); // the blocks of each place
  woken = new Set(); // places where something changed since `loose` looked
  dirty = new Set(); // blocks whose surface must be made again
  sun = [0, 1, 0]; // the way to the sun
  roof = -1e9; // nothing worked stands higher
  /** ground(x, z): height of the untouched snow. y: any height near it, only to keep the numbers small. under: how far below the ground the clay begins. */
  constructor(ground, { cell = 0.008, under = 0.003, y = 0 } = {}) {
    Object.assign(this, { ground, cell, under, y0: y, far: FAR * cell });
  }
  #none(x, y, z) { return clamp((y - this.ground(x, z) + this.under) * 0.94, -this.far, this.far); }
  #block(i, j, k, make) {
    const slot = (i & 31) | ((j & 31) << 5) | ((k & 31) << 10);
    let b = this.near[slot];
    if (b !== null && (b.i !== i || b.j !== j || b.k !== k)) b = this.blocks.get(key(i, j, k)) ?? null; // two blocks 32 apart share a place in the quick list
    if (b === null && make) {
      const c = this.cell, f = new Float32Array(BBB);
      b = { id: key(i, j, k), i, j, k, f };
      for (let K = 0; K < B; K++) for (let I = 0; I < B; I++) {
        const h = this.ground((i * B + I) * c, (k * B + K) * c) - this.under - this.y0;
        for (let J = 0; J < B; J++) f[I + B * J + BB * K] = clamp(((j * B + J) * c - h) * 0.94, -this.far, this.far);
      }
      this.#join(b);
    }
    return b;
  }
  #join(b) {
    const { i, j, k } = b, col = this.#col(i, k), t = tileOf(i, k);
    this.blocks.set(b.id, b);
    this.near[(i & 31) | ((j & 31) << 5) | ((k & 31) << 10)] = b;
    this.roof = max(this.roof, (j + 1) * B * this.cell + this.y0);
    this.tops.set(col, max(this.tops.get(col) ?? -1e9, j));
    (this.tiles.get(t) ?? this.tiles.set(t, new Set()).get(t)).add(b);
  }
  // ---- for keep.js: a place comes back, goes, comes to rest
  /** Puts blocks in that were made elsewhere: [{ i, j, k, f }]. Where there is a block already, that one stays. */
  install(list) {
    for (const { i, j, k, f } of list) {
      const id = key(i, j, k);
      if (this.blocks.has(id)) continue;
      const b = { id, i, j, k, f };
      this.#join(b);
      this.#wake(b, 0, B - 1, 0, B - 1, 0, B - 1);
    }
  }
  /** Lets go of everything in a place. */
  remove(t) {
    for (const b of this.tiles.get(t) ?? []) {
      this.blocks.delete(b.id);
      this.dirty.delete(b);
      this.tops.delete(this.#col(b.i, b.k));
      for (const [i, j, k] of SIX) { const o = this.#block(b.i + i, b.j + j, b.k + k); if (o?.seams) o.seams = []; } // nobody may hold on to it
    }
    this.tiles.delete(t);
    this.woken.delete(t);
    this.near.fill(null);
    this.roof = -1e9;
    for (const b of this.blocks.values()) (this.near[(b.i & 31) | ((b.j & 31) << 5) | ((b.k & 31) << 10)] = b), (this.roof = max(this.roof, (b.j + 1) * B * this.cell + this.y0));
  }
  /** These blocks come to rest on the steps they are saved in (steps.js). */
  settle(ids) { for (const id of ids) { const b = this.blocks.get(id); if (b) snap(b.f, this.cell); } }
  /** Looks through a place that came back, some blocks at a time, so that the first `loose` there has little to do. True: done. */
  prepare(t, ms) {
    const end = performance.now() + ms;
    for (const b of this.tiles.get(t) ?? []) if (!b.lab) { this.#pieces(b, -0.45 * this.cell); if (performance.now() > end) return false; }
    return true;
  }
  // ----
  /** Distance to the surface at a place; below 0 inside. */
  at(x, y, z) {
    const c = this.cell, u = x / c, v = (y - this.y0) / c, w = z / c, I = floor(u), J = floor(v), K = floor(w), f = u - I, g = v - J, h = w - K;
    const a = I & 15, d = J & 15, e = K & 15, b = this.#block(I >> 4, J >> 4, K >> 4);
    if (a < 15 && d < 15 && e < 15) {
      if (b === null) return this.#none(x, y, z);
      const F = b.f, o = a + B * d + BB * e;
      const p = F[o] + (F[o + 1] - F[o]) * f, q = F[o + B] + (F[o + B + 1] - F[o + B]) * f, r = F[o + BB] + (F[o + BB + 1] - F[o + BB]) * f, s = F[o + BB + B] + (F[o + BB + B + 1] - F[o + BB + B]) * f;
      return (p + (q - p) * g) * (1 - h) + (r + (s - r) * g) * h;
    }
    const p = this.#one(I, J, K), q = this.#one(I + 1, J, K), r = this.#one(I, J + 1, K), s = this.#one(I + 1, J + 1, K), p1 = this.#one(I, J, K + 1), q1 = this.#one(I + 1, J, K + 1), r1 = this.#one(I, J + 1, K + 1), s1 = this.#one(I + 1, J + 1, K + 1);
    const l = p + (q - p) * f, m = r + (s - r) * f, l1 = p1 + (q1 - p1) * f, m1 = r1 + (s1 - r1) * f;
    return (l + (m - l) * g) * (1 - h) + (l1 + (m1 - l1) * g) * h;
  }
  #one(I, J, K) {
    const b = this.#block(I >> 4, J >> 4, K >> 4), c = this.cell;
    return b !== null ? b.f[(I & 15) + B * (J & 15) + BB * (K & 15)] : this.#none(I * c, J * c + this.y0, K * c);
  }
  #col(i, k) { return (i + 65536) * 131072 + k + 65536; }
  /** Has anybody worked here? */
  own(x, z) { const s = B * this.cell; return this.tops.has(this.#col(floor(x / s), floor(z / s))); }
  /** Height of the topmost snow, or null where nobody has worked. */
  top(x, z) {
    const s = B * this.cell, j = this.tops.get(this.#col(floor(x / s), floor(z / s)));
    if (j === undefined) return null;
    const y = (j + 1) * s + this.y0 + 0.002, t = this.ray(x, y, z, 0, -1, 0, 4);
    return t < 0 ? this.ground(x, z) : y - t + this.under * (y - t < this.ground(x, z) + 0.01 ? 1 : 0);
  }
  /** The way out of the snow. */
  normal(x, y, z, out = [0, 0, 0], e = this.cell * 1.5) {
    const a = this.at(x + e, y, z) - this.at(x - e, y, z), b = this.at(x, y + e, z) - this.at(x, y - e, z), c = this.at(x, y, z + e) - this.at(x, y, z - e), l = hypot(a, b, c) || 1;
    out[0] = a / l; out[1] = b / l; out[2] = c / l;
    return out;
  }
  /** Where a look meets the snow, in metres, or -1. */
  ray(x, y, z, dx, dy, dz, far = 3) {
    for (let t = 0, was = 0; t < far; ) {
      const d = this.at(x + dx * t, y + dy * t, z + dz * t);
      if (d < 0) {
        let a = was, b = t;
        for (let i = 0; i < 7; i++) { const m = (a + b) / 2; this.at(x + dx * m, y + dy * m, z + dz * m) < 0 ? (b = m) : (a = m); }
        return b;
      }
      was = t;
      t += clamp(d * 0.7, this.cell * 0.4, this.far);
    }
    return -1;
  }
  /** Copies a box of cells out of the blocks, one cell more on every side than asked for. */
  #open(x, y, z, r, more = 1) {
    const c = this.cell, lo = v => floor((v - r) / c) - more, n = min(Math.ceil((2 * r) / c) + 2 + 2 * more, BIG), i0 = lo(x), j0 = lo(y - this.y0), k0 = lo(z);
    return this.#copy(i0, j0, k0, n);
  }
  #copy(i0, j0, k0, n) {
    const box = { i0, j0, k0, n }, c = this.cell, bi = floor(i0 / B), bj = floor(j0 / B), bk = floor(k0 / B), ei = floor((i0 + n - 1) / B), ej = floor((j0 + n - 1) / B), ek = floor((k0 + n - 1) / B);
    let known = false;
    for (let k = bk; k <= ek; k++) for (let j = bj; j <= ej; j++) for (let i = bi; i <= ei; i++) {
      const b = this.#block(i, j, k), a0 = max(i0, i * B), a1 = min(i0 + n, (i + 1) * B), b0 = max(j0, j * B), b1 = min(j0 + n, (j + 1) * B), c0 = max(k0, k * B), c1 = min(k0 + n, (k + 1) * B);
      if (!b && !known) {
        for (let K = 0; K < n; K++) for (let I = 0; I < n; I++) H[I + n * K] = this.ground((i0 + I) * c, (k0 + K) * c) - this.under - this.y0;
        known = true;
      }
      for (let K = c0; K < c1; K++) for (let J = b0; J < b1; J++) {
        const o = n * (J - j0) + n * n * (K - k0) - i0;
        if (b) { const s = B * (J - j * B) + BB * (K - k * B) - i * B; for (let I = a0; I < a1; I++) S[o + I] = b.f[s + I]; }
        else { const y = J * c, h = n * (K - k0) - i0; for (let I = a0; I < a1; I++) S[o + I] = clamp((y - H[h + I]) * 0.94, -this.far, this.far); }
      }
    }
    return box;
  }
  /** Puts the box back. Blocks appear where something is not as it was. */
  #close({ i0, j0, k0, n }) {
    const bi = floor(i0 / B), bj = floor(j0 / B), bk = floor(k0 / B), ei = floor((i0 + n - 1) / B), ej = floor((j0 + n - 1) / B), ek = floor((k0 + n - 1) / B);
    for (let k = bk; k <= ek; k++) for (let j = bj; j <= ej; j++) for (let i = bi; i <= ei; i++) {
      const a0 = max(i0, i * B), a1 = min(i0 + n, (i + 1) * B), b0 = max(j0, j * B), b1 = min(j0 + n, (j + 1) * B), c0 = max(k0, k * B), c1 = min(k0 + n, (k + 1) * B);
      let l0 = B, l1 = -1, m0 = B, m1 = -1, q0 = B, q1 = -1;
      for (let K = c0; K < c1; K++) for (let J = b0; J < b1; J++) {
        const o = n * (J - j0) + n * n * (K - k0) - i0;
        for (let I = a0; I < a1; I++) if (abs(S[o + I] - T[o + I]) > 1e-5) {
          const u = I - i * B, v = J - j * B, w = K - k * B;
          if (u < l0) l0 = u; if (u > l1) l1 = u;
          if (v < m0) m0 = v; if (v > m1) m1 = v;
          if (w < q0) q0 = w; if (w > q1) q1 = w;
        }
      }
      if (l1 < 0) continue;
      const b = this.#block(i, j, k, true);
      for (let K = c0; K < c1; K++) for (let J = b0; J < b1; J++) {
        const o = n * (J - j0) + n * n * (K - k0) - i0, s = B * (J - j * B) + BB * (K - k * B) - i * B;
        for (let I = a0; I < a1; I++) b.f[s + I] = S[o + I];
      }
      b.lab = null;
      this.#freshen(b);
      this.#wake(b, l0, l1, m0, m1, q0, q1);
    }
    this.touched = true;
  }
  /** One piece of work: how(distance now, X, Y, Z, o) gives the new distance. */
  #work(x, y, z, r, how, e = 1) {
    const box = this.#open(x, y, z, r, e), { i0, j0, k0, n } = box, c = this.cell, most = this.far;
    T.set(S.subarray(0, n * n * n));
    for (let K = e; K < n - e; K++) for (let J = e; J < n - e; J++) for (let I = e; I < n - e; I++) {
      const o = I + n * J + n * n * K, v = how(T[o], (i0 + I) * c - x, (j0 + J) * c + this.y0 - y, (k0 + K) * c - z, o, n, ((i0 + I) & 63) | (((j0 + J) & 63) << 6) | (((k0 + K) & 63) << 12));
      S[o] = v < -most ? -most : v > most ? most : v;
    }
    this.#close(box);
  }
  /** More snow: a handful, broken and uneven, that joins with what lies there. */
  add(x, y, z, r, { seed = 0, lumpy = 1, flat = 1, join = 0.5 } = {}) {
    const k = join * r, most = this.far, R = crumbs(), s = (seed * 40503) & 262143;
    this.#work(x, y, z, r * 1.3 + k * 0.3, (a, X, Y, Z, o, n, g) => {
      const l = sqrt(X * X + (Y * Y) / (flat * flat) + Z * Z);
      if (l > 1.3 * r + most) return a;
      const d = l - r + lumpy * 0.2 * r * R[(g + s) & 262143], h = a < most * 0.99 ? max(k - abs(a - d), 0) / k : 0;
      return min(a, d) - h * h * k * 0.25;
    });
  }
  /** Somebody bursts through: all that stands within r is gone but for a rough rest, `leave` high. Every cell is changed where it lies, so even a tall heap takes a few milliseconds.
      Returns the blocks in which nothing is left. */
  blow(x, z, r, { seed = 0, leave = 0.05 } = {}) {
    const c = this.cell, size = B * c, most = this.far, R = crumbs(), s = (seed * 40503) & 262143, empty = [], low = new Float32Array(B * B), in1 = new Float32Array(B * B);
    for (let k = floor((z - r) / size); k <= floor((z + r) / size); k++) for (let i = floor((x - r) / size); i <= floor((x + r) / size); i++) {
      const top = this.tops.get(this.#col(i, k));
      if (top === undefined) continue;
      let least = 1e9, some = false;
      for (let K = 0; K < B; K++) for (let I = 0; I < B; I++) {
        const X = (i * B + I) * c, Z = (k * B + K) * c, n = R[((((i * B + I) & 63) | (((k * B + K) & 63) << 12)) + s) & 262143], o = I + B * K;
        low[o] = this.ground(X, Z) - this.y0 + leave * (1 + 1.3 * n);
        in1[o] = r * (1 + 0.16 * n) - hypot(X - x, Z - z);
        if (in1[o] > 0) (some = true), (least = min(least, low[o]));
      }
      if (some) for (let j = top; j >= floor(least / size); j--) {
        const b = this.#block(i, j, k);
        if (b === null) continue;
        let l0 = B, l1 = -1, m0 = B, m1 = -1, q0 = B, q1 = -1, left = false;
        for (let K = 0, o = 0; K < B; K++) for (let J = 0; J < B; J++) for (let I = 0; I < B; I++, o++) {
          const w = I + B * K, d = min(min(((j * B + J) * c - low[w]) * 0.94, in1[w]), most), f = b.f[o];
          if (f < 0 && d < 0) left = true;
          if (d <= f + 1e-5 || f >= most) continue;
          b.f[o] = d;
          if (I < l0) l0 = I; if (I > l1) l1 = I;
          if (J < m0) m0 = J; if (J > m1) m1 = J;
          if (K < q0) q0 = K; if (K > q1) q1 = K;
        }
        if (l1 < 0) continue;
        b.lab = null;
        this.#freshen(b);
        this.#wake(b, l0, l1, m0, m1, q0, q1);
        if (!left) empty.push(b.id);
      }
    }
    this.touched = true;
    return empty;
  }
  /** A ball that was rolled is set down here just as it is. q: how it lies, radii: its shape (roll.js). */
  ball(...how) { for (const _ of this.ballBits(...how)); }
  /** The same bit by bit, so that no picture has all the work: goes on a little with every next(). */
  *ballBits(x, y, z, qx, qy, qz, qw, radii, join = 0.03) {
    let far = 0, low = 9;
    for (const r of radii) (far = max(far, r)), (low = min(low, r));
    const most = this.far, part = 0.1, n = Math.ceil((far + 0.03) / part), e = -(n - 1) * part, near = v => max(abs(v) - part, 0), c = this.cell;
    // whose cell it is, counted the same way from every piece: each once, laid twice it would swell along the joints, and none is forgotten
    const whose = (a, m) => floor((round((a + m) / c) * c - m) / (2 * part) + n / 2), Y0 = y - this.y0;
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
      const u = e + 2 * part * i, v = e + 2 * part * j, w = e + 2 * part * k;
      if (hypot(near(u), near(v), near(w)) > far + most) continue;
      this.#work(x + u, y + v, z + w, part + this.cell, (a, A, B, C) => {
        if (whose(A + u, x) !== i || whose(B + v, Y0) !== j || whose(C + w, z) !== k) return a;
        const X = A + u, Y = B + v, Z = C + w, l = sqrt(X * X + Y * Y + Z * Z);
        if (l > far + most) return a;
        if (l < low - 1.2 * most) return -most;
        // into the ball's own axes
        const tx = 2 * (qz * Y - qy * Z), ty = 2 * (qx * Z - qz * X), tz = 2 * (qy * X - qx * Y);
        const d = (l - reachTo(radii, X + qw * tx + qz * ty - qy * tz, Y + qw * ty + qx * tz - qz * tx, Z + qw * tz + qy * tx - qx * ty)) * 0.9, h = a < most * 0.99 ? max(join - abs(a - d), 0) / join : 0;
        return min(a, d) - h * h * join * 0.25;
      });
      yield;
    }
  }
  /** Taken away: torn out, not cut out. */
  take(x, y, z, r, { seed = 0, torn = 1, flat = 1 } = {}) {
    const R = crumbs(), s = (seed * 40503) & 262143;
    this.#work(x, y, z, r * 1.3, (a, X, Y, Z, o, n, g) => max(a, r - sqrt(X * X + (Y * Y) / (flat * flat) + Z * Z) + torn * 0.22 * r * R[(g + s) & 262143]));
  }
  /** The snow round a hand goes along with it and stays there: pushed in, pulled out, stretched. */
  drag(x, y, z, dx, dy, dz, r) {
    const len = hypot(dx, dy, dz), steps = Math.ceil(len / (r * 0.3)), c = this.cell;
    if (len < 1e-6) return;
    dx /= steps; dy /= steps; dz /= steps;
    for (let s = 0; s < steps; s++) {
      const px = x + dx * (s + 0.5), py = y + dy * (s + 0.5), pz = z + dz * (s + 0.5), box = this.#open(px, py, pz, r, 2), { i0, j0, k0, n } = box, nn = n * n;
      T.set(S.subarray(0, nn * n));
      for (let K = 1; K < n - 1; K++) for (let J = 1; J < n - 1; J++) for (let I = 1; I < n - 1; I++) {
        const w = bump(max(hypot((i0 + I) * c - px, (j0 + J) * c + this.y0 - py, (k0 + K) * c - pz) / r - 0.4, 0) / 0.6); // what is between the hands goes along whole
        if (w <= 0) continue;
        const u = clamp(I - (dx * w) / c, 0, n - 1.001), v = clamp(J - (dy * w) / c, 0, n - 1.001), q = clamp(K - (dz * w) / c, 0, n - 1.001), i = u | 0, j = v | 0, k = q | 0, f = u - i, g = v - j, h = q - k, o = i + n * j + nn * k;
        const A = T[o] + (T[o + 1] - T[o]) * f, D = T[o + n] + (T[o + n + 1] - T[o + n]) * f, E = T[o + nn] + (T[o + nn + 1] - T[o + nn]) * f, G = T[o + nn + n] + (T[o + nn + n + 1] - T[o + nn + n]) * f;
        S[I + n * J + nn * K] = (A + (D - A) * g) * (1 - h) + (E + (G - E) * g) * h;
      }
      this.#close(box);
    }
  }
  /** A hand strokes over it: what sticks out goes flat. much 0..1; in: metres it is pressed in at the same time. */
  rub(x, y, z, r, much = 0.5, into = 0) {
    this.#work(x, y, z, r, (a, X, Y, Z, o, n) => {
      const w = bump(sqrt(X * X + Y * Y + Z * Z) / r);
      if (w <= 0 || abs(a) >= 0.999 * this.far) return a;
      return a + w * (much * ((T[o - 1] + T[o + 1] + T[o - n] + T[o + n] + T[o - n * n] + T[o + n * n]) / 6 - a) + into);
    });
  }
  /** Patted with a flat hand: lumps as wide as a palm go down and gaps between them close. */
  pat(x, y, z, r, much = 0.4, into = 0) {
    this.#work(x, y, z, r, (a, X, Y, Z, o, n) => {
      const w = bump(sqrt(X * X + Y * Y + Z * Z) / r), m = 3 * n, q = m * n, s = n * n;
      if (w <= 0) return a;
      const near = T[o - 1] + T[o + 1] + T[o - n] + T[o + n] + T[o - s] + T[o + s], wide = T[o - 3] + T[o + 3] + T[o - m] + T[o + m] + T[o - q] + T[o + q];
      return a + w * (much * (near * 0.05 + wide * (0.7 / 6) - a) + into);
    }, 3);
  }
  /** Snow pushed along the ground: a layer goes from under the hands to before them. d: the way, metres; deep: how thick a layer goes along. */
  push(x, y, z, dx, dy, dz, r, deep = 0.3) {
    const l = hypot(dx, dy, dz);
    if (l < 1e-5) return;
    const ux = dx / l, uy = dy / l, uz = dz / l, much = min(l * deep, 0.02);
    this.#work(x + ux * r * 0.5, y + uy * r * 0.5, z + uz * r * 0.5, r * 1.7, (a, X, Y, Z) => {
      const g = X * ux + Y * uy + Z * uz + r * 0.5, s2 = max(X * X + Y * Y + Z * Z - (g - r * 0.5) ** 2, 0);
      const back = bump(sqrt(g * g + s2) / r), front = bump(sqrt((g - r) ** 2 + s2) / r);
      return a + much * (back - 1.35 * front); // broken snow takes more room than it did
    });
  }
  /** Whatever hangs on nothing, or only on a thread, is taken out of the snow, wherever it is and however large: returned as [{ x, y, z, r }].
      A block's own pieces are kept until it changes; then only the seams between blocks are followed, so this is cheap enough to ask often. */
  loose() {
    const c = this.cell, core = -0.45 * c, about = new Set(), list = [], start = new Map(), up = [], hang = [], sum = [];
    const root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
    for (const t of this.woken) for (let i = -1; i < 2; i++) for (let k = -1; k < 2; k++) about.add(t + 8192 * i + k); // only round what changed
    for (const t of about) for (const b of this.tiles.get(t) ?? []) list.push(b);
    this.woken.clear();
    for (const b of list) {
      if (!b.lab) this.#pieces(b, core);
      start.set(b, up.length);
      for (const p of b.parts) up.push(up.length), sum.push({ ...p, b });
    }
    const held = new Uint8Array(up.length);
    for (const b of list) {
      const s = start.get(b);
      if (b.parts.length) for (let d = 0; d < 6; d++) {
        const v = SIX[d], o = this.#block(b.i + v[0], b.j + v[1], b.k + v[2]);
        if (o !== null && !start.has(o)) { held.fill(1, s, s + b.parts.length); continue; } // further off nothing changed
        if (o !== null && d & 1) continue; // this seam is followed from the other side
        const was = b.seams[d];
        if (!was || was.o !== o || was.lab !== o?.lab) b.seams[d] = { o, lab: o?.lab, pairs: this.#seam(b, o, d, core) };
        for (const p of b.seams[d].pairs) {
          if (o === null) held[s + p - 1] = 1;
          else { const x = root(s + (p >> 12) - 1), y = root(start.get(o) + (p & 4095) - 1); if (x !== y) up[y] = x; }
        }
      }
    }
    for (let a = 0; a < up.length; a++) if (held[a]) held[root(a)] = 1;
    const falls = new Map();
    for (let a = 0; a < up.length; a++) {
      const r = root(a);
      if (held[r]) continue;
      const p = sum[a], f = falls.get(r) ?? falls.set(r, { n: 0, x: 0, y: 0, z: 0 }).get(r);
      f.n += p.n; f.x += p.x + p.n * p.b.i * B; f.y += p.y + p.n * p.b.j * B; f.z += p.z + p.n * p.b.k * B;
      (p.b.off ??= new Set()).add(a - start.get(p.b) + 1);
      for (const [i, j, k] of SIX) { const o = this.#block(p.b.i + i, p.b.j + j, p.b.k + k); if (o) this.#freshen(o); }
    }
    // Gone is also every hair and flake no thicker than a grain of this net: snow does not stand like that.
    const gone = [], stays = (I, J, K) => { const b = this.#block(I >> 4, J >> 4, K >> 4); if (b === null || !b.lab) return this.#one(I, J, K) < core; const l = b.lab[(I & 15) + B * (J & 15) + BB * (K & 15)]; return l > 0 && !b.off?.has(l); };
    for (const b of list) {
      if (!b.fresh && !b.off) continue;
      for (let o = 0; o < BBB; o++) {
        if (b.f[o] >= 0 || (b.lab[o] && !b.off?.has(b.lab[o]))) continue;
        const I = b.i * B + (o & 15), J = b.j * B + ((o >> 4) & 15), K = b.k * B + (o >> 8);
        if (!(stays(I + 1, J, K) || stays(I - 1, J, K) || stays(I, J + 1, K) || stays(I, J - 1, K) || stays(I, J, K + 1) || stays(I, J, K - 1))) gone.push([b, o]);
      }
    }
    for (const [b, o] of gone) {
      const I = o & 15, J = (o >> 4) & 15, K = o >> 8;
      b.f[o] = c;
      b.lab[o] = 0;
      this.#wake(b, I, I, J, J, K, K);
    }
    // the air round it knows it is gone
    for (const [b, o] of gone) for (const [i, j, k] of SIX) {
      const I = b.i * B + (o & 15) + i, J = b.j * B + ((o >> 4) & 15) + j, K = b.k * B + (o >> 8) + k, q = this.#block(I >> 4, J >> 4, K >> 4), at = (I & 15) + B * (J & 15) + BB * (K & 15);
      if (q !== null && q.f[at] >= 0) q.f[at] = max(q.f[at], c);
    }
    for (const b of list) (b.off = undefined), (b.fresh = false);
    for (const [b] of gone) (b.lab = null), this.woken.add(tileOf(b.i, b.k));
    for (const f of falls.values()) hang.push({ x: (f.x / f.n) * c, y: (f.y / f.n) * c + this.y0, z: (f.z / f.n) * c, r: ((f.n * c ** 3 * 3) / (4 * Math.PI)) ** (1 / 3) });
    return hang;
  }
  /** Which pieces of two neighbours touch; beside a block nobody has worked: which of its pieces lie against the ground itself, and it holds. */
  #seam(b, o, d, core) {
    const e = d >> 1, side = d & 1 ? -1 : 1, one = e === 0 ? 1 : e === 1 ? B : BB, p = e === 0 ? B : 1, q = e === 2 ? B : BB, mine = side > 0 ? one * (B - 1) : 0, c = this.cell, v = SIX[d], out = new Set();
    for (let w = 0; w < B; w++) for (let u = 0; u < B; u++) {
      const at = mine + p * u + q * w, l = b.lab[at];
      if (!l) continue;
      if (o !== null) { const m = o.lab[at - one * (B - 1)]; if (m) out.add(l * 4096 + m); }
      else if (!out.has(l) && this.#none((b.i * B + (at & 15) + v[0]) * c, (b.j * B + ((at >> 4) & 15) + v[1]) * c + this.y0, (b.k * B + (at >> 8) + v[2]) * c) < core) out.add(l);
    }
    return [...out];
  }
  /** Which cells of a block hang together. */
  #pieces(b, core) {
    const f = b.f, lab = (b.lab = new Uint16Array(BBB)), stack = [];
    b.parts = [];
    b.seams = [];
    for (let s = 0; s < BBB; s++) {
      if (f[s] >= core || lab[s]) continue;
      const p = { n: 0, x: 0, y: 0, z: 0 }, l = b.parts.push(p), go = o => { if (f[o] < core && !lab[o]) (lab[o] = l), stack.push(o); };
      go(s);
      while (stack.length) {
        const o = stack.pop(), I = o & 15, J = (o >> 4) & 15, K = o >> 8;
        p.n++; p.x += I; p.y += J; p.z += K;
        if (I) go(o - 1);
        if (I < 15) go(o + 1);
        if (J) go(o - B);
        if (J < 15) go(o + B);
        if (K) go(o - BB);
        if (K < 15) go(o + BB);
      }
    }
  }
  #freshen(b) { b.fresh = true; this.woken.add(tileOf(b.i, b.k)); }
  /** These cells changed: the surface has to be made again, also that of neighbours who share the seam and read a little beyond their own cells. */
  #wake(b, l0, l1, m0, m1, q0, q1) {
    for (let q = q0 < 3 ? -1 : 0; q <= (q1 > B - 4 ? 1 : 0); q++) for (let p = m0 < 3 ? -1 : 0; p <= (m1 > B - 4 ? 1 : 0); p++) for (let m = l0 < 3 ? -1 : 0; m <= (l1 > B - 4 ? 1 : 0); m++) { const o = this.#block(b.i + m, b.j + p, b.k + q); if (o) this.dirty.add(o); }
  }
  /** Litres of snow above the untouched ground, less what was dug out. For tests. */
  volume() {
    let v = 0;
    const c = this.cell;
    for (const b of this.blocks.values()) for (let K = 0; K < B; K++) for (let J = 0; J < B; J++) for (let I = 0; I < B; I++)
      v += clamp(0.5 - b.f[I + B * J + BB * K] / c, 0, 1) - clamp(0.5 - this.#none((b.i * B + I) * c, (b.j * B + J) * c + this.y0, (b.k * B + K) * c) / c, 0, 1);
    return v * c ** 3 * 1000;
  }
  /** What the ground below a block has to know, 8 x 8 places: is it dug away (above 127), how much sun and how much sky the snow standing on it takes. */
  column(i, k, out = new Uint8Array(256)) {
    const c = this.cell, L = this.sun;
    let some = false;
    for (let b = 0, o = 0; b < 8; b++) for (let a = 0; a < 8; a++, o += 4) {
      const x = (i * B + 2 * a + 1) * c, z = (k * B + 2 * b + 1) * c, h = this.ground(x, z);
      if (h < -5000) return null; // not measured yet
      out[o] = clamp(0.5 + this.at(x, h - this.under - 0.004, z) / (2 * this.far), 0, 1) * 255;
      let sun = 1, open = 0;
      for (let t = 0.02; t < REACH && sun > 0.02; ) {
        const y = h + 0.006 + L[1] * t;
        if (y > this.roof) break;
        const d = this.at(x + L[0] * t, y, z + L[2] * t), w = min(0.004 + 0.02 * t, 0.02); // the further off, the softer the edge
        sun = min(sun, max(clamp(0.5 + (d + 0.001) / (2 * w), 0, 1), (t - PALE) / (REACH - PALE))); // a very long shadow fades, it never ends in a line
        t += clamp(d * 0.8, 0.012, this.far);
      }
      for (let q = 0; q < 6; q++) open += clamp(this.at(x + ROUND[3 * q], h + 0.02 + ROUND[3 * q + 1] * 0.7, z + ROUND[3 * q + 2]) / this.far + 0.4, 0, 1);
      out[o + 1] = 255 * (1 - sun);
      out[o + 2] = 255 * (1 - open / 6);
      some ||= out[o + 1] > 2 || out[o + 2] > 2 || out[o] > 100;
    }
    return some ? out : null;
  }
  /** Surface of one block, places counted from (x0, y0, z0). Arrays are shared. light: how open a corner lies, how much sun reaches it, how high above the untouched ground it is. */
  skin(b, x0, z0) {
    const c = this.cell, m = 4, n = B + 2 * m + 1, i0 = b.i * B - m, j0 = b.j * B - m, k0 = b.k * B - m, nn = n * n, who = (this.who ??= new Int32Array(n ** 3));
    this.#copy(i0, j0, k0, n);
    const F = S, L = this.sun, read = (u, v, w) => {
      u = clamp(u, 0, n - 1.001); v = clamp(v, 0, n - 1.001); w = clamp(w, 0, n - 1.001);
      const i = u | 0, j = v | 0, k = w | 0, f = u - i, g = v - j, h = w - k, o = i + n * j + nn * k;
      const A = F[o] + (F[o + 1] - F[o]) * f, D = F[o + n] + (F[o + n + 1] - F[o + n]) * f, E = F[o + nn] + (F[o + nn + 1] - F[o + nn]) * f, G = F[o + nn + n] + (F[o + nn + n + 1] - F[o + nn + n]) * f;
      return (A + (D - A) * g) * (1 - h) + (E + (G - E) * g) * h;
    };
    const same = v => abs(light[3 * v + 2] + this.under) < 0.0012;
    // Where the worked snow ends it goes on into the ground, always away from the air: the ground beside it may still sink under a boot, and nobody shall look in between.
    // Never straight down: on a steep slope that leads out into the open below the upper rim of every dent.
    const under = new Map(), below = v => {
      let u = under.get(v);
      if (u === undefined) {
        for (let a = 0; a < 3; a++) (place[3 * count + a] = place[3 * v + a]), (tilt[3 * count + a] = tilt[3 * v + a]), (light[3 * count + a] = light[3 * v + a]);
        const [x, y, z] = [place[3 * v], place[3 * v + 1], place[3 * v + 2]], [p, q, r] = [tilt[3 * v], tilt[3 * v + 1], tilt[3 * v + 2]];
        let deep = 0;
        while (deep < 0.14 && this.at(x + x0 - p * (deep + 0.014), y + this.y0 - q * (deep + 0.014), z + z0 - r * (deep + 0.014)) < -0.004) deep += 0.014;
        place[3 * count] -= p * deep; place[3 * count + 1] -= q * deep; place[3 * count + 2] -= r * deep;
        under.set(v, (u = count++));
      }
      return u;
    };
    let count = 0, t = 0, some = 0;
    for (let K = m - 1; K <= m + B; K++) for (let J = m - 1; J <= m + B; J++) for (let I = m - 1, o = I + n * J + nn * K; I <= m + B; I++, o++) some |= F[o] < 0 ? 1 : 2;
    if (some !== 3) return { corners: 0, place, tilt, light, count: 0, faces };
    for (let K = m - 1; K < m + B; K++) for (let J = m - 1; J < m + B; J++) for (let I = m - 1; I < m + B; I++) {
      const o = I + n * J + nn * K, v0 = F[o], v1 = F[o + 1], v2 = F[o + n], v3 = F[o + n + 1], v4 = F[o + nn], v5 = F[o + nn + 1], v6 = F[o + nn + n], v7 = F[o + nn + n + 1], s0 = v0 < 0;
      who[o] = -1;
      if ((v1 < 0 === s0 && v2 < 0 === s0 && v3 < 0 === s0 && v4 < 0 === s0 && v5 < 0 === s0 && v6 < 0 === s0 && v7 < 0 === s0) || count >= V) continue;
      let x = 0, y = 0, z = 0, e = 0;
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
      const X = I + x / e, Y = J + y / e, Z = K + z / e, k = 3 * count, g = 1.1;
      const wx = (i0 + X) * c, wy = (j0 + Y) * c, wz = (k0 + Z) * c;
      place[k] = wx - x0; place[k + 1] = wy; place[k + 2] = wz - z0;
      let nx = read(X + g, Y, Z) - read(X - g, Y, Z), ny = read(X, Y + g, Z) - read(X, Y - g, Z), nz = read(X, Y, Z + g) - read(X, Y, Z - g);
      const l = hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      tilt[k] = nx; tilt[k + 1] = ny; tilt[k + 2] = nz;
      // How much sky it sees: a finger's width out, then round about, a hand's width away and a little higher.
      let open = 1.5 * clamp(read(X + nx * 2.6, Y + ny * 2.6, Z + nz * 2.6) / (2.4 * c), 0, 1);
      const px = wx + nx * 0.025, py = wy + this.y0 + ny * 0.025, pz = wz + nz * 0.025;
      for (let q = 0; q < 6; q++) open += clamp(this.at(px + ROUND[3 * q], py + ROUND[3 * q + 1], pz + ROUND[3 * q + 2]) / this.far + 0.4, 0, 1);
      light[3 * count] = open / 7.5;
      let sun = nx * L[0] + ny * L[1] + nz * L[2] > -0.1 ? 1 : 0;
      // Step by step towards the sun, never further than there is room, so nothing in between is missed. Snow lets light through: the edge of a shadow in it is a finger wide.
      for (let far = 1.5 * c; sun > 0.02 && far < 3; ) {
        const y = wy + this.y0 + ny * 1.2 * c + L[1] * far;
        if (y > this.roof) break;
        const d = this.at(wx + nx * 1.2 * c + L[0] * far, y, wz + nz * 1.2 * c + L[2] * far), w = min(0.007 + 0.035 * far, 0.024);
        sun = min(sun, clamp(0.5 + d / (2 * w), 0, 1));
        far += clamp(d * 0.8, 1.5 * c, this.far);
      }
      light[3 * count + 1] = sun;
      light[3 * count + 2] = wy + this.y0 - this.ground(wx, wz);
      who[o] = count++;
    }
    for (let K = m; K < m + B; K++) for (let J = m; J < m + B; J++) for (let I = m; I < m + B; I++) {
      const o = I + n * J + nn * K, s = F[o] < 0;
      for (let d = 0; d < 3; d++) {
        const one = d === 0 ? 1 : d === 1 ? n : nn, p = d === 0 ? n : d === 1 ? nn : 1, q = d === 0 ? nn : d === 1 ? 1 : n;
        if (F[o + one] < 0 === s) continue;
        const A = who[o], D = who[o - p], E = who[o - p - q], G = who[o - q];
        if (A < 0 || D < 0 || E < 0 || G < 0 || t > 6 * V - 6) continue;
        if (same(A) && same(D) && same(E) && same(G)) continue; // nobody has touched it here: the ground itself is seen
        if (s) (faces[t++] = A), (faces[t++] = D), (faces[t++] = E), (faces[t++] = A), (faces[t++] = E), (faces[t++] = G);
        else (faces[t++] = A), (faces[t++] = E), (faces[t++] = D), (faces[t++] = A), (faces[t++] = G), (faces[t++] = E);
        for (const [v, w] of [[A, D], [D, E], [E, G], [G, A]]) if (same(v) && same(w) && count < V - 2 && t < 6 * V - 12) {
          const x = below(v), y = below(w);
          for (const u of [v, w, y, v, y, x, v, y, w, v, x, y]) faces[t++] = u;
        }
      }
    }
    return { corners: count, place, tilt, light, count: t, faces };
  }
}
