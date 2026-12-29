// Cars in the villages (src/people/cars.js): numbers only, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cars, Roads, KINDS, share } from '../src/people/cars.js';
import { bodyOf, BODIES } from '../src/people/carlook.js';

const dice = (seed = 7) => () => ((seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0), ((seed ^ (seed >>> 14)) >>> 0) / 4294967296);
const never = () => false;
/** One straight road of 200 m along x. */
const lane = (wide, two) => { const roads = new Roads(Float32Array.from([1, 2, wide, two, 0, 30, 1, 0, 0, 200, 0]).buffer); roads.pieces[0].blind = false; return roads; };
/** How deep one stands in the other, metres. */
const deep = (c, q) => {
  const fx = Math.sin(q.yaw), fz = -Math.cos(q.yaw);
  let most = 0;
  for (const u of [-1, 0, 1]) for (const v of [-1, 1]) {
    const px = c.x + Math.sin(c.yaw) * u * c.half + Math.cos(c.yaw) * v * 0.88 - q.x, pz = c.z - Math.cos(c.yaw) * u * c.half + Math.sin(c.yaw) * v * 0.88 - q.z;
    most = Math.max(most, Math.min(q.half - Math.abs(px * fx + pz * fz), 0.88 - Math.abs(-px * fz + pz * fx)));
  }
  return most;
};

test('by the hour: most when people come and go, hardly one at night', () => {
  assert.ok(share(17) > 0.8 && share(9) > 0.6 && share(3) < 0.1, `${share(17)} ${share(9)} ${share(3)}`);
});
for (const [wide, two] of [[3, 0], [3.5, 0], [4, 0], [5.5, 1]])
  test(`two cars get past each other on a road of ${wide} m`, () => {
    const cars = new Cars({ roads: lane(wide, two), height: () => 0, rnd: () => 0.5, many: 0 }), eye = { x: 100, y: 1, z: 0 };
    cars.update(0.03, eye, null, 17, [], never);
    cars.put(cars.roads.pieces[0], 1, 30, 0, 1), cars.put(cars.roads.pieces[0], -1, 30, 0, 2);
    const [a, b] = cars.list, from = Math.sign(a.x - b.x);
    let least = 9, met = false;
    for (let i = 0; i < 1500 && cars.list.length === 2; i++) {
      cars.update(1 / 30, eye, null, 17, [], never);
      if (Math.abs(a.x - b.x) < 4) least = Math.min(least, Math.abs(a.z - b.z));
      if (Math.sign(a.x - b.x) === -from && Math.abs(a.x - b.x) > 6) { met = true; break; }
    }
    assert.ok(met, 'they still stand nose to nose');
    assert.ok(least > 1.9, `only ${least.toFixed(2)} m between their middles`);
  });
test('a car stops for somebody in the road and goes on when the way is free', () => {
  const cars = new Cars({ roads: lane(5.5, 1), height: () => 0, rnd: () => 0.5, many: 0 }), eye = { x: 100, y: 1, z: 0 };
  cars.update(0.03, eye, null, 17, [], never);
  cars.put(cars.roads.pieces[0], 1, 30, 0, 1);
  const [c] = cars.list, me = { x: c.x + 45, z: c.z, vx: 0, vz: 0 };
  let near = 99;
  for (let i = 0; i < 360; i++) cars.update(1 / 30, eye, me, 17, [], never), (near = Math.min(near, me.x - c.x - c.half));
  assert.ok(c.v < 0.2 && near > 0.4, `speed ${c.v}, ${near} m`);
  for (let i = 0; i < 240; i++) cars.update(1 / 30, eye, null, 17, [], never);
  assert.ok(!cars.list.includes(c) || c.x > me.x + 5, `${c.x} ${me.x}`);
});
test('three minutes in the real village: nobody touches, jumps or spins', () => {
  const roads = new Roads(new Uint8Array(readFileSync('mountains/les-2-alpes/town/drive.bin')).buffer), s = new Float32Array(new Uint8Array(readFileSync('mountains/les-2-alpes/town/street.f32')).buffer), parked = [];
  for (let i = 0; i < s.length; i += 9) if (s[i] === 1 || s[i] === 7) parked.push({ x: s[i + 1], y: 0, z: s[i + 3], yaw: Math.atan2(s[i + 4], -s[i + 5]), half: 2.1, still: true, vx: 0, vz: 0 });
  const cars = new Cars({ roads, height: () => 0, parked, rnd: dice() }), eye = { x: -5903, y: 0, z: -900 }, dt = 1 / 30;
  let n = 0, touch = 0, jump = 0, spin = 0, fast = 0;
  const steps = 30 * 180;
  for (let i = 0; i < steps; i++) {
    const was = new Map(cars.list.map(c => [c, [c.x, c.z, c.yaw]]));
    cars.update(dt, eye, null, 17, [], never);
    n += cars.list.length;
    for (const c of cars.list) {
      const w = was.get(c);
      if (w) (jump = Math.max(jump, Math.hypot(c.x - w[0], c.z - w[1]) - c.v * dt)), (spin = Math.max(spin, Math.abs(c.yaw - w[2]) / dt));
      fast = Math.max(fast, c.v);
      if (i % 3 === 0) for (const q of [...cars.list, ...cars.around]) if (q !== c && Math.hypot(q.x - c.x, q.z - c.z) < 5 && deep(c, q) > 0.05) touch++;
    }
  }
  assert.ok(n / steps > 6, `${n / steps} cars`);
  assert.equal(touch, 0);
  assert.ok(jump < 0.06 && spin < 1.8 && fast < 14, `jump ${jump}, turning ${spin}, fastest ${fast}`);
});
test('every body is whole, and the plain one a fraction of the full one', () => {
  assert.equal(BODIES.length, KINDS.length);
  for (const B of BODIES) {
    const [full, plain] = [true, false].map(f => bodyOf(B, f));
    for (const g of [full, plain]) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)) && Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02);
      g.computeBoundingBox();
      assert.ok(g.boundingBox.max.z < B.half + 0.12 && g.boundingBox.min.z > -B.half - 0.2 && g.boundingBox.min.y > -0.01, JSON.stringify(g.boundingBox));
    }
    assert.ok(plain.index.count < full.index.count / 4 && full.attributes.position.count < 9000, `${full.attributes.position.count} corners`);
  }
});
