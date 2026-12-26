import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { Rider } from '../src/rider.js';
import { corked } from '../src/motion/cork.js';
const Y = new Vector3(0, 1, 0), up = r => new Vector3(0, 1, 0).applyQuaternion(r.tilt);
/** An edge into a slope that much steeper. */
const edge = more => {
  const s = { y: 0, gx: 0, gz: 0 }, h = z => (z > -12 ? 0 : z > -22 ? 0.012 * (z + 12) ** 2 : 1.2 - (-22 - z) * more) + 0.29 * z;
  const g = {
    sample: (x, z) => ((s.y = h(z)), (s.gx = 0), (s.gz = (h(z + 0.05) - h(z - 0.05)) / 0.1), s),
    height: (x, z) => h(z),
    normal: (x, z, out) => (g.sample(x, z), out.set(0, 1, -s.gz).normalize()),
    surface: (x, z, k) => (k ? 0 : 1),
  };
  return g;
};
function jump(keys, more = 0.1) {
  const r = new Rider(edge(more)), rows = [];
  r.place(0, 0, 0, 16);
  let done = null;
  r.onLand = d => (done ??= d.air > 0.4 ? d : null);
  for (let i = 0; i < 120 * 4.5 && !done; i++) {
    const t = i / 120;
    Object.assign(r.input, { steer: 0, tuck: 1, brake: 0, jump: t >= 0.7 && t < 1.2, pitch: 0 }, keys(t));
    r.step(1 / 120);
    if (!r.grounded) rows.push({ t, left: r.landing?.time ?? 9, up: up(r), pos: r.pos.clone(), q: r.tilt.clone() });
  }
  return { r, rows, done };
}
const over = row => Math.acos(Math.min(row.up.y, 1)) * 57.3;
test('a turn held in a long jump lies over and is level again before the snow', () => {
  for (const way of [1, -1]) {
    const { rows, done, r } = jump(t => (t > 1.2 && t < 2.6 ? { steer: way } : {}));
    assert.ok(done && done.air > 1.6, 'a long flight, and he lands it');
    assert.ok(Math.abs(done.spin) > 5, `more than one turn, ${done.spin}`);
    const most = rows.reduce((m, x) => (over(x) > over(m) ? x : m));
    assert.ok(over(most) > 60 && over(most) < 110, `lies over by ${over(most)}`);
    assert.ok(most.up.x * way > 0.6, 'his head to the inside of the turn');
    assert.ok(over(rows.at(-1)) < 4, `level at the snow: ${over(rows.at(-1))}`);
    assert.ok(r.tilt.angleTo(new Quaternion()) < 1e-6);
    let jerk = 0;
    for (let i = 2; i < rows.length; i++) jerk = Math.max(jerk, Math.abs(rows[i].q.angleTo(rows[i - 1].q) - rows[i - 1].q.angleTo(rows[i - 2].q)) * 120);
    assert.ok(jerk < 1.2, `never in jerks: ${jerk}`);
  }
});
test('short jumps, half turns and flights without a turn stay upright', () => {
  assert.ok(Math.max(...jump(t => (t > 1.2 ? { steer: 1 } : {}), -0.24).rows.map(over)) < 25, 'a short one');
  assert.equal(Math.max(...jump(() => ({})).rows.map(over)), 0);
  assert.ok(Math.max(...jump(t => (t > 1.2 && t < 1.5 ? { steer: 1 } : {})).rows.map(over)) < 30, 'a half turn');
});
test('the flight itself knows nothing of it', () => {
  const keys = t => (t > 1.2 && t < 2.6 ? { steer: 1 } : {}), a = jump(keys), b = (() => {
    const real = Quaternion.prototype.setFromUnitVectors;
    Quaternion.prototype.setFromUnitVectors = function () { return this.identity(); }; // the same ride without any lying over
    try { return jump(keys); } finally { Quaternion.prototype.setFromUnitVectors = real; }
  })();
  assert.deepEqual(a.done, b.done);
  assert.ok(a.rows.at(-1).pos.equals(b.rows.at(-1).pos));
});
test('in a film it is the same at a moment, however one got there, and close to what was seen', () => {
  const { rows } = jump(t => (t > 1.2 && t < 2.6 ? { steer: 1 } : {})), from = rows[0].t, whole = rows.at(-1).t - from;
  const r = { tilt: new Quaternion(), spinRate: 5.5, flip: 0, vel: new Vector3(0, 0, -16) };
  const mid = rows[Math.round(rows.length * 0.5)];
  corked(r, mid.t - from, whole - (mid.t - from));
  assert.ok(up(r).angleTo(mid.up) * 57.3 < 25, `${up(r).angleTo(mid.up) * 57.3} degrees apart`);
  corked(r, whole, 0);
  assert.ok(up(r).angleTo(Y) < 1e-6);
});
