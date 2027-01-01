// Pictures that never change may lie on the chip packed, at a quarter of their size (src/slim.wgsl.js). What comes over the line stays what it was: the chip packs them itself, once, behind the loading screen.
// Only what is looked at may be packed: photographs of snow, rock, bark and walls, and the pictures of the trees. Whatever says WHERE or HOW HIGH something is (heights, runs, rock, cover, roads, lanes) stays
// exact, or there is rock on the runs. Whoever owns such a picture says `slim.take(map)`; `letGo` (src/graphics.js) says it for every picture it is given. Small ones are left alone: nothing is gained.
// Needs `texture-compression-bc` (every computer, Macs too). Phones and headsets do not have it: there all stays as it was.
import * as codes from './slim.wgsl.js';

const FORMS = { r8unorm: ['one', 'bc4-r-unorm', 8, 1], rg8unorm: ['two', 'bc5-rg-unorm', 16, 2], rgba8unorm: ['four', 'bc7-rgba-unorm', 16, 4], 'rgba8unorm-srgb': ['four', 'bc7-rgba-unorm-srgb', 16, 4] };

const LEAST = 2 ** 20; // bytes of its largest size, all layers: below that it is not worth it

export class Packer {
  pipes = {};
  constructor(device) {
    this.device = device;
  }
  /** Gets the programs ready beside everything else. */
  prepare() {
    return Promise.all(Object.values(FORMS).map(async ([kind]) => (this.pipes[kind] ??= await this.device.createComputePipelineAsync(this.plan(kind)))));
  }
  plan(kind) {
    const name = 'packing ' + kind;
    return { label: name, layout: 'auto', compute: { module: this.device.createShaderModule({ label: name, code: codes[kind] }), entryPoint: 'main' } };
  }
  /** Can a picture like this be packed here? */
  can(t) {
    return this.device.features.has('texture-compression-bc') && t.format in FORMS && t.dimension === '2d' && t.sampleCount === 1 && !(t.width % 4) && !(t.height % 4);
  }
  /** A packed copy of a picture with all its sizes, or null where that cannot be. */
  pack(t) {
    if (!this.can(t)) return null;
    const { device } = this, [kind, format, each] = FORMS[t.format], pipe = (this.pipes[kind] ??= device.createComputePipeline(this.plan(kind))), layers = t.depthOrArrayLayers, layout = pipe.getBindGroupLayout(0),
      out = device.createTexture({ label: t.label, size: [t.width, t.height, layers], format, mipLevelCount: t.mipLevelCount, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }),
      row = w => Math.ceil((Math.ceil(w / 4) * each) / 256) * 256, high = h => Math.ceil(h / 4), size = m => [Math.max(t.width >> m, 1), Math.max(t.height >> m, 1)],
      room = device.createBuffer({ label: 'packing', size: row(t.width) * high(t.height), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
      hows = Array.from({ length: t.mipLevelCount }, (_, m) => {
        const how = device.createBuffer({ label: 'packing', size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
        new Uint32Array(how.getMappedRange()).set([row(size(m)[0]) / each, +t.format.endsWith('srgb')]);
        how.unmap();
        return how;
      });
    for (let l = 0; l < layers; l++)
      for (let m = 0; m < t.mipLevelCount; m++) {
        // Every size is a piece of work of its own: a slow chip must never be busy with one for seconds.
        const [w, h] = size(m), e = device.createCommandEncoder({ label: 'packing' }), c = e.beginComputePass({ label: 'packing' });
        c.setPipeline(pipe);
        c.setBindGroup(0, device.createBindGroup({ layout, entries: [{ binding: 0, resource: t.createView({ dimension: '2d', baseMipLevel: m, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 }) }, { binding: 1, resource: { buffer: room } }, { binding: 2, resource: { buffer: hows[m] } }] }));
        c.dispatchWorkgroups(Math.ceil(w / 32), Math.ceil(h / 32));
        c.end();
        e.copyBufferToTexture({ buffer: room, bytesPerRow: row(w) }, { texture: out, mipLevel: m, origin: [0, 0, l] }, [Math.ceil(w / 4) * 4, high(h) * 4]);
        device.queue.submit([e.finish()]);
      }
    for (const b of [room, ...hows]) b.destroy();
    return out;
  }
}

/** Which pictures are to be packed, and when: a picture gets its packed copy before anything has read it, so nobody has to be told. */
export class Slim {
  packer = null;
  #maps = new Set();
  /** This picture of three.js is only looked at and never changes: it may be packed. */
  take(map) {
    this.#maps.add(map);
    return map;
  }
  /** The chip is there. on: false leaves everything as it came (?slim=0, to compare). */
  begin(renderer, on = true) {
    this.renderer = renderer;
    const { device } = renderer.backend;
    if (!on || !device.features.has('texture-compression-bc')) return;
    const packer = new Packer(device);
    this.ready = packer.prepare().then(() => (this.packer = packer), () => {}); // what comes before that, or no such program: it stays as it came
  }
  /** Called when the chip has just got this picture and nothing has read it yet: its packed copy takes its place. */
  pack(map) {
    const data = this.packer && this.#maps.delete(map) && this.renderer.backend.get(map), t = data?.texture;
    if (!t || t.width * t.height * t.depthOrArrayLayers * (FORMS[t.format]?.[3] ?? 0) < LEAST) return false;
    const slim = this.packer.pack(t);
    if (!slim) return false;
    data.texture = slim;
    for (const k in data) if (k.startsWith('view-')) delete data[k]; // windows onto the old one
    t.destroy();
    return true;
  }
  /** Before the first picture: every picture that is there goes to the chip and is packed. */
  async all() {
    await this.ready;
    if (!this.packer) return;
    for (const map of this.#maps) if (map.version && !map.isRenderTargetTexture && (map.image?.data ?? map.image?.close)) this.renderer.initTexture(map), this.pack(map);
  }
}
export const slim = new Slim();
