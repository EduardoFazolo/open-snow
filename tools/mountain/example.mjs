// A mountain out of plain sums: no survey, no village, nothing built by hand, another size and another latitude than the first one. node tools/mountain/example.mjs, then ?mountain=example
// It shows how little a mountain needs (docs/MOUNTAINS.md): the ground, a list of runs and lifts, and here a wood as well. Every other map is made at the start, by the rules of src/lacking.js.
import { mkdirSync, writeFileSync } from 'node:fs';
const out = new URL('../../mountains/example/', import.meta.url), { abs, atan, ceil, exp, floor, hypot, max, min, sin, cos, round, PI } = Math;
const W = 1300, H = 1552, WEST = -1100, NORTH = -1500, // cells of 2 m, and the north-west corner in metres: 2.6 x 3.1 km
  LATITUDE = 62, TREELINE = 2000 - 75 * (LATITUDE - 45), // as src/mountain.js counts it
  TOP = [90, -1050], BASE = [-60, 1230]; // prettier-ignore
const soft = v => ((v = min(max(v, 0), 1)), v * v * (3 - 2 * v)),
  bell = (x, z, w, d) => exp(-(x * x) / (2 * w * w) - (z * z) / (2 * d * d)),
  chance = (i, j, k) => { const v = sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - floor(v); }; // prettier-ignore

// The ground: one long back that falls to the south, two shoulders, gullies down its sides and a small cliff.
function rock(x, z) {
  const a = x - TOP[0], b = z - TOP[1],
    back = 860 * bell(a, b, 560 + 0.12 * max(b, 0), b < 0 ? 420 : 1050),
    ribs = 26 * sin(x / 95 + 1.6 * sin(z / 410)) * soft((abs(a) - 120) / 300) + 9 * sin(x / 37 + z / 71) * cos(z / 53 - x / 90),
    shoulders = 120 * bell(x + 620, z + 250, 260, 330) + 90 * bell(x - 760, z - 150, 240, 420),
    cliff = 45 * soft((x - 520 - 60 * sin(z / 130)) / 35) * bell(x - 620, z + 560, 230, 190);
  return 160 + back + ribs * soft((back - 40) / 300) + shoulders + cliff;
}

// The runs swing down from the top to the foot of the lift, each in its own way.
const run = (name, level, wide, swings, lean) => ({ name, kind: 'downhill', level, area: false, pts: Array.from({ length: 81 }, (_, i) => {
  const t = i / 80, way = sin(PI * t);
  return [TOP[0] + (BASE[0] - TOP[0]) * t + way * (lean + wide * sin(2 * PI * swings * t)), TOP[1] + 25 + (BASE[1] - TOP[1] - 45) * t].map(v => round(v * 10) / 10);
}) }); // prettier-ignore
const pistes = [run('Long Way Round', 'easy', 170, 3, -430), run('Middle', 'intermediate', 70, 2.5, 190), run('Straight Down', 'advanced', 25, 2, 520)];

const height = new Float32Array(W * H), at = (x, z) => height[min(max(floor((z - NORTH) / 2), 0), H - 1) * W + min(max(floor((x - WEST) / 2), 0), W - 1)];
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) height[j * W + i] = rock(WEST + 2 * i + 1, NORTH + 2 * j + 1);
// Groomed: across its own width a run is nearly as high as its middle, and the bank beside it eases out.
const beside = new Float32Array(W * H).fill(1e9), deck = new Float32Array(W * H);
for (const { pts } of pistes)
  for (let k = 1; k < pts.length; k++) for (let t = 0; t < 1; t += 0.07) {
    const x = pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, z = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t, y = rock(x, z), a = floor((x - WEST) / 2), b = floor((z - NORTH) / 2);
    for (let j = max(b - 17, 0); j <= min(b + 17, H - 1); j++) for (let i = max(a - 17, 0); i <= min(a + 17, W - 1); i++) {
      const d = hypot(WEST + 2 * i + 1 - x, NORTH + 2 * j + 1 - z), o = j * W + i;
      if (d < beside[o]) (beside[o] = d), (deck[o] = y);
    }
  } // prettier-ignore
for (let o = 0; o < height.length; o++) height[o] += (deck[o] - height[o]) * 0.85 * soft((32 - beside[o]) / 20);

// The lift: only its two ends, foot and top; the masts follow from the ground (src/resort/rope.js).
const lift = { name: 'Example Chair', kind: 'chair_lift', seats: '4', mast: 11, flow: 1800, pts: [[BASE[0] + 45, BASE[1] - 10], [TOP[0] + 60, TOP[1] + 20]].map(([x, z]) => [x, round(at(x, z) * 10) / 10, z]) }; // prettier-ignore
const beam = (x, z) => { const [ax, , az] = lift.pts[0], [bx, , bz] = lift.pts.at(-1), l = hypot(bx - ax, bz - az); return abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l; }; // prettier-ignore

// The wood: thick low down, thinner towards the treeline, clearings in it, none on runs, under the lift or where it is too steep.
const across = ceil(W / 100), cells = Array.from({ length: across * ceil(H / 100) }, () => []);
for (let z = NORTH + 12, j = 0; z < NORTH + 2 * H - 12; z += 7, j++)
  for (let x = WEST + 12, i = 0; x < WEST + 2 * W - 12; x += 7, i++) {
    const px = x + 6 * (chance(i, j, 0) - 0.5), pz = z + 6 * (chance(i, j, 1) - 0.5), o = floor((pz - NORTH) / 2) * W + floor((px - WEST) / 2), y = height[o],
      thick = (0.55 + 0.6 * sin(px / 140 + 2 * sin(pz / 230)) * cos(pz / 170)) * soft((TREELINE + 40 - y) / 160), steep = atan(hypot(height[o + 1] - height[o - 1], height[o + W] - height[o - W]) / 4);
    if (chance(i, j, 2) > thick || beside[o] < 21 || beam(px, pz) < 13 || steep > 0.8 || hypot(px - BASE[0], pz - BASE[1]) < 70) continue;
    cells[floor((pz - NORTH) / 200) * across + floor((px - WEST) / 200)].push([px, y, pz, (5 + 13 * chance(i, j, 3)) * (0.55 + 0.45 * soft((TREELINE - y) / 300))]);
  } // prettier-ignore
const trees = cells.flat(), first = [0];
for (const c of cells) first.push(first.at(-1) + c.length);

mkdirSync(new URL('maps/', out), { recursive: true });
const maps = {
  'terrain.json': JSON.stringify({ width: W, height: H, step: 2, west: WEST, north: NORTH }),
  'height_2m.f32': height,
  'resort.json': JSON.stringify({ lifts: [lift], pistes, peaks: [{ name: 'Example Top', ele: round(at(...TOP)), x: TOP[0], z: TOP[1] }] }),
  'trees.f32': Float32Array.from(trees.flat()),
  'trees.cells.u32': Uint32Array.from(first),
};
for (const [name, what] of Object.entries(maps)) writeFileSync(new URL('maps/' + name, out), what);
writeFileSync(new URL('mountain.json', out), JSON.stringify({ name: 'Example Mountain', about: 'Made of plain sums.', latitude: LATITUDE, longitude: 9, maps: { files: Object.keys(maps) } }, null, 2) + '\n');
console.log(`mountains/example: ${W * 2} x ${H * 2} m, ${round(min(...lift.pts.map(p => p[1])))} to ${round(at(...TOP))} m, ${trees.length} trees, ${pistes.length} runs, 1 lift. Open the game with ?mountain=example`);
