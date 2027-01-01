import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, float, instanceIndex, int, ivec2, length, max, min, mrt, normalize, positionGeometry, sampler, screenCoordinate, screenUV, step, texture, uniform, uniformArray, varying, vec2, vec4, wgslFn } from 'three/tsl';
import * as W from './clouds.wgsl.js';
import { Heaps } from './heaps.js';
import { lie } from './forms.js';
import { air } from '../mountain.js';
// Real clouds: a body of water drops over the mountains, to look at, to stand under and to fly through. A day of src/weather.js asks for them with `real`; on all other days nothing here
// runs. The high ice cloud stays the painted one of src/main.js. What they are made of and how they are lit: heaps.js; here they drift, come and go, and are laid over the mountains.
const { GROUP, LAND } = W,
  TILE = 32768, // metres after which the field repeats
  FAR = 42000, // metres: beyond this only a thin strip of them would be left, that flickers; they dissolve on the way there
  TU = GPUTextureUsage,
  U = GPUBufferUsage,
  LOOKS = 30, // walks a second are enough: on a quick machine the pictures between only move the last one along with the camera
  WIDER = 1.05, // the cloud picture reaches this much further than the screen, so that what turns into sight meanwhile is there
  TURNS = { 1: [0], 2: [0, 3, 1, 2], 3: [0, 4, 8, 2, 3, 7, 1, 5, 6] }; // which point of a square has its turn: far from the last one each time
/** Skies to choose from. over: what this mountain is like (forms.js). foot, base and tall in metres above the sea, wide and scale in metres, thick: drops per kilometre of the lab, torn: how deep the edges are eaten. */
export const skies = {
  // Never lower than the highest place somebody rides, or he stands in it.
  heaps: ({ top, here }) => { const foot = Math.max(air(3760), top + 203); return { name: 'Heaped clouds', heaps: 'heaped', here, base: foot - 220, foot, tall: 3800, wide: TILE, scale: 800, thick: 36, torn: 1.38, seed: 5, shapes: 3 }; },
  // It fills the valleys below the lowest runs. Far from them it may rise until the valleys there are full too.
  deck: ({ low, valleys }) => { const foot = low - 596; return { name: 'Sea of clouds', heaps: 'sea', base: foot - 130, foot, tall: 1700, wide: TILE, scale: 450, thick: 34, torn: 1.38, bright: 0.74, still: 1, swell: Math.min(Math.max((valleys + 312 - foot) / 450 - 1.18, 0.4), 1.6) }; },
};
const BEFORE = `fn cloudBefore(d: f32, p: vec4<f32>, a: f32) -> f32 {
    let n = -log(vec3<f32>(1.0) - clamp(p.yzw, vec3<f32>(0.0), vec3<f32>(0.997))); if (d < 60.0) { return 1.0 - exp(-n.x * d * d / 3600.0); } if (d < 200.0) { return 1.0 - exp(-mix(n.x, n.y, (d - 60.0) / 140.0)); }
    if (d < 600.0) { return 1.0 - exp(-mix(n.y, n.z, (d - 200.0) / 400.0)); } let e = max(p.x, 700.0); return mix(p.w, a, clamp((d - e * 0.86) / (e * 0.14), 0.0, 1.0)); }`;
// How much of a cloud lies before a distance. p: how far off it is, and how much of it lies before 60, 200 and 600 metres. a: all of it.
const beforeFn = wgslFn(BEFORE);
/** Where a point of the screen lies in the cloud picture. */
const within = () => screenUV.sub(0.5).div(WIDER).add(0.5);
// How much of it lies between two distances (`cut`), but no further than the ground. Never more than all of it: what lies near is forgotten more slowly than the picture, and mist that was long gone flashed up grey.
const betweenFn = wgslFn(`fn cloudBetween(cut: vec2<f32>, ground: f32, p: vec4<f32>, a: f32) -> f32 { let all = min(cloudBefore(min(cut.y, ground), p, a), a); if (cut.x <= 0.0) { return all; } return clamp(1.0 - (1.0 - all) / max(1.0 - min(cloudBefore(min(cut.x, ground), p, a), a), 1e-3), 0.0, 1.0); }\n${BEFORE}`);
const CUTS = [600, 360, 220, 140, 85, 45, 20, 0]; // metres: where he stands in a cloud it is laid in slices between these, the far ones first, so that every tree, house and person goes into it by its own distance
export const shadeFn = wgslFn('fn cloudShadeOnLand(t: texture_2d<f32>, s: sampler, p: vec2<f32>) -> f32 { return mix(textureSampleLevel(t, s, clamp((p + 20000.0) / 40000.0, vec2<f32>(0.001), vec2<f32>(0.999)), 0.0).r, 1.0, smoothstep(17500.0, 19700.0, max(abs(p.x), abs(p.y)))); } // no streaks beyond the land');
export class Clouds {
  share = 0.68; // the cloud picture against the picture of the mountains, each way
  many = 3; // 2: every point is looked at anew every 4 pictures (flying), 3: every 9 (riding)
  steps = 140;
  wind = [7, 3]; // metres a second
  drift = [0, 0];
  moved = [0, 0]; // how far they drifted since the last picture
  gone = [0, 0]; // and since the last one that was looked at
  time = 0;
  count = 0; // pictures
  slice = 0;
  band = 0;
  hurry = 0;
  walks = 0;
  owed = 1; // walks that are due
  kept = 0; // which of the two pictures is the last one that was looked at
  here = 1; // how much sun comes through to the eye: riding that is where he is, on the title and in the air it is not the ground under him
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
  /** light: the sun and the air's light on them and how far the eye stands open. camera: how a finished picture is made of light, to be undone (heaps.js). */
  constructor({ renderer, terrain, cam, sky, depth, ground, data, light, camera }) {
    const d = (this.device = renderer.backend.device),
      small = (format = 'rgba16float') => d.createTexture({ size: [1, 1], format, usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    Object.assign(this, { renderer, terrain, cam, sky, depthOf: depth, light });
    this.on = uniform(0);
    this.uRay = [0, 1, 2].map(() => uniform(new THREE.Vector3()));
    this.uPack = uniform(new THREE.Vector2());
    this.uMoved = uniform(new THREE.Vector3());
    this.uTurn = uniform(0); // which of the two sheets is seen
    this.uTiles = uniform(new THREE.Vector4(1, 1, 1, 1)); // how many side by side, the cloud picture's size, how many in all
    this.uAmong = uniform(0); // 1: he is where the clouds are
    this.cuts = uniformArray(CUTS, 'float');
    this.shade = d.createTexture({ size: [LAND, LAND], format: 'rgba8unorm', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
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
        const look = s => o.assign(beforeFn({ d: far, p: s.far.sample(within()).level(0), a: s.picture.sample(within()).level(0).a }).oneMinus());
        If(this.uTurn.equal(0), () => look(this.sheets[0])).Else(() => look(this.sheets[1]));
      });
      return o;
    };
    this.group.add(...this.sheets.map(s => s.mesh));
    this.edge = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.F = d.createBuffer({ size: 208, usage: U.UNIFORM | U.COPY_DST });
    this.over = lie(ground, data, TILE);
    this.heaps = new Heaps({ device: d, camera, clear: this.over.clear, run: (...a) => this.#run(...a), view: { F: this.F, shade: this.shade.createView(), peak: () => this.renderer.backend.get(this.terrain.peakTex).texture.createView() } });
    const pipe = async k => {
      const module = d.createShaderModule({ label: `clouds ${k}`, code: W[k] });
      module.getCompilationInfo().then(i => i.messages.forEach(m => m.type === 'error' && console.error('clouds', k, m.lineNum, m.message)));
      return d.createComputePipelineAsync({ label: `clouds ${k}`, layout: 'auto', compute: { module } });
    };
    this.ready = Promise.all([this.heaps.ready, ...['smaller', 'gather', 'between'].map(async k => ((this.P ??= {})[k] = await pipe(k)))]).then(() => (this.made = true));
    if (d.features.has('timestamp-query')) this.clock = { set: d.createQuerySet({ type: 'timestamp', count: 2 }), buf: d.createBuffer({ size: 16, usage: U.QUERY_RESOLVE | U.COPY_SRC }), read: d.createBuffer({ size: 16, usage: U.COPY_DST | U.MAP_READ }) };
    this.told = d.createBuffer({ size: 4, usage: U.STORAGE | U.COPY_SRC });
    this.spot = d.createBuffer({ size: 4, usage: U.COPY_DST | U.MAP_READ });
  }
  /** How fine they are drawn, for src/graphics.js. */
  level(step) {
    this.off = step === 'off';
    [this.share, this.steps] = { off: [0.35, 80], low: [0.35, 80], medium: [0.5, 110], ultra: [0.68, 140] }[step];
  }
  #run(p, pipe, list, size, more) {
    const bind = (list, group) => this.device.createBindGroup({ layout: pipe.getBindGroupLayout(group), entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });
    p.setPipeline(pipe);
    p.setBindGroup(0, bind(list, 0));
    if (more) p.setBindGroup(1, bind([more], 1));
    p.dispatchWorkgroups(...size);
  }
  /** sky: the name of one of `skies`, or null for none. change: anything of it that shall be different. The old one goes, the new one is made in small steps and comes. */
  choose(sky, change = {}) {
    const next = skies[sky] ? { ...skies[sky](this.over), ...change, sky } : null;
    if (JSON.stringify(next) !== JSON.stringify(this.wanted)) this.wanted = next;
  }
  #begin() {
    this.now = this.wanted;
    this.heaps.leave();
    this.todo = this.now ? this.heaps.begin(this.now, this.P.smaller) : [];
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
      places = far.sample(within()),
      wide = int(this.uTiles.x),
      squares = int(this.uTiles.w),
      one = int(instanceIndex).mod(squares),
      slice = int(instanceIndex).div(squares),
      at = ivec2(one.mod(wide), one.div(wide)),
      cut = varying(slice.equal(0).select(vec2(this.uAmong.mul(CUTS[0]), 1e6), vec2(this.cuts.element(slice), this.cuts.element(slice.sub(1).max(0))))), // from where to where
      c = picture.sample(within()).mul(1.015).min(vec4(1e4, 1e4, 1e4, 1)).toVar(), // truly shut where it is thick: the sun is so bright that a hundredth of it still shows as a dot
      z = this.depthOf.load(ivec2(screenCoordinate.xy)).r.toVar(),
      off = z.greaterThan(0).select(pack.y.div(z.add(pack.x)).mul(length(ray)), float(1e6)).toVar(),
      whole = betweenFn({ cut, ground: off, p: places, a: c.a }).toVar(), // a slope in the middle of a cloud lies behind only a part of it
      far_ = cut.y.greaterThan(1e5).select(max(places.x, cut.x), min(cut.x.add(cut.y).mul(0.5), off.mul(0.99))).toVar(),
      lay = Fn(() => {
        whole.lessThan(0.002).discard();
        return c.mul(whole.div(c.a.max(1e-4)));
      })().toVar();
    m.vertexNode = Fn(() => {
      const uv = vec2(at).add(positionGeometry.xy.add(0.5)).mul(GROUP).div(this.uTiles.yz).min(1),
        some = tile.load(at);
      return slice.greaterThan(0).select(some.g, some.r).greaterThan(0.5).select(vec4(uv.x.mul(2).sub(1).mul(WIDER), uv.y.mul(-2).add(1).mul(WIDER), 0.5, 1), vec4(3, 3, 0.5, 1));
    })();
    m.outputNode = lay;
    m.depthNode = pack.y.div(max(far_, 1).div(length(ray))).sub(pack.x).clamp(0, 1);
    // A cloud that hides what is behind it moves by its own distance, not by that of the sky.
    const spot = cameraPosition.add(normalize(ray).mul(min(far_, off))),
      hides = step(0.5, whole);
    m.mrtNode = mrt({ output: lay, velocity: vec4(terrain.velocity(spot, spot.sub(this.uMoved)).xy.mul(hides), 0, hides) });
    const mesh = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m), { frustumCulled: false, renderOrder: 2.9, visible: false });
    mesh.onBeforeRender = () => this.draw(); // the ground's depth is there now, the picture is not yet begun on the chip
    return { mesh, picture, far, tile };
  }
  /** Time goes by: they drift. */
  pass(dt) {
    this.time += dt;
    this.fade = (this.fade ?? 0) + dt;
    if (this.now?.still) return this.drift.fill(0); // it lies where the valleys hold it
    for (const m of [this.moved, this.gone]) m.forEach((v, i) => (m[i] = v + this.wind[i] * dt));
    this.drift = this.drift.map((v, i) => v + this.wind[i] * dt);
  }
  /** Once a picture, before anything of it is drawn. */
  step() {
    const stay = this.now === this.wanted,
      goal = stay && this.now && !this.todo.length && !this.off ? 1 : 0,
      most = this.count ? (this.fade ?? 0) / (goal ? 0.8 : 0.3) : 1; // the very first sky is simply there
    this.fade = 0;
    if (!stay && (this.seen <= 0 || !this.now)) this.#begin();
    this.atOnce ??= this.todo.length > 0; // only the sky of the very first picture, made behind the loading screen. One that is chosen later, on a ride begun without clouds, held the picture for a third of a second
    this.seen += Math.min(Math.max(goal - this.seen, -most), most);
    this.on.value = this.none ? 0 : this.seen;
    this.dirty = !!this.now && !this.none;
    this.uAmong.value = +!!(this.now && this.heaps.among(this.now, this.cam.position));
    this.uMoved.value.set(this.moved[0], 0, this.moved[1]);
    this.select();
  }
  select() {
    const turn = (this.uTurn.value = 1 - this.kept);
    this.sheets.forEach((s, i) => ((s.mesh.visible = !!s.mesh.userData.held || (this.dirty && i === turn)), (s.mesh.count = this.uTiles.value.w * (this.uAmong.value ? CUTS.length : 1))));
  }
  #pictures(depth) {
    const { many, device: d } = this,
      w = Math.max(8, Math.round(depth.width * this.share * WIDER)),
      h = Math.max(8, Math.round(depth.height * this.share * WIDER)),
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
    });
    this.uTiles.value.set(cols, w, h, cols * rows);
    this.fresh = true;
    return (this.size = { w, h, tw, th, cols, rows });
  }
  draw() {
    if (!this.dirty || !this.made) return; // the picture is drawn in several passes, the clouds once
    const { cam, terrain, sky, renderer, device: d, now: n, many, heaps: H } = this,
      { backend } = renderer,
      depth = backend.get(this.depthOf.value)?.texture,
      heaven = backend.get(sky.texture)?.texture;
    if (!depth || !heaven) return;
    this.dirty = false;
    const { w, h, tw, th, cols, rows } = this.#pictures(depth),
      E = cam.matrixWorld.elements,
      P = cam.projectionMatrix.elements,
      tan = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom,
      v = (i, k) => [E[i] * k, E[i + 1] * k, E[i + 2] * k],
      rays = [v(0, tan * cam.aspect), v(4, tan), v(8, -1)],
      pack = [P[10], P[14]],
      sd = terrain.sunDir.value,
      { fresh } = this,
      now = cam.pictureTime ?? performance.now(),
      x = cam.shiftX ?? 0, y = cam.shiftY ?? 0,
      vp = new THREE.Matrix4().set(1 / (tan * cam.aspect * WIDER), 0, x / WIDER, 0, 0, 1 / (tan * WIDER), y / WIDER, 0, 0, 0, 0, 1, 0, 0, -1, 0).multiply(cam.matrixWorldInverse); // without the tremble of the smoothing
    if (x || y) for (let i = 0; i < 3; i++) rays[2][i] += rays[0][i] * x + rays[1][i] * y;
    if (fresh) this.before.copy(vp);
    const swung = !this.stood || this.stood.distanceTo(cam.position) > 10 || [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([x, y]) => {
      const c = new THREE.Vector4(...[0, 1, 2].map(i => rays[2][i] + rays[0][i] * x + rays[1][i] * y), 0).applyMatrix4(this.before);
      return c.w <= 0 || Math.abs(c.x) > c.w || Math.abs(c.y) > c.w; // a corner of the screen lies outside what was looked at
    });
    this.owed = Math.min(this.owed + ((now - (this.last ?? 0)) / 1000) * LOOKS, 2);
    this.last = now;
    const walks = fresh || swung || this.uAmong.value > 0 || this.owed >= 1; // inside cloud all is near and changes from picture to picture
    if (walks) (this.owed = Math.max(this.owed - 1, 0)), this.walks++, (this.stood = cam.position.clone());
    const turn = TURNS[many][this.walks % (many * many)];
    rays.forEach((e, i) => this.uRay[i].value.fromArray(e));
    this.uPack.value.fromArray(pack);
    d.queue.writeBuffer(this.F, 0, new Float32Array([
      ...cam.position.toArray(), this.seen, ...rays[0].map(v => v * WIDER), tw, ...rays[1].map(v => v * WIDER), th, ...rays[2], FAR,
      ...this.before.elements, ...sd.toArray(), this.steps,
      ...pack, this.walks % 1024, many, w, h, turn % many, Math.floor(turn / many),
      terrain.air.value, terrain.pure.value, ...this.gone, +fresh, WIDER, 0, 0]));
    if (!cam.secondEye) H.tell(n, { sun: sd, ...this.light(), time: this.time, drift: this.drift });
    this.moved.fill(0);
    if (walks) this.gone.fill(0), this.before.copy(vp);
    // A new sky is made in small steps (below), all of them at once only behind the loading screen: there each is a piece of its own, or a phone takes the chip for hung (src/onesend.js).
    const { atOnce } = this;
    this.atOnce = false;
    if (atOnce) for (const job of this.todo.splice(0)) {
      const e = d.createCommandEncoder(), p = e.beginComputePass();
      job(p);
      p.end();
      d.queue.submit([e.finish()]);
    }
    const e = d.createCommandEncoder(),
      c = this.clock,
      ask = this.clocked && c && !c.busy, // only while a tool wants `ms`
      p = e.beginComputePass(ask ? { label: 'clouds', timestampWrites: { querySet: c.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } } : { label: 'clouds' }),
      making = atOnce || this.todo.length > 0;
    if (!cam.secondEye) for (const job of this.todo.splice(0, 1)) job(p); // one a picture, before anything of it is seen
    // The sun creeps: one slice every fourth picture is enough, and one band of the ground's shade every second. When somebody turns the sky by hand, the light must keep up.
    if (!making && !cam.secondEye) {
      if (sd.distanceTo(this.sunWas) > 2e-5) this.hurry = H.slices;
      this.sunWas.copy(sd);
      const many = this.hurry > 0;
      for (let i = many ? 12 : +(this.count % 4 === 0); i > 0; i--) H.light(p, (this.slice = (this.slice + 1) % H.slices));
      for (let i = many ? 4 : this.count & 1; i > 0; i--) H.land(p, (this.band = (this.band + 1) % H.bands));
      if (many) this.hurry -= 12;
    }
    const mine = 2 + (1 - this.kept) * 3,
      last = 2 + this.kept * 3,
      I = this.views;
    if (walks && !this.todo.length) H.walk(p, { depth: depth.createView({ aspect: 'depth-only' }), heaven: heaven.createView(), out: I[0], at: I[1] }, [Math.ceil(tw / GROUP), Math.ceil(th / GROUP)]);
    const made = [I[last], I[last + 1], this.edge, I[mine], I[mine + 1], I[mine + 2]];
    if (walks) this.#run(p, this.P.gather, [this.F, I[0], I[1], ...made], [cols, rows]), (this.kept = 1 - this.kept);
    else this.#run(p, this.P.between, [this.F, ...made], [cols, rows]);
    const look = !cam.secondEye && !this.asking && !this.todo.length && this.count % 5 === 0;
    if (look) H.above(p, this.told);
    p.end();
    if (ask) {
      e.resolveQuerySet(c.set, 0, 2, c.buf, 0);
      e.copyBufferToBuffer(c.buf, 0, c.read, 0, 16);
    }
    if (look) e.copyBufferToBuffer(this.told, 0, this.spot, 0, 4);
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
        this.under = new Float32Array(this.spot.getMappedRange())[0];
        this.spot.unmap();
        this.asking = false;
      });
    }
    if (!cam.secondEye) this.count++;
    this.fresh = false;
  }
  /** Sunlight that comes through to the eye, 0..1. */
  through(dt) {
    const goal = 1 + ((this.under ?? 1) - 1) * this.seen;
    return (this.here += (goal - this.here) * (1 - Math.exp(-dt * 5)));
  }
}
