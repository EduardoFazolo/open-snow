// Measure final posed right-side chains on level piste. +X is forward, +Z right.
import { Group, Bone, Vector3 } from 'three/webgpu';
import { Figure, boneCount } from '../../src/figure.js';
import { Walker } from '../../src/walker.js';
import { gait } from '../../src/body.js';
const b = Array.from({ length: boneCount }, () => new Bone());
const f = { root: new Group(), bones: b };
const w = new Walker({
  normal: (x, z, n) => n.set(0, 1, 0),
  height: () => 0,
  surface: (x, z, k) => +(!k && !process.argv.includes('--powder')),
});
w.place(0, 0, Math.PI / 2);
w.input.y = 1;
const axis = (i, x = 0, y = 1, z = 0) => new Vector3(x, y, z).applyQuaternion(b[i].quaternion);
const point = (i, y = 0) => axis(i, 0, y).add(b[i].position);
const deg = 180 / Math.PI;
const yaw = i => Math.atan2(axis(i, 0, 0, 1).x, axis(i, 0, 0, 1).z) * deg;
const pitch = i => Math.atan2(-axis(i).x, axis(i).y) * deg;
const bend = i => axis(i).angleTo(axis(i + 1)) * deg;
const frames = [];
for (let j = 0; j < 1440; j++) {
  w.step(1 / 120);
  Figure.prototype.updateWalk.call(f, w, 1 / 120, j / 120);
  if (j < 240) continue;
  const phase = (w.phase + (w.side < 0 ? 1 : 0)) / 2;
  const com = point(13).multiplyScalar(0.25).addScaledVector(point(14, 0.521), 0.25).addScaledVector(point(15), 0.08);
  for (let i = 0; i < 2; i++) {
    const shin = 3 + 2 * i,
      arm = 7 + 2 * i;
    const ankle = point(shin),
      knee = point(shin, 0.42 * b[shin].scale.y),
      hip = point(shin + 1, 0.86 * b[shin + 1].scale.y);
    com
      .addScaledVector(hip.lerp(knee, 0.43), 0.1)
      .addScaledVector(knee.lerp(ankle, 0.43), 0.047)
      .addScaledVector(ankle.addScaledVector(axis(i + 1, 1, 0), 0.06), 0.014)
      .addScaledVector(point(arm + 1, 0.438), 0.028)
      .addScaledVector(point(arm, 0.108), 0.021);
  }
  const toe = pitch(2);
  const pose = {
    tilt: -pitch(13),
    list: -Math.asin(axis(13, 0, 0, 1).y) * deg,
    rotation: yaw(13),
    spine: yaw(16),
    shoulder: yaw(14),
    hip: pitch(6) - pitch(13),
    knee: bend(5),
    ankle: toe - pitch(5),
    toe,
    arm: pitch(10),
    elbow: bend(9),
    scale: b[5].scale.y,
    vertical: com.y * 1000,
    lateral: com.z * 1000,
  };
  frames.push({ phase, pose, sink: w.sink });
}
const samples = Array.from({ length: 128 }, (_, j) =>
  Object.fromEntries(
    Object.keys(frames[0].pose)
      .filter(k => k !== 'scale')
      .map(k => [k, k === 'vertical' ? -21 * Math.cos((4 * Math.PI * j) / 128 - 0.32) : gait(k, j / 128)]),
  ),
);
console.log(JSON.stringify({ frames, samples }));
