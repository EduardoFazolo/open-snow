// The view that leaves the rider and comes back (src/ui/sight.js): no jump, never under the snow, and at the end exactly the camera of the ride.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { Sight, between, NEAR, FAR } from '../src/ui/sight.js';
const ground = { west: -9000, north: -8000, w: 9000, h: 8000, step: 2, height: (x, z) => 2200 + 500 * Math.sin(x / 700) * Math.cos(z / 900) + 0.12 * x },
  stand = (cam, x, z) => {
    const y = ground.height(x, z);
    cam.position.set(x, ground.height(x, z + 4) + 1.7, z + 4);
    cam.fov = 71;
    cam.lookAt(x, y + 1.2, z - 5);
    cam.updateMatrixWorld();
  };
const fly = (s, cam, dt = 1 / 60) => {
  const was = cam.position.clone();
  let pace = 0,
    jerk = 0,
    low = 1e9,
    n = 0;
  while (s.flying && n++ < 600) {
    s.update(dt);
    const v = cam.position.distanceTo(was);
    if (v > 5 && pace > 1) jerk = Math.max(jerk, v / pace);
    pace = v;
    was.copy(cam.position);
    low = Math.min(low, cam.position.y - ground.height(cam.position.x, cam.position.z));
  }
  return { jerk, low, seconds: n * dt };
};
test('a way between two views begins and ends exactly there', () => {
  const A = { x: 0, y: 5, z: 0, d: 6, a: 3, p: 0.2, fov: 71 },
    B = { x: 900, y: 50, z: -400, d: 3000, a: -3, p: 0.8, fov: 50 };
  for (const [w, E] of [[0, A], [1, B]]) {
    const o = between(A, B, w);
    for (const k of ['x', 'y', 'z', 'd', 'p', 'fov']) assert.ok(Math.abs(o[k] - E[k]) < 1e-6, `${k} at ${w}`);
    assert.ok(Math.abs(Math.sin(o.a - E.a)) < 1e-9);
  }
  assert.ok(Math.abs(between(A, B, 0.5).a - Math.PI) < 0.2, 'it turns the short way round');
});
test('up from the rider and down again, somewhere else', () => {
  const cam = new PerspectiveCamera(71, 1.6),
    s = new Sight({ cam, ground });
  stand(cam, -3300, 700);
  const first = cam.position.clone();
  s.rise({ x: -3300, z: 400, d: 2100, a: 0 }, 5);
  s.update(0);
  assert.ok(cam.position.distanceTo(first) < 0.05, 'it leaves from where the ride looked');
  const up = fly(s, cam);
  assert.ok(up.jerk < 1.6 && up.low > 0.5, JSON.stringify(up));
  assert.ok(Math.abs(cam.position.distanceTo(new Vector3(s.now.x, s.now.y, s.now.z)) - s.now.d) < s.now.d * 0.2);
  const from = { ...s.now };
  stand(cam, 1200, -2100);
  const goal = cam.position.clone(),
    turn = cam.quaternion.clone();
  s.land(from, 5);
  s.update(0);
  assert.ok(cam.position.distanceTo(goal) > 1000, 'the flight starts up there');
  const down = fly(s, cam);
  assert.ok(down.jerk < 1.6 && down.low > 0.5 && down.seconds < 4.5, JSON.stringify(down));
  assert.ok(cam.position.distanceTo(goal) < 1e-6 && cam.quaternion.angleTo(turn) < 1e-6, 'the ride has its own camera back');
  assert.equal(s.on, false);
});
test('the player stays over the mountain and at a sensible distance', () => {
  const cam = new PerspectiveCamera(50, 1.6),
    s = new Sight({ cam, ground });
  stand(cam, 0, 0);
  s.rise({ x: 0, z: 0, d: 1500, a: 0 }, 5);
  fly(s, cam);
  for (let i = 0; i < 300; i++) {
    s.drag(-400, 260, 900, 1 / 60);
    s.zoom(i < 150 ? 1.1 : 0.9);
    s.turn(0.02, i % 2 ? 0.1 : -0.1);
    s.update(1 / 60);
    assert.ok(cam.position.y > ground.height(cam.position.x, cam.position.z), 'above the snow');
    assert.ok(Number.isFinite(cam.position.x + cam.quaternion.x));
  }
  assert.ok(s.goal.x <= 9000 && s.goal.z >= -8000 && s.goal.d >= NEAR && s.goal.d <= FAR);
  const p = s.pick(0, 0);
  assert.ok(p && Math.abs(p.y - ground.height(p.x, p.z)) < 1e-6);
});
test('the very end of a way never rounds into a broken view', () => {
  const A = { x: 0, y: 0, z: 0, d: 2100, a: 0, p: 0.6, fov: 50 },
    B = { x: 9000, y: 100, z: 50, d: 300, a: 1, p: 0.4, fov: 71 };
  for (const w of [0, 1, 1 + 2 ** -52, 1 + 2 ** -51]) assert.ok(Object.values(between(A, B, w)).every(Number.isFinite), `at ${w}`);
});
test('a run is looked at in the part of the picture that no screen covers', () => {
  const run = Array.from({ length: 120 }, (_, i) => [2000 + 12 * i, 0, 2600 + 9 * i + 260 * Math.sin(i / 14)]).map(([x, , z]) => [x, ground.height(x, z), z]);
  for (const [wide, tall, room] of [[1512, 900, {}], [1512, 900, { left: 560 }], [844, 390, { left: 340 }], [390, 844, { bottom: 480 }]])
    for (const a of [0, 0.7, 2.6, -1.9]) {
      const cam = new PerspectiveCamera(50, wide / tall, 0.1, 40000), s = new Sight({ cam, ground }), v = new Vector3(), box = [1e9, -1e9, 1e9, -1e9], name = `${wide} x ${tall} ${JSON.stringify(room)} ${a}`;
      s.rise({ x: 3000, z: 3000, d: 4000, a }, 900);
      for (let i = 0; i < 400; i++) s.update(1 / 60);
      s.frame(run, room, wide, tall);
      for (let i = 0; i < 400; i++) s.update(1 / 60);
      for (const q of run) {
        v.set(...q).project(cam);
        const x = (v.x / 2 + 0.5) * wide, y = (0.5 - v.y / 2) * tall;
        assert.ok(x > (room.left ?? 0) && x < wide && y > 0 && y < tall - (room.bottom ?? 0), `${name}: ${x.toFixed(0)}, ${y.toFixed(0)}`);
        [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)];
      }
      assert.ok((box[1] - box[0]) / (wide - (room.left ?? 0)) > 0.5 || (box[3] - box[2]) / (tall - (room.bottom ?? 0)) > 0.5, `${name}: it is not small either`);
    }
});
