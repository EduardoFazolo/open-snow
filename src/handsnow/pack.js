// Shaped snow in as few bytes as possible. Every cell is foretold from the cells round it that are already known, and only what was not foretold is written,
// each yes or no weighed by how likely it was (an arithmetic coder). The untouched ground is known on both sides, so what nobody changed costs almost nothing.
// Knows nothing of files or of the game; keep.js keeps it.
import { B, Floor, SIDE } from './clay.js';
import { VALUE, level } from './steps.js';

const { abs, floor, min, max, round } = Math, BB = B * B, BBB = BB * B, FAR = 3.5;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---- yes and no, each with its likelihood
class Coder {
  constructor(bytes) {
    this.lo = 0; this.hi = 0xffffffff; this.at = 0;
    if (bytes) { this.in = bytes; this.code = 0; for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | (bytes[this.at++] ?? 0)) >>> 0; }
    else this.out = new Uint8Array(1 << 16);
  }
  /** P: likelihoods in pairs, one that learns quickly and one slowly; c: which. bit is only read when writing. */
  bit(P, c, bit) {
    c *= 2;
    const p = clamp((P[c] + P[c + 1]) >>> 1, 32, 65503), r = this.hi - this.lo, mid = (this.lo + floor(r / 65536) * p + (((r & 65535) * p) >>> 16)) >>> 0;
    if (this.in) bit = this.code <= mid ? 1 : 0;
    if (bit) { this.hi = mid; P[c] += (65535 - P[c]) >> 4; P[c + 1] += (65535 - P[c + 1]) >> 7; }
    else { this.lo = mid + 1; P[c] -= P[c] >> 4; P[c + 1] -= P[c + 1] >> 7; }
    while (((this.lo ^ this.hi) >>> 24) === 0) {
      if (this.in) this.code = ((this.code << 8) | (this.in[this.at++] ?? 0)) >>> 0;
      else this.#put(this.hi >>> 24);
      this.lo = (this.lo << 8) >>> 0;
      this.hi = ((this.hi << 8) | 255) >>> 0;
    }
    return bit;
  }
  #put(b) {
    if (this.at === this.out.length) { const o = new Uint8Array(2 * this.at); o.set(this.out); this.out = o; }
    this.out[this.at++] = b;
  }
  end() { for (let i = 0; i < 4; i++) this.#put((this.lo >>> 24) | 0), (this.lo = (this.lo << 8) >>> 0); return this.out.slice(0, this.at); }
}
const odds = n => new Uint16Array(2 * n).fill(32768);
const MANY = 14;
/** A whole number, small ones cheap. P has 2 + MANY + 40 places for each kind c. */
const KIND = 2 + MANY + 40;
function number(q, P, c, v) {
  c *= KIND;
  if (q.bit(P, c, v !== 0 ? 1 : 0) === 0) return 0;
  const minus = q.bit(P, c + 1, v < 0 ? 1 : 0), a = abs(v);
  let n = 1;
  while (n <= MANY && q.bit(P, c + 1 + n, a > n ? 1 : 0)) n++;
  if (n > MANY) { // the rest: how many digits, then the digits
    const r = a - MANY; // from 1
    let d = 0, x = 1;
    while (d < 30 && q.bit(P, c + 2 + MANY + d, r >> (d + 1) ? 1 : 0)) d++;
    for (let i = d - 1; i >= 0; i--) x = 2 * x + q.bit(P, c + 2 + MANY + 32, (r >> i) & 1);
    n = MANY + x;
  }
  return minus ? -n : n;
}

// ---- the heights of the untouched ground
const TINY = 8192; // steps to a metre: as fine as the numbers from the graphics chip are at this height
/** squares: [{ i, k, data }], exact; rough: the same with a height every 6.4 cm, to a millimetre, for the ground round about that only takes shade. */
function heights(q, s, rough, y0) {
  const P = (q.floor ??= odds(4 * KIND)), step = rough ? 4 : 1, n = 40 / step + 1, U = rough ? 1000 : TINY, base = y0 * U, H = new Float64Array(n * n), write = !q.in;
  for (let b = 0, o = 0; b < n; b++) for (let a = 0; a < n; a++, o++) {
    const guess = a && b ? H[o - 1] + H[o - n] - H[o - n - 1] : a > 1 ? 2 * H[o - 1] - H[o - 2] : b > 1 ? 2 * H[o - n] - H[o - 2 * n] : a ? H[o - 1] : b ? H[o - n] : (q.last ?? base);
    H[o] = guess + number(q, P, (rough ? 2 : 0) + (a && b ? 1 : 0), write ? round(s.data[step * (a + SIDE * b)] * U) - guess : 0);
  }
  q.last = rough === q.rough ? H[0] : undefined;
  q.rough = rough;
  const data = new Float32Array(SIDE * SIDE);
  for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) {
    const u = a / step, v = b / step, i = min(floor(u), n - 2), k = min(floor(v), n - 2), f = u - i, g = v - k, o = i + n * k;
    data[a + SIDE * b] = ((H[o] * (1 - f) + H[o + 1] * f) * (1 - g) + (H[o + n] * (1 - f) + H[o + n + 1] * f) * g) / U;
  }
  return data;
}

// ---- the cells
const W = B + 3, WW = W * W, box = new Float64Array(W ** 3), miss = new Uint8Array(W ** 3), still = new Uint8Array(W ** 3), bare = new Float64Array(W * W); // two cells more below, one above
const ROUND = [[-1, 0, 0], [0, -1, 0], [0, 0, -1], [-1, -1, 0], [-1, 0, -1], [0, -1, -1], [-1, -1, -1], [-2, 0, 0], [0, -2, 0], [0, 0, -2], [1, -1, 0], [1, 0, -1], [0, 1, -1]].map(([a, b, c]) => a + W * b + WW * c);
const START = [0.62, 0.62, 0.62, -0.29, -0.29, -0.29, 0.02, 0, 0, 0, 0, 0, 0, 0];
/** Writes or reads one block. ground(x, z): height of the untouched snow; before(i, j, k): cells of a block that is already known, or undefined. */
function cells(q, b, ground, cell, under, y0, before) {
  const P = (q.cells ??= odds(3 * 12 * KIND)), w = (q.w ??= Float64Array.from(START)), x = (q.x ??= new Float64Array(14)), write = !q.in, f = b.l, m = 2, k1 = 1 / cell;
  for (let K = 0; K < W; K++) for (let I = 0; I < W; I++) bare[I + W * K] = ground((b.i * B + I - m) * cell, (b.k * B + K - m) * cell) - under - y0;
  const none = (I, J, K) => VALUE[level(clamp(((b.j * B + J - m) - bare[I + W * K] * k1) * 0.94, -FAR, FAR))];
  // what is known round it
  const near = [];
  for (let c = -1; c < 1; c++) for (let d = -1; d < 1; d++) for (let a = -1; a < 1; a++) near.push(before(b.i + a, b.j + d, b.k + c));
  for (let K = 0; K < W; K++) for (let J = 0; J < W; J++) for (let I = 0; I < W; I++) {
    if (I >= m && J >= m && K >= m && I < m + B && J < m + B && K < m + B) continue;
    const o = I + W * J + WW * K, e = I < m + B && J < m + B && K < m + B ? near[(I >= m) + 2 * (J >= m) + 4 * (K >= m)] : null;
    const n = none(I, J, K);
    box[o] = e ? VALUE[e[((I - m) & 15) + B * ((J - m) & 15) + BB * ((K - m) & 15)]] : n;
    miss[o] = 0;
    still[o] = box[o] === n ? 1 : 0;
  }
  for (let K = m; K < m + B; K++) for (let J = m; J < m + B; J++) for (let I = m, o = m + W * J + WW * K, s = B * (J - m) + BB * (K - m); I < m + B; I++, o++, s++) {
    const n = none(I, J, K), quiet = still[o - 1] & still[o - W] & still[o - WW];
    let guess = n, at;
    if (!quiet) {
      guess = 0;
      for (let i = 0; i < 13; i++) guess += w[i] * (x[i] = box[o + ROUND[i]]);
      if (I === m + B - 1) guess += w[10] * (2 * x[1] - x[3] - x[10]) + w[11] * (2 * x[2] - x[4] - x[11]), (x[10] = 2 * x[1] - x[3]), (x[11] = 2 * x[2] - x[4]);
      if (J === m + B - 1) guess += w[12] * (2 * x[2] - x[5] - x[12]), (x[12] = 2 * x[2] - x[5]);
      x[13] = n;
      guess = clamp(guess + w[13] * n, -FAR, FAR);
    }
    const g = level(guess), r = miss[o - 1] + miss[o - W] + miss[o - WW], full = abs(guess) > FAR - 0.35;
    const c = 12 * (quiet ? 0 : full ? 1 : 2) + min(r < 6 ? r : 6 + ((r - 6) >> 2), 11);
    at = g + number(q, P, c, write ? f[s] - g : 0);
    if (!write) f[s] = at = clamp(at, 0, VALUE.length - 1); // clamped: damaged bytes must not lead anywhere
    const v = VALUE[at];
    box[o] = v;
    miss[o] = min(abs(at - g), 60);
    still[o] = v === n ? 1 : 0;
    if (!quiet && !(full && abs(v) === FAR)) { // learns from what it got wrong
      let l = 0.5;
      for (let i = 0; i < 14; i++) l += x[i] * x[i];
      const e = (0.004 * (v - guess)) / l * 14;
      for (let i = 0; i < 14; i++) w[i] += e * x[i];
    }
  }
}

export const VERSION = 1;
export function all(steps) { for (;;) { const s = steps.next(); if (s.done) return s.value; } }
/** place: { blocks: [{ i, j, k, l }], fine: [square], rough: [square], marks: Float32Array }, l: the cells as steps (steps.js), j counted from height 0. Returns bytes.
    Both ways stop after every block, so that whoever runs them can do something else in between: `const bytes = all(pack(...))`, or step by step with next(). */
export function* pack({ blocks, fine, rough, marks }, { cell = 0.008, under = 0.003 }) {
  blocks = [...blocks].sort((a, b) => a.k - b.k || a.j - b.j || a.i - b.i);
  const head = [VERSION, blocks.length, fine.length, rough.length, marks.length, ...[...fine, ...rough].flatMap(s => [s.i, s.k])];
  let was = [0, 0, 0];
  for (const b of blocks) { head.push(b.i - was[0], b.j - was[1], b.k - was[2]); was = [b.i, b.j, b.k]; }
  const q = new Coder(), y = blocks[0].j * B * cell;
  yield* run(q, blocks, fine, rough, cell, under, y);
  const body = q.end(), a = new Int32Array(head), out = new Uint8Array(4 * a.length + 4 * marks.length + body.length);
  out.set(new Uint8Array(a.buffer));
  out.set(new Uint8Array(marks.buffer, marks.byteOffset, 4 * marks.length), 4 * a.length);
  out.set(body, 4 * a.length + 4 * marks.length);
  return out;
}
/** The same again: { blocks, fine, rough, marks }, or null if it was written by another version or is damaged. */
export function* unpack(bytes, { cell = 0.008, under = 0.003 }) {
  if (!(bytes?.length >= 20)) return null;
  const ints = (at, n) => new Int32Array(bytes.slice(at, at + 4 * n).buffer), [version, many, nf, nr, nm] = ints(0, 5);
  const start = 20 + 8 * (nf + nr) + 12 * many;
  if (version !== VERSION || !(many > 0 && many < 1e5 && nf >= 0 && nf < 1e4 && nr >= 0 && nr < 1e4 && nm >= 0 && nm < 1e5) || bytes.length < start + 4 * nm + 4) return null;
  const at = ints(20, 2 * (nf + nr) + 3 * many), square = n => ({ i: at[2 * n], k: at[2 * n + 1] }), room = new Uint8Array(many * BBB), blocks = [];
  const fine = Array.from({ length: nf }, (_, n) => square(n)), rough = Array.from({ length: nr }, (_, n) => square(nf + n));
  for (let n = 0, o = 2 * (nf + nr), i = 0, j = 0, k = 0; n < many; n++) blocks.push({ i: (i += at[o++]), j: (j += at[o++]), k: (k += at[o++]), l: room.subarray(n * BBB, (n + 1) * BBB) });
  const marks = new Float32Array(bytes.slice(start, start + 4 * nm).buffer);
  yield* run(new Coder(bytes.subarray(start + 4 * nm)), blocks, fine, rough, cell, under, blocks[0].j * B * cell);
  return { blocks, fine, rough, marks };
}
function* run(q, blocks, fine, rough, cell, under, y) {
  const floor = new Floor(() => y), known = new Map(), name = (i, j, k) => `${i},${j},${k}`;
  for (const s of fine) { const data = heights(q, s, false, round(y)); floor.put(s.i, s.k, data); if (q.in) s.data = data; }
  for (const s of rough) { const data = heights(q, s, true, round(y)); if (q.in) s.data = data; }
  yield;
  for (const b of blocks) { cells(q, b, floor.height, cell, under, 0, (i, j, k) => known.get(name(i, j, k))); known.set(name(b.i, b.j, b.k), b.l); yield; }
}
