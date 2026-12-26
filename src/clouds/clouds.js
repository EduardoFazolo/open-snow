import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, exp, float, ivec2, length, log, max, mix, mrt, normalize, positionGeometry, screenCoordinate, screenUV, step, texture, texture3D, uniform, vec3, vec4 } from 'three/tsl';
import * as W from './clouds.wgsl.js';
const { SX, SY, NOISE, GROUP } = W,
  TILE = 32768, // metres after which the field repeats
  SLICES = 48, // of 8 cells: one gets its light anew every picture
  TU = GPUTextureUsage,
  U = GPUBufferUsage;
/** Skies to choose from. base and tall in metres above the sea, cover 0..1, flat: 0 heaped, 1 a layer. */
export const skies = {
  fair: { name: 'Fair weather', base: 3350, tall: 1500, cover: 0.46, flat: 0, thick: 0.05, torn: 0.95, soft: 0.2, grow: 1.1, ice: 0.75 },
  sea: { name: 'Sea of clouds', base: 1480, tall: 760, cover: 0.9, flat: 1, thick: 0.045, torn: 0.8, soft: 0.3, grow: 1, ice: 0.6 },
  broken: { name: 'Broken deck', base: 3300, tall: 900, cover: 0.62, flat: 1, thick: 0.04, torn: 0.9, soft: 0.28, grow: 1, ice: 0 },
  towers: { name: 'Towers', base: 2700, tall: 4200, cover: 0.5, flat: 0, thick: 0.05, torn: 0.95, soft: 0.2, grow: 2.3, ice: 0.9 },
  clear: { name: 'Only ice cloud', base: 3000, tall: 1000, cover: 0, flat: 0, thick: 0.05, torn: 0.6, soft: 0.2, grow: 1, ice: 1 },
};
export class Clouds {
  share = 0.5; // the cloud picture against the picture of the mountains, each way
  many = 2; // 2: every point is looked at anew every 4 pictures (flying). 3: every 9 (riding). 4: every 16
  steps = 140;
  wind = [7, 3]; // metres a second
  drift = [0, 0];
  time = 0;
  slice = 0;
  hurry = 0;
  lastSun = new THREE.Vector3();
  count = 0;
  fresh = true;
  glow = 1.9; // how bright the lit side is
  shine = 0.05; // light the snow throws up at them
  ms = null;
  constructor({ renderer, terrain, cam, sky, depth }) {
    Object.assign(this, { renderer, terrain, cam, sky, depthOf: depth, device: renderer.backend.device });
    const d = this.device,
      vol = (n, mips = 1) => d.createTexture({ size: n, dimension: '3d', format: 'rgba8unorm', mipLevelCount: mips, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.COPY_DST });
    this.noise = vol([NOISE, NOISE, NOISE], 7);
    this.shape = vol([SX, SY, SX]);
    // The finished field belongs to three.js, so that the ground can ask it for shade.
    this.tex = Object.assign(new THREE.Storage3DTexture(SX, SY, SX), { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, wrapR: THREE.RepeatWrapping, generateMipmaps: false });
    renderer.initTexture(this.tex);
    this.field = renderer.backend.get(this.tex).texture;
    this.F = d.createBuffer({ size: 320, usage: U.UNIFORM | U.COPY_DST });
    this.round = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.slab = d.createSampler({ addressModeU: 'repeat', addressModeV: 'clamp-to-edge', addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.edge = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.near = [0, 1].map(() => d.createBuffer({ size: (SX / 4) * (SY / 4) * (SX / 4) * 4, usage: U.STORAGE }));
    this.first = Array.from({ length: SLICES }, (_, i) => { const b = d.createBuffer({ size: 16, usage: U.UNIFORM, mappedAtCreation: true }); new Uint32Array(b.getMappedRange()).set([(i * SX) / SLICES, 0, 0, 0]); b.unmap(); return b; });
    const pipe = code => { const module = d.createShaderModule({ code }); module.getCompilationInfo().then(i => i.messages.forEach(m => m.type === 'error' && console.error('clouds', m.lineNum, m.message))); return d.createComputePipeline({ layout: 'auto', compute: { module } }); };
    this.P = Object.fromEntries(['noise', 'smaller', 'shape', 'light', 'walk', 'gather'].map(k => [k, pipe(W[k])]));
    this.P.any = pipe(W.reach[0]);
    this.P.spread = pipe(W.reach[1]);
    this.#noise();
    // for the ground
    this.uLayer = uniform(new THREE.Vector4());
    this.uDrift = uniform(new THREE.Vector4());
    const none = d.createTexture({ size: [1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    this.picture = texture(new THREE.ExternalTexture(none));
    this.places = texture(new THREE.ExternalTexture(none));
    if (d.features.has('timestamp-query')) this.clock = { set: d.createQuerySet({ type: 'timestamp', count: 6 }), buf: d.createBuffer({ size: 48, usage: U.QUERY_RESOLVE | U.COPY_SRC }), read: d.createBuffer({ size: 48, usage: U.COPY_DST | U.MAP_READ }) };
    this.choose('fair');
  }
  #bind(pipe, list, group = 0) {
    return this.device.createBindGroup({ layout: pipe.getBindGroupLayout(group), entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
  }
  #run(e, pipe, list, size, more, stamps) {
    const p = e.beginComputePass(stamps ? { timestampWrites: stamps } : undefined);
    p.setPipeline(pipe);
    p.setBindGroup(0, this.#bind(pipe, list));
    if (more) p.setBindGroup(1, this.#bind(pipe, more, 1));
    p.dispatchWorkgroups(...size);
    p.end();
  }
  #noise() {
    const e = this.device.createCommandEncoder(),
      level = i => this.noise.createView({ baseMipLevel: i, mipLevelCount: 1 });
    this.#run(e, this.P.noise, [level(0)], Array(3).fill(NOISE / 4));
    for (let i = 1; i < 7; i++) this.#run(e, this.P.smaller, [level(i - 1), level(i)], Array(3).fill(Math.ceil((NOISE >> i) / 4)));
    this.device.queue.submit([e.finish()]);
  }
  choose(name, change = {}) {
    this.name = name;
    this.now = { ...skies[name], ...change };
    this.stale = true;
  }
  /** The whole field anew: only when another sky is wanted. */
  #build() {
    const e = this.device.createCommandEncoder(),
      { P } = this,
      cells = [SX / 16, SY / 16, SX / 16];
    this.#run(e, P.shape, [this.F, this.noise.createView(), this.round, this.shape.createView()], [SX / 4, SY / 4, SX / 4]);
    this.#run(e, P.any, [this.shape.createView(), this.near[0]], cells);
    for (let i = 0; i < 40; i++) this.#run(e, P.spread, [this.near[i & 1], this.near[1 - (i & 1)]], cells);
    for (let i = 0; i < SLICES; i++) this.#light(e, i);
    this.device.queue.submit([e.finish()]);
    this.stale = false;
    this.fresh = true;
  }
  #light(e, i, stamps) {
    this.#run(e, this.P.light, [this.F, this.shape.createView(), this.slab, this.near[0], this.field.createView()], [SX / 4, SY / 4, SX / SLICES / 4], [this.first[i]], stamps);
  }
  /** How much of the sun reaches a place on the ground. */
  sunAt(wp, sunDir) {
    const { uLayer: L, uDrift: D } = this,
      rise = max(L.x.add(1).sub(wp.y), 0).div(max(sunDir.y, 0.05)),
      p = wp.add(sunDir.mul(rise)).toVar(),
      h = p.y.sub(L.x).div(L.y);
    const g = texture3D(this.tex, vec3(p.x.sub(D.x).div(L.z), h.clamp(0.008, 0.992), p.z.sub(D.y).div(L.z)), 0).g;
    return mix(float(1), exp(g.oneMinus().pow(2).mul(-22)), step(h, 1).mul(D.w)); // drops between here and the sun; through many, some light still comes
  }
  /** The sheet that lays the clouds over the mountains, inside the game's own picture, so that its smoothing and its lens see them too. */
  sheet() {
    const { terrain } = this,
      m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }),
      [right, up, ahead] = (this.uRay = [0, 1, 2].map(() => uniform(new THREE.Vector3()))),
      pack = (this.uPack = uniform(new THREE.Vector2())),
      ray = ahead.add(right.mul(screenUV.x.mul(2).sub(1))).sub(up.mul(screenUV.y.mul(2).sub(1))),
      places = this.places.sample(screenUV);
    const lay = Fn(() => {
      const c = this.picture.sample(screenUV).toVar(),
        w = places.toVar(),
        z = this.depthOf.load(ivec2(screenCoordinate.xy)).r,
        ground = z.greaterThan(0).select(pack.y.div(z.add(pack.x)).mul(length(ray)), float(1e6)),
        front = w.x,
        back = max(w.y.mul(2).sub(front), front.add(60)),
        share = ground.sub(front).div(back.sub(front)).clamp(0, 1).toVar(),
        thick = log(c.a.oneMinus().max(0.002)).negate(),
        a = exp(thick.mul(share).negate()).oneMinus(), // a slope in the middle of a cloud lies behind only half of it
        k = share.greaterThan(0.999).select(float(1), a.div(c.a.max(1e-4)).min(1)).toVar();
      c.a.mul(k).lessThan(0.002).discard();
      return c.mul(k);
    })().toVar();
    m.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    m.outputNode = lay;
    m.depthNode = pack.y.div(max(places.x, 1).div(length(ray))).sub(pack.x).clamp(0, 1);
    // A cloud that hides what is behind it moves by its own distance, not by that of the sky.
    const spot = cameraPosition.add(normalize(ray).mul(places.y)),
      move = terrain.velocity(spot, spot.sub(this.uMoved)).xy,
      hides = step(0.5, lay.a);
    m.mrtNode = mrt({ output: lay, velocity: vec4(move.mul(hides), 0, hides) });
    const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), { frustumCulled: false, renderOrder: 2.9 });
    mesh.onBeforeRender = () => this.draw(); // the ground's depth is there now, the picture is not yet begun on the chip
    return (this.mesh = mesh);
  }
  uMoved = uniform(new THREE.Vector3());
  uBefore = new THREE.Matrix4();
  /** Once a picture, before the mountains are drawn. */
  step(dt) {
    this.time += dt;
    this.moved = this.wind.map(v => v * dt);
    this.drift = this.drift.map((v, i) => v + this.moved[i]);
    this.uMoved.value.set(this.moved[0], 0, this.moved[1]);
    this.dirty = true;
    const { now: n } = this;
    this.uLayer.value.set(n.base, n.tall, TILE, 0);
    this.uDrift.value.set(this.drift[0] % TILE, this.drift[1] % TILE, 0, n.cover > 0 ? 1 : 0);
  }
  draw() {
    if (!this.dirty) return; // the picture is drawn in several passes, the clouds once
    const { cam, terrain, sky, renderer, device: d, now: n } = this,
      { backend } = renderer,
      depth = backend.get(this.depthOf.value)?.texture,
      heaven = backend.get(sky.texture)?.texture;
    if (!depth || !heaven) return;
    this.dirty = false;
    const w = Math.max(8, Math.round(depth.width * this.share)),
      h = Math.max(8, Math.round(depth.height * this.share)),
      { many } = this,
      tw = Math.ceil(w / many),
      th = Math.ceil(h / many),
      key = [w, h, many].join();
    if (this.key !== key) {
      this.key = key;
      for (const t of this.pics ?? []) t.destroy();
      const pic = (w, h) => d.createTexture({ size: [w, h], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.COPY_SRC | TU.COPY_DST });
      this.pics = [pic(tw, th), pic(tw, th), pic(w, h), pic(w, h), pic(w, h), pic(w, h)];
      this.views = this.pics.map(t => t.createView());
      for (const [node, t] of [[this.picture, 2], [this.places, 3]]) node.value = Object.assign(new THREE.ExternalTexture(this.pics[t]), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      this.fresh = true;
    }
    // which of the points of a square has its turn: far from the last one each time
    const turns = many === 1 ? [0] : many === 2 ? [0, 3, 1, 2] : many === 3 ? [0, 4, 8, 2, 3, 7, 1, 5, 6] : [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12],
      turn = turns[this.count % turns.length],
      E = cam.matrixWorld.elements,
      P = cam.projectionMatrix.elements,
      tan = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom,
      v = (i, k) => [E[i] * k, E[i + 1] * k, E[i + 2] * k],
      R = v(0, tan * cam.aspect),
      T = v(4, tan),
      A = v(8, -1),
      pack = [P[10], P[14]],
      s = terrain.sunColor.value,
      a = terrain.ambient.value,
      sd = terrain.sunDir.value,
      flat = new THREE.PerspectiveCamera(cam.fov, cam.aspect, 1, 90000), // without the tremble of the smoothing
      { fresh } = this;
    flat.projectionMatrix.set(1 / (tan * cam.aspect), 0, 0, 0, 0, 1 / tan, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0);
    const vp = flat.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
    if (fresh) this.uBefore.copy(vp);
    this.uRay[0].value.fromArray(R);
    this.uRay[1].value.fromArray(T);
    this.uRay[2].value.fromArray(A);
    this.uPack.value.fromArray(pack);
    const lum = 0.3 * a.r + 0.52 * a.g + 0.18 * a.b,
      grey = [a.r, a.g, a.b].map((c, i) => c * 0.85 + lum * 0.15 * [0.98, 1, 1.06][i]);
    d.queue.writeBuffer(this.F, 0, new Float32Array([
      ...cam.position.toArray(), this.time, ...R, tw, ...T, th, ...A, 90000,
      ...this.uBefore.elements, ...sd.toArray(), this.steps, s.r * this.glow, s.g * this.glow, s.b * this.glow, n.thick, ...grey, this.shine,
      n.base, n.tall, TILE, n.thick, this.drift[0] % TILE, this.drift[1] % TILE, n.torn, 1,
      ...pack, this.count % 1024, many, w, h, turn % many, Math.floor(turn / many), n.cover, n.flat, n.seed ?? 0.11, n.ice,
      terrain.air.value, terrain.pure.value, ...this.moved, n.soft, n.grow, fresh ? 1 : 0, 1]));
    this.uBefore.copy(vp);
    if (this.stale) this.#build();
    const e = d.createCommandEncoder(),
      [now, nowAt, out, outAt, was, wasAt] = this.views,
      time = this.clock && !this.clock.busy ? (a, b) => ({ querySet: this.clock.set, beginningOfPassWriteIndex: a, endOfPassWriteIndex: b }) : () => undefined;
    // The sun creeps: one slice a picture is enough. When somebody turns the sky by hand, the light must keep up.
    if (sd.distanceTo(this.lastSun) > 2e-5) this.hurry = SLICES;
    this.lastSun.copy(sd);
    const slices = this.hurry > 0 ? 12 : 1;
    for (let i = 0; i < slices; i++) this.#light(e, (this.slice = (this.slice + 1) % SLICES), i ? undefined : time(0, 1));
    this.hurry -= slices;
    this.#run(e, this.P.walk, [this.F, this.field.createView(), this.noise.createView(), this.slab, depth.createView({ aspect: 'depth-only' }), heaven.createView(), now, nowAt, this.round], [Math.ceil(tw / GROUP), Math.ceil(th / GROUP)], null, time(2, 3));
    this.#run(e, this.P.gather, [this.F, now, nowAt, was, wasAt, this.edge, out, outAt], [Math.ceil(w / GROUP), Math.ceil(h / GROUP)], null, time(4, 5));
    for (const i of [2, 3]) e.copyTextureToTexture({ texture: this.pics[i] }, { texture: this.pics[i + 2] }, [w, h]);
    const c = this.clock,
      ask = c && !c.busy;
    if (ask) {
      e.resolveQuerySet(c.set, 0, 6, c.buf, 0);
      e.copyBufferToBuffer(c.buf, 0, c.read, 0, 48);
    }
    d.queue.submit([e.finish()]);
    if (ask) {
      c.busy = true;
      c.read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigInt64Array(c.read.getMappedRange());
        this.ms = [0, 2, 4].map(i => Number(t[i + 1] - t[i]) / 1e6);
        c.read.unmap();
        c.busy = false;
      });
    }
    this.count++;
    this.fresh = false;
  }
}
