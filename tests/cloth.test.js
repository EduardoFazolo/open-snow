// The cloth he flies with (src/wing/cloth.js, canopy.js): only numbers, so it is laid in node over the flying body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { Suit, KIND } from '../src/wing/cloth.js';
import { Canopy, GONE } from '../src/wing/canopy.js';
import { SUITS, CANOPIES } from '../src/wing/suits.js';
import { Flight } from '../src/wing/flight.js';
import { makeBody, AT, SIZE, CHEST, PELVIS, FORE, ARM, THIGH, SHIN, HAND } from '../src/motion/skeleton.js';

/** A body with straight arms out to the side (or down) and legs apart, belly down, flying north. */
function body(spread = 1, at = new Vector3(4000, 2500, -3000)) {
  const b = makeBody(), q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0), set = (i, p, r) => (b[i].p.copy(p), b[i].q.copy(r));
  const between = (from, to) => new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), from.clone().sub(to).normalize());
  set(CHEST, new Vector3(), q), set(PELVIS, new Vector3(), q);
  for (let i = 0; i < 2; i++) {
    const k = 2 * i - 1, s = AT.shoulder[i].clone(), way = new Vector3(0, -1 + 0.4 * spread, k * spread).normalize(), wrist = s.clone().addScaledVector(way, SIZE.arm + SIZE.fore), arm = between(s, wrist);
    for (const j of [FORE + 2 * i, ARM + 2 * i, HAND + i]) set(j, wrist, arm);
    const h = AT.hip[i].clone(), foot = h.clone().add(new Vector3(0, -SIZE.leg, k * 0.18 * spread)), leg = between(h, foot);
    for (const j of [SHIN + 2 * i, THIGH + 2 * i]) set(j, foot, leg);
  }
  for (const s of b) s.p.add(at);
  return { b, at };
}
const each = (sheets, k, f) => { const [n, m] = sheets.sizes[k]; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const o = 3 * (sheets.starts[k] + i * m + j); f(sheets.position.subarray(o, o + 3), sheets.normal.subarray(o, o + 3), i, j); } };

test('in the air the cloth reaches from wrist to shin and between the ankles, its upper side to the sky, and is never not a number', () => {
  const s = new Suit(SUITS.own), { b, at } = body();
  s.lay(b, at, { open: 1, load: 1, speed: 40 }, 0);
  for (let i = 0; i < 60; i++) s.lay(b, at, { open: 1, load: 1, speed: 40, strain: 0.3 }, 1 / 60);
  assert.ok(s.sheets.position.every(Number.isFinite) && s.sheets.normal.every(Number.isFinite));
  let far = 0, low = 0, up = [0, 0];
  for (const k of [0, 2]) each(s.sheets, k, (p, n) => { far = Math.max(far, Math.abs(p[2])); low = Math.min(low, p[1]); up[k / 2] += n[0]; });
  assert.ok(far > 0.62 && far < 0.8, `the wing ends ${far} m from his middle`);
  assert.ok(low < -0.4 && low > -0.75, `and reaches ${low} m down his leg`);
  assert.ok(up[0] < -100 && up[1] < -100, 'both upper layers look away from his belly'); // the belly looks along +X
  let tail = 0;
  each(s.sheets, 4, (p, n) => { tail = Math.min(tail, p[1]); });
  assert.ok(tail < -0.7);
  // two layers, never through each other
  each(s.sheets, 0, (p, n, i, j) => { const o = 3 * (s.sheets.starts[1] + i * 13 + j); assert.ok(p[0] <= s.sheets.position[o] + 1e-6); });
});
test('standing, the cloth is gathered at his sides', () => {
  const s = new Suit(SUITS.own), { b, at } = body(0.2);
  s.lay(b, at, { open: 0 }, 0);
  let low = 0;
  for (const k of [0, 1, 2, 3, 4, 5]) each(s.sheets, k, p => { low = Math.min(low, p[1]); assert.ok(Math.abs(p[2]) < 0.42); });
  assert.ok(low > -0.32, `it hangs down to ${low}`);
});
test('the motion of every point is known, also while he flies 50 m a second', () => {
  const s = new Suit(SUITS.own), { b, at } = body();
  s.lay(b, at, { open: 1, load: 1, speed: 50 }, 0);
  for (let i = 0; i < 90; i++) s.lay(b, at, { open: 1, load: 1, speed: 50 }, 1 / 60);
  let most = 0;
  for (let i = 0; i < s.sheets.position.length; i++) most = Math.max(most, Math.abs(s.sheets.position[i] - s.sheets.was[i]));
  assert.ok(most > 1e-4 && most < 0.03, `${most} m in one picture`);
});
test('the canopy streams out, blooms within a second over his head, lies down behind him and is gone', () => {
  const c = new Canopy(CANOPIES.own), { b, at } = body(), f = new Flight(null), ground = { height: () => 2499 };
  f.begin(at, new Vector3(0, -12, -38), 0, 1);
  f.pull();
  c.throw();
  const wide = () => { let a = 1e9, z = -1e9; each(c.sheets, 0, p => { a = Math.min(a, p[0]); z = Math.max(z, p[0]); }); return z - a; };
  const w = [];
  for (let i = 0; i < 240; i++) {
    f.step(1 / 60);
    c.lay(b, at, f, ground, 1 / 60);
    assert.ok(c.sheets.position.every(Number.isFinite), `picture ${i}`);
    w.push(wide());
  }
  assert.ok(w[5] < 1.6, `at first a bundle: ${w[5]} m`);
  assert.ok(w[90] > 6.5 && w[90] < 9.5, `then a wing: ${w[90]} m`);
  let low = 1e9;
  each(c.sheets, 0, p => (low = Math.min(low, p[1])));
  assert.ok(low > 4, `it stands ${low} m over him`);
  c.drop();
  let floor = 1e9, high = -1e9;
  for (let t = 0; t < GONE + 0.1; t += 1 / 60) { c.lay(b, at, f, ground, 1 / 60); if (c.seen && t > 1.25 && t < 1.27) each(c.sheets, 0, p => ((floor = Math.min(floor, p[1])), (high = Math.max(high, p[1])))); }
  assert.ok(floor > -1 && high < -0.4, `on the snow: ${floor} to ${high}`);
  assert.equal(c.seen, false);
});
test('laying suit and canopy takes less than half a millisecond', () => {
  const s = new Suit(SUITS.own), c = new Canopy(CANOPIES.own), { b, at } = body(), f = new Flight(null);
  f.begin(at, new Vector3(0, -12, -38), 0, 1), f.pull(), c.throw();
  const took = [];
  for (let i = 0; i < 400; i++) { const t = performance.now(); f.step(1 / 60); s.lay(b, at, { open: 1, load: 1, speed: 40 }, 1 / 60); c.lay(b, at, f, null, 1 / 60); took.push(performance.now() - t); }
  took.sort((a, b) => a - b);
  assert.ok(took[100] < 0.5, `${took[100]} ms`);
  assert.ok(KIND.top === 0);
});
