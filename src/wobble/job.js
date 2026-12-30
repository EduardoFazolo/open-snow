// Small helpers for work on the graphics chip outside three.js: pictures that programs write, and jobs that run over a rectangle of one.
const TU = globalThis.GPUTextureUsage, BU = globalThis.GPUBufferUsage, SLOTS = 512;
export const picture = (device, size, format, { mips = 1, draw = false } = {}) =>
  device.createTexture({ size: Array.isArray(size) ? size : [size, size], format, mipLevelCount: mips, usage: TU.TEXTURE_BINDING | (draw ? TU.RENDER_ATTACHMENT : TU.STORAGE_BINDING) | TU.COPY_SRC | TU.COPY_DST });
export const level = (t, baseMipLevel, layer) => t.createView({ baseMipLevel, mipLevelCount: 1, ...(layer !== undefined && { dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1 }) });
export const store = (device, bytes) => device.createBuffer({ size: bytes, usage: BU.STORAGE | BU.COPY_DST | BU.COPY_SRC });
export const numbers = (device, bytes) => device.createBuffer({ size: bytes, usage: BU.UNIFORM | BU.COPY_DST });
const entry = (r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r });

/** What the chip can do. smooth: reads numbers of 32 bits smoothly. A phone's cannot (Adreno 740), set in src/main.js before anything is made. */
export const chip = { smooth: true };
const TALL = `
fn tallAt(t: texture_2d<f32>, uv: vec2<f32>, l: i32) -> f32 { let n = vec2<i32>(textureDimensions(t, l)); let p = uv * vec2<f32>(n) - 0.5; let f = fract(p); let a = vec2<i32>(floor(p)) & (n - 1); let b = (a + 1) & (n - 1);
  return mix(mix(textureLoad(t, a, l).r, textureLoad(t, vec2<i32>(b.x, a.y), l).r, f.x), mix(textureLoad(t, vec2<i32>(a.x, b.y), l).r, textureLoad(t, b, l).r, f.x), f.y); }
fn tall(t: texture_2d<f32>, s: sampler, uv: vec2<f32>, l: f32) -> vec4<f32> { let k = clamp(l, 0.0, f32(textureNumLevels(t) - 1)); let i = i32(k); var h = tallAt(t, uv, i); if (fract(k) > 0.0) { h = mix(h, tallAt(t, uv, i + 1), fract(k)); } return vec4<f32>(h, 0.0, 0.0, 1.0); }`;
/** A program for such a chip: the heights of the snow are put together from their four neighbours by hand. They need all 32 bits, the mountain is a thousand metres high in them. */
export const fit = code => { const own = chip.smooth ? code : code.replace(/textureSampleLevel\((heights|around|nearH|wideH), /g, 'tall($1, '); return own === code ? code : own + TALL; };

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
    const l = (this.used - 1) * 64; // the same place again: snow that slides asks for it a dozen times in a row
    if (this.used && !v && this.i[l] === x && this.i[l + 1] === z && this.i[l + 2] === w && this.i[l + 3] === h && !this.f[l + 4] && !this.f[l + 5] && !this.f[l + 6] && !this.f[l + 7]) return this.used - 1;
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
    this.pipe = device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: fit(code) }), entryPoint: 'main' } });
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
