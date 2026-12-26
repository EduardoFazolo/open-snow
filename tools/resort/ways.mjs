// Where cars drive and people walk in the snow of the streets: public/resort/ways.bin, read by src/snow/street.js. node tools/resort/ways.mjs <raw>
// <raw>/vector/troncon_de_route.json: the real roads with their widths (IGN BD TOPO, `python3 tools/fetch_data.py <raw> vector`). The paths follow the house
// walls and lead out of every door of public/resort/street.f32. Run it again after streets.mjs or a new bake of the houses.
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { pack } from '../../src/snow/ways.js';
const raw = process.argv[2], { hypot, max, min, abs, floor, round, cos, sin } = Math;
const read = n => fs.readFileSync(n), floats = n => new Float32Array(new Uint8Array(read(n)).buffer);
const meta = JSON.parse(read('data/baked/terrain.json')), ground = new Ground(meta, floats('data/baked/height_2m.f32')), lamps = floats('data/baked/lamps.f32'), boxes = floats('data/baked/buildings.box.f32'), things = floats('public/resort/street.f32');

/** Even steps along a line, its corners rounded off, then no more points than the bends need (12 cm). */
function soft(q, step, times) {
  let L = 0; for (let i = 1; i < q.length; i++) L += hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  const n = max(2, round(L / step) + 1); let o = [], i = 1, done = 0;
  for (let k = 0; k < n; k++) { const at = (L * k) / (n - 1); let d; while ((d = hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])) + done < at && i < q.length - 1) done += d, i++; const t = d ? min(1, (at - done) / d) : 0; o.push([q[i - 1][0] + t * (q[i][0] - q[i - 1][0]), q[i - 1][1] + t * (q[i][1] - q[i - 1][1])]); }
  for (let k = 0; k < times; k++) o = o.map((p, i) => (i && i < o.length - 1 ? [0, 1].map(a => 0.25 * o[i - 1][a] + 0.5 * p[a] + 0.25 * o[i + 1][a]) : p));
  return o;
}
function thin(q, off = 0.12) {
  if (q.length < 3) return q;
  const [a, b] = [q[0], q.at(-1)], dx = b[0] - a[0], dz = b[1] - a[1], L = hypot(dx, dz) || 1e-9; let most = 0, at = 0;
  for (let i = 1; i < q.length - 1; i++) { const d = L < 1e-6 ? hypot(q[i][0] - a[0], q[i][1] - a[1]) : abs((q[i][0] - a[0]) * dz - (q[i][1] - a[1]) * dx) / L; if (d > most) (most = d), (at = i); }
  return most < off ? [a, b] : [...thin(q.slice(0, at + 1), off).slice(0, -1), ...thin(q.slice(at), off)];
}
const grid = (list, size, reach, xz) => { const m = new Map(); list.forEach((v, i) => { const [x, z] = xz(v), r = reach(v); for (let a = floor((x - r) / size); a <= floor((x + r) / size); a++) for (let b = floor((z - r) / size); b <= floor((z + r) / size); b++) { const k = a * 65536 + b; m.has(k) ? m.get(k).push(v) : m.set(k, [v]); } }); return (x, z) => m.get(floor(x / size) * 65536 + floor(z / size)) ?? []; };
const houses = []; for (let i = 0; i < boxes.length; i += 6) houses.push([...boxes.subarray(i, i + 5)]);
const housesAt = grid(houses, 20, h => hypot(h[3], h[4]) + 14, h => h), lampsAt = grid(Array.from({ length: lamps.length / 3 }, (_, i) => [lamps[3 * i], lamps[3 * i + 2]]), 50, () => 45, l => l);
/** Metres to the nearest house wall, up to 14. */
const wall = (x, z) => housesAt(x, z).reduce((m, [hx, hz, a, w, d]) => { const c = cos(a), s = sin(a), dx = x - hx, dz = z - hz, u = abs(dx * c + dz * s) - w, v = abs(dz * c - dx * s) - d; return min(m, max(u, v) < 0 ? max(u, v) : hypot(max(u, 0), max(v, 0))); }, 14);

const segments = [], roads = [];
for (const f of JSON.parse(read(raw + '/vector/troncon_de_route.json'))) {
  const p = f.properties, kind = p.nature ?? ''; if (!['chaussée', 'Rond-point', 'Bretelle'].some(k => kind.includes(k)) || +p.position_par_rapport_au_sol < 0) continue;
  const wide = +(p.largeur_de_chaussee || 4.5), lanes = wide >= 5 && p.sens_de_circulation === 'Double sens' ? 2 : 1;
  for (const line of f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]) roads.push({ wide, lanes, pts: soft(line.map(c => [c[0] - 952000, 6439000 - c[1]]), 4, 4) });
}
const put = (pts, kind, wide) => { const q = thin(pts); for (let i = 1; i < q.length; i++) segments.push([...q[i - 1], ...q[i], kind, wide]); };
for (const r of roads) put(r.pts, r.lanes, r.wide);
let walks = 0;
for (const { pts, wide } of roads) for (const side of [-1, 1]) {
  // Along the houses: a metre and a half from their walls where these stand near the street, else at its edge; none where nothing is built.
  let run = []; const end = () => { if (run.length > 4) { const o = run.map((p, i) => { let a = 0, n = 0; for (let k = max(0, i - 4); k <= min(run.length - 1, i + 4); k++) (a += run[k].o), n++; return a / n; }); const line = run.map((p, i) => [p.x + p.nx * o[i], p.z + p.nz * o[i]]); for (let part = [], i = 0; i <= line.length; i++) { const p = line[i]; if (p && wall(...p) > 0.7) part.push(p); else { if (part.length > 4) put(soft(part, 2.5, 3), 0, 2), (walks += part.length * 3); part = []; } } } run = []; };
  const line = soft(pts, 3, 0);
  for (let i = 0; i < line.length; i++) {
    const [x, z] = line[i], a = line[max(0, i - 1)], b = line[min(line.length - 1, i + 1)], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side, edge = wide / 2 - 0.2;
    if (!lampsAt(x, z).some(l => hypot(l[0] - x, l[1] - z) < 45)) { end(); continue; }
    let o = edge, near = false; for (let d = edge; d < wide / 2 + 9; d += 0.25) if (wall(x + nx * d, z + nz * d) < 1.5) { near = true; o = max(edge, d - 0.25); break; }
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
const bytes = pack(segments, meta);
fs.writeFileSync('public/resort/ways.bin', bytes);
console.log('roads', roads.length, 'walks', walks, 'm, doors', doors, 'pieces', segments.length, 'file', bytes.length);
