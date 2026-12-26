// One system moves the body. A movement (riding, a grab, a step, getting up) only says where it would like every part to be; the carrier
// takes each joint there from where it is, with the speed it has, and never asks more of it than muscles can give. Nothing is blended by
// hand and there are no transitions to author: a wish that jumps is just a body that has to hurry.
// This is inertialization (Bollo, Holden) with a limit on the push: as long as a wish moves the way a body could, the joint moves with it,
// exactly and without lag. What a wish does that no body could, a jump or a jerk, is left behind as a gap, and a critically damped pull
// closes the gap from the speed the joint really has.
import { Vector3, Quaternion } from 'three';
import { AT, SIZE, LIMIT, BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, SEGMENTS, makeBody } from './skeleton.js';

const { abs, min, max, sqrt, exp, sin, cos, acos, asin, atan2, hypot } = Math;
export const clamp = (v, a, b) => min(max(v, a), b);
const STEP = 1 / 120, lerp = (a, b, t) => a + (b - a) * t;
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
const NECK_STOP = Object.fromEntries(Object.entries(LIMIT.neck).map(([k, v]) => [k, 1.25 * v])); // begins where the limit of the wish ends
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
    between(this.was, this.goal, a);
    follow(this, a, dt, fresh);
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
    follow(this, a.subVectors(this.goal, this.was), dt, fresh);
  }
  step(h, t, ease) {
    if (this.jump) a.copy(this.goal);
    else a.lerpVectors(this.was, this.goal, t);
    a.sub(this.value);
    pull(this, a, h, ease);
    this.value.addScaledVector(this.speed, h);
  }
}
// The new speed of the wish. The joint takes over as much of the change as muscles could make in this time.
function follow(o, way, dt, fresh) {
  way.divideScalar(dt);
  o.jump = fresh || way.length() > o.top * 0.8;
  if (o.jump) way.copy(o.lead).multiplyScalar(exp(-12 * dt)).clampLength(0, o.top);
  d.subVectors(way, o.lead);
  const need = d.length();
  o.speed.addScaledVector(d, need > 1e-9 ? min(1, (o.push * dt) / need) : 0);
  o.lead.copy(way);
}
// The wanted speed closes the gap as fast as it still can brake in time; the push towards that speed is limited.
function pull(o, gap, h, ease) {
  const w = o.rate * ease, far = gap.length(), push = o.push * ease, go = min(w * 0.5 * far, sqrt(1.1 * push * far), o.top);
  if (far > 1e-9) gap.multiplyScalar(go / far);
  gap.add(o.lead).sub(o.speed);
  const need = gap.length() * (1 - exp(-2 * w * h)), can = push * h;
  if (need > 1e-12) o.speed.addScaledVector(gap.normalize(), min(need, can));
}
const ELBOW = 13, KNEE_SWING = 24, e2 = new Vector3(), cross2 = new Vector3(); // rad/s
const JOIN = 0.35, ramp01 = x => (x < 1 ? x * x * (3 - 2 * x) : 1);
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
  touch = [0, 0]; // riding: how much each hand is meant to lie on the snow, 0..1
  bend = [0.5, 0.5]; // how much the knees bend, for the measured walk only
  exact = 0;
  knees = 0; // 1: he kneels, his weight is on them
  ease = 1; // below 1: everything slower and softer, a tired or dazed body
}

export class Carrier {
  p = new Vector3(); // the frame
  q = new Quaternion();
  v = new Vector3(); // its speed
  body = makeBody(); // result, in the frame
  hips = new Move(26, 95, 6);
  pelvis = new Turn(24, 210, 11);
  belly = new Turn(24, 170, 9);
  chest = new Turn(24, 170, 9);
  head = new Turn(20, 230, 12);
  arm = pair(() => new Turn(22, 330, 16));
  fore = pair(() => new Turn(24, 420, 20));
  hand = pair(() => new Turn(24, 420, 18));
  knee = pair(() => new Move(18, 160, 12)); // how far the knee swings out, an angle about the line from hip to ankle
  foot = pair(() => ({ p: new Move(20, 190, 16), q: new Turn(24, 500, 24), free: false }));
  board = { p: new Move(36, 260, 8), q: new Turn(34, 650, 26) };
  curl = pair(() => new Move(16, 120, 10));
  firm = pair(() => new Move(13, 60, 4.5));
  bend = pair(() => new Move(40, 700, 14)); // the bend a walking knee wants
  lay = [0, 1, 2, 3].map(() => new Quaternion());
  twist = [0, 0, 0, 0];
  laid = false;
  floor = null; // (place in the frame) => height of the snow there, while he gets up
  room = 0.3; // how far the hips stay above the board, along its own up
  pole = pair(() => new Vector3(1, 0, 0)); // where each knee points, seen from the hips
  unsure = true; // no telling yet where they pointed before
  reach = [1, 1]; // small stretch of each leg that comes out of it
  exact = new Move(5, 40, 3); // 1: the knees keep the measured bend of a walk and the legs give a few percent instead; 0: real bones only
  mend = pair(() => ({ swing: new Move(30, 420, 9), bend: new Move(30, 420, 9) })); // what an arm adds so that a hand meets the thing it holds
  fresh = true;
  sunk = [0, 0]; // how deep a hand still is in the snow out of a fall, m
  under = 0; // and the board
  dug = 0; // and his seat or his knees
  catching = 0; // seconds
  folded = [0, 0]; // how far each elbow was bent a picture ago, while he gets up
  heave = 0; // and the hips, because the snow carries his seat or his knees, m
  lifted = 0; // how much the snow holds the board up at the moment, m
  #turns = [this.pelvis, this.belly, this.chest, this.head, ...this.arm, ...this.fore, ...this.hand, this.board.q, this.foot[0].q, this.foot[1].q];
  #moves = [this.hips, ...this.knee, this.board.p, this.foot[0].p, this.foot[1].p, ...this.curl, ...this.firm, ...this.bend, this.exact];
  #all = [...this.#turns, ...this.#moves];
  #joints = [this.hips, this.pelvis, this.belly, this.chest, this.head, ...this.arm, ...this.fore, ...this.hand, ...this.knee].map(o => ({ o, gap: new Vector3(), drift: new Vector3() }));
  #joined = 1; // seconds since another movement took over

  /** The frame jumped or another movement brings its own: keep the body where it is and only change how it is written down. */
  rebase(p, quat, drift) {
    const back = r2.copy(quat).conjugate(), turn = r3.multiplyQuaternions(back, this.q);
    shift.subVectors(this.p, p).applyQuaternion(back);
    for (const o of [this.pelvis, this.board.q]) for (const k of [o.value, o.goal]) k.premultiply(turn);
    for (const o of [this.pelvis, this.board.q]) (o.speed.applyQuaternion(turn), o.lead.applyQuaternion(turn));
    for (const o of [this.hips, this.board.p])
      (o.value.applyQuaternion(turn).add(shift), o.goal.applyQuaternion(turn).add(shift), o.speed.applyQuaternion(turn), o.lead.applyQuaternion(turn));
    if (drift) (b.copy(drift).applyQuaternion(back), this.hips.speed.add(b), this.board.p.speed.add(b));
    for (const i of SEGMENTS) (this.body[i].p.applyQuaternion(turn).add(shift), this.body[i].q.premultiply(turn));
    this.p.copy(p);
    this.q.copy(quat);
  }
  /** Take over a body in the world as it is and as it moves (from the ragdoll, or from a saved ride). */
  adopt(now, before, dt, p, quat, free, drift) {
    this.p.copy(p);
    this.q.copy(quat);
    this.fresh = false;
    this.unsure = true;
    for (const f of this.foot) f.free = free;
    this.#read(before);
    for (const o of this.#all) o.was.copy(o.value);
    this.#read(now);
    for (const m of this.mend) for (const o of [m.swing, m.bend]) for (const k of [o.value, o.speed, o.goal, o.was, o.lead]) k.set(0, 0, 0);
    // What he slides along with the frame is not his own speed: off with it before anything is limited to what muscles do.
    if (drift) d.copy(drift).applyQuaternion(qi.copy(quat).conjugate()).multiplyScalar(max(dt, 1e-4));
    else d.set(0, 0, 0);
    shift.copy(d);
    for (const o of this.#all) {
      if (o instanceof Turn) between(o.was, o.value, o.speed);
      else o.speed.subVectors(o.value, o.was);
      if (o === this.hips || o === this.board.p) o.speed.sub(shift);
      o.speed.divideScalar(max(dt, 1e-4)).clampLength(0, o.top);
      o.goal.copy(o.value);
      o.lead.set(0, 0, 0);
    }
    // Taking hold of himself he first stiffens his back: the swing it has from the tumble does not run on.
    for (const o of [this.belly, this.chest]) o.speed.multiplyScalar(0.3);
    this.catching = drift ? 0.08 : 0; // out of a fall: the snow stops an arm, within a few pictures, it does not swing on through it
    this.exact.value.set(1, 0, 0); // the legs start exactly as they lie
    b.set(0, 1, 0).applyQuaternion(now[BOARD].q);
    // How thighs and shins are twisted about their own length, which the falling body does as it likes. It fades out, see compose.
    qi.copy(quat).conjugate();
    for (let i = 0; i < 4; i++) this.lay[i].multiplyQuaternions(qi, now[SHIN + i].q);
    this.twist.fill(0);
    this.laid = true;
    this.room = free ? 0.3 : clamp(a.subVectors(now[PELVIS].p, now[BOARD].p).dot(b) - 0.09, -0.4, 0.3);
  }
  #read(w) {
    const back = r2.copy(this.q).conjugate(), P = w[PELVIS], at = (o, s) => (o.p.value.copy(s.p).sub(this.p).applyQuaternion(back), o.q.value.multiplyQuaternions(back, s.q));
    this.hips.value.copy(P.p).sub(this.p).applyQuaternion(back);
    this.pelvis.value.multiplyQuaternions(back, P.q);
    rel(w[CHEST].q, w[HEAD].q, this.head.value);
    rel(P.q, w[BELLY].q, this.belly.value);
    rel(w[BELLY].q, w[CHEST].q, this.chest.value);
    at(this.board, w[BOARD]);
    for (let i = 0; i < 2; i++) {
      rel(w[CHEST].q, w[ARM + 2 * i].q, this.arm[i].value);
      rel(w[ARM + 2 * i].q, w[FORE + 2 * i].q, this.fore[i].value);
      rel(w[FORE + 2 * i].q, w[HAND + i].q, this.hand[i].value);
      hipAt.copy(AT.hip[i]).applyQuaternion(P.q).add(P.p);
      this.bend[i].value.set(b.set(0, 1, 0).applyQuaternion(w[SHIN + 2 * i].q).angleTo(c.set(0, 1, 0).applyQuaternion(w[THIGH + 2 * i].q)), 0, 0);
      // Which way the knee points: from where it really is, helped by the turn of the thigh when the leg is almost straight.
      c.set(0.18, SIZE.shin, 0).applyQuaternion(w[SHIN + 2 * i].q).add(w[SHIN + 2 * i].p).sub(hipAt);
      this.knee[i].value.set(swivel(P.q, b.subVectors(w[SHIN + 2 * i].p, hipAt), c), 0, 0);
      const f = this.foot[i], s = w[FOOT + i], B = w[BOARD];
      if (f.free) (f.p.value.copy(s.p), f.q.value.copy(s.q));
      else (qi.copy(B.q).conjugate(), f.p.value.copy(s.p).sub(B.p).applyQuaternion(qi), f.q.value.multiplyQuaternions(qi, s.q));
    }
  }
  /** A blow without a fall: the part gives, the rest is carried along, and the muscles bring everything back. Impulse in N s, in the frame. */
  kick(part, impulse, side = 0) {
    a.copy(impulse).clampLength(0, 260);
    this.hips.speed.addScaledVector(a, 1 / 70);
    const high = part === 'head' ? 0.75 : part === 'hip' || part === 'knee' || part === 'board' || part === 'foot' ? 0 : 0.42;
    // Turn of the trunk about the hips from a push at that height: axis = up x push.
    b.set(0, high, 0).applyQuaternion(this.body[CHEST].q).cross(a).multiplyScalar(1 / 9);
    this.pelvis.speed.addScaledVector(b, 0.3);
    c.copy(b).applyQuaternion(qi.copy(this.body[PELVIS].q).conjugate());
    this.belly.speed.addScaledVector(c, 0.5);
    this.chest.speed.addScaledVector(c, 0.5);
    c.copy(b).applyQuaternion(qi.copy(this.body[CHEST].q).conjugate());
    this.head.speed.addScaledVector(c, part === 'head' ? 1.6 : -0.7);
    if (part === 'arm' || part === 'hand' || part === 'shoulder') this.arm[side].speed.addScaledVector(c.set(a.z, 0, -a.x).applyQuaternion(qi), -0.12);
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
    if (free) f.p.speed.copy(this.v);
    f.free = free;
  }

  /** Move the body towards the wish for dt seconds. p, quat: the frame the wish is written in. */
  carry(w, p, quat, dt) {
    this.p.copy(p);
    this.q.copy(quat);
    for (const o of this.#all) o.was.copy(o.goal);
    this.#aim(w);
    if (this.#joined < JOIN && !this.fresh) this.#blend(dt);
    if (this.fresh) {
      for (const o of this.#all) (o.value.copy(o.goal), o.speed.set(0, 0, 0), o.lead.set(0, 0, 0));
      this.fresh = false;
      this.unsure = true;
    } else if (dt > 1e-5) {
      const n = Math.ceil(dt / STEP - 1e-6), h = dt / n;
      if (this.catching > 0) {
        for (const o of [...this.arm, ...this.fore]) o.speed.multiplyScalar(exp(-18 * min(dt, this.catching)));
        this.catching -= dt;
      }
      for (const o of this.#all) o.aim(dt, this.laid); // just taken over, the way to the first wish is a gap to close, not a speed he has
      for (let k = 1; k <= n; k++) for (const o of this.#all) o.step(h, (o.sure ? k - 1 : k) / n, w.ease);
    }
    this.compose(dt);
  }
  /** The next wish comes from another movement: begin it from the pose he is in, running out the speed he has, and find its own shape within a third of a second. */
  join() {
    this.#joined = -1;
  }
  #blend(dt) {
    const first = this.#joined < 0, t = (this.#joined = max(this.#joined, 0) + dt), rest = 1 - ramp01(t / JOIN), run = 0.08 * (1 - exp(-t / 0.08));
    for (const { o, gap, drift } of this.#joints) {
      const turns = o instanceof Turn;
      if (first) {
        if (turns) between(o.goal, o.value, gap);
        else gap.subVectors(o.value, o.goal);
        drift.copy(o.speed);
        o.lead.copy(o.speed);
      }
      a.copy(gap).addScaledVector(drift, run).multiplyScalar(rest);
      if (turns) turnBy(o.goal, a);
      else o.goal.add(a);
      if (first) {
        o.was.copy(o.value); // what he does now is no speed of the new wish
      }
    }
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
    // The neck works from where the chest really is, so the eyes stay on their line whatever the body does below.
    rel(this.fresh ? chest : this.body[CHEST].q, w.head, r2);
    this.head.goal.copy(limitJoint(r2, LIMIT.neck));
    this.exact.goal.set(w.exact, 0, 0);
    this.board.p.goal.copy(w.board.p);
    this.board.q.goal.copy(w.board.q);
    chestAt(w.hips, w.pelvis, this.belly.goal, chest, base);
    for (let i = 0; i < 2; i++) {
      // Arms: from a place for the wrist to the turns of shoulder and elbow.
      shoulder.copy(AT.shoulder[i]).applyQuaternion(chest).add(base);
      wrist.subVectors(w.wrist[i], shoulder).clampLength(0.17, 0.562).add(shoulder);
      middle(shoulder, wrist, w.elbow[i], SIZE.arm, SIZE.fore, joint);
      // Seen square to the line from shoulder to hand, or the arm would turn inside out when it reaches along its own elbow.
      b.subVectors(shoulder, wrist).normalize();
      c.copy(w.elbow[i]).negate();
      c.addScaledVector(b, -c.dot(b));
      // Bending the elbow turns about one axis: use the plane of the arm itself, however straight it is.
      basis(b.subVectors(shoulder, joint), c, upper);
      basis(b.subVectors(joint, wrist), c, lower);
      rel(chest, upper, this.arm[i].goal);
      rel(upper, lower, this.fore[i].goal);
      this.hand[i].goal.copy(w.hand[i]);
      this.curl[i].goal.set(w.curl[i], 0, 0);
      // Without a measured bend the knees are what the leg makes of them, and the stretch fades to none.
      this.bend[i].goal.set(w.exact ? w.bend[i] : up3(this.body[SHIN + 2 * i].q, b).angleTo(up3(this.body[THIGH + 2 * i].q, c)), 0, 0);
      this.firm[i].goal.set(w.hold[i].firm, 0, 0);
      const h = w.hold[i];
      if (h.firm > 0) {
        rel(lower, h.q, r2);
        if (r2.w < 0) r2.set(-r2.x, -r2.y, -r2.z, -r2.w);
        this.hand[i].goal.slerp(r2, h.firm * min(1, 1.1 / max(2 * acos(min(r2.w, 1)), 1e-3)));
      }
      const f = this.foot[i], F = w.foot[i];
      if (F.free !== f.free && !this.fresh) this.#release(i, F.free);
      f.free = F.free;
      f.p.sure = f.q.sure = F.free && w.exact === 1; // walking, a boot comes down on its print and not a centimetre before it: the gap is taken where the step begins
      f.p.goal.copy(F.p);
      f.q.goal.copy(F.q);
      a.copy(AT.ankle).applyQuaternion(F.q).add(F.p);
      if (F.free) a.sub(this.p).applyQuaternion(qi.copy(this.q).conjugate());
      else a.applyQuaternion(w.board.q).add(w.board.p);
      this.knee[i].goal.set(clamp(swivel(w.pelvis, a.sub(hipAt.copy(AT.hip[i]).applyQuaternion(w.pelvis).add(w.hips)), w.knee[i]), -1.1, 1.1), 0, 0);
    }
    this.wish = w;
  }
  /** With the foot straight above the hip there is no knowing where a knee points, and it would flip over: it never swings round faster than a leg can. */
  #steady(i, pole, leg, dt) {
    const was = this.pole[i];
    e2.copy(leg).normalize();
    pole.addScaledVector(e2, -pole.dot(e2)).normalize();
    if (dt > 0 && !this.unsure) {
      d.copy(was).applyQuaternion(this.body[PELVIS].q);
      d.addScaledVector(e2, -d.dot(e2));
      if (d.lengthSq() > 1e-6) {
        const turn = atan2(e2.dot(cross2.crossVectors(d.normalize(), pole)), d.dot(pole)), most = KNEE_SWING * dt;
        if (abs(turn) > most) pole.copy(d).applyAxisAngle(e2, most * Math.sign(turn));
      }
    }
    was.copy(pole).applyQuaternion(qi.copy(this.body[PELVIS].q).conjugate());
    if (i) this.unsure = false;
  }
  /** From joints to segments, with the feet, and hands that hold on, exactly where they belong. */
  compose(dt = 0) {
    const B = this.body, back = r2.copy(this.q).conjugate();
    B[BOARD].p.copy(this.board.p.value);
    B[BOARD].q.copy(this.board.q.value);
    if (this.floor) {
      // The snow carries the board as well: swung round on its edge it goes over the snow, never through it.
      // In deep snow it lies as deep as the wish says, no deeper.
      const sinks = this.wish ? max(0, -this.wish.board.p.y) : 0;
      let deep = 0;
      for (const at of EDGES) deep = max(deep, this.floor(a.copy(at).applyQuaternion(B[BOARD].q).add(B[BOARD].p)) - a.y - 0.02 - sinks);
      if (this.laid) this.under = deep; // where the fall left it, it comes out in a moment, not in one jump
      this.under *= exp(-9 * dt);
      this.lifted += clamp(max(deep - this.under, 0) - this.lifted, -1.5 * dt, 2.5 * dt);
      B[BOARD].p.y += this.lifted;
    } else this.lifted = this.heave = 0;
    for (let i = 0; i < 2; i++) {
      const f = this.foot[i], o = B[FOOT + i];
      if (f.free) (o.p.copy(f.p.value).sub(this.p).applyQuaternion(back), o.q.multiplyQuaternions(back, f.q.value));
      else (o.p.copy(f.p.value).applyQuaternion(B[BOARD].q).add(B[BOARD].p), o.q.multiplyQuaternions(B[BOARD].q, f.q.value));
      ankle[i].copy(AT.ankle).applyQuaternion(o.q).add(o.p);
    }
    // The hips give way before a leg would have to stretch or fold too far.
    const H = B[PELVIS].p.copy(this.hips.value);
    B[PELVIS].q.copy(this.pelvis.value);
    // Strapped in, the hips stay on their side of the board: they go round it, never through it.
    if (!this.foot[0].free && !this.foot[1].free) {
      b.set(0, 1, 0).applyQuaternion(B[BOARD].q);
      // Taken over from a fall he may lie closer than that: then the room grows from what it is.
      const deep = ramp(this.room - a.subVectors(H, B[BOARD].p).dot(b), 0.08);
      this.room = min(0.3, this.room + 0.5 * dt);
      if (deep > 0) {
        H.addScaledVector(b, deep);
        this.hips.value.copy(H);
        const v = this.hips.speed.dot(b);
        if (v < 0) this.hips.speed.addScaledVector(b, -v * 0.5);
      }
    }
    const exact = clamp(this.exact.value.x, 0, 1), give = 0.05;
    const bound = 1 - exact;
    H.y += this.heave;
    for (let k = 0; k < 7; k++)
      for (let i = 0; i < 2; i++) {
        const top = SIZE.leg * lerp(0.9992, 1.07, exact), from = top - give;
        hipAt.copy(AT.hip[i]).applyQuaternion(B[PELVIS].q).add(H);
        a.subVectors(hipAt, ankle[i]);
        const len = a.length(), over = len > from ? len - from - give * (1 - exp(-(len - from) / give)) : 0, under = ramp(lerp(0.36, 0.3, exact) - len, 0.05);
        if (over + under > 1e-6) H.addScaledVector(a, ((under - over) * 0.8) / len);
        if (bound < 0.01 || k > 4) continue;
        // A boot holds the shin: when it would lean too far over the toes, knee and hips come back over the feet.
        const pole = kneePole(B[PELVIS].q, b.subVectors(ankle[i], hipAt), this.knee[i].value.x, c);
        middle(hipAt, ankle[i], pole, SIZE.thigh, SIZE.shin, joint);
        qi.copy(B[FOOT + i].q).conjugate();
        b.subVectors(joint, ankle[i]).applyQuaternion(qi);
        if (!k) boots[i] = 2.4 * (1 - clamp(b.y / 0.3 - 0.1, 0, 1)); // the limit opens while the body is thrown below the board
        const back = 0.45 * Math.tanh(ramp(atan2(b.x, b.y) - LIMIT.ankle - boots[i], 0.1) / 0.45);
        if (back < 1e-5) continue;
        a.copy(b).applyAxisAngle(AXLE, back).sub(b).applyQuaternion(B[FOOT + i].q);
        H.addScaledVector(a, 0.55 * bound);
      }
    B[BELLY].q.multiplyQuaternions(B[PELVIS].q, this.belly.value);
    B[CHEST].q.multiplyQuaternions(B[BELLY].q, this.chest.value);
    chestAt(H, B[PELVIS].q, this.belly.value, B[CHEST].q, B[CHEST].p, B[BELLY].p);
    limitJoint(this.head.value, NECK_STOP); // swung hard, a head comes to a soft stop, it does not turn on past what a neck can do
    B[HEAD].q.multiplyQuaternions(B[CHEST].q, this.head.value);
    B[HEAD].p.copy(AT.neck).applyQuaternion(B[CHEST].q).add(B[CHEST].p).sub(a.copy(AT.skull).applyQuaternion(B[HEAD].q));
    for (let i = 0; i < 2; i++) {
      const hip = hipAt.copy(AT.hip[i]).applyQuaternion(B[PELVIS].q).add(H), pole = kneePole(B[PELVIS].q, b.subVectors(ankle[i], hip), this.knee[i].value.x, c);
      this.#steady(i, pole, b, dt);
      const span = sqrt(SIZE.thigh ** 2 + SIZE.shin ** 2 + 2 * SIZE.thigh * SIZE.shin * cos(this.bend[i].value.x));
      const reach = (this.reach[i] = lerp(1, give2(hip.distanceTo(ankle[i]) / span), exact));
      middle(hip, ankle[i], pole, SIZE.thigh * reach, SIZE.shin * reach, joint);
      const shin = B[SHIN + 2 * i], thigh = B[THIGH + 2 * i];
      basis(b.subVectors(joint, ankle[i]), pole, shin.q);
      shin.p.copy(ankle[i]);
      basis(b.subVectors(hip, joint), pole, thigh.q);
      thigh.p.copy(joint).addScaledVector(ay, -SIZE.shin * reach);
      for (const [k, o] of [[2 * i, shin], [2 * i + 1, thigh]]) {
        if (this.laid) {
          q.copy(o.q).conjugate().multiply(this.lay[k]);
          this.twist[k] = 2 * atan2(q.y, q.w);
          if (abs(this.twist[k]) > Math.PI) this.twist[k] -= 2 * Math.PI * Math.sign(this.twist[k]);
        }
        if (abs(this.twist[k]) > 1e-4) o.q.multiply(q.setFromAxisAngle(b.set(0, 1, 0), this.twist[k]));
        this.twist[k] *= exp(-5 * dt);
      }
      const up = B[ARM + 2 * i], low = B[FORE + 2 * i], hand = B[HAND + i];
      shoulder.copy(AT.shoulder[i]).applyQuaternion(B[CHEST].q).add(B[CHEST].p);
      up.q.multiplyQuaternions(B[CHEST].q, this.arm[i].value);
      joint.set(0, -SIZE.arm, 0).applyQuaternion(up.q).add(shoulder);
      low.q.multiplyQuaternions(up.q, this.fore[i].value);
      wrist.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint);
      hand.q.multiplyQuaternions(low.q, this.hand[i].value);
      const firm = clamp(this.firm[i].value.x, 0, 1);
      const { swing, bend } = this.mend[i];
      swing.was.copy(swing.goal);
      bend.was.copy(bend.goal);
      swing.goal.set(0, 0, 0);
      bend.goal.set(0, 0, 0);
      if (firm > 1e-3 && this.wish) {
        // Close the last gap the way an arm does: bend the elbow to the distance, then swing the whole arm onto the line. It gets slow when straight.
        c.copy(this.wish.hold[i].p).sub(shoulder);
        b.subVectors(wrist, shoulder);
        const long = max(c.length(), 0.17), L = long > 0.5 ? 0.5 + 0.064 * (1 - exp(-(long - 0.5) / 0.064)) : long, more = clamp(flex(L) - flex(b.length()), -1.6, 1.6);
        q.setFromAxisAngle(a.set(0, 0, 1).applyQuaternion(up.q), more);
        r3.multiplyQuaternions(q, low.q);
        b.set(0, -SIZE.fore, 0).applyQuaternion(r3).add(joint).sub(shoulder).normalize();
        r3.setFromUnitVectors(b, c.normalize());
        between(ONE, r3, swing.goal).applyQuaternion(qi.copy(B[CHEST].q).conjugate()).clampLength(0, 1.3).multiplyScalar(firm);
        bend.goal.x = more * firm;
      }
      if (dt > 0) for (const o of [swing, bend]) {
        o.aim(dt, false);
        const n = Math.ceil(dt / STEP - 1e-6);
        for (let k = 1; k <= n; k++) o.step(dt / n, k / n, 1);
      }
      if (swing.value.lengthSq() + bend.value.lengthSq() > 1e-10) {
        const f = this.fore[i].value, flexNow = 2 * atan2(f.w < 0 ? -f.z : f.z, abs(f.w));
        q.setFromAxisAngle(a.set(0, 0, 1).applyQuaternion(up.q), clamp(bend.value.x, min(0, 0.06 - flexNow), max(0, 2.5 - flexNow)));
        low.q.premultiply(q);
        q.identity();
        turnBy(q, a.copy(swing.value).applyQuaternion(B[CHEST].q));
        up.q.premultiply(q);
        low.q.premultiply(q);
        joint.set(0, -SIZE.arm, 0).applyQuaternion(up.q).add(shoulder);
        wrist.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint);
        hand.q.multiplyQuaternions(low.q, this.hand[i].value);
      }
      // The snow carries a hand: it presses in a little, wrist or fingers, and then stays on top.
      let deep = 0;
      if (this.floor) {
        b.set(0, -0.17, 0).applyQuaternion(hand.q).add(wrist);
        deep = max(this.floor(wrist) + 0.03 - wrist.y, this.floor(b) - b.y); // the glove is three fingers thick
      }
      // Out of a fall a glove may still be pressed deep into it: it comes up out of the snow, not in one jump.
      if (this.laid) this.sunk[i] = max(deep, 0);
      deep -= this.sunk[i];
      this.sunk[i] *= exp(-12 * dt);
      if (deep > 0) {
        // The hand goes straight up to where the snow carries it; the elbow bends for that and the shoulder turns the rest.
        c.copy(wrist).sub(shoulder);
        const long = c.length();
        c.y += deep - 0.03 * (1 - exp(-deep / 0.03));
        q.setFromAxisAngle(a.set(0, 0, 1).applyQuaternion(up.q), clamp(flex(max(c.length(), 0.17)) - flex(long), -1.6, 1.6));
        low.q.premultiply(q);
        hand.q.premultiply(q);
        b.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint).sub(shoulder).normalize();
        q.setFromUnitVectors(b, c.normalize());
        up.q.premultiply(q);
        low.q.premultiply(q);
        hand.q.premultiply(q);
        joint.set(0, -SIZE.arm, 0).applyQuaternion(up.q).add(shoulder);
        wrist.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint);
      }
      if (this.floor) {
        // A straight arm he sinks onto would have to fold in no time: an elbow has its fastest, and the glove gives way for a moment.
        const now = up3(up.q, b).angleTo(up3(low.q, c)), most = ELBOW * dt, over = this.laid || dt <= 0 ? 0 : now - clamp(now, this.folded[i] - most, this.folded[i] + most);
        if (over) {
          q.setFromAxisAngle(a.crossVectors(c, b).normalize(), over);
          low.q.premultiply(q);
          hand.q.premultiply(q);
          wrist.set(0, -SIZE.fore, 0).applyQuaternion(low.q).add(joint);
        }
        this.folded[i] = now - over;
      }
      up.p.copy(joint).addScaledVector(b.set(0, 1, 0).applyQuaternion(up.q), -SIZE.fore);
      low.p.copy(wrist);
      hand.p.copy(wrist);
    }
    if (this.floor) {
      // The snow carries his seat, and his knees when he kneels: the hips come up with them.
      let deep = this.floor(H) + 0.125 - H.y;
      if (this.wish.knees > 0.5) for (let i = 0; i < 2; i++) {
        a.set(0, SIZE.shin, 0).applyQuaternion(B[SHIN + 2 * i].q).add(B[SHIN + 2 * i].p);
        deep = max(deep, this.floor(a) + 0.055 - max(0, -this.wish.board.p.y) - a.y);
      }
      if (this.laid) this.dug = max(deep, 0);
      this.dug *= exp(-9 * dt);
      this.heave += clamp(max(0, this.heave + deep - this.dug) - this.heave, -1 * dt, 1.4 * dt);
    }
    this.laid = false;
  }
}
// Tips and edges of the board, where it would cut into the snow.
const EDGES = [[0, 0.03, -0.77], [0, 0.03, 0.77], [-0.12, 0, -0.5], [-0.12, 0, 0.5], [0.12, 0, -0.5], [0.12, 0, 0.5]].map(p => new Vector3(...p));
const ONE = new Quaternion(), r2 = new Quaternion(), r3 = new Quaternion(), upper = new Quaternion(), lower = new Quaternion(), shift = new Vector3(), base = new Vector3(), shoulder = new Vector3(), wrist = new Vector3(), joint = new Vector3(), ankle = [new Vector3(), new Vector3()], boots = [0, 0], hipAt = new Vector3(), AXLE = new Vector3(0, 0, 1), LEG = new Vector3(sin(0.95), -cos(0.95), 0), AHEAD = new Vector3(cos(0.95), sin(0.95), 0), tip = new Quaternion();
/** Where a knee points, given as one angle: 0 is straight ahead of the hips, however the leg is swung.
 *  Measured from a leg half lifted, the middle of what a hip can do, so the one direction where it would flip lies far behind the back. */
function kneePole(pelvis, leg, angle, out) {
  tip.setFromUnitVectors(LEG, a.copy(leg).applyQuaternion(qi.copy(pelvis).conjugate()).normalize());
  return out.copy(AHEAD).multiplyScalar(cos(angle)).setZ(sin(angle)).applyQuaternion(tip).applyQuaternion(pelvis);
}
function swivel(pelvis, leg, pole) {
  qi.copy(pelvis).conjugate();
  tip.setFromUnitVectors(LEG, d.copy(leg).applyQuaternion(qi).normalize()).conjugate();
  d.copy(pole).applyQuaternion(qi).applyQuaternion(tip);
  return atan2(d.z, d.dot(AHEAD));
}
/** child seen from parent */
export const rel = (parent, child, out) => out.multiplyQuaternions(qi.copy(parent).conjugate(), child);
const up3 = (q, out) => out.set(0, 1, 0).applyQuaternion(q);
const flex = L => acos(clamp((L * L - SIZE.arm ** 2 - SIZE.fore ** 2) / (2 * SIZE.arm * SIZE.fore), -1, 1));
/** The stretch a walking leg may show: free around 1, ever stiffer towards 8 percent. */
const give2 = x => 1 + 0.085 * Math.tanh((x - 1) / 0.085);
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
