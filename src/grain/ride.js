import * as W from './ride.wgsl.js';
const { NX, NY, MAP, TEXEL, SPAN, TILE, AIR } = W,
  SLOTS = 16,
  MIPS = 4,
  STEP = 64,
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
  home = [0, 0];
  time = 0;
  frame = 0;
  woken = new Map();
  constructor(device, format, { most = 262144 } = {}) {
    Object.assign(this, { device, most, data: new ArrayBuffer(256) });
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
    for (const k of ['L', 'Y', 'Z']) this[k] = buf(most * 4 + 16, U.STORAGE | U.COPY_DST | U.COPY_SRC | U.INDIRECT);
    this.B = buf(this.blocks * 4 + 16, U.STORAGE | U.COPY_DST | U.INDIRECT);
    this.M = buf(this.blocks * 4);
    this.T = buf(8 * 4096);
    this.K = buf(4);
    this.H = buf(MAP * MAP * 16, U.STORAGE | U.COPY_DST | U.COPY_SRC);
    this.A = buf(air * 16);
    this.D = tex([MAP, MAP], 'rgba32float');
    this.Q = tex([MAP, MAP], 'rgba16float', { mipLevelCount: MIPS });
    this.air = [0, 1].map(() => tex(AIR, 'rgba16float', { dimension: '3d' }));
    this.dim = tex(AIR.map(v => v / 2), 'rgba16float', { dimension: '3d' });
    this.wrap = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 8 });
    this.edge = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const D = this.D.createView(),
      mip = Array.from({ length: MIPS }, (_, baseMipLevel) => this.Q.createView({ baseMipLevel, mipLevelCount: 1 })),
      airs = this.air.map(t => t.createView()),
      dim = this.dim.createView(),
      job = (code, first, bytes, ...b) => {
        const p = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
        return { p, g: Array.from({ length: SLOTS }, (_, s) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ buffer: first, offset: s * 256, size: bytes }, ...b.map(x => (x instanceof GPUBuffer ? { buffer: x } : x))].map((resource, binding) => ({ binding, resource })) })) };
      },
      sim = (code, ...b) => job(code, this.S, 256, ...b),
      flat = (code, ...b) => job(code, this.R, 32, ...b);
    this.jobs = {
      fresh: flat(W.fresh, this.H), shape: flat(W.shape, this.H, D), lean: flat(W.lean, D, mip[0]), ...Object.fromEntries([1, 2, 3].map(i => ['halve' + i, flat(W.halve, mip[i - 1], mip[i])])),
      dig: sim(W.dig, this.P, this.H, this.T, this.K, D), move: sim(W.move, this.P), sort: sim(W.sort, this.P, this.L, this.Y, this.M), blocks: sim(W.blocks, this.M, this.B),
      toGrid: sim(W.toGrid, this.P, this.G, this.L), onGrid: sim(W.onGrid, this.G, this.V, this.B, this.H), toGrains: sim(W.toGrains, this.P, this.V, this.L, this.H),
      fly: sim(W.fly, this.P, this.Y, D), settle: sim(W.settle, this.P, this.H, D), shed: sim(W.shed, this.P, this.A), loose: sim(W.loose, this.P, this.Z),
      blow0: sim(W.blow, this.A, airs[0], airs[1], this.wrap, D), blow1: sim(W.blow, this.A, airs[1], airs[0], this.wrap, D), dim0: sim(W.dim, airs[1], dim, this.wrap, this.Sun), dim1: sim(W.dim, airs[0], dim, this.wrap, this.Sun),
    };
    this.pictures(format, D, this.Q.createView(), airs, dim);
  }
  pictures(format, D, Q, airs, dim) {
    const d = this.device,
      see = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      tex = (binding, viewDimension = '2d', sampleType = 'float') => ({ binding, visibility: see, texture: { viewDimension, sampleType } }),
      main = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: see, buffer: {} }, tex(1, '2d', 'unfilterable-float'), tex(2), { binding: 3, visibility: see, sampler: {} }, tex(4, '3d'), tex(5, '3d')] }),
      bits = d.createBindGroupLayout({ entries: [0, 1].map(binding => ({ binding, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } })) }),
      one = d.createBindGroupLayout({ entries: [tex(0, '2d', 'unfilterable-float')] }),
      two = d.createBindGroupLayout({ entries: [tex(0, '2d', 'unfilterable-float'), tex(1), { binding: 2, visibility: see, sampler: {} }] }),
      depth = on => ({ format: 'depth32float', depthWriteEnabled: on, depthCompare: on ? 'greater' : 'greater-equal' }),
      over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      make = (code, layouts, target, more = {}, buffers) => { const module = d.createShaderModule({ code }); return d.createRenderPipeline({ layout: d.createPipelineLayout({ bindGroupLayouts: layouts }), vertex: { module, buffers }, fragment: { module, targets: [target] }, ...more }); };
    Object.assign(this, { one, two, C: d.createBuffer({ size: 208, usage: U.UNIFORM | U.COPY_DST }) });
    const hdr = { format: 'rgba16float' };
    this.pipes = { heaven: make(W.heaven, [main], hdr, { depthStencil: { ...depth(false), depthCompare: 'always' } }), rim: make(W.rim, [main], hdr, { depthStencil: depth(true) }), board: make(W.board, [main], hdr, { depthStencil: depth(true) }, [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }]),
      crumbs: make(W.crumbs, [main, bits], { ...hdr, blend: over }, { depthStencil: depth(false), primitive: { topology: 'triangle-strip' } }), cloud: make(W.cloud, [main, one], hdr), last: make(W.last, [main, two], { format }) };
    this.gMain = airs.map((_, i) => d.createBindGroup({ layout: main, entries: [{ buffer: this.C }, D, Q, this.wrap, airs[i], dim].map((resource, binding) => ({ binding, resource })) }));
    this.gBits = d.createBindGroup({ layout: bits, entries: [this.P, this.Z].map((buffer, binding) => ({ binding, resource: { buffer } })) });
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
  /** Put the ring of maps around a place, with untouched snow. */
  start(x, z) { this.home = [Math.round(x / SPAN) * SPAN, Math.round(z / SPAN) * SPAN]; this.lo = null; this.woken.clear(); this.device.queue.writeBuffer(this.P, 0, new Uint8Array(this.most * 128)); this.clean = true; }
  /** One picture. pose(i) gives the board at step i: {at, T, S, N, V, turn} in world metres. */
  run(e, steps, pose, sun, mark) {
    steps = Math.min(steps, SLOTS);
    const q = this.device.queue, dt = steps / this.hz, poses = Array.from({ length: Math.max(steps, 1) }, (_, i) => pose(i)), now = poses[0], [hx, hz] = this.home, shift = [Math.round((now.at[0] - hx) / SPAN) * SPAN, Math.round((now.at[2] - hz) / SPAN) * SPAN], moved = shift[0] || shift[1];
    this.home = [hx + shift[0], hz + shift[1]]; this.time += dt; this.frame++;
    const [ox, oz] = this.home, v = Math.hypot(...now.V), back = Math.min(v * 0.12, 3.6) / Math.max(v, 1e-3), rects = [], box = MAP / 2, mid = [now.at[0], now.at[2] + 9].map(a => Math.round(a / TEXEL / STEP) * STEP), lo = mid.map(a => a - box), old = this.lo;
    this.mid = [mid[0] * TEXEL - ox, mid[1] * TEXEL - oz]; this.lo = lo;
    const sky = (this.sky = [now.at[0] - now.V[0] * back - ox, now.at[1] + 1.2, now.at[2] - now.V[2] * back - oz]);
    // new ground ahead
    const strips = [];
    if (!old || lo.some((a, i) => Math.abs(a - old[i]) >= MAP)) strips.push([...lo, MAP, MAP]);
    else { const [dx, dz] = lo.map((a, i) => a - old[i]); if (dx) strips.push([dx > 0 ? old[0] + MAP : lo[0], lo[1], Math.abs(dx), MAP]); if (dz) strips.push([lo[0], dz > 0 ? old[1] + MAP : lo[1], MAP, Math.abs(dz)]); }
    const local = r => [r[0] - Math.round(ox / TEXEL), r[1] - Math.round(oz / TEXEL), r[2], r[3]], wide = 1024, near = [sky[0], sky[2]].map((a, i) => Math.round((a + this.home[i]) / TEXEL / STEP) * STEP - wide / 2);
    const show = strips.map(r => (r[2] === MAP && r[3] === MAP ? r : r[2] < r[3] ? [r[0] - STEP, r[1], r[2] + 2 * STEP, r[3]] : [r[0], r[1] - STEP, r[2], r[3] + 2 * STEP])); show.push([...near, wide, wide]);
    rects.push(...strips, ...show);
    rects.forEach((r, i) => { const a = new ArrayBuffer(32); new Int32Array(a, 0, 4).set(local(r)); new Float32Array(a, 16).set([ox, 0, oz, 0]); q.writeBuffer(this.R, i * 256, a); });
    // which tiles wake up
    const tiles = this.wake(poses, dt).slice(0, 4096);
    if (tiles.length) q.writeBuffer(this.T, 0, new Int32Array(tiles.flatMap(([x, z]) => [x - Math.round(ox / TILE), z - Math.round(oz / TILE)])));
    poses.forEach((p, i) => q.writeBuffer(this.S, i * 256, this.uniform(p, now, dt, steps, tiles.length, sky)));
    if (moved) { const a = this.uniform(now, now, dt, steps, 0, [shift[0], 0, shift[1]]); q.writeBuffer(this.S, 15 * 256, a); }
    q.writeBuffer(this.Sun, 0, new Float32Array([...sun, 0]));
    for (const k of ['L', 'Y', 'B']) q.writeBuffer(this[k], 0, new Uint32Array([0, 1, 1, 0])); q.writeBuffer(this.Z, 0, new Uint32Array([4, 0, 0, 0]));
    const slots = Math.ceil(this.most / 64), last = poses.length - 1, pass = e.beginComputePass(mark ? { timestampWrites: mark } : {}), go = (name, s, ...n) => { const j = this.jobs[name]; pass.setPipeline(j.p); pass.setBindGroup(0, j.g[s]); n[0] instanceof GPUBuffer ? pass.dispatchWorkgroupsIndirect(n[0], 0) : pass.dispatchWorkgroups(...n); };
    const paint = (from, to) => { for (let i = from; i < to; i++) { const [, , w, h] = rects[i]; go('shape', i, w / 8, h / 8); go('lean', i, w / 8, h / 8); for (let k = 1; k < MIPS; k++) go('halve' + k, i, Math.ceil(w / 8 / 2 ** k), Math.ceil(h / 8 / 2 ** k)); } };
    if (moved) go('move', 15, slots);
    strips.forEach((r, i) => go('fresh', i, r[2] / 8, r[3] / 8)); paint(strips.length, strips.length + strips.length);
    if (steps) {
      if (tiles.length) go('dig', 0, tiles.length);
      go('sort', 0, slots); go('blocks', 0, this.blocks / 64);
      for (let s = 0; s < steps; s++) { go('toGrid', s, this.L); go('onGrid', s, this.B); go('toGrains', s, this.L); }
      go('fly', last, this.Y); go('settle', last, slots); paint(rects.length - 1, rects.length);
      go('shed', last, slots); const i = (this.turn = 1 - (this.turn ?? 1)); go('blow' + i, last, AIR[0] / 4, AIR[1] / 4, AIR[2] / 4); go('dim' + i, last, AIR[0] / 8, AIR[1] / 8, AIR[2] / 8);
    }
    go('loose', last, slots);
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
  deep = 0.24; // metres of snow that wake up under the board
  burst = 1.5;
  top = 40; // metres per second; no push throws snow faster than this
  uniform(p, now, dt, steps, tiles, sky) {
    const a = new ArrayBuffer(256), f = new Float32Array(a), u = new Uint32Array(a), s = 1 / this.hz, [ox, oz] = this.home, put = (i, ...v) => f.set(v, i * 4), at = q => [q[0] - ox, q[1], q[2] - oz];
    u.set([this.most, this.frame, tiles, 0]);
    put(1, this.cell, s, this.grip, this.calm); put(2, ...this.down, this.per); put(3, ...this.stuff); put(4, ...this.more); put(5, ...this.firm);
    put(6, ...at(p.at), p.off ? 0 : 1); put(7, ...p.T, this.long / 2); put(8, ...p.S, 0.13); put(9, ...p.N, this.rise); put(10, ...p.V, p.turn);
    const back = Math.min(Math.hypot(...now.V) * 0.03, this.cell * 26) / Math.max(Math.hypot(...now.V), 1e-3); put(11, ...at(now.at.map((v, i) => v - now.V[i] * back)), this.time % 1000); put(12, dt, steps, this.soft, this.dust); put(13, ox, this.deep, oz, this.top); put(14, ...sky, this.margin); put(15, 0, 1, 0, this.burst);
    return a;
  }
  /** The picture. view: {eye, right, up, back, w, h, tanY} in world metres. */
  draw(e, view, sun, target, board, mark) {
    const d = this.device, { w, h } = view, [ox, oz] = this.home, key = w + 'x' + h;
    if (this.key !== key) { this.key = key; for (const t of this.targets ?? []) t.destroy(); const T = (size, format) => d.createTexture({ size, format, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING }); this.targets = [T([w, h], 'rgba16float'), T([w, h], 'depth32float'), T([Math.ceil(w / 2), Math.ceil(h / 2)], 'rgba16float')]; this.views = this.targets.map(t => t.createView()); this.g1 = d.createBindGroup({ layout: this.one, entries: [{ binding: 0, resource: this.views[0] }] }); this.g2 = d.createBindGroup({ layout: this.two, entries: [this.views[0], this.views[2], this.edge].map((resource, binding) => ({ binding, resource })) }); }
    const at = q => [q[0] - ox, q[1], q[2] - oz], f = new Float32Array(52), put = (i, ...v) => f.set(v, i * 4);
    put(0, ...view.right, (view.tanY * w) / h); put(1, ...view.up, view.tanY); put(2, ...view.back, h / 2); put(3, ...sun, 0); put(4, ...at(view.eye), this.thick); put(5, w, h, ...this.mid); put(6, ...this.sky, (this.frame % 64) * 1.7); put(7, ox, 0, oz, this.shutter); put(8, ...this.zen, 0); put(9, ...at(board.at), 1); put(10, ...board.T, this.long / 2); put(11, ...board.S, 0.13); put(12, ...board.N, this.rise);
    d.queue.writeBuffer(this.C, 0, f);
    const main = this.gMain[1 - (this.turn ?? 1)], P = this.pipes, r = e.beginRenderPass({ colorAttachments: [{ view: this.views[0], loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: this.views[1], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }, ...(mark ? { timestampWrites: { querySet: mark.querySet, beginningOfPassWriteIndex: mark.beginningOfPassWriteIndex } } : {}) });
    r.setBindGroup(0, main); r.setPipeline(P.heaven); r.draw(3); r.setPipeline(P.board); r.setVertexBuffer(0, this.plank.b); r.draw(this.plank.n); r.setPipeline(P.rim);
    this.mesh.forEach((m, i) => { r.setIndexBuffer(m.b, 'uint32'); i ? r.drawIndexed(m.n, 8, 0, 0, 1) : r.drawIndexed(m.n); });
    r.setPipeline(P.crumbs); r.setBindGroup(1, this.gBits); r.drawIndirect(this.Z, 0); r.end();
    const c = e.beginRenderPass({ colorAttachments: [{ view: this.views[2], loadOp: 'clear', storeOp: 'store' }] }); c.setBindGroup(0, main); c.setBindGroup(1, this.g1); c.setPipeline(P.cloud); c.draw(3); c.end();
    const l = e.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store' }], ...(mark ? { timestampWrites: { querySet: mark.querySet, endOfPassWriteIndex: mark.endOfPassWriteIndex } } : {}) }); l.setBindGroup(0, main); l.setBindGroup(1, this.g2); l.setPipeline(P.last); l.draw(3); l.end();
  }
  thick = 1;
  shutter = 1 / 600;
  down = [0, -9.81, 0];
  zen = [0, 1, 0];
}
