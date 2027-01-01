import test from 'node:test';
import assert from 'node:assert/strict';
import { Trail, BYTES, BLOCK, ways } from '../src/wobble/trail.js';
import { ROW, ROWS, TABLE, aside, laid as upright } from '../src/wobble/shapes.js';
import { slices } from '../src/wobble/field.js';
// The snow knows no board and no skis, only long narrow things that glide side by side (src/wobble/shapes.js). Two skis are kept and laid again like one board: where they went, together, whatever asks for them.
const hill = (x, z) => 2400 - 0.3 * z + 2 * Math.sin(x * 0.05) + Math.cos(z * 0.08), all = [-1e4, -1e4, 1e4, 1e4];
/** Long turns on two skis that stand closer and further apart, the outer one deeper; from `up` to `down` seconds the right one is lifted off. */
function ride(trail, seconds, { up = 1e9, down = 0, scratch = 0, craft = 'ski', of = 2 } = {}) {
  const at = []; let x = 0, z = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60, k = 0.7 * Math.sin(t * 1.3), way = Math.PI + k, wide = 0.14 + 0.05 * Math.sin(t * 0.7); x += (Math.sin(way) * 12) / 60; z -= (Math.cos(way) * 12) / 60;
    const each = Array.from({ length: of }, (_, j) => {
      const s = of > 1 ? (j ? wide : -wide) : 0, { T, S } = ways(way + 0.05 * k, -0.28, -0.7 * k), px = x + Math.cos(way) * s, pz = z + Math.sin(way) * s, sink = 0.02 + 0.03 * Math.max(0, (j ? 1 : -1) * k);
      return { row: ROW[craft], a: [px, hill(px, pz) - sink, pz], T, S, sink, bend: craft === 'ski' ? 0.05 * k : 0, scratch, lifted: j === 1 && t > up && t < down };
    });
    trail.press(each, 0); at.push(each);
  }
  trail.lift(); return at;
}
const laid = (t, box = all) => t.touching(...box).flatMap(i => t.pushes(i, 0.5, box)), cuts = p => p.filter(q => q.kind === 1);

test('the board is the first shape and stays what it was; every shape has its row on the chip', () => {
  assert.equal(ROW.board, 0); assert.equal(TABLE.length, ROWS.length * 8);
  const b = ROWS[0]; assert.deepEqual([b.half, b.waist, b.flare, b.round, b.rise], [0.78, 0.124, 0.024, 0.14, 0.075]); assert.equal(aside(0, 0.3), 0.5);
  assert.ok(aside(ROW.ski, 0.01) < aside(ROW.ski, 0.2), 'in deep snow a ski shoves further aside than on a hard run');
});

test('two skis are laid again where they went, always both together', () => {
  const t = new Trail({ height: hill }), was = ride(t, 40), p = cuts(laid(t)); let worst = 0, high = 0;
  assert.equal(p.length % 2, 0); p.forEach((q, i) => { assert.equal(q.mates, 1 - (i % 2)); assert.equal(q.from1, i % 2 === 1); assert.equal(q.row, ROW.ski); });
  for (const each of was.filter((_, i) => i % 7 === 0)) for (const [j, s] of each.entries()) {
    let best = 1e9, y = 0;
    for (let i = j; i < p.length; i += 2) { const q = p[i], dx = q.b[0] - q.a[0], dz = q.b[2] - q.a[2], u = Math.max(0, Math.min(1, ((s.a[0] - q.a[0]) * dx + (s.a[2] - q.a[2]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(s.a[0] - q.a[0] - u * dx, s.a[2] - q.a[2] - u * dz); if (d < best) (best = d), (y = q.a[1] + u * (q.b[1] - q.a[1])); }
    worst = Math.max(worst, best); high = Math.max(high, Math.abs(y - s.a[1]));
  }
  assert.ok(worst < 0.012, `${worst} m beside it`); assert.ok(high < 0.012, `${high} m over it`);
});

test('a strip gets the very same pieces of both skis as the whole map', () => {
  const t = new Trail({ height: hill }); ride(t, 40); const bare = q => JSON.stringify({ ...q, mates: 0, from1: 0 }), whole = new Set(laid(t).map(bare)); // where only one of the two reaches into the strip, it comes alone
  for (const box of [[-8, 100, 8, 100.5], [-20, 200, -16, 330], [0, 0, 128, 4]]) { const part = laid(t, box); assert.ok(part.every(q => whole.has(bare(q)))); }
  assert.ok(laid(t, [-8, 100, 8, 100.5]).length > 0);
});

test('a ski that is lifted off leaves nothing', () => {
  const t = new Trail({ height: hill }), was = ride(t, 12, { up: 4, down: 8 }), p = cuts(laid(t)), alone = p.filter(q => !q.mates && !q.from1);
  assert.ok(alone.length > 10); const [, right] = was[6 * 60];
  assert.ok(!p.some(q => Math.hypot(q.b[0] - right.a[0], q.b[2] - right.a[2]) < 0.1), 'nothing under it while it is up'); assert.ok(p.length > 2 * alone.length);
});

test('two skis cost the memory of two boards at the most', () => {
  const t = new Trail({ height: hill }); ride(t, 120); const km = 0.012 * 120, kb = (t.count * BYTES) / 1024 / km; console.log(`${kb.toFixed(1)} KB a km on skis`); assert.ok(kb < 40);
});

test('a trail written down before there were skis comes back as it was', () => {
  const t = new Trail({ height: hill }); ride(t, 200, { craft: 'board', of: 1 }); assert.ok(t.count > BLOCK, 'more than one block');
  const note = { ...structuredClone(t.note), version: 1 }, old = new Map([...t.blocks.keys()].map(k => { const b = t.saved(k), n = b.length / BYTES, o = new Uint8Array(n * 24); for (let i = 0; i < n; i++) o.set(b.subarray(i * BYTES, i * BYTES + 24), i * 24); return [k, o]; }));
  const u = new Trail({ height: hill }); assert.equal(u.restore(note, old), t.count); assert.ok(u.renewed); assert.deepEqual(laid(u), laid(t));
});

test('what was scratched into ice is a scratch again', () => {
  const t = new Trail({ height: hill }); ride(t, 6, { scratch: 0.8 }); assert.ok(cuts(laid(t)).every(q => Math.abs(q.scratch - 0.8) < 0.02));
});

test('how a map is laid does not hang on how many pictures it took to ride there', () => {
  const t = new Trail({ height: hill }), u = new Trail({ height: hill }), go = (trail, n) => { for (let i = 0; i <= n; i++) { const z = (20 * i) / n, T = [0, -0.05, 1], S = [-1, 0, 0]; trail.press([-0.15, 0.15].map(x => ({ row: ROW.ski, a: [x, hill(x, z) - 0.03, z], T, S, sink: 0.03, scratch: 0 })), 0); } trail.lift(); };
  go(t, 60); go(u, 400); const ends = p => [p[0].a, p.at(-1).b].flat(); ends(cuts(laid(t))).forEach((v, i) => assert.ok(Math.abs(v - ends(cuts(laid(u)))[i]) < 0.01));
});

test('snow that still slides behind him is worked out in slices: every cell of it, none twice, and fewer than one box has where he rides aslant', () => {
  assert.deepEqual(slices([]), []);
  assert.deepEqual(slices([[3, 4, 50, 60]]), [[3, 4, 50, 60]]);
  for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [-1, 0.4], [0.3, -1]]) {
    const boxes = Array.from({ length: 24 }, (_, i) => [400 + i * 22 * dx - 60, 400 + i * 22 * dz - 60, 400 + i * 22 * dx + 60, 400 + i * 22 * dz + 60].map(Math.round)), out = slices(boxes);
    const has = (b, x, z) => x >= b[0] && x < b[2] && z >= b[1] && z < b[3];
    let cells = 0;
    for (let x = -300; x < 1100; x += 7) for (let z = -300; z < 1100; z += 7) { const n = out.filter(b => has(b, x, z)).length; cells += n; assert.ok(n < 2, 'no cell twice'); if (boxes.some(b => has(b, x, z))) assert.equal(n, 1, `${x} ${z} is left out`); }
    const whole = (Math.max(...boxes.map(b => b[2])) - Math.min(...boxes.map(b => b[0]))) * (Math.max(...boxes.map(b => b[3])) - Math.min(...boxes.map(b => b[1])));
    if (dx && dz) assert.ok(cells * 49 < 0.8 * whole, 'aslant it saves a fifth and more'); else assert.equal(out.length, 1);
  }
});

test('laid over far into a steep hill a ski cuts a groove, never a pit: seen from above there is always something of its base', () => {
  const up = (T, S) => S[2] * T[0] - S[0] * T[2], dot = (a, b) => a.reduce((n, v, k) => n + v * b[k], 0);
  for (const row of [ROW.board, ROW.ski]) for (const pitch of [-0.7, -0.3, 0, 0.5]) for (const yaw of [0, 1, 2.5]) {
    let was = null; const { lies } = ROWS[row];
    for (let roll = -2.2; roll <= 2.2; roll += 0.01) {
      const { T, S } = ways(yaw, pitch, roll), s = upright(row, T, S), n = up(T, s);
      assert.ok(n >= lies - 1e-9, `${roll}: ${n}`); if (up(T, S) >= lies) assert.equal(s, S, 'whatever lies so already stays as it is');
      assert.ok(Math.abs(dot(s, T)) < 1e-9 && Math.abs(Math.hypot(...s) - 1) < 1e-9); assert.ok(S[1] * s[1] > -1e-9, 'the low side stays the low side');
      if (was) assert.ok(Math.hypot(...s.map((v, k) => v - was[k])) < 0.012, 'and it never jumps'); was = s;
    }
  }
  const t = new Trail({ height: hill }), T = [0, -0.3, 0.954]; // kept so by an older game, it is laid back as well
  for (let i = 0; i <= 60; i++) { const { T: a, S } = ways(Math.PI, -0.3, 1.7); t.press([{ row: ROW.board, a: [0, hill(0, i / 5) - 0.1, i / 5], T: a, S, sink: 0.1 }], 0); }
  t.lift(); const p = cuts(laid(t)); assert.ok(p.length > 5); for (const q of p) for (const S of [q.aS, q.bS]) assert.ok(up(T, S) > 0.14);
});
