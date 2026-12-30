import * as THREE from 'three/webgpu';
import { Fn, instancedArray, instanceIndex, int, ivec2, vec2, vec4, uniform, float } from 'three/tsl';
import { Job, picture, level, store, numbers } from './job.js';
import * as W from './field.wgsl.js';
export const ZERO = 2400; // metres above the sea that count as 0, so that small numbers stay exact
const fract = v => v - Math.floor(v);
/** The strips of `now` that `old` did not have. */
const news = (old, now) => {
  const [x0, z0, x1, z1] = now;
  if (!old) return [[x0, z0, x1 - x0, z1 - z0]];
  const [a0, b0, a1, b1] = old;
  if (x0 >= a1 || x1 <= a0 || z0 >= b1 || z1 <= b0) return [[x0, z0, x1 - x0, z1 - z0]];
  const out = [];
  if (x0 < a0) out.push([x0, z0, a0 - x0, z1 - z0]);
  if (x1 > a1) out.push([a1, z0, x1 - a1, z1 - z0]);
  if (z0 < b0) out.push([x0, z0, x1 - x0, b0 - z0]);
  if (z1 > b1) out.push([x0, b1, x1 - x0, z1 - b1]);
  return out;
};
const join = (a, b) => (a ? (b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : a) : b);

const RESTS = 14, // how often snow slides on after a trail is laid again: by then it lies as still as after the quarter of a second it has under him
  ATONCE = 40, LATER = 10; // sendings of 32 pushes in one picture: when a whole map is laid, and for what is left over after that
const PIECE = 128, LEAST = 0.004; // cells; below it nothing is buried yet: many tiny steps cost as much as one
/** One travelling map of the snow. size: metres; n: cells; m: cells of its light; every: cells between two stored points of the mountain; move: cells of its rim, its smaller copies need them; snap: cells it moves at a time, a multiple of `move` (every step is some thirty small jobs however narrow the strip, so rather seldom and wide); edge: cells at its rim where the light is not whole; outer: a wider map its light may look on into. rim: the same as move where its shape shall end earlier. tells: metres round its middle in which the finer picture of earlier riders reaches (`oldWide`). hides: he is drawn from a finer map; his track is taken in once he is this many metres on, in one piece, not in every picture. lays: { light, glow, at }: pictures with several layers its light lies in.
 * plain: only what the wind has made (`small`, half as fine, with smaller copies): no tracks, no light. For the snow far from him. */
export class Field {
  constructor(renderer, rects, clods, { size, n, m = n, every, move, snap = move, rim = move, edge = 0, fine = false, outer, plain = false, old, older, asks = fine ? W.oldNear : W.oldWide, tells = 0, hides = 0, lays }) {
    const device = renderer.backend.device, cell = size / n;
    Object.assign(this, { renderer, device, size, n, m, every, move, snap, rim, edge, fine, outer, plain, cell, per: n / m, tells, hides });
    this.mips = Math.log2(move) + 1;
    this.glowMips = Math.min(3, Math.log2(move / this.per) + 1);
    this.A = numbers(device, 96);
    this.a = new ArrayBuffer(96);
    this.ai = new Int32Array(this.a);
    this.af = new Float32Array(this.a);
    this.points = n / every;
    this.own = fine || plain || cell < 0.05 ? 2 : 1; // the drifts of the wide map are as fine as it is: half as fine, the ledges of the wind were a blur in it and stood up sharp only a few metres before him
    this.base = instancedArray(this.points ** 2, 'vec4');
    renderer.backend.createStorageAttribute(this.base.value);
    this.base.value.array = new Float32Array(0); // the graphics chip has its own now
    const base = renderer.backend.get(this.base.value).buffer, smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }),
      job = (name, things) => new Job(device, 'wobble ' + name, name === 'untouched' ? W.untouched(this.own) : name === 'arriving' ? W.arriving(asks, fine) : typeof W[name] === 'function' ? W[name](asks) : W[name], things, rects), A = this.A;
    this.old = old;
    this.small = picture(device, n / this.own, 'rgba16float', { mips: plain ? this.mips - 1 : 1 });
    this.mid = new THREE.Vector2();
    if (plain) {
      this.untouched = job('untouched', [A, base, level(this.small, 0)]); this.shrinkGlow = job('shrinkGlow');
      this.shapes = Array.from({ length: this.mips - 2 }, (_, l) => this.shrinkGlow.with([level(this.small, l), level(this.small, l + 1)]));
      return;
    }
    this.tracks = store(device, n * n * 8);
    this.detail = picture(device, n, 'rgba16float', { mips: this.mips });
    this.height = picture(device, n, 'r32float', { mips: this.mips });
    const lay = t => t.createView({ dimension: '2d', baseArrayLayer: lays.at, arrayLayerCount: 1 });
    this.light = lays ? lay(lays.light) : picture(device, m, 'rgba16float');
    this.came = picture(device, m, 'rgba16float', { mips: this.glowMips });
    this.glow = lays ? lay(lays.glow) : picture(device, m, 'rgba16float');
    this.pushes = numbers(device, W.PUSHES * 128 + 16);
    this.p = new ArrayBuffer(W.PUSHES * 128 + 16);
    this.pf = new Float32Array(this.p);
    this.pi = new Int32Array(this.p);
    const own = this.small.createView(), into = t => (lays && (t === this.light || t === this.glow) ? t : level(t, 0));
    this.untouched = job('untouched', [A, base, own]);
    this.clear = job('clear', [A, this.tracks]);
    this.pressing = job('pressing', (this.presses = [A, base, this.tracks, this.pushes, own, smooth, old, older]));
    this.spare = store(device, 512 * 512 * 8);
    this.settled = job('settled', [A, this.tracks, this.spare]);
    this.burying = job('burying', [A, this.tracks, this.spare, !fine && smooth, old, older]);
    if (fine) this.slumping = job('slumping', [A, this.tracks, this.spare, own, smooth, old]);
    this.composing = job('composing', [A, base, this.tracks, own, smooth, clods, into(this.detail), into(this.height), old, older]);
    this.takes = (map, wider) => { // the picture of earlier riders is there now
      this.pressing.group = this.pressing.with((this.presses = [A, base, this.tracks, this.pushes, own, smooth, map, wider]));
      this.composing.group = this.composing.with([A, base, this.tracks, own, smooth, clods, into(this.detail), into(this.height), map, wider]);
      this.burying.group = this.burying.with([A, this.tracks, this.spare, !fine && smooth, map, wider]);
      if (fine) this.slumping.group = this.slumping.with([A, this.tracks, this.spare, own, smooth, map]);
      if (!fine) { this.lighting.group = this.lighting.with([A, this.height, smooth, into(this.light), (outer ?? this).height, map]); this.arriving.group = this.arriving.with([A, this.height, this.light, smooth, into(this.came), map]); }
      this.anew = true;
    };
    this.shrinkShape = job('shrinkShape');
    this.shapes = Array.from({ length: this.mips - 1 }, (_, l) => this.shrinkShape.with([level(this.detail, l), level(this.height, l), level(this.detail, l + 1), level(this.height, l + 1)]));
    this.lighting = job('lighting', [A, this.height, smooth, into(this.light), (outer ?? this).height, !fine && old]);
    this.arriving = job('arriving', [A, fine ? this.detail : this.height, this.light, smooth, into(this.came), !fine && old]);
    this.shrinkGlow = job('shrinkGlow');
    this.glows = Array.from({ length: this.glowMips - 1 }, (_, l) => this.shrinkGlow.with([level(this.came, l), level(this.came, l + 1)]));
    this.spreading = job('spreading', [A, this.came, smooth, into(this.glow)]);
    this.slides = []; // boxes where snow still slides, newest first
    this.touched = new Map(); // squares of PIECE cells that anything has pressed: how much snow had come down (wind.js) when they were pressed, and when they were last buried
    this.turning = Infinity; // the row whose light is worked out anew, while the sun moves
  }
  get bytes() { return this.plain ? (this.n / 2) ** 2 * 8 * 1.33 + this.points ** 2 * 16 : this.n ** 2 * (8 / this.own ** 2 + 8 + 12 * 1.33) + this.m ** 2 * (8 + 8 + 10.6) + this.points ** 2 * 16; }
  /** shape(p): height above the sea and slope of the mountain; wild(p): 1 where nobody grooms. Both for the game's own shader language. */
  over(shape, wild) {
    const corner = (this.corner = uniform(new THREE.Vector2())), wide = (this.wide = uniform(64, 'int')), N = this.points,
      make = count => Fn(() => {
        const i = int(instanceIndex), c = ivec2(corner).add(ivec2(i.mod(wide), i.div(wide))).toVar(), p = vec2(c).mul(this.cell * this.every).toVar(), g = shape(p).toVar();
        this.base.element(c.x.bitAnd(N - 1).add(c.y.bitAnd(N - 1).mul(N))).assign(vec4(g.x.sub(float(ZERO)), g.y, g.z, wild(p)));
      })().compute(count);
    this.strip = make(N * (this.snap / this.every));
    this.whole = make(N * N);
  }
  #mountain(area) {
    const N = this.points, k = this.snap / this.every;
    for (const [x, z, w, h] of news(this.hasBase, area)) {
      if (w === N && h === N) { this.corner.value.set(x, z); this.wide.value = N; this.renderer.compute(this.whole); }
      else for (let i = 0; i < Math.min(w, h) / k; i++) { this.corner.value.set(x + (w < h ? k * i : 0), z + (w < h ? 0 : k * i)); this.wide.value = w < h ? k : N; this.renderer.compute(this.strip); }
    }
    this.hasBase = area;
  }
  /** Forget everything: he was set down somewhere else. */
  reset() { this.hasBase = this.hasShape = this.hasLight = this.hasTold = null; if (this.plain) return; this.slides.length = 0; this.touched.clear(); this.owed = null; }
  /** The same for a plain map, once a picture. */
  stepPlain(pass, x, z) {
    const { cell, n, move, snap, every, af, ai } = this, mx = Math.floor(x / cell / snap + 0.5) * snap, mz = Math.floor(z / cell / snap + 0.5) * snap, h = n / 2, shape = [mx - h + move, mz - h + move, mx + h - move, mz + h - move];
    if (this.hasShape && this.hasShape.every((v, i) => v === shape[i])) return;
    if (this.hasShape && (Math.abs(mx * cell - this.mid.x) > this.size * 0.4 || Math.abs(mz * cell - this.mid.y) > this.size * 0.4)) this.reset();
    this.mid.set(mx * cell, mz * cell);
    this.#mountain([mx - h, mz - h, mx + h, mz + h].map(v => v / every));
    af[0] = cell; ai[1] = n; ai[2] = n; ai[3] = every; ai[4] = shape[0]; ai[5] = shape[1]; ai[6] = shape[2] - shape[0]; ai[7] = shape[3] - shape[1]; af[15] = 0; af[16] = 1;
    this.device.queue.writeBuffer(this.A, 0, this.a);
    const fresh = news(this.hasShape, shape).map(r => r.map(v => v / 2));
    this.hasShape = shape;
    for (const r of fresh) this.untouched.over(pass, r);
    this.shapes.forEach((g, l) => { for (const r of fresh) this.shrinkGlow.over(pass, smaller(r, 2 ** (l + 1)), null, g); });
  }
  /** Let the snow that has come down fall into the tracks: the squares that wait longest, a few a picture. `due` counts all of it (wind.js). Where nothing has touched the snow there is nothing to fill. Gives the pieces that changed. */
  bury(pass, due, cut) {
    const { touched } = this, out = [], waiting = [];
    for (const [key, t] of touched) {
      const x = t.x * PIECE, z = t.z * PIECE, b = cut([x, z, x + PIECE, z + PIECE]);
      if (b[2] <= b[0] || b[3] <= b[1] || t.last - t.from > 14) touched.delete(key); // left behind, or long since level
      else if (due - t.last >= LEAST) waiting.push([t, b]);
    }
    waiting.sort((a, b) => a[0].last - b[0].last);
    for (const [t, b] of waiting.slice(0, this.fine ? 4 : 2)) {
      const r = [b[0], b[1], b[2] - b[0], b[3] - b[1]];
      this.burying.over(pass, r, [due - t.last]); this.settled.over(pass, r);
      t.last = due; out.push(b);
    }
    return out;
  }
  #touch([x0, z0, x1, z1], due) {
    for (let z = Math.floor(z0 / PIECE); z * PIECE < z1; z++) for (let x = Math.floor(x0 / PIECE); x * PIECE < x1; x++) {
      const key = x + ' ' + z, t = this.touched.get(key);
      if (t) t.from = due; else this.touched.set(key, { x, z, from: due, last: due });
    }
  }
  tall = 0.35; // how high what is being shoved about can stand: so far its shade reaches
  /** The wide map shows his track only from 5 m on: it takes what pressed during three pictures in one go, sooner when it moves on. Gives nothing while it waits. */
  #gathered(pushes, x, z) {
    const { cell, snap } = this, all = (this.waiting ??= []);
    for (const q of pushes) {
      if (q.small) continue; // an arm is thinner than two of its cells
      if (q.kind === 7) { const same = all.find(o => o.slide === q.slide); if (same) Object.assign(same, { old: q.old, box: join(same.box, q.box) }); else all.push({ ...q }); continue; }
      if (q.rides) { const same = all.findLast(o => o.part === q.part); if (same?.b === q.a && Math.hypot(q.b[0] - same.a[0], q.b[2] - same.a[2]) < 0.8) { Object.assign(same, { b: q.b, bT: q.bT }); continue; } } // a hip that stays in the snow: one stroke
      const before = q.kind === 1 ? all.at(-1) : q.kind === 6 ? all.slice(-2).find(o => o.kind === 6) : null, // the board clears the bank away, so its stroke stays behind it: joined to an older one before the bank, the bank lay on the floor that was swept already, a dark pit with beaded edges
        last = before?.kind === q.kind && before.b === q.a ? before : null, bends = this.hides && last && last.aT[0] * q.bT[0] + last.aT[1] * q.bT[1] + last.aT[2] * q.bT[2] < 0.998; // in a bend one long push would lie beside his track
      if (last && !bends && Math.hypot(q.b[0] - last.a[0], q.b[2] - last.a[2]) < (this.hides ? 0.8 : 2)) Object.assign(last, { b: q.b, bT: q.bT, bS: q.bS, ...(q.kind === 6 && { much: q.much }), ...(q.slips && { slips: [last.slips?.[0] ?? 0, q.slips[1]] }) });
      else all.push({ ...q });
    }
    if (this.hides) { // the fine map lies over it as far as that: it takes the track just before one sees it here, and all of it in one go. Until then it only goes on with him
      if (all.length && Math.hypot(x - all[0].a[0], z - all[0].a[2]) < this.hides && (this.waited = (this.waited ?? 0) + 1) < 20 && all.length < W.PUSHES - 12) return [];
      this.waited = 0; this.waiting = [];
      return all;
    }
    const still = this.hasShape && Math.floor(x / cell / snap + 0.5) * snap * cell === this.mid.x && Math.floor(z / cell / snap + 0.5) * snap * cell === this.mid.y;
    if (all.length && still && (this.waited = (this.waited ?? 0) + 1) < 3 && all.length < W.PUSHES - 12) return null;
    this.waited = 0; this.waiting = [];
    return all;
  }
  /** What presses, as `pressing` reads it, counted from the corner X, Z. Gives the box it reaches into, metres of the world. */
  #pack(now, X, Z) {
    let box = null;
    this.steep = null; // what the board itself cut: only there snow slides afterwards. The bank before him already lies as steep as it can, and its box is too large to slide in one go: with it in the way nothing slid at all, and the wall beside a stop was a staircase of single cells, ribbed like a tyre
    now.forEach((q, i) => {
      const o = i * 32, put = (k, v, w = 0) => { this.pf.set([v[0], v[1], v[2], w], o + k); }, at = v => [v[0] - X, v[1] - ZERO, v[2] - Z];
      const bar = q.kind === 5; put(0, at(q.a), q.kind); put(4, bar ? at(q.aT) : q.aT ?? [0, 0, 0], q.slips?.[0] ?? 0); put(8, q.aS ?? [0, 0, 0]); put(12, at(q.b), q.turn ?? 0); put(16, bar ? at(q.bT) : q.bT ?? [0, 0, 0], q.slips?.[1] ?? 0); put(20, q.bS ?? [0, 0, 0]);
      put(24, [0, 1, 2].map(k => q.b[k] - q.a[k] + (bar ? (q.bT[k] - q.aT[k] - q.b[k] + q.a[k]) / 2 : 0))); put(28, [q.much ?? 1, q.radius ?? 0, q.was ?? 0], q.old ?? 0);
      const room = q.kind === 1 ? W.HALF + (this.fine ? 0.5 : 0.7) : q.kind === 6 ? W.HALF + Math.max(q.much, q.was) * 3 + 0.3 : q.kind === 2 ? q.radius * 4.4 + 0.03 : bar ? q.radius * 3.4 + 0.06 : 0.36, ends = bar ? [q.a, q.b, q.aT, q.bT] : [q.a, q.b], xs = ends.map(v => v[0]), zs = ends.map(v => v[2]);
      const less = k => (q.kind === 1 ? W.HALF - Math.max(...[[q.aT, q.aS], [q.bT, q.bS]].map(([T, S]) => Math.min(W.HALF, Math.abs(T[k]) * W.HALF + Math.abs(S[k]) * 0.16))) : 0), wx = room - less(0), wz = room - less(2); // the board is long and slim: no round room for it
      const mine = [Math.min(...xs) - wx, Math.min(...zs) - wz, Math.max(...xs) + wx, Math.max(...zs) + wz]; box = join(box, q.box ?? mine); if (q.kind < 6) this.steep = join(this.steep, mine);
    });
    for (const q of now) if (q.kind === 6) this.tall = Math.max(this.tall, q.much + 0.3);
    this.pi[W.PUSHES * 32] = now.length;
    return box;
  }
  /** His own trail of before (trail.js), laid again into a strip that has just come in: with the same stamp, in the order he rode. What does not fit into this picture follows in the next ones. */
  #relay(pass, [x, z, w, h], due, most) {
    const { cell, fine } = this, box = [x * cell, z * cell, (x + w) * cell, (z + h) * cell], ids = this.trail.touching(...box, due, 0), step = fine ? 0.5 : cell < 0.05 ? 0.6 : 1;
    let all = [], before = -1;
    const go = () => {
      if (!all.length) return; if (most-- <= 0) { (this.owed ??= []).push({ all, strip: [x, z, x + w, z + h] }); all = []; return; }
      this.#stamp(pass, all, [x, z, x + w, z + h], due); all = [];
    };
    const ran = this.trail.ran?.length ? this.trail.ranIn(box, due) : [], dents = this.trail.dentsIn?.(box, due, fine) ?? []; let next = 0; if (dents.length) { ran.push(...dents); ran.sort((p, q) => p.at - q.at); }
    const slides = until => { for (; next < ran.length && ran[next].at < until; next++) { if (all.length >= W.PUSHES - 1) go(); all.push(ran[next].push); } }; // in the order it happened
    for (const i of ids) {
      slides(i); const more = this.trail.pushes(i, step, box, due); if (all.length && (i !== before + 1 || all.length + more.length > W.PUSHES)) go();
      before = i; for (const q of more) { if (all.length >= W.PUSHES) go(); all.push(q); }
    }
    slides(Infinity); go(); return most;
  }
  /** Up to 32 pushes into a part of the map. Gives the cells it touched. */
  #stamp(pass, all, strip, due) {
    const { cell, hasNow: s } = this, X = s[0] * cell, Z = s[1] * cell, b = this.#pack(all, X, Z), box = [Math.max(Math.floor(b[0] / cell), strip[0], s[0]), Math.max(Math.floor(b[1] / cell), strip[1], s[1]), Math.min(Math.ceil(b[2] / cell), strip[2], s[2]), Math.min(Math.ceil(b[3] / cell), strip[3], s[3])];
    if (box[2] <= box[0] || box[3] <= box[1]) return null;
    const pool = (this.pool ??= []), k = this.pooled++, own = (pool[k] ??= (() => { const buffer = numbers(this.device, W.PUSHES * 128 + 16); return { buffer, group: null, of: null }; })());
    if (own.of !== this.pressing.group) { own.of = this.pressing.group; own.group = this.pressing.with(this.presses.map(r => (r === this.pushes ? own.buffer : r))); }
    this.device.queue.writeBuffer(own.buffer, 0, this.p, 0, (W.PUSHES * 32 + 4) * 4);
    this.pressing.over(pass, rect0(box), null, own.group); this.#touch(box, due);
    if (this.fine) for (let a = box[0]; a < box[2]; a += 480) for (let c = box[1]; c < box[3]; c += 480) { // a little of what lies beside it comes along, so nothing ends at the edge of a strip
      const r = rect0([Math.max(a - 8, s[0]), Math.max(c - 8, s[1]), Math.min(a + 488, box[2] + 8, s[2]), Math.min(c + 488, box[3] + 8, s[3])]);
      for (let i = 0; i < RESTS; i++) { this.slumping.over(pass, r); this.settled.over(pass, r); }
    }
    return box;
  }
  /** Once a picture. due: all the snow that has come down (wind.js). x, z: where its middle belongs. pushes: what presses now, [{ kind, a, b, ... }] in the world. sun: the way to it. lean: how the mountain climbs along x and z there. */
  step(pass, x, z, pushes, sun, dt, due = 0, lean = [0, 0]) {
    if (!this.fine && !(pushes = this.#gathered(pushes, x, z))) return;
    const { cell, n, m, rim, snap, every, per, edge, af, ai } = this, mx = Math.floor(x / cell / snap + 0.5) * snap, mz = Math.floor(z / cell / snap + 0.5) * snap, h = n / 2;
    if (this.hasShape && (Math.abs(mx * cell - this.mid.x) > this.size * 0.4 || Math.abs(mz * cell - this.mid.y) > this.size * 0.4)) this.reset();
    this.mid.set(mx * cell, mz * cell);
    const shape = [mx - h + rim, mz - h + rim, mx + h - rim, mz + h - rim], lit = shape.map((v, i) => (v + (i < 2 ? edge : -edge)) / per);
    this.#mountain([mx - h, mz - h, mx + h, mz + h].map(v => v / every));
    // the numbers every program asks
    af[0] = cell; ai[1] = n; ai[2] = m; ai[3] = every; ai[4] = shape[0]; ai[5] = shape[1]; ai[6] = shape[2] - shape[0]; ai[7] = shape[3] - shape[1];
    const X = shape[0] * cell, Z = shape[1] * cell;
    af[8] = fract(X / 1.1); af[9] = fract(Z / 1.1); af[10] = fract(X / 0.43 + 0.3); af[11] = fract(Z / 0.43 + 0.3);
    af.set([...sun, this.fine ? 1 : 0.5], 12);
    af[16] = this.fine ? 0 : (cell * every) / 0.5; // how much less it knows of the mountain than the finest
    const T = Math.round(this.tells / cell), told = [mx - T, mz - T, mx + T, mz + T]; ai.set(told, 20);
    if (this.outer?.hasShape) { const { n: N, cell: C, hasShape: H } = this.outer, at = (c, mine) => (((c % N) + N) % N) / N + (mine - c * C) / (N * C); af[17] = at(H[0], X); af[18] = at(H[1], Z); af[19] = 1 / (N * C); } // where the wide map goes on; it has already stepped
    this.device.queue.writeBuffer(this.A, 0, this.a);
    const fresh = news(this.hasShape, shape), whole = !this.hasShape, anew = !whole && this.anew; // anew: earlier riders have left other tracks
    this.anew = false;
    for (const r of anew ? [rect0(shape)] : fresh) this.earlier?.(r);
    for (const [x, z, w, d] of fresh) { const k = this.own; this.untouched.over(pass, k > 1 ? [x / k - 1, z / k - 1, w / k + 2, d / k + 2] : [x, z, w, d]); this.clear.over(pass, [x, z, w, d]); } // the drifts are half as fine and read between two points: one more on every side, or a trail laid again into a strip got a wrong height along its border, ruler-straight lines across what he had swept
    this.hasShape = this.hasNow = shape; this.pooled = 0;
    if (whole) this.owed = null;
    if (this.trail) { let most = whole ? ATONCE : ATONCE / 2; for (const r of fresh) most = this.#relay(pass, r, due, most); }
    const cut = ([x0, z0, x1, z1]) => [Math.max(x0, shape[0]), Math.max(z0, shape[1]), Math.min(x1, shape[2]), Math.min(z1, shape[3])], rect = b => [b[0], b[1], b[2] - b[0], b[3] - b[1]];
    // what presses
    let dirty = null;
    const now = pushes.slice(0, W.PUSHES);
    if (now.length) {
      const box = this.#pack(now, X, Z);
      this.pi[W.PUSHES * 32] = now.length;
      this.device.queue.writeBuffer(this.pushes, 0, this.p);
      const cells = b => cut([Math.floor(b[0] / cell), Math.floor(b[1] / cell), Math.ceil(b[2] / cell), Math.ceil(b[3] / cell)]);
      dirty = cells(box); this.steep &&= cells(this.steep);
      if (dirty[2] > dirty[0] && dirty[3] > dirty[1]) { this.pressing.over(pass, rect(dirty)); this.#touch(dirty, due); } else dirty = null;
    }
    if (this.fine) {
      if (dirty && this.steep) this.slides.unshift({ box: this.steep, left: 0.25 });
      let slide = null;
      // While time stands still (pause, the mountain from above) it rests as it lies, and goes on from there: otherwise it slid on for ever, in every picture.
      if (dt > 0) for (const s of this.slides) { s.left -= dt; const all = join(slide, s.box); if (all[2] - all[0] <= 512 && all[3] - all[1] <= 512) slide = all; }
      this.slides = this.slides.filter(s => s.left > 0).slice(0, 24);
      if (slide) {
        slide = cut(slide);
        if (slide[2] > slide[0] && slide[3] > slide[1]) {
          for (let i = 0; i < 2; i++) { this.slumping.over(pass, rect(slide)); this.settled.over(pass, rect(slide)); }
          dirty = join(dirty, slide);
        }
      }
    }
    // the shape, and its smaller copies
    const shapes = fresh.map(r => rect(cut([r[0] - 4, r[1] - 4, r[0] + r[2] + 4, r[1] + r[3] + 4]))); // the last rows from before looked at neighbours that were not there yet: without them seams run across the slope
    const buried = this.bury(pass, due, cut);
    for (const [x0, z0, x1, z1] of buried) shapes.push(rect(cut([x0 - 1, z0 - 1, x1 + 1, z1 + 1])));
    if (dirty) shapes.push(rect(cut([dirty[0] - 1, dirty[1] - 1, dirty[2] + 1, dirty[3] + 1])));
    if (T) { // further out it has only seen their tracks as a blur: now they come near enough for the finer picture, before light falls on them
      const more = Math.ceil(W.GIVES / cell) + 4;
      if (!whole) for (const [x, z, w, d] of news(this.hasTold, told)) shapes.push(rect(cut([Math.max(told[0], x - more), Math.max(told[1], z - more), Math.min(told[2], x + w + more), Math.min(told[3], z + d + more)])));
      this.hasTold = told;
    }
    const late = this.owed?.splice(0, LATER).map(o => this.#stamp(pass, o.all, o.strip, due)).filter(Boolean) ?? []; // the rest of a trail, laid a picture or two later
    for (const [x0, z0, x1, z1] of late) shapes.push(rect(cut([x0 - 9, z0 - 9, x1 + 9, z1 + 9])));
    if (anew) shapes.splice(0, shapes.length, rect(shape));
    for (const r of shapes) this.composing.over(pass, r);
    this.shapes.forEach((g, l) => { for (const r of shapes) this.shrinkShape.over(pass, smaller(r, 2 ** (l + 1)), null, g); });
    // the light
    const lights = anew ? [rect0(lit)] : news(this.hasLight, lit);
    this.hasLight = lit;
    const inLight = ([x0, z0, x1, z1]) => { const b = [Math.max(x0, lit[0]), Math.max(z0, lit[1]), Math.min(x1, lit[2]), Math.min(z1, lit[3])]; return [b[0], b[1], b[2] - b[0], b[3] - b[1]]; };
    const flat = Math.hypot(sun[0], sun[2]) || 1e-3, falls = (sun[1] - lean[0] * sun[0] - lean[1] * sun[2]) / flat;
    const shaded = (b, tall) => { // the shade it throws falls away from the sun; everywhere round it a little sky is gone
      const near = (this.fine ? tall : 1.2) / cell, long = Math.min(tall / Math.max(falls, 0.05), 9 * tall) / cell, // where the mountain falls away from the sun the shade is longer: whatever of it lies outside this box would stay as it was
        sx = (-sun[0] / flat) * long, sz = (-sun[2] / flat) * long;
      lights.push(inLight([Math.floor((b[0] - near + Math.min(0, sx)) / per), Math.floor((b[1] - near + Math.min(0, sz)) / per), Math.ceil((b[2] + near + Math.max(0, sx)) / per), Math.ceil((b[3] + near + Math.max(0, sz)) / per)]));
    };
    if (dirty) shaded(dirty, this.tall);
    if (late.length && !whole) shaded(late.reduce(join), 0.35); // a trail without its own light lay there lit like the untouched snow, in dashes, until the rows below came by
    if (!dirty) this.tall = 0.35;
    if (buried.length) { if (this.turning === Infinity) this.turning = 0; else this.again = true; } // its light changes little by little: row by row, as when the sun moves
    if (whole) { this.turning = Infinity; this.sun = sun; }
    else {
      const was = this.sun;
      if (!was || was[0] * sun[0] + was[1] * sun[1] + was[2] * sun[2] < 0.999995) { this.sun = sun; if (this.turning === Infinity) this.turning = 0; else this.again = true; }
      if (this.turning < lit[3] - lit[1]) { const rows = this.hides ? 8 : 24; lights.push(inLight([lit[0], lit[1] + this.turning, lit[2], lit[1] + this.turning + rows])); this.turning += rows; if (this.turning >= lit[3] - lit[1]) { this.turning = this.again ? 0 : Infinity; this.again = false; } }
    }
    for (const r of lights) this.lighting.over(pass, r);
    for (const r of lights) this.arriving.over(pass, r);
    this.glows.forEach((g, l) => { for (const r of lights) if (r[2] > 0 && r[3] > 0) this.shrinkGlow.over(pass, smaller(r, 2 ** (l + 1)), null, g); });
    for (const r of lights) this.spreading.over(pass, r);
  }
}
const rect0 = ([x0, z0, x1, z1]) => [x0, z0, x1 - x0, z1 - z0];
const smaller = ([x, z, w, h], k) => { const a = Math.floor(x / k), b = Math.floor(z / k); return [a, b, Math.ceil((x + w) / k) - a, Math.ceil((z + h) / k) - b]; };
