import { Vector3 } from 'three';
// Snowboard physics: a point mass on the real surface plus a board that only slides freely
// along its length. Turning comes from the edge, never from steering velocity directly.
export const G = 9.81;
const SIDECUT = 7.5,
  ROLL = 11,
  FLOW = 0.88,
  MAX_EDGE = 1.08,
  SAFE_IMPACT = 11,
  ABSORB = 3.0;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  ease = (r, dt) => 1 - Math.exp(-r * dt);
const ramp = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const f = new Vector3(),
  right = new Vector3(),
  a = new Vector3(),
  n = new Vector3(),
  next = new Vector3();

export class Rider {
  pos = new Vector3();
  vel = new Vector3();
  normal = new Vector3(0, 1, 0);
  heading = 0;
  edge = 0;
  roll = 0;
  grounded = true;
  crash = 0;
  charge = 0;
  air = 0;
  spin = 0;
  flip = 0;
  spinRate = 0;
  flipRate = 0;
  skid = 0;
  load = 1;
  slip = 0;
  slipSide = 1;
  scrub = 0;
  cruise = 4.2; // m/s. An easy pace with no key held. Letting it run (W) has no limit but the hill
  input = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0 };
  onLand = null;
  onCrash = null;
  constructor(ground) {
    this.ground = ground;
  }

  place(x, z, heading, speed = 0) {
    this.pos.set(x, this.ground.height(x, z), z);
    this.ground.normal(x, z, this.normal);
    Object.assign(this, {
      heading,
      edge: 0,
      roll: 0,
      grounded: true,
      crash: 0,
      charge: 0,
      flip: 0,
      spin: 0,
      spinRate: 0,
      flipRate: 0,
      skid: 0,
      load: 1,
      scrub: 0,
    });
    this.forward(this.vel).multiplyScalar(speed);
  }
  hit(speed) {
    if (speed < 3.5 || this.crash > 0) return;
    this.crash = 1.6;
    this.vel.multiplyScalar(0.6);
    this.onCrash?.(speed);
  }
  forward(out) {
    // heading 0 = north (-z), clockwise from above
    out.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    return out.addScaledVector(this.normal, -out.dot(this.normal)).normalize();
  }
  /** Where the nose really points, for the model, the marks and the spray. */
  nose(out) {
    const h = this.heading;
    this.heading = h + this.slip;
    this.forward(out);
    this.heading = h;
    return out;
  }
  step(dt) {
    this.crash = Math.max(this.crash - dt, 0);
    this.grounded ? this.#ride(dt) : this.#fly(dt);
  }

  #ride(dt) {
    const { pos, vel, normal, input, ground } = this;
    const groomed = ground.surface(pos.x, pos.z, 0),
      ctl = this.crash > 0 ? 0 : 1,
      press0 = input.brake * ctl;
    this.forward(f);
    right.crossVectors(f, normal);
    const speed = vel.length();
    // Nobody points a board straight down a run and waits. Unless told to let it run, the rider keeps checking speed.
    this.scrub = mix(
      this.scrub,
      input.tuck > 0.05 ? 0 : clamp((speed - this.cruise) / 3.0, 0, 1),
      ease(input.tuck > 0.05 ? 6 : 1.8, dt),
    );
    const brake = Math.max(press0, this.scrub * 0.9 * ctl),
      along = vel.dot(f),
      side = vel.dot(right);
    // Rolling from edge to edge takes time, a little less at speed.
    // The body leads and the board follows, so the roll starts and ends softly instead of snapping to the key.
    {
      const goal = input.steer * MAX_EDGE * ctl,
        w = ROLL,
        x = this.edge - goal,
        v = this.roll + w * x,
        k = Math.exp(-w * dt);
      this.edge = goal + (x + v * dt) * k;
      this.roll = (this.roll - w * v * dt) * k;
    }
    // Which way is down from here, and how much the hill has to say about it.
    const tilt = Math.hypot(normal.x, normal.z),
      off = wrap(Math.atan2(normal.x, -normal.z) - this.heading),
      hill = ramp(tilt, 0.03, 0.14);
    // A held turn ends in a traverse, never in a climb that kills the ride. Letting go lets the nose fall back downhill.
    const climb = input.steer * off < 0 ? 1 - 0.94 * hill * ramp(Math.abs(off), 1.0, 1.62) : 1;
    // A tilted sidecut bends into an arc; grip caps how tight that arc can be.
    const press = Math.max(G * normal.y, 0.5) * this.load;
    const grip = press * mix(1.1, 1.32, groomed) * (0.62 + 0.85 * Math.abs(Math.sin(this.edge)));
    const limit = grip / Math.max(Math.abs(along), 2);
    const carve = clamp((along * Math.sin(this.edge)) / (SIDECUT * Math.max(Math.cos(this.edge), 0.35)), -limit, limit);
    const pivot = input.steer * ctl * 1.5 * Math.exp(-Math.abs(along) / 5); // shuffle round when slow
    const drift =
      off * 0.62 * Math.min(tilt / 0.35, 1) * hill * (1 - Math.min(Math.abs(input.steer) * 3, 1)) * ctl * Math.min(speed / 5, 1);
    this.heading +=
      ((carve + pivot) * climb + drift + press0 * (this.edge < -0.05 ? -1 : 1) * 0.6 * Math.exp(-Math.abs(along) / 9)) * dt;

    a.set(0, -G, 0);
    a.addScaledVector(normal, -a.dot(normal));
    const hold = grip * (1 - 0.35 * brake);
    const bite = clamp(side / Math.max(dt, 0.065), -hold, hold);
    a.addScaledVector(right, -bite); // the edge scrubs sideways slip, biting over a few hundredths of a second
    // A clean turn bends the path without eating the speed: most of what the edge takes sideways comes back along the board.
    if (ctl)
      a.addScaledVector(
        f,
        ((FLOW * (1 - brake) * Math.abs(bite * side)) / Math.max(Math.abs(along), 1.5)) * (along < 0 ? -1 : 1),
      );
    if (speed > 0.02) {
      const mu = ctl
        ? mix(0.05, 0.032, groomed) +
          (0.012 + 0.1 * ramp(speed, 12, 30)) * Math.abs(Math.sin(this.edge)) +
          mix(
            clamp((1.25 * Math.sqrt(1 - normal.y * normal.y)) / normal.y, 0.5, 1.25),
            clamp((1.7 * Math.sqrt(1 - normal.y * normal.y)) / normal.y, 0.75, 1.7),
            press0,
          ) *
            brake
        : 0.55; // a sideways edge bites as hard as the slope asks
      const drag =
        mu * press +
        (mix(0.0042, 0.0032, input.tuck) + 0.0034 * ramp(speed, 20, 32)) * speed * speed +
        (1 - groomed) * 0.01 * speed;
      a.addScaledVector(vel, -Math.min(drag, speed / dt) / speed);
    }
    if (input.tuck > 0.05 && ctl && speed < 2.6) a.addScaledVector(f, 1.9 * (1 - speed / 2.6) + clamp(G * f.y, 0, 1.2) + 0.6);
    this.skid = mix(this.skid, clamp(Math.abs(side) / 4 + brake * Math.min(speed / 6, 1), 0, 1), ease(12, dt));
    if (brake < 0.05 && Math.abs(this.edge) > 0.08) this.slipSide = Math.sign(this.edge);
    this.slip = mix(this.slip, brake * Math.min(speed / 3, 1) * 1.22 * this.slipSide, ease(5.5, dt));
    vel.addScaledVector(a, dt);
    let popped = false;
    if (input.jump && ctl) this.charge = Math.min(this.charge + dt / 0.55, 1);
    else if (this.charge > 0) {
      const p = mix(1.6, 4.6, this.charge);
      vel.addScaledVector(normal, 0.75 * p);
      vel.y += 0.25 * p;
      this.charge = 0;
      popped = true;
    }
    next.copy(pos).addScaledVector(vel, dt);
    const s = ground.sample(next.x, next.z),
      y = s.y;
    n.set(-s.gx, 1, -s.gz).normalize();
    // Snow can only push. If it curves away faster than gravity plus soft legs can follow, you fly.
    const gap = (next.y - y) * n.y;
    if (popped || gap > (G * n.y + ABSORB) * dt * dt) {
      this.grounded = false;
      this.air = this.spin = this.flip = this.flipRate = this.skid = this.load = 0;
      this.spinRate = carve * 0.6;
      pos.copy(next);
      return;
    }
    const s2 = vel.length(),
      into = vel.dot(n);
    pos.set(next.x, y, next.z);
    normal.copy(n);
    vel.addScaledVector(n, -into);
    this.load = mix(this.load, clamp(1 - into / dt / G, 0.15, 3), ease(10, dt));
    const s3 = vel.length();
    if (s3 > 0.1 && s3 < s2) vel.multiplyScalar(mix(1, s2 / s3, 0.9)); // terrain bends the path, it does not eat speed
  }

  #fly(dt) {
    const { pos, vel, normal, input, ground } = this,
      ctl = this.crash > 0 ? 0 : 1;
    this.slip = mix(this.slip, 0, ease(3, dt));
    this.air += dt;
    vel.y -= G * dt;
    vel.multiplyScalar(1 - vel.length() * 0.0036 * dt);
    // A small hop is not a trick: spin only builds once there is real air, and the board looks for a clean landing.
    const s0 = ground.sample(pos.x, pos.z),
      close = Math.max(pos.y - s0.y, 0) / Math.max(-(vel.y - vel.x * s0.gx - vel.z * s0.gz), 0.5),
      near = 1 - ramp(close, 0.16, 0.55);
    this.spinRate = mix(this.spinRate, input.steer * 5.6 * ctl * ramp(this.air, 0.18, 0.55) * (1 - 0.8 * near), ease(3.6, dt));
    {
      const way = Math.atan2(vel.x, -vel.z),
        miss = wrap(way - this.heading),
        turn = Math.abs(miss) > Math.PI / 2 ? miss - Math.sign(miss) * Math.PI : miss;
      this.heading += turn * near * ctl * ease(7, dt);
      this.flip -= wrap(this.flip) * near * (Math.abs(wrap(this.flip)) < 1.25 ? 1 : 0) * ease(6, dt);
    }
    this.flipRate = mix(this.flipRate, input.pitch * 5.4 * ctl * ramp(this.air, 0.3, 0.65), ease(3.5, dt));
    this.spin += this.spinRate * dt;
    this.heading += this.spinRate * dt;
    this.flip += this.flipRate * dt;
    this.edge = mix(this.edge, 0, ease(4, dt));
    pos.addScaledVector(vel, dt);
    const s = ground.sample(pos.x, pos.z),
      y = s.y;
    n.set(-s.gx, 1, -s.gz).normalize();
    if (pos.y > y) {
      if (Math.abs(input.pitch) < 0.1) normal.lerp(n, ease(2, dt)).normalize();
      return;
    }
    pos.y = y;
    normal.copy(n);
    const impact = Math.max(-vel.dot(n), 0),
      speed = vel.addScaledVector(n, impact).length();
    this.grounded = true;
    this.load = 1 + Math.min(impact / 6, 2);
    if (vel.dot(this.forward(f)) < 0) {
      this.heading += Math.PI;
      this.forward(f);
    } // landing switch is fine
    const off = speed > 3 ? Math.abs(vel.dot(right.crossVectors(f, n))) / speed : 0;
    if (impact > SAFE_IMPACT || Math.abs(wrap(this.flip)) > 0.95 || (off > 0.88 && speed > 9)) {
      this.crash = 1.6;
      vel.multiplyScalar(0.55);
      this.onCrash?.(speed);
    } else {
      vel.multiplyScalar(1 - 0.25 * off);
      this.onLand?.({ impact, air: this.air, spin: this.spin, flips: Math.round(this.flip / (2 * Math.PI)) });
    }
    this.flip = 0;
  }
}
