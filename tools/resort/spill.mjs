// The light that falls out of windows and shops onto the village snow, a value every 1.5 m: first the warm light (rooms, restaurants), then the white of the shops. The street lamps are not in it: src/snow/lamps.js.
import fs from 'node:fs';
import { spacing, heads, occupied, trade as sells, wingOffset } from '../../src/resort/architecture.js';
import { shop } from '../../src/resort/shops.js';
import { baked, inTown, mountain } from '../mountain/here.mjs';
const read = name => new Float32Array(new Uint8Array(fs.readFileSync(baked(name + '.f32'))).buffer); // never .buffer alone: node keeps small files inside a shared one
const walls = read('buildings.v'),
  known = JSON.parse(fs.readFileSync(baked('resort.json'))),
  looks = new Map([...(known.houses ?? []), ...known.looks.map(([, , style, seed]) => [seed, style])]);
const W = 1024,
  H = 2048,
  STEP = 1.5,
  [west, north] = mountain.village.lit; // its corner
const pixels = new Float32Array(W * H * 2);
function pool(x, z, c, s, width, depth, power, white = 0) {
  const r = Math.ceil((2.5 * Math.max(width, depth)) / STEP);
  x = (x - west) / STEP - 0.5;
  z = (z - north) / STEP - 0.5;
  for (let j = Math.max(1, Math.ceil(z - r)); j <= Math.min(H - 2, z + r); j++)
    for (let i = Math.max(1, Math.ceil(x - r)); i <= Math.min(W - 2, x + r); i++) {
      const u = ((i - x) * c + (j - z) * s) * STEP,
        d = ((j - z) * c - (i - x) * s) * STEP;
      // Feather behind the wall and at the tail. A hard half-plane
      // cuts a triangular notch where neighbouring pools overlap.
      const a = c || s ? Math.min(1, Math.max(0, (d + 2.5) / 3)) : 1;
      const q =
        c === 0 && s === 0
          ? (((i - x) ** 2 + (j - z) ** 2) * STEP ** 2) / width ** 2
          : (u / (width + 0.18 * Math.max(0, d))) ** 2 + ((d - depth * 0.6) / depth) ** 2;
      pixels[2 * (i + j * W) + white] += power * a * a * (3 - 2 * a) * Math.exp(-q) * Math.min(1, Math.max(0, (6.25 - q) * 0.5));
    }
}
let previous = -1,
  family;
for (let i = 0; i < walls.length; i += 10) {
  const seed = walls[i + 9],
    height = walls[i + 27];
  if (seed !== previous) {
    previous = seed;
    family = looks.get(seed) ?? 6;
  }
  if (walls[i + 8] !== 0 || walls[i + 6] !== 0 || walls[i + 7] >= 0 || walls[i + 16] < 1.4) continue;
  const c = walls[i + 5],
    s = -walls[i + 3],
    L = walls[i + 16],
    count = Math.max(1, Math.round(L / spacing[family]));
  if (walls[i + 4] >= 8 && walls[i + 4] & 2) continue; // no windows
  const trade = sells(walls[i + 4], L, height, walls[i] + c * L * 0.5, walls[i + 2] + s * L * 0.5, -s), wing = wingOffset(walls[i], walls[i + 2]); // as in src/resort/details.js
  for (let b = 0; b < count; b++)
    for (let f = 0; f <= 2 && f * 2.75 + heads[family] <= height + 0.06; f++) {
      const bay = b + wing,
        u = ((b + 0.5) * L) / count;
      if (!occupied(seed, bay, f, trade, wing)) continue;
      if (trade && !f) { // panes from the floor to the ceiling
        const white = shop(seed, bay, trade, wing).what !== 3;
        pool(walls[i] + c * u, walls[i + 2] + s * u, c, s, 1.9, white ? 4 : 3.2, white ? 0.72 : 0.4, +white);
        continue;
      }
      pool(walls[i] + c * u, walls[i + 2] + s * u, c, s, 1.2 + f * 0.41, 2.8 + f * 1.3, [0.51, 0.19, 0.072][f]);
    }
}
fs.writeFileSync(
  inTown('spill.rg8'),
  Uint8Array.from(pixels, x => Math.round(255 * (1 - Math.exp(-x)))),
);
