import test from 'node:test';
import assert from 'node:assert/strict';
import { Lump, N } from '../src/handsnow/lump.js';

const near = (a, b, e, what) => assert.ok(Math.abs(a - b) < e, `${what}: ${a} instead of ${b}`);
const ball = (r = 0.06, lumpy = 0) => new Lump().add(0, 0, 0, r, 1, lumpy);

test('a ball holds what a ball holds, and its skin is closed and looks outwards', () => {
  const l = ball(), s = l.measure(), k = l.skin();
  near(s.volume, (4 / 3) * Math.PI * 0.216, 0.03, 'litres');
  near(s.radius, 0.06, 0.001, 'radius');
  const edges = new Map();
  let out = 0;
  for (let t = 0; t < k.count; t += 3) {
    const v = [0, 1, 2].map(i => k.faces[t + i]), p = v.map(i => [k.place[3 * i], k.place[3 * i + 1], k.place[3 * i + 2]]);
    for (let i = 0; i < 3; i++) { const e = `${v[i]},${v[(i + 1) % 3]}`; assert.ok(!edges.has(e), 'an edge runs the same way twice'); edges.set(e, 1); }
    const a = p[1].map((x, i) => x - p[0][i]), b = p[2].map((x, i) => x - p[0][i]), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    out += n[0] * p[0][0] + n[1] * p[0][1] + n[2] * p[0][2] > 0 ? 1 : 0;
  }
  for (const e of edges.keys()) assert.ok(edges.has(e.split(',').reverse().join()), 'a hole in the skin');
  assert.ok(out > (k.count / 3) * 0.99, 'faces look inwards');
  for (let i = 0; i < k.corners; i++) near(Math.hypot(k.place[3 * i], k.place[3 * i + 1], k.place[3 * i + 2]), 0.06, 0.0008, 'corner');
});

test('pushed snow stays pushed, pulled snow stays pulled, and nothing moves by itself', () => {
  const l = ball();
  l.drag(0.055, 0, 0, -0.025, 0, 0, 0.03);
  assert.ok(l.ray(0.2, 0, 0, -1, 0, 0) > 0.155, 'no dent');
  const was = l.f.slice();
  l.skin();
  l.measure();
  assert.deepEqual(l.f, was);
  l.drag(0, 0.05, 0, 0, 0.04, 0, 0.03);
  const up = 0.2 - l.ray(0, 0.2, 0, 0, -1, 0);
  assert.ok(up > 0.078 && up < 0.105, `pulled out to ${up}`);
  near(l.measure().volume, 0.905, 0.12, 'litres after working it');
});

test('packing makes it rounder and smaller, never bigger', () => {
  const l = ball(0.06, 1);
  l.drag(0, 0.05, 0, 0, 0.04, 0, 0.03);
  const a = l.measure();
  for (let i = 0; i < 8; i++) l.pack(0.3);
  const b = l.measure();
  assert.ok(b.volume < a.volume && b.volume > a.volume * 0.7, `${a.volume} to ${b.volume}`);
  assert.ok(b.reach / b.radius < 1.12 && b.reach / b.radius < a.reach / a.radius);
});

test('what is torn off falls off, the rest stays as it was', () => {
  const l = ball(0.04);
  l.add(0.09, 0, 0, 0.015, 2, 0);
  const all = l.measure().volume, bits = l.loose();
  assert.equal(bits.length, 1);
  near(bits[0].x, 0.09, 0.003, 'bit');
  near(bits[0].r, 0.015, 0.002, 'its size');
  assert.ok(l.measure().volume < all);
  assert.equal(l.ray(0.2, 0, 0, -1, 0, 0) > 0.155, true);
  assert.equal(l.loose().length, 0);
});

test('two lumps become one, and it can be moved to the middle of its box', () => {
  const a = ball(0.05), b = ball(0.04), v = a.measure().volume + b.measure().volume;
  a.join(b, (x, y, z, q) => ((q[0] = x), (q[1] = y - 0.08), (q[2] = z)));
  const s = a.measure();
  assert.equal(a.loose().length, 0);
  near(s.volume, v, 0.1, 'litres');
  a.center(s.x, s.y, s.z);
  const m = a.measure();
  near(m.y, 0, 0.004, 'middle');
  near(m.volume, s.volume, 0.002, 'litres after moving');
});

test('one touch and a new skin cost little', () => {
  const l = ball(0.085, 1);
  for (let i = 0; i < 20; i++) l.drag(0.06, 0, 0, 0.0002, 0, 0, 0.03), l.skin();
  const all = []; // the quick ones count: other programs on this Mac make the rest slow
  for (let i = 0; i < 40; i++) { const t = performance.now(); l.drag(0.06, 0, 0, 0.001, 0.0005, 0, 0.03), l.skin(); all.push(performance.now() - t); }
  const ms = all.sort((a, b) => a - b)[8];
  console.log(`# ${ms.toFixed(2)} ms a touch, ${l.skin().corners} corners of ${N}³`);
  assert.ok(ms < 25);
});
