// His whole trail, kept as its cause and not as a picture: where the board was, how it lay and what it shoved, in a few numbers wherever a curve through the last ones no longer tells the truth. A straight glide costs one such
// knot in many metres, a turn one every metre or so; 100 km are some two megabytes. The stamp that carves live (`pressing` in field.wgsl.js) lays the same pieces again into every strip a travelling map has just taken in, so
// the trail is there again exactly as it was cut, however long ago and wherever he comes from. Weather is one number a knot: how much snow had come down (wind.js) when it was cut. docs/WOBBLE.md says more.
import { inBox, lays, whole } from './slide.js';
const { abs, atan2, ceil, cos, exp, floor, hypot, max, min, round, sign, sin, PI } = Math;
export const DENTS = 16384, DENT = 16, SOME = 512, // what his body pressed: so many strokes are kept (a megabyte), of so many numbers, so many are written down together
  VERSION = 1, BYTES = 24, // of a knot
  HIS = -500, // the seed of his own strokes among those of the riders before him (src/replay/snow-history.js), below all of src/snow/traces.js
  BLOCK = 512, // knots that are written down together
  MOST = BLOCK * 512, // knots kept: some 300 km. The oldest go first
  LONG = 15, // metres a piece may have at most
  LEVEL = 14; // so much snow (`due`) makes every trail level again; the live maps forget a place by the same number
const WAIST = 0.25, LENGTH = 1.56, // of his board, metres
  SQUARE = 32, // metres: the squares of the mountain in which pieces are found again
  ROOM = 1.6, // metres a piece reaches to its sides: the board across, and the bank before it
  STROKE = 0.35, // metres: what his body pressed (below) is kept in strokes no longer than that
  MM = 1000, TURN = 32767 / PI, LEAN = 20000 / PI, BANK = 200, DUE = 32, CLIMB = 8192,
  DEEP = 0.003, // metres: the steps in which a knot remembers how deep he sank, seven bits beside the flag
  FIRST = 1; // flag: the board was set down here, nothing leads to it
/** How far the laid curve may lie off the way he went: metres across, along, up; radians for heading, pitch and roll; metres of the bank. */
export const SLACK = { side: 0.006, along: 0.04, up: 0.004, yaw: 0.012, pitch: 0.02, roll: 0.025, bank: 0.012 };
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

// a knot while it is worked with: x, z, off (over the survey), climb (of that, a metre), yaw, way (where he went), pitch, roll, bank (its height, minus: to the left), how deep he sank
const FRESH = aged(0), X = 0, Z = 1, OFF = 2, RISE = 3, YAW = 4, WAY = 5, PITCH = 6, ROLL = 7, SHOVES = 8, SINK = 9, WIDE = 10;
/** The piece from knot a to knot b at t, 0 to 1, into o. Place and height bend, all else goes straight over. */
function along(a, b, t, o) {
  const dx = b[X] - a[X], dz = b[Z] - a[Z], l = hypot(dx, dz), u = 1 - t, h1 = t * t * (3 - 2 * t), k0 = t * u * u * l, k1 = -t * t * u * l;
  o[X] = a[X] + dx * h1 + k0 * sin(a[WAY]) + k1 * sin(b[WAY]); o[Z] = a[Z] + dz * h1 - k0 * cos(a[WAY]) - k1 * cos(b[WAY]);
  o[OFF] = a[OFF] + (b[OFF] - a[OFF]) * h1 + k0 * a[RISE] + k1 * b[RISE];
  o[YAW] = a[YAW] + near(b[YAW] - a[YAW]) * t; o[PITCH] = a[PITCH] + (b[PITCH] - a[PITCH]) * t; o[ROLL] = a[ROLL] + near(b[ROLL] - a[ROLL]) * t; o[SHOVES] = a[SHOVES] + (b[SHOVES] - a[SHOVES]) * t; o[SINK] = a[SINK] + (b[SINK] - a[SINK]) * t;
  return o;
}

export class Trail {
  count = 0; // knots ever made; knot i lies in block floor(i / BLOCK)
  first = 0; // the oldest that is still kept
  wiped = 0; // the groomers have been out when there were so many: what is older is gone from the runs
  blocks = new Map();
  version = 0; // grows with every knot
  #squares = new Map();
  #raw = []; // where he really was since the last knot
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
  /** Those that reach into a box of the world, as pushes for the maps, the oldest first. fine: also the thin ones, which a coarse map cannot show. */
  dentsIn([x0, z0, x1, z1], due, fine = true) {
    const B = this.#dents, out = []; if (!B) return out;
    for (let i = max(0, this.pressed - DENTS); i < this.pressed; i++) {
      const o = (i % DENTS) * DENT, x = B[o], z = B[o + 2]; if (x < x0 - 3 || x > x1 + 3 || z < z0 - 3 || z > z1 + 3) continue; // nearly all of them, every time a strip comes in
      const r = B[o + 12], room = r * 3.4 + 0.06, old = due - B[o + 14]; if (old > LEVEL || (!fine && r < 0.1)) continue;
      if (max(B[o], B[o + 3], B[o + 6], B[o + 9]) + room < x0 || min(B[o], B[o + 3], B[o + 6], B[o + 9]) - room > x1 || max(B[o + 2], B[o + 5], B[o + 8], B[o + 11]) + room < z0 || min(B[o + 2], B[o + 5], B[o + 8], B[o + 11]) - room > z1) continue;
      if (B[o + 15] < this.wiped && this.groomed(B[o], B[o + 2]) > 0.5) continue;
      const w = aged(max(0, old)), at = k => [B[o + k], B[o + k + 1] + w.up, B[o + k + 2]];
      out.push({ at: B[o + 15], push: { kind: 5, a: at(0), aT: at(3), b: at(6), bT: at(9), radius: r, much: B[o + 13] * w.rims, small: r < 0.1 } });
    }
    return out;
  }

  // ---- writing
  /** Once a picture while the board presses. at: the middle of its base, T and S: where it points and its right side; bank: metres of snow it shoves before it, minus: to its left; due: all the snow that has come down; sink: how deep he lies in the snow (only whoever sees the trail from far off asks). */
  add(at, T, S, bank, due, sink = 0) {
    const [yaw, pitch, roll] = angles(T, S), s = new Float64Array(WIDE + 1), raw = this.#raw, was = raw.at(-1);
    s[X] = at[0]; s[Z] = at[2]; s[OFF] = at[1] - this.height(at[0], at[2]); s[YAW] = yaw; s[PITCH] = pitch; s[ROLL] = roll; s[SHOVES] = bank; s[SINK] = sink;
    if (!Number.isFinite(s[X] + s[Z] + s[OFF] + yaw + pitch + roll + bank + sink)) return this.lift();
    this.due = due;
    if (was) {
      const go = hypot(s[X] - was[X], s[Z] - was[Z]), turns = abs(near(yaw - was[YAW])) + abs(near(roll - was[ROLL]));
      if (go > 4) this.lift(); // set down somewhere else
      else if (go < 0.004 && turns < 0.004 && abs(bank - was[SHOVES]) < 0.004) return; // he stands
      else s[WIDE] = was[WIDE] + go + 0.3 * turns; // how far along the piece this is: also where he only turns on the spot
    }
    raw.push(s);
    if (raw.length === 2) { const [a, b] = raw; this.#heads(a, a, b); if (!this.#last) this.#knot(a, FIRST); }
    if (raw.length < 3) return;
    const n = raw.length - 2; this.#heads(raw[n], raw[n - 1], raw[n + 1]);
    if (n < 2 || (raw[n][WIDE] - raw[0][WIDE] < LONG && raw.length < 600 && this.#fits(n))) return;
    this.#knot(raw[n - 1], 0); raw.splice(0, n - 1);
  }
  /** The board has left the snow. */
  lift() {
    const raw = this.#raw;
    if (raw.length > 1) { const n = raw.length - 1; this.#heads(raw[n], raw[n - 1], raw[n]); if (n > 1 && !this.#fits(n)) this.#knot(raw[n - 1], 0); this.#knot(raw[n], 0); }
    raw.length = 0; this.#last = null;
  }
  /** Where he went at b, from the places before and after it. */
  #heads(b, before, after) {
    const dx = after[X] - before[X], dz = after[Z] - before[Z], l = hypot(dx, dz);
    b[WAY] = l > 1e-4 ? atan2(dx, -dz) : before[WAY] || b[YAW]; b[RISE] = l > 0.02 ? clamp((after[OFF] - before[OFF]) / l, -3, 3) : 0;
  }
  /** Does one piece from the last knot to raw[n] tell the truth about all between them? */
  #fits(n) {
    const raw = this.#raw, a = raw[0], b = raw[n], o = this.#o, whole = b[WIDE] - a[WIDE] || 1;
    for (let i = 1; i < n; i++) {
      const s = raw[i]; along(a, b, (s[WIDE] - a[WIDE]) / whole, o);
      const dx = s[X] - o[X], dz = s[Z] - o[Z], c = cos(s[WAY]), e = sin(s[WAY]);
      if (abs(dx * c + dz * e) > SLACK.side || abs(dx * e - dz * c) > SLACK.along || abs(s[OFF] - o[OFF]) > SLACK.up || abs(near(s[YAW] - o[YAW])) > SLACK.yaw || abs(s[PITCH] - o[PITCH]) > SLACK.pitch || abs(near(s[ROLL] - o[ROLL])) > SLACK.roll || abs(s[SHOVES] - o[SHOVES]) > SLACK.bank) return false;
    }
    return true;
  }
  #block(i) {
    const k = floor(i / BLOCK); let b = this.blocks.get(k);
    if (!b) this.blocks.set(k, (b = view(new ArrayBuffer(BLOCK * BYTES))));
    return b;
  }
  #knot(s, flag) {
    const i = this.count++, { i32, i16, u16, u8 } = this.#block(i), k = i % BLOCK, l = k * 6, w = k * 12, c = k * BYTES;
    i32[l] = round(s[X] * MM); i32[l + 1] = round(s[Z] * MM);
    i16[w + 4] = clamp(round(s[OFF] * MM), -32767, 32767); i16[w + 5] = round(s[RISE] * CLIMB); i16[w + 6] = round(near(s[YAW]) * TURN); i16[w + 7] = round(near(s[WAY]) * TURN); i16[w + 8] = round(s[PITCH] * LEAN); i16[w + 9] = round(near(s[ROLL]) * LEAN * 0.99);
    u8[c + 20] = 128 + clamp(round(s[SHOVES] * BANK), -127, 127); u8[c + 21] = flag | (clamp(round(s[SINK] / DEEP), 0, 127) << 1); u16[w + 11] = clamp(round(this.due * DUE), 0, 65535);
    this.#last = s; this.version++;
    if (!(flag & FIRST)) this.#place(i);
    if (this.count - this.first > MOST) this.#forget();
  }

  /** As if he had never ridden here. */
  clear() { this.blocks.clear(); this.#squares.clear(); this.#raw.length = 0; this.ran = []; this.pressed = 0; this.#ends.clear(); this.#last = null; this.count = this.first = this.wiped = 0; this.version++; }

  // ---- finding
  read(i, o) {
    const { i32, i16, u8 } = this.blocks.get(floor(i / BLOCK)), k = i % BLOCK, l = k * 6, w = k * 12, c = k * BYTES;
    o[X] = i32[l] / MM; o[Z] = i32[l + 1] / MM; o[OFF] = i16[w + 4] / MM; o[RISE] = i16[w + 5] / CLIMB; o[YAW] = i16[w + 6] / TURN; o[WAY] = i16[w + 7] / TURN; o[PITCH] = i16[w + 8] / LEAN; o[ROLL] = i16[w + 9] / (LEAN * 0.99); o[SHOVES] = (u8[c + 20] - 128) / BANK; o[SINK] = (u8[c + 21] >> 1) * DEEP;
    return o;
  }
  #flag(i) { return this.blocks.get(floor(i / BLOCK)).u8[(i % BLOCK) * BYTES + 21]; }
  dueOf(i) { return this.blocks.get(floor(i / BLOCK)).u16[(i % BLOCK) * 12 + 11] / DUE; }
  /** Piece i leads from knot i - 1 to knot i. It is found from every square its bow and its sides reach into. */
  #place(i) {
    const a = this.read(i - 1, this.#a), b = this.read(i, this.#b), r = ROOM + 0.15 * hypot(b[X] - a[X], b[Z] - a[Z]);
    for (let z = floor((min(a[Z], b[Z]) - r) / SQUARE); z * SQUARE <= max(a[Z], b[Z]) + r; z++) for (let x = floor((min(a[X], b[X]) - r) / SQUARE); x * SQUARE <= max(a[X], b[X]) + r; x++) {
      const key = z * 65536 + x, list = this.#squares.get(key); list ? list.push(i) : this.#squares.set(key, [i]);
    }
  }
  #forget() {
    this.blocks.delete(floor(this.first / BLOCK)); this.dropped = floor(this.first / BLOCK); this.first = (floor(this.first / BLOCK) + 1) * BLOCK; // its first knot stays only as the beginning of the next piece
    for (const [key, list] of this.#squares) { const n = list.findIndex(i => i > this.first); if (n < 0) this.#squares.delete(key); else if (n) list.splice(0, n); }
  }
  /** The pieces that reach into a box of the world, the oldest first. since: only from that knot on. */
  touching(x0, z0, x1, z1, due = this.due ?? 0, since = 0) {
    const all = new Set(), a = this.#a, b = this.#b;
    for (let z = floor(z0 / SQUARE); z * SQUARE < z1; z++) for (let x = floor(x0 / SQUARE); x * SQUARE < x1; x++) for (const i of this.#squares.get(z * 65536 + x) ?? []) if (i >= since) all.add(i);
    return [...all].filter(i => {
      if (due - this.dueOf(i) > LEVEL) return false;
      this.read(i - 1, a); this.read(i, b); const r = ROOM + 0.15 * hypot(b[X] - a[X], b[Z] - a[Z]);
      return max(a[X], b[X]) + r > x0 && min(a[X], b[X]) - r < x1 && max(a[Z], b[Z]) + r > z0 && min(a[Z], b[Z]) - r < z1 && !this.gone(i, b);
    }).sort((p, q) => p - q);
  }
  /** The box of the world in which piece i lies, or nothing where none leads to knot i. */
  box(i) {
    if (i <= this.first || this.#flag(i) & FIRST) return;
    const a = this.read(i - 1, this.#a), b = this.read(i, this.#b), r = ROOM + 0.15 * hypot(b[X] - a[X], b[Z] - a[Z]);
    return [min(a[X], b[X]) - r, min(a[Z], b[Z]) - r, max(a[X], b[X]) + r, max(a[Z], b[Z]) + r];
  }
  /** Has the groomer been over it? */
  gone(i, k = this.read(i, this.#b)) { return i < this.wiped && this.groomed(k[X], k[Z]) > 0.5; }
  /** Piece i as the board pressed it, for `pressing`: in steps of so many metres, each no longer than a bend allows; only those that reach into the box. */
  pushes(i, step, box, due = this.due ?? 0, out = []) {
    const a = this.read(i - 1, this.#a), b = this.read(i, this.#b), n = max(1, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / step), ceil(abs(near(b[YAW] - a[YAW])) / (step * 0.13)), ceil(abs(near(b[ROLL] - a[ROLL])) / (step * 0.4))), age = max(0, due - this.dueOf(i)), w = aged(age), o = this.#o;
    let last = null;
    for (let k = 0; k <= n; k++) {
      along(a, b, k / n, o); const x = o[X], z = o[Z], bank = o[SHOVES], { T, S } = ways(o[YAW], o[PITCH], o[ROLL]), now = { x, z, T, S, bank, at: null, off: o[OFF] + w.up, slip: sin(a[WAY] + near(b[WAY] - a[WAY]) * (k / n) - o[YAW]) };
      if (last && max(x, last.x) + ROOM > box[0] && min(x, last.x) - ROOM < box[2] && max(z, last.z) + ROOM > box[1] && min(z, last.z) - ROOM < box[3]) {
        for (const p of [last, now]) p.at ??= [p.x, p.off + this.height(p.x, p.z), p.z];
        const side = Math.sign(now.bank || last.bank), high = max(0, now.bank * side) * w.rims, was = max(0, last.bank * side) * w.rims, way = { a: last.at, aT: last.T, aS: last.S, b: now.at, bT: now.T, bS: now.S };
        if (side && max(high, was) > 0.03) out.push({ kind: 6, ...way, much: high, radius: side, was });
        out.push({ kind: 1, ...way, much: clamp(1 - max(high, was) / 0.12, 0, 1) * w.rims, old: 1 - w.pressed, slips: [last.slip, now.slip] });
      }
      last = now;
    }
    return out;
  }
  /** What of all this is still seen from far off: how wide a stripe the board swept there (half of it), how deep, and the snow it threw up beside it (minus: to the left). Into out, from n on. */
  #swept(o, w, out, n) {
    const slip = sin(o[WAY] - o[YAW]), much = abs(slip), half = 0.5 * (WAIST * (1 - much) + LENGTH * much) + 0.02;
    // On its edge the board cuts deeper than its middle sinks: by as much as it leans against the slope there.
    const c = 0.6 * cos(o[YAW]), e = 0.6 * sin(o[YAW]), edge = min(1, abs(sin(o[ROLL]) - (this.height(o[X] + c, o[Z] + e) - this.height(o[X] - c, o[Z] - e)) / 1.2));
    const deep = max(0, o[SINK] + 0.5 * WAIST * edge * (o[SINK] > 0 ? 1 : 0) - w.up), lip = max(min(0.09, deep * (0.12 + 0.35 * much)), 0.7 * abs(o[SHOVES])) * w.rims;
    out[n] = half; out[n + 1] = deep; out[n + 2] = lip * (o[SHOVES] ? sign(o[SHOVES]) : slip < 0 ? -1 : 1);
  }
  /** His trail in a box of the world as strokes for the pictures of earlier riders (src/replay/snow-history.js): pieces of some two metres, 16 numbers each. */
  strokes(x0, z0, x1, z1, due = this.due ?? 0, since = 0, out = []) {
    const o = this.#o, now = new Float64Array(3), last = new Float64Array(3);
    for (const i of this.touching(x0, z0, x1, z1, due, since)) {
      const a = this.read(i - 1, this.#a), b = this.read(i, this.#b), w = aged(max(0, due - this.dueOf(i))), n = max(1, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / 2)); let x = 0, z = 0, way = 0;
      for (let k = 0; k <= n; k++) {
        along(a, b, k / n, o); o[WAY] = a[WAY] + near(b[WAY] - a[WAY]) * (k / n); const way1 = o[WAY] - PI / 2; this.#swept(o, w, now, 0);
        if (k) out.push(x, z, way, last[0], o[X], o[Z], way1, now[0], last[1], now[1], last[2], now[2], 0, HIS, 0, k);
        x = o[X]; z = o[Z]; way = way1; last.set(now);
      }
    }
    return out;
  }

  /** Where he went on piece i, for whoever draws it from afar: places some metres apart. first: nothing leads to this knot. */
  places(i) {
    const b = this.read(i, this.#b), first = i === this.first || !!(this.#flag(i) & FIRST), a = first ? b : this.read(i - 1, this.#a), out = Object.assign([], { first }), o = this.#o, now = [0, 0, 0], due = this.dueOf(i);
    if (this.gone(i, b)) return Object.assign([], { first: true });
    const n = first ? 0 : max(1, ceil(hypot(b[X] - a[X], b[Z] - a[Z]) / 8), ceil(abs(near(b[WAY] - a[WAY])) / 0.4));
    for (let k = first ? 0 : 1; k <= n; k++) {
      along(a, b, n ? k / n : 0, o); o[WAY] = a[WAY] + near(b[WAY] - a[WAY]) * (n ? k / n : 0); this.#swept(o, FRESH, now, 0);
      out.push({ x: o[X], z: o[Z], y: this.height(o[X], o[Z]), way: o[WAY], half: now[0], deep: now[1] + 0.7 * abs(now[2]), due });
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
  get note() { return { version: VERSION, count: this.count, dents: this.pressed, first: this.first, wiped: this.wiped, due: this.due ?? 0, ran: this.ran.map(s => [s.x, s.z, s.dx, s.dz, s.half, s.reach, s.thick, s.seed, s.due, s.at].map(v => round(v * 1000) / 1000)) }; }
  /** What was written down, back again. What he has ridden meanwhile comes after it. Gives how many knots there are of old. */
  restore(note, blocks) {
    if (note?.version !== VERSION || !(note.count > 0)) return 0;
    this.lift();
    const own = { count: this.count, first: this.first, blocks: this.blocks }, from = floor(note.first / BLOCK); let have = 0;
    for (let k = from; k * BLOCK < note.count; k++) { const b = blocks.get(k), want = min(BLOCK, note.count - k * BLOCK); if (!b || b.byteLength < want * BYTES) break; have = k * BLOCK + want; }
    if (!have) return 0;
    this.blocks = new Map(); this.#squares.clear(); this.count = 0; this.first = note.first; this.wiped = min(note.wiped, have);
    for (let k = from; k * BLOCK < have; k++) { const b = view(new ArrayBuffer(BLOCK * BYTES)); b.u8.set(blocks.get(k).subarray(0, BLOCK * BYTES)); this.blocks.set(k, b); }
    this.count = have;
    for (let i = this.first + 1; i < have; i++) if (!(this.#flag(i) & FIRST)) this.#place(i);
    for (let i = own.first; i < own.count; i++) { // those of today go on where the old ones end, and count the snow from there
      const from1 = own.blocks.get(floor(i / BLOCK)), to = this.#block(this.count), k = i % BLOCK, j = this.count++ % BLOCK;
      to.u8.set(from1.u8.subarray(k * BYTES, (k + 1) * BYTES), j * BYTES); to.u16[j * 12 + 11] += round(note.due * DUE);
      if (!(this.#flag(this.count - 1) & FIRST)) this.#place(this.count - 1);
    }
    this.ran = [...(note.ran ?? []).map(([x, z, dx, dz, half, reach, thick, seed, due, at]) => ({ x, z, dx, dz, half, reach, thick, seed, due, at })).filter(whole), ...this.ran.map(s => ({ ...s, due: s.due + note.due, at: s.at + have }))];
    this.#again(note, blocks, have);
    this.due = (this.due ?? 0) + (this.before = note.due); this.version++; // before: what had come down when it was written; whoever counts the snow goes on from there
    return have;
  }
}
const view = buffer => ({ i32: new Int32Array(buffer), i16: new Int16Array(buffer), u16: new Uint16Array(buffer), u8: new Uint8Array(buffer) });

/** How such a stroke is painted (`cut` in src/replay/snow-history.js): one soft valley as deep and wide as he left it, what he threw up on one side. Where a cell is wider than his cut it is drawn as wide as a cell and that much shallower. */
export const his = /* wgsl */ `
fn his(v:V)->vec4f{
  let half1=v.profile.y; let wide=max(half1,0.75*strip.pixel); let soft=0.05+0.5*strip.pixel; let x=v.profile.x; let share=half1/wide;
  let core=1.0-smoothstep(wide-soft,wide+soft,abs(x)); let lip=abs(v.profile.w); let out1=x*sign(v.profile.w)-wide-0.09-0.3*strip.pixel; let up=lip*share*exp(-out1*out1/(0.012+0.6*strip.pixel*strip.pixel))*(1.0-core);
  let cover=max(core,0.6*smoothstep(0.0,0.03,up)); return sunk(cover,v.profile.z*share*core,up);
}`;
