import { maps } from '../graphics.js';
import * as W from './ride.wgsl.js';
const { NX, NY, MAP, TEXEL, SPAN, TILE, AIR } = W,
  SLOTS = 25, // steps in one picture, and one place for moving the ring
  MIPS = 4,
  STEP = 64, // texels in a patch
  SIDE = MAP / STEP,
  U = GPUBufferUsage,
  TU = GPUTextureUsage,
  hash = (x, y) => { let v = Math.imul(x, 73856093) ^ Math.imul(y, 19349663); v = Math.imul(v ^ (v >>> 15), 2246822519); v = Math.imul(v ^ (v >>> 13), 3266489917); return ((v ^ (v >>> 16)) >>> 8) / 16777216; },
  ln = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, q = t => t * t * t * (t * (t * 6 - 15) + 10), u = q(f), v = q(g), a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v - 0.5; },
  sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The same untouched mountain as in the shaders. */
export const ground = (x, z) => { const a = x * 0.8 - z * 0.6, b = x * 0.6 + z * 0.8, calm = sm(-0.25, 0.25, ln(x * 0.09 + 11, z * 0.09 + 11)); return 2.6 * ln(x * 0.035 + 7, z * 0.035 + 7) + 0.55 * ln(a * 0.13, b * 0.13) + 0.16 * ln(x * 0.31 + 3, z * 0.31 + 3) + calm * (0.1 * ln(a * 0.55 + 40, b * 0.9 + 40) + 0.045 * ln(a * 1.6 + 9, b * 1.6 + 9)) + 0.012 * ln(x * 3.7, z * 3.7); };
/** Snow for a board at any speed: a height map that turns into grains where the board works and back where they come to rest. */
export class RideSnow {
  hz = 720;
  cell = 0.05; // metres; the box around the board is 128 cells wide
  per = 5;
  soft = 0.34; // metres of soft snow over the firm layer
  stuff = [130, 70, 0.8, 2.2];
  more = [0.75, 0.4, 1, 0.2];
  firm = [0, 0.9, 0.3, 0.02];
  grip = 0.12;
  calm = 0.05;
  dust = 75;
  over = 1.2; // metres: the middle of the dust above the board
  home = [0, 0];
  time = 0;
  frame = 0;
  woken = new Map();
  constructor(device, format, { most = maps ? 262144 : 65536, base = null } = {}) {
    Object.assign(this, { device, most, own: !base }); // base: heights of somebody else's mountain (the game's), one number a texel; without it the snow makes its own
    const buf = (size, usage = U.STORAGE | U.COPY_DST) => device.createBuffer({ size, usage }),
      tex = (size, format, more = {}) => device.createTexture({ size, format, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING, ...more }),
      cells = NX * NY * NX,
      air = AIR[0] * AIR[1] * AIR[2];
    this.blocks = cells / 64;
    this.P = buf(most * 128, U.STORAGE | U.COPY_DST | U.COPY_SRC);
    this.G = buf(cells * 16);
    this.V = buf(cells * 16);
    this.S = buf(SLOTS * 256, U.UNIFORM | U.COPY_DST);
    this.R = buf(SLOTS * 256, U.UNIFORM | U.COPY_DST);
    this.Sun = buf(16, U.UNIFORM | U.COPY_DST);
    this.Bd = buf(64, U.UNIFORM | U.COPY_DST); // the board of this picture, for what is seen
    for (const k of ['L', 'Y', 'X', 'Z']) this[k] = buf(most * (k === 'Z' ? 8 : 4) + 16, U.STORAGE | U.COPY_DST | U.COPY_SRC | U.INDIRECT);
    this.Rag = buf(W.MOST_RAGS * 4 + 16, U.STORAGE | U.COPY_DST | U.INDIRECT);
    this.B = buf(this.blocks * 4 + 16, U.STORAGE | U.COPY_DST | U.INDIRECT);
    this.M = buf(this.blocks * 4);
    this.T = buf(8 * 4096);
    this.K = buf(4);
    this.Eye = buf(16, U.UNIFORM | U.COPY_DST);
    this.U = buf(SIDE * SIDE * 8);
    this.New = buf(SIDE * SIDE * 4);
    for (const k of ['E', 'F']) this[k] = buf(SIDE * SIDE * 4 + 64, U.STORAGE | U.COPY_DST | U.INDIRECT | U.COPY_SRC);
    this.H = buf(MAP * MAP * 16, U.STORAGE | U.COPY_DST | U.COPY_SRC);
    this.Base = base ?? buf(MAP * MAP * 4);
    this.A = buf(air * 16);
    this.D = tex([MAP, MAP], 'rgba32float');
    if (base) { this.Half = tex([MAP, MAP], 'rgba32float'); this.Soft = tex([MAP, MAP], 'r32float'); } // softened heights, see softX
    this.Q = tex([MAP, MAP], 'rgba16float', { mipLevelCount: MIPS });
    this.Lit = tex([MAP, MAP], 'rgba8unorm', { mipLevelCount: MIPS });
    this.Cast = tex([AIR[0] / 2, AIR[2] / 2], 'rgba16float', { usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_SRC });
    this.some = tex(AIR.map(v => v / 8), 'rgba16float', { dimension: '3d' });
    this.dots = tex([64, 64, 64], 'r8unorm', { dimension: '3d', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    { let v = 7; const a = new Uint8Array(64 ** 3).map(() => ((v = Math.imul(v ^ (v >>> 15), 2246822519) + 0x9e3779b9), (v ^ (v >>> 13)) >>> 24)); device.queue.writeTexture({ texture: this.dots }, a, { bytesPerRow: 64, rowsPerImage: 64 }, [64, 64, 64]); }
    this.air = [0, 1].map(() => tex(AIR, 'rgba16float', { dimension: '3d' }));
    this.dim = tex(AIR.map(v => v / 2), 'rgba16float', { dimension: '3d' });
    this.wrap = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 8 });
    this.edge = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const D = this.D.createView(),
      mip = Array.from({ length: MIPS }, (_, baseMipLevel) => this.Q.createView({ baseMipLevel, mipLevelCount: 1 })),
      one = t => Array.from({ length: MIPS }, (_, baseMipLevel) => t.createView({ baseMipLevel, mipLevelCount: 1 })),
      glow = one(this.Lit),
      some = this.some.createView(),
      airs = this.air.map(t => t.createView()),
      dim = this.dim.createView(),
      job = (code, first, bytes, ...b) => {
        const p = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
        return { p, g: Array.from({ length: first === this.Sun ? 1 : SLOTS }, (_, s) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ buffer: first, offset: s * 256, size: bytes }, ...b.map(x => (x instanceof GPUBuffer ? { buffer: x } : x))].map((resource, binding) => ({ binding, resource })).slice(bytes ? 0 : 1) })) };
      },
      sim = (code, ...b) => job(code, this.S, 256, ...b),
      flat = (code, ...b) => job(code, this.R, 32, ...b),
      calm = (code, ...b) => job(code, this.Sun, 0, ...b), // needs nothing but its maps
      lamp = (code, ...b) => job(code, this.Sun, 16, ...b);
    this.jobs = {
      fresh: flat(W.fresh, this.H, this.Base), gather: lamp(W.gather, this.U, this.New, this.E, this.F), forget: calm(W.forget, this.U), shape: calm(W.shape, this.E, this.H, D, this.Base, this.Bd), ...(base ? { softX: calm(W.softX, this.F, D, this.Half.createView()), softZ: calm(W.softZ, this.F, D, this.Half.createView(), mip[0], this.Soft.createView(), this.Bd) } : { lean: calm(W.lean('x'), this.F, D, mip[0]) }), lit: lamp(W.lit, this.F, base ? this.Soft.createView() : D, glow[0], this.Bd), ...Object.fromEntries([1, 2, 3].map(i => ['halve' + i, calm(W.halve(8 >> i), this.F, mip[i - 1], mip[i], glow[i - 1], glow[i])])),
      dig: sim(W.dig, this.P, this.H, this.T, this.K, D), move: sim(W.move, this.P), sort: sim(W.sort, this.P, this.L, this.Y, this.M, this.X), blocks: sim(W.blocks, this.M, this.B),
      toGrid: sim(W.toGrid, this.P, this.G, this.L), onGrid: sim(W.onGrid, this.G, this.V, this.B, this.H, this.Base), toGrains: sim(W.toGrains, this.P, this.V, this.L, this.H, this.Base),
      fly: sim(W.fly, this.P, this.Y, D), settle: sim(W.settle, this.P, this.H, D, this.X, this.U), shed: sim(W.shed, this.P, this.A, this.X), loose: calm(W.loose, this.P, this.Z, this.X, { buffer: this.Eye }, this.Y, this.Rag),
      blow0: sim(W.blow, this.A, airs[0], airs[1], this.wrap, D, some), blow1: sim(W.blow, this.A, airs[1], airs[0], this.wrap, D, some), dim0: sim(W.dim, airs[1], dim, this.wrap, this.Sun), dim1: sim(W.dim, airs[0], dim, this.wrap, this.Sun), some: calm(W.some, dim, some, this.wrap), cast: sim(W.cast, dim, this.Cast.createView(), this.wrap, D),
    };
    this.pictures(format, D, this.Q.createView(), airs, dim, [this.Lit.createView(), some, this.dots.createView()]);
  }
  pictures(format, D, Q, airs, dim, more) {
    const d = this.device,
      see = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      tex = (binding, viewDimension = '2d', sampleType = 'float') => ({ binding, visibility: see, texture: { viewDimension, sampleType } }),
      main = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: see, buffer: {} }, tex(1, '2d', 'unfilterable-float'), tex(2), { binding: 3, visibility: see, sampler: {} }, tex(4, '3d'), tex(5, '3d'), tex(6), tex(7, '3d'), tex(8, '3d')] }),
      bits = d.createBindGroupLayout({ entries: [0, 1].map(binding => ({ binding, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } })) }),
      one = d.createBindGroupLayout({ entries: [tex(0, '2d', 'unfilterable-float')] }),
      two = d.createBindGroupLayout({ entries: [tex(0, '2d', 'unfilterable-float'), tex(1), { binding: 2, visibility: see, sampler: {} }] }),
      depth = on => ({ format: 'depth32float', depthWriteEnabled: on, depthCompare: on ? 'greater' : 'greater-equal' }),
      over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      make = (code, layouts, target, more = {}, buffers) => { const module = d.createShaderModule({ code }); return d.createRenderPipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: layouts }), vertex: { module, buffers }, fragment: { module, targets: [target] }, ...more }); };
    Object.assign(this, { one, two, mainL: main, bitsL: bits, C: d.createBuffer({ size: 240, usage: U.UNIFORM | U.COPY_DST }) });
    const hdr = { format: 'rgba16float' };
    this.pipes = { heaven: make(W.heaven, [main], hdr, { depthStencil: depth(false) }), rim: make(W.rim, [main], hdr, { depthStencil: depth(true) }), board: make(W.board, [main], hdr, { depthStencil: depth(true) }, [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }]),
      crumbs: make(W.crumbs(), [main, bits], { ...hdr, blend: over }, { depthStencil: depth(false), primitive: { topology: 'triangle-strip' } }), cloud: make(W.cloud(W.own), [main, one], hdr), last: make(W.last, [main, two], { format }) };
    this.gMain = airs.map((_, i) => d.createBindGroup({ layout: main, entries: [{ buffer: this.C }, D, Q, this.wrap, airs[i], dim, ...more].map((resource, binding) => ({ binding, resource })) }));
    [this.gBits, this.gRags] = [this.Z, this.Rag].map(list => d.createBindGroup({ layout: bits, entries: [this.P, list].map((buffer, binding) => ({ binding, resource: { buffer } })) }));
    const full = [], ring = [];
    for (let z = 0; z < 256; z++) for (let x = 0; x < 256; x++) { const a = x + 257 * z, q = [a, a + 1, a + 257, a + 1, a + 258, a + 257]; full.push(...q); if (Math.max(Math.abs(x + 0.5 - 128), Math.abs(z + 0.5 - 128)) > 61) ring.push(...q); }
    const put = (a, usage) => { const b = d.createBuffer({ size: a.byteLength, usage: usage | U.COPY_DST }); d.queue.writeBuffer(b, 0, a); return b; };
    this.mesh = [full, ring].map(a => ({ n: a.length, b: put(new Uint32Array(a), U.INDEX) }));
    this.plank = this.wood(put);
  }
  /** The board: narrow in the middle, round and lifted at both ends. */
  wood(put) {
    const L = this.long / 2, n = 72, out = [], wide = u => { const e = Math.max(0, Math.abs(u) - (L - 0.15)) / 0.15; return (0.124 + 0.024 * (u / L) ** 2) * Math.sqrt(Math.max(0, 1 - e ** 2.4)); }, rise = u => this.rise * (Math.max(0, Math.abs(u) - L * 0.72) / (L * 0.28)) ** 2, T = 0.009;
    const at = (u, v, top) => [u, v * wide(u), rise(u) + (top ? T : 0)], quad = (a, b, c, d2, k) => { for (const p of [a, b, c, b, d2, c]) out.push(...p, ...k); };
    for (let i = 0; i < n; i++) { const u = [-L + (2 * L * i) / n, -L + (2 * L * (i + 1)) / n], lean = (rise(u[1]) - rise(u[0])) / (u[1] - u[0]), l = Math.hypot(1, lean); for (const top of [0, 1]) quad(at(u[0], -1, top), at(u[1], -1, top), at(u[0], 1, top), at(u[1], 1, top), (top ? [-lean, 0, 1] : [lean, 0, -1]).map(v => v / l)); for (const v of [-1, 1]) quad(at(u[0], v, 0), at(u[1], v, 0), at(u[0], v, 1), at(u[1], v, 1), [0, v, 0]); }
    return { n: out.length / 6, b: put(new Float32Array(out), U.VERTEX) };
  }
  long = 1.56;
  rise = 0.07;
  homeY = 0;
  rise0 = 0; // height that counts as 0
  ahead = 9; // metres the maps reach further one way (the box looks down its slope)
  sunC = [3.3, 3.036, 2.64];
  skyC = [0.5, 0.62, 0.86];
  /** Put the ring of maps around a place, with untouched snow. */
  start(x, z, y = 0) { this.homeY = this.own ? 0 : Math.round((y - this.rise0) / SPAN) * SPAN; this.home = [Math.round(x / SPAN) * SPAN, Math.round(z / SPAN) * SPAN]; this.lo = null; this.woken.clear(); const e = this.device.createCommandEncoder(); e.clearBuffer(this.P); this.device.queue.submit([e.finish()]); this.clean = true; }
  /** One picture. pose(i) gives the board at step i: {at, T, S, N, V, turn} in world metres. */
  run(e, steps, pose, sun, mark) {
    steps = Math.min(steps, SLOTS - 1);
    const q = this.device.queue, dt = steps / this.hz, poses = Array.from({ length: Math.max(steps, 1) }, (_, i) => pose(i)), now = poses[0], [hx, hz] = this.home, shift = [Math.round((now.at[0] - hx) / SPAN) * SPAN, Math.round((now.at[2] - hz) / SPAN) * SPAN], up = this.own ? 0 : Math.abs(now.at[1] - this.rise0 - this.homeY) > SPAN * 0.7 ? Math.round((now.at[1] - this.rise0 - this.homeY) / SPAN) * SPAN : 0, moved = shift[0] || shift[1] || up;
    this.home = [hx + shift[0], hz + shift[1]]; this.homeY += up; this.time += dt; this.frame++;
    const [ox, oz] = this.home, oy = this.rise0 + this.homeY, v = Math.hypot(...now.V), back = Math.min(v * 0.12, 3.6) / Math.max(v, 1e-3), box = MAP / 2, mid = [now.at[0], now.at[2] + this.ahead].map(a => Math.round(a / TEXEL / STEP) * STEP), lo = mid.map(a => a - box), old = this.lo;
    this.mid = [mid[0] * TEXEL - ox, mid[1] * TEXEL - oz]; this.lo = lo;
    const sky = (this.sky = [now.at[0] - now.V[0] * back - ox, now.at[1] - now.V[1] * back + this.over - oy, now.at[2] - now.V[2] * back - oz]);
    // new ground ahead
    const strips = [];
    if (!old || lo.some((a, i) => Math.abs(a - old[i]) >= MAP)) strips.push([...lo, MAP, MAP]);
    else { const [dx, dz] = lo.map((a, i) => a - old[i]); if (dx) strips.push([dx > 0 ? old[0] + MAP : lo[0], lo[1], Math.abs(dx), MAP]); if (dz) strips.push([lo[0], dz > 0 ? old[1] + MAP : lo[1], MAP, Math.abs(dz)]); }
    const local = r => [r[0] - Math.round(ox / TEXEL), r[1] - Math.round(oz / TEXEL), r[2], r[3]], fresh = new Uint32Array(SIDE * SIDE), whole = strips.some(r => r[2] === MAP && r[3] === MAP);
    strips.forEach((r, i) => { const a = new ArrayBuffer(32), l = local(r), wrap = v => ((v % SIDE) + SIDE) % SIDE; new Int32Array(a, 0, 4).set(l); new Float32Array(a, 16).set([ox, 0, oz, this.own ? 1 : 0]); q.writeBuffer(this.R, i * 256, a); for (let z = 0; z < l[3] / STEP; z++) for (let x = 0; x < l[2] / STEP; x++) fresh[wrap(l[0] / STEP + x) + SIDE * wrap(l[1] / STEP + z)] = 1; });
    this.ground?.(strips, whole); // the game writes its own mountain into Base
    if (this.old > 0) for (let i = 0; i < 24 && this.old > 0; i++) fresh[--this.old] = 1; // the sun has moved: a few patches a picture get their light anew
    const twice = this.once; this.once = fresh.slice(); if (twice) for (let i = 0; i < fresh.length; i++) fresh[i] |= twice[i]; // each patch gets its light every other picture, so what is new stays new for two
    q.writeBuffer(this.New, 0, fresh);
    // which tiles wake up
    const tiles = this.wake(poses, dt).slice(0, 4096);
    if (tiles.length) q.writeBuffer(this.T, 0, new Int32Array(tiles.flatMap(([x, z]) => [x - Math.round(ox / TILE), z - Math.round(oz / TILE)])));
    poses.forEach((p, i) => q.writeBuffer(this.S, i * 256, this.uniform(p, now, dt, steps, tiles.length, sky)));
    if (moved) { const a = this.uniform(now, now, dt, steps, 0, [shift[0], up, shift[1]]); q.writeBuffer(this.S, (SLOTS - 1) * 256, a); }
    { const b = poses.at(-1), k = this.cover === false || b.off ? 0 : 1; q.writeBuffer(this.Bd, 0, new Float32Array([b.at[0] - ox, b.at[1] - this.rise0, b.at[2] - oz, k, ...b.T, this.long / 2, ...b.S, 0.13, ...b.N, this.rise])); }
    q.writeBuffer(this.Sun, 0, new Float32Array([...sun, whole ? 2 : this.frame & 1]));
    for (const k of steps ? ['L', 'Y', 'X', 'B'] : []) q.writeBuffer(this[k], 0, new Uint32Array([0, 1, 1, 0])); for (const k of ['Z', 'Rag']) q.writeBuffer(this[k], 0, new Uint32Array([4, 0, 0, 0]));
    const heads = new Uint32Array([0, 64, 1, 0, 0, 16, 1, 0, 0, 4, 1, 0, 0, 1, 1, 0]); e.clearBuffer(this.E); e.clearBuffer(this.F); for (const k of ['E', 'F']) q.writeBuffer(this.Heads ??= this.device.createBuffer({ size: 64, usage: U.COPY_SRC | U.COPY_DST }), 0, heads), e.copyBufferToBuffer(this.Heads, 0, this[k], 0, 64);
    const slots = Math.ceil(this.most / 64), last = poses.length - 1, probe = this.probe; let pass = e.beginComputePass(probe ? probe('start') : mark ? { timestampWrites: mark } : {}); const part = name => { if (probe) { pass.end(); pass = e.beginComputePass(probe(name)); } }, go = (name, s, ...n) => { const j = this.jobs[name]; pass.setPipeline(j.p); pass.setBindGroup(0, j.g[s]); n[0] instanceof GPUBuffer ? pass.dispatchWorkgroupsIndirect(n[0], n[1] ?? 0) : pass.dispatchWorkgroups(...n); };
    const paint = () => { if (!whole) go('gather', 0, SIDE * SIDE / 64); go('shape', 0, this.E); if (this.Soft) { go('softX', 0, this.F); go('softZ', 0, this.F); } else go('lean', 0, this.F); part('lit'); go('lit', 0, this.F); part('halve'); for (let k = 1; k < MIPS; k++) go('halve' + k, 0, this.F, 16 * k); };
    part('newground'); if (moved) go('move', SLOTS - 1, slots);
    strips.forEach((r, i) => go('fresh', i, r[2] / 8, r[3] / 8)); if (whole) { go('gather', 0, SIDE * SIDE / 64); go('shape', 0, this.E); }
    if (steps) {
      part('dig'); if (tiles.length) go('dig', 0, tiles.length);
      part('sort'); go('sort', 0, slots); go('blocks', 0, this.blocks / 64);
      part('grains'); for (let s = 0; s < steps; s++) { go('toGrid', s, this.L); go('onGrid', s, this.B); go('toGrains', s, this.L); }
      part('fly'); go('fly', last, this.Y); part('settle'); go('settle', last, this.X);
      part('shed'); go('shed', last, this.X); part('blow'); const i = (this.turn = 1 - (this.turn ?? 1)); go('blow' + i, last, AIR[0] / 4, AIR[1] / 4, AIR[2] / 4); part('dim'); go('dim' + i, last, AIR[0] / 8, AIR[1] / 8, AIR[2] / 8); go('some', 0, AIR[0] / 32, AIR[1] / 32, AIR[2] / 32); if (!this.own) go('cast', last, AIR[0] / 16, AIR[2] / 16);
    }
    part('paint'); if (steps || strips.length || this.old > 0) { paint(); if (steps) go('forget', 0, SIDE * SIDE / 64); }
    part('loose'); go('loose', 0, this.X);
    pass.end();
  }
  wake(poses, dt) {
    const out = [], a = poses[0], b = poses.at(-1), L = this.long / 2, R = 0.13 + this.margin + 0.12, seen = this.woken, lead = Math.hypot(a.V[0], a.V[2]) * (dt + 0.012) + 0.08, n = Math.ceil(lead / 0.1) + 1, dir = [a.V[0], a.V[2]].map(x => x / Math.max(Math.hypot(a.V[0], a.V[2]), 1e-3));
    if (a.off) return out;
    for (let k = 0; k <= n; k++) { const p = k > n / 2 ? b : a, c = [a.at[0] + (dir[0] * lead * k) / n, a.at[2] + (dir[1] * lead * k) / n], r = L + R;
      for (let x = Math.floor((c[0] - r) / TILE); x <= (c[0] + r) / TILE; x++) for (let z = Math.floor((c[1] - r) / TILE); z <= (c[1] + r) / TILE; z++) { const ex = (x + 0.5) * TILE - c[0], ez = (z + 0.5) * TILE - c[1], u = Math.max(-L, Math.min(L, ex * p.T[0] + ez * p.T[2])); if (Math.hypot(ex - u * p.T[0], ez - u * p.T[2]) > R) continue; const key = x * 1048576 + z, t = seen.get(key); if (t !== undefined) continue; seen.set(key, this.time); out.push([x, z]); } }
    if (this.frame % 30 === 0) for (const [k, t] of seen) if (this.time - t > 1.5) seen.delete(k);
    return out;
  }
  margin = 0.17;
  press = 0; // how hard the base packs the snow it runs over (0: not at all, as in the box)
  deep = 0.24; // metres of snow that wake up under the board
  burst = 1.5;
  kick = 0; // how hard a landing throws the snow out, metres per second
  fling = 0; // how much of a sideways slide goes into the snow it throws ahead
  top = 40; // metres per second; no push throws snow faster than this
  uniform(p, now, dt, steps, tiles, sky) {
    const a = new ArrayBuffer(256), f = new Float32Array(a), u = new Uint32Array(a), s = 1 / this.hz, [ox, oz] = this.home, oy = this.rise0 + this.homeY, put = (i, ...v) => f.set(v, i * 4), at = q => [q[0] - ox, q[1] - oy, q[2] - oz];
    u.set([this.most, this.frame, tiles]); f[3] = this.deep;
    put(1, this.cell, s, this.grip, this.calm); put(2, ...this.down, this.per); put(3, ...this.stuff); put(4, ...this.more); put(5, ...this.firm);
    put(6, ...at(p.at), p.off ? 0 : 2 + Math.max(-0.9, Math.min(0.9, p.lean ?? 0))); put(7, ...p.T, this.long / 2); put(8, ...p.S, 0.13); put(9, ...p.N, this.rise); put(10, ...p.V, p.turn);
    const back = Math.min(Math.hypot(...now.V) * 0.03, this.cell * 26) / Math.max(Math.hypot(...now.V), 1e-3); put(11, ...at(now.at.map((v, i) => v - now.V[i] * back)), this.time % 1000); put(12, dt, this.press, this.soft, this.dust); put(13, ox, this.homeY, oz, this.top); put(14, ...sky, this.margin); put(15, this.kick, 1, this.fling, this.burst);
    return a;
  }
  /** The picture. view: {eye, right, up, back, w, h, tanY} in world metres. */
  draw(e, view, sun, target, board, mark) {
    const d = this.device, { w, h } = view, [ox, oz] = this.home, key = w + 'x' + h;
    if (this.key !== key) { this.key = key; for (const t of this.targets ?? []) t.destroy(); const T = (size, format) => d.createTexture({ size, format, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING }); this.targets = [T([w, h], 'rgba16float'), T([w, h], 'depth32float'), T([Math.ceil(w / 2), Math.ceil(h / 2)], 'rgba16float')]; this.views = this.targets.map(t => t.createView()); this.g1 = d.createBindGroup({ layout: this.one, entries: [{ binding: 0, resource: this.views[0] }] }); this.g2 = d.createBindGroup({ layout: this.two, entries: [this.views[0], this.views[2], this.edge].map((resource, binding) => ({ binding, resource })) }); }
    this.see(view, sun, board);
    const main = this.gMain[1 - (this.turn ?? 1)], P = this.pipes, r = e.beginRenderPass({ colorAttachments: [{ view: this.views[0], loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: this.views[1], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...(this.probe ? this.probe('ground') : mark ? { timestampWrites: { querySet: mark.querySet, beginningOfPassWriteIndex: mark.beginningOfPassWriteIndex } } : {}) });
    r.setBindGroup(0, main); r.setPipeline(P.board); r.setVertexBuffer(0, this.plank.b); r.draw(this.plank.n); r.setPipeline(P.rim);
    this.mesh.forEach((m, i) => { r.setIndexBuffer(m.b, 'uint32'); i ? r.drawIndexed(m.n, 8, 0, 0, 1) : r.drawIndexed(m.n); });
    r.setPipeline(P.heaven); r.draw(3); r.setPipeline(P.crumbs); r.setBindGroup(1, this.gBits); r.drawIndirect(this.Z, 0); r.end();
    const c = e.beginRenderPass({ colorAttachments: [{ view: this.views[2], loadOp: 'clear', storeOp: 'store' }], ...(this.probe ? this.probe('cloud') : {}) }); c.setBindGroup(0, main); c.setBindGroup(1, this.g1); c.setPipeline(P.cloud); c.draw(3); c.end();
    const l = e.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store' }], ...(this.probe ? this.probe('last') : mark ? { timestampWrites: { querySet: mark.querySet, endOfPassWriteIndex: mark.endOfPassWriteIndex } } : {}) }); l.setBindGroup(0, main); l.setBindGroup(1, this.g2); l.setPipeline(P.last); l.draw(3); l.end();
  }
  /** What the pictures need to know: the camera, the light, the board. pack: how the game packs depth. */
  see(view, sun, board, pack = [0, 0]) {
    const { w, h } = view, [ox, oz] = this.home, oy = this.rise0 + this.homeY, at = q => [q[0] - ox, q[1] - oy, q[2] - oz], f = new Float32Array(60), put = (i, ...v) => f.set(v, i * 4);
    put(0, ...view.right, (view.tanY * w) / h); put(1, ...view.up, view.tanY); put(2, ...view.back, h / 2); put(3, ...sun, this.inside ?? 0); put(4, ...at(view.eye), this.thick); put(5, w, h, ...this.mid); put(6, ...this.sky, (this.frame % 64) * 1.7); put(7, ox, 0, oz, this.shutter); put(8, ...this.zen, this.dark ?? 0); put(9, ...at(board.at), this.clear ?? 0); put(10, ...board.T, this.long / 2); put(11, ...board.S, 0.13); put(12, ...board.N, this.rise); put(13, ...this.sunC, pack[0]); put(14, ...this.skyC, pack[1]);
    this.device.queue.writeBuffer(this.C, 0, f); this.device.queue.writeBuffer(this.Eye, 0, new Float32Array([...at(view.eye), 0]));
  }
  /** The programs for what flies. Made at load by the game: made for the first picture with him in it, they stop it. */
  flying() {
    const d = this.device, P = this.pipes, look = GPUShaderStage.FRAGMENT;
    const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }, depths = (this.deepL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: look, texture: { sampleType: 'depth' } }] })), laid = (this.laidL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: look, texture: {} }, { binding: 1, visibility: look, sampler: {} }] })),
      make = (code, layouts, blend, more = {}) => { const module = d.createShaderModule({ code }); return d.createRenderPipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: layouts }), vertex: { module }, fragment: { module, targets: [{ format: 'rgba16float', blend }] }, ...more }); };
    P.over = make(W.over, [this.mainL, laid], over); P.fog = make(W.cloud(W.theirs()), [this.mainL, depths], over); [P.bits, P.rags] = [W.crumbs, W.rags].map(w => make(w(W.theirs(2)), [this.mainL, this.bitsL, depths], over, { primitive: { topology: 'triangle-strip' } }));
  }
  /** Only what flies, for the game: crumbs and cloud on a clear ground, in front of whatever its depth picture holds. Returns the picture. */
  air2(e, view, sun, board, depth, pack, mark) {
    const d = this.device, { w, h } = view, key = 'air' + w + 'x' + h, P = this.pipes;
    if (!P.over) this.flying();
    if (this.key !== key) { this.key = key; for (const t of this.targets ?? []) t.destroy(); this.targets = [[w, h], [Math.ceil(w / 2), Math.ceil(h / 2)]].map(size => d.createTexture({ size, format: 'rgba16float', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING })); this.views = this.targets.map(t => t.createView()); this.gOver = d.createBindGroup({ layout: this.laidL, entries: [this.views[1], this.edge].map((resource, binding) => ({ binding, resource })) }); }
    if (this.depth !== depth) { this.depth = depth; this.gDeep = d.createBindGroup({ layout: this.deepL, entries: [{ binding: 0, resource: depth.createView({ aspect: 'depth-only' }) }] }); }
    this.see(view, sun, board, pack);
    const main = this.gMain[1 - (this.turn ?? 1)], pass = (view, stamps) => { const p = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }], ...(stamps ? { timestampWrites: stamps } : {}) }); p.setBindGroup(0, main); return p; };
    const c = pass(this.views[1], mark?.(0)); c.setPipeline(P.rags); c.setBindGroup(1, this.gRags); c.setBindGroup(2, this.gDeep); c.drawIndirect(this.Rag, 0); c.setBindGroup(1, this.gDeep); c.setPipeline(P.fog); c.draw(3); c.end();
    const r = pass(this.views[0], mark?.(1)); r.setPipeline(P.bits); r.setBindGroup(1, this.gBits); r.setBindGroup(2, this.gDeep); r.drawIndirect(this.Z, 0); r.setPipeline(P.over); r.setBindGroup(1, this.gOver); r.draw(3); r.end();
    return this.targets[0];
  }
  thick = 1;
  shutter = 1 / 600;
  down = [0, -9.81, 0];
  zen = [0, 1, 0];
}
