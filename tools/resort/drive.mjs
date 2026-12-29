// The real roads as cars see them: mountains/les-2-alpes/town/drive.bin, read by src/people/cars.js. node tools/resort/drive.mjs <raw>
// <raw>/vector/troncon_de_route.json (IGN BD TOPO, `python3 tools/fetch_data.py <raw> vector`) knows of every piece of road how wide it is, which way one may drive, how fast people really go there and how
// much it matters. Pieces end where roads meet, so pieces with an end in the same place are joined there.
// The file: [pieces], then for each piece [points, width, 1 both ways side by side | 0 one car wide, 0 both ways | 1 along | -1 back, km/h, how many cars take it 0..1], then all points x, z.
import fs from 'node:fs';
import { smooth, thin, winter } from './lines.mjs';
import { fitted } from './measured.mjs';
const raw = process.argv[2], { hypot, min } = Math;
const lamps = new Float32Array(new Uint8Array(fs.readFileSync('data/baked/lamps.f32')).buffer), meta = JSON.parse(fs.readFileSync('data/baked/terrain.json'));
const lit = new Set(); // squares of 150 m near a street lamp: villages
for (let i = 0; i < lamps.length; i += 3) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) lit.add(`${Math.floor(lamps[i] / 150) + a},${Math.floor(lamps[i + 2] / 150) + b}`);
const inside = (x, z) => x > meta.west + 60 && z > meta.north + 60 && x < meta.west + meta.width * meta.step - 60 && z < meta.north + meta.height * meta.step - 60;
const BUSY = { 1: 1, 2: 1, 3: 0.8, 4: 0.5, 5: 0.16 }, pieces = [];
for (const f of JSON.parse(fs.readFileSync(raw + '/vector/troncon_de_route.json'))) {
  const p = f.properties, kind = p.nature ?? '';
  if (!['chaussée', 'Rond-point', 'Bretelle'].some(k => kind.includes(k)) || +p.position_par_rapport_au_sol !== 0 || p.acces_vehicule_leger !== 'Libre') continue;
  const { wide } = winter(p), way = { 'Sens direct': 1, 'Sens inverse': -1 }[p.sens_de_circulation] ?? 0, busy = BUSY[p.importance] ?? 0.1;
  for (const line of f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]) {
    const pts = line.map(c => [c[0] - 952000, 6439000 - c[1]]);
    if (!pts.every(q => inside(...q)) || (busy < 0.5 && !pts.some(([x, z]) => lit.has(`${Math.floor(x / 150)},${Math.floor(z / 150)}`)))) continue;
    // On a small street without a pavement people walk at the edge of the road as the map has it: there the cars keep to the map's line and width as well, but for the ends, which stay with those of the other roads.
    const [f] = fitted(pts, true), big = f.m?.walk || +p.importance <= 3 || kind.includes('Rond-point'), w = (big ? f.wide : 0) || wide;
    if (!big) { const S = [0]; pts.forEach((q, i) => i && S.push(S[i - 1] + hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]))); const a = f.pts[0], b = f.pts.at(-1), z = pts.at(-1), near = d => Math.max(0, 1 - d / 15); f.pts = S.at(-1) < 30 ? f.pts : pts.map((q, i) => [0, 1].map(k => q[k] + (a[k] - pts[0][k]) * near(S[i]) + (b[k] - z[k]) * near(S.at(-1) - S[i]))); }
    // where somebody measured the street the cars keep to its real lanes, and more of them come: it is a street of shops
    pieces.push({ head: [0, w, +(w >= 5 && !way), way, +p.vitesse_moyenne_vl || 15, f.m?.walk ? 0.5 : busy], pts: thin(smooth(f.pts, 3, 6), 0.08) });
  }
}
const all = [pieces.length, ...pieces.flatMap(p => [p.pts.length, ...p.head.slice(1)]), ...pieces.flatMap(p => p.pts.flat())];
fs.writeFileSync('mountains/les-2-alpes/town/drive.bin', new Uint8Array(Float32Array.from(all).buffer));
const long = p => p.pts.reduce((a, q, i) => a + (i ? hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) : 0), 0), km = f => (pieces.filter(f).reduce((a, p) => a + long(p), 0) / 1000).toFixed(1);
console.log('pieces', pieces.length, 'km', km(() => 1), 'two lanes', km(p => p.head[2]), 'one way', km(p => p.head[3]), 'narrower than 3.5 m', km(p => p.head[1] < 3.5), 'file', 4 * all.length, 'shortest', min(...pieces.map(long)).toFixed(1));
