// What hangs on the body: hem, hood, loose trousers, gloves. Carried by the segments, moved by wind and by their own delay.
import { Vector3, Quaternion, MathUtils } from 'three';
import { SHIN, HAND, PELVIS, CHEST, BELLY } from './skeleton.js';
import { between } from './carrier.js';
import { spring } from '../body.js';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), v = new Vector3(), w = new Vector3(), q = new Quaternion(), t = new Quaternion();
const turn = (axis, a) => t.setFromAxisAngle(axis, a);
const HEM = 16, HOOD = 17, FINGER = 18, CUFF = 26;

export class Dress {
  late = new Quaternion(); // where the loose cloth still thinks the chest is
  slip = new Vector3();
  /** b: bones, wind 0..1, curl: how closed each hand is, grip: holding the board */
  update(b, dt, time, wind, curl, grip) {
    const chest = b[CHEST], pelvis = b[PELVIS], belly = b[BELLY];
    // Loose cloth is always a moment behind the body, and settles without ringing.
    if (dt > 0.2 || dt <= 0 || this.fresh !== false) this.late.copy(chest.quaternion);
    this.fresh = false;
    this.late.slerp(chest.quaternion, 1 - Math.exp(-13 * dt));
    between(chest.quaternion, this.late, this.slip).applyQuaternion(q.copy(chest.quaternion).conjugate()).clampLength(0, 0.3);
    const gust = spring(this, 'gust', wind * (1 + 0.25 * Math.sin(time * 5.7) + 0.12 * Math.sin(time * 9.1)), 9, dt);
    const flutter = gust * (0.02 * Math.sin(time * 19 + Math.sin(time * 3.1)) + 0.012 * Math.sin(time * 33)), s = this.slip;
    // The hem follows the hips, half a step late, pulled a little by the belly above it.
    b[HEM].quaternion.copy(pelvis.quaternion).slerp(belly.quaternion, 0.22).multiply(turn(Y, flutter + 0.35 * s.y)).multiply(turn(Z, 0.25 * s.z)).multiply(turn(X, 0.25 * s.x));
    b[HEM].position.copy(v.set(flutter * 0.2, flutter * 0.2, 0.01 * gust).applyQuaternion(pelvis.quaternion)).add(pelvis.position);
    b[HOOD].quaternion.copy(chest.quaternion).multiply(turn(Z, flutter + 0.35 * s.z)).multiply(turn(Y, 0.5 * s.y)).multiply(turn(X, 0.35 * s.x));
    b[HOOD].position.copy(v.set(flutter * 0.24, gust * 0.009 + flutter * 0.33, 0.018 * gust).applyQuaternion(chest.quaternion)).add(chest.position);
    // keep the hood on the collar while it turns
    v.set(-0.08, 0.46, 0);
    b[HOOD].position.add(w.copy(v).applyQuaternion(chest.quaternion)).sub(w.copy(v).applyQuaternion(b[HOOD].quaternion));
    for (let i = 0; i < 2; i++) {
      const k = 2 * i - 1, hand = b[HAND + i], shin = b[SHIN + 2 * i], cuff = b[CUFF + i];
      for (let f = 0; f < 4; f++) {
        const bend = grip[i] * (0.28 - 0.09 * f) - 0.14 + 0.05 * f + curl[i] * (0.24 + 0.07 * f) + 0.04 * Math.sin(time * (1.1 + f * 0.19) + k * 1.4 + f), o = b[FINGER + i * 4 + f];
        o.quaternion.copy(hand.quaternion).multiply(turn(X, k * bend));
        o.position.set(0, -0.095, -k * 0.003).applyQuaternion(hand.quaternion).add(hand.position).sub(v.set(0, -0.095, -k * 0.003).applyQuaternion(o.quaternion));
      }
      const wave = Math.sin(time * 31 + i * 2) + 0.46 * Math.sin(time * 49 + 3 * i);
      cuff.scale.copy(shin.scale);
      cuff.quaternion.copy(shin.quaternion);
      cuff.position.set(0.003 * wave * gust, 0.002 * wave * gust, gust * (0.005 + 0.003 * wave)).applyQuaternion(shin.quaternion).add(shin.position);
    }
  }
}
export const clampWind = v => MathUtils.clamp(v, 0, 1);
