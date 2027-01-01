// What shows of the mountain where no snow covers it, in numbers, asked as the ride asks it: on a TerrainView as the game sets it up. Whether that is what the picture shows, tools/check/dry.mjs says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { TerrainView } from '../src/terrain-view.js';
import { Ground } from '../src/ground.js';
import { Sky } from '../src/sky.js';
import { under } from '../src/snow/ways.js';

const N = 256, meta = { width: N, height: N, step: 2, west: -256, north: -256 }, none = n => new Uint8Array(n);
/** A slope down to the south, of 30 degrees and 2600 m high if not told otherwise. West of x = -20 the map of rock says how much (0..1), east of it nothing; north of z = -100 a groomed run crosses all of it. */
function world(rock = 1, high = 2600, steep = 0.577) {
  const y = new Float32Array(N * N), c = none((N / 2) ** 2 * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) y[j * N + i] = high - steep * (j * 2 + 1 - 256);
  for (let j = 0; j < N / 2; j++) for (let i = 0; i < N / 2; i++) { const x = i * 4 - 254, z = j * 4 - 254, o = (j * (N / 2) + i) * 4; c[o] = z < -100 ? 255 : 0, c[o + 1] = x < -20 ? 255 * rock : 0; }
  const ground = new Ground(meta, y, c).pack();
  const terrain = new TerrainView(new THREE.PerspectiveCamera(), meta, ground, { far: new Uint16Array(16), peak: new Uint16Array(16), cover: none(16), rock10: none(16), stone: none(16), crags: none(16), cragIdx: none(16) }, new Sky().at(10), { wobble: { look: { maps: {} } } }, new THREE.Texture(), under(new ArrayBuffer((N * N) / 2), null, meta), none(16));
  return { ground, terrain };
}
/** How much of a square lies bare, 20 cm from place to place: rock, loose stones and grass together, or one of them. */
const share = (ground, x, z, wide = 30, what = null) => { let sum = 0, n = 0; for (let b = 0; b < wide; b += 0.2) for (let a = 0; a < wide; a += 0.2) { const o = ground.dry(x + a, z + b); (sum += what ? o[what] : o.stone + o.scree + o.turf), n++; } return sum / n; };

test('rock shows where the map knows rock, never in clean snow or on a groomed run', () => {
  const { ground } = world();
  assert.ok(share(ground, -120, 20) > 0.85, `${share(ground, -120, 20)}`);
  assert.equal(share(ground, 40, 20), 0), assert.equal(share(ground, -120, -160), 0);
  const o = ground.dry(-100, 30); assert.deepEqual(Object.keys(o), ['stone', 'scree', 'turf']);
  for (const [x, z] of [[-1e5, 0], [255.9, 255.9], [-256, -256], [0, 1e6]]) for (const v of Object.values(ground.dry(x, z))) assert.ok(v >= 0 && v <= 1, `${x} ${z}: ${v}`); // off the map: an answer all the same
});
const all = o => o.stone + o.scree + o.turf;
test('the more rock the map knows the more of it is bare, torn into patches', () => {
  const some = [0.15, 0.35, 0.55, 0.8].map(r => world(r).ground), much = some.map(g => share(g, -140, 20, 60));
  for (let i = 1; i < much.length; i++) assert.ok(much[i] > much[i - 1] + 0.08, `${much}`);
  // Torn, and yet no dust: most places answer as the one 5 cm beside them does, and hardly any with a half.
  let same = 0, half = 0, n = 0;
  for (let i = 0; i < 6000; i++) { const x = -140 + ((i * 0.618) % 1) * 60, z = 20 + ((i * 0.414) % 1) * 60, a = all(some[1].dry(x, z)), b = all(some[1].dry(x + 0.05, z)); same += Math.abs(a - b) < 0.5, half += a > 0.05 && a < 0.95, n++; }
  assert.ok(same / n > 0.9 && half / n < 0.12, `${same / n} ${half / n}`);
});
test('a loose stone on the spot comes first', () => {
  const a = world(0.4);
  a.terrain.dry.stones = { over: x => (x > 40 ? 2 : x > 30 ? 1 : -1) };
  assert.deepEqual({ ...a.ground.dry(50, 30) }, { stone: 0, scree: 1, turf: 0 }), assert.deepEqual({ ...a.ground.dry(35, 30) }, { stone: 1, scree: 0, turf: 0 }), assert.deepEqual({ ...a.ground.dry(20, 30) }, { stone: 0, scree: 0, turf: 0 });
});
test('a question costs a few millionths of a second', () => {
  const { ground } = world(0.5), t = performance.now(); let sum = 0;
  for (let i = 0; i < 40000; i++) sum += all(ground.dry(-200 + ((i * 0.618) % 1) * 400, ((i * 0.414) % 1) * 200));
  assert.ok(sum > 0 && (performance.now() - t) / 40 < 60, `${((performance.now() - t) / 40).toFixed(1)} us`); // some 2 us alone; the limit leaves room for a busy computer
});
test('what lies bare is grass low down, loose stones high up, and rock wherever it is steep', () => {
  const parts = (high, steep) => { const { ground } = world(1, high, steep); return ['turf', 'scree', 'stone'].map(k => share(ground, -120, 20, 24, k)); };
  const low = parts(1300, 0.577), tall = parts(3200, 0.577), wall = parts(1300, 1.9), said = JSON.stringify([low, tall, wall]);
  assert.ok(low[0] > 0.6 && low[1] < 0.1, said), assert.ok(tall[1] > 0.6 && tall[0] < 0.01, said), assert.ok(wall[2] > 0.9 && wall[0] + wall[1] < 0.02, said);
});
test('no bare ground where no map knows any, on sunny and on windy slopes either', () => {
  for (const [high, steep] of [[1300, 0.75], [2600, 0.577], [2600, -0.577]]) {
    const { ground } = world(0, high, steep);
    for (let z = -90; z < 250; z += 3.1) for (let x = 0; x < 250; x += 3.1) assert.equal(all(ground.dry(x, z)), 0, `${high} ${x} ${z}`);
  }
});
