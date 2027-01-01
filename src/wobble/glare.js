import * as THREE from 'three/webgpu';
import { texture, uniform, wgslFn, sampler, screenUV } from 'three/tsl';
import { DITHER } from './noise.js';
import { Kept, compute } from './glints.js';
import { numbers } from './job.js';
// What a lens does to bright light: it spills over its edges (bloom), and the sun burns out to a wide white spot (its star of thin rays there is left out: no film of a clear day shows one). Port of picture.mjs of wobble-fx (MIT, see LICENSE).
// There the bloom begins at half the picture's size and takes eleven passes; here at a quarter, in one compute pass of nine small steps: the half-size step, one or two points wide, is counted with the quarter.
const LEVELS = 5, TU = globalThis.GPUTextureUsage, GROUP = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let size = vec2<f32>(textureDimensions(out1)); if (any(vec2<f32>(id.xy) >= size)) { return; } let at = (vec2<f32>(id.xy) + 0.5) / size;';
const first = `struct Now { screen: vec2<f32>, most: f32, more: f32 }
@group(0) @binding(0) var<uniform> N: Now; @group(0) @binding(1) var light: texture_2d<f32>; @group(0) @binding(2) var flying: texture_2d<f32>; @group(0) @binding(3) var smooth1: sampler; @group(0) @binding(4) var out1: texture_storage_2d<rgba16float, write>;
${GROUP} var sum = vec3<f32>(0.0); // four spots, each already the middle of four points
  for (var i = 0; i < 4; i++) { let p = at + (2.0 * vec2<f32>(f32(i & 1), f32(i >> 1u)) - 1.0) / N.screen; let over = textureSampleLevel(flying, smooth1, p, 0.0); sum += clamp(textureSampleLevel(light, smooth1, p, 0.0).rgb * (1.0 - over.a) + over.rgb, vec3<f32>(0.0), vec3<f32>(N.most)); }
  textureStore(out1, id.xy, vec4<f32>(sum / 4.0, 1.0)); }`;
const shrink = `@group(0) @binding(0) var source: texture_2d<f32>; @group(0) @binding(1) var smooth1: sampler; @group(0) @binding(2) var out1: texture_storage_2d<rgba16float, write>;
${GROUP} let texel = 1.0 / vec2<f32>(textureDimensions(source)); var sum = vec3<f32>(0.0); for (var i = 0; i < 4; i++) { sum += textureSampleLevel(source, smooth1, at + texel * (2.0 * vec2<f32>(f32(i & 1), f32(i >> 1u)) - 1.0), 0.0).rgb; } textureStore(out1, id.xy, vec4<f32>(sum / 4.0, 1.0)); }`;
const grow = (own, wider) => `@group(0) @binding(0) var here: texture_2d<f32>; @group(0) @binding(1) var source: texture_2d<f32>; @group(0) @binding(2) var smooth1: sampler; @group(0) @binding(3) var out1: texture_storage_2d<rgba16float, write>;
${GROUP} let texel = 1.0 / vec2<f32>(textureDimensions(source)); var sum = textureSampleLevel(source, smooth1, at, 0.0).rgb * 4.0;
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.7854; let square = (i & 1) == 0; sum += textureSampleLevel(source, smooth1, at + texel * vec2<f32>(cos(a), sin(a)) * select(1.4, 1.0, square), 0.0).rgb * select(1.0, 2.0, square); }
  textureStore(out1, id.xy, vec4<f32>(textureLoad(here, vec2<i32>(id.xy), 0).rgb * ${own} + sum / 16.0 * ${wider}, 1.0)); }`;
/** How much of the sun is in sight, in one spot, so a branch can put it out. */
const peek = `struct Sun { at: vec4<f32>, more: vec4<f32> } // where, how wide the picture is, how much of it clouds let through; how fast it follows
@group(0) @binding(0) var<uniform> S: Sun; @group(0) @binding(1) var depth: texture_depth_2d; @group(0) @binding(2) var out1: texture_storage_2d<r32float, read_write>;
@compute @workgroup_size(1) fn main() { var open = 0.0; let n = vec2<f32>(textureDimensions(depth));
  for (var i = 0; i < 24; i++) { let a = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / 24.0) * 0.0065; let p = S.at.xy + vec2<f32>(cos(a) * S.at.z, sin(a)) * r; open += select(0.0, 1.0, textureLoad(depth, vec2<i32>(clamp(p, vec2<f32>(0.0), vec2<f32>(0.9999)) * n), 0) <= 0.0); }
  let edge = 1.0 - smoothstep(vec2<f32>(0.5), vec2<f32>(0.62), abs(S.at.xy - 0.5)); let now = open / 24.0 * edge.x * edge.y * S.at.w; let was = textureLoad(out1, vec2<i32>(0)).r;
  textureStore(out1, vec2<i32>(0), vec4<f32>(mix(was, now, S.more.x), 0.0, 0.0, 0.0)); }`;
const spill = wgslFn(`fn wbSpill(at: vec2<f32>, sunAt: vec4<f32>, sunColor: vec3<f32>, bloom: texture_2d<f32>, s: sampler, open1: texture_2d<f32>) -> vec3<f32> {
  var color = textureSampleLevel(bloom, s, at, 0.0).rgb * 0.045; if (sunAt.w <= 0.0) { return color; } let open = textureLoad(open1, vec2<i32>(0), 0).r; if (open <= 0.001) { return color; }
  // The sun outshines everything a camera can show. What little of it glass scatters falls off evenly with the distance, and close by it is still far too bright: a white spot about 4 degrees wide with a soft rim, as in every film of a clear day, never a neat dot of half a degree.
  let q = (at - sunAt.xy) * vec2<f32>(1.0 / sunAt.z, 1.0);
  return color + open * sunAt.w * sunColor * 6.2e-4 * pow(dot(q, q) + 1.6e-4, -1.3); }`);
/** A little noise hides steps in smooth gradients: a pattern in which neighbours always differ. */
export const speck = wgslFn(`fn wbSpeck(pixel: vec2<f32>) -> f32 { return (wbDither(pixel) - 0.5) / 220.0; }\n${DITHER}`);
export class Glare {
  sunAt = uniform(new THREE.Vector4());
  sunColor = uniform(new THREE.Vector3());
  constructor(device) {
    this.device = device;
    this.N = numbers(device, 16); this.S = numbers(device, 32);
    this.jobs = [compute(device, 'bloom first', first), ...Array.from({ length: LEVELS - 1 }, () => compute(device, 'bloom shrink', shrink)), ...Array.from({ length: LEVELS - 1 }, (_, i) => compute(device, 'bloom grow', i === LEVELS - 2 ? grow('1.8', '0.64') : grow('1.0', '0.8')))]; // the last also stands for the half-size step
    this.peek = compute(device, 'sun peek', peek);
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.open = device.createTexture({ size: [1, 1], format: 'r32float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
    this.none = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING });
    this.own = (t, filter = THREE.LinearFilter) => Object.assign(new THREE.ExternalTexture(t), { minFilter: filter, magFilter: filter, generateMipmaps: false });
    this.bloom = texture(this.own(this.none)); this.opening = texture(Object.assign(this.own(this.open, THREE.NearestFilter), { type: THREE.FloatType, format: THREE.RedFormat }));
  }
  #size(w, h) {
    const name = w + 'x' + h;
    if (this.name === name) return;
    this.name = name;
    const old = this.all ?? [], make = i => this.device.createTexture({ label: 'bloom', size: [Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2))], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
    this.down = Array.from({ length: LEVELS }, (_, i) => make(i)); this.up = Array.from({ length: LEVELS - 1 }, (_, i) => make(i)); this.all = [...this.down, ...this.up];
    this.bloom.value = this.own(this.up[0]); // a new wrapper each time: three.js refuses a second picture in one it already knows, and then no picture came any more (window resized, another level)
    if (old.length) this.device.queue.onSubmittedWorkDone().then(() => old.forEach(t => t.destroy()));
  }
  /** Once the picture and what flies over it are done. light, flying: textures; o and view as for layers; sun: how much of it clouds let through; night: 1 when the light is the moon's. */
  step(e, { light, flying, sunColor, o, view, sun = 1, night = 0 }) {
    const { device, jobs, smooth } = this, { w, h, eye, right, up, back } = view, S = o.sun, z = -(S[0] * back[0] + S[1] * back[1] + S[2] * back[2]), x = (S[0] * right[0] + S[1] * right[1] + S[2] * right[2]) / view.tanX, y = (S[0] * up[0] + S[1] * up[1] + S[2] * up[2]) / view.tanY;
    this.#size(w, h);
    device.queue.writeBuffer(this.N, 0, new Float32Array([w, h, 40 * o.scale, 0]));
    const pass = e.beginComputePass({ label: 'bloom' }), go = (job, things, t) => { pass.setPipeline(job.pipe); pass.setBindGroup(0, job.group(device, things)); pass.dispatchWorkgroups(Math.ceil(t.width / 8), Math.ceil(t.height / 8)); };
    go(jobs[0], [this.N, light, flying ?? this.none, smooth, this.down[0]], this.down[0]);
    for (let i = 1; i < LEVELS; i++) go(jobs[i], [this.down[i - 1], smooth, this.down[i]], this.down[i]);
    for (let i = LEVELS - 2; i >= 0; i--) go(jobs[2 * LEVELS - 2 - i], [this.down[i], i === LEVELS - 2 ? this.down[LEVELS - 1] : this.up[i + 1], smooth, this.up[i]], this.up[i]);
    // The sun is far too bright for a lens. Behind him, out of the picture or under the horizon there is nothing to do.
    const u = (x / z) * 0.5 + 0.5, v = 0.5 - (y / z) * 0.5, ahead = z > 0.01 && Math.abs(u - 0.5) < 0.62 && Math.abs(v - 0.5) < 0.62 && sun > 0.001 && sunColor.length() > 2e-3;
    this.sunAt.value.set(ahead ? u : 0, ahead ? v : 0, h / w, ahead ? 1 - 0.96 * night : 0); this.sunColor.value.copy(sunColor).multiplyScalar(o.scale); // the moon does not burn out
    const now = view.pictureTime ?? performance.now(), dt = Math.max(o.dt, Math.min(0.1, (now - (this.last ?? now)) / 1000)); this.last = now; // the eye also moves while he stands still: over the map, in a pause
    if (ahead) {
      device.queue.writeBuffer(this.S, 0, new Float32Array([u, v, h / w, Math.min(1, sun), this.shown ? 1 - Math.exp(-dt * 20) : 1, 0, 0, 0]));
      pass.setPipeline(this.peek.pipe); pass.setBindGroup(0, this.peek.group(device, [this.S, view.depth, this.open])); pass.dispatchWorkgroups(1);
    }
    this.shown = ahead;
    pass.end();
  }
  /** What spills over the picture at one of its places. */
  over(at = screenUV) { return spill({ at, sunAt: this.sunAt, sunColor: this.sunColor, bloom: this.bloom, s: sampler(this.bloom), open1: this.opening }); }
  get bytes() { return this.all ? this.all.reduce((a, t) => a + t.width * t.height * 8, 0) : 0; }
}
