// What hangs on the body: simulated cloth (cloth.js), the snow on it (caked.js) and the fingers of the gloves.
import { Vector3, Quaternion, MathUtils } from 'three';
import { HAND, PELVIS, CHEST, BELLY } from './skeleton.js';
import { Cloth } from './cloth.js';
import { Caked } from './caked.js';

const X = new Vector3(1, 0, 0), v = new Vector3(), t = new Quaternion();
const turn = (axis, a) => t.setFromAxisAngle(axis, a);
const HEM = 16, HOOD = 17, FINGER = 18;

export class Dress {
  cloth = new Cloth();
  snow = new Caked(this.cloth);
  powder = {}; // how the ride throws snow at him: see Caked.update
  /** b: bones, wind 0..1, curl: how closed each hand is, grip: holding the board, root: where all this is in the world, ground: the snow below or null */
  update(b, dt, time, wind, curl, grip, root, ground) {
    if (this.fresh !== false) this.cloth.fresh = true;
    const chest = b[CHEST], pelvis = b[PELVIS], belly = b[BELLY];
    this.fresh = false;
    // Where the jacket would hang by itself: with the hips, a little with the belly above them.
    b[HEM].quaternion.copy(pelvis.quaternion).slerp(belly.quaternion, 0.22);
    b[HEM].position.copy(pelvis.position);
    b[HOOD].quaternion.copy(chest.quaternion);
    b[HOOD].position.copy(chest.position);
    for (let i = 0; i < 2; i++) {
      const k = 2 * i - 1, hand = b[HAND + i];
      for (let f = 0; f < 4; f++) {
        const bend = grip[i] * (0.28 - 0.09 * f) - 0.14 + 0.05 * f + curl[i] * (0.24 + 0.07 * f) + 0.04 * Math.sin(time * (1.1 + f * 0.19) + k * 1.4 + f), o = b[FINGER + i * 4 + f];
        o.quaternion.copy(hand.quaternion).multiply(turn(X, k * bend));
        o.position.set(0, -0.095, -k * 0.003).applyQuaternion(hand.quaternion).add(hand.position).sub(v.set(0, -0.095, -k * 0.003).applyQuaternion(o.quaternion));
      }
    }
    this.cloth.update(b, root.position, root.quaternion, dt, ground);
    this.snow.update(b, root, dt, ground, this.powder);
  }
}
export const clampWind = v => MathUtils.clamp(v, 0, 1);
