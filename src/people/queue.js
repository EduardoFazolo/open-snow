// Who waits at the bottom of a lift: they come from the runs or from outside, stand in loose files before the gate, move up, and the front ones are those who sit
// on the next chair or get into the next cabin. Only numbers, like flow.js: nothing here draws. Where the files stand and which way leads there: src/resort/gates.js.
// Nobody comes into being in the picture: they start where nobody looks and walk or glide in. Far away (AWAKE) a queue rests, further away there is none.
import { share } from './flow.js';
const { sin, cos, atan2, min, max, hypot, round, floor, sqrt, PI } = Math;
const THERE = 480, GONE = 520, AWAKE = 240, // metres round the eye: they exist, they are let go, they move
  SLOW = 1.1, GLIDE = 2.6, WALK = 1.2; // m/s: moving up, coming on skis, on foot
const clamp = (v, a, b) => min(max(v, a), b), to = (v, goal, most) => v + clamp(goal - v, -most, most), turned = a => a - 2 * PI * round(a / (2 * PI));

/** The car that comes to `at` seconds of the lift's own way next, and in how many seconds. */
export function next(line, k, at, time) {
  const { every } = line, t = time + line.phase[line.shuttle ? 0 : k], left = (((at - t) % every) + every) % every;
  return { left, number: round((t - at + left) / every) };
}

export class Queue {
  people = [];
  /** at: a gate of gates.js. rnd: 0..1; somebody(rnd): what somebody is (flow.js); height(x, z); free(x, z): may one stand there; metres: of a pair of steps. */
  constructor(at, { rnd, somebody, height, free, metres = 1.286 }) {
    Object.assign(this, { at, rnd, somebody, height, free, metres, files: Array.from({ length: at.files }, () => []), pause: 0, number: null, ways: [] });
  }
  get waits() {
    return this.people.reduce((n, p) => n + (p.state === 'come' || p.state === 'wait'), 0);
  }
  empty() {
    for (const p of this.people) p.alive = false;
    this.people.length = 0;
    for (const f of this.files) f.length = 0;
    this.number = null;
  }
  #person(who, file, state, x, z, yaw) {
    const { at, rnd } = this, p = {
      ...who, alive: true, queue: this, foot: at.foot, load: at.foot, stand: floor(rnd() * 12), file, state, x, z, y: this.height(x, z), yaw, face: at.face + 0.24 * (rnd() - 0.5), v: 0, vx: 0, vy: 0, vz: 0, spin: 0, rest: 1, sits: false, hard: 0, phase: 0, clock: rnd() * 90,
      way: null, lazy: 0.25 + 0.9 * rnd(), late: 0, gx: 0, gz: 0, place: -1, far: 1e3,
    }; // prettier-ignore
    this.people.push(p);
    this.files[file].push(p);
    return p;
  }
  /** Everybody at their place at once: he is suddenly here, or it is another hour. */
  #fill(n) {
    const { at, rnd } = this;
    for (let i = 0; i < n; i++) {
      const file = this.#shortest(), row = this.files[file].length;
      if (row >= at.rows) break;
      const [x, z] = at.slot(row, file), p = this.#person(this.somebody(rnd), file, 'wait', x, z, at.face);
      (p.yaw = p.face), (p.place = row);
    }
  }
  #shortest() {
    let best = 0;
    this.files.forEach((f, i) => f.length < this.files[best].length && (best = i));
    return best;
  }
  /** Somebody who came down a run and is through takes a place here, if there is one. */
  take(p) {
    const { at } = this;
    if (at.foot || !this.on || this.waits >= this.wanted + 3) return false;
    const file = this.#shortest(), [x, z] = at.entry[0];
    if (this.files[file].length >= at.rows || hypot(x - p.x, z - p.z) > 60 || !this.#last(p.x, p.z) || !this.#open(p.x, p.z, x, z)) return false;
    const q = this.#person({ ski: p.ski, small: p.small, size: p.size, mirror: p.mirror, look: p.look }, file, 'come', p.x, p.z, p.yaw);
    (q.v = p.v), (q.vx = p.vx), (q.vy = p.vy), (q.vz = p.vz), (q.rest = p.rest), (q.y = p.y);
    q.way = [...at.entry, at.tail(file)];
    return true;
  }
  #open(x, z, X, Z) {
    const n = Math.ceil(hypot(X - x, Z - z) / 0.7);
    for (let i = 0; i < n; i++) if (!this.free(x + ((X - x) * i) / n, z + ((Z - z) * i) / n)) return false;
    return true;
  }
  /** Places from where one can come straight to the entry: found one direction a picture. */
  #look() {
    const { at, ways } = this, [x, z] = at.entry[0], k = (this.looked = (this.looked ?? -1) + 1), n = 24;
    if (k >= n) return;
    const a = at.away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.17, dx = sin(a), dz = -cos(a);
    let r = 0;
    while (r < 62 && this.free(x + dx * (r + 1), z + dz * (r + 1)) && Math.abs(this.height(x + dx * (r + 1), z + dz * (r + 1)) - this.height(x + dx * r, z + dz * r)) < 0.4) r++;
    for (let d = at.foot ? 5 : 8; d <= r; d += 6) ways.push([x + dx * d, z + dz * d]);
  }
  /** Nobody starts nearer than those who are already on their way, or they would have to get past each other. */
  #last(x, z) {
    const [X, Z] = this.at.entry[0], d = hypot(x - X, z - Z);
    return this.people.every(p => p.state !== 'come' || p.way?.length < this.at.entry.length + 1 || hypot(p.x - X, p.z - Z) < d - 2.5);
  }
  #come(eye, seen) {
    const { at, ways, rnd } = this;
    for (let tries = 0; tries < 5 && ways.length; tries++) {
      const [x, z] = ways[floor(rnd() * ways.length)];
      if (hypot(x - eye.x, z - eye.z) < 9 || (seen(x, z, this.height(x, z) + 1) && !at.veiled?.(eye, x, z)) || !this.#last(x, z)) continue;
      const file = this.#shortest();
      if (this.files[file].length >= at.rows) return;
      const [X, Z] = at.entry[0], p = this.#person(this.somebody(rnd), file, 'come', x, z, atan2(X - x, z - Z));
      p.v = at.foot ? WALK : 2, p.rest = 0;
      p.way = [...at.entry, at.tail(file)];
      return;
    }
  }
  /** time: the lift's own clock. riders: takes those who sit down on a chair. seen(x, z, y): is this place in the picture. */
  update(dt, eye, hour, time, seen, riders) {
    const { at } = this, { line } = at, d = hypot(at.x - eye.x, at.z - eye.z), jump = this.eye && hypot(eye.x - this.eye.x, eye.z - this.eye.z) > 200;
    this.eye = { x: eye.x, z: eye.z };
    if (d > (this.on ? GONE : THERE) || line.day) {
      if (this.on) this.empty();
      return void (this.on = this.awake = false);
    }
    this.wanted = round(share(hour) * at.files * at.rows * 0.85 * (this.much ?? 1));
    if (!this.on || jump || Math.abs(hour - this.hour) > 0.2) this.empty(), this.#fill(this.wanted);
    (this.on = true), (this.hour = hour);
    this.awake = d < AWAKE;
    for (const p of this.people) p.far = hypot(p.x - eye.x, p.z - eye.z);
    if (!this.awake) {
      // Those who were just moving are not left standing on the way of the chairs.
      for (const p of this.people) if (p.state === 'go' || p.state === 'in') p.alive = false;
      this.#sort();
      for (const p of this.people) p.vx = p.vy = p.vz = p.spin = 0;
      return void (this.number = null);
    }
    if (dt <= 0) return;
    this.#look();
    if ((this.pause -= dt) < 0 && this.waits < this.wanted) (this.pause = 0.7 + 1.6 * this.rnd()), this.#come(eye, seen);
    if (line.phase[0] !== this.phase) {
      // He has just got on himself, and all chairs moved so that one of them hangs where he sits: whoever stands ready waits for the next.
      if (this.phase !== undefined) for (const p of this.people) if (p.state === 'go') p.car = at.door ? 0 : next(line, 0, at.at, time).number;
      (this.phase = line.phase[0]), (this.number = null);
    }
    at.chair ? this.#chairs(time, riders) : this.#cabins(time);
    for (const f of this.files) f.forEach((p, i) => this.#step(p, i, dt, time));
    for (const p of this.people) if (p.state === 'go' || p.state === 'in') this.#step(p, 0, dt, time);
    this.#sort();
  }
  #sort() {
    if (this.people.every(p => p.alive)) return;
    this.people = this.people.filter(p => p.alive);
    this.files.forEach((f, i) => (this.files[i] = f.filter(p => p.alive)));
  }
  /** Who stands at the front and is ready. */
  #front(f) {
    const p = f[0];
    return p && p.state === 'wait' && p.place === 0 && p.v < 0.2 ? p : null;
  }
  #chairs(time, riders) {
    const { at, rnd } = this, { line } = at;
    if (at.door) {
      // Into the house, as many as a chair takes; from there the chairs come out with people.
      const { number } = next(line, 0, 0, time);
      for (const p of this.people) if (p.state === 'go' && !p.way) p.alive = false;
      if (this.number !== null && number !== this.number)
        for (const f of this.files) {
          const p = this.#front(f);
          if (p && rnd() < 0.7) f.shift(), (p.state = 'go'), (p.way = at.board(p.file)); // prettier-ignore
        }
      return void (this.number = number);
    }
    const car = next(line, 0, at.at, time);
    // It has just come from behind: whoever stands ready for it sits. Who came too late takes the next one.
    if (this.number !== null && car.number !== this.number) {
      const mine = this.people.filter(p => p.state === 'go' && p.car === this.number), sit = mine.filter(p => !p.way);
      if (sit.length) riders.take(line, this.number, sit), sit.forEach(p => (p.alive = false));
      for (const p of mine) if (p.alive) p.car = car.number;
    }
    this.number = car.number;
    for (const p of this.people) if (p.state === 'go') p.soon = !p.way && p.car === car.number && car.left < 0.4;
    // The next ones set off as late as they can and as early as they must, for this chair or already for the one behind it.
    const later = car.left < at.need, left = car.left + (later ? line.every : 0), number = car.number + later;
    if (this.sent === number || left > at.need + 1.6 || riders.taken(line, number)) return;
    const full = this.waits / max(this.wanted, 1);
    let seats = min(line.seats, floor(rnd() * (line.seats + 2)) + 1), group = [];
    for (const f of this.files) {
      const p = this.#front(f), wide = p?.ski || line.seats < 2 ? 1 : 2;
      if (!p || wide > seats || rnd() > 0.45 + 0.5 * full) continue;
      (seats -= wide), group.push([p, wide]);
    }
    if (!group.length) return;
    this.sent = number;
    const all = group.reduce((a, [, w]) => a + w, 0);
    let u = -all / 2;
    for (const [p, wide] of group) {
      p.across = (u + wide / 2) * 0.5 * at.up, (u += wide);
      this.files[p.file].shift();
      (p.state = 'go'), (p.late = 0), (p.car = number), (p.way = at.board(p.file, p.across)), (p.face = at.sits);
    }
  }
  #cabins(time) {
    const { at, rnd } = this, car = next(at.line, at.strand, at.at, time);
    if (this.number !== null && car.number !== this.number)
      for (const [i, f] of this.files.entries()) {
        const p = this.#front(f);
        if (!p || rnd() > 0.8) continue;
        f.shift(), (p.state = 'in'), (p.late = 0.7 * i), (p.car = this.number), (p.way = [at.gate(i)]);
      }
    this.number = car.number;
  }
  #step(p, i, dt, time) {
    const { at } = this;
    p.clock += dt;
    let top = p.state === 'come' ? (at.foot ? WALK : GLIDE) : p.state === 'go' ? (at.door ? 1.4 : 2.1) : p.state === 'in' ? 1.35 : at.foot ? 0.9 : SLOW, goal = p.face;
    if (p.state === 'wait' && p.place !== i && !p.way) {
      // One after the other, as in every queue: each sees the one before him go.
      if ((p.late -= dt) < 0) (p.place = i), (p.way = [at.slot(i, p.file)]), (p.late = p.lazy);
    }
    if (p.state === 'in' && (p.late -= dt) >= 0) top = 0;
    if (p.state === 'in' && !p.way) {
      // Into the cabin, wherever it has got to.
      const c = at.car(p.car, time), dx = c.x - p.x, dz = c.z - p.z, d = hypot(dx, dz);
      if (d < 0.7 || !c.here) return void (p.alive = false);
      const v = min(1.6, d / dt);
      this.#set(p, p.x + (dx / d) * v * dt, p.z + (dz / d) * v * dt, dt, atan2(dx, -dz));
      return;
    }
    let x = p.x - p.gx, z = p.z - p.gz;
    const sx = p.gx, sz = p.gz, back = 1 - min(1, 0.5 * dt);
    if (p.push > 0) p.push -= dt; else (p.gx *= back), (p.gz *= back);
    if (p.way) {
      let left = hypot(p.way[0][0] - x, p.way[0][1] - z);
      for (let k = 1; k < p.way.length; k++) left += hypot(p.way[k][0] - p.way[k - 1][0], p.way[k][1] - p.way[k - 1][1]);
      if (p.state === 'come' || p.state === 'wait') top = min(top, this.#room(p, atan2(p.way[0][0] - x, z - p.way[0][1])));
      const want = min(top, sqrt(2 * 1.1 * left) + 0.05);
      p.v = to(p.v, want, (want > p.v ? (p.state === 'go' ? 2.2 : 1.1) : 2.4) * dt);
      let go = p.v * dt;
      while (go > 0 && p.way) {
        const [X, Z] = p.way[0], d = hypot(X - x, Z - z);
        if (d > go) { (x += ((X - x) / d) * go), (z += ((Z - z) / d) * go); if (d > 0.12) goal = atan2(X - x, z - Z); go = 0; } // prettier-ignore
        else {
          (x = X), (z = Z), (go -= d), p.way.shift();
          if (!p.way.length) {
            p.way = null;
            if (p.state === 'come') (p.state = 'wait'), (p.place = -1), (p.late = 0);
          }
        }
      }
    } else p.v = 0;
    // What is still missing to the seat is made up on the chair: riders.js.
    this.#set(p, x + p.gx, z + p.gz, dt, goal + (p.way ? 0 : 0.12 * sin(p.clock * 0.23 + p.look)));
    if (hypot(p.gx - sx, p.gz - sz) > 1) p.gx = p.gz = 0;
  }
  /** How fast one may go without running into who is in front. */
  #room(p, yaw) {
    const gx = sin(yaw), gz = -cos(yaw), long = this.at.foot ? 0.62 : this.at.gap * 0.8;
    let most = 9;
    for (const q of this.people) {
      if (q === p || q.state === 'in') continue;
      const dx = q.x - p.x, dz = q.z - p.z, a = dx * gx + dz * gz, b = dz * gx - dx * gz;
      if (a <= 0 || a > long + 3 || Math.abs(b) > 0.42 || (q.state === 'come' && p.state === 'wait')) continue;
      most = min(most, max(0, (a - long) * 1.2));
    }
    return most;
  }
  #set(p, x, z, dt, goal) {
    const y = this.height(x, z), dx = x - p.x, dz = z - p.z, d = hypot(dx, dz);
    (p.vx = dx / dt), (p.vy = (y - p.y) / dt), (p.vz = dz / dt);
    (p.x = x), (p.y = y), (p.z = z);
    const by = clamp(turned(goal - p.yaw) * (1 - Math.exp(-5 * dt)), -2.6 * dt, 2.6 * dt);
    (p.yaw += by), (p.spin = by / dt);
    if (p.foot) {
      p.rest = to(p.rest, 1 - clamp(d / dt / 0.85, 0, 1) ** 0.6, 2.6 * dt);
      p.phase = (p.phase + d / (this.metres * p.size * max(1 - p.rest, 0.3))) % 1;
    } else p.rest = to(p.rest, p.soon || p.v > 1.3 ? 0 : 1, (p.soon ? 3 : 1.6) * dt);
  }
  /** Somebody (the player) runs into him from the side (x, z) points away from: he steps aside and lets him through. */
  shove(p, x, z) {
    if (p.state === 'go' || p.state === 'in') return;
    const gx = clamp(p.gx + x * 0.05, -0.4, 0.4), gz = clamp(p.gz + z * 0.05, -0.4, 0.4);
    if (!this.free(p.x + gx - p.gx, p.z + gz - p.gz)) return;
    p.x += gx - p.gx, p.z += gz - p.gz; // prettier-ignore
    (p.gx = gx), (p.gz = gz), (p.push = 2);
  }
}

/** All of them. */
export class Queues {
  close = [];
  on = true;
  much = 1; // see flow.js
  constructor(gates, more) {
    this.list = gates.filter(g => more.metres || !g.foot).map(g => new Queue(g, more));
    this.by = new Map(this.list.map(q => [q.at.line, q]));
  }
  /** Nobody waits any more, or they do again; the gates and signs stay. */
  want(on, much = 1) {
    if (on === this.on && much === this.much) return;
    this.on = on, this.much = much; // prettier-ignore
    this.close.length = 0;
    for (const q of this.list) q.empty(), (q.on = q.awake = false);
  }
  update(dt, eye, hour, time, seen, riders) {
    this.close.length = 0;
    if (!this.on) return;
    for (const q of this.list) {
      q.much = this.much;
      q.update(dt, eye, hour, time, seen, riders);
      if (q.on) for (const p of q.people) this.close.push(p);
    }
  }
  /** Do those who wait here fill this chair, so that nobody may already sit on it? s: metres along. Where nobody waits and somebody could see it, it stays empty too. */
  fills(line, s, d2) {
    if (!this.on) return false;
    const q = this.by.get(line);
    if (!q) return !!line.hall[0] && d2 < 70 ** 2 && s < 12; // a hall without a queue: nobody comes into being on a chair before his eyes
    if (q.at.door) return false;
    return s < q.at.sit + 6 && (q.awake || d2 < 200 ** 2);
  }
  take(p) {
    return this.list.some(q => q.awake && q.take(p));
  }
}
