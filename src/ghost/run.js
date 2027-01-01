// One run in a few kilobytes. About ten times a second, and in the very picture he leaves the snow, lands, falls or stands up again: when it was, where he was, and how the
// board and the legs were. Whole numbers only, a minute at a time packed by pack.js. The height of a rider on the snow is not kept: it comes from the ground.
// `Way` is such a run laid out again: every moment of it, smooth between the points.
import { put, take, most } from './pack.js';
const { abs, floor, hypot, max, min, round, PI } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  wrap = a => a - 2 * PI * round(a / (2 * PI));
export const GRABS = ['', 'indy', 'mute', 'melon', 'stale', 'nose', 'tail'];
const FLIES = 1,
  FALLS = 2,
  CUT = 4, // set somewhere else before this point (R): no way leads here
  BACK = 64, // on skis: he rides backwards (on a board nose and tail are the same)
  EVERY = 0.1, // seconds between two points
  ROWS = 640, // a little over a minute
  // name: how many steps to a unit, and whether it moves by itself (2) or stays where it is (1)
  COLUMNS = { t: [2000, 2], x: [256, 2], z: [256, 2], up: [128, 2], heading: [512, 2], edge: [128, 1], slip: [32, 1], flip: [64, 2], legs: [1, 1], keys: [1, 1], state: [1, 1] },
  NAMES = Object.keys(COLUMNS),
  W = NAMES.length,
  VERSION = 1;
const C = Object.fromEntries(NAMES.map((n, i) => [n, i])),
  SCALE = NAMES.map(n => COLUMNS[n][0]),
  scratch = new Uint8Array(W * most(ROWS) + 2);

/** Writes a run while it is ridden. Nothing is made anew except once a minute, when a page is packed. */
export class Writer {
  #rows = new Int32Array(ROWS * W);
  #now = new Int32Array(W);
  begin({ x, z, heading, hour = 0, day = '', craft = 'board' }) {
    this.start = { x, z, heading, hour, day, craft };
    this.pages = [];
    this.n = this.count = 0;
    this.t = this.long = this.drop = this.top = 0;
    this.next = 0;
    this.was = -1;
    this.turned = heading;
    this.cut = false;
    this.kept = true;
    this.px = NaN;
    return this;
  }
  /** r: the rider (src/rider.js), at: where he is in this picture, ground: how high it is, fallen: the body has him. dt: seconds since the last picture. */
  add(r, at, ground, fallen, dt) {
    if (this.count) this.t += dt;
    const flies = !fallen && !r.grounded,
      state = (flies ? FLIES : 0) | (fallen ? FALLS : 0);
    if (this.px === this.px) {
      const d = hypot(at.x - this.px, at.z - this.pz);
      if (this.cut || d > 4 + 60 * dt) this.cut = true;
      else {
        this.long += hypot(d, at.y - this.py);
        this.drop += max(this.py - at.y, 0);
        if (!fallen) this.top = max(this.top, r.vel.length());
      }
    }
    this.px = at.x;
    this.py = at.y;
    this.pz = at.z;
    // What this picture says, in whole numbers. It is written down when its time has come, and also when the next one is of another kind: both sides of every corner.
    const o = this.#now,
      i = r.input,
      turns = state !== this.was || this.cut;
    if (turns && this.count && !this.kept) this.#keep();
    this.turned += wrap(r.heading - this.turned);
    o[C.t] = round(this.t * SCALE[C.t]);
    o[C.x] = round(at.x * SCALE[C.x]);
    o[C.z] = round(at.z * SCALE[C.z]);
    o[C.up] = flies ? round(max(at.y - ground.height(at.x, at.z), 0) * SCALE[C.up]) : 0;
    o[C.heading] = round(this.turned * SCALE[C.heading]);
    o[C.edge] = round(r.edge * SCALE[C.edge]);
    o[C.slip] = round(r.slip * SCALE[C.slip]);
    o[C.flip] = round(r.flip * SCALE[C.flip]);
    o[C.legs] = round(clamp(r.charge, 0, 1) * 7) | (round(clamp(r.compress, 0, 1) * 7) << 3);
    o[C.keys] = round(clamp(i.steer, -1, 1) * 3) + 3 + 8 * round(clamp(i.tuck, 0, 1) * 3) + 32 * round(clamp(i.brake, 0, 1) * 3);
    o[C.state] = state | (this.cut ? CUT : 0) | (max(r.grab > 0.4 ? GRABS.indexOf(r.grabKind) : 0, 0) << 3) | (abs(r.about) > PI / 2 ? BACK : 0);
    this.was = state;
    this.kept = this.cut = false;
    if (turns || this.t >= this.next) this.#keep();
  }
  #keep() {
    if (this.n === ROWS) this.#page();
    this.#rows.set(this.#now, this.n++ * W);
    this.count++;
    this.next = this.t + EVERY;
    this.kept = true;
  }
  #page() {
    let at = 2;
    scratch[0] = this.n & 255;
    scratch[1] = this.n >> 8;
    NAMES.forEach((name, c) => (at = put(this.#rows, c, W, this.n, COLUMNS[name][1], scratch, at)));
    this.pages.push(scratch.slice(0, at));
    this.n = 0;
  }
  /** Everything up to now as bytes. The run goes on. */
  bytes() {
    if (this.count && !this.kept) this.#keep(); // up to this very picture
    const { n } = this,
      pages = this.pages.slice();
    if (n) this.#page(), pages.push(this.pages.pop()), (this.n = n);
    const out = new Uint8Array(1 + pages.reduce((s, p) => s + p.length, 0));
    out[0] = VERSION;
    let at = 1;
    for (const p of pages) out.set(p, at), (at += p.length);
    return out;
  }
  /** What a list says about it. */
  get facts() {
    return { ...this.start, time: this.t, long: this.long, drop: this.drop, top: this.top, endX: this.px, endZ: this.pz };
  }
}

/** A run laid out: columns of numbers in metres, seconds and radians, and `at(time)`. */
export class Way {
  constructor(bytes, ground) {
    if (bytes[0] !== VERSION) throw Error('This run was written by another version.');
    let n = 0;
    const pages = [];
    for (let at = 1; at < bytes.length; ) {
      const rows = bytes[at] | (bytes[at + 1] << 8),
        a = new Int32Array(rows * W);
      at += 2;
      NAMES.forEach((name, c) => (at = take(bytes, at, rows, COLUMNS[name][1], a, c, W)));
      pages.push(a);
      n += rows;
    }
    this.n = n;
    this.ground = ground;
    for (const [c, name] of NAMES.entries()) {
      const v = (this[name] = new Float64Array(n));
      let k = 0;
      for (const a of pages) for (let i = c; i < a.length; i += W) v[k++] = a[i] / SCALE[c];
    }
    // The height in the world: ground and what he flew above it.
    this.y = this.up.map((u, i) => ground.height(this.x[i], this.z[i]) + u);
    for (const k of ['x', 'y', 'z', 'heading']) this['d' + k] = this.#slopes(this[k], k === 'heading' ? 14 : Infinity); // landing the wrong way round, nose and tail change places at once
    // Boxes round every 32 points: who asks whether a line is near need not go through all of it.
    this.boxes = [];
    for (let i = 0; i < n; i += 32) {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let k = i; k < min(i + 33, n); k++) (b[0] = min(b[0], this.x[k])), (b[1] = min(b[1], this.z[k])), (b[2] = max(b[2], this.x[k])), (b[3] = max(b[3], this.z[k]));
      this.boxes.push(b);
    }
  }
  get duration() {
    return this.n ? this.t[this.n - 1] : 0;
  }
  is(i, what) {
    return (this.state[i] & what) !== 0;
  }
  cut(i) {
    return this.is(i, CUT);
  }
  flies(i) {
    return this.is(i, FLIES);
  }
  falls(i) {
    return this.is(i, FALLS);
  }
  /** Speeds at the points, from both neighbours; across a cut and where the snow ends only from one side. */
  #slopes(v, fastest) {
    const { n, t } = this,
      out = new Float64Array(n),
      joined = i => i > 0 && i < n && !this.cut(i) && t[i] > t[i - 1] && abs(v[i] - v[i - 1]) <= fastest * (t[i] - t[i - 1]);
    for (let i = 0; i < n; i++) {
      const a = joined(i),
        b = joined(i + 1),
        before = a ? (v[i] - v[i - 1]) / (t[i] - t[i - 1]) : 0,
        after = b ? (v[i + 1] - v[i]) / (t[i + 1] - t[i]) : 0;
      if (a && b) {
        const h = t[i] - t[i - 1],
          k = t[i + 1] - t[i];
        out[i] = (before * k + after * h) / (h + k);
      } else out[i] = a ? before : after;
    }
    return out;
  }
  /** The point at or before a time. */
  index(time) {
    const { t, n } = this;
    let i = this.last ?? 0;
    if (!(t[i] <= time)) i = 0;
    if (time - t[i] > 3) {
      let b = n - 1;
      while (b - i > 1) {
        const m = (i + b) >> 1;
        t[m] <= time ? (i = m) : (b = m);
      }
    }
    while (i < n - 2 && t[i + 1] <= time) i++;
    return (this.last = i);
  }
  /** Fill `out` with him at that time: place, speed and everything the body is worked out from. */
  at(time, out) {
    const { t, ground } = this,
      i = this.index(time),
      j = min(i + 1, this.n - 1),
      held = this.cut(j) && j > i,
      h = held ? 0 : t[j] - t[i],
      f = h > 0 ? clamp((time - t[i]) / h, 0, 1) : 0,
      g = f * f * (3 - 2 * f),
      p = f * (1 - f) ** 2 * h,
      q = f * f * (f - 1) * h,
      a = h > 0 ? (6 * f * (1 - f)) / h : 0,
      b = 1 - 4 * f + 3 * f * f,
      c = 3 * f * f - 2 * f,
      way = (v, d) => v[i] + (v[j] - v[i]) * g + d[i] * p + d[j] * q,
      fast = (v, d) => (h > 0 ? (v[j] - v[i]) * a + d[i] * b + d[j] * c : 0),
      line = v => (held ? v[i] : mix(v[i], v[j], f));
    out.x = way(this.x, this.dx);
    out.z = way(this.z, this.dz);
    out.vx = fast(this.x, this.dx);
    out.vz = fast(this.z, this.dz);
    const flies = this.flies(i) || (this.flies(j) && f > 0.5),
      s = ground.sample(out.x, out.z);
    out.gx = s.gx;
    out.gz = s.gz;
    out.ground = s.y;
    out.up = this.flies(i) && !held ? max((this.flies(j) ? way(this.y, this.dy) : mix(this.y[i], this.y[j], f) + 4.905 * h * h * f * (1 - f)) - s.y, 0) : 0;
    out.y = s.y + out.up;
    out.vy = out.up > 0 ? fast(this.y, this.dy) : out.vx * s.gx + out.vz * s.gz;
    out.flies = flies && out.up > 0;
    out.fallen = this.falls(i);
    const flips = abs(this.heading[j] - this.heading[i]) > 14 * h;
    out.heading = flips ? this.heading[f < 0.5 ? i : j] : way(this.heading, this.dheading);
    out.turning = flips ? 0 : fast(this.heading, this.dheading);
    out.edge = line(this.edge);
    out.rolling = h > 0 ? (this.edge[j] - this.edge[i]) / h : 0;
    out.slip = line(this.slip);
    out.flip = line(this.flip);
    out.flipping = h > 0 ? (this.flip[j] - this.flip[i]) / h : 0;
    const part = (v, step, size) => mix(floor(v[i] / step) % size, floor(v[j] / step) % size, held ? 0 : f);
    out.charge = part(this.legs, 1, 8) / 7;
    out.compress = part(this.legs, 8, 8) / 7;
    out.steer = (part(this.keys, 1, 8) - 3) / 3;
    out.tuck = part(this.keys, 8, 4) / 3;
    out.brake = part(this.keys, 32, 4) / 3;
    out.grab = GRABS[(this.state[i] >> 3) & 7] ?? '';
    out.back = this.is(i, BACK);
    return out;
  }
  /** Where the way from a to b comes nearer to this line than `reach`: the time there, or null. */
  meets(ax, az, bx, bz, reach = 1.5) {
    const { x, z, t, boxes, n } = this,
      lx = min(ax, bx) - reach,
      lz = min(az, bz) - reach,
      hx = max(ax, bx) + reach,
      hz = max(az, bz) + reach;
    let best = reach,
      when = null;
    for (let k = 0; k < boxes.length; k++) {
      const o = boxes[k];
      if (o[0] > hx || o[1] > hz || o[2] < lx || o[3] < lz) continue;
      for (let i = 32 * k; i < min(32 * k + 32, n - 1); i++) {
        if (this.cut(i + 1)) continue;
        const ux = x[i + 1] - x[i],
          uz = z[i + 1] - z[i],
          vx = bx - ax,
          vz = bz - az,
          den = vx * uz - vz * ux;
        if (abs(den) > 1e-9) {
          // do the two cross?
          const m = ((x[i] - ax) * uz - (z[i] - az) * ux) / den,
            w = ((x[i] - ax) * vz - (z[i] - az) * vx) / den;
          if (m >= 0 && m <= 1 && w >= 0 && w <= 1) return t[i] + (t[i + 1] - t[i]) * w;
        }
        const l = ux * ux + uz * uz,
          w = l > 0 ? clamp(((bx - x[i]) * ux + (bz - z[i]) * uz) / l, 0, 1) : 0,
          d = hypot(x[i] + ux * w - bx, z[i] + uz * w - bz);
        if (d < best) (best = d), (when = t[i] + (t[i + 1] - t[i]) * w);
      }
    }
    return when;
  }
  /** When he is on the snow again: for legs that reach for it. */
  lands(time) {
    let i = this.index(time);
    while (i < this.n - 1 && this.flies(i)) i++;
    return max(this.t[i] - time, 0);
  }
}
