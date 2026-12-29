import { NOISE, WIND } from './noise.js';
import { fit, numbers } from './job.js';
import { ZERO } from './field.js';
import { NEAR, WIDE } from './look.js';
// What falling flakes (flakes.js) and snow blown along the ground (veils.js) share: how snow in the air catches light, how it drifts, how a small flat picture is turned to the lens.
// Port of snow/airborne.mjs, lens.mjs and world/look.mjs of wobble-fx (MIT, see LICENSE). There the world is a clearing; here everything is counted from the eye, and whatever has grown
// for hours or lies kilometres out is worked out in double numbers on the processor and sent as a whole part and a rest.
export const wrap = (x, m) => ((x % m) + m) % m;
/** A place in the noise: its whole cells and what is left. */
export const cells = (x, y) => [Math.floor(x), Math.floor(y), x - Math.floor(x), y - Math.floor(y)];
export const HEAD = 15; // rows of four numbers that both begin with
export const STEPS = 32; // speeds come in steps of 1/32, so that a box of air repeats after 32 of its widths and nothing grows for ever
export const SHUTTER = 1 / 600; // short: at 1/90, as in the demo, flakes before the lens were smears a hand long while he rides
export const SOFT = 0.002; // how much the lens blurs what is nearer than he is; 0.008 in the demo: white blobs before the picture
export const air = (rows, more) => `${NOISE}
struct Air { eye: vec4<f32>, right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, view: vec4<f32>, sun: vec4<f32>, sunC: vec4<f32>, skyC: vec4<f32>, rings: vec4<f32>, went: vec4<f32>, lens: vec4<f32>, home: vec4<f32>, swirl: array<vec4<f32>, 3>, ${more}: array<vec4<f32>, ${rows}> }
@group(0) @binding(0) var<uniform> A: Air;
const WINDWAY = vec3<f32>(${WIND[0]}, 0.0, ${WIND[1]});
fn farOf(d: f32) -> f32 { return select(1e5, A.view.w / (d + A.view.z), d > 1e-7); }
fn project(p: vec3<f32>) -> vec3<f32> { return vec3<f32>(dot(p, A.right.xyz) / A.right.w, dot(p, A.up.xyz) / A.up.w, -dot(p, A.back.xyz)); } // p: from the eye. Times the distance
fn waveAt(b: vec4<f32>, d: vec2<f32>) -> f32 {
  let p = d + b.zw; let q = floor(p); let c = vec2<i32>(q) + vec2<i32>(b.xy); let f = p - q; let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.5 * mix(mix(wbCorner(c, f), wbCorner(c + vec2<i32>(1, 0), f - vec2<f32>(1.0, 0.0)), w.x), mix(wbCorner(c + vec2<i32>(0, 1), f - vec2<f32>(0.0, 1.0)), wbCorner(c + vec2<i32>(1, 1), f - vec2<f32>(1.0, 1.0)), w.x), w.y);
}`;
/** What asks the maps of the snow: bindings 1 to 6. All places are counted from the eye. */
export const MAPS = `
@group(0) @binding(1) var nearH: texture_2d<f32>; @group(0) @binding(2) var wideH: texture_2d<f32>; @group(0) @binding(3) var nearL: texture_2d<f32>; @group(0) @binding(4) var wideL: texture_2d<f32>; @group(0) @binding(5) var round1: sampler; @group(0) @binding(6) var depth: texture_depth_2d;
fn away(p: vec2<f32>, m: vec2<f32>) -> f32 { return max(abs(p.x - m.x), abs(p.y - m.y)); }
fn byNear(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, away(p, A.rings.xy)); }
fn known(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${WIDE.sure[0] - 4}.0, ${WIDE.sure[1]}.0, away(p, A.rings.zw)); }
fn snowHeight(p: vec2<f32>, gap: f32) -> f32 {
  let k = byNear(p); let q = p + A.home.xy; var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideH, round1, q / ${WIDE.size}.0, max(0.0, log2(gap * ${(WIDE.n / WIDE.size).toFixed(1)}))).r; }
  if (k > 0.0) { h = mix(h, textureSampleLevel(nearH, round1, q / ${NEAR.size}.0, max(0.0, log2(gap * ${(NEAR.n / NEAR.size).toFixed(1)}))).r, k); } return h - A.eye.y; }
fn pastSnow(p: vec3<f32>) -> f32 {
  let k = byNear(p.xz); let q = p.xz + A.home.xy; var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideL, round1, q / ${WIDE.size}.0, 0.0).b; } if (k > 0.0) { h = mix(h, textureSampleLevel(nearL, round1, q / ${NEAR.size}.0, 0.0).b, k); }
  return smoothstep(-0.018, 0.018, p.y - snowHeight(p.xz, 0.02) + 0.010 - h); }
fn hidden(b: vec3<f32>, slack: f32) -> bool {
  if (b.z <= 0.05) { return true; } let at = vec2<f32>(b.x, -b.y) / b.z * 0.5 + 0.5; if (any(abs(at - 0.5) > vec2<f32>(0.56))) { return true; }
  return b.z > farOf(textureLoad(depth, vec2<i32>(clamp(at, vec2<f32>(0.0), vec2<f32>(0.9999)) * vec2<f32>(textureDimensions(depth))), 0)) + slack; }
fn discOf(far: f32) -> f32 { return min(90.0, abs(1.0 / A.lens.x - 1.0 / far) * A.lens.y * A.lens.z); } // how wide a point gets out of focus, in points of the picture
// Snow in the air passes most light onward, so it blazes with the sun behind it (Henyey and Greenstein). Against a low sun powder is golden.
fn lightInAir(p: vec3<f32>, g: f32, gold: f32) -> vec3<f32> {
  let toward = dot(normalize(p), A.sun.xyz); let phase = min(1.1, (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * toward, 1.5) * 0.105 + 0.07);
  var open = 1.0; if (known(p.xz) > 0.0) { open = pastSnow(p); } return A.sunC.rgb * mix(vec3<f32>(0.92, 0.95, 1.05), vec3<f32>(1.04, 0.87, 0.64), gold) * phase * open + A.skyC.rgb * 1.05; }
fn swirl(p: vec3<f32>) -> vec3<f32> { return vec3<f32>(waveAt(A.swirl[0], p.zy * 0.495), 0.6 * waveAt(A.swirl[1], p.xz * 0.44), waveAt(A.swirl[2], p.xy * 0.495)); }
struct Piece { ab: vec4<f32>, how: vec4<f32>, color: vec4<f32> } // where it was when the shutter opened and closed, in points; half its width, how much longer than wide, its disc, its own number`;
/** Something small smears into a line while the shutter is open: one corner of a flat picture that covers that line. */
export const DRAWN = `
struct Piece { ab: vec4<f32>, how: vec4<f32>, color: vec4<f32> }
@group(0) @binding(1) var<storage, read> pieces: array<Piece>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) at: vec2<f32>, @location(1) @interpolate(flat) color: vec4<f32>, @location(2) @interpolate(flat) how: vec4<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V {
  var o: V; let g = pieces[k]; if (g.color.a <= 0.0) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; }
  let c = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; let along = g.ab.zw - g.ab.xy; let long = length(along); let ahead = select(vec2<f32>(1.0, 0.0), along / max(long, 1e-4), long > 0.01);
  let q = mix(g.ab.xy, g.ab.zw, c.x * 0.5 + 0.5) + (ahead * c.x + vec2<f32>(-ahead.y, ahead.x) * c.y) * g.how.x; o.at = c; o.color = g.color; o.how = g.how; o.pos = vec4<f32>(q / (A.view.xy * 0.5), 0.5, 1.0); return o; }`;

/** The numbers of one kind of flying snow: the lens, the light, the wind so far. */
export class Airborne {
  constructor(device, rows) {
    this.device = device;
    this.f = new Float32Array((HEAD + rows) * 4);
    this.A = numbers(device, this.f.byteLength);
  }
  put(i, ...v) { this.f.set(v, i * 4); }
  /** o, view: as in docs/WOBBLE.md. */
  begin(o, view, blur) {
    const { eye } = view, dt = Math.max(o.dt, 1e-3), fast = this.last && eye.distanceTo(this.last) < Math.max(3, 70 * dt) ? eye.clone().sub(this.last).divideScalar(dt) : eye.clone().set(0, 0, 0), t = o.time;
    this.last = eye.clone();
    const far = Math.hypot(o.at.x - eye.x, o.at.y - eye.y, o.at.z - eye.z), xyz = v => (Array.isArray(v) ? v : [v.x, v.y, v.z]), ring = m => [m.x - eye.x, m.y - eye.z];
    this.put(0, 0, eye.y - ZERO, 0, t % 7200); this.put(1, ...xyz(view.right), view.tanX); this.put(2, ...xyz(view.up), view.tanY); this.put(3, ...xyz(view.back), SHUTTER);
    this.put(4, view.w, view.h, view.P10, view.P14); this.put(5, ...o.sun, o.gust); this.put(6, ...o.sunC, o.snowing); this.put(7, ...o.skyC, 0); this.put(8, ...ring(o.near), ...ring(o.wide));
    this.put(9, fast.x, fast.y, fast.z, 0); this.put(10, Math.min(5, Math.max(0.6, far)), blur, view.h / 2 / view.tanY, 0); // the lens is focused on him
    this.put(11, wrap(eye.x, 128), wrap(eye.z, 128), 0, 0); // both maps repeat after 128 m
    this.put(12, ...cells(eye.z * 0.495 + t * 0.23, eye.y * 0.495 + 7)); this.put(13, ...cells(eye.x * 0.44 + t * 0.19, eye.z * 0.44 + 31)); this.put(14, ...cells(eye.x * 0.495 + t * 0.21, eye.y * 0.495 + 57));
  }
  send() { this.device.queue.writeBuffer(this.A, 0, this.f); }
}
/** One program that keeps its lists of things to read, as long as they stay the same. */
export class Program {
  constructor(device, label, code, how) { this.device = device; const module = device.createShaderModule({ label, code: fit(code) }); this.pipe = how ? device.createRenderPipeline(how(module, label)) : device.createComputePipeline({ label, layout: 'auto', compute: { module, entryPoint: 'main' } }); }
  use(pass, things) {
    if (!this.things || things.some((t, i) => t !== this.things[i])) {
      this.things = things;
      this.group = this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: things.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView({ aspect: r.format.startsWith('depth') ? 'depth-only' : 'all' }) : r })).filter(t => t.resource) }); // null: a program that does not ask this one
    }
    pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group);
  }
}
/** Laid over what is there: light that is already multiplied by how much it covers. */
export const over = (module, label) => {
  const mixes = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  return { label, layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: 'rgba16float', blend: { color: mixes, alpha: mixes } }] }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' } };
};
