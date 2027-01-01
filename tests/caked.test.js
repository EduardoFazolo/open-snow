// Snow sticks where it landed, never without end, and leaves again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE, Figure, Rider, hills, orient } from '../tools/rider/headless.mjs';
import { FIELD } from '../src/motion/caked.js';

const dt = 1 / 60, q = new THREE.Quaternion();
const setup = groomed => {
  const ground = hills(0.25, 0.6, groomed), r = new Rider(ground), fig = new Figure(), snow = fig.dress.snow, shed = [];
  r.place(0, 0, Math.PI, 11);
  snow.onShed = e => shed.push({ ...e, point: { ...e.point } });
  return { r, fig, snow, shed };
};
const ride = ({ r, fig }, seconds, speed) => {
  for (let i = 0; i < 60 * seconds; i++) {
    if (speed) r.vel.setLength(speed);
    Object.assign(r.input, { steer: Math.sin(i / 30), tuck: 1 });
    for (let k = 0; k < 2; k++) r.step(1 / 120);
    r.crash = 0;
    fig.update(r, r.pos, orient(r, q), dt, i * dt);
  }
};
const fall = ({ r, fig }) => {
  fig.fall({ vel: r.vel });
  let most = 0;
  for (let i = 0; i < 60 * 14 && fig.ragdoll.active; i++) fig.update(r, r.pos, q, dt, i * dt), (most = Math.max(most, mean(fig.dress.snow, 'coat')));
  return most;
};
const mean = (snow, ...names) => {
  const all = snow.names, ks = names.map(n => all.indexOf(n));
  let s = 0, n = 0;
  for (let i = 0; i < snow.n; i++) if (ks.includes(snow.part[i])) (s += snow.thick[i]), n++;
  return (1000 * s) / n;
};

test('each snow texel holds depth and dampness, also over the seams and deck edges', () => {
  const { snow } = setup(1), { sheet, thick, damp } = snow;
  assert.equal(sheet.length, 2 * FIELD.width * FIELD.height);
  for (let i = 0; i < snow.n; i++) {
    thick[i] = (i + 1) / 1e6;
    damp[i] = 1 - i / snow.n;
  }
  snow.update(null, null, 0); // lay out the fields without advancing the simulation
  let start = 0;
  for (const { U, R, row, flat } of snow.parts) {
    for (let y = 0; y < R + 2; y++) for (let x = 0; x < Math.min(FIELD.width, U + 3); x++) {
      const r = Math.max(0, Math.min(y - 1, R - 1));
      const c = flat ? Math.max(0, Math.min(x - 1, U - 1)) : (x + U - 1) % U;
      const i = start + r * U + c, k = 2 * ((row + y) * FIELD.width + x);
      assert.equal(sheet[k], thick[i]);
      assert.equal(sheet[k + 1], damp[i]);
    }
    start += U * R;
  }
  assert.equal(start, snow.n);
});

test('a run leaves the jacket clean, powder coats the legs, a fall cakes all of him', () => {
  const run = setup(1), deep = setup(0);
  ride(run, 6, 11), ride(deep, 6, 11);
  assert.ok(mean(run.snow, 'coat', 'head') < 0.1, 'clean on a run');
  assert.ok(mean(deep.snow, 'leg0', 'leg1') > 4 * mean(run.snow, 'leg0', 'leg1'), 'powder on the legs');
  assert.ok(mean(deep.snow, 'coat') < 0.5 * mean(deep.snow, 'leg0', 'leg1'), 'more below than above');
  const before = mean(deep.snow, 'coat');
  const most = fall(deep), left = mean(deep.snow, 'coat');
  assert.ok(most > before + 1.5, 'caked by a fall');
  assert.ok(left > 0.25 * most && left < 0.8 * most, `part of it falls off when he gets up: ${left} of ${most}`);
  for (const v of deep.snow.thick) assert.ok(v >= 0 && v < 0.03);
  const after = mean(deep.snow, 'coat', 'arm0', 'arm1');
  const rest = setup(1);
  rest.snow.thick.set(deep.snow.thick);
  ride(rest, 40, 12);
  assert.ok(mean(rest.snow, 'coat', 'arm0', 'arm1') < 0.8 * after, 'less after 40 seconds of riding');
  assert.ok(rest.shed.length > 0, 'and pieces came off');
  assert.ok(Math.max(...rest.snow.damp) > 0.1, 'damp cloth stays');
});

test('the same ride leaves the same snow', () => {
  const a = setup(0), b = setup(0);
  for (const s of [a, b]) ride(s, 2), fall(s);
  assert.deepEqual(a.snow.thick, b.snow.thick);
  assert.equal(a.shed.length, b.shed.length);
});

test('thrown snow lands on the side it comes from', () => {
  const s = setup(1);
  ride(s, 1, 8);
  s.snow.thick.fill(0);
  const p = s.fig.world[14].p, v = new THREE.Vector3(-8, 0, 0);
  s.snow.pelt({ x: p.x, y: p.y, z: p.z }, v, 2, 0.5);
  let front = 0, back = 0;
  s.snow.thick.forEach((t, i) => (s.snow.normal[3 * i] > 0 ? (front += t) : (back += t)));
  assert.ok(front > 0 && back === 0);
});

test('the same snow stays on him at 60 and at 100 pictures a second', () => {
  const [a, b] = [60, 100].map(fps => {
    const r = new Rider(hills(0.3, 0.5, 1)), fig = new Figure(), q = new THREE.Quaternion(), { snow, cloth } = fig.dress;
    r.place(0, 0, 2.5, 12);
    for (let i = 0; i < fps * 3; i++) {
      r.input.steer = Math.sin((i / fps) * 3);
      r.step(1 / fps);
      r.crash = 0;
      fig.update(r, r.pos, orient(r, q), 1 / fps, i / fps);
      if (i === 10) snow.thick.fill(0.008);
    }
    return snow.thick.subarray(0, cloth.count).reduce((s, v) => s + v, 0);
  });
  assert.ok(Math.abs(a / b - 1) < 0.15, `${a} and ${b}`);
});
