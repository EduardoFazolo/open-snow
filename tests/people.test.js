import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Flow, even, share } from '../src/people/flow.js';
import { Work, out } from '../src/people/groomers.js';

const dice = (n = 7) => () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
// Two runs down an even slope of 25 %; the second leads on from the end of the first. Trees stand 12 m beside the middle of the first.
const pistes = [
  { kind: 'downhill', level: 'easy', pts: [[0, 0], [30, 500], [0, 1200]] },
  { kind: 'downhill', level: 'easy', pts: [[0, 2600], [40, 1900], [0, 1210]] }, // drawn uphill, as some are
  { kind: 'nordic', level: 'easy', pts: [[0, 0], [900, 0]] },
];
const make = (more = {}) => new Flow({ pistes, height: (x, z) => 2000 - 0.25 * z, free: x => Math.abs(x) < 45, rnd: dice(), many: 60, per: 32, ...more });
const eye = { x: 0, z: 600 }, none = () => false;
const run = (f, seconds, each = () => {}, me = null, hour = 11) => { for (let i = 0; i < seconds * 60; i++) f.update(1 / 60, typeof eye === 'function' ? eye(i) : eye, typeof me === 'function' ? me(i / 60) : me, hour, none), each(i / 60); };

test('a run is a line of even steps', () => {
  const l = even([[0, 0], [0, 7], [0, 100]]);
  assert.equal(l.n, 20);
  for (let i = 2; i < l.n; i++) assert.ok(Math.abs(l.z[i] - l.z[i - 1] - 5) < 0.3);
});
test('they ride down, never up, never stand in each other, never jump and never leave the run', () => {
  const f = make();
  const last = new Map();
  let up = 0, steps = 0, off = 0, fast = 0, jumps = 0, touch = 0, pairs = 0;
  run(f, 60, t => {
    for (const p of f.people) {
      if (!p.alive) { last.delete(p); continue; }
      const was = last.get(p);
      if (was && was.look === p.look) {
        const d = Math.hypot(p.x - was.x, p.z - was.z);
        steps++, (up += p.y > was.y + 0.02), (jumps += d > (p.v + 6) / 60 + (p.far < 260 ? 0.12 : 1.5));
      }
      last.set(p, { x: p.x, y: p.y, z: p.z, look: p.look });
      off += Math.abs(p.x) > 47, (fast = Math.max(fast, p.v));
    }
    if (t > 5) for (const p of f.close) for (const q of f.close) if (p !== q) pairs++, (touch += Math.hypot(p.x - q.x, p.z - q.z) < 0.45);
  });
  assert.ok(steps > 1e5);
  assert.equal(up, 0);
  assert.equal(jumps, 0);
  assert.equal(off, 0);
  assert.ok(touch / pairs < 1e-3, `${touch} of ${pairs}`);
  assert.ok(fast > 8 && fast < 16.5, `${fast}`);
});
test('somebody who comes down among them is let through', () => {
  const at = t => { const z = (t * 17) % 1100; return { x: 30 * Math.min(z / 500, (1200 - z) / 700), z, vx: z < 500 ? 1.02 : -0.73, vz: 17 }; };
  let n = 0;
  const nearest = [];
  for (let k = 1; k < 7; k++) {
    let near = 1e9;
    const f = make({ many: 90, per: 21, rnd: dice(k * 7919) });
    run(f, 60, t => {
      const { x, z } = at(t);
      if (t > 1 && z > 60) for (const p of f.close) { const d = Math.hypot(p.x - x, p.z - z); n += d < 10; near = Math.min(near, d); }
    }, at);
    nearest.push(near);
  }
  assert.ok(n > 300, `${n}`);
  // of sixty such rides two come closer than a metre
  assert.ok(nearest.filter(d => d < 1).length < 2 && Math.min(...nearest) > 0.4, `${nearest}`);
});
test('nobody ever loses their place, wherever they first appear', () => {
  for (let k = 1; k < 30; k++) {
    const f = make({ rnd: dice(k * 104729), many: 90, per: 21 });
    run(f, 3);
    for (const p of f.people) for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'off', 'hard']) assert.ok(!p.alive || Number.isFinite(p[key]), `${key} ${k}`);
  }
});
test('they come with the lifts and go home in the evening', () => {
  assert.equal(share(6), 0);
  assert.equal(share(19), 0);
  assert.ok(share(11) > 0.95);
  const f = make();
  run(f, 2);
  assert.ok(f.people.filter(p => p.alive).length > 20);
  run(f, 2, undefined, null, 20);
  assert.equal(f.people.filter(p => p.alive).length, 0);
});
test('on the real mountain: the whole crowd costs little and stands on groomed snow', () => {
  let data;
  try { data = JSON.parse(readFileSync('data/baked/resort.json')); } catch { return; }
  const f = new Flow({ pistes: data.pistes, height: (x, z) => 2500 - 0.2 * z, free: () => true, rnd: dice(), many: 220 });
  // A quarter of the twelve stretches must keep within the time: a busy computer makes single ones slower, never quicker, and more work in every picture makes all of them slower.
  const times = [];
  for (let k = 0; k < 12; k++) {
    const from = performance.now();
    for (let i = k * 100; i < k * 100 + 100; i++) f.update(1 / 60, { x: -4231 + i * 0.3, z: 331 + i * 0.2 }, { x: 0, z: 0, vx: 0, vz: 0 }, 11, none);
    times.push((performance.now() - from) / 100);
  }
  const ms = times.sort((a, b) => a - b)[3];
  assert.ok(f.people.filter(p => p.alive).length > 100);
  assert.ok(ms < 1.5, `${ms} ms`);
  console.log('crowd', f.people.filter(p => p.alive).length, 'close', f.close.length, ms.toFixed(3), 'ms a picture');
});

test('groomers: only at night, never off the run, never a jump, up and down and over, and they stop for somebody in front of the blade', () => {
  const height = (x, z) => 2000 - 0.25 * z, f = make(), w = new Work({ flow: f, height, rnd: dice(3), many: 3 }), eye = { x: 0, z: 600 }, hidden = () => true;
  assert.ok(!out(12) && out(21) && out(3));
  w.update(1 / 60, eye, null, 12, hidden);
  assert.equal(w.list.length, 0);
  const was = new Map(), ways = new Map(), offs = new Map();
  for (let i = 0; i < 60 * 900; i++) {
    w.update(1 / 60, eye, null, 21, hidden);
    for (const m of w.list) {
      if (!m.alive) continue;
      const o = was.get(m);
      if (o) assert.ok(Math.hypot(m.x - o.x, m.z - o.z) < 0.09, 'no jump'), assert.ok(Math.abs(m.yaw - o.yaw) < 0.02, 'no sudden turn');
      assert.ok(Math.abs(m.y - height(m.x, m.z)) < 0.05 && Math.abs(m.off) < 13);
      was.set(m, { x: m.x, z: m.z, yaw: m.yaw });
      ways.set(m, (ways.get(m) ?? new Set()).add(m.way)), offs.set(m, (offs.get(m) ?? new Set()).add(Math.round(m.off / 2)));
    }
  }
  assert.ok(w.working >= 2, 'they are at work');
  assert.ok([...ways.values()].every(s => s.size === 2) && [...offs.values()].some(s => s.size > 3), 'both ways, lane after lane');
  const m = w.list.find(m => m.alive && !m.turn), him = { x: m.x + Math.sin(m.yaw) * 14, z: m.z - Math.cos(m.yaw) * 14 };
  for (let i = 0; i < 240; i++) w.update(1 / 60, eye, him, 21, hidden);
  assert.ok(m.v < 0.05 && Math.hypot(him.x - m.x, him.z - m.z) > 6, 'it waits');
  w.update(1 / 60, eye, null, 9, hidden);
  assert.equal(w.working, 0);
});
