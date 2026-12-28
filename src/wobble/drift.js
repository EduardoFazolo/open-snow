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
const leaning = (a, b, size, lean, seed) => { const x = (a / size) * 0.72 + seed, y = b / size + seed; return layered(x - lean * layered(x, y, 2), y, 2); };
/** Soft mounds a hand high (`mounds` there). */
export function mounds(x, z) {
  const n = layered(x / 3.4 + 0.6 * wave(x * 0.31 + 5, z * 0.31 + 5), z / 3.4 + 0.6 * wave(x * 0.31 + 19, z * 0.31 + 19), 2), here = 0.35 + 0.65 * smooth(-0.25, 0.4, layered(x * 0.043 + 70, z * 0.043 + 70, 2));
  return (0.2 * smooth(-0.18, 0.46, n) + 0.03 * (0.6 + wave(x * 0.83 + 13, z * 0.83 + 13))) * here;
}
/** Metres the untouched snow lies above the survey at x, z. wild: 1 where only the wind has been, 0 on a groomed run, down to -1 on bare asphalt. */
export function drift(x, z, wild) {
  const much = 0.3 + 0.7 * Math.max(wild, 0), a = x * WIND[0] + z * WIND[1], b = -x * WIND[1] + z * WIND[0], carved = smooth(0, 0.6, layered(x * 0.19 + 40, z * 0.19 + 40, 2) + 0.6), wide = leaning(a, b, 6.4, 0.55, 0), waves = 0.17 * leaning(a, b, 2.3, 0.6, 20) * (0.4 + 0.6 * carved);
  const bx = layered(a * 0.6 + 9, b * 0.6 + 9, 2), by = layered(a * 0.6 + 31, b * 0.6 + 31, 2), level = (0.62 * wide + waves) * 5 + 2 * layered(a * 0.26 + 0.9 * bx, b * 0.95 + 0.9 * by, 2) + 0.3 * wave(a * 0.9 + 5, b * 2.6 + 5), f = level - floor(level), sheet = floor(level) * 3.3,
    ledges = (smooth(0.62, 1, f) - smooth(0, 0.68, f)) * smooth(-0.1, 0.5, wave(a * 0.4 + sheet, b * 0.7 + sheet));
  return ((0.62 * (wide - 0.55 * layered((a / 6.4) * 0.72, b / 6.4, 1)) + waves + 0.06 * ledges * smooth(0.2, 0.85, carved) * much) * much + mounds(x, z)) * Math.min(1 + wild, 1) + 0.002 * layered(x * 13, z * 13, 3) + (0.01 * leaning(a, b, 0.75, 0.5, 60) + 0.01 * layered(x * 1.3 + 7, z * 1.3 + 7, 2)) * (0.6 + 0.4 * much);
}
