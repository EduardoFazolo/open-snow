// Getting onto the board and off it: bending down, one binding after the other, and the board that is laid down or picked up and carried.
// Laid over whatever the body is doing, so it begins and ends in the middle of a stance.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { AT, STANCE } from './skeleton.js';
import { look } from './ride.js';

const { smoothstep: smooth, lerp } = MathUtils, { sin, max } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), ZERO = new Vector3();
const v = new Vector3(), u = new Vector3(), gaze = new Vector3(), q = new Quaternion(), t = new Quaternion(), head = new Quaternion();
const turn = (axis, a) => t.setFromAxisAngle(axis, a);
/** Seconds from upright to the first step, and from the board in the hand to riding. */
export const OUT = 1.45, IN = 2.15;

/** Under the right arm: nose forward and just low enough to stay out of his view, bindings away from the body, the hand under its lower edge. Walker looks along +X. */
export const CARRY = { p: new Vector3(0.03, 0.98, 0.315), q: new Quaternion().setFromAxisAngle(Z, -0.09).multiply(new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0)))) };
/** Where the hand holds a board: the middle of the lower edge. */
export const edge = (p, q, out, along = 0) => out.set(0.155, 0.02, along - 0.02).applyQuaternion(q).add(p);

/** s: { out, t }. board: where the board really is, in the frame. feet: place of a boot in the world, from a place in the frame. */
export function strap(w, s, time, board, world) {
  const off = s.out, at = s.t;
  const bent = off ? smooth(at, 0, 0.38) : smooth(at, 0.8, 1.15) * (1 - smooth(at, 1.75, IN)), boot = lerp(-1, 1, off ? smooth(at, 0.68, 0.88) : smooth(at, 1.35, 1.52));
  let hold = 0;
  if (!off) {
    // The board comes down in front of the boots, then one boot steps in after the other.
    if (!s.from) s.from = { p: board.p.clone(), q: board.q.clone(), far: board.p.length() < 2 };
    const down = s.from.far ? smooth(at, 0.05, 0.5) : 1;
    hold = 1 - smooth(at, 0.42, 0.55);
    w.board.p.lerpVectors(s.from.p, v.copy(w.board.p), down);
    w.board.q.copy(q.copy(s.from.q).slerp(w.board.q, down));
    for (let i = 0; i < 2; i++) {
      if (at > (i ? 0.78 : 0.55)) continue;
      const F = w.foot[i];
      F.free = true;
      v.copy(AT.binding[i]).setX(-0.27).multiplyScalar(1);
      v.z *= 0.6;
      world(v, F.p);
      F.q.copy(world.turn).multiply(turn(Y, STANCE[i]));
    }
    w.hips.x -= 0.24 * (1 - smooth(at, 0.5, 0.85));
  }
  const low = max(bent, off ? 0 : max(0.75 * hold, 0.5) * smooth(at, 0, 0.3) * (1 - smooth(at, 1.75, IN))); // he stays down until both straps are closed
  if (low < 0.001) return;
  v.copy(w.board.p).setY(0);
  w.hips.lerp(u.set(-0.21, 0.56, 0.05 * boot).add(off ? v : ZERO).setX((off ? v.x : 0) - (off ? 0.21 : lerp(0.21, 0.4, hold))), low);
  w.pelvis.slerp(q.setFromAxisAngle(Y, -0.1 * boot).multiply(turn(Z, -0.72)), low);
  w.chest.slerp(q.setFromAxisAngle(Y, -0.24 * boot * bent).multiply(turn(Z, -1.38)), low);
  look(head, gaze.set(0.55, -1, 0.35 * boot).normalize(), u.set(1, 0.45, 0).normalize());
  w.head.slerp(head, low);
  for (let i = 0; i < 2; i++) {
    const k = 2 * i - 1, pull = max(0, sin(time * 9 + i * 1.3)) * 0.035;
    // Both hands at one boot: lift the ladder, pull, next.
    v.copy(AT.binding[boot > 0 ? 1 : 0]).setZ(0.288 * boot).applyQuaternion(w.board.q).add(w.board.p);
    v.x += 0.055 + 0.02 * k;
    v.y += 0.235 + pull;
    v.z += k * 0.075;
    // Both hands lay the board down: the right one at its middle, the left one further to the nose.
    if (hold > 0) v.lerp(edge(w.board.p, w.board.q, u, i ? 0 : -0.4), hold);
    w.wrist[i].lerp(v, max(hold * smooth(at, 0, i ? 0.01 : 0.3), bent));
    w.elbow[i].lerp(u.set(-0.5, 0.1, k * 0.9), low);
    w.curl[i] = lerp(w.curl[i], 0.75, low);
    w.hold[i].firm *= 1 - low;
    w.knee[i].lerp(u.set(1, 0, k * 0.45), bent);
  }
  w.ease *= 0.85;
}
