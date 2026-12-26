// Who waits at the lifts: nobody in another, in a wall or before a chair, nobody at night, no jumps, and the way past them stays free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { skip, world } from './lifts.world.js';
import { Queues, next } from '../src/people/queue.js';
import { Riders } from '../src/people/riders.js';
import { floorAt, inHall } from '../src/resort/halls.js';

const dice = (n = 7) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const somebody = rnd => ({ ski: rnd() < 0.7, small: false, size: 0.94 + 0.12 * rnd(), mirror: 1, look: Math.floor(rnd() * 1e6) });
async function make(seed = 7) {
  const w = await world(), rnd = dice(seed), arrived = [], flow = { somebody, arrive: (...a) => arrived.push(a) }, riders = new Riders(flow); // prettier-ignore
  const queues = new Queues(w.gates, { rnd, somebody, height: (x, z) => w.ground.height(x, z), free: w.free, metres: 1.286 });
  riders.waits = (l, s, d2) => queues.fills(l, s, d2);
  const q = new Vector3();
  /** One step of a lift, as #carriers in src/resort.js takes it. */
  const step = (Q, t, dt, eye, hour, seen) => {
    riders.begin(hour, dt);
    queues.list.length = 1, queues.list[0] = Q; // prettier-ignore
    queues.update(dt, eye, hour, t, seen, riders);
    const { line } = Q.at, chairs = [];
    if (Q.at.chair) {
      const clock = t + line.phase[0], first = ((clock % line.every) + line.every) % line.every;
      for (let a = first; a < line.T; a += line.every) {
        const s = w.resort.constructor.placeAt ? 0 : w.resort.placeAt(line, a, line.paths[0].len), number = Math.round((clock - a) / line.every); // prettier-ignore
        if (s > 60) break;
        const yaw = w.resort.along(line.paths[0], s, q);
        chairs.push({ x: q.x, z: q.z, yaw, s, number });
        riders.sit(line, number, s, q, yaw, (q.x - eye.x) ** 2 + (q.z - eye.z) ** 2, false, w.resort.way, line.pace(s));
      }
    }
    return chairs;
  };
  return { ...w, queues, all: [...queues.list], riders, step };
}
const busy = () => true, idle = () => false;

test('nearly every lift has an entrance', { skip }, async () => {
  const { gates, none } = await world();
  assert.ok(gates.length >= 18, `${gates.length}; none: ${none.map(n => `${n.name}: ${n.why}`)}`);
  for (const n of ['Crêtes', 'Diable', 'Venosc', 'Jandri I']) assert.ok(gates.some(g => g.name === n), n);
});
test('a full queue: nobody in anybody, in a wall or under a chair, no jumps, everybody moves up', { skip }, async () => {
  const { all, step, riders, free, resort } = await make();
  for (const Q of all) {
    const { at } = Q, h = at.hall, eye = { x: at.x + 6, y: 1e4, z: at.z + 6 }, name = at.name; // prettier-ignore
    const dt = 1 / 20, was = new Map(), ridden = new Map(); // prettier-ignore
    let gone = 0, came = 0, sat = 0, most = 0, close = 0, pairs = 0; // prettier-ignore
    const known = new Set();
    for (let i = 0; i < 150 / dt; i++) {
      const t = 1000 + i * dt, before = new Set(Q.people), chairs = step(Q, t, dt, eye, 11, idle);
      for (const p of Q.people) {
        const b = was.get(p);
        if (b) {
          const d = Math.hypot(p.x - b.x, p.z - b.z), turn = Math.abs(Math.atan2(Math.sin(p.yaw - b.yaw), Math.cos(p.yaw - b.yaw)));
          assert.ok(d < 3 * dt + 0.02, `${name}: a jump of ${d.toFixed(2)} m, ${p.state}`);
          assert.ok(turn < 2.7 * dt, `${name}: turns ${turn.toFixed(2)} at once`);
        }
        was.set(p, { x: p.x, z: p.z, yaw: p.yaw });
        if (!known.has(p)) known.add(p), i && came++; // prettier-ignore
        // on foot and on skis: on free ground, only the last steps into a house or a cabin are not
        if (p.state !== 'go' && p.state !== 'in') assert.ok(free(p.x, p.z, 0.12), `${name}: ${p.state} in a wall at ${p.x.toFixed(1)} ${p.z.toFixed(1)}`);
        if (h && p.state === 'wait') assert.ok(floorAt(h, p.x, p.z) !== null && inHall(h, p.x, p.z), `${name}: beside the floor`);
        for (const o of Q.people) if (o !== p && p.look < o.look) pairs++, (close += Math.hypot(p.x - o.x, p.z - o.z) < 0.4); // prettier-ignore
        // a chair never comes from behind through somebody: only those it picks up are near its seat
        if (at.chair && !at.door)
          for (const c of chairs) {
            const X = p.x - c.x, Z = p.z - c.z, ahead = -X * Math.sin(c.yaw) - Z * Math.cos(c.yaw), side = X * Math.cos(c.yaw) - Z * Math.sin(c.yaw); // prettier-ignore
            if (Math.abs(side) < at.line.seats * 0.25 + 0.2 && Math.abs(ahead) < 0.35) assert.ok(p.state === 'go' && c.s > at.sit - 0.7, `${name}: a chair goes through somebody who is in ${p.state}, chair at ${c.s.toFixed(1)} of ${at.sit}`);
          }
      }
      for (const p of before) if (!p.alive) gone++;
      for (const p of riders.list) {
        const b = ridden.get(p);
        if (b) assert.ok(Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) < (at.line.speed + 4) * dt + 0.02, `${name}: a jump on the chair`);
        else if (p.from) sat++; // prettier-ignore
        ridden.set(p, { x: p.x, y: p.y, z: p.z });
      }
      most = Math.max(most, Q.people.length);
    }
    assert.ok(most <= at.files * at.rows + 12 && most >= 4, `${name}: ${most} people`);
    if (!at.line.shuttle) assert.ok(gone >= 3, `${name}: ${gone} got on`);
    if (!at.line.shuttle) assert.ok(came >= 2, `${name}: ${came} came`);
    if (at.chair && !at.door) assert.ok(sat >= 5, `${name}: ${sat} sat down`);
    assert.ok(close / Math.max(pairs, 1) < 2e-3, `${name}: ${close} of ${pairs} pairs stand in each other`);
  }
});
test('nobody at three at night, few in the late afternoon, nobody far away', { skip }, async () => {
  const { all, step } = await make();
  for (const Q of all) {
    const eye = { x: Q.at.x + 6, y: 1e4, z: Q.at.z + 6 };
    step(Q, 1000, 0.05, eye, 3, idle);
    for (let i = 0; i < 60; i++) step(Q, 1000 + i, 0.05, eye, 3, idle);
    assert.equal(Q.people.length, 0, Q.at.name);
    step(Q, 1100, 0.05, eye, 11, idle);
    const full = Q.people.length;
    step(Q, 1101, 0.05, eye, 17, idle);
    assert.ok(Q.people.length < full * 0.5 && full >= 4, `${Q.at.name}: ${full}, at five ${Q.people.length}`);
    step(Q, 1102, 0.05, { x: eye.x + 700, y: 1e4, z: eye.z }, 11, idle);
    assert.equal(Q.people.length, 0);
  }
});
test('nobody comes into being while somebody looks', { skip }, async () => {
  const { all, step } = await make();
  for (const Q of all) {
    const eye = { x: Q.at.x + 6, y: 1e4, z: Q.at.z + 6 };
    step(Q, 1000, 0.05, eye, 11, busy);
    const there = new Set(Q.people);
    for (let i = 1; i < 800; i++) {
      step(Q, 1000 + i * 0.05, 0.05, eye, 11, busy);
      for (const p of Q.people) assert.ok(there.has(p), Q.at.name);
    }
  }
});
test('the way past the files is free, and he is never held up by them', { skip }, async () => {
  const { all, free } = await make();
  for (const { at } of all) {
    if (!at.hall) {
      // beside the lane there is room to ski up to the chair
      const [a, b] = [at.slot(at.rows, at.files + 0.9), at.slot(at.rows, -1.9)];
      assert.ok(free(...a) || free(...b), `${at.name}: shut on both sides`);
      continue;
    }
    // from the way in along the wall to the end of the files
    for (let i = 1; i < at.entry.length; i++)
      for (let f = 0; f <= 1; f += 0.05) {
        const [a, b] = [at.entry[i - 1], at.entry[i]], x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; // prettier-ignore
        assert.ok(free(x, z, 0.12), `${at.name}: the way in is shut at ${i} ${f.toFixed(2)}`);
        for (let r = 0; r < at.rows; r++) for (let j = 0; j < at.files; j++) assert.ok(Math.hypot(...at.slot(r, j).map((v, k) => v - [x, z][k])) > 0.55, `${at.name}: somebody stands in the way in`);
      }
  }
});
test('the seconds until the next chair count down to the one that comes', { skip }, async () => {
  const { gates, resort } = await world(), g = gates.find(g => g.name === 'Crêtes'), a = next(g.line, 0, g.at, 1000), b = next(g.line, 0, g.at, 1000 + a.left - 0.01); // prettier-ignore
  assert.equal(a.number, b.number);
  assert.ok(Math.abs(b.left - 0.01) < 1e-6);
  assert.ok(Math.abs(resort.placeAt(g.line, 1000 + a.left + g.line.phase[0] - a.number * g.line.every, g.line.paths[0].len) - g.sit) < 0.05);
});
test('when he gets on himself and the chairs move for it, nobody jumps', { skip }, async () => {
  const { all, step, riders } = await make();
  for (const Q of all.filter(q => q.at.chair)) {
    const { at } = Q, eye = { x: at.x + 6, y: 1e4, z: at.z + 6 }, home = at.line.phase, was = new Map(); // prettier-ignore
    let n = 0;
    for (let i = 0; i < 1600; i++) {
      if (i && i % 173 === 0) at.line.phase = [at.line.phase[0] + 2.7, at.line.phase[1] + 2.7], riders.lines.clear(); // prettier-ignore
      step(Q, 1000 + i * 0.05, 0.05, eye, 11, idle);
      for (const p of Q.people) {
        const b = was.get(p);
        if (b) n++, assert.ok(Math.hypot(p.x - b.x, p.z - b.z) < 0.17, at.name); // prettier-ignore
        was.set(p, { x: p.x, z: p.z });
      }
      for (const p of riders.list) if (p.from?.dx !== undefined) assert.ok(Math.hypot(p.from.dx, p.from.dy, p.from.dz) < 1.6, `${at.name}: ${Math.hypot(p.from.dx, p.from.dy, p.from.dz).toFixed(2)} m from where he stood to the seat`);
    }
    assert.ok(n > 1000);
    at.line.phase = home;
  }
});
