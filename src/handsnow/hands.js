// Playing with the snow: he kneels down and the ground before him is the clay. Both hands rake snow together, heap it up without end, grab it and pull it
// into shape, pat it smooth, scrape it away. A ball to throw is only an extra.
// This file knows the person and the ground. What snow does under a hand is in clay.js, how it becomes part of the ground in worked.js; a ball that flies is
// a lump.js of its own, looked at with look.js.
// Places marked "own" are counted from his boots: forward, up, to the right.
import { shelf } from '../mountain.js';
import * as THREE from 'three/webgpu';
import { Lump } from './lump.js';
import { Rolling, HEAVY } from './rolling.js';
import { Roll } from './roll.js';
import { Crumbs, lumpMaterial } from './look.js';
import { KINDS, Trim } from './trim.js';
import { tileOf } from './clay.js';
import { openStore } from './keep.js';
import { TrimLook } from './trim-look.js';
import { HAND, CHEST, HEAD, BELLY } from '../motion/skeleton.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, lerp, smoothstep: smooth } = THREE.MathUtils, R = Math.random;
const UP = V(0, 1, 0), BALL = 0.052, // metres
  REACH = [0.4, 0.9], // how far before his boots he gets at the snow
  PALM = 0.085, GLOVE = 0.024, PIECES = 60;
const a = V(), b = V(), c = V(), d = V(), n = V(), q = new THREE.Quaternion(), c4 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), x3 = V(), y3 = V(), z3 = V();
/** Something that comes to a goal without a jerk and without swinging past it. */
class Glide {
  constructor(v = 0) { this.v = v; this.s = 0; }
  to(goal, rate, dt) {
    const w = rate, e = Math.exp(-w * dt), g = this.v - goal, k = this.s + w * g;
    this.v = goal + (g + k * dt) * e;
    this.s = (this.s - w * k * dt) * e;
    return this.v;
  }
}

export class Hands {
  input = { main: false, other: false, mainHit: false, otherHit: false, kneelHit: false, ballHit: false, trimHit: false, pack: false, dig: false, walk: 0, side: 0, x: 0, y: 0 };
  mode = 'free';
  t = 0;
  size = 1; // how much of the hand takes part: 0.35 a finger, 1.7 both hands wide
  held = null;
  pieces = []; // balls that lie and fly about
  digs = [];
  group = new THREE.Group(); // casts a shadow with him (castShadow in src/main.js)
  low = new Glide(); // 0 upright, 1 down at the snow
  knees = new Glide(); // 1: on his knees
  tall = new Glide(); // 1: on his knees, but upright
  lean = new Glide(0.5); // 1: far over
  bow = new Glide(); // 1: bent over a ball he rolls
  arms = new Glide(); // 0 they swing as he walks, 1 they are here
  grip = 1; // 0: the ball lies where `spot` says, 1: it is in the hands
  spot = V();
  center = V(0.36, 1.12, 0); // own place of what he holds
  one = new Glide(); // 1: in the right hand alone
  palms = [0, 1].map(i => ({ p: V(0.1, 0.9, i ? 0.3 : -0.3), out: V(0, 0, i ? -1 : 1), way: V(0.6, -0.8, 0), curl: 0.4, goal: { p: V(), out: V(), way: V(), curl: 0.4 } }));
  events = []; // for the sound
  hit = null; // (place, normal, speed, size) when something thrown lands
  board = null; // where it stands in the snow while his hands are full
  still = V(0, 0, 0);
  away = 9; // seconds since he last did something with his hands
  look = { yaw: 0, pitch: 0 }; // where his hands are, seen from his eyes; the view follows softly
  constructor({ ground, walker, figure, tracks }) {
    Object.assign(this, { ground, walker, figure, tracks });
    this.snow = tracks.worked ?? null;
    this.roll = new Rolling(this);
    if (this.snow) this.trim = new Trim({ clay: this.snow.clay, ready: (x, z) => this.snow.ready(x, z, 0.3), floor: (x, z) => this.floor(x, z), height: (x, z) => ground.height(x, z), store: openStore(shelf('open-snow-things' + this.snow.store)), older: this.snow.store ? openStore(shelf('open-snow-things')) : null });
  }
  /** Once the world can be drawn. */
  join(terrain, forest) {
    this.terrain = terrain;
    this.forest = forest;
    this.material = lumpMaterial(terrain);
    this.crumbs = new Crumbs(terrain);
    this.sample = this.#mesh(new Lump().add(0, 0, 0, 0.05)); // for the programs that are made behind the loading screen
    this.trace = this.#mesh(new Lump().add(0, 0, 0, 0.05)); // the same for its shadow, which has a program of its own
    for (const o of [this.sample, this.trace]) o.visible = o.frustumCulled = false; // far away, and what is out of sight is not made ready
    this.loads = [3, 8].map(seed => ({ r: 0, mesh: this.#mesh(new Lump().add(0, 0, 0, 0.05, seed, 1.5, 0.8)) }));
    for (const l of this.loads) l.mesh.visible = false;
    this.group.add(this.trace, ...this.loads.map(l => l.mesh));
    if (!this.trim) return;
    this.things = new TrimLook(terrain);
    this.group.add(...this.things.meshes);
    this.trim.load();
    this.trim.unsaved = () => this.snow.unsaved?.();
    this.snow.forgot = () => this.trim.forget();
  }
  /** He stands still for this. */
  get busy() { return this.mode === 'set' || this.mode === 'kneel' || this.mode === 'ball' || this.mode === 'take' || this.mode === 'lay'; }
  get idle() { return this.mode === 'free' && !this.held; }

  // ---- places
  /** Own place to world, and back. */
  world(o, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw); return out.set(w.pos.x + s * o.x + k * o.z, w.pos.y + o.y, w.pos.z - k * o.x + s * o.z); }
  own(p, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw), x = p.x - w.pos.x, z = p.z - w.pos.z; return out.set(s * x - k * z, p.y - w.pos.y, k * x + s * z); }
  turnOut(o, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw), { x, y, z } = o; return out.set(s * x + k * z, y, -k * x + s * z); }
  /** What crouching, kneeling and looking down do to the place of his eyes: [forward, up]. */
  stoop() {
    const w = this.walker, l = this.low.v, k = this.knees.v, stand = clamp((-w.pitch - 0.35) / 0.8, 0, 1) * 0.13;
    const o = this.bow.v, big = this.roll.tall, f = lerp(lerp(stand, 0.4, l), 0.4 + 0.12 * this.lean.v - 0.08 * this.tall.v, k), u = lerp(-0.72 * l, -0.76 + 0.38 * this.tall.v - 0.05 * this.lean.v, k);
    return [lerp(f, lerp(0.12, 0.16, big), o), lerp(u, lerp(-0.86, -0.42, big), o)];
  }
  eye(out) {
    const w = this.walker, [f, u] = this.stoop();
    return out.set(w.eye.x + Math.sin(w.yaw) * f, w.eye.y + u, w.eye.z - Math.cos(w.yaw) * f);
  }
  gaze(out, pitch = this.walker.pitch) { const w = this.walker; return out.set(Math.sin(w.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(w.yaw) * Math.cos(pitch)); }
  /** Height of the snow with all he dug and heaped up. */
  floor(x, z) {
    const own = this.snow?.top(x, z);
    if (own != null) return own;
    let h = 0;
    for (const g of this.digs) {
      const l = g.ax * g.ax + g.az * g.az, k = l > 1e-6 ? clamp(((x - g.x) * g.ax + (z - g.z) * g.az) / l, 0, 1) : 0, t = Math.hypot(x - g.x - g.ax * k, z - g.z - g.az * k) / g.r;
      if (t > 1.35) continue;
      if (g.depth > 0) h = Math.min(h, -g.depth * (1 - smooth(t, 0.45, 1)));
      if (g.pile > 0) h += g.pile * 0.8 * (1 - smooth(t, 0, 1.35));
    }
    return this.ground.height(x, z) + h;
  }
  /** Pressed into the ground's own map, whichever snow lies there. */
  mark(x, z, o) {
    this.tracks.close?.hand(x, z, o);
    this.tracks.wobble?.hollow(x, this.ground.height(x, z), z, o);
  }
  dig(x, z, o) {
    this.mark(x, z, o);
    this.digs.push({ x, z, ax: 0, az: 0, depth: 0, pile: 0, ...o });
    if (this.digs.length > 120) this.digs.shift();
  }
  /** What he looks at: a ball that lies there, or the snow, never further than his arms go. */
  aim(pitch = this.walker.pitch, yaw = this.walker.yaw) {
    const w = this.walker, e = this.eye(V()), g = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    let piece = null, far = 2.6;
    if (!this.held) for (const p of this.pieces) {
      if (p.v || p.fixed || p === this.roll.ball || a.subVectors(p.pos, e).length() > far + 0.3) continue;
      const t = this.#ray(p, e, g, far);
      if (t > 0 && t < far) (far = t), (piece = p);
    }
    const at = piece ? e.clone().addScaledVector(g, far) : V();
    let true1 = !!piece;
    if (!piece) {
      let t = this.snow ? this.snow.clay.ray(e.x, e.y, e.z, g.x, g.y, g.z, 3) : -1;
      if (t < 0) t = 3;
      at.copy(e).addScaledVector(g, t);
      far = t;
      const f = (at.x - w.pos.x) * Math.sin(w.yaw) - (at.z - w.pos.z) * Math.cos(w.yaw), s = (at.x - w.pos.x) * Math.cos(w.yaw) + (at.z - w.pos.z) * Math.sin(w.yaw), k = clamp(f, ...REACH), l = clamp(s, -0.55, 0.55);
      true1 = k === f && l === s;
      if (!true1) {
        at.set(w.pos.x + Math.sin(w.yaw) * k + Math.cos(w.yaw) * l, 0, w.pos.z - Math.cos(w.yaw) * k + Math.sin(w.yaw) * l);
        at.y = this.floor(at.x, at.z);
      }
    }
    return { piece, at, far, true: true1, near: far < 2.4 && Math.hypot(at.x - w.pos.x, at.z - w.pos.z) < 1.25 };
  }
  #ray(p, from, way, far) {
    q.copy(p.q).conjugate();
    const o = a.copy(from).sub(p.pos).applyQuaternion(q), k = b.copy(way).applyQuaternion(q);
    return p.lump.awake().ray(o.x, o.y, o.z, k.x, k.y, k.z, far);
  }

  // ---- pieces
  #mesh(lump) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.skin(mesh, lump);
    return mesh;
  }
  skin(mesh, lump) {
    const s = lump.skin(), g = mesh.geometry, put = (name, from, k) => {
      let at = g.attributes[name];
      if (!at || at.count < s.corners) at = null;
      if (!at) return false;
      at.array.set(from.subarray(0, k * s.corners));
      at.clearUpdateRanges();
      at.addUpdateRange(0, k * s.corners);
      at.needsUpdate = true;
      return true;
    };
    const fits = g.index && g.index.count >= s.count && put('position', s.place, 3) && put('normal', s.tilt, 3) && put('open', s.light, 1);
    if (fits) {
      g.index.array.set(s.faces.subarray(0, s.count));
      g.index.clearUpdateRanges();
      g.index.addUpdateRange(0, s.count);
      g.index.needsUpdate = true;
    } else {
      // room to grow, so that shaping does not make a new shape every picture
      const G = new THREE.BufferGeometry(), room = Math.ceil(s.corners * 1.35) + 64, make = (from, k) => { const at = new THREE.BufferAttribute(new Float32Array(room * k), k); at.array.set(from.subarray(0, k * s.corners)); return at; };
      G.setAttribute('position', make(s.place, 3));
      G.setAttribute('normal', make(s.tilt, 3));
      G.setAttribute('open', make(s.light, 1));
      const I = new THREE.BufferAttribute(new Uint32Array(Math.ceil(s.count * 1.35) + 384), 1);
      I.array.set(s.faces.subarray(0, s.count));
      G.setIndex(I);
      g.dispose();
      mesh.geometry = G;
    }
    mesh.geometry.setDrawRange(0, s.count);
    mesh.geometry.boundingSphere = new THREE.Sphere(V(), lump.half * 1.2);
  }
  piece(lump) {
    const p = { lump, pos: V(), q: new THREE.Quaternion(), local: new THREE.Quaternion(), v: null, r: 0 };
    p.mesh = this.#mesh(lump);
    p.mesh.userData.sun = 1;
    this.group.add(p.mesh);
    this.weigh(p);
    return p;
  }
  weigh(p) {
    const s = p.lump.measure();
    p.r = s.radius;
    p.reach = s.reach;
  }
  drop(p) {
    this.group.remove(p.mesh);
    p.mesh.geometry.dispose();
  }
  /** Lets it lie: still snow needs little room. */
  lie(p) {
    p.v = null;
    if (p.lump.changed) this.skin(p.mesh, p.lump);
    p.lump.sleep();
    if (!this.pieces.includes(p)) this.pieces.push(p);
    while (this.pieces.length > PIECES) this.drop(this.pieces.shift());
  }
  /** The place where it comes to rest when it is let down at x, z. deep: how far it sinks in. */
  #rest(p, x, z, deep) {
    const at = p.mesh.geometry.attributes.position, count = p.lump.skin().corners, near = this.pieces.filter(o => o !== p && !o.v && Math.hypot(o.pos.x - x, o.pos.z - z) < o.reach + p.reach + 0.02);
    let y = -1e9;
    for (let i = 0; i < count; i += 9) {
      a.fromBufferAttribute(at, i).applyQuaternion(p.q);
      const k = a.y, X = x + a.x, Z = z + a.z;
      if (k > 0) continue;
      y = Math.max(y, this.floor(X, Z) - k - deep);
      for (const o of near) {
        const top = o.pos.y + o.reach + 0.1, t = this.#ray(o, c.set(X, top, Z), d.set(0, -1, 0), 1);
        if (t > 0) y = Math.max(y, top - t - k - 0.012);
      }
    }
    return V(x, y, z);
  }

  // ---- what he does
  go(mode) { this.mode = mode; this.t = 0; this.did = 0; }
  update(dt) {
    const w = this.walker, i = this.input;
    this.t += dt;
    const t = this.t, was = t - dt, passed = k => was < k && t >= k;
    let low = 0, knees = 0, arms = this.held ? 1 : 0, one = 0, bow = 0;
    this.away = this.mode === 'free' && !this.held ? this.away + dt : 0;
    switch (this.mode) {
      case 'free': {
        if (i.mainHit) {
          const s = this.held ? null : this.aim();
          if (this.held && this.held.r > 0.1) this.#heave();
          else if (this.held) this.go('wind');
          else if (s.piece && s.near && s.piece.r > HEAVY) this.#set(s.piece);
          else if (s.piece && s.near) (this.want = s.piece), this.go('take');
          else if (w.pitch < -0.2) this.#kneel();
        } else if (i.otherHit && this.held) {
          const s = this.aim();
          this.goal = s.at.clone();
          this.snow?.know(s.at.x, s.at.z);
          this.base = this.held.lump instanceof Roll ? (this.pieces.find(o => !o.v && !o.fixed && o.lump instanceof Roll && Math.hypot(o.pos.x - s.at.x, o.pos.z - s.at.z) < o.reach + 0.15) ?? null) : null;
          this.go('lay');
        } else if (i.otherHit || i.kneelHit) { if (!this.held) this.#kneel(); }
        else if (i.trimHit && !this.held && this.trim) this.#kneel(), this.mode === 'kneel' && this.#next();
        else if (i.ballHit && this.held) this.#set(this.held);
        else if (i.ballHit) {
          const s = this.aim();
          if (s.piece && s.near) { this.#set(s.piece); break; }
          this.snow?.know(s.at.x, s.at.z);
          this.spot.copy(s.at);
          this.moved = false;
          this.go('ball');
        }
        if (this.held && i.pack) this.#pack(dt);
        this.#carry(-0.24, 0.4, clamp(w.pitch, -0.95, 0.12));
        break;
      }
      case 'set': {
        // Down with it, there where it will be rolled; or he bends down to one that lies there.
        const p = this.roll.ball, r = p.r, k = smooth(t, 0, 0.42);
        arms = 1; bow = 1;
        a.set(this.roll.far(r), 0, 0);
        const to = this.world(a, V());
        to.y = this.ground.height(to.x, to.z) + r * 0.9;
        if (this.from) { p.pos.lerpVectors(this.from, to, k); p.pos.y += 0.05 * Math.sin(k * Math.PI); }
        else if (t < 0.4) { const e = Math.min(dt * 9, 1); w.pos.x += (p.pos.x - to.x) * e; w.pos.z += (p.pos.z - to.z) * e; w.pos.y = this.ground.height(w.pos.x, w.pos.z); }
        this.own(p.pos, this.center);
        if (this.from && t < 0.3) this.#cup(p, 0); else this.roll.palms();
        this.lookAt(to, dt, 6);
        if (t > 0.45) { this.roll.yaw = w.yaw; this.go('roll'); }
        break;
      }
      case 'roll': {
        const p = this.roll.ball;
        arms = 1; bow = 1;
        this.roll.palms();
        if (i.pack) this.#pack(dt, p);
        if (i.mainHit) { this.roll.let(1.5); this.go('free'); }
        else if (i.otherHit) this.go('leave');
        else if (i.ballHit && p.r < HEAVY) { this.roll.let(); this.want = p; p.run = null; this.go('take'); }
        else if (i.kneelHit || i.walk < -0.3) { this.roll.let(); this.go('free'); }
        break;
      }
      case 'leave': {
        // It stays and is part of the ground: a base for the next one.
        arms = 1; bow = 1;
        this.roll.palms();
        const p = this.roll.ball;
        if (this.roll.settle(p) || t > 1.5) { this.roll.ball = null; if (!p.fixed) this.lie(p); this.events.push({ type: 'hand', what: 'set', force: 0.7, at: p.pos.clone() }); this.go('free'); }
        break;
      }
      case 'kneel': arms = 1; this.#play(dt); low = this.mode === 'kneel' ? this.how.low : 0; knees = this.mode === 'kneel' ? this.how.knees : 0; break;
      case 'ball': {
        // Down with both hands, and up again with a ball.
        low = 1; arms = 1;
        if (t < 0.3) this.lookAt(this.spot, dt, 9);
        this.own(this.spot, this.center);
        this.center.y += 0.06 * (1 - smooth(t, 0.1, 0.28));
        this.grip = 0;
        this.#round(BALL + 0.02 + 0.05 * (1 - smooth(t, 0.12, 0.36)));
        if (t > 0.4 && (!this.snow || this.snow.ready(this.spot.x, this.spot.z, 0.3))) this.#ball(this.spot);
        break;
      }
      case 'take': {
        low = clamp((1.0 - (this.want.pos.y - w.pos.y)) / 0.95, 0, 1); arms = 1;
        this.own(this.want.pos, this.center);
        this.#cup(this.want, 0.05 * (1 - smooth(t, 0.12, 0.3)));
        if (t < 0.3) this.lookAt(this.want.pos, dt, 7);
        if (t > 0.36) {
          this.pieces.splice(this.pieces.indexOf(this.want), 1);
          this.held = this.want;
          this.held.lump.awake();
          this.held.local.copy(this.facing(q).conjugate()).multiply(this.held.q);
          this.spot.copy(this.held.pos);
          this.want = null;
          this.#fall(this.held, 5, 0.006);
          this.go('lift');
        }
        break;
      }
      case 'lift': {
        low = t < 0.1 ? 1 : 0; arms = 1;
        this.grip = smooth(t, 0, 0.1);
        this.#carry(-0.24, 0.4, clamp(w.pitch, -0.95, 0.12));
        // both hands bring it up from where it lay, they do not go ahead of it
        this.center.lerpVectors(this.own(this.spot, a), b.copy(this.center), smooth(t, 0.04, 0.5));
        this.#cup(this.held, 0);
        if (!this.moved && t > 0.2 && w.pitch < -0.5) w.pitch += (-0.42 - w.pitch) * (1 - Math.exp(-4.5 * dt)); // up again, with an eye on what he has
        if (passed(0.2)) this.#fall(this.held, 7, 0.006);
        if (t > 0.7 || i.mainHit || i.otherHit) { this.grip = 1; this.go('free'); if (i.mainHit || i.otherHit) return this.update(0); }
        break;
      }
      case 'wind': {
        // The arm goes back while the button is held: the longer, the harder the throw.
        arms = 1; one = 1;
        const k = smooth(t, 0, 0.16) * (0.45 + 0.55 * this.power(t));
        this.#arm(k);
        if (!i.main && t > 0.1) { this.force = this.power(t); this.go('swing'); }
        break;
      }
      case 'swing': {
        arms = 1; one = 1;
        this.#arm(1 - 2.1 * smooth(t, 0, 0.15));
        if (this.held && t > 0.085) this.#throw();
        if (t > 0.3) this.go('free');
        break;
      }
      case 'lay': {
        // The ball goes onto the snow he looks at and becomes part of it.
        if (this.base) { if (this.roll.settle(this.base)) this.base = null; else { this.t = Math.min(t, 0.3); } }
        if (this.held?.lump instanceof Roll && !this.top && !this.base) {
          // a ball that was rolled goes on top of what stands there, or onto the snow
          this.top = this.roll.top(this.goal, this.held) ?? this.goal.clone().setY(this.floor(this.goal.x, this.goal.z) + this.held.r * 0.86);
          this.goal.copy(this.top);
        }
        low = clamp((1.0 - (this.goal.y - w.pos.y)) / 0.95, 0, 1); arms = 1;
        const k = smooth(t, 0, 0.36) * (this.base ? 0.3 : 1);
        this.#carry(-0.24, 0.4, clamp(w.pitch, -0.95, 0.12));
        this.center.lerp(this.own(this.goal, b), k);
        if (this.held) this.#cup(this.held, 0); else this.#round(BALL + 0.05 * smooth(t, 0.4, 0.6));
        if (this.held && t > 0.38 && (!this.snow || this.snow.ready(this.goal.x, this.goal.z, 0.3))) {
          const p = this.held, g = this.goal;
          if (this.top) {
            if (this.roll.settle(p, g)) { if (!p.fixed) p.pos.copy(g), this.lie(p); (this.held = null), (this.top = null), (this.t = 0.4), this.events.push({ type: 'hand', what: 'set', force: 0.6, at: g.clone() }), this.#fall(p, 8, 0.006); }
            break;
          }
          this.snow?.do('add', g.x, g.y + p.r * 0.45, g.z, p.r * 1.02, { seed: (R() * 999) | 0, lumpy: 0.6, join: 0.35 });
          this.events.push({ type: 'hand', what: 'set', force: 0.4, at: g.clone() });
          this.held = null;
          this.drop(p);
          this.t = 0.4;
        }
        if (!this.held && t > 0.6) (this.top = null), this.go('free');
        else if (t > 2.5 && !this.held?.fixed) (this.top = this.base = null), this.go('free');
        break;
      }
    }
    // Hands that let go swing back into his walk.
    this.low.to(low, 8, dt);
    this.knees.to(knees, 8, dt);
    this.tall.to(knees ? this.how.tall : 0, 5, dt);
    this.lean.to(knees ? this.how.lean : 0.5, 6, dt);
    this.arms.to(arms, 11, dt);
    this.bow.to(bow, 7, dt);
    this.one.to(one, 22, dt);
    const quick = 1 - Math.exp(-dt * (this.mode === 'swing' ? 60 : this.mode === 'kneel' ? 30 : 20)), fresh = this.arms.v < 0.03;
    for (const h of this.palms) {
      if (fresh && arms) (h.p.set(0.12, 0.95 - 0.55 * this.low.v, h === this.palms[1] ? 0.3 : -0.3)), h.way.set(0.5, -0.85, 0);
      h.p.lerp(h.goal.p, quick);
      h.out.lerp(h.goal.out, quick).normalize();
      h.way.lerp(h.goal.way, quick).normalize();
      h.curl += (h.goal.curl - h.curl) * quick;
    }
    this.#stand(dt);
    i.mainHit = i.otherHit = i.kneelHit = i.ballHit = i.trimHit = false;
    i.x = i.y = 0;
    w.hands = this;
  }
  power(t) { return clamp((t - 0.08) / 0.85, 0, 1) ** 0.8; }
  facing(out) { return out.setFromAxisAngle(UP, -this.walker.yaw); }
  lookAt(p, dt, rate) {
    const w = this.walker, e = this.eye(a);
    if (this.moved) return;
    const goal = clamp(Math.atan2(p.y - e.y, Math.max(Math.hypot(p.x - e.x, p.z - e.z), 0.05)), -1.3, 0.6);
    w.pitch += (goal - w.pitch) * (1 - Math.exp(-rate * dt));
  }
  /** Before his chest, where he can see it: low in the picture when he looks ahead, in the middle when he looks at it. */
  #carry(down, far, pitch) {
    const w = this.walker, [f, u] = this.stoop(), big = Math.max((this.held?.r ?? 0) - 0.055, 0);
    far += big * 0.8; down -= big * 0.9; // a big one he holds before his belly
    this.center.set(f * (1 - this.low.v) + far * Math.cos(pitch), w.eye.y - w.pos.y + u + far * Math.sin(pitch) + down, 0.02);
    if (this.held) this.#cup(this.held, 0);
  }
  /** Both hands round it, from the sides and a little from below. room: metres between glove and snow. */
  #cup(p, room) {
    const turn = c4.copy(p === this.held ? this.facing(q).multiply(p.local) : p.q).conjugate();
    for (const h of [0, 1]) {
      const s = h * 2 - 1, g = this.palms[h].goal;
      g.out.set(0.16, 0.42, -s).normalize();
      // where the glove meets it, whatever its shape
      const o = this.turnOut(g.out, a).applyQuaternion(turn).negate(), far = Math.max(0.2, p.r * 1.6), l = p.lump.awake().ray(o.x * far, o.y * far, o.z * far, -o.x, -o.y, -o.z, far), r = l > 0 ? far - l : p.r;
      g.p.copy(this.center).addScaledVector(g.out, -(r + room - 0.004));
      g.way.set(0.93, 0.05, -s * 0.3).normalize();
      g.curl = 0.62;
    }
  }
  /** Both hands round a place, when there is no ball between them yet. */
  #round(r) {
    for (const h of [0, 1]) {
      const s = h * 2 - 1, g = this.palms[h].goal;
      g.out.set(0.1, 0.25, -s).normalize();
      g.p.copy(this.center).addScaledVector(g.out, -r);
      g.way.set(0.7, -0.6, -s * 0.25).normalize();
      g.curl = 0.6;
    }
  }
  /** Loose bits come off a piece he handles. */
  #fall(p, many, size, at = null) {
    for (let k = 0; k < many; k++) {
      a.set(R() - 0.5, -0.2 - 0.5 * R(), R() - 0.5).normalize().multiplyScalar(p.r);
      const o = at ?? p.pos;
      this.crumbs.drop(o.x + (at ? a.x * 0.3 : a.x), o.y + (at ? a.y * 0.2 : a.y), o.z + (at ? a.z * 0.3 : a.z), 0.0022 + size * R() ** 2, (R() - 0.5) * 0.25, -0.1 * R(), (R() - 0.5) * 0.25);
    }
  }
  #pack(dt, p = this.held) {
    this.squeeze = (this.squeeze ?? 0) + dt;
    if (this.squeeze < 1 / 30) return;
    this.squeeze = 0;
    p.lump.awake().pack(0.09);
    this.beat = ((this.beat ?? 0) + 1) % 16;
    if (this.beat === 1) this.events.push({ type: 'hand', what: 'squeeze', force: 0.5 + 0.3 * R(), at: p.pos.clone() }), this.#fall(p, 2, 0.004), this.weigh(p);
    this.skin(p.mesh, p.lump);
  }
  /** Out of the snow into both hands. */
  #ball(at) {
    this.snow?.do('take', at.x, at.y - BALL * 0.3, at.z, BALL * 1.05, { seed: (R() * 999) | 0, flat: 0.8 });
    this.held = this.piece(new Lump().add(0, 0, 0, BALL, (R() * 999) | 0, 0.8, 0.94));
    this.held.local.identity();
    this.held.pos.copy(at);
    this.spot.copy(at);
    this.spray(at, 9);
    this.events.push({ type: 'hand', what: 'scoop', force: 0.7, at: at.clone() });
    this.go('lift');
  }

  // ---- a ball that is rolled (rolling.js)
  /** He puts it down before him, or bends down to one that lies there, and pushes it on. */
  #set(p) {
    this.from = p === this.held ? p.pos.clone() : null;
    if (this.held) { this.held = null; this.pieces.push(p); }
    this.roll.begin(p);
    this.moved = false;
    this.go('set');
  }
  /** Too big for one arm: both hands push it away from the chest. */
  #heave() {
    const p = this.held, w = this.walker;
    p.v = this.gaze(V(), clamp(w.pitch + 0.25, -0.6, 0.9)).multiplyScalar(3.4 * Math.min(0.14 / p.r, 1)).add(w.vel);
    p.spin = V(-Math.cos(w.yaw), 0, -Math.sin(w.yaw)).multiplyScalar(2);
    this.held = null;
    this.pieces.push(p);
    this.#fall(p, 6, 0.006);
    this.events.push({ type: 'throw', force: 0.2, at: p.pos.clone() });
  }

  // ---- on his knees
  #kneel() {
    if (!this.snow) return;
    const w = this.walker, s = this.aim();
    this.look.yaw = w.yaw;
    this.look.pitch = Math.min(w.pitch, -1);
    this.snow.know(s.at.x, s.at.z);
    this.cur = { p: s.at.clone(), n: V(0, 1, 0) };
    this.settled = false;
    this.how = { low: 1, knees: 1, tall: 0, lean: 0.5 };
    this.beat = 0;
    this.tool = null;
    this.moved = true;
    this.go('kneel');
    this.events.push({ type: 'hand', what: 'kneel', force: 0.6, at: this.walker.pos.clone() });
  }
  /** What hangs on nothing breaks apart and falls; where it lands it lies as a heap. */
  tidy() {
    const S = this.snow;
    this.dirty = false;
    this.sift = 0;
    for (const f of S.do('loose')) {
      const low = S.top(f.x, f.z) ?? f.y, h = Math.max(f.y - low, 0), t = Math.sqrt((2 * h) / 9.81), many = Math.min(3 + ((f.r * 420) | 0), 60);
      for (let k = 0; k < many; k++) {
        a.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize().multiplyScalar(f.r * Math.cbrt(R()));
        this.crumbs.drop(f.x + a.x, f.y + a.y, f.z + a.z, 0.0016 + Math.min(f.r * 0.3, 0.02) * R() ** 2, a.x * 2, -0.1 * R(), a.z * 2);
      }
      if (f.r > 0.018) (this.falls ??= []).push({ x: f.x, z: f.z, r: f.r, t });
    }
  }
  /** Fallen snow arrives. */
  #arrive(dt) {
    if (!this.falls?.length) return;
    this.falls = this.falls.filter(f => {
      if ((f.t -= dt) > 0) return true;
      const S = this.snow, y = S.top(f.x, f.z);
      if (y !== null) S.do('add', f.x, y + f.r * 0.25, f.z, f.r, { seed: (R() * 999) | 0, lumpy: 1.6, flat: 0.6 });
      return false;
    });
  }
  /** Crumbs that jump away where hands break the snow. */
  spray(p, many, power = 1) {
    for (let k = 0; k < many; k++) this.crumbs.drop(p.x + (R() - 0.5) * 0.12, p.y + 0.03 + 0.04 * R(), p.z + (R() - 0.5) * 0.12, 0.0014 + 0.0056 * R() ** 3, (R() - 0.5) * 0.8 * power, (0.3 + R() * 0.8) * power, (R() - 0.5) * 0.8 * power);
  }
  /** A place beside the heap where a hand finds snow: still flat ground, not dug out yet. */
  #source(side) {
    const S = this.snow, C = this.cur.p, o = this.own(C, V());
    let best = null, most = -1e9;
    for (let k = 0; k < 16; k++) {
      const p = this.world(a.set(clamp(o.x + (R() - 0.62) * 0.6, 0.3, 0.95), 0, clamp(o.z + side * (0.14 + 0.46 * R()), -0.62, 0.62)), V()), far = Math.hypot(p.x - C.x, p.z - C.z);
      p.y = S.top(p.x, p.z);
      const h = p.y - S.floor.height(p.x, p.z), good = -Math.abs(far - 0.36) * 0.35 - Math.max(-h, 0) * 2.2 - Math.max(h - 0.02, 0) * 14 - (far < 0.2 ? 1 : 0);
      if (good > most) (most = good), (best = p);
    }
    return best;
  }
  /** A glove on the snow at p, which looks towards n. over: how far above it. */
  #glove(h, p, n, over, { curl = 0.12, way = null, turn = 0 } = {}) {
    const g = this.palms[h].goal, s = h * 2 - 1, k = this.#inward(n, d);
    g.out.copy(k).negate();
    this.own(p, g.p).addScaledVector(k, over);
    way ? g.way.copy(way) : g.way.set(1, 0, -s * 0.42);
    g.way.addScaledVector(k, -g.way.dot(k)).addScaledVector(k, turn).normalize();
    g.curl = curl;
  }
  #inward(n, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw), { x, y, z } = n; return out.set(s * x - k * z, y, k * x + s * z); }
  #play(dt) {
    const w = this.walker, i = this.input, S = this.snow, C = S.clay, L = this.look, cur = this.cur, t = this.t;
    if ((i.kneelHit && t > 0.3) || (i.walk > 0.3 && L.pitch > -0.16)) { this.#stop(); this.go('free'); return; }
    // The mouse moves his hands; the view goes after them softly.
    L.yaw += i.x;
    L.pitch = clamp(L.pitch - i.y, -1.42, 0.7);
    if (i.trimHit && this.trim && t > 0.3) this.#next();
    const tool = this.trim?.kind ? null : i.main ? (i.dig ? 'dig' : 'more') : i.other ? 'pull' : i.pack ? 'pat' : null, off = L.yaw - w.yaw, k = 1 - Math.exp(-(tool === 'pull' ? 1.6 : 4) * dt);
    w.yaw += off * k + clamp(off * (1 - k), -99, -0.42) + 0.42 + clamp(off * (1 - k), 0.42, 99) - 0.42;
    const tip = L.pitch - 0.02 - w.pitch;
    w.pitch = clamp(w.pitch + tip * k + Math.min(tip * (1 - k) + 0.34, 0) + Math.max(tip * (1 - k) - 0.34, 0), -1.35, 0.7);
    // On his knees round the work, nearer and further.
    if (tool !== 'pull' && (i.side || i.walk)) {
      const x = w.pos.x - cur.p.x, z = w.pos.z - cur.p.z, far = Math.hypot(x, z), turn = (-i.side * 0.75 * dt) / Math.max(far, 0.45), to = clamp(far - i.walk * 0.6 * dt, Math.min(far, 0.5), Math.max(far, 1.2)), s = Math.sin(turn), o = Math.cos(turn);
      w.pos.x = cur.p.x + ((x * o - z * s) * to) / (far || 1);
      w.pos.z = cur.p.z + ((x * s + z * o) * to) / (far || 1);
      w.pos.y = this.ground.height(w.pos.x, w.pos.z);
      w.yaw += turn;
      L.yaw += turn;
      this.shuffle = (this.shuffle ?? 0) + dt;
      if (this.shuffle > 0.55) (this.shuffle = -0.6 * R()), S.know(cur.p.x, cur.p.z), this.events.push({ type: 'hand', what: 'shuffle', force: 0.3, at: w.pos.clone() });
    }
    // Where the hands are now.
    if (tool !== 'pull' || this.tool !== 'pull') {
      const s = this.aim(L.pitch, L.yaw);
      cur.p.lerp(s.at, 1 - Math.exp(-40 * dt));
      // Out of reach: while he works, his eyes come back to where his hands are.
      if (!s.true && tool) {
        const e = this.eye(a), far = Math.hypot(cur.p.x - e.x, cur.p.z - e.z), k = 1 - Math.exp(-7 * dt), y = Math.atan2(cur.p.x - e.x, -(cur.p.z - e.z)) - L.yaw;
        L.pitch += (Math.atan2(cur.p.y - e.y, Math.max(far, 0.05)) - L.pitch) * k;
        L.yaw += Math.atan2(Math.sin(y), Math.cos(y)) * k;
      }
    }
    if (!S.ready(cur.p.x, cur.p.z, 0.75) || (t > 0.6 && !this.settled)) (this.settled = t > 0.6), S.know(cur.p.x, cur.p.z); // once more when his knees have pressed the snow
    const can = S.ready(cur.p.x, cur.p.z, 0.4) && t > 0.18;
    a.set(...C.normal(cur.p.x, cur.p.y, cur.p.z, [0, 0, 0], 0.02));
    cur.n.lerp(a, 1 - Math.exp(-18 * dt)).normalize();
    // How he holds himself: down over flat snow, upright before a tall heap, on his feet for a snowman's head.
    const up = cur.p.y - w.pos.y, own = this.own(cur.p, V()), H = this.how, feet = H.knees ? 1.15 : 0.95;
    H.knees = up < feet ? 1 : 0;
    H.low = up < feet ? 1 : clamp(1.35 - up, 0, 0.5);
    H.tall = smooth(up, 0.35, 0.85);
    H.lean = smooth(own.x, 0.45, 0.85);
    if (i.ballHit && can) { this.#stop(); return this.#ball(cur.p.clone()); }
    if (tool !== this.tool) { this.#stop(); this.tool = tool; this.beat = 0; this.hold = null; }
    const z = this.size, before = S.did;
    if (tool === 'more') this.#more(dt, can);
    else if (tool === 'pull' && can) this.#pull(dt);
    else if (tool === 'pat' && can) {
      const was = this.beat;
      this.beat += dt * 4.4;
      this.rubbed = (this.rubbed ?? 0) + dt;
      if (this.rubbed > 1 / 30) (this.rubbed = 0), S.do('pat', cur.p.x, cur.p.y, cur.p.z, 0.14 * z, 0.4, 0.0008), this.crumbs.stir(cur.p.x, cur.p.y, cur.p.z, 0.11 * z, true);
      if (Math.floor(was) !== Math.floor(this.beat)) this.events.push({ type: 'hand', what: 'pat', force: 0.25 + 0.6 * R(), at: cur.p.clone() });
      for (const h of [0, 1]) {
        const k = Math.abs(Math.sin((this.beat + h) * Math.PI * 0.5)) ** 0.7, p = this.#beside(h, 0.05 + 0.03 * z);
        this.#glove(h, p.at, p.n, 0.05 * k, { curl: 0.05, turn: 0.1 });
      }
    } else if (tool === 'dig' && can) {
      const was = this.beat, r = 0.062 * z;
      this.beat += dt * 4.6;
      if (this.tool === 'dig' && (Math.floor(was) !== Math.floor(this.beat) || was === 0)) {
        S.do('take', cur.p.x + cur.n.x * r * 0.3, cur.p.y + cur.n.y * r * 0.3, cur.p.z + cur.n.z * r * 0.3, r, { seed: (R() * 999) | 0, torn: z < 0.7 ? 0.5 : 1 });
        this.spray(cur.p, z < 0.7 ? 3 : 6, z < 0.7 ? 0.4 : 0.9);
        this.dirty = true;
        this.events.push({ type: 'hand', what: 'dig', force: 0.25 + 0.5 * R() * z, at: cur.p.clone() });
      }
      for (const h of [0, 1]) {
        const k = (((this.beat + h) % 2) + 2) % 2, pull = k < 1 ? k : 2 - k, p = this.#beside(h, 0.03 + 0.03 * z);
        this.world(this.own(p.at, a).add(b.set(0.06 - 0.13 * pull, 0, 0)), p.at);
        this.#glove(h, p.at, p.n, k < 1 ? -0.004 : 0.05 * Math.sin((k - 1) * Math.PI), { curl: 0.5, turn: -0.75 });
      }
    } else if (this.trim?.kind) this.#dress(dt, can);
    else this.#rest1(z);
    for (const [h, l] of this.loads.entries()) if (tool !== 'more') l.r = 0;
    // What his hands cut off falls at once; only while he pulls it waits until he lets go.
    if (tool === 'more' || tool === 'pat') this.dirty = true;
    this.sift = (this.sift ?? 0) + dt;
    if (this.dirty && tool !== 'pull' && this.sift > (S.did === before ? 0.18 : 0.4)) this.tidy(); // in a picture where the hands themselves have nothing to do
  }
  /** Beside the place of work, where the left or the right hand comes down on the snow. */
  #beside(h, wide) {
    const s = h * 2 - 1, C = this.snow.clay, cur = this.cur, w = this.walker, side = a.set(Math.cos(w.yaw), 0, Math.sin(w.yaw));
    side.addScaledVector(cur.n, -side.dot(cur.n)).normalize();
    const p = cur.p.clone().addScaledVector(side, s * wide).addScaledVector(cur.n, 0.06), k = C.ray(p.x, p.y, p.z, -cur.n.x, -cur.n.y, -cur.n.z, 0.2);
    if (k > 0) p.addScaledVector(cur.n, -k); else p.addScaledVector(cur.n, -0.06);
    return { at: p, n: V(...C.normal(p.x, p.y, p.z, [0, 0, 0], 0.03)) };
  }
  /** Nothing pressed: both hands lie on the snow, ready. */
  #rest1(z) {
    for (const h of [0, 1]) { const p = this.#beside(h, 0.07 + 0.03 * z); this.#glove(h, p.at, p.n, 0.014 + 0.004 * Math.sin(this.t * 2 + h), { curl: 0.16, turn: 0.05 }); }
  }
  /** More snow: the hands take turns. One reaches out to the side and scoops, while the other lays its handful on the heap and presses it down. */
  #more(dt, can) {
    const S = this.snow, C = S.clay, cur = this.cur, z = this.size, high = clamp((cur.p.y - S.floor.height(cur.p.x, cur.p.z)) / 0.5, 0, 1), r = (0.076 + 0.042 * high) * z, was = this.beat;
    if (can) this.beat += dt * 2.2;
    for (const h of [0, 1]) {
      const l = this.loads[h], o = h ? 0.12 : 0.62, k0 = was + o, k1 = this.beat + o, k = k1 % 1, over = v => can && Math.floor(k0 - v) !== Math.floor(k1 - v), s = h * 2 - 1;
      if (!l.from || over(0)) l.from = this.#source(s);
      // raked towards the heap: a furrow that runs out, not a bowl. Bit by bit, as the hand goes, so no picture has all the work.
      const p = l.from, q1 = r * 1.02, to0 = a.subVectors(cur.p, p).setY(0).normalize();
      for (let m = 0; m < 3; m++) if (over(0.2 + 0.035 * m)) {
        const x = p.x + to0.x * m * q1 * 0.75 + (R() - 0.5) * 0.02, zz = p.z + to0.z * m * q1 * 0.75 + (R() - 0.5) * 0.02;
        S.do('take', x, S.top(x, zz) + q1 * (0.12 + 0.13 * m), zz, q1 * (0.95 - 0.12 * m), { seed: (R() * 999) | 0, flat: 0.5, torn: 1.5 });
      }
      if (over(0.24)) {
        this.crumbs.stir(p.x, p.y, p.z, r * 2.5, false);
        this.spray(p, 4, 0.7);
        l.r = r * 0.66;
        this.events.push({ type: 'hand', what: 'scoop', force: 0.15 + 0.6 * R() * z, at: p.clone() });
      }
      if (over(0.32)) { const x = p.x + to0.x * q1 * 0.7, zz = p.z + to0.z * q1 * 0.7; S.do('rub', x, S.top(x, zz), zz, q1 * 1.7, 0.6); } // the glove slides over it: soft edges, no pits
      if (over(0.66) && l.r) {
        const e = r * 0.3, to = this.#heap(r);
        S.do('add', to.x + cur.n.x * e, to.y + cur.n.y * e, to.z + cur.n.z * e, r, { seed: (R() * 999) | 0, lumpy: 1.7, flat: 0.75, join: 0.9 });
        l.to = to.clone().addScaledVector(cur.n, r * 0.6);
        l.r = 0;
        this.spray(cur.p, 3, 0.45);
        this.events.push({ type: 'hand', what: 'lay', force: 0.2 + 0.5 * R(), at: cur.p.clone() });
      }
      if (over(0.8) && l.to) S.do('pat', l.to.x, l.to.y, l.to.z, r * 1.7, 0.5, 0.001);
      const at = this.#beside(h, 0.025);
      if (k < 0.24) {
        const u = smooth(k, 0, 0.2);
        a.lerpVectors(at.at, l.from, u);
        a.y += 0.09 * Math.sin(u * Math.PI);
        this.#glove(h, a.clone(), UP, 0.0, { curl: 0.35, way: b.set(0.75, -0.2, s * 0.35).clone(), turn: -0.55 });
      } else if (k < 0.66) {
        const u = smooth(k, 0.26, 0.62);
        a.lerpVectors(l.from, at.at, u);
        a.y += 0.02 + 0.07 * Math.sin(u * Math.PI) + 0.05 * u;
        const g = this.palms[h].goal;
        this.own(a, g.p);
        g.out.set(0.15, lerp(0.8, 0.2, smooth(u, 0.75, 1)), -s * 0.55).normalize(); // the palm carries it
        g.way.set(0.85, 0.1, -s * 0.45).addScaledVector(g.out, -g.way.dot(g.out)).normalize();
        g.curl = 0.55;
      } else this.#glove(h, at.at, at.n, k < 0.72 ? 0.03 : 0.004 + 0.07 * smooth(k, 0.86, 1), { curl: 0.12 });
    }
  }
  /** Where a handful comes to lie. Loose snow runs down until it lies as steep as snow can: the top only grows with the sides. Against a wall it is stuck on where he looks. */
  #heap(r) {
    // whole hands pile it loosely, a small handful is pressed on and stands steeper; a pole it never becomes
    const { p, n: up } = this.cur, S = this.snow, steep = lerp(2.3, 0.9, smooth(this.size, 0.5, 0.9)), wide = r * 1.1 + Math.min((p.y - S.floor.height(p.x, p.z)) / (steep + 0.25), 0.5);
    let best = p, most = 0.012;
    if (up.y > 0.45) for (let k = 0; k < 16; k++) {
      const o = R() * 6.283, l = wide * Math.sqrt(R()), x = p.x + Math.cos(o) * l, z = p.z + Math.sin(o) * l, y = S.top(x, z), low = p.y - steep * l - y;
      if (low > most) (most = low), (best = V(x, y, z));
    }
    return best;
  }
  /** Grab it and pull: what is between the hands goes along, up, out, together, wherever the mouse goes, and stays there. */
  #pull(dt) {
    const S = this.snow, C = S.clay, w = this.walker, L = this.look, cur = this.cur, e = this.eye(V()), g = V(Math.sin(L.yaw) * Math.cos(L.pitch), Math.sin(L.pitch), -Math.cos(L.yaw) * Math.cos(L.pitch)), r = 0.088 * this.size;
    if (!this.hold) {
      this.hold = { far: cur.p.distanceTo(e) + 0.012, went: 0, off: cur.p.clone().addScaledVector(cur.n, -0.02).sub(e.clone().addScaledVector(g, cur.p.distanceTo(e) + 0.012)) };
      this.hold.p = cur.p.clone().addScaledVector(cur.n, -0.02);
      this.events.push({ type: 'hand', what: 'grip', force: 0.6, at: cur.p.clone() });
    }
    const H = this.hold;
    H.far = clamp(H.far + this.input.walk * 0.4 * dt, 0.3, 1.35);
    const to = e.addScaledVector(g, H.far).add(H.off), own = this.own(to, V());
    own.set(clamp(own.x, 0.26, 0.98), clamp(own.y, -0.4, 2.1), clamp(own.z, -0.6, 0.6));
    this.world(own, to);
    const go = to.sub(H.p), l = go.length(), most = 1.1 * dt;
    if (l > most) go.multiplyScalar(most / l);
    const long = go.length();
    if (long > 0.0006) {
      S.do('drag', H.p.x, H.p.y, H.p.z, go.x, go.y, go.z, r);
      this.trim?.drag(H.p, go, r);
      H.p.add(go);
      this.dirty = true;
      const was = H.went;
      H.went += long;
      if (Math.floor(was / 0.035) !== Math.floor(H.went / 0.035)) {
        this.spray(H.p, 2, 0.25);
        if (R() < 0.35) this.events.push({ type: 'hand', what: 'crumble', force: 0.2 + 0.4 * R(), at: H.p.clone() });
      }
    }
    cur.p.copy(H.p);
    // both hands hold it from the sides
    for (const h of [0, 1]) {
      const s = h * 2 - 1, G = this.palms[h].goal, side = a.set(Math.cos(w.yaw) * s, 0, Math.sin(w.yaw) * s), t = C.ray(H.p.x + side.x * 0.16, H.p.y, H.p.z + side.z * 0.16, -side.x, 0, -side.z, 0.16), o = clamp(t > 0 ? 0.16 - t : 0.05, 0.03, 0.11);
      this.own(H.p, G.p);
      G.p.z += s * (o + 0.004);
      G.out.set(0.12, 0.05, -s).normalize();
      G.way.set(0.86, -0.42, -s * 0.12).normalize();
      G.curl = 0.42;
    }
  }
  /** Another thing out of his pocket. */
  #next() {
    this.trim.next();
    this.fresh = this.push = 0;
  }
  /** A stone, a twig or a carrot in his right hand, held just off the snow where he looks. Left presses it in, right takes out the one he looks at. */
  #dress(dt, can) {
    const T = this.trim, i = this.input, cur = this.cur, K = KINDS[T.kind];
    if (i.otherHit) {
      const e = this.eye(V()), g = this.gaze(V(), this.look.pitch), old = T.pick(e, g);
      if (old) T.take(old), this.events.push({ type: 'hand', what: 'poke', force: 0.3, at: cur.p.clone() }), this.crumbs.drop(old.x, old.y, old.z, 0.003, 0, 0.1, 0);
      else return void ((T.kind = null), (this.thing = null));
    }
    this.fresh += dt;
    if (this.push > 0 || (i.mainHit && can && this.fresh > 0.3)) this.push += dt / 0.24;
    const way = a.set(...T.way(T.kind, cur.n, T.turn)).clone(), out = smooth(this.fresh, 0.02, 0.34), at = cur.p.clone().addScaledVector(way, lerp(0.05, 0, smooth(this.push, 0.1, 0.8)));
    at.lerpVectors(this.world(a.set(0.2, 0.55, 0.34), V()), at, out);
    if (!this.thing || this.thing.kind !== T.kind) this.thing = { kind: T.kind, size: 1, was: null };
    Object.assign(this.thing, { x: at.x, y: at.y, z: at.z, d: way.toArray(), turn: T.kind === 'stone' ? 0.7 : 0.4, open: 1 });
    if (this.push >= 1) {
      T.put(T.kind, cur.p, way.toArray(), this.thing.turn).open = 1;
      this.events.push({ type: 'hand', what: 'poke', force: 0.6, at: cur.p.clone() });
      if (T.kind !== 'stone') for (let k = 0; k < 3; k++) this.crumbs.drop(at.x + way.x * 0.03 + (R() - 0.5) * 0.02, at.y, at.z + way.z * 0.03 + (R() - 0.5) * 0.02, 0.0012 + 0.0016 * R(), way.x * 0.2, 0.1, way.z * 0.2); // clear of the snow, so that they fall down before it
      this.push = this.fresh = 0;
      this.thing = null;
    }
    // Finger tips and thumb hold it a little way up, the arm comes from his right shoulder.
    const G = this.palms[1].goal, up = Math.min(K.out * 0.55, 0.13) + 0.004, tip = at.clone().addScaledVector(way, up), own = this.own(tip, V());
    G.way.subVectors(own, b.set(-0.1, own.y + 0.16, 0.42)).normalize();
    G.out.set(0.1, -0.35, -1);
    G.out.addScaledVector(G.way, -G.out.dot(G.way)).normalize();
    G.p.copy(own).addScaledVector(G.way, -0.062).addScaledVector(G.out, -0.02);
    G.curl = 0.62;
    // The left one leans on low snow; before something tall it hangs, and hides nothing.
    if (this.how.tall < 0.5) { const rest = this.#beside(0, 0.13); this.#glove(0, rest.at, rest.n, 0.014, { curl: 0.16, turn: 0.05 }); }
    else { const g = this.palms[0].goal; g.p.set(0.16, this.how.knees ? 0.5 : 0.78, -0.33); g.way.set(0.45, -0.88, 0.1).normalize(); g.out.set(0.1, 0.05, 1).addScaledVector(g.way, -0.1).normalize(); g.curl = 0.4; }
  }
  /** The button is let go: what no longer hangs on anything comes down. */
  #stop() {
    if (this.dirty) this.tidy();
    this.hold = null;
    this.tool = null;
    if (this.mode !== 'kneel') this.thing = null;
    for (const l of this.loads ?? []) (l.r = 0), (l.from = null);
  }
  // ---- whoever comes along
  /** How high somebody has heaped the snow here. */
  heaped(x, z) { return this.snow?.clay.own(x, z) ? this.snow.top(x, z) - this.snow.floor.height(x, z) : 0; }
  /** On foot: a low heap is trodden down, round a tall one he walks. */
  walkInto(w) {
    if (!this.snow || this.mode === 'kneel' || this.mode === 'set') return;
    const { x, z } = w.pos, T = (this.trod ??= { x, z, side: 1 });
    if (Math.hypot(x - T.x, z - T.z) > 0.16) {
      T.x = x; T.z = z; T.side *= -1;
      const X = x + Math.cos(w.yaw) * 0.09 * T.side, Z = z + Math.sin(w.yaw) * 0.09 * T.side, h = this.heaped(X, Z);
      if (h > 0.025 && h < 0.4) {
        const y = this.snow.top(X, Z);
        this.snow.do('drag', X, y - 0.03, Z, 0, -h * 0.75, 0, 0.19);
        this.tidy();
        this.crumbs.stir(X, y, Z, 0.2, false);
        this.spray(a.set(X, y, Z), 6, 0.6);
        this.events.push({ type: 'hand', what: 'set', force: 0.5, at: V(X, y, Z) });
      }
    }
    let px = 0, pz = 0;
    for (let k = 0; k < 8; k++) {
      const x = Math.cos(k * 0.7854), z = Math.sin(k * 0.7854), h = this.heaped(w.pos.x + x * 0.27, w.pos.z + z * 0.27);
      if (h > 0.36) (px -= x), (pz -= z);
    }
    const l = Math.hypot(px, pz);
    if (l > 0.01) (w.pos.x += (px / l) * 0.03), (w.pos.z += (pz / l) * 0.03), (w.pos.y = this.ground.height(w.pos.x, w.pos.z));
  }
  /** On the board: he goes right through, and it flies. The nose gets there first. */
  rideInto(p, vel) {
    const v = vel.length(), ux = vel.x / (v || 1), uz = vel.z / (v || 1), px = p.x + ux * 0.5, pz = p.z + uz * 0.5, was = (this.rode ??= V(px, p.y, pz)), l = Math.hypot(px - was.x, pz - was.z);
    if (!this.snow?.clay.blocks.size || l > 3) return void was.set(px, p.y, pz);
    for (let k = Math.max(Math.ceil(l / 0.2), 1) - 1; k >= 0; k--) {
      const x = px - ux * 0.2 * k, z = pz - uz * 0.2 * k, h = this.heaped(x, z);
      if (h < 0.05) continue;
      const S = this.snow, y = S.floor.height(x, z), tall = smooth(h, 0.1, 0.5), r = lerp(0.3, 0.55, tall), X = x + ux * r * 0.6, Z = z + uz * r * 0.6;
      let high = h;
      for (const o of [0.2, 0.4]) high = Math.max(high, this.heaped(x + ux * o, z + uz * o));
      S.blow(X, Z, r, { seed: (R() * 999) | 0, leave: Math.min(0.35 * high, 0.05) });
      this.trim?.burst(X, y + high * 0.5, Z, r + 0.15, vel.x, 0, vel.z);
      this.struck = 7;
      this.torn = tileOf(Math.floor(X / S.clay.cell / 16), Math.floor(Z / S.clay.cell / 16));
      for (let m = 0; m < 30 + 70 * tall; m++) {
        const f = R(), o = Math.sqrt(R()) * r * 0.7, w = R() * 6.283, out = 0.25 + 0.75 * R();
        this.crumbs.drop(X + Math.cos(w) * o, y + f * high, Z + Math.sin(w) * o, 0.003 + (0.022 + 0.026 * tall) * R() ** 3, vel.x * 0.75 * out + Math.cos(w) * (0.6 + v * 0.07) * R(), 0.5 + R() * (0.8 + v * 0.15) * (0.6 + f), vel.z * 0.75 * out + Math.sin(w) * (0.6 + v * 0.07) * R());
      }
      // what was heaped up lies about in lumps, further along his way
      if (high > 0.25) for (let m = 0; m < 7; m++) (this.falls ??= []).push({ x: X + ux * (0.2 + v * 0.13 * R()) + (R() - 0.5) * 1.1, z: Z + uz * (0.2 + v * 0.13 * R()) + (R() - 0.5) * 1.1, r: 0.03 + 0.07 * R() ** 2, t: 0.35 + 0.06 * m });
      for (const f of tall > 0.5 ? [0.2, 0.55, 0.9] : [0.5]) this.hit?.(V(X, y + high * f, Z), V(0, 1, 0), Math.min(v + 3, 14), Math.min(0.06 + high * 0.3, 0.16));
      this.events.push({ type: 'splat', force: clamp(v / 12, 0.3, 1), at: V(X, y + high * 0.5, Z) });
      return void was.set(x, p.y, z); // the rest with the next picture
    }
    was.set(px, p.y, pz);
    // he is through: what now hangs in the air comes down. It is searched for a little with every picture.
    if (this.struck && --this.struck < 1) this.snow.clay.prepare(this.torn, 1.2) ? this.tidy() : (this.struck = 1);
  }
  // ---- throwing
  /** k 1: far back, 0: over the shoulder, -1: stretched out ahead. */
  #arm(k) {
    const w = this.walker, y = w.eye.y - w.pos.y, back = Math.max(k, 0), out = Math.max(-k, 0), h = this.palms[1].goal, l = this.palms[0].goal, tilt = clamp(w.pitch, -0.6, 0.7);
    h.p.set(lerp(0.22, -0.1, back) + 0.36 * out * Math.cos(tilt), y + lerp(0.02, -0.03, back) - 0.06 * out + 0.3 * out * Math.sin(tilt), lerp(0.3, 0.42, back) - 0.2 * out);
    h.out.set(0.85, 0.25 - 0.6 * out, -0.35).normalize();
    h.way.set(-0.2 * back + 0.95 * out + 0.1, 0.95 - 0.55 * out, -0.1).normalize();
    h.curl = 0.75 - 0.8 * out;
    // the other arm points where it goes
    l.p.set(0.3 - 0.2 * out, y - 0.42 - 0.2 * out, -0.24);
    l.out.set(0, -0.3, 1).normalize();
    l.way.set(0.9, 0.2 - 0.6 * out, 0.1).normalize();
    l.curl = 0.4;
  }
  #throw() {
    const p = this.held, w = this.walker, e = this.eye(V()), to = this.gaze(V(), clamp(w.pitch + 0.05, -1.5, 1.5)).multiplyScalar(14).add(e), v = 5.5 + 13 * this.force;
    p.v = to.sub(p.pos).normalize().multiplyScalar(v).add(w.vel);
    p.spin = V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(14);
    this.held = null;
    this.pieces.push(p);
    this.#fall(p, 6, 0.005);
    this.events.push({ type: 'throw', force: this.force, at: p.pos.clone() });
  }
  // ---- the board
  /** With his hands in the snow he has none left for the board: it stands beside him until he goes on. */
  #stand(dt) {
    const w = this.walker;
    if (!this.board && (this.busy || this.held || this.roll.ball)) {
      const k = this.world(a.set(-0.08, 0, 0.62), V());
      k.y = this.ground.height(k.x, k.z) + 0.52;
      z3.set(0, -1, 0).addScaledVector(this.turnOut(b.set(1, 0, 0), b), 0.09).normalize(); // the tail is down, it leans a little
      y3.copy(this.turnOut(b.set(-0.35, 0, -1), b)).addScaledVector(z3, -b.dot(z3)).normalize();
      x3.crossVectors(y3, z3);
      this.board = { p: k, q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(x3, y3, z3)), on: new Glide() };
      this.mark(k.x - 0.13 * x3.x, k.z - 0.13 * x3.z, { ax: 0.26 * x3.x, az: 0.26 * x3.z, r: 0.03, depth: 0.05, crumbs: 0.3 });
    }
    const B = this.board;
    if (!B) return;
    const far = Math.hypot(B.p.x - w.pos.x, B.p.z - w.pos.z);
    // He takes it along when he walks on with empty hands; left far behind and out of sight it is simply with him again.
    if (!B.back && this.away > 0.7 && w.speed > 0.4 && far < 1.7) B.back = true;
    if (!B.back && far > 14 && this.idle && this.gaze(a).dot(b.subVectors(B.p, w.pos).normalize()) < 0.3) this.board = null;
    if (B.back && (this.busy || this.held || this.roll.ball)) B.back = false;
    B.on.to(B.back ? 0 : 1, 8, dt);
    if (B.back && B.on.v < 0.01) this.board = null;
  }

  // ---- after the body has moved
  /** The snow goes where the gloves really are, never a picture behind them. */
  settle(dt) {
    const p = this.held, w = this.walker, F = this.figure.world;
    if (this.mode === 'roll') this.roll.after(dt);
    this.figure.handy = this.mode === 'swing' ? 0 : 0.13 * clamp(this.arms.v, 0, 1);
    if (p && !p.fixed) {
      p.q.copy(this.facing(q)).multiply(p.local);
      const real = [0, 1].map(i => { const h = F[HAND + i], s = i * 2 - 1; return V(0, -PALM, 0).applyQuaternion(h.q).add(h.p).addScaledVector(V(0, 0, -s).applyQuaternion(h.q), GLOVE); });
      const want = [0, 1].map(i => this.world(this.palms[i].p, V())), mid = this.world(this.center, V());
      // both hands: as they lie beside where they were meant to be, so lies the snow
      const two = mid.clone().add(a.addVectors(real[0], real[1]).sub(want[0]).sub(want[1]).multiplyScalar(0.5));
      if (this.mode !== 'ball') two.lerp(real[0].clone().add(real[1]).multiplyScalar(0.5).addScaledVector(UP, p.r * 0.3), 0.35);
      const hold = V(0, 0, -1).applyQuaternion(F[HAND + 1].q), alone = real[1].clone().addScaledVector(hold, p.r * 0.92);
      const k = clamp(this.one.v, 0, 1), at = two.lerp(alone, k);
      p.pos.copy(at.lerp(this.spot, 1 - this.grip));
    }
    // The handful each glove brings along lies on its palm.
    for (const [i, h] of this.loads.entries()) {
      h.mesh.visible = this.mode === 'kneel' && h.r > 0;
      if (!h.mesh.visible) continue;
      const H = F[HAND + i], s = i * 2 - 1;
      h.mesh.quaternion.copy(H.q);
      h.mesh.scale.setScalar(h.r / 0.05);
      h.mesh.position.set(0, -PALM - 0.01, 0).applyQuaternion(H.q).add(H.p).addScaledVector(a.set(0, 0, -s).applyQuaternion(H.q), GLOVE + h.r * 0.45);
    }
    this.place();
  }
  place() {
    this.#beneath();
    for (const p of this.held ? [this.held, ...this.pieces] : this.pieces) {
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.copy(p.q);
      if (p.lump instanceof Roll) (p.mesh.userData.foot ??= new THREE.Vector2()).set(p === this.held || p.v ? -1e5 : p.pos.y - 0.92 * p.r, p.r);
      // his own shadow on it: chest, belly and head between it and the sun
      if (p === this.held || p.v || p.pos.distanceTo(this.walker.pos) < 3) p.mesh.userData.sun = this.#sun(p);
    }
  }
  /** The nearest large ball hides sky from the snow round it. */
  #beneath() {
    const at = this.tracks.wobble?.look.ball.value;
    if (!at) return;
    const e = this.tracks.wobble.cam?.position, p = this.roll.ball ?? this.pieces.findLast(p => p.r > 0.07 && p.pos.distanceToSquared(this.walker.pos) < 16);
    p && e ? at.set(p.pos.x - e.x, p.pos.y - e.y, p.pos.z - e.z, p.r) : at.set(0, 0, 0, 0);
  }
  #sun(p) {
    const L = this.terrain.sunDir.value, F = this.figure.world;
    let open = 1;
    for (const [bone, up, r] of [[HEAD, 0, 0.15], [CHEST, 0.38, 0.2], [CHEST, 0.2, 0.2], [BELLY, 0.05, 0.19], [BELLY, -0.18, 0.2], [BELLY, -0.42, 0.2]]) {
      const o = a.set(0, up, 0).applyQuaternion(F[bone].q).add(F[bone].p).sub(p.pos), t = o.dot(L);
      if (t < 0.03) continue;
      open = Math.min(open, smooth(Math.sqrt(Math.max(o.lengthSq() - t * t, 0)), r - 0.05, r + 0.06));
    }
    return open;
  }
  /** What flies and falls, also when he rides again. solid: (x, y, z, r, out) trunks and walls. at: where he is. */
  pass(dt, solid, at = this.walker.pos) {
    if (!this.crumbs) return;
    const floor = (x, z) => this.floor(x, z);
    this.crumbs.pass(dt, floor);
    this.#arrive(dt);
    this.solid = solid;
    if (this.trim) this.#keepUp(dt, at);
    for (const p of [...this.pieces]) {
      if (p.fixed && !this.snow.work.length && !this.snow.busy) { this.pieces.splice(this.pieces.indexOf(p), 1); this.drop(p); continue; } // now the ground shows it
      if (p.run && p !== this.roll.ball) this.roll.run(p, dt, solid);
      if (!p.v) continue;
      const steps = Math.ceil((p.v.length() * dt) / 0.05) || 1, h = dt / steps, was = p.v.length();
      for (let s = 0; s < steps && p.v; s++) {
        p.v.y -= 9.81 * h;
        p.v.multiplyScalar(1 - 0.012 * p.v.length() * h);
        p.pos.addScaledVector(p.v, h);
        if (this.snow?.meets(p.pos, p.r)) { this.#smack(p); break; }
        const ground = p.pos.y - p.r * 0.6 < this.floor(p.pos.x, p.pos.z);
        if (ground) { this.#land(p, this.ground.normal(p.pos.x, p.pos.z, V())); break; }
        const o = this.pieces.find(o => o !== p && !o.v && a.subVectors(p.pos, o.pos).length() < o.reach + p.r);
        if (o) { const t = this.#ray(o, a.copy(p.pos).addScaledVector(p.v, -0.02).clone(), b.copy(p.v).normalize().clone(), 0.2); if (t > 0 && t < 0.02 * was + p.r) { this.#strike(p, o); break; } }
        if (solid?.(p.pos.x, p.pos.y, p.pos.z, p.r * 0.6, (this.met ??= {}))) { this.burst(p, n.set(this.met.nx, this.met.ny, this.met.nz).clone()); break; }
      }
      if (!p.v) continue;
      p.q.premultiply(q.setFromAxisAngle(a.copy(p.spin).normalize(), p.spin.length() * dt));
      this.forest?.pass?.(a.copy(p.pos).setY(p.pos.y - 1.1), p.v.x, p.v.z); // boughs in its way give their snow
    }
    this.place();
  }
  /** What sticks in the snow: does it still hold, does it still get sun? */
  #keepUp(dt, at) {
    const T = this.trim, S = this.snow, p = at;
    if (this.mode !== 'kneel') this.thing = T.kind = null;
    if (T.list.length || this.thing) {
      this.look1 = (this.look1 ?? 0) - dt;
      if (this.look1 < 0) {
        this.look1 = 0.3;
        if (this.checked !== S.did) (this.checked = S.did), T.check(at.x, at.z, 4);
        T.shine(this.terrain.sunDir.value, at.x, at.z);
      }
    }
    T.pass(dt);
    this.things.draw(T, this.thing, at, t => (Math.hypot(t.x - p.x, t.z - p.z) < 3 ? this.#sun({ pos: c.set(t.x, t.y, t.z).clone() }) : 1));
  }
  /** It hits snow somebody has shaped: a dent where it struck, and part of it stays on. */
  #smack(p) {
    const S = this.snow, k = S.clay.normal(p.pos.x, p.pos.y, p.pos.z), v = p.v.length(), hard = clamp(v / 14, 0, 1), { x, y, z } = p.pos;
    n.set(...k);
    if (hard > 0.3) S.do('take', x - k[0] * p.r * 0.5, y - k[1] * p.r * 0.5, z - k[2] * p.r * 0.5, p.r * (0.7 + 0.7 * hard), { seed: (R() * 999) | 0, torn: 1.4 });
    S.do('add', x - k[0] * p.r * (0.5 + hard), y - k[1] * p.r * (0.5 + hard), z - k[2] * p.r * (0.5 + hard), p.r * lerp(1, 0.6, hard), { seed: (R() * 999) | 0, lumpy: 1.7, flat: 0.8 });
    if (hard > 0.3) this.tidy();
    if (hard > 0.2) return this.burst(p, n.clone());
    this.events.push({ type: 'splat', force: 0.15, at: p.pos.clone() });
    this.pieces.splice(this.pieces.indexOf(p), 1);
    p.v = null;
    this.drop(p);
  }
  burst(p, normal) {
    const v = p.v, s = v.length(), k = v.dot(normal);
    for (let i = 0; i < 34; i++) {
      a.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
      this.crumbs.drop(p.pos.x + a.x * p.r * 0.8, p.pos.y + a.y * p.r * 0.8 + 0.01, p.pos.z + a.z * p.r * 0.8, 0.003 + p.r * 0.24 * R() ** 2.4,
        (v.x - 1.25 * k * normal.x) * (0.1 + 0.4 * R()) + a.x * (0.3 + 0.1 * s), (v.y - 1.25 * k * normal.y) * (0.1 + 0.4 * R()) + a.y * (0.3 + 0.1 * s), (v.z - 1.25 * k * normal.z) * (0.1 + 0.4 * R()) + a.z * (0.3 + 0.1 * s));
    }
    this.hit?.(p.pos.clone(), normal, s, p.r);
    this.events.push({ type: 'splat', force: clamp(s / 16, 0.15, 1), at: p.pos.clone() });
    this.pieces.splice(this.pieces.indexOf(p), 1);
    p.v = null;
    this.drop(p);
  }
  #land(p, normal) {
    const s = p.v.length(), { x, z } = p.pos, firm = this.ground.surface(x, z, 0), soft = 1 - firm;
    if (s < 4.2 + 2 * soft) {
      // a gentle toss: it stays whole and lies half in the snow
      const deep = p.r * (0.25 + 0.8 * soft * Math.min(s / 5, 1));
      this.dig(x, z, { r: p.r * 1.15, depth: deep, crumbs: 0.4, firm });
      p.pos.y = this.ground.height(x, z) + p.r * 0.85 - deep;
      this.events.push({ type: 'splat', force: 0.15, at: p.pos.clone() });
      return this.lie(p);
    }
    // In deep snow it leaves a hole with broken edges, on a run it bursts and a heap of bits stays.
    const l = Math.hypot(p.v.x, p.v.z) || 1, slide = Math.min(0.05 + 0.006 * s, 0.14);
    this.dig(x, z, { ax: (p.v.x / l) * slide, az: (p.v.z / l) * slide, r: p.r * (1.1 + 0.25 * firm), depth: p.r * lerp(0.35, 1.5, soft), pile: p.r * lerp(0.42, 0.12, soft), crumbs: 0.9, firm });
    this.burst(p, normal);
  }
  /** It hits a piece that lies there: part of it stays on. */
  #strike(p, o) {
    const at = a.copy(p.pos).sub(o.pos).applyQuaternion(q.copy(o.q).conjugate()).clone(), L = o.lump.awake(), k = L.normal(at.x, at.y, at.z);
    n.set(...k).applyQuaternion(o.q);
    if (at.length() < L.half - 0.05) L.add(at.x - k[0] * 0.012, at.y - k[1] * 0.012, at.z - k[2] * 0.012, p.r * 0.72, (R() * 999) | 0, 1.6, 0.8);
    this.skin(o.mesh, L);
    this.weigh(o);
    L.sleep();
    this.burst(p, n.clone());
  }
  /** Hands empty at once: he gets back on the board. */
  clear() {
    const p = this.held;
    if (this.mode === 'kneel') this.#stop();
    if (p && !p.fixed) { p.v = V(0, -0.5, 0); p.spin = V(0, 0, 0.1); this.pieces.push(p); }
    this.roll.ball = this.base = this.top = null;
    this.held = this.want = this.board = null;
    this.low = new Glide(); this.knees = new Glide(); this.tall = new Glide(); this.bow = new Glide(); this.arms = new Glide(); this.one = new Glide();
    this.grip = 1;
    this.away = 9;
    this.go('free');
  }
}
