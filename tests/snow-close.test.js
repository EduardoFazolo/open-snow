import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { contacts, refine } from '../src/replay/snow-close.js';
import { stances } from '../src/replay/format.js';

test('a fall and a push up leave world-space marks, independent of playback direction', () => {
  const tracks = {
    stance: { hz: 2, values: ['ride', 'fall', 'lie', 'rise', 'ride'].map(s => stances.indexOf(s)) },
    position: { hz: 2, values: [0, 1700, 0, 1, 1700, -1, 2, 1700, -2, 3, 1700, -3, 4, 1700, -4] },
  };
  const data = new Float32Array(68);
  const at = t => {
    contacts(data, tracks, t);
    return [...data.slice(4, 4 + data[2] * 4)];
  };
  assert.deepEqual(at(0.4), []);
  const fallen = at(2);
  assert.equal(fallen.length, 12);
  assert.deepEqual(fallen.slice(4, 8), [2, -2, 1, 1]);
  assert.deepEqual(at(10), []);
  assert.deepEqual(at(2), fallen);
  assert.equal(at(0.5)[2], 0);
  assert.equal(at(0.75)[2] > 0, true);
  contacts(data, undefined, 0);
  assert.equal(data[2], 0);
});

test('refining the centre and restoring it preserves the rest of the terrain and reuses the mesh', () => {
  const group = new THREE.Group();
  const rings = [0, 1, 2].map(i => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry());
    mesh.userData = { step: 2 ** i / 64, starts: [i] };
    group.add(mesh);
    return mesh;
  });
  const terrain = { rings, group, snowDay: {} };
  const original = rings.map(m => m.geometry);
  const [base, hollow] = rings;
  refine(terrain, true);
  const inner = rings[0];
  assert.equal(inner.userData.step, 1 / 128);
  assert.equal(inner.geometry, original[0]);
  assert.equal(base.geometry.index, hollow.geometry.index);
  assert.notEqual(base.geometry, hollow.geometry);
  assert.deepEqual(base.userData.starts, [1]);
  refine(terrain, true);
  assert.equal(rings.length, 4);
  refine(terrain, false);
  assert.deepEqual(base.userData.starts, [0]);
  assert.equal(group.children.length, 3);
  assert.ok(rings.every((m, i) => m.geometry === original[i]));
  refine(terrain, true);
  assert.equal(inner, rings[0]);
});
