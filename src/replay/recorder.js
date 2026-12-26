import { schema, stances } from './format.js';
import { Quaternion } from 'three';

const HZ = 60,
  FALL_HZ = 30,
  BODY = schema.body[0],
  PAGE = 300 * HZ, // rows are kept in pages of five minutes, made when they are needed
  FALL_ROWS = 180 * FALL_HZ; // the last three minutes of falling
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
};
// Allocate the row layout and interpolation rules once, outside the hot path.
let stride = 0;
const offsets = {},
  stepped = [],
  periods = [];
for (const name of Object.keys(rates)) {
  offsets[name] = stride;
  const [width, , mode] = schema[name];
  for (let i = 0; i < width; i++, stride++) {
    stepped.push(mode === 'step');
    periods.push(mode === 'clock' ? 24 : mode === 'cycle' ? 2 : mode === 'angle' ? 2 * Math.PI : 0);
  }
}
const o = offsets;
function read(row, play, hour) {
  const { rider: r, cam, at, walker: w, walking, ride } = play;
  at.toArray(row, o.position);
  // Play renders a fraction of the last 120 Hz physics step. Keep its
  // displacement, not the sawtooth offset that would alias at other rates.
  const prev = walking || ride ? at : (play.prev ?? at);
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
  row[o.stance] = stances.indexOf(ride ? 'lift' : walking ? 'walk' : r.crash ? 'fall' : row[o.speed] < 0.1 ? 'still' : 'ride');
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
  row[o.cabin] = +(kind === 'gondola' || kind === 'cable_car' || kind === 'funicular');
}

// Falls lie one after another in a single track. Frames come at any rate, so each fall is laid on an even clock here.
function fallsOf(ring, count, start) {
  const w = BODY + 1,
    list = [],
    values = [],
    rows = [];
  for (let k = Math.max(0, count - FALL_ROWS); k < count; k++) if (ring[(k % FALL_ROWS) * w] >= start) rows.push((k % FALL_ROWS) * w);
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
  fallen = new Float64Array(FALL_ROWS * (BODY + 1)); // time, then the whole body
  falls = 0;
  pages = [];
  /** Up to three hours are kept whole, 6.6 MB for every five minutes ridden. Only then the oldest makes room. */
  constructor(seconds = 10800) {
    this.capacity = seconds * HZ + 1;
  }
  /** The page that holds a row of the ring; the row begins there at (i % PAGE) * stride. */
  #page(i) {
    const k = Math.floor(i / PAGE);
    return (this.pages[k] ??= new Float64Array(Math.min(PAGE, this.capacity - k * PAGE) * stride));
  }
  /** One value of the ring, for the tests. */
  at(row, column) {
    return this.#page(row)[(row % PAGE) * stride + column];
  }
  static stride = stride;
  get duration() {
    return Math.max(0, Math.min(this.capacity, this.frames) - 1) / HZ;
  }
  event(type, data, time = this.time) {
    const i = this.count++ % this.events.length;
    this.kinds[i] = type;
    this.events[i] = data;
    this.times[i] = time;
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
    const view = a[o.first] !== b[o.first];
    if (cut || view) this.event(cut ? 'cut' : 'view', null, this.frames / HZ);
    while (this.frames <= end * HZ + 1e-7) {
      const row = this.frames % this.capacity,
        rows = this.#page(row),
        base = (row % PAGE) * stride;
      const f = cut || !dt || !this.frames ? 1 : Math.min(1, (this.frames / HZ - this.time) / dt);
      for (let i = 0; i < stride; i++) {
        let d = b[i] - a[i];
        const period = periods[i];
        if (period) d -= Math.round(d / period) * period;
        rows[base + i] = stepped[i] || f >= 1 - 1e-7 || (view && i >= o.camera && i <= o.first) ? b[i] : a[i] + d * f;
      }
      if (!view && f < 1)
        this.qa
          .fromArray(a, o.orientation)
          .slerp(this.qb.fromArray(b, o.orientation), f)
          .toArray(rows, base + o.orientation);
      this.frames++;
    }
    const { figure } = play,
      w = BODY + 1;
    if (figure?.ragdoll?.active) {
      const last = this.falls ? this.fallen[((this.falls - 1) % FALL_ROWS) * w] : -1;
      if (end - last > 1 / FALL_HZ - 1e-6) {
        const at = (this.falls++ % FALL_ROWS) * w;
        this.fallen[at] = end;
        figure.save(this.fallen, at + 1);
      }
    }
    this.time = end;
    this.previous = b;
    this.current = a;
  }
  // Only saving or opening playback copies the ring. Align every rate to the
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
      lanes.push({ from: o[name], width, step, values });
    }
    // Once through the ring, a whole row at a time: one pass per track reads the same megabytes 29 times and holds the picture up.
    for (let i = 0, at = start % this.capacity, rows, row; i < count; i++, at++, row += stride) {
      if (at === this.capacity) at = 0;
      if (!i || at % PAGE === 0) (rows = this.#page(at)), (row = (at % PAGE) * stride);
      for (const { from, width, step, values } of lanes) {
        if (i % step) continue;
        for (let c = 0, k = (i / step) * width; c < width; c++) values[k + c] = rows[row + from + c];
      }
    }
    tracks.day = { hz: 1, values: [358] }; // The live sky defaults to 24 December 2026.
    for (let j = Math.max(0, this.count - this.events.length); j < this.count; j++) {
      const i = j % this.events.length,
        time = this.times[i] - start / HZ;
      if (time < 0 || time > this.duration + 1e-7) continue;
      const type = this.kinds[i],
        data = this.events[i];
      events.push({ time, type, ...(type === 'crash' ? { speed: data } : type === 'jump' ? { power: data } : data) });
    }
    const falls = fallsOf(this.fallen, this.falls, start / HZ);
    if (falls.values.length) tracks.body = { hz: FALL_HZ, values: falls.values };
    return { date: new Date().toISOString(), ...meta, duration: this.duration, tracks, events, falls: falls.list };
  }
}
