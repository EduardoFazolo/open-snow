import * as W from './heaps.wgsl.js';
import { LAND } from './clouds.wgsl.js';
import { CLEAR, LOBES, boxes, lobes, packed, quilt, strew } from './forms.js';
// Heaped clouds and a sea of clouds, after cloud-lab by Lovis Odin (MIT, see LICENSE.cloud-lab). Everything of theirs that is large lives here and only while such a sky is up; src/clouds/clouds.js
// asks for it, drifts it and lays it over the mountains.
const { DUSK, FX, FY, LX, LY, FORM, GRAIN, TILES, REACH, STRIDE } = W,
  TU = GPUTextureUsage,
  U = GPUBufferUsage,
  THIN = 32, // layers of the light, eight cells each: one anew every picture
  BANDS = 16,
  clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const soft = v => v * v * (3 - 2 * v);
export class Heaps {
  slices = THIN;
  bands = BANDS;
  /** clear: how far the next run is from everywhere (forms.js). */
  constructor({ device: d, run, view, camera, clear }) {
    Object.assign(this, { d, run, view, camera, clear });
    this.format = d.features.has('texture-formats-tier1') ? 'r8unorm' : 'rgba8unorm'; // a quarter of the memory where the chip can write single bytes
    this.H = d.createBuffer({ size: 112, usage: U.UNIFORM | U.COPY_DST });
    const pipe = async ([k, code]) => {
      const module = d.createShaderModule({ label: `heaps ${k}`, code });
      module.getCompilationInfo().then(i => i.messages.forEach(m => m.type === 'error' && console.error('clouds heaps', k, m.lineNum, m.linePos, m.message)));
      return [k, await d.createComputePipelineAsync({ label: `heaps ${k}`, layout: 'auto', compute: { module } })];
    };
    this.ready = Promise.all(Object.entries({ grain: W.grain, form: W.form, build: W.build(this.format), thin: W.thin, any: W.clear[0], spread: W.clear[1], write: W.clear[2], light: W.light, land: W.land, dusk: W.dusk, above: W.above, walk: W.walk }).map(pipe)).then(all => (this.P = Object.fromEntries(all)));
    this.numbers = Array.from({ length: FX / 8 }, (_, i) => this.#buffer(new Uint32Array([i * 8, 0, 0, 0]), U.UNIFORM));
  }
  #buffer(data, usage) {
    const b = this.d.createBuffer({ size: data.byteLength, usage, mappedAtCreation: true });
    new data.constructor(b.getMappedRange()).set(data);
    b.unmap();
    return b;
  }
  #vol(size, mips = 1, format = 'rgba8unorm') {
    const t = this.d.createTexture({ size, dimension: '3d', format, mipLevelCount: mips, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
    this.held.push(t);
    return t;
  }
  /** Everything large goes. */
  leave() {
    for (const t of this.held ?? []) t.destroy();
    this.held = null;
  }
  /** The steps that make this sky. */
  begin(now, smaller) {
    this.leave();
    this.held = [];
    const { d, P } = this,
      kind = now.heaps,
      box = boxes[kind],
      level = (t, i) => t.createView({ baseMipLevel: i, mipLevelCount: 1 }),
      repeat = (v, mipmapFilter = 'linear') => d.createSampler({ addressModeU: 'repeat', addressModeV: v, addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter }),
      noise = this.#vol(Array(3).fill(GRAIN), 6),
      field = this.#vol([FX, FY, FX], 1, this.format),
      free = this.#vol([FX / STRIDE, FY / STRIDE, FX / STRIDE]),
      dusk = d.createTexture({ size: [DUSK, DUSK], format: 'rgba8unorm', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING }),
      dens = this.#vol([LX, LY, LX], 5),
      lit = this.#vol([LX, LY, LX], 5),
      mips = (p, t, n) => { for (let i = 1; i < n; i++) this.run(p, smaller, [level(t, i - 1), level(t, i)], t.depthOrArrayLayers ? [t.width, t.height, t.depthOrArrayLayers].map(v => Math.max(1, Math.ceil((v >> i) / 4))) : [1, 1, 1]); };
    this.S = { slab: repeat('clamp-to-edge'), round: repeat('repeat'), plain: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) };
    this.V = { noise: noise.createView(), field: field.createView(), free: free.createView(), dens: dens.createView(), lit: lit.createView(), litOne: level(lit, 0), dusk: dusk.createView() };
    this.held.push(dusk);
    this.mips = p => mips(p, lit, 5);
    const place = { wide: now.wide, scale: now.scale, foot: now.foot },
      all = kind === 'sea' ? quilt(place) : strew({ ...place, here: now.here, ...now.many, seed: now.seed }),
      { clouds, lists, lost } = packed(all, { wide: now.wide, tiles: TILES, reach: REACH }),
      forms = [0, 1, 2, 3].map(i => lobes(kind, (now.shapes ?? 18) + i * 11)),
      joined = new Float32Array(LOBES * 8 * 4);
    if (lost) console.warn(`clouds: ${lost} too many over one square`);
    this.all = all;
    forms.forEach((f, i) => joined.set(f.out, i * LOBES * 8));
    const B = { lobes: this.#buffer(joined, U.STORAGE), box: this.#buffer(new Float32Array([...box.span, box.middle, LOBES, now.swell ?? 0, 0, 0]), U.UNIFORM), clouds: this.#buffer(clouds, U.STORAGE), lists: this.#buffer(lists, U.STORAGE), clear: this.#buffer(this.clear, U.STORAGE) },
      cells = [FX / STRIDE / 4, FY / STRIDE / 4, FX / STRIDE / 4],
      near = [0, 1].map(() => d.createBuffer({ size: cells[0] * cells[1] * cells[2] * 256, usage: U.STORAGE })),
      form = this.#vol(FORM),
      shape = form.createView();
    this.held.push(...Object.values(B), ...near);
    const todo = [];
    todo.push(p => { this.run(p, P.grain, [level(noise, 0)], Array(3).fill(GRAIN / 4)); mips(p, noise, 6); });
    for (let i = 0; i < FORM[2] / 8; i++) todo.push(p => this.run(p, P.form, [{ buffer: B.lobes }, { buffer: B.box }, shape], [FORM[0] / 4, FORM[1] / 4, 2], this.numbers[i]));
    for (let i = 0; i < FX / 8; i++) todo.push(p => this.run(p, P.build, [{ buffer: this.H }, this.V.noise, this.S.round, shape, this.S.plain, { buffer: B.box }, { buffer: B.clouds }, { buffer: B.lists }, this.V.field, { buffer: B.clear }], [FX / 4, FY / 4, 2], this.numbers[i]));
    for (let i = 0; i < THIN; i += 4) todo.push(p => { for (let k = i; k < i + 4; k++) this.run(p, P.thin, [this.V.field, level(dens, 0)], [LX / 4, LY / 4, 2], this.numbers[k]); });
    todo.push(p => { mips(p, dens, 5); this.run(p, P.any, [this.V.field, { buffer: near[0] }], cells); });
    for (let i = 0; i < 8; i++) todo.push(p => { for (let k = 0; k < 4; k++) this.run(p, P.spread, [{ buffer: near[k & 1] }, { buffer: near[1 - (k & 1)] }], cells); });
    todo.push(p => this.run(p, P.write, [{ buffer: near[0] }, this.V.free], cells));
    for (let i = 0; i < THIN; i += 4) todo.push(p => { for (let k = i; k < i + 4; k++) this.light(p, k); });
    for (let i = 0; i < BANDS; i += 2) todo.push(p => { if (!i) this.mips(p); for (let k = 0; k < 2; k++) this.land(p, i + k); });
    todo.push(() => (this.spare.made = true));
    // What only the making needed goes, some pictures later: the chip may still be reading it.
    this.spare = { left: 8, of: [form, ...Object.values(B), ...near] };
    return todo;
  }
  light(p, i) {
    this.run(p, this.P.light, [{ buffer: this.view.F }, { buffer: this.H }, this.V.dens, this.S.slab, this.V.litOne], [LX / 4, LY / 4, 2], this.numbers[i]);
    if (i === THIN - 1) this.mips(p);
  }
  land(p, i) {
    this.run(p, this.P.land, [{ buffer: this.view.F }, { buffer: this.H }, this.V.lit, this.S.slab, this.view.peak(), this.view.shade], [LAND / 8, LAND / 8 / BANDS], this.numbers[i]);
    this.run(p, this.P.dusk, [{ buffer: this.view.F }, { buffer: this.H }, this.view.peak(), this.V.dusk], [DUSK / 8, DUSK / 8 / BANDS], this.numbers[i]); // numbers count in eights: a band is two of them here
  }
  walk(p, { depth, heaven, out, at }, size) {
    if (this.spare?.made && --this.spare.left < 0) {
      for (const t of this.spare.of) t.destroy();
      this.held = this.held.filter(t => !this.spare.of.includes(t));
      this.spare = null;
    }
    this.run(p, this.P.walk, [{ buffer: this.view.F }, { buffer: this.H }, this.V.field, this.V.free, this.V.lit, this.V.noise, this.S.slab, this.S.round, depth, heaven, out, at, this.V.dusk], size);
  }
  /** How much sun comes through to the eye, into `out`. */
  above(p, out) {
    this.run(p, this.P.above, [{ buffer: this.view.F }, { buffer: this.H }, this.V.lit, this.S.slab, { buffer: out }], [1]);
  }
  /** Can there be cloud round this place? Close to the runs there never is any. */
  among({ heaps, foot, base, tall, scale, wide }, { x, y, z }) {
    if (heaps !== 'sea') return y > base && y < base + tall;
    const [i, j] = [x, z].map(v => clamp(Math.floor((v / wide + 0.5) * CLEAR), 0, CLEAR - 1));
    return y < foot + 2.2 * scale && this.clear[i + j * CLEAR] > 700;
  }
  /** Once a picture: where they are, and in what light. */
  tell(now, { sun, sunC, air: sky, open: e, time, drift }) {
    const kept = 0.95 - 0.78 * soft(clamp((sun.y - 0.07) / 0.27)), // a low sun colours them fully, a high one hardly
      lum = c => 0.3 * c[0] + 0.52 * c[1] + 0.18 * c[2],
      day = [sunC.r, sunC.g, sunC.b].map(v => v * e * 1.3 * (now.bright ?? 1)),
      white = Math.max(lum(day), 1e-6),
      direct = day.map(v => white * (v / white) ** kept),
      air = [sky.r, sky.g, sky.b].map(v => v * e * 3.35 * (now.fill ?? 1)),
      back = air.map((v, i) => direct[i] * 0.055 + v * 0.2),
      { exposure, balance, by } = this.camera();
    this.d.queue.writeBuffer(this.H, 0, new Float32Array([
      now.wide, now.tall, now.base, now.scale, ...drift, time, +(now.heaps === 'sea'),
      ...direct, now.foot, ...air, now.torn, ...back, now.thick,
      ...balance.toArray().map(v => 1 / (Math.max(exposure, 1e-3) * Math.max(v, 0.05))), now.stride ?? 0.036, by.x, by.y, by.z, 0]));
  }
}
