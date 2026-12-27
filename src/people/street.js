// The people in the village: where they walk and stand. Only numbers, like flow.js: nothing here draws or knows how anybody looks.
// The ways are the edges of the real roads: the line where the road map (roads_4m.rg8) fades out runs along both sides of every street, round every corner
// and round every square. From it each point looks towards the street for the first strip that is free of houses, heaps, cars, lamps and trees; there they
// walk, alone, in twos and threes. Where a pavement runs beside the street (src/snow/ways.js), or a trodden path behind the bank of the plough, the way is moved onto it. A step is as long as it was baked, so the legs turn as fast as the way goes by and no foot slides.
import { sizeOf } from './build.js';
import { Errands, crossings } from './errands.js';
const { sin, cos, atan2, abs, min, max, hypot, sign, round, floor, ceil, sqrt, exp, PI } = Math;
const STEP = 1.5, // metres between two points of a way
  PART = 16, // points of a way that are looked at together
  LEVEL = 0.3, // of the road map: just beside the ploughed street
  REACH = 250, GONE = 285, // metres round the eye: they exist, they are let go
  LOOK = 4.4, FINE = 0.4, // how far into the street a point looks for room, in steps of
  EASE = 0.36, WIDE = 2.4, // how fast the strip they walk in may move aside, metres a point; how wide it is at most
  BESIDE = 0.74; // metres between two who walk side by side
const clamp = (v, a, b) => min(max(v, a), b), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), to = (v, goal, most) => v + clamp(goal - v, -most, most), turned = a => a - 2 * PI * round(a / (2 * PI));

/** A share of the people that are in the streets at an hour of the day: to the lifts, home and to the shops, home late. Nobody at three at night. */
export const out = hour => max(soft(hour, 6.6, 8.4) * (1 - 0.6 * soft(hour, 10, 11.2)), 0.4 * soft(hour, 9.5, 10.5) * (1 - soft(hour, 19, 23.2)), 0.55 * soft(hour, 11.7, 12.4) * (1 - soft(hour, 13.6, 14.6)), soft(hour, 14.8, 16) * (1 - 0.45 * soft(hour, 18.8, 20.5)) * (1 - 0.65 * soft(hour, 20.5, 22.5)) * (1 - soft(hour, 22.7, 24)));
/** How many of them carry skis or a board. */
export const loaded = hour => 0.72 * soft(hour, 7.4, 8.4) * (1 - 0.75 * soft(hour, 10, 11.5)) * (1 - soft(hour, 14, 15.5)) + 0.45 * soft(hour, 14.6, 15.8) * (1 - soft(hour, 17.2, 18.4));

/** Out of the road map (two bytes a cell, the first is the road) all that the village needs, so that the map itself can go: lines, the edges of all roads near one of these lamps, points
 *  STEP metres apart, the street always at the same side, (-dz, dx) of the way they go; way(x, z): how much road there is, 0..1. */
export function roads({ data, w, h, west, north, size = 4 }, lamps) {
  const across = ceil(w / 16), near = new Uint8Array(across * ceil(h / 16)), next = new Map(), L = LEVEL * 255, v = (i, j) => data[2 * (j * w + i)];
  for (let k = 0; k < lamps.length; k += 3) {
    const a = floor((lamps[k] - west) / size / 16), b = floor((lamps[k + 2] - north) / size / 16);
    for (let y = max(b - 1, 0); y <= min(b + 1, ceil(h / 16) - 1); y++) for (let x = max(a - 1, 0); x <= min(a + 1, across - 1); x++) near[y * across + x] = 1;
  }
  let blocks = 0;
  const kept = new Int32Array(near.length).fill(-1), cells = new Uint8Array(256 * near.reduce((a, v) => a + v, 0));
  // Every cell the line runs through gives a piece from one of its sides to another; a side is known by its number.
  for (let y = 0; y < near.length / across; y++)
    for (let x = 0; x < across; x++) {
      if (!near[y * across + x]) continue;
      const own = (kept[y * across + x] = 256 * blocks++);
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (16 * x + i < w && 16 * y + j < h) cells[own + 16 * j + i] = v(16 * x + i, 16 * y + j);
      for (let j = 16 * y; j < min(16 * y + 16, h - 1); j++)
        for (let i = 16 * x; i < min(16 * x + 16, w - 1); i++) {
          const c = [v(i, j) > L, v(i + 1, j) > L, v(i + 1, j + 1) > L, v(i, j + 1) > L];
          if (c[0] === c[1] && c[1] === c[2] && c[2] === c[3]) continue;
          const o = 2 * (j * w + i), side = [o, o + 3, o + 2 * w, o + 1]; // above, right, below, left
          for (let k = 0; k < 4; k++) if (c[k] && !c[(k + 1) % 4]) { let m = (k + 1) % 4; while (c[m] || !c[(m + 1) % 4]) m = (m + 1) % 4; next.set(side[k], side[m]); }
        }
    }
  const ends = new Set(next.values()), at = key => {
    const o = key >> 1, i = o % w, j = floor(o / w), a = v(i, j), b = key & 1 ? v(i, j + 1) : v(i + 1, j), t = (L - a) / (b - a);
    return [west + (i + 0.5 + (key & 1 ? 0 : t)) * size, north + (j + 0.5 + (key & 1 ? t : 0)) * size];
  };
  const lines = [], follow = (from, closed) => {
    const pts = [];
    let k = from;
    while (next.has(k)) { const n = next.get(k); next.delete(k); pts.push(at(k)); k = n; }
    pts.push(at(k));
    const l = line(pts, closed);
    if (l) lines.push(l);
  };
  for (const k of [...next.keys()]) if (!ends.has(k)) follow(k, false);
  for (const k of next.keys()) follow(k, true);
  return { lines, way: wayOf({ kept, cells, across, west, north, size }) };
}
/** A function of its own: written inside roads() it would keep the whole road map, 36 MB, alive. */
function wayOf({ kept, cells, across, west, north, size }) {
  const cell = (i, j) => { const o = kept[(j >> 4) * across + (i >> 4)]; return o === undefined || o < 0 ? 0 : cells[o + (j & 15) * 16 + (i & 15)]; };
  return (x, z) => {
    const a = (x - west) / size - 0.5, b = (z - north) / size - 0.5, i = floor(a), j = floor(b), s = a - i, t = b - j;
    return ((cell(i, j) * (1 - s) + cell(i + 1, j) * s) * (1 - t) + (cell(i, j + 1) * (1 - s) + cell(i + 1, j + 1) * s) * t) / 255;
  };
}
/** Even steps, corners rounded. */
function line(pts, closed) {
  let long = 0;
  for (let i = 1; i < pts.length; i++) long += hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const n = round(long / STEP) + (closed ? 0 : 1);
  if (long < 45) return null;
  const step = long / (closed ? n : n - 1), x = new Float32Array(n), z = new Float32Array(n);
  let left = 0, o = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, d = hypot(dx, dz);
    if (!d) continue;
    for (; left < d && o < n; left += step) (x[o] = ax + (dx * left) / d), (z[o++] = az + (dz * left) / d);
    left -= d;
  }
  for (; o < n; o++) (x[o] = pts.at(-1)[0]), (z[o] = pts.at(-1)[1]);
  for (let k = 0; k < 9; k++)
    for (const a of [x, z]) {
      const first = a[0];
      let was = closed ? a[n - 1] : a[0];
      for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) { const v = a[i]; a[i] = 0.25 * was + 0.5 * v + 0.25 * (i + 1 < n ? a[i + 1] : first); was = v; }
    }
  // base, wide: from where and how far they may walk, metres into the street; not looked at yet: NaN; no way through: wide < 0
  return { x, z, n, closed, step, base: new Float32Array(n).fill(NaN), wide: new Float32Array(n).fill(NaN), done: new Uint8Array(ceil(n / PART)) };
}

/** Moves the ways onto the pavement beside them, else onto the path trodden behind the bank. paved(x, z), trod(x, z): metres inside one, below 0 beside it, -99 far from any. Where it ends they come back to the street's edge at a slant. */
export function onto(lines, paved, trod = () => -99) {
  for (const l of lines) {
    const { x, z, n } = l, by = new Float32Array(n), firm = new Uint8Array(n), dx = new Float32Array(n), dz = new Float32Array(n), next = i => (l.closed ? (i + n) % n : clamp(i, 0, n - 1));
    let was = -3, any = false;
    for (let i = 0; i < n; i++) {
      const a = next(i - 1), b = next(i + 1), d = hypot(x[b] - x[a], z[b] - z[a]) || 1;
      (dx[i] = (x[b] - x[a]) / d), (dz[i] = (z[b] - z[a]) / d);
      let at = null;
      // The middle of it: how deep inside, here and a step on and back, or a pavement that only crosses would count.
      const deep = t => { const X = x[i] - dz[i] * t, Z = z[i] + dx[i] * t, d = on(X, Z); return d < 0.3 ? -1 : min(d, on(X + 1.2 * dx[i], Z + 1.2 * dz[i]), on(X - 1.2 * dx[i], Z - 1.2 * dz[i])); };
      let top = -9, on = paved, kind = 1;
      const look = t => { const d = deep(t), good = d - 0.12 * abs(t - was); if (d > 0.3 && good > top) (top = good), (at = t); };
      if (paved(x[i], z[i]) !== -99) for (let t = -8; t <= 2; t += 0.8) look(t);
      if (at === null && trod(x[i], z[i]) !== -99) { (on = trod), (kind = 2); for (let t = -6; t <= 2; t += 0.8) look(t); }
      if (at === null) continue;
      for (const e of [0.4, 0.2, 0.1]) { const m = at; look(m - e), look(m + e); }
      (was = at), (by[i] = at - 0.8), (firm[i] = kind), (any = true);
    }
    if (!any) continue;
    // One place alone is no path, only the corner of one that crosses: going there and back again is a hop.
    for (let i = 0; i < n; i++) if (firm[i] && !firm[next(i - 1)] && !firm[next(i + 1)]) firm[i] = by[i] = 0;
    const back = [...by];
    for (const d of [1, -1]) {
      let v = 0;
      for (let k = 0; k < (l.closed ? 2 * n : n); k++) { const i = d > 0 ? k % n : n - 1 - (k % n); if (firm[i]) v = by[i]; else { v = to(v, 0, 0.45); if (abs(v) > abs(back[i])) back[i] = v; } }
    }
    for (let i = 0; i < n; i++) (x[i] -= dz[i] * back[i]), (z[i] += dx[i] * back[i]);
    l.firm = firm;
  }
}

export class Street {
  people = [];
  close = [];
  groups = [];
  /** roads: what roads() made; height(x, z); free(x, z): may somebody stand there. doors: { x, z, dx, dz } with the way out of it; spots: { x, z, r } where people
   *  stand about, r metres round; gates: [x, z] of the lifts; panes: { x, z, dx, dz } shop windows (errands.js). paved(x, z), trod(x, z): as in onto(). metres: of one pair of steps. */
  constructor({ roads, height, free, paved, trod, doors = [], spots = [], gates = [], panes = [], rnd = Math.random, many = 60, per = 34, metres = 1.286 }) {
    if (paved) onto(roads.lines, paved, trod);
    Object.assign(this, { way: roads.way, lines: roads.lines, height, free, doors, spots, gates, rnd, many, per, metres });
    this.errands = new Errands({ free, rnd, close: this.close, spot: this.spot.bind(this), across: this.#across.bind(this), nearest: this.#nearest.bind(this), open: this.#open.bind(this), over: this.#over.bind(this), set: this.#set.bind(this), stay: this.#stay.bind(this) }, panes, paved ? crossings(roads.lines, paved, roads.way) : []);
    this.parts = this.lines.flatMap(l => Array.from(l.done, (_, k) => { const i = min(k * PART + PART / 2, l.n - 1); return { l, k, x: l.x[i], z: l.z[i] }; }));
  }
  /** Where one can walk along this part of a way. */
  #see({ l, k }) {
    if (l.done[k]) return;
    l.done[k] = 1;
    const { n } = l, M = 7, N = min(PART, n - k * PART), lo = [], hi = [], o = {};
    for (let a = -2 * M; a < 2 * (N + M); a++) {
      // Between two points once more, or a lamp could stand there and nobody saw it.
      this.spot(l, l.closed ? (k * PART + a / 2) * l.step : clamp(k * PART + a / 2, 0, n - 1) * l.step, o);
      const firm = l.firm?.[l.closed ? (k * PART + (a >> 1) + n) % n : clamp(k * PART + (a >> 1), 0, n - 1)];
      let from = -1, till = -1, top = 0;
      for (let t = 0; t <= LOOK; t += FINE) {
        const x = o.x - o.dz * t, z = o.z + o.dx * t, r = this.way(x, z);
        if (firm && t > 1.7 && from >= 0) break; // they stay on the pavement
        if (r < top - 0.02) break; // over the middle of the street: that side belongs to the others
        top = r;
        if (this.free(x, z)) { if (from < 0) from = t; till = t; } else if (from >= 0) { if (till - from > 0.3) break; from = -1; }
      }
      if (a & 1) (lo[lo.length - 1] = lo.at(-1) < 0 || from < 0 ? -1 : max(lo.at(-1), from)), (hi[hi.length - 1] = min(hi.at(-1), from < 0 ? -1 : till));
      else lo.push(from), hi.push(from < 0 ? -1 : till);
    }
    for (let a = 0; a < N; a++) {
      const i = k * PART + a, c = a + M;
      // Round whatever stands in the way in good time: a slant of at most EASE from point to point on both sides of the strip.
      let base = 0, top = WIDE + 9;
      for (let q = -M; q <= M; q++) {
        const by = EASE * max(abs(q) - 1, 0);
        base = max(base, lo[c + q] - by), top = min(top, hi[c + q] < 0 ? top : hi[c + q] + by);
      }
      const shut = lo[c] < 0 || lo[c - 1] < 0 || lo[c + 1] < 0 || top < base;
      l.base[i] = base;
      l.wide[i] = shut ? -1 : min(top - base, WIDE);
    }
  }
  /** The place on a way, s metres along: x, z, the way it goes, base and wide. */
  spot(l, s, o) {
    const { n } = l, wrap = i => (l.closed ? (i + n) % n : clamp(i, 0, n - 1)), u = l.closed ? (((s / l.step) % n) + n) % n : clamp(s / l.step, 0, n - 1.001), i = floor(u), t = u - i, h = wrap(i - 1), a = wrap(i), b = wrap(i + 1), j = wrap(i + 2);
    const ax = l.x[b] - l.x[h], az = l.z[b] - l.z[h], bx = l.x[j] - l.x[a], bz = l.z[j] - l.z[a], al = hypot(ax, az) || 1, bl = hypot(bx, bz) || 1, dx = (ax / al) * (1 - t) + (bx / bl) * t, dz = (az / al) * (1 - t) + (bz / bl) * t, d = hypot(dx, dz) || 1;
    o.x = l.x[a] + (l.x[b] - l.x[a]) * t, o.z = l.z[a] + (l.z[b] - l.z[a]) * t, o.dx = dx / d, o.dz = dz / d;
    o.base = l.base[a] + (l.base[b] - l.base[a]) * t;
    o.wide = min(l.wide[a], l.wide[b]);
    return o;
  }
  #o = {};
  #q = {};
  /** Is there room to walk straight from here to there? */
  #across(x, z, X, Z, from = 0) {
    const d = hypot(X - x, Z - z), n = ceil(d / 0.5);
    for (let i = 0; i <= n; i++) if ((i * d) / n >= from && !this.free(x + ((X - x) * i) / n, z + ((Z - z) * i) / n)) return false;
    return true;
  }
  #person(g, k, hour, load) {
    const { rnd } = this, child = k > 0 && !load && rnd() < 0.28, p = this.people.find(p => !p.alive) ?? {};
    if (!this.people.includes(p)) this.people.push(p);
    const kind = rnd();
    let look = floor(rnd() * 1e6);
    // Nobody beside somebody in the same coat.
    for (let t = 0; t < 12 && g.members.some(q => (q.look - look) % 16 === 0 || ((q.look >> 4) - (look >> 4)) % 10 === 0); t++) look = floor(rnd() * 1e6);
    return Object.assign(p, {
      alive: true, foot: true, g, k, look, load, ski: load ? kind < 0.68 : kind < 0.5, size: child ? 0.68 + 0.16 * rnd() : sizeOf(look, rnd()), mirror: rnd() < 0.5 ? -1 : 1, phase: rnd(), stand: floor(rnd() * 12), clock: rnd() * 90,
      s: g.s, l: g.l, t: 0, lane: 0, dodge: 0, gx: 0, gz: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, v: 0, own: 0, yaw: 0, spin: 0, rest: 0, glance: 0, wary: 0, jam: 0, lag: k * 0.12 + 0.25 * rnd(), fresh: true, aim: null,
    });
  }
  /** Most of them near him, where he sees them, a few all the way down the street. */
  #dear(x, z) {
    return 1 - 0.8 * soft(hypot(x - this.at.x, z - this.at.z), 60, 170);
  }
  /** Some more people, in ones, twos and threes. ok(x, z, door): may they appear there. */
  #new(eye, hour, ok, jump) {
    const { rnd } = this, dice = rnd(), n = dice < 0.42 ? 1 : dice < 0.8 ? 2 : 3, load = rnd() < loaded(hour), o = this.#o;
    // ---- standing at a door, a car or a lift
    const still = this.groups.reduce((a, g) => a + (g.state === 'stand') * g.members.length, 0);
    if (this.places.length && still < 0.3 * this.wanted && rnd() < 0.45) {
      const s = this.places[floor(rnd() * this.places.length)], a = rnd() * 2 * PI, r = s.r * sqrt(rnd()), x = s.x + r * cos(a), z = s.z + r * sin(a), m = max(n, rnd() < 0.7 ? 2 : 1), wide = m > 1 ? 0.52 + 0.09 * m : 0;
      if (!ok(x, z) || rnd() > this.#dear(x, z) || this.way(x, z) > 0.2 || this.groups.some(g => g.state === 'stand' && hypot(g.x - x, g.z - z) < 3)) return 0;
      const at = Array.from({ length: m }, (_, k) => { const b = a + (2 * PI * (k + 0.3 * rnd())) / m, d = wide * (0.9 + 0.25 * rnd()); return [x + d * cos(b), z + d * sin(b)]; });
      if (!at.every(([x, z]) => this.free(x, z) && this.free(x + 0.3, z) && this.free(x, z + 0.3))) return 0;
      const g = { state: 'stand', x, z, wait: 50 + 200 * rnd(), members: [], v: 0, pace: 1.2, dir: 1, l: null, s: 0, lane: 0.45 * rnd() };
      for (const [k, [px, pz]] of at.entries()) {
        const p = this.#person(g, k, hour, load && rnd() < 0.8);
        // Turned to each other, though never quite; alone, away from the wall or to the street.
        const yaw = m > 1 ? atan2(x - px, -(z - pz)) + 0.7 * (rnd() - 0.5) : s.yaw === undefined ? rnd() * 2 * PI : s.yaw + 1.4 * (rnd() - 0.5);
        Object.assign(p, { x: px, z: pz, y: this.height(px, pz), yaw, face: yaw, rest: 1, fresh: false });
        g.members.push(p);
      }
      this.groups.push(g);
      return m;
    }
    // ---- walking; now and then out of a door
    const from = !jump && rnd() < 0.5 ? this.exits[floor(rnd() * this.exits.length)] : null, part = from ? null : this.near[floor(rnd() * this.near.length)];
    let l, s, x, z;
    if (from) {
      (x = from.x + 0.75 * from.dx), (z = from.z + 0.75 * from.dz);
      if (!ok(x, z, true)) return 0;
      const e = this.#nearest(x, z, 22);
      if (!e) return 0;
      ({ l, s } = e);
      this.spot(l, s, o);
      for (const d of [-1, 1]) if (!this.#clear(l, s, d, o.base, x - (o.x - o.dz * o.base), z - (o.z + o.dx * o.base), 0.7) || !(this.spot(l, s, o).wide >= 0)) return 0;
    } else {
      if (!part || !part.l.done[part.k]) return 0;
      (l = part.l), (s = min((part.k + rnd()) * PART, l.n - 1) * l.step);
      this.spot(l, s, o);
      if (!ok(o.x, o.z) || rnd() > (l.firm?.[floor(s / l.step)] ? 1 : 0.1 + this.way(o.x - 3 * o.dz, o.z + 3 * o.dx) ** 3) * this.#dear(o.x, o.z)) return 0; // the wide streets are the busy ones
    }
    if (!(o.wide >= 0)) return 0;
    const slow = load ? 0.98 + 0.14 * rnd() : 1.12 + 0.3 * rnd(), g = { state: 'walk', l, s, dir: rnd() < 0.5 ? -1 : 1, pace: slow, v: slow, size: n, members: [], wait: 0, lane: 0.45 * rnd(), next: 20 + 60 * rnd(), cross: 8 + 40 * rnd() };
    // With skis they go to the lifts in the morning and away from them later.
    if (load && this.gates.length) {
      const far = d => { this.spot(l, s + d, o); return min(...this.gates.map(([x, z]) => hypot(x - o.x, z - o.z))); }, nearer = far(45) < far(-45) ? 1 : -1;
      g.dir = hour < 13 ? nearer : -nearer;
    }
    for (let k = 0; k < n; k++) {
      const p = this.#person(g, k, hour, load && rnd() < 0.9);
      if (p.size < 0.88) g.pace = min(g.pace, 1.12);
      g.members.push(p);
      p.s = s - g.dir * (p.lag + (from ? 0.9 * k : 0));
      const e = this.spot(l, p.s, o);
      if (!(e.wide >= 0)) p.s = s, this.spot(l, s, o);
      p.t = o.base + min(this.#lane(g, p, o.wide), o.wide);
      p.own = from ? 0 : g.pace;
      p.yaw = atan2(g.dir * o.dx, -g.dir * o.dz);
      if (from) {
        const sx = x - from.dz * 0.3 * (k % 2 ? 1 : -1) * +(n > 1), sz = z + from.dx * 0.3 * (k % 2 ? 1 : -1) * +(n > 1);
        (p.gx = sx - (o.x - o.dz * p.t)), (p.gz = sz - (o.z + o.dx * p.t));
        p.yaw = atan2(from.dx, -from.dz), (p.rest = 0.6);
      }
    }
    this.groups.push(g);
    return n;
  }
  /** How far into the street each walks: who goes one way keeps to the edge, who comes the other way to the street, so each passes on the right. */
  #lane(g, p, wide) {
    const from = g.dir > 0 ? min(g.lane, wide) : max(min(wide, 1.9 + g.lane) - BESIDE * ((g.size ?? g.members.length) - 1), min(wide, 0.9));
    p.file = from + BESIDE * p.k > wide + 0.2; // no room side by side
    return p.file ? from : from + BESIDE * p.k;
  }
  /** The nearest place on any way near here. */
  #nearest(x, z, within, not) {
    let best = within, l = null, s = 0;
    for (const p of this.near) {
      if (abs(p.x - x) > within + 14 || abs(p.z - z) > within + 14 || !p.l.done[p.k]) continue;
      for (let i = p.k * PART; i < min((p.k + 1) * PART, p.l.n); i++) {
        const d = hypot(p.l.x[i] - x, p.l.z[i] - z);
        if (d < best && p.l.wide[i] >= 0 && !not?.(p.l, i)) (best = d), (l = p.l), (s = i * l.step);
      }
    }
    return l && { l, s, d: best };
  }
  /** Over to the other side of the street, if nothing stands between. */
  #cross(g) {
    const o = this.spot(g.l, g.s, this.#q), x = o.x - o.dz * o.base, z = o.z + o.dx * o.base, dx = o.dx, dz = o.dz, ahead = 4 * g.dir;
    if (this.comes?.(x, z) || this.comes?.(x + dx * ahead - dz * 4, z + dz * ahead + dx * 4)) return; // not in front of a car
    const e = this.#nearest(x + dx * ahead - dz * 7, z + dz * ahead + dx * 7, 7, (l, i) => { const b = min(i + 1, l.n - 1), a = max(b - 1, 0); return (l.x[b] - l.x[a]) * dx + (l.z[b] - l.z[a]) * dz > -0.6 * l.step; });
    if (!e) return;
    if (!this.#open(g, e.l, e.s, -g.dir)) return;
    this.#over(g, e.l, e.s, -g.dir);
  }
  /** Can all of them walk over to there? Going across they also go on, a little more than half as far. */
  #open(g, l, s, dir) {
    return g.members.every(p => {
      const o = this.spot(l, s - dir * p.lag, this.#o);
      if (!(o.wide >= 0)) return false;
      const t = o.base + min(this.#lane({ ...g, dir }, p, o.wide), o.wide);
      return this.#clear(l, s - dir * p.lag, dir, t, p.x - (o.x - o.dz * t), p.z - (o.z + o.dx * t));
    });
  }
  /** The very way somebody takes who still has gx, gz to go to his place on a way (as in #walk), seen beforehand: is it free? The first `from` metres are not asked. */
  #clear(l, s, dir, t, gx, gz, from = 0) {
    const all = hypot(gx, gz), o = this.#o;
    for (let left = all, gone = 0; left > 0.1; gone += 0.35) {
      this.spot(l, s, o);
      if (!(o.wide >= 0) || (gone >= from && !this.free(o.x - o.dz * t + (gx * left) / all, o.z + o.dx * t + (gz * left) / all))) return false;
      const over = soft(left, 0.1, 2.5);
      (left -= 0.35 * (0.82 * over + 0.12)), (s += 0.35 * dir * sqrt(1 - 0.67 * over));
    }
    return true;
  }
  /** They go on along another way; what lies between is walked bit by bit. */
  #over(g, l, s, dir) {
    (g.l = l), (g.s = s), (g.dir = dir), (g.state = 'walk');
    for (const p of g.members) {
      p.l = l, p.s = s - dir * p.lag, p.aim = null;
      const o = this.spot(l, p.s, this.#o), base = o.base === o.base ? o.base : 0, wide = o.wide >= 0 ? o.wide : 0;
      p.t = base + min(this.#lane(g, p, wide), wide);
      (p.gx = p.x - (o.x - o.dz * p.t)), (p.gz = p.z - (o.z + o.dx * p.t));
      p.dodge = 0;
    }
  }
  #end(g) {
    for (const p of g.members) p.alive = false;
    g.over = true;
  }
  /** Everybody goes; the next update begins as if he had just come here. */
  leave() {
    for (const g of this.groups) this.#end(g);
    this.groups.length = this.close.length = 0;
    this.at = null;
  }
  /** eye: { x, y, z }; me: the rider or walker, { x, z, vx, vz }, or null; seen(x, z, y): is this place in the picture. */
  update(dt, eye, me, hour, seen) {
    const moved = this.at ? hypot(eye.x - this.at.x, eye.z - this.at.z) : 1e9, jump = moved > 400;
    if (moved > 25) {
      this.at = { x: eye.x, z: eye.z };
      const within = (o, r) => abs(o.x - eye.x) < r && abs(o.z - eye.z) < r && hypot(o.x - eye.x, o.z - eye.z) < r;
      this.near = this.parts.filter(p => within(p, GONE + 15));
      this.places = this.near.length ? this.spots.filter(p => within(p, REACH)) : [];
      this.exits = this.near.length ? this.doors.filter(p => within(p, REACH)) : [];
      this.errands.moved(p => within(p, REACH));
      this.todo = this.near.filter(p => !p.l.done[p.k]).sort((a, b) => hypot(b.x - eye.x, b.z - eye.z) - hypot(a.x - eye.x, a.z - eye.z));
    }
    this.close.length = 0;
    if (!this.near.length) {
      if (this.groups.length) for (const g of this.groups) this.#end(g);
      return void (this.groups.length = 0);
    }
    // One short piece of a way a picture is looked at, the nearest first; all of them when he is suddenly here.
    for (let k = jump ? 1e9 : 1; k > 0 && this.todo.length; k--) this.#see(this.todo.pop());
    if (jump) for (const g of this.groups) this.#end(g);
    this.groups = this.groups.filter(g => !g.over);
    this.wanted = round(out(hour) * min(this.many, (this.near.length * PART * STEP) / this.per));
    const { height } = this, may = jump ? (x, z) => { const d = hypot(x - eye.x, z - eye.z); return d > 5 && d < REACH; } : (x, z, door) => { const d = hypot(x - eye.x, z - eye.z); return d < REACH && (d > REACH - 22 || (door && d > 55) || (d > 25 && !seen(x, z, height(x, z) + 1))); };
    // Nobody begins where a car stands or will be within three seconds: he would be inside it before either can look.
    const cars = this.cars?.() ?? [], ok = (x, z, door) => may(x, z, door) && cars.every(q => { const t = clamp(((x - q.x) * q.vx + (z - q.z) * q.vz) / max(q.vx * q.vx + q.vz * q.vz, 0.01), 0, 3); return hypot(x - q.x - q.vx * t, z - q.z - q.vz * t) > 5; });
    let living = this.groups.reduce((a, g) => a + g.members.length, 0);
    for (let k = jump ? 4000 : 4; k > 0 && living < this.wanted; k--) living += this.#new(eye, hour, ok, jump);
    // ---- who is where, for those who meet
    for (const g of this.groups) for (const p of g.members) this.close.push(p);
    if (dt > 0) this.#meet(dt, me);
    this.errands.begin(me);
    let left = false;
    for (const g of this.groups) {
      const a = g.members[0], d = hypot(a.x - eye.x, a.z - eye.z);
      if (!a.fresh && (d > GONE || ((living > this.wanted || (d > 150 && this.rnd() < 0.04 * dt)) && d > 8 && !g.members.some(p => seen(p.x, p.z, p.y + 1))))) { living -= g.members.length; this.#end(g), (left = true); continue; }
      if (dt > 0 || a.fresh) this.#go(g, dt, eye, living > this.wanted);
      for (const p of g.members) p.far = hypot(p.x - eye.x, p.z - eye.z);
    }
    if (left) { let n = 0; for (const p of this.close) if (p.alive) this.close[n++] = p; this.close.length = n; }
  }
  #go(g, dt, eye, enough) {
    const { rnd } = this;
    if (g.state === 'stand') {
      for (const p of g.members) this.#stay(p, dt);
      if ((g.wait -= dt) < 0) {
        g.wait = 30 + 60 * rnd();
        const e = this.#nearest(g.x, g.z, 14), dir = rnd() < 0.5 ? -1 : 1;
        if (e && this.#open(g, e.l, e.s, dir)) this.#over(g, e.l, e.s, dir), (g.next = 40), (g.cross = 30);
      }
      return;
    }
    if (g.state === 'home') {
      // In through a door
      let left = 0;
      for (const p of g.members) {
        if (!p.alive) continue;
        const dx = g.door.x + 0.7 * g.door.dx - p.x, dz = g.door.z + 0.7 * g.door.dz - p.z, d = hypot(dx, dz);
        if (d < 0.35) { p.alive = false; continue; }
        left++;
        p.own = to(p.own, min(g.pace * 0.9, p.may ?? 9), 1.2 * dt);
        const v = min(p.own * (1 - 0.35 * min(p.k, 2) * soft(d, 3, 6)), d / max(dt, 1e-3));
        this.#set(p, p.x + (dx / d) * v * dt, p.z + (dz / d) * v * dt, dt, atan2(dx, -dz));
      }
      g.members = g.members.filter(p => p.alive);
      if (!left) g.over = true;
      return;
    }
    if (this.errands.go(g, dt)) return;
    // ---- walking, the way ahead
    const ahead = this.spot(g.l, g.s + g.dir * 2.6, this.#q), end = (g.l.n - 1) * g.l.step, shut = !(ahead.wide >= 0) || (!g.l.closed && (g.dir > 0 ? g.s > end - 4 : g.s < 4)), over = g.members.some(p => hypot(p.gx, p.gz) > 0.3);
    let want = g.pace;
    if (g.state === 'pause') {
      want = 0;
      if ((g.wait -= dt) < 0) (g.state = 'walk'), (g.next = 40 + 80 * rnd());
    } else if (g.state === 'turn') {
      want = 0;
      if (g.members.every(p => p.v < 0.12) && (g.wait -= dt) < 0) {
        g.dir = -g.dir, g.state = 'walk';
        // Who was behind is in front now.
        g.s = g.members.reduce((m, p) => (g.dir > 0 ? max(m, p.s) : min(m, p.s)), g.members[0].s);
      }
    } else if (shut) (g.state = 'turn'), (g.wait = 0.3 + rnd());
    else if (!over) {
      if (this.errands.passes(g, dt)) return;
      if ((g.next -= dt) < 0) (g.next = 50 + 90 * rnd()), rnd() < (g.members.length > 1 ? 0.6 : 0.3) && !g.members.some(p => p.wary > 0.1) && ((g.state = 'pause'), (g.wait = 6 + 22 * rnd()));
      if ((g.cross -= dt) < 0) (g.cross = 15 + 50 * rnd()), g.l.firm?.[floor(g.s / g.l.step)] === 1 ? (g.over_ = true) /* over a bare road only where the crossing is */ : this.#cross(g);
      // Home, if a door is near and nobody looks closely.
      if (rnd() < dt * (enough ? 0.3 : 0.03)) {
        const a = g.members[0], door = this.exits.find(e => hypot(e.x - a.x, e.z - a.z) < 13 && hypot(e.x - eye.x, e.z - eye.z) > 55);
        if (door && g.members.every(p => this.#across(door.x + 0.75 * door.dx, door.z + 0.75 * door.dz, p.x, p.z, 0.8))) return void ((g.state = 'home'), (g.door = door));
      }
    }
    const slowest = min(...g.members.map(p => p.may ?? 9));
    g.v = to(g.v, min(want, slowest), (want > g.v ? 0.9 : 1.6) * dt);
    g.s += g.dir * g.v * dt;
    if (g.l.closed) { const long = g.l.n * g.l.step, over = g.s < 0 ? long : g.s >= long ? -long : 0; if (over) (g.s += over), g.members.forEach(p => (p.s += over)); }
    for (const p of g.members) this.#walk(g, p, dt);
  }
  #walk(g, p, dt) {
    const o = this.spot(p.l, p.s, this.#o), { dir } = g;
    if (!(o.wide >= 0)) (o.wide = 0), (o.base = o.base === o.base ? o.base : p.t);
    // Where it gets narrow they fall in one behind the other in time: first back, then over.
    const soon = this.spot(p.l, p.s + dir * 3, this.#q).wide, room = soon >= 0 ? min(soon, o.wide) : o.wide, lone = this.#lane(g, p, room), back = (g.s - p.s) * dir, lane = p.file && back < 0.75 * p.k ? min(lone + BESIDE * p.k, o.wide) : lone, lag = p.file ? p.k * 1.15 + 0.1 : p.lag + 0.12 * sin(p.clock * 0.31 + p.k * 2);
    // Along: keep up with the others, or give way.
    const behind = (g.s - dir * lag - p.s) * dir, held = g.state === 'pause' || g.state === 'turn';
    let want = held ? 0 : clamp(g.v + 0.7 * behind, 0, 1.22 * g.pace);
    want = min(want, p.may ?? 9);
    p.own = to(p.own, want, (want > p.own ? 1 : 2) * dt);
    // Aside: his own lane, round whoever comes, and always where it is free.
    const quick = min(0.2 + 0.28 * p.own + 1.3 * p.wary, max(2.1 - p.own, 0.3));
    const mate = p.k && !p.file && g.members[p.k - 1], clear = mate && mate.l === p.l && !p.tight ? mate.t - o.base + 0.6 : 0; // giving way he does not press against who walks beside him; but beside a car he leaves his side to the car
    const aside = clamp(p.t + clamp((o.base + clamp(max(lane + p.dodge, clear), 0, o.wide) - p.t) * (1 - exp(-(1.6 + 2.5 * p.wary) * dt)), -quick * dt, quick * dt), o.base, o.base + o.wide);
    p.t = dt > 0 ? to(p.t, aside, min(hypot(p.gx, p.gz) > 0.1 ? 0.7 : 1.5, sqrt(max(4.4 - p.own * p.own, 0.25))) * dt) : aside; // where the strip shifts all at once, he only follows; ahead and aside together never faster than a hurried step
    p.dodge *= exp(-(p.wary > 0.1 ? 0.35 : 0.9) * dt), p.wary = max(p.wary - 0.7 * dt, 0);
    // Whoever comes over from elsewhere walks there: ahead a little slower, the rest of his pace across.
    const gap = hypot(p.gx, p.gz), over = soft(gap, 0.1, 2.5), beside = 0.82 * over + 0.12 * +(gap > 0), on = sqrt(1 - 0.67 * over),
      both = gap > 1e-4 ? hypot(dir * on * o.dx - (beside * p.gx) / gap, dir * on * o.dz - (beside * p.gz) / gap) : 1, pace = p.own / max(both, 1), side = min(gap, beside * pace * dt);
    if (gap > 1e-4) (p.gx -= (p.gx / gap) * side), (p.gz -= (p.gz / gap) * side);
    // On the inside of a bend the way is shorter than its line.
    const bend = p.bend ?? 1;
    const from = p.s, end = (p.l.n - 1) * p.l.step, by = (dir * pace * on * dt) / bend, q = this.#o;
    let x, z, go = by;
    for (const part of [1, 0, 0]) {
      // Round the outside of a sharp corner a step on the line is a long one for him: then a shorter one, or he would shoot round it (and once more: across the corner itself it is not in proportion).
      const d = part ? 1 : hypot(x - p.x, z - p.z), most = 1.3 * max(p.own, 0.4) * dt;
      if (!part && (p.fresh || d <= most)) break;
      p.s = from + (go *= part ? 1 : most / d);
      if (!p.l.closed) p.s = clamp(p.s, 0, end);
      this.spot(p.l, p.s, q), (x = q.x - q.dz * p.t + p.gx), (z = q.z + q.dx * p.t + p.gz);
    }
    const a = this.spot(p.l, p.s + 0.8, this.#q);
    p.bend = clamp(hypot(a.x - a.dz * p.t - (q.x - q.dz * p.t), a.z + a.dx * p.t - (q.z + q.dx * p.t)) / 0.8, 0.45, 1.8);
    let face = null;
    if (held && g.state === 'pause' && g.members.length > 1) {
      // They stop and turn to each other.
      let mx = 0, mz = 0;
      for (const m of g.members) if (m !== p) (mx += m.x - x), (mz += m.z - z);
      face = atan2(mx, -mz) + 0.25 * sin(p.look);
    } else if (g.state === 'turn' && p.v < 0.3) face = atan2(-dir * q.dx, dir * q.dz);
    this.#set(p, x, z, dt, face);
  }
  /** Somebody stands: he shifts and looks about a little. */
  #stay(p, dt) {
    (p.vx = p.vy = p.vz = p.v = p.spin = 0), (p.clock += dt), (p.rest = to(p.rest, 1, 2 * dt)), (p.own = 0);
    const goal = p.face + 0.16 * sin(p.clock * 0.23 + p.look), by = clamp(goal - p.yaw, -0.5 * dt, 0.5 * dt);
    p.yaw += by, (p.spin = dt > 0 ? by / dt : 0);
  }
  /** Here he is now: how fast that was, which way he points, and how far his legs went. face: a direction to turn to, or the way he goes. */
  #set(p, x, z, dt, face) {
    const y = this.height(x, z), dx = x - p.x, dz = z - p.z, d = p.fresh ? 0 : hypot(dx, dz);
    if (dt > 0 && !p.fresh) (p.vx = dx / dt), (p.vy = (y - p.y) / dt), (p.vz = dz / dt), (p.v = d / dt);
    (p.x = x), (p.y = y), (p.z = z), (p.clock += dt);
    const goal = face ?? (p.v > 0.15 && !p.fresh ? atan2(p.vx, -p.vz) : p.yaw), by = clamp(turned(goal - p.yaw) * (1 - exp(-5 * dt)), -2.6 * dt, 2.6 * dt);
    p.yaw += by, (p.spin = dt > 0 ? by / dt : 0);
    // Slow means short steps: the walk is mixed with standing, and the legs turn by the steps that are left of it.
    const steps = p.fresh ? 0 : 0.16 * max(abs(p.spin) - 0.6, 0) * (1 - clamp(p.v / 0.6, 0, 1)), open = p.fresh ? 1 - p.rest : clamp((p.v + steps) / 0.85, 0, 1) ** 0.6; // who turns on the spot lifts his feet too
    p.rest = p.fresh ? p.rest : to(p.rest, 1 - open, 2.6 * dt);
    p.phase = (p.phase + (d + steps * dt) / (this.metres * p.size * max(1 - p.rest, 0.3))) % 1;
    p.face = p.yaw;
    p.fresh = false;
  }
  /** Somebody ran into him, from the side (x, z) points away from. */
  shove(p, x, z) {
    if (!p.l || p.g.state === 'stand' || p.aim) return void (p.jam = 2);
    const o = this.spot(p.l, p.s, this.#o);
    p.own *= 0.9, (p.wary = 1), (p.dodge = clamp(p.dodge + (-x * o.dz + z * o.dx) * 0.3, -2, 2));
  }
  /** Nobody walks into anybody. */
  #meet(dt, me) {
    const c = this.close;
    for (const p of c) {
      (p.may = undefined), (p.tight = false);
      if (!p.l || p.g.state === 'stand') continue;
      const gx = sin(p.yaw), gz = -cos(p.yaw), o = this.spot(p.l, p.s, this.#o), ix = -o.dz, iz = o.dx, dodge = p.dodge;
      let stop = 9;
      for (const q of c) {
        if (q === p) continue;
        const dx = q.x - p.x, dz = q.z - p.z;
        if (abs(dx) > 4.5 || abs(dz) > 4.5) continue;
        const d = hypot(dx, dz), a = dx * gx + dz * gz, b = -dx * gz + dz * gx, mate = q.g === p.g, closing = p.v - (q.vx * gx + q.vz * gz);
        if (mate) { if (d < 0.62 && (p.k > q.k ? a > -0.3 : a > 0.45)) stop = min(stop, 0.55 * p.g.pace); continue; }
        if (a > 0 && a < 4.2 && abs(b) < 0.75 && closing > 0.05) {
          // To the side where there is more room between them; straight ahead, to the right.
          const s = abs(b) > 0.12 ? -sign(b) : 1, into = s * (-gz * ix + gx * iz);
          p.dodge = clamp(p.dodge + sign(into) * 1.7 * dt, -1.9, 1.9), (p.wary = max(p.wary, 0.35));
          if (a < 1.15 && abs(b) < 0.5) stop = min(stop, p.jam > 1.6 ? 0.55 : max(0, (a - 0.62) * 1.6));
        }
      }
      if (me) {
        const dx = p.x - me.x, dz = p.z - me.z, d = hypot(dx, dz);
        if (d < 45) {
          const wx = p.vx - me.vx, wz = p.vz - me.vz, w2 = wx * wx + wz * wz, t = w2 > 0.05 ? clamp(-(dx * wx + dz * wz) / w2, 0, 2.6) : 0, mx = dx + wx * t, mz = dz + wz * t, miss = hypot(mx, mz), fast = hypot(me.vx, me.vz), room = 0.9 + 0.09 * min(fast, 14);
          if (miss < room && (t > 0 || d < room)) {
            // To the side on which they would pass each other anyway, unless a wall or a heap is there.
            const away = mx * ix + mz * iz, edge = p.t - o.base, side = abs(away) > 0.05 ? sign(away) : p.g.dir, left = side > 0 ? o.wide - edge : edge, other = side > 0 ? edge : o.wide - edge;
            p.dodge = clamp(p.dodge + (left < room - abs(away) && other > left + 0.3 ? -side : side) * (2 + 0.5 * fast) * dt, -2.6, 2.6), (p.wary = 1);
          }
          const a = -dx * gx - dz * gz;
          if (a > 0 && d < 1.3 && abs(-dx * -gz + -dz * gx) < 0.55) stop = min(stop, max(0, (a - 0.75) * 1.5));
        }
      }
      for (const q of this.cars?.() ?? []) {
        // Round a car, and never into it: where he will be in a moment, seen from the car.
        const dx = p.x - q.x, dz = p.z - q.z;
        if (abs(dx) > 5 || abs(dz) > 5) continue;
        const fx = sin(q.yaw), fz = -cos(q.yaw), out = (x, z) => { const a = x * fx + z * fz, b = z * fx - x * fz, u = abs(a) - q.half, v = abs(b) - 0.92; return u > v ? [u, fx * sign(a), fz * sign(a)] : [v, -fz * sign(b), fx * sign(b)]; };
        const [now, nx, nz] = out(dx, dz), [soon] = out(dx + 0.7 * (p.vx - q.vx), dz + 0.7 * (p.vz - q.vz));
        // Touched already (it braked late): out by the nearer side, and no standing still, or both wait for each other, one inside the other.
        const b = dz * fx - dx * fz, aside = now < 0 ? (-fz * ix + fx * iz) * (b < 0 ? -1 : 1) : nx * ix + nz * iz;
        if (now < 0.8) p.tight = true;
        if (now < 0.8 && (p.dodge - dodge) * aside < 0) p.dodge = dodge; // making room for others never leads him into it
        if (now < 0.8 && abs(aside) > 0.5 && hypot(q.vx, q.vz) > 0.3 && (aside > 0 ? o.base + o.wide - p.t : p.t - o.base) < 0.35) stop = 0; // no room on the other side: he stands and lets it pass
        if (now > 1.6 || (now > 0 && (soon > 0.4 || soon > now))) continue;
        if (abs(aside) > 0.2) p.dodge = clamp(p.dodge + sign(aside) * 3 * dt, -2.6, 2.6), (p.wary = 1);
        if (now > 0 && nx * gx + nz * gz < -0.2) stop = min(stop, max(0, (now - 0.3) * 1.3));
        if (p.jam > 4 && p.g.state === 'walk') (p.g.state = 'turn'), (p.g.wait = 0.5), (p.jam = 0); // it will not move: they turn round
      }
      p.jam = stop < 0.3 ? p.jam + dt : max(p.jam - 0.4 * dt, 0);
      if (stop < 9) p.may = stop;
    }
  }
}
