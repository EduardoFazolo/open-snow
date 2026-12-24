// Sample the posed chains in the same flat-ground runs as the contact sheets.
import assert from 'node:assert/strict';
import { Group, Bone, Quaternion, Vector3 } from 'three/webgpu';
import { Figure, boneCount } from '../../src/figure.js';
import { Rider } from '../../src/rider.js';
const ground = {
  normal: (x, z, n) => n.set(0, 1, 0),
  height: () => 0,
  sample: () => ({ y: 0, gx: 0, gz: 0 }),
  surface: (x, z, k) => +!k,
};
const b = Array.from({ length: boneCount }, () => new Bone());
const f = { root: new Group(), bones: b, crouch: 0.23, edge: 0, grab: 0, impact: 0, flying: false };
const up = i => new Vector3(0, 1, 0).applyQuaternion(b[i].quaternion);
const deg = x => Math.round((x * 180) / Math.PI);
const yaw = i => {
  const side = new Vector3(0, 0, 1).applyQuaternion(b[i].quaternion);
  return Math.atan2(side.x, side.z);
};
console.log(
  '| Run | s | a (m/s²) | atan(a/g) | Inclination | Deck | Ankle | Knee | Thigh | Hip | Spine | Shoulders | Elbow | Head |',
);
console.log('|' + '---|'.repeat(14));
for (const name of ['turn', 'stop', 'jump']) {
  const r = new Rider(ground),
    q = new Quaternion();
  r.place(0, 0, 0, name === 'stop' ? 8 : 12);
  let previousBank;
  const previous = new Vector3();
  const interval = name === 'turn' ? 14 : 10;
  for (let frame = -55; frame <= 11 * interval; frame++) {
    const t = frame / 60;
    if (name === 'turn') r.input.steer = t < 0.32 ? -0.8 : t < 1.65 ? 0.82 : -0.63;
    if (name === 'stop') r.input.brake = +(t >= 0.1);
    if (name === 'jump') r.input.jump = t >= -0.17 && t < 0.4;
    previous.copy(r.vel);
    r.step(1 / 120);
    r.step(1 / 120);
    Figure.prototype.update.call(f, r, r.pos, q.setFromAxisAngle(new Vector3(0, 1, 0), -r.heading - r.slip), 1 / 60, t);
    if (frame < 0) continue;
    const pair = fn => [0, 1].map(i => deg(fn(i))).join('/');
    const ankle = pair(i => {
      const a = up(3 + i * 2).applyQuaternion(b[1 + i].quaternion.clone().invert());
      return Math.atan2(a.x, a.y);
    });
    const thighs = pair(i => up(4 + i * 2).angleTo(new Vector3(0, 1, 0)));
    const knees = pair(i => up(3 + i * 2).angleTo(up(4 + i * 2)));
    const hip = pair(i => up(4 + i * 2).angleTo(up(14)));
    const arms = pair(i => up(7 + i * 2).angleTo(up(8 + i * 2)));
    // Approximate segment centres with midpoints between the posed joints.
    const lateral = r.vel
      .clone()
      .sub(previous)
      .multiplyScalar(60)
      .dot(new Vector3(1, 0, 0).applyQuaternion(q));
    const roll = up(0),
      pivot = new Vector3(0.126 * Math.max(-1, Math.min(1, 3 * Math.asin(roll.x))), 0.012, 0)
        .applyQuaternion(b[0].quaternion)
        .add(b[0].position);
    const com = b[13].position.clone().multiplyScalar(0.52).addScaledVector(b[15].position, 0.08).addScaledVector(up(14), 0.135);
    for (const i of [0, 1]) {
      const shin = 3 + i * 2;
      com
        .addScaledVector(b[shin].position, 0.075)
        .addScaledVector(up(shin), 0.42 * 0.075)
        .addScaledVector(b[13].position, 0.05)
        .addScaledVector(b[shin].position, 0.025)
        .addScaledVector(b[11 + i].position, 0.05);
    }
    com.sub(pivot);
    const inclination = Math.atan2(com.x, com.y);
    if (name === 'turn') {
      if (previousBank !== undefined) assert(Math.abs(inclination - previousBank) < 0.14, 'inclination jump at ' + t);
      previousBank = inclination;
      if (!(frame % interval)) assert(Math.abs(inclination - Math.atan(lateral / 9.81)) < 0.06, 'bank at ' + t);
    }
    if (frame % interval && !process.env.ALL_FRAMES) continue;
    console.log(
      '|',
      [
        name,
        t.toFixed(2),
        lateral.toFixed(2),
        r.grounded ? deg(Math.atan(lateral / 9.81)) : '—',
        r.grounded ? deg(inclination) : '—',
        deg(Math.asin(roll.x)),
        ankle,
        knees,
        thighs,
        hip,
        deg(yaw(14) - yaw(13)),
        deg(yaw(14)),
        arms,
        deg(yaw(15)),
      ].join(' | '),
      '|',
    );
  }
}
