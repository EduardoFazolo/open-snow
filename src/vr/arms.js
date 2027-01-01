// A tracked grip has a place of its own. Fit the two bones to it just as Carrier does, after
// its springs have moved the rest of the body, before the fingers, cloth, poles and shadow.
import { Vector3, Quaternion } from 'three';
import { basis, middle } from '../motion/carrier.js';
import { SIZE, AT, CHEST, ARM, FORE, HAND } from '../motion/skeleton.js';

const inverse = new Quaternion(), fromRoom = new Quaternion(), chest = new Quaternion(), Y = new Vector3(0, 1, 0),
  face = new Quaternion().setFromAxisAngle(Y, Math.PI / 2), shoulder = new Vector3(), wrist = new Vector3(),
  elbow = new Vector3(), pole = new Vector3(), front = new Vector3(), up = new Vector3(), v = new Vector3(),
  // In the glove X follows the thumb and -Y the fingers. In a grip they are +Y and -Z.
  glove = new Quaternion(0.5, 0.5, 0.5, 0.5);

/** A carve or a grab must not move the shoulders away from his real arms. Give the
 * ordinary carrier a wish for the back. Its legs still bend from the boots up. */
export function stand(wish, seat, vr, play, p, q) {
  inverse.copy(q).conjugate();
  fromRoom.multiplyQuaternions(inverse, seat.turn);
  chest.setFromAxisAngle(Y, -seat.way).premultiply(inverse);
  wish.head.multiplyQuaternions(fromRoom, vr.head.turn).multiply(face);
  if (play.ride || play.flying || play.walking || play.strapping) return;
  wish.hips.copy(play.cam.position).sub(p).applyQuaternion(inverse)
    .add(v.set(0, -0.68, 0.18).applyQuaternion(chest));
  // Keep the turn of the hips over the boots. The ski pose already leans through the
  // hip: doing that as well as leaning in the room puts a shoulder in front of his eyes.
  up.copy(Y).applyQuaternion(inverse);
  front.set(1, 0, 0).applyQuaternion(wish.pelvis);
  if (Math.abs(front.dot(up)) > 0.96) front.set(0, 0, -1).applyQuaternion(chest);
  basis(up, front, wish.pelvis);
  wish.chest.multiplyQuaternions(chest, face);
}

export function reach(f, seat, vr, p) {
  const { carrier: c, skiing } = f, { left, right } = vr.hands;
  for (let i = 0; i < 2; i++) {
    const h = i ? right : left;
    if (!h?.seen) {
      f.bones[ARM + 2 * i].scale.y = f.bones[FORE + 2 * i].scale.y = 1;
      continue;
    }
    const k = i ? 1 : -1, hand = c.body[HAND + i], fore = c.body[FORE + 2 * i], arm = c.body[ARM + 2 * i];
    hand.q.multiplyQuaternions(fromRoom, h.turn).multiply(glove);
    // At the middle of the palm (where the pole goes through the closed fist in motion/ski.js).
    wrist.copy(h.at).applyQuaternion(seat.turn).add(vr.seat.at).sub(p).applyQuaternion(inverse)
      .add(v.set(-0.004, 0.088, 0.024 * k).applyQuaternion(hand.q));
    // The jacket joins the shoulder in the shadow as well as in the goggles. For somebody
    // with a longer reach, lengthen the two segments together, exactly as for the legs.
    const torso = c.body[CHEST];
    shoulder.copy(AT.shoulder[i]).applyQuaternion(torso.q).add(torso.p);
    const length = shoulder.distanceTo(wrist), scale = Math.max(1, length / (SIZE.arm + SIZE.fore - 0.002));
    f.bones[ARM + 2 * i].scale.y = f.bones[FORE + 2 * i].scale.y = scale;
    pole.set(k * 0.44, -0.82, 0.56).applyQuaternion(chest);
    up.subVectors(shoulder, wrist).normalize();
    pole.addScaledVector(up, -pole.dot(up));
    if (pole.lengthSq() < 1e-5) pole.set(k, 0, 0).applyQuaternion(chest);
    middle(shoulder, wrist, pole, SIZE.arm * scale, SIZE.fore * scale, elbow);
    front.copy(pole).negate();
    basis(up.subVectors(shoulder, elbow), front, arm.q);
    arm.p.copy(elbow).addScaledVector(up.normalize(), -SIZE.fore * scale);
    basis(up.subVectors(elbow, wrist), front, fore.q);
    fore.p.copy(wrist);
    hand.p.copy(wrist);
    c.firm[i].value.x = 0;
    c.curl[i].value.x = skiing ? 0.94 : 0.16 + 0.8 * (h.down.grip || 0);
    f.wish.touch[i] = skiing ? 0 : 1;
    if (skiing) {
      const ask = f.ski.asks[i];
      ask.dir.set(-1, 0, 0).applyQuaternion(hand.q);
      ask.firm = 0;
      ask.still = 0.8;
    }
  }
}

export function relax(f) {
  for (let i = 0; i < 2; i++) f.bones[ARM + 2 * i].scale.y = f.bones[FORE + 2 * i].scale.y = 1;
}
