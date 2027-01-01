// A falling snowboarder: 17 heavy segments, human joints, soft snow. Rigid bodies solved by position with many tiny steps (XPBD,
// Mueller et al. 2020). Everything that decides the fall happens on a fixed 1/960 s clock, so the frame rate cannot change it; the
// picture is blended between two ticks. Nothing here bounces: limits, snow and body contacts only ever take motion away.
import { Vector3, Quaternion } from 'three';
import { under } from '../surface/surface.js';
import {
  BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, SEGMENTS, AT, STANCE, MASS, PART, LIMIT, makeBody,
} from './skeleton.js';

const H = 1 / 960,
  G = 9.81,
  VMAX = 70, // m/s and rad/s nobody survives; only a guard
  WMAX = 60,
  FRESH = 8, // ticks between two looks at the ground under a point
  AGAIN = 58, // ticks (60 ms) before the same part can hit again
  YANK = 0.08, // rad a limit takes back in one tick at most
  FLIP = 0.15, // rad: further past a limit than anything can turn in one tick
  BLOW = 48; // ticks (50 ms) a hit may take

// ---------------------------------------------------------------- the body
/** Middle of weight and size of the box (x, y, z) each segment turns like, in its own frame. */
const SOLID = {
  [BOARD]: [0, 0.01, 0, 0.25, 0.02, 1.5],
  [PELVIS]: [-0.01, 0.02, 0, 0.22, 0.2, 0.32],
  [BELLY]: [-0.01, 0.165, 0, 0.22, 0.18, 0.3],
  [CHEST]: [-0.005, 0.36, 0, 0.23, 0.32, 0.36],
  [HEAD]: [0, 0, 0, 0.25, 0.26, 0.21],
};
for (let i = 0; i < 2; i++) {
  SOLID[FOOT + i] = [0.03, 0.06, 0, 0.3, 0.13, 0.11];
  SOLID[SHIN + 2 * i] = [0, 0.24, 0, 0.12, 0.42, 0.12];
  SOLID[THIGH + 2 * i] = [0, 0.66, 0, 0.16, 0.44, 0.16];
  SOLID[FORE + 2 * i] = [0, 0.155, 0, 0.09, 0.27, 0.09];
  SOLID[ARM + 2 * i] = [0, 0.44, 0, 0.11, 0.3, 0.11];
  SOLID[HAND + i] = [0, -0.08, 0, 0.06, 0.18, 0.09];
}
/** What touches the snow: segment, place, radius (jacket and helmet included), area it presses with. */
const POINTS = [
  [BOARD, 0, -0.035, -0.77, 0.01, 0.03],
  [BOARD, 0, -0.035, 0.77, 0.01, 0.03],
];
for (const s of [-1, 1]) {
  for (const z of [-0.56, 0, 0.56]) POINTS.push([BOARD, s * 0.126, 0.022, z, 0.01, 0.045]);
  POINTS.push([BOARD, 0, 0.022, s * 0.28, 0.01, 0.045]);
}
for (let i = 0; i < 2; i++) {
  const s = i * 2 - 1;
  POINTS.push(
    [FOOT + i, -0.09, 0.08, 0, 0.065, 0.012],
    [FOOT + i, 0.13, 0.066, 0, 0.05, 0.012],
    [SHIN + 2 * i, -0.01, 0.22, 0, 0.065, 0.02],
    [SHIN + 2 * i, 0.01, 0.42, 0, 0.07, 0.016],
    [THIGH + 2 * i, 0, 0.6, 0, 0.085, 0.03],
    [THIGH + 2 * i, -0.01, 0.78, s * 0.01, 0.095, 0.03],
    [PELVIS, -0.05, 0, s * 0.075, 0.11, 0.035],
    [CHEST, -0.03, 0.34, s * 0.08, 0.11, 0.035],
    [CHEST, 0, 0.44, s * 0.15, 0.085, 0.025],
    [ARM + 2 * i, 0, 0.27, 0, 0.05, 0.01],
    [ARM + 2 * i, 0, 0.42, 0, 0.055, 0.015],
    [FORE + 2 * i, 0, 0.12, 0, 0.045, 0.014],
    [HAND + i, 0, -0.06, 0, 0.045, 0.012],
    [HAND + i, 0, -0.14, 0, 0.03, 0.008],
  );
}
POINTS.push(
  [PELVIS, 0.03, 0.03, 0, 0.1, 0.035],
  [BELLY, -0.03, 0.17, 0, 0.11, 0.035],
  [BELLY, 0.02, 0.17, 0, 0.11, 0.035],
  [CHEST, 0.03, 0.33, 0, 0.115, 0.045],
  [HEAD, 0.015, 0, 0, 0.13, 0.03],
  [HEAD, -0.02, 0.01, 0, 0.13, 0.03],
  [HEAD, 0.06, -0.09, 0, 0.06, 0.01],
);
// Rubbing on groomed snow: slick jacket, slicker helmet, boots and gloves that dig in.
for (const t of POINTS) t.push(t[0] === HEAD ? 0.22 : t[0] === 1 || t[0] === 2 || t[0] >= HAND && t[0] <= HAND + 1 ? 0.5 : 0.33);
const AREA = POINTS.reduce((s, p) => s + p[5], 0);
// Skis on his boots, until the bindings open: tip and tail of each, 0.9 m of lever before the foot and 0.8 m behind it.
const SKIS = POINTS.length, SKI_KG = 2.7;
for (let i = 0; i < 2; i++) POINTS.push([FOOT + i, 0.88, 0.045, 0, 0.012, 0.03, 0.14], [FOOT + i, -0.78, 0.022, 0, 0.012, 0.03, 0.14]);
const NP = POINTS.length;

/** The body against itself: balls (segment, place, radius) against rounded bars (segment, middle, along y or z, half length, radius). */
const BALLS = [],
  BARS = [
    [PELVIS, -0.01, 0.02, 0, 2, 0.06, 0.105],
    [BELLY, 0, 0.17, 0, 2, 0.05, 0.105],
    [CHEST, 0, 0.35, 0, 2, 0.05, 0.105],
    [HEAD, 0, 0, 0, 1, 0, 0.125],
    [THIGH, 0, 0.64, 0, 1, 0.15, 0.075],
    [THIGH + 2, 0, 0.64, 0, 1, 0.15, 0.075],
    [SHIN + 2, 0, 0.22, 0, 1, 0.16, 0.055],
    [BOARD, 0, 0, 0, 3, 0, 0], // a plate
  ],
  PAIRS = [];
for (let i = 0; i < 2; i++) {
  const n = BALLS.length;
  BALLS.push(
    [ARM + 2 * i, 0, 0.27, 0, 0.05],
    [FORE + 2 * i, 0, 0.11, 0, 0.045],
    [HAND + i, 0, -0.07, 0, 0.045],
    [THIGH + 2 * i, 0, 0.43, 0, 0.065],
    [THIGH + 2 * i, 0, 0.62, 0, 0.075],
  );
  for (let k = 0; k < 3; k++) for (const bar of [0, 1, 2, 3]) PAIRS.push([n + k, bar]);
  for (const k of [1, 2]) PAIRS.push([n + k, 4], [n + k, 5]);
  PAIRS.push([n + 3, 1], [n + 3, 2], [n + 3, 3], [n + 4, 2], [n + 3, 5 - i], [n + 2, 7], [n, 7]);
}
PAIRS.push([4, 5]);
BALLS.push([SHIN, 0, 0.24, 0, 0.055], [PELVIS, -0.02, 0, 0, 0.1], [CHEST, 0, 0.36, 0, 0.11], [HEAD, 0, 0, 0, 0.125]);
PAIRS.push([10, 6], [11, 7], [12, 7], [13, 7]);
const NB = BALLS.length,
  NX = PAIRS.length;

const v3 = (x, y, z) => ({ x, y, z });
const LEG = v3(0, 0.86, 0),
  KNEE = v3(0, 0.42, 0),
  TOP = v3(0, 0.57, 0),
  ELBOW = v3(0, 0.27, 0),
  ZERO = v3(0, 0, 0),
  S = LIMIT.spine,
  N = LIMIT.neck,
  L = LIMIT.hip;
// Joints, parent to child. `z` is [most negative, most positive] turn about Z, `x` about X, `twist` about the length.
// A hinge turns about Z by `side` * angle in `range`; `off` is how far it may stand out of its plane.
// rest: where a limp joint wants to be (turn about Z); k: how much it wants it, Nm/rad (boots are stiff, muscles have some tone);
// damp, Nm s/rad, and dry, Nm: flesh and clothes; max: the torque a strong person has there, Nm.
const JOINTS = [
  { a: PELVIS, b: BELLY, la: AT.lumbar, lb: AT.lumbar, z: [-S.bend / 2, S.back / 2], x: [-S.side / 2, S.side / 2], twist: S.twist / 2, rest: -0.12, k: 70, damp: 9, dry: 5, max: 260 },
  { a: BELLY, b: CHEST, la: AT.thoracic, lb: AT.thoracic, z: [-S.bend / 2, S.back / 2], x: [-S.side / 2, S.side / 2], twist: S.twist / 2, rest: -0.12, k: 70, damp: 9, dry: 5, max: 260 },
  { a: CHEST, b: HEAD, la: AT.neck, lb: AT.skull, z: [-N.bend, N.back], x: [-N.side, N.side], twist: N.twist, rest: -0.15, k: 14, damp: 1.6, dry: 1, max: 45 },
];
for (let i = 0; i < 2; i++) {
  const out = i ? [-2.4, 0.7] : [-0.7, 2.4]; // an arm lifts far out and only a little across the chest
  JOINTS.push(
    { a: CHEST, b: ARM + 2 * i, la: AT.shoulder[i], lb: TOP, z: [-0.95, 2.6], x: out, twist: 1.3, free: true, rest: 0.35, k: 6, damp: 1.6, dry: 1.2, max: 80 },
    { a: ARM + 2 * i, b: FORE + 2 * i, la: ELBOW, lb: ELBOW, side: 1, range: LIMIT.elbow, off: 0.26, rest: 0.6, k: 4, damp: 0.7, dry: 0.7, max: 65 },
    { a: FORE + 2 * i, b: HAND + i, la: ZERO, lb: ZERO, z: [-1.1, 1.1], x: [-1.1, 1.1], twist: 1.4, rest: 0, k: 1.2, damp: 0.25, dry: 0.15, max: 12 },
    { a: PELVIS, b: THIGH + 2 * i, la: AT.hip[i], lb: LEG, z: [-L.back, L.bend], x: [-L.side, L.side], twist: L.twist, rest: 0.5, k: 14, damp: 6, dry: 4, max: 230 },
    { a: THIGH + 2 * i, b: SHIN + 2 * i, la: KNEE, lb: KNEE, side: -1, range: LIMIT.knee, off: 0.26, rest: -0.7, k: 12, damp: 3.5, dry: 2.5, max: 200 },
    { a: SHIN + 2 * i, b: FOOT + i, la: ZERO, lb: AT.ankle, z: [-0.3, 0.65], x: [-0.35, 0.35], twist: 0.35, rest: 0.18, k: 160, damp: 12, dry: 3, max: 150 },
  );
}
const NJ = JOINTS.length;
const KINDS = [...new Set(Object.values(PART))],
  NK = KINDS.length;

// ---------------------------------------------------------------- the snow
const mix = (a, b, t) => a * (b / a) ** t; // between two sizes that differ tenfold
const bare = rock => Math.min(1, 2.6 * rock);
/** The deepest a body can press into the ground, metres. */
export const sinkLimit = (groomed, rock) => mix(0.15, 0.018, groomed) * (1 - bare(rock));

const quick = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const K = new Float64Array(6); // scratch: how easily a joint gives, 3 x 3
const V = new Vector3(),
  U = new Vector3(),
  Q = new Quaternion();

export class Ragdoll {
  active = false;
  /** ({ point, normal, force N s, speed m/s, part, material }) for every new hit. The object is reused. */
  onContact = null;
  /** (x, y, z, radius, out) => boolean, out = { nx, ny, nz, depth, material }: trees and houses. */
  obstacles = null;
  /** How much the snow holds a sliding body back; 1 is real. */
  grip = 1;
  center = new Vector3();
  velocity = new Vector3();
  /** Motion energy, J per kg. Under about 0.01 it lies still. */
  energy = 0;
  out = makeBody();
  velocities = Array.from({ length: 29 }, () => ({ v: new Vector3(), w: new Vector3() }));
  slide = { speed: 0, area: 0, material: 'piste', point: new Vector3() };

  constructor(ground) {
    this.ground = ground;
    const f = n => new Float64Array(n),
      B = SEGMENTS.length;
    this.marks = Array.from({ length: NP }, () => ({ point: new Vector3(), radius: 0, depth: 0, speed: 0, segment: 0 }));
    this.marks.count = 0;
    this.slot = new Int32Array(29).fill(-1); // segment -> body
    this.seg = new Int32Array(B);
    this.count = 0;
    // place, turn, speed, spin; the same one tick ago; weight; inverse inertia in the body and (6 numbers) in the world
    this.p = f(3 * B), this.q = f(4 * B), this.v = f(3 * B), this.w = f(3 * B);
    this.p0 = f(3 * B), this.q0 = f(4 * B);
    this.m = f(B), this.im = f(B), this.ib = f(3 * B), this.j = f(6 * B), this.com = f(3 * B);
    this.dp = f(3 * B), this.pose = f(7 * B);
    this.weld = { p: [new Vector3(), new Vector3()], q: [new Quaternion(), new Quaternion()] }; // boots on the board
    // joints
    this.ja = new Int32Array(NJ), this.jb = new Int32Array(NJ), this.la = f(3 * NJ), this.lb = f(3 * NJ);
    this.rest = f(4 * NJ), this.want = f(4 * NJ), this.power = f(NJ), this.damp = f(NJ), this.over = f(2 * NJ);
    JOINTS.forEach((j, i) => ((this.rest[4 * i + 2] = Math.sin(j.rest / 2)), (this.rest[4 * i + 3] = Math.cos(j.rest / 2))));
    // points on the snow
    this.pb = new Int32Array(NP), this.pl = f(3 * NP), this.plane = f(4 * NP), this.bed = f(NP), this.sink = f(NP);
    this.p1 = f(NP), this.p2 = f(NP), this.soft = f(NP), this.mu = f(NP), this.mat = new Uint8Array(NP);
    this.last = new Int32Array(NP), this.deep = f(NP), this.firm = f(NP).fill(-1), this.into = f(NP);
    this.kind = Int32Array.from(POINTS, p => KINDS.indexOf(PART[p[0]]));
    // the body on itself
    this.bb = new Int32Array(NB), this.bl = f(3 * NB), this.bw = f(3 * NB);
    this.rb = new Int32Array(BARS.length), this.rl = f(3 * BARS.length), this.lap = f(NX);
    // hits being added up, one per part
    this.hitOn = new Uint8Array(NK), this.hitAt = new Int32Array(NK), this.hitLast = new Int32Array(NK);
    this.hitForce = f(NK), this.hitPeak = f(NK), this.hitSpeed = f(NK), this.hitPoint = f(6 * NK), this.hitMat = Array(NK).fill('piste');
    this.hit = { point: new Vector3(), normal: new Vector3(), force: 0, speed: 0, part: '', material: '' };
    this.touch = { nx: 0, ny: 1, nz: 0, depth: 0, material: 'tree' };
    // outside hands
    this.pull = f(B), this.pullP = new Uint8Array(B), this.pullQ = new Uint8Array(B);
    this.from = f(7 * B), this.to = f(7 * B), this.pulls = 0;
  }

  /** Take over from a moving body: `body` now and `before`, `dt` seconds earlier. vel: move the whole at this speed instead.
   *  bare: no board under his boots. skis: a ski under each boot instead of the board (`open` lets one go). spin: extra turn about the middle of weight. impulse: a Vector3 (N s on the whole) or { segment, point, impulse }. */
  start(body, before, dt, { strapped = true, bare = false, skis = false, vel = null, spin = null, impulse = null } = {}) {
    this.strapped = strapped &&= !skis;
    this.apart = skis; // two feet that go their own ways; the place of the board lies between them
    this.shod = [skis, skis];
    this.bare = bare; // his legs are held together by the cloth between them, there is no board that could touch anything
    this.slot.fill(-1);
    const list = SEGMENTS.filter(s => (strapped ? s !== 1 && s !== 2 : s !== BOARD));
    const n = (this.count = list.length);
    list.forEach((s, i) => ((this.slot[s] = i), (this.seg[i] = s)));
    const { p, q, v, w, com, weld } = this;
    this.pull.fill(0), (this.pulls = 0), this.power.fill(0), this.over.fill(0), this.lap.fill(0);
    this.hitOn.fill(0), this.hitAt.fill(-1000), this.last.fill(-1000), this.bed.fill(0), this.into.fill(0);
    this.lead = this.calm = 0;
    this.tense = false;
    this.tick = 0;
    this.near = false;
    if (strapped)
      for (let i = 0; i < 2; i++) {
        // the boots stay where the animation had them, unless that is no binding
        Q.copy(body[BOARD].q).invert();
        weld.p[i].copy(body[FOOT + i].p).sub(body[BOARD].p).applyQuaternion(Q);
        weld.q[i].copy(Q).multiply(body[FOOT + i].q).normalize();
        if (!(weld.p[i].distanceTo(AT.binding[i]) < 0.03)) weld.p[i].copy(AT.binding[i]);
        Q.set(0, Math.sin(STANCE[i] / 2), 0, Math.cos(STANCE[i] / 2));
        if (!(weld.q[i].angleTo(Q) < 0.4)) weld.q[i].copy(Q);
      }
    dt = Math.max(dt || 0, 1e-4);
    for (let b = 0; b < n; b++) {
      const s = list[b];
      this.#weigh(b, s);
      const c = V.fromArray(com, 3 * b),
        now = body[s],
        was = before?.[s] ?? now;
      Q.copy(now.q).normalize().toArray(q, 4 * b);
      const x = c.clone().applyQuaternion(Q).add(now.p);
      x.toArray(p, 3 * b);
      const d = Q.clone().multiply(was.q.clone().normalize().invert());
      const o = x.clone().sub(c.applyQuaternion(was.q).add(was.p)).divideScalar(dt);
      o.clampLength(0, VMAX).toArray(v, 3 * b);
      if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
      const sin = Math.hypot(d.x, d.y, d.z),
        rate = sin > 1e-9 ? Math.min((2 * Math.atan2(sin, d.w)) / dt, WMAX) / sin : 0;
      (w[3 * b] = d.x * rate), (w[3 * b + 1] = d.y * rate), (w[3 * b + 2] = d.z * rate);
      for (let k = 0; k < 3; k++) (p[3 * b + k] = finite(p[3 * b + k])), (v[3 * b + k] = finite(v[3 * b + k])), (w[3 * b + k] = finite(w[3 * b + k]));
      if (!(Math.abs(q[4 * b] + q[4 * b + 1] + q[4 * b + 2] + q[4 * b + 3]) < 5)) q.set([0, 0, 0, 1], 4 * b);
    }
    this.#attach();
    // Close gaps and learn what is already bent too far: that eases back slowly instead of being thrown back.
    this.#turnWeights();
    this.learn = true;
    this.#joints();
    for (let i = 0; i < 40; i++) this.#joints();
    this.learn = false;
    this.#measure();
    const c = this.center.clone(),
      gone = this.velocity.clone();
    for (let b = 0; b < n; b++) {
      const r = new Vector3().fromArray(p, 3 * b).sub(c),
        a = new Vector3().fromArray(v, 3 * b);
      if (vel) a.add(vel).sub(gone);
      if (spin) {
        a.add(r.cross(spin).negate());
        (w[3 * b] += spin.x), (w[3 * b + 1] += spin.y), (w[3 * b + 2] += spin.z);
      }
      if (impulse?.isVector3) a.addScaledVector(impulse, 1 / this.mass);
      a.toArray(v, 3 * b);
    }
    if (impulse?.impulse) this.push(impulse.segment, impulse.point, impulse.impulse);
    this.p0.set(p), this.q0.set(q);
    this.active = true;
    // Snow already under the body is pressed; only what comes after is a hit.
    for (let k = 0; k < NP; k++) if (this.pb[k] >= 0) this.#look(k, true);
    this.#overlaps(true);
    this.#show();
    return this;
  }

  stop() {
    this.active = false;
  }
  /** A binding opens: from here this leg is only as long as its boot. */
  open(i) {
    if (!this.shod[i]) return;
    this.shod[i] = false;
    const b = this.slot[FOOT + i];
    this.mass -= this.m[b];
    this.#weigh(b, FOOT + i);
    this.mass += this.m[b];
    for (let k = 0; k < 2; k++) this.pb[SKIS + 2 * i + k] = -1;
  }

  /** The body tries to take this shape: target[child] seen from target[parent]. strength 0..1, perSegment: factors by child bone number. */
  setMuscle(target, strength = 0, perSegment = null) {
    this.tense = false;
    for (let i = 0; i < NJ; i++) {
      const j = JOINTS[i],
        s = target ? strength * (perSegment ? (perSegment[j.b] ?? 1) : 1) : 0;
      this.power[i] = Math.min(Math.max(finite(s), 0), 1);
      if (this.power[i] > 0.02) (this.tense = true), (this.calm = 0);
      if (this.power[i] > 0) Q.copy(target[j.a].q).invert().multiply(target[j.b].q).normalize().toArray(this.want, 4 * i);
    }
  }

  /** An outside hand on one segment: pulls its origin to a place and/or its turn, softly up to exactly (1). 0 lets go. Call each frame
   *  before step(); the hand travels from the last place to this one during the step. Boots on a board are guided by the board. */
  guide(segment, position, quaternion, strength = 0) {
    if (this.apart && segment === BOARD) {
      for (let i = 0; i < 2; i++) this.guide(FOOT + i, position && quaternion ? U.set(0, 0, i ? 0.15 : -0.15).applyQuaternion(quaternion).add(position) : position, quaternion, strength);
      return;
    }
    const b = this.slot[segment];
    if (b < 0) return;
    const on = strength > 0 && !!(position || quaternion),
      { from, to } = this,
      o = 7 * b,
      was = this.pull[b] > 0;
    this.pulls += on - was;
    if (on) this.calm = 0;
    this.pull[b] = on ? Math.min(strength, 1) : 0;
    const hadP = was && this.pullP[b],
      hadQ = was && this.pullQ[b];
    this.pullP[b] = on && position ? 1 : 0;
    this.pullQ[b] = on && quaternion ? 1 : 0;
    if (this.pullP[b]) {
      position.toArray(to, o);
      if (!hadP) position.toArray(from, o);
    }
    if (this.pullQ[b]) {
      quaternion.toArray(to, o + 3);
      if (!hadQ) quaternion.toArray(from, o + 3);
    }
  }

  /** Hit one segment at a world point, N s. */
  push(segment, point, impulse) {
    if (this.apart && segment === BOARD) {
      U.copy(impulse).multiplyScalar(0.5);
      for (let i = 0; i < 2; i++) this.push(FOOT + i, null, U);
      return;
    }
    let b = this.slot[segment];
    if (b < 0 && this.strapped && (segment === 1 || segment === 2)) b = this.slot[BOARD];
    if (b < 0) return;
    this.calm = 0;
    const { p, v, w, im, j } = this,
      a = 3 * b,
      o = 6 * b;
    const rx = point ? point.x - p[a] : 0,
      ry = point ? point.y - p[a + 1] : 0,
      rz = point ? point.z - p[a + 2] : 0;
    const x = ry * impulse.z - rz * impulse.y,
      y = rz * impulse.x - rx * impulse.z,
      z = rx * impulse.y - ry * impulse.x;
    v[a] += impulse.x * im[b], (v[a + 1] += impulse.y * im[b]), (v[a + 2] += impulse.z * im[b]);
    w[a] += j[o] * x + j[o + 1] * y + j[o + 2] * z;
    w[a + 1] += j[o + 1] * x + j[o + 3] * y + j[o + 4] * z;
    w[a + 2] += j[o + 2] * x + j[o + 4] * y + j[o + 5] * z;
  }

  step(dt) {
    if (!this.active || !(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    // The clock runs up to one tick ahead of the picture, which then lies between the last two ticks: nothing lags, nothing stutters.
    const lead = this.lead,
      n = Math.max(Math.ceil((dt - lead) / H - 1e-6), 0);
    for (let i = 1; i <= n && this.calm < 480; i++) this.#tick(Math.min((lead + i * H) / dt, 1), dt);
    this.lead = Math.min(Math.max(lead + n * H - dt, 0), H);
    if (this.pulls) this.from.set(this.to);
    this.#show();
  }

  // ---------------------------------------------------------------- setting up
  #weigh(b, s) {
    const parts = s === BOARD ? [BOARD, 1, 2] : [s];
    let m = 0;
    const c = new Vector3(),
      at = parts.map(k => {
        const o = new Vector3().fromArray(SOLID[k]);
        if (k !== s) o.applyQuaternion(this.weld.q[k - 1]).add(this.weld.p[k - 1]);
        m += MASS[k];
        c.addScaledVector(o, MASS[k]);
        return o;
      });
    c.divideScalar(m);
    const I = [0, 0, 0];
    if ((s === 1 || s === 2) && this.shod[s - 1]) (m += SKI_KG), (I[0] += 0.02), (I[1] += 0.7), (I[2] += 0.7);
    parts.forEach((k, n) => {
      const [, , , x, y, z] = SOLID[k],
        d = at[n].sub(c),
        g = MASS[k];
      I[0] += (g * (y * y + z * z)) / 12 + g * (d.y * d.y + d.z * d.z);
      I[1] += (g * (x * x + z * z)) / 12 + g * (d.x * d.x + d.z * d.z);
      I[2] += (g * (x * x + y * y)) / 12 + g * (d.x * d.x + d.y * d.y);
    });
    const least = 0.2 * Math.max(...I); // very thin things spin up too easily for a stable answer
    this.m[b] = m;
    this.im[b] = 1 / m;
    c.toArray(this.com, 3 * b);
    for (let k = 0; k < 3; k++) this.ib[3 * b + k] = 1 / Math.max(I[k], least);
  }

  #attach() {
    // Where joints, points and balls sit, measured from the middle of weight of their body.
    const { com, slot, weld, strapped } = this;
    const place = (s, x, y, z, out, o) => {
      let b = slot[s];
      V.set(x, y, z);
      if (b < 0 && strapped && (s === 1 || s === 2)) {
        V.applyQuaternion(weld.q[s - 1]).add(weld.p[s - 1]);
        b = slot[BOARD];
      }
      if (b < 0) return -1;
      (out[o] = V.x - com[3 * b]), (out[o + 1] = V.y - com[3 * b + 1]), (out[o + 2] = V.z - com[3 * b + 2]);
      return b;
    };
    JOINTS.forEach((j, i) => {
      this.ja[i] = place(j.a, j.la.x, j.la.y, j.la.z, this.la, 3 * i);
      this.jb[i] = place(j.b, j.lb.x, j.lb.y, j.lb.z, this.lb, 3 * i);
      this.damp[i] = j.damp;
    });
    POINTS.forEach((t, i) => (this.pb[i] = (i >= SKIS && !this.shod[(i - SKIS) >> 1]) || this.bare && t[0] === BOARD && Math.abs(t[3]) > 0.3 ? -1 : place(t[0], t[1], t[2], t[3], this.pl, 3 * i)));
    BALLS.forEach((t, i) => (this.bb[i] = place(t[0], t[1], t[2], t[3], this.bl, 3 * i)));
    BARS.forEach((t, i) => (this.rb[i] = this.bare && t[0] === BOARD ? -1 : place(t[0], t[1], t[2], t[3], this.rl, 3 * i)));
    this.mass = 0;
    for (let b = 0; b < this.count; b++) this.mass += this.m[b];
  }

  // ---------------------------------------------------------------- one tick
  #tick(u, dt) {
    const { p, q, v, w, p0, q0, j, count: n } = this;
    this.tick++;
    p0.set(p), q0.set(q);
    for (let b = 0; b < n; b++) {
      const a = 3 * b,
        c = 4 * b;
      // gravity and air (a tumbling person falls at about 45 m/s at most)
      const air = 1 - 0.0045 * H * quick(v[a], v[a + 1], v[a + 2]);
      (v[a] *= air), (v[a + 1] = v[a + 1] * air - G * H), (v[a + 2] *= air);
      (p[a] += v[a] * H), (p[a + 1] += v[a + 1] * H), (p[a + 2] += v[a + 2] * H);
      nudge(q, c, w[a] * H, w[a + 1] * H, w[a + 2] * H);
    }
    const had = this.pulls ? 0 : this.#motion();
    this.#turnWeights();
    this.strain = 0;
    this.#joints();
    // limbs being wrung out of their range: once more, so that it holds in the worst crash too
    for (let n = 0; n < 3 && this.strain > 0.02; n++) (this.strain = 0), this.#joints(true);
    this.#overlaps(false);
    this.shock = 0;
    this.#snow();
    // A hard stop pulls the joints next to it open: pass the blow on through the body at once, there and back along the chain.
    for (let n = Math.min(Math.ceil(this.shock / 0.003), 8); n > 0; n--) {
      for (let i = 0; i < NJ; i++) this.#close(n & 1 ? NJ - 1 - i : i);
      if (n > 1) this.#floor();
    }
    if (this.pulls) this.#hands(u);
    // speeds are what is left of the motion
    let sum = 0;
    for (let b = 0; b < n; b++) {
      const a = 3 * b,
        c = 4 * b;
      const l = 1 / Math.sqrt(q[c] * q[c] + q[c + 1] * q[c + 1] + q[c + 2] * q[c + 2] + q[c + 3] * q[c + 3]);
      const x = (q[c] *= l),
        y = (q[c + 1] *= l),
        z = (q[c + 2] *= l),
        k = (q[c + 3] *= l);
      const X = -q0[c],
        Y = -q0[c + 1],
        Z = -q0[c + 2],
        W = q0[c + 3];
      const t = (k * W - x * X - y * Y - z * Z < 0 ? -2 : 2) / H;
      (v[a] = (p[a] - p0[a]) / H), (v[a + 1] = (p[a + 1] - p0[a + 1]) / H), (v[a + 2] = (p[a + 2] - p0[a + 2]) / H);
      w[a] = t * (k * X + x * W + y * Z - z * Y);
      w[a + 1] = t * (k * Y - x * Z + y * W + z * X);
      w[a + 2] = t * (k * Z + x * Y - y * X + z * W);
      const vv = quick(v[a], v[a + 1], v[a + 2]),
        ww = quick(w[a], w[a + 1], w[a + 2]);
      if (vv > VMAX) (v[a] *= VMAX / vv), (v[a + 1] *= VMAX / vv), (v[a + 2] *= VMAX / vv);
      if (ww > WMAX) (w[a] *= WMAX / ww), (w[a + 1] *= WMAX / ww), (w[a + 2] *= WMAX / ww);
      sum += vv + ww + Math.abs(p[a]) + Math.abs(p[a + 1]) + Math.abs(p[a + 2]);
    }
    if (!(sum < 1e9)) {
      // A broken number must never spread: back to the last good pose, standing still.
      p.set(p0), q.set(q0), v.fill(0), w.fill(0);
      return;
    }
    if (!this.pulls) this.#honest(had);
    // Flesh, clothes and stiff boots: neighbours lose the turning between them.
    const { ja, jb, damp } = this;
    for (let i = 0; i < NJ; i++) {
      const a = 3 * ja[i],
        b = 3 * jb[i];
      let x = w[b] - w[a],
        y = w[b + 1] - w[a + 1],
        z = w[b + 2] - w[a + 2];
      const s = quick(x, y, z);
      if (s < 1e-9) continue;
      (x /= s), (y /= s), (z /= s);
      const A = 2 * a,
        B = 2 * b;
      const ax = j[A] * x + j[A + 1] * y + j[A + 2] * z,
        ay = j[A + 1] * x + j[A + 3] * y + j[A + 4] * z,
        az = j[A + 2] * x + j[A + 4] * y + j[A + 5] * z,
        bx = j[B] * x + j[B + 1] * y + j[B + 2] * z,
        by = j[B + 1] * x + j[B + 3] * y + j[B + 4] * z,
        bz = j[B + 2] * x + j[B + 4] * y + j[B + 5] * z;
      const W = x * (ax + bx) + y * (ay + by) + z * (az + bz),
        c = damp[i] * H,
        t = Math.min((s * c) / (1 + c * W) + JOINTS[i].dry * H, s / W);
      (w[a] += ax * t), (w[a + 1] += ay * t), (w[a + 2] += az * t);
      (w[b] -= bx * t), (w[b + 1] -= by * t), (w[b + 2] -= bz * t);
    }
    if (this.pulls) this.#follow(dt);
    this.#hits();
    // Half a second of next to nothing, and no muscle working: it lies. Then it costs nothing and cannot creep, until someone touches it.
    this.calm = had < 0.0005 * this.mass && !this.pulls && !this.tense ? this.calm + 1 : 0;
    if (this.calm === 480) v.fill(0), w.fill(0), p0.set(p), q0.set(q);
  }

  /** Motion energy of the whole body, J. */
  #motion() {
    const { q, v, w, m, ib, count } = this;
    let sum = 0;
    for (let b = 0; b < count; b++) {
      const a = 3 * b,
        c = 4 * b,
        x = -q[c],
        y = -q[c + 1],
        z = -q[c + 2],
        h = q[c + 3],
        wx = w[a],
        wy = w[a + 1],
        wz = w[a + 2];
      const tx = 2 * (y * wz - z * wy),
        ty = 2 * (z * wx - x * wz),
        tz = 2 * (x * wy - y * wx),
        X = wx + h * tx + y * tz - z * ty,
        Y = wy + h * ty + z * tx - x * tz,
        Z = wz + h * tz + x * ty - y * tx;
      sum += m[b] * (v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2]) + (X * X) / ib[a] + (Y * Y) / ib[a + 1] + (Z * Z) / ib[a + 2];
    }
    return sum / 2;
  }

  /** Joints, snow and trees only ever take motion away. If the rough arithmetic of a violent tick made some, take it out of the
   *  limbs' own motion; the flight of the whole stays. Tendons and working muscles may add what a person can (60 W, 4 kW). */
  #honest(had) {
    const { v, w, m, power, count, mass } = this,
      now = this.#motion();
    let work = 60;
    for (let i = 0; i < NJ; i++) work += (4000 / NJ) * power[i];
    const extra = now - had - work * H;
    if (extra <= 0) return;
    let x = 0,
      y = 0,
      z = 0;
    for (let b = 0; b < count; b++) (x += m[b] * v[3 * b]), (y += m[b] * v[3 * b + 1]), (z += m[b] * v[3 * b + 2]);
    (x /= mass), (y /= mass), (z /= mass);
    const own = now - (mass * (x * x + y * y + z * z)) / 2,
      k = Math.sqrt(Math.max(1 - extra / Math.max(own, 1e-9), 0));
    for (let b = 0; b < count; b++) {
      const a = 3 * b;
      (v[a] = x + (v[a] - x) * k), (v[a + 1] = y + (v[a + 1] - y) * k), (v[a + 2] = z + (v[a + 2] - z) * k);
      (w[a] *= k), (w[a + 1] *= k), (w[a + 2] *= k);
    }
  }

  /** Inverse inertia of every body, turned into the world. */
  #turnWeights() {
    const { q, ib, j, count } = this;
    for (let b = 0; b < count; b++) {
      const c = 4 * b,
        o = 6 * b,
        x = q[c],
        y = q[c + 1],
        z = q[c + 2],
        w = q[c + 3],
        A = ib[3 * b],
        B = ib[3 * b + 1],
        C = ib[3 * b + 2];
      const a0 = 1 - 2 * (y * y + z * z),
        a1 = 2 * (x * y - w * z),
        a2 = 2 * (x * z + w * y),
        b0 = 2 * (x * y + w * z),
        b1 = 1 - 2 * (x * x + z * z),
        b2 = 2 * (y * z - w * x),
        c0 = 2 * (x * z - w * y),
        c1 = 2 * (y * z + w * x),
        c2 = 1 - 2 * (x * x + y * y);
      j[o] = A * a0 * a0 + B * a1 * a1 + C * a2 * a2;
      j[o + 1] = A * a0 * b0 + B * a1 * b1 + C * a2 * b2;
      j[o + 2] = A * a0 * c0 + B * a1 * c1 + C * a2 * c2;
      j[o + 3] = A * b0 * b0 + B * b1 * b1 + C * b2 * b2;
      j[o + 4] = A * b0 * c0 + B * b1 * c1 + C * b2 * c2;
      j[o + 5] = A * c0 * c0 + B * c1 * c1 + C * c2 * c2;
    }
  }

  /** Turn b against a about a world axis by `angle`, giving in by `soft` (rad/Nm per tick), never harder than `most`. */
  #twist(a, b, x, y, z, angle, soft, most) {
    const { q, j } = this,
      A = 6 * a,
      B = 6 * b;
    const ax = j[A] * x + j[A + 1] * y + j[A + 2] * z,
      ay = j[A + 1] * x + j[A + 3] * y + j[A + 4] * z,
      az = j[A + 2] * x + j[A + 4] * y + j[A + 5] * z,
      bx = j[B] * x + j[B + 1] * y + j[B + 2] * z,
      by = j[B + 1] * x + j[B + 3] * y + j[B + 4] * z,
      bz = j[B + 2] * x + j[B + 4] * y + j[B + 5] * z;
    if (most > 1e8 && Math.abs(angle) > this.strain) this.strain = Math.abs(angle);
    let t = angle / (x * (ax + bx) + y * (ay + by) + z * (az + bz) + soft);
    t = t > most ? most : t < -most ? -most : t;
    nudge(q, 4 * a, -ax * t, -ay * t, -az * t);
    nudge(q, 4 * b, bx * t, by * t, bz * t);
  }

  #joints(again = false) {
    const { q, ja, jb, rest, want, power, damp, over, learn, weld, strapped } = this;
    for (let i = 0; i < NJ; i++) {
      const J = JOINTS[i],
        a = ja[i],
        b = jb[i],
        qa = 4 * a,
        qb = 4 * b,
        booted = strapped && J.b <= 2;
      // --- the turn of the child seen from the parent
      const ax = q[qa],
        ay = q[qa + 1],
        az = q[qa + 2],
        aw = q[qa + 3];
      let bx = q[qb],
        by = q[qb + 1],
        bz = q[qb + 2],
        bw = q[qb + 3];
      if (booted) {
        const r = weld.q[J.b - 1],
          x = bw * r._x + bx * r._w + by * r._z - bz * r._y,
          y = bw * r._y - bx * r._z + by * r._w + bz * r._x,
          z = bw * r._z + bx * r._y - by * r._x + bz * r._w;
        bw = bw * r._w - bx * r._x - by * r._y - bz * r._z;
        (bx = x), (by = y), (bz = z);
      }
      let x = aw * bx - ax * bw - ay * bz + az * by,
        y = aw * by + ax * bz - ay * bw - az * bx,
        z = aw * bz - ax * by + ay * bx - az * bw,
        w = aw * bw + ax * bx + ay * by + az * bz;
      if (w < 0) (x = -x), (y = -y), (z = -z), (w = -w);
      let near = 0; // 0..1: how close to the end of the range
      if (!learn && !again) {
        this.#drive(a, b, ax, ay, az, aw, x, y, z, w, rest, 4 * i, J.k, 1e6);
        if (power[i] > 0) this.#drive(a, b, ax, ay, az, aw, x, y, z, w, want, 4 * i, 3.5 * J.max * power[i], J.max * power[i] * H * H);
      }
      // --- ends of the range. What was already over at the start eases back at 3 rad/s.
      const back = learn || again ? 0 : 3 * H;
      if (J.range) {
        const l = Math.sqrt(z * z + w * w) || 1e-9,
          raw = 2 * Math.atan2(z, w) * J.side,
          angle = raw < -0.9 ? raw + 2 * Math.PI : raw, // folded too far, not bent backwards
          mid = (J.range[0] + J.range[1]) / 2,
          half = (J.range[1] - J.range[0]) / 2,
          s = angle > mid ? 1 : -1,
          past = Math.abs(angle - mid) - half;
        near = 1 + past / 0.2;
        const may = (over[2 * i] = learn ? Math.max(past, over[2 * i], 0) : ebb(over[2 * i], past, back, J.free));
        if (past > may) {
          // about the child's own Z
          const t = -s * J.side * Math.min(past - may, YANK);
          this.#twist(a, b, 2 * (bx * bz + bw * by), 2 * (by * bz - bw * bx), 1 - 2 * (bx * bx + by * by), t, 0, 1e9);
        }
        const cx = (x * w - y * z) / l,
          cy = (x * z + y * w) / l,
          c = Math.sqrt(cx * cx + cy * cy);
        const lean = 2 * Math.atan2(c, l) - J.off,
          can = (over[2 * i + 1] = learn ? Math.max(lean, over[2 * i + 1], 0) : ebb(over[2 * i + 1], lean, back, false));
        if (lean > can) this.#about(a, b, ax, ay, az, aw, cx / c, cy / c, 0, -Math.min(lean - can, YANK));
      } else {
        const l = Math.sqrt(y * y + w * w) || 1e-9,
          twist = 2 * Math.atan2(y, w),
          past = Math.abs(twist) - J.twist;
        const may = (over[2 * i] = learn ? Math.max(past, over[2 * i], 0) : ebb(over[2 * i], past, back, J.free));
        near = 1 + past / 0.2;
        if (past > may) {
          const t = (twist > 0 ? -1 : 1) * Math.min(past - may, YANK);
          this.#twist(a, b, 2 * (bx * by - bw * bz), 1 - 2 * (bx * bx + bz * bz), 2 * (by * bz + bw * bx), t, 0, 1e9);
        }
        const cx = (x * w + z * y) / l,
          cz = (z * w - x * y) / l,
          c = Math.sqrt(cx * cx + cz * cz);
        if (c > 1e-6) {
          // a rounded box of allowed directions, not a round cone: knees out AND up is a normal crouch
          const t = 2 * Math.atan2(c, l),
            ex = (t * cx) / c / (cx > 0 ? J.x[1] : J.x[0]),
            ez = (t * cz) / c / (cz > 0 ? J.z[1] : J.z[0]),
            e2 = ex * ex,
            f2 = ez * ez,
            rho = Math.sqrt(Math.sqrt(e2 * e2 + f2 * f2)),
            out = t - t / Math.max(rho, 1e-6),
            can = (over[2 * i + 1] = learn ? Math.max(out, over[2 * i + 1], 0) : ebb(over[2 * i + 1], out, back, J.free));
          near = Math.max(near, 1 + out / 0.2);
          if (out > can) this.#about(a, b, ax, ay, az, aw, cx / c, 0, cz / c, -Math.min(out - can, YANK));
        }
      }
      // Ligaments: turning gets heavy just before the end, so nobody runs into a wall. Working muscles hold back too.
      near = near < 0 ? 0 : near > 1 ? 1 : near;
      if (!again) damp[i] = J.damp * (1 + 5 * near) + 0.09 * J.max * power[i];

      this.#close(i);
    }
  }

  /** The joint itself stays closed: bring both ends together, exactly, in one go. */
  #close(i) {
    const { p, q, im, j, la, lb } = this,
      a = this.ja[i],
      b = this.jb[i],
      qa = 4 * a,
      qb = 4 * b;
    const A = 3 * a,
      B = 3 * b,
      o = 3 * i;
    let vx = la[o],
      vy = la[o + 1],
      vz = la[o + 2],
      qx = q[qa],
      qy = q[qa + 1],
      qz = q[qa + 2],
      qw = q[qa + 3];
    let tx = 2 * (qy * vz - qz * vy),
      ty = 2 * (qz * vx - qx * vz),
      tz = 2 * (qx * vy - qy * vx);
    const rx = vx + qw * tx + qy * tz - qz * ty,
      ry = vy + qw * ty + qz * tx - qx * tz,
      rz = vz + qw * tz + qx * ty - qy * tx;
    (vx = lb[o]), (vy = lb[o + 1]), (vz = lb[o + 2]);
    (qx = q[qb]), (qy = q[qb + 1]), (qz = q[qb + 2]), (qw = q[qb + 3]);
    (tx = 2 * (qy * vz - qz * vy)), (ty = 2 * (qz * vx - qx * vz)), (tz = 2 * (qx * vy - qy * vx));
    const sx = vx + qw * tx + qy * tz - qz * ty,
      sy = vy + qw * ty + qz * tx - qx * tz,
      sz = vz + qw * tz + qx * ty - qy * tx;
    const dx = p[B] + sx - p[A] - rx,
      dy = p[B + 1] + sy - p[A + 1] - ry,
      dz = p[B + 2] + sz - p[A + 2] - rz;
    K[0] = K[3] = K[5] = im[a] + im[b];
    K[1] = K[2] = K[4] = 0;
    give(j, 6 * a, rx, ry, rz);
    give(j, 6 * b, sx, sy, sz);
    const k0 = K[0],
      k1 = K[1],
      k2 = K[2],
      k3 = K[3],
      k4 = K[4],
      k5 = K[5];
    const c0 = k3 * k5 - k4 * k4,
      c1 = k2 * k4 - k1 * k5,
      c2 = k1 * k4 - k2 * k3,
      det = 1 / (k0 * c0 + k1 * c1 + k2 * c2);
    const fx = det * (c0 * dx + c1 * dy + c2 * dz),
      fy = det * (c1 * dx + (k0 * k5 - k2 * k2) * dy + (k1 * k2 - k0 * k4) * dz),
      fz = det * (c2 * dx + (k1 * k2 - k0 * k4) * dy + (k0 * k3 - k1 * k1) * dz);
    this.#move(a, rx, ry, rz, fx, fy, fz);
    this.#move(b, sx, sy, sz, -fx, -fy, -fz);
  }

  /** A positional push f on body b at arm r. */
  #move(b, rx, ry, rz, fx, fy, fz) {
    const { p, q, im, j } = this,
      a = 3 * b,
      o = 6 * b,
      m = im[b];
    (p[a] += fx * m), (p[a + 1] += fy * m), (p[a + 2] += fz * m);
    const x = ry * fz - rz * fy,
      y = rz * fx - rx * fz,
      z = rx * fy - ry * fx;
    nudge(
      q,
      4 * b,
      j[o] * x + j[o + 1] * y + j[o + 2] * z,
      j[o + 1] * x + j[o + 3] * y + j[o + 4] * z,
      j[o + 2] * x + j[o + 4] * y + j[o + 5] * z,
    );
  }

  /** #twist about an axis given in the parent's frame. */
  #about(a, b, ax, ay, az, aw, x, y, z, angle) {
    const tx = 2 * (ay * z - az * y),
      ty = 2 * (az * x - ax * z),
      tz = 2 * (ax * y - ay * x);
    this.#twist(a, b, x + aw * tx + ay * tz - az * ty, y + aw * ty + az * tx - ax * tz, z + aw * tz + ax * ty - ay * tx, angle, 0, 1e9);
  }

  /** A spring of k Nm/rad towards the turn at goal[g..], at most `most` strong. */
  #drive(a, b, ax, ay, az, aw, x, y, z, w, goal, g, k, most) {
    const gx = goal[g],
      gy = goal[g + 1],
      gz = goal[g + 2],
      gw = goal[g + 3];
    let ex = -gw * x + gx * w - gy * z + gz * y,
      ey = -gw * y + gx * z + gy * w - gz * x,
      ez = -gw * z - gx * y + gy * x + gz * w,
      ew = gw * w + gx * x + gy * y + gz * z;
    if (ew < 0) (ex = -ex), (ey = -ey), (ez = -ez), (ew = -ew);
    const s = quick(ex, ey, ez);
    if (s < 1e-7) return;
    (ex /= s), (ey /= s), (ez /= s);
    const tx = 2 * (ay * ez - az * ey),
      ty = 2 * (az * ex - ax * ez),
      tz = 2 * (ax * ey - ay * ex);
    this.#twist(
      a, b,
      ex + aw * tx + ay * tz - az * ty, ey + aw * ty + az * tx - ax * tz, ez + aw * tz + ax * ty - ay * tx,
      2 * Math.atan2(s, ew), 1 / (k * H * H), most,
    );
  }

  // ---------------------------------------------------------------- the body against itself
  #overlaps(learn) {
    const { p, q, im, j, bb, bl, bw, rb, rl, lap } = this;
    for (let i = 0; i < NB; i++) {
      const b = bb[i];
      if (b < 0) continue;
      const c = 4 * b,
        x = bl[3 * i],
        y = bl[3 * i + 1],
        z = bl[3 * i + 2],
        qx = q[c],
        qy = q[c + 1],
        qz = q[c + 2],
        qw = q[c + 3];
      const tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      bw[3 * i] = x + qw * tx + qy * tz - qz * ty + p[3 * b];
      bw[3 * i + 1] = y + qw * ty + qz * tx - qx * tz + p[3 * b + 1];
      bw[3 * i + 2] = z + qw * tz + qx * ty - qy * tx + p[3 * b + 2];
    }
    for (let i = 0; i < NX; i++) {
      const ball = PAIRS[i][0],
        n = PAIRS[i][1],
        bar = BARS[n],
        a = bb[ball],
        b = rb[n];
      if (a < 0 || b < 0) continue;
      const kind = bar[4],
        r = BALLS[ball][4] + bar[6],
        c = 4 * b,
        X = bw[3 * ball],
        Y = bw[3 * ball + 1],
        Z = bw[3 * ball + 2];
      const x = X - p[3 * b],
        y = Y - p[3 * b + 1],
        z = Z - p[3 * b + 2];
      if (kind < 3 && x * x + y * y + z * z > 0.16) continue;
      // the ball in the bar's frame
      const qx = -q[c],
        qy = -q[c + 1],
        qz = -q[c + 2],
        qw = q[c + 3];
      let tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      let ex = x + qw * tx + qy * tz - qz * ty - rl[3 * n],
        ey = y + qw * ty + qz * tx - qx * tz - rl[3 * n + 1],
        ez = z + qw * tz + qx * ty - qy * tx - rl[3 * n + 2],
        d;
      if (kind === 3) {
        // the board is a plate: out through the nearer face, or round its rim
        const ox = ex - Math.min(Math.max(ex, -0.125), 0.125),
          oz = ez - Math.min(Math.max(ez, -0.77), 0.77);
        (ex = ox), (ez = oz);
      } else if (kind === 2) ez -= Math.min(Math.max(ez, -bar[5]), bar[5]);
      else ey -= Math.min(Math.max(ey, -bar[5]), bar[5]);
      d = quick(ex, ey, ez);
      const deep = r - d;
      if (learn) {
        lap[i] = Math.max(deep, 0);
        continue;
      }
      const may = (lap[i] = lap[i] > 0 ? Math.max(lap[i] - 0.4 * H, 0) : 0);
      if (deep <= may || d < 1e-6) continue;
      (ex /= d), (ey /= d), (ez /= d);
      (tx = 2 * (-qy * ez + qz * ey)), (ty = 2 * (-qz * ex + qx * ez)), (tz = 2 * (-qx * ey + qy * ex));
      const nx = ex + qw * tx - qy * tz + qz * ty,
        ny = ey + qw * ty - qz * tx + qx * tz,
        nz = ez + qw * tz - qx * ty + qy * tx;
      const s = BALLS[ball][4],
        rx = X - nx * s - p[3 * a],
        ry = Y - ny * s - p[3 * a + 1],
        rz = Z - nz * s - p[3 * a + 2],
        sx = X - nx * s - p[3 * b],
        sy = Y - ny * s - p[3 * b + 1],
        sz = Z - nz * s - p[3 * b + 2];
      const f = Math.min(deep - may, 0.02) / (im[a] + im[b] + ease(j, 6 * a, rx, ry, rz, nx, ny, nz) + ease(j, 6 * b, sx, sy, sz, nx, ny, nz));
      this.#move(a, rx, ry, rz, f * nx, f * ny, f * nz);
      this.#move(b, sx, sy, sz, -f * nx, -f * ny, -f * nz);
    }
  }

  // ---------------------------------------------------------------- the snow
  /** Look at the ground under point k: a flat piece that holds until the next look. */
  #look(k, first) {
    const { p, q, pl, plane, ground } = this,
      b = this.pb[k],
      c = 4 * b,
      x = pl[3 * k],
      y = pl[3 * k + 1],
      z = pl[3 * k + 2];
    const tx = 2 * (q[c + 1] * z - q[c + 2] * y),
      ty = 2 * (q[c + 2] * x - q[c] * z),
      tz = 2 * (q[c] * y - q[c + 1] * x);
    // half way to the next look, so a fast body does not run ahead of its ground
    const ahead = first ? 0 : FRESH * 0.5 * H,
      X = x + q[c + 3] * tx + q[c + 1] * tz - q[c + 2] * ty + p[3 * b] + this.v[3 * b] * ahead,
      Z = z + q[c + 3] * tz + q[c] * ty - q[c + 1] * tx + p[3 * b + 2] + this.v[3 * b + 2] * ahead;
    const s = ground.sample(X, Z),
      l = 1 / Math.sqrt(1 + s.gx * s.gx + s.gz * s.gz),
      o = 4 * k;
    (plane[o] = -s.gx * l), (plane[o + 1] = l), (plane[o + 2] = -s.gz * l);
    plane[o + 3] = plane[o] * X + l * s.y + plane[o + 2] * Z;
    const on = under(ground, X, Z), // new snow makes a run soft to fall on, on ice he slides on, on stone he scrapes
      g = on.firm,
      r = ground.dry ? on.dry : bare(Math.min(Math.max(ground.surface(X, Z, 1), 0), 1));
    this.sink[k] = mix(0.15, 0.018, g) * (1 - r) * (POINTS[k][0] === HEAD ? 0.5 : 1); // a face stays out of the snow
    this.soft[k] = (1 - g) * (1 - r);
    this.mat[k] = r > 0.6 ? 2 : g > 0.5 ? 1 : 0;
    this.mu[k] = (POINTS[k][6] + (0.6 - POINTS[k][6]) * r) * (1 - 0.4 * on.ice);
    // What the snow carries before it gives way: Pa at the top, and more per metre pressed.
    const hard = 1 + 60 * r;
    this.p1[k] = mix(1500, 26000, g) * hard * POINTS[k][5];
    this.p2[k] = mix(22000, 2.5e6, g) * hard * POINTS[k][5];
    if (first) {
      const Y = y + q[c + 3] * ty + q[c + 2] * tx - q[c] * tz + p[3 * b + 1],
        d = POINTS[k][4] + plane[o + 3] - plane[o] * X - plane[o + 1] * Y - plane[o + 2] * Z;
      this.bed[k] = Math.max(d, 0);
      if (d > -0.015) this.last[k] = this.tick;
    }
  }

  #snow() {
    const { p, q, p0, q0, im, j, pb, pl, plane, bed, sink, p1, p2, soft, mu, mat, deep, firm, into, tick, touch } = this;
    const board = this.slot[BOARD];
    if (this.obstacles && tick % FRESH === 0) {
      // Is anything within reach at all? Only then every point asks.
      this.#measure();
      const { center: c, velocity: v } = this;
      this.near = this.obstacles(c.x, c.y, c.z, 1.3 + v.length() * FRESH * H, touch) === true;
    } else if (!this.obstacles) this.near = false;
    for (let k = 0; k < NP; k++) {
      const b = pb[k];
      if (b < 0) continue;
      if ((tick + k) % FRESH === 0) this.#look(k, false);
      const a = 3 * b,
        c = 4 * b,
        r = POINTS[k][4],
        lx = pl[3 * k],
        ly = pl[3 * k + 1],
        lz = pl[3 * k + 2],
        qx = q[c],
        qy = q[c + 1],
        qz = q[c + 2],
        qw = q[c + 3];
      const tx = 2 * (qy * lz - qz * ly),
        ty = 2 * (qz * lx - qx * lz),
        tz = 2 * (qx * ly - qy * lx);
      const ax = lx + qw * tx + qy * tz - qz * ty,
        ay = ly + qw * ty + qz * tx - qx * tz,
        az = lz + qw * tz + qx * ty - qy * tx;
      if (this.near && this.obstacles(p[a] + ax, p[a + 1] + ay, p[a + 2] + az, r, touch)) {
        firm[k] = -1;
        this.#solid(k, b, ax, ay, az, r);
        continue;
      }
      into[k] = 0;
      firm[k] = -1;
      const o = 4 * k,
        nx = plane[o],
        ny = plane[o + 1],
        nz = plane[o + 2],
        d = r + plane[o + 3] - nx * (p[a] + ax) - ny * (p[a + 1] + ay) - nz * (p[a + 2] + az);
      deep[k] = d;
      if (d <= 0 && bed[k] <= 0) continue;
      // how the point moved this tick: the body's step plus its turn
      const X = -q0[c],
        Y = -q0[c + 1],
        Z = -q0[c + 2],
        W = q0[c + 3],
        t2 = qw * W - qx * X - qy * Y - qz * Z < 0 ? -2 : 2,
        ox = t2 * (qw * X + qx * W + qy * Z - qz * Y),
        oy = t2 * (qw * Y - qx * Z + qy * W + qz * X),
        oz = t2 * (qw * Z + qx * Y - qy * X + qz * W);
      const rx = ax - nx * r,
        ry = ay - ny * r,
        rz = az - nz * r;
      let dx = p[a] - p0[a] + oy * rz - oz * ry,
        dy = p[a + 1] - p0[a + 1] + oz * rx - ox * rz,
        dz = p[a + 2] - p0[a + 2] + ox * ry - oy * rx;
      const dn = dx * nx + dy * ny + dz * nz,
        run = quick(dx - dn * nx, dy - dn * ny, dz - dn * nz);
      // `bed` is how far the snow under this point is already pressed. Sliding on means fresh snow, which lifts the body gently.
      if (bed[k] > 0) bed[k] = Math.max(bed[k] - run * (0.06 + 0.25 * soft[k]), 0);
      if (d <= 0) continue;
      const before = d + dn,
        floor = sink[k],
        rise = d > floor ? 1.2 * H : 0.03 * H + Math.min(run * 0.1, H);
      const level = Math.max(Math.min(bed[k], floor), before - rise),
        speed = run / H;
      firm[k] = Math.max(floor, before - rise);
      let f = 0;
      if (d > level) {
        const ix = ry * nz - rz * ny,
          iy = rz * nx - rx * nz,
          iz = rx * ny - ry * nx,
          e = 6 * b;
        const ux = j[e] * ix + j[e + 1] * iy + j[e + 2] * iz,
          uy = j[e + 1] * ix + j[e + 3] * iy + j[e + 4] * iz,
          uz = j[e + 2] * ix + j[e + 4] * iy + j[e + 5] * iz,
          give = im[b] + ix * ux + iy * uy + iz * uz;
        f = (d - level) / give;
        if (d - level > 0.001 && d - level > this.shock) this.shock = d - level;
        const vn = dn / H,
          most = (p1[k] + p2[k] * d + 150 * soft[k] * POINTS[k][5] * vn * vn) * H * H;
        if (f > most) {
          // too much for this snow: it gives way, down to its firm bottom. That is where the energy goes.
          f = Math.max(most, (d - firm[k]) / give);
          bed[k] = Math.max(bed[k], d - f * give);
        }
        (p[a] += nx * f * im[b]), (p[a + 1] += ny * f * im[b]), (p[a + 2] += nz * f * im[b]);
        nudge(q, c, ux * f, uy * f, uz * f);
        dx += nx * f * im[b] + f * (uy * rz - uz * ry);
        dy += ny * f * im[b] + f * (uz * rx - ux * rz);
        dz += nz * f * im[b] + f * (ux * ry - uy * rx);
        deep[k] = d - f * give;
      }
      // Rubbing, and pushing the snow in front away: more when deep, more when fast.
      const push = d * (r > 0.02 ? 2 * r : 0.05) * (speed * (1 + speed / 12) * 110 + 700 * soft[k]) * H * H;
      const s = dx * nx + dy * ny + dz * nz;
      (dx -= s * nx), (dy -= s * ny), (dz -= s * nz);
      if (b === board && POINTS[k][0] === BOARD) {
        // the board: x across it, z along it
        const cx = 1 - 2 * (qy * qy + qz * qz),
          cy = 2 * (qx * qy + qw * qz),
          cz = 2 * (qx * qz - qw * qy),
          tilt = cx * nx + cy * ny + cz * nz, // toe edge up: positive
          flat = (2 * (qx * qy - qw * qz)) * nx + (1 - 2 * (qx * qx + qz * qz)) * ny + 2 * (qy * qz + qw * qx) * nz;
        const l = 1 / Math.max(Math.sqrt(1 - tilt * tilt), 0.05),
          ex = (cx - tilt * nx) * l,
          ey = (cy - tilt * ny) * l,
          ez = (cz - tilt * nz) * l;
        const across = dx * ex + dy * ey + dz * ez;
        dx -= across * ex, (dy -= across * ey), (dz -= across * ez);
        const base = flat > 0.1 ? 0.05 : 0.18,
          side = POINTS[k][1],
          low = side * tilt < 0 || side === 0, // only the edge that is down cuts
          caught = across * tilt < 0, // moving towards the edge that is down: it digs in
          bite = low ? Math.abs(tilt) * (caught ? 7 : 1.7) * (1 - 0.5 * soft[k]) : 0,
          cross = Math.min(base + bite, mat[k] === 2 ? 0.6 : caught ? 2.6 : 1.5);
        this.#drag(b, rx, ry, rz, dx, dy, dz, Math.max(base, mat[k] === 2 ? 0.35 : 0) * f + push * 0.4);
        this.#drag(b, rx, ry, rz, across * ex, across * ey, across * ez, cross * f + push * (1 + 6 * Math.abs(tilt)));
      } else this.#drag(b, rx, ry, rz, dx, dy, dz, (mu[k] * f + push) * this.grip);
      if (f > 0 || d > 0.01) this.#feel(k, f / H, -dn / H, p[a] + rx, p[a + 1] + ry, p[a + 2] + rz, nx, ny, nz, MATERIAL[mat[k]]);
    }
  }

  /** Nothing goes through the firm bottom of the snow while a hard blow is passed on. */
  #floor() {
    const { p, q, im, j, pb, pl, plane, firm } = this;
    for (let k = 0; k < NP; k++) {
      const b = pb[k];
      if (b < 0 || firm[k] < 0) continue;
      const o = 4 * k,
        nx = plane[o],
        ny = plane[o + 1],
        nz = plane[o + 2],
        r = POINTS[k][4],
        x = turned(q, 4 * b, pl, 3 * k, 0),
        y = turned(q, 4 * b, pl, 3 * k, 1),
        z = turned(q, 4 * b, pl, 3 * k, 2),
        d = r + plane[o + 3] - nx * (p[3 * b] + x) - ny * (p[3 * b + 1] + y) - nz * (p[3 * b + 2] + z) - firm[k];
      if (d <= 0) continue;
      const rx = x - nx * r,
        ry = y - ny * r,
        rz = z - nz * r,
        f = d / (im[b] + ease(j, 6 * b, rx, ry, rz, nx, ny, nz));
      this.#move(b, rx, ry, rz, f * nx, f * ny, f * nz);
    }
  }

  /** Take back the sliding d of a point, at most `most` N s². */
  #drag(b, rx, ry, rz, dx, dy, dz, most) {
    const l = quick(dx, dy, dz);
    if (l < 1e-12 || !(most > 0)) return;
    (dx /= l), (dy /= l), (dz /= l);
    const f = -Math.min(l / (this.im[b] + ease(this.j, 6 * b, rx, ry, rz, dx, dy, dz)), most);
    this.#move(b, rx, ry, rz, f * dx, f * dy, f * dz);
  }

  /** Point k is inside a tree or a wall: stop there. */
  #solid(k, b, ax, ay, az, r) {
    const { p, q, p0, q0, im, j, into, touch: t } = this,
      a = 3 * b,
      c = 4 * b;
    const { nx, ny, nz } = t,
      rx = ax - nx * r,
      ry = ay - ny * r,
      rz = az - nz * r;
    const X = -q0[c],
      Y = -q0[c + 1],
      Z = -q0[c + 2],
      W = q0[c + 3],
      qx = q[c],
      qy = q[c + 1],
      qz = q[c + 2],
      qw = q[c + 3],
      s = qw * W - qx * X - qy * Y - qz * Z < 0 ? -2 : 2;
    const ox = s * (qw * X + qx * W + qy * Z - qz * Y),
      oy = s * (qw * Y - qx * Z + qy * W + qz * X),
      oz = s * (qw * Z + qx * Y - qy * X + qz * W);
    const dx = p[a] - p0[a] + oy * rz - oz * ry,
      dy = p[a + 1] - p0[a + 1] + oz * rx - ox * rz,
      dz = p[a + 2] - p0[a + 2] + ox * ry - oy * rx,
      dn = dx * nx + dy * ny + dz * nz;
    // never thrown out faster than 1.5 m/s, however deep it started
    const f = Math.min(t.depth, Math.max(-dn, 0) + 1.5 * H) / (im[b] + ease(j, 6 * b, rx, ry, rz, nx, ny, nz));
    into[k] = t.depth;
    if (!(f > 0)) return;
    this.shock = Math.max(this.shock, Math.min(t.depth, 0.03));
    this.#move(b, rx, ry, rz, f * nx, f * ny, f * nz);
    this.#drag(b, rx, ry, rz, dx - dn * nx, dy - dn * ny, dz - dn * nz, 0.45 * f);
    this.#feel(k, f / H, -dn / H, p[a] + rx, p[a + 1] + ry, p[a + 2] + rz, nx, ny, nz, t.material);
  }

  // ---------------------------------------------------------------- what others hear and see
  /** Point k took `impulse` this tick. A point that was free for 60 ms and comes in fast opens a hit of its part. */
  #feel(k, impulse, speed, x, y, z, nx, ny, nz, material) {
    const { tick, last, hitOn, hitAt, hitLast, hitForce, hitPeak, hitSpeed, hitPoint } = this,
      i = this.kind[k];
    if (tick - last[k] > AGAIN && speed > 0.35) {
      if (!hitOn[i] && tick - hitAt[i] > AGAIN) {
        hitOn[i] = 1;
        hitAt[i] = hitLast[i] = tick;
        hitForce[i] = hitSpeed[i] = 0;
        hitPeak[i] = -1;
      }
      if (hitOn[i] && speed > hitSpeed[i]) hitSpeed[i] = speed;
    }
    last[k] = tick;
    if (!hitOn[i]) return;
    hitForce[i] += impulse;
    if (impulse > 0.05 * hitPeak[i]) hitLast[i] = tick;
    if (impulse > hitPeak[i]) {
      hitPeak[i] = impulse;
      this.hitMat[i] = material;
      const o = 6 * i;
      (hitPoint[o] = x), (hitPoint[o + 1] = y), (hitPoint[o + 2] = z);
      (hitPoint[o + 3] = nx), (hitPoint[o + 4] = ny), (hitPoint[o + 5] = nz);
    }
  }

  /** Report a hit as soon as its blow is over, after 50 ms at the latest. */
  #hits() {
    const { hitOn, hitAt, hitLast, tick, hit } = this;
    for (let i = 0; i < NK; i++) {
      if (!hitOn[i] || (tick - hitAt[i] < BLOW && tick - hitLast[i] < 16)) continue;
      hitOn[i] = 0;
      if (!this.onContact || this.hitForce[i] < 0.3) continue;
      hit.point.fromArray(this.hitPoint, 6 * i);
      hit.normal.fromArray(this.hitPoint, 6 * i + 3);
      hit.force = this.hitForce[i];
      hit.speed = this.hitSpeed[i];
      hit.part = KINDS[i];
      hit.material = this.hitMat[i];
      this.onContact(hit);
    }
  }

  // ---------------------------------------------------------------- outside hands
  #hands(u) {
    const { p, q, com, pull, from, to } = this;
    for (let b = 0; b < this.count; b++) {
      const s = pull[b];
      if (!(s > 0)) continue;
      const a = 3 * b,
        c = 4 * b,
        o = 7 * b,
        rate = (45 * s * H) / (1.03 - s), // how fast the hand insists, per tick
        k = s > 0.999 ? 1 : Math.min(rate * rate, 1);
      if (this.pullQ[b]) {
        const e = o + 3,
          side = from[e] * to[e] + from[e + 1] * to[e + 1] + from[e + 2] * to[e + 2] + from[e + 3] * to[e + 3] < 0 ? -1 : 1;
        let x = from[e] + (side * to[e] - from[e]) * u,
          y = from[e + 1] + (side * to[e + 1] - from[e + 1]) * u,
          z = from[e + 2] + (side * to[e + 2] - from[e + 2]) * u,
          w = from[e + 3] + (side * to[e + 3] - from[e + 3]) * u;
        const f = q[c] * x + q[c + 1] * y + q[c + 2] * z + q[c + 3] * w < 0 ? -k : k;
        q[c] += f * x - k * q[c], (q[c + 1] += f * y - k * q[c + 1]), (q[c + 2] += f * z - k * q[c + 2]), (q[c + 3] += f * w - k * q[c + 3]);
        const l = 1 / Math.sqrt(q[c] ** 2 + q[c + 1] ** 2 + q[c + 2] ** 2 + q[c + 3] ** 2);
        q[c] *= l, (q[c + 1] *= l), (q[c + 2] *= l), (q[c + 3] *= l);
      }
      if (this.pullP[b]) {
        const x = com[a],
          y = com[a + 1],
          z = com[a + 2],
          tx = 2 * (q[c + 1] * z - q[c + 2] * y),
          ty = 2 * (q[c + 2] * x - q[c] * z),
          tz = 2 * (q[c] * y - q[c + 1] * x);
        let ex = from[o] + (to[o] - from[o]) * u + x + q[c + 3] * tx + q[c + 1] * tz - q[c + 2] * ty - p[a],
          ey = from[o + 1] + (to[o + 1] - from[o + 1]) * u + y + q[c + 3] * ty + q[c + 2] * tx - q[c] * tz - p[a + 1],
          ez = from[o + 2] + (to[o + 2] - from[o + 2]) * u + z + q[c + 3] * tz + q[c] * ty - q[c + 1] * tx - p[a + 2];
        const far = quick(ex, ey, ez),
          f = k < 1 && far > 0.3 ? (0.3 * k) / far : k; // a soft hand never yanks
        (p[a] += ex * f), (p[a + 1] += ey * f), (p[a + 2] += ez * f);
      }
    }
  }

  /** The hand also shares its speed, so the pull settles instead of swinging. */
  #follow(dt) {
    const { q, v, w, com, pull, from, to } = this;
    for (let b = 0; b < this.count; b++) {
      const s = pull[b];
      if (!(s > 0)) continue;
      const a = 3 * b,
        o = 7 * b,
        k = s > 0.999 ? 1 : Math.min((90 * s * H) / (1.03 - s), 1);
      if (this.pullQ[b]) {
        const e = o + 3,
          X = -from[e],
          Y = -from[e + 1],
          Z = -from[e + 2],
          W = from[e + 3],
          x = to[e],
          y = to[e + 1],
          z = to[e + 2],
          h = to[e + 3],
          t = (h * W - x * X - y * Y - z * Z < 0 ? -2 : 2) / dt;
        w[a] += k * (t * (h * X + x * W + y * Z - z * Y) - w[a]);
        w[a + 1] += k * (t * (h * Y - x * Z + y * W + z * X) - w[a + 1]);
        w[a + 2] += k * (t * (h * Z + x * Y - y * X + z * W) - w[a + 2]);
      }
      if (this.pullP[b]) {
        const c = 4 * b,
          x = com[a],
          y = com[a + 1],
          z = com[a + 2],
          tx = 2 * (q[c + 1] * z - q[c + 2] * y),
          ty = 2 * (q[c + 2] * x - q[c] * z),
          tz = 2 * (q[c] * y - q[c + 1] * x),
          rx = x + q[c + 3] * tx + q[c + 1] * tz - q[c + 2] * ty,
          ry = y + q[c + 3] * ty + q[c + 2] * tx - q[c] * tz,
          rz = z + q[c + 3] * tz + q[c] * ty - q[c + 1] * tx;
        v[a] += k * ((to[o] - from[o]) / dt + w[a + 1] * rz - w[a + 2] * ry - v[a]);
        v[a + 1] += k * ((to[o + 1] - from[o + 1]) / dt + w[a + 2] * rx - w[a] * rz - v[a + 1]);
        v[a + 2] += k * ((to[o + 2] - from[o + 2]) / dt + w[a] * ry - w[a + 1] * rx - v[a + 2]);
      }
    }
  }

  // ---------------------------------------------------------------- the picture
  #measure() {
    const { p, v, m, count } = this;
    let x = 0,
      y = 0,
      z = 0,
      X = 0,
      Y = 0,
      Z = 0;
    for (let b = 0; b < count; b++) {
      const a = 3 * b,
        k = m[b] / this.mass;
      (x += p[a] * k), (y += p[a + 1] * k), (z += p[a + 2] * k);
      (X += v[a] * k), (Y += v[a + 1] * k), (Z += v[a + 2] * k);
    }
    this.center.set(x, y, z);
    this.velocity.set(X, Y, Z);
  }

  #show() {
    const { p, q, p0, q0, v, w, m, com, pose, dp, slot, seg, ja, jb, la, lb, count: n } = this,
      u = 1 - this.lead / H;
    this.#measure();
    this.center.addScaledVector(this.velocity, -this.lead);
    // blend the last two ticks
    for (let b = 0; b < n; b++) {
      const a = 3 * b,
        c = 4 * b,
        o = 7 * b,
        s = q0[c] * q[c] + q0[c + 1] * q[c + 1] + q0[c + 2] * q[c + 2] + q0[c + 3] * q[c + 3] < 0 ? -u : u;
      for (let k = 0; k < 3; k++) pose[o + k] = p0[a + k] + (p[a + k] - p0[a + k]) * u;
      let l = 0;
      for (let k = 0; k < 4; k++) (pose[o + 3 + k] = q0[c + k] * (1 - u) + q[c + k] * s), (l += pose[o + 3 + k] ** 2);
      l = 1 / Math.sqrt(l);
      for (let k = 3; k < 7; k++) pose[o + k] *= l;
    }
    this.energy = this.#motion() / this.mass;
    // Close the last millimetres: walk from the hips out. The legs meet again at the board, so what is left there is shared.
    dp.fill(0);
    const S = this.gaps ?? (this.gaps = new Float64Array(3));
    for (let i = 0; i < NJ; i++) {
      const a = ja[i],
        b = jb[i],
        loop = this.strapped && i === NJ - 1;
      for (let k = 0; k < 3; k++)
        S[k] = pose[7 * a + k] + turned(pose, 7 * a + 3, la, 3 * i, k) - pose[7 * b + k] - turned(pose, 7 * b + 3, lb, 3 * i, k) + dp[3 * a + k];
      if (!loop) for (let k = 0; k < 3; k++) dp[3 * b + k] = S[k];
      else
        for (let k = 0; k < 3; k++) {
          const d = (S[k] - dp[3 * b + k]) / 6;
          for (let g = 0; g < 2; g++) {
            const e = g ? -d : d;
            dp[3 * slot[THIGH + 2 * g] + k] += e;
            dp[3 * slot[SHIN + 2 * g] + k] += 2 * e;
          }
          dp[3 * b + k] += 3 * d;
        }
    }
    (S[0] = 0), (S[1] = 0), (S[2] = 0);
    for (let b = 0; b < n; b++) for (let k = 0; k < 3; k++) S[k] += (dp[3 * b + k] * m[b]) / this.mass;
    this.fix = 0;
    for (let b = 0; b < n; b++) {
      const o = 7 * b,
        a = 3 * b,
        t = this.out[seg[b]],
        s = this.velocities[seg[b]];
      const rx = -turned(pose, o + 3, com, a, 0),
        ry = -turned(pose, o + 3, com, a, 1),
        rz = -turned(pose, o + 3, com, a, 2),
        fx = dp[a] - S[0],
        fy = dp[a + 1] - S[1],
        fz = dp[a + 2] - S[2];
      this.fix = Math.max(this.fix, quick(fx, fy, fz));
      t.p.set(pose[o] + rx + fx, pose[o + 1] + ry + fy, pose[o + 2] + rz + fz);
      t.q.set(pose[o + 3], pose[o + 4], pose[o + 5], pose[o + 6]);
      s.w.set(w[a], w[a + 1], w[a + 2]);
      s.v.set(v[a] + w[a + 1] * rz - w[a + 2] * ry, v[a + 1] + w[a + 2] * rx - w[a] * rz, v[a + 2] + w[a] * ry - w[a + 1] * rx);
    }
    if (this.strapped) {
      const t = this.out[BOARD],
        s = this.velocities[BOARD];
      for (let i = 0; i < 2; i++) {
        const f = this.out[FOOT + i],
          e = this.velocities[FOOT + i];
        V.copy(this.weld.p[i]).applyQuaternion(t.q);
        f.p.copy(t.p).add(V);
        f.q.copy(t.q).multiply(this.weld.q[i]);
        e.w.copy(s.w);
        e.v.copy(s.w).cross(V).add(s.v);
      }
    }
    if (this.apart) {
      const [a, b] = [this.out[FOOT], this.out[FOOT + 1]], t = this.out[BOARD];
      t.p.lerpVectors(a.p, b.p, 0.5);
      t.q.copy(a.q).slerp(b.q, 0.5);
      this.velocities[BOARD].v.lerpVectors(this.velocities[FOOT].v, this.velocities[FOOT + 1].v, 0.5);
      this.velocities[BOARD].w.copy(this.velocities[FOOT].w);
    }
    this.#trough();
  }

  /** Where the body lies in the snow now, and how fast it slides there. */
  #trough() {
    const { p, q, v, w, pb, pl, plane, last, deep, tick, marks, slide } = this;
    let n = 0,
      area = 0,
      speed = 0,
      x = 0,
      y = 0,
      z = 0;
    let a0 = 0,
      a1 = 0,
      a2 = 0;
    for (let k = 0; k < NP; k++) {
      const b = pb[k];
      if (b < 0 || tick - last[k] > 8 || this.into[k] > 0) continue;
      const t = marks[n++],
        r = POINTS[k][4],
        A = POINTS[k][5];
      const a = 3 * b,
        o = 4 * k,
        rx = turned(q, 4 * b, pl, 3 * k, 0) - plane[o] * r,
        ry = turned(q, 4 * b, pl, 3 * k, 1) - plane[o + 1] * r,
        rz = turned(q, 4 * b, pl, 3 * k, 2) - plane[o + 2] * r,
        X = v[a] + w[a + 1] * rz - w[a + 2] * ry,
        Y = v[a + 1] + w[a + 2] * rx - w[a] * rz,
        Z = v[a + 2] + w[a] * ry - w[a + 1] * rx,
        s = X * plane[o] + Y * plane[o + 1] + Z * plane[o + 2];
      t.point.set(p[a] + rx, p[a + 1] + ry, p[a + 2] + rz);
      t.radius = r > 0.02 ? r : 0.05;
      t.depth = Math.max(deep[k], 0);
      t.speed = quick(X - s * plane[o], Y - s * plane[o + 1], Z - s * plane[o + 2]);
      t.segment = POINTS[k][0];
      area += A;
      speed += A * t.speed;
      (x += A * t.point.x), (y += A * t.point.y), (z += A * t.point.z);
      if (this.mat[k] === 0) a0 += A;
      else if (this.mat[k] === 1) a1 += A;
      else a2 += A;
    }
    marks.count = n;
    slide.speed = area ? speed / area : 0;
    slide.area = Math.min((2.2 * area) / AREA, 1); // lying flat puts a bit under half of all points down
    if (!area) return;
    slide.material = MATERIAL[a2 > a0 && a2 > a1 ? 2 : a1 >= a0 ? 1 : 0];
    slide.point.set(x / area, y / area, z / area);
  }
}

/** How far past its limit a joint may still be. An arm flung through straight up is suddenly past the limit on the other side: that
 *  is a flip of the measure, not a motion, so it eases back like a bad start instead of being thrown across. */
const ebb = (was, past, back, free) => (free && past - was > FLIP ? past : was > back ? was - back : 0);

const MATERIAL = ['powder', 'piste', 'rock'];
const finite = x => (x > -1e9 && x < 1e9 ? x : 0);

/** One coordinate k of the vector v[o..] turned by the quaternion q[c..]. */
function turned(q, c, v, o, k) {
  const l = (k + 1) % 3,
    m = (k + 2) % 3,
    w = q[c + 3],
    tk = 2 * (q[c + l] * v[o + m] - q[c + m] * v[o + l]),
    tl = 2 * (q[c + m] * v[o + k] - q[c + k] * v[o + m]),
    tm = 2 * (q[c + k] * v[o + l] - q[c + l] * v[o + k]);
  return v[o + k] + w * tk + q[c + l] * tm - q[c + m] * tl;
}

/** Turn a quaternion by a small world rotation, keeping its length 1. */
function nudge(q, c, x, y, z) {
  const s = x * x + y * y + z * z;
  if (s > 0.04) {
    // more than 11 degrees in one tick is a mistake somewhere
    const f = 0.2 / Math.sqrt(s);
    (x *= f), (y *= f), (z *= f);
  }
  (x *= 0.5), (y *= 0.5), (z *= 0.5);
  const a = q[c],
    b = q[c + 1],
    d = q[c + 2],
    w = q[c + 3];
  const X = a + x * w + y * d - z * b,
    Y = b - x * d + y * w + z * a,
    Z = d + x * b - y * a + z * w,
    W = w - x * a - y * b - z * d,
    l = 1.5 - 0.5 * (X * X + Y * Y + Z * Z + W * W);
  (q[c] = X * l), (q[c + 1] = Y * l), (q[c + 2] = Z * l), (q[c + 3] = W * l);
}

/** Add to K how a body with inverse inertia j[o..] gives at arm r, for every direction. */
function give(j, o, x, y, z) {
  const a = j[o],
    b = j[o + 1],
    c = j[o + 2],
    d = j[o + 3],
    e = j[o + 4],
    f = j[o + 5];
  const xy = d * z - e * y,
    xz = e * z - f * y,
    yx = c * x - a * z,
    yy = e * x - b * z,
    yz = f * x - c * z,
    zx = a * y - b * x,
    zy = b * y - d * x,
    zz = c * y - e * x;
  K[0] += z * xy - y * xz;
  K[1] += z * yy - y * yz;
  K[2] += z * zy - y * zz;
  K[3] += x * yz - z * yx;
  K[4] += x * zz - z * zx;
  K[5] += y * zx - x * zy;
}

/** The same along one direction n. */
function ease(j, o, rx, ry, rz, nx, ny, nz) {
  const x = ry * nz - rz * ny,
    y = rz * nx - rx * nz,
    z = rx * ny - ry * nx;
  return x * (j[o] * x + 2 * (j[o + 1] * y + j[o + 2] * z)) + y * (j[o + 3] * y + 2 * j[o + 4] * z) + z * j[o + 5] * z;
}
