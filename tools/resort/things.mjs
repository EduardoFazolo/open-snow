// Lays what stands along the streets (src/resort/thingfile.js says what there is): mountains/les-2-alpes/town/things.bin, and which lamp is of which kind (src/resort/lampfile.js): mountains/les-2-alpes/town/lamps.bin. node tools/resort/things.mjs
// It needs no raw maps, only what is in the project: the streets of ways.bin and drive.bin, houses, lamps, doors, parked cars, posts. Again after ways.mjs, drive.mjs or a new bake of the houses. No dice: the same every time.
// Every kind has its rule for where a real one stands; `room` says whether anything else has the place already. Nothing goes on a road, a pavement, a trodden path, before a door or a shop window, on a crossing or near a lift.
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { under, inside } from '../../src/snow/ways.js';
import { Roads } from '../../src/people/cars.js';
import { spacing, trade, wingOffset } from '../../src/resort/architecture.js';
import { shop, BAYS } from '../../src/resort/shops.js';
import { pack, spread, NAMES as K } from '../../src/resort/thingfile.js';
import { HIGH, LOW } from '../../src/resort/lampfile.js';
import { lampsOut, measured } from './measured.mjs';
const { hypot, max, min, abs, floor, round, cos, sin, atan2, sign } = Math;
const file = n => { const b = fs.readFileSync(n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, floats = n => new Float32Array(file(n)); // never .buffer alone: small files lie somewhere inside a shared one
const meta = JSON.parse(fs.readFileSync('data/baked/terrain.json')), ground = new Ground(meta, floats('data/baked/height_2m.f32'), new Uint8Array(file('data/baked/control_4m.rgba'))), known = JSON.parse(fs.readFileSync('data/baked/resort.json'));
const lamps = lampsOut(floats('data/baked/lamps.f32')), boxes = floats('data/baked/buildings.box.f32'), trees = floats('data/baked/trees.f32'), street = floats('mountains/les-2-alpes/town/street.f32'), posts = floats('mountains/les-2-alpes/town/posts.bin'), walls = floats('data/baked/buildings.v.f32');
const map = under(new ArrayBuffer((meta.width >> 2) * (meta.height >> 2) * 8), new Uint8Array(file('mountains/les-2-alpes/town/ways.bin')), meta), roads = new Roads(file('mountains/les-2-alpes/town/drive.bin'));
const at = (x, z) => inside(map, meta, x, z), dice = n => { const v = sin(n * 127.1 + 311.7) * 43758.5453; return v - floor(v); }, wave = (s, seed) => { const i = floor(s), t = s - i, k = t * t * (3 - 2 * t); return dice(i + seed) * (1 - k) + dice(i + 1 + seed) * k; };

/** Points in squares: near(x, z, r) gives those within r. */
class Near {
  cells = new Map();
  constructor(list = [], size = 16) { this.size = size; for (const p of list) this.add(p); }
  add(p) { const k = floor(p[0] / this.size) * 65536 + floor(p[1] / this.size); this.cells.has(k) ? this.cells.get(k).push(p) : this.cells.set(k, [p]); }
  any(x, z, r, is = () => true) { const s = this.size; for (let i = floor((x - r) / s); i <= floor((x + r) / s); i++) for (let j = floor((z - r) / s); j <= floor((z + r) / s); j++) for (const p of this.cells.get(i * 65536 + j) ?? []) if (hypot(p[0] - x, p[1] - z) < r && is(p)) return p; return null; }
}
const triples = (a, n, f = i => [a[i], a[i + 2]]) => Array.from({ length: a.length / n }, (_, i) => f(i * n)), things = kinds => triples(street, 9, i => [street[i + 1], street[i + 3], street[i + 4], street[i + 5], street[i]]).filter(q => kinds.includes(q[4]));
const lampAt = new Near(triples(lamps, 3), 32), treeAt = new Near(triples(trees, 4, i => [trees[i], trees[i + 2], trees[i + 3], i / 4]).filter(t => lampAt.any(t[0], t[1], 60))), postAt = new Near(triples(posts, 2, i => [posts[i], posts[i + 1]])), carAt = new Near(things([1, 7])), smallAt = new Near(things([2, 3, 4])), doors = things([5]), doorAt = new Near(doors);
const lifts = new Near(known.lifts.flatMap(l => [l.pts[0], l.pts.at(-1)]).map(p => [p[0], p[2]]), 64), houses = new Map();
for (let i = 0; i < boxes.length; i += 6) { const r = hypot(boxes[i + 3], boxes[i + 4]) + 6; for (let a = floor((boxes[i] - r) / 20); a <= floor((boxes[i] + r) / 20); a++) for (let b = floor((boxes[i + 1] - r) / 20); b <= floor((boxes[i + 1] + r) / 20); b++) { const k = a * 65536 + b; houses.has(k) ? houses.get(k).push(i) : houses.set(k, [i]); } }
/** Metres to the nearest house, up to 6. */
const wall = (x, z) => (houses.get(floor(x / 20) * 65536 + floor(z / 20)) ?? []).reduce((m, i) => { const c = cos(boxes[i + 2]), s = sin(boxes[i + 2]), dx = x - boxes[i], dz = z - boxes[i + 1], u = abs(dx * c + dz * s) - boxes[i + 3], v = abs(dz * c - dx * s) - boxes[i + 4]; return min(m, max(u, v) < 0 ? max(u, v) : hypot(max(u, 0), max(v, 0))); }, 6);
// The roads cars drive on, as points with their width; the crossings, where stones lie across a bare one.
const lanes = new Near(roads.pieces.flatMap(e => Array.from(e.x, (x, i) => [x, e.z[i], e.wide / 2, e])), 16), crossings = new Near([], 16);
for (const e of roads.pieces) for (let i = 0; i < e.n; i++) if (e.busy >= 0.5) { const { stone, bare } = at(e.x[i], e.z[i]); if (stone > 0 && bare > 1) crossings.add([e.x[i], e.z[i]]); }
const shops = []; // every shop with panes: where its middle is on the wall, the way out, how wide, what
const looks = new Map([...(known.houses ?? []), ...known.looks.map(([, , style, seed]) => [seed, style])]);
for (let i = 0; i < walls.length; i += 10) {
  if (walls[i + 8] !== 0 || walls[i + 6] !== 0 || walls[i + 7] >= 0) continue;
  const c = walls[i + 5], s = -walls[i + 3], L = walls[i + 16], H = walls[i + 27], says = walls[i + 4], code = trade(says, L, H, walls[i] + c * L * 0.5, walls[i + 2] + s * L * 0.5, -s);
  if (!code || (says >= 8 && says & 2)) continue;
  const seed = walls[i + 9], count = max(1, round(L / spacing[looks.get(seed) ?? 6])), wing = wingOffset(walls[i], walls[i + 2]), bay = L / count;
  for (let b = 0; b < count; ) { let e = b + 1; while (e < count && floor((e + wing) / BAYS) === floor((b + wing) / BAYS)) e++; const u = ((b + e) / 2) * bay; shops.push({ x: walls[i] + c * u, z: walls[i + 2] + s * u, c, s, wide: (e - b) * bay, what: shop(seed, b + wing, code, wing).what, seed }); b = e; }
}
const panes = new Near(shops.flatMap(q => Array.from({ length: max(1, round(q.wide / 1.5)) }, (_, k, n = max(1, round(q.wide / 1.5))) => { const u = ((k + 0.5) / n - 0.5) * q.wide; return [q.x + q.c * u - q.s * 0.9, q.z + q.s * u + q.c * 0.9]; })), 8);

const rings = []; // roundabouts: middle and radius; on their islands stands nothing but what the laser saw
const list = [], laid = new Near([], 8);
/** Is this place free for something? gap: metres to roads and pavements; own: what belongs together may stand closer; shut: may it stand before a window. */
function spot(x, z, { road = 0.45, pave = 0.12, path = 0.1, house = 0.25, open = 1.5, lamp = 0.5, car = 2.9 } = {}) {
  const { bare, way, stone } = at(x, z);
  if (bare > -road || stone > -pave || way > -path || wall(x, z) < house) return false;
  if (rings.some(([a, b, r]) => hypot(a - x, b - z) < r)) return false;
  if (lanes.any(x, z, 8, p => hypot(p[0] - x, p[1] - z) < p[2] + road)) return false;
  return !lampAt.any(x, z, lamp) && !carAt.any(x, z, car) && !smallAt.any(x, z, 1.4) && !postAt.any(x, z, 0.35) && !treeAt.any(x, z, 1) && !crossings.any(x, z, 3.2) && !lifts.any(x, z, 45) && !panes.any(x, z, open) && ground.surface(x, z, 0) < 0.2
    && !doorAt.any(x, z, 4.2, d => { const u = (x - d[0]) * d[2] + (z - d[1]) * d[3], w = (z - d[1]) * d[2] - (x - d[0]) * d[3]; return abs(u) < 1.25 && w > -0.6; });
}
/** The whole of a thing: its outline in steps of a quarter metre, level enough, and nothing laid there before. */
function room(o, rules = {}) {
  const [half, deep] = spread(o), c = -cos(o.a), s = -sin(o.a), nu = max(1, Math.ceil(half / 0.3)), nw = max(1, Math.ceil(deep / 0.3)), h0 = ground.height(o.x, o.z);
  for (let i = -nu; i <= nu; i++) for (let j = -nw; j <= nw; j++) { const u = (i / nu) * half, w = (j / nw) * deep, x = o.x + c * u - s * w, z = o.z + s * u + c * w; if (!spot(x, z, rules) || abs(ground.height(x, z) - h0) > 0.12 + 0.35 * hypot(u, w)) return false; }
  const r = hypot(half, deep); return !laid.any(o.x, o.z, r + 3, p => hypot(p[0] - o.x, p[1] - o.z) < r + p[2] + (rules.apart ?? 0.5));
}
const lay = o => { list.push(o); laid.add([o.x, o.z, hypot(...spread(o)), o.kind]); return o; }, far = (kind, x, z, r) => !laid.any(x, z, r, p => p[3] === kind), facing = (dx, dz) => atan2(dx, -dz);

// The one large fir: the roundabout in which the laser saw a tree stand.
{ const seen = new Set();
  for (const p of roads.pieces) { if (!p.way || p.long > 70 || seen.has(p)) continue; const path = [p], from = p.way > 0 ? p.a : p.b; let cur = p.way > 0 ? p.b : p.a;
    for (let k = 0; k < 9 && cur !== from; k++) { const n = cur.out.find(o => !path.includes(o.e) && o.e.way === o.dir && o.e.long < 60); if (!n) break; path.push(n.e); cur = n.dir > 0 ? n.e.b : n.e.a; }
    const long = path.reduce((a, e) => a + e.long, 0); if (cur !== from || long > 75 || long < 40) continue; path.forEach(e => seen.add(e)); const xs = path.flatMap(e => [...e.x]), zs = path.flatMap(e => [...e.z]); rings.push([xs.reduce((a, b) => a + b) / xs.length, zs.reduce((a, b) => a + b) / zs.length, long / 6.283]); } }
for (const [x, z, r] of rings) { const t = treeAt.any(x, z, r * 0.4, t => t[2] > 8); if (t) lay({ kind: K.fir, x: t[0], z: t[1], a: 0, size: 0, own: 0.5 }); }

// Terraces: before the ground floors that are restaurants, as deep as there is room; a way in, and every door keeps its path.
let terraces = 0;
for (const q of shops) {
  if (q.what !== 3 || q.wide < 5) continue;
  const place = (u, w) => [q.x + q.c * u - q.s * w, q.z + q.s * u + q.c * w], W = q.wide / 2 - 0.25, h0 = ground.height(...place(0, 1.5)), rules = { open: 0, pave: 0.15, path: 0.15, house: 0.02, car: 2.6 };
  const good = (u, w) => { const p = place(u, w); return spot(...p, rules) && abs(ground.height(...p) - h0) < 0.75 && !laid.any(...p, 1.2); };
  let best = null;
  for (const D of [5, 4.4, 3.8, 3.2, 2.6]) for (const [a, b] of [[-W, W], [-W, W - 1.6], [-W + 1.6, W], [-W, 0.6], [-0.6, W]]) { // where a path or a door takes one side the terrace has the other
    if (b - a < 3.6 || (best && (b - a) * D <= best.much)) continue;
    let ok = true; for (let w = 0.5; ok && w <= D + 0.05; w += 0.25) for (let u = a; ok && u <= b + 0.2; u += 0.25) ok = good(min(u, b), min(w, D));
    if (ok) best = { D, a, b, much: (b - a) * D };
  }
  if (!best) continue;
  const { D, a, b } = best, n = max(3, round((b - a) / 1.7)), step = (b - a) / n, gate = 1 + floor(dice(q.x + q.z) * (n - 2)), out = facing(-q.s, q.c), side = k => facing(q.c * k, q.s * k);
  const board = (u, w, len, face) => { const [x, z] = place(u, w); lay({ kind: K.wall, x, z, a: face, size: len - 0.04, own: dice(x * 3 + z) }); };
  for (let i = 0; i < n; i++) if (i !== gate) board(a + (i + 0.5) * step, D, step, out);
  const m = max(1, round((D - 0.5) / 1.7)), t = (D - 0.5) / m; for (const [u, k] of [[a, -1], [b, 1]]) for (let i = 0; i < m; i++) board(u, 0.5 + (i + 0.5) * t, t, side(k));
  const along = max(1, round((b - a) / 3.1)), rows = D > 4 ? 2 : 1; for (let r = 0; r < rows; r++) for (let i = 0; i < along; i++) { const [x, z] = place(a + ((i + 0.5) / along) * (b - a) + (dice(i + q.x) - 0.5) * 0.3, rows > 1 ? 1.4 + r * 2 : D * 0.5 + 0.1); lay({ kind: K.parasol, x, z, a: dice(x + z) * 6.28, size: 0, own: dice(q.x * 7 + q.z) }); }
  terraces++;
}

// Along the main streets, both sides, a place every two and a half metres.
/** Metres from the middle of a road's lanes to where its asphalt ends; nx, nz: the way out. */
const half = (e, x, z, nx, nz) => { const q = measured(x, z, 3); if (!q || q.m.ring && hypot(x - q.m.ring.x, z - q.m.ring.z) < q.m.ring.outer) return e.wide / 2; const k = q.dx * nz - q.dz * nx; return abs(k) < 0.7 ? e.wide / 2 : max(e.wide / 2, abs(q.m.edge(q.s, sign(k)) - q.o)); };
const shown = new Set(roads.pieces.filter(e => { const i = e.n >> 1, q = measured(e.x[i], e.z[i], 3); return q?.m.walk && abs(q.dx * (e.x[i] - e.x[i - 1]) + q.dz * (e.z[i] - e.z[i - 1])) > 0.9 * e.step; })); // the measured streets are streets of shops too
const main = roads.pieces.filter(e => e.busy >= 0.75 || shown.has(e)).flatMap((e, id) => [-1, 1].flatMap(side => Array.from({ length: e.n }, (_, i) => { const o = Roads.spot(e, i * e.step, {}); return { e, id, side, i, s: i * e.step, x: o.x, z: o.z, dx: o.dx, dz: o.dz, nx: -o.dz * side, nz: o.dx * side, half: half(e, o.x, o.z, -o.dz * side, o.dx * side) }; }))).filter(p => lampAt.any(p.x, p.z, 40));
const off = (p, d) => [p.x + p.nx * d, p.z + p.nz * d], paved = p => { for (let d = p.half + 0.8; d < p.half + 6; d += 0.3) if (at(...off(p, d)).stone > 0.6) return true; return false; };
/** Behind the pavement, or behind the plough's bank where there is none: the nearest free place that looks to the road. */
function behind(p, kind, size, rules) { const from = paved(p) ? p.half + 3.6 : p.half + 1.7; for (let d = from; d < from + 4.6; d += 0.2) { const [x, z] = off(p, d), o = { kind, size, x, z, a: facing(-p.nx, -p.nz), own: dice(x * 5 + z * 3) }; if (room(o, rules)) return o; } return null; }
/** Between road and pavement, in the snow of the bank, clear of the wheels. */
function verge(p, kind, a) { for (const d of [0.75, 0.95, 1.15]) { const [x, z] = off(p, p.half + d), o = { kind, size: 0, x, z, a, own: dice(x * 5 + z * 3) }; if (room(o, { road: 0.42, pave: 0.1 })) return o; } return null; }
const each = (kind, gap, often, make) => { for (const p of main) { if (dice(p.id * 77 + p.side * 13 + p.i * 3.1 + kind * 1000) > often || !far(kind, p.x, p.z, gap)) continue; const o = make(p); if (o && far(kind, o.x, o.z, gap)) lay(o); } };

// The lamps. Beside the main streets the high ones with an arm over the road, nowhere closer than 20 m; everywhere else the low ones. Where a pavement runs along a main street stands a low one between two high ones, too.
const posted = triples(lamps, 3), tallAt = new Near([], 32), lampList = posted.map(([x, z]) => {
  let best = 14, a = 0, busy = 0; for (let r = 8; r < 24 && best === 14; r += 8) lanes.any(x, z, r + 6, p => { const d = hypot(p[0] - x, p[1] - z) - p[2]; if (d < best) (best = d), (a = facing(p[0] - x, p[1] - z)), (busy = p[3].busy); return false; });
  const own = measured(x, z); if (own?.m.walk) { const [u, v] = own.m.at(own.s, 0); (a = facing(u - x, v - z)), (busy = 1), (best = 0); }
  const kind = busy >= 0.74 && best < 5 && !tallAt.any(x, z, 20) ? HIGH : LOW; if (kind === HIGH) tallAt.add([x, z]); return { x, z, a, kind, size: 0, own: 0 };
});
let between = 0;
for (const free of [13.5, 12.2, 11]) for (const p of main) { if (!paved(p) || lampAt.any(...off(p, p.half + 0.95), free) || !tallAt.any(p.x, p.z, 24)) continue; const o = verge(p, K.hydrant, facing(-p.nx, -p.nz)); if (o && !lampAt.any(o.x, o.z, 11)) lampAt.add([o.x, o.z]), laid.add([o.x, o.z, 0.3, -1]), lampList.push({ ...o, kind: LOW }), between++; }
// Along the measured street each high post carries a pair of white globes too, half way up (the reference film, 3, 45, 60 and 75 s): a low lamp whose post stands inside the high one.
let pairs = 0; for (const l of lampList.slice()) if (l.kind === HIGH && measured(l.x, l.z)?.m.walk) lampList.push({ ...l, kind: LOW }), pairs++;
fs.writeFileSync('mountains/les-2-alpes/town/lamps.bin', pack(lampList));
console.log('lamps', lampList.length, 'high', lampList.filter(l => l.kind === HIGH).length, 'low ones between', between, 'globes on high posts', pairs);

// Signs first: they have the fewest places. "Give way" where a smaller road comes into a main one, on its right side, for whoever comes along it.
for (const n of roads.nodes.values()) {
  if (n.out.length < 3 || !lampAt.any(n.x, n.z, 45)) continue;
  const big = max(...n.out.map(o => o.e.busy)); if (big < 0.75) continue;
  for (const { e, dir } of n.out) {
    if (e.busy > big - 0.2 || e.long < 14 || e.way === dir || !far(K.give, n.x, n.z, 5)) continue; // way === dir: nobody comes out of there
    const w = max(...n.out.filter(o => o.e.busy === big).map(o => o.e.wide)) / 2;
    find: for (let s = w + 2; s < w + 9; s += 0.8) { const q = Roads.spot(e, dir > 0 ? s : e.long - s, {}), dx = -q.dx * dir, dz = -q.dz * dir; for (let d = 0.6; d < 4.2; d += 0.25) { const x = q.x - dz * (e.wide / 2 + d), z = q.z + dx * (e.wide / 2 + d), o = { kind: K.give, x, z, a: facing(-dx, -dz), size: 0, own: dice(x + z) }; if (room(o, { road: 0.4 })) { lay(o); break find; } } }
  }
}
// The white direction signs at the junctions of the larger roads.
for (const n of roads.nodes.values()) {
  const big = n.out.filter(o => o.e.busy >= 0.45); if (n.out.length < 3 || big.length < 2 || !big.some(o => o.e.busy >= 0.75) || !lampAt.any(n.x, n.z, 40) || !far(K.ways, n.x, n.z, 85)) continue;
  let best = null; for (let r = 5; r < 14 && !best; r += 0.7) for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.2832 + n.x, x = n.x + r * sin(a), z = n.z - r * cos(a), o = { kind: K.ways, x, z, a: facing(big[0].e.x[1] - big[0].e.x[0], big[0].e.z[1] - big[0].e.z[0]) + Math.PI / 2, size: 0, own: dice(x + 3 * z) }; if (room(o, { apart: 1.2, house: 1.2 })) { best = o; break; } }
  if (best) lay(best);
}
each(K.meter, 130, 0.5, p => (carAt.any(...off(p, p.half + 1), 11) ? behind(p, K.meter) : null));
each(K.box, 120, 0.5, p => behind(p, K.box, 0, { house: 0.5, path: 0.35, pave: 0.3, apart: 0.8 }));
// Round baskets: most beside a wooden box, some alone.
for (const p of main) if (far(K.basket, p.x, p.z, 95) && (laid.any(p.x, p.z, 11, q => q[3] === K.box) || dice(p.id * 31 + p.i) < 0.02)) { const o = behind(p, K.basket, 0, { pave: 0.3, house: 0.4 }); if (o && far(K.basket, o.x, o.z, 95)) lay(o); }
each(K.hydrant, 140, 0.4, p => behind(p, K.hydrant));
each(K.bin, 42, 0.35, p => (paved(p) || smallAt.any(p.x, p.z, 14) ? behind(p, K.bin) : null));
each(K.park, 110, 0.3, p => verge(p, K.park, facing(-p.dx * p.side, -p.dz * p.side))); // for whoever drives on that side: one drives on the right
// Rows of boulders as an edge, where the ground beside the street lies open: three to fourteen, no two alike, now and then one is missing.
let rows = 0; const boulders = new Map();
for (const e of new Set(main.map(p => p.e))) for (const side of [-1, 1]) {
  const id = roads.pieces.indexOf(e); let run = [], next = 0; const end = () => { if (run.length > 2) run.forEach(lay), rows++, boulders.set(id * 2 + side, run.length); run = []; };
  for (let s = 3; s < e.long - 3; s += 0.25) {
    if (s < next) continue; const o = Roads.spot(e, s, {}), p = { ...o, nx: -o.dz * side, nz: o.dx * side, half: half(e, o.x, o.z, -o.dz * side, o.dx * side) };
    if (wave(s / 26, id * 19 + side * 7 + 300) < 0.68 || run.length > 13 || !lampAt.any(p.x, p.z, 36)) { end(); if (run.length === 0 && s > next) next = s + 1; continue; }
    const size = 0.6 + 0.9 * dice(s * 7 + id) ** 1.7, away = (run.stone ??= paved(p)) ? 4.35 : 2.15, d = p.half + away + 0.25 * (dice(s + id * 3) - 0.5) + size * 0.2, [x, z] = off(p, d), b = { kind: K.boulder, x, z, a: dice(x * 9 + z) * 6.28, size, own: dice(x + z * 5) };
    if (wall(x, z) > 1.8 && room(b, { apart: 0.06, pave: 0.15, path: 0.2, open: 2.5 }) && !run.some(q => hypot(q.x - x, q.z - z) < (q.size + size) / 2 + 0.05)) { run.push(b); next = s + size + 0.2 + 0.7 * dice(s * 3 + 11); if (dice(s * 13 + id) > 0.93) next += 1.6; } else if (run.length && s > next + 1.5) { end(); }
  }
  end();
}
list.sort((a, b) => floor(a.x / 24) * 4096 + floor(a.z / 24) - floor(b.x / 24) * 4096 - floor(b.z / 24));
fs.writeFileSync('mountains/les-2-alpes/town/things.bin', pack(list));
console.log(Object.entries(K).map(([n, k]) => `${n} ${list.filter(o => o.kind === k).length}`).join(', '), '; restaurants', shops.filter(q => q.what === 3).length, 'terraces', terraces, 'rows of boulders', rows, 'roundabouts', rings.length, 'file', 12 * list.length);
