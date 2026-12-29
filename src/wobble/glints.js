import { ZERO } from './field.js';
import { NEAR, WIDE } from './look.js';
import { fit, numbers } from './job.js';
import * as W from './glints.wgsl.js';
// The sparkling points on the snow (see glints.wgsl.js), port of snow/sparkle.mjs of wobble-fx (MIT, see LICENSE). A layer, as docs/WOBBLE.md says.
const BU = globalThis.GPUBufferUsage, ACROSS = 320, fract = v => v - Math.floor(v);
export const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
const same = (a, b) => a && a.every((v, i) => v === b[i]);
/** One program and the things it reads; asked anew only when one of them is another. null: the program does not read that one. */
export class Kept {
  constructor(pipe) { this.pipe = pipe; }
  group(device, things) {
    if (!same(this.things, things)) {
      this.things = things;
      this.made = device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: things.map((r, binding) => r && { binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView(r.format.startsWith('depth') ? { aspect: 'depth-only' } : {}) : r }).filter(Boolean) });
    }
    return this.made;
  }
}
export const compute = (device, label, code) => new Kept(device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code: fit(code) }), entryPoint: 'main' } }));
/** What both glints and stars know of the eye: rows as in EYE of glints.wgsl.js. */
export class Eye {
  constructor(device) { this.device = device; this.data = new ArrayBuffer((W.HEAD * 4 + W.LEVELS * 8) * 4); this.f = new Float32Array(this.data); this.i = new Int32Array(this.data); this.buffer = numbers(device, this.data.byteLength); }
  look(o, view, { focus = 5, blur = 0, shutter = 0 } = {}) {
    const { f, i, was } = this, put = (row, ...v) => f.set(v, row * 4), { eye, right, up, back } = view, pixels = view.h / 2 / view.tanY, { x, y, z } = eye;
    put(0, ...right, view.tanX); put(1, ...up, view.tanY); put(2, ...back, pixels); put(3, ...o.sun, y - ZERO); put(4, ...o.sunC, 0); // the light of the sun itself: how much of it arrives where a glint lies the ground has written down (`mark`)
    put(5, o.near.x - x, o.near.y - z, o.wide.x - x, o.wide.y - z); put(6, fract(x / NEAR.size), fract(z / NEAR.size), fract(x / WIDE.size), fract(z / WIDE.size));
    put(7, view.w, view.h, view.P10, view.P14); put(8, focus, blur, 0, o.scale); f.fill(0, 36, 48);
    const moved = was && [x - was.x, y - was.y, z - was.z];
    if (moved && Math.hypot(...moved) < 3) { put(4, ...o.sunC, Math.min(1, Math.max(0.1, shutter * 2))); put(9, ...moved, 0); put(10, ...was.right, 0); put(11, ...was.back, 0); }
    this.was = { x, y, z, right: [...right], back: [...back] };
    // the sets of squares: which one lies in the middle, counted exactly
    const flat = Math.hypot(back[0], back[2]) || 1, wx = -back[0] / flat, wz = -back[2] / flat;
    for (let l = 0; l < W.LEVELS; l++) {
      const reach = 0.22 * 2 ** l, size = (2.7 * reach) / ACROSS, cx = Math.floor((x + wx * reach * 1.05) / size), cz = Math.floor((z + wz * reach * 1.05) / size), k = W.HEAD * 4 + l * 8;
      i[k] = cx; i[k + 1] = cz; f[k + 2] = cx * size - x; f[k + 3] = cz * size - z; f[k + 4] = reach; f[k + 5] = size; i[k + 6] = l * 7919;
    }
  }
  send() { this.device.queue.writeBuffer(this.buffer, 0, this.data); }
}
export const mapsOf = ({ near, wide }) => [near.height, wide.height, near.detail, wide.detail, near.light, wide.light, near.glow, wide.glow];
export class Glints {
  flies = true;
  focus = 5; // metres; blur 0: everything is sharp, as in the game. The demo has 0.008
  blur = 0;
  /** snow: its two fields `near` and `wide` (field.js) and its `look` */
  constructor(device, snow) {
    Object.assign(this, { device, snow });
    this.eye = new Eye(device);
    this.choose = compute(device, 'glints choose', W.choose); this.bound = compute(device, 'glints bound', W.bound);
    const module = device.createShaderModule({ label: 'glints paint', code: W.paint });
    this.drawn = new Kept(device.createRenderPipeline({ label: 'glints paint', layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: 'rgba16float', blend: { color: over, alpha: over } }] }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' } }));
    this.dots = device.createBuffer({ size: W.MOST * 32, usage: BU.STORAGE });
    this.todo = device.createBuffer({ size: 16, usage: BU.STORAGE | BU.INDIRECT | BU.COPY_DST | BU.COPY_SRC });
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  }
  step(e, o) { this.flies = this.snow.look.sunColor.value.length() > 2e-3 && this.snow.disc.value > 0.05; } // no sun, or a grey sky: nothing flashes
  seen(pass, o, view) {
    const { device, eye } = this;
    this.ready = !!view.mark && this.flies && Number.isFinite(view.eye.x + view.eye.y + view.eye.z);
    if (!this.ready) return false;
    eye.look({ ...o, sunC: this.snow.look.sunColor.value }, view, { focus: this.focus, blur: this.blur, shutter: view.shutter ?? 0 });
    // From high up the nearest sets of squares hold nothing that can be seen.
    const above = Math.max(0.1, view.eye.y - o.height(view.eye.x, view.eye.z) - 0.6), first = Math.min(W.LEVELS - 1, Math.max(0, Math.floor(Math.log2(above / 2.83 / 0.22))));
    if (above > 60) return (this.ready = false);
    eye.f[34] = first;
    eye.send();
    device.queue.writeBuffer(this.todo, 0, new Uint32Array([4, 0, 0, 0]));
    pass.setPipeline(this.choose.pipe); pass.setBindGroup(0, this.choose.group(device, [eye.buffer, ...mapsOf(this.snow).map((t, i) => (i < 6 ? t : null)), this.smooth, view.depth, view.mark, this.dots, this.todo])); pass.dispatchWorkgroups(((W.LEVELS - first) * ACROSS * ACROSS) / 64);
    pass.setPipeline(this.bound.pipe); pass.setBindGroup(0, this.bound.group(device, [this.todo])); pass.dispatchWorkgroups(1);
  }
  paint(r) {
    if (!this.ready) return;
    r.setPipeline(this.drawn.pipe); r.setBindGroup(0, this.drawn.group(this.device, [this.eye.buffer, this.dots])); r.drawIndirect(this.todo, 0);
  }
  get bytes() { return W.MOST * 32; }
}
