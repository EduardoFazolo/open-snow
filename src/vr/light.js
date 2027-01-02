// The landscape for a headset by itself, as cheap as it can be. It is painted once for two or three pictures (`LEAST` in src/graphics.js). In between both eyes look at the last one from where they are now: every dot looks along
// its line for the place in that picture at which the distance painted there is the one it would have here, as the right eye does in src/vr/once.js, only that the head has also turned and gone on. So the head, his body and the
// snow that flies move in every picture; the mountain is the same one, seen from the new place. Whatever moves in the landscape (people, lifts, cars) takes its step when it is painted.
// What an eye sees is put together in one drawing: the landscape and he himself, each already as the camera shows it (curve, colours, darker corners). The last step only enlarges that onto the glass and lays the flying snow over it.
import { AlwaysDepth, BlendMode, DepthTexture, ExternalTexture, FloatType, LinearSRGBColorSpace, MaterialBlending, Matrix4, Mesh, NodeMaterial, NoToneMapping, PlaneGeometry, RenderPipeline, RenderTarget, UnsignedByteType, Vector3 } from 'three/webgpu';
import { Fn, If, exp2, float, ivec2, length, log2, max, mix, mrt, output, positionGeometry, screenCoordinate, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { LEAST } from '../graphics.js';
import { free, hold } from '../warm.js';
import { compute } from '../wobble/glints.js';
import { HELP, Once, TILE } from './once.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Like `oneFind`, but the eye may have gone half a metre on, and then near snow lies a hundred dots further out: a walk from dot to dot would take for ever. On one surface the place is found in three or four leaps: what is seen here
// says how near the next guess must be. A leap longer than two points is only made where nothing near enough stands round about (`tiles`), so no pole and no trunk is jumped over.
const find = wgslFn(`fn lightFind(at: vec2<f32>, size: vec2<f32>, to: mat4x4<f32>, jitter: vec2<f32>, same: f32, depth: texture_depth_2d, tiles: texture_2d<f32>) -> vec3<f32> {
  let n = vec2<f32>(textureDimensions(depth)); let uv = at / size; let far = to * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0); let way = to[2]; let begin = onePoint(far, n, jitter);
  if (same > 0.5) { return vec3<f32>(oneBack(begin, n, jitter), oneDeep(begin, depth)); }
  let along = onePoint(far + way * 0.01, n, jitter) - begin; let long = length(along); let dir = along / max(long, 1e-6); let last = vec2<i32>(textureDimensions(tiles)) - 1; var most = 0.0;
  for (var i = 0; i < 5; i++) { let t = lightNear(begin + dir * ${TILE * 2}.0 * f32(i), tiles, last); if (t * long * 1.3 > ${TILE * 2}.0 * f32(i - 1)) { most = max(most, t); } } // only what is near enough to come from so far
  let edge = n - 1.0; var d = most * 1.06; var clear = false; var hidden = false; var qc = begin; var dc = d; var bc = 1.0; var sc = 0.0;
  for (var i = 0; i < 28; i++) {
    let c = far + way * d; let b = c.z / c.w; let q = onePoint(c, n, jitter); let per = max(length(onePoint(far + way * d * 0.98, n, jitter) - q) / max(d * 0.02, 1e-9), 1e-3); // points of the picture for a step in d
    if (any(abs(q - clamp(q, vec2<f32>(0.0), edge)) > vec2<f32>(0.5)) && d > 0.0) { // beyond the rim nobody knows: on to where it begins
      if (d * per < 1.0) { break; } d = max(d - 6.0 / per, 0.0); continue; }
    let s = oneDeep(q, depth); var wide = 2.0;
    if (b > s) { // nothing here yet: what is painted there lies farther off
      clear = true; hidden = false; qc = q; dc = d; bc = b; sc = s; let own = d * s / b;
      if ((d - own) * per < 0.3) { return vec3<f32>(oneBack(oneBeside(q, dir, long, s, depth), n, jitter), own); }
      let t = lightNear(q, tiles, last); wide = clamp((d - d * min(t, b) / b) * per, 2.0, ${TILE}.0); d = max(own, d - wide / per); continue;
    }
    if (!clear) { if (s < b * 1.35 || d <= 0.0) { return vec3<f32>(oneBack(q, n, jitter), d); } }
    else if (s <= bc * 1.03) {
      let own = select(d, d * s / b, b > 1e-9);
      if (hidden) { return vec3<f32>(oneBack(oneBeside(q, dir, long, s, depth), n, jitter), own); }
      let hit = select(mix(dc, d, clamp((bc - sc) / max(bc - sc + s - b, 1e-12), 0.0, 1.0)), min(own, dc), s > sc * 1.15 + 1e-9);
      return vec3<f32>(oneBack(oneBeside(onePoint(far + way * hit, n, jitter), dir, long, s, depth), n, jitter), hit);
    }
    hidden = true; if (d <= 0.0) { break; } d = max(d - 2.0 / per, 0.0);
  }
  // Only from here it is seen. What stood at the last free place goes on behind.
  let behind = dc * sc / max(bc, 1e-9); let inside = onePoint(far + way * behind, n, jitter); let over = qc - inside; var q = qc + over * min(1.0, 10.0 / max(length(over), 1e-6)); let there = oneDeep(q, depth);
  if (there > sc * 1.2 || there < sc * 0.8) { q = qc; }
  return vec3<f32>(oneBack(oneBeside(q, dir, long, sc, depth), n, jitter), behind); }
fn lightNear(q: vec2<f32>, tiles: texture_2d<f32>, last: vec2<i32>) -> f32 { return textureLoad(tiles, clamp(vec2<i32>(floor((q + 0.5) / ${TILE}.0)), vec2<i32>(0), last), 0).r; }
${HELP}`);

// The same tiles, each with its eight neighbours: one look then says what stands round about.
const round = `@group(0) @binding(0) var tiles: texture_2d<f32>; @group(0) @binding(1) var into: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id.xy >= textureDimensions(into))) { return; } let last = vec2<i32>(textureDimensions(tiles)) - 1; var most = 0.0;
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { most = max(most, textureLoad(tiles, clamp(vec2<i32>(id.xy) + vec2<i32>(i, j), vec2<i32>(0), last), 0).r); } }
  textureStore(into, id.xy, vec4<f32>(most, 0.0, 0.0, 0.0)); }`;
// Larger and no softer: the four points round each dot count with a curve (Catmull-Rom, a little steeper) in five smooth readings. It also gives back the edge that the smoothing takes.
const STEEP = 0.72;
const sharper = map => Fn(([p]) => {
  const n = vec2(map.size()), at = p.mul(n), m = at.sub(0.5).floor().add(0.5).toVar(), f = at.sub(m).toVar(), g = f.oneMinus().toVar(),
    w0 = f.mul(g).mul(g).mul(-STEEP).toVar(), w3 = f.mul(f).mul(g).mul(-STEEP).toVar(), w2 = f.mul(f.mul(f.mul(STEEP - 2).add(3 - 2 * STEEP)).add(STEEP)).toVar(), w = w0.add(w3).oneMinus().toVar(),
    a = m.sub(1).div(n).toVar(), b = m.add(w2.div(w)).div(n).toVar(), c = m.add(2).div(n).toVar(), k = [w.x.mul(w0.y), w0.x.mul(w.y), w.x.mul(w.y), w3.x.mul(w.y), w.x.mul(w3.y)].map(v => v.toVar()), own = (x, y) => map.sample(vec2(x, y)).rgb;
  return own(b.x, a.y).mul(k[0]).add(own(a.x, b.y).mul(k[1])).add(own(b.x, b.y).mul(k[2])).add(own(c.x, b.y).mul(k[3])).add(own(b.x, c.y).mul(k[4])).div(k.reduce((x, y) => x.add(y))).clamp(0, 1);
});

const REACH = 3.2; // metres from his feet
const gone = new Vector3(), moved = new Matrix4(), stands = {};

export class Light extends Once {
  holds = true; // the landscape outlasts one picture
  soon = false; // the next picture needs a new one
  sinks = uniform(0); // the snow under him is pressed down only when a landscape is painted, and he has gone on since: so near him it counts as lying a hand deeper, and more the further he has gone, or it swallowed his board in every second picture
  // The same with the trough he presses and the heap before his board: each lies half a metre back by the next landscape, and came and went beside the board. So for so long the snow within a step of him goes along with him.
  // His shadow falls on that snow too, as high as it lies there. from: this lens to metres from his feet; see: and back; to: from there to the landscape's lens; back: and back.
  along = { from: uniform(new Matrix4()), see: uniform(new Matrix4()), back: uniform(new Matrix4()), to: uniform(new Matrix4()), by: uniform(new Vector3()), feet: new Vector3() };
  age = Infinity; // pictures since it was painted
  // His shadow goes with his feet, and that of the snow he throws goes with the snow: so they are not painted into the landscape but laid over it. from, over: from this lens into the two pictures of them (and y of the second: metres behind his feet, as the sun sees it; high: and behind his head); keeps: how much light shaded snow has left.
  shade = { from: uniform(new Matrix4()), over: uniform(new Matrix4()), high: uniform(0), clouds: uniform(0), keeps: uniform(new Vector3(1, 1, 1)), reach: uniform(200) };
  constructor(game, hooks) {
    super(game, hooks);
    const { renderer } = game, { newSnow } = hooks, { at, lies, flies } = this, { jitter, to, same, size } = at, shape = texture(hooks.shade.picture);
    this.seen.depthTexture.dispose();
    this.seen.dispose();
    this.seen = new RenderTarget(1, 1, { type: UnsignedByteType, samples: 4, depthTexture: Object.assign(new DepthTexture(1, 1), { type: FloatType }) });
    this.seen.texture.name = 'eye';
    this.seen.storeMultisampledColorBuffer = false;
    this.second = compute(renderer.backend.device, 'nearest round about', round);
    lies.glare = true; // what is bright spills over once, in the landscape
    flies.glare = false;
    this.sheet.material.dispose();
    const { shade, along } = this, near = game.cam.near / 6, cloud = texture(new ExternalTexture(newSnow.powder.T.cast)), shadow = Fn(([d]) => {
      const own = vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), d, 1).toVar(), c = shade.from.mul(own).toVar(), s = c.xy.div(c.w).toVar(), u = shade.over.mul(own).toVar(), on = u.xyz.div(u.w).toVar(), side = max(s.x.sub(0.5).abs(), s.y.sub(0.5).abs()).toVar(), dark = float(0).toVar();
      If(side.lessThan(0.5).and(on.y.greaterThan(-0.4)), () => { // behind him, as the sun sees it
        const far = on.y.add(shade.high).max(0.4).toVar(), level = log2(far.mul(0.0093 / 5).min(0.05).mul(1024 * 0.34).max(1.5)).toVar(), step1 = exp2(level).mul(0.35 / 1024).toVar(), at = vec2(s.x, s.y.oneMinus()).toVar(), look = (x, y) => shape.sample(at.add(vec2(x, y).mul(step1))).level(level).r;
        dark.assign(look(1, 0.4).add(look(-0.4, 1)).add(look(-1, -0.4)).add(look(0.4, -1)).div(4).mul(smoothstep(0.5, 0.46, side)).mul(smoothstep(shade.reach.add(3), shade.reach, far)).mul(smoothstep(-0.4, -0.08, on.y)));
      });
      If(shade.clouds.greaterThan(0), () => {
        const at = on.xz;
        If(max(at.x.sub(0.5).abs(), at.y.sub(0.5).abs()).lessThan(0.5), () => dark.assign(dark.oneMinus().mul(cloud.sample(at).level(0).r).oneMinus()));
      });
      return dark;
    });
    const m = new NodeMaterial(), enlarge = hooks.enlarge(this.known), found = find({ at: screenCoordinate.xy, size, to, jitter, same, depth: this.deep, tiles: this.tiles }).toVar();
    Object.assign(m, { name: 'landscape for an eye', depthFunc: AlwaysDepth, vertexNode: vec4(positionGeometry.xy, 1, 1), depthNode: found.z.div(found.z.mul(this.sinks).add(1)), fragmentNode: Fn(() => {
      const spot = found.xy.toVar(), high = found.z.toVar();
      If(same.lessThan(0.5).and(found.z.greaterThan(near)), () => {
        const p = along.from.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), found.z, 1)).toVar(), at = p.xyz.div(p.w).toVar(), far = length(at);
        If(far.lessThan(REACH), () => {
          const by = along.by.mul(smoothstep(REACH, 1, far)).toVar(), c = along.to.mul(vec4(at.sub(by), 1)).toVar();
          spot.assign(c.xy.div(c.w).mul(vec2(0.5, -0.5)).add(0.5));
          const lies = along.back.mul(vec4(c.xy.div(c.w), this.deep.load(ivec2(spot.mul(vec2(this.deep.size())))).r, 1)).toVar(), seen = along.see.mul(vec4(lies.xyz.div(lies.w).add(by), 1)).toVar();
          high.assign(seen.z.div(seen.w));
        });
      });
      const on = lies.picture.sample(spot).toVar(), own = vec3(0).toVar();
      If(same.greaterThan(0.5), () => own.assign(this.known.load(ivec2(spot.mul(vec2(this.known.size())))).rgb)).Else(() => own.assign(enlarge(spot)));
      If(found.z.greaterThan(0), () => own.mulAssign(mix(vec3(1), shade.keeps, shadow(high))));
      return hooks.tone(own.mul(on.a.oneMinus()).add(on.rgb).add(newSnow.glare.over(spot)));
    })() });
    this.sheet.material = m;
    // He is drawn as the camera shows him at once: no step after this one works on light. What spills over from the bright sky lies on him too, and on what flies: without it he was black against the snow. That light knows nothing of him, so most of what would spill there is his own colour.
    const spills = Fn(() => {
      const c = to.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), 0, 1)).toVar();
      return newSnow.glare.over(c.xy.div(c.w).mul(vec2(0.5, -0.5)).add(0.5));
    });
    this.shown = mrt({ eye: vec4(hooks.tone(output.rgb.mul(1.16).add(spills().mul(0.17))).rgb, output.a) }).setBlendMode('eye', new BlendMode(MaterialBlending));
    this.last.dispose();
    const eye = texture(this.seen.texture), larger = sharper(eye);
    this.last = Object.assign(new RenderPipeline(renderer, Fn(() => {
      const air = flies.picture.sample(screenUV).toVar(), own = larger(screenUV).toVar();
      If(air.a.greaterThan(0.002), () => own.assign(mix(own.mul(own), hooks.tone(air.rgb.div(max(air.a, 0.002)).add(spills())).rgb.pow2(), air.a.min(1)).sqrt())); // mixed as light, nearly: half a flake before the sky is more than half as bright
      return vec4(own, 1);
    })()), { outputColorTransform: false });
  }
  /** Is it time for a new landscape? looking: the eyes as they are now; when one has gone or turned too far since, it is. */
  due(looking) {
    if (this.soon || this.age + 1 >= LEAST.every) return true;
    if (!looking) return false;
    const [now] = looking, far = gone.subVectors(now.position, this.eye.position).length(), turned = 2 * Math.acos(Math.min(1, Math.abs(now.quaternion.dot(this.eye.quaternion))));
    if (far > LEAST.far * 3 || turned > 0.35) return true; // set down somewhere else
    // A picture further on it would be too far. But never without one between: the world has to move, and two landscapes in a row are what there is no time for.
    const more = 1 + 1 / (this.age + 1);
    const { x, y, z } = now.position, past = this.game.play.figure.obstacles?.(x, y - 1, z, 5, stands);
    this.soon = far * more > (past ? LEAST.close : LEAST.far) || turned * more > LEAST.wider[0];
    return false;
  }
  /** More than both eyes see now: in the next picture he looks a little further round. Most of it lies where his head is turning to. */
  room([l, r, down, up], dx, dy, left) {
    const q = this.before?.conjugate().multiply(left.quaternion), [side, high] = LEAST.wider, part = v => clamp(0.5 + (this.age < 4 && q ? v : 0), 0, 1),
      wide = Math.ceil(side / dx), tall = Math.ceil(high / dy), a = Math.round(wide * part(q?.y / side)), b = Math.round(tall * part(-q?.x / high));
    (this.before ??= left.quaternion.clone()).copy(left.quaternion);
    return [l + a, r + wide - a, down + b, up + tall - b];
  }
  landscape(paint) {
    const { value } = this.game.terrain.shadowMat, [x, y] = [value.elements[12], value.elements[13]];
    const { value: cloud } = this.hooks.newSnow.look.shadeAt, { w } = cloud;
    value.elements[12] = value.elements[13] = 1e6; // his shadow falls far beside all this
    cloud.w = 0;
    try { super.landscape(paint); } finally { value.elements[12] = x; value.elements[13] = y; cloud.w = w; }
    this.age = -1;
    this.soon = false;
  }
  nearest() {
    const was = this.map;
    super.nearest();
    const { map, second } = this, { device } = this.game.renderer.backend;
    if (!map) return;
    if (map !== was) {
      this.about?.destroy();
      this.about = device.createTexture({ label: 'nearest round about', size: [map.width, map.height], format: 'r32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      this.tiles.value = this.own(this.about);
    }
    const e = device.createCommandEncoder(), pass = e.beginComputePass({ label: 'nearest round about' });
    pass.setPipeline(second.pipe);
    pass.setBindGroup(0, second.group(device, [map, this.about]));
    pass.dispatchWorkgroups(Math.ceil(map.width / 8), Math.ceil(map.height / 8));
    pass.end();
    device.queue.submit([e.finish()]);
  }
  dispose() {
    this.about?.destroy();
    super.dispose();
  }
  look(eye, first, dry) {
    const { game, hooks, at, near, seen, size } = this, { renderer } = game, { newSnow } = hooks, { toneMapping, outputColorSpace } = renderer, target = renderer.getRenderTarget(), was = renderer.getMRT();
    if (first) this.age++;
    seen.setSize(size.x, size.y);
    at.size.value.copy(size);
    at.same.value = +(first && !this.age);
    {
      const { from, see, to, back, by, feet } = this.along, { at } = game.play;
      if (first && !this.age) feet.copy(at);
      by.value.subVectors(at, feet);
      if (by.value.length() > 1.5 || game.play.walking) by.value.set(0, 0, 0);
      from.value.makeTranslation(-at.x, -at.y, -at.z).multiply(eye.matrixWorld).multiply(eye.projectionMatrixInverse);
      to.value.multiplyMatrices(this.eye.projectionMatrix, this.eye.matrixWorldInverse).multiply(moved.makeTranslation(at.x, at.y, at.z));
      see.value.copy(from.value).invert();
      back.value.copy(to.value).invert();
    }
    at.to.value.multiplyMatrices(this.eye.matrixWorldInverse, eye.matrixWorld).premultiply(this.eye.projectionMatrix).multiply(eye.projectionMatrixInverse);
    {
      const { look: l, skyHere } = newSnow, { from, keeps, reach } = this.shade, { terrain } = game, sky = skyHere ?? [1, 1, 1], lit = (hooks.light[0].intensity / 3.1) * hooks.shade.falls() * l.scale.value, { x, y, z } = l.sunColor.value;
      from.value.multiplyMatrices(terrain.shadowMat.value, eye.matrixWorld).multiply(eye.projectionMatrixInverse);
      const { corner, size } = newSnow.powder.now, big = 1 / Math.max(size, 1);
      const sun = terrain.sunDir.value, head = terrain.riderEye.value;
      this.shade.high.value = 1.9 * sun.y;
      this.shade.over.value.set(big, 0, 0, -corner.x * big, -sun.x, -sun.y, -sun.z, head.dot(sun) - 1.9 * sun.y, 0, 0, big, -corner.z * big, 0, 0, 0, 1).multiply(eye.matrixWorld).multiply(eye.projectionMatrixInverse);
      this.shade.clouds.value = l.shadeAt.value.w;
      reach.value = terrain.riderReach.value;
      keeps.value.set(...[x, y, z].map((sun, i) => { const shade = sky[i] * l.filled.value; return shade / Math.max(shade + sun * lit, 1e-9); }));
    }
    if (first) this.sinks.value = game.play.walking ? 0 : (0.16 + (this.age ? Math.min(0.6 * gone.subVectors(eye.position, this.eye.position).length(), 0.4) : 0)) / eye.near;
    near.add(...hooks.light, ...hooks.near);
    const later = dry ? [...hooks.near.slice(1), ...(game.play.hands.things?.meshes ?? [])].map(o => [o, o.visible]) : [];
    for (const [o] of later) hold(o);
    const cloth = game.play.figure.plainly(hooks.light[0]);
    Object.assign(renderer, { toneMapping: NoToneMapping, outputColorSpace: LinearSRGBColorSpace });
    try {
      renderer.setRenderTarget(seen);
      renderer.setMRT(this.shown);
      renderer.render(near, eye);
    } finally {
      cloth();
      for (const o of later) free(...o);
      renderer.setRenderTarget(target);
      renderer.setMRT(was);
      Object.assign(renderer, { toneMapping, outputColorSpace });
      game.view.scene.add(...hooks.light, ...hooks.near);
    }
    const { flies } = this;
    if (newSnow.layers.some(l => l.flies && flies.layers(l))) newSnow.air(Object.assign(flies, { deep: (w, h) => this.flat(w, h) }));
    else if (flies.shown !== null) (flies.shown = null), (flies.picture.value = newSnow.blank ??= new ExternalTexture(newSnow.none));
  }
}
