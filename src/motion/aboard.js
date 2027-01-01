// In a cabin: standing behind the front window with a hand on the pole, or sitting on the bench. The board stands on its tail beside him, his right hand on its edge.
// The frame stands on the floor and looks along the ride (+X), +Z is his right.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { chestAt } from './carrier.js';
import { grip } from './sit.js';
import { look } from './ride.js';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), { sin, cos } = Math, { lerp } = MathUtils;
const t = new Quaternion(), v = new Vector3(), gaze = new Vector3(), chest = new Vector3(), half = new Quaternion(), rel = new Quaternion(), ONE = new Quaternion(), bar = { left: new Vector3(), right: new Vector3(), axis: new Vector3(), hold: 1 }, turn = (axis, a) => t.setFromAxisAngle(axis, a);
const UPRIGHT = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)));
/** stand: on his feet, else on a bench 0.45 high. p, q: where the frame is in the world, for the boots. skis: they stand beside him, not a board. */
export function aboard(w, time, stand, p, q, skis = false) {
  // the cabin rocks a little on its rope and he goes with it, his weight now on one leg, now on the other
  const rock = 0.016 * sin(time * 0.83) + 0.009 * sin(time * 1.61 + 1), lean = 0.045 * sin(time * 0.17 + 0.6) + 0.02 * sin(time * 0.41), breath = 0.012 * sin(time * 1.7);
  const yaw = 0.62 * sin(time * 0.19) * sin(time * 0.097 + 1) - 0.12, down = -0.1 + 0.09 * sin(time * 0.15);
  w.hips.set(stand ? -0.03 : 0.03, stand ? 0.925 - 0.25 * lean * lean : 0.6, stand ? lean : 0);
  w.pelvis.setFromAxisAngle(Y, 0.12 * sin(time * 0.13)).multiply(turn(Z, stand ? -0.03 : 0.16)).multiply(turn(X, stand ? 1.1 * lean : 0));
  w.chest.setFromAxisAngle(Y, 0.1 * sin(time * 0.31) + 0.25 * yaw).multiply(turn(Z, (stand ? -0.07 : 0.02) + breath)).multiply(turn(X, rock - 0.5 * lean));
  look(w.head, gaze.set(cos(yaw) * cos(down), sin(down), -sin(yaw) * cos(down)), Y);
  const side = stand ? 0.42 : 0.46, far = stand ? 0.2 : 0.34;
  w.board.p.set(far + 0.03, skis ? 0.83 : 0.79, side);
  w.board.q.setFromAxisAngle(Z, 0.05 + 0.4 * rock).multiply(turn(X, -0.05 + 0.3 * rock)).multiply(turn(Y, stand ? 0.35 : 0.1)).multiply(UPRIGHT);
  for (let i = 0; i < 2; i++) {
    const k = 2 * i - 1, F = w.foot[i];
    F.free = true;
    F.p.set(stand ? 0.0 + 0.05 * k : 0.47 + 0.04 * k, 0, stand ? 0.15 * k : 0.13 * k).applyQuaternion(q).add(p);
    F.q.copy(q).multiply(turn(Y, k * -0.2));
    w.knee[i].set(1, stand ? 0 : 0.4, k * 0.14);
    w.bend[i] = 0.1;
    w.hold[i].firm = 0;
    w.elbow[i].set(-0.6, -0.6, k * 0.5);
    w.hand[i].setFromAxisAngle(Y, k * -1.0).multiply(turn(Z, 0.2));
  }
  rel.copy(w.pelvis).conjugate().multiply(w.chest);
  chestAt(w.hips, w.pelvis, half.slerpQuaternions(ONE, rel, 0.5), w.chest, chest);
  // left: round the pole beside him, or on his knee
  if (stand) {
    bar.left.set(0.32, 1.24, -0.38);
    bar.axis.copy(Y);
    grip(w, 0, bar, chest);
  } else w.wrist[0].set(0.36, 0.7 + 0.006 * sin(time * 1.7), -0.15);
  if (!stand) w.curl[0] = 0.4;
  // right: round the board's edge, over the upper binding or between the two
  v.set(skis ? -0.06 : -0.15, 0.01, stand ? -0.42 : skis ? -0.3 : -0.03).applyQuaternion(w.board.q).add(w.board.p);
  bar.right.copy(v);
  bar.axis.set(0, 0, 1).applyQuaternion(w.board.q);
  grip(w, 1, bar, chest);
  w.exact = 0;
  w.ease = 0.7;
  return w;
}
