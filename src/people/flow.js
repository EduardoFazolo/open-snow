// Where the other people are and what they do. Only numbers: nothing here draws or knows how anybody looks (that is crowd.js).
// A person follows a real run from its top to its end in linked turns, as fast as the slope makes them, rests at its edge now and then, goes on along
// the next run that leads on from there, and keeps clear of everybody. Only the people round the eye exist. Who has gone too far away, or has come to the
// end of the ways, starts again somewhere nobody is looking.
import { sizeOf } from './build.js';
const { sin, cos, tan, atan, atan2, abs, min, max, hypot, sign, round, floor, ceil, sqrt, exp, PI } = Math;
const STEP = 5, // metres between two points of a run
  REACH = 1600, // how far round the eye people exist
  THICK = 200, // from here on fewer and fewer: where he is they are met, far off they are only dots
  WIDEST = 13, // how far from the middle of a run they look for room
  LOVED = { novice: 1.1, easy: 1, intermediate: 0.7, advanced: 0.3, expert: 0.06 },
  LEAN = 0.62; // the lean of the painted turns, radians
const clamp = (v, a, b) => min(max(v, a), b), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), to = (v, goal, most) => v + clamp(goal - v, -most, most);

/** A share of the people that are out at an hour of the day. */
export const share = hour => soft(hour, 8.6, 10.2) * (1 - 0.25 * soft(hour, 11.9, 12.5) * (1 - soft(hour, 13.4, 14.2))) * (1 - 0.6 * soft(hour, 15.4, 16.6)) * (1 - soft(hour, 16.6, 17.4));

/** A line of points STEP metres apart, its corners rounded. */
export function even(pts) {
  const x = [], z = [];
  let left = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l = hypot(dx, dz);
    if (l < 1e-6) continue;
    for (; left < l; left += STEP) x.push(ax + (dx * left) / l), z.push(az + (dz * left) / l);
    left -= l;
  }
  for (let k = 0; k < 6; k++)
    for (const a of [x, z]) {
      let was = a[0];
      for (let i = 1; i < a.length - 1; i++) {
        const v = a[i];
        a[i] = 0.25 * was + 0.5 * v + 0.25 * a[i + 1];
        was = v;
      }
    }
  return { x: Float32Array.from(x), z: Float32Array.from(z), n: x.length };
}

export class Flow {
  people = [];
  /** height(x, z), free(x, z): is there groomed snow with nothing standing on it. rnd: 0..1.
   *  many: the most people at once; per: metres of run to each of them. */
  constructor({ pistes, height, free, rnd = Math.random, many = 300, per = 90 }) {
    Object.assign(this, { height, free, rnd, many, per });
    this.close = [];
    this.much = 1; // what the player wants of them, 0..1 (src/ui/choices.js)
    this.runs = [];
    for (const { pts, kind, level, area, name } of pistes) {
      const love = LOVED[level];
      if (kind !== 'downhill' || area || !love || pts.length < 2) continue;
      let long = 0;
      const box = [1e9, 1e9, -1e9, -1e9];
      pts.forEach(([x, z], i) => {
        if (i) long += hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
        box[0] = min(box[0], x), box[1] = min(box[1], z), box[2] = max(box[2], x), box[3] = max(box[3], z);
      });
      if (long > 160) this.runs.push({ pts, name, love, long, box, line: null });
    }
  }
  /** The points of a run, worked out when somebody first rides it. */
  line(run) {
    if (run.line) return run.line;
    let { pts } = run;
    if (this.height(...pts[0]) < this.height(...pts.at(-1))) pts = pts.slice().reverse();
    const l = (run.line = even(pts)), n = l.n;
    l.y = Float32Array.from(l.x, (x, i) => this.height(x, l.z[i]));
    l.left = new Float32Array(n).fill(NaN);
    l.right = new Float32Array(n).fill(NaN);
    // Where people like to stop: a few places along the edge, the same for everybody, so that they stand in twos and threes.
    l.rests = [];
    for (let s = 90 + 260 * this.rnd(); s < (n - 1) * STEP - 60; s += 240 + 420 * this.rnd()) l.rests.push({ s, side: this.rnd() < 0.5 ? -1 : 1, taken: [] });
    return l;
  }
  /** How far the run is free to the left and to the right of its middle here. */
  #room(l, i) {
    if (l.left[i] === l.left[i]) return;
    const a = max(i - 1, 0), b = min(i + 1, l.n - 1), dx = l.x[b] - l.x[a], dz = l.z[b] - l.z[a], d = hypot(dx, dz) || 1;
    for (const [side, out] of [[-1, l.left], [1, l.right]]) {
      let r = 0;
      while (r < WIDEST && this.free(l.x[i] - (dz / d) * side * (r + 1.7), l.z[i] + (dx / d) * side * (r + 1.7))) r += 1.7;
      out[i] = r;
    }
  }
  /** The place on the line of a run, s metres down: x, z, the way it goes (dx, dz), its fall, the room to both sides. */
  spot(l, s, o) {
    const u = clamp(s / STEP, 0, l.n - 1.001), i = floor(u), t = u - i, j = min(i + 2, l.n - 1), h = max(i - 1, 0);
    // The way it goes turns evenly from point to point, or everybody would swing round at the same corners.
    const ax = l.x[i + 1] - l.x[h], az = l.z[i + 1] - l.z[h], bx = l.x[j] - l.x[i], bz = l.z[j] - l.z[i], al = hypot(ax, az) || 1, bl = hypot(bx, bz) || 1;
    let dx = (ax / al) * (1 - t) + (bx / bl) * t, dz = (az / al) * (1 - t) + (bz / bl) * t;
    const d = hypot(dx, dz) || 1;
    o.x = l.x[i] + (l.x[i + 1] - l.x[i]) * t;
    o.z = l.z[i] + (l.z[i + 1] - l.z[i]) * t;
    o.dx = dx / d, o.dz = dz / d;
    o.fall = (l.y[h] - l.y[min(i + 3, l.n - 1)]) / ((min(i + 3, l.n - 1) - h) * STEP);
    // Far away nobody sees how much room there is, and measuring it for everybody at once held up the first picture for a tenth of a second.
    if (this.at && abs(o.x - this.at.x) + abs(o.z - this.at.z) > 600 && l.left[i] + l.left[i + 1] !== l.left[i] + l.left[i + 1]) return (o.left = o.right = 4), o;
    this.#room(l, i), this.#room(l, i + 1);
    o.left = min(l.left[i], l.left[i + 1]), o.right = min(l.right[i], l.right[i + 1]);
    return o;
  }
  #o = {};
  /** Somebody new, anywhere on the runs round the eye. ok(x, z): may they appear there. */
  #new(p, eye, ok) {
    for (let tries = 0; tries < 14; tries++) {
      let pick = this.rnd() * this.sum, run = null;
      for (const r of this.near) if ((pick -= r.long * r.love) <= 0) { run = r; break; }
      if (!run) return false;
      const l = this.line(run), s = this.rnd() * ((l.n - 1) * STEP - 30), o = this.spot(l, s, this.#o);
      const d = hypot(o.x - eye.x, o.z - eye.z);
      if (d > REACH || this.rnd() > THICK / d || !ok(o.x, o.z)) continue;
      const { rnd } = this;
      this.#person(p, { run, l, s, x: o.x, z: o.z, tx: o.x, tz: o.z, ...this.somebody(rnd) });
      p.v = this.#speed(p, o);
      p.off = p.lane * (p.lane < 0 ? o.left : o.right);
      // Some are already standing at a place to rest.
      const r = l.rests.find(r => abs(r.s - s) < 90);
      if (r && rnd() < 0.4 && this.#take(p, r)) (p.s = p.seat.s), (p.v = 0), (p.state = 'rest'), (p.wait = 5 + 60 * rnd()), (p.rest = 1), (p.off = p.seat.off(this.spot(l, p.s, this.#o)));
      return true;
    }
    return false;
  }
  /** What somebody is, wherever they are. */
  somebody(rnd) {
    const small = rnd() < 0.12;
    const ski = small || rnd() < 0.66, chance = rnd(), mirror = rnd() < 0.3 ? -1 : 1, look = floor(rnd() * 1e6);
    return { ski, small, size: small ? 0.7 + 0.14 * chance : sizeOf(look, chance), mirror, look };
  }
  #person(p, is) {
    const { rnd } = this, { small } = is;
    return Object.assign(p, {
      alive: true, phase: rnd() * 2 * PI, off: 0, lane: 0.8 * (2 * rnd() - 1), dodge: 0, wary: 0, swing: 0, big: 0, gx: 0, gz: 0, // gx, gz: what is still missing to the line of the next run
      pace: (small ? 0.6 : 0.72) + 0.4 * rnd(), beat: (small ? 4.4 : 3.9) + 2 * rnd(), wide: 0.42 + 0.3 * rnd(), // seconds for a pair of turns, how far they point across
      deep: 0.45 + 0.65 * rnd() ** 1.6, // only a few lay themselves right down into a turn
      lazy: rnd(), state: 'ride', wait: 0, rest: 0, sits: false, seat: null, vx: 0, vy: 0, vz: 0, owed: 0, yaw: 0, hard: 0, spin: 0, turn: 1, fresh: true, gone: undefined, // gone: the slope under him (crowd.js), or he keeps that of whoever he takes the place of and stands crooked
    }, is);
  }
  #speed(p, o) {
    return p.pace * clamp(3.4 + 33 * o.fall, 2.6, 14.5);
  }
  /** A place in the group at a spot to rest: each stands two metres below the next. */
  #take(p, r) {
    let k = 0;
    while (r.taken[k]) k++;
    if (k > 4) return false;
    r.taken[k] = p;
    p.seat = { r, k, s: r.s + k * 2.1 + 0.5 * this.rnd(), off: o => (r.side < 0 ? -max(o.left - 1.2, 1) : max(o.right - 1.2, 1)) + 0.7 * sin(k * 2.4) };
    return true;
  }
  #leave(p) {
    if (p.seat) p.seat.r.taken[p.seat.k] = null;
    p.seat = null;
  }
  /** Another run that leads on from the end of this one, and where on it. */
  #onward(p) {
    const { l } = p;
    l.next ??= this.#from(l.x[l.n - 1], l.z[l.n - 1], p.run);
    return l.next.length ? l.next[floor(this.rnd() * l.next.length)] : null;
  }
  /** The runs that pass within 30 m of here and go on for a while, and where on them. */
  #from(x, z, not) {
    return this.runs.flatMap(run => {
      const b = run.box;
      if (run === not || x < b[0] - 30 || x > b[2] + 30 || z < b[1] - 30 || z > b[3] + 30) return [];
      const m = this.line(run);
      let best = 30, at = -1;
      for (let i = 0; i < m.n; i++) { const d = hypot(m.x[i] - x, m.z[i] - z); if (d < best) (best = d), (at = i); }
      return at >= 0 && (m.n - at) * STEP > 120 ? [{ run, s: at * STEP }] : [];
    });
  }
  /** Somebody gets off a lift: they glide clear of the chair and on to a run that begins there. door: remembers which runs those are. */
  arrive(who, x, y, z, yaw, v, door) {
    if (!this.much) return;
    door.next ??= this.#from(x, z);
    if (!door.next.length) return;
    const { rnd } = this, { run, s } = door.next[floor(rnd() * door.next.length)], p = this.people.find(p => !p.alive) ?? this.people[this.people.push({}) - 1];
    this.#person(p, { ...who, run, l: this.line(run), s, x, z, tx: x, ty: y, tz: z, y, yaw, v, state: 'off', rest: 1, sits: true, gone: [0, 0], fresh: false, wait: 0.9 + 0.6 * rnd(), gy: y - this.height(x, z) });
  }
  /** On the way from the lift to the run: straight on at first, then round to where it goes down. */
  #off(p, dt) {
    const o = this.spot(p.l, p.s + 12, this.#o);
    p.wait -= dt;
    const goal = p.wait > 0 ? p.yaw : atan2(o.x - p.x, p.z - o.z), swung = clamp(1.6 * turned(goal - p.yaw), -1.2, 1.2) * dt;
    p.v = to(p.v, 2.8, 0.9 * dt);
    p.yaw += swung, p.spin = dt > 0 ? swung / dt : 0;
    p.gy = to(p.gy, 0, 1.2 * dt);
    p.rest = to(p.rest, 0, 1.5 * dt);
    if (!p.rest) p.sits = false;
    const x = p.x + sin(p.yaw) * p.v * dt, z = p.z - cos(p.yaw) * p.v * dt, y = this.height(x, z) + p.gy, q = this.spot(p.l, p.s, this.#o), dx = x - q.x, dz = z - q.z;
    if (dt > 0) (p.vx = (x - p.x) / dt), (p.vy = (y - p.y) / dt), (p.vz = (z - p.z) / dt);
    p.x = p.tx = x, p.y = p.ty = y, p.z = p.tz = z;
    p.s = max(p.s + dx * q.dx + dz * q.dz, 0);
    p.off = dz * q.dx - dx * q.dz;
    if (p.wait < 0 && !p.sits && abs(p.off) < 3 && abs(turned(atan2(q.dx, -q.dz) - p.yaw)) < 0.5) (p.state = 'ride'), (p.phase = p.off > 0 ? PI / 2 : -PI / 2), (p.big = 0), (p.gy = 0);
  }
  /** More or fewer people, at once: as if he had just come here. */
  want(much) {
    if (much === this.much) return;
    this.much = much;
    this.at = null;
  }
  /** eye: { x, z }; me: the rider or walker, { x, z, vx, vz }, or null; hour of the day; seen(x, z, y): is this place in the picture. moved: the eye is suddenly elsewhere. */
  update(dt, eye, me, hour, seen) {
    if (!this.much) {
      if (this.people.length) for (const p of this.people) this.#leave(p), (p.alive = false);
      return void (this.people.length = this.close.length = 0);
    }
    const far = this.at ? hypot(eye.x - this.at.x, eye.z - this.at.z) : 1e9, jump = far > 600;
    if (far > 150) {
      this.near = this.runs.filter(({ box: b }) => hypot(max(b[0] - eye.x, 0, eye.x - b[2]), max(b[1] - eye.z, 0, eye.z - b[3])) < REACH);
      this.sum = this.near.reduce((a, r) => a + r.long * r.love, 0);
      this.at = { x: eye.x, z: eye.z };
    }
    const wanted = round(share(hour) * this.much * min(this.many, this.sum / this.per));
    if (jump) for (const p of this.people) this.#leave(p), (p.alive = false);
    // Somewhere else at once: everybody may already be there, only not right in front of him. Else they come out of sight.
    const ok = jump ? (x, z) => hypot(x - eye.x, z - eye.z) > 28 : (x, z) => { const d = hypot(x - eye.x, z - eye.z); return d > 1300 || (d > 260 && !seen(x, z, this.height(x, z) + 1)); };
    let living = 0, room = jump ? 1e9 : 3;
    for (const p of this.people) living += p.alive;
    for (let i = 0; living < wanted && room > 0 && i < this.many; i++) {
      const p = (this.people[i] ??= { alive: false });
      if (!p.alive) room--, (living += this.#new(p, eye, ok));
    }
    this.close = [];
    for (const p of this.people) {
      if (!p.alive) continue;
      const d = (p.far = hypot(p.x - eye.x, p.z - eye.z)), here = d < 260;
      if (d > REACH + 250 || (living > wanted && (d > 90 || !wanted) && !seen(p.x, p.z, p.y))) { this.#leave(p), (p.alive = false), living--; continue; }
      if (here) this.close.push(p);
      // Far away every fourth picture is enough: in between they go straight on.
      if (!here && !jump && !p.fresh && (p.look + (this.n ?? 0)) & 3) { (p.owed += dt), (p.x += p.vx * dt), (p.y += p.vy * dt), (p.z += p.vz * dt); continue; }
      this.#step(p, dt + (p.owed ?? 0), seen);
      p.owed = 0;
    }
    this.n = (this.n ?? 0) + 1;
    if (dt > 0) this.#apart(dt, me);
  }
  #step(p, dt, seen) {
    if (p.state === 'off') return this.#off(p, dt);
    const { rnd } = this, l = p.l, o = this.spot(l, p.s, this.#o), end = (l.n - 1) * STEP;
    // ---- what they are about to do
    let want = this.#speed(p, o);
    if (p.state === 'ride') {
      const r = l.rests.find(r => r.s > p.s + 1.2 * p.v && r.s < p.s + 1.2 * p.v + 6 + p.v * dt);
      if (r && r !== p.last && !p.dodge) { p.last = r; if (rnd() < 0.1 + 0.3 * p.lazy) this.#take(p, r) && (p.state = 'stop'); }
      if (p.s > end - 4) {
        const next = this.#onward(p);
        if (next) {
          // Over to the next run from where they are: how far they are beside its middle is what they still have to come across.
          const x = p.tx, z = p.tz;
          p.run = next.run, p.l = this.line(next.run), p.s = next.s, p.last = null;
          let q = this.spot(p.l, p.s, this.#o), dx = x - q.x, dz = z - q.z;
          p.s = clamp(p.s + dx * q.dx + dz * q.dz, 0, (p.l.n - 1) * STEP);
          q = this.spot(p.l, p.s, this.#o), dx = x - q.x, dz = z - q.z;
          p.off = -dx * q.dz + dz * q.dx - p.swing;
          p.gx = dx - -q.dz * (p.off + p.swing), p.gz = dz - q.dx * (p.off + p.swing);
          return this.#step(p, dt, seen);
        }
        p.state = 'end';
      }
    }
    if (p.state === 'stop') {
      const left = p.seat.s - p.s;
      want = left > 0.2 ? min(want, sqrt(2 * 1.7 * left) + 0.25) : 0;
      if (left < 0.4 && p.v < 0.8) (p.state = 'rest'), (p.wait = 12 + 70 * rnd());
    } else if (p.state === 'rest') {
      want = 0;
      if ((p.wait -= dt) < 0) this.#leave(p), (p.state = 'ride'), (p.lane = 0.8 * (2 * rnd() - 1));
    } else if (p.state === 'end') {
      want = p.s > end - 1 ? 0 : min(want, sqrt(2 * 1.5 * max(end - p.s, 0)) + 0.3);
      // The way ends here, at a lift or a hut. Somebody who is watched stays standing.
      if (p.far > 90 && !seen(p.x, p.z, p.y)) return void (p.alive = false);
      if (p.v < 1.5 && this.lift?.(p)) return void (p.alive = false); // on to the queue there (queue.js)
    }
    // ---- speed, and the turns
    p.v = to(p.v, want, (want > p.v ? 1.3 : 2.6) * dt);
    const v = p.v, going = soft(v, 1, 4), wide = max((o.left + o.right) / 2 - 1.2, 0.3), middle = (o.right - o.left) / 2;
    const beat = p.beat * (1 + 0.5 * (1 - going)), k = (2 * PI) / max(v * beat, 6); // turns to the metre
    const big = p.state === 'stop' || p.state === 'end' ? 0.45 : 1, most = min(p.wide * big, 1.1), reach = min(most / k, 0.75 * wide) * (1 - 0.7 * p.wary);
    p.wary *= exp(-0.9 * dt);
    p.big = p.fresh ? reach * going : to(p.big, reach * going, (0.6 + 0.2 * v) * dt); // metres to each side
    const slant = p.big * k * cos(p.phase), ahead = v / sqrt(1 + slant * slant);
    p.phase = (p.phase + k * ahead * dt) % (2 * PI);
    p.s = min(p.s + ahead * dt, end);
    // ---- where on the run: their own lane, further aside to let somebody by, the edge to rest
    let lane = p.seat ? p.seat.off(o) : middle + p.lane * max(wide - p.big, 0);
    lane = clamp(lane + p.dodge, -o.left + 0.6, o.right - 0.6);
    const quick = 0.35 + 0.16 * v + 1.2 * min(abs(p.dodge), 1), was = p.off;
    p.off += clamp((lane - p.off) * (1 - exp(-(p.seat ? 1.1 : 0.6 + 1.4 * p.wary) * dt)), -quick * dt, quick * dt) + clamp(sign(lane - p.off) * 0.05 * dt, -abs(lane - p.off), abs(lane - p.off)) * +!p.seat;
    p.dodge *= exp(-0.7 * dt);
    const q = this.spot(p.l, p.s, this.#o), side = p.off + (p.swing = p.big * sin(p.phase));
    const gap = hypot(p.gx, p.gz), less = gap > 0.01 ? max(1 - ((0.25 * v + 0.3) * dt) / gap, 0) : 0;
    p.gx *= less, p.gz *= less;
    const x = q.x - q.dz * side + p.gx, z = q.z + q.dx * side + p.gz, y = this.height(x, z);
    if (dt > 0 && !p.fresh) (p.vx = (x - p.tx) / dt), (p.vy = (y - p.ty) / dt), (p.vz = (z - p.tz) / dt);
    p.x = p.tx = x, p.y = p.ty = y, p.z = p.tz = z;
    p.clock = (p.clock ?? 0) + dt;
    // ---- which way they point: along their way while they move, across the slope when they stand
    const run = atan2(q.dx, -q.dz), drift = dt > 0 ? (p.off - was) / dt : 0, along = run + atan(slant + drift / max(ahead, 1.5));
    p.rest = to(p.rest, v < 0.9 ? 1 : 0, 1.6 * dt);
    const across = p.seat ? -sign(p.seat.r.side) : p.lane < 0 ? 1 : -1, stand = run + across * (p.state === 'end' ? 0.5 : 1.25), goal = along + turned(stand - along) * soft(2.6 - v, 0, 2.2);
    const swung = p.fresh ? 0 : clamp(turned(goal - p.yaw), -3.4 * dt, 3.4 * dt);
    p.yaw = p.fresh ? goal : p.yaw + swung;
    p.spin = dt > 0 ? swung / dt : 0;
    if (p.fresh) (p.vx = v * sin(goal)), (p.vz = -v * cos(goal)), (p.vy = this.height(x + p.vx * 0.1, z + p.vz * 0.1) * 10 - y * 10);
    // How hard they lean: what the bend and the speed ask for.
    const lean = atan((v * v * p.big * k * k) / 9.81) / LEAN;
    p.hard = p.fresh ? min(lean, p.deep) : to(p.hard, min(lean, p.deep), 1.5 * dt);
    p.fresh = false;
  }
  /** Somebody ran into him, from the side (x, z) points away from. */
  shove(p, x, z) {
    const o = this.spot(p.l, p.s, this.#o);
    p.v *= 0.93;
    p.dodge = clamp(p.dodge + (-x * o.dz + z * o.dx) * 0.35, -4, 4);
  }
  /** Nobody rides into anybody. Who comes from behind goes round; the rider from the game is let through by everyone. */
  #apart(dt, me) {
    const c = this.close;
    for (const p of c) {
      const gx = sin(p.yaw), gz = -cos(p.yaw);
      for (const q of c) {
        if (q === p) continue;
        const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
        if (d2 > 200) continue;
        const ahead = dx * gx + dz * gz, beside = -dx * gz + dz * gx;
        if (ahead > 0 && ahead < 3 + 1.1 * p.v && abs(beside) < 2 && !p.seat) (p.dodge -= (beside >= 0 ? 1 : -1) * 4 * dt), p.v > q.v && (p.v -= 3 * dt);
        if (d2 < 1.7 && !p.seat) (p.dodge -= (beside >= 0 ? 1 : -1) * 6 * dt), (p.v = max(p.v - 2 * dt, 0.6));
      }
      if (!me) continue;
      const dx = p.x - me.x, dz = p.z - me.z, d = hypot(dx, dz);
      if (d > 45) continue;
      // Judged by the way they go as a whole, not by the turn they are in just now: that one changes sides, and would lead them across right in front of him.
      const o = this.spot(p.l, p.s, this.#o), wx = p.v * o.dx - me.vx, wz = p.v * o.dz - me.vz, w2 = wx * wx + wz * wz, t = w2 > 0.2 ? clamp(-(dx * wx + dz * wz) / w2, 0, 2.6) : 0, mx = dx + wx * t, mz = dz + wz * t, miss = hypot(mx, mz);
      if (miss > 3.6 || (t === 0 && d > 3.2)) continue;
      // To the side on which they would pass each other anyway, as people do. Seen from their run: right is up in `off`.
      const away = -mx * o.dz + mz * o.dx;
      // From where they are: on the way back to their lane the two would cancel out, and they would stay right in his way.
      if (p.wary < 0.3) p.lane = clamp((p.off + p.swing - (o.right - o.left) / 2) / max((o.left + o.right) / 2 - 1.2 - 0.3 * p.big, 0.5), -1, 1), p.dodge = 0;
      p.wary = 1;
      p.dodge = clamp(p.dodge + (away >= 0 ? 1 : -1) * (3.8 - miss) * 5.5 * dt, -5, 5);
      if (p.state === 'rest' && miss < 1.4 && t < 1.2 && w2 > 9) this.#leave(p), (p.state = 'ride');
    }
  }
}
const turned = a => a - 2 * PI * round(a / (2 * PI));
