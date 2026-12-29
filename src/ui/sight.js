// The view that leaves the rider: it rises off his shoulder until the whole mountain lies there, glides over it, and dives back down to him. One camera, one
// world, no cut. Every view is told as "look at this point, from this far, from this side, this steeply", so a way between any two is one smooth pull.
import { Matrix4, Quaternion, Vector3 } from 'three';
const { PI, abs, asin, atan2, cos, exp, hypot, log, max, min, sin, tan } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  soft = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)),
  ease = (r, dt) => 1 - exp(-r * dt),
  turn = a => atan2(sin(a), cos(a));
export const NEAR = 260, // metres from the point looked at
  FAR = 9500,
  RIDE = 71, // the lens of the ride, see LENS in src/play.js
  HIGH = 50; // and up here: a little longer, so that the mountains stand up
/** How steeply it looks down when it is this far away: low among the peaks, more from above when all of it is to be seen. */
export const steep = d => mix(0.4, 0.86, soft(log(NEAR), log(FAR), log(d)));
/** Between two views, w 0..1. Distance shrinks evenly to the eye (each moment by the same share). Whatever moves sideways does so while the view is far away, where
    it is slow to the eye. A long way round leads over the top. */
export function between(A, B, w, out = {}) {
  w = clamp(w, 0, 1); // it may round to a hair over 1, and the powers below break on that
  const ratio = log(B.d / A.d),
    k = 1 + min(abs(ratio) * 0.55, 3),
    s = ratio > 0 ? w ** k : 1 - (1 - w) ** k,
    way = hypot(B.x - A.x, B.z - A.z),
    hop = max(0, log((way * 0.55) / max(A.d, B.d, 1))) * sin(PI * w) ** 1.5;
  out.d = exp(mix(log(A.d), log(B.d), w) + hop);
  out.x = mix(A.x, B.x, s);
  out.y = mix(A.y, B.y, s);
  out.z = mix(A.z, B.z, s);
  out.a = A.a + turn(B.a - A.a) * w;
  out.p = mix(A.p, B.p, w) + min(hop, 1) * 0.25;
  out.fov = mix(A.fov, B.fov, w);
  return out;
}
/** Seconds such a way takes. */
export const lasts = (A, B) => clamp(1.15 + 0.3 * abs(log(B.d / A.d)) + 0.34 * log(1 + hypot(B.x - A.x, B.z - A.z) / max(A.d, B.d, 60)), 0.8, 4.2);
const dir = new Vector3(),
  at = new Vector3(),
  q = new Quaternion(),
  look = new Matrix4(),
  UP = new Vector3(0, 1, 0);
export class Sight {
  mode = null; // null: the ride owns the camera. map: the player moves it. rest: a slow breath round the rider while he pauses. land: on the way back
  now = null;
  goal = null;
  flight = null;
  live = { p: new Vector3(), q: new Quaternion() }; // where the ride wants the camera
  slide = [0, 0]; // what is left of a push, metres per second
  lean = 0; // the player's own choice of steepness, added to the usual one
  raised = 0;
  hurry = 1;
  constructor({ cam, ground }) {
    Object.assign(this, { cam, ground });
  }
  get on() {
    return this.mode !== null;
  }
  get flying() {
    return !!this.flight;
  }
  /** The present view in those words. far: how far away the thing is that it looks at. */
  read(far) {
    const { cam } = this;
    cam.getWorldDirection(dir);
    return {
      x: cam.position.x + dir.x * far,
      y: cam.position.y + dir.y * far,
      z: cam.position.z + dir.z * far,
      d: far,
      a: atan2(dir.x, -dir.z),
      p: -asin(clamp(dir.y, -1, 1)),
      fov: cam.fov,
    };
  }
  #start(goal, long) {
    this.live.p.copy(this.cam.position);
    this.live.q.copy(this.cam.quaternion);
    this.flight = { from: { ...this.now }, p: this.cam.position.clone(), q: this.cam.quaternion.clone(), t: 0, long: long ?? lasts(this.now, goal), close: this.now.d < 60 };
    this.goal = goal;
    this.raised = 0;
    this.slide[0] = this.slide[1] = 0;
    this.hurry = 1;
  }
  /** Up and out. to: { x, z, d, a } of the view wanted. far: distance to what the camera looks at now. */
  rise(to, far) {
    if (!this.on) this.now = this.read(far);
    this.mode = 'map';
    this.lean = 0;
    const d = clamp(to.d, NEAR, FAR);
    this.#start({ x: to.x, y: this.ground.height(to.x, to.z), z: to.z, d, a: to.a, p: steep(d), fov: HIGH });
  }
  /** Down again, to where the camera is placed right now. from: the view it comes from (read it before the ride places the camera). far: how far in front of the
      camera its subject is. While the ride goes on it keeps telling through follow(). */
  land(from, far, long, lens = RIDE) {
    this.lens = lens;
    this.now = { ...from };
    this.mode = 'land';
    this.far = far;
    this.#start(this.now, long ?? lasts(from, this.read(far)));
  }
  /** The rider pauses: hold the view, breathe round him. still: do not move at all (through his own eyes). */
  rest(far, still) {
    this.now = this.read(far);
    this.mode = 'rest';
    this.goal = { ...this.now };
    this.flight = null;
    this.still = still;
    this.age = 0;
    this.live.p.copy(this.cam.position);
    this.live.q.copy(this.cam.quaternion);
    this.hold = this.live.q.clone();
  }
  /** The ride owns the camera again, at once. */
  stop() {
    this.mode = this.flight = null;
  }
  /** Share of the way done, 1 when nothing is under way. */
  get done() {
    return this.flight ? this.flight.t : 1;
  }
  /** Called while the ride itself has just placed the camera: remember it as the goal, and put the camera where the flight is. */
  follow(dt) {
    if (this.mode !== 'land') return;
    this.live.p.copy(this.cam.position);
    this.live.q.copy(this.cam.quaternion);
    this.update(dt);
  }
  update(dt) {
    if (!this.on) return;
    const { cam, ground, goal, flight: f, now } = this;
    if (this.mode === 'land') {
      cam.position.copy(this.live.p);
      cam.quaternion.copy(this.live.q);
      cam.fov = this.lens;
      this.goal = this.read(this.far);
    } else if (this.mode === 'map') {
      if (!f) {
        const glide = ease(4, dt);
        goal.x += this.slide[0] * dt;
        goal.z += this.slide[1] * dt;
        this.slide[0] *= 1 - glide;
        this.slide[1] *= 1 - glide;
      }
      this.#keep();
      goal.y += (ground.height(goal.x, goal.z) - goal.y) * (f ? 1 : ease(3, dt));
      goal.p = clamp(steep(goal.d) + this.lean, 0.24, 1.42);
    } else {
      this.age += dt;
      if (this.still) return;
      const s = soft(0, 4, this.age);
      this.now = { ...goal, a: goal.a + s * 0.2 * sin(this.age * 0.16), p: goal.p + s * 0.05 * (1 - cos(this.age * 0.21)) };
      this.#place(this.now, 1, dt, this.hold, 1 - soft(0, 2.5, this.age));
      return;
    }
    if (f) {
      f.t = min(1, f.t + (dt * this.hurry) / f.long);
      const t = f.t,
        w = t * t * t * (t * (t * 6 - 15) + 10); // starts and ends without a jerk
      this.now = between(f.from, this.goal, w);
      if (this.mode === 'land') {
        // the last metres belong to the ride: its own turn and tilt come in
        const own = soft(0.72, 1, w);
        this.#place(this.now, 1 - soft(0.8, 1, w), dt, this.live.q, own);
        cam.position.lerp(this.live.p, own);
        const { live, ground } = this,
          room = min(0.7, live.p.y - ground.height(live.p.x, live.p.z));
        cam.position.y = max(cam.position.y, ground.height(cam.position.x, cam.position.z) + room); // skims the snow, never through it
      } else {
        const own = f.close ? 1 - soft(0, 0.12, w) : 0;
        this.#place(this.now, soft(0, 0.2, w), dt, f.q, own);
        if (own) cam.position.lerp(f.p, own);
      }
      cam.updateMatrixWorld();
      if (t >= 1) {
        this.flight = null;
        if (this.mode === 'land') {
          cam.position.copy(this.live.p);
          cam.quaternion.copy(this.live.q);
          this.stop();
        }
        this.landed?.();
      }
      return;
    }
    const k = ease(7, dt);
    for (const v of ['x', 'y', 'z', 'p', 'fov']) now[v] += (goal[v] - now[v]) * k;
    now.d *= exp(log(goal.d / now.d) * k);
    now.a += turn(goal.a - now.a) * k;
    this.#place(now, 1, dt);
  }
  #place(s, clear, dt, own, much = 0) {
    const { cam, ground } = this,
      c = cos(s.p);
    cam.position.set(s.x - sin(s.a) * c * s.d, s.y + sin(s.p) * s.d, s.z + cos(s.a) * c * s.d);
    // never through a ridge: over the ground by a share of the distance
    const low = ground.height(cam.position.x, cam.position.z) + clamp(s.d * 0.1, 0.8, 90) - cam.position.y;
    this.raised = max(low, this.raised * (1 - ease(2, dt)), 0);
    cam.position.y += this.raised * clear;
    look.lookAt(cam.position, at.set(s.x, s.y, s.z), UP);
    cam.quaternion.setFromRotationMatrix(look);
    if (much > 0 && own) cam.quaternion.slerp(q.copy(own), much);
    if (abs(cam.fov - s.fov) > 0.01) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }
  #keep() {
    const g = this.goal,
      { west, north, w, h, step } = this.ground;
    g.x = clamp(g.x, west + 600, west + w * step - 600);
    g.z = clamp(g.z, north + 600, north + h * step - 600);
    g.d = clamp(g.d, NEAR, FAR);
  }
  /** Pull the ground along by so many pixels of a picture this high. */
  drag(px, py, tall, dt) {
    if (this.mode !== 'map' || this.flight) return;
    const g = this.goal,
      m = (2 * this.now.d * tan((this.now.fov * PI) / 360)) / tall,
      r = -px * m,
      f = (py * m) / max(sin(this.now.p), 0.45),
      x = cos(g.a) * r + sin(g.a) * f,
      z = sin(g.a) * r - cos(g.a) * f;
    g.x += x;
    g.z += z;
    if (dt > 0) {
      this.slide[0] = mix(this.slide[0], x / dt, 0.35);
      this.slide[1] = mix(this.slide[1], z / dt, 0.35);
    }
  }
  /** All of these points ([x, y, z]) into the part of the picture that no screen covers. room: how many pixels of it are covered at each side. */
  frame(points, { left = 0, right = 0, top = 0, bottom = 0 } = {}, wide = innerWidth, tall = innerHeight) {
    if (this.mode !== 'map' || !points.length) return;
    const g = this.goal,
      px = tall / (2 * tan((HIGH * PI) / 360)), // dots for a slope of 1 beside the middle
      box = [Infinity, -Infinity, Infinity, -Infinity],
      free = [wide - left - right, tall - top - bottom],
      S = sin(g.a),
      C = cos(g.a);
    [g.x, , g.z] = points[points.length >> 1];
    g.d = 600;
    // Look, move so that all of it lies in the middle of what is free, and step back while it is still too large.
    for (let n = 0; n < 60; n++) {
      const p = steep(g.d) + this.lean,
        y = this.ground.height(g.x, g.z);
      box[0] = box[2] = Infinity;
      box[1] = box[3] = -Infinity;
      let behind = false;
      for (const [ax, ay, az] of points) {
        const side = C * (ax - g.x) + S * (az - g.z),
          on = S * (ax - g.x) - C * (az - g.z),
          deep = g.d + on * cos(p) - (ay - y) * sin(p),
          u = (side / deep) * px,
          v = (-(on * sin(p) + (ay - y) * cos(p)) / deep) * px;
        if (deep < 40) behind = true;
        box[0] = min(box[0], u);
        box[1] = max(box[1], u);
        box[2] = min(box[2], v);
        box[3] = max(box[3], v);
      }
      const m = g.d / px,
        r = behind ? 0 : ((box[0] + box[1]) / 2 - (left - right) / 2) * m,
        f = behind ? 0 : ((box[2] + box[3]) / 2 - (top - bottom) / 2) * m / sin(p),
        fits = !behind && box[1] - box[0] < 0.84 * free[0] && box[3] - box[2] < 0.84 * free[1];
      if (fits && hypot(r, f) < 0.01 * g.d) break;
      g.x += C * r - S * f;
      g.z += S * r + C * f;
      if (!fits) g.d = min(g.d * 1.12, FAR);
    }
  }
  /** Glide by keys or stick: right and forward, -1 to 1. */
  glide(right, ahead, dt) {
    if (this.mode !== 'map' || this.flight || !(right || ahead)) return;
    const g = this.goal,
      v = g.d * 0.75 * dt;
    g.x += (cos(g.a) * right + sin(g.a) * ahead) * v;
    g.z += (sin(g.a) * right - cos(g.a) * ahead) * v;
  }
  /** The pad's right stick turns and tilts, its triggers go nearer and farther. The left stick moves (`glide`, with the keys). */
  pad(input, quick, dt) {
    const x = input.at('a2+') - input.at('a2-'), y = input.at('a3+') - input.at('a3-'), near = input.at('b7') - input.at('b6');
    if (x || y) this.turn(x * 1.7 * quick.stick * dt, y * 0.9 * quick.stick * quick.over * dt);
    if (Math.abs(near) > 0.03) this.zoom(exp(near * 1.7 * dt));
  }
  turn(a, p) {
    if (this.mode !== 'map' || this.flight) return;
    this.goal.a += a;
    this.lean = clamp(this.lean + p, 0.24 - steep(this.goal.d), 1.42 - steep(this.goal.d));
  }
  /** k > 1: closer. The spot under the pointer stays under it. */
  zoom(k, spot) {
    if (this.mode !== 'map' || this.flight) return;
    const g = this.goal,
      d = clamp(g.d / k, NEAR, FAR),
      s = 1 - d / g.d;
    g.d = d;
    if (spot) {
      g.x += (spot.x - g.x) * s;
      g.z += (spot.z - g.z) * s;
    }
  }
  /** The ground under a place on the screen (-1..1 each way, up is positive), or null where there is only sky. */
  pick(sx, sy, out = {}) {
    const { cam, ground } = this,
      t = tan((cam.fov * PI) / 360),
      o = cam.position;
    dir.set(sx * t * cam.aspect, sy * t, -1).normalize().applyQuaternion(cam.quaternion);
    let was = 0,
      s = 0;
    for (let i = 0; i < 220 && s < 30000; i++) {
      const gap = o.y + dir.y * s - ground.height(o.x + dir.x * s, o.z + dir.z * s);
      if (gap < 0) {
        for (let k = 0; k < 9; k++) {
          const m = (was + s) / 2;
          if (o.y + dir.y * m < ground.height(o.x + dir.x * m, o.z + dir.z * m)) s = m;
          else was = m;
        }
        out.x = o.x + dir.x * s;
        out.z = o.z + dir.z * s;
        out.y = ground.height(out.x, out.z);
        const { west, north, w, h, step } = ground;
        return out.x < west + 300 || out.z < north + 300 || out.x > west + w * step - 300 || out.z > north + h * step - 300 ? null : out;
      }
      was = s;
      s += clamp(gap * 0.6, 3, 500);
    }
    return null;
  }
}
