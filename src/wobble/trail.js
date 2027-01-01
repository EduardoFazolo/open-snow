// His whole trail, kept as its cause and not as a picture: where the board was, how it lay and what it shoved, in a few numbers wherever a curve through the last ones no longer tells the truth. A straight glide costs one such
// knot in many metres, a turn one every metre or so; 100 km are some two megabytes. Two skis write two knots, always in the same moment and one behind the other (`beside`: how many belong together); the first of them stands for both when they are looked for. The stamp that carves live (`pressing` in field.wgsl.js) lays the same pieces again into every strip a travelling map has just taken in, so
// the trail is there again exactly as it was cut, however long ago and wherever he comes from. Weather is one number a knot: how much snow had come down (wind.js) when it was cut. docs/WOBBLE.md says more.
import { inBox, lays, whole } from './slide.js';
import { ROWS, aside, laid } from './shapes.js';
const { abs, atan2, ceil, cos, exp, floor, hypot, max, min, round, sign, sin, PI } = Math;
export const DENTS = 16384, DENT = 16, SOME = 512, // what his body pressed: so many strokes are kept (a megabyte), of so many numbers, so many are written down together
  VERSION = 2, BYTES = 28, // of a knot; version 1 had 24, without the last four, and always a board
  HIS = -500, // the seed of his own strokes among those of the riders before him (src/replay/snow-history.js), below all of src/snow/traces.js
  BLOCK = 512, // knots that are written down together
  MOST = BLOCK * 512, // knots kept: some 300 km. The oldest go first
  POLE = 10, // in `much` of a stroke, and more: the hole of a pole
  LONG = 15, // metres a piece may have at most
  LEVEL = 14; // so much snow (`due`) makes every trail level again; the live maps forget a place by the same number
const SQUARE = 32, // metres: the squares of the mountain in which pieces are found again
  ROOM = 1.6, // metres a piece reaches to its sides: the board across, and the bank before it
  STROKE = 0.35, // metres: what his body pressed (below) is kept in strokes no longer than that
  MM = 1000, TURN = 32767 / PI, LEAN = 20000 / PI, BANK = 200, DUE = 32, CLIMB = 8192, BENT = 500,
  DEEP = 0.003, // metres: the steps in which a knot remembers how deep he sank, seven bits beside the flag
  FIRST = 1, // flag: he was set down here, nothing leads to it
  LIFTED = 128; // flag, in the byte of the scratches: this ski is off the snow
/** How far the laid curve may lie off the way he went: metres across, along, up; radians for heading, pitch and roll; metres of the bank. */
export const SLACK = { side: 0.006, along: 0.04, up: 0.004, yaw: 0.012, pitch: 0.02, roll: 0.025, bank: 0.012, bend: 0.012, scratch: 0.12 };
const near = a => a - 2 * PI * round(a / (2 * PI)), clamp = (v, a, b) => min(b, max(a, v));

/** How the board lies, as three angles, from the way it points (T) and its right side (S); and back. */
export function angles(T, S) {
  const yaw = atan2(T[0], -T[2]), pitch = Math.asin(clamp(T[1], -1, 1)), cy = cos(yaw), sy = sin(yaw), ux = -sy * T[1], uy = cos(pitch), uz = cy * T[1]; // u: what is up for a board that does not lean
  return [yaw, pitch, atan2(S[0] * ux + S[1] * uy + S[2] * uz, S[0] * cy + S[2] * sy)];
}
export function ways(yaw, pitch, roll) {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
  return { T: [sy * cp, sp, -cy * cp], S: [cr * cy - sr * sy * sp, sr * cp, cr * sy + sr * cy * sp] };
}
/** What weather makes of a trail over which so much snow has come down since: how far its floor has risen (metres), what is left of rims and banks, and how far it still shows as pressed. The live maps do the same bit by bit (`burying`). */
export const aged = due => ({ up: 0.03 * due, rims: exp(-0.55 * due), pressed: exp(-1.4 * due) });

// a knot while it is worked with: x, z, off (over the survey), climb (of that, a metre), yaw, way (where he went), pitch, roll, bank (its height, minus: to the left), how deep he sank, how it is bent (1/m), how much of it only scratches (0..1)
const FRESH = aged(0), X = 0, Z = 1, OFF = 2, RISE = 3, YAW = 4, WAY = 5, PITCH = 6, ROLL = 7, SHOVES = 8, SINK = 9, BEND = 10, SCRATCH = 11, WIDE = 12;
/** The piece from knot a to knot b at t, 0 to 1, into o. Place and height bend, all else goes straight over. */
function along(a, b, t, o) {
  const dx = b[X] - a[X], dz = b[Z] - a[Z], l = hypot(dx, dz), u = 1 - t, h1 = t * t * (3 - 2 * t), k0 = t * u * u * l, k1 = -t * t * u * l;
  o[X] = a[X] + dx * h1 + k0 * sin(a[WAY]) + k1 * sin(b[WAY]); o[Z] = a[Z] + dz * h1 - k0 * cos(a[WAY]) - k1 * cos(b[WAY]);
  o[OFF] = a[OFF] + (b[OFF] - a[OFF]) * h1 + k0 * a[RISE] + k1 * b[RISE];
  o[YAW] = a[YAW] + near(b[YAW] - a[YAW]) * t; o[PITCH] = a[PITCH] + (b[PITCH] - a[PITCH]) * t; o[ROLL] = a[ROLL] + near(b[ROLL] - a[ROLL]) * t; o[SHOVES] = a[SHOVES] + (b[SHOVES] - a[SHOVES]) * t; o[SINK] = a[SINK] + (b[SINK] - a[SINK]) * t; o[BEND] = a[BEND] + (b[BEND] - a[BEND]) * t; o[SCRATCH] = a[SCRATCH] + (b[SCRATCH] - a[SCRATCH]) * t;
  return o;
}

/** What the tip of a pole leaves, as a push: a dish as wide as its basket and `deep` metres deep, a hole in its middle. */
export const pole = (a, deep, radius = 0.048) => ({ kind: 8, a, b: a, much: deep, radius, was: 0.02 + 3 * deep, small: true });
/** Of pushes that glide side by side each says how many still follow, and all but the first that they are not (`pressing` in field.wgsl.js, `#gathered` in field.js). */
export const together = all => { all.forEach((q, i) => { if (all.length > 1) { q.mates = all.length - 1 - i; q.from1 = i > 0; } }); return all; };

export class Trail {
  count = 0; // knots ever made; knot i lies in block floor(i / BLOCK)
  first = 0; // the oldest that is still kept
  wiped = 0; // the groomers have been out when there were so many: what is older is gone from the runs
  blocks = new Map();
  version = 0; // grows with every knot
  #squares = new Map();
  #raw = []; // where he really was since the last knot: a list for every picture, one for each thing he glides on. The first of them says how far along this is
  #last = null;
  #o = new Float64Array(WIDE); #a = new Float64Array(WIDE); #b = new Float64Array(WIDE);
  /** height(x, z): the survey. groomed(x, z): 1 on a run. */
  constructor({ height, groomed = () => 0 }) { this.height = height; this.groomed = groomed; }
  get bytes() { return this.blocks.size * BLOCK * BYTES; }

  ran = []; // the slides he set off (slide.js), and after which knot
  /** A slide has broken away. */
  slid(s) { this.ran.push({ ...s, due: this.due ?? 0, at: this.count + 1 }); if (this.ran.length > 4000) this.ran.shift(); }
  /** The slides that reach into a box of the world, as pushes for the maps, the oldest first. */
  ranIn(box, due) { return this.ran.filter(s => due - s.due <= LEVEL && inBox(s, box) && !(s.at < this.wiped && this.groomed(s.x, s.z) > 0.5)).map(s => ({ at: s.at, push: lays(s, 0, s.reach, aged(max(0, due - s.due)).rims) })); }

  // ---- where his body went through the snow: a knee and a hip in a deep turn, a hand he drags, all of him when he falls
  #dents = null; pressed = 0; // strokes ever made; the oldest make room
  #ends = new Map(); // where each part of him was last, and in which stroke
  /** A part of him goes from a..aT to b..bT (Body.presses). Strokes that go on in the same way are one. */
  dented(q) {
    const B = (this.#dents ??= new Float32Array(DENTS * DENT)), last = this.#ends.get(q.part), o = last && last.b === q.a && this.pressed - last.i < DENTS ? (last.i % DENTS) * DENT : -1;
    if (o >= 0 && hypot(q.b[0] - B[o], q.b[2] - B[o + 2]) < STROKE && hypot(q.bT[0] - B[o + 3], q.bT[2] - B[o + 5]) < STROKE) { B.set(q.b, o + 6); B.set(q.bT, o + 9); last.b = q.b; return; }
    const i = this.pressed++; B.set([...q.a, ...q.aT, ...q.b, ...q.bT, q.radius, q.much, this.due ?? 0, this.count - 0.5], (i % DENTS) * DENT); // under the piece the board is just cutting: that clears its own way
    this.#ends.set(q.part, { b: q.b, i });
  }
  /** The tip of a pole goes in at `at`: deep, metres of the dish its basket presses. */
  poled(q) { this.dented({ ...q, part: 'pole', aT: q.a, bT: q.b, much: POLE + q.much }); }
  /** Those that reach into a box of the world, as pushes for the maps, the oldest first. fine: also the thin ones, which a coarse map cannot show. */
  dentsIn([x0, z0, x1, z1], due, fine = true) {
    const B = this.#dents, out = []; if (!B) return out;
    for (let i = max(0, this.pressed - DENTS); i < this.pressed; i++) {
      const o = (i % DENTS) * DENT, x = B[o], z = B[o + 2]; if (x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3) continue; // nearly all of them, every time a strip comes in
      const r = B[o + 12], room = r * 3.4 + 0.06, old = due - B[o + 14]; if (old > LEVEL || (!fine && r < 0.1)) continue;
      if (max(B[o], B[o + 3], B[o + 6], B[o + 9]) + room < x0 || min(B[o], B[o + 3], B[o + 6], B[o + 9]) - room > x1 || max(B[o + 2], B[o + 5], B[o + 8], B[o + 11]) + room < z0 || min(B[o + 2], B[o + 5], B[o + 8], B[o + 11]) - room > z1) continue;
      if (B[o + 15] < this.wiped && this.groomed(B[o], B[o + 2]) > 0.5) continue;
      if (B[o + 13] >= POLE) { out.push({ at: B[o + 15], push: pole([x, B[o + 1], z], (B[o + 13] - POLE) * aged(max(0, old)).pressed, r) }); continue; }
      const w = aged(max(0, old)), at = k => [B[o + k], B[o + k + 1] + w.up, B[o + k + 2]];
      out.push({ at: B[o + 15], push: { kind: 5, a: at(0), aT: at(3), b: at(6), bT: at(9), radius: r, much: B[o + 13] * w.rims, small: r < 0.1 } });
    }
    return out;
  }

  // ---- writing
  /** Once a picture while the board presses. at: the middle of its base, T and S: where it points and its right side; bank: metres of snow it shoves before it, minus: to its left; due: all the snow that has come down; sink: how deep he lies in the snow (only whoever sees the trail from far off asks). */
  add(at, T, S, bank, due, sink = 0) { this.press([{ row: 0, a: at, T, S, bank, sink }], due); }
  /** The same for all he glides on, always the same number in the same order. each: { row, a, T, S, bank, sink, bend, scratch, lifted } (row: which shape, shapes.js; lifted: this one is in the air). */
  press(each, due) {
    const raw = this.#raw, was = raw.at(-1), now = [];
    for (let k = 0; k < each.length; k++) {
      const { row = 0, a: at, T, S, bank = 0, sink = 0, bend = 0, scratch = 0, lifted = false } = each[k], [yaw, pitch, roll] = angles(T, S), s = new Float64Array(WIDE + 1); now.push(s); s.row = row; s.lifted = lifted;
      s[X] = at[0]; s[Z] = at[2]; s[OFF] = at[1] - this.height(at[0], at[2]); s[YAW] = yaw; s[PITCH] = pitch; s[ROLL] = roll; s[SHOVES] = bank; s[SINK] = sink; s[BEND] = bend; s[SCRATCH] = scratch;
      if (!Number.isFinite(s[X] + s[Z] + s[OFF] + yaw + pitch + roll + bank + sink + bend + scratch)) return this.lift();
    }
    this.due = due; let from = was;
    if (from && (from.length !== now.length || now.some((s, k) => s.row !== from[k].row))) (this.lift(), (from = null)); // he goes by something else now
    if (from) {
      let go = 0, turns = 0, still = true;
      for (let k = 0; k < now.length; k++) {
        const s = now[k], w = from[k], g = hypot(s[X] - w[X], s[Z] - w[Z]), t = abs(near(s[YAW] - w[YAW])) + abs(near(s[ROLL] - w[ROLL])); go = max(go, g); turns = max(turns, t);
        if (g >= 0.004 || t >= 0.004 || abs(s[SHOVES] - w[SHOVES]) >= 0.004 || s.lifted !== w.lifted) still = false;
      }
      if (go > 4) this.lift(); // set down somewhere else
      else if (still) return; // he stands
      else now[0][WIDE] = from[0][WIDE] + go + 0.3 * turns; // how far along the piece this is: also where he only turns on the spot
    }
    raw.push(now);
    if (raw.length === 2) { this.#heads(raw[0], raw[0], raw[1]); if (!this.#last) this.#knot(raw[0], FIRST); }
    if (raw.length < 3) return;
    const n = raw.length - 2; this.#heads(raw[n], raw[n - 1], raw[n + 1]);
    if (n < 2 || (raw[n][0][WIDE] - raw[0][0][WIDE] < LONG && raw.length < 600 && this.#fits(n))) return;
    this.#knot(raw[n - 1], 0); raw.splice(0, n - 1);
  }
  /** He has left the snow. */
  lift() {
    const raw = this.#raw;
    if (raw.length > 1) { const n = raw.length - 1; this.#heads(raw[n], raw[n - 1], raw[n]); if (n > 1 && !this.#fits(n)) this.#knot(raw[n - 1], 0); this.#knot(raw[n], 0); }
    raw.length = 0; this.#last = null;
  }
  /** Where he went at b, from the places before and after it. */
  #heads(b, before, after) {
    for (let k = 0; k < b.length; k++) {
      const p = before[k], q = after[k], dx = q[X] - p[X], dz = q[Z] - p[Z], l = hypot(dx, dz);
      b[k][WAY] = l > 1e-4 ? atan2(dx, -dz) : p[WAY] || b[k][YAW]; b[k][RISE] = l > 0.02 ? clamp((q[OFF] - p[OFF]) / l, -3, 3) : 0;
    }
  }
  /** Does one piece from the last knot to raw[n] tell the truth about all between them? */
  #fits(n) {
    const raw = this.#raw, o = this.#o, start = raw[0][0][WIDE], whole = raw[n][0][WIDE] - start || 1;
    for (let k = 0; k < raw[0].length; k++) for (let i = 1, a = raw[0][k], b = raw[n][k]; i < n; i++) {
      const s = raw[i][k]; if (s.lifted !== a.lifted || s.lifted !== b.lifted) return false; if (s.lifted) break;
      along(a, b, (raw[i][0][WIDE] - start) / whole, o);
      const dx = s[X] - o[X], dz = s[Z] - o[Z], c = cos(s[WAY]), e = sin(s[WAY]);
      if (abs(dx * c + dz * e) > SLACK.side || abs(dx * e - dz * c) > SLACK.along || abs(s[OFF] - o[OFF]) > SLACK.up || abs(near(s[YAW] - o[YAW])) > SLACK.yaw || abs(s[PITCH] - o[PITCH]) > SLACK.pitch || abs(near(s[ROLL] - o[ROLL])) > SLACK.roll || abs(s[SHOVES] - o[SHOVES]) > SLACK.bank || abs(s[BEND] - o[BEND]) > SLACK.bend || abs(s[SCRATCH] - o[SCRATCH]) > SLACK.scratch) return false;
    }
    return true;
  }
  #block(i) {
    const k = floor(i / BLOCK); let b = this.blocks.get(k);
    if (!b) this.blocks.set(k, (b = view(new ArrayBuffer(BLOCK * BYTES))));
    return b;
  }
  #knot(all, flag) {
    const n = all.length, first = this.count;
    for (let m = 0; m < n; m++) {
      const s = all[m], i = this.count++, { i32, i16, u16, u8 } = this.#block(i), k = i % BLOCK, l = k * 7, w = k * 14, c = k * BYTES;
      i32[l] = round(s[X] * MM); i32[l + 1] = round(s[Z] * MM);
      i16[w + 4] = clamp(round(s[OFF] * MM), -32767, 32767); i16[w + 5] = round(s[RISE] * CLIMB); i16[w + 6] = round(near(s[YAW]) * TURN); i16[w + 7] = round(near(s[WAY]) * TURN); i16[w + 8] = round(s[PITCH] * LEAN); i16[w + 9] = round(near(s[ROLL]) * LEAN * 0.99);
      u8[c + 20] = 128 + clamp(round(s[SHOVES] * BANK), -127, 127); u8[c + 21] = flag | (clamp(round(s[SINK] / DEEP), 0, 127) << 1); u16[w + 11] = clamp(round(this.due * DUE), 0, 65535);
      u8[c + 24] = s.row; u8[c + 25] = m | (n << 4); u8[c + 26] = 128 + clamp(round(s[BEND] * BENT), -127, 127); u8[c + 27] = clamp(round(s[SCRATCH] * 127), 0, 127) | (s.lifted ? LIFTED : 0);
    }
    this.#last = all; this.version++;
    if (!(flag & FIRST)) this.#place(first);
    if (this.count - this.first > MOST) this.#forget();
  }

  /** As if he had never ridden here. */
  clear() { this.blocks.clear(); this.#squares.clear(); this.#raw.length = 0; this.ran = []; this.pressed = 0; this.#ends.clear(); this.#last = null; this.count = this.first = this.wiped = 0; this.version++; }

  // ---- finding
  read(i, o) {
    const { i32, i16, u8 } = this.blocks.get(floor(i / BLOCK)), k = i % BLOCK, l = k * 7, w = k * 14, c = k * BYTES;
    o[X] = i32[l] / MM; o[Z] = i32[l + 1] / MM; o[OFF] = i16[w + 4] / MM; o[RISE] = i16[w + 5] / CLIMB; o[YAW] = i16[w + 6] / TURN; o[WAY] = i16[w + 7] / TURN; o[PITCH] = i16[w + 8] / LEAN; o[ROLL] = i16[w + 9] / (LEAN * 0.99); o[SHOVES] = (u8[c + 20] - 128) / BANK; o[SINK] = (u8[c + 21] >> 1) * DEEP; o[BEND] = (u8[c + 26] - 128) / BENT; o[SCRATCH] = (u8[c + 27] & 127) / 127;
    return o;
  }
  #byte(i, k) { return this.blocks.get(floor(i / BLOCK)).u8[(i % BLOCK) * BYTES + k]; }
  #flag(i) { return this.#byte(i, 21); }
  dueOf(i) { return this.blocks.get(floor(i / BLOCK)).u16[(i % BLOCK) * 14 + 11] / DUE; }
  /** How many knots belong together with knot i, one for each thing he glided on. */
  beside(i) { return this.#byte(i, 25) >> 4; }
  /** Which shape (shapes.js) knot i is of. */
  rowOf(i) { return this.#byte(i, 24); }
  /** Is he in the air with this one? */
  liftedAt(i) { return this.#byte(i, 27) >= LIFTED; }
  /** What piece i and those beside it may touch: x0, z0, x1, z1. Piece i leads from knot i - n to knot i, n being how many belong together. */
  #reach(i) {
    const n = this.beside(i), o = this.#box, a = this.#a, b = this.#b; o[0] = o[1] = Infinity; o[2] = o[3] = -Infinity;
    for (let k = i; k < i + n; k++) { this.read(k - n, a); this.read(k, b); const r = ROOM + 0.15 * hypot(b[X] - a[X], b[Z] - a[Z]); o[0] = min(o[0], a[X] - r, b[X] - r); o[1] = min(o[1], a[Z] - r, b[Z] - r); o[2] = max(o[2], a[X] + r, b[X] + r); o[3] = max(o[3], a[Z] + r, b[Z] + r); }
    return o;
  }
  #box = [0, 0, 0, 0];
  /** A piece is found from every square its bow and its sides reach into. */
  #place(i) {
    const [x0, z0, x1, z1] = this.#reach(i);
    for (let z = floor(z0 / SQUARE); z * SQUARE <= z1; z++) for (let x = floor(x0 / SQUARE); x * SQUARE <= x1; x++) {
      const key = z * 65536 + x, list = this.#squares.get(key); list ? list.push(i) : this.#squares.set(key, [i]);
    }
  }
  #forget() {
    this.blocks.delete(floor(this.first / BLOCK)); this.dropped = floor(this.first / BLOCK); this.first = (floor(this.first / BLOCK) + 1) * BLOCK; // its first knot stays only as the beginning of the next piece
    for (const [key, list] of this.#squares) { const n = list.findIndex(i => i - this.beside(i) >= this.first); if (n < 0) this.#squares.delete(key); else if (n) list.splice(0, n); }
  }
  /** The pieces that reach into a box of the world, the oldest first. since: only from that knot on. */
  touching(x0, z0, x1, z1, due = this.due ?? 0, since = 0) {
    const all = new Set();
    for (let z = floor(z0 / SQUARE); z * SQUARE < z1; z++) for (let x = floor(x0 / SQUARE); x * SQUARE < x1; x++) for (const i of this.#squares.get(z * 65536 + x) ?? []) if (i >= since) all.add(i);
    return [...all].filter(i => {
      if (due - this.dueOf(i) > LEVEL) return false;
      const o = this.#reach(i); return o[2] > x0 && o[0] < x1 && o[3] > z0 && o[1] < z1 && !this.gone(i);
    }).sort((p, q) => p - q);
  }
  /** The box of the world in which piece i lies, or nothing where none leads to knot i. */
  box(i) {
    if (this.#byte(i, 25) & 15 || this.#flag(i) & FIRST || i - this.beside(i) < this.first || i + this.beside(i) > this.count) return;
    return [...this.#reach(i)];
  }
  /** Has the groomer been over it? */
  gone(i, k = this.read(i, this.#b)) { return i < this.wiped && this.groomed(k[X], k[Z]) > 0.5; }
  /** Piece i as he pressed it, for `pressing`: in steps of so many metres, each no longer than a bend allows; only those that reach into the box. Where two skis went side by side, both of a step stand next to each other. */
  pushes(i, step, box, due = this.due ?? 0, out = []) {
    const m = this.beside(i), age = max(0, due - this.dueOf(i)), w = aged(age), o = this.#o, all = []; let n = 1;
    for (let j = 0; j < m; j++) {
      const a = this.read(i + j - m, new Float64Array(WIDE)), b = this.read(i + j, new Float64Array(WIDE)); all.push({ a, b, row: this.rowOf(i + j), up: this.liftedAt(i + j) || this.liftedAt(i + j - m), was: null, gone: null });
      n = max(n, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / step), ceil(abs(near(b[YAW] - a[YAW])) / (step * 0.13)), ceil(abs(near(b[ROLL] - a[ROLL])) / (step * 0.4)));
    }
    for (let k = 0; k <= n; k++) {
      const cuts = []; let shoves = 0; // what one of them shoves before it, the others do not add a rim to
      for (const c of all) {
        const { a, b } = c; if (c.up) continue;
        along(a, b, k / n, o); const x = o[X], z = o[Z], bank = o[SHOVES], { T, S } = ways(o[YAW], o[PITCH], o[ROLL]), now = { x, z, T, S: laid(c.row, T, S), bank, at: null, off: o[OFF] + w.up, sink: o[SINK], bend: o[BEND], scratch: o[SCRATCH], slip: sin(a[WAY] + near(b[WAY] - a[WAY]) * (k / n) - o[YAW]) };
        c.was = c.gone; c.gone = now; if (c.was) shoves = max(shoves, abs(bank), abs(c.was.bank));
      }
      for (const c of all) {
        const { row, was: last, gone: now } = c; if (c.up) continue; const { x, z } = now;
        if (!last || !(max(x, last.x) + ROOM > box[0] && min(x, last.x) - ROOM < box[2] && max(z, last.z) + ROOM > box[1] && min(z, last.z) - ROOM < box[3])) continue;
        for (const p of [last, now]) p.at ??= [p.x, p.off + this.height(p.x, p.z), p.z];
        const side = Math.sign(now.bank || last.bank), high = max(0, now.bank * side) * w.rims, was = max(0, last.bank * side) * w.rims, way = { a: last.at, aT: last.T, aS: last.S, b: now.at, bT: now.T, bS: now.S, ...(row && { row }) };
        if (side && max(high, was) > 0.03) out.push({ kind: 6, ...way, much: high, radius: side, was });
        cuts.push({ kind: 1, ...way, much: clamp(1 - (shoves * w.rims) / 0.12, 0, 1) * w.rims, old: 1 - w.pressed, slips: [last.slip, now.slip], ...(row && { bends: [last.bend, now.bend], aside: aside(row, max(last.sink, now.sink)) }), ...(max(last.scratch, now.scratch) > 0.02 && { scratch: (last.scratch + now.scratch) / 2 }) });
      }
      together(cuts); out.push(...cuts);
    }
    return out;
  }
  /** What of all this is still seen from far off: how wide a stripe the board swept there (half of it), how deep, and the snow it threw up beside it (minus: to the left). Into out, from n on. */
  #swept(o, w, out, n, row) {
    const f = ROWS[row], slip = sin(o[WAY] - o[YAW]), much = abs(slip), waist = f.waist + 0.001, half = waist * (1 - much) + f.half * much + (row ? 0.004 : 0.02);
    // On its edge the board cuts deeper than its middle sinks: by as much as it leans against the slope there.
    const c = 0.6 * cos(o[YAW]), e = 0.6 * sin(o[YAW]), edge = min(1, abs(sin(o[ROLL]) - (this.height(o[X] + c, o[Z] + e) - this.height(o[X] - c, o[Z] - e)) / 1.2));
    const deep = max(0, o[SINK] + waist * edge * (o[SINK] > 0 ? 1 : 0) - w.up), lip = max(min(0.09, deep * (0.12 + 0.35 * much)), 0.7 * abs(o[SHOVES])) * w.rims;
    out[n] = half; out[n + 1] = deep; out[n + 2] = lip * (o[SHOVES] ? sign(o[SHOVES]) : slip < 0 ? -1 : 1);
  }
  /** His trail in a box of the world as strokes for the pictures of earlier riders (src/replay/snow-history.js): pieces of some two metres, 16 numbers each. */
  strokes(x0, z0, x1, z1, due = this.due ?? 0, since = 0, out = []) {
    const o = this.#o, now = new Float64Array(3), last = new Float64Array(3);
    for (const i of this.touching(x0, z0, x1, z1, due, since)) for (let m = this.beside(i), j = i; j < i + m; j++) {
      if (this.liftedAt(j) || this.liftedAt(j - m)) continue;
      const a = this.read(j - m, this.#a), b = this.read(j, this.#b), row = this.rowOf(j), w = aged(max(0, due - this.dueOf(j))), n = max(1, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / 2)); let x = 0, z = 0, way = 0;
      for (let k = 0; k <= n; k++) {
        along(a, b, k / n, o); o[WAY] = a[WAY] + near(b[WAY] - a[WAY]) * (k / n); const way1 = o[WAY] - PI / 2; this.#swept(o, w, now, 0, row);
        if (k) out.push(x, z, way, last[0], o[X], o[Z], way1, now[0], last[1], now[1], last[2], now[2], 0, HIS, 0, k);
        x = o[X]; z = o[Z]; way = way1; last.set(now);
      }
    }
    return out;
  }

  /** Where he went on piece i, for whoever draws it from afar: places some metres apart, one stripe for all he glides on. first: nothing leads to this knot. */
  places(i) {
    const m = this.beside(i); if (this.#byte(i, 25) & 15) return []; // the first of them has told it
    const first = i - m < this.first || !!(this.#flag(i) & FIRST), out = Object.assign([], { first }), o = this.#o, now = [0, 0, 0], due = this.dueOf(i);
    if (this.gone(i) || i + m > this.count) return Object.assign([], { first: true });
    const all = []; for (let j = i; j < i + m; j++) if (!this.liftedAt(j)) all.push({ row: this.rowOf(j), b: this.read(j, new Float64Array(WIDE)), a: this.read(first ? j : j - m, new Float64Array(WIDE)) }); if (!all.length) return Object.assign([], { first: true });
    const { a, b } = all[0], n = first ? 0 : max(1, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / 8), ceil(abs(near(b[WAY] - a[WAY])) / 0.4));
    for (let k = first ? 0 : 1; k <= n; k++) {
      const t = n ? k / n : 0; let x = 0, z = 0, way = 0, least = 0, most = 0, much = 0, x0 = 0, z0 = 0;
      all.forEach((c, j) => {
        along(c.a, c.b, t, o); o[WAY] = c.a[WAY] + near(c.b[WAY] - c.a[WAY]) * t; this.#swept(o, FRESH, now, 0, c.row); if (!j) { x0 = o[X]; z0 = o[Z]; way = o[WAY]; }
        const off = (o[X] - x0) * cos(way) + (o[Z] - z0) * sin(way); x += o[X] / all.length; z += o[Z] / all.length; least = min(least, off - now[0]); most = max(most, off + now[0]); much += now[0] * (now[1] + 0.7 * abs(now[2]));
      });
      const half = all.length > 1 ? (most - least) / 2 : now[0]; out.push({ x, z, y: this.height(x, z), way, half, deep: much / half, due }); // two thin tracks are one wider and shallower stripe from there
    }
    return out;
  }

  // ---- keeping
  /** Block k as it is written down: only the knots it has. */
  saved(k) { const n = min(BLOCK, this.count - k * BLOCK); return new Uint8Array(this.blocks.get(k).u8.buffer, 0, n * BYTES).slice(); }
  /** The same for what his body pressed: block k of those strokes. */
  savedDents(k) { const from = (k * SOME) % DENTS; return this.#dents.slice(from * DENT, (from + min(SOME, this.pressed - k * SOME)) * DENT); }
  #again(note, blocks, have) {
    const mine = this.#dents, n = min(this.pressed, DENTS), first = this.pressed - n; this.#ends.clear(); this.pressed = 0; if (!n && !note.dents) return;
    const B = (this.#dents = new Float32Array(DENTS * DENT)), write = (s, i) => B.set(s.subarray(i * DENT, (i + 1) * DENT), (this.pressed++ % DENTS) * DENT);
    for (let k = max(0, ceil((note.dents ?? 0) / SOME) - DENTS / SOME); k * SOME < note.dents; k++) { const s = blocks.get(`dents ${k % (DENTS / SOME)}`); if (s) for (let i = 0; i < min(SOME, note.dents - k * SOME, s.length / DENT); i++) if (s[i * DENT + 15] <= have) write(s, i); }
    for (let i = first; i < first + n; i++) { const o = (this.pressed % DENTS) * DENT; write(mine, i % DENTS); B[o + 14] += note.due; B[o + 15] += have; }
  }
  get note() { return { version: VERSION, count: this.count, dents: this.pressed, first: this.first, wiped: this.wiped, due: this.due ?? 0, rode: this.rode, ran: this.ran.map(s => [s.x, s.z, s.dx, s.dz, s.half, s.reach, s.thick, s.seed, s.due, s.at].map(v => round(v * 1000) / 1000)) }; }
  /** What was written down, back again. What he has ridden meanwhile comes after it. Gives how many knots there are of old. */
  restore(note, blocks) {
    if (!(note?.version === VERSION || note?.version === 1) || !(note.count > 0)) return 0;
    this.lift(); this.renewed = note.version !== VERSION; if (this.renewed) blocks = newer(note, blocks); // renewed: all of it has to be written down again

    const own = { count: this.count, first: this.first, blocks: this.blocks }, from = floor(note.first / BLOCK); let have = 0;
    for (let k = from; k * BLOCK < note.count; k++) { const b = blocks.get(k), want = min(BLOCK, note.count - k * BLOCK); if (!b || b.byteLength < want * BYTES) break; have = k * BLOCK + want; }
    if (have) { const u = blocks.get(floor((have - 1) / BLOCK)), side = u[((have - 1) % BLOCK) * BYTES + 25]; if ((side & 15) !== (side >> 4) - 1) have -= (side & 15) + 1; } // the rest is lost in the middle of two skis
    if (!(have > 0)) return 0;
    this.blocks = new Map(); this.#squares.clear(); this.count = 0; this.first = note.first; this.wiped = min(note.wiped, have); this.rode = note.rode ?? this.rode; // how ridden out the runs were then
    for (let k = from; k * BLOCK < have; k++) { const b = view(new ArrayBuffer(BLOCK * BYTES)); b.u8.set(blocks.get(k).subarray(0, BLOCK * BYTES)); this.blocks.set(k, b); }
    this.count = have;
    const find = (from, to, first) => { for (let i = from; i < to; i++) { const side = this.#byte(i, 25), n = side >> 4; if (!(side & 15) && !(this.#flag(i) & FIRST) && i - n >= first && i + n <= to) this.#place(i); } };
    find(this.first, have, this.first);
    for (let i = own.first; i < own.count; i++) { // those of today go on where the old ones end, and count the snow from there
      const from1 = own.blocks.get(floor(i / BLOCK)), to = this.#block(this.count), k = i % BLOCK, j = this.count++ % BLOCK;
      to.u8.set(from1.u8.subarray(k * BYTES, (k + 1) * BYTES), j * BYTES); to.u16[j * 14 + 11] += round(note.due * DUE);
    }
    find(have, this.count, have);
    this.ran = [...(note.ran ?? []).map(([x, z, dx, dz, half, reach, thick, seed, due, at]) => ({ x, z, dx, dz, half, reach, thick, seed, due, at })).filter(whole), ...this.ran.map(s => ({ ...s, due: s.due + note.due, at: s.at + have }))];
    this.#again(note, blocks, have);
    this.due = (this.due ?? 0) + (this.before = note.due); this.version++; // before: what had come down when it was written; whoever counts the snow goes on from there
    return have;
  }
}
/** What version 1 wrote, as it is written today: every knot is of the board. A saving that broke off half way has left some blocks that are new already. */
const newer = (note, blocks) => new Map([...blocks].map(([k, b]) => {
  const want = min(BLOCK, note.count - k * BLOCK); if (typeof k !== 'number' || !b || b.byteLength !== want * 24) return [k, b];
  const out = new Uint8Array(want * BYTES); for (let i = 0; i < want; i++) { out.set(b.subarray(i * 24, (i + 1) * 24), i * BYTES); out.set([0, 1 << 4, 128, 0], i * BYTES + 24); } return [k, out];
}));
const view = buffer => ({ i32: new Int32Array(buffer), i16: new Int16Array(buffer), u16: new Uint16Array(buffer), u8: new Uint8Array(buffer) });

/** How such a stroke is painted (`cut` in src/replay/snow-history.js): one soft valley as deep and wide as he left it, what he threw up on one side. Where a cell is wider than his cut it is drawn as wide as a cell and that much shallower. */
export const his = /* wgsl */ `
fn his(v:V)->vec4f{
  let half1=v.profile.y; let wide=max(half1,0.75*strip.pixel); let soft=0.05+0.5*strip.pixel; let x=v.profile.x; let share=half1/wide;
  let core=1.0-smoothstep(wide-soft,wide+soft,abs(x)); let lip=abs(v.profile.w); let out1=x*sign(v.profile.w)-wide-0.09-0.3*strip.pixel; let up=lip*share*exp(-out1*out1/(0.012+0.6*strip.pixel*strip.pixel))*(1.0-core);
  let cover=max(core,0.6*smoothstep(0.0,0.03,up)); return sunk(cover,v.profile.z*share*core,up);
}`;
