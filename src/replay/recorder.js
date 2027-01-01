import { schema, stances } from './format.js';
import { put, take, most } from '../ghost/pack.js';
import { Quaternion } from 'three';
import { CRAFTS } from '../crafts/index.js';

const HZ = 60,
  FALL_HZ = 30,
  BODY = schema.body[0],
  PAGE = 2 * HZ, // rows are packed two seconds at a time
  FALL_ROWS = 600 * FALL_HZ, // the last ten minutes of falling and flying
  FALL_PAGE = 5 * FALL_HZ;
const rates = {
  position: 60,
  lead: 60,
  tickPhase: 60,
  camera: 60,
  orientation: 60,
  fov: 30,
  first: 60,
  heading: 30,
  normal: 30,
  edge: 30,
  slip: 30,
  drift: 30,
  tweak: 30,
  skid: 30,
  load: 30,
  grounded: 60,
  speed: 30,
  crash: 30,
  steer: 60,
  stance: 60,
  hour: 10,
  air: 30,
  flip: 30,
  spinRate: 30,
  charge: 30,
  tuck: 60,
  brake: 60,
  phase: 30,
  sink: 15,
  effort: 15,
  cabin: 10,
  craft: 60,
  own: 30,
};
const crafts = Object.values(CRAFTS);
// Allocate the row layout and interpolation rules once, outside the hot path.
let stride = 0;
const offsets = {},
  stepped = [],
  scales = [], // the same whole steps a saved ride is written in: what goes into the file is, byte for byte, what it was before
  orders = [],
  periods = [];
for (const name of Object.keys(rates)) {
  offsets[name] = stride;
  const [width, scale, mode] = schema[name];
  for (let i = 0; i < width; i++, stride++) {
    stepped.push(mode === 'step');
    scales.push(scale);
    orders.push(mode === 'step' ? 1 : 2);
    periods.push(mode === 'clock' ? 24 : mode === 'cycle' ? 2 : mode === 'angle' ? 2 * Math.PI : 0);
  }
}
/** Landed backwards he rides on with his way turned round under him: from one picture to the next, never by way of the middle. */
export const facesAbout = (a, b) => Math.abs(b - a - 2 * Math.PI * Math.round((b - a) / (2 * Math.PI))) > 2.4;
const o = offsets,
  packed = new Uint8Array(stride * most(PAGE)),
  body = new Float64Array(BODY);
function read(row, play, hour) {
  const { rider: r, cam, at, walker: w, walking, ride } = play;
  at.toArray(row, o.position);
  // Play renders a fraction of the last 120 Hz physics step. Keep its
  // displacement, not the sawtooth offset that would alias at other rates.
  const prev = walking || ride || play.flying ? at : (play.prev ?? at);
  row[o.lead] = r.pos.x - prev.x;
  row[o.lead + 1] = r.pos.y - prev.y;
  row[o.lead + 2] = r.pos.z - prev.z;
  cam.position.toArray(row, o.camera);
  cam.quaternion.toArray(row, o.orientation);
  row[o.fov] = cam.fov;
  row[o.first] = +(walking ? !play.figure?.outside : play.first);
  row[o.heading] = walking ? w.yaw : r.heading;
  r.normal.toArray(row, o.normal);
  row[o.edge] = r.edge;
  row[o.slip] = r.slip;
  row[o.drift] = r.drift;
  row[o.tweak] = r.tweak;
  row[o.skid] = r.skid;
  row[o.load] = r.load;
  row[o.grounded] = +r.grounded;
  row[o.speed] = ride ? ride.v : r.vel.length();
  row[o.crash] = r.crash;
  row[o.steer] = r.input.steer;
  row[o.stance] = stances.indexOf(ride ? 'lift' : play.flying ? 'fly' : walking ? 'walk' : r.crash ? 'fall' : row[o.speed] < 0.1 ? 'still' : 'ride');
  row[o.hour] = hour;
  row[o.air] = r.grounded ? 0 : r.air;
  row[o.flip] = r.flip;
  row[o.spinRate] = r.spinRate;
  row[o.charge] = r.charge;
  row[o.tuck] = r.input.tuck;
  row[o.brake] = r.input.brake;
  row[o.phase] = walking ? w.phase + (w.side < 0 ? 1 : 0) : 0;
  row[o.sink] = walking ? w.sink : 0;
  row[o.effort] = walking ? w.effort : 0;
  const kind = ride?.lift.kind;
  row[o.cabin] = +(kind === 'gondola' || kind === 'cable_car' || kind === 'funicular') + (play.suited ? 2 : 0);
  const craft = walking || ride || play.flying ? null : r.craft;
  row[o.craft] = Math.max(crafts.indexOf(r.craft), 0);
  if (craft?.keep) craft.keep(r, row, o.own);
  else row.fill(0, o.own, o.own + schema.own[0]);
  if (play.flying) aloft(row, play.wing);
}
/** In the air nothing lies on a board: what cloth and canopy are made from stands in its places (`Air` in player.js reads it). */
function aloft(row, { flight: f, open, stage }) {
  row[o.heading] = f.heading;
  row[o.edge] = f.bank;
  row[o.slip] = f.pitch;
  row[o.drift] = f.hand.bank.v;
  row[o.tweak] = f.strain;
  row[o.load] = f.load;
  row[o.skid] = open;
  row[o.tuck] = +(stage === 'chute');
  row[o.charge] = f.open;
  row[o.brake] = f.flare;
  row[o.sink] = Math.min(f.after, 60);
}

// Falls lie one after another in a single track. Frames come at any rate, so each fall is laid on an even clock here.
function fallsOf(read, count, start) {
  const w = BODY + 1,
    list = [],
    values = [],
    rows = [];
  const from0 = Math.max(0, count - FALL_ROWS),
    ring = new Float64Array((count - from0) * w);
  for (let k = from0; k < count; k++) {
    const at = (k - from0) * w;
    read(k % FALL_ROWS, ring, at);
    if (ring[at] >= start) rows.push(at);
  }
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j + 1 < rows.length && ring[rows[j + 1]] - ring[rows[j]] < 0.25) j++;
    const t0 = ring[rows[i]],
      n = Math.floor((ring[rows[j]] - t0) * FALL_HZ + 1e-6) + 1,
      from = values.length / BODY;
    for (let q = 0, a = i; q < n; q++) {
      const t = t0 + q / FALL_HZ;
      while (a < j - 1 && ring[rows[a + 1]] < t) a++;
      const b = Math.min(a + 1, j),
        d = ring[rows[b]] - ring[rows[a]];
      blend(ring, rows[a] + 1, rows[b] + 1, d > 0 ? Math.min(Math.max((t - ring[rows[a]]) / d, 0), 1) : 0, values);
    }
    if (n > 1) list.push({ time: t0 - start, from, count: n });
    else values.length = from * BODY;
    i = j + 1;
  }
  return { list, values };
}
/** One body between two: a place, then turns. */
export function blend(v, a, b, f, out, at = out.length) {
  for (let c = 0; c < 3; c++) out[at + c] = v[a + c] + (v[b + c] - v[a + c]) * f;
  for (let q = 3; q < BODY; q += 4) {
    let dot = 0,
      len = 0;
    for (let c = q; c < q + 4; c++) dot += v[a + c] * v[b + c];
    for (let c = q; c < q + 4; c++) len += (out[at + c] = v[a + c] * (1 - f) + v[b + c] * f * (dot < 0 ? -1 : 1)) ** 2;
    len = Math.sqrt(len) || 1;
    for (let c = q; c < q + 4; c++) out[at + c] /= len;
  }
}

export class Recorder {
  previous = new Float64Array(stride);
  current = new Float64Array(stride);
  qa = new Quaternion();
  qb = new Quaternion();
  frames = 0;
  time = 0;
  // Sparse callbacks reuse slots and retain only the game's existing event payloads.
  events = new Array(32768);
  kinds = new Array(32768);
  times = new Float64Array(32768);
  count = 0;
  fallen = []; // five seconds of falling each: time and place, and the turns of the body in 16 bits; made when he falls
  falls = 0;
  pages = [];
  live = new Int32Array(PAGE * stride); // the page that is being written, not packed yet
  #open = null; // a page somebody reads, unpacked: which, and its rows
  /** Up to three hours are kept whole, some 0.3 MB for every five minutes ridden. Only then the oldest makes room. */
  constructor(seconds = 10800) {
    this.capacity = seconds * HZ + 1;
  }
  #rowsOf(k) {
    return Math.min(PAGE, this.capacity - k * PAGE);
  }
  /** The page is full: from now on it is a few packed bytes. */
  #close(k) {
    const n = this.#rowsOf(k);
    let at = 0;
    for (let c = 0; c < stride; c++) at = put(this.live, c, stride, n, orders[c], packed, at);
    this.pages[k] = packed.slice(0, at);
    this.#open = null;
  }
  /** Page k of the ring as whole numbers, but for the rows that are being written now. */
  #page(k) {
    if (this.#open?.k !== k) {
      const rows = this.#open?.rows ?? new Int32Array(PAGE * stride),
        bytes = this.pages[k],
        n = this.#rowsOf(k);
      let at = 0;
      if (bytes) for (let c = 0; c < stride; c++) at = take(bytes, at, n, orders[c], rows, c, stride);
      this.#open = { k, rows };
    }
    return this.#open.rows;
  }
  #written(row) {
    const last = (this.frames - 1) % this.capacity; // the page of the newest row is still open, unless that row filled it
    return Math.floor(row / PAGE) === Math.floor(last / PAGE) && row <= last ? this.live : this.#page(Math.floor(row / PAGE));
  }
  /** One value of the ring, for the tests. */
  at(row, column) {
    return this.#written(row)[(row % PAGE) * stride + column] / scales[column];
  }
  /** One moment of a fall. */
  #fall = (k, out, at) => {
    const { spots, turns } = this.fallen[Math.floor(k / FALL_PAGE)],
      i = k % FALL_PAGE;
    for (let c = 0; c < 4; c++) out[at + c] = spots[4 * i + c];
    for (let c = 3; c < BODY; c++) out[at + 1 + c] = turns[i * (BODY - 3) + c - 3] / 32767;
  };
  static stride = stride;
  /** All that is kept, as it is now: what is ridden afterwards does not change it. Packed pages are never written again, so they are not copied. Plain data, for a worker. */
  state() {
    const { frames, time, capacity, count, falls } = this,
      n = Math.min(count, this.events.length);
    return {
      frames,
      time,
      capacity,
      count,
      falls,
      pages: this.pages.slice(),
      live: this.live.slice(),
      fallen: this.fallen.map(({ spots, turns }) => ({ spots: spots.slice(), turns: turns.slice() })),
      kinds: this.kinds.slice(0, n),
      events: this.events.slice(0, n),
      times: this.times.slice(0, n),
    };
  }
  static from({ kinds, events, times, ...state }) {
    const r = Object.assign(new Recorder(), state);
    kinds.forEach((kind, i) => (r.kinds[i] = kind));
    events.forEach((e, i) => (r.events[i] = e));
    r.times.set(times);
    return r;
  }
  get duration() {
    return Math.max(0, Math.min(this.capacity, this.frames) - 1) / HZ;
  }
  event(type, data, time = this.time) {
    const i = this.count++ % this.events.length;
    this.kinds[i] = type;
    this.events[i] = data;
    this.times[i] = time;
  }
  /** Where his boots came down, the oldest first. */
  steps() {
    const { count, events, kinds } = this, n = events.length, out = [];
    for (let j = Math.max(0, count - n); j < count; j++) if (kinds[j % n] === 'step') out.push(events[j % n]);
    return out;
  }
  record(play, hour, dt) {
    const a = this.previous,
      b = this.current;
    read(b, play, hour);
    const end = this.frames ? this.time + dt : 0;
    const phase = ((play.acc ?? 0) - end) * 120;
    b[o.tickPhase] = phase - Math.round(phase);
    if (!this.frames) a.set(b);
    if (a[o.grounded] && !b[o.grounded]) this.event('jump', a[o.charge], end);
    for (let i = 0; i < play.steps.length; ++i) this.event(play.steps[i].type, play.steps[i], end);
    const cut = Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) > 12;
    const view = a[o.first] !== b[o.first],
      round = facesAbout(a[o.heading], b[o.heading]);
    if (cut || view) this.event(cut ? 'cut' : 'view', null, this.frames / HZ);
    while (this.frames <= end * HZ + 1e-7) {
      const row = this.frames % this.capacity,
        rows = this.live,
        base = (row % PAGE) * stride;
      const f = cut || !dt || !this.frames ? 1 : Math.min(1, (this.frames / HZ - this.time) / dt);
      for (let i = 0; i < stride; i++) {
        let d = b[i] - a[i];
        const period = periods[i];
        if (period) d -= Math.round(d / period) * period;
        rows[base + i] = Math.round((stepped[i] || f >= 1 - 1e-7 || (view && i >= o.camera && i <= o.first) || (round && (i === o.heading || (i >= o.own && i < o.own + schema.own[0]))) ? b[i] : a[i] + d * f) * scales[i]);
      }
      if (!view && f < 1) {
        const q = this.qa.fromArray(a, o.orientation).slerp(this.qb.fromArray(b, o.orientation), f),
          at = base + o.orientation,
          s = scales[o.orientation];
        rows[at] = Math.round(q.x * s);
        rows[at + 1] = Math.round(q.y * s);
        rows[at + 2] = Math.round(q.z * s);
        rows[at + 3] = Math.round(q.w * s);
      }
      this.frames++;
      if ((row + 1) % PAGE === 0 || row + 1 === this.capacity) this.#close(Math.floor(row / PAGE));
    }
    const { figure } = play;
    if (figure?.ragdoll?.active || play.flying) {
      if (!this.falls || end - this.fell > 1 / FALL_HZ - 1e-6) {
        const k = this.falls++ % FALL_ROWS,
          i = k % FALL_PAGE,
          { spots, turns } = (this.fallen[Math.floor(k / FALL_PAGE)] ??= { spots: new Float64Array(FALL_PAGE * 4), turns: new Int16Array(FALL_PAGE * (BODY - 3)) });
        figure.save(body, 0);
        spots[4 * i] = this.fell = end;
        for (let c = 0; c < 3; c++) spots[4 * i + 1 + c] = body[c];
        for (let c = 3; c < BODY; c++) turns[i * (BODY - 3) + c - 3] = Math.round(body[c] * 32767);
      }
    }
    this.time = end;
    this.previous = b;
    this.current = a;
  }
  // Only saving or opening playback unpacks the ring. Align every rate to the
  // oldest retained sample, even if the write cursor just wrapped around.
  snapshot(meta = {}) {
    if (!this.frames) throw Error('Ride for a moment first.');
    const start = Math.max(0, this.frames - this.capacity),
      count = this.frames - start,
      tracks = {},
      lanes = [],
      events = [];
    for (const [name, hz] of Object.entries(rates)) {
      const width = schema[name][0],
        step = HZ / hz,
        values = new Float64Array(Math.ceil(count / step) * width);
      tracks[name] = { hz, values };
      lanes.push({ from: o[name], width, step, scale: schema[name][1], values });
    }
    const fresh = (this.frames % this.capacity); // here the oldest rows begin, in the middle of the page that is being written
    // Once through the ring, a whole row at a time: one pass per track reads the same megabytes 29 times and holds the picture up.
    for (let i = 0, at = start % this.capacity, rows, row; i < count; i++, at++, row += stride) {
      if (at === this.capacity) at = 0;
      if (!i || at % PAGE === 0 || at === fresh) (rows = this.#written(at)), (row = (at % PAGE) * stride);
      for (const { from, width, step, scale, values } of lanes) {
        if (i % step) continue;
        for (let c = 0, k = (i / step) * width; c < width; c++) values[k + c] = rows[row + from + c] / scale;
      }
    }
    for (const k of ['craft', 'own']) if (tracks[k].values.every(v => !v)) delete tracks[k]; // he was on the board all along
    tracks.day = { hz: 1, values: [358] }; // The live sky defaults to 24 December 2026.
    for (let j = Math.max(0, this.count - this.events.length); j < this.count; j++) {
      const i = j % this.events.length,
        time = this.times[i] - start / HZ;
      if (time < 0 || time > this.duration + 1e-7) continue;
      const type = this.kinds[i],
        data = this.events[i];
      events.push({ time, type, ...(type === 'crash' ? { speed: data } : type === 'jump' ? { power: data } : data) });
    }
    const falls = fallsOf(this.#fall, this.falls, start / HZ);
    if (falls.values.length) tracks.body = { hz: FALL_HZ, values: falls.values };
    return { date: new Date().toISOString(), ...meta, duration: this.duration, tracks, events, falls: falls.list };
  }
}
