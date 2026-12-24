// FIRN v1. Seconds from the first sample, metres in game coordinates, radians,
// XYZW quaternions. A track is { hz, values } with interleaved numeric values.
// The directory is UTF-8 JSON so new metadata and opaque tracks round-trip.
import { Quaternion } from 'three';

export const stances = ['still', 'ride', 'sit', 'strap', 'rise', 'fall', 'lie', 'walk', 'lift'];
// Components, quantisation units per unit, interpolation. Unmarked scalars are linear.
export const schema = {
  position: [3, 2000, 'cubic'],
  heading: [1, 10000, 'angle'],
  normal: [3, 10000, 'unit'],
  edge: [1, 2000],
  slip: [1, 2000],
  skid: [1, 1000],
  load: [1, 500],
  grounded: [1, 1, 'step'],
  speed: [1, 1000],
  crash: [1, 1000],
  steer: [1, 255, 'step'],
  stance: [1, 1, 'step'],
  day: [1, 1, 'step'],
  hour: [1, 1000000, 'clock'],
  headPosition: [3, 2000, 'cubic'],
  headOrientation: [4, 32767, 'slerp'],
  exposure: [1, 10000],
  stops: [1, 1000], // the filming camera's own exposure, in stops round the day's usual
  shutter: [1, 1000000], // seconds the shutter stayed open
  whiteBalance: [3, 10000],
  // Live game extras. Keep the original view even when the ride changes cameras.
  camera: [3, 2000, 'cubic'],
  orientation: [4, 32767, 'slerp'],
  fov: [1, 1000],
  first: [1, 1, 'step'],
  lead: [3, 4000],
  tickPhase: [1, 1000000, 'step'],
  flip: [1, 10000, 'angle'],
  air: [1, 1000],
  spinRate: [1, 1000],
  charge: [1, 255],
  tuck: [1, 255, 'step'],
  brake: [1, 255, 'step'],
  phase: [1, 1000, 'cycle'],
  sink: [1, 1000],
  effort: [1, 255],
  cabin: [1, 1, 'step'],
  body: [71, 10000], // every joint while the ragdoll has him: falls one after another, listed in ride.falls
};
const check = ok => {
  if (!ok) throw Error('Invalid Open Snow ride');
};
const BLOCK = 16;

// Each lane stores signed differences in blocks of 16, using the smallest
// bit width for that block. Second differences make a constant velocity free.
function pack(values, width, scale, order) {
  const out = new Uint8Array(5 * values.length + width);
  const block = new Uint32Array(BLOCK);
  let at = 0;
  for (let c = 0; c < width; ++c) {
    let last = 0,
      delta = 0;
    for (let i = c; i < values.length; ) {
      let bits = 0,
        n = 0;
      for (; n < BLOCK && i < values.length; ++n, i += width) {
        const x = Math.round(values[i] * scale);
        check(x === (x | 0));
        const d = (x - last) | 0,
          e = (d - delta) | 0;
        last = x;
        if (order === 2) delta = d;
        const u = (block[n] = ((e << 1) ^ (e >> 31)) >>> 0);
        bits = Math.max(bits, 32 - Math.clz32(u));
      }
      out[at++] = bits;
      let buffer = 0,
        held = 0;
      for (let j = 0; j < n; j++) {
        buffer += block[j] * 2 ** held;
        held += bits;
        while (held >= 8) {
          out[at++] = buffer & 255;
          buffer = Math.floor(buffer / 256);
          held -= 8;
        }
      }
      if (held) out[at++] = buffer;
    }
  }
  return out.slice(0, at);
}

function unpack(bytes, count, width, scale, order) {
  check(order === 1 || order === 2);
  const values = new Float64Array(count * width);
  let at = 0;
  for (let c = 0; c < width; ++c) {
    let last = 0,
      delta = 0;
    for (let i = c; i < values.length; ) {
      const bits = bytes[at++];
      check(bits <= 32);
      let buffer = 0,
        held = 0;
      for (let j = 0; j < BLOCK && i < values.length; j++, i += width) {
        while (held < bits) {
          buffer += bytes[at++] * 2 ** held;
          held += 8;
        }
        const u = buffer % 2 ** bits;
        buffer = Math.floor(buffer / 2 ** bits);
        held -= bits;
        const d = (delta + ((u >>> 1) ^ -(u & 1))) | 0;
        last = (last + d) | 0;
        if (order === 2) delta = d;
        values[i] = last / scale;
      }
    }
  }
  check(at === bytes.length);
  return values;
}

export function encodeRide({ tracks, ...meta }) {
  const directory = [],
    chunks = [];
  let length = 0;
  for (const [name, track] of Object.entries(tracks)) {
    let bytes, entry;
    if (Object.hasOwn(schema, name)) {
      const [width, scale, mode] = schema[name],
        { hz, values } = track;
      const count = values.length / width;
      check(Number.isInteger(count) && count > 0 && Number.isFinite(hz) && hz > 0);
      const order = mode === 'cubic' || mode === 'slerp' || mode === 'angle' ? 2 : 1;
      bytes = pack(values, width, scale, order);
      entry = { name, hz, count, order };
    } else {
      const { raw, ...info } = track;
      check(raw instanceof Uint8Array);
      bytes = raw;
      entry = { ...info, name };
    }
    directory.push({ ...entry, length: bytes.length });
    chunks.push(bytes);
    length += bytes.length;
  }
  const json = new TextEncoder().encode(JSON.stringify({ ...meta, tracks: directory }));
  const out = new Uint8Array(12 + json.length + length);
  out.set([70, 73, 82, 78, 1, 0, 0, 0]);
  new DataView(out.buffer).setUint32(8, json.length, true);
  out.set(json, 12);
  let at = 12 + json.length;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out.buffer;
}

export function decodeRide(input) {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  check(bytes.length >= 12 && view.getUint32(0) === 0x4649524e && view.getUint32(4, true) === 1);
  let at = 12 + view.getUint32(8, true);
  check(at <= bytes.length && at <= 8e6);
  const { tracks: directory, ...ride } = JSON.parse(new TextDecoder().decode(bytes.subarray(12, at)));
  check(Array.isArray(directory) && Number.isFinite(ride.duration) && ride.duration >= 0 && ride.duration <= 86400);
  const tracks = (ride.tracks = Object.create(null));
  let remaining = 16e6;
  for (const { name, length, ...info } of directory) {
    check(typeof name === 'string' && !tracks[name] && Number.isInteger(length) && length >= 0 && at + length <= bytes.length);
    const data = bytes.subarray(at, at + length);
    at += length;
    if (!Object.hasOwn(schema, name)) {
      tracks[name] = { ...info, raw: data };
      continue;
    }
    const [width, scale] = schema[name],
      { count, hz, order } = info;
    check(
      Number.isInteger(count) && count > 0 && (remaining -= count * width) >= 0 && Number.isFinite(hz) && hz > 0 && hz <= 1000,
    );
    tracks[name] = { hz, values: unpack(data, count, width, scale, order) };
  }
  check(at === bytes.length);
  ride.events ??= [];
  check(Array.isArray(ride.events) && ride.events.every(e => Number.isFinite(e?.time) && typeof e.type === 'string'));
  // These fields enter shader projections and particle emission loops.
  const fov = ride.lens?.fovY ?? ride.lens?.fov;
  if (fov !== undefined) check(Number.isFinite(fov) && fov > 0 && fov < 180);
  for (const e of ride.events) {
    if (e.type !== 'step' && e.type !== 'toe') continue;
    check([e.x, e.y, e.z, e.heading, e.depth, e.speed, e.groomed].every(Number.isFinite));
    check((e.side === -1 || e.side === 1) && e.speed >= 0 && e.speed <= 100 && e.groomed >= 0 && e.groomed <= 1);
  }
  ride.events.sort((a, b) => a.time - b.time);
  return ride;
}

const qa = new Quaternion(),
  qb = new Quaternion();
export function sample(tracks, name, time, out) {
  const { hz, values: v, cuts } = tracks[name],
    [w, , mode] = schema[name];
  const last = v.length - w,
    x = Math.min(last / w, Math.max(0, time * hz));
  const i = Math.floor(x + 1e-10) * w,
    j = Math.min(i + w, last);
  const u = cuts?.has(j / w) ? 0 : Math.max(0, x - i / w);
  if (mode === 'step') return v[i];
  if (w === 1) {
    const period = mode === 'angle' ? 2 * Math.PI : mode === 'clock' ? 24 : mode === 'cycle' ? 2 : 0;
    let d = v[j] - v[i];
    if (period) d -= Math.round(d / period) * period;
    const a = v[i] + d * u;
    return mode === 'clock' || mode === 'cycle' ? (a + period) % period : a;
  }
  out ??= new Float64Array(w);
  if (mode === 'slerp') return qa.fromArray(v, i).normalize().slerp(qb.fromArray(v, j).normalize(), u).toArray(out);
  for (let c = 0; c < w; c++) {
    const a = v[i + c],
      b = v[j + c];
    if (mode === 'cubic') {
      const m = i && !cuts?.has(i / w) ? (b - v[i - w + c]) / 2 : b - a;
      const n = j < last && !cuts?.has(j / w + 1) ? (v[j + w + c] - a) / 2 : b - a;
      out[c] = a + u * (m + u * (3 * (b - a) - 2 * m - n + u * (m + n - 2 * (b - a))));
    } else out[c] = a + (b - a) * u;
  }
  if (mode === 'unit') {
    const len = Math.hypot(out[0], out[1], out[2]) || 1;
    for (let c = 0; c < w; c++) out[c] /= len;
  }
  return out;
}
