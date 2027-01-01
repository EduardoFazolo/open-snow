// Skis on foot: out of the bindings (the point of a pole on the heel, the boot comes up), on to the shoulder, off it on to the snow, and in again, toe first, heel down.
// Everything is laid over whatever stance the body is in, so it begins and ends in the middle of one. The frame looks along the skis: +x to the tips, +z to his right.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { clamp } from './carrier.js';

const { smoothstep: smooth, lerp } = MathUtils, { min, sin, atan2, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), ONE = new Quaternion(), NIL = new Vector3();
const V = () => new Vector3(), Q = () => new Quaternion(), about = (axis, angle) => Q().setFromAxisAngle(axis, angle);
const a = V(), b = V(), c = V(), d = V(), q = Q(), q2 = Q(), q3 = Q(), face = Q(), R = Q(), T = Q();
/** s: from the first boot lifted to both heels clicked down; how long he lays them down before; and out again until he bends for them. */
export const STEP = 1.15, LAY = 0.85, IN = LAY + STEP, OUT = 1.3;
/** A ski boot's sole over the ski it stands on, m: beside it, on the snow, the foot is that much lower. */
export const SOLE_AT = 0.035;
/** Part of one boot's movement: the heel is down. */
export const CLICK = 0.88;
/** s after he lifts the pole over a binding: it opens. */
export const OPENS = 0.3;
/** s one boot is in the air on its way out, and when he turns to the second binding: the first boot stands by then, and the second when he is done. */
const SWINGS = 0.47;
export const SECOND = OUT - OPENS - SWINGS;
/** The turn a pair of skis is written with, as a board is: its tips along -z. */
export const ALONG = about(Y, -PI / 2);

// ---- the pair in one hand: base to base, the bindings out to both sides
const NOSE = about(Y, PI / 2), OVER = about(X, PI);
/** Ski i of a pair that is held at B. */
export function paired(i, B, p, turn) {
  turn.copy(B.q).multiply(NOSE);
  if (!i) turn.multiply(OVER);
  p.set(0, i ? 0.002 : -0.002, 0).applyQuaternion(B.q).add(B.p);
}
/** Pole i standing against the pair, its point where the tails are: p the fist, `turn` as src/motion/ski.js turns a pole. */
export function leaning(i, B, p, turn) {
  p.set(i ? 0.074 : -0.074, 0, -0.318).applyQuaternion(B.q).add(B.p);
  turn.copy(B.q).multiply(UP);
}
const UP = about(X, -PI / 2);
/** Both poles in his left hand, held where they weigh the same before and behind it: this far below the grips. */
export const MIDDLE = 0.43;
/** On his right shoulder: tips forward and down, the bindings behind it. */
const RESTS = 0.42, TIPS = about(Z, -0.32).multiply(about(Y, -0.04)).multiply(Q().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0))));
/** at: the top of the shoulder, turn: which way his shoulders look. */
export function shouldered(at, turn, B) {
  B.q.copy(turn).multiply(TIPS);
  B.p.set(-0.05, 0, RESTS).applyQuaternion(B.q).add(at);
}
/** Where the right hand has them, `far` metres before the bindings: the palm on the outer one, the fingers over the edges. */
const FIST = Q().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(-0.468, 0, 0.884), new Vector3(0.884, 0, 0.468), new Vector3(0, 1, 0)));
export const HOLDS_AT = 0.8;
export function handOn(B, far, p, turn) {
  p.set(0.075, 0.042, 0.04 - far).applyQuaternion(B.q).add(B.p);
  turn?.copy(B.q).multiply(FIST);
}

// ---- steps
/** Upright and turned that far, in a frame that lies on a slope (`frame.up`: where up is in it). */
const upright = (yaw, frame) => (R.setFromAxisAngle(Y, yaw), frame && R.premultiply(T.setFromUnitVectors(Y, frame.up)), R);
/** The body of a stance, not its feet: turned about its middle, then moved. */
function moved(w, at, yaw, frame) {
  R.setFromAxisAngle(frame?.up ?? Y, yaw);
  for (const o of [w.hips, w.wrist[0], w.wrist[1]]) o.applyQuaternion(R).add(at);
  for (const o of [w.pelvis, w.chest, w.head]) o.premultiply(R);
  for (const o of [...w.elbow, ...w.knee]) o.applyQuaternion(R);
}
/** Boot i there in the frame: by its place in the world, where the frame is known, else by the board he is not on. */
function puts(w, i, p, turn, frame) {
  const F = w.foot[i];
  F.free = !!frame;
  if (frame) return void (F.p.copy(p).applyQuaternion(frame.q).add(frame.p), F.q.multiplyQuaternions(frame.q, turn));
  q3.copy(w.board.q).conjugate();
  F.p.copy(p).sub(w.board.p).applyQuaternion(q3);
  F.q.multiplyQuaternions(q3, turn);
}
const looksDown = (w, much) => (w.head.multiply(T.setFromAxisAngle(Z, -0.42 * much)), w.chest.multiply(T.setFromAxisAngle(Z, -0.1 * much)));
const HERE = { p: NIL, yaw: 0 };

/**
 * Boots into bindings. w: the wish so far, a stance over 0 with his chest along +x of the frame; k: seconds since he lifted the first boot.
 * lies(i, p, q): ski i in the frame. from: where his boots stand, [{ p, q }] in the frame. first: which foot steps first. stood: { p, yaw }, where and which way he stood. Afterwards he stands on them, looking along them.
 */
export function stepIn(w, k, lies, from, first, stood = HERE, frame = null) {
  const done = smooth(k, 0.05, 0.85 * STEP), other = 1 - first;
  lies(0, a, q); lies(1, b, q2);
  const mid = c.lerpVectors(a, b, 0.5);
  d.copy(X).applyQuaternion(face.copy(q).slerp(q2, 0.5)); // which way he will look
  w.board.p.lerp(mid, done); // the place between his boots goes with them
  moved(w, a.lerpVectors(stood.p, mid, done), lerp(stood.yaw, atan2(-d.z, d.x), done), frame);
  for (let i = 0; i < 2; i++) {
    const t0 = i === first ? 0 : 0.46 * STEP, long = 0.54 * STEP, t = clamp((k - t0) / long, 0, 1);
    lies(i, a, q);
    const go = smooth(t, 0.02, 0.66), toe = smooth(t, 0.3, 0.62) * (1 - smooth(t, 0.74, 0.9)), up = sin(PI * clamp(t / 0.74, 0, 1));
    // The boot comes from a little behind, its toe down; it slides under the toe piece, then the heel goes down.
    b.set(-0.05 * (1 - smooth(t, 0.55, 0.74)), 0, 0).applyQuaternion(q).add(a);
    a.copy(from[i].p).lerp(b, go);
    a.y += 0.13 * up + 0.035 * toe;
    q2.copy(from[i].q).slerp(face.copy(q).multiply(T.setFromAxisAngle(Z, -0.42)), smooth(t, 0.05, 0.4)).slerp(q, smooth(t, 0.74, 0.88));
    puts(w, i, a, q2, frame);
    if (i === first) STEPS.a = t; else STEPS.b = t;
  }
  // The weight goes to the leg that stands, and with him over the skis.
  const on1 = sin(PI * STEPS.a), on2 = sin(PI * STEPS.b);
  lies(first, a, q); lies(other, b, q);
  w.hips.addScaledVector(c.subVectors(from[other].p, stood.p), 0.22 * on1).addScaledVector(b.sub(a), -0.315 * on2);
  w.hips.y += 0.07 * smooth(k, 0, 0.35) - 0.04 * on1 - 0.03 * on2; // on his boots he stands taller than on a board
  looksDown(w, smooth(k, 0, 0.2) * (1 - smooth(k, STEP - 0.3, STEP))); // he looks where he steps
  return min(1, k / STEP);
}
const STEPS = { a: 0, b: 0 };

/** Out of them: the point of the pole on the heel piece, the boot comes up heel first and steps beside the skis, then the other. to: where the boots go, [{ p, q }] in the frame. asks: what the poles are asked for (src/motion/ski.js). */
export function stepOut(w, k, lies, to, first, frame, asks) {
  const done = smooth(k, 0.2, 0.92 * OUT);
  a.lerpVectors(to[0].p, to[1].p, 0.5).multiplyScalar(done);
  moved(w, a, 0, frame);
  for (let i = 0; i < 2; i++) {
    const t = k - (i === first ? 0 : SECOND), s = 2 * i - 1, press = smooth(t, i === first ? 0 : -0.16, 0.2) * (1 - smooth(t, OPENS, OPENS + 0.12)), u = clamp((t - OPENS) / SWINGS, 0, 1);
    lies(i, a, q);
    const heel = smooth(u, 0, 0.25) * (1 - smooth(u, 0.4, 0.85));
    c.copy(a).lerp(to[i].p, smooth(u, 0.12, 0.9));
    c.y += 0.14 * sin(PI * clamp(u, 0, 1)) + 0.03 * heel;
    q2.copy(q).slerp(to[i].q, smooth(u, 0.2, 0.9)).multiply(T.setFromAxisAngle(Z, -0.38 * heel));
    puts(w, i, c, q2, frame);
    if (press > 0.001) {
      b.set(-0.235, 0.05, 0).applyQuaternion(q).add(a);
      asks[i].at.copy(b).applyQuaternion(frame.q).add(frame.p);
      asks[i].firm = press;
      // the fist before his ribs, no higher: the higher that ski, the more the pole leans
      const steep = min(1, (1.06 - b.dot(frame.up)) / 1.09);
      w.wrist[i].lerp(b.addScaledVector(frame.up, 1.09 * steep).add(c.set(1.09 * Math.sqrt(1 - steep * steep), 0, 0.1 * s)), press);
    }
    // on the leg that stands
    w.hips.z -= 0.05 * s * sin(PI * u) * (1 - 0.5 * done);
  }
  w.hips.y += 0.05 * done;
  looksDown(w, 1.1 * smooth(k, 0, 0.2) * (1 - smooth(k, OUT - 0.25, OUT + 0.1)));
}

/** How far before the bindings his hand has the pair, t s after he began to lay it down: it slides back to where they balance. */
export const reaches = t => lerp(HOLDS_AT, 0.2, smooth(t, 0.1, 0.5));

/** Off the shoulder and on to the snow beside him, before he steps in. t: s; from: where he had them, as a pair, in the frame; B: where the pair really is; at: between the two places they get. */
export function layDown(w, t, from, B, at, boots, stood, frame) {
  const down = smooth(t, 0.06, 0.72), low = smooth(t, 0.08, 0.5) * (1 - smooth(t, 0.72, LAY + 0.3)), way = sin(PI * down), gone = smooth(t, 0.6, 0.78);
  upright(stood.yaw, frame);
  w.board.p.lerpVectors(from.p, at, down).add(a.set(0.3, 0.06, 0).applyQuaternion(R).multiplyScalar(way));
  w.board.q.copy(from.q).slerp(ALONG, down);
  if (t < LAY) {
    moved(w, stood.p, stood.yaw, frame);
    for (let i = 0; i < 2; i++) puts(w, i, boots[i].p, boots[i].q, frame);
  }
  if (low > 0.001) {
    // Folded at the hips over them, towards the side they come to lie on.
    b.subVectors(at, stood.p).setY(0);
    upright(t < LAY ? stood.yaw : 0, frame);
    w.hips.add(a.set(-0.16, -0.3, 0).applyQuaternion(R).multiplyScalar(low)).addScaledVector(b, 0.12 * low);
    const side = clamp(b.applyQuaternion(q.copy(R).conjugate()).z * 1.1, -0.45, 0.45);
    w.pelvis.slerp(q.copy(R).multiply(T.setFromAxisAngle(X, 0.4 * side)).multiply(T.setFromAxisAngle(Z, -0.6)), low);
    w.chest.slerp(q.copy(R).multiply(T.setFromAxisAngle(X, side)).multiply(T.setFromAxisAngle(Z, -1.12)), low);
    looksDown(w, 0.6 * low);
    // the left hand rests on its knee, the poles level in it
    if (t < LAY) w.wrist[0].lerp(a.set(0.2, 0.62, -0.3).applyQuaternion(R).add(stood.p), low);
    if (gone) w.wrist[1].lerp(a.set(0.36, 0.6, 0.26).applyQuaternion(R).add(t < LAY ? stood.p : w.board.p), low * gone); // the other one comes up over its knee
    w.elbow[0].lerp(a.set(-0.7, -0.1, -0.7).applyQuaternion(R), low);
  }
  const hangs = 1 - smooth(t, LAY + 0.1, LAY + 0.6);
  w.hand[0].slerp(q.setFromAxisAngle(Y, -0.24), hangs);
  const has = 1 - gone, far = reaches(t);
  if (has > 0.001) {
    handOn(w.board, far, c);
    w.wrist[1].lerp(c, has);
    w.curl[1] = lerp(w.curl[1], 0.9, has);
    handOn(B, far, w.hold[1].p, w.hold[1].q);
    w.hold[1].firm = 1 - smooth(t, 0.5, 0.7);
  }
}
