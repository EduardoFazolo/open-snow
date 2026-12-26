// Stones, twigs and carrots in shaped snow: do they hold, fall, lie, and come back?
import test from 'node:test';
import assert from 'node:assert/strict';
import { Clay } from '../src/handsnow/clay.js';
import { Trim, KINDS, MOST, ORDER } from '../src/handsnow/trim.js';

const shelf = () => { const m = new Map(); return { m, get: async k => m.get(k), put: async (k, v) => (m.set(k, structuredClone(v)), true), clear: async () => m.clear() }; };
/** A ball of snow 0.3 m wide on flat ground, and things to press into it. */
function world(store = shelf(), ground = () => 0) {
  const clay = new Clay(ground), floor = (x, z) => clay.top(x, z) ?? ground(x, z);
  clay.add(0, ground(0, 0) + 0.25, 0, 0.3, { seed: 3, lumpy: 0, flat: 1 });
  return { clay, store, trim: new Trim({ clay, ready: () => true, floor, height: ground, store }), floor };
}
/** Where a look from the front meets the ball, and which way the snow looks there. */
const spot = (clay, y) => { const t = clay.ray(0, y, 1, 0, 0, -1, 2), p = { x: 0, y, z: 1 - t }, [x, , z] = clay.normal(p.x, p.y, p.z); return { p, n: { x, y: clay.normal(p.x, p.y, p.z)[1], z } }; };
const all = t => { for (let i = 0; i < 400 && t.moving; i++) t.pass(1 / 60); };

test('what is pressed in holds, as long as the snow is there', () => {
  const { clay, trim } = world();
  for (const [i, kind] of ORDER.entries()) { const s = spot(clay, 0.25 + 0.07 * i); trim.put(kind, s.p, trim.way(kind, s.n)); }
  trim.check(0, 0);
  assert.ok(trim.list.every(t => !t.v && t.worked));
  clay.pat(0, 0.3, 0.3, 0.1); // a pat beside them does no harm
  trim.check(0, 0);
  assert.ok(trim.list.every(t => !t.v));
});
test('the snow goes, and it falls and lies on the ground', () => {
  const { clay, trim, floor } = world();
  for (const [i, kind] of ORDER.entries()) { const s = spot(clay, 0.25 + 0.07 * i); trim.put(kind, s.p, trim.way(kind, s.n)); }
  for (let i = 0; i < 64; i++) clay.take(((i & 3) - 1.5) * 0.17, 0.08 + ((i >> 2) & 3) * 0.16, ((i >> 4) - 1.5) * 0.17, 0.2, { torn: 0 });
  trim.check(0, 0);
  assert.ok(trim.list.every(t => t.v), 'all of it comes loose');
  all(trim);
  for (const t of trim.list) {
    assert.ok(!t.v && Math.abs(t.y - floor(t.x, t.z)) < 0.012, `${t.kind} floats ${t.y - floor(t.x, t.z)}`);
    assert.ok(Math.abs(Math.hypot(...t.d) - 1) < 1e-6);
    if (t.kind !== 'stone') assert.ok(Math.abs(t.d[1]) < 0.7, 'it lies, it does not stand');
  }
  trim.check(0, 0);
  assert.ok(trim.list.every(t => !t.v), 'and there it stays');
});
test('arms point up a little, a nose straight ahead; the wheel tilts them', () => {
  const { trim } = world(), n = { x: 0, y: 0.2, z: 0.98 };
  assert.ok(trim.way('twig', n)[1] > 0.3);
  assert.ok(Math.abs(trim.way('carrot', n)[1]) < 0.01);
  assert.ok(trim.way('twig', n, 0.5)[1] > trim.way('twig', n)[1]);
  for (const k of ORDER) for (const t of [-1.6, 0, 1.6]) for (const m of [n, { x: 0, y: 1, z: 0 }]) assert.ok(Math.abs(Math.hypot(...trim.way(k, m, t)) - 1) < 0.02);
});
test('he can take one out again', () => {
  const { clay, trim } = world(), s = spot(clay, 0.3);
  const t = trim.put('carrot', s.p, trim.way('carrot', s.n));
  assert.equal(trim.pick({ x: 0, y: 0.3, z: 1.2 }, { x: 0, y: 0, z: -1 }), t);
  assert.equal(trim.pick({ x: 0.3, y: 0.3, z: 1.2 }, { x: 0, y: 0, z: -1 }), null);
  trim.take(t);
  assert.equal(trim.list.length, 0);
});
test('it is there again tomorrow, also when the ground was measured anew', async () => {
  const { clay, trim, store } = world(), s = spot(clay, 0.3);
  trim.put('stone', s.p, trim.way('stone', s.n), 0.7);
  for (let i = 0; i < 90; i++) trim.pass(1 / 60);
  assert.equal(store.m.get(0).length, 1);
  const again = new Trim({ clay, ready: () => true, floor: () => 0, height: () => 0.5, store });
  await again.load();
  const [t] = again.list;
  assert.ok(Math.abs(t.y - s.p.y - 0.5) < 1e-9 && t.kind === 'stone' && t.worked);
  await again.forget();
  assert.equal(store.m.size, 0);
});
test('nothing moves: nothing is drawn anew, and there is never more than room for', () => {
  const { clay, trim } = world(), s = spot(clay, 0.3);
  for (let i = 0; i < MOST + 9; i++) trim.put('stone', s.p, trim.way('stone', s.n));
  assert.equal(trim.list.length, MOST);
  const was = trim.did;
  for (let i = 0; i < 300; i++) trim.pass(1 / 60);
  assert.equal(trim.did, was);
  assert.ok(Object.keys(KINDS).every(k => ORDER.includes(k)));
});
