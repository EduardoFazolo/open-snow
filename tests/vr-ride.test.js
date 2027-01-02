// Pretend to move in a room. The only way from here to the board is the one the real headset takes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE } from '../tools/rider/headless.mjs';
import { plane } from '../tools/feel/plane.mjs';
import { Ground } from '../src/ground.js';
import { clamp, wrap } from '../src/crafts/sums.js';
import { Body, ride } from '../src/vr/body.js';
import { heading } from '../src/vr/seat.js';

globalThis.addEventListener ??= () => {};
Object.assign(document, { addEventListener() {} });
const { Play } = await import('../src/play.js');
const { Vector3, Quaternion, Euler, PerspectiveCamera } = THREE, dt = 1 / 60, up = new Vector3(0, 1, 0);
const hand = x => ({ at: new Vector3(x, 1.1, -0.35), turn: new Quaternion(), seen: true, stick: { x: 0, y: 0 }, down: {}, buzz() {} });
function room(height = 1.6) {
  const head = { at: new Vector3(0, height, 0), turn: new Quaternion() }, hands = { left: null, right: null };
  return { head, hands, on: true, parts: [], seat: { at: new Vector3(), yaw: 0 } };
}
function game(ground = plane(0)) {
  const resort = { trees: [], boxes: [], bg: new Map(), cellAt: () => null, collide: () => 0, data: { lifts: [] }, strands: [], masts: [] },
    play = new Play(ground, {}, new PerspectiveCamera(71, 1), { addEventListener() {} }, resort), vr = room();
  play.hands.loads = [];
  play.start(0, 0, 0, 0);
  play.update(0);
  const step = (d = dt) => {
    for (const part of vr.parts) part.step(d);
    play.input.poll();
    if (!play.paused) play.update(play.pace(d));
  };
  return { play, vr, step, resort };
}
const tick = (b, vr, t, d = dt) => {
  for (let i = 0; i < Math.round(t / d); i++) b.step(d, vr);
};
const still = b => assert.deepEqual([b.steer, b.brake, b.tuck, b.jump], [0, 0, 0, false]);

test('tall, small and seated, standing anywhere and facing any wall', () => {
  for (const y of [1.94, 1.6, 1.13, 0.92]) for (const dir of [-2.5, 0, 1.57]) {
    const b = new Body(), vr = room(y), p = vr.head.at.set(1.7, y, -3.2), at = p.clone();
    vr.head.turn.setFromAxisAngle(up, -dir);
    b.step(dt, vr);
    still(b);
    const lean = (x, z) => {
      p.set(x, 0, z).multiplyScalar(y / 1.6).applyQuaternion(vr.head.turn).add(at);
      tick(b, vr, 0.35);
    };
    lean(-0.19, -0.16);
    assert.ok(b.steer < -0.87 && b.tuck > 0.93 && !b.brake);
    lean(0.19, 0.16);
    assert.ok(b.steer > 0.87 && b.brake > 0.93 && !b.tuck);
    lean(0, 0);
    still(b);
  }
});

test('tremor and a glance over either shoulder on a real neck or a fixed pivot do nothing', () => {
  for (const neck of [0, 0.09, 0.145]) {
    const b = new Body(), vr = room(1.15);
    b.step(dt, vr);
    for (let i = 0; i < 420; i++) {
      const a = 2.6 * Math.sin(i * 0.018);
      vr.head.at.set(neck * Math.sin(a) + 0.012 * Math.sin(i * 1.8), 1.15 + 0.007 * Math.sin(i), neck * (1 - Math.cos(a)) + 0.01 * Math.cos(i * 0.8));
      vr.head.turn.setFromEuler(new Euler(-0.2 * Math.sin(i / 12), -a, 0.18 * Math.sin(i / 20), 'YXZ'));
      b.step(dt, vr);
      still(b);
    }
  }
});

test('feet move, he sits down, he stands up. A long carve and a tuck stay his', () => {
  const b = new Body(), vr = room(), p = vr.head.at;
  b.step(0, vr);
  for (const [x, y, z] of [[0.5, 1.6, 0.2], [0.65, 1.1, 0.25], [0.64, 1.7, 0.21]]) {
    p.set(x, y, z);
    tick(b, vr, 1.6);
    still(b);
    assert.ok(p.distanceTo(b.middle) < 0.001);
  }
  p.x += 0.2;
  p.z -= 0.17;
  tick(b, vr, 12);
  assert.ok(b.steer > 0.94 && b.tuck > 0.98);
  vr.head.turn.setFromAxisAngle(up, Math.PI / 2);
  b.recentre(vr.head);
  b.step(dt, vr);
  still(b);
  p.z += 0.18;
  tick(b, vr, 0.35);
  assert.ok(b.steer < -0.85);
});

test('a quick rise jumps once. A slow one, a nod or sitting in a chair does not', () => {
  for (const fps of [30, 72, 120]) for (const height of [1.9, 1.06]) for (const [deep, time, want] of [[0.22, 0.16, 1], [0.2, 1.2, 0], [0.06, 0.08, 0], [0.37, 0, 0]]) {
    const b = new Body(), vr = room(height);
    let was = false, jumps = 0;
    for (let i = 0; i < 3 * fps; i++) {
      const t = i / fps;
      vr.head.at.y = height * (1 - deep * clamp(t / 0.23, 0, 1) * (time ? 1 - clamp((t - 0.26) / time, 0, 1) : 1));
      b.step(1 / fps, vr);
      if (b.jump && !was) jumps++;
      was = b.jump;
    }
    assert.equal(jumps, want, [fps, height, deep, time].join(', '));
  }
});

test('two hands pushing back, spread arms, buttons and sticks all work together', () => {
  const b = new Body(), vr = room(), l = vr.hands.left = hand(-0.23), r = vr.hands.right = hand(0.23);
  tick(b, vr, 0.4);
  still(b);
  for (let i = 0; i < 10; i++) {
    l.at.z = r.at.z += 0.028;
    b.step(dt, vr);
  }
  assert.equal(b.tuck, 1);
  tick(b, vr, 1);
  still(b);
  r.seen = false;
  l.at.z = r.at.z = -0.6;
  tick(b, vr, 0.3);
  r.seen = true;
  l.at.z = r.at.z = 0;
  tick(b, vr, 0.1);
  still(b);
  l.at.x = -0.66;
  r.at.x = 0.66;
  b.step(dt, vr);
  assert.equal(b.brake, 1);
  l.at.x = -0.21;
  r.at.x = 0.21;
  l.stick.x = 1;
  r.down.trigger = 1;
  r.down.a = 1;
  b.step(dt, vr);
  assert.deepEqual([b.steer, b.tuck, b.brake, b.jump], [1, 1, 0, true]);
  r.down.a = 0;
  l.down.trigger = 1;
  b.step(dt, vr);
  assert.deepEqual([b.tuck, b.brake, b.jump], [0, 1, false]);
  l.down.trigger = r.down.trigger = l.stick.x = 0;
  vr.head.at.x = -0.19;
  tick(b, vr, 0.2);
  assert.ok(b.steer < -0.96);
});

test('the real jump takes off and lands. Taking the headset off releases its actions and restores the camera', () => {
  const g = game(), { play, vr, step } = g, { rider: r, update } = play, part = ride(g);
  let pops = 0, air = 0;
  r.onPop = () => pops++;
  for (let i = 0; i < 150; i++) {
    vr.head.at.y = 1.6 - 0.25 * clamp(i / 12, 0, 1) * (1 - clamp((i - 14) / 8, 0, 1));
    step();
    if (!r.grounded) air++;
  }
  assert.ok(pops === 1 && air > 25 && r.grounded);
  vr.head.at.x = 0.19;
  for (let i = 0; i < 15; i++) step();
  assert.ok(r.input.steer > 0.95);
  part.end();
  part.end();
  step();
  assert.equal(r.input.steer, 0);
  assert.equal(play.update, update);
  assert.equal(play.first, false);
  assert.equal(vr.parts.length, 0);
});

test('snap once per push at rest and on foot. The same button boards and leaves the lift', () => {
  const g = game(), { play, vr, step, resort } = g, { walker } = play, { seat } = ride(g);
  const l = vr.hands.left = hand(-0.2), r = vr.hands.right = hand(0.2);
  step();
  r.stick.x = 0.95;
  for (let i = 0; i < 15; i++) step();
  assert.ok(Math.abs(seat.way - Math.PI / 6) < 1e-5);
  r.stick.x = 0;
  l.down.a = 1;
  step();
  assert.ok(play.walking);
  l.down.a = 0;
  r.stick.x = -0.85;
  l.stick.y = -1;
  for (let i = 0; i < 60; i++) step();
  assert.ok(Math.abs(walker.yaw) < 1e-5 && walker.pos.z < -1);
  l.stick.y = r.stick.x = 0;
  resort.data.lifts = [{ kind: 'chair_lift', pts: [[0, 0, 0]], ride: { len: 350 } }];
  resort.room = () => null;
  resort.along = (line, s, out) => (out.set(0, 4.25, -s), 0);
  l.down.a = 1;
  step();
  assert.ok(play.ride && !play.walking);
  l.down.a = 0;
  step();
  l.down.a = 1;
  step();
  assert.equal(play.ride, null);
});

test('a look, a spin and a tumble never tilt or spin the room. The head itself moves one for one', () => {
  const g = game(), { play, vr, step } = g, { cam, rider: r } = play, part = ride(g);
  vr.head.at.set(2, 1.18, -4);
  vr.head.turn.setFromAxisAngle(up, 1.8);
  step();
  const before = cam.position.clone();
  vr.head.at.x += 0.1;
  vr.head.turn.setFromEuler(new Euler(-0.41, 0.6, 0.24, 'YXZ'));
  step();
  assert.ok(Math.abs(before.distanceTo(cam.position) - 0.1) < 1e-6);
  const turn = new Quaternion().setFromAxisAngle(up, vr.seat.yaw);
  assert.ok(cam.quaternion.angleTo(turn.multiply(vr.head.turn)) < 1e-6);
  part.recentre();
  step();
  assert.ok(Math.abs(heading(cam.quaternion)) < 0.02);
  const start = vr.seat.yaw;
  r.vel.set(0, 0, -12);
  for (let i = 0; i < 90; i++) {
    r.heading += 0.12;
    r.flip += 0.2;
    play.at.z -= 0.2;
    part.seat.place(dt, play, vr, part.body);
    assert.equal(vr.seat.yaw, start);
  }
  play.falling = true;
  for (let i = 0; i < 70; i++) {
    const old = cam.position.y;
    r.vel.set(8 * Math.sin(i), -4, 0);
    play.at.y = Math.sin(i);
    part.seat.place(dt, play, vr, part.body);
    assert.equal(vr.seat.yaw, start);
    assert.ok(Math.abs(cam.position.y - old) < 0.05);
  }
});

test('Dôme Nord from top to bottom in Play, leaning alone, on board and skis', t => {
  const file = name => readFileSync(new URL('../data/baked/' + name, import.meta.url)),
    heights = file('height_2m.f32'), ground = new Ground(JSON.parse(file('terrain.json')), new Float32Array(heights.buffer, heights.byteOffset, heights.length / 4), file('control_4m.rgba')),
    points = JSON.parse(file('resort.json')).pistes.find(p => !p.area && p.kind === 'downhill' && p.name === 'Dôme Nord').pts, end = points.length - 1;
  for (const craft of ['board', 'skis']) {
    const g = game(ground), { play, vr, step } = g, r = play.rider, head = vr.head.at,
      distance = i => Math.hypot(points[i][0] - r.pos.x, points[i][1] - r.pos.z),
      toward = i => Math.atan2(points[i][0] - r.pos.x, r.pos.z - points[i][1]);
    if (play.gear !== craft) assert.ok(play.wear(craft));
    const [x, z] = points[0];
    play.restart({ x, z, heading: Math.atan2(points[4][0] - x, z - points[4][1]) });
    play.update(0);
    ride(g);
    step(0);
    let i = 0, high = 0, wide = 0, turns = 0, side = 0, stop = false, rest = 0;
    const y = r.pos.y;
    for (let n = 0; n < 75 * 60 && rest < 10; n++) {
      const speed = r.vel.length();
      while (i < end && distance(i + 1) < distance(i)) i++;
      // A made-up player looks along the survey, leans alternately, then sits back as the end approaches.
      // Only his head moves. Play reads the actions, does every step and draws the pose the game would.
      const aim = Math.min(end, i + Math.ceil((8 + speed * 0.95) / 4)),
        lean = clamp(0.4 * wrap(toward(aim) - r.heading) + 0.072 * Math.sin(n * dt * 1.6), -0.2, 0.2),
        back = clamp(0.106 + (speed - Math.sqrt(Math.max(0, distance(end) - 1) * 7)) * 0.054, -0.17, 0.17);
      stop ||= distance(end) < 6;
      head.x += (lean - head.x) * 0.12;
      head.z += ((stop ? 0.17 : back) - head.z) * 0.3;
      const was = vr.seat.yaw;
      step();
      assert.ok(!play.falling && !r.crash && !r.input.jump);
      assert.ok(Math.abs(wrap(vr.seat.yaw - was)) <= 1.45 * dt + 1e-8);
      if (Math.abs(r.edge) > 0.15 && Math.sign(r.edge) !== side) side = Math.sign(r.edge), turns++;
      if (stop && speed < 0.15) rest++;
      high = Math.max(high, speed);
      wide = Math.max(wide, distance(i));
    }
    t.diagnostic(`${craft} reached ${(high * 3.6).toFixed(1)} km/h, dropped ${(y - r.pos.y).toFixed(1)} m, ${turns} changes of edge, stopped ${distance(end).toFixed(1)} m from the end`);
    assert.ok(high > 15 && y - r.pos.y > 150 && wide < 9 && turns >= 6);
    assert.ok(i >= end - 1 && distance(end) < 3 && r.vel.length() < 0.15 && r.input.brake > 0.9 && rest === 10);
  }
});
test('gloves and pole grips stay at both controllers through turns, crouches, walks and a change of craft', () => {
  const g = game(plane(0.08)), { play, vr, step } = g, { figure: f } = play, old = f.carrier.carry,
    l = vr.hands.left = hand(-0.2), r = vr.hands.right = hand(0.2), part = ride(g);
  vr.head.at.set(-0.74, 1.29, 0.37);
  vr.head.turn.setFromAxisAngle(up, 0.72);
  step();
  for (const gear of ['board', 'skis', 'walk']) {
    if (play.gear !== gear) {
      play.restart({ x: 4, z: -5, heading: -1.25 });
      assert.ok(play.wear(gear));
    }
    for (let n = 0; n < 55; n++) {
      vr.head.at.x = -0.74 + 0.16 * Math.sin(0.11 * n);
      vr.head.at.y = 1.29 - 0.19 * Math.sin(n / 16);
      for (const [i, h] of [l, r].entries()) {
        const k = 2 * i - 1;
        h.at.set(k * (0.23 + 0.12 * Math.cos(n / 10)), -0.38 + 0.17 * Math.sin(n / 9), -0.4 + 0.18 * Math.cos(0.12 * n + i)).applyQuaternion(vr.head.turn).add(vr.head.at);
        h.turn.copy(vr.head.turn).multiply(new Quaternion().setFromEuler(new Euler(-0.35 * Math.cos(n / 20), k * 0.35, 0.25 * Math.sin(n / 12))));
        h.down.grip = i;
      }
      step();
      for (const [i, h] of [l, r].entries()) {
        const w = f.world[11 + i], centre = new Vector3(0.004, -0.088, i ? -0.024 : 0.024).applyQuaternion(w.q).add(w.p),
          want = h.at.clone().applyAxisAngle(up, vr.seat.yaw).add(vr.seat.at), fore = f.world[7 + i * 2], arm = f.world[8 + i * 2],
          scale = f.bones[8 + i * 2].scale.y, elbow = new Vector3(0, 0.27 * scale, 0).applyQuaternion(fore.q).add(fore.p), same = new Vector3(0, 0.27 * scale, 0).applyQuaternion(arm.q).add(arm.p),
          shoulder = new Vector3(0, 0.57 * scale, 0).applyQuaternion(arm.q).add(arm.p),
          join = new Vector3(0, 0.448, i ? 0.212 : -0.212).applyQuaternion(f.world[14].q).add(f.world[14].p);
        assert.ok(shoulder.distanceTo(join) < 1e-6, [gear, n, i, scale]);
        assert.ok(want.distanceTo(centre) < 1e-6, [gear, n, i, want.distanceTo(centre)]);
        assert.ok(elbow.distanceTo(same) < 1e-6 && w.p.distanceTo(fore.p) < 1e-6);
        if (gear === 'skis') assert.ok(want.distanceTo(f.poles.at[i].p) < 1e-6);
      }
    }
    if (gear === 'board') assert.ok(f.curls[0] < 0.25 && f.curls[1] > 0.9);
  }
  l.seen = false;
  step();
  assert.ok(f.hide[0] && !f.hide[1]);
  part.end();
  assert.equal(f.carrier.carry, old);
});
test('the pad gives way to short knocks on the loaded edge, ice and real impacts, obeying the same off switch', () => {
  const g = game(), { play, vr } = g, old = play.motors, part = ride(g), calls = [[], []];
  for (const [i, side] of ['left', 'right'].entries()) {
    const h = vr.hands[side] = hand(0.24 * (i ? 1 : -1));
    h.buzz = (...a) => calls[i].push(a);
  }
  old.level = 1;
  play.rider.edge = 0.75;
  play.motors.feel(dt, 0.14, 0.18);
  assert.ok(calls[1][0][0] > calls[0][0][0]);
  for (let i = 0; i < 300; i++) play.motors.feel(dt, 0.14, 0.18);
  assert.ok(calls[0].length < 14);
  play.motors.stop();
  play.rider.icy = 1;
  play.motors.feel(dt, 0.14, 0.18);
  assert.ok(calls[0].at(-1)[0] > calls[0][0][0]);
  assert.ok(calls[0].at(-1)[1] < calls[0][0][1]);
  vr.hands.left.seen = false;
  play.rumble(1, 1, 220);
  assert.deepEqual(calls[1].at(-1), [1, 90]);
  assert.equal(calls[1].length, calls[0].length + 1);
  const count = calls[1].length;
  old.level = 0;
  play.rumble(1, 1, 110);
  assert.equal(calls[1].length, count);
  part.end();
  assert.equal(play.motors, old);
});
test('the pause board stays where it opened and both controllers can aim and choose without riding on the same pull', () => {
  const g = game(), { vr, play, step, resort } = g, l = vr.hands.left = hand(-0.21), r = vr.hands.right = hand(0.21);
  const part = ride(g), { board } = part;
  let placed = 0, ended = 0;
  Object.assign(g, { ui: { onPlace() { placed++; } }, day: { hour: 23.5 }, setHour(h) { g.day.hour = h; } });
  vr.recentre = () => part.recentre();
  vr.end = () => { ended++; part.end(); vr.on = false; };
  resort.data.pistes = [
    { name: 'Steps', kind: 'nordic', pts: [[10, 10], [20, 25]] },
    { name: 'First', level: 'easy', kind: 'downhill', pts: [[15, 25], [15, -95]] },
    { name: 'Second', kind: 'downhill', pts: [[20, -8], [60, 4]] },
  ];
  const aim = (h, x, y) => {
    const forward = new Vector3(0, 0, -1),
      toward = new Vector3(x, y, 0).applyQuaternion(board.turn).add(board.at).sub(h.at).normalize();
    h.aim = { at: h.at.clone(), turn: new Quaternion().setFromUnitVectors(forward, toward) };
  };
  const choose = (h, x, y) => {
    aim(h, x, y);
    h.down.trigger = 1;
    step();
    for (let i = 0; i < 4; i++) step();
    h.down.trigger = 0;
    step();
  };
  vr.head.at.set(0.45, 1.25, -1.3);
  vr.head.turn.setFromAxisAngle(up, 0.64);
  for (const h of [l, r]) h.at.set(h.at.x, -0.33, -0.38).applyQuaternion(vr.head.turn).add(vr.head.at);
  step();
  const original = play.rider.pos.clone();
  r.down.b = r.down.trigger = 1;
  step();
  assert.ok(play.paused && board.open);
  const at = board.at.clone(), turn = board.turn.clone();
  aim(r, 0, 0.4);
  vr.head.turn.setFromAxisAngle(up, -0.2);
  vr.head.at.z -= 0.12;
  for (let i = 0; i < 20; i++) step();
  assert.ok(board.at.equals(at) && board.turn.equals(turn) && play.paused && play.rider.pos.equals(original));
  r.down.b = r.down.trigger = 0;
  step();
  choose(l, 0.37, -0.21);
  assert.equal(g.day.hour, 0.5);
  choose(r, -0.39, -0.21);
  assert.equal(g.day.hour, 23.5);
  choose(r, -0.04, 0);
  assert.equal(play.gear, 'skis');
  choose(l, -0.33, 0);
  assert.equal(play.gear, 'board');
  vr.head.at.z += 0.12;
  aim(r, 0, 0.4);
  r.down.trigger = 1;
  for (let i = 0; i < 30; i++) {
    step();
    assert.ok(!play.paused && !board.open && !play.rider.input.tuck && !play.rider.input.brake);
  }
  r.down.trigger = 0.7;
  l.down.trigger = 0.9;
  step();
  assert.ok(play.rider.input.brake > 0.8 && !play.rider.input.tuck, 'braking with the other hand should still work while releasing');
  l.down.trigger = 0;
  r.down.trigger = 0.17;
  step();
  assert.equal(play.rider.input.tuck, 0, 'never use the tail of a slow release as the next pull');
  r.down.trigger = 0;
  step();
  r.down.trigger = 1;
  step();
  assert.equal(play.rider.input.tuck, 1);
  r.down.trigger = 0;
  l.down.b = 1;
  step();
  l.down.b = 0;
  step();
  choose(l, 0, 0.19);
  assert.equal(placed, 1);
  assert.ok(!board.open && play.rider.pos.x === 15 && Math.abs(play.rider.pos.z - 25) < 0.05);
  l.down.b = 1;
  step();
  assert.equal(board.run.name, 'Second');
  l.down.b = 0;
  step();
  choose(r, 0, -0.4);
  assert.ok(ended === 1 && !play.paused && vr.parts.length === 0);
});

test('the hints leave as soon as he has tried the action, or by themselves', () => {
  const g = game(), { vr, step } = g, { board } = ride(g);
  step();
  assert.equal(board.tip, 0);
  vr.head.at.z = -0.15;
  for (let i = 0; i < 7; i++) step();
  assert.equal(board.tip, 1);
  vr.head.at.x = -0.17;
  for (let i = 0; i < 7; i++) step();
  assert.equal(board.tip, 2);
  vr.head.at.z = 0.17;
  for (let i = 0; i < 7; i++) step();
  assert.equal(board.tip, 3);
  const fresh = game(), b = ride(fresh).board;
  for (let i = 0; i < 12 * 60; i++) b.hint(dt, { steer: 0, brake: 0, tuck: 0 });
  assert.equal(b.tip, 3);
  for (let i = 0; i < 4 * 60; i++) b.hint(dt, { steer: 0, brake: 0, tuck: 0 });
  assert.equal(b.tip, 4);
});

test('looking down in a ski tuck keeps the collar behind both eyes', () => {
  const g = game(plane(0.08)), { play, vr, step } = g;
  play.wear('skis');
  play.start(0, 0, 0, 12);
  const part = ride(g);
  step();
  for (let i = 0; i < 120; i++) {
    vr.head.at.set(0.12 * Math.sin(i / 21), 1.50, -0.16);
    vr.head.turn.setFromAxisAngle(new Vector3(1, 0, 0), -0.87);
    step();
    const torso = play.figure.world[14], neck = new Vector3(0, 0.5, 0).applyQuaternion(torso.q).add(torso.p)
      .sub(play.cam.position).applyAxisAngle(up, part.seat.way);
    assert.ok(neck.z > 0.09, [i, neck.z]);
  }
});

test('resting controllers in a chair and a quick look back never brake or make a push', () => {
  for (const y of [0.95, 1.14, 1.6]) {
    const b = new Body(), vr = room(y);
    vr.hands.left = hand(-0.29);
    vr.hands.right = hand(0.29);
    for (let i = 0; i < 108; i++) {
      const a = 2.32 * Math.sin(Math.min(Math.PI, i / 52 * Math.PI));
      vr.head.at.set(0.125 * Math.sin(a), y, 0.125 * (1 - Math.cos(a)));
      vr.head.turn.setFromAxisAngle(up, -a);
      b.step(1 / 72, vr);
      still(b);
    }
    vr.hands.left.at.x = -0.59;
    vr.hands.right.at.x = 0.59;
    b.step(1 / 72, vr);
    assert.equal(b.brake, 1);
  }
});
