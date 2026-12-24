import * as THREE from 'three/webgpu';
import { Walker } from './walker.js';
import { Rider } from './rider.js';
import { Figure } from './figure.js';
import { spring } from './body.js';
import { obstacles } from './motion/obstacles.js';
// The lens of a helmet camera, solved from landmarks in its film: 71 degrees up and down, 109 across on a wide screen.
// A narrower one works like a zoom: it pulls the far things in and cuts away the slope you stand on.
const LENS = 71;
const UP = new THREE.Vector3(0, 1, 0),
  V = () => new THREE.Vector3(),
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  DT = 1 / 120,
  clamp = THREE.MathUtils.clamp;
export class Play {
  keys = new Set();
  acc = 0;
  time = 0;
  dir = new THREE.Vector3(0, 0, -1);
  offset = V();
  yaw = 0;
  pitch = 0;
  idle = 9;
  fresh = true;
  safe = [];
  manual = false;
  prev = V();
  prevQ = new THREE.Quaternion();
  curQ = new THREE.Quaternion();
  at = V();
  q = new THREE.Quaternion();
  constructor(ground, tracks, cam, dom, resort) {
    this.resort = resort;
    this.rider = new Rider(ground);
    this.figure = new Figure();
    this.figure.obstacles = resort && obstacles(resort);
    this.walker = new Walker(ground);
    this.walking = false;
    this.steps = [];
    this.tracks = tracks;
    this.cam = cam;
    this.ground = ground;
    addEventListener('keydown', e => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'KeyR' && !e.repeat) this.rewind();
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('click', () => !this.replaying && dom.requestPointerLock?.());
    addEventListener('mousemove', e => {
      if (document.pointerLockElement === dom) this.look(e.movementX * 0.0026, e.movementY * 0.002);
    });
  }
  paused = false;
  ride = null;
  first = false;
  shake = 0;
  jolt = 0;
  joltV = 0;
  eyes = V();
  gaze = V();
  bank = 0;
  pov = 0;
  toggleView() {
    if (this.walking) return;
    this.first = !this.first;
    this.figure.headless(this.first);
    this.fresh = true;
    this.gaze.copy(this.dir);
    this.yaw = this.pitch = 0;
  }
  stats = { age: 0 };
  /** Nearest lift whose bottom station is within reach. */
  get nearLift() {
    const p = this.rider.pos;
    if (this.rider.vel.length() > 9) return null;
    let best = 45,
      hit = null;
    for (const l of this.resort.data.lifts) {
      const a = l.pts[0],
        d = Math.hypot(a[0] - p.x, a[2] - p.z);
      if (l.ride && d < best) {
        best = d;
        hit = l;
      }
    }
    return hit;
  }
  /** Step out of the bindings, or back in. */
  toggleWalk() {
    if (this.ride) return;
    const r = this.rider,
      w = this.walker;
    if (!this.walking) {
      if (r.vel.length() > 4 || !r.grounded) return;
      const y = Math.atan2(this.dir.x, -this.dir.z);
      w.place(r.pos.x, r.pos.z, y);
      w.pitch = -0.12;
      this.walking = true;
    } else {
      this.walking = false;
      this.start(w.pos.x, w.pos.z, w.yaw, 1.5);
    }
    this.figure.root.visible = true;
    this.stats.age = 0;
  }
  footprint(e, speed) {
    if (e.type === 'step') this.tracks.boot(e);
    else if (e.depth > 0.075) {
      const L = 0.13 + speed * 0.13;
      this.tracks.add(
        e.x + Math.sin(e.heading) * (0.13 + L),
        e.z - Math.cos(e.heading) * (0.13 + L),
        e.heading + Math.sin(e.x * 71) * 0.12,
        L,
        0.03,
        e.depth * 0.34,
        3,
      );
    }
  }
  #walk(dt) {
    const w = this.walker,
      on = (...k) => +k.some(c => this.keys.has(c)),
      pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean),
      ax = n => {
        const v = pad?.axes[n] ?? 0;
        return Math.abs(v) > 0.14 ? v : 0;
      };
    if (!this.manual) {
      w.input.x = clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + ax(0), -1, 1);
      w.input.y = clamp(on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - ax(1), -1, 1);
      w.input.run = !!on('ShiftLeft', 'ShiftRight');
      w.yaw += ax(2) * 2 * dt;
      w.pitch = clamp(w.pitch - ax(3) * 1.4 * dt, -1.45, 1.3);
    }
    for (; this.acc >= DT; this.acc -= DT) {
      w.step(DT);
      this.resort.collide(w);
    }
    if (this.figure.ahead) this.figure.ahead.value = 0;
    this.figure.updateWalk(w, dt, this.time);
    this.steps.length = 0;
    for (const e of w.events) {
      this.steps.push(e);
      this.footprint(e, w.speed);
    }
    w.events.length = 0;
    const r = this.rider,
      c = this.cam;
    r.pos.copy(w.pos);
    r.vel.copy(w.vel);
    r.edge = r.skid = 0;
    this.at.copy(w.pos);
    c.position.copy(w.eye);
    {
      const lean = clamp((-w.pitch - 0.35) / 0.8, 0, 1) * 0.13;
      c.position.x += Math.sin(w.yaw) * lean;
      c.position.z -= Math.cos(w.yaw) * lean;
    }
    /* looking down carries the head, and a helmet camera, forward over the toes */ c.rotation.set(
      w.pitch,
      -w.yaw,
      -w.roll,
      'YXZ',
    );
    this.dir.set(Math.sin(w.yaw), 0, -Math.cos(w.yaw));
    if (Math.abs(c.fov - LENS) > 0.05) {
      c.fov += (LENS - c.fov) * ease(4, dt);
      c.updateProjectionMatrix();
    }
  }
  toggleLift() {
    if (this.walking) this.toggleWalk();
    if (this.ride) return this.leaveLift(true);
    const l = this.nearLift;
    if (l) {
      this.ride = { lift: l, s: 0, v: 0 };
      this.rider.vel.set(0, 0, 0);
      this.pitch = -0.1;
    }
  }
  leaveLift(drop) {
    const l = this.ride;
    this.ride = null;
    if (!l || !drop) return;
    const n = this.ground.normal(this.rider.pos.x, this.rider.pos.z, V());
    this.start(this.rider.pos.x, this.rider.pos.z, Math.atan2(n.x, -n.z), 2);
  }
  #lift(dt) {
    // sit back and watch the valley; Space hurries it along
    const l = this.ride,
      r = this.rider,
      hang = { chair_lift: 3.6, mixed_lift: 3.7, gondola: 3.5, cable_car: 3.5 }[l.lift.kind] ?? (l.lift.mast > 7 ? 3.5 : 0);
    const real = { gondola: 5.5, cable_car: 8, chair_lift: 4.6, mixed_lift: 5, funicular: 10 }[l.lift.kind] ?? 3;
    l.v += (real - l.v) * ease(0.9, dt);
    l.s += l.v * dt;
    if (this.keys.has('Space') && l.v > 1.5) {
      const left = Math.max(l.lift.ride.len - 4 - l.s, 0);
      if (left > 5) {
        l.s += left;
        this.fresh = true;
        this.onSkip?.(left / real);
      }
    }
    const y = this.resort.along(l.lift.ride, l.s, this.at);
    if (!hang) this.at.y = this.ground.height(this.at.x, this.at.z);
    else this.at.y -= hang;
    r.pos.copy(this.at);
    r.normal.set(0, 1, 0);
    r.heading = -y;
    r.edge = 0;
    r.skid = 0;
    r.grounded = true;
    r.load = 1;
    this.#pose(this.curQ);
    this.q.slerp(this.curQ, ease(3, dt));
    if (l.s >= l.lift.ride.len - 3) {
      r.pos.x += Math.sin(r.heading) * 6;
      r.pos.z -= Math.cos(r.heading) * 6;
      this.leaveLift(true);
    }
  }
  trip = { m: 0, drop: 0, t: 0 };
  #from = null;
  /** Distance ridden, height lost and time since the last drop-in or lift. */
  #measure(dt) {
    const p = this.walking ? this.walker.pos : this.rider.pos,
      w = this.#from;
    if (this.ride) {
      this.trip = { m: 0, drop: 0, t: 0 };
      this.#from = null;
      return;
    }
    if (w && Math.hypot(p.x - w[0], p.z - w[2]) < 8) {
      this.trip.m += Math.hypot(p.x - w[0], p.y - w[1], p.z - w[2]);
      this.trip.drop += Math.max(w[1] - p.y, 0);
      this.trip.t += dt;
    } else this.trip = { m: 0, drop: 0, t: 0 };
    this.#from = [p.x, p.y, p.z];
  }
  look(x, y) {
    if (this.walking) {
      const w = this.walker;
      w.yaw += x * 0.85;
      w.pitch = clamp(w.pitch - y, -1.45, 1.3);
      return;
    }
    this.yaw -= x;
    this.pitch = clamp(this.pitch - y, this.first ? -1.4 : -0.7, 0.9);
    this.idle = 0;
  }
  start(x, z, heading, v = 3) {
    this.tracks.lift();
    if (this.walking) {
      this.walker.place(x, z, heading);
      return;
    }
    if (this.figure.ragdoll.active || this.rider.pos.distanceToSquared(this.at.set(x, this.rider.pos.y, z)) > 9) this.figure.reset();
    this.rider.place(x, z, heading, v);
    this.fresh = true;
    this.#pose(this.curQ);
    this.prevQ.copy(this.curQ);
    this.prev.copy(this.rider.pos);
    this.rider.forward(this.dir);
  }
  rewind() {
    const p = this.safe.at(-3) ?? this.safe[0];
    if (!p) return;
    this.safe.length = Math.max(this.safe.length - 2, 1);
    this.start(p.x, p.z, p.h, 3);
  }
  #input(dt) {
    if (this.manual) return;
    const on = (...k) => +k.some(c => this.keys.has(c)),
      i = this.rider.input,
      pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean),
      ax = n => {
        const v = pad?.axes[n] ?? 0;
        return Math.abs(v) > 0.14 ? v : 0;
      },
      b = n => pad?.buttons[n]?.value ?? 0;
    i.steer = clamp(on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + ax(0), -1, 1);
    i.tuck = Math.max(on('KeyW', 'ArrowUp'), b(7));
    i.brake = Math.max(on('KeyS', 'ArrowDown'), b(6));
    i.jump = !!(on('Space') || b(0)); // Flips need a fresh press in the air. Holding W over a bump must never throw the rider on their head.
    if (this.rider.grounded) this.carry = i.tuck > 0.05 || i.brake > 0.05;
    else if (i.tuck < 0.05 && i.brake < 0.05) this.carry = false;
    i.pitch = clamp((this.carry ? 0 : i.tuck - i.brake) - (this.rider.grounded ? 0 : ax(1)), -1, 1);
    if (ax(2) || ax(3)) this.look(ax(2) * 2.4 * dt, ax(3) * 1.6 * dt);
    if (b(3) && !this.padY) this.rewind();
    this.padY = b(3);
  }
  #pose(out) {
    const r = this.rider,
      f = r.nose(V()),
      x = V().crossVectors(f, r.normal),
      m = new THREE.Matrix4().makeBasis(x, r.normal, f.negate());
    out.setFromRotationMatrix(m);
    if (r.flip) out.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -r.flip));
  }
  replayPose(dt) {
    this.#pose(this.q);
    this.figure.seat = this.ride?.lift.kind ?? null;
    if (this.figure.ragdoll.active) this.figure.reset();
    this.figure.update(this.rider, this.at, this.q, dt, this.time);
  }
  update(dt) {
    const r = this.rider;
    this.#input(dt);
    this.time += dt;
    this.acc = Math.min(this.acc + dt, 0.1);
    this.stats.age += dt;
    this.#measure(dt);
    this.steps.length = 0;
    if (this.walking) {
      this.#walk(dt);
      return;
    }
    if (this.ride) {
      this.acc = 0;
      this.#lift(dt);
      this.figure.seat = this.ride.lift.kind;
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.#camera(dt);
      return;
    }
    this.figure.seat = null;
    const doll = this.figure.ragdoll;
    if (doll.active) {
      // The body falls by itself; the rider only follows, until it stands on the board again.
      this.acc = 0;
      doll.hurry = Math.max(Math.abs(r.input.steer), r.input.tuck);
      this.figure.update(r, this.at, this.q, dt, this.time);
      this.at.copy(doll.center);
      if (doll.active && doll.phase !== 'rise') doll.plough(this.tracks);
      if (doll.active) {
        r.pos.copy(doll.center);
        r.pos.y = this.ground.height(r.pos.x, r.pos.z);
        r.vel.copy(doll.velocity);
        r.crash = 0.5;
      } else {
        r.place(doll.center.x, doll.center.z, doll.heading, 0);
        r.vel.copy(doll.velocity);
        this.#pose(this.curQ);
        this.prevQ.copy(this.curQ);
        this.q.copy(this.curQ);
        this.prev.copy(r.pos);
        this.at.copy(r.pos);
      }
      r.skid = r.edge = 0;
      this.#camera(dt);
      return;
    }
    while (this.acc >= DT) {
      this.prev.copy(r.pos);
      this.prevQ.copy(this.curQ);
      const going = r.vel.clone();
      r.step(DT);
      r.hit(this.resort.collide(r));
      this.#pose(this.curQ);
      this.tracks.board(r);
      this.acc -= DT;
      if (r.crash > 0) {
        this.figure.fall({ vel: going });
        break;
      }
    }
    const t = this.acc / DT;
    this.at.lerpVectors(this.prev, r.pos, t);
    this.q.slerpQuaternions(this.prevQ, this.curQ, t);
    if (
      r.grounded &&
      !r.crash &&
      (!this.safe.length || Math.hypot(this.safe.at(-1).x - r.pos.x, this.safe.at(-1).z - r.pos.z) > 25)
    ) {
      this.safe.push({ x: r.pos.x, z: r.pos.z, h: r.heading });
      if (this.safe.length > 200) this.safe.shift();
    }
    this.figure.update(r, this.at, this.q, dt, this.time);
    this.#camera(dt);
  }
  /** Through the rider's goggles: steady gaze down the line, the body and board moving underneath. */
  #goggles(dt) {
    const { cam, rider: r } = this,
      speed = r.vel.length(),
      g = this.ground.surface(r.pos.x, r.pos.z, 0);
    this.idle += dt;
    if (this.idle > 1.8 && speed > 3) {
      this.yaw *= 1 - ease(1.6, dt);
      this.pitch *= 1 - ease(1.6, dt);
    }
    this.figure.eye(this.eyes);
    const want = speed > 1.5 && !this.ride ? r.vel.clone().normalize() : r.forward(V()),
      turn = r.forward(V());
    if (turn.dot(want) < 0) turn.negate();
    want.lerp(turn, 0.25);
    want.y = want.y * 0.62 - 0.1;
    this.gaze.lerp(want.normalize(), ease(4.2, dt)).normalize();
    // Knees and neck soak up most of it: a fine chatter on hard snow, almost none in powder, a soft dip on landing.
    const rough = r.grounded && !this.ride ? Math.min(speed / 16, 1) * (0.25 + 0.75 * g) * (0.5 + r.skid) : 0,
      t = this.time,
      n = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.3) + Math.sin(t * c + 4.1)) / 3;
    this.shake += (rough - this.shake) * ease(8, dt);
    const hit = r.grounded && this.wasAir ? Math.min(Math.max(r.load - 1, 0), 2) : 0;
    this.wasAir = !r.grounded;
    this.joltV += hit * 0.55 - (this.jolt * 210 + this.joltV * 19) * dt;
    this.jolt += this.joltV * dt;
    this.bank += (-r.edge * Math.min(speed / 12, 1) * 0.11 - this.bank) * ease(4, dt);
    const h = Math.atan2(this.gaze.x, -this.gaze.z) - this.yaw,
      p = clamp(Math.asin(clamp(this.gaze.y, -1, 1)) + this.pitch, -1.4, 0.6);
    const level = clamp((p + 0.75) / 0.5, 0, 1);
    if (this.figure.ahead) this.figure.ahead.value = this.pitch > -0.42 ? 1 : 0;
    cam.position.copy(this.eyes);
    cam.position.x += Math.sin(h) * 0.24 * level;
    cam.position.z -= Math.cos(h) * 0.24 * level;
    cam.position.y += 0.09 * level - this.jolt * 0.35;
    const floor = this.ground.height(cam.position.x, cam.position.z) + 0.35;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.rotation.set(
      p - this.jolt * 0.32 + n(61, 83, 47) * 0.0042 * this.shake,
      -h + n(53, 71, 39) * 0.0026 * this.shake,
      this.bank + (r.grounded ? 0 : 0),
      'YXZ',
    );
    this.dir.copy(this.gaze);
    if (Math.abs(cam.fov - LENS) > 0.05) {
      cam.fov += (LENS - cam.fov) * ease(6, dt);
      cam.updateProjectionMatrix();
    }
  }
  #camera(dt) {
    if (this.first) return this.#goggles(dt);
    const { cam, at, ground, rider: r } = this,
      speed = r.vel.length();
    this.idle += dt;
    if (this.idle > 1.6 && speed > 3) {
      this.yaw *= 1 - ease(1.4, dt);
      this.pitch *= 1 - ease(1.4, dt);
    }
    // Follow where you are going, not where the board points: carving feels calm instead of twitchy. The view looks a
    // little into the turn, tips with it, and hangs on a soft spring, so the rider swings across the picture.
    const want = speed > 1.5 && !this.ride ? r.vel.clone() : r.forward(V());
    want.y *= 0.62;
    want.normalize();
    const lead = (this.sway = spring(this, 'sway', r.grounded && !this.ride ? r.edge * Math.min(speed / 9, 1) : 0, 5, dt));
    want.applyAxisAngle(UP, -lead * 0.26);
    this.dir.lerp(want, ease(1.7 + Math.min(speed, 20) * 0.11, dt)).normalize();
    const d = this.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw),
      side = V()
        .crossVectors(d, new THREE.Vector3(0, 1, 0))
        .normalize();
    d.applyAxisAngle(side, this.pitch);
    const calm = spring(this, 'pace', Math.min(speed / 22, 1.3), 1.6, dt),
      high = spring(this, 'high', r.grounded ? 0 : 0.55, 4, dt);
    if (r.grounded && this.wasUp) this.dipV = -Math.min(Math.max(r.load - 1, 0), 2) * 1.9;
    this.wasUp = !r.grounded;
    this.dipV = (this.dipV ?? 0) - ((this.dip ?? 0) * 120 + (this.dipV ?? 0) * 15) * dt;
    this.dip = (this.dip ?? 0) + this.dipV * dt;
    const goal = at
      .clone()
      .addScaledVector(d, -(4.3 + 0.8 * calm))
      .addScaledVector(side, lead * 0.55);
    goal.y += 1.55 + high;
    goal.y = Math.max(goal.y, ground.height(goal.x, goal.z) + 0.7);
    goal.sub(at);
    if (this.fresh) {
      this.offset.copy(goal);
      this.fresh = false;
    } else {
      const k = ease(6.5, dt);
      this.offset.lerp(goal, k);
    }
    cam.position.copy(at).add(this.offset);
    cam.position.y += this.dip;
    cam.position.y = Math.max(cam.position.y, ground.height(cam.position.x, cam.position.z) + 0.45);
    cam.lookAt(at.x + d.x * 7, at.y + 1.55 + d.y * 6 + this.dip * 0.4, at.z + d.z * 7);
    {
      const t = this.time,
        g = this.ground.surface(r.pos.x, r.pos.z, 0),
        rough = r.grounded && !this.ride ? (Math.max(speed - 7, 0) / 22) * (0.35 + 0.65 * g + r.skid) : 0;
      this.shake += (Math.min(rough, 1.2) - this.shake) * ease(5, dt);
      cam.rotateZ(-lead * Math.min(speed / 14, 1) * 0.085 + Math.sin(t * 23 + Math.sin(t * 7)) * 0.0016 * this.shake);
      cam.rotateX(Math.sin(t * 31 + 1.7 * Math.sin(t * 9)) * 0.0022 * this.shake);
    }
    const fov = LENS - 7 + clamp(speed - 5, 0, 25) * 0.52;
    if (Math.abs(fov - cam.fov) > 0.01) {
      cam.fov += (fov - cam.fov) * ease(2.5, dt);
      cam.updateProjectionMatrix();
    }
  }
}
