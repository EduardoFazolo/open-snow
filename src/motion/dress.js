// What hangs on the body: simulated cloth (cloth.js), the snow on it (caked.js) and the fingers of the gloves.
import { Vector3, Quaternion, MathUtils } from 'three';
import { HAND, PELVIS, CHEST, BELLY, TIP } from './skeleton.js';
import { Cloth } from './cloth.js';
import { Caked } from './caked.js';

const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), v = new Vector3(), t = new Quaternion();
const turn = (axis, a) => t.setFromAxisAngle(axis, a);
const HEM = 16, HOOD = 17, FINGER = 18;

/** How far the thick glove has closed, radians, over what a movement asks for: 0 lies flat on the snow, 0.16 hangs by itself, 1 is a fist. */
const CLOSED = [[-0.15, 0.02], [0, 0.16], [0.16, 0.6], [0.4, 0.84], [0.75, 1.1], [1.1, 1.3]];
const SIDEWAYS = [-0.075, -0.03, 0.03, 0.085]; // the fingers lie against each other
const KNUCKLE = -0.095, JOINT = -0.13;
/** The two bends of finger f (0 beside the thumb, 3 the small one): at the knuckle and in the middle. */
export function finger(curl, grip, f, out = []) {
  let i = 1;
  while (i < CLOSED.length - 1 && curl > CLOSED[i][0]) i++;
  const [x0, y0] = CLOSED[i - 1], [x1, y1] = CLOSED[i], bend = y0 + (y1 - y0) * MathUtils.clamp((curl - x0) / (x1 - x0), 0, 1);
  out[0] = bend * (1 + 0.07 * f) + 0.1 * grip;
  out[1] = bend * (0.8 + 0.05 * f) + 0.25 * grip;
  return out;
}
const bends = [0, 0], hinge = new Vector3();
export class Dress {
  cloth = new Cloth();
  snow = new Caked(this.cloth);
  every = 1; // in every so manieth picture the cloth is worked out: in between it lies on him as it did
  rests = 0;
  owed = 0; // seconds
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
        const o = b[FINGER + i * 4 + f], tip = b[TIP + i * 4 + f], alive = 0.025 * Math.sin(time * (1.1 + f * 0.19) + k * 1.4 + f);
        finger(curl[i], grip[i], f, bends);
        o.quaternion.copy(hand.quaternion).multiply(turn(X, k * (bends[0] + alive))).multiply(turn(Z, SIDEWAYS[f]));
        o.position.set(0, KNUCKLE, -k * 0.003).applyQuaternion(hand.quaternion).add(hand.position).sub(v.set(0, KNUCKLE, -k * 0.003).applyQuaternion(o.quaternion));
        if (!tip) continue;
        hinge.set(0, JOINT, -k * 0.003);
        tip.quaternion.copy(o.quaternion).multiply(turn(X, k * bends[1]));
        tip.position.copy(hinge).applyQuaternion(o.quaternion).add(o.position).sub(v.copy(hinge).applyQuaternion(tip.quaternion));
      }
    }
    this.owed += dt;
    if (++this.rests < this.every && dt > 0 && !this.cloth.fresh) return;
    dt = this.owed;
    this.owed = this.rests = 0;
    this.cloth.update(b, root.position, root.quaternion, dt, ground);
    this.snow.update(b, root, dt, ground, this.powder);
  }
}
