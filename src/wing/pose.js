// The body in the air: how he holds arms, legs, back and head in every moment of a flight. Only wishes, as everywhere (src/motion/carrier.js brings each joint there with the strength of muscles).
// The frame is the body itself: Y runs from the hips to the head, X is where chest and toes look, Z is his right. So one and the same frame stands upright at the leap, lies on the air
// and hangs under the canopy. A pose is a row of numbers, and what he does is a mixture of rows: nothing has to be cut from one movement into the next.
import { Vector3, Quaternion, Matrix4, MathUtils } from 'three';
import { AT, STANCE } from '../motion/skeleton.js';
import { chestAt, clamp } from '../motion/carrier.js';
import { look } from '../motion/ride.js';

const { smoothstep: smooth, lerp } = MathUtils, { sin, cos, max, min, abs, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const t = new Quaternion(), turn = (axis, a) => t.setFromAxisAngle(axis, a);
const f = new Vector3(), r = new Vector3(), head = new Vector3(), belly = new Vector3(), m = new Matrix4(), lean = new Quaternion();

export const SWAY = 0.22; // of a dodge, through his own eyes
/** How he lies in the air: the turn of his body from its heading, how far the head stands over the horizon (PI / 2: upright), and the bank (right side down). */
export function framed(heading, rise, bank, out) {
  f.set(sin(heading), 0, -cos(heading));
  r.set(cos(heading), 0, sin(heading));
  head.copy(f).multiplyScalar(cos(rise)).addScaledVector(Y, sin(rise));
  belly.copy(f).multiplyScalar(sin(rise)).addScaledVector(Y, -cos(rise));
  out.setFromRotationMatrix(m.makeBasis(belly, head, r));
  return bank ? out.premultiply(lean.setFromAxisAngle(f, bank)) : out;
}

// One row: bend of the back (forward positive), of the hips, turn and side bend of the chest | for each side: wrist seen from the shoulder (forward, up, out), elbow (the way it points) |
// for each side: foot seen from the hips (forward, up, out), how far the toes point down | knees apart, curl of the fingers, tilt of the hand
const row = ({ back = 0, hips = 0, twist = 0, side = 0, arm, left = arm, right = arm, elbow = [-0.5, -0.85, 0], elbows = [elbow, elbow], foot, feet = [foot, foot], knees = 0.12, curl = 0.05, hand = 0 }) =>
  Float64Array.from([back, hips, twist, side, ...left, ...elbows[0], ...right, ...elbows[1], ...feet[0], ...feet[1], knees, curl, hand]);
const THIGH = 0.44, SHIN = 0.42, LEG = 0.855; // m, as in src/motion/walk.js
const N = 27, ARM = 4, FOOT = 16, STAND = 0.288; // the boots as far apart as on a board: a fall takes the body over as it is
const POSES = {
  // on the air: arms out and swept, back hollow, legs spread, toes long
  glide: row({ back: -0.2, hips: -0.04, arm: [-0.06, -0.25, 0.495], foot: [-0.12, -0.968, STAND, 1.1] }),
  // steep down: a dart
  dive: row({ back: -0.06, arm: [-0.05, -0.485, 0.275], elbow: [-0.7, -0.4, 0.3], foot: [-0.13, -0.985, 0.19, 1.18], curl: 0.25 }),
  // chest up against the air: arms wide and a little before him, a round back, soft knees
  flat: row({ back: 0.1, hips: 0.1, arm: [0.09, -0.08, 0.545], foot: [0.0, -0.93, STAND + 0.03, 0.95] }),
  // knees drawn in, arms down: a brake
  brake: row({ back: 0.24, hips: 0.35, arm: [0.32, -0.17, 0.4], elbow: [-0.6, -0.5, 0.5], foot: [0.36, -0.62, 0.26, 0.5], knees: 0.4 }),
  // the leap: chest open, arms thrown up and out, one leg before him, the other pushing off
  leap: row({ back: -0.1, hips: 0.12, twist: 0.12, left: [0.24, 0.2, 0.42], right: [0.02, 0.3, 0.44], elbow: [-0.7, -0.6, 0.2], feet: [[-0.42, -0.74, 0.1, 0.9], [0.36, -0.7, 0.11, 0.1]], knees: 0.15, curl: -0.05 }),
  // under the canopy: hands up at the toggles, legs hang
  hang: row({ back: 0.04, hips: 0.1, arm: [0.17, 0.36, 0.07], elbow: [-0.1, -0.9, 0.55], foot: [-0.02, -0.985, 0.13, 0.45], knees: 0.1, curl: 0.95 }),
  // both toggles down: he stops the canopy
  flare: row({ back: 0.16, hips: 0.22, arm: [0.2, -0.36, 0.17], elbow: [-0.8, -0.3, 0.35], foot: [0.14, -0.93, 0.13, 0.0], knees: 0.12, curl: 0.95 }),
  // the canopy pulls him upright: everything swings forward and up
  jerk: row({ back: 0.3, hips: 0.4, arm: [0.32, 0.38, 0.22], elbow: [-0.3, -0.8, 0.5], foot: [0.52, -0.68, 0.18, 0.2], knees: 0.2, curl: 0.4 }),
};
// Through his own eyes: where his gloves are in the picture, not where they are on him. So neither a bank nor a pull carries a sleeve across the view, they stay low at both sides, and under the canopy up at
// the toggles. across, up: parts of half the picture; near, m from the lens; elbow, out: the way it points as seen from there (out, up, back).
const OWN = { fly: [0.8, -0.48, 0.46], dive: [0.86, -0.88, 0.41], flat: [0.86, -0.37, 0.46], hang: [0.9, 0.68, 0.4], flare: [0.86, -0.72, 0.34], elbow: [1, 0, 0.1], out: [1, -0.45, 0.35] };
const SIDES = [0.42, 1.1]; // however narrow or wide the picture is, his hands are this far apart: across for each metre ahead
const APART = [0.6, 1.17]; // the same for the toggles over him: in a narrow picture (a phone held upright) only his gloves reach in from the sides, instead of touching in the middle
const FAR = 0.54; // m from the shoulder: nobody flies with a straight arm
const sum = new Float64Array(N), part = new Float64Array(N);
const put = (pose, k) => { if (k > 0) for (let i = 0; i < N; i++) sum[i] += (pose[i] - sum[i]) * min(k, 1); };
const shift = (i, a, b, c, k) => { sum[i] += a * k; sum[i + 1] += b * k; sum[i + 2] += c * k; };

export class Pose {
  q = new Quaternion();
  rise = PI / 2; // of his head over the horizon
  bank = 0;
  up = 1; // 0 he lies on the air, 1 he is upright
  reach = 0; // s since he reached for the handle of the canopy
  gaze = new Vector3(0, 0, -1);
  own = 0; // 0..1: he is seen through his own eyes (follow.js)
  view = { q: new Quaternion(), at: new Vector3(), high: 0.71, wide: 1.27 }; // the lens then: how it is turned, where it is from the root of his neck as he looks, half its picture for each metre ahead
  #mine = [0, 0]; // how much of each hand goes by that picture
  #inside = false;
  #legs = 0; // the legs trail behind a turn
  #way = new Vector3();
  begin(heading) {
    this.up = 1;
    this.rise = PI / 2 - 0.12;
    this.bank = this.#legs = 0;
    this.#mine.fill(0);
    this.gaze.set(sin(heading), -0.1, -cos(heading));
  }
  /** One picture on. fly: the flight (flight.js). stage: 'leap', 'fly' or 'chute'. open 0..1: how far he has laid himself on the air. lands 0..1: he reaches for it with his feet. */
  step(fly, { stage, lands = 0, open = 1, sight = null }, dt) {
    const chute = stage === 'chute';
    // From the run upright over his toes on to the air in one movement; under the canopy its pull stands him up again.
    const upright = chute ? smooth(fly.open, 0.25, 0.8) : 1 - open;
    this.up += (upright - this.up) * (1 - Math.exp(-(chute ? 5.5 : 9) * dt));
    const stands = chute ? PI / 2 + 0.1 - 0.35 * fly.pitch - 0.16 * fly.flare : PI / 2 - 0.12;
    const wants = lerp(fly.pitch, stands, this.up);
    this.rise += (wants - this.rise) * (1 - Math.exp(-(this.up > 0.02 ? 16 : 60) * dt));
    this.bank = fly.bank * (chute ? 0.9 : 1 - 0.7 * this.up);
    // Through his own eyes a dodge only sways him, as it does the lens: the body turning over under it would beat arms and cloth through the picture.
    if (!fly.dodging) this.#inside = this.own > 0.5;
    framed(fly.heading, this.rise, this.bank + (this.#inside ? SWAY * sin(fly.roll) : fly.roll), this.q);
    this.#legs += (fly.hand.bank.v - this.#legs) * (1 - Math.exp(-5 * dt));
    // His eyes are ahead of him: into the bend, and down to where he will be.
    const way = this.#way.copy(sight ?? fly.vel).normalize();
    if (!sight) way.applyAxisAngle(Y, -0.42 * clamp(fly.turnRate / 0.45, -1, 1) - 0.25 * fly.hand.bank.v);
    way.y += chute ? -0.25 - 0.3 * lands : 0.1;
    this.gaze.lerp(way.normalize(), 1 - Math.exp(-7 * dt)).normalize();
  }
  /** Fills in the wish for the body. */
  wish(o, fly, { stage, lands = 0, open = 1, time = 0 }) {
    const chute = stage === 'chute', nod = fly.hand.pitch.v, hard = fly.hand.bank.v, brake = fly.hand.brake.v, v = min(fly.speed / 55, 1.3);
    sum.set(POSES.glide);
    if (!chute) {
      put(POSES.dive, smooth(nod, 0, 1) * 0.92);
      put(POSES.flat, smooth(-nod, 0, 1) * 0.85);
      put(POSES.brake, brake);
      // The arm on the inside of the bend draws in and drops, the other one reaches out. The legs steer the other way, a moment later.
      const s = hard, one = (i, k) => shift(ARM + 6 * i, 0.05 * max(-k, 0) - 0.05 * max(k, 0), -0.17 * max(k, 0) + 0.13 * max(-k, 0), -0.13 * max(k, 0) + 0.03 * max(-k, 0), 1);
      one(1, s);
      one(0, -s);
      sum[3] += 0.16 * s; // side bend into the turn
      sum[2] += -0.2 * s;
      shift(FOOT, 0.1 * max(-this.#legs, 0), 0.05 * max(-this.#legs, 0), 0, 1);
      shift(FOOT + 4, 0.1 * max(this.#legs, 0), 0.05 * max(this.#legs, 0), 0, 1);
      // A dodge: over he goes, one arm high, the other at his side.
      if (fly.dodging && !this.#inside) {
        const k = sin(PI * clamp(abs(fly.roll) / (2 * PI), 0, 1)) ** 0.6, high = fly.dodging > 0 ? 0 : 1, a = ARM + 6 * high, b = ARM + 6 * (1 - high);
        for (const [i, to] of [[a, [0.02, 0.45, 0.3]], [b, [0.16, -0.42, 0.14]]]) for (let c = 0; c < 3; c++) sum[i + c] += (to[c] - sum[i + c]) * k;
        shift(FOOT, 0, 0.05, -0.1, k);
        shift(FOOT + 4, 0, 0.05, -0.1, k);
      }
      put(POSES.leap, 1 - open);
      // The air shakes what is stretched into it, the more the faster; about to let go it shakes hard.
      const shake = (0.004 + 0.011 * v * v + 0.03 * fly.strain) * open;
      for (let i = 0; i < 2; i++) {
        sum[ARM + 6 * i] += shake * (sin(time * 41 + i * 2.1) + 0.6 * sin(time * 67 + i));
        sum[ARM + 6 * i + 1] += 0.6 * shake * sin(time * 53 + i * 1.3);
        sum[FOOT + 4 * i] += 0.8 * shake * sin(time * 37 + i * 2.7);
      }
    } else {
      put(POSES.hang, 1);
      put(POSES.flare, smooth(fly.flare, 0.05, 0.9));
      const pull = clamp(hard, -1, 1) * (1 - fly.flare);
      shift(ARM, 0.06, -0.5, 0.08, max(-pull, 0) * 0.9);
      shift(ARM + 6, 0.06, -0.5, 0.08, max(pull, 0) * 0.9);
      // While it fills: first the hand at the small of his back throws the little chute out, then the pull swings him up.
      const throws = 1 - smooth(fly.open, 0.18, 0.4), jerk = smooth(fly.open, 0.35, 0.6) * (1 - smooth(fly.open < 1 ? 0 : fly.after, 0.05, 0.7));
      put(POSES.jerk, jerk);
      if (throws > 0) {
        part.set(POSES.glide);
        const out = smooth(fly.open, 0.05, 0.2);
        part[ARM + 6] = lerp(-0.2, -0.16, out);
        part[ARM + 7] = lerp(-0.42, -0.06, out);
        part[ARM + 8] = lerp(0.02, 0.5, out);
        part[ARM + 9] = -0.9;
        part[ARM + 10] = -0.1;
        part[ARM + 11] = 0.5;
        put(part, throws);
      }
      // Legs swing after him, and before the snow comes they reach for it.
      const swing = 0.04 * sin(time * 1.9) + 0.03 * sin(time * 3.1 + 1);
      shift(FOOT, swing, 0, 0, 1 - lands);
      shift(FOOT + 4, swing * 0.7 + 0.02, 0, 0, 1 - lands);
      shift(FOOT, 0.16, 0.05, 0, lands);
      shift(FOOT + 4, -0.04, 0.02, 0, lands);
    }
    this.#fill(o);
    this.#frame(o, fly, chute, open);
    return o;
  }
  /** His hands as his own picture wants them. */
  #frame(o, fly, chute, open) {
    const { view, own } = this, nod = fly.hand.pitch.v, hard = fly.hand.bank.v, much = own * (chute ? smooth(fly.open, 0.55, 0.95) : smooth(open, 0.35, 1));
    if (own <= 0) return void this.#mine.fill(0);
    sees.copy(this.q).conjugate().multiply(view.q);
    eye.copy(AT.neck).applyQuaternion(o.chest).add(ribs).add(arm.copy(view.at).applyQuaternion(sees));
    for (let i = 0; i < 2; i++) {
      const k = 2 * i - 1, w = (this.#mine[i] += (much - this.#mine[i]) * 0.2);
      if (w < 0.002) continue;
      // Flying: the hand on the outside of the bend comes up a little, the inner one sinks. Under the canopy the one that pulls its toggle comes down at the side.
      const down = chute ? max(clamp(k * hard, 0, 1) * 0.75, smooth(fly.flare, 0.05, 0.9)) : 0;
      for (let c = 0; c < 3; c++) at[c] = chute ? lerp(OWN.hang[c], OWN.flare[c], down) : lerp(lerp(OWN.fly[c], OWN.dive[c], smooth(nod, 0, 1)), OWN.flat[c], smooth(-nod, 0, 1));
      if (!chute) at[1] -= 0.14 * k * hard;
      const across = clamp(at[0] * view.wide, ...(chute ? [lerp(APART[0], SIDES[0], down), lerp(APART[1], SIDES[1], down)] : SIDES));
      arm.set(k * across, at[1] * view.high, -1).multiplyScalar(at[2]).applyQuaternion(sees).add(eye);
      const from = face.copy(AT.shoulder[i]).applyQuaternion(o.chest).add(ribs), far = arm.distanceTo(from);
      if (far > FAR) arm.sub(from).multiplyScalar(FAR / far).add(from);
      o.wrist[i].lerp(arm, w);
      const bends = chute ? OWN.out : OWN.elbow; // under the canopy the elbow stands out at the side and a little below the fist, so that the toggle comes out of the fist and not out of his wrist
      o.elbow[i].lerp(arm.set(k * bends[0], bends[1], bends[2]).applyQuaternion(sees), w);
    }
  }
  #fill(o) {
    const s = sum;
    o.hips.set(0, 0, 0);
    o.pelvis.setFromAxisAngle(Z, -s[1]);
    o.chest.setFromAxisAngle(Y, s[2]).multiply(turn(X, s[3])).multiply(turn(Z, -s[0]));
    half.copy(o.pelvis).conjugate().multiply(o.chest);
    chestAt(o.hips, o.pelvis, rel.slerpQuaternions(ONE, half, 0.5), o.chest, ribs);
    look(o.head, face.copy(this.gaze).applyQuaternion(back.copy(this.q).conjugate()), over.copy(Y).applyQuaternion(back));
    // The boots stand on a board that is not there: tilted as his toes point. So the body is the same one that rides, and a fall knows it.
    const tilt = (s[FOOT + 3] + s[FOOT + 7]) / 2;
    o.board.p.set((s[FOOT] + s[FOOT + 4]) / 2, (s[FOOT + 1] + s[FOOT + 5]) / 2, (s[FOOT + 6] - s[FOOT + 2]) / 2);
    o.board.q.setFromAxisAngle(Z, -tilt);
    for (let i = 0; i < 2; i++) {
      const k = 2 * i - 1, a = ARM + 6 * i, b = FOOT + 4 * i, foot = o.foot[i];
      foot.free = false;
      foot.p.set(s[b], s[b + 1], k * s[b + 2]).sub(o.board.p).applyQuaternion(back.copy(o.board.q).conjugate());
      foot.q.setFromAxisAngle(Z, tilt - s[b + 3]).multiply(turn(Y, STANCE[i] * (i ? 1.4 : 0.8)));
      o.knee[i].set(1, 0, k * s[24]);
      // Nothing carries him: his legs are as long as he makes them, straight too.
      leg.copy(AT.ankle).applyQuaternion(foot.q).add(foot.p).applyQuaternion(o.board.q).add(o.board.p).sub(hip.copy(AT.hip[i]).applyQuaternion(o.pelvis));
      o.bend[i] = PI - Math.acos(clamp((THIGH ** 2 + SHIN ** 2 - min(leg.length(), LEG) ** 2) / (2 * THIGH * SHIN), -1, 1));
      o.wrist[i].copy(AT.shoulder[i]).applyQuaternion(o.chest).add(ribs).add(arm.set(s[a], s[a + 1], k * s[a + 2]).applyQuaternion(o.chest));
      o.elbow[i].set(s[a + 3], s[a + 4], k * s[a + 5]).applyQuaternion(o.chest);
      o.hand[i].setFromAxisAngle(Z, s[26]);
      o.curl[i] = s[25];
      o.hold[i].firm = 0;
      o.touch[i] = 0;
    }
    o.exact = 1;
    o.knees = 0;
    o.ease = 1;
  }
}
const at = [0, 0, 0], eye = new Vector3(), sees = new Quaternion();
const ONE = new Quaternion(), half = new Quaternion(), rel = new Quaternion(), back = new Quaternion(), ribs = new Vector3(), arm = new Vector3(), face = new Vector3(), over = new Vector3(), leg = new Vector3(), hip = new Vector3();
