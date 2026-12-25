// Quiet places for the body that are not riding: sitting in the snow strapped in, closing the bindings, kneeling, lying, standing loosely.
// Used by the replays of real films, where the head is measured and the body fills in the rest. The frame is the board's place on the snow.
import { Vector3, Quaternion, MathUtils } from 'three';
import { AT, STANCE, SIZE } from './skeleton.js';
import { chestAt, clamp } from './carrier.js';
import { look } from './ride.js';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), { sin, cos, abs, sqrt, max } = Math, { lerp } = MathUtils;
const v = new Vector3(), u = new Vector3(), gaze = new Vector3(), chest = new Vector3(), half = new Quaternion(), relq = new Quaternion(), ONE = new Quaternion(), t = new Quaternion();
const turn = (axis, a) => t.setFromAxisAngle(axis, a);
// hips, bend of the trunk, roll of the board, height of the board, hands (forward, up, out from the middle), hands on the snow
const STATES = {
  still: { hips: [-0.03, 0.93], bend: 0.08, wide: -0.6, board: 0, up: 0, hang: [0.02, -0.53, 0.05] },
  // At an easy pace, as the films show him: nearly upright, soft knees, both arms hanging beside the coat.
  ride: { hips: [-0.05, 0.9], bend: 0.13, wide: -0.6, board: 0, up: 0, hang: [0.04, -0.52, 0.055] },
  sit: { hips: [-0.52, 0.13], bend: 0.12, lean: [-0.45, 1.0], board: 0.35, up: 0.045, hands: [-0.12, 0.42, 0.26] },
  strap: { hips: [-0.52, 0.13], bend: 1.2, wide: 0.8, ahead: 0.34, board: 0.25, up: 0.04, hands: [-0.02, 0.22, 0.24], work: true },
  // Down in the snow, as the films show it: folded forward over straight arms, the head in front of the hands, hips and legs behind.
  kneel: { hips: [0.46, 0.46], bend: 1.2, lean: [0.35, 1.6], face: 0.12, board: -1.15, up: 0.115, hands: [0.86, 0.06, 0.25], snow: true },
  rise: { hips: [0.44, 0.47], bend: 1.1, lean: [0.35, 1.55], face: 0.12, board: -1.1, up: 0.115, hands: [0.86, 0.06, 0.26], snow: true },
  lie: { hips: [0.68, 0.17], bend: 1.1, lean: [0.35, 1.6], face: 0.12, board: -1.35, up: 0.115, hands: [1.02, 0.06, 0.27], snow: true },
};
STATES.fall = STATES.kneel;

/** Fill the wish for a quiet state. head: { p, q } in the frame, or null. */
export function stance(w, state, time, head) {
  const s = STATES[state] ?? STATES.still, breath = 0.012 * sin(time * 1.7), sway = 0.012 * sin(time * 0.71) + 0.008 * sin(time * 1.33);
  const trunk = bend => {
    w.hips.set(s.hips[0] - (s.ahead ?? 0), s.hips[1] + breath * 0.5, sway);
    w.pelvis.setFromAxisAngle(Y, 0.12).multiply(turn(Z, -0.45 * bend));
    w.chest.setFromAxisAngle(Y, 0.18).multiply(turn(Z, -bend + breath)).multiply(turn(X, sway));
    if (round) (w.hips.applyAxisAngle(Y, round), w.pelvis.premultiply(turn(Y, round)), w.chest.premultiply(turn(Y, round)));
  };
  let round = 0;
  trunk(s.bend);
  look(w.head, gaze.set(1, -0.25, -0.5).normalize(), Y);
  // Bent over the bindings the head is out in front of the board.
  w.board.p.set(-(s.ahead ?? 0), s.up, 0);
  w.board.q.setFromAxisAngle(Z, s.board);
  const free = (w.free ??= { x: 0, z: 0, turn: 0, t: -9 });
  // A plain sit that already has the head at about its height stays as it is.
  if (head) w.head.copy(head.q);
  if (head && s.lean && (s !== STATES.sit || abs(head.p.y - skullAt(w).y) > 0.13)) {
    // Down in the snow only the head is known. He leans until it is as high as it was, and the board lies where that body has it.
    // A neck turns 50 degrees. When he looks further round, the body lies round too.
    const step = time - free.t, k = step < 0 || step > 0.3 ? 1 : 1 - Math.exp(-7 * step);
    v.set(1, 0, 0).applyQuaternion(head.q);
    v.addScaledVector(u.set(0, 1, 0).applyQuaternion(head.q), -v.y);
    const yaw = Math.atan2(-v.z, v.x), far = s === STATES.sit ? 0 : yaw - clamp(yaw, -(s.face ?? 0.75), s.face ?? 0.95); // a board he sits behind stays where it lies
    free.turn += Math.atan2(sin(far - free.turn), cos(far - free.turn)) * k;
    round = free.turn;
    w.board.p.applyAxisAngle(Y, round);
    w.board.q.premultiply(turn(Y, round));
    let best = 9, bend = s.bend;
    for (let wide = 0.1, from = s.lean[0], to = s.lean[1]; wide > 0.002; wide /= 5, from = max(s.lean[0], bend - 5 * wide), to = Math.min(s.lean[1], bend + 5 * wide))
      for (let b = from; b <= to + 1e-6; b += wide) {
        trunk(b);
        const miss = abs(head.p.y - skullAt(w).y) + 0.06 * abs(b - s.bend);
        if (miss < best) ((best = miss), (bend = b));
      }
    trunk(bend);
    const at = skullAt(w), x = clamp(head.p.x - at.x, -1.3, 1.3), z = clamp(head.p.z - at.z, -1.3, 1.3);
    free.x += (x - free.x) * k;
    free.z += (z - free.z) * k;
  } else {
    const step = time - free.t, k = step < 0 || step > 0.3 ? 1 : 1 - Math.exp(-5 * step);
    free.turn = 0;
    free.x -= free.x * k;
    free.z -= free.z * k;
  }
  free.t = time;
  const moved = head ? free : NONE;
  for (const p of [w.hips, w.board.p]) ((p.x += moved.x), (p.z += moved.z));
  if (head) reachHead(w, head);
  back(w);
  for (let i = 0; i < 2; i++) {
    const k = 2 * i - 1, own = 0.012 * sin(time * 1.1 + i * 2);
    w.foot[i].free = false;
    w.foot[i].p.copy(AT.binding[i]);
    w.foot[i].q.setFromAxisAngle(Y, STANCE[i]);
    w.knee[i].set(1, s.bend > 0.5 ? 0.2 : 0, k * (abs(STANCE[i]) + (s.wide ?? (s.hips[1] < 0.3 ? 0.35 : 0.08))));
    // With a measured head the legs may give a few percent, so that a taller person fits: the knee keeps the bend its length asks for.
    u.copy(AT.ankle).applyQuaternion(w.foot[i].q).add(AT.binding[i]).applyQuaternion(w.board.q).add(w.board.p).sub(v.copy(AT.hip[i]).applyQuaternion(w.pelvis).add(w.hips));
    const long = Math.min(u.length(), SIZE.leg * 0.997);
    w.bend[i] = Math.acos(clamp((long * long - SIZE.thigh ** 2 - SIZE.shin ** 2) / (2 * SIZE.thigh * SIZE.shin), -1, 1));
    // Riding, the arms hang from the shoulders, elbows a little bent, wherever the body goes. In the snow the hands have their places.
    if (s.hang) w.wrist[i].copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chest).add(v.set(s.hang[0] + own + 0.03 * k, s.hang[1] + own, k * s.hang[2] + sway));
    else {
      w.wrist[i].set(s.hands[0] + own, s.hands[1] + own, k * s.hands[2]).applyAxisAngle(Y, round);
      w.wrist[i].x += moved.x;
      w.wrist[i].z += moved.z;
      // Too far to reach: then the arm hangs in front of him, elbow bent.
      v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chest);
      // Bearing weight, a hand stands under its own shoulder.
      if (s.snow && head) w.wrist[i].set(v.x, s.hands[1], v.z).add(u.set(-0.03, 0, k * 0.05).applyAxisAngle(Y, round));
      const far = v.distanceTo(w.wrist[i]);
      if (far > 0.66 && !(s.snow && head)) w.wrist[i].lerp(v.add(u.set(0.24, -0.4, k * 0.02).applyAxisAngle(Y, round)), clamp((far - 0.66) / 0.14, 0, 1));
    }
    // Closing a binding: both hands at one boot, then at the other, small quick pulls.
    if (s.work) {
      const other = sin(time * 0.7) > 0 ? 1 : -1, pull = max(0, sin(time * 5.3 + i)) * 0.05;
      w.wrist[i].set(0.02 + 0.05 * i - s.ahead, 0.24 + pull, other * 0.27 + k * 0.07);
    }
    w.elbow[i].set(s.work ? -0.4 : -0.7, s.work ? -0.3 : -0.2, k * (s.work ? 0.95 : s.hang ? 0.25 : 0.7));
    if (round) (w.knee[i].applyAxisAngle(Y, round), w.elbow[i].applyAxisAngle(Y, round));
    w.hand[i].setFromAxisAngle(Y, k * -0.3).multiply(turn(Z, s.snow ? 1.0 : -0.1));
    w.curl[i] = s.work ? 0.75 : s.snow ? -0.1 : 0.25;
    w.hold[i].firm = s.snow && w.wrist[i].y < 0.12 ? 1 : 0;
    w.hold[i].p.copy(w.wrist[i]);
    w.hold[i].q.setFromAxisAngle(Y, round).multiply(turn(Z, 1.25));
  }
  w.exact = head ? 1 : 0;
  w.ease = 0.7;
  return w;
}
const NONE = { x: 0, z: 0 }, skull = new Vector3();
function skullAt(w) {
  back(w);
  return skull.copy(AT.neck).applyQuaternion(w.chest).add(chest).sub(u.copy(AT.skull).applyQuaternion(w.head));
}
function back(w) {
  relq.copy(w.pelvis).conjugate().multiply(w.chest);
  chestAt(w.hips, w.pelvis, half.slerpQuaternions(ONE, relq, 0.5), w.chest, chest);
}
/** Bring the head of a wish exactly to a measured place and turn: hips first, as far as the legs reach, then the lean of the trunk. */
export function reachHead(w, head) {
  w.head.copy(head.q);
  for (let k = 0; k < 6; k++) {
    back(w);
    v.copy(AT.neck).applyQuaternion(w.chest).add(chest).sub(u.copy(AT.skull).applyQuaternion(w.head)); // where the head is
    const gap = u.copy(head.p).sub(v);
    if (gap.lengthSq() < 1e-8) return;
    w.hips.add(gap);
    // legs: ankles are 0.29 to the side and 0.14 up
    const dx = w.hips.x + 0.05 - w.board.p.x, dy = w.hips.y - 0.14, dz = w.hips.z - w.board.p.z, side = 0.175, len = sqrt(dx * dx + dy * dy + dz * dz + side * side), far = SIZE.leg * 1.05;
    if (len > far) {
      const k = sqrt(max(0.1, far * far - side * side)) / sqrt(dx * dx + dy * dy + dz * dz);
      w.hips.set(w.board.p.x - 0.05 + dx * k, 0.14 + dy * k, w.board.p.z + dz * k);
    }
    w.hips.y = max(w.hips.y, 0.11);
    // what is left is lean
    back(w);
    v.copy(AT.neck).applyQuaternion(w.chest).add(chest).sub(u.copy(AT.skull).applyQuaternion(w.head));
    const from = v.clone().sub(w.hips).normalize(), to = u.copy(head.p).sub(w.hips).normalize();
    half.setFromUnitVectors(from, to);
    const angle = 2 * Math.acos(clamp(half.w, -1, 1));
    if (angle > 1e-5) {
      w.chest.premultiply(half);
      w.pelvis.premultiply(relq.identity().slerp(half, 0.45));
    }
  }
}
