// The clothes as real cloth: a coarse net for each trouser leg, each sleeve, the jacket and its hood, simulated in the world on a fixed clock.
// The fine shell of the model hangs on these nets: each of its corners moves by what the net has moved away from the bare skinned shape there.
// Nothing here is random and nothing asks for the time of day, so the same ride gives the same cloth.
import { cut, garment, fabricOf } from './wardrobe.js';

const { sin, cos, sqrt, abs, min, max, exp, PI, sign, floor, hypot } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
const smoother = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * x * (x * (6 * x - 15) + 10));
/** A quick sine of x turns. */
const wave = x => ((x -= floor(x)), x < 0.5 ? 16 * x * (0.5 - x) : 16 * (x - 0.5) * (x - 1));
const table = (rows, y, k) => {
  for (let i = 1; i < rows.length; i++)
    if (y <= rows[i][0] || i === rows.length - 1) {
      const t = clamp((y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]), 0, 1);
      return rows[i - 1][k] + (rows[i][k] - rows[i - 1][k]) * t;
    }
};
export const HEM = 16, HOOD = 17, BELLY = 28;

/** The jacket was modelled on one stiff trunk. Hem, chest and belly share each corner by its height above the hips. */
export function trunk(y, chest = smooth(y, -0.075, 0.145)) {
  const up = smoother(y, 0.13, 0.4), low = 1 - smooth(y, -0.05, 0.17), hem = max(1 - chest, low * 0.9);
  return [HEM, 14, BELLY, hem, (1 - hem) * up, (1 - hem) * (1 - up)];
}

// The cut of each piece: [height, half width along the toes, half width along the board, middle] as in tools/rider/model.py, on the bones it hangs on.
const LEG = [[0.045, 0.087, 0.078, 0], [0.069, 0.093, 0.084, 0], [0.107, 0.091, 0.083, 0], [0.165, 0.082, 0.076, -0.003], [0.233, 0.078, 0.073, -0.008], [0.277, 0.078, 0.071, -0.006], [0.344, 0.071, 0.067, 0.002], [0.388, 0.077, 0.07, 0.008], [0.422, 0.085, 0.072, 0.012], [0.46, 0.081, 0.072, 0.008], [0.511, 0.079, 0.074, 0.002], [0.61, 0.091, 0.084, 0], [0.699, 0.098, 0.091, 0], [0.755, 0.091, 0.081, 0], [0.81, 0.071, 0.065, 0], [0.86, 0.05, 0.041, 0]];
const SLEEVE = [[0, 0.048, 0.046, 0], [0.038, 0.059, 0.053, 0], [0.085, 0.065, 0.056, 0], [0.16, 0.072, 0.061, 0], [0.267, 0.088, 0.072, -0.009], [0.36, 0.079, 0.066, 0], [0.423, 0.082, 0.065, 0], [0.485, 0.086, 0.068, -0.004], [0.522, 0.084, 0.064, -0.008], [0.55, 0.074, 0.056, -0.011], [0.59, 0.015, 0.014, -0.011]];
const COAT = [[-0.103, 0.143, 0.196, -0.005], [-0.08, 0.161, 0.213, -0.009], [-0.033, 0.169, 0.219, -0.013], [0.06, 0.162, 0.209, -0.008], [0.17, 0.147, 0.19, -0.003], [0.244, 0.145, 0.199, -0.008], [0.315, 0.141, 0.231, -0.014], [0.366, 0.131, 0.252, -0.017], [0.395, 0.123, 0.249, -0.019], [0.422, 0.114, 0.238, -0.018], [0.451, 0.105, 0.219, -0.014], [0.474, 0.096, 0.189, -0.011], [0.494, 0.09, 0.15, -0.005], [0.53, 0.07, 0.112, 0]];
// The hood turns under just below the shoulder blades and opens around the neck.
const BAG = [[0.322, 0.031, 0.065, -0.158], [0.37, 0.067, 0.135, -0.168], [0.4, 0.069, 0.142, -0.164], [0.45, 0.071, 0.148, -0.146], [0.5, 0.086, 0.141, -0.12], [0.55, 0.083, 0.128, -0.096]];
const between = (a, b, y0, y1) => y => { const t = smooth(y, y0, y1); return [a, b, 0, 1 - t, t, 0]; };
/** Trousers for skis close round the hard boot: how far from the middle of the leg they may hang there, by the height over the ankle, metres. Wide as over a snowboard boot they stood out like bells over a shaft half as thick. */
const OVER = [[0.045, 0.092], [0.18, 0.096], [0.25, 0.103], [0.32, 0.114], [0.42, 0.14], [0.52, 0.2]];
const STACK = 0.3; // and of the cloth that lies in folds on a soft boot, this much
const over = y => { let i = 1; while (i < OVER.length - 1 && OVER[i][0] < y) i++; const [a, b] = [OVER[i - 1], OVER[i]]; return a[1] + (b[1] - a[1]) * clamp((y - a[0]) / (b[0] - a[0]), 0, 1); };
/** U nodes around, R rows from the open end up. wide, long: cloth to spare. hold: how much it keeps to the shape it was sewn in. free: how far it can leave the body. press: how firmly the wind lays it on the side it blows on. */
export const PIECES = [
  ...[3, 5].map((b, i) => ({
    name: 'leg' + i, U: 12, R: 13, y0: 0.045, y1: 0.86, cut: LEG, bone: b, share: between(b, b + 1, 0.31, 0.53), own: 4, wide: 1.08, long: 1.1,
    press: 1.4, hold: y => 0.014 + 0.065 * (1 - smooth(y, 0.045, 0.13)) + 0.986 * smooth(y, 0.7, 0.8),
    // Keep the taper on the calf, with room for the cloth to gather behind a flexed knee.
    free: y => 0.041 + 0.018 * smooth(y, 0.06, 0.2) - 0.031 * smooth(y, 0.28, 0.55) + 0.065 * exp(-(((y - 0.41) / 0.095) ** 2)), soft: 0.1,
    tubes: [[b, -0.04, 0.1, 0.09, 0.084, 0.084, 0.08, 0], [b, 0.08, 0.42, 0.058, 0.056, 0.063, 0.06, 0], [b + 1, 0.4, 0.86, 0.064, 0.062, 0.088, 0.084, 0], [29 + i, 0.1, 0.3, 0.108, 0.086, 0.104, 0.074, -0.048]], // the last: the back of the binding and the tongue of the boot
  })),
  ...[7, 9].map((b, i) => ({
    name: 'arm' + i, U: 10, R: 11, y0: 0, y1: 0.64, cut: SLEEVE, bone: b, share: between(b, b + 1, 0.14, 0.4), own: 2, other: 8, from: 14, side: i ? 1 : -1, wide: 1.05, long: 1.03,
    hold: y => 0.005 + 0.3 * (1 - smooth(y, 0, 0.09)) + 0.995 * smooth(y, 0.445, 0.55), free: y => 0.03 + 0.03 * smooth(y, 0.03, 0.15), soft: 0.1,
    tubes: [[b, -0.02, 0.27, 0.043, 0.041, 0.049, 0.046, 0], [b + 1, 0.27, 0.57, 0.05, 0.047, 0.062, 0.058, 0], [14, 0.2, 0.4, 0.13, 0.17, 0.12, 0.16, 0], [BELLY, 0, 0.25, 0.13, 0.17, 0.13, 0.17, 0]],
  })),
  {
    name: 'coat', U: 24, R: 12, y0: -0.103, y1: 0.53, cut: COAT, bone: 14, share: y => trunk(y), own: 5, other: 5, from: HEM, bell: 1, wide: 1.05, long: 1.07,
    hold: y => 0.0035 + 0.01 * smooth(y, 0.05, 0.25) + 0.99 * smooth(y, 0.33, 0.46), free: y => 0.2 - 0.08 * smooth(y, -0.1, 0.05) - 0.06 * smooth(y, 0.05, 0.3), soft: 0.16,
    tubes: [[13, -0.24, -0.1, 0.05, 0.09, 0.116, 0.172, -0.004], [13, -0.1, 0.02, 0.116, 0.172, 0.124, 0.182, -0.006], [13, 0.02, 0.12, 0.124, 0.182, 0.112, 0.163, -0.006], [BELLY, 0.04, 0.27, 0.112, 0.16, 0.115, 0.165, 0], [14, 0.22, 0.46, 0.118, 0.172, 0.11, 0.19, 0], [4, 0.44, 0.84, 0.1, 0.098, 0.108, 0.104, 0], [6, 0.44, 0.84, 0.1, 0.098, 0.108, 0.104, 0]],
  },
  {
    // sewn on round the neck, loose behind it; its columns meet in front, where nobody sees them
    name: 'hood', U: 10, R: 6, y0: 0.322, y1: 0.55, cut: BAG, bone: HOOD, share: () => [14, 14, 14, 1, 0, 0], own: 2, front: -1, wide: 1.04, long: 1.05,
    hold: (y, x) => 0.012 + 0.988 * smooth(x, -0.15, -0.085), free: y => 0.075 - 0.02 * smooth(y, 0.45, 0.55), soft: 0.35,
    tubes: [[14, 0.2, 0.5, 0.15, 0.19, 0.118, 0.19, 0], [15, -0.18, 0.1, 0.12, 0.11, 0.15, 0.127, -0.01]],
  },
];
/** The numbers here were found with steps of 1/120 s. In a step twice as long the same number holds four times weaker; springs that work on each other several times a step lose only half. */
const longer = (k, more) => (k > 0.99 ? 1 : min(0.98, 1 - (1 - k) ** more));
/** How far it is round a piece at this height, metres. */
export const girth = (p, y) => 2 * PI * sqrt((table(p.cut, y, 1) ** 2 + table(p.cut, y, 2) ** 2) / 2);
const POWER = 1.15; // the cross sections are a little square

for (const p of PIECES) p.span = p.tubes.map(t => { const row = y => ((y - p.y0) / (p.y1 - p.y0)) * (p.R - 1); return [max(0, floor(row(t[1] - 0.09))), min(p.R, Math.ceil(row(t[2] + 0.09)) + 1)]; });
const BONES = 31, ROUNDS = 4, LEAP = 0.1;
// The clock ticks 120 times a second and each tick moves half of what he wears: every piece 60 times a second, and every picture costs the same.
const TICK = 1 / 120, STEP = 2 * TICK, TEAMS = [[0, 1, 2], [3, 4, 5]];
/** The picture that carries the nets to the shell: one block of rows for each piece, with a rim so that a smooth curve can be read through it. */
export const SHEET = { width: 27, height: PIECES.reduce((n, p) => n + p.R + 2, 0) };
let row = 0;
for (const p of PIECES) (p.row = row), (row += p.R + 2);
/** How often the drawn folds repeat around each piece. */
const TILES = [1, 1, 1, 1, 2, 1];
const pieceOf = { 3: 0, 5: 1, 7: 2, 9: 3, 14: 4, 16: 4, 17: 5 };
/** Where a corner of the shell hangs on the nets: column, row, and how wide one column is there. */
export function place(bone, x, y, z, out) {
  const p = PIECES[pieceOf[bone]], s = p.front ?? 1, a = Math.atan2(z * s, (x - table(p.cut, y, 3)) * s);
  out[0] = 1.5 + ((a + PI) / (2 * PI)) * p.U;
  out[1] = p.row + 1.5 + clamp((y - p.y0) / (p.y1 - p.y0), 0, 1) * (p.R - 1);
  out[2] = (2 * PI * hypot(x - table(p.cut, y, 3), z)) / p.U;
  out[3] = TILES[pieceOf[bone]] / p.U; // columns to folds
  out[4] = x - table(p.cut, y, 3);
  return out;
}

/** Around the back the last column meets the first: a triangle there needs all its corners on one side. at: first number of the place, size: numbers a corner. */
export function closeSeams(index, data, size, at) {
  let left = 0;
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]].map(k => size * k + at);
    if (abs(data[t[0] + 2]) < 0.001) continue;
    const U = PIECES.find(p => data[t[0] + 1] <= p.row + p.R + 1).U, c = t.map(k => data[k] - 1.5);
    if (max(...c) - min(...c) < U / 2) continue;
    const low = c.filter(v => v > 0.02 && v < U / 2).length, high = c.filter(v => v > U / 2 && v < U - 0.02).length;
    if (low && high) left++;
    c.forEach((v, k) => {
      if (low < high && v < U / 2) data[t[k]] = v + U + 1.5;
      if (low >= high && v > U / 2) data[t[k]] = v - U + 1.5;
    });
  }
  return left;
}

const COUNT = PIECES.reduce((n, p) => n + p.U * p.R, 0), PIECE = Uint8Array.from(PIECES.flatMap((p, g) => Array(p.U * p.R).fill(g))); // which piece each node belongs to

export class Cloth {
  /** Numbers for the shell: how far each node is off the skinned shape (x y z, seen from the figure), and how much it is squeezed. */
  sheet = new Float32Array(SHEET.width * SHEET.height * 4);
  /** Along, around and askew: how much shorter than its cloth each place is, 0..1. */
  strain = new Float32Array(SHEET.width * SHEET.height * 4);
  count = COUNT;
  pieces = PIECES;
  x = new Float64Array(COUNT * 3); // where the nodes are, world
  old = new Float64Array(COUNT * 3);
  seen = new Float64Array(COUNT * 3); // where they are at the moment of the picture
  drawn = new Float32Array(COUNT * 3); // how far off the skinned shape the picture shows them, along the axes of the world
  goal = new Float64Array(COUNT * 3); // where the bare skinned shape has them
  was = new Float64Array(COUNT * 3);
  touch = new Float32Array(COUNT); // 0..1 rubbing on body or snow
  #off = new Float32Array(COUNT * 3);
  #offWas = new Float32Array(COUNT * 3);
  normals = new Float64Array(COUNT * 3); // outward, world
  #from = new Float64Array(BONES * 7);
  #to = new Float64Array(BONES * 7);
  #m = new Float64Array(BONES * 12);
  #left = 0;
  #turn = 0; // the team that moves next
  #time = 0;
  #flat = new Float64Array(PIECES.length * 4); // snow under each piece: height and slope at its middle
  #low = new Uint8Array(PIECES.length);
  fresh = true;
  light = new Float64Array(PIECES.length).fill(1); // how easily the wind moves each piece
  steps = 0;

  constructor(o = 'own') {
    this.wear(o);
  }
  /** What the trousers hang over: soft boots in their bindings, or ski boots, round which their legs are drawn in (`OVER`). */
  boots(hard) {
    // The strap and the liner reach 0.216 m over the ankle. Allow a fold
    // of cloth over them as well, or they poke through the back of the leg.
    for (let i = 0; i < 2; i++) this.tubes[i][3] = hard ? [29 + i, 0.1, 0.38, 0.091, 0.071, 0.106, 0.078, -0.006] : PIECES[i].tubes[3];
    if (this.hard !== hard) Object.assign(this, this.cuts[+hard], { hard, fresh: true });
  }
  /** Cut the nets for an outfit of the wardrobe: its name, or the outfit itself. */
  wear(o) {
    if (this.worn === o) return;
    this.worn = o;
    this.fresh = true;
    const at = new Float64Array(COUNT * 3), who = new Uint8Array(COUNT * 3), share = new Float64Array(COUNT * 3), A = [], B = [], L = [], S = [], C = [];
    this.hold = new Float64Array(COUNT);
    this.free = new Float64Array(COUNT);
    const tall = new Float64Array(COUNT), broad = new Float64Array(COUNT), slim = new Float64Array(COUNT).fill(1), high = new Float64Array(COUNT), H = []; // the last three: the same cloth cut for skis
    let base = 0;
    // The jacket hangs over the trousers: what they are wider and lower than the everyday ones, it keeps off thighs and seat.
    const room = (bone, y) => { const [d, e] = [o, 'own'].map(o => { const d = [0.1, y, 0.1, 0, 0, 0, 0, 0, 0, bone, 0, 0]; cut(o, d); return d; }); return [max(0, d[0] - e[0]), max(0, d[2] - e[2]), max(0, e[1] - d[1])]; };
    this.tubes = PIECES.map(p => p.tubes.map(t => {
      if (p.name !== 'coat' || (t[0] !== 4 && t[0] !== 6 && t[0] !== 13)) return t;
      const seat = t[0] === 13, low = room(seat ? 13 : t[0] - 1, seat ? t[1] : 0.55), high = room(seat ? 13 : t[0] - 1, t[2]);
      return [t[0], t[1] - low[2], t[2] - high[2], t[3] + low[0], t[4] + low[1], t[5] + high[0], t[6] + high[1], t[7]];
    }));
    for (const [g, p] of PIECES.entries()) {
      const part = g < 2 ? 'trousers' : 'jacket', { loose = 1, spare = 0, stack = 0 } = garment(o, part).cut, long = (r, more = 1) => p.long + spare + (g < 2 ? more * stack * (1 - smooth(r, 1, 4)) : 0), { stiff, weight } = fabricOf(o, part), firm = r => (r < 2 ? max(1, 2 * stiff, g < 2 ? 1.6 : 0) : stiff); // its open end is sewn double
      this.light[g] = 1 / weight;
      p.base = base;
      const dy = (p.y1 - p.y0) / (p.R - 1);
      for (let r = 0; r < p.R; r++)
        for (let c = 0; c < p.U; c++) {
          const i = base + r * p.U + c, y = p.y0 + r * dy, a = -PI + (2 * PI * c) / p.U;
          const rx = table(p.cut, y, 1), rz = table(p.cut, y, 2), k = ((abs(cos(a)) / rx) ** (2 * POWER) + (abs(sin(a)) / rz) ** (2 * POWER)) ** (-1 / (2 * POWER));
          const s1 = p.front ?? 1, d = [s1 * k * cos(a) + table(p.cut, y, 3), y, s1 * k * sin(a), 0, 0, 0, 0, 0, 0, p.bone, 0, 0];
          cut(o, d);
          at.set([d[0], d[1], d[2]], 3 * i);
          const s = p.share(y);
          who.set(s.slice(0, 3), 3 * i);
          share.set(s.slice(3), 3 * i);
          const keeps = p.hold(y, s1 * k * cos(a) + table(p.cut, y, 3));
          this.hold[i] = longer(keeps < 0.05 ? keeps * min(1, firm(r)) : min(1, keeps), 4); // limp cloth falls onto him, it does not stand round him
          this.free[i] = p.free(y) * loose;
        }
      if (g < 2) for (let r = 0; r < p.R; r++) {
        let wide = 0;
        for (let c = 0; c < p.U; c++) wide += hypot(at[3 * (base + r * p.U + c)], at[3 * (base + r * p.U + c) + 2]) / p.U;
        slim.fill(min(1, over(p.y0 + r * dy) / wide), base + r * p.U, base + (r + 1) * p.U);
      }
      const apart = (i, j) => hypot(at[3 * i] * slim[i] - at[3 * j] * slim[j], at[3 * i + 1] - at[3 * j + 1], at[3 * i + 2] * slim[i] - at[3 * j + 2] * slim[j]);
      const link = (r, c, r2, c2, slack, stretch, squeeze, onSkis = slack) => {
        if (r2 >= p.R) return;
        const i = base + r * p.U + (c % p.U), j = base + r2 * p.U + ((c2 + p.U) % p.U);
        if (this.hold[i] > 0.99 && this.hold[j] > 0.99) return;
        A.push(3 * i), B.push(3 * j), S.push(stretch), C.push(longer(squeeze, 2));
        L.push(hypot(at[3 * i] - at[3 * j], at[3 * i + 1] - at[3 * j + 1], at[3 * i + 2] - at[3 * j + 2]) * slack);
        H.push(g < 2 ? apart(i, j) * onSkis : L.at(-1));
      };
      for (let r = 0; r < p.R; r++)
        for (let c = 0; c < p.U; c++) {
          const s = firm(r), crisp = min(0.8, p.soft * s), wide = 1 + (p.wide - 1) * (p.bell ? 1 + p.bell * (1 - smooth(r, 0, 4)) : smooth(r, 0, 2));
          link(r, c, r, c + 1, wide, 0.9, crisp);
          link(r, c, r + 1, c, long(r), 0.9, crisp, long(r, STACK));
          link(r, c, r + 1, c + 1, (wide + long(r)) / 2, 0.35, crisp / 3, (wide + long(r, STACK)) / 2);
          link(r, c, r + 1, c - 1, (wide + long(r)) / 2, 0.35, crisp / 3, (wide + long(r, STACK)) / 2);
          link(r, c, r + 2, c, 0.8, 0, min(0.6, 0.22 * s)); // stiff enough not to fold sharply between two rows
          link(r, c, r, c + 2, 0.72, 0, min(0.5, 0.18 * s));
        }
      for (let r = 0; r < p.R; r++)
        for (let c = 0; c < p.U; c++) {
          const i = base + r * p.U + c, u = r < p.R - 1 ? i + p.U : i, d = r ? i - p.U : i, l = base + r * p.U + ((c + p.U - 1) % p.U), j = base + r * p.U + ((c + 1) % p.U);
          tall[i] = 1 / (len(3 * u, 3 * d, at) * long(r));
          high[i] = 1 / (len(3 * u, 3 * d, at) * long(r, STACK));
          broad[i] = 1 / ((len(3 * i, 3 * l, at) + len(3 * i, 3 * j, at)) * p.wide);
        }
      base += p.U * p.R;
    }
    // Neighbours in the list never share a node: the processor can then work on several at once. First the cloth itself, then its slant, then its stiffness.
    const team = A.map(i => TEAMS.findIndex(t => t.includes(PIECE[i / 3])));
    const kind = S.map(v => (v > 0.5 ? 0 : v > 0 ? 1 : 2)), colour = A.map((i, e) => {
      const p = PIECES.findLast(p => 3 * p.base <= i), n = i / 3 - p.base, r = floor(n / p.U), c = n % p.U, gap = (B[e] - i) / 3;
      const across = gap < p.U - 2 || gap < 0;
      return 4 * kind[e] + (across ? (kind[e] === 2 ? (c >> 1) & 1 : c & 1) : 2 + (kind[e] === 2 ? (r >> 1) & 1 : r & 1));
    });
    const order = A.map((_, e) => e).sort((x, y) => team[x] - team[y] || colour[x] - colour[y] || x - y);
    for (const list of [A, B, L, S, C, H]) list.splice(0, list.length, ...order.map(e => list[e]));
    this.runs = TEAMS.map((_, t) => {
      const of = k => kind.filter((v, e) => team[e] === t && v <= k).length, first = team.filter(v => v < t).length;
      return [first, first + of(0), first + of(1), first + of(2)]; // where its links begin, and where cloth, slant and stiffness end
    });
    const { hold, free } = this;
    this.cuts = [{ rest: Float64Array.from(L), tall, broad, hold, free }, { rest: Float64Array.from(H), tall: high, broad: broad.map((v, i) => v / slim[i]), hold: hold.map((v, i) => (slim[i] < 1 ? 0.3 * v : v)), free: free.map((v, i) => v + 0.15 * (1 - slim[i])) }];
    // Only a board has a highback to slip over. Leave room for the cloth to
    // slide off it while getting up from a fall. The ski boot holds it close.
    for (let g = 0; g < 2; g++) {
      const { base, R, U, y0, y1 } = PIECES[g];
      for (let r = 0; r < R; r++) {
        const y = y0 + (y1 - y0) * r / (R - 1), ease = 0.05 * exp(-(((y - 0.135) / 0.09) ** 2));
        for (let i = base + r * U; i < base + (r + 1) * U; i++) free[i] += ease;
      }
    }
    this.hard ??= false;
    const Index = at.length <= 65536 ? Uint16Array : Uint32Array; // links address the first of three coordinates
    Object.assign(this, this.cuts[+this.hard], { at, who, share, a: Index.from(A), b: Index.from(B), pull: Float64Array.from(S), push: Float64Array.from(C) });
    // Two pinned ends were excluded in link(). Every remaining pair shares
    // the correction equally, or one end takes all of it. One weight suffices.
    this.wa = Float32Array.from(A, (i, e) => (this.hold[i / 3] > 0.99 ? 0 : this.hold[B[e] / 3] > 0.99 ? 1 : 0.5));
  }

  #bones(k) {
    const f = this.#from, t = this.#to, m = this.#m;
    for (const b of USED) {
      const i = 7 * b, o = 12 * b, s = f[i + 3] * t[i + 3] + f[i + 4] * t[i + 4] + f[i + 5] * t[i + 5] + f[i + 6] * t[i + 6] < 0 ? -k : k, j = 1 - k;
      let x = f[i + 3] * j + t[i + 3] * s, y = f[i + 4] * j + t[i + 4] * s, z = f[i + 5] * j + t[i + 5] * s, w = f[i + 6] * j + t[i + 6] * s;
      const l = 1 / (sqrt(x * x + y * y + z * z + w * w) || 1);
      (x *= l), (y *= l), (z *= l), (w *= l);
      m[o] = 1 - 2 * (y * y + z * z);
      m[o + 1] = 2 * (x * y + z * w);
      m[o + 2] = 2 * (x * z - y * w);
      m[o + 3] = 2 * (x * y - z * w);
      m[o + 4] = 1 - 2 * (x * x + z * z);
      m[o + 5] = 2 * (y * z + x * w);
      m[o + 6] = 2 * (x * z + y * w);
      m[o + 7] = 2 * (y * z - x * w);
      m[o + 8] = 1 - 2 * (x * x + y * y);
      m[o + 9] = f[i] * j + t[i] * k;
      m[o + 10] = f[i + 1] * j + t[i + 1] * k;
      m[o + 11] = f[i + 2] * j + t[i + 2] * k;
    }
  }
  /** The bare skinned shape at this moment. */
  #shape(out, team) {
    const { at, who, share } = this, m = this.#m, scale = this.scale;
    for (const g of team) for (let i = 3 * PIECES[g].base, end = i + 3 * PIECES[g].U * PIECES[g].R; i < end; i += 3) {
      let X = 0, Y = 0, Z = 0;
      const x = at[i], z = at[i + 2];
      for (let k = i; k < i + 3; k++) {
        const w = share[k];
        if (!w) continue;
        const o = 12 * who[k], y = at[i + 1] * scale[who[k]];
        X += w * (m[o] * x + m[o + 3] * y + m[o + 6] * z + m[o + 9]);
        Y += w * (m[o + 1] * x + m[o + 4] * y + m[o + 7] * z + m[o + 10]);
        Z += w * (m[o + 2] * x + m[o + 5] * y + m[o + 8] * z + m[o + 11]);
      }
      (out[i] = X), (out[i + 1] = Y), (out[i + 2] = Z);
    }
  }
  scale = new Float64Array(BONES).fill(1);
  phase = new Float64Array(PIECES.length);

  most = 9; // steps in one picture
  /** b: the bones seen from the figure, p and q: the figure in the world. ground: what lies under him, or null. air: how the air itself moves. */
  update(b, p, q, dt, ground = null, air = null) {
    const { x: qx, y: qy, z: qz, w: qw } = q, t = this.#to, f = this.#from;
    const jump = this.fresh || !(dt > 0) || dt > 0.25;
    f.set(t);
    for (const k of USED) {
      const o = 7 * k, { x, y, z } = b[k].position, r = b[k].quaternion;
      const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
      t[o] = x + qw * tx + qy * tz - qz * ty + p.x;
      t[o + 1] = y + qw * ty + qz * tx - qx * tz + p.y;
      t[o + 2] = z + qw * tz + qx * ty - qy * tx + p.z;
      t[o + 3] = qw * r.x + qx * r.w + qy * r.z - qz * r.y;
      t[o + 4] = qw * r.y - qx * r.z + qy * r.w + qz * r.x;
      t[o + 5] = qw * r.z + qx * r.y - qy * r.x + qz * r.w;
      t[o + 6] = qw * r.w - qx * r.x - qy * r.y - qz * r.z;
      this.scale[k] = b[k].scale?.y ?? 1;
    }
    if (jump || hypot(t[91] - f[91], t[92] - f[92], t[93] - f[93]) > 1 + 60 * dt) {
      if (dt > 0 || this.fresh) this.#settle(ground, air);
      return this.#write(1, q, true);
    }
    this.#left += dt;
    let n = floor(this.#left / TICK + 1e-6);
    if (n > this.most) (n = this.most), (this.#left = n * TICK); // a very slow frame: the cloth misses a little time, never its body
    const first = 1 - this.#left / dt;
    this.#snow(ground);
    for (let i = 1; i <= n; i++) this.#step(clamp(first + (i * TICK) / dt, 0, 1), this.#turn ^= 1, air);
    this.#left = max(0, this.#left - n * TICK);
    this.#write(this.#left / STEP, q);
  }
  /** Behind the loading screen: the processor learns these sums before the first picture that needs them. */
  rehearse() {
    const c = new Cloth(); // thrown away: what he wears is not touched
    for (let i = 0; i < 6; i++) c.#settle(null, null);
  }
  /** Somewhere new: put the cloth on the body and let it hang for a moment, unseen. */
  #settle(ground, air) {
    this.#from.set(this.#to);
    this.#bones(1);
    TEAMS.forEach(t => this.#shape(this.goal, t));
    this.was.set(this.goal);
    this.x.set(this.goal);
    this.old.set(this.goal);
    this.touch.fill(0);
    this.#off.fill(0);
    this.phase.fill(0);
    this.#left = this.#time = 0;
    this.fresh = false;
    this.#snow(ground);
    for (let i = 0; i < 48; i++) this.#step(1, i & 1, air);
    this.#turn = 1;
    this.#offWas.set(this.#off);
  }
  /** The snow under each piece as a tilted plane, asked for only when it is near. */
  #snow(ground) {
    PIECES.forEach((p, k) => {
      const g = this.goal, mid = 3 * (p.base + floor(p.R / 2) * p.U), x = g[mid], z = g[mid + 2], F = this.#flat, o = 4 * k;
      this.#low[k] = 0;
      if (!ground?.height) return;
      const h = ground.height(x, z);
      if (g[mid + 1] - h > 0.75 && k > 1) return;
      this.#low[k] = 1;
      F[o] = h;
      F[o + 1] = (ground.height(x + 0.25, z) - h) * 4;
      F[o + 2] = (ground.height(x, z + 0.25) - h) * 4;
      F[o + 3] = 0.02 + 0.06 * (1 - (ground.surface?.(x, z, 0) ?? 1)); // it gives way a little
    });
  }

  #step(k, turn, air) {
    const { x, old, goal, was, touch, hold, free, a, b, rest, pull, push, wa } = this, N = this.normals, off = this.#off, h = STEP, team = TEAMS[turn], [first, main, slant, end] = this.runs[turn];
    this.steps++;
    this.#time += TICK;
    for (const g of team) {
      const from = 3 * PIECES[g].base, to = from + 3 * PIECES[g].U * PIECES[g].R;
      for (let e = from; e < to; e++) (was[e] = goal[e]), (this.#offWas[e] = off[e]);
    }
    this.#bones(k);
    this.#shape(goal, team);
    const time = this.#time, wx = air?.x ?? 0, wy = air?.y ?? 0, wz = air?.z ?? 0, m = this.#m;
    for (const g of team) {
      const p = PIECES[g], U = p.U, R = p.R, base = p.base, M = mid(p), up = 12 * p.bone, ux = m[up + 3], uy = m[up + 4], uz = m[up + 5];
      const sx = (goal[M] - was[M]) / h, sy = (goal[M + 1] - was[M + 1]) / h, sz = (goal[M + 2] - was[M + 2]) / h;
      // The beat of the flapping follows the speed of the whole piece, as one phase that never jumps.
      const beat = (this.phase[g] += min(9.5, 1.5 + 0.42 * sqrt((wx - sx) ** 2 + (wy - sy) ** 2 + (wz - sz) ** 2)) * h);
      const gust = 0.75 + 0.35 * sin(time * 2.3 + g * 2.1) * sin(time * 0.9 + g) + 0.25 * sin(time * 5.1 + g * 1.7);
      for (let r = 0; r < R; r++) {
        const up1 = r < R - 1 ? U : 0, dn1 = r ? U : 0;
        for (let c = 0; c < U; c++) {
          const n = base + r * U + c, i = 3 * n;
          if (hold[n] > 0.99) {
            for (let e = i; e < i + 3; e++) (old[e] = x[e]), (x[e] = goal[e]);
            continue;
          }
          const j = 3 * (base + r * U + ((c + 1) % U)), l = 3 * (base + r * U + ((c + U - 1) % U)), o = i + 3 * up1, d = i - 3 * dn1;
          const ax = x[j] - x[l], ay = x[j + 1] - x[l + 1], az = x[j + 2] - x[l + 2], bx = x[o] - x[d], by = x[o + 1] - x[d + 1], bz = x[o + 2] - x[d + 2];
          let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
          const s = 1 / (sqrt(nx * nx + ny * ny + nz * nz) || 1);
          (N[i] = nx *= s), (N[i + 1] = ny *= s), (N[i + 2] = nz *= s);
          let vx = (x[i] - old[i]) / h, vy = (x[i + 1] - old[i + 1]) / h, vz = (x[i + 2] - old[i + 2]) / h;
          // The cloth goes along with what it lies on, and a little with the body anyway: air between them, lining, its own stiffness.
          const gx = (goal[i] - was[i]) / h, gy = (goal[i + 1] - was[i + 1]) / h, gz = (goal[i + 2] - was[i + 2]) / h, along = min(0.5, (5 + 22 * touch[n]) * h);
          vx += (gx - vx) * along;
          vy += (gy - vy) * along - 9.81 * h;
          vz += (gz - vz) * along;
          // Wind of the ride: pressed on where it blows, sucked off at the sides and behind, and flapping there.
          const rx = wx - vx, ry = wy - vy, rz = wz - vz, V2 = rx * rx + ry * ry + rz * rz;
          if (V2 > 1) {
            const V = sqrt(V2), dx = rx / V, dy = ry / V, dz = rz / V, face = nx * dx + ny * dy + nz * dz, q = (this.light[g] * 0.34 * V2) / (1 + V2 / 500);
            const lee = smooth(face, -0.45, 0.35), into = max(0, dx * ux + dy * uy + dz * uz); // air that blows in at the open end fills it
            const cp = face < 0 ? -0.55 + 1.55 * face * face : -0.55 + 0.25 * face, way = (x[i] - goal[M]) * dx + (x[i + 1] - goal[M + 1]) * dy + (x[i + 2] - goal[M + 2]) * dz;
            const turn = r * 0.12 + c * 0.088 + g * 0.3;
            const flap = lee * gust * (0.75 * wave(way * 2.7 + turn - beat) + 0.45 * wave(way * 4.9 - turn * 1.7 - beat * 1.63));
            const out = q * ((cp > 0 ? p.press ?? 0.12 : 0.12) * -cp + 0.22 * into * into + 0.5 * flap) * h, drag = 0.16 * q * (0.35 + 0.65 * abs(face)) * h;
            vx += nx * out + dx * drag;
            vy += ny * out + dy * drag;
            vz += nz * out + dz * drag;
          }
          touch[n] *= 0.36;
          for (let e = 0; e < 3; e++) old[i + e] = x[i + e];
          x[i] += vx * h;
          x[i + 1] += vy * h;
          x[i + 2] += vz * h;
          const keep = hold[n];
          x[i] += (goal[i] - x[i]) * keep;
          x[i + 1] += (goal[i + 1] - x[i + 1]) * keep;
          x[i + 2] += (goal[i + 2] - x[i + 2]) * keep;
        }
      }
    }
    for (let round = 0; round < ROUNDS; round++) {
      const links = round === ROUNDS - 2 ? end : round & 1 ? main : slant;
      for (let e = first; e < links; e++) {
        const i = a[e], j = b[e], dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d2 = dx * dx + dy * dy + dz * dz + 1e-18, l = rest[e], k = d2 > l * l ? pull[e] : push[e];
        if (k === 0) continue;
        const w = (1 - l / sqrt(d2)) * k, u = w * wa[e], v = w * (1 - wa[e]);
        x[i] += dx * u;
        x[i + 1] += dy * u;
        x[i + 2] += dz * u;
        x[j] -= dx * v;
        x[j + 1] -= dy * v;
        x[j + 2] -= dz * v;
      }
      if (round >= ROUNDS - 2) this.#collide(round === ROUNDS - 1, team);
    }
    // Caught on two sides of a leg the hem would be drawn out like rubber: cloth holds, whatever pulls on it. What that draws into the body comes out again bit by bit, or one point alone would make a spike.
    let held = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let e = first; e < main; e++) {
        const i = a[e], j = b[e], l = rest[e] * 1.6, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= l * l) continue;
        held |= 1 << PIECE[i / 3];
        const w = 1 - l / sqrt(d2), u = w * wa[e], v = w * (1 - wa[e]);
        (x[i] += dx * u), (x[i + 1] += dy * u), (x[i + 2] += dz * u);
        (x[j] -= dx * v), (x[j + 1] -= dy * v), (x[j + 2] -= dz * v);
      }
      if (!held) break; // no link moved, so a second sweep would find the same distances
    }
    if (held) for (const g of team) if (held & (1 << g)) for (let p = PIECES[g], e = 0; e < p.own; e++) this.#tube(p, this.tubes[g][e], p.base + p.U * p.span[e][0], p.base + p.U * p.span[e][1], g < 2 ? 0.04 : 0.02); // the legs quicker: there the binding pushes back
    // Seen from the body no piece of cloth leaps: a pose that changes at once pulls it along.
    for (const g of team) for (let e = 3 * PIECES[g].base, to = e + 3 * PIECES[g].U * PIECES[g].R; e < to; e += 3) {
      let X = x[e] - goal[e], Y = x[e + 1] - goal[e + 1], Z = x[e + 2] - goal[e + 2];
      const dx = X - off[e], dy = Y - off[e + 1], dz = Z - off[e + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > LEAP * LEAP) {
        const s = 1 - LEAP / sqrt(d2);
        (X -= dx * s), (Y -= dy * s), (Z -= dz * s);
        (x[e] = goal[e] + X), (x[e + 1] = goal[e + 1] + Y), (x[e + 2] = goal[e + 2] + Z);
      }
      (off[e] = X), (off[e + 1] = Y), (off[e + 2] = Z);
    }
  }

  #collide(last, team) {
    const { x, old, goal, touch, hold, free } = this, m = this.#m, F = this.#flat;
    for (const g of team) {
      const p = PIECES[g], from = p.base, to = from + p.U * p.R, low = this.#low[g], o4 = 4 * g, mid3 = mid(p), mx = goal[mid3], mz = goal[mid3 + 2];
      if (p.other) for (let e = p.own; e < p.tubes.length; e++) this.#aside(p, this.tubes[g][e], from, from + p.other * p.U);
      for (let n = from; n < to; n++) {
        if (hold[n] > 0.99) continue;
        const i = 3 * n;
        // never further from the body than its cut allows
        const fx = x[i] - goal[i], fy = x[i + 1] - goal[i + 1], fz = x[i + 2] - goal[i + 2], f2 = fx * fx + fy * fy + fz * fz, R = free[n];
        if (f2 > R * R) {
          const s = R / sqrt(f2);
          (x[i] = goal[i] + fx * s), (x[i + 1] = goal[i + 1] + fy * s), (x[i + 2] = goal[i + 2] + fz * s);
        } else if (f2 !== f2) (x[i] = old[i] = goal[i]), (x[i + 1] = old[i + 1] = goal[i + 1]), (x[i + 2] = old[i + 2] = goal[i + 2]);
        if (low) {
          const deep = F[o4] - F[o4 + 3] + F[o4 + 1] * (x[i] - mx) + F[o4 + 2] * (x[i + 2] - mz) - x[i + 1];
          if (deep > 0) {
            x[i + 1] += min(deep, 0.06);
            touch[n] = 1;
            if (last) {
              // the snow holds on to it
              old[i] += (x[i] - old[i]) * 0.58;
              old[i + 2] += (x[i + 2] - old[i + 2]) * 0.58;
            }
          }
        }
      }
      for (let e = 0; e < p.own; e++) this.#tube(p, this.tubes[g][e], from + p.U * p.span[e][0], from + p.U * p.span[e][1]);
    }
  }
  /** Out of a limb: t = [bone, from, to, half widths at both ends, middle]. most: how far at once. */
  #tube(p, t, from, to, most = 1) {
    const { x, old, touch, hold, at } = this, m = this.#m;
    const o = 12 * t[0], y0 = t[1], y1 = t[2], a0 = t[3], b0 = t[4], a1 = t[5], b1 = t[6], cx = t[7], s = this.scale[t[0]];
    const m0 = m[o], m1 = m[o + 1], m2 = m[o + 2], m3 = m[o + 3], m4 = m[o + 4], m5 = m[o + 5], m6 = m[o + 6], m7 = m[o + 7], m8 = m[o + 8], px = m[o + 9], py = m[o + 10], pz = m[o + 11];
    for (let n = from; n < to; n++) {
      const i = 3 * n, X = x[i] - px, Y = x[i + 1] - py, Z = x[i + 2] - pz, y = (m3 * X + m4 * Y + m5 * Z) / s;
      if (y < y0 || y > y1 || hold[n] > 0.99) continue;
      const lx = m0 * X + m1 * Y + m2 * Z - cx, lz = m6 * X + m7 * Y + m8 * Z;
      const t1 = (y - y0) / (y1 - y0), A = a0 + (a1 - a0) * t1, B = b0 + (b1 - b0) * t1;
      const e2 = (lx * lx) / (A * A) + (lz * lz) / (B * B);
      if (e2 >= 1) continue;
      let ox, oz;
      if (e2 < 0.45) {
        // Deep inside: out on the side it was sewn on, or two halves of a ring could hold each other in the middle.
        const k = 0.95 / sqrt((at[i] * at[i]) / (A * A) + (at[i + 2] * at[i + 2]) / (B * B));
        (ox = at[i] * k - lx), (oz = at[i + 2] * k - lz);
      } else {
        const grow = 1 / sqrt(e2) - 1;
        (ox = lx * grow), (oz = lz * grow);
      }
      const far = ox * ox + oz * oz;
      if (far > most * most) (ox *= most / sqrt(far)), (oz *= most / sqrt(far));
      const ux = m0 * ox + m6 * oz, uy = m1 * ox + m7 * oz, uz = m2 * ox + m8 * oz;
      (x[i] += ux), (x[i + 1] += uy), (x[i + 2] += uz);
      (old[i] += ux * 0.6), (old[i + 1] += uy * 0.6), (old[i + 2] += uz * 0.6); // cloth does not bounce
      touch[n] = max(touch[n], 0.7);
    }
  }

  /** Past a limb that is not its own: always outward from where the piece hangs, so that neighbours never part on two sides of it. */
  #aside(p, t, from, to) {
    const { x, old, touch, hold, at } = this, m = this.#m, o = 12 * t[0], y0 = t[1], y1 = t[2], cx = t[7], h = 12 * p.from;
    for (let n = from; n < to; n++) {
      if (hold[n] > 0.99) continue;
      const i = 3 * n, X = x[i] - m[o + 9], Y = x[i + 1] - m[o + 10], Z = x[i + 2] - m[o + 11], y = m[o + 3] * X + m[o + 4] * Y + m[o + 5] * Z;
      if (y < y0 || y > y1) continue;
      const k = (y - y0) / (y1 - y0), A = 1 / (t[3] + (t[5] - t[3]) * k), B = 1 / (t[4] + (t[6] - t[4]) * k), lx = (m[o] * X + m[o + 1] * Y + m[o + 2] * Z - cx) * A, lz = (m[o + 6] * X + m[o + 7] * Y + m[o + 8] * Z) * B;
      const c = lx * lx + lz * lz - 1;
      if (c >= 0) continue;
      let ax = p.side ? 0 : at[i], az = p.side || at[i + 2];
      const l = 1 / sqrt(ax * ax + az * az);
      (ax *= l), (az *= l);
      let dx = m[h] * ax + m[h + 6] * az, dy = m[h + 1] * ax + m[h + 7] * az, dz = m[h + 2] * ax + m[h + 8] * az;
      if (!p.side) {
        // A thigh drawn up in front lifts the hem: there the way out is up along the trunk.
        const flat = smooth(abs(dx * m[o + 3] + dy * m[o + 4] + dz * m[o + 5]), 0.35, 0.8);
        (dx += (m[h + 3] - dx) * flat), (dy += (m[h + 4] - dy) * flat), (dz += (m[h + 5] - dz) * flat);
      }
      const ex = (m[o] * dx + m[o + 1] * dy + m[o + 2] * dz) * A, ez = (m[o + 6] * dx + m[o + 7] * dy + m[o + 8] * dz) * B, a = ex * ex + ez * ez;
      if (a < 1) continue; // along the limb: no way out there
      const b = lx * ex + lz * ez, go = min(0.2, (sqrt(b * b - a * c) - b) / a);
      // softly and without a kick, or the hem would chatter on the thigh
      const a1 = min(0.06, go * 0.7), a2 = a1 * 0.93;
      (x[i] += dx * a1), (x[i + 1] += dy * a1), (x[i + 2] += dz * a1);
      (old[i] += dx * a2), (old[i + 1] += dy * a2), (old[i + 2] += dz * a2);
      touch[n] = 1;
    }
  }

  /** Hand the nets to the picture, between the last two steps. */
  #write(age, q, placed = false) {
    const off = this.#off, wasOff = this.#offWas, out = this.sheet, strain = this.strain, W = SHEET.width, x = -q.x, y = -q.y, z = -q.z, w = q.w, X = this.x, { tall, broad, goal, was, seen } = this;
    for (const [g, p] of PIECES.entries()) {
      const { U, R, base } = p, k = min(1, TEAMS[this.#turn].includes(g) ? age : age + 0.5), go = placed ? 0 : k; // the other team moved one tick earlier
      for (let r = 0; r < R; r++) {
        // Each edge around the ring belongs to two nodes. Measure it once,
        // starting with the closing edge which also ends the row.
        const first = 3 * (base + r * U), last = first + 3 * (U - 1), seam = len(first, last, X);
        let l = last, left = seam;
        for (let c = 0; c < U; c++) {
          const n = base + r * U + c, i = 3 * n, o = 4 * ((p.row + 1 + r) * W + 1 + c);
          const vx = wasOff[i] + (off[i] - wasOff[i]) * k, vy = wasOff[i + 1] + (off[i + 1] - wasOff[i + 1]) * k, vz = wasOff[i + 2] + (off[i + 2] - wasOff[i + 2]) * k;
          (seen[i] = goal[i] + (goal[i] - was[i]) * go + vx), (seen[i + 1] = goal[i + 1] + (goal[i + 1] - was[i + 1]) * go + vy), (seen[i + 2] = goal[i + 2] + (goal[i + 2] - was[i + 2]) * go + vz);
          (this.drawn[i] = vx), (this.drawn[i + 1] = vy), (this.drawn[i + 2] = vz);
          const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
          out[o] = vx + w * tx + y * tz - z * ty;
          out[o + 1] = vy + w * ty + z * tx - x * tz;
          out[o + 2] = vz + w * tz + x * ty - y * tx;
          // how much cloth there is for the room it has
          const j = i === last ? first : i + 3, right = i === last ? seam : len(i, j, X), u = r < R - 1 ? i + 3 * U : i, d = r ? i - 3 * U : i;
          const lu = len(u, d, X), lj = len(j, l, X), along = 1 - lu * tall[n], around = 1 - (left + right) * broad[n];
          const dot = ((X[j] - X[l]) * (X[u] - X[d]) + (X[j + 1] - X[l + 1]) * (X[u + 1] - X[d + 1]) + (X[j + 2] - X[l + 2]) * (X[u + 2] - X[d + 2])) / (lj * lu || 1);
          l = i;
          left = right;
          // The inside of the strain map is already the last filtered strain.
          // Only the padding changes when a row wraps around.
          strain[o] += (clamp(along, -0.2, 0.6) - strain[o]) * 0.35;
          strain[o + 1] += (clamp(around, -0.2, 0.6) - strain[o + 1]) * 0.35;
          strain[o + 2] += (clamp(dot, -0.8, 0.8) - strain[o + 2]) * 0.35;
        }
      }
      // the rim: once around, and straight on beyond both ends
      for (const s of [out, strain]) {
        for (let r = 1; r <= R; r++) {
          const o = 4 * (p.row + r) * W;
          for (let e = 0; e < 4; e++) (s[o + e] = s[o + 4 * U + e]), (s[o + 4 * (U + 1) + e] = s[o + 4 + e]), U + 2 < W && (s[o + 4 * (U + 2) + e] = s[o + 8 + e]);
        }
        const o0 = 4 * p.row * W, o1 = 4 * (p.row + R + 1) * W;
        for (let e = 0; e < 4 * W; e++) (s[o0 + e] = 2 * s[o0 + 4 * W + e] - s[o0 + 8 * W + e]), (s[o1 + e] = 2 * s[o1 - 4 * W + e] - s[o1 - 8 * W + e]);
      }
    }
  }

  /** For the tests: the deepest a node is inside the body, the longest stretched link, the furthest from the body. */
  check() {
    const { drawn, a, b, rest, pull } = this, x = new Float64Array(COUNT * 3);
    this.#bones(1); // as the picture shows him
    TEAMS.forEach(t => this.#shape(x, t));
    for (let e = 0; e < x.length; e++) x[e] += drawn[e];
    let deep = 0, long = 0, far = 0;
    const what = {};
    const m = this.#m;
    for (const p of PIECES)
      for (const t of p.tubes.slice(0, p.own))
        for (let n = p.base + p.U * p.span[p.tubes.indexOf(t)][0]; n < p.base + p.U * p.span[p.tubes.indexOf(t)][1]; n++) {
          if (this.hold[n] > 0.99) continue;
          const i = 3 * n, o = 12 * t[0], X = x[i] - m[o + 9], Y = x[i + 1] - m[o + 10], Z = x[i + 2] - m[o + 11], y = (m[o + 3] * X + m[o + 4] * Y + m[o + 5] * Z) / this.scale[t[0]];
          if (y < t[1] || y > t[2]) continue;
          const lx = m[o] * X + m[o + 1] * Y + m[o + 2] * Z - t[7], lz = m[o + 6] * X + m[o + 7] * Y + m[o + 8] * Z, k = (y - t[1]) / (t[2] - t[1]), A = t[3] + (t[5] - t[3]) * k, B = t[4] + (t[6] - t[4]) * k;
          const d = (1 - sqrt((lx / A) ** 2 + (lz / B) ** 2)) * min(A, B);
          if (d > deep) (deep = d), (what.deep = `${p.name} row ${floor((n - p.base) / p.U)} in ${t[0]}`);
        }
    for (let e = 0; e < a.length; e++) if (pull[e] > 0.5) {
      const l = hypot(x[a[e]] - x[b[e]], x[a[e] + 1] - x[b[e] + 1], x[a[e] + 2] - x[b[e] + 2]) / rest[e];
      if (l > long) {
        const n = a[e] / 3, p = PIECES.findLast(p => p.base <= n);
        (long = l), (what.long = `${p.name} row ${floor((n - p.base) / p.U)} ${(b[e] - a[e]) / 3 === p.U ? 'along' : 'around'}`);
      }
    }
    for (let e = 0; e < COUNT * 3; e += 3) far = max(far, hypot(this.#off[e], this.#off[e + 1], this.#off[e + 2]));
    return { deep, long, far, what };
  }
}
const len = (i, j, src) => {
  const x = src[i] - src[j], y = src[i + 1] - src[j + 1], z = src[i + 2] - src[j + 2];
  return sqrt(x * x + y * y + z * z);
};
const mid = p => 3 * (p.base + floor(p.R / 2) * p.U);
const USED = [...new Set([...PIECES.flatMap(p => p.tubes.map(t => t[0])), HEM, 13, 14, BELLY, 3, 4, 5, 6, 7, 8, 9, 10])];
