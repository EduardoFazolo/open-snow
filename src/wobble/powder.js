import * as THREE from 'three/webgpu';
import { numbers, picture } from './job.js';
import { Program, over } from './airborne.js';
import { ZERO } from './field.js';
import * as W from './powder.wgsl.js';
import * as B from './bits.wgsl.js';
// The snow that is thrown (see powder.wgsl.js): handfuls of crumbs, some of them only dust, and clots. Each remembers where, when and how fast it started; its way follows from that.
// throw.js throws them. Here they are kept in two rings, put in order for the eye, and get their light and their shadow.
const TU = globalThis.GPUTextureUsage, BU = globalThis.GPUBufferUsage, HOME = 128, AIRBORNE = 2.8, // seconds after which nothing flies any more
  PAIRS = 1000, // from so many handfuls on, up to twice as many, every second one takes over the shade of its neighbour
  FULL = 420, // so many handfuls near his eyes show all of their crumbs
  HEAP = 64, // so many, thrown one after the other, are looked at as one where he has long left them behind
  ENDS = 0.5, RUNS = 3.2; // seconds after a handful has come down in which some of its crumbs are still on their way, and for which it runs down a hill
export const HANDFULS = 16384, LYING = 1300, CLOTS = 3000, SUN = 128, CAST = 128, SLICES = 2048, REACH = 41, // metres to which they are put in order
  MOST = 2.1; // pictures full of flying snow, one behind the other: what the graphics chip may spend on it
const wrapped = (x, n) => ((x % n) + n) % n, sinks = heavy => 9.81 * heavy * Math.min(1, heavy / 0.3);
/** Where a handful is after t seconds, as `flown` in powder.wgsl.js: air brakes it, it falls, the wind takes it along. */
export function flown(s, v, wind, t, heavy, out = [0, 0, 0]) {
  const slowed = heavy * (1 - Math.exp(-t / heavy)), rest = t - slowed;
  out[0] = s[0] + v[0] * slowed + wind[0] * rest; out[1] = s[1] + v[1] * slowed - sinks(heavy) * rest; out[2] = s[2] + v[2] * slowed + wind[2] * rest;
  return out;
}
/** The farthest first. Counted into slices of 2 cm and not compared one by one: so the order of two in the same slice stays as they were thrown, and nothing flickers. list: n places in `far`. */
export function ordered(list, n, far, out, at = 0) {
  const count = (ordered.count ??= new Uint32Array(SLICES + 1)).fill(0), slice = i => { const s = SLICES - 1 - Math.floor((far[i] * SLICES) / REACH); return s < 0 ? 0 : s > SLICES - 1 ? SLICES - 1 : s; };
  for (let k = 0; k < n; k++) count[slice(list[k]) + 1]++;
  for (let s = 0; s < SLICES; s++) count[s + 1] += count[s];
  for (let k = 0; k < n; k++) out[at + count[slice(list[k])]++] = list[k];
  return out;
}
/** A square that holds from .. to, in sizes that grow by halves and places a whole point apart, so that it does not swim. was: its size before. */
export function square(lo, hi, points, was = 0, least = 3, most = 28) {
  const need = Math.min(most, Math.max(least, hi[0] - lo[0], hi[1] - lo[1]) * 1.06), size = was >= need && need > was * 0.55 ? was : Math.min(most, 2 ** (Math.ceil(Math.log2(need) * 2) / 2)), cell = size / points, at = i => Math.round(((lo[i] + hi[i]) / 2 - size / 2) / cell) * cell;
  return [at(0), at(1), size];
}
/** How long something that was thrown flies at the most (seconds): until its arc is well under the snow. As long as it is higher than where it began nobody asks for the snow: uphill it then counts as flying a little longer. height(x, z): the snow, in the numbers of s. */
export function aloft(s, v, wind, heavy, height, most = AIRBORNE) {
  const at = aloft.at ??= [0, 0, 0]; let t = 0.12;
  for (; t < most; t += 0.06 + 0.12 * t) { flown(s, v, wind, t, heavy, at); if (at[1] < s[1] && at[1] < height(at[0], at[2]) - 0.35) break; }
  return Math.min(t, most);
}
/** How much of a handful that lies there is still drawn, 0..1: the newest and the nearest whole, then its crumbs shrink away, so that a place he rides again and again costs no more than any other. nth: how many newer ones lie round him, far: metres away. */
export const lies = (nth, far) => { const k = Math.min(1, Math.max(0, (LYING - nth) / (LYING * 0.4))) * Math.min(1, Math.max(0, (24 - far) / 9)); return k * k * (3 - 2 * k); };
export class Powder {
  pairs = PAIRS;
  /** maps: { nearH, wideH, nearL, wideL, skies, crystals } */
  constructor(device, maps) {
    Object.assign(this, { device, maps });
    const T = (this.T = { crumbs: picture(device, 512, 'rgba8unorm'), folds: picture(device, 128, 'rgba8unorm'), sun: picture(device, SUN, 'rgba16float', { draw: true }), cast: picture(device, CAST, 'rgba16float') }), job = name => new Program(device, 'powder ' + name, W[name]);
    const adds = { srcFactor: 'one', dstFactor: 'one' }, solid = (module, label) => { const p = over(module, label); return { ...p, depthStencil: { ...p.depthStencil, depthWriteEnabled: true, depthCompare: 'greater' } }; }, behind = (module, label) => { const p = over(module, label); return { ...p, depthStencil: { ...p.depthStencil, depthCompare: 'greater' } }; }, drawn = (name, how) => new Program(device, 'powder ' + name, W[name], how);
    this.P = {
      flyHandfuls: job('flyHandfuls'), flyClots: job('flyClots'), flyGrains: job('flyGrains'), cast: job('cast'), drawShades: drawn('drawShades', over), drawClots: drawn('drawClots', solid),
      drawHandfuls: drawn('drawHandfuls', behind), drawGrains: drawn('drawGrains', behind),
      flyBits: new Program(device, 'powder flyBits', B.flyBits), drawBits: new Program(device, 'powder drawBits', B.drawBits, (m, l) => ({ ...solid(m, l), primitive: { topology: 'triangle-list' } })),
      fromSun: drawn('fromSun', (m, l) => { const { depthStencil, ...p } = over(m, l); return { ...p, fragment: { ...p.fragment, targets: [{ format: 'rgba16float', blend: { color: adds, alpha: adds } }] } }; }),
    };
    this.round = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.f = new Float32Array(W.ROWS * 4);
    this.A = numbers(device, this.f.byteLength);
    const list = (n, bytes) => device.createBuffer({ size: n * bytes, usage: BU.STORAGE | BU.COPY_DST }), kind = (most, seen, more) => ({ most, start: list(most, 16), thrown: list(most, 16), ...(more && { how: list(most, 16), h: new Float32Array(most * 4), until: new Float32Array(most), brakes: new Float64Array(most), heaps: new Float64Array((most / HEAP) * 6).fill(-1e4) }), rest: list(most, 16), seen: list(most, seen), s: new Float32Array(most * 4).fill(-1e4), v: new Float32Array(most * 4), next: 0, fresh: 0, last: -1e4 });
    this.handfuls = kind(HANDFULS, 48, true); this.clots = kind(CLOTS, 64);
    for (const k of [this.handfuls, this.clots]) device.queue.writeBuffer(k.start, 0, k.s);
    this.order = list(HANDFULS * 2, 4); this.inOrder = new Uint32Array(HANDFULS * 2); this.flying = new Uint32Array(HANDFULS); this.shown = new Uint32Array(HANDFULS); this.lying = new Uint32Array(HANDFULS); this.where = new Float32Array(HANDFULS * 3); this.far = new Float32Array(HANDFULS);
    { const e = device.createCommandEncoder(), pass = e.beginComputePass({ label: 'crumbs' }); for (const n of ['crumbs', 'folds']) { job(n).use(pass, [T[n]]); const groups = (n === 'crumbs' ? 512 : 128) / 8; pass.dispatchWorkgroups(groups, groups); } pass.end(); device.queue.submit([e.finish()]); }
    const many = () => device.createBuffer({ size: 16, usage: BU.STORAGE | BU.INDIRECT | BU.COPY_DST }); this.grains = list(W.SEEN, 32); this.todo = many();
    this.bits = list(B.ROOM, 32); this.bitten = many(); this.close = list(HANDFULS, 4); this.closest = new Uint32Array(HANDFULS); this.after = new Uint32Array(HANDFULS);
    this.home = new THREE.Vector2(0, 0);
    this.now = { corner: new THREE.Vector3(), size: 0 }; // the square of snow their shadow falls on
    this.box = [0, 0, 0];
  }
  clock = 1;
  ahead = 0; // seconds that it has already gone on since he last threw anything (`glide` in game.js)
  gust = 0.5;
  up = 0; // how many fly
  some = 0; // how many are drawn
  near = 0; // how many are so close that their crumbs are blocks of their own
  coarse = 1; // how much larger its fine ones are because there are so many handfuls
  ends = 0; // how many have just come down or run down the hill: some of their crumbs still move
  young = 0; // out of how many of the newest grains still fly
  get started() { return this.up > 0; }
  get flies() { return this.clock - Math.max(this.handfuls.last, this.clots.last) < W.LIES; }
  from = [0, 0, 0]; way = [0, 0, 0]; wind = [0, 0, 0]; // of the handful that is thrown
  slows = new Float64Array(400); // what is left of a speed after this picture, by how heavy a handful is
  under = (x, z) => (this.height ? this.height(x + this.home.x, z + this.home.y) - ZERO : -1e9); // the snow, in the numbers of `s`
  #next(k, x, y, z, vx, vy, vz, w, late) {
    const i = k.next * 4, { s, v } = k; s[i] = x - this.home.x; s[i + 1] = y - ZERO; s[i + 2] = z - this.home.y; s[i + 3] = this.clock - this.ahead + late; v[i] = vx; v[i + 1] = vy; v[i + 2] = vz; v[i + 3] = w; k.next = (k.next + 1) % k.most; k.fresh++; k.last = this.clock; return i;
  }
  /** A handful of snow. wide: half its width (metres), opens: how fast it opens (m/s), crumb: radius of its crumbs (0: only dust), thick: how dense its fine part begins, heavy: after how many seconds the air has slowed it, late: how long after the last picture it flew off. thick below 0: it slides, so many metres down the hill. */
  handful(x, y, z, vx, vy, vz, wide, opens, crumb, thick, heavy, late = 0) {
    const k = this.handfuls, i = this.#next(k, x, y, z, vx, vy, vz, Math.max(1, Math.round(heavy * 100)) + 0.998 * Math.random(), late), { h } = k; h[i] = wide; h[i + 1] = opens; h[i + 2] = crumb; h[i + 3] = thick; const { s, v, heaps } = k, n = i >> 2, luck = v[i + 3] % 1, { where, from, way, wind, f } = this;
    from[0] = where[n * 3] = s[i]; from[1] = where[n * 3 + 1] = s[i + 1]; from[2] = where[n * 3 + 2] = s[i + 2]; way[0] = v[i]; way[1] = v[i + 1]; way[2] = v[i + 2]; wind[0] = f[40]; wind[2] = f[42];
    k.brakes[n] = -1; k.until[n] = aloft(from, way, wind, Math.floor(v[i + 3]) * 0.01, this.under, crumb > 0 ? AIRBORNE : 0.35 + 1.5 * luck * luck);
    const b = Math.floor(n / HEAP) * 6, down = s[i + 3] + k.until[n], first = n % HEAP === 0; heaps[b] = first ? x : Math.min(heaps[b], x); heaps[b + 1] = first ? z : Math.min(heaps[b + 1], z); heaps[b + 2] = first ? x : Math.max(heaps[b + 2], x); heaps[b + 3] = first ? z : Math.max(heaps[b + 3], z); heaps[b + 4] = first ? s[i + 3] : Math.max(heaps[b + 4], s[i + 3]); heaps[b + 5] = first ? down : Math.max(heaps[b + 5], down);
  }
  /** One clot. size: half its width. */
  clot(x, y, z, vx, vy, vz, size, late = 0) { this.#next(this.clots, x, y, z, vx, vy, vz, Math.max(1, Math.round(size * 1e4)) + 0.998 * Math.random(), late); }
  #send(k) {
    if (!k.fresh) return; const { queue } = this.device, n = Math.min(k.fresh, k.most), first = wrapped(k.next - n, k.most), part = (from, much) => { for (const [to, a] of [[k.start, k.s], [k.thrown, k.v], [k.how, k.h]]) if (to) queue.writeBuffer(to, from * 16, a, from * 4, much * 4); };
    part(first, Math.min(n, k.most - first)); if (first + n > k.most) part(0, first + n - k.most); k.fresh = 0;
  }
  /** Where each of them is now, and which fly. The graphics chip knows where the snow is and lets them lie down; here only the order and the squares follow from it. */
  #follow(o) {
    const { dt } = o, { s, v, h, until, brakes, heaps, next, most } = this.handfuls, { slows } = this, { where, flying, lying, f, wind } = this, ax = o.at.x - this.home.x, az = o.at.z - this.home.y; this.up = this.down = this.young = this.ends = 0; wind[0] = f[40]; wind[2] = f[42]; slows.fill(0);
    for (let j = 1, k = next, { clock } = this; j <= most; j++) { // a minute of snow lies here, ten thousand handfuls and more: no work for what is too far to count
      k = k ? k - 1 : most - 1;
      if ((k & (HEAP - 1)) === HEAP - 1 && j + HEAP - 1 <= most) { // a whole heap: all of it has come down, and he is further from it than anything below asks
        const b = (k / HEAP | 0) * 6, old = clock - heaps[b + 4]; if (old > W.LIES) break;
        if (clock > heaps[b + 5] && Math.max(heaps[b] - o.at.x, o.at.x - heaps[b + 2], heaps[b + 1] - o.at.z, o.at.z - heaps[b + 3]) > 30) {
          if (old < W.FLY) { let m = HEAP - 1; while (clock - s[(k - m) * 4 + 3] >= W.FLY) m--; this.young = j + m; }
          j += HEAP - 1; k -= HEAP - 1; continue;
        }
      }
      const i = k * 4, age = clock - s[i + 3]; if (age > W.LIES) break; if (age < W.FLY) this.young = j; const x = s[i] - ax, z = s[i + 2] - az, far2 = x * x + z * z, near = far2 < 3600;
      if (age < until[k]) { // as `flown`, but how far the air has slowed it is carried on from picture to picture: a product where there was a power of e
        const n = Math.floor(v[i + 3]), heavy = n * 0.01, t = Math.max(0, age); let q = brakes[k];
        if (q < 0 || n >= slows.length) q = Math.exp(-t / heavy); else q *= slows[n] ||= Math.exp(-dt / heavy);
        brakes[k] = q; if (!near) continue;
        const slowed = heavy * (1 - q), rest = t - slowed, at = k * 3; where[at] = s[i] + v[i] * slowed + wind[0] * rest; where[at + 1] = s[i + 1] + v[i + 1] * slowed - sinks(heavy) * rest; where[at + 2] = s[i + 2] + v[i + 2] * slowed + wind[2] * rest;
        flying[this.up++] = k;
      } else if (far2 < 900 && h[i + 2] > 0 && age < until[k] + (h[i + 3] < 0 ? RUNS : ENDS)) this.after[this.ends++] = k;
      if (age > 0.03 && far2 < 576 && h[i + 2] > 0) { const share = far2 < 225 && this.down < 0.6 * LYING ? 1 : lies(this.down, Math.sqrt(far2)); if (share > 0) lying[this.down++] = k | 0x10000 | (Math.ceil(share * 127) << 17); }
      if (this.down >= LYING && age > AIRBORNE) break;
    }
  }
  /** The squares that the sun's picture and the shadow on the snow cover. */
  #frame(o) {
    const { f, where, flying, up, home, now, box } = this, [sx, sy, sz] = o.sun, l = Math.hypot(sx, sz) || 1, a = [sz / l, 0, -sx / l], b = [(-sx * sy) / l, l, (-sz * sy) / l], [a0, , a2] = a, [b0, b1, b2] = b, [n0, n1] = o.lean, least = Math.max(sy + n0 * -sx + n1 * -sz, 0.08), y0 = o.ground - ZERO, ax = o.at.x - home.x, az = o.at.z - home.y;
    let l0 = 1e9, l1 = 1e9, l2 = 1e9, h0 = -1e9, h1 = -1e9, h2 = -1e9, u0 = 1e9, u1 = 1e9, v0 = -1e9, v1 = -1e9;
    for (let j = 0; j < up; j++) {
      const k = flying[j] * 3, x = where[k], y = where[k + 1], z = where[k + 2], high = y - y0 - n0 * (x - ax) - n1 * (z - az); if (high < -0.4) continue; // it lies already
      const p = x * a0 + z * a2, q = x * b0 + y * b1 + z * b2, r = -(x * sx + y * sy + z * sz), t = Math.min(9, Math.max(0, high) / least), g = x - sx * t, w = z - sz * t;
      if (p < l0) l0 = p; if (p > h0) h0 = p; if (q < l1) l1 = q; if (q > h1) h1 = q; if (r < l2) l2 = r; if (r > h2) h2 = r; if (g < u0) u0 = g; if (g > v0) v0 = g; if (w < u1) u1 = w; if (w > v1) v1 = w;
    }
    const some = l0 < 1e8 && o.sunny > 0.01 && sy > 0.01; this.shades = some; if (!some) { f.set([...a, 0, ...b, 0, 0, 0, 0, 0, 0, 0, 1, 0], 48); return; }
    const wide = 0.5, S = square([l0 - wide, l1 - wide], [h0 + wide, h1 + wide], SUN, box[2]), C = square([u0 - wide, u1 - wide], [v0 + wide, v1 + wide], CAST, now.size); box.splice(0, 3, ...S);
    f.set([...a, S[0], ...b, S[1], 1 / S[2], l2 - 0.15, 4 / Math.max(0.8, h2 - l2 + 0.3), (this.twice = Math.min(1, Math.max(0, this.up / this.pairs - 1))), ...C, 1], 48); now.corner.set(C[0] + home.x, 0, C[1] + home.y); now.size = C[2];
  }
  #numbers(o) {
    const { f, home } = this, put = (i, ...v) => f.set(v, i * 4), y = Math.min(1, Math.max(0, o.sun[1] / 0.25)), high = y * y * (3 - 2 * y), [r, g, b] = o.sunC, grey = 0.3 * r + 0.6 * g + 0.1 * b, pale = 0.35 * (1 - high); // loose snow mixes a low sun with all the light round it
    put(7, r + (grey - r) * pale, g + (grey - g) * pale, b + (grey - b) * pale, o.pale ?? 0); put(17, ...(o.dimC ?? o.skyC), high * o.sunny);
    put(0, this.clock, o.dt, this.handfuls.next, this.clots.next); put(6, ...o.sun, o.sunny); put(8, ...o.skyC, o.night ?? 0); put(9, o.near.x - home.x, o.near.y - home.y, o.wide.x - home.x, o.wide.y - home.y);
    { const g = 0.75 * this.gust; put(10, 0.93 * g, 0, 0.37 * g, this.gust); } put(16, ...((l) => [-o.lean[0] / l, 1 / l, -o.lean[1] / l])(Math.hypot(o.lean[0], 1, o.lean[1])), 0);
  }
  /** Once a picture. o: { dt, at, ground, lean, vel, sun, sunC, skyC, sunny, scale, near, wide, height } */
  step(e, o) {
    const { P, T, A, f, round, maps, device, handfuls: H, clots: C } = this; if (!(o.dt > 0)) return; this.clock += o.dt;
    if (Math.abs(o.at.x - this.home.x) > HOME * 0.7 || Math.abs(o.at.z - this.home.y) > HOME * 0.7) {
      const x = Math.round(o.at.x / HOME) * HOME, z = Math.round(o.at.z / HOME) * HOME; for (const k of [H, C]) { for (let i = 0; i < k.most; i++) { k.s[i * 4] += this.home.x - x; k.s[i * 4 + 2] += this.home.y - z; } device.queue.writeBuffer(k.start, 0, k.s); } for (let i = 0; i < HANDFULS * 3; i += 3) { this.where[i] += this.home.x - x; this.where[i + 2] += this.home.y - z; } this.home.set(x, z);
    }
    this.#send(H); this.#send(C); const flies = this.flies;
    if (!flies) { this.up = this.down = this.young = this.ends = 0; if (this.clock > 600) { this.clock = 1; for (const k of [H, C]) { k.last = -1e4; k.s.fill(-1e4); k.heaps?.fill(-1e4); device.queue.writeBuffer(k.start, 0, k.s); e.clearBuffer(k.rest); } } return; } // small numbers are exact numbers: the clock starts anew when nothing is left
    this.#numbers(o); this.#follow(o); this.#frame(o); f.set([o.at.x - this.home.x, o.at.y - ZERO, o.at.z - this.home.y], 4); if (this.right) f.set(this.right, 8); device.queue.writeBuffer(A, 0, f);
    const lands = [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL]; let pass = e.beginComputePass({ label: 'powder' });
    P.flyHandfuls.use(pass, [...lands, H.start, H.thrown, H.how, H.rest, H.seen]); pass.dispatchWorkgroups(Math.ceil(HANDFULS / 64));
    P.flyClots.use(pass, [...lands, C.start, C.thrown, C.rest, C.seen]); pass.dispatchWorkgroups(Math.ceil(CLOTS / 64)); pass.end();
    if (!this.shades) { this.up && !this.plain && this.#noShade(e); return; } this.plain = false;
    let n = 0; for (let j = 0; j < this.up; j++) { const k = this.flying[j]; if (this.twice < 1 || !(k & 1)) this.inOrder[n++] = k; } // from the sun the order does not matter, and where thousands fly every second one, thrown a moment before its neighbour, throws the shade of both
    device.queue.writeBuffer(this.order, 0, this.inOrder, 0, n);
    const r = e.beginRenderPass({ label: 'powder from the sun', colorAttachments: [{ view: T.sun.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); P.fromSun.use(r, [A, H.seen, this.order]); r.draw(4, n); r.end();
    pass = e.beginComputePass({ label: 'powder shade' }); P.cast.use(pass, [A, maps.nearH, maps.wideH, round, T.sun, T.cast]); pass.dispatchWorkgroups(CAST / 8, CAST / 8); pass.end();
  }
  /** Without a sun nothing throws a shadow: the old one is wiped once. */
  #noShade(e) { this.plain = true; const { P, A, maps, round, T } = this, pass = e.beginComputePass({ label: 'powder shade' }); P.cast.use(pass, [A, maps.nearH, maps.wideH, round, T.sun, T.cast]); pass.dispatchWorkgroups(CAST / 8, CAST / 8); pass.end(); }
  /** What needs the eye, before anything is drawn. */
  each = 1; // how much of the picture one handful may cover before some of its size are left out
  seen(pass, o, view) {
    const { f, home, where, far, flying, shown, inOrder, device, up } = this, { eye, right, up: high, back } = view, put = (i, ...v) => f.set(v, i * 4), e = [eye.x - home.x, eye.y - ZERO, eye.z - home.y];
    this.#numbers(o); put(1, ...e, this.coarse); put(2, ...right, view.tanX); put(3, ...high, view.tanY); put(4, ...back, o.scale); put(5, view.w, view.h, view.P10, view.P14); put(11, o.him.x - home.x, o.him.y - ZERO, o.him.z - home.y, o.shows); this.right = right;
    device.queue.writeBuffer(this.A, 0, f); this.depth = view.depth;
    let some = 0, used = 0, near = 0; const { h, s } = this.handfuls, { closest } = this, tx = view.tanX, ty = view.tanY, points = view.h / 2 / ty, shares = (this.shares ??= new Uint8Array(HANDFULS));
    for (let j = 0; j < up; j++) { // only what is in the picture
      const k = flying[j], i = k * 3, x = where[i] - e[0], y = where[i + 1] - e[1], z = where[i + 2] - e[2], d = -(x * back[0] + y * back[1] + z * back[2]), age = Math.min(1.6, this.clock - s[k * 4 + 3]), tears = Math.max(0, age - 0.12), wide = h[k * 4] + h[k * 4 + 1] * age + 0.7 * tears * (0.45 + tears) + (h[k * 4 + 2] > 0 ? 0 : 0.3);
      if (d < -wide || Math.abs(x * right[0] + y * right[1] + z * right[2]) > Math.max(d, 0) * tx + wide * 1.3 || Math.abs(x * high[0] + y * high[1] + z * high[2]) > Math.max(d, 0) * ty + wide * 1.3) continue;
      const seen = (h[k * 4 + 2] * points) / Math.max(d, 0.05); if (seen > W.BITTEN_AT[0]) closest[near++] = k; if (d < 0.2) continue; const whole = (W.CELLS * h[k * 4 + 2]) / (0.7 * wide);
      if (d < W.SHEETS_AT[0] && seen > W.BITTEN_AT[1] && whole < W.BODY[0] && (wide > 0.6 * ty * d || h[k * 4 + 3] * (h[k * 4] / wide) ** 2 * Math.exp(-2.6 * age) < 0.006)) continue; // all of its crumbs are blocks of their own, and what was fine in it is gone
      const first = seen > W.BITTEN_AT[1] ? Math.min(3, Math.max(0.3, whole / 0.3)) : 1; // what still hangs together is the white of the wave and comes first; what has come apart is seen by its blocks
      const room = (0.425 * (wide / d) ** 2) / (tx * ty), keeps = Math.min(1, (this.each * first) / room), share = Math.min(1, Math.max(0, (keeps * 1.25 - ((k * 0.618034) % 1)) * 4)); if (share <= 0) continue; // the share of the picture it covers: the largest, right before his eyes, are thinned out first
      used += room * keeps; far[k] = d; shares[k] = Math.ceil(share * 127); shown[some++] = k;
    }
    this.used = used; this.each = Math.min(1, this.each * Math.min(1.08, MOST / Math.max(used, 1e-3))); // a hard stop in deep snow must not cost more than this
    for (let j = 0; j < this.down; j++) inOrder[j] = this.lying[this.down - 1 - j]; // what lies there: the newest on top
    ordered(shown, some, far, inOrder, this.down); this.some = this.down + some; for (let j = this.down; j < this.some; j++) inOrder[j] |= shares[inOrder[j]] << 17; if (this.some) device.queue.writeBuffer(this.order, 0, inOrder, 0, this.some);
    this.coarse += (Math.max(1, near / FULL) ** (1 / 3) - this.coarse) * 0.15; // never more crumbs than one can see: then each handful has fewer and larger ones
    for (let j = 0; j < this.ends; j++) { // of those that are down only what he has before him; one that runs on may be as far from where it landed as it runs
      const k = this.after[j], i = k * 3, x = where[i] - e[0], y = where[i + 1] - e[1], z = where[i + 2] - e[2], d = -(x * back[0] + y * back[1] + z * back[2]), wide = 1.2 + 1.5 * Math.max(0, -h[k * 4 + 3]);
      if (d < -wide || (h[k * 4 + 2] * points) / Math.max(d - wide, 0.05) < W.BITTEN_AT[0] || Math.abs(x * right[0] + y * right[1] + z * right[2]) > Math.max(d, 0) * tx + wide * 1.3 || Math.abs(x * high[0] + y * high[1] + z * high[2]) > Math.max(d, 0) * ty + wide * 1.3) continue;
      closest[near++] = k;
    }
    this.near = near; if (near) { const { P, A, T, maps, round, handfuls: H } = this; device.queue.writeBuffer(this.close, 0, closest, 0, near); device.queue.writeBuffer(this.bitten, 0, new Uint32Array([0, 1, 0, 0])); P.flyBits.use(pass, [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL, H.start, H.thrown, T.sun, H.how, H.seen, this.close, this.bits, this.bitten]); pass.dispatchWorkgroups(near * (B.BITS / 64)); }
    if (this.young) { const { P, A, T, maps, round, handfuls: H } = this; device.queue.writeBuffer(this.todo, 0, new Uint32Array([4, 0, 0, 0])); P.flyGrains.use(pass, [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL, H.start, H.thrown, T.sun, H.how, this.grains, this.todo]); pass.dispatchWorkgroups(Math.ceil((this.young * W.GRAINS) / 64)); }
  }
  paint(r) {
    const { P, T, A, round, depth, handfuls: H, clots: C } = this;
    if (this.clock - C.last < W.LIES) { P.drawShades.use(r, [A, C.seen, depth]); r.draw(4, CLOTS); P.drawClots.use(r, [A, C.seen, depth, round, T.sun]); r.draw(4, CLOTS); }
    if (this.near) { P.drawBits.use(r, [A, this.bits, depth]); r.drawIndirect(this.bitten, 0); }
    if (this.some) { P.drawHandfuls.use(r, [A, H.seen, this.order, round, T.sun, T.crumbs, T.folds, depth]); r.draw(4, this.some); }
    if (this.young) { P.drawGrains.use(r, [A, this.grains]); r.drawIndirect(this.todo, 0); }
  }
  get bytes() { return 512 * 512 * 4 + 128 * 128 * 4 + (SUN * SUN + CAST * CAST) * 8 + HANDFULS * 120 + CLOTS * 112 + W.SEEN * 32; }
}
