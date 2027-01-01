// The model that ships, including its rig. No atlas, geometry bake or graphics chip needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREE, Figure, Walker, hills, orient } from '../tools/rider/headless.mjs';
import { geometry } from '../src/figure.js';
import { AT, BIND, FOOT, SHIN } from '../src/motion/skeleton.js';
import { PIECES } from '../src/motion/cloth.js';
import { build } from '../src/motion/skigear.js';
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
