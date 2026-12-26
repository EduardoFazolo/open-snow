// Walking and standing in boots. The gait is measured (docs/RIDER.md); here it becomes a wish like any other movement.
// Feet are given as places in the world, so a planted boot cannot slide whatever the body above it does.
import { Vector3, Quaternion, MathUtils } from 'three';
import { AT } from './skeleton.js';
import { clamp, chestAt } from './carrier.js';
import { look } from './ride.js';
import { gait, spring } from '../body.js';
import { CARRY, edge } from './strap.js';
import { reach } from './handle.js';

const { smoothstep: smooth, lerp } = MathUtils;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), RAD = Math.PI / 180, ZERO = new Vector3();
const pool = Array.from({ length: 24 }, () => new Quaternion());
let used = 0;
const turn = (axis, angle) => pool[(used = (used + 1) % 24)].setFromAxisAngle(axis, angle);
const landing2 = new Vector3(), arm3 = new Vector3(), local = (p, q, x, y, z, out) => out.copy(p).add(arm3.set(x, y, z).applyQuaternion(q)); // out may be p itself
const half = new Quaternion(), relq = new Quaternion(), ONE = new Quaternion(), chestP = new Vector3(), facing = new Quaternion(), arm = new Quaternion(), foot = new Vector3(), shoe = new Quaternion(), landing = new Quaternion(), target = new Vector3(), normal = new Vector3(), rest = new Vector3(), hip = new Vector3(), ankle = new Vector3(), shoulder = new Vector3(), joint = new Vector3(), forward = new Vector3(), gaze = new Vector3();

export class Walk {
  /** Start walking from feet that stand somewhere already (world places), or from the walker's own. */
  start(w, took = 9) {
    this.took = took; // seconds since he reached for the board
    this.from = null;
    this.turned = undefined;
    this.channels = undefined;
    this.off = [new Vector3(), new Vector3()];
    this.speed = 0;
    this.side = w.side;
    facing.setFromAxisAngle(Y, Math.PI / 2 - w.yaw);
    this.plants = [-1, 1].map(s => {
      const f = w.feet[s];
      if (f.heading !== undefined && Math.hypot(f.x - w.pos.x, f.z - w.pos.z) < 0.85) return f;
      const p = local(w.pos, facing, 0, 0, s * 0.105, new Vector3());
      return { x: p.x, y: w.ground.height(p.x, p.z), z: p.z, depth: w.sink, heading: w.yaw + s * 0.09 };
    });
  }
  /** Fill the wish. The frame is the walker's place, axes of the world. */
  wish(o, w, dt, time, feet, board) {
    // Fresh off the board he still looks over its side, and turns into the way he goes while he picks it up.
    let yaw = Math.PI / 2 - w.yaw;
    if (this.took < 1.3 && board) {
      this.turned ??= Math.atan2(Math.sin(board.yaw - yaw), Math.cos(board.yaw - yaw));
      yaw += this.turned * (1 - smooth(this.took, 0.35, 1.25));
    }
    facing.setFromAxisAngle(Y, yaw);
    const moving = Math.min(w.speed / 1.35, 1.5), run = smooth(w.speed, 1.9, 3);
    const active = smooth(w.speed, 0.08, 0.35);
    this.speed = lerp(this.speed, moving, 1 - Math.exp(-10 * dt));
    const settle = 1 - active, drive = active * Math.min(1.12, this.speed);
    const cycle = (w.phase + (w.side < 0 ? 1 : 0)) * 0.5;
    const variation = 0.78 * Math.sin(time * 3.13) + 0.52 * Math.sin(time * 1.77 + 0.7);
    const sample = (key, p = cycle) => gait(key, p, variation);
    const swing = sample('rotation') * 0.15 * drive;
    const soft = clamp((w.sink - 0.016) / 0.17, 0, 1), strideWave = Math.sin(Math.PI * w.phase), extract = soft * active * strideWave ** 2;
    const rhythm = active * Math.min(1, this.speed * 1.8), rise = -Math.cos(2 * Math.PI * w.phase - 0.32);
    const breath = Math.sin(time * 1.81) * 0.012;
    local(ZERO, facing,
      -0.219 + 0.052 * rhythm + 0.1 * run,
      0.904 - w.sink + rhythm * (0.017 + 0.023 * rise + 0.006 * soft) - 0.035 * run + 0.004 * settle * Math.sin(time * 2),
      drive * 0.0013 * sample('lateral') + 0.006 * Math.sin(time * 1.65), o.hips);
    o.pelvis.setFromAxisAngle(Y, yaw + RAD * drive * sample('rotation')).multiply(turn(Z, -RAD * drive * sample('tilt'))).multiply(turn(X, RAD * rhythm * sample('list')));
    o.chest
      .setFromAxisAngle(Y, yaw + RAD * 0.74 * drive * sample('shoulder'))
      .multiply(turn(Z, -0.06 - 0.024 * moving - 0.045 * soft - 0.035 * extract - 0.12 * run + breath))
      .multiply(turn(X, -0.48 * RAD * drive * sample('list') + 0.012 * Math.sin(time * 2.1)));
    // The head goes where the walker looks; the neck carries what it can of it.
    const glance = spring(this, 'glance', -0.035 * swing + 0.045 * Math.sin(time * 1.13), 12, dt), down = clamp(w.pitch, -0.7, 0.5) * 0.8 - 0.06 + breath;
    gaze.set(Math.cos(yaw + glance) * Math.cos(down), Math.sin(down), -Math.sin(yaw + glance) * Math.cos(down));
    look(o.head, gaze, Y);
    relq.copy(o.pelvis).conjugate().multiply(o.chest);
    chestAt(o.hips, o.pelvis, half.slerpQuaternions(ONE, relq, 0.5), o.chest, chestP);
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1, f = w.feet[s];
      let landed = false;
      // Walker.place leaves old print records intact. Adopt one only after the corresponding support transition.
      if (s === w.side && this.side !== w.side) {
        this.plants[i] = f;
        this.off[i].set(0, 0, 0);
        landed = feet?.[i].free;
      }
      const { x, y, z, depth, heading } = this.plants[i], phase = cycle + (i ? 0 : 0.5);
      foot.set(x, y - depth, z).add(this.off[i]).sub(w.pos);
      w.ground.normal(x, z, normal);
      const slope = Math.hypot(normal.x, normal.z);
      shoe.setFromUnitVectors(Y, normal).multiply(turn(Y, Math.PI / 2 - heading));
      if (s !== w.side && active > 0) {
        // The swinging foot starts at its last contact. Predict the same landing Walker will emit, including the stance offset.
        const p = w.phase, h = Math.atan2(w.vel.x, -w.vel.z), ahead = (1.34 - p) * (0.2 + 0.36 * w.speed);
        const tx = Math.sin(h) * ahead + Math.cos(h) * s * 0.1, tz = -Math.cos(h) * ahead + Math.sin(h) * s * 0.1, wx = tx + w.pos.x, wz = tz + w.pos.z;
        const deep = w.depthAt(wx, wz) * (0.88 + 0.24 * Math.abs(Math.sin(wx * 91.7 + wz * 47.3)));
        target.set(tx, w.ground.height(wx, wz) - w.pos.y - deep, tz);
        const t = smooth(p, 0.15 + 0.07 * soft, 1);
        w.ground.normal(wx, wz, normal);
        shoe.slerp(landing.setFromUnitVectors(Y, normal).multiply(turn(Y, Math.PI / 2 - h - s * 0.09)), t);
        foot.lerp(target, t);
        foot.y += (0.017 + 0.1 * run) * Math.sin(Math.PI * t) + 0.074 * extract;
        foot.addScaledVector(forward.copy(Z).applyQuaternion(facing), s * 0.024 * soft * Math.sin(Math.PI * t));
      }
      if (settle && (s !== w.side || Math.cos(heading - w.yaw) < 0.5)) {
        // Replant both feet if a turn in place would cross the legs. A new, unprinted contact: stay above the rim of the old print.
        local(ZERO, facing, 0.074 - s * 0.046, 0, s * 0.15, rest);
        rest.y = w.ground.height(w.pos.x + rest.x, w.pos.z + rest.z) - w.pos.y - Math.min(w.sink, 0.036);
        foot.lerp(rest, settle);
        w.ground.normal(w.pos.x + rest.x, w.pos.z + rest.z, normal);
        shoe.slerp(landing.setFromUnitVectors(Y, normal).multiply(turn(Y, yaw - s * 0.18)), settle);
      }
      // Keep the active heel or toe fixed in the print as the foot rolls.
      const pitch = RAD * active * sample('toe', phase) * (1 - 0.28 * soft), at = pitch < 0 ? 0.14 : -0.137;
      local(foot, shoe, at, 0, 0, foot);
      shoe.multiply(turn(Z, pitch));
      local(foot, shoe, -at, 0, 0, foot);
      local(o.hips, o.pelvis, AT.hip[i].x, 0, AT.hip[i].z, hip);
      local(foot, shoe, -0.052, 0.087, 0, ankle);
      const flex = RAD * (sample('knee', phase) + soft * (2 + (s === w.side ? 3 : 6) * strideWave ** 2) + run * (s === w.side ? 14 : 34) * strideWave ** 2);
      // Blend the free ankle into the clinical arc between the two rockers, keeping terrain height and the contacts at both ends.
      if (s !== w.side) {
        const free = smooth(w.phase, 0.08, 0.4) * (1 - smooth(w.phase, 0.72, 1));
        const thigh = RAD * (sample('hip', phase) - 8 + soft * 15 * strideWave ** 2);
        forward.copy(X).applyQuaternion(facing);
        const correction = free * rhythm * (0.44 * Math.sin(thigh) + 0.42 * Math.sin(thigh - flex) - ankle.clone().sub(hip).dot(forward));
        ankle.addScaledVector(forward, correction);
        foot.addScaledVector(forward, correction);
      }
      const F = o.foot[i];
      F.free = true;
      local(foot, shoe, 0, -0.05, 0, F.p).add(w.pos);
      // A boot stands where it really came down, and the snow stops it there. In a hurried step that is a little beside the print it aimed for.
      if (landed) {
        const b = feet[i].p;
        F.p.add(this.off[i].subVectors(b.value, F.p).setY(0).clampLength(0, 0.25));
        for (const k of [b.speed, b.lead]) (k.x = 0), (k.z = 0);
        (b.goal.x = b.value.x), (b.goal.z = b.value.z);
      }
      F.q.copy(shoe);
      o.bend[i] = Math.max(flex, settle * 0.12);
      o.knee[i].set(1, 0, s * (0.1 + 0.08 * soft)).applyQuaternion(facing);
      local(chestP, o.chest, 0, 0.448, s * 0.212, shoulder);
      const drift = Math.sin(time * 1.7 + s) * 0.021;
      const lift = RAD * drive * clamp(sample('arm', phase), -24, 14) * (1 + 0.9 * run) + settle * (-0.14 + 0.05 * s) + drift;
      const bend = RAD * lerp(28, sample('elbow', phase), rhythm) + run * 0.85;
      const spread = 0.18 + 0.33 * slope + 0.095 * soft + 0.04 * Math.sin(time * 3 + s);
      arm.copy(facing).multiply(turn(X, -s * spread)).multiply(turn(Z, lift));
      local(shoulder, arm, 0, -0.3, 0, joint);
      local(joint, landing.copy(arm).multiply(turn(Z, bend)), 0, -0.27, 0, o.wrist[i]);
      o.elbow[i].set(-1, 0, 0).applyQuaternion(arm);
      o.hand[i].setFromAxisAngle(Y, s * (0.24 + 0.15 * swing) + drift * 5).multiply(turn(Z, -0.09 + s * 0.11 * swing + drift * 4));
      o.curl[i] = 0.24 + 0.14 * s * swing;
      o.hold[i].firm = 0;
    }
    // The board goes under the right arm. He bends to it, takes it by the edge and brings it up.
    this.took += dt;
    const up = smooth(this.took, 0.15, 0.85), bow = 1 - smooth(this.took, 0.25, 0.9);
    if (!this.from) this.from = { p: board.p.clone(), q: board.q.clone() };
    const step = 0.012 * rhythm * Math.sin(2 * Math.PI * w.phase - 0.9);
    o.board.p.copy(CARRY.p).add(arm3.set(0, -w.sink + step + 0.02 * rhythm * rise, 0)).applyQuaternion(facing);
    o.board.q.copy(facing).multiply(turn(Y, 0.03 * swing)).multiply(CARRY.q);
    if (up < 1) {
      o.board.p.lerpVectors(this.from.p, landing2.copy(o.board.p), up);
      o.board.q.copy(landing.copy(this.from.q).slerp(o.board.q, up));
    }
    if (bow > 0.001) {
      o.hips.y -= 0.3 * bow;
      o.hips.addScaledVector(forward.copy(X).applyQuaternion(facing), -0.12 * bow);
      o.pelvis.slerp(landing.copy(facing).multiply(turn(Z, -0.7)), bow);
      o.chest.slerp(landing.copy(facing).multiply(turn(Z, -1.3)), bow);
      for (let i = 0; i < 2; i++) o.bend[i] = lerp(o.bend[i], 1.55, bow);
    }
    edge(o.board.p, o.board.q, o.wrist[1]);
    o.elbow[1].set(-0.75, -0.1, 0.6).applyQuaternion(facing);
    o.curl[1] = 0.95;
    if (w.hands) reach(o, w, facing);
    o.exact = 1;
    o.ease = 1;
    this.side = w.side;
    return o;
  }
}
