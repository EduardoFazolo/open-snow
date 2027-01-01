// The model that ships, including its rig. No atlas, geometry bake or graphics chip needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE, Figure, Walker, hills, orient } from '../tools/rider/headless.mjs';
import { tailor } from '../tools/rider/people_head.mjs';
import { boneCount, geometry, skier as onSkis, cuffRoom } from '../src/figure.js';
import { AT, BIND, BOARD, FOOT, HEAD, SHIN } from '../src/motion/skeleton.js';
import { Palette } from '../src/motion/palette.js';
import { PIECES } from '../src/motion/cloth.js';
import { HELMET } from '../src/motion/wardrobe.js';
import { around, lie } from '../src/motion/caked.js';
import { build, SKIS, CUFF_TOP } from '../src/motion/skigear.js';
import { slope, skier } from '../tools/feel/skis.mjs';

const file = readFileSync(new URL('../public/rider/shell.bin', import.meta.url));
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);

test('every packed corner is used and the rider still fits the original draw budget', () => {
  const [count, gear, body] = new Uint32Array(bytes, 0, 3), indices = new Uint16Array(bytes, 12 + 48 * count);
  assert.ok(count <= 65535 && indices.length <= 3 * 112000);
  assert.ok(0 < gear && gear < body && body < indices.length && !(gear % 3 || body % 3 || indices.length % 3));
  const used = new Set(indices);
  assert.equal(used.size, count);
  assert.ok(indices.every(i => i < count));
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    assert.ok(a !== b && a !== c && b !== c);
  }
});

test('both street sleeves reach the round shoulder without showing a dark lining', () => {
  const g = geometry(bytes), { position, skinIndex, net } = g.attributes;
  // The shade shares storage with the grid. Lighting the shoulders must
  // never move the stitches in the fine coat.
  const grid = net.data.array.slice();
  const near = tailor(g.attributes);
  for (let i = 0; i < net.count; i++) {
    const offset = i * net.data.stride + net.offset;
    assert.equal(net.getX(i), grid[offset]);
    assert.equal(net.getY(i), grid[offset + 1]);
  }
  for (const arm of [7, 9]) {
    let high = 0, far = 0;
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== arm || position.getY(i) < 0.5) continue;
      assert.ok(net.getZ(i) >= 0);
      high = Math.max(high, near[3 * i + 1]);
      far = Math.max(far, position.getY(i));
    }
    // The shoulder used by the near bake ends in a ball of radius 64 mm.
    assert.ok(high > 0.545 + 0.064 && far > 0.545);
  }
  g.dispose();
});

test('the dressed rider with camera, both sports and all three lists fits 16-bit indices', () => {
  const thin = readFileSync(new URL('../public/rider/thin.bin', import.meta.url));
  const board = geometry(bytes, 'own', new Uint32Array(thin.buffer, thin.byteOffset, thin.length / 4), true);
  for (const model of Object.keys(SKIS)) {
    const gear = build({ model }, board.userData.skis.first);
    assert.ok(gear.first + gear.corners.length <= 65535);
    for (const part of ['gear', 'boots']) {
      const near = new Set(gear.near[part]);
      assert.ok(gear.far[part].some(i => near.has(i)));
    }
  }
  for (const g of [onSkis(board), board]) {
    assert.ok(g.index.array instanceof Uint16Array);
    assert.equal(g.userData.runs.length, 3);
    assert.equal(g.userData.runs.at(-1)[4], g.index.count);
    assert.ok(g.index.array.every(v => v < g.attributes.position.count));
    g.dispose();
  }
});

test('the stitched pattern never wraps across a triangle on either sleeve cap', () => {
  const thin = readFileSync(new URL('../public/rider/thin.bin', import.meta.url));
  const g = geometry(bytes, 'own', new Uint32Array(thin.buffer, thin.byteOffset, thin.length / 4), true);
  const { skinIndex, net, uv, pleat } = g.attributes, index = g.index.array;
  for (const [start, , end] of g.userData.runs) {
    const counts = [0, 0];
    for (let j = start; j < end; j += 3) {
      const a = index[j], bone = skinIndex.getX(a);
      if ((bone !== 7 && bone !== 9) || Math.abs(net.getZ(a)) < 0.01 || uv.getX(a) < 0.75 || uv.getY(a) >= 0.25) continue;
      const u = pleat.getX(a), v = pleat.getX(index[j + 1]), w = pleat.getX(index[j + 2]);
      assert.ok(Math.max(u, v, w) - Math.min(u, v, w) < 0.5, 'one triangle stretches over half the sleeve');
      if (uv.getY(a) * 4 > 0.8) {
        assert.ok(Math.abs(u - (uv.getX(a) * 4 - 3.014) / 0.972) < 1e-5, 'the cap follows the original cut');
        counts[(bone - 7) / 2]++;
      }
    }
    assert.ok(counts.every(n => n > 0));
  }
  g.dispose();
});

test('only one copy of each rigid corner casts the rider shadow within a draw range', () => {
  const thin = readFileSync(new URL('../public/rider/thin.bin', import.meta.url));
  const g = geometry(bytes, 'own', new Uint32Array(thin.buffer, thin.byteOffset, thin.length / 4), true);
  const { position, net, skinIndex, skinWeight } = g.attributes, range = g.userData.runs[2];
  const rigid = new Set([BOARD, FOOT, FOOT + 1, BIND, BIND + 1, HEAD]);
  for (let k = 0; k < 3; k++) {
    const seen = new Set();
    for (const i of new Set(g.index.array.subarray(range[k], range[k + 1]))) {
      if (net.getZ(i) !== 0 || !rigid.has(skinIndex.getX(i))) continue;
      const point = [position, skinIndex, skinWeight].flatMap(a => Array.from({ length: a.itemSize }, (_, j) => a.getComponent(i, j))).join(',');
      assert.ok(!seen.has(point), 'the same moving corner would be skinned twice');
      seen.add(point);
    }
    assert.ok(seen.size);
  }
  g.dispose();
});

test('all four rider buffers fit in 88 bytes per vertex without rounding any weights', () => {
  const g = geometry(bytes, 'own', null, true);
  const { position, normal, uv, net, skinIndex, skinWeight } = g.attributes;
  assert.equal(position.data, normal.data);
  assert.equal(position.data, uv.data);
  assert.equal(position.data.stride, 8);
  // With an explicit stride the renderer can fetch four integers in a word.
  assert.ok(boneCount <= 256 && skinIndex.array instanceof Uint8Array);
  assert.equal(skinIndex.data.stride, 4);
  assert.ok(skinIndex.array.every(i => i < boneCount));
  assert.ok(skinWeight.array instanceof Float32Array);
  for (let i = 0; i < skinWeight.count; i++) {
    assert.equal(skinWeight.getW(i), 0, 'a fourth bone would be lost by the local palette');
    assert.ok(Math.abs(skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) - 1) < 1e-6);
  }
  const { color, pleat } = g.attributes;
  assert.equal(color.data, net.data);
  assert.equal(color.itemSize, 1);
  assert.equal(net.data.stride, 9);
  assert.equal(pleat.offset, 8);
  for (let i = 0; i < color.count; i++) assert.ok(Number.isFinite(color.getX(i)));
  const buffers = [position.data, net.data, skinIndex.data, skinWeight];
  assert.equal(buffers.reduce((bytes, a) => bytes + a.array.byteLength, 0), position.count * 88);
  g.dispose();
});

test('the local bone palette keeps the preceding draw and is independent of world position', () => {
  const { bones, root } = new Figure(true), pose = new Palette(bones);
  for (const [i, bone] of bones.entries()) {
    assert.equal(bone.parent, root);
    bone.position.set(0.001 * i, 1 - 0.02 * i, -0.17);
    bone.rotation.set(-0.215, i * 0.08, 0.016);
    bone.scale.y = 0.84 + i / 100;
  }
  root.updateMatrixWorld(true);
  pose.update();
  const first = pose.now.slice();
  assert.deepEqual(pose.was, first);
  assert.equal(first.length, 16 * boneCount);
  for (const [i, bone] of bones.entries())
    assert.deepEqual(first.subarray(16 * i, 16 * (i + 1)), Float32Array.from(bone.matrix.elements));
  root.position.set(8000, 2800, -6000);
  root.rotation.set(-0.4, 0.13, 1.9);
  root.updateMatrixWorld(true);
  pose.update();
  assert.deepEqual(pose.now, first);
  bones[SHIN].position.y += 0.0003;
  root.updateMatrixWorld(true);
  pose.update();
  assert.deepEqual(pose.was, first);
  assert.equal(pose.now[16 * SHIN + 13], Math.fround(bones[SHIN].position.y));
  assert.notEqual(pose.now[16 * SHIN + 13], first[16 * SHIN + 13]);
});

test('both boots flex around the ankle and the whole outside of the hem follows its net', () => {
  const g = geometry(bytes, 'own', null, true), { skinIndex, skinWeight, net, uv } = g.attributes;
  const shafts = [new Set(), new Set()], ends = [0, 0];
  for (let i = 0; i < g.userData.skis.first; i++) {
    const a = skinIndex.getX(i), b = skinIndex.getY(i);
    if ((a === FOOT || a === FOOT + 1) && skinWeight.getY(i) > 0) {
      assert.ok(Math.abs(skinWeight.getX(i) + skinWeight.getY(i) - 1) < 1e-6);
      shafts[a - FOOT].add(b);
    }
    if ((a === SHIN || a === SHIN + 2) && b !== a && uv.getX(i) < 0.25 && uv.getY(i) < 0.25) {
      assert.equal(Math.abs(net.getZ(i)), 1);
      ends[(a - SHIN) / 2]++;
    }
  }
  const f = new Figure(), w = new Walker(hills(0, 0));
  f.bare = true;
  w.place(0, 0, 0);
  for (let i = 0; i < 120; i++) {
    w.step(1 / 120);
    f.updateWalk(w, 1 / 120, i / 120);
  }
  for (let i = 0; i < 2; i++) {
    assert.equal(shafts[i].size, 1);
    assert.ok(ends[i] >= 48);
    const shin = f.bones[SHIN + 2 * i], boot = f.bones[[...shafts[i]][0]];
    const ankle = AT.ankle.clone().applyQuaternion(boot.quaternion).add(boot.position);
    assert.ok(ankle.distanceTo(shin.position) < 1e-6);
    // When there is no board its invisible highback once dragged a point
    // of the standing man's trouser leg more than 28 cm from his shin.
    const p = PIECES[i], point = new THREE.Vector3(), inverse = f.root.quaternion.clone().invert(), local = shin.quaternion.clone().invert();
    for (let j = p.base; j < p.base + 5 * p.U; j++) {
      point.fromArray(f.dress.cloth.x, 3 * j).sub(f.root.position).applyQuaternion(inverse).sub(shin.position).applyQuaternion(local);
      assert.ok(Math.hypot(point.x, point.z) < 0.21);
    }
  }
  g.dispose();
});

test('the ski boot strap and liner fit inside the volume holding the cloth off each shin', () => {
  const f = new Figure(), r = skier(slope(14), 10);
  f.dress.cloth.boots(true);
  r.place(0, 0, 0, 10);
  f.update(r, r.pos, orient(r, new THREE.Quaternion()), 1 / 120, 0);
  const gear = build({}, 0), sample = new THREE.Vector3();
  for (let i = 0; i < 2; i++) {
    const shin = f.bones[SHIN + 2 * i], bind = f.bones[BIND + i], inv = bind.quaternion.clone().invert();
    const [, low, high, rx, rz, topX, topZ, mid] = f.dress.cloth.tubes[i][3];
    let checked = 0;
    for (const { p, bone } of gear.corners) {
      if (bone !== SHIN + 2 * i || p[1] < 0.14) continue;
      sample.fromArray(p).applyQuaternion(shin.quaternion).add(shin.position).sub(bind.position).applyQuaternion(inv);
      const t = (sample.y - low) / (high - low);
      assert.ok(t >= 0 && t <= 1);
      assert.ok(Math.hypot((sample.x - mid) / (rx + (topX - rx) * t), sample.z / (rz + (topZ - rz) * t)) < 1);
      checked++;
    }
    assert.ok(checked > 50);
  }
});

test('the camera foot and the top row of snow sit on the actual crown', () => {
  const g = geometry(bytes), { position, skinIndex, uv } = g.attributes;
  const crown = new THREE.Box3(), camera = new THREE.Box3(), point = new THREE.Vector3();
  const [, , body, head, end] = g.userData.runs[0];
  for (let j = body; j < end; j++) {
    const i = g.index.getX(j);
    if (skinIndex.getX(i) !== HEAD) continue;
    if (j >= head) camera.expandByPoint(point.fromBufferAttribute(position, i));
    else if (Math.floor(4 * uv.getX(i)) + 4 * Math.floor(4 * uv.getY(i)) === 5)
      crown.expandByPoint(point.fromBufferAttribute(position, i));
  }
  const centre = crown.getCenter(point).z;
  assert.ok(Math.abs(centre - HELMET.z) < 1e-5 && Math.abs(crown.max.y - HELMET.top) < 1e-5);
  assert.ok(Math.abs(camera.getCenter(point).z - centre) < 1e-5);
  assert.ok(camera.min.y < crown.max.y && camera.max.y > crown.max.y);
  const snow = new Figure().dress.snow, spot = [];
  let top = -Infinity;
  for (let i = snow.cloth.count; i < snow.n; i++)
    if (snow.names[snow.part[i]] === 'head') top = Math.max(top, snow.rest[6 * (i - snow.cloth.count) + 1]);
  assert.ok(Math.abs(top - crown.max.y) < 1e-5);
  assert.ok(lie(HEAD, 0.1, top, centre, spot));
  assert.ok(Math.abs(spot[0] - 1.5 - around(spot[1]) / 2) < 1e-5);
  g.dispose();
});

test('the liner leaves the whole inside of the goggle lens clear', () => {
  const g = geometry(bytes), { position, skinIndex, uv } = g.attributes;
  const glass = i => Math.floor(uv.getX(i) * 4) + 4 * Math.floor(uv.getY(i) * 4) === 7;
  const inside = u => (u * 4) % 1 > 0.015 && (u * 4) % 1 < 0.985;
  const samples = [];
  for (let i = 0; i < position.count; i++)
    if (skinIndex.getX(i) === HEAD && glass(i) && inside(uv.getX(i)) && inside(uv.getY(i)))
      samples.push(new THREE.Vector3().fromBufferAttribute(position, i));
  assert.ok(samples.length > 100);
  const [, , body, head] = g.userData.runs[0];
  const ray = new THREE.Ray(), point = new THREE.Vector3(), t = new THREE.Triangle(), box = new THREE.Box3();
  ray.direction.set(1, 0, 0);
  for (let j = body; j < head; j += 3) {
    const a = g.index.getX(j);
    if (skinIndex.getX(a) !== HEAD || glass(a)) continue;
    t.a.fromBufferAttribute(position, a);
    t.b.fromBufferAttribute(position, g.index.getX(j + 1));
    t.c.fromBufferAttribute(position, g.index.getX(j + 2));
    box.setFromPoints([t.a, t.b, t.c]);
    if (box.max.x < 0) continue;
    for (const p of samples) {
      if (p.x >= box.max.x || p.y < box.min.y || p.y > box.max.y || p.z < box.min.z || p.z > box.max.z) continue;
      ray.origin.copy(p);
      assert.equal(ray.intersectTriangle(t.a, t.b, t.c, false, point), null, 'something in front of the lens');
    }
  }
  g.dispose();
});

test('a glance down reaches neither boot before the trouser leg covers it', () => {
  const cam = new THREE.PerspectiveCamera(71, 1.5, 0.01, 80), { world } = new Figure();
  cam.position.set(4, 1.72, -9);
  cam.rotation.set(-0.53, 0.4, -0.1);
  cam.updateMatrixWorld();
  const shin = [world[SHIN], world[SHIN + 2]];
  // Place the centre of each liner in the view, below its lower edge by a known distance.
  const place = (leg, gap) => {
    const point = new THREE.Vector3(0, -1, 0).unproject(cam);
    point.lerpVectors(cam.position, point, 1 / point.distanceTo(cam.position));
    leg.q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.6);
    leg.p.copy(point).add(new THREE.Vector3(0, -gap, 0).applyQuaternion(cam.quaternion));
    leg.p.sub(new THREE.Vector3(0, CUFF_TOP, 0).applyQuaternion(leg.q));
  };
  for (const half of [false, true]) {
    if (half) cam.setViewOffset(1200, 800, 0, 0, 1200, 640);
    for (const leg of shin) {
      for (const other of shin) place(other, 1);
      assert.equal(cuffRoom(cam, world), 1);
      place(leg, 0.35);
      const room = cuffRoom(cam, world);
      assert.ok(room > 0 && room < 1);
      place(leg, 0.07);
      assert.equal(cuffRoom(cam, world), 0);
    }
  }
});

// These ranges avoid the work of drawing the very parts hidden by the
// first person material. No visible corner or pole may be in the gap.
test('the arms and gear visible through his eyes precede all the hidden clothing', () => {
  const b = geometry(bytes, 'own', null, true);
  for (const g of [b, onSkis(b)]) {
    const { bodyEnd, trunk, arms } = g.userData, index = g.index.array, bones = g.attributes.skinIndex.array;
    assert.ok(g.userData.gearEnd < trunk && trunk < bodyEnd);
    for (let i = 0; i < bodyEnd; i++) {
      const bone = bones[4 * index[i]], gear = bone <= 2 || bone >= 29, arm = (bone >= 7 && bone <= 12) || (bone >= 18 && bone <= 25);
      assert.equal(i < trunk, gear || arm);
      if (g === b) assert.equal(i < arms, gear);
    }
    g.dispose();
  }
});
