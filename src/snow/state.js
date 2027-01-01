// What kind of snow lies where, now. One rule in plain numbers: boots, board, sound, the ground's picture and the machines all ask it. docs/SNOW_STATE.md says why.
// No map of depths is kept. New snow is a running total for each way a place is used (left alone, a run, a salted road, trodden), and whoever clears a square only
// notes how high the total stood then. Sun, frost and use follow from the hour, so any hour can be turned to at once; only what falls and settles needs time to pass.
import { sunAt } from '../daytime.js';
import { belt } from '../mountain.js';
import { blackIce } from './asphalt.js';
const N = 128, CELL = 8, // the squares round him that remember what their place is like
  SQUARE = 4, SLOTS = 1 << 14, // the squares that were cleared, and how many of them are kept
  PACE = 0.7 / 60, // hours of weather in a second of play, besides what the clock itself turns
  RATE = 0.025, // metres of new snow in an hour of hard snowfall
  START = 0.08, // what lies already when a game begins on a snowing day
  DEEP = 0.16, // metres: untouched snow on an ordinary day, the depth the board was tuned in
  THICK = 0.64, // metres that fill the first byte of `field`
  WILD = 0, RUN = 1, ROAD = 2, FOOT = 3, // who uses a place
  HOURS = [9.5, 11, 12.5, 14, 15.5], // when the sun is looked for
  SHINE = { clear: 1, bright: 0.85, sea: 0.9, misty: 0.6, snowing: 0.05 }, // how much of it a day lets through
  HOW = { plough: 0, salt: 1, groom: 2, tread: 3 },
  LASTS = [8, 8, 5, 12], // hours until what they did no longer shows
  F = { sun: 0, wind: 5, busy: 6, home: 7, tilt: 8, high: 9, run: 10, rock: 11, trees: 12, ice: 13, bare: 14, stone: 15, way: 16, path: 17 }, WIDE = 18,
  // Heights, each a number of its own (a list spread out in every cell costs a fifth more): half a degree by day; where snow stays loose; where the wind blows; where more of it falls.
  VILLAGE = belt(1650), COLD = belt(2200), CALM = belt(1850), STORM = belt(2700), LITTLE = belt(1700), MORE = belt(3200),
  LOW = Math.max(0, Math.floor(belt(500))), HIGH = 14; // metres where the heights begin that a square remembers, and in a step of them
const { sin, cos, min, max, abs, exp, floor, sqrt, hypot, PI } = Math,
  sat = v => (v < 0 ? 0 : v > 1 ? 1 : v),
  mix = (a, b, t) => a + (b - a) * t,
  ramp = (x, a, b) => ((x = sat((x - a) / (b - a))), x * x * (3 - 2 * x));
/** How far the day has ridden out the runs by the hour, 0 to 1: nobody yet at nine, a quarter at eleven, all of it at four; between half past seven and half past eight in the evening the machines level it again (as in everyday.js). */
export const riddenBy = hour => ramp(hour, 8.6, 15.8) * (1 - ramp(hour, 19.5, 20.5));
/** ... and how much of that a place takes, by how many come by (0..1) and how steep it is (rise per metre): on a steep busy pitch all of it, on a quiet flat way a seventh. */
export const wears = (busy, tilt) => (0.3 + 0.7 * ramp(busy, 0.1, 0.6)) * (0.45 + 0.55 * ramp(tilt, 0.15, 0.45));
/** The air over the snow in degrees: its lowest at seven, its highest at two; 6.5 degrees less every 1000 m, and as much colder as the woods end lower. */
export const air = (y, hour, sunny) => {
  const h = hour < 7 ? hour + 24 : hour, c = h < 14 ? -cos((PI * (h - 7)) / 7) : 2 * (1 - (h - 14) / 17) ** 2 - 1; // under a clear sky most of the warmth is gone by nine in the evening
  return 0.5 - 0.0065 * (y - VILLAGE) - 3 * (1 - sunny) + 3.7 * (0.4 + 0.6 * sunny) * c;
};

export class SnowState {
  hour = null;
  age = 0; // hours of weather since the beginning
  fallen = 0; // metres of new snow since then, as it lay down; only ever grows
  sunny = 1; // how much sun the last day brought, 0 to 1
  /** For the graphics chip: N by N squares of CELL metres, wrapped (square i, j lies at i mod N, j mod N, counted from the zero of the map). Four bytes: the root of new
      loose snow over THICK, ice, wet, ribs; in `more` a second word, whose first byte is the root of the new snow lying on roads there, the next two the way downhill, the last how far water on roads is frozen (src/snow/ice.js reads both). Right within 500 m of him. `version` grows when there is something new to send, twice a second at most. */
  field = { data: new Uint8Array(4 * N * N), more: new Uint8Array(4 * N * N), size: N, cell: CELL, thick: THICK, version: 0 };
  /** What a square is like whatever the hour, four bytes each, in the same order: how much of the day's riding it takes (`wears`), one that is free, how glazed its crust is by now, and, where hands have shaped the snow, how far the day was then (0: nobody did).
      The shape of the ground hangs on the first and the last (`drift` in src/wobble/, here and on the chip). whole: grows when all of them are others, some: when a few at the far edge are. */
  kinds = { data: new Uint8Array(4 * N * N), whole: 0, some: 0 };
  /** The hour at which the tracks of the day were last laid (src/snowday.js). The runs are as ridden out as they were then: nothing on them changes while somebody looks. null: the clock's own. */
  laid = null;
  #held = new Map(); // squares in which hands have shaped snow, and how far the day was
  #sum = new Float64Array(4); // new snow lying loose, by who uses the place ...
  #gone = new Float64Array(4); // ... and how far it has settled and been worked: the snow of an hour ago is exp(what was added since) times less
  #keys = new Int32Array(SLOTS);
  #at = new Float64Array(2 * SLOTS); // the two totals above when a square was cleared
  #when = new Float32Array(SLOTS);
  #what = new Uint8Array(SLOTS); // who uses it, and in the upper half what was done
  #any = false;
  #cells = new Uint8Array(WIDE * N * N);
  #owner = new Int32Array(N * N).fill(-1);
  #p = new Float64Array(WIDE); // the place in question
  #lies = new Float64Array(4); // new snow there, by use
  #marks = new Float64Array(4); // how fresh the work of each machine is there, 0 to 1
  #cell = { loose: 0, new: 0, fresh: 0, soft: 0, hard: 0, ice: 0, wet: 0, ribs: 0, bare: 0, worn: 0, crust: 0 };
  #out = { ...this.#cell };
  #frost = 0;
  #row = 0;
  #since = 0;
  #dirty = false;
  #houses = new Map();
  /** near(x, z): how deep a place lies in roads and paths (`inside` in ways.js). houses: six numbers each (x, z, angle, half width, half depth, ..). */
  constructor({ ground, traffic = null, near = null, houses = null }) {
    Object.assign(this, { ground, traffic, near, houses });
    this.suns = HOURS.map(h => {
      const { elevation, azimuth } = sunAt(h), e = (elevation * PI) / 180, a = (azimuth * PI) / 180;
      return { x: sin(a) * cos(e), y: sin(e), z: -cos(a) * cos(e), rise: Math.tan(e), dx: sin(a), dz: -cos(a) };
    });
    for (let i = 0; houses && i < houses.length; i += 6) {
      const r = hypot(houses[i + 3], houses[i + 4]) + 32;
      for (let a = floor((houses[i] - r) / 40); a <= (houses[i] + r) / 40; a++)
        for (let b = floor((houses[i + 1] - r) / 40); b <= (houses[i + 1] + r) / 40; b++) {
          const k = a * 4096 + b, list = this.#houses.get(k);
          list ? list.push(i) : this.#houses.set(k, [i]);
        }
    }
  }
  /** Each picture. x, z: where he is; dt: seconds; hour: of the clock, also when it is turned by hand (up to twelve hours at once; turned back, no snow goes up again). */
  step(dt, { hour, snowing = 0, day = 'clear', x = 0, z = 0 }) {
    const shine = SHINE[day] ?? 0.7;
    if (this.hour === null) {
      this.hour = hour;
      this.begin(day);
    }
    const turned = max(((hour - this.hour + 36) % 24) - 12, 0);
    this.hour = hour;
    for (let left = turned + max(dt, 0) * PACE; left > 1e-9; ) {
      const h = min(left, 0.5);
      this.#pass(h, (hour - min(left, turned) + h / 2 + 24) % 24, snowing, shine);
      left -= h;
    }
    this.#follow(x, z, turned > 0.02 ? 4 : 1);
    this.#since += dt;
    if (this.#dirty && this.#since >= 0.5) (this.#dirty = false), (this.#since = 0), this.field.version++;
  }
  /** A game starts on such a day: whatever fell before is settled and worked. */
  begin(day) {
    this.sunny = max(SHINE[day] ?? 0.7, 0.35);
    this.#sum.fill((this.fallen = day === 'snowing' ? START : 0));
    this.#keys.fill(0);
    this.#any = false;
  }
  #pass(h, hour, snowing, shine) {
    const fall = RATE * snowing, open = ramp(hour, 8.7, 10) * (1 - ramp(hour, 16, 17.5)), night = hour > 12 ? ramp(hour, 18.5, 20) : 1 - ramp(hour, 5, 7), out = ramp(hour, 6.5, 9) * (1 - ramp(hour, 20, 23)), settles = 1 / 24;
    this.age += h;
    this.fallen += fall * h;
    this.sunny += (shine - this.sunny) * (1 - exp(-h / 9));
    for (let c = 0; c < 4; c++) {
      // Skiers press it down and push it aside, groomers till it under by night. Ploughs do not get ahead of a storm: they win when it is over.
      const k = settles + (c === RUN ? open / 6 + night / 1.2 : c === ROAD ? 0.02 + (1 - snowing) / 2.5 : c === FOOT ? out / 9 : 0), e = exp(-k * h);
      this.#sum[c] = this.#sum[c] * e + (fall * (1 - e)) / k;
      this.#gone[c] += k * h;
    }
  }
  /** A machine or many boots pass over x, z and leave a lane so many metres wide. Call it as they go, every metre or two. */
  clear(x, z, wide, how) {
    const did = HOW[how], r = wide / 2 + SQUARE / 2;
    for (let j = floor((z - r) / SQUARE); j <= (z + r) / SQUARE; j++)
      for (let i = floor((x - r) / SQUARE); i <= (x + r) / SQUARE; i++) {
        const u = (i + 0.5) * SQUARE, v = (j + 0.5) * SQUARE;
        if (hypot(u - x, v - z) > r) continue;
        const d = this.near?.(u, v), c = how === 'groom' ? RUN : d && max(d.bare, d.stone) > -SQUARE ? ROAD : d && d.way > -SQUARE ? FOOT : this.ground.surface(u, v, 0) > 0.3 ? RUN : WILD,
          key = this.#key(i, j);
        let s = this.#find(key), before = 0;
        if (s >= 0) {
          if ((this.#what[s] & 15) === c) before = this.#at[2 * s] * exp(this.#at[2 * s + 1] - this.#gone[c]);
        } else {
          // Four places it may lie in: a free one, or the one cleared longest ago.
          const h = this.#hash(key);
          s = h;
          for (let k = 0; k < 4; k++) { const o = (h + k) & (SLOTS - 1); if (!this.#keys[o]) { s = o; break; } if (this.#when[o] < this.#when[s]) s = o; }
        }
        const lay = max(this.#sum[c] - before, 0), left = did === 0 ? min(lay, 0.004) : did === 1 ? (lay < 0.03 ? 0 : 0.6 * lay) : did === 2 ? 0 : 0.35 * lay;
        this.#keys[s] = key;
        this.#at[2 * s] = this.#sum[c] - left;
        this.#at[2 * s + 1] = this.#gone[c];
        this.#when[s] = this.age;
        this.#what[s] = c | (did << 4);
        this.#any = true;
      }
    this.#show(floor(x / CELL), floor(z / CELL));
  }
  /** New snow on the roads where nobody has cleared them, metres. */
  get onRoads() { return this.#sum[ROAD]; }
  /** ... and on open ground and on runs. */
  get onSlopes() { return this.#sum[WILD]; }
  /** The least of it on a road in or beside square i, j: right behind the plough the whole square counts as cleared, or the road would stay grey along its edges. */
  #onRoad(i, j) {
    let least = this.#sum[ROAD];
    if (this.#any) for (let v = 2 * j - 1; v < 2 * j + 3; v++) for (let u = 2 * i - 1; u < 2 * i + 3; u++) {
      const s = this.#find(this.#key(u, v));
      if (s >= 0 && (this.#what[s] & 15) === ROAD) least = min(least, this.#sum[ROAD] - this.#at[2 * s] * exp(this.#at[2 * s + 1] - this.#gone[ROAD]));
    }
    return max(least, 0);
  }
  #key(i, j) { return (j + 8192) * 16384 + i + 8193; }
  #hash(key) { return (Math.imul(key, 0x9e3779b1) >>> 18) & (SLOTS - 1); }
  #find(key) {
    const h = this.#hash(key);
    for (let k = 0; k < 4; k++) if (this.#keys[(h + k) & (SLOTS - 1)] === key) return (h + k) & (SLOTS - 1);
    return -1;
  }
  /** What of the new snow still lies at x, z, and who worked there lately. Between the squares it goes over evenly. */
  #cleared(x, z) {
    const l = this.#lies, m = this.#marks, S = this.#sum;
    (l[0] = S[0]), (l[1] = S[1]), (l[2] = S[2]), (l[3] = S[3]);
    m[0] = m[1] = m[2] = m[3] = 0;
    if (!this.#any) return;
    const u = x / SQUARE - 0.5, v = z / SQUARE - 0.5, i = floor(u), j = floor(v), a = u - i, b = v - j;
    for (let k = 0; k < 4; k++) {
      const s = this.#find(this.#key(i + (k & 1), j + (k >> 1)));
      if (s < 0) continue;
      const w = (k & 1 ? a : 1 - a) * (k >> 1 ? b : 1 - b), c = this.#what[s] & 15, did = this.#what[s] >> 4;
      l[c] -= w * this.#at[2 * s] * exp(this.#at[2 * s + 1] - this.#gone[c]);
      m[did] += w * exp((this.#when[s] - this.age) / LASTS[did]);
    }
    for (let c = 0; c < 4; c++) if (l[c] < 0) l[c] = 0;
  }
  /** The snow at a place. One shared object: loose (metres one goes through), new (how much of that has just fallen), fresh 0..1 (how much that hides what lies under it), soft (how
      deep the board rides: 1 is untouched snow on an ordinary day), hard, ice, wet, ribs, bare 0..1, worn 0..1 (how ridden out a run is just there: 0 the machine has just been over it, 1 a steep busy pitch at four),
      crust 0..1 (off the runs: a skin that sun by day and frost by night have drawn over it). */
  at(x, z) {
    const { ground } = this, out = this.#out, p = this.#p;
    if (ground.floors?.(x, z)) {
      for (const k in out) out[k] = 0;
      out.hard = out.bare = 1;
      return out;
    }
    const u = x / CELL - 0.5, v = z / CELL - 0.5, i = floor(u), j = floor(v), a = u - i, b = v - j, C = this.#cells;
    const s0 = this.#cellOf(i, j), s1 = this.#cellOf(i + 1, j), s2 = this.#cellOf(i, j + 1), s3 = this.#cellOf(i + 1, j + 1);
    if (min(s0, s1, s2, s3) < 0) this.#look(x, z, p); // far from him nothing is remembered
    else for (let k = 0; k <= F.high; k++) p[k] = ((C[s0 + k] * (1 - a) + C[s1 + k] * a) * (1 - b) + (C[s2 + k] * (1 - a) + C[s3 + k] * a) * b) / 255;
    this.#here(x, z, p);
    this.#cleared(x, z);
    this.#wears = min(s0, s1, s2, s3) < 0 ? this.ridden * wears(p[F.busy], p[F.tilt] * 2) : this.#mixed(s0, s1, s2, s3, a, b);
    return this.#judge(p, 0.5 + 0.5 * sin(x * 0.071 + sin(z * 0.053) * 2) * cos(z * 0.061), 0.5 + 0.5 * sin(x * 0.43 + 2 * sin(z * 0.19)) * cos(z * 0.37 + sin(x * 0.11)), out, x, z);
  }
  /** How far the day was when its tracks were laid, 0 to 1. */
  get ridden() { return riddenBy(this.laid ?? this.hour ?? 9); }
  #wears = 0;
  #glaze = 0;
  #ridden(s) { const { data } = this.kinds, o = (4 * s) / WIDE; return (data[o] / 255) * (data[o + 3] ? (data[o + 3] - 1) / 254 : this.ridden); }
  #mixed(s0, s1, s2, s3, a, b) { return (this.#ridden(s0) * (1 - a) + this.#ridden(s1) * a) * (1 - b) + (this.#ridden(s2) * (1 - a) + this.#ridden(s3) * a) * b; }
  /** How ridden out a run is or would be at a place, 0 to 1: the very number the chip lays its mounds with (`kindAt` in src/wobble/field.wgsl.js). */
  worn(x, z) {
    const u = x / CELL - 0.5, v = z / CELL - 0.5, i = floor(u), j = floor(v), a = u - i, b = v - j, s0 = this.#cellOf(i, j), s1 = this.#cellOf(i + 1, j), s2 = this.#cellOf(i, j + 1), s3 = this.#cellOf(i + 1, j + 1);
    if (min(s0, s1, s2, s3) < 0) { // far from him nothing is remembered
      const p = this.#p; this.#look(x, z, p);
      return this.ridden * wears(p[F.busy], p[F.tilt] * 2);
    }
    return this.#mixed(s0, s1, s2, s3, a, b);
  }
  /** Hands have shaped snow at a place: the ground under it stays as it is, whatever the hour, or a snowman hung over a run by the evening. */
  hold(x, z, r = 3) {
    const now = 1 + Math.round(254 * this.ridden);
    for (let j = floor((z - r) / CELL - 0.5); j <= floor((z + r) / CELL + 0.5); j++) for (let i = floor((x - r) / CELL - 0.5); i <= floor((x + r) / CELL + 0.5); i++) {
      const k = this.#key(i, j); if (this.#held.has(k)) continue;
      this.#held.set(k, now); const s = this.#cellOf(i, j); if (s >= 0) (this.kinds.data[(4 * s) / WIDE + 3] = now), this.kinds.some++;
    }
  }
  /** The same squares as a list to put away, and back again. */
  get held() { return [...this.#held].flat(); }
  set held(list) { this.#held.clear(); for (let i = 0; i + 1 < list.length; i += 2) this.#held.set(list[i], list[i + 1]); this.#x = undefined; this.#owner.fill(-1); }
  /** The tracks of the day were laid anew, at such an hour. */
  lay(hour) { this.laid = hour; }
  #cellOf(i, j) {
    const s = (j & (N - 1)) * N + (i & (N - 1));
    return this.#owner[s] === this.#key(i, j) ? s * WIDE : -1;
  }
  /** What a place is by its position on the mountain: sun, wind, people, houses. All 0 to 1. */
  #look(x, z, p) {
    const { ground } = this, s = ground.sample(x, z), y = s.y, tilt = hypot(s.gx, s.gz), l = 1 / sqrt(1 + tilt * tilt), nx = -s.gx * l, nz = -s.gz * l;
    for (let k = 0; k < HOURS.length; k++) {
      const o = this.suns[k], d = nx * o.x + l * o.y + nz * o.z;
      p[F.sun + k] = d > 0 ? d * this.#open(x, y, z, o) : 0;
    }
    // The wind comes from the north-west. What stands up into it is blown bare, what lies behind or below something is filled. High up it blows, in the valley hardly.
    const far = 48, w = this.#low(x - far, z - far), e = this.#low(x + far, z + far), n = this.#low(x + far, z - far), q = this.#low(x - far, z + far), m = this.#low(x, z),
      shelter = 0.5 * ((w + e) / 2 - m) + 0.5 * ((n + q) / 2 - m) + 0.1 * (w - e) / 2;
    p[F.wind] = 0.5 + 0.5 * max(-1, min(1, shelter / 8)) * ramp(y, CALM, STORM);
    p[F.busy] = this.traffic ? this.traffic.at(floor(x / 24), floor(z / 24)) : 0.4;
    let near = 32;
    const B = this.houses, list = this.#houses.get(floor(x / 40) * 4096 + floor(z / 40));
    if (list) for (let q = 0; q < list.length; q++) {
      const i = list[q], dx = x - B[i], dz = z - B[i + 1], c = cos(B[i + 2]), k = sin(B[i + 2]), a = max(abs(dx * c + dz * k) - abs(B[i + 3]), 0), b = max(abs(dz * c - dx * k) - abs(B[i + 4]), 0);
      near = min(near, hypot(a, b));
    }
    p[F.home] = near / 32;
    p[F.tilt] = min(tilt / 2, 1);
    p[F.high] = sat((y - LOW) / (HIGH * 255));
  }
  /** ... and by what lies on it to the metre. */
  #here(x, z, p) {
    const { ground } = this, g = ground.surface(x, z, 0), d = this.near?.(x, z), on = 1 - ramp(g, 0.2, 0.35);
    p[F.run] = g;
    p[F.rock] = ground.surface(x, z, 1);
    p[F.trees] = ground.surface(x, z, 2);
    p[F.ice] = ground.surface(x, z, 3);
    p[F.bare] = d ? on * ramp(d.bare, 0.05, 0.45) : 0;
    p[F.stone] = d ? on * (1 - p[F.bare]) * ramp(d.stone, -0.05, 0.25) : 0;
    p[F.way] = d ? on * (1 - p[F.bare] - p[F.stone]) * ramp(d.way, 0, 0.3) : 0;
    p[F.path] = d ? on * ramp(max(d.way, d.stone), -5.5, -1) : 0;
  }
  /** The lowest ground of the 8 m round a place: quick to ask, and even slopes stay even. */
  #low(x, z) {
    const { ground } = this, { low } = ground;
    if (!low) return ground.height(x, z);
    return low.data[min(max(floor((z - ground.north) / 8), 0), low.h - 1) * low.w + min(max(floor((x - ground.west) / 8), 0), low.w - 1)];
  }
  /** Does the sun reach a place, over all the mountains: `ground.sunny` in long steps. */
  #open(x, y, z, sun) {
    const { ground } = this, far = 14000;
    let open = 1;
    for (let t = 24; t < far && open > 0; t = t * 1.13 + 5) {
      const h = y + 1.5 + sun.rise * t, u = x + sun.dx * t, v = z + sun.dz * t;
      if (h > ground.over) break;
      let ridge;
      if (u > ground.west && v > ground.north && u < ground.west + ground.w * ground.step && v < ground.north + ground.h * ground.step) ridge = this.#low(u, v);
      else if (!ground.beyond || max(abs(u), abs(v)) >= 20000) break;
      else ridge = ground.beyond[floor((v + 20000) / 80) * 500 + floor((u + 20000) / 80)] * ground.wide[1] + ground.wide[0];
      open = min(open, 0.5 + (h - ridge) / (4 + 0.04 * t));
    }
    return ramp(open, 0, 1);
  }
  /** The rule. odd, patch: two slow and fast numbers of the place, 0 to 1, so that no slope is the same all over. */
  #judge(p, odd, patch, out, x = NaN, z = 0) {
    const { hour, sunny } = this, L = this.#lies, m = this.#marks, y = p[F.high] * HIGH * 255 + LOW, tilt = p[F.tilt] * 2, g = p[F.run], tree = p[F.trees];
    // Sun and frost. Snow follows the sun by most of an hour, and at night it is colder than the air over it.
    const t = air(y, hour, sunny), s = (hour - 0.75 - HOURS[0]) / 1.5, k = min(max(floor(s), 0), 3),
      sun = sunny * (s < 0 ? p[0] * max(1 + s, 0) : s > 4 ? p[4] * max(5 - s, 0) : mix(p[k], p[k + 1], s - k)),
      best = air(y, 14, sunny) - 3 + 9 * sunny * max(p[0], p[1], p[2], p[3], p[4]) * (1 - 0.7 * tree), // the warmest the snow gets in a day
      melts = ramp(best, 2.5, 5.5) * (1 - p[F.ice]),
      frozen = hour > 12 ? ramp(hour, 16.2, 18.5) : 1 - ramp(hour, 8.7, 10.5), // skis and sun have broken the night's ice by half past ten
      wet = ramp(t - 3 + 9 * sun * (1 - 0.7 * tree), 2.5, 7) * ramp(hour, 10.5, 12.5) * (1 - p[F.ice]);
    const wind = 2 * p[F.wind] - 1, scour = max(-wind, 0) * (1 - tree) * (1 - g), lee = max(wind, 0), more = mix(1, 1.4, ramp(y, LITTLE, MORE)), blown = more * (1 - 0.8 * scour) * (1 + 0.5 * lee) * (1 - 0.35 * tree) * (1 - 0.6 * ramp(tilt, 0.9, 1.6));
    // Snow nobody works.
    const beside = max(p[F.path], 1 - ramp(p[F.home] * 32, 1.2, 5)), // trodden: beside streets and round houses
      crust = ramp(best, 4, 8) * (1 - 0.6 * lee) * (1 - p[F.ice]),
      stone = 1 - 0.8 * sat(p[F.rock] * 2 - 0.6),
      calm = mix(0.115, DEEP + 0.01, ramp(y, VILLAGE, COLD)) * (1 - 0.88 * scour) * (1 + 0.55 * lee) * (1 - 0.6 * crust) * (1 - 0.15 * tree),
      newWild = mix(L[WILD] * blown, L[FOOT] * more, beside) * stone,
      wild = mix(calm * (0.74 + 0.52 * odd), 0.01 + 0.025 * odd, beside) * stone + newWild,
      wildIce = max(0.4 * crust * frozen, 0.3 * scour, 0.35 * beside * melts * frozen) * (1 - ramp(newWild, 0, 0.08)),
      wildHard = max(mix(0.15, 0.8, scour), 0.55 * crust * (1 - 0.6 * wet), 0.7 * beside, 0.35 * p[F.ice]);
    this.#glaze = crust * frozen * (1 - beside); // what sun by day and frost by night have drawn over it like a skin of ice
    // Runs. Groomed overnight; from half past ten the busy ones are scraped where they are steep, and what comes off lies in heaps.
    const groomed = m[2], worn = (hour < 5 ? 0 : ramp(hour, 10.5, 15.5) * (1 - ramp(hour, 19.5, 21.5))) * (1 - groomed), busy = p[F.busy], newRun = L[RUN] * more, hidden = 1 - ramp(newRun, 0, 0.08),
      scraped = 0.95 * worn * ramp(g, 0.6, 0.95) /* the bank of a narrow track is steep too, but nobody scrapes it */ * ramp(busy, 0.15, 0.55) * ramp(tilt, 0.25, 0.52) * (0.4 + 0.6 * ramp(patch, 0.15, 0.6)) * (1 - 0.6 * wet),
      glazed = 0.95 * melts * frozen * (0.7 + 0.3 * odd) * (1 - 0.7 * groomed),
      runIce = (1 - (1 - scraped) * (1 - glazed)) * hidden,
      run = newRun + 0.045 * worn * busy * (1 - ramp(patch, 0.1, 0.65)) + 0.03 * wet,
      runHard = mix(mix(0.6, 0.72, frozen), 1, runIce) * (1 - 0.6 * wet),
      ribs = max(groomed, hour > 12 ? ramp(hour, 19.5, 21.5) : 1 - ramp(hour, 9.5, 13.5 - 1.5 * busy)) * hidden * (1 - 0.8 * wet) * (1 - ramp(tilt, 0.7, 1));
    // Roads. Water from the banks by day, black ice where it stands when frost comes back; salt keeps most of it off the big ones.
    const salt = max(0.55, m[1]), water = ramp(air(y, 14, sunny) + 6 * sunny * max(p[1], p[2], p[3]), 0.5, 3), frost = 1 - ramp(t + 6 * sun, -2.5, 0.5), newRoad = L[ROAD] * more, newFoot = L[FOOT] * more,
      film = max(ramp(newRoad, 0.002, 0.02), 0.45 * m[0] * (1 - m[1]) * ramp(this.fallen, 0, 0.02)),
      slick = (this.#frost = 0.95 * frost * water * (1 - ramp(newRoad, 0, 0.05)) * (1 - 0.85 * salt)),
      roadIce = slick > 0.02 && x === x ? blackIce(x, this.ground.height(x, z), z, slick) : 0, stoneIce = roadIce,
      damp = max(0.7 * ramp(t + 9 * sun, 0, 4), 0.8 * salt * ramp(t, -9, -5)),
      sideWet = 0.7 * ramp(t + 9 * sun, 2, 7), sideIce = (0.35 + 0.15 * patch + 0.4 * frost * water) * (1 - 0.7 * m[1]) * (1 - ramp(newFoot, 0, 0.06)) * (1 - 0.5 * sideWet);
    // Put together. Well inside a run nothing of the snow beside it counts, so an ordinary morning there is exactly none of all this.
    const A = p[F.bare], B = p[F.stone], C = p[F.way], open = max(1 - A - B - C, 0), r = ramp(g, 0.1, 0.5), w = 1 - r,
      flat = 1 - ramp(p[F.rock], 0.3, 0.7), old = (1 - g) * flat;
    out.new = open * mix(newWild, newRun, r) + (A + B) * newRoad + C * newFoot;
    out.loose = min(open * mix(wild, run, g) + (A + B) * newRoad + C * (0.005 + newFoot), 0.8);
    out.fresh = min(out.new / 0.12, 1);
    out.soft = min(open * (old * (w ? 1 + (mix(calm, 0.02, beside) / DEEP - 1) * w : 1) + (run - newRun) / DEEP * g) + out.new / DEEP * flat, 1.8);
    out.hard = sat(open * mix(wildHard, runHard, r) + A + B + 0.85 * C);
    out.ice = sat(open * (w * wildIce + r * runIce) + A * roadIce + B * stoneIce + C * sideIce);
    out.wet = sat(open * wet * (1 - ramp(out.new, 0, 0.1) * 0.7) + (A * damp + B * 0.8 * damp) * (1 - out.ice) + C * sideWet);
    out.ribs = sat(open * r * ribs);
    out.bare = sat((A + B) * (1 - film));
    out.worn = this.#wears * open * r;
    out.crust = open * w * this.#glaze * (1 - ramp(newWild, 0, 0.08));
    return out;
  }
  /** Squares come and go as he moves, and one after the other they are looked at again. far: how many rows more, when the hour runs. */
  #follow(x, z, quick) {
    const i0 = floor(x / CELL) - N / 2, j0 = floor(z / CELL) - N / 2, start = this.#x === undefined || max(abs(i0 - this.#x), abs(j0 - this.#z)) > N / 4;
    if (!start) {
      // New rows and columns at the edge, a few squares a picture: they are half a kilometre away.
      let room = 6;
      while (room > 0 && (this.#x !== i0 || this.#z !== j0)) {
        const side = this.#x !== i0, step = side ? Math.sign(i0 - this.#x) : Math.sign(j0 - this.#z), line = side ? (step > 0 ? this.#x + N : this.#x - 1) : step > 0 ? this.#z + N : this.#z - 1;
        for (; room > 0 && this.#edge < N; this.#edge++, room--) side ? this.#fill(line, this.#z + this.#edge) : this.#fill(this.#x + this.#edge, line);
        if (this.#edge < N) break;
        this.#edge = 0;
        side ? (this.#x += step) : (this.#z += step);
      }
    } else {
      this.#x = i0;
      this.#z = j0;
      this.#edge = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) this.#fill(i0 + i, j0 + j);
      this.kinds.whole++;
    }
    for (let n = 24 * quick; n-- > 0; this.#row = (this.#row + 1) % (N * N)) this.#show(this.#x + (this.#row % N), this.#z + floor(this.#row / N));
  }
  #x;
  #z;
  #edge = 0;
  #fill(i, j) {
    const key = this.#key(i, j), s = (j & (N - 1)) * N + (i & (N - 1)), p = this.#p;
    if (this.#owner[s] === key) return;
    this.#look((i + 0.5) * CELL, (j + 0.5) * CELL, p);
    this.#here((i + 0.5) * CELL, (j + 0.5) * CELL, p);
    for (let k = 0; k < WIDE; k++) this.#cells[s * WIDE + k] = p[k] * 255 + 0.5;
    this.#owner[s] = key;
    const K = this.kinds.data;
    K[4 * s] = 255 * wears(p[F.busy], p[F.tilt] * 2) + 0.5; K[4 * s + 3] = this.#held.get(key) ?? 0; this.kinds.some++;
    // Which way down, seen over 40 m: skis scrape along that, whatever small bump lies in between.
    const { ground, field } = this, x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, a = ground.height(x - 20, z) - ground.height(x + 20, z), b = ground.height(x, z - 20) - ground.height(x, z + 20), l = 127 / max(hypot(a, b), 1e-3);
    field.more[4 * s + 1] = 127.5 + a * l;
    field.more[4 * s + 2] = 127.5 + b * l;
    this.#dirty = true;
    this.#show(i, j);
  }
  /** One square of the picture for the graphics chip. */
  #show(i, j) {
    const o = this.#cellOf(i, j), p = this.#p, d = this.field.data, q = (4 * o) / WIDE;
    if (o < 0) return;
    for (let k = 0; k < WIDE; k++) p[k] = this.#cells[o + k] / 255;
    this.#cleared((i + 0.5) * CELL, (j + 0.5) * CELL);
    const s = this.#judge(p, 0.5, 0.5, this.#cell), a = 255 * sqrt(min(s.new / THICK, 1)) + 0.5, b = 255 * s.ice + 0.5, c = 255 * s.wet + 0.5, e = 255 * s.ribs + 0.5, y = p[F.high] * HIGH * 255 + LOW, f = 255 * sqrt(min((mix(1, 1.4, ramp(y, LITTLE, MORE)) * this.#onRoad(i, j)) / THICK, 1)) + 0.5;
    const g = 255 * this.#frost + 0.5;
    const c1 = (4 * o) / WIDE + 2, glaze = 255 * this.#glaze + 0.5; if (this.kinds.data[c1] !== (glaze | 0)) (this.kinds.data[c1] = glaze), (this.#dirty = true);
    if (this.field.more[q] !== (f | 0) || this.field.more[q + 3] !== (g | 0)) (this.field.more[q] = f), (this.field.more[q + 3] = g), (this.#dirty = true);
    if (d[q] === (a | 0) && d[q + 1] === (b | 0) && d[q + 2] === (c | 0) && d[q + 3] === (e | 0)) return;
    (d[q] = a), (d[q + 1] = b), (d[q + 2] = c), (d[q + 3] = e);
    this.#dirty = true;
  }
}
