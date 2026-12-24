import { schema, stances } from './format.js';
import { Quaternion } from 'three';

const HZ = 60;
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
  row[o.first] = +(walking || play.first);
  row[o.heading] = walking ? w.yaw : r.heading;
  r.normal.toArray(row, o.normal);
  row[o.edge] = r.edge;
  row[o.slip] = r.slip;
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
  constructor(seconds = 1200) {
    this.capacity = seconds * HZ + 1;
    this.rows = new Float64Array(this.capacity * stride);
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
      const base = (this.frames % this.capacity) * stride;
      const f = cut || !dt || !this.frames ? 1 : Math.min(1, (this.frames / HZ - this.time) / dt);
      for (let i = 0; i < stride; i++) {
        let d = b[i] - a[i];
        const period = periods[i];
        if (period) d -= Math.round(d / period) * period;
        this.rows[base + i] = stepped[i] || f >= 1 - 1e-7 || (view && i >= o.camera && i <= o.first) ? b[i] : a[i] + d * f;
      }
      if (!view && f < 1)
        this.qa
          .fromArray(a, o.orientation)
          .slerp(this.qb.fromArray(b, o.orientation), f)
          .toArray(this.rows, base + o.orientation);
      this.frames++;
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
      tracks = {},
      events = [];
    for (const [name, hz] of Object.entries(rates)) {
      const width = schema[name][0],
        step = HZ / hz;
      const values = new Float64Array(Math.ceil((this.frames - start) / step) * width);
      for (let i = start, k = 0; i < this.frames; i += step) {
        const base = (i % this.capacity) * stride + o[name];
        for (let c = 0; c < width; c++) values[k++] = this.rows[base + c];
      }
      tracks[name] = { hz, values };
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
    return { date: new Date().toISOString(), ...meta, duration: this.duration, tracks, events };
  }
}
