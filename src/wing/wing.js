import { Vector3 } from 'three';
import { Flight } from './flight.js';
import { Pose } from './pose.js';
import { trunk } from './ropes.js';
// Flying in the suit, from the leap to standing in the snow again: what he meets on the way and what comes of it. The air is in flight.js, his body in pose.js, the cloth in cloth.js and canopy.js,
// the lens in follow.js. Here are only numbers, so all of it runs without a browser too (tests/wing.test.js).
//
// It begins at any edge: there is no list of places. Whether an edge is high enough he finds out by flying down it in his mind first (`edge`), with the same sums he then flies with.
const { min, max, sin, cos, hypot, atan2, exp } = Math,
  V = () => new Vector3(),
  clamp = (v, a, b) => min(max(v, a), b),
  soft = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v)),
  DT = 1 / 120;
export const HIPS = 0.95; // m: his middle over his soles when he stands
const LEAP = { more: 2.2, least: 4, most: 8.6, up: 2.2 }; // m/s: what the leap adds to his run, the least of it from standing, how fast legs get him at all, and up
const jumps = speed => max(speed, min(max(speed + LEAP.more, LEAP.least), LEAP.most));
const LANDS = { into: 7.2, flat: 11.5 }; // m/s: under the canopy he runs that out; more throws him down
const HOP = { into: 8, flat: 12 }; // and what legs take after a leap that did not become a flight
const HARD = 4.6; // m/s against the snow, flying: more is a crash, less he grazes it
const PULL = 0.5; // how far he must have laid himself on the air before he can reach for the canopy
// Where he can touch something, seen from his hips (toward the belly, to the head, to his right), radius, and the name of it.
const BODY = [[0.03, 0.62, 0, 0.15, 'head'], [0, 0.34, 0, 0.2, 'chest'], [0, 0, 0, 0.17, 'hip'], [-0.05, 0.22, -0.72, 0.07, 'hand'], [-0.05, 0.22, 0.72, 0.07, 'hand'], [0, -0.88, -0.24, 0.07, 'foot'], [0, -0.88, 0.24, 0.07, 'foot']];
const ASIDE = [2.5, 5, 8.5, 13]; // m: so far to each side he asks for ground that stands up beside him
const p = V(), n = V(), q = V(), HIT = {}, ROPE = {}, TREE = {};

export class Wing {
  flying = false;
  stage = 'leap'; // 'leap': off the edge and on to the air. 'fly'. 'chute'
  open = 0; // 0..1 how far he has laid himself on the air
  lands = 0; // 0..1 the feet reach for the snow
  skim = 0; // 0..1 how close and fast he passes over snow, rocks and trees
  beside = 0; // -1..1 on which side it is
  walls = [0, 0]; // 0..1 how much rock and snow come close beside him just now, to his left and to his right
  near = 99; // m to whatever is nearest
  metres = 0; // flown close by without a break
  best = 0; // the longest of them in this flight
  events = []; // { type: 'leap' | 'open' | 'full' | 'graze' | 'bough' | 'pass' | 'dodge' | 'knock' | 'land' | 'crash', ... } for snow, sound and hands; whoever reads them empties the list
  from = null; // { x, z, yaw }: where he ran up. One key brings him back
  at = V(); // his hips in this picture
  vel = V();
  flight;
  pose = new Pose();
  #prev = V();
  #acc = 0;
  #airy = false; // there is air enough below him to lie down on
  #scraped = 0;
  #torn = 0;
  #full = false;
  #along = [0, 0]; // what has stood there for a while
  #pass = { far: 99, was: 99, side: 0 };
  #ghost;
  #look = 0;
  #sure = false;
  /** ground: height(x, z) and normal(x, z, out). lies: the same with the snow as it lies there. solid(x, y, z, radius, out): trunks, walls, stones (src/motion/obstacles.js). forest: boughs. ropes: src/wing/ropes.js. */
  constructor({ ground, lies = ground, solid = null, forest = () => null, ropes = () => null }) {
    Object.assign(this, { ground, lies, solid, forest, ropes });
    this.flight = new Flight(ground);
    this.#ghost = new Flight(ground);
  }
  /** Is this an edge one can fly from? He goes over it in his mind, hands still: how long until he would touch the hill (s; 6: he flies). pos: his soles, way: heading, speed: m/s. */
  edge(pos, way, speed) {
    const g = this.ground, f = this.#ghost, sx = sin(way), sz = -cos(way);
    p.set(pos.x, pos.y + HIPS, pos.z);
    const fast = jumps(speed);
    q.set(sx * fast, LEAP.up, sz * fast);
    f.begin(p, q, way, 0);
    f.input.pitch = f.input.bank = f.input.brake = 0;
    f.ground = null;
    for (let t = 0; t < 6; t += 1 / 40) {
      f.step(1 / 40);
      if (f.pos.y - g.height(f.pos.x, f.pos.z) < (t < 1.2 ? HIPS : 1.3)) return t;
    }
    return 6;
  }
  /** Running towards it: is the edge right before his feet, and high enough? Asked at every picture, looked at eight times a second. */
  lip(pos, way, speed, dt) {
    if ((this.#look -= dt) > 0) return false;
    this.#look = 0.12;
    const g = this.ground, sx = sin(way), sz = -cos(way), h = r => pos.y - g.height(pos.x + sx * r, pos.z + sz * r);
    if (h(3) < 1.7 || h(28) < 17) return false; // no edge, or a step only
    return this.edge(pos, way, speed) >= 6;
  }
  /** Off he goes. pos: his soles, vel: how he runs, yaw: where he looks. */
  leap(pos, vel, yaw, from = null) {
    const speed = hypot(vel.x, vel.z), way = speed > 1.2 ? atan2(vel.x, -vel.z) : yaw, fast = jumps(speed);
    this.#sure = this.edge(pos, way, speed) > 1.5;
    p.set(pos.x, pos.y + HIPS, pos.z);
    q.set(sin(way) * fast, LEAP.up, -cos(way) * fast);
    this.#begin(p, q, way, 0, from ?? { x: pos.x, z: pos.z, yaw: way });
    this.stage = 'leap';
    this.#airy = this.#sure;
    this.events.push({ type: 'leap', speed: fast, high: this.#sure });
  }
  /** Straight into the air from something that flies already: he lies down on it. */
  take(pos, vel, heading, from = null) {
    this.#begin(pos, vel, heading, 0.3, from);
    this.stage = 'leap';
    this.#airy = true;
    this.events.push({ type: 'leap', speed: vel.length(), high: true });
  }
  #begin(pos, vel, heading, spread, from) {
    this.flight.begin(pos, vel, heading, spread);
    this.pose.begin(this.flight.heading);
    this.flying = true;
    if (from) this.from = from;
    this.open = this.lands = this.skim = this.metres = this.best = this.beside = this.#acc = this.#scraped = this.#torn = 0;
    this.near = 99;
    this.walls.fill(0);
    this.#along.fill(0);
    this.#pass.far = this.#pass.was = 99;
    this.at.copy(pos);
    this.#prev.copy(pos);
    this.vel.copy(vel);
  }
  get input() {
    return this.flight.input;
  }
  dodge(side) {
    if (this.stage !== 'fly' || !this.flight.dodge(side)) return false;
    this.events.push({ type: 'dodge', side });
    return true;
  }
  pull() {
    if (!this.flying || this.stage === 'chute' || this.open < PULL || !this.flight.pull()) return false;
    this.stage = 'chute';
    this.#full = false;
    this.events.push({ type: 'open', speed: this.flight.speed });
    return true;
  }
  stop() {
    this.flying = false;
    this.skim = this.metres = 0;
    this.walls.fill(0);
    this.flight.dodging = this.flight.roll = 0;
  }
  /** One picture. Returns null, or what became of him: { type: 'land', pos, vel, yaw, hop } he stands, { type: 'crash', vel, cause, contact } he does not. */
  update(dt) {
    const f = this.flight;
    let end = null;
    this.#acc = min(this.#acc + dt, 0.1);
    while (this.#acc >= DT - 1e-9 && !end) {
      this.#prev.copy(f.pos);
      f.step(DT);
      end = this.#meet(DT);
      this.#acc -= DT;
    }
    const t = end ? 1 : clamp(this.#acc / DT, 0, 1);
    // between two steps of the sums he is where he was a moment ago, on his way to where he is
    this.at.lerpVectors(this.#prev, f.pos, t);
    this.vel.copy(f.vel);
    if (this.stage === 'leap') {
      this.#airy ||= f.air > 4.5 || (f.vel.y < -5 && f.air > 3);
      if (this.#airy) this.open = min(1, this.open + dt / 0.62 * soft(f.time, 0.1, 0.35));
      if (this.open >= 1) this.stage = 'fly';
    }
    if (this.stage === 'chute') {
      if (f.open >= 1 && !this.#full) (this.#full = true), this.events.push({ type: 'full', speed: f.speed });
      const down = max(-f.vel.y, 1);
      this.lands = max(this.lands * exp(-2 * dt), soft((f.air - HIPS) / down, 1.5, 0.35));
    }
    this.pose.step(f, this, dt);
    this.#close(dt);
    if (end) this.stop();
    return end;
  }
  /** What stands in his way at this moment of the sums. */
  #meet(dt) {
    const f = this.flight, { pos, vel } = f, chute = this.stage === 'chute', upright = this.pose.up > 0.6, held = chute && f.open > 0.55;
    this.#scraped = max(0, this.#scraped - 0.6 * dt);
    if (f.air < 7) {
      let deep = 0, which = null;
      for (const b of BODY) {
        if (upright && b[4] === 'hand') continue;
        p.set(b[0], b[1], b[2]).applyQuaternion(this.pose.q).add(pos);
        const under = this.lies.height(p.x, p.z) + b[3] - p.y;
        if (under > deep) (deep = under), (which = b), this.touched.copy(p);
      }
      if (which) {
        this.ground.normal(pos.x, pos.z, n);
        const into = -vel.dot(n), flat = hypot(vel.x, vel.z);
        pos.addScaledVector(n, min(deep * n.y, 0.6));
        if (upright && into < 0.4) return null; // his boots are only leaving it, or a mound of the wind lies there
        const part = which[4], steep = n.y < 0.72, limit = chute ? LANDS : HOP;
        if (upright && (held || !chute) && !steep && into < limit.into && flat < limit.flat && this.open < 0.7 || (held && part === 'foot' && !steep && into < limit.into && flat < limit.flat)) return this.#stand(into, chute);
        if (into > HARD || upright || chute || f.speed < 14) return this.#crash('snow', into, n, part);
        if (into > 0) {
          vel.addScaledVector(n, into);
          this.#scraped += 0.02 + into * 0.05;
          vel.multiplyScalar(1 - min(0.02 * into, 0.12));
        }
        vel.multiplyScalar(1 - 0.35 * dt);
        this.#scraped += 1.6 * dt;
        this.#torn -= dt;
        if (this.#torn <= 0) {
          this.#torn = 0.03;
          this.events.push({ type: 'graze', point: this.touched.clone(), normal: n.clone(), into: max(into, 0), speed: f.speed, part });
        }
        if (this.#scraped > 0.6) return this.#crash('snow', into, n, part);
      }
    }
    if (f.air < 60) {
      if (this.solid) for (const b of BODY) {
        if (b[4] === 'hip') continue;
        p.set(b[0], b[1], b[2]).applyQuaternion(this.pose.q).add(pos);
        if (!this.solid(p.x, p.y, p.z, b[3], HIT)) continue;
        n.set(HIT.nx, HIT.ny, HIT.nz);
        const into = -vel.dot(n);
        this.touched.copy(p);
        // A glove or a boot that only brushes past gives; everything else at this speed does not.
        if (into > (b[4] === 'hand' || b[4] === 'foot' ? 7 : 2.4)) return this.#crash(HIT.material === 'wood' ? 'tree' : HIT.material === 'rock' ? 'rock' : 'wall', into, n, b[4]);
        if (into <= 0) continue;
        vel.addScaledVector(n, 1.1 * into);
        pos.addScaledVector(n, HIT.depth);
        this.events.push({ type: 'knock', point: p.clone(), normal: n.clone(), speed: into, part: b[4], material: HIT.material });
      }
      const forest = this.forest(), bough = forest?.touch && forest.touch(q.copy(pos).setY(pos.y - 0.9), 0.3);
      if (bough) {
        const deep = clamp(bough.depth, 0, 2);
        vel.multiplyScalar(exp(-(chute ? 1.2 : 0.75) * deep * dt));
        this.#scraped += (0.7 + deep) * 1.1 * dt;
        this.events.push({ type: 'bough', tree: bough.index, deep, trunk: bough.trunk, normal: { x: bough.nx, z: bough.nz } });
        if (this.#scraped > 0.55) return this.#crash('tree', f.speed * 0.4, n.set(bough.nx, 0.2, bough.nz).normalize(), 'chest');
      }
    }
    const r = this.ropes()?.near(pos, 0.45, ROPE); // at any height: a cable car hangs higher over a valley than one thinks
    return r ? this.#crash('wall', max(4, -vel.dot(n.set(r.nx, r.ny, r.nz))), n, 'chest') : null;
  }
  touched = V();
  #stand(into, chute) {
    const { pos, vel, heading } = this.flight;
    this.events.push({ type: 'land', into, speed: hypot(vel.x, vel.z), chute });
    return { type: 'land', pos: V().copy(pos), vel: V().copy(vel), yaw: heading, hop: !chute, into };
  }
  #crash(cause, into, normal, part) {
    const f = this.flight, e = { point: this.touched.clone(), normal: normal.clone(), speed: max(into, 1), force: 80 * max(into, 1), part, material: cause === 'tree' ? 'wood' : cause === 'snow' ? 'piste' : cause };
    if (cause !== 'snow') this.touched.copy(f.pos), e.point.copy(f.pos);
    this.events.push({ type: 'crash', cause, into, speed: f.speed });
    // What stands in his way has taken what he had against it.
    const vel = V().copy(f.vel);
    if (cause !== 'snow' && into > 0) vel.addScaledVector(normal, into);
    return { type: 'crash', vel, cause, contact: cause === 'snow' ? null : e };
  }
  /** How close all of it is, once a picture: for the lens, the wind in his ears and the small count of metres. */
  #close(dt) {
    const f = this.flight, v = f.speed, clear = max(f.air * this.ground.normal(f.pos.x, f.pos.z, n).y - 0.3, 0), P = this.#pass;
    let near = clear, side = 0;
    const t = f.air < 60 ? trunk(this.forest(), f.pos, 9, TREE) : null, r = this.ropes()?.near(f.pos, 9, ROPE), o = t && (!r || t.far < r.far) ? t : r;
    if (o) {
      const across = o.nx * cos(f.heading) + o.nz * sin(f.heading);
      if (o.far < near) (near = o.far), (side = -across);
      // The moment it is beside him it comes no nearer: that is when one hears it go by.
      if (o.far > P.far + 0.02 && P.far < 5 && P.was >= P.far && v > 12) this.events.push({ type: 'pass', near: P.far, side: P.side, speed: v });
      P.was = P.far;
      P.far = o.far;
      P.side = -across;
    } else P.far = P.was = 99;
    // Rock and snow that stand beside him, not under him: how far it is to them on each side. Level ground is no wall, a hill he crosses is half of one. What comes and goes counts whole, what runs along with him for seconds less and less.
    const rx = cos(f.heading), rz = sin(f.heading), fast = soft(v, 10, 40);
    for (let i = 0; i < 2; i++) {
      let wall = 0;
      if (f.air < 60 && fast) for (const d of ASIDE) {
        const s = i ? d : -d, high = this.ground.height(f.pos.x + s * rx, f.pos.z + s * rz), rise = high - (f.pos.y - f.air);
        wall = max(wall, soft(hypot(d, max(f.pos.y - high, 0)), 15, 3) * soft(rise / d, 0.2, 1));
      }
      wall *= fast;
      this.#along[i] += (wall - this.#along[i]) * (1 - exp(-1.2 * dt));
      wall = max(wall - 0.7 * this.#along[i], 0);
      this.walls[i] += (wall - this.walls[i]) * (1 - exp(-(wall > this.walls[i] ? 14 : 6) * dt));
    }
    this.near = near;
    const suit = this.stage !== 'chute';
    const want = suit ? soft(near, 9, 1) * soft(v, 14, 36) : 0;
    this.skim += (want - this.skim) * (1 - exp(-(want > this.skim ? 9 : 3) * dt));
    this.beside += (side * want - this.beside) * (1 - exp(-6 * dt));
    if (suit && near < 6 && v > 18) (this.metres += v * dt), (this.away = 0), (this.best = max(this.best, this.metres));
    else if ((this.away = (this.away ?? 9) + dt) > 1.1) this.metres = 0;
  }
}

