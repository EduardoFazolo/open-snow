// Where cars drive and people walk in the snow of the streets: public/resort/ways.bin, read by src/snow/street.js. node tools/resort/ways.mjs <raw>
// <raw>/vector/troncon_de_route.json: the real roads with their widths (IGN BD TOPO, `python3 tools/fetch_data.py <raw> vector`). The paths follow the house
// walls and lead out of every door of public/resort/street.f32. Run it again after streets.mjs or a new bake of the houses.
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { pack, under, inside } from '../../src/snow/ways.js';
import { smooth as soft, thin, winter } from './lines.mjs';
const raw = process.argv[2], { hypot, max, min, abs, floor, round, cos, sin } = Math;
const read = n => fs.readFileSync(n), floats = n => new Float32Array(new Uint8Array(read(n)).buffer);
const meta = JSON.parse(read('data/baked/terrain.json')), ground = new Ground(meta, floats('data/baked/height_2m.f32'), read('data/baked/control_4m.rgba')), lamps = floats('data/baked/lamps.f32'), boxes = floats('data/baked/buildings.box.f32'), things = floats('public/resort/street.f32');

const grid = (list, size, reach, xz) => { const m = new Map(); list.forEach((v, i) => { const [x, z] = xz(v), r = reach(v); for (let a = floor((x - r) / size); a <= floor((x + r) / size); a++) for (let b = floor((z - r) / size); b <= floor((z + r) / size); b++) { const k = a * 65536 + b; m.has(k) ? m.get(k).push(v) : m.set(k, [v]); } }); return (x, z) => m.get(floor(x / size) * 65536 + floor(z / size)) ?? []; };
const houses = []; for (let i = 0; i < boxes.length; i += 6) houses.push([...boxes.subarray(i, i + 5)]);
const housesAt = grid(houses, 20, h => hypot(h[3], h[4]) + 14, h => h), lampsAt = grid(Array.from({ length: lamps.length / 3 }, (_, i) => [lamps[3 * i], lamps[3 * i + 2]]), 50, () => 45, l => l);
/** Metres to the nearest house wall, up to 14. */
const wall = (x, z) => housesAt(x, z).reduce((m, [hx, hz, a, w, d]) => { const c = cos(a), s = sin(a), dx = x - hx, dz = z - hz, u = abs(dx * c + dz * s) - w, v = abs(dz * c - dx * s) - d; return min(m, max(u, v) < 0 ? max(u, v) : hypot(max(u, 0), max(v, 0))); }, 14);

const segments = [], roads = [];
for (const f of JSON.parse(read(raw + '/vector/troncon_de_route.json'))) {
  const p = f.properties, kind = p.nature ?? ''; if (!['chaussée', 'Rond-point', 'Bretelle'].some(k => kind.includes(k)) || +p.position_par_rapport_au_sol < 0) continue;
  const { wide, bare } = winter(p), lanes = wide >= 5 && p.sens_de_circulation === 'Double sens' ? 2 : 1;
  for (const line of f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]) roads.push({ wide, lanes, bare, pts: soft(line.map(c => [c[0] - 952000, 6439000 - c[1]]), 4, 4) });
}
const put = (pts, kind, wide, bare = 0) => { const q = thin(pts); for (let i = 1; i < q.length; i++) segments.push([...q[i - 1], ...q[i], kind, wide, bare]); };
for (const r of roads) put(r.pts, r.lanes, r.wide, r.bare);
let walks = 0;
for (const { pts, wide, bare } of roads) for (const side of [-1, 1]) {
  // Along the houses: a metre and a half from their walls where these stand near the street, else at its edge; none where nothing is built.
  let run = []; const end = () => { if (run.length > 4) { const o = run.map((p, i) => { let a = 0, n = 0; for (let k = max(0, i - 4); k <= min(run.length - 1, i + 4); k++) (a += run[k].o), n++; return a / n; }); const line = run.map((p, i) => [p.x + p.nx * o[i], p.z + p.nz * o[i]]); for (let part = [], i = 0; i <= line.length; i++) { const p = line[i]; if (p && wall(...p) > 0.7) part.push(p); else { if (part.length > 4) put(soft(part, 2.5, 3), 0, 2), (walks += part.length * 3); part = []; } } } run = []; };
  const line = soft(pts, 3, 0);
  for (let i = 0; i < line.length; i++) {
    const [x, z] = line[i], a = line[max(0, i - 1)], b = line[min(line.length - 1, i + 1)], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side, edge = wide / 2 + (bare ? 1.9 : -0.2), least = wide / 2 + (bare ? 0.6 : -0.2); // beside a bare road they walk behind the bank the plough left
    if (!lampsAt(x, z).some(l => hypot(l[0] - x, l[1] - z) < 45)) { end(); continue; }
    let o = edge, near = false; for (let d = least; d < wide / 2 + 9; d += 0.25) if (wall(x + nx * d, z + nz * d) < 1.5) { near = true; o = max(least, d - 0.25); break; }
    if (!near && wall(x + nx * (wide / 2 + 5), z + nz * (wide / 2 + 5)) > 10) { end(); continue; }
    if (o > edge) { const h0 = ground.height(x + nx * edge, z + nz * edge), h1 = ground.height(x + nx * o, z + nz * o); if (abs(h1 - h0) > 0.12 * (o - edge) + 0.25) o = edge; } // nobody walks along the top of a bank
    run.push({ x, z, nx, nz, o });
  }
  end();
}
// From every door to the middle of the nearer lane.
let doors = 0; const near = grid(segments.filter(s => s[4]).flatMap(([a, b, c, d, , w]) => { const n = Math.ceil(hypot(c - a, d - b) / 3); return Array.from({ length: n + 1 }, (_, i) => [a + ((c - a) * i) / n, b + ((d - b) * i) / n, w]); }), 24, () => 24, p => p);
for (let i = 0; i < things.length; i += 9) {
  if (things[i] !== 5) continue;
  const [, x, , z, c, s] = things.subarray(i, i + 9); let best = 30, to; for (const [a, b, w] of near(x, z)) { const d = hypot(a - x, b - z) - w * 0.3; if (d < best) (best = d), (to = [a, b, w]); }
  if (!to) continue;
  const L = hypot(to[0] - x, to[1] - z), k = 1 - (to[2] * 0.3) / L, out = min(3, L * 0.4), way = [[x - s * 0.7, z + c * 0.7], [x - s * out, z + c * out], [x + (to[0] - x) * k, z + (to[1] - z) * k]]; put(soft(way, 0.9, 3), 0, 2); doors++;
}
// What the plough leaves beside a bare road: a bank of old, lumpy snow, one lump every two metres or so; none where a road or a door's path comes in, before a wall, on a run or where a car stands.
// public/resort/banks.bin, twelve bytes each: x, z as floats, then its heading (256 to the turn; the road lies on its left), how broad and how high (50 to the metre), and a number of its own. Sorted into squares of 24 m. Read by src/resort/banks.js.
const across = grid(segments, 24, ([a, b, c, d]) => hypot(c - a, d - b) / 2 + 6, ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2]), cars = []; for (let i = 0; i < things.length; i += 9) if (things[i] === 1 || things[i] === 7) cars.push([things[i + 1], things[i + 3]]);
const carsAt = grid(cars, 24, () => 6, c => c), built = grid(houses, 60, h => 60 + max(h[3], h[4]), h => h), banks = [];
const dice = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - floor(v); }, wave = (s, seed) => { const i = floor(s), t = s - i, k = t * t * (3 - 2 * t); return dice(i + seed) * (1 - k) + dice(i + 1 + seed) * k; };
let from = 0;
for (const r of roads) if (++from && r.bare) for (const side of [-1, 1]) {
  const line = soft(r.pts, 1.15, 0); let next = 0;
  for (let i = 1; i < line.length - 1; i++) {
    if (i < next) continue;
    const [x, z] = line[i], dx = line[i + 1][0] - line[i - 1][0], dz = line[i + 1][1] - line[i - 1][1], L = hypot(dx, dz) || 1, nx = (-dz / L) * side, nz = (dx / L) * side, s = i * 1.15 + (side > 0 ? 500 : 0), seed = from * 37,
      wide = 0.55 + 0.5 * wave(s / 11, seed), off = r.wide / 2 + wide * 0.86 - 0.12, px = x + nx * off, pz = z + nz * off, near = built(px, pz).length > 0 || lampsAt(px, pz).length > 0;
    next = i + 2;
    if (!near || wall(px, pz) < wide + 0.25 || ground.surface(px, pz, 0) > 0.25 || carsAt(px, pz).some(c => hypot(c[0] - px, c[1] - pz) < 2.7) || wave(s / 17, seed + 9000) < 0.12) continue;
    // Whatever else is driven or walked here keeps its way: other roads with their whole width, paths where they cross.
    if (across(px, pz).some(([ax, az, bx, bz, pairs, w]) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez || 1, t = min(max(((px - ax) * ex + (pz - az) * ez) / l, 0), 1), d = hypot(px - ax - t * ex, pz - az - t * ez), along = abs(ex * dx + ez * dz) / Math.sqrt(l) / L; return pairs ? d < w / 2 + 0.3 + (along < 0.9 ? 0.9 : 0) : along < 0.8 && d < 1.5; })) continue;
    banks.push({ x: px, z: pz, a: Math.atan2(dx * side, -dz * side) + (dice(s + seed) - 0.5) * 0.24, wide: wide * (0.9 + 0.25 * dice(s + seed + 1)), high: 0.3 + 0.6 * wave(s / 9, seed + 4000) ** 1.3 * (0.75 + 0.5 * dice(s + seed + 2)), own: dice(s + seed + 3) });
  }
}
const bytes = pack(segments, meta);
fs.writeFileSync('public/resort/ways.bin', bytes);
// Last look, as the game sees it: none on a road, none beyond the map.
const map = under(new ArrayBuffer((meta.width >> 2) * (meta.height >> 2) * 8), bytes.buffer, meta), lie = banks.filter(b => { const { bare } = inside(map, meta, b.x, b.z); return bare < -0.05 && bare > -3; }), square = b => floor(b.x / 24) * 4096 + floor(b.z / 24);
lie.sort((a, b) => square(a) - square(b));
const heaps = new DataView(new ArrayBuffer(12 * lie.length));
lie.forEach((b, i) => { heaps.setFloat32(12 * i, b.x, true); heaps.setFloat32(12 * i + 4, b.z, true); [((b.a / (2 * Math.PI)) * 256 + 512) & 255, min(round(b.wide * 50), 255), min(round(b.high * 50), 255), floor(b.own * 256)].forEach((v, k) => heaps.setUint8(12 * i + 8 + k, v)); });
fs.writeFileSync('public/resort/banks.bin', new Uint8Array(heaps.buffer));
console.log('roads', roads.length, 'walks', walks, 'm, doors', doors, 'pieces', segments.length, 'file', bytes.length, 'bare km', (segments.filter(s => s[6]).reduce((a, s) => a + hypot(s[2] - s[0], s[3] - s[1]), 0) / 1000).toFixed(1), 'lumps of the plough', lie.length);
