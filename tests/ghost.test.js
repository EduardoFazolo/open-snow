// His old runs: a run in a few kilobytes that still says where he was, and which run is shown and kept (src/ghost/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Rider } from '../src/rider.js';
import { hills } from '../tools/rider/headless.mjs';
import { put, take, most } from '../src/ghost/pack.js';
import { Writer, Way } from '../src/ghost/run.js';
import { best, pick, lines, spare, KEPT, NEAR } from '../src/ghost/pick.js';

test('whole numbers come back as they were', () => {
  const kinds = [i => i * 200 + (i % 3), i => Math.round(1e5 * Math.sin(i / 9)), () => 0, i => (i % 50 === 0 ? 2 ** 30 : -5), i => (i % 2 ? -1 : 1)];
  for (const n of [1, 2, 15, 16, 17, 33, 640])
    for (const order of [1, 2])
      kinds.forEach((f, k) => {
        const from = Int32Array.from({ length: 2 * n }, (_, i) => f(i >> 1)),
          bytes = new Uint8Array(most(n) + 3),
          end = put(from, 1, 2, n, order, bytes, 3),
          to = new Int32Array(2 * n);
        assert.ok(end <= bytes.length, 'room');
        assert.equal(take(bytes, 3, n, order, to, 1, 2), end);
        for (let i = 0; i < n; i++) assert.equal(to[2 * i + 1], from[2 * i + 1], `kind ${k}, ${n} numbers, order ${order}, place ${i}`);
      });
});

const ground = hills(0.27, 0.6);
/** The real rider on hills; each: called with every picture. */
function ride(seconds, { fps = 100, jump = false, each } = {}) {
  const r = new Rider(ground), at = new Vector3(), was = new Vector3(), w = new Writer(), real = [];
  r.place(0, 0, Math.PI, 3);
  was.copy(r.pos);
  w.begin({ x: 0, z: 0, heading: Math.PI });
  let acc = 0, t = 0;
  for (let i = 0; i < seconds * fps; i++) {
    const s = Math.sin((i / fps) * 1.6);
    r.input.tuck = 1;
    r.input.steer = s > 0.2 ? 1 : s < -0.2 ? -1 : 0;
    r.input.jump = jump && (i / fps) % 6 < 0.4;
    each?.(r, i, w, was);
    for (acc += 1 / fps; acc >= 1 / 120; acc -= 1 / 120) was.copy(r.pos), r.step(1 / 120);
    at.lerpVectors(was, r.pos, acc * 120);
    w.add(r, at, ground, false, 1 / fps);
    if (i) t += 1 / fps;
    real.push([t, at.x, at.y, at.z, r.heading, r.grounded]);
  }
  return { w, real, way: new Way(w.bytes(), ground) };
}

test('a carved run: at most 6 KB a minute, 5 cm and 2 degrees off', () => {
  const { w, real, way } = ride(60), o = {};
  assert.ok(w.bytes().length < 6 * 1024, `${w.bytes().length} bytes`);
  for (const [t, x, y, z, heading] of real) {
    way.at(t, o);
    const d = Math.hypot(o.x - x, o.z - z), turn = Math.abs(Math.atan2(Math.sin(o.heading - heading), Math.cos(o.heading - heading)));
    assert.ok(d < 0.05, `${d.toFixed(3)} m off at ${t.toFixed(2)} s`);
    assert.ok(Math.abs(o.y - y) < 0.02, `${Math.abs(o.y - y).toFixed(3)} m too high or low at ${t.toFixed(2)} s`);
    assert.ok(turn < (2 * Math.PI) / 180, `${turn} at ${t.toFixed(2)} s`);
  }
  assert.ok(Math.abs(way.duration - real.at(-1)[0]) < 0.002);
});

test('in the air he is where he flew, and lands when he landed', () => {
  const { real, way } = ride(40, { jump: true }), o = {};
  let flown = 0;
  for (const [t, x, y, z, , grounded] of real) {
    way.at(t, o);
    assert.ok(Math.hypot(o.x - x, o.y - y, o.z - z) < 0.12, `at ${t.toFixed(2)} s`);
    if (!grounded) flown++;
    else assert.ok(o.y - ground.height(o.x, o.z) < 0.1);
  }
  assert.ok(flown > 100);
});

test('writing twice while he rides on changes nothing', () => {
  const a = ride(20), b = ride(20, { each: (r, i, w) => i === 700 && w.bytes() }), o = {}, q = {};
  for (let t = 0; t < 19.9; t += 0.37) {
    a.way.at(t, o);
    b.way.at(t, q);
    assert.ok(Math.hypot(o.x - q.x, o.z - q.z) < 0.02);
  }
});

test('set back (R) there is a gap, not a line, and it adds no metres', () => {
  const far = ride(20), cut = ride(20, { each: (r, i, w, was) => i === 1000 && (r.place(r.pos.x - 60, r.pos.z, r.heading, 5), was.copy(r.pos)) });
  assert.equal([...cut.way.t.keys()].filter(i => cut.way.cut(i)).length, 1);
  assert.equal([...far.way.t.keys()].filter(i => far.way.cut(i)).length, 0);
  let long = 0;
  for (let i = 1; i < cut.way.n; i++) if (!cut.way.cut(i)) long += Math.hypot(cut.way.x[i] - cut.way.x[i - 1], cut.way.y[i] - cut.way.y[i - 1], cut.way.z[i] - cut.way.z[i - 1]);
  assert.ok(Math.abs(long - cut.w.long) < 0.02 * long);
});

test('a ghost joins where he first crosses its line', () => {
  const { way } = ride(30), o = way.at(12, {}), l = Math.hypot(o.vx, o.vz), nx = -o.vz / l, nz = o.vx / l;
  assert.ok(Math.abs(way.meets(o.x - 3 * nx, o.z - 3 * nz, o.x + 3 * nx, o.z + 3 * nz) - 12) < 0.1);
  assert.equal(way.meets(500, 500, 503, 500), null);
});

const run = (id, date, x, time, drop = 300) => ({ id, date, x, z: 0, time, drop, long: 1000 });
test('last, best and chosen', () => {
  const runs = [run('a', 1, 0, 90), run('b', 2, 10, 80), run('c', 3, 5, 95), run('short', 4, 0, 20, 60), run('far', 5, 500, 10)];
  assert.equal(pick(runs, 'last').id, 'far');
  assert.equal(pick(runs, 'best', { from: { x: 0, z: 0 } }).id, 'b', 'a short piece is not the best run');
  assert.equal(best(runs, { x: 9000, z: 0 }), null);
  assert.equal(pick(runs, 'chosen', { id: 'a' }).id, 'a');
  assert.equal(pick(runs, 'chosen', { id: 'gone' }).id, 'far');
  assert.equal(pick([], 'last'), null);
  assert.deepEqual(lines(runs, runs[0], 3).map(r => r.id), ['a', 'far', 'short']);
  assert.deepEqual(lines(runs, null, 3), []);
});
test('the oldest go, the best of a beginning and the chosen one stay', () => {
  const runs = Array.from({ length: KEPT + 10 }, (_, i) => run('r' + i, i, 0, i === 3 ? 50 : 90));
  const gone = spare(runs, 'r5');
  assert.equal(gone.length, 8);
  assert.ok(!gone.includes('r3') && !gone.includes('r5') && gone.includes('r0'));
  assert.deepEqual(spare(runs.slice(0, 20)), []);
});
/** As it was before: every run against every place. */
function plainSpare(runs, chosen) {
  const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) <= NEAR,
    list = [...runs].sort((a, b) => b.date - a.date),
    stay = new Set([...list.slice(0, KEPT).map(r => r.id), chosen]),
    places = [];
  for (const r of list) if (!places.some(p => near(p, r))) places.push(r);
  for (const p of places) stay.add(best(list, p)?.id);
  return list.filter(r => !stay.has(r.id)).map(r => r.id);
}
test('with any number of runs the same ones go as when each is held against each', () => {
  let s = 11;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647,
    odd = [NaN, Infinity, -Infinity, undefined, null, 1e300, -1e300, 2 ** 53, '12', 'x', -0],
    some = list => list[Math.floor(R() * list.length)],
    // right on the border of a place or of a square, a hair to either side, and anywhere
    spot = wide => some([() => R() * wide - wide / 2, () => (Math.round(R() * 40) - 20) * 25, () => (Math.round(R() * 40) - 20) * 32, () => (Math.round(R() * 20) - 10) * 25 * (1 + (R() - 0.5) * 1e-15), () => (Math.round(R() * 40) - 20) * 32 - 1e-13, () => 4e6 + Math.round(R() * 9) * 12.5])();
  for (let round = 0; round < 600; round++) {
    const wide = some([60, 400, 3000, 20000]),
      bad = round % 3 === 0,
      runs = Array.from({ length: Math.floor(R() * 260) }, (_, i) => ({
        id: 'r' + (bad && R() < 0.02 ? 1 : i),
        date: bad && R() < 0.05 ? some(odd) : Math.floor(R() * (round % 2 ? 40 : 1e9)),
        x: bad && R() < 0.05 ? some(odd) : spot(wide),
        z: bad && R() < 0.05 ? some(odd) : spot(wide),
        time: bad && R() < 0.05 ? some(odd) : Math.floor(R() * 20),
        drop: bad && R() < 0.05 ? some(odd) : 100 + Math.floor(R() * 9) * 50,
      })),
      chosen = R() < 0.5 ? some(runs)?.id : '';
    assert.deepEqual(spare(runs, chosen), plainSpare(runs, chosen), `store ${round}`);
  }
});
