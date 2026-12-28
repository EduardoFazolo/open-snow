import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Neck, recoil } from '../src/recoil.js';

const USED = [[130, 15], [60, 8], [210, 19]]; // chase.js twice, the jolt of a landing in play.js
test('a blow dies away at any speed of the pictures', () => {
  for (const [stiff, damp] of USED) for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.05, 0.075, 0.095, 0.1]) {
    const o = { x: 0, v: 0 };
    let most = 0;
    recoil(o, 'x', 'v', stiff, damp, dt, 3);
    for (let t = 0; t < 60; t += dt) recoil(o, 'x', 'v', stiff, damp, dt), (most = Math.max(most, Math.abs(o.x)));
    assert.ok(most < 0.3, `${stiff} ${dt}: ${most}`);
    assert.ok(Math.abs(o.x) < 1e-6 && Math.abs(o.v) < 1e-6, `${stiff} ${dt}: ${o.x}`);
  }
});
test('from 30 pictures a second on it is the plain sum, to the last digit', () => {
  for (const [stiff, damp] of USED) for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const o = { x: 0.1, v: -0.4 };
    let x = 0.1, v = -0.4;
    for (let i = 0; i < 500; i++) {
      const hit = i % 90 ? 0 : 1.7;
      recoil(o, 'x', 'v', stiff, damp, dt, hit * 0.55);
      v += hit * 0.55 - (x * stiff + v * damp) * dt;
      x += v * dt;
      assert.ok(o.x === x && o.v === v);
    }
  }
});
test('the camera and the jolt use it', () => {
  const of = f => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8').match(/recoil\(this, /g)?.length;
  assert.equal(of('chase'), 2);
  assert.equal(of('play'), 1);
});

// He falls at 6 m/s and stands within one picture, the pose of his body jumps by 10 cm on top of it; before and after he glides over soft bumps.
const ride = (fps, neck) => {
  const dt = 1 / fps, lens = [], at = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < fps * 3; i++) {
    const t = i * dt, down = t < 1 ? -6 * t : -6, jump = t < 1 ? 0 : 0.1 * Math.exp(-3 * (t - 1)), eyes = { x: 20 * t, y: 100 + down + jump + 0.03 * Math.sin(9 * t), z: 0 };
    at.x = 20 * t;
    const want = eyes.y;
    neck?.hold(eyes, at, dt);
    lens.push([eyes.y, want, eyes.x - at.x]);
  }
  return lens;
};
test('his head goes through a landing without a jolt no neck could stand', () => {
  for (const fps of [30, 60, 120]) {
    const hard = q => Math.max(...q.slice(2).map((e, i) => Math.abs(e[0] - 2 * q[i + 1][0] + q[i][0]))) * fps * fps;
    const plain = ride(fps), held = ride(fps, new Neck());
    assert.ok(hard(held) < hard(plain) * (fps > 30 ? 0.4 : 1), `${fps}: ${hard(held).toFixed(0)} of ${hard(plain).toFixed(0)}`);
    for (const [i, [y, want, x]] of held.entries()) {
      assert.ok(Math.abs(y - want) <= 0.1601 && Math.abs(x) < 1e-9);
      if (i < fps || i > fps * 2) assert.ok(Math.abs(y - want) < 0.001, `${fps} ${i}: ${y - want}`); // on soft ground and long after it: exactly where his eyes are
    }
  }
});
test('another view or place starts without anything of before', () => {
  const neck = new Neck(), at = { x: 0, y: 0, z: 0 }, see = (x, y) => { const e = { x, y, z: 0 }; neck.hold(e, at, 1 / 60); return e; };
  see(0, 1); see(0, 1); see(0, 1.2);
  assert.ok(Math.abs(see(0, 40).y - 40) < 1e-9);
  see(0, 40.3); neck.fresh();
  assert.equal(see(0, 41).y, 41);
});
