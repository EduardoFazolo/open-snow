// Snow in the hands of somebody who stands in it: take it, press and pull it into shape, throw it, lay it down, build with it.
// This file knows the person and the ground. What snow does under a hand is in lump.js, how it looks in look.js, the holes in the ground in src/grain/close.js.
// Places marked "own" are counted from his boots: forward, up, to the right.
import * as THREE from 'three/webgpu';
import { Lump, noise } from './lump.js';
import { Crumbs, lumpMaterial } from './look.js';
import { HAND, CHEST, HEAD, BELLY } from '../motion/skeleton.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, lerp, smoothstep: smooth } = THREE.MathUtils, R = Math.random;
const UP = V(0, 1, 0), SMALL = 0.046, MOST = 0.088, // metres: radius of one handful, and of as much as two hands hold
  REACH = [0.45, 0.74], // how far before his boots he gets at the ground
  PALM = 0.085, GLOVE = 0.024, PIECES = 60;
const a = V(), b = V(), c = V(), d = V(), n = V(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), x3 = V(), y3 = V(), z3 = V();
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
  input = { main: false, other: false, mainHit: false, otherHit: false, shapeHit: false, pack: false, turn: 0, tip: 0, x: 0, y: 0 };
  mode = 'free';
  t = 0;
  held = null;
  pieces = []; // what lies and flies about
  digs = [];
  group = new THREE.Group(); // casts a shadow with him (castShadow in src/main.js)
  low = new Glide(); // 0 upright, 1 down at the snow
  arms = new Glide(); // 0 they swing as he walks, 1 they are here
  grip = 1; // 0: the snow lies where `spot` says, 1: it is in the hands
  spot = V();
  center = V(0.36, 1.12, 0); // own place of what he holds
  one = new Glide(); // 1: in the right hand alone
  palms = [0, 1].map(i => ({ p: V(0.1, 0.9, i ? 0.3 : -0.3), out: V(0, 0, i ? -1 : 1), way: V(0.6, -0.8, 0), curl: 0.4, goal: { p: V(), out: V(), way: V(), curl: 0.4 } }));
  events = []; // for the sound
  hit = null; // (place, normal, speed, size) when something thrown lands
  board = null; // where it stands in the snow while his hands are full
  still = V(0, 0, 0);
  away = 9; // seconds since he last did something with his hands
  constructor({ ground, walker, figure, tracks }) {
    Object.assign(this, { ground, walker, figure, tracks });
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
    this.group.add(this.trace);
  }
  /** He stands still for this. */
  get busy() { return this.mode === 'dig' || this.mode === 'take' || this.mode === 'lay' || this.mode === 'shape'; }
  get idle() { return this.mode === 'free' && !this.held; }

  // ---- places
  /** Own place to world, and back. */
  world(o, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw); return out.set(w.pos.x + s * o.x + k * o.z, w.pos.y + o.y, w.pos.z - k * o.x + s * o.z); }
  own(p, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw), x = p.x - w.pos.x, z = p.z - w.pos.z; return out.set(s * x - k * z, p.y - w.pos.y, k * x + s * z); }
  turnOut(o, out) { const w = this.walker, s = Math.sin(w.yaw), k = Math.cos(w.yaw), { x, y, z } = o; return out.set(s * x + k * z, y, -k * x + s * z); }
  /** What crouching and looking down do to the place of his eyes: [forward, up]. */
  stoop() {
    const w = this.walker, l = this.low.v;
    return [clamp((-w.pitch - 0.35) / 0.8, 0, 1) * 0.13 * (1 - l) + 0.4 * l, -0.72 * l];
  }
  eye(out) {
    const w = this.walker, [f, u] = this.stoop();
    return out.set(w.eye.x + Math.sin(w.yaw) * f, w.eye.y + u, w.eye.z - Math.cos(w.yaw) * f);
  }
  gaze(out, pitch = this.walker.pitch) { const w = this.walker; return out.set(Math.sin(w.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(w.yaw) * Math.cos(pitch)); }
  /** Height of the snow with all he dug and heaped up. */
  floor(x, z) {
    let h = 0;
    for (const g of this.digs) {
      const l = g.ax * g.ax + g.az * g.az, k = l > 1e-6 ? clamp(((x - g.x) * g.ax + (z - g.z) * g.az) / l, 0, 1) : 0, t = Math.hypot(x - g.x - g.ax * k, z - g.z - g.az * k) / g.r;
      if (t > 1.35) continue;
      if (g.depth > 0) h = Math.min(h, -g.depth * (1 - smooth(t, 0.45, 1)));
      if (g.pile > 0) h += g.pile * 0.8 * (1 - smooth(t, 0, 1.35));
    }
    return this.ground.height(x, z) + h;
  }
  dig(x, z, o) {
    this.tracks.close?.hand(x, z, o);
    this.digs.push({ x, z, ax: 0, az: 0, depth: 0, pile: 0, ...o });
    if (this.digs.length > 120) this.digs.shift();
  }
  /** What he looks at: a piece of snow that lies there, or the ground before him, never further than his arms go. */
  aim() {
    const w = this.walker, e = this.eye(V()), g = this.gaze(V());
    let piece = null, far = 2.6;
    for (const p of this.pieces) {
      if (p.v || a.subVectors(p.pos, e).length() > far + 0.3) continue;
      const t = this.#ray(p, e, g, far);
      if (t > 0 && t < far) (far = t), (piece = p);
    }
    const at = piece ? e.clone().addScaledVector(g, far) : V();
    if (!piece) {
      let t = 0.2;
      for (; t < 3; t += 0.03) { at.copy(e).addScaledVector(g, t); if (at.y < this.floor(at.x, at.z)) break; }
      const f = clamp((at.x - w.pos.x) * Math.sin(w.yaw) - (at.z - w.pos.z) * Math.cos(w.yaw), ...REACH);
      at.set(w.pos.x + Math.sin(w.yaw) * f, 0, w.pos.z - Math.cos(w.yaw) * f);
      at.y = this.floor(at.x, at.z);
      far = t;
    }
    return { piece, at, far, near: Math.hypot(at.x - w.pos.x, at.z - w.pos.z) < 1.25 };
  }
  #ray(p, from, way, far) {
    q.copy(p.q).conjugate();
    const o = a.copy(from).sub(p.pos).applyQuaternion(q), k = b.copy(way).applyQuaternion(q);
    return p.lump.awake().ray(o.x, o.y, o.z, k.x, k.y, k.z, far);
  }

  // ---- pieces
  #mesh(lump) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.#skin(mesh, lump);
    return mesh;
  }
  #skin(mesh, lump) {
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
      const G = new THREE.BufferGeometry(), room = Math.ceil(s.corners * 1.35) + 64, make = (from, k) => { const at = new THREE.BufferAttribute(new Float32Array(room * k), k); at.array.set(from.subarray(0, k * s.corners)); return at.setUsage(THREE.DynamicDrawUsage); };
      G.setAttribute('position', make(s.place, 3));
      G.setAttribute('normal', make(s.tilt, 3));
      G.setAttribute('open', make(s.light, 1));
      const I = new THREE.BufferAttribute(new Uint32Array(Math.ceil(s.count * 1.35) + 384), 1).setUsage(THREE.DynamicDrawUsage);
      I.array.set(s.faces.subarray(0, s.count));
      G.setIndex(I);
      g.dispose();
      mesh.geometry = G;
    }
    mesh.geometry.setDrawRange(0, s.count);
    mesh.geometry.boundingSphere = new THREE.Sphere(V(), lump.half * 1.2);
  }
  #piece(lump) {
    const p = { lump, pos: V(), q: new THREE.Quaternion(), local: new THREE.Quaternion(), v: null, r: 0 };
    p.mesh = this.#mesh(lump);
    p.mesh.userData.sun = 1;
    this.group.add(p.mesh);
    this.#weigh(p);
    return p;
  }
  #weigh(p) {
    const s = p.lump.measure();
    p.r = s.radius;
    p.reach = s.reach;
  }
  #drop(p) {
    this.group.remove(p.mesh);
    p.mesh.geometry.dispose();
  }
  /** Lets it lie: still snow needs little room. */
  #lie(p) {
    p.v = null;
    if (p.lump.changed) this.#skin(p.mesh, p.lump);
    p.lump.sleep();
    if (!this.pieces.includes(p)) this.pieces.push(p);
    while (this.pieces.length > PIECES) this.#drop(this.pieces.shift());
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
  #go(mode) { this.mode = mode; this.t = 0; this.did = 0; }
  update(dt) {
    const w = this.walker, i = this.input, was = this.t;
    this.t += dt;
    const t = this.t, passed = k => was < k && t >= k;
    let low = 0, arms = this.held ? 1 : 0, one = 0;
    this.away = this.mode === 'free' && !this.held ? this.away + dt : 0;
    switch (this.mode) {
      case 'free': {
        if (i.mainHit) {
          const s = this.aim();
          if (!this.held && s.piece && s.near && s.piece.r < 0.13) (this.want = s.piece), this.#go('take');
          else if (!this.held || (w.pitch < -0.72 && s.near && this.held.r < MOST * 0.94)) this.#bend(s.at);
          else this.#go('wind');
        } else if (i.otherHit && this.held) {
          const s = this.aim(), p = this.held;
          p.q.copy(this.#facing(q)).multiply(p.local);
          this.goal = s.piece && s.near ? this.#onto(p, s) : this.#rest(p, s.at.x, s.at.z, 0.014);
          this.spot.copy(p.pos);
          this.from = p.pos.clone();
          this.#go('lay');
        } else if (i.shapeHit) {
          const s = this.held ? null : this.aim();
          if (this.held || (s.piece && s.near)) this.#begin(this.held ?? s.piece);
        }
        if (this.held && i.pack) this.#pack(dt);
        this.#carry(-0.24, 0.4, clamp(w.pitch, -0.95, 0.12));
        break;
      }
      case 'dig': {
        // He goes down, both hands close under the snow; as long as the button is held he rakes more of it together.
        low = 1; arms = 1;
        const down = 0.24, bite = 0.3;
        this.grip = this.held && !this.did ? 1 - smooth(t, 0, down) : 0;
        if (t < down) this.#lookAt(this.spot, dt, 9);
        else if (i.main) this.#rake(dt);
        const beat = (t - down) / bite, k = beat - Math.floor(beat), n1 = Math.floor(beat);
        if (beat >= 0 && n1 > this.did - 1 && k > 0.55) this.#bite();
        if (this.did && beat > this.did - 0.12 && (!i.main || this.held.r > MOST * 0.97)) { this.#lift(); break; }
        const open = beat < 0 ? 1 : k < 0.5 ? 1 - smooth(k, 0, 0.5) : this.did && i.main ? smooth(k, 0.7, 1) * 0.7 : 0, r = (this.held?.r ?? 0.03) + 0.012;
        this.own(this.spot, this.center);
        const deep = -0.045 + 0.1 * open;
        for (const h of [0, 1]) {
          const s = h * 2 - 1, g = this.palms[h].goal;
          g.p.set(this.center.x - 0.015, this.center.y + deep, this.center.z + s * (r + 0.05 * open));
          g.out.set(0.1, 0.25 * (1 - open), -s).normalize();
          g.way.set(0.62, -0.72 + 0.3 * (1 - open), -s * 0.22).normalize();
          g.curl = 0.35 + 0.35 * (1 - open);
        }
        break;
      }
      case 'take': {
        low = clamp((1.0 - (this.want.pos.y - w.pos.y)) / 0.95, 0, 1); arms = 1;
        this.own(this.want.pos, this.center);
        this.#cup(this.want, 0.05 * (1 - smooth(t, 0.12, 0.3)));
        if (t < 0.3) this.#lookAt(this.want.pos, dt, 7);
        if (t > 0.36) {
          this.pieces.splice(this.pieces.indexOf(this.want), 1);
          this.held = this.want;
          this.held.lump.awake();
          this.held.local.copy(this.#facing(q).conjugate()).multiply(this.held.q);
          this.spot.copy(this.held.pos);
          this.want = null;
          this.#fall(this.held, 5, 0.006);
          this.#lift();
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
        if (t > 0.8 || i.mainHit || i.otherHit || i.shapeHit) { this.grip = 1; this.#go('free'); if (i.mainHit || i.otherHit || i.shapeHit) return this.update(0); }
        break;
      }
      case 'wind': {
        // The arm goes back while the button is held: the longer, the harder the throw.
        arms = 1; one = 1;
        const k = smooth(t, 0, 0.16) * (0.45 + 0.55 * this.power(t));
        this.#arm(k);
        if (!i.main && t > 0.1) { this.force = this.power(t); this.#go('swing'); }
        break;
      }
      case 'swing': {
        arms = 1; one = 1;
        this.#arm(1 - 2.1 * smooth(t, 0, 0.15));
        if (this.held && t > 0.085) this.#throw();
        if (t > 0.3) this.#go('free');
        break;
      }
      case 'lay': {
        const p = this.held, k = smooth(t, 0, 0.42);
        low = clamp((1.0 - (this.goal.y - w.pos.y)) / 0.95, 0, 1); arms = 1;
        if (!this.done) {
          this.spot.lerpVectors(this.from, this.goal, k);
          this.spot.y = lerp(this.from.y, this.goal.y + 0.05, smooth(t, 0, 0.34)) - 0.05 * smooth(t, 0.32, 0.46);
          this.grip = 1 - smooth(t, 0.1, 0.4);
          this.own(this.spot, this.center);
          this.#cup(p, 0);
          if (t < 0.4) this.#lookAt(this.goal, dt, 5);
          if (t > 0.48) {
            p.pos.copy(this.goal);
            const r = p.r * 0.75, on = this.floor(p.pos.x, p.pos.z);
            if (p.pos.y - p.r < on + 0.03) this.dig(p.pos.x, p.pos.z, { r, depth: this.ground.height(p.pos.x, p.pos.z) - on + 0.012, crumbs: 0.35 });
            this.held = null;
            this.done = p;
            this.#lie(p);
            this.events.push({ type: 'press', force: 0.4, at: p.pos.clone() });
          }
        } else {
          this.own(this.done.pos, this.center);
          this.#cup(this.done, 0.07 * smooth(t, 0.48, 0.62));
          if (t > 0.62) { this.done = null; this.grip = 1; this.#go('free'); }
        }
        break;
      }
      case 'shape': low = this.#shape(dt); arms = 1; break;
    }
    // Hands that let go swing back into his walk.
    this.low.to(low, 9, dt);
    this.arms.to(arms, 11, dt);
    this.one.to(one, 22, dt);
    const quick = 1 - Math.exp(-dt * (this.mode === 'shape' ? 34 : this.mode === 'swing' ? 60 : 20)), fresh = this.arms.v < 0.03;
    for (const h of this.palms) {
      if (fresh && arms) (h.p.set(0.12, 0.95 - 0.55 * this.low.v, h === this.palms[1] ? 0.3 : -0.3)), h.way.set(0.5, -0.85, 0);
      h.p.lerp(h.goal.p, quick);
      h.out.lerp(h.goal.out, quick).normalize();
      h.way.lerp(h.goal.way, quick).normalize();
      h.curl += (h.goal.curl - h.curl) * quick;
    }
    this.#stand(dt);
    i.mainHit = i.otherHit = i.shapeHit = false;
    i.x = i.y = 0;
    w.hands = this;
  }
  power(t) { return clamp((t - 0.08) / 0.85, 0, 1) ** 0.8; }
  #facing(out) { return out.setFromAxisAngle(UP, -this.walker.yaw); }
  #lookAt(p, dt, rate) {
    const w = this.walker, e = this.eye(a);
    if (this.moved) return;
    const goal = clamp(Math.atan2(p.y - e.y, Math.max(Math.hypot(p.x - e.x, p.z - e.z), 0.05)), -1.3, 0.6);
    w.pitch += (goal - w.pitch) * (1 - Math.exp(-rate * dt));
  }
  /** Before his chest, where he can see it: low in the picture when he looks ahead, in the middle when he looks at it. */
  #carry(down, far, pitch) {
    const w = this.walker, [f, u] = this.stoop();
    this.center.set(f * (1 - this.low.v) + far * Math.cos(pitch), w.eye.y - w.pos.y + u + far * Math.sin(pitch) + down, 0.02);
    if (this.held) this.#cup(this.held, 0);
  }
  /** Both hands round it, from the sides and a little from below. room: metres between glove and snow. */
  #cup(p, room) {
    const turn = c4.copy(p === this.held ? this.#facing(q).multiply(p.local) : p.q).conjugate();
    for (const h of [0, 1]) {
      const s = h * 2 - 1, g = this.palms[h].goal;
      g.out.set(0.16, 0.42, -s).normalize();
      // where the glove meets it, whatever its shape
      const o = this.turnOut(g.out, a).applyQuaternion(turn).negate(), l = p.lump.awake().ray(o.x * 0.2, o.y * 0.2, o.z * 0.2, -o.x, -o.y, -o.z, 0.2), r = l > 0 ? 0.2 - l : p.r;
      g.p.copy(this.center).addScaledVector(g.out, -(r + room - 0.004));
      g.way.set(0.93, 0.05, -s * 0.3).normalize();
      g.curl = 0.62;
    }
  }
  #bend(at) {
    this.spot.copy(at);
    this.last = null;
    this.moved = false;
    this.#go('dig');
  }
  /** The button is still down: where he looks now he rakes on, as fast as an arm goes. */
  #rake(dt) {
    const s = this.aim();
    if (s.piece) return;
    a.subVectors(s.at, this.spot).setY(0);
    const l = a.length(), most = 0.9 * dt;
    if (l > most) a.multiplyScalar(most / l);
    this.spot.add(a);
  }
  #bite() {
    const s = this.spot, firm = this.ground.surface(s.x, s.z, 0), from = this.last ?? s, many = this.digs.filter(g => Math.hypot(g.x + g.ax - s.x, g.z + g.az - s.z) < 0.09).length;
    const depth = Math.min(lerp(0.075, 0.034, firm) + many * lerp(0.03, 0.012, firm), lerp(0.24, 0.07, firm)), long = Math.hypot(s.x - from.x, s.z - from.z);
    this.dig(from.x, from.z, { ax: s.x - from.x, az: s.z - from.z, r: 0.088 + 0.02 * R(), depth, crumbs: this.did ? 0.25 + Math.min(long * 2, 0.5) : 0.75, firm });
    this.last = s.clone();
    s.y = this.floor(s.x, s.z) + 0.03;
    const seed = (R() * 1000) | 0;
    if (!this.held) {
      this.held = this.#piece(new Lump().add(0, 0, 0, SMALL, seed, 1, 0.86));
      this.held.local.identity();
      this.held.pos.copy(s);
    } else {
      // more on top and at the sides, joined to what he has
      const p = this.held, L = p.lump, k = R() * 6.28, o = p.r * 0.62;
      const s1 = L.measure();
      L.add(s1.x + Math.cos(k) * o, s1.y + (0.2 + 0.6 * R()) * o, s1.z + Math.sin(k) * o, SMALL * (0.8 + 0.2 * R()), seed, 1);
      L.add(s1.x + Math.cos(k + 2.2) * o, s1.y + 0.4 * R() * o, s1.z + Math.sin(k + 2.2) * o, SMALL * (0.6 + 0.2 * R()), seed + 1, 1);
      L.pack(0.35); // pushed together as he picks it up
      const s2 = L.measure();
      L.center(s2.x, s2.y, s2.z);
      this.#skin(p.mesh, L);
      this.#weigh(p);
    }
    this.did++;
    for (let k = 0; k < 9; k++) this.crumbs.drop(s.x + (R() - 0.5) * 0.2, s.y + 0.04 + 0.05 * R(), s.z + (R() - 0.5) * 0.2, 0.003 + 0.007 * R() ** 2, (R() - 0.5) * 0.7, 0.5 + R() * 0.8, (R() - 0.5) * 0.7);
    this.events.push({ type: 'grab', force: 0.45 + 0.3 * R(), firm, at: s.clone() });
  }
  #lift() {
    const p = this.held;
    for (const f of p.lump.loose()) this.crumbs.drop(...a.set(f.x, f.y, f.z).applyQuaternion(p.q).add(p.pos).toArray(), f.r);
    if (p.lump.changed) this.#skin(p.mesh, p.lump);
    this.#go('lift');
  }
  /** Loose bits come off a piece he handles. */
  #fall(p, many, size, at = null) {
    for (let k = 0; k < many; k++) {
      a.set(R() - 0.5, -0.2 - 0.5 * R(), R() - 0.5).normalize().multiplyScalar(p.r);
      const o = at ?? p.pos;
      this.crumbs.drop(o.x + (at ? a.x * 0.3 : a.x), o.y + (at ? a.y * 0.2 : a.y), o.z + (at ? a.z * 0.3 : a.z), 0.0022 + size * R() ** 2, (R() - 0.5) * 0.25, -0.1 * R(), (R() - 0.5) * 0.25);
    }
  }
  #pack(dt) {
    const p = this.held ?? this.work;
    this.squeeze = (this.squeeze ?? 0) + dt;
    if (this.squeeze < 1 / 30) return;
    this.squeeze = 0;
    p.lump.awake().pack(0.09);
    this.beat = ((this.beat ?? 0) + 1) % 16;
    if (this.beat === 1) this.events.push({ type: 'press', force: 0.5 + 0.3 * R(), at: p.pos.clone() }), this.#fall(p, 2, 0.004), this.#weigh(p);
    this.#skin(p.mesh, p.lump);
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
  #onto(p, s) {
    // On top of a piece it is let down; against its side it sticks.
    const o = s.piece, k = a.copy(s.at).sub(o.pos).applyQuaternion(q.copy(o.q).conjugate()), l = o.lump.awake().normal(k.x, k.y, k.z);
    n.set(...l).applyQuaternion(o.q);
    if (n.y > 0.35) return this.#rest(p, lerp(s.at.x, o.pos.x, 0.35), lerp(s.at.z, o.pos.z, 0.35), 0.014);
    const way = b.copy(n).negate().applyQuaternion(q.copy(p.q).conjugate()), t = p.lump.ray(way.x * 0.2, way.y * 0.2, way.z * 0.2, -way.x, -way.y, -way.z, 0.2);
    return s.at.clone().addScaledVector(n, (t > 0 ? 0.2 - t : p.r) - 0.012);
  }
  // ---- shaping
  #begin(p) {
    this.work = p;
    p.lump.awake();
    this.tip = { x: 0, y: 0, on: null };
    this.moved = false;
    this.#go('shape');
  }
  /** The view stays on the snow and the mouse is his right hand: press in, or pinch and pull out; both hands together make it round. Returns how far he stoops. */
  #shape(dt) {
    const p = this.work, w = this.walker, i = this.input, T = this.tip, mine = p === this.held, L = p.lump;
    if (i.shapeHit || (!mine && !this.pieces.includes(p))) {
      this.#tidy(p);
      if (!mine) this.#lie(p);
      this.work = null;
      this.#go('free');
      return 0;
    }
    if (mine) this.#carry(0.0, 0.41, -0.5), this.center.set(this.center.x, this.center.y, 0);
    else this.own(p.pos, this.center);
    const at = mine ? this.world(this.center, V()) : p.pos.clone(), e = this.eye(V());
    this.moved = false;
    this.#lookAt(at, dt, 8);
    const g = this.gaze(V()), right = V(Math.cos(w.yaw), 0, Math.sin(w.yaw)), up = V().crossVectors(right, g);
    // turning it: as if between both hands
    if (i.turn || i.tip) {
      q.setFromAxisAngle(UP, i.turn * 2.1 * dt);
      if (mine) q.premultiply(c4.setFromAxisAngle(right, i.tip * 2.1 * dt));
      p.q.premultiply(q);
      p.local.copy(this.#facing(q).conjugate()).multiply(p.q);
    } else if (mine) p.q.copy(this.#facing(q)).multiply(p.local);
    const span = Math.max(p.reach + 0.03, 0.1), mx = i.x * 0.00042, my = -i.y * 0.00042;
    T.x = clamp(T.x + mx, -span, span);
    T.y = clamp(T.y + my, -span, span);
    const pin = at.clone().addScaledVector(right, T.x).addScaledVector(up, T.y), way = pin.clone().sub(e).normalize();
    c4.copy(p.q).conjugate();
    const inside = (v, out) => out.copy(v).applyQuaternion(c4), from = inside(a.subVectors(e, p.pos), V()), dir = inside(way, V());
    const work = i.main ? 1 : i.other ? -1 : 0;
    if (work && T.on?.work !== work) {
      const t = L.ray(from.x, from.y, from.z, dir.x, dir.y, dir.z, 2);
      T.on = t > 0 ? { work, p: from.clone().addScaledVector(dir, t + (work > 0 ? 0 : 0.012)), deep: 0, went: 0 } : { work, p: null };
      if (T.on.p) this.events.push({ type: 'press', force: 0.25, at: p.pos.clone() });
    } else if (!work && T.on) {
      if (T.on.p) this.#tidy(p);
      T.on = null;
    }
    if (T.on?.p) {
      const s = T.on, go = inside(a.copy(right).multiplyScalar(mx).addScaledVector(up, my), V()), still = go.length() < 0.0004;
      // in by itself while the hand presses, out towards him while it pinches
      const dig = Math.min(dt * 0.055, Math.max(0.03 - s.deep, 0)), draw = still ? Math.min(dt * 0.05, Math.max(0.045 - s.deep, 0)) : 0;
      go.addScaledVector(dir, work > 0 ? dig : -draw);
      s.deep += work > 0 ? dig : draw;
      const l = go.length();
      if (l > 0.012) go.multiplyScalar(0.012 / l);
      if (l > 1e-5) {
        L.drag(s.p.x, s.p.y, s.p.z, go.x, go.y, go.z, work > 0 ? 0.027 : 0.023);
        s.p.add(go);
        s.went += Math.min(l, 0.012);
        const h = L.half - 0.012, edge = Math.max(Math.abs(s.p.x), Math.abs(s.p.y), Math.abs(s.p.z)) > h;
        // Snow is no dough: pulled too far it breaks, and the bit stays between the fingers.
        if ((work < 0 && s.went > 0.075) || edge) {
          L.cut(s.p.x, s.p.y, s.p.z, 0.016, (R() * 999) | 0, 1);
          a.copy(s.p).applyQuaternion(p.q).add(p.pos);
          for (let k = 0; k < 7; k++) this.crumbs.drop(a.x + (R() - 0.5) * 0.02, a.y + (R() - 0.5) * 0.02, a.z + (R() - 0.5) * 0.02, 0.003 + 0.006 * R(), (R() - 0.5) * 0.3, 0.1, (R() - 0.5) * 0.3);
          this.events.push({ type: 'press', force: 0.7, at: a.clone() });
          s.p = null;
        } else if (Math.floor(s.went / 0.02) !== Math.floor((s.went - l) / 0.02)) this.#fall(p, 2, 0.003, b.copy(s.p).applyQuaternion(p.q).add(p.pos)), this.events.push({ type: 'press', force: 0.2 + 0.2 * R(), at: p.pos.clone() });
      }
    }
    if (i.pack && !work) this.#pack(dt);
    if (L.changed) this.#skin(p.mesh, L);
    // The hands: the left one holds it from below, the right one is where the work is.
    this.#cup(p, i.pack && !work ? 0.012 * (0.5 + 0.5 * Math.sin(this.t * 13)) : 0);
    if (!i.pack || work) {
      let place1 = T.on?.p ? a.copy(T.on.p) : null;
      if (!place1) {
        const t = L.ray(from.x, from.y, from.z, dir.x, dir.y, dir.z, 2);
        place1 = t > 0 ? a.copy(from).addScaledVector(dir, t - 0.006) : a.copy(from).addScaledVector(dir, inside(b.subVectors(at, e), b).dot(dir));
      }
      const tipAt = this.own(place1.applyQuaternion(p.q).add(p.pos), V()), r = this.palms[1].goal, l = this.palms[0].goal;
      // from the right and a little below, so that he sees what his fingers do
      r.way.set(0.42, 0.3, -0.86).normalize();
      r.out.set(0.75, 0.1, 0.4).normalize();
      r.p.copy(tipAt).addScaledVector(r.way, -(0.165 - PALM) - (T.on?.p ? 0 : 0.028)).addScaledVector(r.out, -GLOVE);
      r.curl = work < 0 ? 0.3 : -0.3;
      l.out.set(0.05, 0.86, 0.5).normalize();
      const o = this.turnOut(l.out, a).applyQuaternion(c4).negate(), t = L.ray(o.x * 0.2, o.y * 0.2, o.z * 0.2, -o.x, -o.y, -o.z, 0.2);
      l.p.copy(this.center).addScaledVector(l.out, -((t > 0 ? 0.2 - t : p.r) - 0.004));
      l.way.set(0.8, 0.1, 0.55).normalize();
      l.curl = 0.4;
    }
    return mine ? 0 : clamp((1.12 - (p.pos.y - w.pos.y)) / 1.0, 0, 1);
  }
  /** After each touch: bits that hang in the air fall, and what he pulled out gets room again. */
  #tidy(p) {
    const L = p.lump;
    for (const f of L.loose()) this.crumbs.drop(...a.set(f.x, f.y, f.z).applyQuaternion(p.q).add(p.pos).toArray(), Math.min(f.r, 0.02));
    const s = L.measure();
    if (Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) > 0.01) {
      const by = L.center(s.x, s.y, s.z);
      if (p !== this.held) p.pos.add(a.set(...by).applyQuaternion(p.q));
      else this.shift = V(...by).applyQuaternion(p.q); // the snow must not jump in his hands: this fades out
    }
    if (L.changed) this.#skin(p.mesh, L);
    this.#weigh(p);
  }

  // ---- the board
  /** With his hands in the snow he has none left for the board: it stands beside him until he goes on. */
  #stand(dt) {
    const w = this.walker;
    if (!this.board && (this.busy || this.held)) {
      const k = this.world(a.set(-0.08, 0, 0.62), V());
      k.y = this.ground.height(k.x, k.z) + 0.52;
      z3.set(0, -1, 0).addScaledVector(this.turnOut(b.set(1, 0, 0), b), 0.09).normalize(); // the tail is down, it leans a little
      y3.copy(this.turnOut(b.set(-0.35, 0, -1), b)).addScaledVector(z3, -b.dot(z3)).normalize();
      x3.crossVectors(y3, z3);
      this.board = { p: k, q: new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(x3, y3, z3)), on: new Glide() };
      this.tracks.close?.hand(k.x - 0.13 * x3.x, k.z - 0.13 * x3.z, { ax: 0.26 * x3.x, az: 0.26 * x3.z, r: 0.03, depth: 0.05, crumbs: 0.3 });
    }
    const B = this.board;
    if (!B) return;
    const far = Math.hypot(B.p.x - w.pos.x, B.p.z - w.pos.z);
    // He takes it along when he walks on with empty hands; left far behind and out of sight it is simply with him again.
    if (!B.back && this.away > 0.7 && w.speed > 0.4 && far < 1.7) B.back = true;
    if (!B.back && far > 14 && this.idle && this.gaze(a).dot(b.subVectors(B.p, w.pos).normalize()) < 0.3) this.board = null;
    if (B.back && (this.busy || this.held)) B.back = false;
    B.on.to(B.back ? 0 : 1, 8, dt);
    if (B.back && B.on.v < 0.01) this.board = null;
  }

  // ---- after the body has moved
  /** The snow goes where the gloves really are, never a picture behind them. */
  settle(dt) {
    const p = this.held, w = this.walker, F = this.figure.world;
    this.figure.handy = this.mode === 'swing' ? 0 : 0.13 * clamp(this.arms.v, 0, 1);
    if (p) {
      if (this.mode !== 'shape') p.q.copy(this.#facing(q)).multiply(p.local);
      const real = [0, 1].map(i => { const h = F[HAND + i], s = i * 2 - 1; return V(0, -PALM, 0).applyQuaternion(h.q).add(h.p).addScaledVector(V(0, 0, -s).applyQuaternion(h.q), GLOVE); });
      const want = [0, 1].map(i => this.world(this.palms[i].p, V())), mid = this.world(this.center, V());
      // both hands: as they lie beside where they were meant to be, so lies the snow
      const two = mid.clone().add(a.addVectors(real[0], real[1]).sub(want[0]).sub(want[1]).multiplyScalar(0.5));
      if (this.mode !== 'shape' && this.mode !== 'dig') two.lerp(real[0].clone().add(real[1]).multiplyScalar(0.5).addScaledVector(UP, p.r * 0.3), 0.35);
      const hold = V(0, 0, -1).applyQuaternion(F[HAND + 1].q), alone = real[1].clone().addScaledVector(hold, p.r * 0.92);
      const k = clamp(this.one.v, 0, 1), at = two.lerp(alone, k);
      if (this.shift) { at.add(this.shift); this.shift.multiplyScalar(Math.exp(-14 * dt)); if (this.shift.length() < 1e-4) this.shift = null; }
      p.pos.copy(at.lerp(this.spot, 1 - this.grip));
    }
    this.place();
  }
  place() {
    for (const p of this.held ? [this.held, ...this.pieces] : this.pieces) {
      p.mesh.position.copy(p.pos);
      p.mesh.quaternion.copy(p.q);
      // his own shadow on it: chest, belly and head between it and the sun
      if (p === this.held || p.v || p.pos.distanceTo(this.walker.pos) < 3) p.mesh.userData.sun = this.#sun(p);
    }
  }
  #sun(p) {
    const L = this.terrain.sunDir.value, F = this.figure.world;
    let open = 1;
    for (const [bone, up, r] of [[HEAD, 0, 0.15], [CHEST, 0.38, 0.2], [CHEST, 0.2, 0.2], [BELLY, 0.05, 0.19]]) {
      const o = a.set(0, up, 0).applyQuaternion(F[bone].q).add(F[bone].p).sub(p.pos), t = o.dot(L);
      if (t < 0.03) continue;
      open = Math.min(open, smooth(Math.sqrt(Math.max(o.lengthSq() - t * t, 0)), r - 0.05, r + 0.06));
    }
    return open;
  }
  /** What flies and falls, also when he rides again. solid: (x, y, z, r, out) trunks and walls. */
  pass(dt, solid) {
    if (!this.crumbs) return;
    const floor = (x, z) => this.floor(x, z);
    this.crumbs.pass(dt, floor);
    for (const p of [...this.pieces]) {
      if (!p.v) continue;
      const steps = Math.ceil((p.v.length() * dt) / 0.05) || 1, h = dt / steps, was = p.v.length();
      for (let s = 0; s < steps && p.v; s++) {
        p.v.y -= 9.81 * h;
        p.v.multiplyScalar(1 - 0.012 * p.v.length() * h);
        p.pos.addScaledVector(p.v, h);
        const ground = p.pos.y - p.r * 0.6 < this.floor(p.pos.x, p.pos.z);
        if (ground) { this.#land(p, this.ground.normal(p.pos.x, p.pos.z, V())); break; }
        const o = this.pieces.find(o => o !== p && !o.v && a.subVectors(p.pos, o.pos).length() < o.reach + p.r);
        if (o) { const t = this.#ray(o, a.copy(p.pos).addScaledVector(p.v, -0.02).clone(), b.copy(p.v).normalize().clone(), 0.2); if (t > 0 && t < 0.02 * was + p.r) { this.#strike(p, o); break; } }
        if (solid?.(p.pos.x, p.pos.y, p.pos.z, p.r * 0.6, (this.met ??= {}))) { this.#burst(p, n.set(this.met.nx, this.met.ny, this.met.nz).clone()); break; }
      }
      if (!p.v) continue;
      p.q.premultiply(q.setFromAxisAngle(a.copy(p.spin).normalize(), p.spin.length() * dt));
      this.forest?.pass?.(a.copy(p.pos).setY(p.pos.y - 1.1), p.v.x, p.v.z); // boughs in its way give their snow
    }
    this.place();
  }
  #burst(p, normal) {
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
    this.#drop(p);
  }
  #land(p, normal) {
    const s = p.v.length(), { x, z } = p.pos, firm = this.ground.surface(x, z, 0), soft = 1 - firm;
    if (s < 4.2 + 2 * soft) {
      // a gentle toss: it stays whole and lies half in the snow
      const deep = p.r * (0.25 + 0.8 * soft * Math.min(s / 5, 1));
      this.dig(x, z, { r: p.r * 1.15, depth: deep, crumbs: 0.4, firm });
      p.pos.y = this.ground.height(x, z) + p.r * 0.85 - deep;
      this.events.push({ type: 'splat', force: 0.15, at: p.pos.clone() });
      return this.#lie(p);
    }
    // In deep snow it leaves a hole with broken edges, on a run it bursts and a heap of bits stays.
    const l = Math.hypot(p.v.x, p.v.z) || 1, slide = Math.min(0.05 + 0.006 * s, 0.14);
    this.dig(x, z, { ax: (p.v.x / l) * slide, az: (p.v.z / l) * slide, r: p.r * (1.1 + 0.25 * firm), depth: p.r * lerp(0.35, 1.5, soft), pile: p.r * lerp(0.42, 0.12, soft), crumbs: 0.9, firm });
    this.#burst(p, normal);
  }
  /** It hits a piece that lies there: part of it stays on. */
  #strike(p, o) {
    const at = a.copy(p.pos).sub(o.pos).applyQuaternion(q.copy(o.q).conjugate()).clone(), L = o.lump.awake(), k = L.normal(at.x, at.y, at.z);
    n.set(...k).applyQuaternion(o.q);
    if (at.length() < L.half - 0.05) L.add(at.x - k[0] * 0.012, at.y - k[1] * 0.012, at.z - k[2] * 0.012, p.r * 0.72, (R() * 999) | 0, 1.6, 0.8);
    this.#skin(o.mesh, L);
    this.#weigh(o);
    L.sleep();
    this.#burst(p, n.clone());
  }
  /** Hands empty at once: he gets back on the board. */
  clear() {
    const p = this.held;
    if (this.mode === 'shape' && this.work && this.work !== p) this.#tidy(this.work), this.#lie(this.work);
    if (p) { p.v = V(0, -0.5, 0); p.spin = V(0, 0, 0.1); this.pieces.push(p); }
    this.held = this.work = this.want = this.done = this.board = null;
    this.low = new Glide(); this.arms = new Glide(); this.one = new Glide();
    this.grip = 1;
    this.away = 9;
    this.#go('free');
  }
}
const c4 = new THREE.Quaternion();
