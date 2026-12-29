import * as THREE from 'three/webgpu';
import { texture, float, uint, vec2, nodeObject } from 'three/tsl';
import { FINER } from './finer.js';
// Four looks a point. The scene is painted in half of the screen's dots each way, and where one thing ends before another a point can only say one of the two: every edge came in steps of two dots, and nothing learned later
// makes that good while he rides. But the chip can note at four places inside of each point which thing lies there, and paint each thing that has a part of it only once: that costs an M3 Pro next to nothing, and since a
// point is two dots wide, every dot of the screen has a look of its own. So edges are known in every picture as exactly as if the scene were painted in all dots.
// Everybody else goes on reading one look a point. This step, right after the scene, hands them that of the nearest thing, and marks the points in which the four are not the same (`edges`):
// only there the smoothing (src/smooth.js) asks for all of them. docs/HOW.md, "Four looks a point".
const code = `
@group(0) @binding(0) var colour: texture_multisampled_2d<f32>; @group(0) @binding(1) var moved: texture_multisampled_2d<f32>; @group(0) @binding(2) var depth: texture_depth_multisampled_2d; @group(0) @binding(3) var<uniform> still: mat4x4<f32>; // from where a resting point is to be seen now to where it was a picture ago
@vertex fn vert(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
struct Out { @location(0) colour: vec4<f32>, @location(1) moved: vec4<f32>, @location(2) edge: f32, @builtin(frag_depth) depth: f32 }
// Does what lies there move by itself? Its written motion is then not the one that follows from its depth and the two views.
fn goes(told: vec2<f32>, at: vec2<f32>, d: f32) -> bool {
  let size = vec2<f32>(textureDimensions(depth)); let uv = at / size; let w = still * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let way = uv - (w.xy / w.w * vec2<f32>(0.5, -0.5) + 0.5);
  let go = told * vec2<f32>(0.5, -0.5); return d > 0.0 && length((go - way) * size) >= 0.15 + 0.01 * length(go * size);
}
@fragment fn frag(@builtin(position) at: vec4<f32>) -> Out {
  let q = vec2<i32>(at.xy); var a = textureLoad(colour, q, 0); var near = textureLoad(depth, q, 0); var all4 = near; var s = 0; var low = near; var most = a; var least = a;
  for (var i = 1; i < 4; i++) { let c = textureLoad(colour, q, i); let d = textureLoad(depth, q, i); all4 += d; low = min(low, d); most = max(most, c); least = min(least, c); if (d > near) { near = d; s = i; } }
  let edge = most.a - least.a > 0.5 || (any(most != least) && near > low * 1.03) || any(most.rgb - least.rgb > (most.rgb + least.rgb) * 0.02 + 0.002); // the small triangles of a jacket differ by a breath: that is no edge
  // The last two bits of the depth, less than a hair's breadth, say what the smoothing has to know of this point, now and in the next picture: 1 something in it moves by itself, 2 an edge runs through it.
  if (!edge) { let go = textureLoad(moved, q, 0); let deep = all4 * 0.25; return Out(a, go, 0.0, bitcast<f32>((bitcast<u32>(deep) & ~3u) | select(0u, 1u, goes(go.xy, at.xy, deep)))); } // so deep is it in the middle, where it was painted
  var some = false; for (var i = 0; i < 4; i++) { some = some || goes(textureLoad(moved, q, i).xy, at.xy, textureLoad(depth, q, i)); }
  return Out(textureLoad(colour, q, s), textureLoad(moved, q, s), 1.0, bitcast<f32>((bitcast<u32>(near) & ~3u) | select(2u, 3u, some))); // what stands in front speaks for the point: a thin pole is never missed
}`;
/** many: the scene has four looks a point. Known before the first program is written. */
export const looks = { many: false };
/** Where they lie, from the middle of the point (down is more), and in which order they take turns where a thing shows only in part. */
const AT = [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]], TURN = [0, 0.5, 0.75, 0.25];
class Mine extends THREE.Node {
  constructor() { super('uint'); }
  /** A picture with one look a point (shadows) sees a thing where any of the four would. */
  generate(builder) { return builder.renderer.currentSamples > 0 ? `output.${builder.getBuiltin('sample_mask', 'looks', 'u32', 'output')}` : builder.getPropertyName(builder.getVarFromNode(this, null, 'uint')); }
}
/** A thing with holes in it (needles, twigs, whatever comes and goes point by point) is painted once a point, but asked at each of the four looks whether it is there: `there(way, turn)` gets the way from the middle to the look, in steps
    from point to point as dFdx and dFdy measure them, and a number from 0 to 1 that is another for each look; it answers yes or no. Gives back how many looks see it and where their middle lies: there the paint is taken from. */
export function seen(there) {
  const got = AT.map(([x, y], i) => { const way = vec2(x / FINER, -y / FINER); return { way, on: float(there(way, TURN[i])).toVar() }; }); // three.js counts dFdy upwards
  const many = got.map(g => g.on).reduce((a, b) => a.add(b)).toVar();
  nodeObject(new Mine()).assign(got.map(({ on }, i) => uint(on).mul(uint(1 << i))).reduce((a, b) => a.add(b)));
  return { many, middle: got.map(({ way, on }) => way.mul(on)).reduce((a, b) => a.add(b)).div(many.max(1)).toVar() };
}
/** The same for whatever ends where a number falls to 0: along its edge it is as good as a straight slope, so nothing has to be worked out again for the other looks. Yes or no; to be asked inside of an Fn. */
export function above0(value) {
  if (!looks.many) return value.greaterThan(0);
  const v = value.toVar(), dx = v.dFdx().toVar(), dy = v.dFdy().toVar();
  return seen(way => v.add(dx.mul(way.x)).add(dy.mul(way.y)).greaterThan(0)).many.greaterThan(0);
}
export class Looks {
  /** view: the pass that paints the scene, with four samples. now, was: how the world is laid on the picture, and how it was a picture ago (`viewProj` in src/terrain-view.js): what moves otherwise moves by itself. */
  constructor(renderer, view, now, was) {
    Object.assign(this, { renderer, view, now, was, still: new THREE.Matrix4(), numbers: new Float32Array(16) });
    view.renderTarget.resolveColorBuffer = false; // the mean of four looks is of use to nobody
    view.renderTarget.storeMultisampledStencilBuffer = false; // nor are the marks of the ground, once the picture is painted
    this.flat = new THREE.RenderTarget(1, 1, { count: 0, depthTexture: new THREE.DepthTexture() });
    this.flat.depthTexture.name = 'one look a point';
    this.depth = texture(this.flat.depthTexture);
    const paint = view.updateBefore.bind(view);
    view.updateBefore = frame => { paint(frame); this.take(); };
  }
  take() {
    const { renderer, view, flat } = this, { backend } = renderer, { device } = backend, from = view.renderTarget, { width, height } = from, [colour, moved] = from.textures.map(t => backend.get(t)), deep = backend.get(from.depthTexture).texture;
    if (!colour?.msaaTexture || !deep || deep.sampleCount !== 4) return;
    const mine = flat.depthTexture;
    if (mine.image.width !== width || mine.image.height !== height || !backend.get(mine).texture) { mine.type = from.depthTexture.type; flat.setSize(width, height); renderer.initRenderTarget(flat); }
    const own = backend.get(mine).texture;
    if (this.edges?.width !== width || this.edges.height !== height) { this.edges?.destroy(); this.edges = device.createTexture({ label: 'edges', size: [width, height], format: 'r8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); }
    this.pipe ??= (() => {
      const module = device.createShaderModule({ label: 'four looks', code });
      return device.createRenderPipeline({ label: 'four looks', layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: colour.texture.format }, { format: moved.texture.format }, { format: 'r8unorm' }] }, depthStencil: { format: own.format, depthWriteEnabled: true, depthCompare: 'always' }, primitive: { topology: 'triangle-list' } });
    })();
    this.room ??= device.createBuffer({ label: 'four looks', size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.numbers.set(this.still.copy(this.now.value).invert().premultiply(this.was.value).elements); // in double precision: these are kilometres
    device.queue.writeBuffer(this.room, 0, this.numbers);
    if (this.of !== colour.msaaTexture || this.deep !== deep || this.own !== own) {
      Object.assign(this, { of: colour.msaaTexture, deep, own, moved4: moved.msaaTexture });
      this.group = device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [colour.msaaTexture.createView(), moved.msaaTexture.createView(), deep.createView({ aspect: 'depth-only' }), { buffer: this.room }].map((resource, binding) => ({ binding, resource })) });
    }
    const clear = t => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }), e = device.createCommandEncoder({ label: 'four looks' });
    const pass = e.beginRenderPass({ label: 'four looks', colorAttachments: [clear(colour.texture), clear(moved.texture), clear(this.edges)], depthStencilAttachment: { view: own.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } });
    pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group); pass.draw(3); pass.end();
    device.queue.submit([e.finish()]);
  }
}
