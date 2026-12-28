import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recoil } from '../src/recoil.js';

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
