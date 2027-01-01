import { Vector3 } from 'three';
import { under } from './surface/surface.js';
// Walking and running on snow. Four things turn or move one after the other, as in a body: the eyes (`yaw`) at once, the hips (`body`) with
// weight, a foot only while it is lifted, and the ground never. A foot that stands keeps its place in the world until it is lifted.
// Every boot contact is an event with a side, a place and a weight for prints, spray and sound.
const clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  ease = (r, dt) => 1 - Math.exp(-r * dt),
  smooth = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v)),
  n = new Vector3(),
  goal = {};
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const WALK = 1.6, RUN = 4.8; // m/s on a firm run
const NECK = 0.15, // m: eyes before the axis he turns about
  SOLE = -0.11, // m: a standing sole, seen from under the eyes
  LOOK = 1.05, // rad: further than this the feet come along
  TWIST = 1.2, // rad: hips against a foot that stands
  LAG = 0.09; // s: how fast his way follows the fingers
const foot = () => ({ x: 0, y: 0, z: 0, depth: 0, heading: undefined, off: null, tx: 0, tz: 0, th: 0, strike: 0 });
export class Walker {
  pos = new Vector3(); // under the eyes when he looks ahead
  vel = new Vector3();
  eye = new Vector3();
  yaw = 0; // where he looks
  body = 0; // where his hips point
  spin = 0;
  turning = false;
  back = false; // he goes backwards
  pitch = 0;
  phase = 0; // from one boot coming down to the next
  side = 1; // the boot that came down last
  duty = 1.2; // how long a boot stands, in steps: above 1 both stand for a while, below 1 he flies
  standing = true;
  run = 0; // 0 walks, 1 runs
  sink = 0;
  level = 0; // the height of the ground as his knees smooth it
  speed = 0;
  roll = 0;
  effort = 0;
  bob = 0;
  sway = 0;
  swings = 1; // how much of it the player wants to see
  input = { x: 0, y: 0, run: false };
  feet = { [-1]: foot(), 1: foot() };
  events = [];
  #way = { x: 0, z: 0, v: 0 }; // where he wants to go
  #aim = 0; // where his hips want to point
  constructor(ground) {
    this.ground = ground;
  }
  place(x, z, yaw) {
    this.pos.set(x, this.ground.height(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = this.body = this.#aim = yaw;
    this.phase = this.spin = this.speed = this.effort = this.run = this.bob = this.sway = 0;
    this.turning = this.back = false;
    this.#way.x = this.#way.z = this.#way.v = 0;
    this.sink = this.depthAt(x, z);
    this.level = this.pos.y;
    this.stand();
    this.#head(0);
  }
  /** Down on his feet with the speed he comes with: he runs it out, hurried steps at first, and only then is it he who says how fast. */
  land(x, z, yaw, vel) {
    this.place(x, z, yaw);
    this.vel.set(vel.x, 0, vel.z);
    this.speed = Math.hypot(vel.x, vel.z);
    this.body = this.#aim = this.speed > 1 ? Math.atan2(vel.x, -vel.z) : yaw;
    this.run = smooth(this.speed, 2, 2.7);
    this.coast = clamp(this.speed / 4, 0, 1.6);
    this.stand();
  }
  coast = 0; // s: how long he still runs out a landing
  quick = 1; // how much faster he runs than in boots and with a board under his arm
  /** Both boots under him at once, without a step: a new place, or getting up from his knees. */
  stand() {
    this.standing = true;
    this.phase = 0;
    this.duty = 1.2;
    for (const s of [-1, 1]) this.#land(s, this.#goal(s, 0));
  }
  /** How far a boot goes in: a firm piste barely gives, wind-packed snow takes a boot, deep powder the shin. */
  depthAt(x, z) {
    // On a real day the snow itself knows. Even where it is firm a sole prints a finger's breadth, on ice next to nothing.
    if (this.ground.snow) {
      const on = under(this.ground, x, z);
      return Math.min(Math.max(on.loose, 0.016 * (1 - 0.8 * on.ice) * (1 - on.dry)), 0.45);
    }
    const way = this.ground.ways?.(x, z);
    if (way === 2) return 0;
    const g = way ? 0.8 : this.ground.surface(x, z, 0),
      soft = 0.5 + 0.5 * Math.sin(x * 0.071 + Math.sin(z * 0.053) * 2) * Math.cos(z * 0.061),
      rock = this.ground.surface(x, z, 1);
    // Beside a street or a path hundreds have walked before him: there it is trodden and hard, and only metres away he goes in.
    const loose = mix(0.03, mix(0.085, 0.2, soft), smooth(this.ground.beside?.(x, z) ?? 99, 1.5, 8));
    return mix(loose, 0.016, g) * (1 - 0.8 * clamp(rock * 2 - 0.6, 0, 1));
  }
  /** How fast he can go that way. rise: metres up a metre. */
  pace(rise, depth, run) {
    // Uphill every metre costs more, a little downhill helps a run, steep down he holds back, walking sooner. Deep snow costs more again, but he never crawls.
    const hill = rise > 0 ? 1 / (1 + 0.95 * rise) : run ? 1 + 0.35 * Math.min(-rise, 0.25) - 0.45 * clamp(-rise - 0.3, 0, 0.7) : 1 - 0.9 * clamp(-rise - 0.08, 0, 0.5),
      snow = 1 - clamp((depth - 0.016) * 1.9, 0, 0.3);
    return Math.max((run ? RUN * this.quick : WALK) * hill * snow, run ? 2.4 : 1.1);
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
      depth = this.depthAt(pos.x, pos.z),
      // backwards and sideways he goes slower than ahead
      ahead = input.y / l,
      top = k * this.pace(rise, depth, input.run) * (input.run ? (ahead < -0.1 ? 0.55 : mix(0.68, 1, smooth(ahead, 0, 0.7))) : ahead < -0.1 ? 0.7 : mix(0.68, 1, smooth(ahead, 0, 0.7)));
    const steep = clamp((0.7 - n.y) * 8, 0, 1) * 1.5, // too steep to stand: he slides
      way = this.#way;
    way.x = dx * top;
    way.z = dz * top;
    way.v = top;
    // His way follows within a tenth of a second, as hard as legs push: 14 m/s² off, 11 to a stop.
    let ax = (way.x + n.x * steep - vel.x) * ease(1 / LAG, dt),
      az = (way.z + n.z * steep - vel.z) * ease(1 / LAG, dt);
    this.coast = Math.max(0, this.coast - dt);
    const most = (top > this.speed ? 14 : this.coast ? 4.6 : 11) * dt,
      a = Math.hypot(ax, az);
    if (a > most) (ax *= most / a), (az *= most / a);
    vel.x += ax;
    vel.z += az;
    if (!k && Math.hypot(vel.x, vel.z) < 0.02) vel.x = vel.z = 0;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    this.speed = Math.hypot(vel.x, vel.z);
    this.effort = mix(this.effort, clamp(this.speed / 3.6 + Math.max(rise, 0) * k * 2.2 + depth * k * 2, 0, 1), ease(0.12, dt));
    this.#turn(dt, true);
    pos.y = ground.height(pos.x, pos.z);
    this.#gait(dt);
    this.#head(dt);
  }
  /** For a film of a saved ride: place, speed, phase and prints are given, hips and lifted boots follow from them. */
  follow(dt) {
    const w = this.#way;
    w.x = this.vel.x;
    w.z = this.vel.z;
    w.v = this.speed;
    if (dt) this.#turn(dt, false);
    else this.body = this.#aim = this.yaw;
    this.standing = this.speed < 0.06 && this.phase < 0.2;
    this.#pace(dt || 1);
    for (const s of [-1, 1]) {
      const f = this.feet[s],
        c = this.cycle(s);
      if (f.off != null && c < f.off) f.off = null;
      if (f.off == null && c >= this.duty && !this.standing) this.#lift(s, this.duty);
      if (f.off != null) this.#reach(s, dt || 1);
    }
    this.level = this.pos.y;
  }
  /** His hands work with snow: then he stands squarely behind them. */
  get #works() {
    const h = this.hands;
    return !!h && (h.mode !== 'free' || !!h.held);
  }
  #turn(dt, carries) {
    const w = this.#way,
      works = this.#works,
      off = wrap(this.yaw - this.body),
      moves = w.v > 0.1 || this.speed > 0.35;
    let rate = 4.6;
    if (works) (this.#aim = this.yaw), (rate = 9), (this.turning = false);
    else if (moves) {
      // Hips point where he goes, as far as his neck lets him look elsewhere; else he goes sideways, or backwards.
      const wx = w.v > 0.1 ? w.x : this.vel.x,
        wz = w.v > 0.1 ? w.z : this.vel.z,
        way = Math.atan2(wx, -wz),
        d = wrap(way - this.yaw),
        a = Math.abs(d);
      this.back = a > (this.back ? 1.8 : 2.05);
      this.#aim = this.back ? way + Math.PI : a < 1.2 ? way : this.yaw + Math.sign(d) * mix(0.9, 1.2, this.run);
      this.turning = false;
      rate = 7.5;
    } else {
      // Standing: the head looks round, the shoulders follow. Too far for them, and he turns with small steps.
      if (Math.abs(off) > LOOK) this.turning = true;
      if (this.turning) {
        this.#aim = this.yaw;
        if (Math.abs(off) < 0.08) this.turning = false;
      } else this.#aim = this.body;
    }
    const gap = wrap(this.#aim - this.body);
    this.spin += (clamp(gap * 9, -rate, rate) - this.spin) * ease(20, dt);
    let turn = this.spin * dt;
    if (!works)
      for (const s of [-1, 1]) {
        const f = this.feet[s];
        if (f.off != null || f.heading === undefined) continue;
        const rel = wrap(this.body - f.heading),
          to = rel + turn;
        // a hip has its end: it waits for the foot
        if (Math.abs(to) > TWIST && Math.abs(to) > Math.abs(rel)) (turn = Math.sign(to) * Math.max(TWIST - Math.abs(rel), 0)), (this.spin = turn / dt);
      }
    const was = this.body;
    this.body = wrap(was + turn);
    if (carries && !works) {
      // he turns about his own middle, not about his nose
      this.pos.x += NECK * (Math.sin(this.body) - Math.sin(was));
      this.pos.z -= NECK * (Math.cos(this.body) - Math.cos(was));
    }
  }
  /** Where a boot is in its own round of two steps: 0 down, `duty` up, 2 down again. */
  cycle(s) {
    return s === this.side ? this.phase : 1 + this.phase;
  }
  /** Steps a second for his speed, and what kind of steps. */
  #pace(dt) {
    const v = this.speed;
    this.run += (smooth(v, 2, 2.7) - this.run) * ease(14, dt);
    this.ground.normal(this.pos.x, this.pos.z, n);
    const up = v > 0.1 ? -(n.x * this.vel.x + n.z * this.vel.z) / (n.y * v) : 0,
      long = (0.26 + mix(0.31, 0.278, this.run) * v) / (1 + 0.5 * Math.max(up, 0) + mix(1.1, 0.25, this.run) * Math.max(-up, 0));
    this.duty = mix(1.24 - 0.04 * v, mix(0.74, 0.58, smooth(v, 2.4, 4.8)), this.run);
    const cadence = Math.max(v / long, 1.6 + 1.1 * smooth(0.5 - v, 0, 0.4));
    // behind his own hips a foot hurries
    const aside = v > 0.1 ? Math.abs(this.vel.x * Math.cos(this.body) + this.vel.z * Math.sin(this.body)) / v : 0;
    return cadence * (1 + 0.4 * aside * (1 - this.run)) * (1 + 0.35 * smooth(Math.abs(wrap(this.#aim - this.body)), 0.5, 1.3));
  }
  #gait(dt) {
    const moves = this.speed > 0.06 || this.#way.v > 0.06,
      down = s => this.feet[s].off == null,
      h = this.hands,
      kneels = h && (h.knees?.v > 0.02 || h.low?.v > 0.3);
    if (h?.knees?.v > 0.98) return this.stand(); // his boots are behind him then; he gets up where he turned to
    const cadence = this.#pace(dt);
    if (!moves && !this.standing && down(1) && down(-1)) this.standing = true;
    if (this.standing) {
      let s = 0;
      if (moves) {
        // the foot that is behind goes first
        const back = i => { const f = this.feet[i], w = this.#way.v > 0.06 ? this.#way : this.vel; return (f.x - this.pos.x) * w.x + (f.z - this.pos.z) * w.z; };
        s = back(1) < back(-1) - 0.01 ? 1 : back(-1) < back(1) - 0.01 ? -1 : -this.side;
      } else if (!kneels) {
        const l = this.#need(-1), r = this.#need(1), out = Math.sign(wrap(this.#aim - this.body)) || 1;
        if (this.turning && Math.abs(this.spin) > 0.6 && Math.max(l, r) < 1 && Math.abs(l - r) < 0.3) s = out; // first the foot on the side he turns to
        else if (Math.max(l, r) > 1) s = r > l ? 1 : -1;
      }
      if (!s) return;
      this.standing = false;
      this.side = -s;
      this.phase = this.duty - 1;
    } else this.phase += cadence * dt;
    if (this.phase >= 1) {
      this.phase -= 1;
      this.side = -this.side;
      const s = this.side,
        f = this.feet[s];
      if (f.off == null) this.#lift(s, 1.99);
      this.#land(s, { x: f.tx, z: f.tz, heading: f.th });
      this.#emit('step', s);
    }
    for (const s of [-1, 1]) {
      const f = this.feet[s];
      if (f.off == null && this.cycle(s) >= this.duty && (moves || s !== this.side)) {
        this.#lift(s, this.cycle(s));
        if (this.speed > 0.7) this.#emit('toe', s);
      }
      if (f.off != null) this.#reach(s, dt, cadence);
    }
  }
  /** How badly a standing boot is out of place, 1: he puts it right. */
  #need(s) {
    const g = this.#goal(s, 0),
      f = this.feet[s],
      dx = f.x - g.x,
      dz = f.z - g.z,
      sin = Math.sin(this.body),
      cos = Math.cos(this.body);
    return Math.max(Math.abs(dx * sin - dz * cos) / 0.13, Math.abs(dx * cos + dz * sin) / 0.09, Math.abs(wrap(f.heading - g.heading)) / (this.turning || this.#works ? 0.3 : 0.4));
  }
  /** Where a boot should come down in `left` seconds, if he goes on as he wants to. */
  #goal(s, left, cadence = 2.7) {
    const { pos, vel } = this,
      w = this.#way,
      // his speed gets there as fast as his legs push, and after so many seconds
      gx = w.x - vel.x,
      gz = w.z - vel.z,
      takes = Math.max(2 * LAG, Math.hypot(gx, gz) / 13 + LAG),
      k = Math.min(left / takes, 1),
      go = left < takes ? (left * left) / (2 * takes) : left - takes / 2,
      run = this.run,
      o = this.feet[-s];
    // where he will be, and which way he will stand
    let turn = clamp(wrap(this.#aim - this.body), -4.6 * left, 4.6 * left),
      body = this.body + turn;
    if (o.heading !== undefined && left) {
      const rel = wrap(body - o.heading) * s; // out is easy for a hip, in is not
      body += (clamp(rel, -0.5, 1.25) - rel) * s;
    }
    const sin = Math.sin(body),
      cos = Math.cos(body),
      vx = vel.x + gx * k,
      vz = vel.z + gz * k,
      ahead = mix(0.55, 0.21, run) / cadence, // seconds of his way that the boot comes down in front of him
      half = mix(0.1, 0.065, run),
      // sideways one leg only follows the other, and the one ahead takes the whole way
      wide = Math.max((vx * cos + vz * sin) * s, 0) * (1 - run) * ahead;
    let x = pos.x + vel.x * left + gx * go + NECK * (sin - Math.sin(this.body)) + sin * SOLE + cos * s * (half + wide) + vx * ahead,
      z = pos.z + vel.z * left + gz * go - NECK * (cos - Math.cos(this.body)) - cos * SOLE + sin * s * (half + wide) + vz * ahead;
    if (left && o.off == null) {
      // never across the other leg, never into the splits
      const out = ((x - o.x) * cos + (z - o.z) * sin) * s,
        put = (clamp(out, mix(0.17, -0.12, run), 0.95) - out) * s;
      x += cos * put;
      z += sin * put;
    }
    goal.x = x;
    goal.z = z;
    goal.heading = body + s * 0.1;
    return goal;
  }
  #lift(s, at) {
    const f = this.feet[s],
      g = this.#goal(s, 0.25);
    f.off = at;
    f.tx = g.x;
    f.tz = g.z;
    f.th = g.heading;
  }
  /** A lifted boot looks for its next place; the nearer it is, the less it can still change. */
  #reach(s, dt, cadence = 2.7) {
    const f = this.feet[s],
      left = (2 - this.cycle(s)) / cadence,
      g = this.#goal(s, left, cadence),
      dx = g.x - f.tx,
      dz = g.z - f.tz,
      k = Math.min(ease(26, dt), (9 * (1 - this.swing(s)) * dt) / (Math.hypot(dx, dz) || 1));
    f.tx += dx * k;
    f.tz += dz * k;
    f.th += wrap(g.heading - f.th) * k;
  }
  #land(s, { x, z, heading }) {
    const f = this.feet[s];
    f.x = x;
    f.z = z;
    f.heading = wrap(heading);
    f.y = this.ground.height(x, z);
    f.depth = this.deep(x, z);
    f.off = null;
  }
  /** How deep one boot goes in there: no two the same. */
  deep(x, z) {
    return this.depthAt(x, z) * (0.88 + 0.24 * Math.abs(Math.sin(x * 91.7 + z * 47.3)));
  }
  /** A lifted boot on its way: 0 just up, 1 down. */
  swing(s) {
    const f = this.feet[s];
    return f.off == null ? 1 : clamp((this.cycle(s) - f.off) / (2 - f.off), 0, 1);
  }
  #emit(type, side) {
    const f = this.feet[side],
      snow = this.ground.snow && under(this.ground, f.x, f.z);
    this.events.push({
      type,
      side,
      x: f.x,
      y: f.y - f.depth,
      z: f.z,
      heading: f.heading ?? this.yaw,
      depth: f.depth,
      groomed: snow ? Math.max(snow.hard, snow.ice) * (1 - snow.fresh) : Math.max(this.ground.surface(f.x, f.z, 0), Math.min(this.ground.ways?.(f.x, f.z) ?? 0, 1), 0.7 * (1 - smooth(this.ground.beside?.(f.x, f.z) ?? 99, 1.5, 8))),
      bare: snow ? snow.dry > 0.5 : this.ground.ways?.(f.x, f.z) === 2,
      ice: snow?.ice ?? 0,
      speed: this.speed,
      run: this.run,
      force: clamp(0.3 + 0.24 * Math.min(this.speed, 1.6) + 0.1 * Math.max(this.speed - 1.6, 0), 0, 1),
    });
  }
  #head(dt) {
    // Knees and back take most of it: the eyes rise and sink by a centimetre or two and never tip.
    const act = smooth(this.speed, 0.1, 1.3),
      a = 2 * Math.PI * this.phase,
      up = act * mix(-0.011 * Math.cos(a - 0.4), 0.016 * Math.cos(a - 5), this.run),
      one = this.feet[1].off != null ? -1 : this.feet[-1].off != null ? 1 : 0,
      lat = one * mix(0.011, 0.005, this.run) * act,
      d = (this.feet[1].depth + this.feet[-1].depth) / 2;
    if (dt) {
      const { pos, vel } = this;
      this.ground.normal(pos.x, pos.z, n);
      const gap = pos.y - (this.level -= ((n.x * vel.x + n.z * vel.z) / n.y) * dt);
      this.level = Math.abs(gap) > 0.6 ? pos.y : this.level + gap * ease(11, dt);
      this.sink += (d - this.sink) * ease(5, dt);
      this.bob += (up - this.bob) * ease(22, dt);
      this.sway += (lat - this.sway) * ease(9, dt);
    } else (this.level = this.pos.y), (this.sink = d || this.sink);
    const { swings } = this;
    this.roll = this.sway * 0.3 * swings;
    // Looking aside the eyes go round the neck.
    this.eye.set(
      this.pos.x + Math.cos(this.yaw) * this.sway * swings + NECK * (Math.sin(this.yaw) - Math.sin(this.body)),
      this.level + 1.68 - this.sink + this.bob * swings,
      this.pos.z + Math.sin(this.yaw) * this.sway * swings - NECK * (Math.cos(this.yaw) - Math.cos(this.body)),
    );
  }
}
