// Walking, running and standing in boots. The walker (src/walker.js) says where each boot stands or flies; everything above follows from the feet:
// hips over the leg that carries, shoulders against the hips, arms against the legs. Nothing here counts time for itself, so a step that changes
// its mind, a turn or a stop needs no transition. Feet are places in the world: a boot that stands cannot slide, whatever the body does.
import { Vector3, Quaternion, MathUtils } from 'three';
import { AT } from './skeleton.js';
import { clamp, chestAt } from './carrier.js';
import { look } from './ride.js';
import { spring } from '../body.js';
import { CARRY, edge } from './strap.js';
import { shouldered, handOn, HOLDS_AT, SOLE_AT } from './bindings.js';
import { reach } from './handle.js';
import { wrap } from '../walker.js';

const { smoothstep: smooth, lerp } = MathUtils, { sin, cos, abs, max, min, sqrt, acos, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const pool = Array.from({ length: 24 }, () => new Quaternion());
let used = 0;
const turn = (axis, angle) => pool[(used = (used + 1) % 24)].setFromAxisAngle(axis, angle);
const v = new Vector3(), local = (p, q, x, y, z, out) => out.copy(p).add(v.set(x, y, z).applyQuaternion(q)); // out may be p itself
const half = new Quaternion(), relq = new Quaternion(), ONE = new Quaternion(), ZERO = new Vector3(), chestP = new Vector3(), facing = new Quaternion(), view = new Quaternion(), arm = new Quaternion(), shoe = new Quaternion(), other = new Quaternion(), lower = new Quaternion(), normal = new Vector3(), hip = new Vector3(), ankle = new Vector3(), shoulder = new Vector3(), joint = new Vector3(), gaze = new Vector3(), place = new Vector3();
const THIGH = 0.44, SHIN = 0.42, LEG = 0.852; // m: as long as a leg gets before the heel must come up
const TOE = 0.137, HEEL = -0.137; // m from the middle of the sole: what a boot rolls over
const HIPS = -0.2; // m behind the eyes
const GRIP = new Quaternion(-0.62, 0.668, 0.408, 0.02).normalize(); // how the fist lies round the edge of the carried board

export class Walk {
  /** Start walking. took: seconds since he reached for the board. stood: his two boots in the world, if he stands somewhere already. */
  start(w, took = 9, stood = null, yaw = 0) {
    this.took = took;
    this.from = null;
    this.channels = {};
    this.was = [null, null];
    this.beside = [new Vector3(), new Vector3()];
    this.pitch = [0, 0];
    this.pitch0 = [0, 0];
    if (!stood) return;
    // Out of the bindings: his boots stand where the board was, and he turns into the way he goes with his first small steps.
    w.body = PI / 2 - yaw;
    w.turning = true;
    for (let i = 0; i < 2; i++) {
      const f = w.feet[i * 2 - 1], s = stood[i];
      v.set(1, 0, 0).applyQuaternion(s.q);
      Object.assign(f, { x: s.p.x, z: s.p.z, y: w.ground.height(s.p.x, s.p.z), depth: min(w.sink, 0.036), heading: Math.atan2(v.x, -v.z), off: null });
    }
  }
  /** Fill the wish. The frame is the walker's place, axes of the world. */
  wish(o, w, dt, time, board, feet) {
    const yaw = PI / 2 - w.body, off = -wrap(w.yaw - w.body), run = w.run, speed = w.speed;
    facing.setFromAxisAngle(Y, yaw);
    view.setFromAxisAngle(Y, PI / 2 - w.yaw);
    const act = smooth(speed, 0.08, 1.1), fx = sin(w.body), fz = -cos(w.body);
    const ahead = speed > 0.05 ? (w.vel.x * fx + w.vel.z * fz) / speed : 0; // 1 forwards, -1 backwards
    const soft = clamp((w.sink - 0.016) / 0.17, 0, 1), rest = 1 - act;
    w.ground.normal(w.pos.x, w.pos.z, normal);
    const up = -(normal.x * fx + normal.z * fz) / max(normal.y, 0.4); // metres up a metre, the way his hips look
    const tread = spring(this, 'tread', act * (1 - run) * (1 - soft) * max(ahead, 0) * (1 - 0.7 * smooth(max(up, 0.4 * -up), 0.1, 0.4)), 4, dt); // strolling on firm ground: the hips over his feet, the leg that carries nearly straight
    const steep = smooth(-up * max(ahead, 0), 0.03, 0.3) * (1 - run);
    const breath = sin(time * 1.81), stir = sin(time * 0.61 + sin(time * 0.23)); // standing he breathes, and shifts his weight now and then

    // ---- the soles
    const one = w.feet[1].off != null ? (w.feet[-1].off != null ? 0 : -1) : w.feet[-1].off != null ? 1 : 0; // the leg that carries alone
    let apart = 0;
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1, f = w.feet[s], P = SOLES[i], u = w.swing(s), flies = f.off != null;
      w.ground.normal(f.x, f.z, normal);
      P.q.setFromUnitVectors(Y, normal).multiply(turn(Y, PI / 2 - f.heading));
      P.p.set(f.x, f.y - f.depth, f.z).add(this.beside[i]);
      const strike = act * (1 - 0.3 * soft) * (ahead > 0 ? lerp(0.27, 0.03, run) : 0.2) * ahead;
      let pitch;
      if (flies) {
        if (this.was[i] !== f.off) this.pitch0[i] = this.pitch[i];
        const m = act * lerp(0.35 + 0.5 * steep, 0.6, run), e = u * u * (3 - 2 * u) + m * u * (1 - u) ** 2, wide = w.deep(f.tx, f.tz), g0 = w.ground.height(P.p.x, P.p.z), low = P.p.y - g0;
        P.p.x += (f.tx - P.p.x) * e;
        P.p.z += (f.tz - P.p.z) * e;
        // clear of the snow at once, close over it when it comes down; running the heel comes up behind him
        const high = lerp((0.03 + 0.03 * act * (1 - steep) + 0.5 * (f.depth + wide)) * sin(PI * min(1, u * 1.15) ** 0.8), 0.23 * sin(PI * u ** 0.75) ** 1.3, run);
        P.p.y = w.ground.height(P.p.x, P.p.z) + lerp(low, -wide, smooth(u, 0.15, 1)) + high;
        w.ground.normal(f.tx, f.tz, normal);
        P.q.slerp(other.setFromUnitVectors(Y, normal).multiply(turn(Y, PI / 2 - f.th)), e);
        const fold = act * max(ahead, 0) * lerp(-0.62 * (1 - 0.75 * steep) * (1 - smooth(u, 0.12, 0.62)), -1.35 * (1 - smooth(u, 0.3, 0.86)), run);
        pitch = lerp(lerp(this.pitch0[i], fold, smooth(u, 0, 0.3)), strike, smooth(u, 0.6, 1));
      } else {
        const c = w.cycle(s) / w.duty;
        pitch = strike * (1 - smooth(c, 0, 0.16)) - act * smooth(c, 0.5, 1.02) ** 1.5 * (ahead > 0 ? lerp(0.55 - 0.2 * steep, 0.85, run) : 0.14) * ahead;
      }
      P.landed = !flies && this.was[i] != null;
      if (P.landed) (P.p.x -= this.beside[i].x), (P.p.z -= this.beside[i].z), this.beside[i].set(0, 0, 0);
      this.was[i] = f.off;
      P.pitch = pitch;
      P.flies = flies;
      apart += s * ((P.p.x - w.pos.x) * fx + (P.p.z - w.pos.z) * fz);
    }
    // ---- hips, over the leg that carries, and turned by the step
    const g = w.gather ?? 0, gather = g * g * (3 - 2 * g); // before a leap from standing: hips down and back, chest over his toes, arms behind him
    const stride = spring(this, 'stride', clamp(apart / 0.8, -1.2, 1.2), 26, dt), over = spring(this, 'over', one * (0.5 + 0.5 * act), 13, dt);
    const lean = spring(this, 'lean', (ahead * speed - (this.pace ?? ahead * speed)) / max(dt, 1 / 240), 9, dt); // he leans into a start and back into a stop
    this.pace = ahead * speed;
    const a = 2 * PI * w.phase, bounce = act * lerp(-0.017 * cos(a - 0.35), 0.03 * cos(a - 5), run);
    const tall = 0.932 - 0.007 * act + 0.035 * tread + 0.015 * steep - 0.075 * run - 0.035 * soft * act - 0.1 * min(max(up, 0.3 * -up), 0.8) * (0.35 + 0.65 * act) - 0.3 * gather, high = w.level - w.pos.y - w.sink;
    local(ZERO, facing, HIPS + 0.03 * act + 0.06 * tread + 0.03 * run + 0.05 * clamp(up, -0.6, 0.8) - 0.12 * gather, tall + high + bounce + 0.0025 * breath * rest, lerp(0.036, 0.022, run) * over + 0.012 * stir * rest, o.hips);
    // Where a leg would get too long the hips sink over it: a wide step, a steep slope.
    let low = 0;
    for (let i = 0; i < 2; i++) {
      const P = SOLES[i], s = i * 2 - 1, on = P.flies ? smooth(w.swing(s), 0.55 - 0.3 * steep, 1) : 1 - 0.9 * smooth(w.cycle(s) / w.duty, 0.6, 1.05) * act;
      const dx = P.p.x - w.pos.x - o.hips.x + s * 0.113 * fz, dz = P.p.z - w.pos.z - o.hips.z - s * 0.113 * fx, flat = max(sqrt(dx * dx + dz * dz) - 0.03, 0);
      low = max(low, on * (o.hips.y + w.pos.y - P.p.y - 0.087 - sqrt(max(LEG ** 2 - flat * flat, 0.2))));
    }
    const sunk = spring(this, 'low', min(low, 0.16), 22, dt);
    o.hips.y -= sunk;
    const tip = 0.04 * act + 0.14 * run + 0.2 * max(up, 0) * act - 0.08 * max(-up, 0) + clamp(0.012 * lean, -0.1, 0.14) + 0.34 * gather;
    o.pelvis.setFromAxisAngle(Y, yaw + 0.12 * off * rest + stride * lerp(0.1, 0.17, run)).multiply(turn(Z, -tip)).multiply(turn(X, over * lerp(0.06, 0.05, run) + 0.02 * stir * rest));
    o.chest
      .setFromAxisAngle(Y, yaw + 0.42 * clamp(off, -1.3, 1.3) - stride * lerp(0.1, 0.2, run))
      .multiply(turn(Z, -0.06 - 1.3 * tip - 0.05 * soft * act - 0.05 * run + 0.012 * breath))
      .multiply(turn(X, -0.03 * over - 0.015 * stir * rest));
    // The eyes stay on what he looks at, the neck carries what it can of it.
    const glance = rest * 0.03 * sin(time * 0.43 + 2 * sin(time * 0.17)), down = clamp(w.pitch, -0.8, 0.5) * 0.8 - 0.05 + 0.012 * breath, to = PI / 2 - w.yaw + glance;
    gaze.set(cos(to) * cos(down), sin(down), -sin(to) * cos(down));
    look(o.head, gaze, Y);
    relq.copy(o.pelvis).conjugate().multiply(o.chest);
    chestAt(o.hips, o.pelvis, half.slerpQuaternions(ONE, relq, 0.5), o.chest, chestP);

    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1, P = SOLES[i], F = o.foot[i];
      local(o.hips, o.pelvis, AT.hip[i].x, 0, AT.hip[i].z, hip).add(w.pos);
      // ---- a boot rolls over heel or toe, and the heel comes up as far as the leg needs it
      const roll = pitch => {
        const at = pitch < 0 ? TOE : HEEL;
        shoe.copy(P.q);
        local(P.p, shoe, at, 0, 0, place);
        shoe.multiply(turn(Z, pitch));
        local(place, shoe, -at, 0, 0, place);
        return local(place, shoe, AT.ankle.x, AT.ankle.y - 0.05, 0, ankle).distanceTo(hip);
      };
      // (only a foot he has left behind: before one in front of him or beside him the hips give way, above)
      let pitch = P.pitch, far = roll(pitch);
      const behind = smooth((hip.x - P.p.x) * fx + (hip.z - P.p.z) * fz, 0.02, 0.3), least = max(this.pitch[i] - 9 * dt, -1);
      for (let k = 0; k < 5 && far > LEG && pitch > least && !P.flies && behind; k++) far = roll((pitch = max(pitch - (behind * (far - LEG)) / 0.15, least)));
      const soft = spring(this, i ? 'roll1' : 'roll0', pitch, 28, dt); // no ankle snaps
      if (soft !== pitch) roll((pitch = soft));
      this.pitch[i] = pitch;
      F.free = true;
      local(place, shoe, 0, this.skis ? -SOLE_AT : -0.05, 0, F.p);
      F.q.copy(shoe);
      // A boot stands where it really came down, and the snow stops it there. In a hurried step that is a little beside the place it aimed for.
      if (P.landed && feet) {
        const b = feet[i].p;
        F.p.add(this.beside[i].subVectors(b.value, F.p).setY(0).clampLength(0, 0.2));
        for (const k of [b.speed, b.lead]) k.x = k.z = 0;
        b.goal.x = b.value.x;
        b.goal.z = b.value.z;
      }
      o.bend[i] = PI - acos(clamp((THIGH ** 2 + SHIN ** 2 - min(far, 0.856) ** 2) / (2 * THIGH * SHIN), -1, 1));
      // knees go where hips and toes agree
      const f = w.feet[s], toes = clamp(wrap((P.flies ? f.th : f.heading) - w.body), -0.9, 0.9);
      o.knee[i].set(cos(0.6 * toes), 0, sin(0.6 * toes) + s * 0.06).applyQuaternion(facing);
      // ---- arms against the legs: bent and quick when he runs, long and easy when he walks
      local(chestP, o.chest, 0, 0.448, s * 0.212, shoulder);
      const go = -s * stride, drift = 0.02 * sin(time * 1.7 + s) * rest;
      const lift = lerp((0.02 + 0.33 * go) * act, (go > 0 ? 0.82 : 0.62) * go + 0.1, run) + rest * (-0.02 + 0.03 * s) + drift - 1.15 * gather;
      const bend = lerp(0.36 + 0.2 * act * max(go + 0.2, 0), 1.5 - (go > 0 ? 0.3 : -0.16) * go, run);
      arm.copy(facing).multiply(turn(Y, 0.3 * clamp(off, -1.3, 1.3))).multiply(turn(X, -s * (0.17 + 0.1 * soft * act + 0.03 * run))).multiply(turn(Z, lift));
      local(shoulder, arm, 0, -0.3, 0, joint);
      local(joint, lower.copy(arm).multiply(turn(Y, s * 0.35 * run)).multiply(turn(Z, bend)), 0, -0.27, 0, o.wrist[i]);
      o.elbow[i].set(-1, 0, 0).applyQuaternion(arm);
      o.hand[i].setFromAxisAngle(Y, s * 0.24 + drift * 4).multiply(turn(Z, -0.06 + 0.1 * go * act));
      o.curl[i] = 0.26 + 0.6 * run;
      o.hold[i].firm = 0;
    }
    if (this.bare) {
      // He has none with him: both arms swing, and the place of a board lies under his boots, where the next movement looks for it.
      o.board.p.copy(ZERO);
      o.board.q.copy(facing);
      this.took = 9;
      this.from = null;
      return this.#done(o, w, view);
    }
    // The board goes under the right arm. He bends to it, takes it by the edge and brings it up. There it goes with his ribs.
    this.took += dt;
    const lifted = this.skis ? smooth(this.took, 0.42, 1.1) : smooth(this.took, 0.15, 0.85), bow = this.skis ? smooth(this.took, -0.06, 0.3) * (1 - smooth(this.took, 0.46, 1.1)) : 1 - smooth(this.took, 0.25, 0.9); // skis lie flat beside him: first the hand has to be there
    if (!this.from) this.from = { p: board.p.clone(), q: board.q.clone() };
    const aside = spring(this, 'aside', smooth(-w.pitch, 0.35, 1), 7, dt), back = 0.24 * aside;
    if (this.skis) {
      // Over his right shoulder: they go where it goes.
      half.copy(facing).multiply(turn(Y, 0.42 * clamp(off, -1.3, 1.3) - 0.08 * stride)).multiply(turn(Z, -0.25 * tip + 0.02 * stride));
      shouldered(local(chestP, o.chest, -0.01, 0.548, 0.158, place), half, o.board);
    } else {
    o.board.p.copy(CARRY.p);
    // Looking down at his feet he lets it slide back and holds it off a little, or it lies across the whole picture.
    o.board.p.x += 0.02 * run + 0.06 * tread - 0.035 * stride - back;
    o.board.p.z += 0.03 * over + 0.03 * aside;
    o.board.p.y += high + 0.035 * tread - 0.7 * sunk + 0.8 * bounce - 0.02 * run - 0.1 * min(abs(up), 0.8) * (0.35 + 0.65 * act) * 0.6;
    o.board.p.applyQuaternion(half.copy(facing).multiply(turn(Y, 0.42 * clamp(off, -1.3, 1.3)))); // with his shoulders
    o.board.q.copy(half).multiply(turn(Y, -0.05 * stride - 0.12 * aside)).multiply(turn(Z, 0.03 * stride - 0.14 * aside)).multiply(CARRY.q);
    }
    if (lifted < 1) {
      o.board.p.lerpVectors(this.from.p, v.copy(o.board.p), lifted);
      o.board.q.copy(other.copy(this.from.q).slerp(o.board.q, lifted));
    }
    if (bow > 0.001) {
      o.hips.y -= 0.3 * bow;
      o.hips.addScaledVector(v.set(1, 0, 0).applyQuaternion(facing), -0.12 * bow);
      o.pelvis.slerp(other.copy(facing).multiply(turn(Z, -0.7)), bow);
      o.chest.slerp(other.copy(facing).multiply(turn(Z, -1.3)), bow);
      for (let i = 0; i < 2; i++) o.bend[i] = lerp(o.bend[i], 1.55, bow);
    }
    if (this.skis) {
      const far = (this.far = lerp(0.2, HOLDS_AT, lifted)), h = o.hold[1];
      handOn(o.board, far, o.wrist[1]);
      o.elbow[1].set(0.1, -0.85, 0.45).applyQuaternion(facing);
      o.curl[1] = 0.95;
      handOn(board, far, h.p, h.q);
      h.firm = smooth(this.took, 0.95, 1.35);
      o.curl[0] = 1.02; // the poles
      return this.#done(o, w, view);
    }
    edge(o.board.p, o.board.q, o.wrist[1], -back * lifted); // the hand stays where it was
    o.elbow[1].set(-0.75, -0.1, 0.6).applyQuaternion(facing);
    o.curl[1] = 0.95;
    // Once it hangs there the fist keeps hold of the edge, however the hips dip and the chest turns over a long step.
    edge(board.p, board.q, o.hold[1].p, -back * lifted); // where the board really is
    o.hold[1].q.copy(board.q).multiply(GRIP);
    o.hold[1].firm = smooth(this.took, 0.85, 1.15);
    return this.#done(o, w, view);
  }
  #done(o, w, view) {
    if (w.hands) reach(o, w, view);
    o.exact = 1;
    o.ease = 1;
    return o;
  }
}
const SOLES = [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion(), pitch: 0, flies: false, landed: false }));
