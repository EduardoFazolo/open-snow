// One system moves the body. A movement (riding, a grab, a step, getting up) only says where it would like every part to be; the carrier
// takes each joint there from where it is, with the speed it has, and never asks more of it than muscles can give. Nothing is blended by
// hand and there are no transitions to author: a wish that jumps is just a body that has to hurry.
// Each joint follows its wish with a critically damped pull. The speed of the wish itself is fed forward, so a smooth wish is followed
// without lag; a jump is taken out of that speed and is left to the pull (the idea of inertialization, with a limit on the push).
import { Vector3, Quaternion } from 'three';
import { AT, SIZE, LIMIT, BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, makeBody } from './skeleton.js';

const { abs, min, max, sqrt, exp, sin, cos, acos, asin, atan2, hypot } = Math;
export const clamp = (v, a, b) => min(max(v, a), b);
const STEP = 1 / 120;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), e = new Vector3(), ax = new Vector3(), ay = new Vector3(), az = new Vector3();
const q = new Quaternion(), r = new Quaternion(), qi = new Quaternion();

/** Turn from -> to as one vector: direction is the axis, length the angle. In the space both live in. */
export function between(from, to, out) {
  qi.copy(from).conjugate();
  r.multiplyQuaternions(to, qi);
  if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w);
  const s = hypot(r.x, r.y, r.z), k = s < 1e-7 ? 2 : (2 * atan2(s, r.w)) / s;
  return out.set(r.x * k, r.y * k, r.z * k);
}
/** Turn a quaternion by a rotation vector, in the space it lives in. */
export function turnBy(quat, v, t = 1) {
  const n = v.length() * t;
  if (abs(n) < 1e-9) return quat;
  const k = (sin(n / 2) / n) * t;
  r.set(v.x * k, v.y * k, v.z * k, cos(n / 2));
  return quat.premultiply(r).normalize();
}
/** Orientation with Y along `up` and X as near `front` as it can be. */
export function basis(up, front, out) {
  ay.copy(up).normalize();
  ax.copy(front).addScaledVector(ay, -front.dot(ay));
  if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0).addScaledVector(ay, -ay.x);
  ax.normalize();
  az.crossVectors(ax, ay);
  const m00 = ax.x, m10 = ax.y, m20 = ax.z, m01 = ay.x, m11 = ay.y, m21 = ay.z, m02 = az.x, m12 = az.y, m22 = az.z, t = m00 + m11 + m22;
  let s;
  if (t > 0) ((s = 0.5 / sqrt(t + 1)), out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s));
  else if (m00 > m11 && m00 > m22) ((s = 2 * sqrt(1 + m00 - m11 - m22)), out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s));
  else if (m11 > m22) ((s = 2 * sqrt(1 + m11 - m00 - m22)), out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s));
  else ((s = 2 * sqrt(1 + m22 - m00 - m11)), out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s));
  return out;
}
/** Middle joint of a limb: where knee or elbow lies between two ends, pushed out towards `pole`. */
export function middle(from, to, pole, upper, lower, out) {
  e.subVectors(to, from);
  const len = clamp(e.length(), abs(upper - lower) + 1e-3, upper + lower - 1e-4);
  e.normalize();
  const along = (upper * upper - lower * lower + len * len) / (2 * len);
  d.copy(pole).addScaledVector(e, -pole.dot(e));
  if (d.lengthSq() < 1e-8) d.set(e.y, -e.x, 0);
  d.normalize();
  return out.copy(from).addScaledVector(e, along).addScaledVector(d, sqrt(max(0, upper * upper - along * along)));
}
/** Keep a relative turn inside what a joint can do. Bend is towards the toes. Soft: the last fifth of the range gives way slowly. */
export function limitJoint(rel, { bend, back, side, twist }) {
  if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
  const n = hypot(rel.y, rel.w) || 1e-9, ty = rel.y / n, tw = rel.w / n;
  let tw0 = 2 * atan2(ty, tw);
  // swing = rel * twist^-1
  const sx = rel.x * tw + rel.z * ty, sz = rel.z * tw - rel.x * ty, sw = n, s = hypot(sx, sz), k = s < 1e-7 ? 2 : (2 * atan2(s, sw)) / s;
  let x = sx * k, z = sz * k;
  const cap = z < 0 ? bend : back, m = hypot(x / side, z / cap), g = soft(m), t1 = twist * Math.sign(tw0) * soft(abs(tw0) / twist);
  if (g === m && t1 === tw0) return rel;
  if (m > 1e-6) ((x *= g / m), (z *= g / m));
  const h = hypot(x, z), w = h < 1e-7 ? 0.5 : sin(h / 2) / h, cx = x * w, cz = z * w, cw = cos(h / 2), y1 = sin(t1 / 2), w1 = cos(t1 / 2);
  return rel.set(cx * w1 - cz * y1, cw * y1, cz * w1 + cx * y1, cw * w1);
}
const soft = m => (m < 0.8 ? m : 0.8 + 0.2 * (1 - exp(-(m - 0.8) / 0.2)));

/** One turning joint. rate: how eagerly it follows (rad/s), push: the most it can speed up (rad/s2), top: its highest speed (rad/s). */
class Turn {
  value = new Quaternion();
  speed = new Vector3();
  goal = new Quaternion();
  was = new Quaternion();
  lead = new Vector3();
  constructor(rate, push, top) {
    Object.assign(this, { rate, push, top });
  }
  aim(dt, fresh) {
    between(this.was, this.goal, a).divideScalar(dt);
    this.jump = fresh || a.length() > this.top * 0.8;
    if (this.jump) this.lead.multiplyScalar(exp(-12 * dt)).clampLength(0, this.top);
    else this.lead.copy(a);
  }
  step(h, t, ease) {
    if (this.jump) q.copy(this.goal);
    else q.slerpQuaternions(this.was, this.goal, t);
    between(this.value, q, a);
    pull(this, a, h, ease);
    turnBy(this.value, this.speed, h);
  }
}
class Move {
  value = new Vector3();
  speed = new Vector3();
  goal = new Vector3();
  was = new Vector3();
  lead = new Vector3();
  constructor(rate, push, top) {
    Object.assign(this, { rate, push, top });
  }
  aim(dt, fresh) {
    a.subVectors(this.goal, this.was).divideScalar(dt);
    this.jump = fresh || a.length() > this.top * 0.8;
    if (this.jump) this.lead.multiplyScalar(exp(-12 * dt)).clampLength(0, this.top);
    else this.lead.copy(a);
  }
  step(h, t, ease) {
    if (this.jump) a.copy(this.goal);
    else a.lerpVectors(this.was, this.goal, t);
    a.sub(this.value);
    pull(this, a, h, ease);
    this.value.addScaledVector(this.speed, h);
  }
}
// The wanted speed closes the gap as fast as it still can brake in time; the push towards that speed is limited.
function pull(o, gap, h, ease) {
  const w = o.rate * ease, far = gap.length(), push = o.push * ease, go = min(w * 0.5 * far, sqrt(1.1 * push * far), o.top);
  if (far > 1e-9) gap.multiplyScalar(go / far);
  gap.add(o.lead).sub(o.speed);
  const need = gap.length() * (1 - exp(-2 * w * h)), can = push * h;
  if (need > 1e-12) o.speed.addScaledVector(gap.normalize(), min(need, can));
}
const pair = f => [f(), f()];

/** What a movement fills in: the wish. Places are in the frame it rides in, arms and hands as places and directions a person would think of. */
export class Wish {
  hips = new Vector3(0, 0.9, 0);
  pelvis = new Quaternion();
  chest = new Quaternion();
  head = new Quaternion();
  board = { p: new Vector3(), q: new Quaternion() };
  /** Feet: in the binding, or free at a place in the world. */
  foot = pair(() => ({ p: new Vector3(), q: new Quaternion(), free: false }));
  knee = pair(() => new Vector3(1, 0, 0));
  wrist = pair(() => new Vector3());
  elbow = pair(() => new Vector3(-1, 0, 0));
  hand = pair(() => new Quaternion()); // relative to the forearm
  curl = [0.2, 0.2];
  /** A hand that holds or touches something: a place in the frame, and how firmly (0..1). */
  hold = pair(() => ({ p: new Vector3(), q: new Quaternion(), firm: 0 }));
  reach = [1, 1]; // small stretch of a leg, used by the measured walk only
  ease = 1; // below 1: everything slower and softer, a tired or dazed body
}

export class Carrier {
  p = new Vector3(); // the frame
  q = new Quaternion();
  body = makeBody(); // result, in the frame
  hips = new Move(26, 95, 6);
  pelvis = new Turn(24, 210, 11);
  belly = new Turn(24, 170, 9);
  chest = new Turn(24, 170, 9);
  head = new Turn(20, 230, 12);
  arm = pair(() => new Turn(22, 330, 16));
  fore = pair(() => new Turn(24, 420, 20));
  hand = pair(() => new Turn(24, 420, 18));
  knee = pair(() => new Move(18, 160, 12));
  foot = pair(() => ({ p: new Move(60, 260, 12), q: new Turn(50, 900, 24), free: false }));
  board = { p: new Move(70, 420, 8), q: new Turn(60, 1500, 30) };
  curl = pair(() => new Move(16, 120, 10));
  firm = pair(() => new Move(17, 130, 9));
  reach = pair(() => new Move(60, 100, 8));
  fresh = true;
  #turns = [this.pelvis, this.belly, this.chest, this.head, ...this.arm, ...this.fore, ...this.hand, this.board.q, this.foot[0].q, this.foot[1].q];
  #moves = [this.hips, ...this.knee, this.board.p, this.foot[0].p, this.foot[1].p, ...this.curl, ...this.firm, ...this.reach];
  #all = [...this.#turns, ...this.#moves];

  /** The frame jumped or another movement brings its own: keep the body where it is and only change how it is written down. */
  rebase(p, quat, drift) {
    const back = r2.copy(quat).conjugate(), turn = r3.multiplyQuaternions(back, this.q);
    shift.subVectors(this.p, p).applyQuaternion(back);
    for (const o of [this.pelvis, this.head, this.board.q]) for (const k of [o.value, o.goal]) k.premultiply(turn);
    for (const o of [this.pelvis, this.head, this.board.q]) (o.speed.applyQuaternion(turn), o.lead.applyQuaternion(turn));
    for (const o of [this.hips, this.board.p])
      (o.value.applyQuaternion(turn).add(shift), o.goal.applyQuaternion(turn).add(shift), o.speed.applyQuaternion(turn), o.lead.applyQuaternion(turn));
    if (drift) (b.copy(drift).applyQuaternion(back), this.hips.speed.add(b), this.board.p.speed.add(b));
    for (const o of this.knee) (o.value.applyQuaternion(turn), o.goal.applyQuaternion(turn), o.speed.applyQuaternion(turn));
    this.p.copy(p);
    this.q.copy(quat);
  }
  /** Take over a body in the world as it is and as it moves (from the ragdoll, or from a saved ride). */
  adopt(now, before, dt, p, quat, free) {
    this.p.copy(p);
    this.q.copy(quat);
    this.fresh = false;
    for (const f of this.foot) f.free = free;
    this.#read(before);
    for (const o of this.#all) o.was.copy(o.value);
    this.#read(now);
    for (const o of this.#all) {
      if (o instanceof Turn) between(o.was, o.value, o.speed);
      else o.speed.subVectors(o.value, o.was);
      o.speed.divideScalar(max(dt, 1e-4)).clampLength(0, o.top);
      o.goal.copy(o.value);
      o.lead.set(0, 0, 0);
    }
  }
  #read(w) {
    const back = r2.copy(this.q).conjugate(), P = w[PELVIS], at = (o, s) => (o.p.value.copy(s.p).sub(this.p).applyQuaternion(back), o.q.value.multiplyQuaternions(back, s.q));
    this.hips.value.copy(P.p).sub(this.p).applyQuaternion(back);
    this.pelvis.value.multiplyQuaternions(back, P.q);
    this.head.value.multiplyQuaternions(back, w[HEAD].q);
    rel(P.q, w[BELLY].q, this.belly.value);
    rel(w[BELLY].q, w[CHEST].q, this.chest.value);
    at(this.board, w[BOARD]);
    for (let i = 0; i < 2; i++) {
      rel(w[CHEST].q, w[ARM + 2 * i].q, this.arm[i].value);
      rel(w[ARM + 2 * i].q, w[FORE + 2 * i].q, this.fore[i].value);
      rel(w[FORE + 2 * i].q, w[HAND + i].q, this.hand[i].value);
      this.knee[i].value.set(1, 0, 0).applyQuaternion(w[THIGH + 2 * i].q).applyQuaternion(back);
      const f = this.foot[i], s = w[FOOT + i], B = w[BOARD];
      if (f.free) (f.p.value.copy(s.p), f.q.value.copy(s.q));
      else (qi.copy(B.q).conjugate(), f.p.value.copy(s.p).sub(B.p).applyQuaternion(qi), f.q.value.multiplyQuaternions(qi, s.q));
    }
  }
  /** A foot leaves the binding or steps into it. */
  #release(i, free) {
    const f = this.foot[i], s = this.body[FOOT + i], B = this.body[BOARD];
    if (free) {
      f.p.value.copy(s.p).applyQuaternion(this.q).add(this.p);
      f.q.value.multiplyQuaternions(this.q, s.q);
    } else {
      f.p.value.copy(s.p).sub(B.p).applyQuaternion(qi.copy(B.q).conjugate());
      f.q.value.multiplyQuaternions(qi.copy(B.q).conjugate(), s.q);
    }
    for (const o of [f.p, f.q]) (o.speed.set(0, 0, 0), o.lead.set(0, 0, 0), o.goal.copy(o.value), (o.jump = true));
    f.free = free;
  }

  /** Move the body towards the wish for dt seconds. p, quat: the frame the wish is written in. */
  carry(w, p, quat, dt) {
    this.p.copy(p);
    this.q.copy(quat);
    for (const o of this.#all) o.was.copy(o.goal);
    this.#aim(w);
    if (this.fresh) {
      for (const o of this.#all) (o.value.copy(o.goal), o.speed.set(0, 0, 0), o.lead.set(0, 0, 0));
      this.fresh = false;
    } else if (dt > 1e-5) {
      const n = Math.ceil(dt / STEP - 1e-6), h = dt / n;
      for (const o of this.#all) o.aim(dt, false);
      for (let k = 1; k <= n; k++) for (const o of this.#all) o.step(h, k / n, w.ease);
    }
    this.compose();
  }
  #aim(w) {
    const { body } = this;
    this.hips.goal.copy(w.hips);
    this.pelvis.goal.copy(w.pelvis);
    // The spine bends in two places, half in each, never past what a back can do.
    rel(w.pelvis, w.chest, r2);
    limitJoint(r2, LIMIT.spine);
    this.belly.goal.slerpQuaternions(ONE, r2, 0.5);
    this.chest.goal.copy(this.belly.goal);
    const chest = r3.multiplyQuaternions(w.pelvis, r2);
    rel(chest, w.head, r2);
    limitJoint(r2, LIMIT.neck);
    this.head.goal.multiplyQuaternions(chest, r2);
    this.board.p.goal.copy(w.board.p);
    this.board.q.goal.copy(w.board.q);
    chestAt(w.hips, w.pelvis, this.belly.goal, chest, base);
    for (let i = 0; i < 2; i++) {
      // Arms: from a place for the wrist to the turns of shoulder and elbow.
      shoulder.copy(AT.shoulder[i]).applyQuaternion(chest).add(base);
      wrist.subVectors(w.wrist[i], shoulder).clampLength(0.17, 0.562).add(shoulder);
      middle(shoulder, wrist, w.elbow[i], SIZE.arm, SIZE.fore, joint);
      c.copy(w.elbow[i]).negate();
      // Bending the elbow turns about one axis: use the plane of the arm itself, however straight it is.
      basis(b.subVectors(shoulder, joint), c, upper);
      basis(b.subVectors(joint, wrist), c, lower);
      rel(chest, upper, this.arm[i].goal);
      rel(upper, lower, this.fore[i].goal);
      this.hand[i].goal.copy(w.hand[i]);
      this.knee[i].goal.copy(w.knee[i]).normalize();
      this.curl[i].goal.set(w.curl[i], 0, 0);
      this.reach[i].goal.set(w.reach[i], 0, 0);
      this.firm[i].goal.set(w.hold[i].firm, 0, 0);
      const f = this.foot[i], F = w.foot[i];
      if (F.free !== f.free && !this.fresh) this.#release(i, F.free);
      f.free = F.free;
      f.p.goal.copy(F.p);
      f.q.goal.copy(F.q);
    }
    this.wish = w;
  }
  /** From joints to segments, with the feet, and hands that hold on, exactly where they belong. */
  compose() {
    const B = this.body, w = this.wish, back = r2.copy(this.q).conjugate();
    B[BOARD].p.copy(this.board.p.value);
    B[BOARD].q.copy(this.board.q.value);
    for (let i = 0; i < 2; i++) {
      const f = this.foot[i], o = B[FOOT + i];
      if (f.free) (o.p.copy(f.p.value).sub(this.p).applyQuaternion(back), o.q.multiplyQuaternions(back, f.q.value));
      else (o.p.copy(f.p.value).applyQuaternion(B[BOARD].q).add(B[BOARD].p), o.q.multiplyQuaternions(B[BOARD].q, f.q.value));
      ankle[i].copy(AT.ankle).applyQuaternion(o.q).add(o.p);
    }
    // The hips give way before a leg would have to stretch or fold too far.
    const H = B[PELVIS].p.copy(this.hips.value);
    B[PELVIS].q.copy(this.pelvis.value);
    for (let k = 0; k < 6; k++)
      for (let i = 0; i < 2; i++) {
        const top = SIZE.leg * this.reach[i].value.x * 0.9992;
        a.copy(AT.hip[i]).applyQuaternion(B[PELVIS].q).add(H).sub(ankle[i]);
        const len = a.length(), over = ramp(len - top + 0.012, 0.012), under = ramp(0.33 - len, 0.02);
        if (over + under > 1e-6) H.addScaledVector(a, ((under - over) * 0.8) / len);
      }
    B[BELLY].q.multiplyQuaternions(B[PELVIS].q, this.belly.value);
    rel(B[PELVIS].q, r3.multiplyQuaternions(B[BELLY].q, this.chest.value), r3);
    B[CHEST].q.multiplyQuaternions(B[PELVIS].q, limitJoint(r3, LIMIT.spine));
    chestAt(H, B[PELVIS].q, this.belly.value, B[CHEST].q, B[CHEST].p, B[BELLY].p);
    rel(B[CHEST].q, this.head.value, r3);
    B[HEAD].q.multiplyQuaternions(B[CHEST].q, limitJoint(r3, LIMIT.neck));
    B[HEAD].p.copy(AT.neck).applyQuaternion(B[CHEST].q).add(B[CHEST].p).sub(a.copy(AT.skull).applyQuaternion(B[HEAD].q));
    for (let i = 0; i < 2; i++) {
      const reach = max(this.reach[i].value.x, 0.5), hip = shoulder.copy(AT.hip[i]).applyQuaternion(B[PELVIS].q).add(H), pole = this.knee[i].value;
      middle(hip, ankle[i], pole, SIZE.thigh * reach, SIZE.shin * reach, joint);
      const shin = B[SHIN + 2 * i], thigh = B[THIGH + 2 * i];
      basis(b.subVectors(joint, ankle[i]), pole, shin.q);
      shin.p.copy(ankle[i]);
      basis(b.subVectors(hip, joint), pole, thigh.q);
      thigh.p.copy(joint).addScaledVector(ay, -SIZE.shin * reach);
      const up = B[ARM + 2 * i], low = B[FORE + 2 * i], hand = B[HAND + i];
      shoulder.copy(AT.shoulder[i]).applyQuaternion(B[CHEST].q).add(B[CHEST].p);
      up.q.multiplyQuaternions(B[CHEST].q, this.arm[i].value);
      joint.set(0, -SIZE.arm, 0).applyQuaternion(up.q).add(shoulder);
      low.q.multiplyQuaternions(up.q, this.fore[i].value);
      wrist.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint);
      hand.q.multiplyQuaternions(low.q, this.hand[i].value);
      const firm = clamp(this.firm[i].value.x, 0, 1);
      if (firm > 1e-4 && w) {
        const h = w.hold[i];
        c.subVectors(joint, shoulder).addScaledVector(b.subVectors(wrist, shoulder).normalize(), -c.dot(b));
        if (c.lengthSq() < 1e-6) c.set(-1, 0, 0).applyQuaternion(up.q);
        c.normalize();
        wrist.lerp(h.p, firm).sub(shoulder).clampLength(0.17, 0.5695).add(shoulder);
        middle(shoulder, wrist, c, SIZE.arm, SIZE.fore, joint);
        c.negate();
        basis(b.subVectors(shoulder, joint), c, up.q);
        basis(b.subVectors(joint, wrist), c, low.q);
        hand.q.slerp(h.q, firm);
      }
      up.p.copy(joint).addScaledVector(b.set(0, 1, 0).applyQuaternion(up.q), -SIZE.fore);
      low.p.copy(wrist);
      hand.p.copy(wrist);
    }
  }
}
const ONE = new Quaternion(), r2 = new Quaternion(), r3 = new Quaternion(), upper = new Quaternion(), lower = new Quaternion(), shift = new Vector3(), base = new Vector3(), shoulder = new Vector3(), wrist = new Vector3(), joint = new Vector3(), ankle = [new Vector3(), new Vector3()];
/** child seen from parent */
export const rel = (parent, child, out) => out.multiplyQuaternions(qi.copy(parent).conjugate(), child);
const ramp = (x, w) => (x <= 0 ? 0 : x >= 2 * w ? x - w : (x * x) / (4 * w));
/** Place of belly and chest, from the hips up through the two joints of the back. */
function chestAt(hips, pelvis, bellyRel, chest, out, belly) {
  a.copy(AT.lumbar).applyQuaternion(pelvis).add(hips); // lumbar joint
  q.multiplyQuaternions(pelvis, bellyRel);
  if (belly) belly.copy(a).sub(b.copy(AT.lumbar).applyQuaternion(q));
  a.add(b.copy(AT.thoracic).sub(AT.lumbar).applyQuaternion(q)); // thoracic joint
  return out.copy(a).sub(b.copy(AT.thoracic).applyQuaternion(chest));
}
export { chestAt };
