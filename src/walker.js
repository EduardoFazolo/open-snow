import { Vector3 } from 'three';
// Walking on snow. Feet are planted one at a time on the real surface; the head rides on the gait,
// and every boot contact is an event with a side, a place and a weight for prints, spray and sound.
const clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  n = new Vector3();
export class Walker {
  pos = new Vector3();
  vel = new Vector3();
  eye = new Vector3();
  yaw = 0;
  pitch = 0;
  phase = 0;
  side = 1;
  sink = 0;
  speed = 0;
  roll = 0;
  effort = 0;
  settle = 0;
  input = { x: 0, y: 0, run: false };
  feet = { [-1]: { x: 0, y: 0, z: 0, depth: 0 }, 1: { x: 0, y: 0, z: 0, depth: 0 } };
  events = [];
  constructor(ground) {
    this.ground = ground;
  }
  place(x, z, yaw) {
    this.pos.set(x, this.ground.height(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.phase = 0.4;
    this.speed = this.effort = 0;
    this.sink = this.depthAt(x, z);
    this.#head(0);
  }
  /** How far a boot goes in: a firm piste barely gives, wind-packed snow takes a boot, deep powder the shin. */
  depthAt(x, z) {
    const way = this.ground.ways?.(x, z);
    if (way === 2) return 0;
    const g = way ? 0.8 : this.ground.surface(x, z, 0),
      soft = 0.5 + 0.5 * Math.sin(x * 0.071 + Math.sin(z * 0.053) * 2) * Math.cos(z * 0.061),
      rock = this.ground.surface(x, z, 1);
    return mix(mix(0.085, 0.2, soft), 0.016, g) * (1 - 0.8 * clamp(rock * 2 - 0.6, 0, 1));
  }
  step(dt) {
    const { pos, vel, input, ground } = this,
      l = Math.hypot(input.x, input.y) || 1,
      k = Math.min(Math.hypot(input.x, input.y), 1),
      fx = Math.sin(this.yaw),
      fz = -Math.cos(this.yaw);
    const dx = (fx * input.y - fz * input.x) / l,
      dz = (fz * input.y + fx * input.x) / l;
    ground.normal(pos.x, pos.z, n);
    const rise = -(n.x * dx + n.z * dz) / n.y,
      depth = this.depthAt(pos.x, pos.z);
    // Tobler's hiking function: fastest slightly downhill, slow on a climb. Deep snow costs more again.
    const pace = Math.exp(-3.5 * Math.abs(rise + 0.05)) / Math.exp(-0.175),
      top = (input.run ? 3.3 : 1.42) * pace * (1 - clamp(depth * 2.4, 0, 0.5)) * (input.y < 0 ? 0.65 : 1) * k;
    vel.x = mix(vel.x, dx * top, ease(6, dt));
    vel.z = mix(vel.z, dz * top, ease(6, dt));
    const steep = clamp((0.7 - n.y) * 8, 0, 1);
    vel.x += n.x * steep * 9 * dt;
    vel.z += n.z * steep * 9 * dt;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    pos.y = ground.height(pos.x, pos.z);
    this.speed = Math.hypot(vel.x, vel.z);
    this.effort = mix(this.effort, clamp(this.speed / 3 + Math.max(rise, 0) * k * 2.2 + depth * k * 2, 0, 1), ease(0.12, dt));
    if (this.speed > 0.08) {
      const stride = 0.2 + 0.36 * this.speed,
        was = this.phase;
      this.phase += (this.speed / stride) * dt;
      if (was < 0.62 && this.phase >= 0.62) this.#emit('toe', -this.side);
      if (this.phase >= 1) {
        this.phase -= 1;
        this.side = -this.side;
        this.#plant(stride);
      }
    } else if (this.phase > 0.08 && this.phase < 0.92) this.phase += (this.phase > 0.5 ? 1 : -1) * dt * 0.8;
    this.#head(dt);
  }
  #plant(stride) {
    const s = this.side,
      h = Math.atan2(this.vel.x, -this.vel.z),
      sx = Math.cos(h),
      sz = Math.sin(h),
      f = this.feet[s],
      toe = 0.09 * s;
    f.x = this.pos.x + sx * s * 0.1 + Math.sin(h) * stride * 0.34;
    f.z = this.pos.z + sz * s * 0.1 - Math.cos(h) * stride * 0.34;
    f.y = this.ground.height(f.x, f.z);
    f.depth = this.depthAt(f.x, f.z) * (0.88 + 0.24 * Math.abs(Math.sin(f.x * 91.7 + f.z * 47.3)));
    f.heading = h + toe;
    this.#emit('step', s);
  }
  #emit(type, side) {
    const f = this.feet[side];
    this.events.push({
      type,
      side,
      x: f.x,
      y: f.y - f.depth,
      z: f.z,
      heading: f.heading ?? this.yaw,
      depth: f.depth,
      groomed: Math.max(this.ground.surface(f.x, f.z, 0), Math.min(this.ground.ways?.(f.x, f.z) ?? 0, 1)),
      bare: this.ground.ways?.(f.x, f.z) === 2,
      speed: this.speed,
      force: clamp(0.42 + this.speed * 0.17, 0, 1),
    });
  }
  #head(dt) {
    const p = this.phase,
      v = Math.min(this.speed / 1.4, 1.5),
      a = Math.PI * 2 * p,
      d = (this.feet[1].depth + this.feet[-1].depth) / 2 || this.sink;
    this.sink = dt ? mix(this.sink, d, ease(5, dt)) : this.sink;
    const up = -Math.cos(a - 0.5) * 0.021 * v,
      lat = Math.sin(Math.PI * p) * this.side * 0.017 * v;
    this.roll = lat * 0.35;
    this.eye.set(
      this.pos.x + Math.cos(this.yaw) * lat,
      this.pos.y + 1.68 - this.sink + up,
      this.pos.z + Math.sin(this.yaw) * lat,
    );
  }
}
