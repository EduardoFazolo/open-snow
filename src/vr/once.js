// One landscape for both eyes. They stand 64 mm apart: beyond some 40 m they see the same to less than a dot, and painting that twice was nearly half of a picture's work.
// The left eye's landscape is painted once, a little wider, so that it holds what only the right lens shows at its outer rim. The left eye cuts its own part out, dot for dot. The right eye looks for every
// dot of its own along the line on which it must lie in that picture, from near to far, until the distance painted there is the one it would have here. Both lenses go through their real matrices.
// Beside near things lies a strip only the right eye can see. There what stands behind goes on, mirrored at the edge; never the near thing.
// He himself (body, hands, board, poles) is not in that landscape at all: a hand before the eyes would leave a hole as wide as itself. He is drawn for each eye over it, at his real distance, and so is the snow that flies.
import { AlwaysDepth, DepthTexture, ExternalTexture, FloatType, HalfFloatType, LinearSRGBColorSpace, Matrix4, Mesh, NearestFilter, NodeMaterial, NoToneMapping, PerspectiveCamera, PlaneGeometry, RedFormat, RenderPipeline, RenderTarget, Scene, Vector2, Vector3 } from 'three/webgpu';
import { Fn, If, ivec2, positionGeometry, screenCoordinate, texture, uniform, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { Kept, compute } from '../wobble/glints.js';
import { free, hold } from '../warm.js';
import { project } from './lenses.js';

const MORE = 0.03; // what is near lies farther out in the other eye: so much more is painted there, as the tangent of an angle
export const TILE = 16; // points of the scene that share one number: how near the nearest of them is
const near = `@group(0) @binding(0) var depth: texture_depth_2d; @group(0) @binding(1) var into: texture_storage_2d<r32float, write>;
@compute @workgroup_size(4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= textureDimensions(into))) { return; } let last = vec2<i32>(textureDimensions(depth)) - 1; var most = 0.0;
  for (var y = 0; y < ${TILE}; y++) { for (var x = 0; x < ${TILE}; x++) { most = max(most, textureLoad(depth, min(vec2<i32>(id.xy) * ${TILE} + vec2<i32>(x, y), last), 0)); } }
  textureStore(into, id.xy, vec4<f32>(most, 0.0, 0.0, 0.0)); }`;
// What both ways to an eye need (src/vr/light.js).
export const HELP = `
// The smoothing leaves a breath of a near thing around its rim. In this eye that thing stands elsewhere, and the breath would stay behind as a thin line: take the colour a little farther off.
fn oneBeside(q: vec2<f32>, dir: vec2<f32>, long: f32, s: f32, depth: texture_depth_2d) -> vec2<f32> {
  let a = oneDeep(q + dir * 1.5, depth); let b = oneDeep(q - dir * 1.5, depth); let much = s + 0.03 / max(long, 1e-6); // three points apart in the two eyes
  return q + dir * 1.5 * (f32(b > much && a <= much) - f32(a > much && b <= much)); }
fn onePoint(c: vec4<f32>, n: vec2<f32>, jitter: vec2<f32>) -> vec2<f32> { return (c.xy / c.w * vec2<f32>(0.5, -0.5) + 0.5) * n - 0.5 - jitter; }
fn oneBack(q: vec2<f32>, n: vec2<f32>, jitter: vec2<f32>) -> vec2<f32> { return (q + 0.5 + jitter) / n; }
// On one surface the depth lies evenly between four points. Across an edge the near thing counts, so it takes a hair of what is behind along, and never leaves a dot of itself there.
fn oneDeep(q: vec2<f32>, depth: texture_depth_2d) -> f32 {
  let last = vec2<i32>(textureDimensions(depth)) - 1; let f = floor(q); let i = vec2<i32>(f); let k = q - f;
  let a = textureLoad(depth, clamp(i, vec2<i32>(0), last), 0); let b = textureLoad(depth, clamp(i + vec2<i32>(1, 0), vec2<i32>(0), last), 0); let c = textureLoad(depth, clamp(i + vec2<i32>(0, 1), vec2<i32>(0), last), 0); let d = textureLoad(depth, clamp(i + 1, vec2<i32>(0), last), 0);
  let high = max(max(a, b), max(c, d)); let low = min(min(a, b), min(c, d)); return select(high, mix(mix(a, b, k.x), mix(c, d, k.x), k.y), low > high * 0.85); }`;
// d is how near something is, as the depth of the picture counts it: 0 endlessly far. Along the line of one dot the place in the other picture moves evenly with d.
// Gives back where the dot lies in the landscape (0 to 1 each way) and its own d in this eye. to: from this lens to the one of the landscape. The scene is painted a little beside its dots (jitter), and so is its depth.
const find = wgslFn(`fn oneFind(at: vec2<f32>, size: vec2<f32>, to: mat4x4<f32>, jitter: vec2<f32>, same: f32, depth: texture_depth_2d, tiles: texture_2d<f32>) -> vec3<f32> {
  let n = vec2<f32>(textureDimensions(depth)); let uv = at / size; let far = to * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0); let way = to[2]; let begin = onePoint(far, n, jitter);
  if (same > 0.5) { return vec3<f32>(oneBack(begin, n, jitter), oneDeep(begin, depth)); }
  // How near can it be at most? That bounds the walk: most of the picture is done after one step.
  let along = onePoint(far + way * 0.01, n, jitter) - begin; let long = length(along); let dir = along / max(long, 1e-6); let last = vec2<i32>(textureDimensions(tiles)) - 1; var most = 0.0; let last1 = vec2<i32>(textureDimensions(depth)) - 1;
  for (var i = 0; i < 7; i++) { most = max(most, textureLoad(tiles, clamp(vec2<i32>(floor((begin + 0.5 + dir * ${TILE}.0 * f32(i)) / ${TILE}.0)), vec2<i32>(0), last), 0).r); }
  most *= 1.06; let steps = i32(clamp(ceil(length(onePoint(far + way * most, n, jitter) - begin)) + 1.0, 1.0, 96.0));
  let edge = vec2<f32>(last1) ; var clear = false; var hidden = false; var qc = begin; var dc = most; var bc = 1.0; var sc = 0.0;
  for (var i = 0; i <= steps; i++) {
    let d = most * (1.0 - f32(i) / f32(steps)); let c = far + way * d; let b = c.z / c.w; let q = onePoint(c, n, jitter);
    if (i < steps && any(abs(q - clamp(q, vec2<f32>(0.0), edge)) > vec2<f32>(0.5))) { continue; } // beyond the rim of the landscape nobody knows
    let s = oneDeep(q, depth);
    if (b > s) { clear = true; hidden = false; qc = q; dc = d; bc = b; sc = s; continue; } // nothing here yet: what is painted there lies farther off
    if (!clear && (s < b * 1.35 || i == steps)) { return vec3<f32>(oneBack(q, n, jitter), d); }
    if (clear && s <= bc * 1.03) {
      let own = select(d, d * s / b, b > 1e-9);
      if (hidden) { return vec3<f32>(oneBack(oneBeside(q, dir, long, s, depth), n, jitter), own); } // out again on the other side of a pole
      let hit = select(mix(dc, d, clamp((bc - sc) / max(bc - sc + s - b, 1e-12), 0.0, 1.0)), min(own, dc), s > sc * 1.15 + 1e-9);
      return vec3<f32>(oneBack(oneBeside(onePoint(far + way * hit, n, jitter), dir, long, s, depth), n, jitter), hit);
    }
    hidden = true; // the line goes on behind something near
  }
  // Only this eye sees it. The last place that was free lies at the edge, and what stood there goes on behind.
  let behind = dc * sc / max(bc, 1e-9); let inside = onePoint(far + way * behind, n, jitter); let wide = qc - inside; var q = qc + wide * min(1.0, 10.0 / max(length(wide), 1e-6)); let there = oneDeep(q, depth);
  if (there > sc * 1.2 || there < sc * 0.8) { q = qc; }
  return vec3<f32>(oneBack(oneBeside(q, dir, long, sc, depth), n, jitter), behind); }
${HELP}`);
// What flies asks how far off things are, with one look a dot.
const flat = `@group(0) @binding(0) var depth: texture_depth_multisampled_2d;
@vertex fn vert(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
override wide = 1.0; override high = 1.0;
@fragment fn frag(@builtin(position) at: vec4<f32>) -> @builtin(frag_depth) f32 { return textureLoad(depth, vec2<i32>(at.xy / vec2<f32>(wide, high) * vec2<f32>(textureDimensions(depth))), 0); }`;

const ray = new Vector3(), SIDES = [-1, 1];

export class Once {
  constructor(game, hooks) {
    Object.assign(this, { game, hooks });
    const { renderer, aa, cam } = game, { device } = renderer.backend, { newSnow } = hooks;
    this.eye = Object.assign(new PerspectiveCamera(71, 1, cam.near, cam.far), { previous: new Matrix4() });
    this.lens = new Matrix4();
    this.size = new Vector2(); // dots of the finished smoothing for one eye
    this.wide = new Vector2(); // the same for the landscape
    // Asks for the landscape: one dot is drawn, and everything it is made of comes before.
    this.asked = new RenderTarget(1, 1, { depthBuffer: false });
    this.ask = Object.assign(new RenderPipeline(renderer, vec4(aa.getTextureNode().rgb, 1)), { outputColorTransform: false });
    this.first = compute(device, 'nearest', near);
    this.seen = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: Object.assign(new DepthTexture(1, 1), { type: FloatType }) });
    this.seen.texture.name = 'one eye';
    this.seen.storeMultisampledColorBuffer = false; // only the mean of the four looks is wanted
    const at = (this.at = { size: uniform(new Vector2(1, 1)), to: uniform(new Matrix4()), jitter: uniform(new Vector2()), same: uniform(0) });
    this.known = texture(aa._resolveRenderTarget.texture);
    this.deep = texture(game.view.deep);
    const none = device.createTexture({ size: [1, 1], format: 'r32float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.none = none;
    this.tiles = texture(this.own(none));
    // What lies on the snow (its sparkle) goes with the landscape, what flies belongs to each eye.
    const sheet = () => ({ picture: texture(new ExternalTexture(newSnow.none)) });
    this.lies = Object.assign(sheet(), { layers: l => l === newSnow.stars || l === newSnow.glints });
    this.flies = Object.assign(sheet(), { layers: l => l !== newSnow.stars && l !== newSnow.glints, glare: true });
    const m = new NodeMaterial(), { jitter, to, same, size } = at, enlarge = hooks.enlarge(this.known),
      found = find({ at: screenCoordinate.xy, size, to, jitter, same, depth: this.deep, tiles: this.tiles }).toVar();
    Object.assign(m, { name: 'landscape of one eye', depthFunc: AlwaysDepth, vertexNode: vec4(positionGeometry.xy, 1, 1), depthNode: found.z, fragmentNode: Fn(() => {
      const on = this.lies.picture.sample(found.xy).toVar();
      const own = vec3(0).toVar();
      If(same.greaterThan(0.5), () => own.assign(this.known.load(ivec2(found.xy.mul(vec2(this.known.size())))).rgb)).Else(() => own.assign(enlarge(found.xy))); // dot for dot
      return vec4(own.mul(on.a.oneMinus()).add(on.rgb), 1);
    })() });
    this.near = new Scene();
    this.sheet = Object.assign(new Mesh(new PlaneGeometry(2, 2), m), { frustumCulled: false, renderOrder: -1e6 });
    this.near.add(this.sheet);
    this.last = hooks.finish(texture(this.seen.texture), this.flies.picture);
    const { glare } = newSnow;
    this.open = device.createTexture({ size: [1, 1], format: 'r32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.sun = { open: this.open, shown: false, last: null, view: this.own(this.open) }; // how much of the sun the right eye sees
    this.swap = () => {
      const was = { open: glare.open, shown: glare.shown, last: glare.last, view: glare.opening.value };
      Object.assign(glare, { open: this.sun.open, shown: this.sun.shown, last: this.sun.last });
      glare.opening.value = this.sun.view;
      this.sun = was;
    };
  }
  own(t) { return Object.assign(new ExternalTexture(t), { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, type: FloatType, format: RedFormat }); }
  /** A lens in the left eye that holds what both of them see. Its dots are the left eye's own, so that one is cut out and never stretched. */
  enclose(eyes, width, height) {
    const { eye, lens, size, wide, game } = this, [left] = eyes, a = left.projectionMatrix.elements, grow = game.size.share,
      side = [(-1 + a[8]) / a[0], (1 + a[8]) / a[0], (-1 + a[9]) / a[5], (1 + a[9]) / a[5]], most = [...side];
    size.set(Math.round(width * grow), Math.round(height * grow));
    for (const other of eyes.slice(1)) {
      const b = other.projectionMatrix.elements;
      for (const x of SIDES) for (const y of SIDES) {
        ray.set((x + b[8]) / b[0], (y + b[9]) / b[5], -1).transformDirection(other.matrixWorld).transformDirection(left.matrixWorldInverse);
        const u = ray.x / -ray.z, v = ray.y / -ray.z;
        most[0] = Math.min(most[0], u); most[1] = Math.max(most[1], u); most[2] = Math.min(most[2], v); most[3] = Math.max(most[3], v);
      }
    }
    // Rounded: the turn of the head leaves a breath in the last digits, and a dot more or less makes every picture anew.
    for (let i = 0; i < 4; i++) most[i] = Math.abs(most[i] - side[i]) > 1e-3 ? Math.round((most[i] + SIDES[i & 1] * MORE) * 1e3) / 1e3 : side[i];
    const dx = (side[1] - side[0]) / size.x, dy = (side[3] - side[2]) / size.y, more = n => Math.max(0, Math.ceil(n - 0.1)),
      [l, r, down, up] = this.room([more((side[0] - most[0]) / dx), more((most[1] - side[1]) / dx), more((side[2] - most[2]) / dy), more((most[3] - side[3]) / dy)], dx, dy, left);
    wide.set(size.x + l + r, size.y + down + up);
    const x0 = side[0] - l * dx, x1 = side[1] + r * dx, y0 = side[2] - down * dy, y1 = side[3] + up * dy, p = lens.copy(left.projectionMatrix).elements;
    p[0] = 2 / (x1 - x0); p[8] = (x1 + x0) / (x1 - x0); p[5] = 2 / (y1 - y0); p[9] = (y1 + y0) / (y1 - y0);
    project(eye, lens.elements);
    eye.position.copy(left.position);
    eye.quaternion.copy(left.quaternion);
    eye.updateMatrixWorld();
    return eye;
  }
  /** Dots round the left eye's own. */
  room(dots) { return dots; }
  /** The landscape, without him. paint(what): with the sky and all the numbers set for its eye. */
  landscape(paint) {
    const { game, hooks, wide, asked, at } = this, { renderer, aa, view, terrain, size } = game, { newSnow } = hooks, { then } = aa, { share } = newSnow, target = renderer.getRenderTarget();
    for (const o of hooks.near) o.removeFromParent();
    // All of it is as large as the finished smoothing: three.js asks the renderer.
    renderer.getDrawingBufferSize = to => to.copy(wide);
    view.setResolutionScale(size.scene);
    terrain.shape.setResolutionScale(size.scene);
    aa.grow = 1;
    newSnow.share = share / size.share;
    aa.then = () => newSnow.air(this.lies);
    try {
      renderer.setRenderTarget(asked);
      paint(() => this.ask.render());
    } finally {
      delete renderer.getDrawingBufferSize;
      renderer.setRenderTarget(target);
      Object.assign(aa, { then, grow: size.share });
      newSnow.share = share;
      view.setResolutionScale(size.scene * size.share);
      terrain.shape.setResolutionScale(size.scene * size.share);
    }
    this.known.value = aa._resolveRenderTarget.texture;
    at.jitter.value.copy(aa._jitterOffset.value);
    this.nearest();
  }
  nearest() {
    const { game, first } = this, { backend } = game.renderer, { device } = backend, depth = backend.get(game.view.deep).texture;
    if (!depth) return;
    const w = Math.ceil(depth.width / TILE), h = Math.ceil(depth.height / TILE);
    if (this.map?.width !== w || this.map.height !== h) {
      this.map?.destroy();
      this.map = device.createTexture({ label: 'nearest', size: [w, h], format: 'r32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      this.tiles.value = this.own(this.map);
    }
    const e = device.createCommandEncoder(), pass = e.beginComputePass({ label: 'nearest' });
    pass.setPipeline(first.pipe);
    pass.setBindGroup(0, first.group(device, [depth, this.map]));
    pass.dispatchWorkgroups(Math.ceil(w / 4), Math.ceil(h / 4));
    pass.end();
    device.queue.submit([e.finish()]);
  }
  /** One eye: its landscape, he himself, and what flies. dry: only asked for, and then everything he may have on him later too (the wings, the snow in his hands). */
  look(eye, first, dry) {
    const { game, hooks, at, near, seen, size } = this, { renderer } = game, { newSnow } = hooks, { toneMapping, outputColorSpace } = renderer, target = renderer.getRenderTarget();
    seen.setSize(size.x, size.y);
    at.size.value.copy(size);
    at.same.value = +first;
    at.to.value.multiplyMatrices(this.eye.matrixWorldInverse, eye.matrixWorld).premultiply(this.eye.projectionMatrix).multiply(eye.projectionMatrixInverse); // in double precision: these are kilometres
    near.add(...hooks.light, ...hooks.near);
    const later = dry ? [...hooks.near.slice(1), ...(game.play.hands.things?.meshes ?? [])].map(o => [o, o.visible]) : [];
    for (const [o] of later) hold(o);
    Object.assign(renderer, { toneMapping: NoToneMapping, outputColorSpace: LinearSRGBColorSpace });
    try {
      renderer.setRenderTarget(seen);
      renderer.render(near, eye);
    } finally {
      for (const o of later) free(...o);
      renderer.setRenderTarget(target);
      Object.assign(renderer, { toneMapping, outputColorSpace });
      game.view.scene.add(...hooks.light, ...hooks.near);
    }
    if (!first) this.swap();
    try { newSnow.air(Object.assign(this.flies, { light: this.on(seen.texture), deep: (w, h) => this.flat(w, h) })); }
    finally { if (!first) this.swap(); }
  }
  on(t) { return this.game.renderer.backend.get(t).texture; }
  flat(w, h) {
    const { device } = this.game.renderer.backend, deep = this.on(this.seen.depthTexture);
    if (!deep) return;
    if (this.plain?.width !== w || this.plain.height !== h) {
      this.plain?.destroy();
      this.plain = device.createTexture({ label: 'depth of one eye', size: [w, h], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      const module = device.createShaderModule({ label: 'depth of one eye', code: flat });
      this.pipe = new Kept(device.createRenderPipeline({ label: 'depth of one eye', layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [], constants: { wide: w, high: h } }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } }));
    }
    const e = device.createCommandEncoder(), pass = e.beginRenderPass({ label: 'depth of one eye', colorAttachments: [], depthStencilAttachment: { view: this.plain.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
    pass.setPipeline(this.pipe.pipe);
    pass.setBindGroup(0, this.pipe.group(device, [deep]));
    pass.draw(3);
    pass.end();
    device.queue.submit([e.finish()]);
    return this.plain;
  }
  /** Onto the glass, or the canvas. */
  show() { this.last.render(); }
  dispose() {
    for (const t of [this.none, this.open, this.map, this.plain, ...[this.lies, this.flies].flatMap(s => [s.drawn, s.close])]) t?.destroy();
    this.asked.dispose();
    this.ask.dispose();
    this.last.dispose();
    this.seen.depthTexture.dispose();
    this.seen.dispose();
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
  }
}
