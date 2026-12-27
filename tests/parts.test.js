// The parts of the houses (railings, shutters, edges) are laid out as matrices, sixteen numbers each, without making one. They must be what three.js would have made.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tools/rider/headless.mjs';
import * as THREE from 'three/webgpu';
import { batch, stationShells } from '../src/resort/details.js';

test('a part laid out by hand is the matrix of three.js, with its light', () => {
  const resort = { group: new THREE.Group(), batches: [] }, put = batch(resort, new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 100, 400, true);
  let s = 9;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, want = [], lights = [];
  for (let i = 0; i < 300; i++) {
    // all in one square of 24 m, so they come out in the order they went in
    const a = rnd() * 7, c = i % 9 ? Math.cos(a) : 1, e = i % 9 ? Math.sin(a) : 0, x = 1 + rnd() * 20, y = rnd() * 50 - 10, z = 1 + rnd() * 20, w = rnd() * 9, h = rnd() * 3, d = rnd() * 2,
      light = i % 3 ? [rnd(), rnd()] : rnd(), lean = i % 4 ? undefined : [rnd() - 0.5, rnd() - 0.5], pitch = i % 5 ? 0 : rnd();
    put(x, y, z, c, e, w, h, d, light, lean, pitch);
    want.push(...new THREE.Matrix4().set(c * w, lean ? lean[0] * h : 0, -e * d, x, 0, h, pitch * d, y, e * w, lean ? lean[1] * h : 0, c * d, z, 0, 0, 0, 1).elements);
    lights.push(...(Array.isArray(light) ? light : [light, light]));
  }
  put(500, 0, 500, 1, 0); // too far away to be shown
  resort.batches[0]({ x: 5, y: 0, z: 5 });
  const [mesh] = resort.group.children;
  assert.equal(mesh.count, 300);
  assert.equal(Buffer.compare(Buffer.from(mesh.instanceMatrix.array.slice(0, 4800).buffer), Buffer.from(Float32Array.from(want).buffer)), 0);
  assert.deepEqual(mesh.geometry.attributes.spill.array.slice(0, 600), Float32Array.from(lights));
});

test('only a house in which a lift ends is a station, even if its outline has a gap', () => {
  const wall = (id, x, z, x2, z2, u = 0) => [[x, 0, z, 0, 0, 0, u, -1, 0, id], [x2, 0, z2, 0, 0, 0, u + 9, -1, 0, id]].flat();
  const house = (id, x, z, gap) => [wall(id, x, z, x + 8, z), wall(id, x + 8, z, x + 8, z + 8, gap ? 0.01 : 0), wall(id, x + 8, z + 8, x, z + 8), wall(id, x, z + 8, x, z)].flat();
  const v = [...house(0.25, 0, 0), ...house(0.5, 500, 0, true), ...house(0.75, 900, 0)];
  const shells = stationShells({ lifts: [{ mast: 9, pts: [[4, 5, 4], [300, 50, 4], [700, 90, 4]] }] }, v);
  assert.deepEqual([...shells.keys()], [0.25]);
});
