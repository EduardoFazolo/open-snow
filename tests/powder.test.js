import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { thrown } from '../src/snow/powder.js';
const at = (speed, edge, skid = 0, g = 1) => ({ vel: new THREE.Vector3(0, 0, -speed), edge, skid, g });

test('a hard turn and a hard stop on a groomed run throw a lot of snow, gliding straight very little', () => {
  const glide = thrown(at(8, 0), 0),
    carve = thrown(at(8.3, 0.75, 0, 1.2), 0),
    hard = thrown(at(14, 1, 0, 1.8), 0),
    stop = thrown(at(12, 0.5, 1), 0);
  assert.ok(glide.much < 0.02);
  assert.ok(carve.much > 0.15 && carve.high > 0.25 && carve.high < 0.8, `carve ${carve.much} ${carve.high}`);
  assert.ok(hard.much > 0.5 && hard.high > 0.8 && hard.high < 1.6, `hard ${hard.much} ${hard.high}`);
  assert.ok(stop.much > 0.6 && stop.high > 1.2 && stop.high < 2.2, `stop ${stop.much} ${stop.high}`);
});
test('deep snow gives more than a hard run, bare ground nothing', () => {
  const r = at(12, 0.8, 0.1, 1.4);
  assert.ok(thrown(r, 1).much > 1.5 * thrown(r, 0).much);
  assert.ok(thrown(at(8, 0), 1).much > 0.2);
  assert.equal(thrown(r, 0, 1).much, 0);
});
