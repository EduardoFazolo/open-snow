import * as THREE from 'three/webgpu';
import { chip, fit, numbers } from './job.js';
import { ZERO } from './field.js';
import * as W from './powder.wgsl.js';
// Snow in the air (see powder.wgsl.js): a cloud of the finest dust that real air carries, bright grains, and clumps that fall and lie. Port of powder/ of wobble-fx (MIT, see LICENSE).
// Written for a rider: the box of air grows with his speed and stays behind him, for he crosses it in half a second.
const TU = globalThis.GPUTextureUsage, BU = globalThis.GPUBufferUsage, N = [96, 36, 96], CELLS = [0.07, 0.088, 0.11, 0.138, 0.172], FROM = [0, 4, 8, 12, 17], GRAINS = 60000, CLUMPS = 3600, HOME = 128;
export const BOX = N[0];
const TURN = 0.75; // seconds until a copy of the noise starts over
const ids = new WeakMap();
let count = 0;
const id = o => ids.get(o) ?? (ids.set(o, ++count), count);
class Program {
  constructor(device, name, make) { this.device = device; this.name = name; this.pipe = make(device.createShaderModule({ label: 'powder ' + name, code: chip.smooth ? W[name] : fit(W[name]).replace(/rg?32float/g, 'rgba16float') })); this.kept = new Map(); }
  group(things) {
    const key = things.map(id).join();
    let g = this.kept.get(key);
    if (!g) {
      if (this.kept.size > 24) this.kept.clear();
      g = this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: things.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r })).filter(Boolean) });
      this.kept.set(key, g);
    }
    return g;
  }
  run(pass, things, x, y = 1, z = 1) { pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group(things)); pass.dispatchWorkgroups(x, y, z); }
  /** Only the blocks on the list (`awake` in powder.wgsl.js). */
  blocks(pass, things, { list, groups }) { const all = [...things]; all[14] = list; pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group(all)); pass.dispatchWorkgroupsIndirect(groups, 0); }
  draw(pass, things, corners, times = 1) { pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group(things)); pass.draw(corners, times); }
}
/** A rough little block of snow: flat faces cut off a ball. */
function lump() {
  const g = new THREE.IcosahedronGeometry(1, 1), at = g.attributes.position, p = new THREE.Vector3(), random = (s => () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9), (s >>> 8) / 16777216))(3),
    cuts = Array.from({ length: 13 }, () => { const u = random() * 2 - 1, a = random() * 6.283; return [new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(a), u, Math.sqrt(1 - u * u) * Math.sin(a)), 0.62 + 0.34 * random()]; });
  for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i).normalize(); let reach = 1; for (const [way, deep] of cuts) { const d = p.dot(way); if (d > 0.1) reach = Math.min(reach, deep / d); } p.multiplyScalar(reach); at.setXYZ(i, p.x, p.y, p.z); }
  g.computeVertexNormals();
  const out = new Float32Array(at.count * 8), n = g.attributes.normal;
  for (let i = 0; i < at.count; i++) out.set([at.getX(i), at.getY(i), at.getZ(i), 0, n.getX(i), n.getY(i), n.getZ(i), 0], i * 8);
  return out;
}
export class Powder {
  /** maps: { nearH, wideH, nearL, wideL, skies, crystals } */
  constructor(device, maps) {
    Object.assign(this, { device, maps });
    const box = (format, size = N) => device.createTexture({ size, format, dimension: '3d', usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING }), wide = 'rgba16float', one = chip.smooth ? 'r32float' : wide, T = (this.T = {
      wind: [box(wide), box(wide)], pressure: [box(one), box(one)], dust: [box(one), box(one)], ahead: box(one), back1: box(one), stretch: [[box(wide), box(wide)], [box(wide), box(wide)]], solid: box('rgba8unorm'), spin: box(wide), piled: box(chip.smooth ? 'rg32float' : wide), lit: box(wide, N.map(v => v / 2)),
      cast: device.createTexture({ size: [N[0], N[2]], format: wide, usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING }), balls: box('rgba8unorm', [96, 96, 96]),
    });
    const compute = name => new Program(device, name, module => device.createComputePipeline({ label: 'powder ' + name, layout: 'auto', compute: { module, entryPoint: 'main' } }));
    this.P = Object.fromEntries(['awake', 'asked', 'solids', 'carryWind', 'swirl', 'press', 'pile', 'relax', 'settle', 'forward', 'backward', 'feed', 'stretch', 'lighting', 'cast', 'march', 'flyGrains', 'flyClumps'].map(n => [n, compute(n)]));
    const mixes = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, depth = on => ({ format: 'depth32float', depthWriteEnabled: on, depthCompare: on ? 'greater' : 'always' }),
      drawn = (name, topology, blend, solid) => new Program(device, name, module => device.createRenderPipeline({ label: 'powder ' + name, layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: wide, blend: blend ? { color: mixes, alpha: mixes } : undefined }] }, primitive: { topology }, depthStencil: depth(solid) }));
    Object.assign(this.P, { lay: drawn('lay', 'triangle-list', true, false), drawGrains: drawn('drawGrains', 'triangle-strip', true, false), drawClumps: drawn('drawClumps', 'triangle-list', false, true) });
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.round = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    this.f = new Float32Array((W.HEAD + W.MOST * 3 + 3) * 4);
    this.A = numbers(device, this.f.byteLength);
    const list = (n, bytes) => device.createBuffer({ size: n * bytes, usage: BU.STORAGE | BU.COPY_DST }), kind = (most, seen) => ({ most, start: list(most, 16), thrown: list(most, 16), seen: list(most, seen), s: new Float32Array(most * 4).fill(-1e4), v: new Float32Array(most * 4), next: 0, fresh: 0, log: [], live: 0 });
    this.live = { dusty: list(W.BLOCKS[1] * W.BLOCKS[2], 4), ages: list(W.ALL, 4), list: list(W.ALL + 1, 4), groups: device.createBuffer({ size: 12, usage: BU.STORAGE | BU.INDIRECT }) };
    this.grain = kind(GRAINS, 48); this.clump = kind(CLUMPS, 48);
    for (const k of [this.grain, this.clump]) device.queue.writeBuffer(k.start, 0, k.s);
    const shape = lump();
    this.corners = shape.length / 8;
    this.shape = list(shape.length, 4);
    device.queue.writeBuffer(this.shape, 0, shape);
    { const p = compute('billows'), e = device.createCommandEncoder(), pass = e.beginComputePass(); p.run(pass, [T.balls], 24, 24, 24); pass.end(); device.queue.submit([e.finish()]); }
    this.home = new THREE.Vector2(0, 0);
    this.now = { corner: new THREE.Vector3(), cell: CELLS[0], lean: new THREE.Vector2(), mid: new THREE.Vector2(), step: 0 };
    this.was = { corner: new THREE.Vector3(1e6, 1e6, 1e6), cell: 1, lean: new THREE.Vector2(), mid: new THREE.Vector2() };
  }
  air = { wind: [0, 0], slid: [[0, 0, 0], [0, 0, 0]] };
  pushes = [];
  lumps = [];
  clock = 0;
  age = 0;
  quiet = 99;
  gust = 0.5;
  share = 0.4; // of the picture's size the cloud is walked with
  get busy() { return this.quiet < 6; }
  get flies() { return this.busy || this.grain.live > 0 || this.clump.live > 0; }
  /** Throw dust into the air between two places, and push the air there. out: how fast it leaves the middle, way: the speed all of it shares, dust: how thick it gets. */
  push(a, b, radius, way, out, dust) { this.pushes.push({ a: a.clone(), b: b.clone(), radius, way: way.clone(), out, dust }); }
  /** One piece. When the list is full the oldest makes room. */
  throw(kind, x, y, z, vx, vy, vz) {
    const k = this[kind], i = k.next * 4;
    k.s[i] = x - this.home.x; k.s[i + 1] = y - ZERO; k.s[i + 2] = z - this.home.y; k.s[i + 3] = this.clock;
    k.v[i] = vx; k.v[i + 1] = vy; k.v[i + 2] = vz; k.v[i + 3] = 0.999 * Math.random();
    k.next = (k.next + 1) % k.most; k.fresh++;
  }
  /** Lumps of snow fly on their own arcs and fall apart on the way: each drags a tail of dust, and the tails are what gives thrown powder its shape. */
  lump(at, way, size, sheet = 0) { if (this.lumps.length < 90) this.lumps.push({ at, way, size, sheet, left: 1 }); } // sheet: 1 where so much flies side by side that the air hardly brakes it
  #drag(dt, height) {
    const least = this.now.cell * 0.9;
    for (const l of this.lumps) {
      const { at, way } = l, fast = way.length(), from = at.clone();
      way.multiplyScalar(Math.exp(-dt * (0.5 + 0.12 * fast) * (1 - 0.7 * l.sheet))); way.y -= 8.6 * dt; at.addScaledVector(way, dt);
      l.left -= dt * (1 + 1.2 * Math.random());
      if (at.y < height(at.x, at.z) - 0.02) l.left = 0;
      if (l.left > 0) this.push(from, at, Math.max(l.size * (1.7 - 0.8 * l.left), least), way.clone().multiplyScalar(0.62 + 0.36 * l.sheet), 0.35, dt * 21 * l.left ** 1.4 * Math.min(1, 0.2 + fast * 0.22) * Math.min(1, (l.size * 1.7) / least));
    }
    this.lumps = this.lumps.filter(l => l.left > 0);
  }
  #send(k, dt) {
    const { queue } = this.device, long = k === this.grain ? 4.5 : 60;
    if (k.fresh) {
      const n = Math.min(k.fresh, k.most), first = (k.next - n + k.most) % k.most, part = (from, much) => { queue.writeBuffer(k.start, from * 16, k.s, from * 4, much * 4); queue.writeBuffer(k.thrown, from * 16, k.v, from * 4, much * 4); };
      part(first, Math.min(n, k.most - first));
      if (first + n > k.most) part(0, first + n - k.most);
      k.log.push([this.clock, n]); k.fresh = 0;
    }
    while (k.log.length && k.log[0][0] < this.clock - long) k.log.shift();
    k.live = Math.min(k.most, k.log.reduce((a, l) => a + l[1], 0));
  }
  /** at: where he is, ground: height of the snow there, lean: slope of the mountain [x, z], speed: his, as a vector. */
  #center({ at, ground, lean, vel }) {
    const { now, was } = this, fast = Math.hypot(vel.x, vel.z);
    was.corner.copy(now.corner); was.cell = now.cell; was.lean.copy(now.lean); was.mid.copy(now.mid);
    let k = now.step;
    while (k < 4 && fast > FROM[k + 1]) k++;
    while (k > 0 && fast < FROM[k] * 0.75) k--;
    if (!this.busy) k = Math.max(k, 0);
    const cell = CELLS[k], back = Math.min(1, fast / 9) * 0.24 * N[0] * cell / Math.max(fast, 0.1), x = at.x - vel.x * back, z = at.z - vel.z * back, snap = v => Math.round(v / cell) * cell;
    const y0 = now.corner.y + now.lean.x * (at.x - now.mid.x) + now.lean.y * (at.z - now.mid.y); // where its floor lies under him
    if (!this.started) { now.corner.set(snap(x - N[0] * cell / 2), ground - 0.6, snap(z - N[2] * cell / 2)); now.lean.set(lean[0], lean[1]); was.corner.set(1e6, 1e6, 1e6); was.cell = 1; was.lean.set(0, 0); }
    else {
      const room = 0.05 * N[0] * cell, move = d => (Math.abs(d) > room ? Math.round((d - Math.sign(d) * room) / cell) * cell : 0);
      if (cell !== now.cell) { now.corner.x = snap(x - N[0] * cell / 2); now.corner.z = snap(z - N[2] * cell / 2); }
      else { now.corner.x += move(x - now.corner.x - N[0] * cell / 2); now.corner.z += move(z - now.corner.z - N[2] * cell / 2); }
      const off = ground - 0.6 - y0;
      now.corner.y = Math.abs(off) > 0.35 ? y0 + Math.round(off / cell) * cell : y0;
      if (Math.hypot(lean[0] - now.lean.x, lean[1] - now.lean.y) > 0.07) now.lean.set(lean[0], lean[1]);
    }
    now.mid.set(at.x, at.z); now.cell = cell; now.step = k;
  }
  /** The wind where nothing stirs it, by the same rule as `press`: new air comes in as he moves on, the rest is braked. And how far it has carried the noise there since each turn began (`stretch`). */
  #still(dt) {
    const { now, was, air, f } = this, fresh = !this.started ? 1 : Math.min(1, Math.hypot(now.corner.x - was.corner.x, now.corner.z - was.corner.z) / (0.5 * N[0] * now.cell)), pulled = 1 - Math.exp(-dt * (0.4 + 0.25 * this.gust)), brake = Math.exp(-dt * W.DRAG);
    [f[24], f[26]].forEach((v, i) => { const w = air.wind[i] + (v - air.wind[i]) * fresh; air.wind[i] = (w + (v - w) * pulled) * brake; });
    const [x, z] = air.wind, row = (W.HEAD + W.MOST * 3) * 4;
    air.slid.forEach((s, i) => { const keep = f[28 + i]; s[0] = (s[0] - x * dt) * keep; s[1] = (s[1] - (now.lean.x * x + now.lean.y * z) * dt) * keep; s[2] = (s[2] - z * dt) * keep; });
    f.set([x, 0, z, 0, ...air.slid[0], 0, ...air.slid[1], 0], row);
  }
  #numbers(o) {
    const { f, now, was, home } = this, put = (i, ...v) => f.set(v, i * 4), rel = v => [v.x - home.x, v.y - ZERO, v.z - home.y];
    put(0, ...N, now.cell); put(1, ...rel(now.corner), o.dt); put(2, now.lean.x, now.lean.y, now.mid.x - home.x, now.mid.y - home.y); put(3, ...rel(was.corner), was.cell); put(4, was.lean.x, was.lean.y, was.mid.x - home.x, was.mid.y - home.y);
    const turns = [0, 0.5].map(v => (this.age / TURN + v) % 1);
    put(5, ...o.sun, this.used ?? 0); put(6, 0.93 * this.gust * 0.8, 0, 0.37 * this.gust * 0.8, this.gust); put(7, ...turns.map(v => (v < o.dt / TURN || !this.started ? 0 : 1)), ...turns);
    put(8, o.near.x - home.x, o.near.y - home.y, o.wide.x - home.x, o.wide.y - home.y); put(9, ...o.sunC, this.clock); put(10, ...o.skyC, 0.004); f[59] = o.scale;
  }
  /** Once a picture. o: { dt, at, ground, lean, vel, sun, sunC, skyC, scale, near, wide, height } */
  step(e, o) {
    const { P, T, A, f, smooth, round, maps, device, live } = this;
    if (!(o.dt > 0)) return;
    this.clock += o.dt;
    if (Math.abs(o.at.x - this.home.x) > HOME * 0.7 || Math.abs(o.at.z - this.home.y) > HOME * 0.7) {
      const x = Math.round(o.at.x / HOME) * HOME, z = Math.round(o.at.z / HOME) * HOME;
      for (const k of [this.grain, this.clump]) { for (let i = 0; i < k.most; i++) { k.s[i * 4] += this.home.x - x; k.s[i * 4 + 2] += this.home.y - z; } device.queue.writeBuffer(k.start, 0, k.s); }
      this.home.set(x, z);
    }
    this.#drag(o.dt, o.height);
    this.#send(this.grain); this.#send(this.clump);
    if (this.pushes.some(p => p.dust > 0)) this.quiet = 0; else this.quiet += o.dt;
    if (!this.busy) { this.started = false; this.pushes.length = 0; if (!this.flies && this.clock > 600) { this.clock = 0; for (const k of [this.grain, this.clump]) k.log.length = 0; } return; }
    this.age += o.dt;
    this.#center(o);
    const all = this.pushes.sort((a, b) => (b.dust || 9) - (a.dust || 9)).slice(0, W.MOST);
    this.used = all.length;
    all.forEach((p, i) => { const k = (W.HEAD + i * 3) * 4, { home } = this; f.set([p.a.x - home.x, p.a.y - ZERO, p.a.z - home.y, p.radius, p.b.x - home.x, p.b.y - ZERO, p.b.z - home.y, p.out, p.way.x, p.way.y, p.way.z, p.dust], k); });
    this.pushes.length = 0;
    this.#numbers(o);
    this.#still(o.dt);
    device.queue.writeBuffer(A, 0, f);
    this.started = true;
    e.clearBuffer(live.list, 0, 4);
    const pass = e.beginComputePass({ label: 'powder' }), go = (name, things) => P[name].blocks(pass, [A, ...things], live), turn = pair => pair.reverse();
    P.awake.run(pass, [A, live.dusty, live.ages, live.list], ...W.BLOCKS.map(v => Math.ceil(v / 4)));
    P.asked.run(pass, [live.list, live.groups, live.dusty], 1);
    go('solids', [maps.nearH, maps.wideH, round, T.solid]);
    go('carryWind', [T.wind[0], smooth, T.wind[1]]); turn(T.wind);
    go('swirl', [T.wind[0], T.spin]);
    go('press', [T.wind[0], T.dust[0], T.spin, T.solid, smooth, T.wind[1]]); turn(T.wind);
    go('pile', [T.wind[0], T.solid, T.piled]);
    for (let i = 0; i < 8; i++) { go('relax', [T.pressure[0], T.piled, T.pressure[1]]); turn(T.pressure); }
    go('settle', [T.pressure[0], T.solid, T.wind[0], T.wind[1]]); turn(T.wind);
    go('forward', [T.dust[0], T.wind[0], smooth, T.ahead]);
    go('backward', [T.ahead, T.wind[0], smooth, T.back1]);
    go('feed', [T.dust[0], T.ahead, T.back1, T.wind[0], T.solid, smooth, T.dust[1], live.dusty]); turn(T.dust);
    go('stretch', [T.stretch[0][0], T.stretch[0][1], T.wind[0], smooth, T.stretch[1][0], T.stretch[1][1]]); turn(T.stretch);
    P.lighting.run(pass, [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL, T.dust[0], smooth, T.lit], Math.ceil(N[0] / 8), Math.ceil(N[1] / 8), Math.ceil(N[2] / 8));
    P.cast.run(pass, [A, maps.nearH, maps.wideH, round, T.lit, smooth, T.cast], N[0] / 8, N[2] / 8);
    pass.end();
  }
  /** What needs the eye, before anything is drawn. */
  seen(pass, o, view) {
    const { P, T, A, f, smooth, round, maps, device, home, grain, clump } = this, { w, h, depth } = view, put = (i, ...v) => f.set(v, i * 4);
    if (this.size !== w + 'x' + h) {
      this.size = w + 'x' + h;
      for (const t of this.own ?? []) t.destroy();
      const half = [Math.max(4, Math.round(w * this.share)), Math.max(4, Math.round(h * this.share))], t = format => device.createTexture({ size: half, format, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
      this.own = [this.cloud = t('rgba16float'), this.surface = t(chip.smooth ? 'r32float' : 'rgba16float')];
      for (const p of Object.values(P)) p.kept.clear();
    }
    this.#numbers(o);
    put(11, view.eye.x - home.x, view.eye.y - ZERO, view.eye.z - home.y, 0); put(12, ...view.right, view.tanX); put(13, ...view.up, view.tanY); put(14, ...view.back, o.scale); put(15, this.cloud.width, this.cloud.height, w, h); put(16, view.P10, view.P14, 30, o.sunny); put(17, (grain.next - grain.live + grain.most) % grain.most, grain.live, o.glows, 0); put(18, o.him.x - home.x, o.him.y - ZERO, o.him.z - home.y, o.shows);
    device.queue.writeBuffer(A, 0, f, 0, W.HEAD * 4);
    if (this.deep !== depth) { this.deep = depth; this.deepView = depth.createView({ aspect: 'depth-only' }); }
    const deep = this.deepView;
    if (this.busy) P.march.run(pass, [A, T.dust[0], T.lit, T.stretch[0][0], T.stretch[0][1], T.balls, smooth, round, deep, this.cloud, this.surface], Math.ceil(this.cloud.width / 8), Math.ceil(this.cloud.height / 8));
    if (grain.live) P.flyGrains.run(pass, [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL, grain.start, grain.thrown, grain.seen, deep], Math.ceil(grain.live / 64));
    if (clump.live) P.flyClumps.run(pass, [A, maps.nearH, maps.wideH, round, maps.nearL, maps.wideL, clump.start, clump.thrown, clump.seen], Math.ceil(clump.most / 64));
  }
  paint(r) {
    const { P, A, round, smooth, maps, grain, clump, deepView: deep } = this;
    if (clump.live) P.drawClumps.draw(r, [A, clump.seen, this.shape, deep, maps.crystals, round, maps.skies], this.corners, clump.most);
    if (this.busy) P.lay.draw(r, [A, this.cloud, this.surface, deep, smooth], 3);
    if (grain.live) P.drawGrains.draw(r, [A, grain.seen], 4, grain.live);
  }
  get bytes() { return N[0] * N[1] * N[2] * (8 * 7 + 4 * 8 + 4 + 1) + 96 ** 3 * 4 + (GRAINS + CLUMPS) * 80 + W.ALL * 8; }
}
