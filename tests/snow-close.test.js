import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { contacts, refine, Handprints } from '../src/replay/snow-close.js';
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

test('a glove leaves one stationary print per plant, which fills in after release', () => {
  const hand = { p: new THREE.Vector3(8, 100.2, 3), q: new THREE.Quaternion() };
  const play = { rider: { stance: 'lie' }, figure: { world: { 11: hand } }, ground: { height: () => 100 } };
  const hands = new Handprints();
  const data = new Float32Array(120);
  const sample = t => {
    hands.pose(t, play);
    hands.write(data, t);
    return data[71];
  };
  assert.equal(sample(0), 0);
  assert.equal(data[74], 0);
  hand.p.x += 0.06;
  for (let i = 1; i <= 10; i++) assert.equal(sample(i / 10), 1);
  assert.deepEqual([...data.slice(72, 75)], [8, 3, 1]);
  hand.p.x = 9;
  assert.equal(sample(1.1), 1);
  assert.equal(sample(1.2), 2);
  assert.equal(data[76], 9);
  hand.p.y += 0.4;
  assert.equal(sample(2.7), 2);
  assert.ok(data[74] > 0 && data[74] < 1);
  assert.equal(sample(3.2), 0);
  hand.p.y -= 0.4;
  play.rider.stance = 'ride';
  assert.equal(sample(4), 0);
});

test('measured push-ups use the wrist target in the rider frame when the glove cannot reach it', () => {
  const wrist = new THREE.Vector3(0, 0.06, 0.25);
  const hand = { p: new THREE.Vector3(8, 100.35, 3), q: new THREE.Quaternion() };
  const figure = {
    world: { 11: hand },
    posed: true,
    wish: { wrist: [wrist] },
    frameP: new THREE.Vector3(8, 100, 3),
    frameQ: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
  };
  const play = { rider: { stance: 'rise' }, figure, ground: { height: () => 100 } };
  const tracks = { headPosition: { hz: 1, values: [8, 100.7, 3] }, headOrientation: { hz: 1, values: [0, 0, 0, 1] } };
  const data = new Float32Array(120);
  const hands = new Handprints();
  hands.pose(0, play, tracks);
  hands.pose(0.2, play, tracks);
  hands.write(data, 0.2);
  assert.deepEqual([...data.slice(71, 75)], [1, 8.25, 3, 1]);
  assert.deepEqual(wrist.toArray(), [0, 0.06, 0.25]);
  tracks.headPosition.values[1] = 102;
  hands.pose(3, play, tracks);
  hands.pose(3.2, play, tracks);
  hands.write(data, 3.2);
  assert.equal(data[71], 0);
});
