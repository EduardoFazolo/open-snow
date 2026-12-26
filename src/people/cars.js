// The cars that drive through the villages. Only numbers, like street.js: nothing here draws (carlook.js does) or knows how a car looks.
// They drive on the real roads (public/resort/drive.bin, tools/resort/drive.mjs): on the right, as fast as people really go there, slower through bends, the right way down a one-way street, more of them where the
// map says a road matters more. Each has its way laid out before it as a line of points; what stands or walks near that line it drives round, or it waits. Some pull in at the side for a while with their
// hazard lights on, some come home at the end of a small road and put their lights out.
const { sin, cos, atan2, abs, min, max, hypot, sign, round, floor, sqrt, exp, PI } = Math;
const STEP = 2.5, // metres between two points of a road
  REACH = 330, GONE = 400, // metres round the eye: they appear, they are let go
  BRAKE = 1.7, PUSH = 1.3, SIDE = 1.9, // how hard they brake, set off and go through bends, m/s2
  WIDE = 1.95, // from the middle of one car to the middle of another beside it
  ROUND = 1.65; // from the middle of a car to somebody on foot
const clamp = (v, a, b) => min(max(v, a), b), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), turned = a => a - 2 * PI * round(a / (2 * PI));

/** A share of the cars that are on the road at an hour: to the lifts, back from them, few at noon, hardly one at night. */
export const share = hour => max(0.03, 0.75 * soft(hour, 6.2, 8.2) * (1 - 0.4 * soft(hour, 9.8, 11.2)) * (1 - soft(hour, 20.5, 23.6)), soft(hour, 15, 16.6) * (1 - 0.6 * soft(hour, 19, 20.6)) * (1 - soft(hour, 21, 23.8)));
/** What drives there. half: half its length, base: from axle to axle, wheel: its radius, often: how many of them. carlook.js draws them in the same order. */
export const KINDS = [{ name: 'small', half: 2.03, base: 2.54, wheel: 0.315, often: 0.44 }, { name: 'suv', half: 2.19, base: 2.68, wheel: 0.35, often: 0.4 }, { name: 'van', half: 2.49, base: 3.05, wheel: 0.335, often: 0.16 }];

/** The road map as pieces that meet in nodes. */
export class Roads {
  pieces = [];
  nodes = new Map();
  constructor(bytes) {
    const a = new Float32Array(bytes);
    for (let i = 0, o = 1 + 6 * a[0]; i < a[0]; i++) {
      const [n, wide, two, way, kmh, busy] = a.subarray(1 + 6 * i, 7 + 6 * i), pts = a.subarray(o, (o += 2 * n));
      this.#piece(pts, n, { wide, two: two > 0, way, busy, pace: clamp(kmh, 14, 46) / 3.6 });
    }
    // Blind: whoever goes in there only comes to the end of the road. At the edge of the map it goes on in truth.
    const box = this.pieces.reduce((b, p) => [min(b[0], p.box[0]), min(b[1], p.box[1]), max(b[2], p.box[2]), max(b[3], p.box[3])], [1e9, 1e9, -1e9, -1e9]), list = [...this.nodes.values()];
    for (let more = true; more; ) {
      more = false;
      for (const n of list) {
        const open = n.out.filter(o => !o.e.blind);
        if (open.length === 1 && min(n.x - box[0], n.z - box[1], box[2] - n.x, box[3] - n.z) > 200) (open[0].e.blind = true), (more = true);
      }
    }
  }
  #piece(pts, count, e) {
    let long = 0;
    for (let i = 1; i < count; i++) long += hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
    if (long < 1) return;
    const n = max(2, round(long / STEP) + 1), x = new Float32Array(n), z = new Float32Array(n);
    for (let k = 0, i = 1, done = 0; k < n; k++) {
      const at = (long * k) / (n - 1);
      let d;
      while ((d = hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1])) + done < at && i < count - 1) done += d, i++;
      const t = d ? min(1, (at - done) / d) : 0;
      (x[k] = pts[2 * i - 2] + t * (pts[2 * i] - pts[2 * i - 2])), (z[k] = pts[2 * i - 1] + t * (pts[2 * i + 1] - pts[2 * i - 1]));
    }
    // how far to the right of the middle one drives
    Object.assign(e, { x, z, n, long, step: long / (n - 1), lane: e.two ? e.wide / 4 : e.way ? 0 : max(0, e.wide / 2 - 1.6), blind: false, box: [min(...x), min(...z), max(...x), max(...z)] });
    this.pieces.push(e);
    const node = i => { const key = `${round(x[i] * 2)},${round(z[i] * 2)}`; if (!this.nodes.has(key)) this.nodes.set(key, { x: x[i], z: z[i], out: [] }); return this.nodes.get(key); };
    (e.a = node(0)).out.push({ e, dir: 1 }), (e.b = node(n - 1)).out.push({ e, dir: -1 });
  }
  /** The middle of the road, s metres along: x, z and the way it goes. */
  static spot(e, s, o) {
    const u = clamp(s / e.step, 0, e.n - 1.001), i = floor(u), t = u - i, a = max(i - 1, 0), b = min(i + 2, e.n - 1), dx = (e.x[i + 1] - e.x[a]) * (1 - t) + (e.x[b] - e.x[i]) * t, dz = (e.z[i + 1] - e.z[a]) * (1 - t) + (e.z[b] - e.z[i]) * t, d = hypot(dx, dz) || 1;
    (o.x = e.x[i] + (e.x[i + 1] - e.x[i]) * t), (o.z = e.z[i] + (e.z[i + 1] - e.z[i]) * t), (o.dx = dx / d), (o.dz = dz / d);
    return o;
  }
}

export class Cars {
  list = [];
  /** roads: Roads; height(x, z); free(x, z): does nothing stand there; parked: [{ x, z, yaw, kind }] cars that stay where they are; many: at most. */
  constructor({ roads, height, free = () => true, parked = [], rnd = Math.random, many = 14 }) {
    Object.assign(this, { roads, height, free, parked, rnd, many });
  }
  /* ---- the way before a car ---- */
  /** One more piece of road: a soft bend from where the way ends now into its lane, then along it. */
  #join(c, e, dir) {
    const { way } = c, cut = min(6, 0.35 * e.long), m = max(1, round((e.long - 2 * cut) / STEP)), add = [], o = {}, first = way.length;
    for (let j = 0; j <= m; j++) {
      const s = cut + ((e.long - 2 * cut) * j) / m;
      Roads.spot(e, dir > 0 ? s : e.long - s, o);
      const dx = o.dx * dir, dz = o.dz * dir;
      add.push({ x: o.x - dz * e.lane, z: o.z + dx * e.lane, dx, dz, e });
    }
    const p = way.at(-1), q = add[0], put = (x, z, e) => { const l = way.at(-1); way.push({ x, z, e, s: l ? l.s + hypot(x - l.x, z - l.z) : 0, v: e.pace }); };
    if (p) {
      const d = hypot(q.x - p.x, q.z - p.z), n = max(1, round(d / 1.6)), k = d * 0.42;
      c.joints.push({ s: p.s, node: dir > 0 ? e.a : e.b, busy: p.e.busy + (p.e.two ? 0.01 : 0) });
      for (let i = 1; i < n; i++) {
        const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, f = 3 * u * t * t, g = t * t * t;
        put(a * p.x + b * (p.x + c.dx * k) + f * (q.x - q.dx * k) + g * q.x, a * p.z + b * (p.z + c.dz * k) + f * (q.z - q.dz * k) + g * q.z, e);
      }
    }
    for (const a of add) put(a.x, a.z, e);
    (c.dx = add.at(-1).dx), (c.dz = add.at(-1).dz), (c.e = e), (c.dir = dir);
    // as fast as the bend allows
    for (let i = max(1, first - 1); i < way.length - 1; i++) {
      const [a, b, d] = [way[i - 1], way[i], way[i + 1]], l = hypot(b.x - a.x, b.z - a.z) + hypot(d.x - b.x, d.z - b.z), by = abs(turned(atan2(d.x - b.x, d.z - b.z) - atan2(b.x - a.x, b.z - a.z)));
      b.v = max(2.2, min(b.v, sqrt(SIDE / max((2 * by) / l, 1e-4))));
    }
    // Now and then somebody stops at the side of a wide street, where nothing stands.
    if (e.two && e.busy >= 0.16 && e.long > 50 && !c.halt && this.rnd() < 0.09) {
      const at = way[first + round((way.length - first) * (0.35 + 0.4 * this.rnd()))], over = e.wide / 2 - 0.5 - e.lane, l = way[way.indexOf(at) - 1], dx = at.x - l.x, dz = at.z - l.z, d = hypot(dx, dz);
      if ([-2, 0, 2].every(k => [over, over + 0.8].every(r => this.free(at.x + (dx * k - dz * r) / d, at.z + (dz * k + dx * r) / d)))) c.halt = { s: at.s, over, left: 9 + 22 * this.rnd() };
    }
  }
  /** Where to at the end of this piece? Mostly straight on, along the bigger road. False: the road ends, or nobody may go on. */
  #next(c) {
    const node = c.dir > 0 ? c.e.b : c.e.a, may = node.out.filter(o => o.e !== c.e && (!o.e.way || o.e.way === o.dir)).map(({ e, dir }) => {
      const o = Roads.spot(e, dir > 0 ? 0 : e.long, {}), on = (o.dx * c.dx + o.dz * c.dz) * dir;
      return { e, dir, w: e.busy * (on < -0.55 ? 0.02 : 0.35 + max(on, 0) ** 2) * (e.blind ? 0.05 : 1) * (e.wide < 3.5 ? 0.15 : 1) };
    });
    let dice = this.rnd() * may.reduce((a, o) => a + o.w, 0);
    const o = may.find(o => (dice -= o.w) <= 0);
    if (!o) return false;
    this.#join(c, o.e, o.dir);
    return true;
  }
  /** The way s metres along, `over` metres to its right. */
  #at(c, s, over, o) {
    const { way } = c;
    let i = c.i;
    while (i > 0 && way[i].s > s) i--;
    while (i < way.length - 2 && way[i + 1].s <= s) i++;
    const a = way[max(i - 1, 0)], b = way[i], d = way[i + 1], e = way[min(i + 2, way.length - 1)], L = d.s - b.s || 1, t = clamp((s - b.s) / L, 0, 1), bx = (d.x - a.x) / (d.s - a.s || 1), bz = (d.z - a.z) / (d.s - a.s || 1), ex = (e.x - b.x) / (e.s - b.s || 1), ez = (e.z - b.z) / (e.s - b.s || 1);
    const t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = (t3 - 2 * t2 + t) * L, h3 = 3 * t2 - 2 * t3, h4 = (t3 - t2) * L;
    const dx = bx * (1 - t) + ex * t, dz = bz * (1 - t) + ez * t, l = hypot(dx, dz) || 1;
    (o.dx = dx / l), (o.dz = dz / l), (o.i = i);
    (o.x = h1 * b.x + h2 * bx + h3 * d.x + h4 * ex - o.dz * over), (o.z = h1 * b.z + h2 * bz + h3 * d.z + h4 * ez + o.dx * over);
    return o;
  }
  /* ---- one car ---- */
  /** A new one on a road near the eye, where nobody sees it come. */
  #send(eye, seen, jump) {
    const { rnd } = this;
    let dice = rnd() * this.sum, e;
    for (const p of this.near) if ((dice -= p.w) <= 0) { e = p.e; break; }
    if (!e) return;
    const s = rnd() * e.long, o = Roads.spot(e, s, {}), far = hypot(o.x - eye.x, o.z - eye.z), y = this.height(o.x, o.z);
    if (far > REACH || (far < 45 && !jump) || (seen(o.x, o.z, y + 1) && !(jump && far > 25))) return;
    // Most of them come towards him: those that drive away are soon gone.
    const to = sign((eye.x - o.x) * o.dx + (eye.z - o.z) * o.dz) || 1, dir = e.way || (rnd() < 0.75 ? to : -to);
    let pick = rnd(), kind = KINDS.findIndex(k => (pick -= k.often) <= 0);
    if (kind < 0) kind = 0;
    this.put(e, dir, dir > 0 ? s : e.long - s, kind, floor(rnd() * 1e6));
  }
  /** A car on this piece of road, s metres from where it came in. Null where another one is. */
  put(e, dir, s, kind = 0, look = 0) {
    const { half, base, wheel } = KINDS[kind], c = { alive: true, kind, half, base, wheel, look, way: [], joints: [], i: 0, s: 0, v: 0, a: 0, aside: 0, goal: 0, spin: 0, steer: 0, jam: 0, home: false, lit: 1, brake: 0, blink: 0, clock: look % 9, dive: 0, lean: 0, yaw: 0, turn: this.list.length % 2 > 0, fresh: true };
    this.#join(c, e, dir);
    c.s = min(half + 1 + s, max(c.way.at(-1).s - half, half + 1));
    this.#lay(c);
    const q = this.#at(c, c.s, 0, {});
    c.i = q.i;
    if (this.#all().some(p => hypot(p.x - q.x, p.z - q.z) < 14)) return null;
    c.v = c.way[c.i].v * 0.9;
    this.#place(c, 0);
    this.list.push(c);
    return c;
  }
  #all = () => (this.parked.length ? this.list.concat(this.around ?? []) : this.list);
  /** Always enough road before it. */
  #lay(c) {
    while (!c.last && c.way.at(-1).s < c.s + 60) if (!this.#next(c)) c.last = true;
  }
  /** Both axles on the way, the body between them, all wheels on the ground. */
  #place(c, dt) {
    const f = this.#at(c, c.s + c.base / 2, c.aside, this.#f), b = this.#at(c, c.s - c.base / 2, c.aside, this.#b), yaw = atan2(f.x - b.x, b.z - f.z), x = (f.x + b.x) / 2, z = (f.z + b.z) / 2, by = c.fresh ? 0 : turned(yaw - c.yaw);
    const sx = sin(yaw), cz = cos(yaw), H = (u, w) => this.height(x + sx * u + cz * w, z - cz * u + sx * w), h = c.base / 2, p = H(h, 0.75), q = H(h, -0.75), r = H(-h, 0.75), s = H(-h, -0.75);
    const nose = (p + q - r - s) / (4 * h), roll = (p + r - q - s) / 3, ease = c.fresh ? 1 : 1 - exp(-(0.5 + c.v) * dt * 0.8);
    c.nose = c.fresh ? nose : c.nose + (nose - c.nose) * ease, c.roll = c.fresh ? roll : c.roll + (roll - c.roll) * ease;
    if (dt > 0 && !c.fresh) (c.vx = (x - c.x) / dt), (c.vz = (z - c.z) / dt), (c.rate = by / dt);
    else c.vx = c.vz = c.rate = 0;
    const y = (p + q + r + s) / 4;
    c.vy = dt > 0 && !c.fresh ? (y - c.y) / dt : 0;
    (c.x = x), (c.y = y), (c.z = z), (c.yaw = c.fresh ? yaw : c.yaw + by);
    // It nods when it brakes and leans out of a bend, and its front wheels point where it goes.
    c.dive += (clamp(-c.a * 0.006, -0.014, 0.022) - c.dive) * (1 - exp(-6 * dt)), (c.lean += (clamp(c.rate * c.v * 0.008, -0.03, 0.03) - c.lean) * (1 - exp(-5 * dt)));
    const bend = c.v > 0.3 ? clamp(c.rate / c.v, -0.22, 0.22) : 0;
    if (c.v > 0.3) c.steer += (Math.atan(c.base * bend) - c.steer) * (1 - exp(-7 * dt));
    c.spin = (c.spin + (c.v * dt) / c.wheel) % (2 * PI);
    c.fresh = false;
  }
  #f = {};
  #b = {};
  #o = {};
  /** What is in its way, and what it does about it: how fast it may go, how far aside it drives. */
  #watch(c, others) {
    const look = clamp(9 + (c.v * c.v) / 2.6, 14, 46), n = floor(look / 1.5), from = c.s + c.half - 0.6, A = this.#ahead, road = c.way[c.i].e, o = this.#o;
    for (let k = 0; k <= n; k++) { this.#at(c, from + 1.5 * k, 0, o); (A[4 * k] = o.x), (A[4 * k + 1] = o.z), (A[4 * k + 2] = o.dx), (A[4 * k + 3] = o.dz); }
    const inWay = [];
    let meets = false, beside = false, lets = false;
    const add = (x, z, need, of) => {
      const ex = x - c.x, ez = z - c.z;
      if (ex * ex + ez * ez > (look + 8) ** 2) return;
      let best = 1e9, at = -1;
      for (let k = 0; k <= n; k++) { const d = (x - A[4 * k]) ** 2 + (z - A[4 * k + 1]) ** 2; if (d < best) (best = d), (at = k); }
      if (best > 49) return;
      const dx = x - A[4 * at], dz = z - A[4 * at + 1], fx = A[4 * at + 2], fz = A[4 * at + 3], on = dx * fx + dz * fz, w = dz * fx - dx * fz;
      const with_ = of ? of.vx * fx + of.vz * fz : 0, car = need === WIDE;
      if (at === 0 && on < -0.8 && on > -2 * c.half - 1.4 && abs(w) < need + 0.7) {
        beside = true; // it is beside him: he does not swing back yet
        if (car && abs(w) < 1.75 && ex * fx + ez * fz > 0.4 && with_ > -0.4) inWay.push({ w: 0, d: 0, need, speed: 0, follow: true }); // two came out of two roads at once: the one in front goes first
        return;
      }
      if (abs(on) > 2 || (at === 0 && on < -0.8)) return;
      if (car && with_ < -0.4 && abs(w) < 3.4) meets = true;
      if (of?.asks && !of.must && !c.lets && 1.5 * at + on < (c.v * c.v) / (2 * BRAKE) + 2.9) return; // too late to stop softly for somebody at a crossing
      if (of?.asks) lets = true;
      // Behind somebody who drives or only waits one stays behind.
      inWay.push({ w, d: max(1.5 * at + on - (car ? 0.9 : of?.asks ? 1.5 : 0.35), 0) /* before the setts, not on them */ * (with_ < -0.4 ? 0.5 : 1) /* it comes towards him: half the way is its own */, need, speed: max(with_, 0), follow: car && !of?.still && !of?.halts && with_ > -0.4 && (of.vx || of.vz ? true : sin(of.yaw) * fx - cos(of.yaw) * fz > 0.5) });
    };
    for (const q of others) {
      if (q === c) continue;
      if (q.half) { const r = q.half - 0.85; for (const k of [-1, 0, 1]) add(q.x + sin(q.yaw) * k * r, q.z - cos(q.yaw) * k * r, WIDE, q); }
      else add(q.x, q.z, ROUND, q);
    }
    c.lets = lets;
    const right = max(0, road.wide / 2 - 0.75 - road.lane, meets && !road.two ? 1.02 - road.lane : 0) /* where two meet on a small road, both have their wheels in the snow at its edge */, left = road.two ? (meets ? 0 : 1.6) : max(0, road.lane + road.wide / 2 - 0.75);
    let best = 1e9, goal = 0, free = 1e9;
    for (let a of SHIFTS) {
      if (a === 9) a = right;
      if (a > right || -a > left) continue;
      let block = 1e9, near = 0, lack = 0;
      for (const q of inWay) {
        const gap = abs(q.w - (q.follow ? 0 : a)) - q.need;
        if (gap < 0) (block = min(block, q.d - (q.follow ? 0 : 0.2))), q.follow || (lack = max(lack, -gap));
        else if (!q.follow) near = max(near, 0.5 - gap);
      }
      const cost = abs(a) * 0.35 + abs(a - c.goal) * 0.25 + near + (block < 1e8 ? 8 + 3 * lack - 0.1 * block : 0);
      if (cost < best) (best = cost), (goal = a), (free = block);
    }
    if (beside && abs(goal) < abs(c.goal)) goal = c.goal;
    c.goal = c.halt ? clamp(c.halt.over, 0, 1.6) * soft(c.halt.s - c.s, 26, 12) || goal : goal;
    // How fast: the bends ahead, whoever is in front, whoever walks close by.
    let v = 99;
    for (let k = c.i; k < c.way.length && c.way[k].s < c.s + 46; k++) v = min(v, sqrt(c.way[k].v ** 2 + 2 * BRAKE * 0.8 * max(c.way[k].s - c.s, 0)));
    for (const q of inWay) {
      const gap = abs(q.w - (q.follow ? 0 : c.aside)) - q.need;
      if (q.follow ? gap < 0 : gap < -0.05) v = min(v, sqrt(q.speed ** 2 + 2 * BRAKE * max(q.d - 1.3 - (q.follow ? 0.9 + 0.7 * min(q.speed, c.v) : 0), 0)));
      else if (gap < 0.55 && q.d < 16) v = min(v, q.need === WIDE ? 3.6 : 2.6 + 3 * max(gap, 0) + 0.12 * q.d);
    }
    if (c.last) v = min(v, sqrt(2 * BRAKE * 0.7 * max(c.way.at(-1).s - c.half - c.s, 0)));
    if (c.halt) v = min(v, sqrt(2 * BRAKE * 0.6 * max(c.halt.s - c.s, 0)));
    return v;
  }
  #ahead = new Float64Array(4 * 40);
  /** Where roads meet, whoever comes along the smaller one lets the other go first. */
  #yields(c) {
    while (c.joints.length && c.joints[0].s < c.s + c.half - 1.5) c.joints.shift();
    const j = c.joints[0], d = j && j.s - c.s - c.half;
    if (!j || d > 26 || j.node.out.length < 3) return 99;
    for (const q of this.list) {
      if (q === c || !q.joints) continue;
      const k = q.joints[0], f = k && k.s - q.s - q.half;
      if (!k || k.node !== j.node || f > 24 || k.s === undefined || q.halt || (q.v < 0.4 && q.jam > 1)) continue;
      if (k.busy > j.busy + 0.005 || (abs(k.busy - j.busy) <= 0.005 && (f < d - 3 || (abs(f - d) <= 3 && q.look > c.look)))) return sqrt(2 * BRAKE * max(d - 0.5, 0));
    }
    return 99;
  }
  /** Is a car coming to this place, so that nobody should step into the road? */
  comes(x, z) {
    return this.list.some(c => { const dx = x - c.x, dz = z - c.z, d = hypot(dx, dz); return d < 5 || (c.v > 0.5 && d < 9 + 3.5 * c.v && dx * c.vx + dz * c.vz > 0.4 * d * c.v); });
  }
  /** Do they let somebody go over there? c: a crossing (errands.js). None is on it, and none comes that does not slow down for it. */
  lets({ x, z, fx, fz, half }) {
    return !this.list.some(c => {
      const dx = c.x - x, dz = c.z - z, along = dx * fz - dz * fx, v = c.vx * fz - c.vz * fx, d = abs(along) - c.half;
      if (abs(dx * fx + dz * fz) > half + 1 || d > 60) return false;
      return d < 0.6 || (along * v < 0 && abs(v) > 0.6 && d < 3 + 4.5 * abs(v));
    });
  }
  /** One step. eye: who looks; me: { x, z, vx, vz } of the rider or null; people: everybody on foot; seen(x, z, y): is this place in the picture. */
  update(dt, eye, me, hour, people, seen) {
    const moved = this.from ? hypot(eye.x - this.from.x, eye.z - this.from.z) : 1e9, jump = moved > 400 || this.first;
    if (moved > 30) {
      this.from = { x: eye.x, z: eye.z };
      this.sum = 0, this.near = [];
      for (const e of this.roads.pieces) {
        const [a, b, c, d] = e.box;
        if (hypot(eye.x - clamp(eye.x, a, c), eye.z - clamp(eye.z, b, d)) > REACH) continue;
        let n = 0;
        for (let i = 0; i < e.n; i += 2) if (hypot(e.x[i] - eye.x, e.z[i] - eye.z) < REACH) n++;
        const w = (n * 2 * e.step * e.busy * (e.blind ? 0.1 : 1) * (e.wide < 3.5 ? 0.2 : 1)) / 1000;
        if (w) this.near.push({ e, w }), (this.sum += w);
      }
      this.around = this.parked.filter(p => hypot(p.x - eye.x, p.z - eye.z) < GONE);
      this.first = false;
    }
    if (!this.sum && !this.list.length) return;
    const want = round(share(hour) * min(this.many, 14 * this.sum));
    this.wait = (this.wait ?? 0) - dt;
    if (this.list.length < want && (jump || this.wait <= 0)) {
      for (let k = 0; k < (jump ? 60 : 3) && this.list.length < want; k++) this.#send(eye, seen, jump);
      this.wait = 0.4; // not all at once: they come in ones and twos
    }
    const others = [...this.list, ...(this.around ?? []), ...(this.list.length ? people.filter(p => p.alive && this.list.some(c => abs(p.x - c.x) < 50 && abs(p.z - c.z) < 50)) : [])];
    if (me) others.push(me);
    for (const c of this.list) {
      c.clock += dt;
      if (c.home) {
        // It is there: the lights go out, nobody drives any more.
        c.home += dt, (c.v = c.vx = c.vz = c.vy = c.rate = c.a = 0), (c.brake = c.blink = 0), (c.lit = +(c.home < 3.5));
        if (c.home > 20 && !seen(c.x, c.z, c.y + 1)) c.alive = false;
        continue;
      }
      // Each looks about in every second picture, half of them in this one.
      if ((c.turn = !c.turn) || c.may === undefined) c.may = min(this.#watch(c, others), this.#yields(c));
      let goal = c.may;
      const waits = c.halt && c.halt.s - c.s < 0.4;
      c.halts = !!c.halt && c.halt.s - c.s < 16;
      if (waits) { goal = 0; if ((c.halt.left -= dt) < 0) (c.halt = null), (c.goal = 0); }
      if (goal < 0.12) goal = 0;
      c.jam = goal < 0.3 && !waits ? c.jam + dt : max(0, c.jam - dt);
      const want = clamp((goal - c.v) * (goal < c.v ? 5 : 2.2), -5.5, PUSH * (1 - 0.35 * clamp(c.v / 12, 0, 1)));
      c.a += clamp(want - c.a, -14 * dt, 5 * dt);
      if (want < -4.5) c.a = want;
      c.v = max(0, c.v + c.a * dt);
      if (!goal && c.v < 0.25) c.v = 0, c.a = max(c.a, 0);
      c.brake = +(c.a < -0.35 || (!c.v && !waits)), c.blink = c.halts ? 1 : 0;
      c.s += c.v * dt;
      const by = 0.24 * c.v * dt;
      c.aside += clamp((c.goal - c.aside) * (1 - exp(-1.5 * dt)), -by, by);
      this.#lay(c);
      while (c.i < c.way.length - 2 && c.way[c.i + 1].s <= c.s) c.i++;
      if (c.i > 30) (c.way.splice(0, 20), (c.i -= 20));
      this.#place(c, dt);
      if (c.last && !c.v && c.way.at(-1).s - c.half - c.s < 1.2) c.home = 0.01;
      const far = hypot(c.x - eye.x, c.z - eye.z);
      if (far > GONE || (c.jam > 14 && !seen(c.x, c.z, c.y + 1))) c.alive = false;
    }
    if (this.list.some(c => !c.alive)) this.list = this.list.filter(c => c.alive);
  }
  /** Somebody at p runs into one: push(nx, nz, depth) puts him out again. */
  meet(p, push) {
    for (const c of this.#all()) {
      const dx = p.x - c.x, dz = p.z - c.z;
      if (dx * dx + dz * dz > 16 || p.y > c.y + 1.5) continue;
      const fx = sin(c.yaw), fz = -cos(c.yaw), on = dx * fx + dz * fz, side = -dx * fz + dz * fx, L = c.half + 0.3 - abs(on), W = 1.18 - abs(side);
      if (L <= 0 || W <= 0) continue;
      if (L < W) push(fx * sign(on), fz * sign(on), L);
      else push(-fz * sign(side), fx * sign(side), W);
    }
  }
}
const SHIFTS = [0, -0.4, 0.3, -0.8, 0.6, -1.2, -1.6, 9]; // 9: as far to the right as there is room
