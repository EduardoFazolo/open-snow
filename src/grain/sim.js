import { toGrid, onGrid, toGrains, wake, spread, gather, splat, body, air, loose, crumbs, draw } from './snow.wgsl.js';
const SLOTS = 16;
/** A box of real snow. size: cells x, y, z (multiples of 4). cell: metres. per: grains in a full cell. Only snow that moves is computed. */
export class GrainSnow {
  cell = 0.025;
  hz = 720; // steps in a second
  // Pushes per mass in m2/s2 (times the density of the snow = pascal), the same whatever the grid or the clock.
  stuff = [130, 70, 0.8, 2.2]; // stiffness, stiffness against bending, what fresh snow carries before it collapses, how fast it hardens when packed
  more = [0.75, 1.6, 2.2, 0.2]; // friction, what sticks, how much more packed snow sticks, slower than this (m/s) is at rest
  firm = [0.85, 0.9, 0.3, 0.02]; // how hard snow under load sticks to its place, how much of a push it swallows, up to this speed (m/s), how fast it forgets a bend
  grip = 0.6; // friction of hand and board
  calm = 0.05; // how fast tremors die inside the snow
  hands = Array.from({ length: 4 }, () => ({ at: [0, 0, 0], r: 0, go: [0, 0, 0], kind: 0 }));
  constructor(device, { most = 200000, format, size = [64, 40, 64], per = 5 } = {}) {
    Object.assign(this, { device, most, size, per, count: 0, data: new Float32Array(52) });
    const B = GPUBufferUsage,
      buf = (bytes, usage = B.STORAGE | B.COPY_DST) => device.createBuffer({ size: bytes, usage }),
      cells = size[0] * size[1] * size[2];
    this.cells = cells;
    this.P = buf(most * 112, B.STORAGE | B.COPY_DST | B.COPY_SRC);
    this.G = buf(cells * 16);
    this.V = buf(cells * 16);
    this.S = buf(SLOTS * 256, B.UNIFORM | B.COPY_DST);
    this.L = buf(most * 4 + 16, B.STORAGE | B.COPY_DST | B.COPY_SRC | B.INDIRECT);
    this.B = buf(cells / 16 + 16, B.STORAGE | B.COPY_DST | B.COPY_SRC | B.INDIRECT);
    for (const k of ['A', 'M', 'T']) this[k] = buf(cells / 16);
    const pipe = code => device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } }),
      job = (code, ...b) => {
        const p = pipe(code);
        return { p, g: Array.from({ length: SLOTS }, (_, s) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [this.S, ...b].map((x, binding) => ({ binding, resource: x === this.S ? { buffer: x, offset: s * 256, size: 208 } : x instanceof GPUBuffer ? { buffer: x } : x })) })) };
      };
    this.jobs = { toGrid: job(toGrid, this.P, this.G, this.L, this.A), onGrid: job(onGrid, this.G, this.V, this.B, this.A), toGrains: job(toGrains, this.P, this.V, this.L, this.M), wake: job(wake, this.M, this.T), spread: job(spread, this.T, this.A, this.B), gather: job(gather, this.P, this.A, this.L) };
    if (format) {
      this.F = buf(cells * 192);
      this.Z = buf(most * 4 + 16, B.STORAGE | B.COPY_DST | B.INDIRECT);
      this.Q = buf(size[0] * size[2] * 4);
      this.tex = device.createTexture({ size: size.map(v => v * 2), dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      this.gap = device.createTexture({ size: size.map(v => v / 4), dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      this.way = device.createTexture({ size: size.map(v => v * 2), dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      const way = this.way.createView(),
        view = this.tex.createView(),
        gap = this.gap.createView();
      Object.assign(this.jobs, { splat: job(splat, this.P, this.F), body: job(body, this.F, this.V, view, this.Q, way), air: job(air, this.V, gap), loose: job(loose, this.P, this.V, this.Z) });
      this.C = buf(112, B.UNIFORM | B.COPY_DST);
      const module = device.createShaderModule({ code: draw }),
        depth = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
      this.show = device.createRenderPipeline({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format }] }, depthStencil: depth });
      const small = device.createShaderModule({ code: crumbs });
      this.bits = device.createRenderPipeline({ layout: 'auto', vertex: { module: small }, fragment: { module: small, targets: [{ format }] }, primitive: { topology: 'triangle-strip' }, depthStencil: depth });
      const look = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      this.gShow = device.createBindGroup({ layout: this.show.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.C } }, { binding: 1, resource: view }, { binding: 2, resource: look }, { binding: 3, resource: gap }, { binding: 4, resource: way }] });
      this.gBits = [device.createBindGroup({ layout: this.bits.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.P } }, { binding: 1, resource: { buffer: this.Z } }] }), device.createBindGroup({ layout: this.bits.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.C } }, { binding: 1, resource: view }, { binding: 2, resource: look }] })];
    }
  }
  /** Fill with fresh snow. top(x, z) -> height of the surface in cells. */
  fill(top) {
    const [X, Y, Z] = this.size,
      out = [],
      full = new Float32Array(this.cells * 4);
    for (let x = 3; x < X - 3; x++)
      for (let z = 3; z < Z - 3; z++) {
        const h = top(x + 0.5, z + 0.5);
        for (let y = 3; y < h; y++)
          for (let k = 0; k < this.per; k++) {
            const gy = y + (k + Math.random()) / this.per;
            if (gy < h && out.length < this.most) out.push([x + ((k * 0.618 + Math.random() * 0.35) % 1), gy, z + ((k * 0.382 + 0.2 + Math.random() * 0.35) % 1), h - gy]);
          }
      }
    for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) full[4 * (x + X * (z + Z * y)) + 3] = Math.min(Math.max(top(x + 0.5, z + 0.5) - y, 0), 1);
    const a = new Float32Array(out.length * 28);
    out.forEach((p, i) => {
      const load = 9.81 * this.cell * p[3]; // what lies on it: it has long settled under that, so nothing sags at the start and only the top is fluffy
      a.set(p, i * 28);
      a[i * 28 + 3] = 1 + Math.max(0, Math.log((1.5 * load + 0.5) / this.stuff[2])) / this.stuff[3];
      a[i * 28 + 7] = 1;
      a[i * 28 + 23] = -load / this.stuff[0];
    });
    this.fills = (this.fills ?? 0) + 1;
    this.count = out.length;
    const q = this.device.queue,
      none = new Uint8Array(this.cells / 16);
    q.writeBuffer(this.P, 0, a);
    q.writeBuffer(this.V, 0, full);
    if (this.Q) q.writeBuffer(this.Q, 0, Float32Array.from({ length: X * Z }, (_, i) => top((i % X) + 0.5, Math.floor(i / X) + 0.5)));
    q.writeBuffer(this.G, 0, new Uint8Array(this.cells * 16));
    for (const k of ['A', 'M', 'T']) q.writeBuffer(this[k], 0, none);
  }
  /** All steps of one picture. before(i) moves the hands. */
  run(encoder, steps, before, stamps) {
    steps = Math.min(steps, SLOTS);
    if (!steps) return;
    const f = this.data,
      u = new Uint32Array(f.buffer),
      q = this.device.queue,
      dt = 1 / this.hz,
      [X, Y, Z] = this.size;
    for (let s = 0; s < steps; s++) {
      before?.(s);
      u.set([X, Y, Z, this.count]);
      f.set([(9.81 * dt * dt) / this.cell, this.grip, this.calm, this.per], 4);
      const k = (dt / this.cell) ** 2;
      f.set([this.stuff[0] * k, this.stuff[1] * k, this.stuff[2] * k, this.stuff[3]], 8);
      f.set([this.more[0], this.more[1] * k, this.more[2], (this.more[3] * dt) / this.cell], 12);
      this.hands.forEach((h, i) => (f.set([...h.at, h.r], 16 + i * 8), f.set([...h.go, h.kind], 20 + i * 8)));
      f.set([this.firm[0], this.firm[1], (this.firm[2] * dt) / this.cell, this.firm[3]], 48);
      q.writeBuffer(this.S, s * 256, f);
    }
    q.writeBuffer(this.L, 0, new Uint32Array([0, 1, 1, 0]));
    q.writeBuffer(this.B, 0, new Uint32Array([0, 1, 1, 0]));
    const pass = encoder.beginComputePass(stamps ? { timestampWrites: stamps } : {}),
      go = (name, s, n, args) => {
        const j = this.jobs[name];
        pass.setPipeline(j.p);
        pass.setBindGroup(0, j.g[s]);
        args ? pass.dispatchWorkgroupsIndirect(args, 0) : pass.dispatchWorkgroups(n);
      };
    go('wake', 0, this.cells / 4096);
    go('spread', 0, this.cells / 4096);
    go('gather', 0, Math.ceil(this.count / 64));
    for (let s = 0; s < steps; s++) {
      go('toGrid', s, 0, this.L);
      go('onGrid', s, 0, this.B);
      go('toGrains', s, 0, this.L);
    }
    pass.end();
  }
  /** The field the eye sees. */
  shape(encoder, stamps) {
    this.device.queue.writeBuffer(this.Z, 0, new Uint32Array([4, 0, 0, 0]));
    const pass = encoder.beginComputePass(stamps ? { timestampWrites: stamps } : {}),
      { splat, body, air, loose } = this.jobs;
    pass.setPipeline(splat.p);
    pass.setBindGroup(0, splat.g[0]);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.setPipeline(loose.p);
    pass.setBindGroup(0, loose.g[0]);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.setPipeline(body.p);
    pass.setBindGroup(0, body.g[0]);
    pass.dispatchWorkgroups(...this.size.map(v => v / 2));
    pass.setPipeline(air.p);
    pass.setBindGroup(0, air.g[0]);
    pass.dispatchWorkgroups(...this.size.map(v => Math.ceil(v / 16)));
    pass.end();
  }
  draw(pass, view) {
    this.device.queue.writeBuffer(this.C, 0, view);
    pass.setPipeline(this.show);
    pass.setBindGroup(0, this.gShow);
    pass.draw(3);
    pass.setPipeline(this.bits);
    pass.setBindGroup(0, this.gBits[0]);
    pass.setBindGroup(1, this.gBits[1]);
    pass.drawIndirect(this.Z, 0);
  }
}
