// The wingsuit in the headset, without one: the menu takes him to an edge, a trigger is the leap and the parachute, his weight and his arms steer, and the world never leans.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../tools/rider/headless.mjs';
import { falls, glide, lip, nearest } from '../src/wing/edges.js';
import { Wing } from '../src/wing/wing.js';
import { Flight } from '../src/wing/flight.js';
globalThis.addEventListener ??= () => {};
Object.assign(document, { addEventListener() {}, pointerLockElement: null });
const { Play } = await import('../src/play.js'), { ride } = await import('../src/vr/body.js'), { Steady } = await import('../src/vr/beam.js');
const { Vector3, Quaternion, PerspectiveCamera } = THREE, dt = 1 / 72, up = new Vector3(0, 1, 0);
// Flat snow, an edge at z = -400, under it a wall and then a long steep hill that lies out flat at the end.
const down = z => {
  const d = -400 - z;
  return d < 0 ? 0 : d < 60 ? 1.6 * d : d < 660 ? 96 + 0.9 * (d - 60) : 636 + 90 * (1 - Math.exp(-(d - 660) / 100));
};
const height = (x, z) => 3000 - down(z), hill = {
  height,
  sample: (x, z) => ({ y: height(x, z), gx: 0, gz: (height(x, z + 0.1) - height(x, z - 0.1)) / 0.2 }),
  normal: (x, z, o) => o.set(0, 1, -(height(x, z + 0.1) - height(x, z - 0.1)) / 0.2).normalize(),
  surface: (x, z, k) => (k ? 0 : 1),
};
const hand = x => ({ at: new Vector3(x, 1.1, -0.35), turn: new Quaternion(), aim: { at: new Vector3(x, 1.1, -0.35), turn: new Quaternion() }, seen: true, stick: { x: 0, y: 0 }, down: {}, buzz() {} });
function game() {
  const resort = { trees: new Float32Array(0), boxes: [], bg: new Map(), cellAt: () => null, collide: () => 0, data: { lifts: [], pistes: [{ name: 'Flat', kind: 'downhill', pts: [[5, 40], [5, -60]] }] }, strands: [], masts: [], pressed: null },
    play = new Play(hill, {}, new PerspectiveCamera(71, 1), { addEventListener() {} }, resort),
    vr = { head: { at: new Vector3(0, 1.6, 0), turn: new Quaternion() }, hands: { left: hand(-0.25), right: hand(0.25) }, on: true, parts: [], seat: { at: new Vector3(), yaw: 0 } };
  play.hands.loads = [];
  play.start(0, 0, 0, 0);
  play.update(0);
  const g = { play, vr, day: { hour: 11 }, ui: { onPlace() {} }, setHour() {} };
  vr.recentre = () => vr.parts[0].recentre();
  const view = new Vector3();
  g.go = (s, each) => {
    for (let i = 0; i < Math.round(s / dt); i++) {
      for (const part of vr.parts) part.step(dt);
      play.input.poll();
      if (!play.paused) play.update(play.pace(dt));
      const { position: c } = play.cam;
      assert.ok(Number.isFinite(c.x + c.y + c.z + play.cam.quaternion.w));
      assert.ok(c.y - height(c.x, c.z) > 0.2, 'his eyes stay over the snow');
      assert.ok(view.copy(up).applyQuaternion(play.cam.quaternion).y > 0.9999, 'the world never leans by itself');
      if (each?.() === false) return true;
    }
    return false;
  };
  g.pull = (h = vr.hands.right) => ((h.down.trigger = 1), g.go(0.1), (h.down.trigger = 0), g.go(0.05));
  return g;
}

test('the nearest edge is a real one: he can stand on it and fly from it', () => {
  const it = nearest(hill, { x: 30, z: 0 });
  let got, steps = 0;
  while (!(got = it.next()).done) steps++;
  const { x, z, yaw } = got.value;
  assert.ok(steps > 20, 'the search comes in many small pieces');
  assert.ok(falls(hill, x, z, yaw) && Math.cos(yaw) > 0.8 && z >= -402 && z < -380, JSON.stringify(got.value));
  assert.ok(glide(new Flight(hill), hill, x, z, yaw, { run: 4 }).t > 12);
  const level = nearest({ ...hill, height: () => 0 }, { x: 0, z: 0 }, { reach: 400 });
  while (!(got = level.next()).done);
  assert.equal(got.value, null, 'no edge on a plain, and the search ends');
});

test('he is put on the very edge: a leap from standing clears it, also from a step behind and turned a little', () => {
  // A ledge that is level for three metres more, then a wall.
  const ledge = { ...hill, height: (x, z) => 3000 - (z > -403 ? 0 : z > -404 ? 6 * (-403 - z) : 6 + 2 * (-404 - z)) }, leaps = (x, z, yaw) => {
    const w = new Wing({ ground: ledge });
    w.leap(new Vector3(x, ledge.height(x, z), z), new Vector3(), yaw);
    for (let t = 0; t < 2; t += dt) if (w.update(dt)) return false;
    return true;
  };
  ledge.sample = (x, z) => ({ y: ledge.height(x, z), gx: 0, gz: (ledge.height(x, z + 0.1) - ledge.height(x, z - 0.1)) / 0.2 });
  ledge.normal = (x, z, o) => o.set(0, 1, -(ledge.height(x, z + 0.1) - ledge.height(x, z - 0.1)) / 0.2).normalize();
  assert.ok(!leaps(0, -400, 0), 'from three metres behind it he comes down on the ledge');
  const on = lip(ledge, 0, -400, 0);
  assert.ok(on >= 1.5 && on <= 3, `${on}`);
  for (const [x, back, yaw] of [[0, 0, 0], [0.4, 0.3, 0.2], [-0.4, 0.3, -0.2], [0, 0.5, 0]]) assert.ok(leaps(x, -400 - on + back, yaw), `${x} ${back}`);
  assert.equal(lip({ ...hill, height: () => 0, sample: () => ({ y: 0, gx: 0, gz: 0 }) }, 0, 0, 0), null, 'no edge, nowhere to stand');
});

test('menu, edge, leap, weight and arms, parachute, his feet, back to the edge, the board again', () => {
  const g = game(), { play, vr, go, pull } = g, { left, right } = vr.hands, part = ride(g), { board } = part;
  const aim = (x, y) => right.aim.turn.setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(x, y, 0).multiplyScalar(board.wide).applyQuaternion(board.turn).add(board.at).sub(right.aim.at).normalize()),
    menu = () => ((left.down.b = 1), go(0.05), (left.down.b = 0), go(0.05), assert.ok(board.open));
  go(0.5);
  menu();
  aim(0.29, 0);
  pull();
  assert.ok(go(5, () => board.open), 'he gets there');
  const { walker: w, wing } = play, edge = w.pos.clone();
  assert.ok(play.gear === 'suit' && play.walking && Math.abs(edge.z + 395) < 15 && Math.cos(w.yaw) > 0.8);
  go(1);
  assert.ok(play.walking && w.pos.distanceTo(edge) < 0.5, 'the pull that chose the suit is no leap');
  right.down.trigger = 1;
  assert.ok(go(1, () => !play.flying), 'he leaps');
  go(1.5);
  assert.ok(wing.stage !== 'chute', 'holding on to the trigger does not open the parachute');
  right.down.trigger = 0;
  go(1);
  const f = wing.flight, turned = s => { const was = f.heading; go(s); return f.heading - was; }; // prettier-ignore
  assert.ok(Math.abs(turned(1)) < 0.02, 'straight on with hands and head still');
  vr.head.at.x = 0.17;
  assert.ok(turned(1.5) > 0.15, 'his weight to the right');
  vr.head.at.x = 0;
  go(1);
  left.at.set(-0.62, 1, -0.1);
  right.at.set(0.62, 1.5, -0.1);
  assert.ok(turned(1.5) < -0.15, 'the left arm down');
  left.at.set(-0.25, 1.1, -0.35);
  right.at.set(0.25, 1.1, -0.35);
  go(0.5);
  pull();
  assert.ok(go(1, () => wing.stage !== 'chute'), 'the next pull opens the parachute');
  go(300, () => ((vr.head.at.z = f.air < 9 ? 0.17 : -0.17), play.flying)); // weight back over the snow stops him
  vr.head.at.z = 0;
  go(1);
  assert.ok(play.walking && !play.falling && play.gear === 'suit', 'on his feet');
  right.down.a = 1;
  go(0.1);
  right.down.a = 0;
  go(0.3);
  assert.ok(w.pos.distanceTo(edge) < 0.5, 'one key back to the edge');
  menu();
  aim(0, 0.19);
  pull();
  go(0.5);
  assert.ok(!play.walking && play.gear === 'board' && !play.flying && Math.hypot(play.rider.pos.x - 5, play.rider.pos.z - 40) < 8, 'and off on the board');
  menu(); // out of the air too
  aim(0.29, 0);
  pull();
  go(5, () => board.open);
  pull();
  go(2);
  assert.ok(play.flying);
  menu();
  const held = wing.at.clone();
  go(1);
  assert.ok(wing.at.distanceTo(held) < 1e-6, 'he hangs in the air as long as the menu is open');
  aim(0, 0.19);
  pull();
  go(0.5);
  assert.ok(play.gear === 'board' && !play.flying && !play.falling);
  part.end();
  assert.equal(play.input.fine, false);
});

test('a trembling hand points calmly, a quick one is followed at once', () => {
  const s = new Steady(), h = hand(0), ahead = new Vector3(0, 0, -1), x = new Vector3(1, 0, 0), dir = q => ahead.clone().applyQuaternion(q);
  const sway = f => {
    let most = 0, raw = 0;
    for (let i = 0; i < 300; i++) {
      h.aim.turn.setFromAxisAngle(x, f(i * dt));
      const got = s.step(dt, h);
      if (i > 100) (most = Math.max(most, Math.abs(dir(got.aim.turn).y))), (raw = Math.max(raw, Math.abs(dir(h.aim.turn).y)));
    }
    return most / raw;
  };
  assert.ok(sway(t => 0.006 * Math.sin(2 * Math.PI * 9 * t)) < 0.5, 'a third of a degree, nine times a second');
  for (let i = 0; i < 20; i++) h.aim.turn.setFromAxisAngle(x, (i * 0.6) / 20), s.step(dt, h); // prettier-ignore
  assert.ok(dir(s.aim.turn).angleTo(dir(h.aim.turn)) < 0.04, 'a sweep of 120 degrees a second');
  h.seen = false;
  assert.equal(s.step(dt, h), null);
});
