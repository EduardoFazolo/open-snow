// Hands that work with snow (src/handsnow/hands.js): laid over the walk, so it begins and ends in the middle of a stance.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';

const { smoothstep: smooth, lerp } = MathUtils;
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), v = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3(), q = new Quaternion(), t = new Quaternion(), m = new Matrix4();

/** o: the wish of the walk, places counted from w.pos. facing: which way he stands. */
export function reach(o, w, facing) {
  const h = w.hands, low = h.low.v, arms = smooth(h.arms.v, 0, 1), B = h.board;
  if (arms < 0.001 && low < 0.001 && !B) return;
  const bow = h.bow ? smooth(h.bow.v, 0, 1) : 0;
  if (bow > 0.001) {
    // Bent over a ball he rolls, while his feet walk on: folded low over a small one, against a big one with straight arms.
    const big = h.roll.tall;
    v.set(lerp(-0.2, -0.22, big), lerp(0.46, 0.76, big) - w.sink * 0.8, 0).applyQuaternion(facing);
    o.hips.lerp(v.setZ(v.z).add(x.set(0, (o.hips.y - 0.9) * 0.3, 0)), bow);
    o.pelvis.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, lerp(-0.75, -0.4, big))), bow);
    o.chest.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, lerp(-1.15, -0.85, big))), bow);
  }
  if (low > 0.001) {
    // Down on his heels: hips back and low, chest over the knees, so that both hands reach the snow.
    v.set(-0.1, 0.42 - 0.75 * w.sink, 0).applyQuaternion(facing);
    o.hips.lerp(v, low);
    o.pelvis.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, -0.62)), low);
    o.chest.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, -1.28)), low);
    for (let i = 0; i < 2; i++) {
      o.bend[i] = lerp(o.bend[i], 1.95, low);
      o.knee[i].lerp(v.set(1, 0, (i * 2 - 1) * 0.55).applyQuaternion(facing), low);
    }
  }
  const knees = smooth(h.knees?.v ?? 0, 0, 1);
  if (knees > 0.001) {
    // On his knees, sitting on his heels; further over the further away he works, upright before something tall.
    const lean = h.lean.v, tall = h.tall.v;
    v.set(lerp(-0.2 + 0.24 * lean, -0.02, tall), 0.33 + 0.07 * lean + 0.12 * tall, 0).applyQuaternion(facing);
    o.hips.lerp(v, knees);
    o.pelvis.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, lerp(-0.42 - 0.3 * lean, -0.12, tall))), knees);
    o.chest.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, lerp(-0.92 - 0.38 * lean, -0.4 - 0.3 * lean, tall))), knees);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1;
      o.bend[i] = lerp(o.bend[i], 2.1 - 0.5 * tall, knees);
      o.knee[i].lerp(v.set(0.8, -0.6, s * 0.28).applyQuaternion(facing), knees);
      v.set(-0.36, 0.05, s * 0.13).applyQuaternion(facing).add(w.pos);
      o.foot[i].p.lerp(v, knees);
      o.foot[i].q.slerp(q.copy(facing).multiply(t.setFromAxisAngle(Z, -1.15)), knees);
    }
  }
  if (arms > 0.001)
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1, p = h.palms[i];
      // the glove: fingers along -y, its back towards +z on the right and -z on the left
      y.copy(p.way).negate();
      z.copy(p.out).multiplyScalar(-s);
      z.addScaledVector(y, -z.dot(y)).normalize();
      x.crossVectors(y, z);
      q.copy(facing).multiply(t.copy(ownToBody(m.makeBasis(x, y, z))));
      // the wrist lies behind the middle of the palm, and the glove has its thickness
      v.copy(p.p).addScaledVector(p.way, -0.085).applyQuaternion(facing);
      o.wrist[i].lerp(v, arms);
      o.hold[i].p.copy(v); // exactly there, and turned exactly so
      o.hold[i].q.copy(q);
      o.hold[i].firm = arms;
      o.elbow[i].lerp(v.set(-0.55, -0.6, s * 0.75).applyQuaternion(facing), arms);
      o.curl[i] = lerp(o.curl[i], p.curl, arms);
    }
  if (B) {
    const k = B.on.v;
    o.board.p.lerp(v.copy(B.p).sub(w.pos), k);
    o.board.q.slerp(B.q, k);
  }
}
const own = new Quaternion();
/** Own places count forward, up, right: the same axes as a body that stands and looks along +X. */
const ownToBody = m => own.setFromRotationMatrix(m);
