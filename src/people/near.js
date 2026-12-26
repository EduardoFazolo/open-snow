// The nearest few people: a body four times finer (tools/rider/people_near.mjs) on real bones. The bones follow the same poses as everybody's, mixed in the same way, so
// somebody who comes closer is where he was; on top comes what one only sees from close by: he breathes, puts his weight on the other leg, looks around, lets his
// legs swing on the chair. Everything from his own number and the time, so no two do it together. Numbers only; crowd.js draws them.
import * as THREE from 'three/webgpu';
import { AT, SIZE as LONG } from '../motion/skeleton.js';
import { mixed } from './build.js';

export const MOST = 12, FROM = 8; // people, metres
const BONES = 35, N = 12 * BONES, { sin, cos, min, max, floor, hypot, PI } = Math;
const soft = (x, a, b) => ((x = min(1, max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
const TRUNK = [14, 28, 17, 7, 8, 9, 10, 11, 12, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27], HIPS = [13, 16];

/** Bones as places and turns, 8 numbers each, to three lines of four: what is mixed line by line is mixed exactly as the corners of the others are. */
function lines(from, rows, to, first) {
  for (let k = 0; k < rows * BONES; k++) {
    const [px, py, pz, x, y, z, w, s] = from.subarray(8 * k, 8 * k + 8), a = s ? 1 : 0;
    to.set([a * (1 - 2 * (y * y + z * z)), s * 2 * (x * y - w * z), a * 2 * (x * z + w * y), px, a * 2 * (x * y + w * z), s * (1 - 2 * (x * x + z * z)), a * 2 * (y * z - w * x), py, a * 2 * (x * z - w * y), s * 2 * (y * z + w * x), a * (1 - 2 * (x * x + y * y)), pz], first * N + 12 * k);
  }
}
// ---- small movements, done to the lines of a bone
const at = (m, b, p, out) => { const o = 12 * b; for (let r = 0; r < 3; r++) out[r] = m[o + 4 * r] * p.x + m[o + 4 * r + 1] * p.y + m[o + 4 * r + 2] * p.z + m[o + 4 * r + 3]; return out; };
/** Turned by the matrix r (nine numbers) round the point c, then moved by d. */
function rigid(m, b, r, c, d) {
  const o = 12 * b;
  for (let k = 0; k < 4; k++) {
    const last = k === 3, x = m[o + k] - (last ? c[0] : 0), y = m[o + 4 + k] - (last ? c[1] : 0), z = m[o + 8 + k] - (last ? c[2] : 0);
    for (let q = 0; q < 3; q++) m[o + 4 * q + k] = r[3 * q] * x + r[3 * q + 1] * y + r[3 * q + 2] * z + (last ? c[q] + d[q] : 0);
  }
}
/** Pushed aside by a at height y0 and by b at height y1, evenly between: a leg follows the hips and its foot stays. */
function slant(m, b, y0, a, y1, c) {
  const o = 12 * b, h = Math.abs(y1 - y0) < 0.05 ? 0.05 * Math.sign(y1 - y0 || 1) : y1 - y0, line = [m[o + 4], m[o + 5], m[o + 6], m[o + 7] - y0];
  for (let q = 0; q < 3; q++) { const by = (c[q] - a[q]) / h; for (let k = 0; k < 4; k++) m[o + 4 * q + k] += by * line[k]; m[o + 4 * q + 3] += a[q]; }
}
const NONE = [0, 0, 0], turned = (yaw, pitch, roll) => { // about y, then x, then z
  const a = cos(yaw), b = sin(yaw), c = cos(pitch), d = sin(pitch), e = cos(roll), f = sin(roll);
  return [a * e + b * d * f, -a * f + b * d * e, b * c, c * f, c * e, -d, -b * e + a * d * f, b * f + a * d * e, a * c];
};

/** A value that rests and now and then goes over to another: -1..1. every: seconds, quick: how long the change takes. */
function moods(t, every, quick, seed, form = v => v) {
  const k = floor(t / every), u = i => form((mixed(seed + 7919 * i) % 4096) / 2048 - 1), late = (0.7 * (mixed(seed + 7919 * (k + 5e5)) % 4096) * every) / 4096, s = soft(t - k * every, late, late + quick);
  return u(k - 1) + (u(k) - u(k - 1)) * s;
}
const gaze = v => Math.sign(v) * soft(Math.abs(v), 0.3, 0.95); // straight ahead most of the time

const J = [0, 1, 2, 3, 4, 5, 6].map(() => [0, 0, 0]), [hip, knee, ankle, neck, waist, toe, hand] = J, KNEE = { x: 0, y: LONG.shin, z: 0 }, TOE = { x: 1, y: 0, z: 0 }, ZERO = { x: 0, y: 0, z: 0 }, FIST = { x: 0, y: -0.075, z: 0 };
/** much: how still he is, 0..1. */
export function alive(m, { seed, time, much, sits, ski, foot, load }) {
  const own = 0.8 + (mixed(seed) % 1000) / 2500, t = time * own + (mixed(seed + 3) % 1e5) / 100, breath = sin((2 * PI * t) / 3.9) + 0.25 * sin((4 * PI * t) / 3.9);
  at(m, 13, AT.lumbar, waist);
  const look = foot ? 0.35 + 0.65 * much : much, free = !load && (!ski || foot), yaw = look * 0.75 * moods(t, 4.6, 1, seed + 11, gaze), pitch = look * 0.16 * moods(t, 6.1, 0.9, seed + 23), aside = [0, 0, 0];
  let roll = 0;
  if (!sits && much > 0.01) {
    // His weight: over to one leg, there for a while, and back. The hip over the free leg sinks and its knee comes forward.
    const w = much * max(-1, min(1, 1.6 * moods(t, 7.3, 1.5, seed + 37) + 0.12 * sin(t * 0.9)));
    at(m, 1, ZERO, ankle), at(m, 2, ZERO, toe);
    const ax = toe[0] - ankle[0], az = toe[2] - ankle[2], l = hypot(ax, az) || 1;
    (aside[0] = (0.032 * w * ax) / l), (aside[2] = (0.032 * w * az) / l), (aside[1] = -0.007 * Math.abs(w));
    roll = 0.035 * w * Math.sign(ax || 1) * min(1, Math.abs(ax) / l);
    const tilt = turned(0, 0, roll);
    for (let i = 0; i < 2; i++) {
      at(m, 13, AT.hip[i], hip), at(m, 3 + 2 * i, KNEE, knee), at(m, 3 + 2 * i, ZERO, ankle), at(m, 1 + i, TOE, toe), at(m, 1 + i, ZERO, hand);
      const dx = hip[0] - waist[0], dy = hip[1] - waist[1], up = [dx * tilt[0] + dy * tilt[1] - dx + aside[0], dx * tilt[3] + dy * tilt[4] - dy + aside[1], aside[2]], idle = max(0, i ? -w : w), fx = toe[0] - hand[0], fz = toe[2] - hand[2], f = hypot(fx, fz) || 1;
      const out = [up[0] * 0.5 + (0.05 * idle * fx) / f, up[1] * 0.5, up[2] * 0.5 + (0.05 * idle * fz) / f];
      slant(m, 3 + 2 * i, ankle[1], NONE, knee[1], out), slant(m, 4 + 2 * i, knee[1], out, hip[1], up);
    }
    for (const b of HIPS) rigid(m, b, tilt, waist, aside);
  }
  if (sits) {
    // The legs hang and swing from the knee; on a board both together.
    for (let i = 0; i < 2; i++) {
      const s = seed + (ski ? 101 * i : 0), a = 0.05 * sin(t * 1.25 + (s % 7)) + 0.09 * moods(t, 6.7, 1.6, s + 51);
      at(m, 3, KNEE, knee), at(m, 5, KNEE, hand);
      if (!ski) for (let q = 0; q < 3; q++) knee[q] = (knee[q] + hand[q]) / 2;
      else if (i) for (let q = 0; q < 3; q++) knee[q] = hand[q];
      const r = turned(0, a, 0);
      for (const b of [3 + 2 * i, 1 + i, ...(ski ? [33 + i] : [29 + i, ...(i ? [0] : [])])]) rigid(m, b, r, knee, NONE);
    }
  }
  // Breath lifts the chest, and the arms with it; the shoulders go a little with the eyes, and stay level over a hip that sinks.
  const quiet = sits ? 1 : foot ? 0.4 + 0.6 * much : much, chest = turned(free ? -yaw * 0.2 : 0, quiet * 0.011 * breath, -0.5 * roll), move = [aside[0], aside[1] + quiet * 0.0045 * breath, aside[2]];
  for (const b of TRUNK) rigid(m, b, chest, waist, move);
  if (load && !ski) for (const b of [0, 29, 30]) rigid(m, b, chest, waist, move);
  rigid(m, 15, chest, waist, move);
  at(m, 15, AT.skull, neck);
  rigid(m, 15, turned(-yaw * (free ? 0.85 : 1), pitch - 0.5 * quiet * 0.011 * breath, 0.12 * yaw), neck, NONE);
  // What stands in the snow and is held by a hand leans after it; what only hangs from the hand goes along.
  if (ski && !(foot && !load)) for (let i = 0; i < 2; i++) {
    if (load) { slant(m, 33 + i, 0, NONE, 1.2, [aside[0] * much, 0, aside[2] * much]); continue; }
    at(m, 11 + i, FIST, hand);
    const o = 12 * (31 + i), off = [hand[0] - m[o + 3], hand[1] - m[o + 7], hand[2] - m[o + 11]];
    if (sits || much < 0.5) for (let q = 0; q < 3; q++) m[o + 4 * q + 3] += off[q];
    else slant(m, 31 + i, 0, NONE, m[o + 7], off);
  }
}

export class Near {
  list = [];
  time = 0;
  #kept = new Map(); // person -> bones of the last picture
  /** head, bytes, base: of people.bin; village: bodies.js; first: poses of the runs. */
  constructor(head, bytes, base, village, first) {
    Object.assign(this, { head, turn: 0 });
    this.bones = {};
    for (const k of ['board', 'ski']) {
      const m = (this.bones[k] = new Float32Array(N * (first + (village?.rows ?? 0)))), b = village?.head.bodies.find(b => b.name === k);
      lines(new Float32Array(bytes, base + head.poses[k], 8 * BONES * first), first, m, 0);
      if (b) lines(new Float32Array(village.bytes, village.base + b.poses, 8 * BONES * village.rows), village.rows, m, first);
      if (k === 'ski') for (let row = 0; row < m.length; row += N) for (const none of [0, 29, 30]) m.fill(0, row + 12 * none, row + 12 * none + 12); // no board on somebody with skis
    }
    // One line of the map is somebody now, MOST lines further down the same one a picture ago.
    this.map = Object.assign(new THREE.DataTexture(new Float32Array(2 * MOST * N), N / 4, 2 * MOST, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.geometry = this.#geometry(head, bytes, base);
  }
  #geometry({ corners: n, places, turns, looks, index }, bytes, base) {
    const g = new THREE.BufferGeometry(), set = (Type, at, size, parts) => { const b = new THREE.InterleavedBuffer(new Type(bytes, base + at, size * n).slice(), size); parts.forEach(([name, normalized], k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, 4, 4 * k, normalized))); };
    set(Int16Array, places, 8, [['position', true], ['hat', true]]);
    set(Int8Array, turns, 12, [['normal', true], ['coarse', true], ['normal0', true]]);
    set(Uint8Array, looks, 12, [['bones', false], ['much', true], ['look', true]]);
    return g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, base + index.at, index.n).slice(), 1));
  }
  begin(since) {
    this.time += since;
    this.list.length = 0;
  }
  add(p, d) {
    this.list.push({ p, d });
  }
  /** Who is drawn finely, nearest first; w: how much of it. The rest goes to `others`. */
  chosen(others) {
    const l = this.list.sort((a, b) => a.d - b.d), end = min(FROM, l[MOST]?.d ?? FROM);
    let n = 0;
    for (const o of l) (o.w = soft(end - o.d, 0, 0.25 * end)), o.w > 0 && n < MOST ? (l[n++] = o) : others(o.p);
    l.length = n;
    return l;
  }
  /** The bones of the k-th for this picture. a, o: his numbers for the shader, whose mix of poses is worked out here instead. */
  pose(k, { p, w }, a, o, turn, walk, since) {
    const all = this.bones[p.ski ? 'ski' : 'board'], data = this.map.image.data, now = data.subarray(k * N, (k + 1) * N), rows = Math.abs(a[o + 11]) - 1, first = rows % 64, foot = !!p.foot, z = floor(a[o + 6]), f = a[o + 6] - z, hard = a[o + 7], rest = a[o + 8], s = a[o + 9];
    const mix = [[foot ? first : turn, (1 - rest) * (1 - hard)], [z + first, (1 - rest) * hard * (1 - f)], [((z + 1) % (foot ? walk : turn)) + first, (1 - rest) * hard * f], [floor(rows / 64) % 64, rest * (1 - s)], [floor(rows / 4096), rest * s]];
    now.fill(0);
    for (const [row, much] of mix) if (much > 0) for (let i = 0, from = row * N; i < N; i++) now[i] += much * all[from + i];
    alive(now, { seed: p.look, time: this.time, much: rest * w, sits: !!p.sits, ski: p.ski, foot, load: !!p.load });
    let was = this.#kept.get(p);
    if (!was || !since) was ? was.m.set(now) : this.#kept.set(p, (was = { m: now.slice() }));
    data.set(was.m, (MOST + k) * N);
    was.m.set(now), (was.at = this.time);
  }
  end() {
    if (this.list.length) this.map.needsUpdate = true;
    if (this.#kept.size > this.list.length) for (const [p, k] of this.#kept) if (k.at !== this.time) this.#kept.delete(p);
  }
  rest() {
    if (!this.list.length) return;
    this.map.image.data.copyWithin(MOST * N, 0, MOST * N);
    this.map.needsUpdate = true;
  }
}
