import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Vector3 } from 'three';
import { Ground } from '../src/ground.js';
import { Rider, G } from '../src/rider.js';
const dir = new URL('../data/baked/', import.meta.url),
  DT = 1 / 120;
const f32 = n => {
  const b = fs.readFileSync(new URL(n, dir));
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
};
const ground = new Ground(
  JSON.parse(fs.readFileSync(new URL('terrain.json', dir))),
  f32('height_2m.f32'),
  fs.readFileSync(new URL('control_4m.rgba', dir)),
);
const X = 2440,
  Z = 40,
  n = ground.normal(X, Z, new Vector3()),
  down = Math.atan2(n.x, -n.z);
const fresh = v => {
  const r = new Rider(ground);
  r.place(X, Z, down, v);
  return r;
};
const run = (r, s, each) => {
  for (let i = 0; i < s / DT; i++) {
    each?.(i * DT);
    r.step(DT);
  }
};

test('known places sit at their real altitude', () => {
  assert.ok(Math.abs(ground.height(-5957.2, -63.6) - 1648) < 6, 'village');
  assert.ok(Math.abs(ground.height(2437.4, 43.1) - 3347) < 10, 'glacier');
});
test('a 90 s glacier run stays on the snow at believable speed', t => {
  const r = fresh(2),
    y0 = r.pos.y;
  let top = 0,
    sink = 0,
    airs = 0,
    was = true;
  run(r, 90, s => {
    r.input.steer = 0.55 * Math.sin(s * 1.1);
    top = Math.max(top, r.vel.length());
    sink = Math.max(sink, ground.height(r.pos.x, r.pos.z) - r.pos.y);
    if (was && !r.grounded) airs++;
    was = r.grounded;
  });
  t.diagnostic(`top ${(top * 3.6).toFixed()} km/h, dropped ${(y0 - r.pos.y).toFixed()} m, airs ${airs}`);
  assert.ok(Number.isFinite(r.pos.lengthSq()) && sink < 0.02 && top > 6 && top < 45, `sink ${sink} top ${top}`);
});
test('straight-lining natural rollers gets air', t => {
  const r = fresh(12);
  r.input.tuck = 1;
  let airs = 0,
    was = true,
    best = 0;
  run(r, 60, () => {
    if (was && !r.grounded) airs++;
    was = r.grounded;
    best = Math.max(best, r.air);
  });
  t.diagnostic(`airs ${airs}, longest ${best.toFixed(2)} s`);
  assert.ok(airs > 0);
});
test('no energy from nothing', () => {
  const r = fresh(5),
    e = () => G * r.pos.y + r.vel.lengthSq() / 2,
    e0 = e();
  let w = -1e9;
  run(r, 40, () => {
    w = Math.max(w, e() - e0);
  });
  assert.ok(w < 5, `gained ${w}`);
});
test('steering right turns right, left turns left', () => {
  for (const d of [1, -1]) {
    const r = fresh(12),
      h = r.heading;
    r.input.steer = d;
    run(r, 1);
    assert.ok((r.heading - h) * d > 0.3);
  }
});
test('pop leaves the snow and lands', () => {
  const r = fresh(10);
  r.input.jump = true;
  run(r, 0.5);
  r.input.jump = false;
  run(r, 0.13); // the legs push for a moment first
  assert.ok(!r.grounded);
  let s = 0;
  while (!r.grounded && s < 10) {
    r.step(DT);
    s += DT;
  }
  assert.ok(s > 0.4 && s < 4, `${s}`);
});
test('braking stops the board', () => {
  const r = fresh(15);
  r.input.brake = 1;
  run(r, 6);
  assert.ok(r.vel.length() < 2, `${r.vel.length()}`);
});
