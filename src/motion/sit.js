// Sitting on a chairlift: leaning back, board hanging from the boots, looking around at the valley.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { AT, STANCE } from './skeleton.js';
import { chestAt } from './carrier.js';
import { look } from './ride.js';
import { ALONG } from './bindings.js';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), chest = new Vector3(), gaze = new Vector3(), half = new Quaternion(), relq = new Quaternion(), t = new Quaternion(), ONE = new Quaternion(), { sin, cos } = Math;
const v = new Vector3(), f = new Vector3(), over = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3(), m = new Matrix4(), { smoothstep, lerp } = MathUtils;
/** One hand on the safety bar, or on any other tube { left or right, axis, hold }: it comes from the shoulder, the palm lies over the tube, the fingers go round it, the thumbs are inside. */
export function grip(w, i, bar, chest) {
  const at = i ? bar.right : bar.left, h = w.hold[i];
  v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chest);
  f.subVectors(at, v);
  f.addScaledVector(bar.axis, -f.dot(bar.axis)).normalize(); // the way the hand reaches
  over.crossVectors(bar.axis, f).normalize(); // the side of the tube the palm lies on
  z.copy(over).multiplyScalar(i ? 1 : -1);
  y.copy(f).negate();
  h.q.setFromRotationMatrix(m.makeBasis(x.crossVectors(y, z), y, z));
  h.p.copy(at).addScaledVector(f, -0.085).addScaledVector(over, 0.045);
  h.firm = bar.hold;
  w.wrist[i].lerp(h.p, bar.hold);
  w.elbow[i].lerp(v.set(-0.35, -0.8, (2 * i - 1) * 0.55), bar.hold);
  w.curl[i] = lerp(w.curl[i], 1.1, bar.hold);
}
/** He takes the bar only to move it, and lets go at chest height: it swings on by itself, and no hand comes near his face. speed: how fast `up` changes, per second. */
export const holds = (up, speed) => smoothstep(Math.abs(speed), 0.02, 0.12) * (1 - smoothstep(up, 0.36, 0.46));
const turn = (axis, a) => t.setFromAxisAngle(axis, a), BACK = ALONG.clone().conjugate();
/** The frame looks along the ride (+X). The seat is 0.66 above it. bar, in the frame: { left, right: middle of each glove on the tube, axis: along it,
 *  from his left to his right, up: 0 in the lap, 1 folded away overhead, hold: 0..1, how much he has his hands on it,
 *  land: 0..1, legs held out in front and the board lifted for the ramp, hands on the seat beside him,
 *  rise: 0..1, he leans forward off the seat and draws the board in under him to stand up }. skis: one hangs from each boot, both ahead. */
export function sit(w, time, seat, bar, skis = false) {
  const sway = 0.03 * sin(time * 0.9) + 0.015 * sin(time * 1.7 + 1), breath = 0.012 * sin(time * 1.7), kick = 0.05 * sin(time * 1.13) + 0.04 * sin(time * 0.61 + 2);
  w.hips.set(-0.02, 0.8, 0);
  w.pelvis.setFromAxisAngle(Z, 0.2);
  w.chest.setFromAxisAngle(Y, 0.1 * sin(time * 0.31)).multiply(turn(Z, 0.05 + breath)).multiply(turn(X, sway * 0.4));
  const yaw = 0.7 * sin(time * 0.23) * sin(time * 0.11 + 1), down = -0.12 + 0.1 * sin(time * 0.17);
  look(w.head, gaze.set(cos(yaw) * cos(down), sin(down), -sin(yaw) * cos(down)), Y);
  w.board.p.set(0.5 + kick, 0.17 + 0.02 * sin(time * 1.3), 0.02);
  w.board.q.setFromAxisAngle(Y, (skis ? 0 : -0.22) + sway).multiply(turn(Z, 0.2 + kick)).multiply(turn(X, 0.08 + sway));
  // Before the ramp: board an arm's length under his eyes, 0.7 m ahead, nose turned well to his left (film 0009, 345 and 346 s).
  const land = smoothstep(bar?.land ?? 0, 0, 1);
  if (land > 0) {
    w.board.p.lerp(v.set(0.72, 0.78, 0.07), land);
    w.board.q.slerp(half.setFromAxisAngle(Y, skis ? 0 : -0.52).multiply(turn(Z, skis ? 0.22 : 0.3)), land);
  }
  const rise = smoothstep(bar?.rise ?? 0, 0, 1);
  if (rise > 0) {
    // His eyes stay where they are, so leaning forward puts the hips behind them (347 s).
    w.hips.x -= 0.28 * rise;
    w.pelvis.slerp(turn(Z, -0.2), rise);
    w.chest.slerp(turn(Z, -0.55), rise);
    w.board.p.lerp(v.set(0.2, 0.77, skis ? 0 : -0.17), rise);
    w.board.q.slerp(half.setFromAxisAngle(Y, skis ? 0 : -0.6).multiply(turn(Z, skis ? 0.12 : 0.3)), rise);
  }
  relq.copy(w.pelvis).conjugate().multiply(w.chest);
  chestAt(w.hips, w.pelvis, half.slerpQuaternions(ONE, relq, 0.5), w.chest, chest);
  for (let i = 0; i < 2; i++) {
    const k = 2 * i - 1;
    w.foot[i].free = false;
    if (skis) w.foot[i].p.set(0.03 * k * sin(time * 0.83), 0, k * 0.125), w.foot[i].q.setFromAxisAngle(Y, -0.05 * k).multiply(turn(Z, 0.04 * k * sin(time * 0.83)));
    else w.foot[i].p.copy(AT.binding[i]), w.foot[i].q.setFromAxisAngle(Y, STANCE[i]);
    w.knee[i].set(1, 0.5, k * (skis ? 0.06 : 0.12));
    // Gloves rest on the thighs.
    w.wrist[i].set(0.3, 0.99 + 0.006 * sin(time * 1.7), k * 0.17);
    w.elbow[i].set(-0.7, -0.5, k * 0.55);
    w.hand[i].setFromAxisAngle(Y, k * -1.1).multiply(turn(Z, 0.25));
    w.curl[i] = 0.35 + 0.06 * sin(time * 0.7 + i);
    w.hold[i].firm = 0;
    // Having let go, the hands come down outside, past the shoulders, not through his view.
    if (bar?.after > 0.01) {
      const out = bar.after * (1 - bar.hold);
      w.wrist[i].add(v.set(-0.3 * out, 0.12 * out, k * 0.36 * out));
      w.elbow[i].lerp(v.set(-0.5, -0.4, k * 0.9), out);
    }
    if (land > 0) {
      w.wrist[i].lerp(v.set(-0.06, 0.8, k * 0.34), land);
      w.elbow[i].lerp(v.set(-0.8, 0.1, k * 0.5), land);
    }
    if (bar?.hold > 0) grip(w, i, bar, chest);
  }
  if (skis) { // written as a pair is: it lies across the way his toes point
    w.board.q.multiply(ALONG);
    for (const F of w.foot) F.p.applyQuaternion(BACK), F.q.premultiply(BACK);
  }
  w.exact = 0;
  w.ease = 0.6;
  return w;
}
