// Skis, bindings, boots and poles: numbers, and what builds them. Another ski, boot or pole is another line of numbers here or in an outfit of the wardrobe (`skis`), never more code.
// They are part of the one drawn shape of the rider (src/figure.js), so they bring no program and no drawing of their own: only corners, on the same painted fields.
// A ski lies in the space of its boot: +x to the tip, +y up, 0 on its base, under the middle of the boot. So whoever moves the foot has moved the ski.
import * as THREE from 'three/webgpu';
import { FOOT, SHIN, HAND, SKI, POLE } from './skeleton.js';
import { lie } from './caked.js';

const { sin, cos, PI, hypot, max, min, abs, sign } = Math;
const lerp = (a, b, t) => a + (b - a) * t, smooth = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
/** long: metres from tail to tip. tip, waist, tail: how wide, metres. shovel, heel: how far from the ends it is widest. rise, kick: how high tip and tail stand. thick: under the boot, at the ends. mount: the boot's middle behind the ski's. camber: how high the unloaded middle stands. */
export const SKIS = {
  piste: { long: 1.72, tip: 0.122, waist: 0.074, tail: 0.104, shovel: 0.15, heel: 0.03, rise: 0.058, kick: 0.012, thick: [0.017, 0.0065], mount: 0.07, camber: 0.005 },
  allround: { long: 1.76, tip: 0.13, waist: 0.084, tail: 0.114, shovel: 0.18, heel: 0.04, rise: 0.066, kick: 0.018, thick: [0.017, 0.006], mount: 0.06, camber: 0.004 },
  powder: { long: 1.84, tip: 0.142, waist: 0.112, tail: 0.13, shovel: 0.27, heel: 0.12, rise: 0.09, kick: 0.045, thick: [0.018, 0.006], mount: 0.05, camber: 0.002 },
};
/** Metres. long: from the top of the grip to the point. The fist holds it `hold` below the top. */
export const POLES = { own: { long: 1.226, hold: 0.088, thick: 0.008, basket: 0.034 } };
// Which of the sixteen painted fields each part is painted from; their colours are in the wardrobe (`ON_SKIS`).
const T = { print: 12, steel: 6, base: 8, side: 9, binding: 15, clamp: 5, shaft: 1, grip: 0, basket: 3, shell: 5, cuff: 9, sole: 15, liner: 8, strap: 0, buckle: 6 };
/** Half the width of a ski this far along it, seen from the boot. */
export function halfWidth(s, x) {
  const front = s.long / 2 + s.mount, back = front - s.long, a = front - s.shovel, b = back + s.heel, mid = (a + b) / 2 - 0.03;
  if (x >= a) { const t = min(1, (x - a) / s.shovel); return (s.tip / 2) * Math.sqrt(max(0, 1 - t ** 3.2)); }
  if (x <= b) { const t = min(1, (b - x) / s.heel); return (s.tail / 2) * (1 - 0.32 * t ** 4); }
  const t = x > mid ? (x - mid) / (a - mid) : (mid - x) / (mid - b);
  return lerp(s.waist, x > mid ? s.tip : s.tail, t * t) / 2;
}
/** How high its base stands there when it lies on the flat, pressed. */
export function shape(s, x) {
  const front = s.long / 2 + s.mount, back = front - s.long, up = 1.45 * s.shovel, tail = 3 * s.heel;
  return x > front - up ? s.rise * ((x - front + up) / up) ** 2.1 : x < back + tail ? s.kick * ((back + tail - x) / tail) ** 2 : 0;
}
export const ends = s => [s.long / 2 + s.mount, s.mount - s.long / 2];
export const modelOf = o => ({ ...SKIS[o?.model ?? 'allround'], ...(typeof o?.shape === 'object' ? o.shape : {}) });

/** Collects corners and triangles. Every corner knows the field it is painted from, the part of him it counts as (`slot`), what hides it in his own eyes (`mark`: a bone's number, see `interior` in src/figure.js), and up to two bones. */
class Parts {
  at = []; faces = [];
  shared = new Map();
  // Binding plates and boot soles have the same shape and light in both
  // lists. Both can point to the same corners in the rider's one buffer.
  share(name, draw) {
    const list = this.shared.get(name);
    if (list) return this.faces.push(...list);
    const start = this.faces.length;
    draw();
    this.shared.set(name, this.faces.slice(start));
  }
  constructor(first) { this.first = first; }
  look(tile, o = {}) { this.now = { slot: 0, mark: 0, bone: 0, to: 0, share: () => 0, shade: 1, woven: 0, snow: null, turn: null, ...this.now, ...o, tile }; return this; }
  put(p, n, u = 0.5, v = 0.5) {
    const { tile, slot, mark, bone, to, share, shade, woven, snow, turn } = this.now, l = hypot(...n) || 1, w = share(p);
    this.at.push({ p: turn ? turn(p) : p, n: (turn ? turn(n, true) : n).map(x => x / l), uv: [((tile % 4) + 0.02 + 0.96 * u) / 4, (Math.floor(tile / 4) + 0.02 + 0.96 * v) / 4], shade: typeof shade === 'function' ? shade(p) : shade, slot, woven, mark, bone, to: w ? to : bone, w, snow: snow?.(p) ?? null });
    return this.first + this.at.length - 1;
  }
  tri(a, b, c) { this.faces.push(a, b, c); }
  quad(a, b, c, d) { this.faces.push(a, b, c, a, c, d); }
  /** Rows of points, each row as long as the others: a skin with the light of its true shape. ring: the rows are closed. */
  skin(rows, { ring = true, uv, flip = false } = {}) {
    const R = rows.length, N = rows[0].length, ids = [], sub = (a, b) => a.map((x, k) => x - b[k]);
    for (let r = 0; r < R; r++) ids.push(rows[r].map((p, i) => {
      const e = ring ? sub(rows[r][(i + 1) % N], rows[r][(i + N - 1) % N]) : sub(rows[r][min(i + 1, N - 1)], rows[r][max(i - 1, 0)]), f = sub(rows[min(r + 1, R - 1)][i], rows[max(r - 1, 0)][i]);
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]].map(x => (flip ? -x : x));
      return this.put(p, n, ...(uv ? uv(p, i, r) : [0.5, 0.5]));
    }));
    for (let r = 0; r + 1 < R; r++) for (let i = 0; i < (ring ? N : N - 1); i++) { const j = (i + 1) % N, q = [ids[r][i], ids[r][j], ids[r + 1][j], ids[r + 1][i]]; this.quad(...(flip ? q.reverse() : q)); }
    return ids;
  }
  /** A flat lid over a closed row. */
  lid(row, n) {
    const mid = [0, 1, 2].map(k => row.reduce((s, p) => s + p[k], 0) / row.length), c = this.put(mid, n), ids = row.map(p => this.put(p, n)), a = row[0].map((x, k) => x - mid[k]), b = row[1].map((x, k) => x - mid[k]);
    const way = (a[1] * b[2] - a[2] * b[1]) * n[0] + (a[2] * b[0] - a[0] * b[2]) * n[1] + (a[0] * b[1] - a[1] * b[0]) * n[2] > 0;
    ids.forEach((d, i) => { const e = ids[(i + 1) % ids.length]; way ? this.tri(c, d, e) : this.tri(c, e, d); });
  }
  /** A block: middle, size, how much its top is smaller than its foot, turned about z. */
  block([cx, cy, cz], [sx, sy, sz], { top = [1, 1], turn = 0 } = {}) {
    const c = cos(turn), s = sin(turn), at = (x, y, z) => { const k = y > 0 ? 1 : 0, X = (x * sx * (k ? top[0] : 1)) / 2, Y = (y * sy) / 2; return [cx + c * X - s * Y, cy + s * X + c * Y, cz + (z * sz * (k ? top[1] : 1)) / 2]; };
    for (const [n, a, b] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at(...[0, 1, 2].map(k => n[k] + i * a[k] + j * b[k]))), w = [c * n[0] - s * n[1], s * n[0] + c * n[1], n[2]];
      this.quad(...q.map(p => this.put(p, w)));
    }
  }
  /** Turned on a lathe about y: [height, radius] from below up. */
  lathe(line, N, [x0, z0] = [0, 0], wide = 1) {
    const rows = line.map(([y, r]) => Array.from({ length: N }, (_, i) => [x0 + r * wide * cos((-2 * PI * i) / N), y, z0 + r * sin((-2 * PI * i) / N)]));
    this.skin(rows);
    this.lid(rows[0], [0, -1, 0]);
    this.lid(rows.at(-1), [0, 1, 0]);
  }
}

/** One ski with its binding. i: 0 left, 1 right. fine: how many steps along it. */
function ski(m, s, i, fine) {
  const [front, back] = ends(s), bone = SKI + 3 * i, out = i ? 1 : -1, xs = [];
  // more steps where it curves
  for (let k = 0; k <= fine; k++) xs.push(lerp(back, front, k / fine));
  for (const e of [0.004, 0.012, 0.03, 0.06, 0.1, 0.15]) { xs.push(front - e); if (e < 0.05) xs.push(back + e); }
  xs.sort((a, b) => a - b);
  const deck = p => { const o = [0, 0]; lie(0, out * (0.074 + max(-0.07, min(0.07, p[2]))), 0, (-p[0] / (s.long / 2)) * 0.76, o); return o; }; // the snow on both skis lies in the two halves of the board's field
  const thick = x => lerp(s.thick[1], s.thick[0], 1 - smooth(abs(x - 0.02), 0.12, 0.62));
  const both = { slot: 0, mark: 0, bone, snow: null, woven: 0, shade: 1, turn: null };
  for (const half of [1, -1]) { // front and rear half hang on their own bones, which bend it: soft from the boot out
    const X = half > 0 ? [0, ...xs.filter(x => x > 1e-6)] : [...xs.filter(x => x < -1e-6), 0], far = half > 0 ? front : back, on = { ...both, to: bone + (half > 0 ? 1 : 2), share: p => min(1, abs(p[0] / far)) };
    const w = X.map(x => halfWidth(s, x)), y = X.map(x => shape(s, x)), h = X.map(x => thick(x)), row = (z, up) => X.map((x, k) => [x, y[k] + up(h[k]), z(w[k])]);
    m.look(T.base, on);
    m.skin([row(v => -max(v - 0.002, 0), () => 0), row(v => max(v - 0.002, 0), () => 0)], { ring: false, flip: true });
    for (const k of [1, -1]) {
      m.look(T.steel, on);
      m.skin([row(v => k * max(v - 0.002, 0), () => 0), row(v => k * v, () => 0.0002), row(v => k * v, () => 0.0022)], { ring: false, flip: k > 0 });
      m.look(T.side, on);
      m.skin([row(v => k * v, () => 0.0022), row(v => k * max(v - 0.0012, 0), t => t - 0.0018)], { ring: false, flip: k > 0 });
    }
    m.look(T.print, { ...on, snow: deck });
    const across = [-1, -0.9, 0, 0.9, 1], wide = max(s.tip, s.tail) / 2;
    m.skin(across.map(a => row(v => a * max(v - 0.0012, 0), t => t - (abs(a) === 1 ? 0.0018 : 0))), { ring: false, flip: true, uv: p => [0.5 + (0.5 * out * p[2]) / wide, (p[0] - back) / s.long] });
  }
  // The binding: a plate, a toe piece with two wings, a heel piece with its lever, the arms of the brake beside the ski.
  m.look(T.binding, { ...both, to: bone, share: () => 0 });
  const t = s.thick[0];
  m.share('binding' + i, () => {
    m.block([0.212, t + 0.008, 0], [0.13, 0.016, 0.062], { top: [0.9, 0.86] });
    m.block([-0.19, t + 0.008, 0], [0.19, 0.016, 0.058], { top: [0.95, 0.86] });
    m.block([0.232, t + 0.032, 0], [0.075, 0.034, 0.05], { top: [0.55, 0.72] });
    for (const k of [-1, 1]) m.block([0.186, t + 0.036, k * 0.034], [0.034, 0.022, 0.012], { top: [0.8, 0.8] });
    m.block([-0.183, t + 0.036, 0], [0.066, 0.05, 0.056], { top: [0.72, 0.8] });
    m.look(T.clamp);
    m.block([-0.142, t + 0.058, 0], [0.026, 0.02, 0.05], { top: [0.7, 0.9] });
    m.block([-0.232, t + 0.066, 0], [0.075, 0.009, 0.034], { turn: -0.42 });
  });
  if (fine > 20) {
    m.look(T.binding);
    for (const k of [-1, 1]) m.block([-0.172, t + 0.012, k * (s.waist / 2 + 0.006)], [0.13, 0.006, 0.006]);
    m.look(T.clamp);
    for (const k of [-1, 1]) m.block([-0.245, t + 0.012, k * (s.waist / 2 + 0.008)], [0.03, 0.012, 0.009]);
  }
}

// The shell of a boot, level by level from the sole up: [height, front, back, half width, how square]. In the space of the foot: the ankle is at (-0.052, 0.137).
const SHELL = [[0.052, 0.172, -0.13, 0.046, 0.62], [0.066, 0.174, -0.132, 0.0505, 0.66], [0.084, 0.168, -0.131, 0.0515, 0.7], [0.1, 0.15, -0.128, 0.05, 0.76], [0.116, 0.118, -0.125, 0.0475, 0.82], [0.134, 0.082, -0.122, 0.0455, 0.88], [0.156, 0.052, -0.119, 0.044, 0.94], [0.18, 0.038, -0.117, 0.043, 0.96]];
const SOLE = [[0.034, 0.17, -0.128, 0.034, 0.5], [0.053, 0.172, -0.13, 0.036, 0.5]];
// Its cuff, along the shin: [height over the ankle, front, back, half width].
const CUFF = [[-0.022, 0.062, -0.07, 0.049], [0.02, 0.071, -0.072, 0.051], [0.075, 0.075, -0.075, 0.053], [0.13, 0.075, -0.081, 0.057], [0.172, 0.072, -0.087, 0.059]];
const LINER = [[0.15, 0.068, -0.08, 0.053], [0.2, 0.074, -0.082, 0.055], [0.216, 0.068, -0.078, 0.05]];
export const CUFF_TOP = LINER.at(-1)[0]; // metres above the ankle, along the shin
const ringOf = (N, [y, front, back, half, square = 1]) => Array.from({ length: N }, (_, i) => {
  const a = (-2 * PI * i) / N, c = cos(a), q = sin(a), mid = (front + back) / 2, long = (front - back) / 2, e = c > 0 ? square : 0.86;
  return [mid + long * sign(c) * abs(c) ** e, y, half * sign(q) * abs(q) ** (0.55 + 0.45 * square)];
});
function boot(m, i, N) {
  const out = i ? 1 : -1, foot = FOOT + i, shin = SHIN + 2 * i, snowy = p => { const o = [0, 0]; lie(foot, p[0], p[1], p[2], o); return o; };
  const on = { slot: 4, mark: foot, bone: foot, to: foot, share: () => 0, woven: 0, shade: 1, turn: null, snow: snowy };
  // the toes point a little outward, as feet do
  m.look(T.shell, on);
  m.skin(SHELL.map(l => ringOf(N, l)));
  m.lid(ringOf(N, SHELL[0]), [0, -1, 0]);
  m.look(T.sole, { ...on, snow: null });
  m.share('sole' + i, () => {
    for (const [from, to] of [[0.172, 0.06], [-0.045, -0.13]]) { const mid = (from + to) / 2; m.block([mid, 0.0445, 0], [from - to, 0.019, 0.069]); }
  });
  m.lid(ringOf(N, SHELL.at(-1)), [0, 1, 0]);
  // two buckles over the instep: a strap that follows the shell, and the lever on the outer side
  const strap = (rows, tile, o, lift) => { m.look(tile, o); m.skin(rows.map(r => r.map(([x, y, z]) => { const l = hypot(x, z) || 1; return [x + (lift * x) / l, y + lift * 0.6, z + (lift * z) / l]; })), { ring: false }); };
  const level = (rows, y) => { const k = max(1, rows.findIndex(r => r[0] >= y)), a = rows[k - 1], b = rows[k], t = (y - a[0]) / (b[0] - a[0]); return a.map((v, j) => lerp(v, (b[j] ?? 1), t)); };
  if (N > 14) {
    for (const [x, y] of [[0.105, 0.105], [0.045, 0.14]]) {
      const rows = [-0.011, 0.011].map(d => Array.from({ length: 9 }, (_, k) => { // across the instep, from the outer to the inner side
        const a = lerp(1.12, -1.12, k / 8), Y = y + 0.021 * cos(a * 1.25) - 0.012, l = level(SHELL, min(0.178, Y - d * 0.45)), half = l[3] * (abs(sin(a)) ** 0.7) * sign(sin(a));
        return [x + d + 0.012 * cos(a), Y - d * 0.45 + 0.006, half];
      }));
      strap(out > 0 ? rows : rows.map(r => r.map(p => [p[0], p[1], -p[2]]).reverse()), T.strap, { ...on, snow: null }, 0.004);
      m.look(T.buckle, { ...on, snow: null });
      m.block([x + 0.002, y - 0.004, out * (level(SHELL, y - 0.004)[3] + 0.0055)], [0.022, 0.034, 0.007], { turn: 0.3 });
    }
  }
  // The cuff stands on the shin. He sees it with the shell, not with his legs.
  const up = { ...on, mark: foot, bone: shin, to: shin, snow: null };
  m.look(T.cuff, up);
  const cuff = CUFF.map(l => ringOf(N, l));
  m.skin(cuff);
  m.lid(cuff[0], [0, -1, 0]);
  m.look(T.liner, { ...up, slot: 4 });
  const liner = LINER.map(l => ringOf(N, l));
  m.skin(liner);
  m.lid(liner.at(-1), [0, 1, 0]);
  if (N > 14) {
    m.look(T.strap, up);
    m.skin([0.142, 0.185].map(y => ringOf(N, level([...CUFF, [0.2, 0.074, -0.086, 0.06]], y)).map(([x, h, z]) => [x * 1.05, h, z * 1.06])));
    m.look(T.buckle, up);
    for (const y of [0.045, 0.105]) { const l = level(CUFF, y); m.block([0.035, y, out * (l[3] + 0.004)], [0.05, 0.02, 0.008], { turn: -0.12 }); }
    // the joint the cuff turns in
    for (const k of [-1, 1]) m.block([0, 0.004, k * 0.0515], [0.022, 0.022, 0.006]);
  }
}

/** The pole hangs on a bone of its own: the fist is at 0, up to the top of the grip is +y. */
function pole(m, s, i, N) {
  const bone = POLE + i, hand = HAND + i, palm = i ? -1 : 1, on = { slot: 0, mark: hand, bone, to: bone, share: () => 0, shade: 1, woven: 0, snow: null, turn: null }, top = s.hold, tip = top - s.long, r = s.thick;
  m.look(T.grip, on);
  m.lathe([[-0.085, 0.0105], [-0.075, 0.0145], [-0.05, 0.0138], [-0.02, 0.0152], [0.012, 0.0138], [0.036, 0.0155], [top - 0.036, 0.0165], [top - 0.027, 0.019], [top - 0.012, 0.0195]], N, [0, 0], 1.12);
  m.look(T.clamp, on); // the head of the grip stands out over the thumb: it is what he sees of his poles all day
  m.lathe([[top - 0.012, 0.0192], [top - 0.004, 0.0165], [top, 0.0095]], N, [0, 0], 1.12);
  m.look(T.shaft, on);
  m.lathe([[tip + 0.05, 0.0045], [lerp(tip, 0, 0.35), r * 0.82], [lerp(tip, 0, 0.7), r], [-0.08, r]], N);
  m.look(T.steel, on);
  m.lathe([[tip, 0.0014], [tip + 0.012, 0.0032], [tip + 0.055, 0.0046]], max(6, N - 4));
  m.look(T.basket, on);
  m.lathe([[tip + 0.052, 0.012], [tip + 0.056, s.basket], [tip + 0.061, s.basket], [tip + 0.082, 0.009]], N + 4);
  if (N < 9) return;
  // The strap: a band round the wrist, and up from there to the top of the grip.
  m.look(T.strap, { ...on, slot: 4, bone: hand, to: hand, woven: 0.5 });
  const M = 14, band = [-0.034, -0.013].map(y => Array.from({ length: M }, (_, k) => { const a = (-2 * PI * k) / M; return [0.052 * cos(a) + 0.002, y - 0.012 * cos(a), 0.0475 * sin(a) + palm * 0.002]; }));
  m.skin(band);
  const from = [0.05, -0.036, palm * 0.012], to = [0.068, -0.088, palm * 0.02];
  for (const k of [1, -1]) m.skin([-1, 1].map(e => Array.from({ length: 5 }, (_, j) => { const t = j / 4; return [lerp(from[0], to[0], t) + 0.008 * sin(PI * t), lerp(from[1], to[1], t), lerp(from[2], to[2], t) + e * 0.009]; })), { ring: false, flip: k > 0 });
}

/**
 * Everything he wears on skis. first: the number of its first corner in the shape it joins.
 * near, far: the lists of triangles for each distance, `gear` (skis and poles) and `boots`.
 */
export function build(o, first) {
  const s = modelOf(o), p = POLES[o?.poles] ?? POLES.own, m = new Parts(first), list = make => { const at = m.faces.length; make(); return m.faces.slice(at); };
  const both = make => () => { make(0); make(1); };
  const near = { gear: list(both(i => { ski(m, s, i, 30); pole(m, p, i, 12); })), boots: list(both(i => boot(m, i, 22))) };
  const far = { gear: list(both(i => { ski(m, s, i, 12); pole(m, p, i, 6); })), boots: list(both(i => boot(m, i, 12))) };
  return { first, corners: m.at, near, far };
}
const NONE = [0, 0];
lie(FOOT, 0, 0.17, 0, NONE);
/** A place in the picture of the snow on him where never any lies. */
export const BARE = [22, NONE[1]];

/** The top of a ski: dark, with bands in the colours of the outfit that run out long towards tip and tail, as skis are painted. */
export function topsheet({ top = '#17191c', band = '#bd4819', line = '#d9d4c6', quiet = '#2c3f45' } = {}) {
  const w = 256, h = 2048, c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = top;
  g.fillRect(0, 0, w, h);
  const slab = (color, y0, y1, slant, x0 = 0, x1 = w) => { g.fillStyle = color; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0 - slant); g.lineTo(x1, y1 - slant); g.lineTo(x0, y1); g.fill(); };
  // v runs from the tail (0) to the tip
  slab(quiet, h * 0.6, h * 0.8, 150);
  slab(band, h * 0.74, h * 1.1, 150);
  slab(line, h * 0.725, h * 0.74, 150);
  slab(top, h * 0.9, h * 0.912, 150);
  slab(quiet, h * 0.14, h * 0.3, 150);
  slab(band, -h * 0.05, h * 0.2, 150);
  slab(line, h * 0.2, h * 0.209, 150);
  // fine marks beside the binding, and thin scratches: a ski that is used
  g.fillStyle = line;
  for (let k = 0; k < 5; k++) g.fillRect(w * 0.3, h * 0.43 + k * 14, w * (0.4 - 0.05 * k), 3);
  let r = 77;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0), r / 2 ** 32);
  g.lineWidth = 1;
  for (let k = 0; k < 130; k++) {
    g.strokeStyle = `rgba(210,214,218,${0.06 + 0.16 * rnd()})`;
    const x = rnd() * w, y = rnd() * h, l = 20 + 120 * rnd(), a = (rnd() - 0.5) * 0.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * sin(a), y + l * cos(a)); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}
