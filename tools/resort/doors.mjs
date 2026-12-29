// The front doors and the trodden steps before them, set again on the walls of a new bake of the houses. Everything else in mountains/les-2-alpes/town/street.f32 stays where it is,
// unless a house now stands on it. node tools/resort/doors.mjs     then ways.mjs and spill.mjs. (streets.mjs would throw all of the street's things anew.)
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { spacing } from '../../src/resort/architecture.js';
const read = n => fs.readFileSync('data/baked/' + n), floats = b => new Float32Array(new Uint8Array(b).buffer);
const g = new Ground(JSON.parse(read('terrain.json')), floats(read('height_2m.f32'))), mask = read('roads_4m.rg8'), boxes = floats(read('buildings.box.f32')), v = floats(read('buildings.v.f32')), was = floats(fs.readFileSync('mountains/les-2-alpes/town/street.f32')), town = JSON.parse(read('resort.json'));
const looks = new Map([...town.houses, ...town.looks.map(([, , s, seed]) => [seed, s])]), gone = new Set((town.gone ?? []).map(Math.fround));
const road = (x, z) => { const u = (x - g.west) / 4 - 0.5, w = (z - g.north) / 4 - 0.5, i = Math.floor(u), j = Math.floor(w), t = u - i, r = w - j, k = (i + j * g.cw) * 2, row = a => mask[a] * (1 - t) + mask[a + 2] * t; return (row(k) * (1 - r) + row(k + 2 * g.cw) * r) / 255; };
const cells = new Map(); for (let i = 0; i < boxes.length; i += 6) { const r = Math.hypot(boxes[i + 3], boxes[i + 4]) + 3; for (let a = Math.floor((boxes[i] - r) / 20); a <= (boxes[i] + r) / 20; a++) for (let b = Math.floor((boxes[i + 1] - r) / 20); b <= (boxes[i + 1] + r) / 20; b++) { const k = a * 65536 + b; cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); } }
const clearance = (x, z) => { let least = 3; for (const i of cells.get(Math.floor(x / 20) * 65536 + Math.floor(z / 20)) ?? []) { const dx = x - boxes[i], dz = z - boxes[i + 1], c = Math.cos(boxes[i + 2]), s = Math.sin(boxes[i + 2]); least = Math.min(least, Math.max(Math.abs(dx * c + dz * s) - boxes[i + 3], Math.abs(dz * c - dx * s) - boxes[i + 4])); } return least; };
const doors = new Map();
for (let i = 0; i < v.length; i += 10) {
  if (v[i + 8] !== 0 || v[i + 6] !== 0 || v[i + 7] >= 0 || v[i + 16] < 3.2 || v[i + 27] < 2.3 || v[i + 1] > 2100 || (v[i + 4] >= 8 && v[i + 4] & 2) || gone.has(v[i + 9])) continue;
  const c = v[i + 5], s = -v[i + 3], L = v[i + 16], seed = v[i + 9], y = v[i + 1] - (v[i + 7] * (v[i + 21] - v[i + 1])) / (v[i + 27] - v[i + 7]), n = Math.max(1, Math.round(L / spacing[looks.get(seed) ?? 6]));
  for (let j = 0; j < n; j++) {
    const u = ((j + 0.5) * L) / n, x = v[i] + c * u, z = v[i + 2] + s * u, off = Math.abs(g.height(x - s * 0.5, z + c * 0.5) - y);
    if (off > 0.4) continue;
    for (let d = 2; d < 20; d += 0.5)
      if (road(x - s * d, z + c * d) > 0.41) {
        const score = d + 4 * off + (2 * Math.abs(j + 0.5 - n / 2)) / n + (v[i + 4] & 1 ? -2 : 0);
        if (d > 2.5 && score < (doors.get(seed)?.score ?? 1e9) && clearance(x - s * 2, z + c * 2) > 0.9) doors.set(seed, { x, z, c, s, d, y, score });
        break;
      }
  }
}
const list = [], add = (type, x, z, c, s, w = 1, y = g.height(x, z)) => list.push(type, x, y, z, c, s, w, 1, 1);
let moved = 0; const steps = [];
for (const { x, z, c, s, d } of doors.values()) {
  add(5, x, z, c, s);
  for (let j = 0.42; j < d; j += 0.82) { const bend = 0.096 * Math.sin(j * 3.43 + x), a = x - s * j + c * bend, b = z + c * j + s * bend; add(6, a, b, c, s, 1 + 0.09 * Math.sin(j * 27)); steps.push([a, b]); }
}
let old = 0;
for (let i = 0; i < was.length; i += 9) {
  if (was[i] === 5) old++;
  if (was[i] === 5 || was[i] === 6) continue;
  const x = was[i + 1], z = was[i + 3];
  if (clearance(x, z) < (was[i] === 0 ? 0.4 : 1) || steps.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 1.6)) { moved++; continue; }
  list.push(...was.subarray(i, i + 9));
}
fs.writeFileSync('mountains/les-2-alpes/town/street.f32', new Float32Array(list));
console.log('doors', old, '->', doors.size, 'things', was.length / 9, '->', list.length / 9, 'taken away', moved);
