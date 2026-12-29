import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Trail, SLACK, BYTES, BLOCK, LEVEL, angles, ways, aged } from '../src/wobble/trail.js';
import { Points } from '../src/wobble/trail-far.js';
import { Rider } from '../src/rider.js';
import { world } from './snowworld.js';
// His trail is kept as a few numbers and laid again from them: it must come back where it was, whole, in the same pieces whatever asks for it, and cost next to nothing.
const hill = (x, z) => 2400 - 0.3 * z + 2 * Math.sin(x * 0.05) + Math.cos(z * 0.08);
/** A made-up ride of so many seconds: long turns, a glide, a stop; every picture where the board was. */
function ride(trail, seconds, { due = () => 0, from = [0, 0] } = {}) {
  const at = [];
  let x = from[0], z = from[1], yaw = Math.PI;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60, v = 12, k = t % 30 < 10 ? 0 : 0.7 * Math.sin(t * 1.3), slip = t % 30 > 26 ? 1.2 * Math.min(1, (t % 30) - 26) : 0.12 * k, way = Math.PI + k;
    x += (Math.sin(way) * v) / 60; z -= (Math.cos(way) * v) / 60; yaw = way + slip;
    const roll = -0.7 * k, { T, S } = ways(yaw, -0.28, roll), y = hill(x, z) - 0.06 - 0.03 * Math.sin(t * 1.3);
    at.push({ x, y, z, T, S, yaw }); trail.add([x, y, z], T, S, slip > 0.8 ? 0.2 : 0, due(t));
  }
  trail.lift();
  return at;
}
const all = [-1e4, -1e4, 1e4, 1e4], laid = (t, box = all, step = 0.5) => t.touching(...box).flatMap(i => t.pushes(i, step, box)), boards = p => p.filter(q => q.kind === 1);

test('three angles say how the board lies, there and back', () => {
  for (const a of [[0.3, -0.4, 0.8], [-2.9, 0.2, -1.1], [3.1, -0.9, 0]]) {
    const { T, S } = ways(...a); angles(T, S).forEach((v, i) => assert.ok(Math.abs(v - a[i]) < 1e-9));
    assert.ok(Math.abs(T[0] * S[0] + T[1] * S[1] + T[2] * S[2]) < 1e-9);
  }
  const { T, S } = ways(0, 0, 0); assert.deepEqual([T, S].map(v => v.map(x => Math.round(x) + 0)), [[0, 0, -1], [1, 0, 0]]);
});

test('laid again the board goes where it went, to a few millimetres', () => {
  const t = new Trail({ height: hill }), was = ride(t, 90), p = boards(laid(t)); let worst = 0, high = 0;
  assert.ok(Math.abs(p[0].a[0] - was[0].x) < 0.002);
  for (const s of was) {
    let best = 1e9, y = 0;
    for (const q of p) {
      const dx = q.b[0] - q.a[0], dz = q.b[2] - q.a[2], u = Math.max(0, Math.min(1, ((s.x - q.a[0]) * dx + (s.z - q.a[2]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(s.x - q.a[0] - u * dx, s.z - q.a[2] - u * dz);
      if (d < best) (best = d), (y = q.a[1] + u * (q.b[1] - q.a[1]));
    }
    worst = Math.max(worst, best); high = Math.max(high, Math.abs(y - s.y));
  }
  assert.ok(worst < 0.012, `${worst} m beside it`); assert.ok(high < 0.012, `${high} m over it`);
  for (let i = 1; i < p.length; i++) if (p[i].a !== p[i - 1].b) assert.ok(Math.hypot(...p[i].a.map((v, k) => v - p[i - 1].b[k])) < 1e-6, 'no gap between two pieces');
});

test('a strip gets the very same pieces as the whole map, in the order he rode', () => {
  const t = new Trail({ height: hill }); ride(t, 60); const whole = laid(t).map(q => JSON.stringify(q)), known = new Set(whole);
  for (const box of [[-8, 100, 8, 100.5], [-20, 200, -16, 330], [0, 0, 128, 4]]) { const part = laid(t, box).map(q => JSON.stringify(q)); assert.ok(part.every(q => known.has(q))); assert.deepEqual(part, whole.filter(q => part.includes(q))); }
  assert.ok(laid(t, [-8, 100, 8, 100.5]).length > 0);
});

test('new snow fills it, and after enough of it there is nothing to lay', () => {
  const t = new Trail({ height: hill }); ride(t, 20, { due: () => 1 });
  const fresh = boards(laid(t))[0], n = t.touching(...all, 1).length; assert.ok(n);
  const [i] = t.touching(...all, 5), later = boards(t.pushes(i, 0.5, all, 5))[0];
  assert.ok(Math.abs(later.a[1] - fresh.a[1] - aged(4).up) < 1e-6); assert.ok(later.much < fresh.much && later.old > 0.9);
  assert.equal(t.touching(...all, 1 + LEVEL + 0.1).length, 0);
});

test('the groomer takes it off the runs and nowhere else, and leaves what he rides afterwards', () => {
  const t = new Trail({ height: hill, groomed: x => (x > 0 ? 1 : 0) }); ride(t, 60); const before = t.touching(...all);
  t.wiped = t.count; const o = new Float64Array(9), after = t.touching(...all);
  assert.ok(after.length && after.length < before.length); assert.ok(after.every(i => t.read(i, o)[0] <= 0));
  ride(t, 10, { from: [40, 0] }); assert.ok(t.touching(...all).some(i => t.read(i, o)[0] > 0));
});

test('written down and read again it is the same, and today goes on behind it', () => {
  const t = new Trail({ height: hill }); ride(t, 300, { due: s => s / 100 }); assert.ok(t.count > BLOCK);
  const note = structuredClone(t.note), blocks = new Map([...t.blocks.keys()].map(k => [k, t.saved(k)])), u = new Trail({ height: hill });
  ride(u, 5, { from: [500, 0], due: () => 0.5 }); const today = u.count;
  assert.equal(u.restore(note, blocks), t.count); assert.equal(u.count, t.count + today);
  assert.deepEqual(u.touching(...all, t.due).slice(0, 50).flatMap(i => u.pushes(i, 0.5, all, t.due)), t.touching(...all, t.due).slice(0, 50).flatMap(i => t.pushes(i, 0.5, all, t.due)));
  assert.ok(Math.abs(u.dueOf(u.count - 1) - (note.due + 0.5)) < 0.05);
  assert.equal(new Trail({ height: hill }).restore({ ...note, version: 0 }, blocks), 0);
  blocks.delete(1); assert.equal(new Trail({ height: hill }).restore(note, blocks), BLOCK); // half of it lost: what is whole comes back
});

test('a hundred kilometres are a few megabytes, on the real mountain with the real rider', () => {
  const { ground } = world(), t = new Trail({ height: (x, z) => ground.height(x, z) }); let far = 0;
  for (const [x, z] of [[2620, 1420], [1000, 0], [-500, 800]]) {
    const r = new Rider(ground), up = new Vector3(), f = new Vector3(), s = new Vector3(); r.place(x, z, 0, 5); r.input.tuck = 1;
    for (let i = 0; i < 120 * 60; i++) {
      r.input.steer = Math.sin((i / 120) * 1.1) > 0 ? 1 : -1; if (i % 1200 > 1080) r.input.steer = 0;
      r.step(1 / 120); if (i & 1) continue;
      if (!r.grounded || r.crash) { t.lift(); continue; }
      ground.normal(r.pos.x, r.pos.z, up); const h = r.heading + r.slip, lean = r.edge; // as the figure stands on it
      f.set(Math.sin(h), 0, -Math.cos(h)); f.addScaledVector(up, -f.dot(up)).normalize(); s.crossVectors(f, up).applyAxisAngle(f, lean);
      t.add([r.pos.x, r.pos.y - (r.sink ?? 0), r.pos.z], f.toArray(), s.toArray(), 0, 0); far += r.vel.length() / 60;
    }
    t.lift();
  }
  const km = (t.count * BYTES) / far * 1000; console.log(`      ${(far / 1000).toFixed(1)} km, ${t.count} knots, ${(far / t.count).toFixed(1)} m each, ${(km / 1024).toFixed(1)} KB a km`);
  assert.ok(far > 500); assert.ok(km < 40 * 1024, `${km} bytes a km`);
});

test('for the picture of the tracks a kilometre round it gives strokes without a gap, as deep as he sank and as wide as he swept', () => {
  const t = new Trail({ height: hill }), was = ride(t, 40, {}); t.clear(); // once more, with how deep he sank
  for (const p of was) t.add([p.x, p.y, p.z], p.T, p.S, 0, 0, 0.12); t.lift();
  const s = t.strokes(...all), n = s.length / 16; assert.ok(n > 100); let widest = 0;
  for (let i = 0; i < n; i++) {
    const [x0, z0, a0, w0, x1, z1, a1, w1, d0, d1, l0, , pair, seed] = s.slice(i * 16, i * 16 + 16); widest = Math.max(widest, w0, w1);
    assert.ok(Math.hypot(x1 - x0, z1 - z0) < 2.2, 'pieces of some two metres'); assert.equal(pair, 0); assert.ok(seed <= -400); assert.ok(d0 > 0.1 && d0 < 0.26 && d1 > 0.1); assert.ok(Math.abs(l0) < 0.1);
    assert.ok(Math.cos(a0 - Math.atan2(z1 - z0, x1 - x0)) > 0.9, 'it looks where it goes'); if (i) assert.ok(Math.hypot(x0 - s[i * 16 - 12], z0 - s[i * 16 - 11]) < 1e-9 && Math.abs(Math.sin(a0 - s[i * 16 - 10])) < 1e-9 && Math.abs(w0 - s[i * 16 - 9]) < 1e-9);
  }
  assert.ok(widest > 0.6 && widest < 0.85, `${widest} m: half a board where he braked`);
  const i = t.count >> 1, b = t.box(i); assert.ok(t.touching(...b).includes(i)); assert.equal(t.box(0), undefined);
});

test('from across the valley a few points are enough, and none of them lies beside his way', () => {
  const t = new Trail({ height: hill, groomed: x => (x > 0 ? 1 : 0) }), was = ride(t, 200), got = []; const p = new Points(t, (s, first) => got.push({ ...s, first })); let pictures = 0;
  while (!p.step(0.2, 50)) assert.ok(++pictures < 100); assert.ok(pictures > 1, 'a long trail comes back over several pictures');
  const m = was.length * 0.2; assert.ok(got.length < m / 4, `${got.length} points for ${m} m`); assert.equal(got.filter(s => s.first).length, 1);
  for (const s of was.slice(60, -60)) { let best = 1e9; for (let i = 1; i < got.length; i++) { const a = got[i - 1], b = got[i], dx = b.x - a.x, dz = b.z - a.z, u = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(s.x - a.x - u * dx, s.z - a.z - u * dz)); } assert.ok(best < 0.4, `${best} m`); }
  t.wiped = t.count; assert.ok(p.old); got.length = 0; p.begin(); while (!p.step(0.2)); assert.ok(got.length && got.every(s => s.x < 1), 'the groomer has been over the runs');
});
