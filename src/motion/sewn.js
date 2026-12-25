// What makes cloth look like cloth and not like clay: sharp broken creases instead of soft waves, and the lines it is sewn along.
// Both are made here once, from numbers. shell.js draws with them.
import * as THREE from 'three/webgpu';
import { SHEET, PIECES, girth } from './cloth.js';
import { patternOf, glovesOf } from './wardrobe.js';

const { sin, cos, abs, min, max, exp, sqrt, hypot, PI, floor } = Math;
const random = s => () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32);

/** Creases laid over each other on a sheet that repeats: short, a little bent, a sharp crest, one side steeper than the other, ending in nothing. */
function creases(out, size, k, { many, angle, stray, long, thin, seed }) {
  const rnd = random(seed), between = ([a, b]) => a + (b - a) * rnd();
  for (let n = 0; n < many; n++) {
    const x0 = rnd() * size, y0 = rnd() * size, a = angle + (rnd() + rnd() - 1) * stray, L = (between(long) * size) / 2, w = between(thin) * size, steep = 0.45 + 0.35 * rnd(), high = 0.45 + 0.55 * rnd(), bend = ((rnd() - 0.5) * 0.5) / L;
    const c = cos(a), s = sin(a), reach = L + 4 * w, flip = rnd() < 0.5 ? -1 : 1;
    for (let y = floor(y0 - reach); y <= y0 + reach; y++)
      for (let x = floor(x0 - reach); x <= x0 + reach; x++) {
        const dx = x - x0, dy = y - y0, t = (dx * c + dy * s) / L;
        if (t < -1 || t > 1) continue;
        const d = flip * (dy * c - dx * s - bend * (dx * c + dy * s) ** 2), side = d / (d > 0 ? w * steep : w * (1.6 - steep));
        if (side > 4 || side < -4) continue;
        const end = 1 - t * t, h = high * end * exp(-(sqrt(side * side + 0.03) - 0.17)), o = 4 * ((((y % size) + size) % size) * size + (((x % size) + size) % size)) + k;
        // where two meet, the higher one wins and the lower one runs out into it
        if (h > out[o]) out[o] = h + 0.25 * out[o] * (1 - h);
        else out[o] += 0.25 * h * (1 - out[o]);
      }
  }
}
const drawn = (size, layers) => {
  const h = new Float32Array(size * size * 4);
  layers.forEach((l, k) => [l].flat().forEach(o => creases(h, size, k, o)));
  return h;
};
const byte = v => 255 * min(1, max(0, v)) + 0.5;
function finish(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** The same sheet with every edge rounded off: the mean over 2r + 1 points, twice each way. */
function rounded(h, size, r) {
  let a = h, b = new Float32Array(h.length);
  const all = h.length, part = 1 / (2 * r + 1);
  for (let pass = 0; pass < 4; pass++) {
    const go = pass & 1 ? 4 * size : 4, line = pass & 1 ? 4 : 4 * size, span = size * go;
    for (let l = 0; l < size; l++)
      for (let k = l * line, end = k + 4; k < end; k++) {
        const last = k + span;
        let sum = 0, on = k + r * go, off = last - r * go;
        for (let i = off; i < last; i += go) sum += a[i];
        for (let i = k; i <= on; i += go) sum += a[i];
        for (let i = k; i < last; i += go) {
          b[i] = sum * part;
          if ((on += go) >= last) on -= span;
          sum += a[on] - a[off];
          if ((off += go) >= last) off -= span;
        }
      }
    [a, b] = [b, a === h ? new Float32Array(all) : a];
  }
  return a;
}
/** Folds, 0.55 m a side: rings, long pleats and the two diagonals. Which of them show is up to how the cloth is squeezed.
 *  Four copies, from sharp to round, for fabrics that crease more or less sharply. All at full size: a small copy has flat steps close up, and the edge of a shadow turns into a comb. */
export const ROUND = 3;
export const folds = () => {
  const size = 512, h = drawn(size, [[0, 0.5], [PI / 2, 0.45], [-PI / 4, 0.5], [PI / 4, 0.5]].map(([angle, stray], k) => [
    { many: 26, angle, stray, long: [0.22, 0.55], thin: [0.02, 0.04], seed: 11 + k },
    { many: 60, angle, stray: stray * 1.7, long: [0.08, 0.24], thin: [0.008, 0.018], seed: 31 + k },
  ]));
  const all = new Uint16Array(h.length * (ROUND + 1));
  for (let n = 0; n <= ROUND; n++) {
    const from = n ? rounded(h, size, n) : h, to = n * h.length;
    for (let i = 0; i < from.length; i++) all[to + i] = THREE.DataUtils.toHalfFloat(min(1, max(0, from[i])));
  }
  const t = new THREE.DataArrayTexture(all, size, size, ROUND + 1);
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.onUpdate = () => (t.onUpdate = t.image.data = null); // the graphics chip has it now
  return finish(t);
};
/** Crumple, 0.3 m a side: what cloth remembers of having been worn and stuffed in a bag. Large: soft and long. Small: a few sharp ones, in groups. */
export const crumple = () => finish(new THREE.DataTexture(Uint8Array.from(drawn(512, [
  [{ many: 40, angle: 0, stray: PI, long: [0.3, 0.8], thin: [0.03, 0.06], seed: 5 }, { many: 50, angle: 0, stray: PI, long: [0.12, 0.3], thin: [0.014, 0.024], seed: 6 }],
  [{ many: 170, angle: 0, stray: PI, long: [0.06, 0.2], thin: [0.006, 0.011], seed: 7 }],
]), byte), 512, 512, THREE.RGBAFormat, THREE.UnsignedByteType));

// The sewing lines, drawn on the nets: how far the next one is, which way it runs, what it is, and what lies doubled.
const FINE = 16, W = SHEET.width * FINE, H = SHEET.height * FINE;
export const FAR = 0.04; // metres
export const KINDS = { seam: 0.5, stitch: 0.25, zip: 1 };
const bytes = new Uint8Array(W * H * 4);
export const seams = new THREE.DataTexture(bytes, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
seams.minFilter = seams.magFilter = THREE.LinearFilter;
/** Draws the patterns of what he wears. A line: { kind, at: [[turn, height], ...] }, turn 0 in front, 0.25 to his left, ±0.5 behind. A patch: { turn, y, wide, high, slant }. */
export function sew(outfit) {
  for (const p of PIECES) {
    const { lines, patches } = patternOf(outfit, p.name), dy = (p.y1 - p.y0) / (p.R - 1), parts = [];
    for (const l of lines) for (let i = 1; i < l.at.length; i++) parts.push([...l.at[i - 1], ...l.at[i], KINDS[l.kind ?? 'seam']]);
    for (const q of patches) {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [q.turn + (a * q.wide) / 2 / girth(p, q.y), q.y + (b * q.high) / 2 + (a * (q.slant ?? 0)) / 2]);
      c.forEach((a, i) => parts.push([...a, ...c[(i + 1) % 4], KINDS.stitch]));
    }
    for (let j = p.row * FINE; j < (p.row + p.R + 2) * FINE; j++) {
      const y = p.y0 + ((j + 0.5) / FINE - p.row - 1.5) * dy, g = girth(p, y), close = parts.filter(l => y > min(l[1], l[3]) - FAR && y < max(l[1], l[3]) + FAR);
      for (let i = 0; i < W; i++) {
        const turn = ((((i + 0.5) / FINE - 1.5) / p.U - 0.5 + (p.front === -1 ? 0.5 : 0)) % 1 + 1) % 1, o = 4 * (j * W + i);
        let best = FAR, up = 0, kind = 0, on = 0;
        for (const [t0, y0, t1, y1, k] of close) {
          let dt = t0 - turn;
          dt -= Math.round(dt);
          const ax = dt * g, ay = y0 - y, bx = (t1 - t0) * g, by = y1 - y0, l2 = bx * bx + by * by, s = min(1, max(0, -(ax * bx + ay * by) / (l2 || 1))), d = hypot(ax + bx * s, ay + by * s);
          if (d < best) (best = d), (up = abs(by) / sqrt(l2 || 1)), (kind = k);
        }
        for (const q of patches) {
          let dt = turn - q.turn;
          dt -= Math.round(dt);
          const a = dt * girth(p, q.y), b = y - q.y - (a / q.wide) * (q.slant ?? 0), d = min(q.wide / 2 - abs(a), q.high / 2 - abs(b));
          on = max(on, min(1, max(0, 0.5 + d / 0.006)));
        }
        (bytes[o] = (255 * best) / FAR), (bytes[o + 1] = 255 * up), (bytes[o + 2] = 255 * kind), (bytes[o + 3] = 255 * on);
      }
    }
  }
  for (const [side, column] of Object.entries(SIDES)) gloveSheet(glovesOf(outfit)[side], column);
  seams.needsUpdate = true;
}
// Gloves hang on no net. They lie flat, back and palm, in the empty columns beside the sleeves, twice as large as they are: everything on a glove is finer.
const SIDES = { back: 17, palm: 23.5 }, LARGE = 2, WRIST = 40, ROW = 0.0635, COLUMN = 0.055, WIDE = 3.2, REPEAT = 0.55, JOINTS = [-0.094, -0.126, -0.15];
/** Where a corner of a glove looks for its folds and seams, packed into two numbers for shell.js: across; along + 10 times the depth of its folds in tenths of a millimetre. */
export function onGlove(x, y, palm, out) {
  const bend = JOINTS.reduce((m, j) => max(m, exp(-(((y - j) / 0.009) ** 2))), 0), deep = 0.0014 + (palm ? 0.0028 : 0.0022) * bend;
  out[0] = (SIDES[palm ? 'palm' : 'back'] - 1.5) / 10 + (x * LARGE) / REPEAT;
  out[1] = ((WRIST * ROW + y * LARGE) / REPEAT) + 10 * Math.round(deep * 1e4);
  return out;
}
function gloveSheet({ lines, patches }, column) {
  const box = q => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => [q.x + (a * q.wide) / 2, q.y + (b * q.high) / 2]);
  const parts = [...lines, ...patches.map(q => ({ kind: 'stitch', at: box(q) }))].flatMap(l => l.at.slice(1).map((b, i) => [...l.at[i], ...b].map(v => v * LARGE).concat(KINDS[l.kind ?? 'seam'])));
  for (let j = (WRIST - 9) * FINE; j < (WRIST + 2) * FINE; j++)
    for (let i = floor((column - WIDE) * FINE); i < min(W, (column + WIDE) * FINE); i++) {
      const x = ((i + 0.5) / FINE - column) * COLUMN, y = ((j + 0.5) / FINE - WRIST) * ROW, o = 4 * (j * W + i);
      let best = FAR, up = 0, kind = 0, on = 0;
      for (const [x0, y0, x1, y1, k] of parts) {
        const bx = x1 - x0, by = y1 - y0, l2 = bx * bx + by * by || 1, s = min(1, max(0, ((x - x0) * bx + (y - y0) * by) / l2)), d = hypot(x0 + bx * s - x, y0 + by * s - y);
        if (d < best) (best = d), (up = abs(by) / sqrt(l2)), (kind = k);
      }
      for (const q of patches) on = max(on, min(1, max(0, 0.5 + min((q.wide * LARGE) / 2 - abs(x - q.x * LARGE), (q.high * LARGE) / 2 - abs(y - q.y * LARGE)) / 0.006)));
      (bytes[o] = (255 * best) / FAR), (bytes[o + 1] = 255 * up), (bytes[o + 2] = 255 * kind), (bytes[o + 3] = 255 * on);
    }
}
