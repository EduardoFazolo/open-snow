// Exercise takeoff, spin, landing and fall with real frame deltas.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Group, Bone, Skeleton, Matrix4 } from 'three/webgpu';
import { Figure, boneCount } from '../../src/figure.js';
import { Rider } from '../../src/rider.js';
const root = new Group(),
  bones = Array.from({ length: boneCount }, () => new Bone());
const f = { root, bones, crouch: 0.19, edge: 0, twist: 0, grab: 0, impact: 0, flying: false };
const r = new Rider(),
  origin = new Vector3(),
  q = new Quaternion();
r.vel.z = -17;
for (let i = 0; i < 540; i++) {
  r.edge = i < 180 ? Math.sin(i * 0.046) * 1.08 : 0;
  r.input.steer = r.edge;
  r.charge = i >= 180 && i < 210 ? (i - 180) / 30 : 0;
  r.grounded = i < 210 || i >= 282;
  r.air = r.grounded ? 0 : (i - 210) / 60;
  r.spinRate = r.grounded ? 0 : 5.6;
  r.load = i >= 282 && i < 292 ? 3 : 1;
  r.crash = i >= 330 ? Math.max(0, 1.6 - (i - 330) / 60) : 0;
  Figure.prototype.update.call(f, r, origin, q, 1 / 60, i / 60);
  for (const bone of bones) {
    bone.updateMatrix();
    assert(bone.matrix.elements.every(Number.isFinite));
  }
  for (const side of [-1, 1]) {
    const foot = bones[side < 0 ? 1 : 2];
    const anchor = new Vector3(0, 0, 0.288 * side).applyMatrix4(bones[0].matrix);
    assert(anchor.distanceTo(foot.position) < 1e-6);
  }
  if (i === 270) {
    // Measure the four skinned finger shells in local deck space.
    const raw = readFileSync(new URL('../../public/rider/shell.bin', import.meta.url));
    const data = new Float32Array(raw.buffer, raw.byteOffset + 12, 12 * raw.readUInt32LE(0));
    const inverse = bones[0].matrix.clone().invert(),
      distances = [1, 1, 1, 1];
    for (let j = 0; j < data.length; j += 12) {
      const k = data[j + 9];
      if (k < 22 || k > 25) continue;
      const p = new Vector3().fromArray(data, j).applyMatrix4(bones[k].matrix).applyMatrix4(inverse);
      if (Math.abs(p.z) > 0.17) continue;
      const rail = 1.004 * (0.126 + 0.021 * (p.z / 0.59) ** 2);
      const height = 0.01275 + 0.007 * (1 - (p.z / 0.56) ** 2);
      distances[k - 22] = Math.min(distances[k - 22], Math.hypot(p.x - rail, p.y - height));
    }
    console.log(
      'Finger distances from steel between bindings (mm)',
      distances.map(x => x * 1000),
    );
    assert(Math.max(...distances) < 0.008);
  }
}
assert(f.grab < 0.001 && f.impact < 0.001);
console.log('540 frames, finite bone matrices, locked boots, recovery complete');

// Check the transformed centre of the sole and a second point near the toe.
// Large world coordinates and a banked surface exercise the local/world split.
import { Walker } from '../../src/walker.js';
let count = 0,
  maxError = 0,
  drift = 0;
for (const piste of [0, 1]) {
  const ground = {
    normal: (x, z, n) => n.set(-0.12, 1, -0.08).normalize(),
    height: (x, z) => 2400 + 0.12 * x + 0.08 * z,
    surface: (x, z, k) => (k ? 0 : piste),
  };
  const w = new Walker(ground);
  w.place(1217, -873, 0.8);
  w.input.y = 1;
  f.walking = false;
  let loaded, anchor, lastPivot;
  for (let j = 0; j < 1440; j++) {
    w.yaw += 0.002;
    w.input.run = j > 480 && j < 960;
    if (j > 1250) w.input.y = 0;
    w.step(1 / 120);
    Figure.prototype.updateWalk.call(f, w, 1 / 120, j / 120);
    const print = w.feet[w.side];
    if (print.heading === undefined) continue;
    const shoe = bones[w.side < 0 ? 1 : 2];
    shoe.updateMatrix();
    const point = x => new Vector3(x, 0.05, 0).applyMatrix4(shoe.matrix).add(root.position);
    // A rocking sole has only one fixed contact. Check that endpoint
    // against the original print in its terrain-aligned coordinate frame.
    const n = ground.normal(print.x, print.z, new Vector3());
    const flat = new Quaternion()
      .setFromUnitVectors(new Vector3(0, 1, 0), n)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2 - print.heading));
    const pivot = new Vector3(1, 0, 0).applyQuaternion(shoe.quaternion).dot(n) < 0 ? 0.14 : -0.137;
    const reference = new Vector3(pivot, 0, 0).applyQuaternion(flat).add(new Vector3(print.x, print.y - print.depth, print.z));
    maxError = Math.max(maxError, point(pivot).distanceTo(reference));
    if (loaded !== w.side || lastPivot !== pivot) anchor = point(pivot);
    if (loaded !== w.side) count++;
    loaded = w.side;
    lastPivot = pivot;
    drift = Math.max(drift, anchor.distanceTo(point(pivot)));
  }
}
assert(maxError < 0.005 && drift < 0.005 && count > 20);
console.log({ contacts: count, maxErrorMM: maxError * 1000, driftMM: drift * 1000 });

// A turn in place after walking must not leave the old support leg crossed.
const ground = { normal: (x, z, n) => n.set(0, 1, 0), height: () => 0, surface: () => 0 };
const walker = new Walker(ground);
walker.place(0, 0, 0);
walker.input.y = 1;
f.walking = false;
for (let i = 0; i < 280; i++) {
  if (i === 240) {
    walker.input.y = 0;
    walker.yaw = Math.PI;
  }
  walker.step(1 / 60);
  Figure.prototype.updateWalk.call(f, walker, 1 / 60, i / 60);
}
assert(bones[1].position.x - bones[2].position.x > 0.27);
const skeleton = new Skeleton(
  bones,
  bones.map(() => new Matrix4()),
);
root.add(...bones);
walker.input.y = 1;
for (const walking of [true, false]) {
  if (walking) for (let i = 0; i < 120; i++) walker.step(1 / 60);
  const start = performance.now();
  for (let i = 0; i < 5000; i++) {
    if (walking) {
      walker.step(1 / 60);
      Figure.prototype.updateWalk.call(f, walker, 1 / 60, i / 60);
    } else Figure.prototype.update.call(f, r, origin, q, 1 / 60, i / 60);
    root.updateMatrixWorld();
    skeleton.update();
  }
  console.log({ walking, poseAndSkeletonMs: (performance.now() - start) / 5000 });
}

// Check both braking directions and the low running edge against a planar
// piste. The rendered groove can depart from this reference on uneven snow.
let shallow = Infinity,
  deep = 0;
r.grounded = true;
r.load = 1;
r.crash = r.charge = r.spinRate = 0;
r.vel.set(0, 0, -13);
for (const slip of [-1.18, 0, 1.18])
  for (const edge of [-1, -0.5, 0, 0.5, 1]) {
    r.edge = edge;
    r.skid = Math.abs(slip) / 1.18;
    r.slip = slip;
    // Supply the cross-board deceleration during braking. A sideslip at
    // constant velocity has no net force to support a banking rider.
    r.vel.set(0, 0, -13);
    for (let j = 0; j < 100; j++) {
      r.vel.x += (Math.sign(slip) * 5) / 60;
      Figure.prototype.update.call(f, r, origin, q, 1 / 60, j / 60);
    }
    bones[0].updateMatrix();
    const contact = Math.min(
      ...[-1, 1].map(s => new Vector3(s * (0.126 + 0.021 * (0.56 / 0.59) ** 2), 0.012, 0.56).applyMatrix4(bones[0].matrix).y),
    );
    assert(contact < -0.01 && contact > -0.03);
    if (slip) assert(Math.sign(bones[13].position.x) === Math.sign(slip) && f.crouch > 0.72);
    shallow = Math.min(shallow, -contact);
    deep = Math.max(deep, -contact);
  }
console.log({ pisteRailDepthMM: [shallow * 1000, deep * 1000] });

// A held input should still show load adjustments in the large joints.
// Exclude cloth and fingers so small decorative movements cannot pass this test.
const flat = {
  normal: (x, z, n) => n.set(0, 1, 0),
  height: () => 0,
  sample: () => ({ y: 0, gx: 0, gz: 0 }),
  surface: (x, z, k) => +!k,
};
for (const run of ['heel', 'toe', 'stop', 'jump']) {
  const actor = new Rider(flat);
  actor.place(0, 0, 0, run === 'stop' ? 8 : 12);
  const window = [];
  let peak = 0,
    compression = 0,
    minimum = Infinity;
  for (let frame = -55; frame < 120; frame++) {
    const t = frame / 60;
    actor.input.steer = run === 'heel' ? -0.8 : run === 'toe' ? 0.82 : 0;
    actor.input.jump = run === 'jump' && t >= -0.17 && t < 0.4;
    actor.input.brake = +(run === 'stop' && t > 0.1);
    actor.step(1 / 120);
    actor.step(1 / 120);
    Figure.prototype.update.call(
      f,
      actor,
      actor.pos,
      q.setFromAxisAngle(new Vector3(0, 1, 0), -actor.heading - actor.slip),
      1 / 60,
      t,
    );
    if (frame < 0) continue;
    if (run === 'heel' && frame < 15)
      for (const i of [4, 6]) {
        const angle =
          (new Vector3(0, 1, 0)
            .applyQuaternion(bones[i].quaternion)
            .angleTo(new Vector3(0, 1, 0).applyQuaternion(bones[i - 1].quaternion)) *
            180) /
          Math.PI;
        assert(angle >= 50 && angle <= 80, 'heel knee ' + angle);
      }
    if (run === 'stop') peak = Math.max(peak, bones[0].quaternion.angleTo(new Quaternion()));
    if (run === 'jump' && f.impact > 0.38) compression += 1 / 60;
    window.push([11, 12, 13].map(i => bones[i].position.clone()));
    if (window.length === 13) {
      const first = window.shift();
      const travel = Math.max(...window.flatMap(points => points.map((p, i) => p.distanceTo(first[i]))));
      minimum = Math.min(minimum, travel);
    }
  }
  assert(minimum > 0.003);
  if (run === 'stop') assert(peak > 0.75);
  if (run === 'jump') assert(compression >= 0.2 && compression <= 0.4 && f.impact <= 0);
  console.log(run, { minimumExcursionMM: minimum * 1000, peakStopDeg: (peak * 180) / Math.PI, compression });
}

// Sample first contact, quarter stride and the effort of extracting each boot.
for (const piste of [true, false]) {
  const walker = new Walker({ ...flat, surface: (x, z, k) => +(piste && !k) });
  walker.place(0, 0, Math.PI / 2);
  walker.input.y = 1;
  const strike = [],
    mid = [],
    peaks = [];
  let previous = walker.side,
    peak = 0;
  const up = i => new Vector3(0, 1, 0).applyQuaternion(bones[i].quaternion);
  const angle = (a, b) => (up(a).angleTo(up(b)) * 180) / Math.PI;
  for (let j = 0; j < 1440; j++) {
    walker.step(1 / 120);
    Figure.prototype.updateWalk.call(f, walker, 1 / 120, j / 120);
    const shin = walker.side === 1 ? 5 : 3;
    if (walker.side !== previous) {
      if (j >= 240) {
        strike.push(angle(shin, shin + 1));
        peaks.push(peak);
      }
      previous = walker.side;
      peak = 0;
    }
    if (j >= 240 && Math.abs(walker.phase - 0.5) < 0.009) mid.push(angle(shin, shin + 1));
    peak = Math.max(peak, angle(shin === 5 ? 4 : 6, 14));
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  if (piste) {
    console.log({ strikeKnee: mean(strike), midKnee: mean(mid) });
    assert(mean(strike) <= 10 && mean(mid) >= 6 && mean(mid) <= 16);
  } else {
    console.log({ powderPeakHip: mean(peaks) });
    assert(mean(peaks) >= 35 && mean(peaks) <= 50);
  }
}
