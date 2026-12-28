// Rolling a ball over the snow: it lies before his boots, he walks bent over it, both hands push it on, and it grows out of the snow it runs over and leaves
// its groove. Let go of on a slope it runs down by itself. What a ball is made of is in roll.js, the hands in hands.js.
import { Vector3, Quaternion, MathUtils } from 'three';
import { Roll, reachTo } from './roll.js';

const V = (x, y, z) => new Vector3(x, y, z), { clamp, lerp, smoothstep: smooth } = MathUtils, R = Math.random, { hypot, min, max, sin, cos, sqrt } = Math;
const a = V(), b = V(), n = V(), q = new Quaternion(), GLOVE = 0.03;
export const HEAVY = 0.25, // m: larger he does not lift it any more
  MOST = 0.62; // m: larger it does not get

export class Rolling {
  ball = null;
  beat = 0;
  constructor(hands) { this.h = hands; }
  /** How far before his boots the middle of a ball lies. */
  far(r) { return 0.58 + 0.85 * r; }
  /** 0: a handful, he goes bent low; 1: it reaches up to his chest. */
  get tall() { return smooth(this.ball?.r ?? 0, 0.06, 0.42); }
  /** A piece becomes one that can be rolled. */
  begin(p) {
    if (!(p.lump instanceof Roll)) {
      p.lump = new Roll(p.r, (R() * 999) | 0);
      this.h.skin(p.mesh, p.lump);
      this.h.weigh(p);
    }
    if (this.h.tracks.wobble) p.lump.even = 0.06;
    p.pressed = null;
    this.ball = p;
    p.v = p.run = null;
    this.beat = 0;
    this.yaw = this.h.walker.yaw;
    this.mark = this.knew = null;
  }
  /** What the snow at a place gives: how deep the ball stands in it, how thick it sticks. */
  #snow(p, x, z) {
    const firm = this.h.ground.surface(x, z, 0), bare = this.h.ground.surface(x, z, 1), full = 1 - smooth(p.r, 0.7 * MOST, MOST);
    return { firm, deep: (0.02 + 0.1 * p.r) * lerp(1, 0.5, firm), layer: (0.035 + 0.09 * p.r) * lerp(1.15, 0.95, firm) * full * (1 - smooth(bare, 0.4, 0.7)), sinks: this.h.tracks.wobble ? (0.015 + 0.42 * p.r) * lerp(1, 0.55, firm) * (1 - smooth(bare, 0.4, 0.7)) : 0 };
  }
  /** It rolls on to a place. */
  #on(p, x, z, dt) {
    const h = this.h, dx = x - p.pos.x, dz = z - p.pos.z, way = hypot(dx, dz), G = h.ground, steps = min(Math.ceil(way / max(0.2 * p.r, 0.012)), 4), s = this.#snow(p, x, z);
    G.normal(x, z, n);
    if (way > 1e-4) {
      for (let k = 0; k < steps; k++) p.lump.go(p.q, dx / steps, dz / steps, n, s.deep, s.layer);
      h.skin(p.mesh, p.lump);
      h.weigh(p);
    }
    const goal = G.height(x, z) + (p.lump.high ?? p.r) / max(n.y, 0.6) - (s.sinks || s.deep);
    p.pos.set(x, p.pos.y + (goal - p.pos.y) * (1 - Math.exp(-(way > 1e-4 ? 16 : 8) * dt)), z);
    // the groove behind it, and its torn edges
    if (h.tracks.wobble) { // the snow of src/wobble/ takes it as it goes: nothing between two pictures is left out
      const was = p.pressed, far = was ? hypot(x - was[0], z - was[2]) : 0;
      // Round and always equally deep, however its lumps lift it: pressed with every lump it was a row of pits and no groove.
      if (!was || far > 0.004) { const at = [x, G.height(x, z) + p.r / max(n.y, 0.6) - s.sinks, z]; h.tracks.wobble.roll(was && far < 1 ? was : at, at, p.r); p.pressed = at; }
    }
    const M = (p.mark ??= { x, z, went: 0, sound: 0, dug: null }), long = hypot(x - M.x, z - M.z);
    M.went += way;
    if (long > 0.05) {
      const wide = sqrt(max(2 * p.r * s.deep, 1e-4)), y = G.height(x, z);
      h.tracks.close?.hand(M.x, M.z, { ax: x - M.x, az: z - M.z, r: wide, depth: s.deep * 0.95, crumbs: 0.45, firm: s.firm });
      for (let k = 0; k < 2; k++) if (R() < (h.tracks.wobble ? 0.15 : 0.7)) { const e = (R() < 0.5 ? -1 : 1) * wide * (0.8 + 0.4 * R()), l = long || 1; h.crumbs.drop(x - ((z - M.z) / l) * e, y + 0.02 * R(), z + ((x - M.x) / l) * e, 0.0015 + 0.008 * R() ** 3, (R() - 0.5) * 0.2, 0.1 + 0.2 * R(), (R() - 0.5) * 0.2); }
      M.x = x; M.z = z;
      if (M.went > M.sound) (M.sound = M.went + 0.09 + 0.1 * R()), h.events.push({ type: 'hand', what: 'rolled', force: 0.3 + 0.4 * R(), big: clamp((p.r - 0.08) / 0.3, 0, 1), at: p.pos.clone() });
    }
    return way;
  }

  // ---- in his hands
  /** Before he walks: how fast and where. A heavy ball turns slowly, and he does not pull it back. */
  steer(w, dt) {
    const p = this.ball, i = this.h.input, most = lerp(2.4, 1.1, this.tall) * dt;
    if (dt) w.yaw = this.yaw + clamp(w.yaw + w.input.x * 1.3 * dt - this.yaw, -most, most);
    this.yaw = w.yaw;
    const x = w.pos.x + sin(w.yaw) * (this.far(p.r) + 0.05), z = w.pos.z - cos(w.yaw) * (this.far(p.r) + 0.05);
    const stuck = this.h.solid?.(x, p.pos.y, z, p.r * 0.85, (this.met ??= {})) || this.h.heaped(x + sin(w.yaw) * p.r, z - cos(w.yaw) * p.r) > 0.07;
    w.input.x = 0;
    w.input.run = false;
    w.input.y = stuck ? 0 : max(w.input.y, 0) * lerp(0.62 + 0.18 * smooth(p.r, 0.06, 0.12), 0.45, smooth(p.r, 0.15, 0.5));
    if (stuck) (w.vel.x = w.vel.z = 0);
    i.y *= 0.5;
  }
  /** After he has walked. */
  after(dt) {
    const p = this.ball, h = this.h, w = h.walker, f = this.far(p.r);
    const way = this.#on(p, w.pos.x + sin(w.yaw) * f, w.pos.z - cos(w.yaw) * f, dt);
    this.beat += min(way / p.r, 5.5 * dt) / 2.3;
    if (!this.knew || hypot(p.pos.x - this.knew.x, p.pos.z - this.knew.z) > 1.4) (this.knew = p.pos.clone()), h.snow?.know(p.pos.x, p.pos.z); // so it can become part of the ground at once
  }
  /** Both hands on it, one after the other: they go up with its back and over the top, and reach down again. */
  palms() {
    const p = this.ball, h = this.h, turn = q.copy(p.q).conjugate();
    h.own(p.pos, h.center);
    for (const i of [0, 1]) {
      const s = i * 2 - 1, g = h.palms[i].goal, k = (((this.beat + 0.5 * i) % 1) + 1) % 1, on = k < 0.64, low = lerp(0.75, 0.3, this.tall), high = lerp(1.75, 1.3, this.tall);
      const e = on ? lerp(low, high, k / 0.64) : lerp(high, low, smooth(k, 0.64, 1)), lift = on ? 0 : 0.055 * sin(((k - 0.64) / 0.36) * Math.PI), side = 0.5 * s;
      a.set(-cos(e) * cos(side), sin(e) * cos(side), sin(side)); // from the middle to the palm
      const r = this.reach(p, a, turn);
      g.p.copy(h.center).addScaledVector(a, r + GLOVE * 0.6 + lift);
      g.out.copy(a).negate();
      g.way.set(sin(e), cos(e) + 0.15, -0.25 * s);
      g.way.addScaledVector(g.out, -g.way.dot(g.out)).normalize();
      g.curl = lerp(0.42, 0.22, this.tall);
    }
  }
  /** From its middle to the snow under a palm. o: own direction. */
  reach(p, o, turn) { const d = this.h.turnOut(o, b).applyQuaternion(turn); return reachTo(p.lump.r, d.x, d.y, d.z); }
  /** It is let go. push: metres a second. */
  let(push = 0) {
    const p = this.ball, w = this.h.walker;
    this.ball = null;
    p.run = V(sin(w.yaw) * push, 0, -cos(w.yaw) * push).add(w.vel);
    if (!this.h.pieces.includes(p)) this.h.pieces.push(p);
  }

  // ---- by itself
  /** Down the slope it runs on, until the snow holds it or something stands in its way. */
  run(p, dt, solid) {
    const G = this.h.ground, v = p.run, s = this.#snow(p, p.pos.x, p.pos.z);
    G.normal(p.pos.x, p.pos.z, n);
    const pull = 9.81 * 0.71 * n.y, hold = 9.81 * lerp(0.28, 0.13, smooth(p.r, 0.06, 0.4)) * lerp(1.25, 0.9, s.firm);
    v.x += n.x * pull * dt; v.z += n.z * pull * dt;
    const l = hypot(v.x, v.z), keep = max(l - (hold + 0.06 * l * l) * dt, 0) / (l || 1);
    v.x *= keep; v.z *= keep; v.y = 0;
    if (l * keep < 0.03) return void (p.run = null);
    const x = p.pos.x + v.x * dt, z = p.pos.z + v.z * dt;
    if (solid?.(x, p.pos.y, z, p.r * 0.8, (this.met ??= {})) || this.h.heaped(x, z) > p.r * 0.5) {
      if (l < 1.6) return void (p.run = null);
      p.v = v.clone().setY(0.4);
      this.h.burst(p, n.set(this.met?.nx ?? -v.x / l, 0.2, this.met?.nz ?? -v.z / l).normalize().clone());
      return;
    }
    this.#on(p, x, z, dt);
    this.h.forest?.pass?.(a.copy(p.pos).setY(p.pos.y - 0.9), v.x, v.z);
  }

  // ---- part of the ground
  /** It stays here for good and is clay from now on. at: where its middle goes. The piece is drawn until the ground shows it. */
  settle(p, at = p.pos) {
    const S = this.h.snow;
    if (!S) return true;
    if (!p.fixed) {
      if (!S.ready(at.x, at.z, p.reach + 0.1)) { S.know(at.x, at.z); return false; }
      p.pos.copy(at);
      S.slowly('ball', 'ballBits', at.x, at.y, at.z, p.q.x, p.q.y, p.q.z, p.q.w, p.lump.r.slice(), min(0.02 + 0.12 * p.r, 0.06));
      p.run = p.v = null;
      p.fixed = true;
      if (!this.h.pieces.includes(p)) this.h.pieces.push(p);
    }
    if (S.slow) return false;
    this.h.tidy();
    return true;
  }
  /** Where a ball that is put down on shaped snow comes to lie: on top of what is there, a little sunk in. null: there is nothing under it. */
  top(at, p) {
    const S = this.h.snow;
    if (!S || this.h.heaped(at.x, at.z) < 0.1) return null;
    let x = 0, z = 0, m = 0, high = -1e9;
    for (const last of [0, 1]) for (let k = -8; k <= 8; k++) for (let i = -8; i <= 8; i++) {
      const X = at.x + i * 0.05, Z = at.z + k * 0.05, y = this.h.heaped(X, Z) > 0.05 ? S.top(X, Z) : -1e9;
      if (!last) high = max(high, y);
      else if (y > high - 0.05) (x += X), (z += Z), m++;
    }
    return V(x / m, high + p.r * 0.86, z / m);
  }
}
