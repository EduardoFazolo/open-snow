// Every grab in the air is a trick of its own: the hand really holds the board, and the free arm is out of his face.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CASES, ride } from '../tools/rider/style.mjs';

for (const name of ['indy', 'melon', 'mute', 'stale', 'nose', 'tail'])
  test(`${name}: the hand lies on the board, the other one is free`, () => {
    const { said } = ride({ ...CASES[name], to: 2 }), held = said.filter(s => s.t > 1.75 && s.t < 1.92);
    assert.ok(held.length > 5);
    for (const s of held) {
      assert.ok(s.grip < 10.5, `${name} at ${s.t.toFixed(2)} s: the wrist is ${s.grip?.toFixed(1)} cm from its place`);
      assert.ok(s.free > 28, `${name} at ${s.t.toFixed(2)} s: the free hand is ${s.free.toFixed(0)} cm from the middle of his head`);
    }
  });
