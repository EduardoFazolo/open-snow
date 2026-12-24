// Single-channel incident light on the village snow in one-metre texels.
import fs from 'node:fs';
import { design, spacing, heads, occupied, wingOffset } from '../../src/resort/architecture.js';
const read = name => new Float32Array(fs.readFileSync('data/baked/' + name + '.f32').buffer);
const walls = read('buildings.v'),
  boxes = read('buildings.box'),
  lamps = read('lamps');
const W = 1536,
  H = 3072,
  west = -6656,
  north = -2048;
const pixels = new Float32Array(W * H);
function pool(x, z, c, s, width, depth, power) {
  const r = Math.ceil(2.5 * Math.max(width, depth));
  x -= west + 0.5;
  z -= north + 0.5;
  for (let j = Math.max(1, Math.ceil(z - r)); j <= Math.min(H - 2, z + r); j++)
    for (let i = Math.max(1, Math.ceil(x - r)); i <= Math.min(W - 2, x + r); i++) {
      const u = (i - x) * c + (j - z) * s,
        d = (j - z) * c - (i - x) * s;
      // Feather behind the wall and at the tail. A hard half-plane
      // cuts a triangular notch where neighbouring pools overlap.
      const a = c || s ? Math.min(1, Math.max(0, (d + 2.5) / 3)) : 1;
      const q =
        c === 0 && s === 0
          ? ((i - x) ** 2 + (j - z) ** 2) / width ** 2
          : (u / (width + 0.18 * Math.max(0, d))) ** 2 + ((d - depth * 0.6) / depth) ** 2;
      pixels[i + j * W] += power * a * a * (3 - 2 * a) * Math.exp(-q) * Math.min(1, Math.max(0, (6.25 - q) * 0.5));
    }
}
let previous = -1,
  box = -6,
  family;
for (let i = 0; i < walls.length; i += 10) {
  const seed = walls[i + 9],
    height = walls[i + 27];
  if (seed !== previous) {
    previous = seed;
    box += 6;
    family = design(seed, 4 * boxes[box + 3] * boxes[box + 4], height);
  }
  if (walls[i + 8] !== 0 || walls[i + 6] !== 0 || walls[i + 7] >= 0 || walls[i + 16] < 1.4) continue;
  const c = walls[i + 5],
    s = -walls[i + 3],
    L = walls[i + 16],
    count = Math.max(1, Math.round(L / spacing[family]));
  for (let b = 0; b < count; b++)
    for (let f = 0; f <= 2 && f * 2.75 + heads[family] <= height + 0.06; f++) {
      if (!occupied(seed, b + wingOffset(walls[i], walls[i + 2]), f)) continue;
      const u = ((b + 0.5) * L) / count;
      pool(walls[i] + c * u, walls[i + 2] + s * u, c, s, 1.2 + f * 0.41, 2.8 + f * 1.3, [0.51, 0.19, 0.072][f]);
    }
}
for (let i = 0; i < lamps.length; i += 3) pool(lamps[i], lamps[i + 2], 0, 0, 3.25, 3.25, 1.05);
fs.writeFileSync(
  'public/resort/spill.r8',
  Uint8Array.from(pixels, x => Math.round(255 * (1 - Math.exp(-x)))),
);
