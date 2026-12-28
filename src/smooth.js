// The smoothing over time (src/taau.js) in squares of 8 x 8 points that share what they have read: every point looks at nine points of colour and depth round it, and its
// neighbours look at nearly the same ones. The same sums as `resolve` there, to the letter: change both together (`?squares=0` draws the old way; tools/wobble/twins.mjs compares).
// First written for the Blood engine (branch blood/engine), there without ground that rests.
const side = 10; // eight points lie at most 7 points of the scene apart, and one more on each side
const code = half => `${half ? 'enable f16;' : ''}
struct Eye { projInv: mat4x4<f32>, cam: mat4x4<f32>, view: mat4x4<f32>, projWas: mat4x4<f32>, projInvWas: mat4x4<f32>, viewWas: mat4x4<f32>, camWas: mat4x4<f32>, jitter: vec2<f32>, nearFar: vec2<f32>, limits: vec4<f32> }
@group(0) @binding(0) var<uniform> E: Eye; // limits: weight of a new picture, depth that is another thing, depth that is an edge, points a picture that count as fast
@group(0) @binding(1) var moved: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var colour: texture_2d<f32>;
@group(0) @binding(4) var depthWas: texture_depth_2d;
@group(0) @binding(5) var before: texture_2d<f32>;
@group(0) @binding(6) var edge_: sampler;
@group(0) @binding(7) var into: texture_storage_2d<rgba16float, write>;
alias C = vec4<${half ? 'f16' : 'f32'}>;
const SIDE = ${side};
var<workgroup> shownColour: array<C, ${side * side}>;
var<workgroup> shownDepth: array<f32, ${side * side}>;
fn bright(v: vec3<f32>) -> f32 { return dot(v, vec3<f32>(0.2126, 0.7152, 0.0722)); }
fn most3(v: vec3<f32>) -> f32 { return max(max(v.x, v.y), v.z); }
fn sound(v: vec3<f32>) -> vec3<f32> { return select(vec3<f32>(0.0), min(v, vec3<f32>(65504.0)), v > vec3<f32>(0.0)); }
// The past, drawn towards the middle until it lies between what is there now.
fn drawnIn(past: vec3<f32>, mid: vec3<f32>, give: vec3<f32>) -> vec3<f32> { let from1 = past - mid; let out = most3(abs(from1 / (give + 1e-7))); return select(past, mid + from1 / out, out > 1.0); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) tile: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  let size = vec2<f32>(textureDimensions(colour)); let wide = vec2<f32>(textureDimensions(before)); let last = vec2<i32>(size) - 1; let ratio = size / wide;
  let corner = vec2<i32>(round((vec2<f32>(tile.xy * 8u) + 0.5) * ratio - (0.5 + E.jitter))) - 1;
  for (var i = k; i < ${side * side}u; i += 64u) { let q = clamp(corner + vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)), vec2<i32>(0), last); let c = textureLoad(colour, q, 0); shownColour[i] = C(vec4<f32>(sound(c.rgb), c.a)); shownDepth[i] = textureLoad(depth, q, 0); }
  workgroupBarrier();
  let uv = (vec2<f32>(id.xy) + 0.5) / wide; if (any(uv > vec2<f32>(1.0))) { return; }
  let at = uv * size; let here = vec2<i32>(round(at - (0.5 + E.jitter))); let home = clamp(here - corner, vec2<i32>(1), vec2<i32>(SIDE - 2)); let mid = home.y * SIDE + home.x;
  var near1 = -1.0; var far1 = 2.0; var nearest = 0; // reversed: the nearest is the largest
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { let d = shownDepth[mid + y * SIDE + x]; if (d > near1) { near1 = d; nearest = (y + 1) * 3 + x + 1; } far1 = min(far1, d); } }
  let there0 = clamp(here + vec2<i32>(nearest % 3, nearest / 3) - 1, vec2<i32>(0), last);
  let was = uv - textureLoad(moved, there0, 0).xy * vec2<f32>(0.5, -0.5); let there = vec2<i32>(clamp(floor(clamp(was, vec2<f32>(0.0), vec2<f32>(1.0)) * size), vec2<f32>(0.0), size - 1.0));
  // Was this place to be seen a picture ago?
  let shown = textureLoad(depthWas, there, 0); let b = E.projInvWas * vec4<f32>(was.x * 2.0 - 1.0, 1.0 - was.y * 2.0, shown, 1.0); let z = (E.view * vec4<f32>((E.camWas * vec4<f32>(b.xyz / b.w, 1.0)).xyz, 1.0)).z;
  let expected = ((E.nearFar.x + z) * E.nearFar.y) / ((E.nearFar.y - E.nearFar.x) * z); let nearer = 1.0 - near1; let steps = length((uv - was) * size); var hidden = nearer - expected > E.limits.y;
  if (hidden) { // what travels with the camera is still the same thing: see src/taau.js
    let e = (vec2<f32>(there0) + 0.5) / size; let c = E.projInv * vec4<f32>(e.x * 2.0 - 1.0, 1.0 - e.y * 2.0, near1, 1.0); let f = E.projWas * (E.viewWas * vec4<f32>((E.cam * vec4<f32>(c.xyz / c.w, 1.0)).xyz, 1.0));
    hidden = !(length((e - (f.xy / f.w * vec2<f32>(0.5, -0.5) + 0.5) - (uv - was)) * size) > 1.5) || nearer - (1.0 - shown) > max((1.0 - nearer) * 0.04, E.limits.y);
  }
  let inside = all(was >= vec2<f32>(0.0)) && all(was <= vec2<f32>(1.0)); let kept = inside && ((near1 - far1 > E.limits.z && steps < 0.35) || !hidden);
  var finer = vec2<f32>(1.0); if (kept) { finer = min(wide / size, vec2<f32>(1.99)); }
  // The nine points round it. Those that rest were not painted and do not count.
  var sum = vec3<f32>(0.0); var weight = 0.0; var one = vec3<f32>(0.0); var two = vec3<f32>(0.0); var lo = vec3<f32>(6e4); var hi = vec3<f32>(-6e4); var taps = 0.0;
  let from1 = at - (vec2<f32>(here) + 0.5 + E.jitter);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c4 = shownColour[mid + y * SIDE + x]; if (c4.a <= -0.5) { continue; }
    let c = vec3<f32>(c4.rgb); let off = (from1 - vec2<f32>(f32(x), f32(y))) * finer; let d2 = dot(off, off); let taper = max(1.0 - d2 * 0.25, 0.0); let w = (1.0 - d2) * taper * taper * taper;
    sum += c * w; weight += w; one += c; two += c * c; lo = min(lo, c); hi = max(hi, c); taps += 1.0;
  } }
  let n = max(taps, 1.0); let mean = one / n; let spread = sqrt(max(two / n - mean * mean, vec3<f32>(0.0))); let fast = clamp(steps / E.limits.w, 0.0, 1.0); var uneven = min(spread.g / max(mean.g, 1e-4), 4.0);
  // The past, read with a curve that keeps edges steep.
  let p = was * wide; let c0 = floor(p - 0.5) + 0.5; let f = p - c0; let f2 = f * f; let w3 = f2 * (f * 0.5 - 0.5); let w0 = f * (f * (f * -0.5 + 1.0) - 0.5); let w2 = f * (f * (f * -1.5 + 2.0) + 0.5); let w12 = f2 * (f * 1.5 - 2.5) + 1.0 + w2;
  let a0 = (c0 - 1.0) / wide; let a1 = (c0 + w2 / w12) / wide; let a3 = (c0 + 2.0) / wide; let k0 = w12.x * w0.y; let k1 = w0.x * w12.y; let k2 = w12.x * w12.y; let k3 = w3.x * w12.y; let k4 = w12.x * w3.y;
  let past = sound((textureSampleLevel(before, edge_, vec2<f32>(a1.x, a0.y), 0.0).rgb * k0 + textureSampleLevel(before, edge_, vec2<f32>(a0.x, a1.y), 0.0).rgb * k1 + textureSampleLevel(before, edge_, a1, 0.0).rgb * k2 + textureSampleLevel(before, edge_, vec2<f32>(a3.x, a1.y), 0.0).rgb * k3 + textureSampleLevel(before, edge_, vec2<f32>(a1.x, a3.y), 0.0).rgb * k4) / (k0 + k1 + k2 + k3 + k4));
  if (kept) { uneven = max(uneven, max(textureLoad(before, vec2<i32>(p), 0).a, 0.0) * 0.94); }
  let centre = shownColour[mid]; let live = centre.a > -0.5;
  let covered = weight > 0.00001; var now = select(mean, vec3<f32>(centre.rgb), live); if (covered) { now = clamp(sum / weight, lo, hi); }
  let give = spread * mix(0.5, 1.0, (1.0 - fast) * (1.0 - fast));
  // Something bright and thinner than a point is not cut away at once.
  var lock = 0.0; let tone = bright(mean); if (inside && !(abs(nearer - expected) > E.limits.y)) { lock = smoothstep(0.0, 0.2, abs(bright(now) - tone) / tone) * 0.4 * (1.0 - smoothstep(0.3, 3.0, steps)); }
  let old = mix(drawnIn(past, mean, give), past, lock);
  var much = 1.0; if (kept) { much = clamp(select(0.0, weight * finer.x * finer.y * E.limits.x, covered) + (fast + smoothstep(1.0, 16.0, steps) * 0.2) * select(0.35, 1.0, live), 0.0, 1.0); }
  let wn = much / (bright(now / (most3(now) + 1.0)) + 1.0); let wo = (1.0 - much) / (bright(old / (most3(old) + 1.0)) + 1.0);
  textureStore(into, vec2<i32>(id.xy), vec4<f32>((now * wn + old * wo) / max(wn + wo, 0.00001), uneven));
}`;

export class Squares {
  constructor(renderer) {
    this.renderer = renderer;
    this.device = renderer.backend.device;
    this.data = new Float32Array(7 * 16 + 8);
    this.numbers = this.device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.pipe = this.device.createComputePipeline({ label: 'smoothing', layout: 'auto', compute: { module: this.device.createShaderModule({ label: 'smoothing', code: code(this.device.features.has('shader-f16')) }), entryPoint: 'main' } });
    this.kept = [];
  }
  /** Can it, here? A depth the other way round is for the old way. */
  static can(renderer, camera) { return !!renderer.backend.device && renderer.reversedDepthBuffer === true && !camera.isOrthographicCamera; }
  /** taau: the node of src/taau.js, its history and its aim already changed places. */
  run(taau) {
    const { renderer, device, data } = this, own = t => renderer.backend.get(t).texture, r = taau._reprojection, into = taau._resolveRenderTarget;
    for (const target of [into, taau._historyRenderTarget]) if (!own(target.texture)) renderer.initRenderTarget(target);
    const things = [taau.velocityNode.value, taau.depthNode.value, taau.beautyNode.value, r.previousDepthNode.value, taau._historyRenderTarget.texture, into.texture].map(own);
    if (things.some(t => !t)) return false;
    [r.cameraProjectionMatrixInverse, r.cameraWorldMatrix, r.cameraViewMatrix, r.previousCameraProjectionMatrix, r.previousCameraProjectionMatrixInverse, r.previousCameraViewMatrix, r.previousCameraWorldMatrix].forEach((m, i) => data.set(m.value.elements, i * 16));
    const { x, y } = taau._jitterOffset.value, near = taau._cameraNearFar.value;
    data.set([x, y, near.x, near.y, ...[taau.currentFrameWeight, taau.depthThreshold, taau.edgeDepthDiff, taau.maxVelocityLength].map(v => v.value ?? v)], 112);
    device.queue.writeBuffer(this.numbers, 0, data);
    const [moved, depth, colour, depthWas, before, aim] = things;
    let group = this.kept.find(q => q.things.every((t, i) => t === things[i]));
    if (!group) {
      const only = t => t.createView({ aspect: 'depth-only' });
      group = { things, made: device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ buffer: this.numbers }, moved.createView(), only(depth), colour.createView(), only(depthWas), before.createView(), this.sampler, aim.createView()].map((resource, binding) => ({ binding, resource })) }) };
      this.kept = [...this.kept.slice(-3), group]; // the two pictures change places every time
    }
    const e = device.createCommandEncoder({ label: 'smoothing' }), pass = e.beginComputePass({ label: 'smoothing' });
    pass.setPipeline(this.pipe); pass.setBindGroup(0, group.made); pass.dispatchWorkgroups(Math.ceil(aim.width / 8), Math.ceil(aim.height / 8)); pass.end();
    device.queue.submit([e.finish()]);
    return true;
  }
}
