// The numbers of the folds and creases in his cloth. No drawing here: they are worked out beside the page (folds-work.js, sewn.js).
const { sin, cos, min, max, exp, sqrt, PI, floor } = Math;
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
  const all = new Uint8Array(h.length * (ROUND + 1));
  for (let n = 0; n <= ROUND; n++) {
    const from = n ? rounded(h, size, n) : h, to = n * h.length;
    for (let i = 0; i < from.length; i++) all[to + i] = byte(from[i]);
  }
  return all;
};
/** Crumple, 0.3 m a side: what cloth remembers of having been worn and stuffed in a bag. Large: soft and long. Small: a few sharp ones, in groups. */
export const crumple = () => {
  const h = drawn(512, [
    [{ many: 40, angle: 0, stray: PI, long: [0.3, 0.8], thin: [0.03, 0.06], seed: 5 }, { many: 50, angle: 0, stray: PI, long: [0.12, 0.3], thin: [0.014, 0.024], seed: 6 }],
    [{ many: 170, angle: 0, stray: PI, long: [0.06, 0.2], thin: [0.006, 0.011], seed: 7 }],
  ]), all = new Uint8Array(h.length);
  for (let i = 0; i < all.length; i++) all[i] = byte(h[i]); // `Uint8Array.from` with a function takes a tenth of a second more
  return all;
};
