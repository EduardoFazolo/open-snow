// What the wind has made of untouched snow (`untouched` in field.wgsl.js), worked out here too: the same numbers, so somebody on foot stands, treads and kneels on the snow one sees and not on the survey beneath it.
import { WIND } from './noise.js';
const { floor, imul, cos, sin } = Math, smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const scramble = v => { let x = v >>> 0; x ^= x >>> 16; x = imul(x, 0x7feb352d); x ^= x >>> 15; x = imul(x, 0x846ca68b); return (x ^ (x >>> 16)) >>> 0; };
const corner = (i, j, f, g) => { const a = (6.2831853 * (scramble(scramble(i + scramble(j + 0x9e3779b9)) + 0x9e3779b9) >>> 8)) / 16777216; return cos(a) * f + sin(a) * g; };
const wave = (x, y) => {
  const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), a = corner(i, j, f, g), b = corner(i + 1, j, f - 1, g), c = corner(i, j + 1, f, g - 1), d = corner(i + 1, j + 1, f - 1, g - 1);
  return 1.5 * (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v);
};
export const layered = (x, y, count) => {
  let sum = 0, share = 0.5;
  for (let i = 0; i < count; i++) { sum += share * wave(x, y); [x, y] = [1.62 * x - 1.18 * y + 17.3, 1.18 * x + 1.62 * y + 17.3]; share *= 0.5; }
  return sum;
};
/** How far a run is ridden out where nobody says (a film, a test): there its mounds stand as they always did. Else `worn` in src/snow/state.js: none on a run the machine has just been over, all of their 25 cm on a steep busy pitch at four. */
export const RUNS = 0.6;
/** Soft mounds a hand high (`mounds` there). */
export function mounds(x, z) {
  const n = layered(x / 3.4 + 0.6 * wave(x * 0.31 + 5, z * 0.31 + 5), z / 3.4 + 0.6 * wave(x * 0.31 + 19, z * 0.31 + 19), 2), here = 0.35 + 0.65 * smooth(-0.25, 0.4, layered(x * 0.043 + 70, z * 0.043 + 70, 2));
  return (0.2 * smooth(-0.18, 0.46, n) + 0.03 * (0.6 + wave(x * 0.83 + 13, z * 0.83 + 13))) * here;
}
/** Calm deep snow: wide swells, and in places soft pillows with round dents between (`calm` there). */
function calm(x, z) {
  const few = smooth(-0.1, 0.42, wave(x * 0.071 + 51, z * 0.071 + 51)), h = 0.18 + 0.34 * wave(x / 7.3 + 3, z / 7.3 + 3) + 0.11 * wave(x / 2.9 + 27, z / 2.9 + 27); if (few <= 0) return h;
  const a = x * WIND[0] + z * WIND[1], b = -x * WIND[1] + z * WIND[0];
  return h + few * 0.13 * smooth(-0.62, 0.7, wave(a / 3.4 + 83, b / 1.8 + 83) + 0.22 * wave(a / 1.5 + 40, b / 1.1 + 40));
}
/** Long ribs along the wind (`ribs` there), 0 to 1. */
function ribs(a, b, apart) {
  const gx = a / (apart * 11), gy = b / (apart * 2.2), i = floor(gx), j = floor(gy), fx = gx - i, fy = gy - j; let u = 0, v = 0;
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    let s = scramble(i + x + scramble(j + y + 0x9e3779b9)); const next = () => (s = scramble(s + 0x9e3779b9), (s >>> 8) / 16777216);
    const dx = x + next() - fx, dy = y + next() - fy, k = Math.max(0, 1 - (dx * dx + dy * dy) / 1.7), out = 1.7 * (next() - 0.5); u += k * k * cos(out); v += k * k * sin(out);
  }
  const strong = Math.hypot(u, v); if (strong < 1e-4) return 0; const t = b / apart, angle = 6.2831853 * (t - floor(t)) + Math.atan2(v, u), up = 0.5 + 0.5 * cos(angle + 0.45 * sin(angle)); return Math.min(1, strong / 0.9) * up * (0.45 + 0.55 * up);
}
/** How hard the wind blows over a place, 0 to 1: high up, on ground that stands out of its surroundings, not on steep faces. high: metres above the sea; round: the middle of the heights REACH metres away on four sides. The same rule for the chip in `join` (game.js). */
export const REACH = 48;
export const reached = (high, round, steep) => smooth(1850, 2200, high) * smooth(-0.6, 2.2, high - round) * (1 - smooth(0.42, 0.7, steep));
/** Metres the untouched snow lies above the survey at x, z. wild: 1 where only the wind has been (above it: how hard it blows there), 0 on a groomed run, down to -1 on bare asphalt. worn: how ridden out a run is there. */
export function drift(x, z, wild0, worn = RUNS) {
  const wild = Math.min(wild0, 1), much = Math.max(wild, 0), blows = Math.max(wild0 - 1, 0); let h = (much < 1 && worn > 0 ? worn * (1 - much) * mounds(x, z) : 0) + (much > 0 ? much * calm(x, z) : 0);
  if (blows > 0) { const a = x * WIND[0] + z * WIND[1], b0 = -x * WIND[1] + z * WIND[0], where = blows * smooth(0.08, 0.66, wave(a * 0.03 + 9, b0 * 0.105 + 9)); if (where > 0) { const b = b0 + 1.3 * wave(x * 0.03 + 33, z * 0.03 + 33); h += where * (0.135 * ribs(a, b, 1.45) + 0.01 * ribs(a + 40, b + 40, 0.47)); } }
  return h * Math.min(1 + wild, 1) + 0.002 * layered(x * 13, z * 13, 3) + 0.008 * layered(x * 1.3 + 7, z * 1.3 + 7, 2);
}
