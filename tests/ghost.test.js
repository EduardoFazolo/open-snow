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

test('a run on skis knows its sport, and a skier comes out of it: lean, wedge, pushing, both skis', async () => {
  const { CRAFTS } = await import('../src/crafts/index.js'), { slope } = await import('../tools/feel/skis.mjs');
  const g = slope(15), r = new Rider(g), w = new Writer(), real = [], G = 9.81;
  r.mount(CRAFTS.skis);
  r.place(0, 0, 0, 0);
  w.begin({ x: 0, z: 0, heading: 0, craft: r.craft.name });
  assert.equal(w.facts.craft, 'skis');
  assert.equal(new Writer().begin({ x: 0, z: 0, heading: 0 }).facts.craft, 'board');
  for (let i = 0; i < 60 * 22; i++) {
    const t = i / 60;
    Object.assign(r.input, { tuck: t < 3 ? 1 : 0, steer: t > 4 && t < 16 ? Math.sin((t - 4) * 1.9) : 0, brake: t > 17 ? 1 : 0 });
    for (let k = 0; k < 2; k++) r.step(1 / 120);
    w.add(r, r.pos, g, false, 1 / 60);
    real.push({ t: i / 60, incline: r.incline, plough: r.plough, much: r.stroke.much, skis: r.skis.map(s => [s.along.clone(), s.at.clone().sub(r.pos)]) });
  }
  const way = new Way(w.bytes(), g), s = new Rider(g), o = {};
  s.mount(CRAFTS.skis);
  let lean = 0, turned = 0, far = 0, push = 0, n = 0;
  for (const k of real) {
    way.at(k.t, o);
    s.pos.set(o.x, o.y, o.z), s.vel.set(o.vx, o.vy, o.vz), s.normal.set(-o.gx, 1, -o.gz).normalize();
    s.grounded = !o.flies, s.heading = o.heading, s.edge = o.edge, s.slip = o.slip;
    Object.assign(s.input, { steer: o.steer, tuck: o.tuck, brake: o.brake });
    CRAFTS.skis.seems(s, 1 / 60, o.turning, o.back);
    if (k.t < 0.5) continue;
    n++;
    lean += Math.abs(s.incline - k.incline), push += Math.abs(s.stroke.much - k.much);
    for (const i of [0, 1]) (turned = Math.max(turned, s.skis[i].along.angleTo(k.skis[i][0]))), (far = Math.max(far, s.skis[i].at.clone().sub(s.pos).distanceTo(k.skis[i][1])));
  }
  assert.ok(lean / n < 0.06, `leans ${(lean / n).toFixed(3)} rad beside the real one`);
  assert.ok(push / n < 0.1, `pushes ${(push / n).toFixed(2)} beside`);
  assert.ok(turned < 0.45, `a ski turned by ${turned.toFixed(2)} rad`);
  assert.ok(far < 0.15, `a ski ${far.toFixed(2)} m beside its place`);
});

test('landed backwards on skis, his ghost rides backwards too', () => {
  const r = { ...new Rider(ground), vel: new Vector3(0, 0, 5), about: Math.PI }, w = new Writer().begin({ x: 0, z: 0, heading: 0, craft: 'skis' }), at = new Vector3();
  r.grab = 1, r.grabKind = 'tail';
  for (let i = 0; i < 60; i++) at.z += 0.08, w.add(r, at, ground, false, 1 / 60);
  const o = new Way(w.bytes(), ground).at(0.5, {});
  assert.equal(o.back, true);
  assert.equal(o.grab, 'tail');
});

test('the ghost of a run on skis stands on skis, each on the snow, a pole in each hand; on a board he has neither', async () => {
  const { Body } = await import('../src/ghost/body.js'), { CRAFTS } = await import('../src/crafts/index.js'), { slope } = await import('../tools/feel/skis.mjs');
  const { BufferGeometry, Color } = await import('three/webgpu'), { uniform, vec3, vec4 } = await import('three/tsl');
  const g = slope(15), t = { skyLight: () => vec3(1), sunColor: uniform(new Color()), sunDir: uniform(new Vector3(0, 1, 0)), haze: c => c, velocity: () => vec4(0) };
  const snow = Object.assign(Object.create(g), { height: (x, z) => g.height(x, z) + 0.2 }); // a hand's breadth of drift over the survey
  const body = new Body(t, { geometry: new BufferGeometry(), head: { reach: 2 } }, g, snow), at = (i, x, y, z) => {
    const e = body.map.image.data.subarray(12 * i), p = body.place.value;
    return new Vector3(e[0] * x + e[1] * y + e[2] * z + e[3], e[4] * x + e[5] * y + e[6] * z + e[7], e[8] * x + e[9] * y + e[10] * z + e[11]).add(p);
  };
  const size = i => Math.hypot(...[0, 4, 8].map(k => body.map.image.data[12 * i + k]));
  for (const craft of ['skis', 'board', 'skis']) {
    const r = new Rider(g), w = new Writer();
    r.mount(CRAFTS[craft]);
    r.place(0, 0, 0, 8);
    w.begin({ x: 0, z: 0, heading: 0, craft });
    for (let i = 0; i < 60 * 6; i++) {
      r.input.steer = Math.sin(i / 32);
      for (let k = 0; k < 2; k++) r.step(1 / 120);
      w.add(r, r.pos, g, false, 1 / 60);
    }
    const way = Object.assign(new Way(w.bytes(), g), { run: { craft } });
    body.begin();
    let off = 0;
    for (let i = 0; i < 60 * 5; i++) {
      body.pose(way, i / 60, 1 / 60);
      if (i < 30 || craft === 'board') continue;
      for (const ski of [33, 34]) { const p = at(ski, 0, -0.041, 0); off = Math.max(off, Math.abs(p.y - snow.height(p.x, p.z))); }
    }
    const has = craft === 'skis' ? 1 : 0;
    for (const i of [31, 32, 33, 34]) assert.ok(Math.abs(size(i) - has) < 1e-4, `${craft}: bone ${i} is ${size(i)}`);
    for (const i of [0, 29, 30]) assert.ok(Math.abs(size(i) - 1 + has) < 1e-4, `${craft}: bone ${i} is ${size(i)}`);
    assert.ok(off < 0.09, `a ski ${off.toFixed(3)} m off the snow`);
    assert.ok(body.map.image.data.every(Number.isFinite), 'every number is one');
  }
});
