import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Ground } from '../src/ground.js';
import { Walker } from '../src/walker.js';
const dir = new URL('../data/baked/', import.meta.url),
  b = fs.readFileSync(new URL('height_2m.f32', dir)),
  ground = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', dir))),
    new Float32Array(b.buffer, b.byteOffset, b.length / 4),
    fs.readFileSync(new URL('control_4m.rgba', dir)),
  );
const walk = (yaw, s, run) => {
  const w = new Walker(ground);
  w.place(-5901, 78, yaw);
  w.input.y = 1;
  w.input.run = run;
  const ev = [];
  for (let i = 0; i < s * 120; i++) {
    w.step(1 / 120);
    ev.push(...w.events.map(e => ({ ...e, t: i / 120, px: w.pos.x, pz: w.pos.z })));
    w.events.length = 0;
  }
  return { w, ev };
};
test('boots alternate, and each lands on its own side whichever way you face', () => {
  for (const yaw of [0, 1.3, Math.PI, -2]) {
    const s = walk(yaw, 10).ev.filter(e => e.type === 'step');
    assert.ok(s.length > 10);
    s.forEach((e, i) => {
      if (i) assert.equal(e.side, -s[i - 1].side);
      const right = (e.x - e.px) * Math.cos(yaw) + (e.z - e.pz) * Math.sin(yaw);
      assert.ok(right * e.side > 0.05, `side ${e.side} offset ${right}`);
    });
  }
});
test('walking cadence is human', t => {
  const s = walk(0, 20).ev.filter(e => e.type === 'step'),
    hz = (s.length - 1) / (s.at(-1).t - s[0].t);
  t.diagnostic(`${(hz * 60).toFixed()} steps a minute`);
  assert.ok(hz > 1.3 && hz < 2.3);
});
test('each step has a push-off from the same boot', () => {
  const ev = walk(0.5, 8).ev,
    toes = ev.filter(e => e.type === 'toe');
  assert.ok(toes.length > 5);
  for (const e of toes) {
    const prev = ev.filter(q => q.type === 'step' && q.t < e.t && q.side === e.side);
    if (ev.indexOf(e) > 2) assert.ok(prev.length);
  }
});
test('uphill is slower than flat', () => {
  const w = new Walker(ground),
    n = ground.normal(2440, 40, w.vel.clone()),
    up = Math.atan2(-n.x, n.z);
  w.place(2440, 40, up);
  w.input.y = 1;
  for (let i = 0; i < 360; i++) w.step(1 / 120);
  assert.ok(w.speed < 1.2 && w.speed > 0.05, `${w.speed}`);
});
test('the game lets a second of walking take a second', () => {
  const src = fs.readFileSync(new URL('../src/play.js', import.meta.url), 'utf8'),
    adds = src.match(/this\.acc\s*\+\s*dt/g) ?? [];
  assert.equal(adds.length, 1, 'time is added to the clock in one place only');
  const { w } = walk(0, 10);
  assert.ok(Math.hypot(w.pos.x + 5901, w.pos.z - 78) < 18, 'ten seconds of walking stay under 18 m');
});
