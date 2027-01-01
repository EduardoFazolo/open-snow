// What the people in the village do besides walking (src/people/errands.js), in the real streets, with the cars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Street, roads, onto } from '../src/people/street.js';
import { crossings } from '../src/people/errands.js';
import { Cars, Roads } from '../src/people/cars.js';
import { Town } from '../src/people/town.js';
import { trade } from '../src/resort/architecture.js';
import { under, heaps, inside, pavements, trodden } from '../src/snow/ways.js';
import { read as bankfile } from '../src/resort/bankfile.js';
import { points, read as lampfile } from '../src/resort/lampfile.js';
import { dice, none, read } from './street.town.js';

const f = n => new Float32Array(read(n)), real = existsSync('data/baked/roads_4m.rg8');
/** The village as people.js puts it together, on flat ground. */
function village() {
  const boxes = f('data/baked/buildings.box.f32'), lamps = points(lampfile(read('mountains/les-2-alpes/town/lamps.bin'))), v = f('data/baked/buildings.v.f32'), meta = JSON.parse(readFileSync('data/baked/terrain.json')), bg = new Map(), panes = [];
  for (let i = 0; i < boxes.length; i += 6) { const q = Math.hypot(boxes[i + 3], boxes[i + 4]) + 16; for (let x = Math.floor((boxes[i] - q) / 40); x <= (boxes[i] + q) / 40; x++) for (let z = Math.floor((boxes[i + 1] - q) / 40); z <= (boxes[i + 1] + q) / 40; z++) { const k = x * 4096 + z; bg.has(k) ? bg.get(k).push(i) : bg.set(k, [i]); } }
  for (let a = 0; a < v.length; a += 10) {
    const c = v[a + 5], s = -v[a + 3], L = v[a + 16], n = Math.max(1, Math.round(L / 2.8));
    if (v[a + 8] !== 0 || v[a + 6] !== 0 || v[a + 7] >= 0 || !trade(v[a + 4], L, v[a + 27], v[a] + c * L * 0.5, v[a + 2] + s * L * 0.5, -s)) continue;
    for (let j = 0; j < n; j++) { const u = ((j + 0.5) * L) / n; panes.push({ x: v[a] + c * u, z: v[a + 2] + s * u, dx: -s, dz: c }); }
  }
  const lanes = under(read('data/baked/lanes_8m.f32'), new Uint8Array(read('mountains/les-2-alpes/town/ways.bin')), meta), near = pavements(lanes, meta), paved = (x, z) => (near(x, z) ? inside(lanes, meta, x, z).stone : -99);
  const resort = { data: JSON.parse(readFileSync('data/baked/resort.json')), boxes, trees: [], bg, masts: [], panes, cellAt: () => null, t: { bareness: (x, z) => inside(lanes, meta, x, z).bare, heaps: (x, z) => heaps(lanes, meta, x, z) } }, things = f('mountains/les-2-alpes/town/street.f32');
  const town = new Town(resort, { height: () => 0, sample: () => ({ y: 0, gx: 0, gz: 0 }), paved, trod: (x, z) => trodden(lanes, meta, x, z) }, { lamps, things, banks: bankfile(read('mountains/les-2-alpes/town/banks.bin')) }), r = roads({ data: new Uint8Array(read('data/baked/roads_4m.rg8')), w: 4500, h: 4000, west: -9000, north: -8000 }, lamps);
  return { town, roads: r, paved, things };
}
test('every crossing has two ends, on two sides of a road', { skip: !real }, () => {
  const { town, roads: r, paved } = village();
  onto(r.lines, paved, town.trod);
  const all = crossings(r.lines, paved, r.way);
  console.log('errands: crossings', all.length);
  assert.ok(all.length >= 12);
  // No way may still know of a crossing that was dropped: whoever came by there stopped the whole village.
  for (const l of r.lines) for (const e of l.zebra) assert.ok(all.includes(e.c) && e.c.ends.length === 2);
  for (const c of all) {
    assert.ok(c.half > 3 && c.half < 7, `${c.half}`);
    for (const e of c.ends) { const x = e.l.x[Math.round(e.s / e.l.step)] - c.x, z = e.l.z[Math.round(e.s / e.l.step)] - c.z; assert.ok((x * c.fx + z * c.fz) * e.side > c.half - 0.5 && Math.abs(x * c.fz - z * c.fx) < 3); }
  }
});
test('they look into shops and cross where the crossing is; cars wait for them, and nobody is run over', { skip: !real }, () => {
  const v = village(), s = new Street({ ...v.town, roads: v.roads, rnd: dice(5) }), parked = [];
  for (let i = 0; i < v.things.length; i += 9) if (v.things[i] === 1 || v.things[i] === 7) parked.push({ x: v.things[i + 1], y: 0, z: v.things[i + 3], yaw: Math.atan2(v.things[i + 4], -v.things[i + 5]), half: 2.1, still: true, vx: 0, vz: 0 });
  const cars = new Cars({ roads: new Roads(read('mountains/les-2-alpes/town/drive.bin')), height: () => 0, free: v.town.free, parked, rnd: dice(9) }), eye = { x: -6050, y: 2, z: -240 }, dt = 1 / 30;
  s.comes = (x, z) => cars.comes(x, z), s.errands.lets = c => cars.lets(c), s.cars = () => cars.list;
  let looks = 0, over = 0, waited = 0, most = 0, hit = 0, jump = 0, held = 0, turn = 0, first = 0, n = 0, stood = 0, astray = 0, long = 0;
  const last = new Map(), was = new Map(), since = new Map();
  for (let i = 0; i < 30 * 420; i++) {
    s.update(dt, eye, null, 17, none);
    cars.update(dt, eye, null, 17, s.close.concat(s.errands.asks), none);
    for (const g of s.groups) {
      const old = was.get(g) ?? 'walk';
      if (g.state !== old) {
        looks += g.state === 'look', over += old === 'zebra' && g.stage === 2;
        if (old === 'zebra') (waited += (g.off ?? i) - since.get(g)), (most = Math.max(most, ((g.off ?? i) - since.get(g)) * dt));
        since.set(g, i), was.set(g, g.state), (g.off = null);
      }
      if (g.state === 'zebra' && g.stage === 2 && !g.off) g.off = i;
      if (g.state === 'zebra') long = Math.max(long, (i - since.get(g)) * dt);
    }
    for (const c of cars.list) held += c.lets && c.v < 0.3, first += c.v < 0.3;
    for (const p of s.close) {
      const w = last.get(p);
      n++, (stood += p.aim?.there === true);
      if (w && w.g === p.g && w.look === p.look) (jump = Math.max(jump, Math.hypot(p.x - w.x, p.z - w.z) / dt)), (turn = Math.max(turn, Math.abs(p.yaw - w.yaw) / dt));
      last.set(p, { x: p.x, z: p.z, yaw: p.yaw, g: p.g, look: p.look });
      if (p.aim && v.paved(p.x, p.z) < -1.2 && p.g.state === 'zebra') astray++;
      for (const c of cars.list) { const dx = p.x - c.x, dz = p.z - c.z, fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw); hit += Math.abs(dx * fx + dz * fz) < c.half && Math.abs(dx * fz - dz * fx) < 0.95; }
    }
  }
  console.log('errands: windows', looks, 'panes', v.town.panes.length, 'share of the time at one', (stood / n).toFixed(2), '; over the road', over, 'waited', ((waited * dt) / over).toFixed(1), 's, longest', most.toFixed(1), 'whole', long.toFixed(1), ', cars held', (held * dt).toFixed(0), 's of', (first * dt).toFixed(0), ', touched', hit, ', fastest', jump.toFixed(2), 'turning', turn.toFixed(1), 'off the setts', astray);
  assert.ok(looks > 12 && over > 8, `${looks} ${over}`);
  assert.ok(hit < 40, `${hit}`); // of half a million looks
  assert.ok(jump < 2.6 && turn < 2.8, `${jump} ${turn}`);
  assert.ok(most < 50);
});
test('nobody wades through the bank the plough left: beside a bare road they take the path behind it', { skip: !real }, () => {
  const v = village(), s = new Street({ ...v.town, roads: v.roads, rnd: dice(3) }), all = bankfile(read('mountains/les-2-alpes/town/banks.bin')), cells = new Map();
  for (let o = 0; o < all.length; o += 5) { const k = Math.floor(all[o] / 8) * 8192 + Math.floor(all[o + 1] / 8); cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]); }
  // In the middle of one that reaches over the ankle.
  const wades = (x, z) => [-1, 0, 1].some(i => [-1, 0, 1].some(j => (cells.get((Math.floor(x / 8) + i) * 8192 + Math.floor(z / 8) + j) ?? []).some(o => { const a = all[o + 2], dx = x - all[o], dz = z - all[o + 1]; return all[o + 4] > 0.2 && Math.abs(dx * Math.sin(a) - dz * Math.cos(a)) < 0.8 && Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < 0.4 * all[o + 3]; })));
  let n = 0, bad = 0;
  for (const [x, z] of [[-6041, -305], [-5921, -1100], [-5903, -729], [-5880, 200]])
    for (let i = 0; i < 1800; i++) { s.update(1 / 30, { x, y: 0, z }, null, 16, none); if (i % 30 === 0) for (const p of s.people) (n++, (bad += wades(p.x, p.z))); }
  console.log('banks: looked', n, 'wading', bad);
  assert.ok(n > 5000 && bad < n / 2000, `${bad} of ${n}`);
});
