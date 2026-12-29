// What stands along the streets (tools/resort/things.mjs, src/resort/thingfile.js): nothing in anybody's way, and one bumps into it where it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { KINDS, NAMES, FIR, Solids, pack, read, spread } from '../src/resort/thingfile.js';
import { points as triples } from '../src/resort/lampfile.js';
import { under, inside } from '../src/snow/ways.js';
import { Roads } from '../src/people/cars.js';
import { read as bytes } from './street.town.js';

const real = existsSync('data/baked/terrain.json'), f = n => new Float32Array(bytes(n));
/** Points on the outline and inside of a thing. */
const points = o => { const [half, deep] = spread(o), c = -Math.cos(o.a), s = -Math.sin(o.a), out = []; for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, 0, 1]) if (!KINDS[o.kind].round || Math.hypot(i, j) <= 1) out.push([o.x + c * i * half - s * j * deep, o.z + s * i * half + c * j * deep]); return out; };

test('what is packed comes out again', () => {
  const o = { x: -6012.25, z: 33.5, a: Math.PI / 2, kind: NAMES.wall, size: 1.7, own: 1 }, [q] = read(pack([o]).buffer);
  assert.ok(Math.abs(q.size - o.size) < 0.011 && Math.abs(q.a - o.a) < 0.02);
  assert.deepEqual([q.x, q.z, q.kind, q.own], [o.x, o.z, o.kind, 1]);
});
test('they stand on no road, no pavement, no path, no crossing, before no door, in no car, house or lamp', { skip: !real }, () => {
  const all = read(bytes('mountains/les-2-alpes/town/things.bin')), meta = JSON.parse(readFileSync('data/baked/terrain.json')), map = under(new ArrayBuffer((meta.width >> 2) * (meta.height >> 2) * 8), new Uint8Array(bytes('mountains/les-2-alpes/town/ways.bin')), meta);
  const lamps = triples(read(bytes('mountains/les-2-alpes/town/lamps.bin'))), boxes = f('data/baked/buildings.box.f32'), street = f('mountains/les-2-alpes/town/street.f32'), roads = new Roads(bytes('mountains/les-2-alpes/town/drive.bin')), lifts = JSON.parse(readFileSync('data/baked/resort.json')).lifts;
  const lanes = new Map(); for (const e of roads.pieces) for (let i = 0; i < e.n; i++) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const k = `${Math.floor(e.x[i] / 8) + a},${Math.floor(e.z[i] / 8) + b}`; lanes.has(k) ? lanes.get(k).push([e.x[i], e.z[i], e.wide / 2]) : lanes.set(k, [[e.x[i], e.z[i], e.wide / 2]]); }
  const bad = { road: 0, way: 0, lane: 0, lamp: 0, house: 0, car: 0, door: 0, lift: 0 }, seen = KINDS.map(() => 0);
  for (const o of all) {
    seen[o.kind]++;
    if (o.kind === FIR) continue;
    for (const [x, z] of points(o)) {
      const { bare, way } = inside(map, meta, x, z);
      bad.road += bare > -0.3, bad.way += way > 0;
      bad.lane += (lanes.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []).some(p => Math.hypot(p[0] - x, p[1] - z) < p[2] + 0.3);
    }
    for (let i = 0; i < lamps.length; i += 3) bad.lamp += Math.hypot(lamps[i] - o.x, lamps[i + 2] - o.z) < 0.4;
    for (let i = 0; i < boxes.length; i += 6) { const dx = o.x - boxes[i], dz = o.z - boxes[i + 1]; if (Math.abs(dx) + Math.abs(dz) > 150) continue; const c = Math.cos(boxes[i + 2]), s = Math.sin(boxes[i + 2]); bad.house += Math.abs(dx * c + dz * s) < boxes[i + 3] && Math.abs(dz * c - dx * s) < boxes[i + 4]; }
    for (let i = 0; i < street.length; i += 9) {
      const dx = o.x - street[i + 1], dz = o.z - street[i + 3], c = street[i + 4], s = street[i + 5]; if (Math.abs(dx) + Math.abs(dz) > 8) continue;
      if (street[i] === 1 || street[i] === 7) bad.car += Math.abs(dx * c + dz * s) < 2.2 && Math.abs(dz * c - dx * s) < 1;
      if (street[i] === 5) { const u = Math.abs(dx * c + dz * s), w = dz * c - dx * s; bad.door += u < 0.7 && w > 0 && w < 3; }
    }
    for (const l of lifts) for (const p of [l.pts[0], l.pts.at(-1)]) bad.lift += Math.hypot(p[0] - o.x, p[2] - o.z) < 40;
  }
  assert.deepEqual(bad, { road: 0, way: 0, lane: 0, lamp: 0, house: 0, car: 0, door: 0, lift: 0 });
  KINDS.forEach((k, i) => assert.ok(seen[i] >= (i === FIR ? 1 : 20), `only ${seen[i]} of ${k.name}`));
  assert.ok(all.length * 12 < 8e4);
});
test('one bumps into them, is pushed out once, and goes over what is low', () => {
  const s = new Solids([{ x: 10, z: 10, a: 0.4, kind: NAMES.box, size: 0, own: 0 }, { x: 20, z: 10, a: 0, kind: NAMES.boulder, size: 1.4, own: 0 }], () => 100), push = p => (nx, nz, d) => ((p.x += nx * d), (p.z += nz * d), p.hit++);
  for (const [x, z] of [[10.2, 10.1], [11.1, 10.4], [20.3, 10], [20, 10]]) {
    const p = { x, y: 100, z, hit: 0 };
    s.meet(p, push(p));
    assert.equal(p.hit, 1);
    p.hit = 0, (p.x += (p.x - x) * 1e-6), (p.z += (p.z - z) * 1e-6), s.meet(p, push(p));
    assert.equal(p.hit, 0);
  }
  const over = { x: 20, y: 100.9, z: 10, hit: 0 };
  s.meet(over, push(over));
  assert.equal(over.hit, 0);
});
