import test from 'node:test';
import assert from 'node:assert/strict';
import { Roll, reachTo } from '../src/handsnow/roll.js';
import { Clay } from '../src/handsnow/clay.js';

/** Rolls it over even snow. weave: how far he turns to and fro. */
function push(b, metres, weave = 0) {
  const q = (b.q ??= { x: 0, y: 0, z: 0, w: 1 }), up = { x: 0, y: 1, z: 0 };
  for (let m = 0; m < metres; m += 0.012) { const h = weave * Math.sin(m * 0.9); b.go(q, 0.012 * Math.cos(h), 0.012 * Math.sin(h), up, 0.025 + 0.1 * b.size.radius, 0.03 + 0.07 * b.size.radius); }
  return b.measure();
}
test('its surface is closed and looks outwards', () => {
  const b = new Roll(0.1, 2), s = b.skin(), edges = new Set();
  for (let t = 0; t < s.count; t += 3) for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const k = `${s.faces[t + i]} ${s.faces[t + j]}`; assert.ok(!edges.has(k)); edges.add(k); }
  for (const k of edges) assert.ok(edges.has(k.split(' ').reverse().join(' ')), k);
  for (let t = 0; t < s.count; t += 3) { const i = s.faces[t]; assert.ok(s.tilt[3 * i] * s.place[3 * i] + s.tilt[3 * i + 1] * s.place[3 * i + 1] + s.tilt[3 * i + 2] * s.place[3 * i + 2] > 0); }
  assert.ok(Math.abs(b.measure().radius - 0.1) < 0.01);
  assert.ok(Math.abs(reachTo(new Float32Array(65 * 65).fill(0.2), 0.3, -0.7, 0.1) - 0.2) < 1e-6);
});
test('it grows as it rolls, quickly at first, then slower', () => {
  const b = new Roll(0.055, 1), a = push(b, 4, 0.5).radius, c = push(b, 4, 0.5).radius, d = push(b, 8, 0.5).radius;
  assert.ok(a > 0.12 && a < 0.18, `4 m: ${a}`);
  assert.ok(c > a + 0.03, `8 m: ${c}`);
  assert.ok(d > 0.25 && d < 0.36, `16 m: ${d}`);
});
test('it stays a ball: no needles, no pits, no wheel', () => {
  for (const seed of [1, 7]) for (const weave of [0, 0.6]) {
    const b = new Roll(0.055, seed), s = push(b, 14, weave);
    let low = 9;
    for (const r of b.r) low = Math.min(low, r);
    assert.ok(s.reach / s.radius < 1.3, `sticks out ${s.reach / s.radius}`);
    assert.ok(low / s.radius > 0.65, `pit ${low / s.radius}`);
  }
});
test('set down it becomes part of the shaped snow, as large as it was', () => {
  const b = new Roll(0.05, 1);
  push(b, 14, 0.7);
  const s = b.measure(), c = new Clay(() => 0), { x, y, z, w } = b.q;
  c.ball(0, s.radius * 0.9, 0, x, y, z, w, b.r);
  const top = c.top(0, 0), litres = c.volume();
  assert.ok(Math.abs(top - s.radius * 1.9) < 0.08, `${top} ${s.radius}`);
  assert.ok(litres > s.volume * 0.85 && litres < s.volume * 1.25, `${litres} ${s.volume}`);
  assert.equal(c.loose().length, 0);
  // the same surface everywhere, also where two pieces of the work meet
  for (let k = 0; k < 3000; k++) {
    const u = Math.acos(1 - 1.4 * ((k + 0.5) / 3000)), v = k * 2.39996, d = [Math.sin(u) * Math.cos(v), Math.cos(u), Math.sin(u) * Math.sin(v)];
    const [i, j, l] = d, tx = 2 * (z * j - y * l), ty = 2 * (x * l - z * i), tz = 2 * (y * i - x * j), r = reachTo(b.r, i + w * tx + z * ty - y * tz, j + w * ty + x * tz - z * tx, l + w * tz + y * tx - x * ty);
    assert.ok(Math.abs(c.at(d[0] * r, s.radius * 0.9 + d[1] * r, d[2] * r)) < 0.009, `${d} ${c.at(d[0] * r, s.radius * 0.9 + d[1] * r, d[2] * r)}`);
  }
});
test('even: round to a few hundredths, however he rolls it, and still rough', () => {
  for (const seed of [1, 7]) for (const weave of [0, 0.6]) {
    const b = new Roll(0.055, seed);
    b.even = 0.06;
    const a = push(b, 4, weave).radius, s = push(b, 10, weave);
    let low = 9, rough = 0;
    for (const r of b.r) (low = Math.min(low, r)), (rough += (r / s.radius - 1) ** 2);
    rough = Math.sqrt(rough / b.r.length);
    assert.ok(a > 0.1 && a < 0.2, `4 m: ${a}`);
    assert.ok(s.radius > 0.2 && s.radius < 0.42, `14 m: ${s.radius}`);
    assert.ok(s.reach / s.radius < 1.09, `sticks out ${s.reach / s.radius}`);
    assert.ok(low / s.radius > 0.92, `pit ${low / s.radius}`);
    assert.ok(rough > 0.008, `smooth as glass ${rough}`);
  }
});
