// Small helpers for work on the graphics chip outside three.js: pictures that programs write, and jobs that run over a rectangle of one.
const TU = globalThis.GPUTextureUsage, BU = globalThis.GPUBufferUsage, SLOTS = 160;
export const picture = (device, size, format, { mips = 1, draw = false } = {}) =>
  device.createTexture({ size: Array.isArray(size) ? size : [size, size], format, mipLevelCount: mips, usage: TU.TEXTURE_BINDING | (draw ? TU.RENDER_ATTACHMENT : TU.STORAGE_BINDING) | TU.COPY_SRC | TU.COPY_DST });
export const level = (t, baseMipLevel) => t.createView({ baseMipLevel, mipLevelCount: 1 });
export const store = (device, bytes) => device.createBuffer({ size: bytes, usage: BU.STORAGE | BU.COPY_DST | BU.COPY_SRC });
export const numbers = (device, bytes) => device.createBuffer({ size: bytes, usage: BU.UNIFORM | BU.COPY_DST });
const entry = (r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r });

/** The rectangles that all jobs of one picture work on: each takes the next place in here. */
export class Rects {
  constructor(device) {
    this.device = device;
    this.buffer = numbers(device, SLOTS * 256);
    this.data = new ArrayBuffer(SLOTS * 256);
    this.i = new Int32Array(this.data);
    this.f = new Float32Array(this.data);
    this.used = 0;
  }
  put([x, z, w, h], v) {
    if (this.used >= SLOTS) return -1;
    const k = this.used++, o = k * 64;
    this.i[o] = x; this.i[o + 1] = z; this.i[o + 2] = w; this.i[o + 3] = h;
    for (let j = 0; j < 4; j++) this.f[o + 4 + j] = v?.[j] ?? 0;
    return k;
  }
  /** Once a picture, before the work is handed over. */
  send() {
    if (this.used) this.device.queue.writeBuffer(this.buffer, 0, this.data, 0, this.used * 256);
    this.used = 0;
  }
}
export const RECT = `
struct Rect { at: vec2<i32>, n: vec2<i32>, v: vec4<f32> }
@group(1) @binding(0) var<uniform> R: Rect;`;
/** One program. `things` are what it reads and writes; `over` runs it on a rectangle of cells, `run` on a plain number of groups. */
export class Job {
  constructor(device, label, code, things, rects) {
    this.device = device; this.rects = rects; this.kept = [];
    this.pipe = device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }), entryPoint: 'main' } });
    if (things) this.group = this.with(things);
  }
  with(things) { return this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: things.map(entry).filter(e => e.resource) }); }
  over(pass, rect, v, group = this.group) {
    if (rect[2] <= 0 || rect[3] <= 0) return;
    const slot = this.rects.put(rect, v);
    if (slot < 0) return;
    this.kept[slot] ??= this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: this.rects.buffer, offset: slot * 256, size: 32 } }] });
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, group);
    pass.setBindGroup(1, this.kept[slot]);
    pass.dispatchWorkgroups(Math.ceil(rect[2] / 8), Math.ceil(rect[3] / 8));
  }
  run(pass, x, y = 1, z = 1, group = this.group) {
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(x, y, z);
  }
}
