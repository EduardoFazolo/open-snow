import * as THREE from 'three/webgpu';
import { texture, texture3D, wgslFn, sampler, screenCoordinate, vec2, vec3, vec4, dot, screenUV } from 'three/tsl';
import { uniform } from '../shared.js';
import { Job, Rects, picture, level, numbers } from './job.js';
import { crystals, clods } from './tiles.js';
import { WobbleSky } from './sky.js';
import { Field, ZERO } from './field.js';
import { NEAR, MID, squeeze, skyColor } from './look.js';
import { daylight } from './lights.js';
import { oldMid } from './field.wgsl.js';
import { NOISE } from './noise.js';
import { drift } from './drift.js';
import { DenseLook } from './dense.js';
import { LOW, closeSpan } from '../replay/snow-history.js';
import { lumpMap } from '../snow/chop.js';
// A page of its own for one question (dense.html): is snow more like snow when its surface is drawn as a very dense little cloud? A patch made by rule, no mountain, no map files.
// Left a ridden run with old tracks and torn snow, right deep snow with one fresh track through it, the wind's ribs further on. Keys 1 the present look, 2 the dense cloud, 3 both; E and L the eye at 1.7 m and at 40 cm; Q the next light; drag to look, W A S D to walk.
// In pictures: ?way=a|b|c&cam=eye|low&sun=low|middle|against|shade. What the present look has in the game and not here: glints and stars, bloom, the maps beyond 14 m, haze, and the light other mountains throw.
const asked = new URLSearchParams(location.search), $ = id => document.getElementById(id), canvas = $('c');
const O = [56, 344], LEAN = [0.05, 0.14]; // where in the endless field of drifts the patch lies, and how the hill climbs along x and z
const plane = (x, z) => LEAN[0] * (x - O[0]) + LEAN[1] * (z - O[1]), edgeOf = z => -0.7 + 0.22 * Math.sin(0.9 * z) + 0.09 * Math.sin(2.3 * z + 1), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The same rule for the chip, for the maps (`wild`) and for the picture (`run`). */
const EDGE = 'fn dpEdge(l: vec2<f32>) -> f32 { return l.x + 0.7 - 0.22 * sin(0.9 * l.y) - 0.09 * sin(2.3 * l.y + 1.0); }',
  wildOf = wgslFn(`fn dpWild(p: vec2<f32>) -> f32 { let l = p - vec2<f32>(${O}); let e = dpEdge(l); return smoothstep(-0.25, 0.45, e) * (1.0 + smoothstep(-4.2, -6.4, l.y) * smoothstep(0.4, 1.6, e)); }\n${EDGE}`),
  runOf = wgslFn(`fn dpRun(l: vec2<f32>) -> f32 { return 1.0 - smoothstep(-0.30, 0.25, dpEdge(l)); }\n${EDGE}`),
  shape = wgslFn(`fn dpShape(p: vec2<f32>) -> vec3<f32> { let l = p - vec2<f32>(${O}); return vec3<f32>(${ZERO}.0 + dot(l, vec2<f32>(${LEAN})), ${LEAN}); }`);
const wildAt = (x, z) => { const e = x - O[0] - edgeOf(z - O[1]); return smooth(-0.25, 0.45, e) * (1 + smooth(4.2, 6.4, O[1] - z) * smooth(0.4, 1.6, e)); };
// ---- what earlier riders left: heights and broken snow, in the two pictures the game keeps of them (src/replay/snow-history.js, whose `pieces` stands here again) ----
const THEIRS = `${NOISE}\n${EDGE}
struct Strip { offset: vec2<i32>, n: i32, near: i32, pixel: f32, a: f32, b: f32, c: f32 }
@group(0) @binding(0) var<uniform> S: Strip; @group(0) @binding(1) var lumps1: texture_2d<f32>; @group(0) @binding(2) var tile1: sampler;
// d: metres from the middle of a track, wide: half its width. x: height, y: how much broken snow
fn track(d: f32, wide: f32, deep: f32, rim: f32, torn: f32, side: f32) -> vec3<f32> {
  let e = abs(d) / wide; let bank = exp(-pow((abs(d) - wide * 1.02 - 0.022) / 0.030, 2.0)) * mix(1.0, step(0.0, d * side) * 1.6 + 0.12, abs(side)); return vec3<f32>(-deep * exp(-e * e * e * e) + rim * bank, torn * bank, exp(-e * e * e * e)); }
fn theirs(p: vec2<f32>) -> vec2<f32> {
  let l = p - vec2<f32>(${O}); let e = dpEdge(l); let run = 1.0 - smoothstep(-0.30, 0.25, e); let ragged = 0.022 * wbLayered(p * 2.7, 4); let patch1 = wbLayered(p * 0.55 + 31.0, 3); let here = 0.55 + 0.9 * smoothstep(-0.3, 0.35, wbLayered(p * 1.3 + 7.0, 3));
  var h = 0.0; var much = run * clamp(0.05 + 0.75 * smoothstep(-0.02, 0.42, patch1), 0.0, 0.8);
  let t = array<vec3<f32>, 7>(track(l.x + 2.05 + 0.75 * sin(0.42 * l.y + 0.3) + ragged, 0.050, 0.026, 0.010, 0.75, 0.0), track(l.x + 1.62 + 0.72 * sin(0.42 * l.y + 0.35) + ragged, 0.040, 0.020, 0.007, 0.6, 0.0),
    track(l.x + 3.4 - 0.85 * sin(0.50 * l.y + 1.3) + ragged, 0.21, 0.016, 0.018, 0.95, 1.0), track(l.x + 4.9 + 0.5 * sin(0.61 * l.y) - 0.12 * l.y + ragged, 0.06, 0.028, 0.012, 0.8, 0.0), track(l.x + 2.7 + 0.31 * l.y + 0.2 * sin(1.1 * l.y) + ragged, 0.17, 0.013, 0.015, 0.9, -1.0),
    track(l.x + 1.2 - 0.16 * l.y + 0.12 * sin(0.8 * l.y + 2.0) + ragged, 0.04, 0.020, 0.008, 0.6, 0.0), track(l.x + 6.1 - 0.4 * sin(0.45 * l.y + 2.2) + ragged, 0.24, 0.014, 0.018, 0.95, -1.0));
  for (var i = 0; i < 7; i++) { let k = t[i]; much *= 1.0 - 0.88 * run * k.z; h = h * (1.0 - 0.8 * k.z) + run * k.x * here; much = max(much, run * k.y * here); }
  // what skis have shoved out of the run lies in a loose bank along it
  let bank = exp(-pow((e + 0.10 + 0.10 * patch1) / 0.24, 2.0)); h += 0.030 * bank * here; much = max(much, clamp(1.05 * bank * here, 0.0, 1.0));
  // somebody went through the deep snow before the last wind: soft and half filled
  let old = track(l.x - 4.35 - 0.55 * sin(0.36 * l.y + 0.8) + ragged, 0.13, 0.060, 0.022, 0.10, 0.0); h += (1.0 - run) * old.x; return vec2<f32>(h, clamp(much, 0.0, 1.0)); }
fn pieces(c: vec2<i32>, p: vec2<f32>, much: f32) -> f32 { if (much < 0.02) { return 0.0; }
  let at = (vec2<f32>(c) + 0.5) * S.pixel / 16.0; let fine = log2(f32(textureDimensions(lumps1).x) * S.pixel / 16.0); let wide = textureSampleLevel(lumps1, tile1, p / 64.0, 5.0).z; let some = clamp(much * (1.05 + 1.9 * wide), 0.0, 1.0); let rest = 1.0 - some;
  let heaps = smoothstep(0.19, 0.28, textureSampleLevel(lumps1, tile1, p / 25.6 + 0.4, 5.0).z + 0.10 * (much - 0.6)); let small = textureSampleLevel(lumps1, tile1, at * 4.0, max(0.0, fine + 2.0)).z - 0.05 - 0.62 * rest * sqrt(rest); let tiny = textureSampleLevel(lumps1, tile1, at.yx * 2.0 + 0.13, max(0.0, fine + 1.0)).z - 0.08 - 0.40 * (1.0 - some * heaps);
  let large = textureSampleLevel(lumps1, tile1, at + 0.31, max(0.0, fine)).z - 0.24 - 0.60 * (1.0 - some * smoothstep(0.70, 1.0, heaps)); let few = 1.0 - smoothstep(0.02, 0.30, much); let strewn = textureSampleLevel(lumps1, tile1, at.yx * 7.0 + 0.57, max(0.0, fine + 2.8)).z - 0.09 - 0.27 * few;
  return max(0.0, max(max(small * 0.058, tiny * 0.092), max(large * 0.14, strewn * 0.040))); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let c = S.offset + vec2<i32>(id.xy); let p = (vec2<f32>(c) + 0.5) * S.pixel; let g = S.pixel; let o = theirs(p); let w = ((c % S.n) + S.n) % S.n; let high = o.x + pieces(c, p, o.y);`;
const CLOSE = 3072;
// ---- the eye's way down to the drawn height: what the mesh and `hit` do in the game ----
const meets = wgslFn(`fn dpMeets(way: vec3<f32>, eye: f32, dotted: f32, mids: vec4<f32>, middle: vec4<f32>, rings: vec4<f32>, body: vec4<f32>, edge1: vec4<f32>, thick: f32, s: sampler, nd: texture_2d<f32>, md: texture_2d<f32>) -> vec4<f32> {
  let fall = dot(way.xz, vec2<f32>(${LEAN})) - way.y; var t = max(0.0, (eye - 0.98) / max(fall, 1e-4)); if (fall < 1e-4) { t = 0.0; } var last = t; var on = false;
  for (var i = 0; i < 220; i++) { let m = eye - fall * t; if (m > 0.99 && fall <= 1e-4) { break; } if (t > 15.5) { break; } let gap = m - dpHigh(way, t, dotted, mids, middle, rings, body, edge1, thick, s, nd, md); if (gap <= 0.0) { on = true; break; } last = t; t += clamp(gap * 0.55, 0.0012 + 0.0011 * t, 0.4); }
  if (on) { var a = last; var b = t; for (var i = 0; i < 9; i++) { let c = 0.5 * (a + b); if (eye - fall * c > dpHigh(way, c, dotted, mids, middle, rings, body, edge1, thick, s, nd, md)) { a = c; } else { b = c; } } return vec4<f32>(b, eye - fall * b, 0.0, 1.0); }
  if (fall <= 0.0008) { return vec4<f32>(-1.0, 0.0, 0.0, 1.0); } let far = (eye - 0.3) / fall; return vec4<f32>(max(far, 0.05), 0.3, 0.0, 1.0); }
fn dpHigh(way: vec3<f32>, t: f32, dotted: f32, mids: vec4<f32>, middle: vec4<f32>, rings: vec4<f32>, body: vec4<f32>, edge1: vec4<f32>, thick: f32, s: sampler, nd: texture_2d<f32>, md: texture_2d<f32>) -> f32 {
  let p = way.xz * t; let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let em = max(abs(p.x - middle.x), abs(p.y - middle.y)); let kn = 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, en); let km = 1.0 - smoothstep(12.0, 13.6, em); var h = 0.3; let wide = 0.7 * t * dotted;
  if (km > 0.0 && kn < 1.0) { h = mix(h, textureSampleLevel(md, s, p / ${MID.size}.0 + middle.zw, max(0.0, log2(wide * ${MID.n / MID.size}.0))).z, km); }
  if (kn > 0.0) { let d = textureSampleLevel(nd, s, p / ${NEAR.size}.0 + rings.xy, max(0.0, log2(wide * ${NEAR.n / NEAR.size}.0))); h = mix(h, d.z + min(thick, 1.0) * (1.0 - smoothstep(edge1.z, edge1.w, max(en, t))) * select((0.013 + body.z + 0.002) * smoothstep(0.0, 0.2, d.w), 0.4 * body.x + 0.013 * smoothstep(0.03, 0.5, d.w) + body.z + 0.002, thick < 1.5) * sqrt(1.0 + dot(d.xy, d.xy)), kn); }
  return h; }`);
// One dot of the picture on the ground, across and down: from the way the eye turns and how the snow leans there as a whole.
const foot = wgslFn(`fn dpFoot(way: vec3<f32>, t: f32, next: vec3<f32>, mids: vec4<f32>, middle: vec4<f32>, rings: vec4<f32>, s: sampler, nd: texture_2d<f32>, md: texture_2d<f32>) -> vec3<f32> {
  let p = way * t; let en = max(abs(p.x - mids.x), abs(p.z - mids.y)); let em = max(abs(p.x - middle.x), abs(p.z - middle.y)); var g = mix(vec2<f32>(${LEAN}), textureSampleLevel(md, s, p.xz / ${MID.size}.0 + middle.zw, 3.0).xy, 1.0 - smoothstep(12.0, 13.6, em)); g = mix(g, textureSampleLevel(nd, s, p.xz / ${NEAR.size}.0 + rings.xy, 5.0).xy, 1.0 - smoothstep(5.0, 6.0, en));
  var n = normalize(vec3<f32>(-g.x, 1.0, -g.y)); n = normalize(n - way * max(0.0, dot(way, n) + 0.12)); let there = min(dot(next, n), -0.05); let step1 = next * min(dot(p, n) / there, t * 1.5) - p; let long1 = length(step1); return step1 * min(1.0, 0.25 * t / max(long1, 1e-6)); }`);

const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), timed = adapter.features.has('timestamp-query'),
  renderer = new THREE.WebGPURenderer({ canvas, antialias: false, requiredFeatures: timed ? ['timestamp-query'] : [], requiredLimits: { maxTextureDimension2D: 16384, maxBufferSize: 1 << 30, maxSampledTexturesPerShaderStage: Math.min(48, adapter.limits.maxSampledTexturesPerShaderStage) } });
await renderer.init();
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
const device = renderer.backend.device, foreign = t => texture(Object.assign(new THREE.ExternalTexture(t), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, isArrayTexture: t.dimension === '2d' && t.depthOrArrayLayers > 1 }));
device.addEventListener('uncapturederror', e => console.error('chip: ' + e.error.message.slice(0, 1200)));
while (!lumpMap.image) await new Promise(r => setTimeout(r, 30));
renderer.initTexture(lumpMap);
const heap = renderer.backend.get(lumpMap).texture;
// Something that reads smoothly, for every picture that brings no sampler of its own.
const smoothly = Object.assign(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, generateMipmaps: true, needsUpdate: true }), by = texture(smoothly);
const one = (format, bytes) => { const t = device.createTexture({ size: [1, 1], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); if (bytes) device.queue.writeTexture({ texture: t }, bytes, {}, [1, 1]); return t; }, none = one('rgba16float'), nobody = one('rgba8unorm', new Uint8Array([128, 128, LOW * 637.5, 128]));

const rects = new Rects(device), tiles = clods(device), air = new WobbleSky(device), m = NEAR.n / 2, lays = { light: picture(device, [m, m, 2], 'rgba16float'), glow: picture(device, [m, m, 2], 'rgba16float') }, cells = MID.n / MID.size,
  old = picture(device, NEAR.n, 'rgba16float'), close = picture(device, CLOSE, 'rgba8unorm', { mips: 5 }), field = o => new Field(renderer, rects, tiles.heights, o),
  mid = field({ size: MID.size, n: MID.n, m, every: MID.n / 256, move: MID.n / 64, snap: MID.n / 32, rim: 2 * cells, edge: Math.round(1.4 * cells), hides: 2, asks: oldMid, old: close, lays: { ...lays, at: 1 } }),
  near = field({ size: NEAR.size, n: NEAR.n, m, every: NEAR.n / 256, move: NEAR.n / 64, snap: NEAR.n / 32, edge: Math.round((1.5 * NEAR.n) / NEAR.size), fine: true, outer: mid, old, lays: { ...lays, at: 0 } });
for (const f of [near, mid]) f.over(p => shape({ p }), p => wildOf({ p }));
{ // earlier riders, once
  const tile = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }), e = device.createCommandEncoder(), p = e.beginComputePass(),
    strip = (n, span) => { const b = numbers(device, 32), px = span / n, i = new Int32Array(8), f = new Float32Array(i.buffer); i[0] = Math.round(O[0] / px - n / 2); i[1] = Math.round(O[1] / px - n / 2); i[2] = n; f[4] = px; device.queue.writeBuffer(b, 0, i); return b; };
  new Job(device, 'dense old near', `${THEIRS} textureStore(out, w, vec4<f32>(high, o.y, 0.0, 0.0)); }\n@group(0) @binding(3) var out: texture_storage_2d<rgba16float, write>;`, [strip(NEAR.n, NEAR.size), heap, tile, old]).run(p, NEAR.n / 8, NEAR.n / 8);
  new Job(device, 'dense old close', `${THEIRS} let dh = vec2<f32>(theirs(p + vec2<f32>(g, 0.0)).x - theirs(p - vec2<f32>(g, 0.0)).x, theirs(p + vec2<f32>(0.0, g)).x - theirs(p - vec2<f32>(0.0, g)).x); textureStore(out, w, vec4<f32>(0.502 + dh * (0.5 / g), (high + ${LOW}) * 2.5, 0.5 + o.y / 2.2)); }\n@group(0) @binding(3) var out: texture_storage_2d<rgba8unorm, write>;`, [strip(CLOSE, closeSpan), heap, tile, level(close, 0)]).run(p, CLOSE / 8, CLOSE / 8);
  const down = new Job(device, 'dense old smaller', '@group(0) @binding(0) var a: texture_2d<f32>; @group(0) @binding(1) var b: texture_storage_2d<rgba8unorm, write>; @compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let q = vec2<i32>(id.xy) * 2; textureStore(b, vec2<i32>(id.xy), 0.25 * (textureLoad(a, q, 0) + textureLoad(a, q + vec2<i32>(1, 0), 0) + textureLoad(a, q + vec2<i32>(0, 1), 0) + textureLoad(a, q + 1, 0))); }');
  for (let l = 1; l < 5; l++) down.run(p, (CLOSE >> l) / 8, (CLOSE >> l) / 8, 1, down.with([level(close, l - 1), level(close, l)]));
  p.end(); device.queue.submit([e.finish()]);
}
const look = new DenseLook({ crystals: foreign(crystals(device)), clods: foreign(tiles.slopes), nd: foreign(near.detail), nl: foreign(lays.light), ng: foreign(lays.glow), md: foreign(mid.detail), wd: foreign(none), wl: foreign(none), wg: foreign(none), sky: foreign(air.light), cast1: foreign(none), fd: foreign(none), o1: foreign(close), o2: foreign(nobody), o3: foreign(nobody), heap: foreign(heap) }, device);
look.way.value = 1;
look.used.value = 0.55;

// ---- light and camera, as `relight` in game.js sets them for open snow by day ----
const SUNS = { low: [10, 105], middle: [32, 62], against: [13, 14], shade: [24, 100] }, view = { exposure: uniform(1), balance: uniform(new THREE.Vector3(1, 1, 1)), curve: uniform(new THREE.Vector4(1.25, 0.42, 1.05, 0)), corner: uniform(0.5), lit: uniform(1) }, up1 = device.createBuffer({ size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
const lum = (r, g, b) => 0.3 * r + 0.55 * g + 0.15 * b, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), paler = (v, much) => { const l = lum(...v), w = v.map(x => (Math.max(x, 0) / l) ** much), k = l / lum(...w); return w.map(x => x * k); };
let sun = [0, 1, 0];
async function light(name) {
  const [el, from] = SUNS[name] ?? name.split(':').map(Number), a = (from * Math.PI) / 180, e = (el * Math.PI) / 180, lit = name === 'shade' ? 0 : 1, kind = daylight(el); sun = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
  const c = air.update(sun, kind); air.step(true); const o = device.createCommandEncoder(); o.copyTextureToBuffer({ texture: air.light0, origin: [32, 63] }, { buffer: up1, bytesPerRow: 256 }, [1, 1]); device.queue.submit([o.finish()]); air.show();
  await up1.mapAsync(GPUMapMode.READ); const sky = [...new Uint16Array(up1.getMappedRange(), 0, 3)].map(THREE.DataUtils.fromHalfFloat); up1.unmap();
  look.sun.value.set(...sun); look.sunColor.value.set(...c); view.lit.value = lit;
  const f = lit * Math.max(0, (sun[1] - LEAN[0] * sun[0] - LEAN[1] * sun[2]) / Math.hypot(1, ...LEAN)), M = sky.map((v, i) => c[i] * f + v), all = lum(...M), sunny = clamp((lum(...c) * f) / all, 0, 1), more = 0.36 / (0.94 * all), goal = clamp((more ** (more > 1 ? -0.5 : 0.6) * 0.52) / kind.exposure, 0.2, Math.max(1, 3.2 / kind.exposure)), back = (more > 1 ? more ** 1.4 : 1) ** 1.15,
    much = clamp(Math.max(1, goal ** -0.85) * back, 1, 3.6), gains = M.map(v => clamp(all / v, 0.4, 2.5) ** (0.35 * (1 - sunny))), [r1, g1, b1] = sky.map((v, i) => c[i] * f + v * much); gains[1] *= clamp(Math.sqrt(r1 * b1) / g1, 0.9, 1.2) ** sunny;
  const warm = clamp(0.94 / ((M[0] * gains[0]) / (M[2] * gains[2])), 0.6, 1) ** (sunny * 0.5); gains[0] *= warm; gains[2] /= warm; gains[1] *= 0.965 ** sunny; const same = all / lum(...M.map((v, i) => v * gains[i]));
  view.balance.value.set(...gains.map(v => v * same)); const grey = paler(sky, 0.8); look.fill(much, grey.map((v, i) => clamp(v / sky[i], 0.6, 1.6))); view.exposure.value = kind.exposure * goal; near.hasLight = mid.hasLight = null; n = 0; return { exposure: view.exposure.value, much };
}
// ---- the snow: the maps stand still round the patch, a board goes through the deep snow once ----
const MIDDLE = [O[0], O[1] - 0.8];
function maps(pushes = [], dt = 0) { const e = device.createCommandEncoder(), p = e.beginComputePass(); mid.step(p, ...MIDDLE, pushes, sun, dt, 0, LEAN); near.step(p, ...MIDDLE, pushes, sun, dt, 0, LEAN); p.end(); rects.send(); device.queue.submit([e.finish()]); n = 0; }
function ride() {
  const at = z => { const x = 1.75 + 0.95 * Math.sin(0.62 * z + 0.5), lx = x + O[0], lz = z + O[1], dx = 0.95 * 0.62 * Math.cos(0.62 * z + 0.5), bend = -Math.sin(0.62 * z + 0.5), edge = -0.42 * bend, T = new THREE.Vector3(-dx, 0, -1).normalize(), A = new THREE.Vector3(-T.z, 0, T.x); // he looks along T, A lies to his right
    const g = v => LEAN[0] * v.x + LEAN[1] * v.z; T.y = g(T); T.normalize(); A.y = g(A) + edge; A.normalize(); return { a: [lx, ZERO + plane(lx, lz) + drift(lx, lz, wildAt(lx, lz)) - 0.15 - 0.03 * Math.abs(bend), lz], T: T.toArray(), S: A.toArray() }; };
  let was = at(3.9); const all = []; for (let z = 3.82; z > -7.6; z -= 0.08) { const now = at(z); all.push({ kind: 1, a: was.a, aT: was.T, aS: was.S, b: now.a, bT: now.T, bS: now.S, much: 1 }); was = now; }
  for (let i = 0; i < all.length; i += 6) maps(all.slice(i, i + 6), 1 / 60);
  for (let i = 0; i < 30; i++) maps([], 1 / 60);
}
// ---- drawing ----
const W = { cam: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3()), up: uniform(new THREE.Vector3()), on: uniform(new THREE.Vector3()), size: uniform(new THREE.Vector2(1, 1)), shake: uniform(new THREE.Vector2()), eye: uniform(1), dotted: uniform(0.001), tick: uniform(0), share: uniform(1), thick: uniform(1) };
const rayOf = wgslFn('fn dpRay(p: vec2<f32>, size: vec2<f32>, right: vec3<f32>, up: vec3<f32>, on: vec3<f32>) -> vec3<f32> { let q = p / size * 2.0 - 1.0; return normalize(on + right * q.x - up * q.y); }'), ray = (x, y) => rayOf({ p: screenCoordinate.xy.add(W.shake).add(vec2(x, y)), size: W.size, right: W.right, up: W.up, on: W.on }),
  dithered = wgslFn('fn dpDither(p: vec2<f32>, k: f32) -> f32 { return fract(52.9829189 * fract(dot(floor(p), vec2<f32>(0.06711056, 0.00583715))) + k * 0.61803399); }'), target = (type, format) => new THREE.RenderTarget(4, 4, { type, format, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }),
  far = target(THREE.FloatType, THREE.RGBAFormat), seen = target(THREE.HalfFloatType, THREE.RGBAFormat), sum = target(THREE.HalfFloatType, THREE.RGBAFormat), quad = (node, more) => new THREE.QuadMesh(Object.assign(new THREE.NodeMaterial(), { fragmentNode: node, depthTest: false, depthWrite: false, ...more }));
const { nd, md } = look.maps, s = sampler(by), way = ray(0, 0).toVar(), spot = { mids: look.mids, middle: look.middle, rings: look.rings, s, nd, md };
const reach = quad(meets({ way, eye: W.eye, dotted: W.dotted, ...spot, body: look.body, edge1: look.edge, thick: W.thick }));
const here = texture(far.texture).load(screenCoordinate.xy).toVar(), t = here.x, near3 = way.mul(t).toVar(), world = near3.xz.add(W.cam.xz).toVar();
const painted = quad(vec4(here.x.lessThan(0).select(skyColor({ way: vec3(way.x, way.y.max(0.012), way.z).normalize(), sun: look.sun, t: foreign(air.map) }).mul(look.scale), look.color({ near3, far: t, dx: foot({ way, t, next: ray(1, 0), ...spot }).mul(0.7), dy: foot({ way, t, next: ray(0, 1), ...spot }).mul(0.7), slope: vec2(...LEAN), lit: view.lit, world, run: runOf({ l: world.sub(vec2(...O)) }), by, high: here.y, dither: dithered({ p: screenCoordinate.xy, k: W.tick }) })).min(vec3(60)), 1));
const added = quad(vec4(texture(seen.texture).load(screenCoordinate.xy).rgb, W.share), { transparent: true, blending: THREE.NormalBlending, premultipliedAlpha: false });
const o1 = screenUV.sub(0.5).mul(vec2(0.9, 1)), shown = quad(vec4(squeeze({ c: texture(sum.texture).load(screenCoordinate.xy).rgb.mul(view.exposure).mul(view.balance).mul(dot(o1, o1).mul(view.corner.negate()).add(1)), by: view.curve }), 1));
const cam = new THREE.PerspectiveCamera(71, 1, 0.01, 100), CAMS = { eye: [-0.15, 1.7, 0.9, 6, -25], low: [-0.35, 0.4, -0.2, 12, -21], run: [-1.6, 0.4, 0.2, -14, -24], deep: [2.6, 0.4, 0.3, 4, -22], edge: [0.75, 0.55, -0.6, 40, -33] }, WAYS = { a: 0, b: 1, c: 2 };
let n = 0, tick = 0, size = [0, 0];
const heightOf = (x, z) => plane(x, z) + drift(x, z, wildAt(x, z));
function place([x, up, z, head, pitch, fov = 71]) { cam.fov = fov; const a = (head * Math.PI) / 180, e = (pitch * Math.PI) / 180; cam.position.set(x + O[0], heightOf(x + O[0], z + O[1]) + up, z + O[1]); cam.lookAt(cam.position.x + Math.sin(a) * Math.cos(e), cam.position.y + Math.sin(e), cam.position.z - Math.cos(a) * Math.cos(e)); n = 0; }
function resize(w, h) { if (w === size[0] && h === size[1]) return; size = [w, h]; renderer.setPixelRatio(1); renderer.setSize(w, h, false); for (const r of [far, seen, sum]) r.setSize(w, h); n = 0; }
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, into = (to, q, clear = false) => { renderer.autoClear = clear; renderer.setRenderTarget(to); q.render(renderer); renderer.setRenderTarget(null); };
function aim() {
  cam.aspect = size[0] / size[1]; cam.updateMatrixWorld(); const h = Math.tan((cam.fov * Math.PI) / 360), e = cam.matrixWorld.elements; W.right.value.set(e[0], e[1], e[2]).multiplyScalar(h * cam.aspect); W.up.value.set(e[4], e[5], e[6]).multiplyScalar(h); W.on.value.set(-e[8], -e[9], -e[10]);
  W.cam.value.copy(cam.position); W.size.value.set(...size); W.dotted.value = (2 * h) / size[1]; W.eye.value = cam.position.y - plane(cam.position.x, cam.position.z); W.thick.value = look.way.value; look.follow(cam.position, near.mid, mid.mid, { x: 1e6, y: 1e6 }, { x: 1e6, y: 1e6 });
}
function frame(most = 256) { if (n >= most) return; tick++; n++; aim(); W.tick.value = tick % 1024; W.share.value = 1 / n; W.shake.value.set(halton((n % 128) + 1, 2) - 0.5, halton((n % 128) + 1, 3) - 0.5); into(far, reach); into(seen, painted); into(sum, added); into(null, shown); }
const wait = () => new Promise(requestAnimationFrame);
let lamp = asked.get('sun') ?? 'low';
resize(Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio));
await light(lamp); maps(); ride();
look.way.value = WAYS[asked.get('way')] ?? 1; place(CAMS[asked.get('cam')] ?? CAMS.eye);
const say = () => { $('t').textContent = `${['1 the present look', '2 dense cloud', '3 both'][look.way.value]} · ${lamp} · keys 1 2 3, E L R X G, Q light`; };
/** For tools/wobble/dense.mjs. */
globalThis.dense = { ready: true, look, view, near, mid, cam, device, renderer, W,
  async still(o) { // one picture, every dot looked at `times` times
    const { way: w = 'b', cam: c = 'eye', sun: l = 'low', times = 48, width = 1080, height = 720, js } = o; resize(width, height); look.way.value = WAYS[w]; if (js) new Function('look', 'view', js)(look, view); if (l !== lamp) { lamp = l; await light(l); maps(); } place(Array.isArray(c) ? c : CAMS[c]);
    for (let i = 0; i < times; i++) { await wait(); frame(times); if (i % 4 === 3) await device.queue.onSubmittedWorkDone(); } const e = new OffscreenCanvas(width, height); n--; frame(times + 1); e.getContext('2d').drawImage(canvas, 0, 0); return e; },
  /** Milliseconds the painting of the ground takes, the ways by turns, on the chip's own clock. */
  // By turns, on the chip's own clock: what painting the ground once costs, milliseconds.
  async speed({ cam: c = 'eye', sun: l = 'low', width = 1693, height = 963, ways = ['a', 'b', 'c'], rounds = 24 }) {
    if (!timed) return 'no clock on this chip'; resize(width, height); if (l !== lamp) { lamp = l; await light(l); maps(); } const all = Object.fromEntries(ways.map(w => [w, []])), most = 8, set = device.createQuerySet({ type: 'timestamp', count: most * 2 }), U = GPUBufferUsage,
      told = device.createBuffer({ size: most * 16, usage: U.QUERY_RESOLVE | U.COPY_SRC }), read = device.createBuffer({ size: most * 16, usage: U.COPY_DST | U.MAP_READ }), own = GPUCommandEncoder.prototype.beginRenderPass; let k = -1; place(CAMS[c]);
    GPUCommandEncoder.prototype.beginRenderPass = function (d) { if (k < 0 || k >= most) return own.call(this, d); const at = 2 * k++; return own.call(this, { ...d, label: d.label, colorAttachments: d.colorAttachments, timestampWrites: { querySet: set, beginningOfPassWriteIndex: at, endOfPassWriteIndex: at + 1 } }); };
    for (const w of ways) { look.way.value = WAYS[w]; aim(); into(far, reach); into(seen, painted); } await device.queue.onSubmittedWorkDone();
    for (let i = 0; i < rounds; i++) for (const w of ways) { await wait(); look.way.value = WAYS[w]; aim(); W.tick.value = ++tick % 1024; into(far, reach); k = 0; for (let j = 0; j < 5; j++) into(seen, painted); const n1 = k; k = -1;
      const e = device.createCommandEncoder(); e.resolveQuerySet(set, 0, n1 * 2, told, 0); e.copyBufferToBuffer(told, 0, read, 0, n1 * 16); device.queue.submit([e.finish()]); await read.mapAsync(GPUMapMode.READ); const v = new BigInt64Array(read.getMappedRange()), took = []; for (let j = 1; j < n1; j++) took.push(Number(v[2 * j + 1] - v[2 * j]) / 1e6); read.unmap(); all[w].push(Math.min(...took)); }
    GPUCommandEncoder.prototype.beginRenderPass = own; n = 0; return Object.fromEntries(ways.map(w => { const v = all[w].sort((a, b) => a - b); return [w, { best: +v[2].toFixed(2), middle: +v[v.length >> 1].toFixed(2) }]; })); },
};
if (!asked.has('still')) {
  say(); const keys = new Set(), head = { a: 6, e: -25 };
  addEventListener('keydown', async e => { const k = e.key.toLowerCase(); keys.add(k); if ('123'.includes(k)) { look.way.value = +k - 1; n = 0; } const c = { e: 'eye', l: 'low', r: 'run', x: 'deep', g: 'edge' }[k]; if (c) { place(CAMS[c]); [head.a, head.e] = CAMS[c].slice(3); } if (k === 'q') { const all = Object.keys(SUNS); lamp = all[(all.indexOf(lamp) + 1) % all.length]; await light(lamp); maps(); } say(); });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); canvas.addEventListener('pointermove', e => { if (e.buttons) { head.a -= e.movementX * 0.15; head.e = clamp(head.e + e.movementY * 0.15, -88, 30); turn(); } });
  const turn = () => { const a = (head.a * Math.PI) / 180, e = (head.e * Math.PI) / 180, p = cam.position; cam.lookAt(p.x + Math.sin(a) * Math.cos(e), p.y + Math.sin(e), p.z - Math.cos(a) * Math.cos(e)); n = 0; };
  let last = performance.now(); renderer.setAnimationLoop(now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; resize(Math.round(innerWidth * devicePixelRatio), Math.round(innerHeight * devicePixelRatio)); const go = keys.has('w') - keys.has('s'), side = keys.has('d') - keys.has('a');
    if (go || side) { const a = (head.a * Math.PI) / 180, p = cam.position, was = heightOf(p.x, p.z); p.x = clamp(p.x + (Math.sin(a) * go + Math.cos(a) * side) * dt * 1.2, O[0] - 4, O[0] + 4); p.z = clamp(p.z + (-Math.cos(a) * go + Math.sin(a) * side) * dt * 1.2, O[1] - 4, O[1] + 4); p.y += heightOf(p.x, p.z) - was; n = 0; } frame(); });
}
