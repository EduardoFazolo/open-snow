// Arms, hands and fingers of somebody relaxed: from behind and with his own eyes, in every moment and between them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CASES, ride } from '../tools/rider/style.mjs';
import { finger } from '../src/motion/dress.js';
import { ARM, FORE, HAND, CHEST } from '../src/motion/skeleton.js';
import { Figure, Rider, THREE, orient } from '../tools/rider/headless.mjs';
import { shoulderAhead } from '../src/figure.js';
import { plane } from '../tools/feel/plane.mjs';

const DEG = 180 / Math.PI, mean = l => l.reduce((a, b) => a + b, 0) / l.length;
const rides = {}, of = (name, first = false) => (rides[name + first] ??= ride(CASES[name], first).said);

test('a glove at rest is half closed, the small finger a little more, and no finger ever bends backwards', () => {
  let last = 0;
  for (let f = 0; f < 4; f++) {
    const [a, b] = finger(0.18, 0, f).map(x => x * DEG);
    assert.ok(a > 30 && a < 50, `finger ${f} at the knuckle: ${a.toFixed(0)} degrees`);
    assert.ok(b > 20 && b < 50, `finger ${f} in the middle: ${b.toFixed(0)} degrees`);
    assert.ok(a > last);
    last = a;
    for (let c = -0.3; c < 1.6; c += 0.05) for (const g of [0, 0.5, 1]) {
      const [x, y] = finger(c, g, f);
      assert.ok(x >= 0 && y >= 0 && x < 1.9 && y < 1.9, `curl ${c} grip ${g}: ${x} ${y}`);
    }
  }
  for (const s of ['easy', 'turns', 'cork']) { const { curls } = ride({ ...CASES[s], to: 2 }); for (const c of curls.slice(30)) for (const x of c) assert.ok(x > -0.05, `${s}: curl ${x}`); }
});
test('riding, the elbows are soft and the hands low', () => {
  for (const name of ['easy', 'fast']) {
    const said = of(name).filter(s => s.t > 1.2 && Math.abs(s.bank) < 25); // laid down, a hand reaches for the snow
    for (const k of [0, 1]) {
      const m = mean(said.map(s => s.elbow[k]));
      assert.ok(m > 50 && m < 110, `${name}: elbow ${k} bent by ${m.toFixed(0)}`);
      const high = Math.max(...said.map(s => s.high[k]));
      assert.ok(high < 0, `${name}: hand ${k} ${high.toFixed(0)} cm over the shoulder`);
    }
  }
});
test('spinning, the elbows are bent and both hands stay below the shoulders; before the snow they open', () => {
  for (const name of ['cork', 'rodeo']) {
    const air = of(name).filter(s => s.air && s.t > 1.5), fast = air.filter(s => Math.abs(s.spin) > 3);
    assert.ok(fast.length > 40);
    for (const s of fast) for (const k of [0, 1]) {
      assert.ok(s.elbow[k] > 65 && s.elbow[k] < 118, `${name} ${s.t.toFixed(2)} s: elbow ${k} ${s.elbow[k].toFixed(0)}`);
      assert.ok(s.high[k] < 0, `${name} ${s.t.toFixed(2)} s: hand ${k} ${s.high[k].toFixed(0)} cm over the shoulder`);
    }
    assert.ok(Math.max(...air.slice(-20).map(s => s.apart)) > 1.4 * Math.min(...fast.map(s => s.apart)), `${name}: he opens before he lands`);
  }
});
test('in a grab the free arm is out, soft and no salute', () => {
  for (const name of ['indy', 'melon', 'mute', 'stale', 'nose', 'tail']) {
    const free = { indy: 0, stale: 0, tail: 0 }[name] ?? 1;
    for (const s of of(name).filter(s => s.t > 1.75 && s.t < 1.92)) {
      assert.ok(s.elbow[free] > 35, `${name}: elbow of the free arm ${s.elbow[free].toFixed(0)}`);
      assert.ok(s.high[free] < 25, `${name}: ${s.high[free].toFixed(0)} cm over the shoulder`);
    }
  }
});
test('spinning with a grab the free hand stays well below the head', () => {
  // Real heights: folded down to the board, the chest itself lies almost flat.
  for (const [name, free] of [['spin', 0], ['corkgrab', 1]]) for (const s of of(name).filter(s => s.air && s.t > 1.3 && s.trunk < 60)) assert.ok(s.head - s.hand[free] > 0.2, `${name} ${s.t.toFixed(2)} s: only ${(100 * (s.head - s.hand[free])).toFixed(0)} cm below`);
});
test('with his own eyes both hands ride before him, as far apart as his shoulders and a little more', () => {
  for (const name of ['easy', 'land']) {
    const said = of(name, true).filter(s => s.t > 1.2 && !s.air), m = mean(said.map(s => s.apart));
    assert.ok(m > 50 && m < 78, `${name}: ${m.toFixed(0)} cm apart`);
  }
});
test('with his own eyes his elbows are bent as well: stretched out, the arm lies right under the lens and hides its own glove', () => {
  for (const name of ['easy', 'fast', 'turns', 'land'])
    for (const air of [false, true]) {
      const said = of(name, true).filter(s => s.t > 0.6 && s.air === air);
      if (said.length < 40) continue;
      for (const k of [0, 1]) {
        const free = said.filter(s => !(s.touch[k] > 0.05)).map(s => s.elbow[k]).sort((a, b) => a - b), m = free[free.length >> 1]; // reaching for the snow in a deep turn an arm is long
        assert.ok(m > 45 && m < 110, `${name}${air ? ', in the air' : ''}: elbow ${k} bent by ${m.toFixed(0)}`);
      }
    }
});
test('changing from one thing to the next no joint of an arm is faster than a human one', () => {
  const run = (c, first) => {
    const ground = plane(c.deg, 1, c.shape), r = new Rider(ground), fig = new Figure(), q = new THREE.Quaternion(), rel = (a, b) => a.q.clone().conjugate().multiply(b.q), was = [], top = [0, 0, 0];
    r.place(0, 0, 0, c.v);
    for (let i = 0; i < 60 * c.to; i++) {
      const t = i / 60;
      Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0, slideBrake: 0, tweak: 0 }, c.keys(t));
      (r.step(1 / 120), r.step(1 / 120));
      fig.first = first && t % 1.4 > 0.7; // back and forth between his own eyes and the view from behind
      fig.update(r, r.pos, orient(r, q), 1 / 60, t);
      for (let k = 0; k < 2; k++) [[CHEST, ARM + 2 * k], [ARM + 2 * k, FORE + 2 * k], [FORE + 2 * k, HAND + k]].forEach(([a, b], j) => {
        const now = rel(fig.world[a], fig.world[b]), n = 3 * k + j;
        if (was[n] && i > 5) top[j] = Math.max(top[j], now.angleTo(was[n]) * 60);
        was[n] = now;
      });
    }
    return top;
  };
  for (const name of ['turns', 'quick', 'land', 'cork', 'corkgrab', 'spin', 'indy', 'melon', 'tail']) for (const first of [false, true]) {
    const [shoulder, elbow, wrist] = run(CASES[name], first), what = `${name}${first ? ', eyes' : ''}: ${[shoulder, elbow, wrist].map(x => x.toFixed(1))} rad/s`;
    if (process.env.PRINT) console.log(what);
    assert.ok(shoulder < (first ? 24 : 20) && elbow < 24 && wrist < 24, what);
  }
});
test('his own eyes: the lens goes forward just far enough that no shoulder, where the sleeve ends on nothing, is in the picture', () => {
  for (const [lean, turn] of [[0, 0], [0.9, 0], [0.5, 0.8], [1.2, -0.7], [0.3, 1.4]]) for (const side of [0, 1]) {
    const cam = new THREE.PerspectiveCamera(71, 16 / 9, 0.05, 100), chest = { p: new THREE.Vector3(0, 1.2, 0), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, turn, 0)) };
    cam.position.set(0, 1.62, 0.25), cam.rotation.set(-0.5, 0, 0), cam.updateMatrixWorld();
    const far = shoulderAhead(cam, chest, side);
    assert.ok(Number.isFinite(far) && far < 0.9, `${lean} ${turn}: ${far}`);
    cam.translateZ(-Math.max(far, 0) - 0.001), cam.updateMatrixWorld();
    assert.ok(shoulderAhead(cam, chest, side) <= 0, `${lean} ${turn}, shoulder ${side}`);
  }
});
