import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Vector3 } from 'three';
import { Ground } from '../src/ground.js';
import { Rider } from '../src/rider.js';
const dir = new URL('../data/baked/', import.meta.url),
  DT = 1 / 120,
  f32 = n => {
    const b = fs.readFileSync(new URL(n, dir));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  };
const ground = new Ground(
  JSON.parse(fs.readFileSync(new URL('terrain.json', dir))),
  f32('height_2m.f32'),
  fs.readFileSync(new URL('control_4m.rgba', dir)),
);
test('changing edge never snaps the rider sideways', t => {
  const X = 2440,
    Z = 40,
    n = ground.normal(X, Z, new Vector3()),
    r = new Rider(ground),
    f = new Vector3(),
    s = new Vector3(),
    was = new Vector3();
  r.place(X, Z, Math.atan2(n.x, -n.z), 13);
  let last = null,
    worst = 0,
    slip = 0,
    turn = 0,
    air = 0;
  for (let i = 0; i < 8 / DT; i++) {
    r.input.steer = Math.floor((i * DT) / 1.4) % 2 ? 0.9 : -0.9;
    was.copy(r.vel);
    const h = r.heading;
    r.step(DT);
    if (!r.grounded) air = 0.1;
    if ((air -= DT) > 0) {
      last = null; // nothing brakes him by itself any more: at 70 km/h he flies off humps, and a landing is no change of edge
      continue;
    }
    r.forward(f);
    s.crossVectors(f, r.normal);
    const a = r.vel.clone().sub(was).dot(s) / DT;
    if (last !== null) worst = Math.max(worst, Math.abs(a - last));
    last = a;
    slip = Math.max(slip, Math.abs(r.vel.dot(s)));
    turn += Math.abs(r.heading - h);
  }
  t.diagnostic(
    `largest sideways jump in one step ${worst.toFixed(1)} m/s2, most sideways slip ${slip.toFixed(2)} m/s, total turning ${(turn * 57.3).toFixed()} deg`,
  );
  assert.ok(worst < 4.5, `jump ${worst}`);
});
