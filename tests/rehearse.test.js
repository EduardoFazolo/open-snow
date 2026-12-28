import test from 'node:test';
import assert from 'node:assert/strict';
import { hills } from '../tools/rider/headless.mjs';
import { rehearse } from '../src/rehearse.js';

test('the ride nobody sees goes through to the fall, and leaves the mountain as it was', () => {
  const ground = Object.freeze(hills(0.25)), figure = rehearse(ground, { x: 3, z: 4 });
  assert.ok(figure.ragdoll.active);
  assert.ok(figure.world.every(b => Number.isFinite(b.p.x + b.p.y + b.p.z)));
});
