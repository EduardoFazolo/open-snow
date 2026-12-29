// Where cars drive and people walk in the snow of the streets: mountains/les-2-alpes/town/ways.bin, read by src/snow/street.js. node tools/resort/ways.mjs <raw>
// <raw>/vector/troncon_de_route.json: the real roads with their widths (IGN BD TOPO, `python3 tools/fetch_data.py <raw> vector`). The paths follow the house
// walls and lead out of every door of mountains/les-2-alpes/town/street.f32. Run it again after streets.mjs or a new bake of the houses.
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { pack, under, inside } from '../../src/snow/ways.js';
import { smooth as soft, thin, winter } from './lines.mjs';
import { STREETS, fitted, lampsOut, lay, measured, parkedIn, reach } from './measured.mjs';
const raw = process.argv[2], { hypot, max, min, abs, floor, round, cos, sin, sign } = Math;
const read = n => fs.readFileSync(n), floats = n => new Float32Array(new Uint8Array(read(n)).buffer);
const meta = JSON.parse(read('data/baked/terrain.json')), ground = new Ground(meta, floats('data/baked/height_2m.f32'), read('data/baked/control_4m.rgba')), lamps = lampsOut(floats('data/baked/lamps.f32')), boxes = floats('data/baked/buildings.box.f32'); let things = floats('mountains/les-2-alpes/town/street.f32');

const grid = (list, size, reach, xz) => { const m = new Map(); list.forEach((v, i) => { const [x, z] = xz(v), r = reach(v); for (let a = floor((x - r) / size); a <= floor((x + r) / size); a++) for (let b = floor((z - r) / size); b <= floor((z + r) / size); b++) { const k = a * 65536 + b; m.has(k) ? m.get(k).push(v) : m.set(k, [v]); } }); return (x, z) => m.get(floor(x / size) * 65536 + floor(z / size)) ?? []; };
const houses = []; for (let i = 0; i < boxes.length; i += 6) houses.push([...boxes.subarray(i, i + 5)]);
const housesAt = grid(houses, 20, h => hypot(h[3], h[4]) + 14, h => h), lampsAt = grid(Array.from({ length: lamps.length / 3 }, (_, i) => [lamps[3 * i], lamps[3 * i + 2]]), 50, () => 45, l => l);
/** Metres to the nearest house wall, up to 14. */
const wall = (x, z) => housesAt(x, z).reduce((m, [hx, hz, a, w, d]) => { const c = cos(a), s = sin(a), dx = x - hx, dz = z - hz, u = abs(dx * c + dz * s) - w, v = abs(dz * c - dx * s) - d; return min(m, max(u, v) < 0 ? max(u, v) : hypot(max(u, 0), max(v, 0))); }, 14);

const dice = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - floor(v); }, wave = (s, seed) => { const i = floor(s), t = s - i, k = t * t * (3 - 2 * t); return dice(i + seed) * (1 - k) + dice(i + 1 + seed) * k; };
const segments = [], roads = [], avenues = []; // avenues: the main streets in one piece each, for their pavements; `own`: which of the roads they are
for (const f of JSON.parse(read(raw + '/vector/troncon_de_route.json'))) {
  const p = f.properties, kind = p.nature ?? ''; if (!['chaussée', 'Rond-point', 'Bretelle'].some(k => kind.includes(k)) || +p.position_par_rapport_au_sol < 0) continue;
  const { wide, bare } = winter(p), lanes = wide >= 5 && p.sens_de_circulation === 'Double sens' ? 2 : 1, main = +p.importance <= 3 && p.urbain && wide >= 6.5, ring = kind.includes('Rond-point');
  for (const line of f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]) {
    const q = line.map(c => [c[0] - 952000, 6439000 - c[1]]), first = roads.length;
    for (const { pts, wide: w, m, arm, ring: round } of fitted(q)) {
      if (!m) roads.push({ wide, lanes, bare, main, ring, pts: soft(pts, 4, 4) });
      else roads.push({ wide: w, lanes: w >= 5 && !round && p.sens_de_circulation === 'Double sens' ? 2 : 1, bare: m.bare, small: !bare, main: main && !m.walk, ring: !!round, arm, m, pts: round ? pts : soft(pts, 4, 4) }); // measured on the photo; a street read by eye has its own paths
    }
    for (const r of roads.slice(first)) r.line = first; // pieces of one line: who walks beside them goes on from one to the next
    if (!main || !roads[first]?.main) continue;
    const own = new Set(roads.slice(first).map((_, i) => first + i)), whole = roads.length - first === 1 ? roads[first] : { ...fitted(q, true)[0], ring, main }; avenues.push(roads.length - first === 1 ? { ...whole, own } : { ...whole, wide, own, pts: soft(whole.pts, 4, 4) });
  }
}
/** Metres from the middle of an avenue to the end of its asphalt: as read there, else half its width. */
const edgeOf = (r, x, z, nx, nz) => { if (!r.m) return r.wide / 2; const { s } = r.m.on(x, z), l = r.m.lane(s); return r.m.known(s) ? reach({ m: r.m, wide: l ? l[3] - l[2] : r.wide }, x, z, nx, nz) : r.wide / 2; };
const put = (pts, kind, wide, bare = 0) => { const q = thin(pts); for (let i = 1; i < q.length; i++) segments.push([...q[i - 1], ...q[i], kind, wide, bare]); };
for (const r of roads) put(r.pts, r.lanes, r.wide, r.bare);
/** Pieces end to end that overlap by a metre at every bend: with square ends they would gape there. */
const overlap = (pts, kind, wide, bare) => { const q = thin(pts); for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / L, z = (b[1] - a[1]) / L, u = i > 1 ? 1 : 0, v = i < q.length - 1 ? 1 : 0; segments.push([a[0] - x * u, a[1] - z * u, b[0] + x * v, b[1] + z * v, kind, wide, bare]); } };
const yards = []; for (const m of STREETS) lay(m, (pts, pairs, wide, bare) => { if (bare === 2) overlap(pts, pairs, wide, bare), yards.push(...segments.slice(-1)); else put(pts, pairs, wide, bare); });
// Along the main streets of the villages runs a pavement of stone setts, swept clear, behind the bank of the plough (docs/VILLAGE.md): 2.5 m wide, nearer to the road where a house stands close, none where there is no room for it.
// It stops at side streets where cars drive on snow and goes on over bare ones: there it is a zebra crossing.
const PAVE = 2.5, BANK = 1.6, roadsAt = grid(roads.flatMap((r, id) => r.pts.slice(1).map((b, i) => [...r.pts[i], ...b, r, id])), 24, ([a, b, c, d]) => hypot(c - a, d - b) / 2 + 10, ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2]);
const to = ([ax, az, bx, bz], x, z) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez || 1, t = min(max(((x - ax) * ex + (z - az) * ez) / l, 0), 1); return hypot(x - ax - t * ex, z - az - t * ez); };
const beside = (x, z, dx, dz, own) => roadsAt(x, z).every(s => { const [a, b, c, d, r, id] = s, far = to(s, x, z) - r.wide / 2, L = hypot(c - a, d - b) || 1, along = abs((c - a) * dx + (d - b) * dz) / L; return own.has(id) ? far > PAVE / 2 - 0.1 : r.bare && along < 0.6 ? true : far > PAVE / 2 + 0.2; });
const seen = STREETS.filter(m => m.bare && !m.walk).flatMap(m => m.zebra.map(([a, u, b, v]) => m.at((a + b) / 2, (u + v) / 2)));
const paved = [], ends = [], laid = new Map(), zebra = []; let stones = 0;
avenues.forEach((r, id) => {
  const line = soft(r.pts, 2, 0), n = line.length, mid = r.ring && n > 4 ? line.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]) : null;
  const far = r.m ? 10 : 5; // over how many places the way beside it is drawn soft: an edge that was read changes in steps
  for (const side of [-1, 1]) {
    let run = []; const got = Array(n).fill(0), end = () => {
      const o = run.map((p, i) => { let a = 0, m = 0; for (let k = max(0, i - far); k <= min(run.length - 1, i + far); k++) (a += run[k].o), m++; return min(a / m, p.o + 0.15); }), q = run.map((p, i) => [p.x + p.nx * o[i], p.z + p.nz * o[i]]);
      if (q.length > 4) { let part = []; const fine = [...soft(q, 0.5, 2), null], done = () => { if (part.length > 16) { put(part, 0, PAVE, 1); paved.push(part); ends.push([part[0], part[2]], [part.at(-1), part.at(-3)]); stones += part.length / 2; } part = []; };
        fine.forEach((p, i) => { if (!p) return done(); const a = fine[max(0, i - 1)], b = fine[i + 1] ?? p, L = hypot(b[0] - a[0], b[1] - a[1]) || 1; wall(...p) > PAVE / 2 + 0.05 && beside(...p, (b[0] - a[0]) / L, (b[1] - a[1]) / L, r.own) ? part.push(p) : done(); });
        run.forEach((p, i) => (got[p.i] = o[i])); }
      run = []; };
    line.forEach(([x, z], i) => {
      const a = line[max(0, i - 1)], b = line[min(n - 1, i + 1)], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side, h = ground.height(x, z), edge = edgeOf(r, x, z, nx, nz), top = edge + BANK + PAVE / 2;
      let o = 0; for (let k = top; k > edge + PAVE / 2 + 0.1; k -= 0.1) if (wall(x + nx * k, z + nz * k) > PAVE / 2 + 0.1) { o = k; break; }
      const px = x + nx * o, pz = z + nz * o;
      if (!o || (mid && nx * (mid[0] - x) + nz * (mid[1] - z) > 0) || !lampsAt(x, z).some(l => hypot(l[0] - x, l[1] - z) < 32) || wall(x, z) > 13.9 && wall(x + nx * 12, z + nz * 12) > 13.9 || ground.surface(px, pz, 0) > 0.25 || abs(ground.height(px, pz) - h) > 0.085 * max(o, 6.5)) return end(); // no steeper across: behind a row of parked cars it lies further out
      run.push({ x, z, nx, nz, o, i });
    });
    end(); laid.set(id + side * 0.25, got);
  }
  // Across: where a side street comes in, else every 90 m or so between houses.
  const L = [laid.get(id - 0.25), laid.get(id + 0.25)]; let last = -30;
  for (let i = 4; i < n - 4; i++) {
    if (!L[0][i] || !L[1][i] || i - last < 45 || r.ring) continue;
    const [x, z] = line[i], dx = line[i + 1][0] - line[i - 1][0], dz = line[i + 1][1] - line[i - 1][1], l = hypot(dx, dz), nx = -dz / l, nz = dx / l, left = L[0][i] - 0.65, right = L[1][i] - 0.65; // to the pavement on either side, which need not lie equally far out
    if (seen.some(q => hypot(q[0] - x, q[1] - z) < 14)) continue; // the photo shows one near by
    const others = roadsAt(x, z).filter(s => !r.own.has(s[5])), near = min(99, ...others.map(s => to(s, x, z) - s[4].wide / 2)); if (near < r.wide / 2 + 2 || (near > r.wide / 2 + 9 && i - last < 60)) continue;
    const from = [x - nx * left, z - nz * left], till = [x + nx * right, z + nz * right]; put([from, till], 0, PAVE, 1); last = i; zebra.push([...from, ...till]);
  }
});
// Where people walk in the measured streets, as far as the houses leave room.
const main2 = [], before = grid(paved.flat(), 12, () => 6, p => p); for (const m of STREETS) {
  if (!m.bare) continue;
  for (const [kind, line] of m.paths) {
    const pts = line.slice(1).flatMap(([s, o], i) => { const [a, u] = line[i], n = Math.ceil(max(abs(s - a), abs(o - u)) / 0.5); return Array.from({ length: n + (i === line.length - 2 ? 1 : 0) }, (_, k) => m.at(a + ((s - a) * k) / n, u + ((o - u) * k) / n)); });
    let part = []; const done = () => { if (part.length > 3) { put(soft(part, 0.5, 2), 0, PAVE, kind === 'tar' ? 3 : 1); if (part.length > 16) paved.push(part), ends.push([part[0], part[2]], [part.at(-1), part.at(-3)]), main2.push(part); stones += part.length / 2; } part = []; };
    for (const p of pts) wall(...p) > PAVE / 2 + 0.05 && !before(...p).some(q => hypot(q[0] - p[0], q[1] - p[1]) < PAVE + 0.4) ? part.push(p) : done(); done(); // where the general rule has a pavement already, that one stands
  }
  for (const [a, u, b, v] of m.zebra) {
    // One goes on through the bank to the pavement behind it.
    const to = (s, o, side) => { if (!m.walk) for (let d = 0; d < 7; d += 0.25) { const p = m.at(s, o + side * d); if (before(...p).some(q => hypot(q[0] - p[0], q[1] - p[1]) < 0.5)) { if (d) put([m.at(s, o), p], 0, PAVE, 1); return p; } } return m.at(s, o); };
    zebra.push([...to(a, u, -1), ...to(b, v, 1)]);
  }
}
const pavedAt = grid(paved.flat(), 12, () => 6, p => p), stone = (x, z) => pavedAt(x, z).reduce((m, p) => min(m, hypot(p[0] - x, p[1] - z)), 9) - PAVE / 2; // metres from the edge of the nearest pavement
// What stood there makes room: cars park between road and pavement, half on the snow, never on a crossing; benches, signs and racks go behind it. (mountains/les-2-alpes/town/street.f32 is changed in place; a second run finds nothing left to move.)
// In the measured streets they stand in the bays that are painted there: those the list has already, then as many more as are missing.
{ const old = []; for (let i = 0; i < things.length; i += 9) if ((things[i] === 1 || things[i] === 7) && measured(things[i + 1], things[i + 3])) old.push(i);
  const more = []; let k = 0; for (const [x, z, c, s, kind] of STREETS.flatMap(parkedIn)) { if (wall(x, z) < 1.6 || stone(x, z) < 0.5) continue; const row = [kind, x, ground.height(x, z), z, c, s, 1, 1, 1]; k < old.length ? things.set(row, old[k]) : more.push(...row); k++; }
  for (; k < old.length; k++) things[old[k] + 1] = 1e5; // more cars than bays
  const all = new Float32Array(things.length + more.length); all.set(things), all.set(more, things.length), (things = all); }
const from5 = i => [things[i + 1], things[i + 3]], isCar = i => things[i] === 1 || things[i] === 7, stand = new Set(), inYard = (x, z, more = 0.4) => { const q = measured(x, z); return !!q && abs(q.o) < abs(q.m.edge(q.s, sign(q.o) || 1)) + more; }; let moved = 0;
for (let i = 0; i < things.length; i += 9) if (isCar(i)) stand.add(i);
for (let i = 0; i < things.length; i += 9) {
  const [x, z] = from5(i), car = isCar(i), other = [2, 3, 4].includes(things[i]); if (!(car && stone(x, z) < 0.5) && !(other && (stone(x, z) < 0.3 || inYard(x, z)))) continue;
  const own = measured(x, z); if (own) { if (!car) { const side = sign(own.o) || 1; let o = abs(own.m.edge(own.s, side)) + 0.7, p; while ((stone(...(p = own.m.at(own.s, o * side))) < 0.4 || wall(...p) < 0.4) && o < 18) o += 0.25; if (o < 18) [things[i + 1], things[i + 3]] = p; else things[i + 1] = x + 1e5; moved++; } continue; }
  const s = roadsAt(x, z).filter(s => s[4].main).sort((a, b) => to(a, x, z) - to(b, x, z))[0]; if (!s) { if (car) (things[i + 1] = x + 1e5), stand.delete(i), moved++; continue; }
  const [ax, az, bx, bz, r] = s, L = hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L, u = (x - ax) * dx + (z - az) * dz, side = sign((x - ax) * -dz + (z - az) * dx) || 1, off = car ? r.wide / 2 + 0.95 : r.wide / 2 + BANK + PAVE + 0.55;
  const at = v => [ax + dx * v - dz * side * off, az + dz * v + dx * side * off], fits = ([px, pz]) => !car || (stone(px, pz) >= 0.5 && zebra.every(q => to(q, px, pz) > 4.6) && ![...stand].some(j => j !== i && hypot(things[j + 1] - px, things[j + 3] - pz) < 5.6) && wall(px, pz) > 1.2);
  let best = null; for (let k = 0; k < 30 && !best; k += 1.5) for (const v of [u + k, u - k]) if (!best && fits(at(v))) best = at(v);
  if (!best) { things[i + 1] = x + 1e5; stand.delete(i); moved++; continue; } // no room at all: it is gone
  [things[i + 1], things[i + 3]] = best; moved++;
  if (car) { const k = sign(things[i + 4] * dx + things[i + 5] * dz) || 1; things[i + 4] = dx * k; things[i + 5] = dz * k; }
}
let walks = 0;
for (const parts of Map.groupBy(roads.filter(r => !r.arm), r => r.line).values()) for (const side of [-1, 1]) {
  // Along the houses: a metre and a half from their walls where these stand near the street, else at its edge; none where nothing is built.
  let run = []; const end = () => { if (run.length > 4) { const o = run.map((p, i) => { let a = 0, n = 0; for (let k = max(0, i - 4); k <= min(run.length - 1, i + 4); k++) (a += run[k].o), n++; return a / n; }); const line = run.map((p, i) => [p.x + p.nx * o[i], p.z + p.nz * o[i]]); for (let part = [], i = 0; i <= line.length; i++) { const p = line[i]; if (p && wall(...p) > 0.7 && stone(...p) > 0.6) part.push(p); else { if (part.length > 4) put(soft(part, 2.5, 3), 0, 2), (walks += part.length * 3); part = []; } } } run = []; };
  for (const { pts, wide, bare, m, ring } of parts) for (let line = soft(pts, 3, 0), i = run.length && line.length > 2 ? 1 : 0; i < line.length; i++) {
    const [x, z] = line[i], a = line[max(0, i - 1)], b = line[min(line.length - 1, i + 1)], L = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * side, nz = ((b[0] - a[0]) / L) * side, half = reach({ m, wide, ring }, x, z, nx, nz), edge = half + (bare ? 1.9 : -0.2), least = half + (bare ? 0.6 : -0.2); // beside a bare road they walk behind the bank the plough left
    if (!lampsAt(x, z).some(l => hypot(l[0] - x, l[1] - z) < 45)) { end(); continue; }
    let o = edge, near = false; for (let d = least; d < half + 9; d += 0.25) if (wall(x + nx * d, z + nz * d) < 1.5) { near = true; o = max(least, d - 0.25); break; }
    if (!near && wall(x + nx * (half + 5), z + nz * (half + 5)) > 10) { end(); continue; }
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
// Round posts with a rope from one to the next, between the bank and the pavement (docs/VILLAGE.md): in stretches, none before a crossing, a door's path, a parked car or a lamp. mountains/les-2-alpes/town/posts.bin: x, z as floats, in order;
// two that stand less than 3.1 m apart have the rope between them (src/resort/avenue.js).
const posts = []; paved.forEach((part, id) => {
  if (main2.includes(part)) return; // below
  const line = soft(part, 0.5, 2); let next = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, z] = line[i], dx = line[i + 1][0] - line[i - 1][0], dz = line[i + 1][1] - line[i - 1][1], L = hypot(dx, dz) || 1; if (i < next) continue;
    const r = roadsAt(x, z).filter(s => s[4].main).sort((a, b) => to(a, x, z) - to(b, x, z))[0]; if (!r) continue;
    // The side of the pavement that looks to the road.
    const k = to(r, x - dz / L, z + dx / L) < to(r, x + dz / L, z - dx / L) ? 1 : -1, px = x - (dz / L) * k * (PAVE / 2 + 0.16), pz = z + (dx / L) * k * (PAVE / 2 + 0.16);
    if (wave(i / 90, id * 31 + 700) < 0.42 || stone(px, pz) < 0.05 || inYard(px, pz, 0.35) || zebra.some(q => to(q, px, pz) < 2.3) || [...stand].some(j => hypot(things[j + 1] - px, things[j + 3] - pz) < 3.1) || lampsAt(px, pz).some(l => hypot(l[0] - px, l[1] - pz) < 0.45) || roadsAt(px, pz).some(s => to(s, px, pz) < s[4].wide / 2 + (s[5] === r[5] ? 0.9 : 0.5)) || segments.some(s => !s[4] && !s[6] && to(s, px, pz) < 1.3)) continue;
    posts.push(px, pz); next = i + 5; // every two metres and a half
  }
});
for (const m of STREETS) for (const [s0, s1, o] of m.posts) for (let s = s0; s <= s1; s += 2.6) {
  const [x, z] = m.at(s, o); if (stone(x, z) < 0.05 && !m.walk || zebra.some(q => to(q, x, z) < 1.9) || lampsAt(x, z).some(l => hypot(l[0] - x, l[1] - z) < 0.45) || segments.some(q => !q[4] && !q[6] && to(q, x, z) < 1.3)) continue;
  posts.push(x, z);
}
// What the plough leaves beside a bare road: a bank of old, lumpy snow, one lump every two metres or so; none where a road or a door's path comes in, before a wall, on a run or where a car stands.
// mountains/les-2-alpes/town/banks.bin, twelve bytes each: x, z as floats, then its heading (256 to the turn; the road lies on its left), how broad and how high (50 to the metre), and a number of its own. Sorted into squares of 24 m. Read by src/resort/banks.js.
const across = grid(segments, 24, ([a, b, c, d]) => hypot(c - a, d - b) / 2 + 6, ([a, b, c, d]) => [(a + c) / 2, (b + d) / 2]), cars = []; for (let i = 0; i < things.length; i += 9) if (things[i] === 1 || things[i] === 7) cars.push([things[i + 1], things[i + 3], things[i + 4], things[i + 5]]);
// How far a place is from a car's outline: 4.5 m long, 1.9 wide. A bank runs on before the noses of parked cars, close up to them.
const bumper = (c, x, z) => { const X = x - c[0], Z = z - c[1], a = abs(X * c[2] + Z * c[3]) - 2.25, b = abs(X * c[3] - Z * c[2]) - 0.95; return max(a, b) < 0 ? max(a, b) : hypot(max(a, 0), max(b, 0)); };
const carsAt = grid(cars, 24, () => 6, c => c), built = grid(houses, 60, h => 60 + max(h[3], h[4]), h => h), banks = [];
// They are low and narrow (the reference walk: ankle to knee high, half a metre to a metre and a half across) and change along the way; only where roads meet and on roundabouts the plough pushes real heaps together.
// Beside a small street that only the reader calls bare (`small`) they lie in single stretches: these are many kilometres, and banks.bin is loaded by the game.
const meets = new Map(), knot = ([x, z]) => round(x) + ' ' + round(z); for (const r of roads) for (const e of [r.pts[0], r.pts.at(-1)]) meets.set(knot(e), [...(meets.get(knot(e)) ?? []), [e, r]]);
const corners = grid([...meets.values()].filter(l => l.length > 2 && l.some(([, r]) => r.bare)).map(l => l[0][0]), 24, () => 17, c => c), heaped = (x, z, r) => r.ring || corners(x, z).some(c => hypot(c[0] - x, c[1] - z) < 17);
let from = 0;
for (const r of roads) if (++from && r.bare && !r.arm) for (const side of [-1, 1]) {
  const line = soft(r.pts, 1.15, 0); let next = 0;
  for (let i = 1; i < line.length - 1; i++) {
    if (i < next) continue;
    const [x, z] = line[i], dx = line[i + 1][0] - line[i - 1][0], dz = line[i + 1][1] - line[i - 1][1], L = hypot(dx, dz) || 1, nx = (-dz / L) * side, nz = (dx / L) * side, s = i * 1.15 + (side > 0 ? 500 : 0), seed = from * 37,
      big = heaped(x, z, r) && wave(s / 7, seed + 7000) > 0.62, wide = big ? 0.95 : 0.46 + 0.4 * wave(s / 8, seed), half = reach(r, x, z, nx, nz), off = half + max(wide * 0.86 - 0.12, 0.42), px = x + nx * off, pz = z + nz * off, near = built(px, pz).length > 0 || lampsAt(px, pz).length > 0;
    next = i + 2;
    if (!near || wall(px, pz) < wide + 0.25 || ground.surface(px, pz, 0) > (r.m ? 0.45 : 0.25) || [-1.3, 0, 1.3].some(v => carsAt(px, pz).some(c => bumper(c, px + (dx / L) * v, pz + (dz / L) * v) < wide * 0.62)) || wave(s / 17, seed + 9000) < (r.small ? 0.68 : 0.12) || stone(px, pz) < (r.m ? 0.26 : wide * 0.62) || ends.some(([a, b]) => { const u = (px - a[0]) * (a[0] - b[0]) + (pz - a[1]) * (a[1] - b[1]), d = hypot(px - a[0], pz - a[1]); return d < 7 && u > 0; })) continue; // where a pavement ends they walk on over the road's edge
    // Whatever else is driven or walked here keeps its way: other roads with their whole width, paths where they cross.
    if (across(px, pz).some(([ax, az, bx, bz, pairs, w, what]) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez || 1, t = min(max(((px - ax) * ex + (pz - az) * ez) / l, 0), 1), d = hypot(px - ax - t * ex, pz - az - t * ez), along = abs(ex * dx + ez * dz) / Math.sqrt(l) / L; return what > 1 ? false : pairs ? d < w / 2 + 0.3 + (along < 0.9 ? 0.9 : 0) : along < 0.8 && d < 1.5; })) continue;
    if (r.m && !r.ring && inYard(px, pz, 0.15)) continue;
    banks.push({ x: px, z: pz, a: Math.atan2(dx * side, -dz * side) + (dice(s + seed) - 0.5) * 0.24, wide: wide * (0.85 + 0.3 * dice(s + seed + 1)), high: big ? 0.6 + 0.4 * dice(s + seed + 2) : 0.13 + 0.26 * wave(s / 6, seed + 4000) ** 1.5 * (0.7 + 0.6 * dice(s + seed + 2)), own: dice(s + seed + 3) });
  }
}
const bytes = pack(segments, meta);
fs.writeFileSync('mountains/les-2-alpes/town/ways.bin', bytes);
// Last look, as the game sees it: none on a road, none beyond the map.
const map = under(new ArrayBuffer((meta.width >> 2) * (meta.height >> 2) * 8), bytes.buffer, meta), lie = banks.filter(b => { const { bare } = inside(map, meta, b.x, b.z); return bare < -0.05 && bare > -3; }), square = b => floor(b.x / 24) * 4096 + floor(b.z / 24);
for (let i = posts.length - 2; i >= 0; i -= 2) { const { bare, stone } = inside(map, meta, posts[i], posts[i + 1]); if (bare > -0.22 || stone > -0.02) posts.splice(i, 2); }
fs.writeFileSync('mountains/les-2-alpes/town/posts.bin', new Float32Array(posts));
for (let i = 0; i < things.length; i += 9) if (isCar(i) && inside(map, meta, ...from5(i)).stone > -0.42) things[i + 1] += 1e5;
fs.writeFileSync('mountains/les-2-alpes/town/street.f32', things);
lie.sort((a, b) => square(a) - square(b));
const heaps = new DataView(new ArrayBuffer(12 * lie.length));
lie.forEach((b, i) => { heaps.setFloat32(12 * i, b.x, true); heaps.setFloat32(12 * i + 4, b.z, true); [((b.a / (2 * Math.PI)) * 256 + 512) & 255, min(round(b.wide * 50), 255), min(round(b.high * 50), 255), floor(b.own * 256)].forEach((v, k) => heaps.setUint8(12 * i + 8 + k, v)); });
fs.writeFileSync('mountains/les-2-alpes/town/banks.bin', new Uint8Array(heaps.buffer));
console.log('roads', roads.length, 'walks', walks, 'm, doors', doors, 'pieces', segments.length, 'file', bytes.length, 'pavement', round(stones), 'm, zebra crossings', zebra.length, 'posts', posts.length / 2, 'things moved', moved, 'bare km', (segments.filter(s => s[6] && s[4]).reduce((a, s) => a + hypot(s[2] - s[0], s[3] - s[1]), 0) / 1000).toFixed(1), 'lumps of the plough', lie.length);
