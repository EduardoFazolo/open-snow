import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { Ground } from '../src/ground.js';
import { Unseen, behind, ROOM, UP } from '../src/resort/unseen.js';

const inside = (P, a, b) => [0, 4, 8, 12, 16].every(k => [0, 1, 2].reduce((s, c) => s + P[k + c] * (P[k + c] > 0 ? b : a)[c], P[k + 3]) >= 0); // does any of the box lie in the picture?
const n = 1024, // 2 km of rough mountains with ridges and gaps in them
  top = (x, z) => 1000 + 90 * Math.exp(-(((x - 900 + 60 * Math.sin(z / 170)) / 90) ** 2)) * (1 + 0.6 * Math.sin(z / 95)) + 40 * Math.exp(-(((x - 1400) / 60) ** 2)) + 12 * Math.sin(x / 70) * Math.cos(z / 50),
  h = new Float32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = top(i * 2 + 1, j * 2 + 1);
const ground = new Ground({ width: n, height: n, step: 2, west: 0, north: 0 }, h, new Uint8Array((n / 2) ** 2 * 4)).pack(),
  dice = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(11);

test('a block counts as hidden only if no eye in the whole box can see any part of it', () => {
  let hidden = 0;
  for (let k = 0; k < 1500; k++) {
    const x = 1000 + dice() * 900, z = 200 + dice() * 1500, y = top(x, z), a = [x, y - 5, z], b = [x + 20 + dice() * 100, y + dice() * 25, z + 20 + dice() * 100], ex = 60 + dice() * 700, ez = 200 + dice() * 1600, eye = { x: ex, y: top(ex, ez) + 1.7 + dice() * 30, z: ez }; // prettier-ignore
    if (!behind(ground.low, 0, 0, eye, a, b, 0.004)) continue;
    hidden++;
    for (let m = 0; m < 30; m++) {
      const e = [eye.x + (dice() * 2 - 1) * ROOM, eye.y + UP * dice(), eye.z + (dice() * 2 - 1) * ROOM], q = [0, 1, 2].map(c => a[c] + (b[c] - a[c]) * (c === 1 ? 1 : dice())); // prettier-ignore
      let shut = false;
      for (let f = 0; f <= 1 && !shut; f += 0.004) shut = ground.height(e[0] + (q[0] - e[0]) * f, e[2] + (q[2] - e[2]) * f) > e[1] + (q[1] - e[1]) * f;
      assert.ok(shut, `seen from ${e} at ${q}`);
    }
  }
  assert.ok(hidden > 100, `${hidden} hidden: the question must also say yes`);
});

// 4000 small houses over the same mountains
const make = () => {
  const raw = [], index = []; // prettier-ignore
  for (let k = 0; k < 4000; k++) {
    const x = dice() * 2000, z = dice() * 2000, y = top(x, z), o = raw.length / 10; // prettier-ignore
    for (const [dx, dy, dz] of [[0, 0, 0], [9, 0, 0], [0, 8, 5]]) raw.push(x + dx, y + dy, z + dz, 0, 0, 0, 0, 0, 0, 0); // prettier-ignore
    index.push(o, o + 1, o + 2);
  }
  const v = Float32Array.from(raw), list = Uint32Array.from(index), g = new THREE.BufferGeometry(); // prettier-ignore
  g.setIndex(new THREE.BufferAttribute(list, 1));
  return { v, list, g, u: new Unseen(g, ground, v, list, list.length) };
};
const shown = ({ g, u }) => {
  const s = new Set(), d = [g.drawRange.start, g.drawRange.count, ...u.extra]; // prettier-ignore
  for (let i = 0; i < d.length; i += 2) for (let k = d[i]; k < d[i] + d[i + 1]; k += 3) s.add(k);
  return s;
};

test('in blocks every wall is still there once, and lies in the box of its block', () => {
  const { v, list, u } = make();
  assert.deepEqual([...list].sort((a, b) => a - b), [...Array(12000).keys()]);
  for (const { start, n, a, b } of u.blocks) for (let i = start; i < start + n; i++) for (let c = 0; c < 3; c++) assert.ok(v[list[i] * 10 + c] >= a[c] && v[list[i] * 10 + c] <= b[c]);
});

test('riding, turning and being set down elsewhere: no wall that shows is ever left out', () => {
  const m = make(), { v, list, u } = m, cam = new THREE.PerspectiveCamera(71, 1.76, 0.1, 60000); // prettier-ignore
  let least = Infinity, tested = 0; // prettier-ignore
  for (let k = 0; k < 260; k++) {
    const jump = Math.floor(k / 65), x = [300, 1700, 420, 1250][jump] + (k % 65) * 1.5, z = [500, 1500, 1400, 300][jump] + (k % 65); // prettier-ignore
    cam.position.set(x, top(x, z) + 2, z);
    cam.rotation.set(-0.1, k * 0.37, 0, 'YXZ');
    cam.updateMatrixWorld();
    u.choose(cam, 0.001, false);
    const s = shown(m);
    if (k < 3) assert.equal(s.size, 4000, 'the first pictures draw all of it');
    else least = Math.min(least, s.size);
    assert.ok(u.extra.length <= 22);
    for (let i = k % 7; i < 4000; i += 7) {
      if (s.has(i * 3)) continue;
      const o = list[i * 3 + 2] * 10, q = new THREE.Vector3(v[o], v[o + 1], v[o + 2]), c = q.clone().project(cam); // prettier-ignore
      if (Math.abs(c.x) > 1 || Math.abs(c.y) > 1 || q.clone().applyMatrix4(cam.matrixWorldInverse).z > 0) continue;
      tested++;
      let shut = false;
      for (let f = 0; f <= 1 && !shut; f += 0.003) shut = ground.height(x + (q.x - x) * f, z + (q.z - z) * f) > cam.position.y + (q.y - cam.position.y) * f;
      assert.ok(shut, `picture ${k}: a wall at ${q.toArray()} shows and is not drawn`);
    }
  }
  assert.ok(least < 1500 && tested > 1000, `${least} drawn at least, ${tested} looked after`);
  u.choose(cam, 0.001, true);
  assert.equal(shown(m).size, 4000, 'the rehearsal behind the loading screen');
  cam.position.y = top(cam.position.x, cam.position.z) - 30;
  cam.updateMatrixWorld();
  for (let i = 0; i < 5; i++) u.choose(cam, 0.001, false);
  for (const { start, n, a, b } of u.blocks) if (inside(u.planes, a, b)) assert.ok(shown(m).has(start) && n, 'inside the mountain nothing counts as hidden');
  u.near(12000);
  assert.equal(shown(m).size, 4000);
});
