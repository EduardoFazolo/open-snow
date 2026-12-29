import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, exp, float, instanceIndex, int, ivec2, length, log, max, mrt, normalize, positionGeometry, sampler, screenCoordinate, screenUV, step, texture, uniform, vec2, vec4, wgslFn } from 'three/tsl';
import * as W from './clouds.wgsl.js';
import { belt } from '../mountain.js';
// Real clouds: a body of water drops over the mountains, to look at, to stand under and to fly through. A day of src/weather.js asks for them with `real`; on all other days nothing here
// runs. The high ice cloud stays the painted one of src/main.js.
const { SX, SY, NOISE, GROUP, LAND } = W,
  TILE = 32768, // metres after which the field repeats
  SLICES = 48, // of 8 cells: one gets its light anew every picture
  BANDS = 16, // of the ground's shade: one every picture
  FAR = 42000, // metres: beyond this only a thin strip of them would be left, that flickers; they dissolve on the way there
  TU = GPUTextureUsage,
  U = GPUBufferUsage,
  TURNS = { 1: [0], 2: [0, 3, 1, 2], 3: [0, 4, 8, 2, 3, 7, 1, 5, 6], 4: [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12] }; // which point of a square has its turn: far from the last one each time
/** Skies to choose from. base and tall in metres above the sea, cover 0..1, flat: 0 heaped, 1 a layer, thick: drops per metre, torn: how deep the edges are cut, grow: how high they pile. */
export const skies = {
  torn: { name: 'Torn cloud on the mountains', base: belt(1500), tall: 2900, cover: 0.52, flat: 0, thick: 0.045, torn: 0.9, soft: 0.75, glow: 1.3, grow: 1, hung: 1, wide: 40000 },
  fair: { name: 'Fair weather', base: belt(3300), tall: 1900, cover: 0.52, flat: 0, thick: 0.05, torn: 0.95, soft: 0.2, grow: 1.1 },
  sea: { name: 'Sea of clouds', base: belt(1000), tall: 900, cover: 0.92, flat: 1, thick: 0.045, torn: 0.5, soft: 0.7, grow: 1, silk: 0.4, glow: 1.45 },
  broken: { name: 'Broken deck', base: belt(3300), tall: 900, cover: 0.62, flat: 1, thick: 0.04, torn: 0.9, soft: 0.28, grow: 1 },
  towers: { name: 'Towers', base: belt(2700), tall: 4200, cover: 0.5, flat: 0, thick: 0.05, torn: 0.95, soft: 0.2, grow: 1.9 },
};
const shadeFn = wgslFn('fn cloudShadeOnLand(t: texture_2d<f32>, s: sampler, p: vec2<f32>) -> f32 { return mix(textureSampleLevel(t, s, clamp((p + 20000.0) / 40000.0, vec2<f32>(0.001), vec2<f32>(0.999)), 0.0).r, 1.0, smoothstep(17500.0, 19700.0, max(abs(p.x), abs(p.y)))); } // no streaks beyond the land');
export class Clouds {
  share = 0.5; // the cloud picture against the picture of the mountains, each way
  many = 3; // 2: every point is looked at anew every 4 pictures (flying), 3: every 9 (riding)
  steps = 140;
  wind = [7, 3]; // metres a second
  glow = 1.9; // how bright the lit side is
  shine = 0.05; // light the snow throws up at them
  drift = [0, 0];
  moved = [0, 0];
  time = 0;
  count = 0; // pictures
  slice = 0;
  band = 0;
  hurry = 0;
  here = 1; // how much sun comes through to the rider
  seen = 0; // how much of them is there, 0..1
  wanted = null;
  off = false; // checks and the flying page turn them off: they fade
  none = false; // checks: gone at once, nothing is worked out
  todo = []; // steps still to do until the wanted sky stands
  now = null;
  sunWas = new THREE.Vector3();
  before = new THREE.Matrix4();
  group = new THREE.Group();
  ms = null;
  constructor({ renderer, terrain, cam, sky, depth }) {
    const d = (this.device = renderer.backend.device),
      small = (format = 'rgba16float') => d.createTexture({ size: [1, 1], format, usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    Object.assign(this, { renderer, terrain, cam, sky, depthOf: depth });
    this.on = uniform(0);
    this.uRay = [0, 1, 2].map(() => uniform(new THREE.Vector3()));
    this.uPack = uniform(new THREE.Vector2());
    this.uMoved = uniform(new THREE.Vector3());
    this.uTurn = uniform(0); // which of the two sheets is seen
    this.uTiles = uniform(new THREE.Vector3(1, 1, 1)); // how many side by side, and the cloud picture's size
    this.shade = d.createTexture({ size: [LAND, LAND], format: 'rgba8unorm', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.COPY_SRC });
    const shade = Object.assign(new THREE.ExternalTexture(this.shade), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), // brings no sampler of its own
      on = this.on;
    /** Everything that asks terrain.sunlit, asks this too: snow, trees, houses, flying powder. */
    terrain.overcast = p => {
      const o = float(1).toVar();
      If(on.greaterThan(0), () => {
        o.assign(shadeFn({ t: texture(shade), s: sampler(texture(terrain.wideTex)), p }).mul(on).add(on.oneMinus()));
      });
      return o;
    };
    this.sheets = [0, 1].map(() => this.#sheet(small));
    /** How much of something so many metres away comes through the clouds before it: for thin things drawn after them (src/thin.js). */
    terrain.clearTo = far => {
      const o = float(1).toVar();
      If(on.greaterThan(0), () => {
        const look = s => { const w = s.far.sample(screenUV).level(0).toVar(), back = max(w.y.mul(2).sub(w.x), w.x.add(60)); o.assign(s.picture.sample(screenUV).level(0).a.oneMinus().clamp(0.002, 1).pow(far.sub(w.x).div(back.sub(w.x)).clamp(0, 1))); };
        If(this.uTurn.equal(0), () => look(this.sheets[0])).Else(() => look(this.sheets[1]));
      });
      return o;
    };
    this.group.add(...this.sheets.map(s => s.mesh));
    this.F = d.createBuffer({ size: 320, usage: U.UNIFORM | U.COPY_DST });
    const each = (n, k) => Array.from({ length: n }, (_, i) => { const b = d.createBuffer({ size: 16, usage: U.UNIFORM, mappedAtCreation: true }); new Uint32Array(b.getMappedRange()).set([i * k, 0, 0, 0]); b.unmap(); return b; });
    this.first = each(SLICES, SX / SLICES);
    const pipe = async ([k, code]) => {
      const module = d.createShaderModule({ label: k, code });
      module.getCompilationInfo().then(i => i.messages.forEach(m => m.type === 'error' && console.error('clouds', k, m.lineNum, m.message)));
      return [k, await d.createComputePipelineAsync({ label: k, layout: 'auto', compute: { module } })];
    };
    this.ready = Promise.all([...['noise', 'smaller', 'crest', 'shape', 'light', 'land', 'walk', 'gather'].map(k => [k, W[k]]), ['any', W.reach[0]], ['spread', W.reach[1]]].map(pipe)).then(all => (this.P = Object.fromEntries(all)));
    if (d.features.has('timestamp-query')) this.clock = { set: d.createQuerySet({ type: 'timestamp', count: 2 }), buf: d.createBuffer({ size: 16, usage: U.QUERY_RESOLVE | U.COPY_SRC }), read: d.createBuffer({ size: 16, usage: U.COPY_DST | U.MAP_READ }) };
    this.spot = d.createBuffer({ size: 256, usage: U.COPY_DST | U.MAP_READ });
  }
  /** The large maps, made when the first sky with clouds is wanted. */
  #room() {
    if (this.noise) return;
    const d = this.device,
      vol = (n, mips = 1) => d.createTexture({ size: n, dimension: '3d', format: 'rgba8unorm', mipLevelCount: mips, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING }),
      repeat = (v, mipmapFilter = 'linear') => d.createSampler({ addressModeU: 'repeat', addressModeV: v, addressModeW: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter });
    this.noise = vol([NOISE, NOISE, NOISE], 7);
    this.shape = vol([SX, SY, SX]);
    this.field = vol([SX, SY, SX]);
    this.V = { noise: this.noise.createView(), shape: this.shape.createView(), field: this.field.createView(), shade: this.shade.createView() };
    this.round = repeat('repeat');
    this.slab = repeat('clamp-to-edge');
    this.edge = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.near = [0, 1].map(() => d.createBuffer({ size: (SX / 4) * (SY / 4) * (SX / 4) * 4, usage: U.STORAGE }));
    this.V.crests = d.createTexture({ size: [SX, SX], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING }).createView();
    this.todo.push(p => this.#run(p, 'crest', [this.renderer.backend.get(this.terrain.peakTex).texture.createView(), this.V.crests], [SX / 8, SX / 8]));
    this.todo.push(p => {
      const level = i => this.noise.createView({ baseMipLevel: i, mipLevelCount: 1 });
      this.#run(p, 'noise', [level(0)], Array(3).fill(NOISE / 4));
      for (let i = 1; i < 7; i++) this.#run(p, 'smaller', [level(i - 1), level(i)], Array(3).fill(Math.ceil((NOISE >> i) / 4)));
    });
  }
  #run(p, name, list, size, more) {
    const pipe = this.P[name],
      bind = (list, group) => this.device.createBindGroup({ layout: pipe.getBindGroupLayout(group), entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
    p.setPipeline(pipe);
    p.setBindGroup(0, bind(list, 0));
    if (more) p.setBindGroup(1, bind([more], 1));
    p.dispatchWorkgroups(...size);
  }
  /** sky: the name of one of `skies`, or null for none. change: anything of it that shall be different. The old one goes, the new one is made in small steps and comes. */
  choose(sky, change = {}) {
    const next = skies[sky] ? { ...skies[sky], ...change, sky } : null;
    if (JSON.stringify(next) !== JSON.stringify(this.wanted)) this.wanted = next;
  }
  #begin() {
    this.now = this.wanted;
    this.todo = [];
    if (!this.now) return;
    this.#room();
    const cells = [SX / 16, SY / 16, SX / 16];
    for (let i = 0; i < SLICES; i++) this.todo.push(p => this.#run(p, 'shape', [this.F, this.V.noise, this.round, this.V.shape, this.V.crests], [SX / 4, SY / 4, SX / SLICES / 4], this.first[i]));
    this.todo.push(p => {
      this.#run(p, 'any', [this.V.shape, this.near[0]], cells);
    });
    for (let i = 0; i < 40; i += 8) this.todo.push(p => { for (let k = i; k < i + 8; k++) this.#run(p, 'spread', [this.near[k & 1], this.near[1 - (k & 1)]], cells); });
    for (let i = 0; i < SLICES; i += 2) this.todo.push(p => { for (let k = 0; k < 2; k++) this.#light(p, i + k); });
    for (let i = 0; i < BANDS; i += 2) this.todo.push(p => { for (let k = 0; k < 2; k++) this.#land(p, i + k); });
  }
  #light(p, i) {
    this.#run(p, 'light', [this.F, this.V.shape, this.slab, this.near[0], this.V.field], [SX / 4, SY / 4, SX / SLICES / 4], this.first[i]);
  }
  #land(p, i) {
    this.#run(p, 'land', [this.F, this.V.field, this.slab, this.renderer.backend.get(this.terrain.peakTex).texture.createView(), this.V.shade], [LAND / 8, LAND / 8 / BANDS], this.first[i]);
  }
  /** The sheet that lays the clouds over the mountains, inside the game's own picture, so that its smoothing and its lens see them too. It is cut into squares; those without cloud are not drawn. */
  #sheet(small) {
    const { terrain } = this,
      m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }),
      [right, up, ahead] = this.uRay,
      pack = this.uPack,
      picture = texture(new THREE.ExternalTexture(small())),
      far = texture(new THREE.ExternalTexture(small())),
      tile = texture(new THREE.ExternalTexture(small('rgba8unorm'))),
      ray = ahead.add(right.mul(screenUV.x.mul(2).sub(1))).sub(up.mul(screenUV.y.mul(2).sub(1))),
      places = far.sample(screenUV);
    const lay = Fn(() => {
      const c = picture.sample(screenUV).mul(1.015).min(vec4(1e4, 1e4, 1e4, 1)).toVar(), // truly shut where it is thick: the sun is so bright that a hundredth of it still shows as a dot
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
    m.vertexNode = Fn(() => {
      const wide = int(this.uTiles.x),
        at = ivec2(int(instanceIndex).mod(wide), int(instanceIndex).div(wide)).toVar(),
        uv = vec2(at).add(positionGeometry.xy.add(0.5)).mul(GROUP).div(this.uTiles.yz).min(1),
        some = tile.load(at).r;
      return some.greaterThan(0.5).select(vec4(uv.x.mul(2).sub(1), uv.y.mul(-2).add(1), 0.5, 1), vec4(3, 3, 0.5, 1));
    })();
    m.outputNode = lay;
    m.depthNode = pack.y.div(max(places.x, 1).div(length(ray))).sub(pack.x).clamp(0, 1);
    // A cloud that hides what is behind it moves by its own distance, not by that of the sky.
    const spot = cameraPosition.add(normalize(ray).mul(places.y)),
      move = terrain.velocity(spot, spot.sub(this.uMoved)).xy,
      hides = step(0.5, lay.a);
    m.mrtNode = mrt({ output: lay, velocity: vec4(move.mul(hides), 0, hides) });
    const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m), { frustumCulled: false, renderOrder: 2.9, visible: false });
    mesh.onBeforeRender = () => this.draw(); // the ground's depth is there now, the picture is not yet begun on the chip
    return { mesh, picture, far, tile };
  }
  /** Time goes by: they drift. */
  pass(dt) {
    this.time += dt;
    this.fade = (this.fade ?? 0) + dt;
    if (this.now?.hung) return this.drift.fill(0); // it stays where the mountain makes it
    this.moved = this.moved.map((v, i) => v + this.wind[i] * dt);
    this.drift = this.drift.map((v, i) => (v + this.wind[i] * dt) % TILE);
  }
  /** Once a picture, before anything of it is drawn. */
  step() {
    const { sheets } = this,
      stay = this.now === this.wanted,
      goal = stay && this.now && !this.todo.length && !this.off ? 1 : 0,
      most = this.count ? (this.fade ?? 0) / (goal ? 0.8 : 0.3) : 1; // the very first sky is simply there
    this.fade = 0;
    if (!stay && (this.seen <= 0 || !this.now)) this.#begin();
    this.seen += Math.min(Math.max(goal - this.seen, -most), most);
    this.on.value = this.seen;
    this.dirty = !!this.now;
    if (this.none) {
      this.on.value = 0;
      this.dirty = false;
    }
    const turn = (this.uTurn.value = this.count & 1);
    sheets.forEach((s, i) => (s.mesh.visible = !!this.now && !this.none && i === turn));
    this.uMoved.value.set(this.moved[0], 0, this.moved[1]);
  }
  #pictures(depth) {
    const { many, device: d } = this,
      w = Math.max(8, Math.round(depth.width * this.share)),
      h = Math.max(8, Math.round(depth.height * this.share)),
      tw = Math.ceil(w / many),
      th = Math.ceil(h / many),
      key = [w, h, many].join();
    if (this.key === key) return this.size;
    this.key = key;
    for (const t of this.pics ?? []) t.destroy();
    const pic = (w, h, format = 'rgba16float') => d.createTexture({ size: [w, h], format, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING }),
      [cols, rows] = [w, h].map(n => Math.ceil(n / GROUP));
    this.pics = [pic(tw, th), pic(tw, th), ...[0, 1].flatMap(() => [pic(w, h), pic(w, h), pic(cols, rows, 'rgba8unorm')])];
    this.views = this.pics.map(t => t.createView());
    this.sheets.forEach((s, i) => {
      [s.picture, s.far, s.tile].forEach((node, k) => (node.value = Object.assign(new THREE.ExternalTexture(this.pics[2 + i * 3 + k]), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })));
      s.mesh.count = cols * rows;
    });
    this.uTiles.value.set(cols, w, h);
    this.fresh = true;
    return (this.size = { w, h, tw, th, cols, rows });
  }
  draw() {
    if (!this.dirty || !this.P) return; // the picture is drawn in several passes, the clouds once
    const { cam, terrain, sky, renderer, device: d, now: n, many } = this,
      { backend } = renderer,
      depth = backend.get(this.depthOf.value)?.texture,
      heaven = backend.get(sky.texture)?.texture;
    if (!depth || !heaven) return;
    this.dirty = false;
    const { w, h, tw, th, cols, rows } = this.#pictures(depth),
      turn = TURNS[many][this.count % (many * many)],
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
      { fresh } = this,
      G = n.glow ?? this.glow,
      white = 0.3 * s.r + 0.52 * s.g + 0.18 * s.b,
      lit = [s.r, s.g, s.b].map(c => (c + (white - c) * (n.hung || n.silk ? 0.65 * Math.min(Math.max(sd.y / 0.3, 0), 1) : 0)) * G), // in the films they are white beside the warm snow, their shade is blue; a low sun colours them
      cool = n.hung || n.silk ? [0.98, 1.08, 1.2] : [1, 1, 1],
      vp = new THREE.Matrix4().set(1 / (tan * cam.aspect), 0, 0, 0, 0, 1 / tan, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0).multiply(cam.matrixWorldInverse); // without the tremble of the smoothing
    if (fresh) this.before.copy(vp);
    [R, T, A].forEach((e, i) => this.uRay[i].value.fromArray(e));
    this.uPack.value.fromArray(pack);
    const lum = 0.3 * a.r + 0.52 * a.g + 0.18 * a.b,
      grey = [a.r, a.g, a.b].map((c, i) => c * 0.85 + lum * 0.15 * [0.98, 1, 1.06][i]);
    d.queue.writeBuffer(this.F, 0, new Float32Array([
      ...cam.position.toArray(), this.time, ...R, tw, ...T, th, ...A, FAR,
      ...this.before.elements, ...sd.toArray(), this.steps, ...lit, this.seen, ...grey.map((c, i) => c * cool[i]), this.shine,
      n.base, n.tall, n.wide ?? TILE, n.thick, ...this.drift, n.torn, 1,
      ...pack, this.count % 1024, many, w, h, turn % many, Math.floor(turn / many), n.cover, n.flat, n.seed ?? 0.11, n.hung ?? n.silk ?? 0,
      terrain.air.value, terrain.pure.value, ...this.moved, n.soft, n.grow, fresh ? 1 : 0, 1]));
    this.moved = [0, 0];
    this.before.copy(vp);
    // A new sky is made in small steps (below), all of them at once only behind the loading screen: there each is a piece of its own, or a phone takes the chip for hung (src/onesend.js).
    if (!this.count) for (const job of this.todo.splice(0)) {
      const e = d.createCommandEncoder(), p = e.beginComputePass();
      job(p);
      p.end();
      d.queue.submit([e.finish()]);
    }
    const { V, first } = this,
      e = d.createCommandEncoder(),
      c = this.clock,
      ask = this.clocked && c && !c.busy, // only while a tool wants `ms`
      p = e.beginComputePass(ask ? { label: 'clouds', timestampWrites: { querySet: c.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : { label: 'clouds' });
    const making = !this.count || this.todo.length > 0;
    for (const job of this.todo.splice(0, 1)) job(p); // one a picture, before anything of it is seen: eight at a time took 10 ms
    // The sun creeps: one slice a picture is enough. When somebody turns the sky by hand, the light must keep up.
    if (!making) {
      if (sd.distanceTo(this.sunWas) > 2e-5) this.hurry = SLICES;
      this.sunWas.copy(sd);
      const many = this.hurry > 0;
      for (let i = many ? 12 : 1; i > 0; i--) this.#light(p, (this.slice = (this.slice + 1) % SLICES));
      for (let i = many ? 4 : 1; i > 0; i--) this.#land(p, (this.band = (this.band + 1) % BANDS));
      if (many) this.hurry -= 12;
    }
    const mine = 2 + (this.count & 1) * 3,
      last = 2 + (1 - (this.count & 1)) * 3,
      I = this.views;
    this.#run(p, 'walk', [this.F, V.field, V.noise, this.slab, depth.createView({ aspect: 'depth-only' }), heaven.createView(), I[0], I[1], this.round], [Math.ceil(tw / GROUP), Math.ceil(th / GROUP)]);
    this.#run(p, 'gather', [this.F, I[0], I[1], I[last], I[last + 1], this.edge, I[mine], I[mine + 1], I[mine + 2]], [cols, rows]);
    p.end();
    if (ask) {
      e.resolveQuerySet(c.set, 0, 2, c.buf, 0);
      e.copyBufferToBuffer(c.buf, 0, c.read, 0, 16);
    }
    const look = !this.asking && this.count % 5 === 0;
    if (look) {
      const at = terrain.rider.value,
        x = Math.min(Math.max(Math.floor(((at.x + 20000) / 40000) * LAND), 0), LAND - 1),
        y = Math.min(Math.max(Math.floor((((at.z ?? at.y) + 20000) / 40000) * LAND), 0), LAND - 1);
      e.copyTextureToBuffer({ texture: this.shade, origin: [x, y] }, { buffer: this.spot, bytesPerRow: 256 }, [1, 1]);
    }
    d.queue.submit([e.finish()]);
    if (ask) {
      c.busy = true;
      c.read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigInt64Array(c.read.getMappedRange());
        this.ms = Number(t[1] - t[0]) / 1e6;
        c.read.unmap();
        c.busy = false;
      });
    }
    if (look) {
      this.asking = true;
      this.spot.mapAsync(GPUMapMode.READ).then(() => {
        this.under = new Uint8Array(this.spot.getMappedRange())[0] / 255;
        this.spot.unmap();
        this.asking = false;
      });
    }
    this.count++;
    this.fresh = false;
  }
  /** Sunlight that comes through to the rider, 0..1. */
  through(dt) {
    const goal = 1 + ((this.under ?? 1) - 1) * this.seen;
    return (this.here += (goal - this.here) * (1 - Math.exp(-dt * 5)));
  }
}
