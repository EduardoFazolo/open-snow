import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { Chase } from '../src/chase.js';
import { Walker } from '../src/walker.js';
import { plane } from '../tools/rider/feet.mjs';

// One house of 10 by 8 m, turned by 0.5, its roof at 6 m, and him walking round it with the lens behind him.
const B = [0, 0, 0.5, 5, 4, 6], bg = new Map();
for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) bg.set(i * 4096 + j, [0]);
const resort = { boxes: B, bg, trees: [], cellAt: () => null };
const inside = (q, room) => {
  const c = Math.cos(B[2]), s = Math.sin(B[2]), u = q.x * c + q.z * s, w = q.z * c - q.x * s;
  return Math.abs(u) < B[3] + room && Math.abs(w) < B[4] + room && q.y < B[5];
};
const play = (x, z, yaw, pitch, deg = 0) => {
  const ground = plane(deg), walker = new Walker(ground), chase = new Chase(resort, ground), cam = new PerspectiveCamera();
  walker.place(x, z, yaw);
  walker.pitch = pitch;
  return { walker, cam, chase, ground, hands: { floor: ground.height } };
};
test('from behind the lens never gets into a house', () => {
  let seen = 0;
  for (let a = 0; a < 40; a++) for (const d of [0.36, 0.6, 1.5, 3]) for (let y = 0; y < 16; y++) for (const pitch of [-0.7, 0, 0.6]) {
    // a place d metres outside the walls
    const t = (a / 40) * 2 * Math.PI, u = Math.max(Math.min(9 * Math.cos(t), 5), -5), w = Math.max(Math.min(9 * Math.sin(t), 4), -4),
      U = u + (Math.abs(u) === 5 ? Math.sign(u) * d : 0), W = w + (Math.abs(w) === 4 ? Math.sign(w) * d : 0), c = Math.cos(0.5), s = Math.sin(0.5);
    const p = play(U * c - W * s, U * s + W * c, (y / 16) * 2 * Math.PI, pitch);
    if (!p.chase.foot(p, 1 / 60, true)) continue;
    seen++;
    assert.ok(!inside(p.cam.position, 0.2), `in the wall at ${a} ${d} ${y}`);
  }
  assert.ok(seen > 4000, `${seen} of 7680 places have room`);
});
test('nor into the snow, uphill, downhill, looking up or down', () => {
  for (const deg of [0, 15, 35]) for (let y = 0; y < 16; y++) for (const pitch of [-1.4, -0.5, 0, 0.6, 1.2]) {
    const p = play(60, 60, (y / 16) * 2 * Math.PI, pitch, deg);
    p.chase.resort = { ...resort, bg: new Map() };
    p.chase.foot(p, 1 / 60, true);
    const c = p.cam.position;
    assert.ok(c.y - p.ground.height(c.x, c.z) > 0.24, `under the snow on ${deg} degrees`);
  }
});
test('walking past a corner the lens does not jump out, only in', () => {
  const p = play(6.5, -9, Math.PI, 0);
  let was = null, most = 0;
  for (let i = 0; i < 600; i++) {
    p.walker.pos.z += 1.6 / 60;
    const ok = p.chase.foot(p, 1 / 60, !i), far = p.cam.position.distanceTo(p.walker.pos);
    if (ok && was) most = Math.max(most, far - was);
    was = ok ? far : null;
  }
  assert.ok(most < 0.12, `${most.toFixed(2)} m in one picture`);
});
