// Flying in the game itself, with keys and without a browser: change, run, leap, steer, the canopy, land, walk, and the board again; and a crash and the one key back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from '../tools/rider/headless.mjs';
globalThis.addEventListener ??= () => {};
Object.assign(document, { addEventListener() {}, pointerLockElement: null });
const { Play } = await import('../src/play.js');
const { toward, anew, shown, GEAR } = await import('../src/ui/wheel.js');
const { steer } = await import('../src/ui/touch.js');
// Flat snow, an edge at z = -20, under it a wall and then a long steep hill that lies out flat at the end.
const down = z => {
  const d = -20 - z;
  return d < 0 ? 0 : d < 60 ? 1.6 * d : d < 660 ? 96 + 0.9 * (d - 60) : 636 + 90 * (1 - Math.exp(-(d - 660) / 100));
};
const height = (x, z) => 3000 - down(z), hill = {
  height,
  sample: (x, z) => ({ y: height(x, z), gx: 0, gz: (height(x, z + 0.1) - height(x, z - 0.1)) / 0.2 }),
  normal: (x, z, o) => o.set(0, 1, -(height(x, z + 0.1) - height(x, z - 0.1)) / 0.2).normalize(),
  surface: (x, z, k) => (k ? 0 : 1),
};
const dom = { addEventListener() {} }, DT = 1 / 60;
function game() {
  const resort = { trees: new Float32Array(0), boxes: [], bg: new Map(), cellAt: () => null, collide: () => 0, data: { lifts: [] }, strands: [], masts: [], pressed: null },
    play = new Play(hill, {}, new THREE.PerspectiveCamera(71, 16 / 9), dom, resort);
  play.hands.loads = []; // made with the world that is drawn
  play.start(0, 0, 0, 0);
  play.update(0);
  const g = { play, t: 0, seen: [], hold: new Set() };
  g.tap = code => play.input.tapped.add(code);
  g.go = (s, each) => {
    for (let i = 0; i < Math.round(s / DT); i++, g.t += DT) {
      play.input.keys = g.hold;
      if (g.polls) play.input.poll(); // as the page does: pads and fingers come in here
      play.update(play.pace(DT));
      play.input.tapped.clear();
      for (const e of play.aired) g.seen.push(e.type);
      assert.ok(Number.isFinite(play.cam.position.x + play.cam.position.y + play.cam.quaternion.w + play.at.y), `a number at ${g.t.toFixed(2)} s`);
      const under = play.cam.position.y - height(play.cam.position.x, play.cam.position.z);
      assert.ok(under > 0.2, `the lens is ${under.toFixed(2)} m over the snow at ${g.t.toFixed(2)} s`);
      if (each?.() === false) return true;
    }
    return false;
  };
  g.keys = (...k) => (g.hold = new Set(k));
  return g;
}
/** Suit on, a run to the edge and over it. */
function off(g) {
  if (g.play.gear !== 'suit') assert.ok(g.play.wear('suit'));
  g.play.walker.yaw = 0;
  g.keys('KeyW', 'ShiftLeft');
  assert.ok(g.go(12, () => !g.play.flying), 'he leaps by himself where it falls away');
  g.keys();
}
test('board, walk, suit: at once, in any order, and what he wore is off', () => {
  const g = game(), { play } = g;
  assert.equal(play.gear, 'board');
  for (const [to, walks, bare] of [['suit', true, true], ['walk', true, false], ['suit', true, true], ['board', false, false], ['walk', true, false], ['board', false, false]]) {
    assert.ok(play.wear(to), to);
    g.go(0.5);
    assert.deepEqual([play.gear, play.walking, play.figure.bare, play.flying], [to, walks, bare, false], to);
  }
  play.rider.vel.set(0, 0, -20);
  assert.equal(play.wear('suit'), false, 'not while he rides fast');
});
test('from skis into the suit and back: no ski, pole or hard boot flies along, on his feet, in the air and in a crash', () => {
  const g = game(), { play } = g, f = play.figure, on = () => [play.gear, f.skiing, f.bare];
  assert.ok(play.wear('skis'));
  g.go(0.5);
  assert.deepEqual(on(), ['skis', true, false]);
  assert.ok(play.wear('suit'));
  g.go(0.5);
  assert.deepEqual(on(), ['suit', false, true]);
  assert.ok(play.wear('skis'));
  g.go(0.5);
  assert.deepEqual(on(), ['skis', true, false]);
  play.rider.place(0, -12, 0, 24); // over the edge on skis: high in the air he lets them go
  g.go(1.2);
  assert.ok(!play.rider.grounded && play.wear('suit') && play.flying, 'he lies down on the air');
  g.keys('KeyW');
  assert.ok(g.go(40, () => { assert.deepEqual([f.skiing, f.bare], [false, true]); return !play.falling; }), 'into the hill');
  g.keys();
  g.go(12, () => (assert.equal(f.skiing, false), play.falling));
  assert.ok(play.walking && play.suited);
  assert.ok(play.wear('skis'));
  g.go(1);
  assert.deepEqual(on(), ['skis', true, false]);
  assert.ok(f.world[1].p.distanceTo(play.rider.pos) < 0.5 && f.world[2].p.distanceTo(play.rider.pos) < 0.5, 'he stands on them');
  play.wear('board'); // the last one is remembered, also by the tests below
});
/** Where his gloves stand in the picture: parts of half its width and half its height from the middle. tip: m from the wrist towards the thumb. */
function gloves({ play: { cam, figure } }, tip = 0) {
  const t = Math.tan((cam.fov * Math.PI) / 360), back = cam.quaternion.clone().invert();
  return [11, 12].map(i => {
    const p = figure.world[i].p.clone().add(cam.position.clone().set(tip, 0, 0).applyQuaternion(figure.world[i].q)).sub(cam.position).applyQuaternion(back);
    return p.z < 0 ? [p.x / -p.z / t / cam.aspect, p.y / -p.z / t] : [0, 9];
  });
}
test('through his own eyes the gloves stay low at both sides, however hard he pulls and rolls; under the canopy their fingers reach in at the upper edge and leave the middle free', () => {
  for (const shape of [16 / 9, 9 / 16]) {
    const g = game(), { play } = g, { flight: f, at } = play.wing;
    play.cam.aspect = shape;
    if (!play.first) play.toggleView();
    play.wear('suit');
    play.walker.yaw = 0;
    play.wing.take(play.at.clone().setY(3200), play.at.clone().set(0, -8, -32), 0);
    play.walking = false;
    play.flying = true;
    g.go(1.5);
    let r = 7919, n = 0;
    const luck = () => (r = (r * 48271) % 2147483647) / 2147483647, off = [];
    const look = low => g.go(low ? 0.2 + 0.9 * luck() : 1 / 60, () => {
      if (f.air < 60) (f.pos.y += 150), (at.y += 150);
      for (const [i, [x, y]] of gloves(g, low ? 0 : 0.15).entries()) {
        n++;
        const out = i ? x : -x, beside = low ? out > 0.66 && out < 1.2 : out > 0.35 && out < 0.95, height = low ? y < -0.2 : y > 0.2;
        if (!beside || !height) off.push(`${g.t.toFixed(2)} s ${i ? 'right' : 'left'} ${x.toFixed(2)} ${y.toFixed(2)}`);
      }
    });
    for (let i = 0; i < 30; i++) {
      const a = luck(), b = luck();
      g.keys(...(a < 0.35 ? ['KeyS'] : a < 0.6 ? ['KeyW'] : []), ...(b < 0.4 ? ['KeyA'] : b < 0.8 ? ['KeyD'] : []));
      if (i % 9 === 8) g.tap(i % 2 ? 'ArrowLeft' : 'ArrowRight');
      look(true);
    }
    assert.ok(n > 1500 && off.length < n * 0.01, `${off.length} of ${n}: ${off.slice(0, 6)}`);
    g.keys();
    g.go(0.5);
    g.tap('Space');
    g.go(4);
    assert.equal(play.wing.stage, 'chute');
    n = off.length = 0;
    for (let i = 0; i < 90; i++) look(false);
    assert.equal(off.length, 0, `${off.length} of ${n}: ${off.slice(0, 6)}`);
  }
});
test('on the flat the key is a hop, and he stands again', () => {
  const g = game();
  g.play.wear('suit');
  g.go(0.4);
  g.tap('Space');
  assert.ok(g.go(2, () => !(g.seen.includes('land'))));
  g.go(0.3);
  assert.ok(g.play.walking && !g.play.flying && g.play.gear === 'suit');
});
for (const first of [false, true]) test(`he runs, leaps, turns, dives, rolls, opens the canopy, lands on his feet and straps the board on, ${first ? 'through his own eyes' : 'seen from behind'}`, () => {
  const g = game(), { play } = g;
  if (first) play.toggleView();
  off(g);
  g.go(4.5);
  assert.equal(play.wing.stage, 'fly');
  g.keys('KeyD');
  g.go(1.6);
  assert.ok(play.wing.flight.heading > 0.4, 'to the right');
  g.keys('KeyA');
  g.go(1.6);
  const v = play.wing.flight.speed;
  g.keys('KeyW');
  g.go(1.6);
  assert.ok(play.wing.flight.speed > v + 6, 'faster');
  g.keys();
  g.tap('ArrowLeft');
  g.go(1.2);
  g.tap('Space');
  g.go(2.5);
  assert.equal(play.wing.stage, 'chute');
  assert.ok(play.rider.vel.length() < 14, `${play.rider.vel.length()} m/s under the canopy`);
  assert.ok(g.go(240, () => {
    g.keys(...(play.wing.flight.air < 6 ? ['KeyS'] : []));
    return play.flying;
  }), 'down');
  g.keys();
  g.go(2.5);
  for (const e of ['wear', 'leap', 'dodge', 'open', 'full', 'land']) assert.ok(g.seen.includes(e), e);
  assert.ok(play.walking && play.gear === 'suit' && !play.falling);
  assert.equal(play.first, first);
  assert.ok(Math.abs(play.cam.fov - 71) < 0.3);
  play.strap();
  g.go(4);
  assert.deepEqual([play.gear, play.strapping, play.figure.bare], ['board', null, false]);
});
test('straight into the hill he falls as anyone does, stands up on his feet, and one key brings him back to the edge', () => {
  const g = game(), { play } = g;
  off(g);
  g.keys('KeyW');
  assert.ok(g.go(30, () => !play.falling), 'he hits it');
  g.keys();
  g.go(1);
  g.tap('Tab');
  g.go(0.2);
  assert.ok(play.walking && !play.falling && !play.flying && play.gear === 'suit');
  assert.ok(Math.abs(play.walker.pos.z + 12) < 9, `${play.walker.pos.z}: some steps before the edge`);
  off(g);
  g.keys('KeyW');
  g.go(30, () => !play.falling);
  g.keys();
  assert.ok(g.go(40, () => play.falling), 'and gets up by himself');
  g.go(0.5);
  assert.ok(play.walking && play.gear === 'suit');
});
test('under the canopy the brake wins over a finger that is still on the other key', () => {
  const g = game(), { play } = g;
  let low = 1;
  off(g);
  g.go(7);
  g.tap('Space');
  g.go(3);
  assert.equal(play.wing.stage, 'chute');
  g.go(120, () => {
    g.keys('KeyW', ...(play.wing.flight.air < 5 ? ['KeyS'] : []));
    if (play.wing.flight.air < 4) low = Math.min(low, play.wing.input.pitch);
    return play.flying;
  });
  assert.equal(low, -1);
  assert.ok(g.seen.includes('land') && !g.seen.includes('crash'), g.seen.join(' '));
});
for (const by of ['pad', 'touch']) test(`${by === 'pad' ? 'a stick' : 'a finger'} flies him: half the way is half the turn, forward is down, and he lands under the canopy`, t => {
  const g = game(), { play } = g, pad = { index: 0, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) },
    held = Object.getOwnPropertyDescriptor(navigator, 'getGamepads'),
    lay = (x, y) => {
      if (by === 'pad') return void (pad.axes = [x, -y, 0, 0]);
      const w = steer(x, y, 'wing');
      for (const k in w) play.input.press(k, w[k]);
    },
    open = v => (by === 'pad' ? (pad.buttons[0] = { value: v, pressed: !!v }) : play.input.press('chute', v));
  off(g);
  g.polls = true;
  if (by === 'pad') {
    navigator.getGamepads = () => [pad];
    t.after(() => (held ? Object.defineProperty(navigator, 'getGamepads', held) : delete navigator.getGamepads));
  } else play.input.by = 'touch';
  const { input } = play.wing;
  g.go(2);
  lay(-1, 0);
  g.go(0.2);
  assert.equal(input.bank, -1);
  lay(0.5, 0);
  g.go(0.2);
  assert.ok(input.bank > 0.2 && input.bank < 0.7 && input.pitch === 0 && input.fine, `half to the right: ${input.bank}, ${input.pitch}, ${input.fine}`);
  lay(0, 1);
  g.go(0.2);
  assert.ok(input.pitch === 1 && Math.abs(input.bank) < 0.01, 'forward is down');
  lay(0, 0);
  g.go(3);
  assert.equal(input.pitch, 0);
  open(1);
  g.go(0.1);
  open(0);
  g.go(3);
  assert.equal(play.wing.stage, 'chute');
  g.go(120, () => {
    lay(0, play.wing.flight.air < 5 ? -1 : 1);
    return play.flying;
  });
  assert.ok(g.seen.includes('land') && !g.seen.includes('crash'), g.seen.join(' '));
  assert.equal(play.input.by, by);
});
test('who has never stood on the board since the start falls too', () => {
  const g = game(), { play } = g;
  play.figure.ground = null;
  off(g);
  g.keys('KeyW');
  assert.ok(g.go(30, () => !play.falling), 'he hits the snow and falls');
});
test('the key of the bindings does nothing in the air, and nothing of it is left for later', () => {
  const g = game(), { play } = g;
  off(g);
  g.go(3);
  play.strap();
  assert.equal(play.strapping, null);
  g.tap('Space');
  g.go(2);
  play.strap();
  g.tap('Tab');
  g.go(0.2);
  assert.ok(play.walking && play.gear === 'suit' && !play.strapping);
  off(g);
  g.keys('KeyW');
  assert.ok(g.go(30, () => !play.falling), 'he hits the snow and falls');
});
test('the wheel: every sport has its direction, a shaking hand does not flicker between two, and what lay on the stick before does not choose', () => {
  assert.deepEqual(GEAR.map(g => g.gear), ['walk', 'board', 'skis', 'suit']);
  const site = { VITE_SITE: 'https://x' }, tried = { gear: 'sledge', trial: 'sledge' };
  assert.ok(GEAR.every(g => shown(g, site, '')), 'the public site has them all');
  assert.ok(shown(tried, {}, '') && shown(tried, site, '?sledge') && !shown(tried, site, ''), 'and not what is still being tried');
  assert.deepEqual([[0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, y]) => toward(x, y, 4)), [0, 1, 2, 3], 'the keys he walks with reach all four');
  assert.deepEqual([toward(0, 1, 3), toward(1, 0, 3), toward(-1, 0, 3)], [0, 1, 2], 'and with three: up, right, left');
  const between = Math.PI / 3;
  for (const off of [-0.04, 0.04]) for (const now of [0, 1]) assert.equal(toward(Math.sin(between + off), Math.cos(between + off), 3, now), now);
  const was = { y: 1 };
  assert.deepEqual([1, 0.9, 0, 1].map(v => anew(v, was, 'y')), [0, 0, 0, 1]);
});
