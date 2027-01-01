// Heaped clouds and a sea of clouds. Shapes and light are those of cloud-lab by Lovis Odin (MIT, see LICENSE.cloud-lab), rebuilt so that a whole sky of them costs less than one did there:
// the shapes are baked into one large field once, clear air is stepped over in one stride, and the rest of the way (a ninth of the points a picture) is that of clouds.wgsl.js.
// Lengths in here are the lab's: its kilometre is `map.w` metres of ours. d: how deep inside a cloud, below 0 outside.
import { frame, GROUP, KNOTS, LAND } from './clouds.wgsl.js';
import { CLEAR } from './forms.js';
import { mountain, wgsl } from '../mountain.js';
import { number } from '../sixteen.js';
const HIGH = mountain.maps.wide.map(wgsl); // where the wide map's heights begin, and one step of them
export const FX = 512, // cells of the field, across
  FY = 64, // and up
  LX = 256, // of the light
  LY = 32,
  FORM = [112, 80, 112],
  GRAIN = 96, // of the noise
  TILES = 32, // squares across, each knows which clouds reach into it
  REACH = 14, // so many at most
  STRIDE = 4, // cells of the field in one cell of the map of clear air
  DUSK = 256; // points across of the map that says how high the mountains' shade reaches, over the same 40 km as the ground's shade
const heap = /* wgsl */ `
struct Heap {
  map: vec4<f32>, // width of the field, its height, its lower end, metres in a kilometre of the lab
  way: vec4<f32>, // how far it has drifted (x, z), seconds, 1: a sea
  direct: vec4<f32>, sky: vec4<f32>, bounce: vec4<f32>, // light as the camera's exposure makes it. w: height of the level base, how much the edges are eaten, drops in a kilometre
  paint: vec4<f32>, // from there back to the light of the game. w: longest step
  by: vec4<f32> // the curve of the game's camera: src/wobble/look.js, wbSqueeze
}
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn mask(d: f32) -> f32 { return smoothstep(-0.018, 0.181, d); }
fn cell(a: vec4<f32>) -> f32 { return dot(a.gba, vec3<f32>(0.64, 0.265, 0.095)) - 0.485; }`;
const start = frame + heap;

/** r: soft hills. g, b, a: lumps, 5, 11 and 23 of them across. */
export const grain = /* wgsl */ `
@group(0) @binding(0) var out: texture_storage_3d<rgba8unorm, write>;
fn hash(p: vec3<i32>) -> vec3<f32> { var q = vec3<u32>(p + vec3<i32>(4096)) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); let n = (q.x ^ q.y ^ q.z) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); return vec3<f32>(n >> vec3<u32>(8u)) / 16777215.0; }
fn wrap(p: vec3<i32>, n: i32) -> vec3<i32> { return ((p % n) + n) % n; }
fn hill(p: vec3<f32>, n: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); let u = f * f * (3.0 - 2.0 * f); var c = array<f32, 8>();
  for (var k = 0; k < 8; k++) { c[k] = hash(wrap(i + vec3<i32>(k & 1, (k >> 1) & 1, k >> 2), n) + n * 17).x; }
  let a = mix(vec4<f32>(c[0], c[2], c[4], c[6]), vec4<f32>(c[1], c[3], c[5], c[7]), u.x); let b = mix(a.xz, a.yw, u.y); return mix(b.x, b.y, u.z); }
fn lump(p: vec3<f32>, n: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); var d = 1.0;
  for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let o = vec3<i32>(x, y, z); let r = vec3<f32>(o) + hash(wrap(i + o, n) + n * 31) - f; d = min(d, dot(r, r)); } } } return 1.0 - sqrt(d); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let p = (vec3<f32>(id) + 0.5) / ${GRAIN}.0;
  textureStore(out, id, vec4<f32>(0.58 * hill(p, 4) + 0.25 * hill(p, 8) + 0.12 * hill(p, 16) + 0.05 * hill(p, 32), lump(p, 5), lump(p, 11), lump(p, 23))); }`;

/** Four clouds, each heaped up out of some 250 round lobes, one in each number of the picture. */
export const form = /* wgsl */ `
struct Lobe { at: vec4<f32>, size: vec4<f32> }
@group(0) @binding(0) var<storage, read> lobes: array<Lobe>; @group(0) @binding(1) var<uniform> box: array<vec4<f32>, 2>; @group(0) @binding(2) var out: texture_storage_3d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = id0 + vec3<u32>(0u, 0u, first.x); let p = ((vec3<f32>(id) + 0.5) / vec3<f32>(${FORM.join('.0, ')}.0) - 0.5) * box[0].xyz + vec3<f32>(0.0, box[0].w, 0.0); var o = vec4<f32>(-0.84); let n = i32(box[1].x);
  for (var v = 0; v < 4; v++) { var b = -0.84;
    for (var i = 0; i < n; i++) { let l = lobes[v * n + i]; let r = min(l.size.x, min(l.size.y, l.size.z)); if (r <= 0.0) { break; } let far = length((p - l.at.xyz) / l.size.xyz); if (far > 1.0 + min(0.86, 0.49 / r)) { continue; }
      let a = r * (1.0 - far); let t = max(0.0, l.at.w - abs(b - a)); b = max(a, b) + 0.25 * t * t / l.at.w; }
    o[v] = b; }
  textureStore(out, id, o / 1.68 + 0.5); }`;

/** The field: every cloud in its place, turned and sized its own way, with the lumps that make it a heap and not a balloon. */
export const build = format => start + /* wgsl */ `
struct Cloud { at: vec4<f32>, turn: vec4<f32>, own: vec4<f32> } // x, z, height of its foot, size; cos, sin, which form, mirrored; three numbers of its own
@group(0) @binding(0) var<uniform> H: Heap; @group(0) @binding(1) var nt: texture_3d<f32>; @group(0) @binding(2) var ns: sampler; @group(0) @binding(3) var forms: texture_3d<f32>; @group(0) @binding(4) var fs: sampler; @group(0) @binding(5) var<uniform> box: array<vec4<f32>, 2>;
@group(0) @binding(6) var<storage, read> clouds: array<Cloud>; @group(0) @binding(7) var<storage, read> tiles: array<u32>; @group(0) @binding(8) var out: texture_storage_3d<${format}, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
const freq = vec4<f32>(0.077, 0.147, 0.359, 0.782);
fn macro_(p: vec3<f32>, which: i32) -> f32 { return (textureSampleLevel(forms, fs, (p - vec3<f32>(0.0, box[0].w, 0.0)) / box[0].xyz + 0.5, 0.0)[which] - 0.5) * 1.68; }
/** One heaped cloud. fine: how far apart two cells are, seen from this cloud. */
fn heaped(p: vec3<f32>, which: i32, own: vec3<f32>, k: f32) -> f32 {
  if (macro_(p, which) < -0.61) { return -0.5; }
  let pn = p * pow(k, 0.4); let l = max(log2(H.map.x / ${FX}.0 / H.map.w * pow(k, -0.6) * ${GRAIN}.0 * freq) - 1.3, vec4<f32>(0.0));
  let m = textureSampleLevel(nt, ns, pn * freq.x + own, l.x); let a = textureSampleLevel(nt, ns, pn * freq.y + 0.064 * (m.brg - 0.5) + own, l.y);
  let b = textureSampleLevel(nt, ns, pn * freq.z + 0.046 * (a.rab - 0.5) + own, l.z); let c = textureSampleLevel(nt, ns, pn * freq.w + 0.041 * (b.rga - 0.5) + own, l.w); let eat = H.sky.w;
  var d = macro_(p + 0.49 * (a.rbg - 0.5) + 0.28 * (m.gbr - 0.5), which);
  d += 1.15 * (m.r - 0.5) + 0.38 * cell(a) + 0.75 * (a.r - 0.5) + eat * (0.25 * cell(b) + 0.04 * cell(c) + 0.47 * (b.r - 0.5) + 0.28 * (c.r - 0.5) - 0.045); // soft hills far more than round lumps: lumps of one size all over looked like cotton wool
  return min(d, p.y + 0.095 + 0.3 * (m.g - 0.5) + 0.11 * cell(b)); // where the drops begin to form it is level, but never like a ruler
}
@group(0) @binding(9) var<storage, read> clear: array<f32>;
/** Metres to the next run. */
fn off(p: vec2<f32>) -> f32 { let q = clamp((p / H.map.x + 0.5) * ${CLEAR}.0 - 0.5, vec2<f32>(0.0), vec2<f32>(${CLEAR - 1}.0)); let i = min(vec2<u32>(q), vec2<u32>(${CLEAR - 2}u)); let f = q - vec2<f32>(i); let k = i.x + i.y * ${CLEAR}u;
  return mix(mix(clear[k], clear[k + 1u], f.x), mix(clear[k + ${CLEAR}u], clear[k + ${CLEAR + 1}u], f.x), f.y); }
/** Cloud that fills the valleys: long swell, and heads that break through it. The noise fits the width of the field, so that it goes on without a seam. */
fn deck(p: vec3<f32>, heads0: f32, clear: f32, far: f32) -> f32 {
  let rep = H.map.w / H.map.x; let f = round(freq / rep) * rep; let l = max(log2(H.map.x / ${FX}.0 / H.map.w * ${GRAIN}.0 * freq) - 1.3, vec4<f32>(0.0));
  let m = textureSampleLevel(nt, ns, p * f.x, l.x); let a = textureSampleLevel(nt, ns, p * f.y + 0.064 * (m.brg - 0.5), l.y); let b = textureSampleLevel(nt, ns, p * f.z + 0.046 * (a.rab - 0.5), l.z); let c = textureSampleLevel(nt, ns, p * f.w + 0.041 * (b.rga - 0.5), l.w);
  let heads = mix(-0.84, heads0, far); var d = max(heads, min(1.18 - 0.92 * (1.0 - clear) + box[1].y * far + 1.22 * (m.r - 0.5) + 0.91 * cell(a) - p.y, p.y + 0.6)); d += 0.58 * (m.r - 0.5) + 0.52 * cell(a) + 0.23 * (a.r - 0.5) + H.sky.w * (0.43 * cell(b) + 0.275 * cell(c) + 0.24 * (b.r - 0.5) - 0.045);
  return min(d, p.y + 0.08 + 0.14 * (m.g - 0.5) + 0.15 * cell(b)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = id0 + vec3<u32>(0u, 0u, first.x); let u = (vec3<f32>(id) + 0.5) / vec3<f32>(${FX}.0, ${FY}.0, ${FX}.0); let wide = H.map.x; let w = vec3<f32>((u.x - 0.5) * wide, H.map.z + u.y * H.map.y, (u.z - 0.5) * wide);
  let t = vec2<u32>(id.xz * ${TILES}u / ${FX}u); let at = (t.x + t.y * ${TILES}u) * ${REACH}u; let sea = H.way.w > 0.5; var d = -0.5; var heads = -0.84;
  for (var i = 0u; i < ${REACH}u; i++) { let n = tiles[at + i]; if (n == 0u) { break; } let c = clouds[n - 1u]; let k = c.at.w; var o = w.xz - c.at.xy; o -= wide * round(o / wide); let s = k * H.map.w;
    let p = vec3<f32>((o.x * c.turn.x + o.y * c.turn.y) * c.turn.w, (w.y - c.at.z) / select(0.82, 1.0, sea), o.y * c.turn.x - o.x * c.turn.y) / s; let e = abs(p.xz) / box[0].xz; let wall = max(e.x, e.y); if (wall > 0.499) { continue; }
    if (sea) { heads = max(heads, mix(macro_(p, i32(c.turn.z)), -0.84, smoothstep(0.44, 0.498, wall))); } else { let v = mix(heaped(p, i32(c.turn.z), c.own.xyz, k), -0.5, smoothstep(0.456, 0.498, wall)); let out_ = min(v, 0.0); d = max(d, v * k - (1.0 - k) * out_ * out_ * 2.0); } }
  if (sea) { let r = off(w.xz); // no fog where he rides
    d = deck(vec3<f32>(w.x, w.y - H.direct.w, w.z) / H.map.w, heads, smoothstep(1100.0, 2900.0, r), smoothstep(2600.0, 6000.0, r)); } // no tower stands over somebody who rides
  textureStore(out, id, vec4<f32>(sat(mix(d, -0.5, smoothstep(0.456, 0.498, abs(u.y - 0.5))) + 0.5), 0.0, 0.0, 1.0)); }`;

/** How thick it is, half as fine: what the light is worked out from. */
export const thin = start + /* wgsl */ `
@group(0) @binding(0) var field: texture_3d<f32>; @group(0) @binding(1) var out: texture_storage_3d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) { let id = id0 + vec3<u32>(0u, 0u, first.x); var m = 0.0;
  for (var k = 0u; k < 8u; k++) { m += mask(textureLoad(field, id * 2u + vec3<u32>(k & 1u, (k >> 1u) & 1u, k >> 2u), 0).r - 0.5); } textureStore(out, id, vec4<f32>(m / 8.0, 0.0, 0.0, 1.0)); }`;

/** Clear air: how many large cells there are to the next cloud. First: is there anything here, or in the points right beside it? Between two points the field is read smoothly: a cell that only asked its own cut thin cloud off at its walls,
    and from close by the clouds had edges like stairs. Then the word spreads, at last it is written down. */
const X = FX / STRIDE,
  Y = FY / STRIDE;
export const clear = [`
@group(0) @binding(0) var field: texture_3d<f32>; @group(0) @binding(1) var<storage, read_write> a: array<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var m = 0.0;
  for (var k = 0; k < ${(STRIDE + 2) ** 3}; k++) { let p = vec3<i32>(id) * ${STRIDE} + vec3<i32>(k % ${STRIDE + 2}, (k / ${STRIDE + 2}) % ${STRIDE + 2}, k / ${(STRIDE + 2) ** 2}) - 1; m = max(m, textureLoad(field, vec3<i32>((p.x + ${FX}) % ${FX}, clamp(p.y, 0, ${FY - 1}), (p.z + ${FX}) % ${FX}), 0).r); }
  a[id.x + ${X}u * (id.y + ${Y}u * id.z)] = select(99u, 0u, m > 0.32); }`, `
@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var<storage, read_write> b: array<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var m = 99u; let p = vec3<i32>(id);
  for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let q = vec3<i32>((p.x + x + ${X}) % ${X}, clamp(p.y + y, 0, ${Y - 1}), (p.z + z + ${X}) % ${X}); m = min(m, a[u32(q.x + ${X} * (q.y + ${Y} * q.z))] + select(1u, 0u, x == 0 && y == 0 && z == 0)); } } }
  b[id.x + ${X}u * (id.y + ${Y}u * id.z)] = m; }`, `
@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var out: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { textureStore(out, id, vec4<f32>(f32(a[id.x + ${X}u * (id.y + ${Y}u * id.z)]) / 255.0, 0.0, 0.0, 1.0)); }`];

/** r: how much lies between here and the sun. g: open sky above. b: light that a cloud here gives on. a: open air below and beside. */
export const light = start + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var<uniform> H: Heap; @group(0) @binding(2) var dens: texture_3d<f32>; @group(0) @binding(3) var s: sampler; @group(0) @binding(4) var out: texture_storage_3d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
fn thick(u: vec3<f32>, l: f32) -> f32 { return textureSampleLevel(dens, s, u, max(l - 1.0, 0.0)).r; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let v = (vec3<f32>(id0 + vec3<u32>(0u, 0u, first.x)) + 0.5) / vec3<f32>(${LX}.0, ${LY}.0, ${LX}.0); let span = H.map.xyx / H.map.w; let sun = normalize(vec3<f32>(F.sun.x, max(F.sun.y, 0.03), F.sun.z)); let dir = sun / span;
  var u = v; var tau = 0.0; var len = 0.063;
  for (var i = 0; i < 15; i++) { tau += len * thick(u + dir * 0.49 * len, f32(i) * 0.28 - 0.8); if (tau * H.bounce.w > 85.0) { break; } u += dir * len; len *= 1.304; }
  tau *= H.bounce.w * mix(1.0, 0.65, H.way.w); let up = vec3<f32>(0.0, 1.0 / span.y, 0.0);
  let cover = 0.31 * thick(v + up * 0.11, 1.0) + 0.30 * thick(v + up * 0.32, 2.0) + 0.23 * thick(v + up * 0.74, 3.0) + 0.16 * thick(v + up * 1.54, 4.0);
  let side = normalize(vec3<f32>(sun.x, 0.001, sun.z)) / span; let low = 0.26 * thick(v - up * 0.12, 1.0) + 0.28 * thick(v - up * 0.29, 2.0) + 0.24 * thick(v + side * 0.38 - up * 0.16, 2.0) + 0.22 * thick(v + side * 0.89 - up * 0.3, 3.0);
  textureStore(out, id0 + vec3<u32>(0u, 0u, first.x), vec4<f32>(1.0 / (1.0 + 0.24 * tau), exp(-3.8 * cover), thick(v, 1.0) * (exp(-0.21 * tau) * 0.67 + 0.33 * exp(-0.047 * tau)), exp(-4.15 * low))); }`;

/** How much sun comes down to every place on the ground. */
export const land = start + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var<uniform> H: Heap; @group(0) @binding(2) var lit: texture_3d<f32>; @group(0) @binding(3) var s: sampler; @group(0) @binding(4) var peak: texture_2d<f32>; @group(0) @binding(5) var out: texture_storage_2d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = vec2<u32>(id0.x, id0.y + first.x * 8u); let at = (vec2<f32>(id) + 0.5) / ${LAND}.0 * 40000.0 - 20000.0; let c = textureLoad(peak, vec2<i32>(clamp((at + 20000.0) / 10.0, vec2<f32>(0.0), vec2<f32>(3999.0))), 0);
  let y = ${number('c')} * ${HIGH[1]} + ${HIGH[0]}; let up = max(H.map.z + 1.0 - y, 0.0) / max(F.sun.y, 0.05); let p = vec3<f32>(at.x, y, at.y) + F.sun.xyz * up; let h = (p.y - H.map.z) / H.map.y;
  let r = textureSampleLevel(lit, s, vec3<f32>((p.x - H.way.x) / H.map.x + 0.5, clamp(h, 0.016, 0.984), (p.z - H.way.y) / H.map.x + 0.5), 0.0).r;
  textureStore(out, id, vec4<f32>(select(0.05 + 0.95 * pow(r, 1.6), 1.0, h > 1.0), 0.0, 0.0, 1.0)); }`;

/** How much sun comes through to the eye: by the rule of the ground's shade, but wherever the eye is, also high over them. */
export const above = start + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var<uniform> H: Heap; @group(0) @binding(2) var lit: texture_3d<f32>; @group(0) @binding(3) var s: sampler; @group(0) @binding(4) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() { let p = F.eye.xyz + F.sun.xyz * (max(H.map.z + 1.0 - F.eye.y, 0.0) / max(F.sun.y, 0.05)); let h = (p.y - H.map.z) / H.map.y;
  let r = textureSampleLevel(lit, s, vec3<f32>((p.x - H.way.x) / H.map.x + 0.5, clamp(h, 0.016, 0.984), (p.z - H.way.y) / H.map.x + 0.5), 0.0).r; out[0] = select(0.05 + 0.95 * pow(r, 1.6), 1.0, h > 1.0); }`;

/** How high the shade of the mountains reaches over every place, by the rule of `sunny` in src/ground.js: a sea in a valley that has no sun any more glowed white among blue slopes. */
export const dusk = start + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var<uniform> H: Heap; @group(0) @binding(2) var peak: texture_2d<f32>; @group(0) @binding(3) var out: texture_storage_2d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id0: vec3<u32>) { let id = vec2<u32>(id0.x, id0.y + first.x * 2u); let at = (vec2<f32>(id) + 0.5) / ${DUSK}.0 * 40000.0 - 20000.0; let flat_ = max(length(F.sun.xz), 1e-4); let way = F.sun.xz / flat_; let rise = F.sun.y / flat_; var top = -9e3; var t = 60.0;
  for (var i = 0; i < 110; i++) { let p = at + way * t; if (max(abs(p.x), abs(p.y)) >= 20000.0) { break; } let c = textureLoad(peak, vec2<i32>(clamp((p + 20000.0) / 10.0, vec2<f32>(0.0), vec2<f32>(3999.0))), 0); top = max(top, ${number('c')} * ${HIGH[1]} + ${HIGH[0]} - rise * t - t * t / 14.8e6); t *= 1.055; }
  textureStore(out, id, vec4<f32>((top - H.map.z) / H.map.y * 0.8 + 0.1, 0.0, 0.0, 1.0)); }`;

/** The walk from the eye through the field. */
export const walk = start + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var<uniform> H: Heap; @group(0) @binding(2) var field: texture_3d<f32>; @group(0) @binding(3) var free: texture_3d<f32>; @group(0) @binding(4) var lit: texture_3d<f32>; @group(0) @binding(5) var nt: texture_3d<f32>; @group(0) @binding(6) var s: sampler; @group(0) @binding(7) var ns: sampler;
@group(0) @binding(8) var deep: texture_depth_2d; @group(0) @binding(9) var heaven: texture_2d<f32>; @group(0) @binding(10) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(11) var where_: texture_storage_2d<rgba16float, write>; @group(0) @binding(12) var shade: texture_2d<f32>;
/** Does the sun come over the mountains to here? */
fn sunny(p: vec3<f32>) -> f32 { let u = clamp((p.xz + 20000.0) / 40000.0, vec2<f32>(0.002), vec2<f32>(0.998)); return smoothstep(-70.0, 70.0, p.y - H.map.z - (textureSampleLevel(shade, s, u, 0.0).r - 0.1) * 1.25 * H.map.y); }
fn turnOf(d: vec3<f32>) -> vec3<f32> { let el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963; return textureSampleLevel(heaven, s, vec2<f32>(atan2(d.x, -d.z) / 6.2831853, sign(el) * sqrt(abs(el)) * 0.5 + 0.5), 0.0).rgb; }
fn mean(x: f32) -> f32 { if (abs(x) < 4e-3) { return 1.0 - x * 0.5; } return (1.0 - exp(-x)) / x; }
fn hg(c: f32, g: f32) -> f32 { let q = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (q * sqrt(q)); }
fn film(x: vec3<f32>) -> vec3<f32> { return pow(max(x * (1.32 * x + 0.159) / (x * (1.32 * x + 0.95) + 0.224), vec3<f32>(0.0)), vec3<f32>(0.48)); }
/** Light that ends as this very colour, once the game's camera has made its picture. */
fn undone(c: vec3<f32>) -> vec3<f32> { let e = clamp(c, vec3<f32>(0.0), vec3<f32>(0.995)); let y = select(pow((e + 0.055) / 1.055, vec3<f32>(2.4)), e / 12.92, e < vec3<f32>(0.04045)); return pow(y * H.by.y / (H.by.z - y), vec3<f32>(1.0 / H.by.x)) * H.paint.rgb; }
${KNOTS}
fn put(p: vec3<f32>) -> vec3<f32> { return vec3<f32>((p.x - H.way.x) / H.map.x + 0.5, (p.y - H.map.z) / H.map.y, (p.z - H.way.y) / H.map.x + 0.5); }
var<private> dice: f32; // another number for every point and picture
/** The last, finest lumps. q: the place in the lab's kilometres. l: how blurred they are at this distance. Reading the noise is the dearest thing in the whole walk, so only one of its levels is read, thrown for: on the mean the same as a mixture of two.
    And where the first lumps leave no hope of cloud the finer ones are not asked. */
fn boundary(q: vec3<f32>, d: f32, l: f32, fine: bool) -> f32 { let scroll = H.way.z * vec3<f32>(-0.0031, -0.0018, 0.00048); let at = max(floor(vec3<f32>(l, l + 1.38, l + 2.68) + dice), vec3<f32>(0.0)); let sea = H.way.w;
  let a = textureSampleLevel(nt, ns, q * 1.48 + scroll, at.x); var r = mix(0.07, 0.207, sea) * cell(a) + mix(0.32, 0.101, sea) * (a.r - 0.5); if (d + H.sky.w * (r + mix(0.03, 0.035, sea)) < mix(-0.03, -0.018, sea)) { return -0.4; }
  let b = textureSampleLevel(nt, ns, q * 3.84 + 0.047 * (a.brg - 0.5) + scroll * 1.72, at.y); r += mix(0.03, 0.096, sea) * cell(b) + mix(0.2, 0.0, sea) * (b.r - 0.5);
  if (fine) { let c = textureSampleLevel(nt, ns, q * 9.5 + 0.052 * (b.rab - 0.5) + scroll * 2.96, at.z); r += mix(0.01, 0.052, sea) * cell(c) + mix(0.11, 0.029, sea) * (c.r - 0.5); } return d + H.sky.w * r; }
/** Light that comes from here towards the eye. */
fn scatter(p: vec3<f32>, q: vec3<f32>, uv: vec3<f32>, dir: vec3<f32>, mu: f32, k: f32, phase: f32, l: f32, left: f32) -> vec3<f32> {
  var d = textureSampleLevel(field, s, uv + 0.035 * dir, 0.0).r - 0.5; if (abs(d) < 0.28 && left > 0.5) { d = boundary(q + 0.035 * F.sun.xyz, d, l + 0.5, false); } // the first steps towards the sun with every lump, or they have no form
  let k2 = mask(textureSampleLevel(field, s, uv + 0.128 * dir, 0.0).r - 0.5); let far = textureSampleLevel(lit, s, uv + 0.205 * dir, 0.0).r; let here = textureSampleLevel(lit, s, uv, 0.0);
  let tau = (0.014 * k + 0.063 * mask(d) + 0.128 * k2) * H.bounce.w * mix(1.0, 0.65, H.way.w) + (1.0 / max(0.022, far) - 1.0) / 0.24; let h = sat((q.y + 0.22) / 4.4);
  let many = (mix(0.45, 0.406, H.way.w) + 0.1 * mu) * exp(-0.32 * tau) + (mix(0.2, 0.221, H.way.w) + 0.02 * mu) * exp(-0.094 * tau) + mix(0.04, 0.068, H.way.w) * exp(-0.034 * tau); // light that has gone round inside
  let round_ = textureSampleLevel(lit, s, uv, 1.3).b * 0.31 + textureSampleLevel(lit, s, uv + vec3<f32>(0.0, 0.042, 0.0), 2.9).b * 0.52; // and what the lit heads near by throw on
  let sun = H.direct.rgb * sunny(p); let fill = H.sky.rgb * (0.038 + 0.095 * h + (0.16 + 0.34 * h) * here.g) + H.bounce.rgb * (0.245 + 0.19 * (1.0 - h)) + here.a * 0.24 * (H.bounce.rgb * 0.76 + sun * 0.041 + H.sky.rgb * 0.092);
  let away = smoothstep(0.03, 0.91, -mu); return (sun * (phase * exp(-tau) + many + round_) + fill) * mix(1.0, 0.88 * mix(0.6, 1.0, here.g), away); } // full in the light they keep a little back, so that their relief shows
@compute @workgroup_size(${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = vec2<f32>(F.right.w, F.up.w); if (f32(id.x) >= n.x || f32(id.y) >= n.y) { return; }
  let many = F.depth.w; let at = (vec2<f32>(id.xy) * many + F.size.zw + 0.5) / F.size.xy; let look = at * 2.0 - 1.0; let dir = normalize(F.ahead.xyz + F.right.xyz * look.x - F.up.xyz * look.y); let eye = F.eye.xyz; let km = H.map.w;
  // how far the ground is: the furthest of a few points round here, so that nothing is cut too soon at a ridge
  let dn = vec2<f32>(textureDimensions(deep)); var z = 9.0; let e = many / F.size.xy * 0.5;
  for (var k = 0; k < 5; k++) { let o = array<vec2<f32>, 5>(vec2<f32>(0.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, -1.0))[k]; z = min(z, textureLoad(deep, vec2<i32>(clamp(((at + o * e - 0.5) * F.more.y + 0.5) * dn, vec2<f32>(0.0), dn - 1.0)), 0)); }
  let along = dot(dir, F.ahead.xyz); var ground = F.ahead.w; if (z > 0.0) { ground = min(ground, F.depth.y / (z + F.depth.x) / along); }
  let a = (H.map.z - eye.y) / dir.y; let b = (H.map.z + H.map.y - eye.y) / dir.y; var t = max(min(a, b), 0.0); let end = min(max(a, b), ground);
  var col = vec3<f32>(0.0); var left = 1.0; var there = 0.0; var front = -1.0; var sumT = 0.0; var sumW = 0.0; var farT = 0.0; var farW = 0.0; var T = vec3<f32>(0.0); let mu = clamp(dot(dir, F.sun.xyz), -1.0, 1.0); let dot_ = 2.0 * length(F.up.xyz) / F.size.y;
  let phase = 0.22 + 0.335 * hg(mu, 0.64) + 0.043 * hg(mu, 0.89) + 0.13 * hg(mu, -0.28); let sd = F.sun.xyz * km / H.map.xyx; let foot = vec3<f32>(H.way.x, H.direct.w, H.way.y);
  let jit = fract(fract(52.9829189 * fract(dot(vec2<f32>(id.xy), vec2<f32>(0.06711056, 0.00583715)))) + F.depth.z * 0.61803399); let most = i32(F.sun.w) * 2; dice = fract(jit * 7.0 + 0.37);
  let grid = vec3<f32>(${X}.0, ${Y}.0, ${X}.0); let slow = dir * grid / H.map.xyx; let pace = select(slow, vec3<f32>(1e-9), abs(slow) < vec3<f32>(1e-9)); // large cells a metre
  var S = vec3<f32>(0.0); var lit_ = false; var owed = 0.0; var met = false; var fresh = 0; // what lies deep inside is hardly seen: longer steps, fewer lumps, and light is worked out only where it counts
  if (t < end) { for (var i = 0; i < most; i++) { if (t >= end || left < 0.015) { break; }
    let far = t / km; let ds = (1.0 + 2.0 * (1.0 - left)) * H.paint.w * km * (0.55 + 0.45 * smoothstep(0.0, 0.72, far) + 0.04 * far) * select(1.0, 0.6, fresh > 0); fresh--; let p = eye + dir * (t + jit * ds); let u = put(p);
    let in_ = vec3<f32>(fract(u.x), u.y, fract(u.z)) * grid; let open = min(textureLoad(free, vec3<i32>(clamp(in_, vec3<f32>(0.0), grid - 1.0)), 0).r * 255.0, 32.0);
    if (open > 0.5) { let wall = (floor(in_) + select(vec3<f32>(1.0 - open), vec3<f32>(open), pace > vec3<f32>(0.0)) - in_) / pace; t += jit * ds + max(min(wall.x, min(wall.y, wall.z)), 0.0) + 1.0; continue; } // on to where the empty box ends: rays that crept along beside a cloud ran out of strides, and far clouds were missing
    var d = textureSampleLevel(field, s, u, 0.0).r - 0.5; if (d < -0.17) { t += max(ds, (-0.17 - d) * 0.6 * km); continue; } let rim = smoothstep(-0.17, -0.05, d);
    let q = (p - foot) / km; let l = log2(max(dot_ * t / km * ${(1.48 * GRAIN).toFixed(1)}, 0.5)) - 1.2; if (d < 0.39) { d = boundary(q, d, l, l < 2.2 && left > 0.3); }
    var k = rim * smoothstep(-0.018, 0.06, d); // a sea ends on a slope without a veil
    if (H.way.w < 0.5) { // a heaped cloud frays: its rim is thin for a long way in, and thinner here than there. rim: gone before the walk takes it for clear air, or it ends in an outline like a coast on a map
      k = rim * pow(smoothstep(-0.03, 0.48, d), 1.3); if (k > 0.0002) { k *= 0.25 + 0.75 * smoothstep(0.38, 0.6, textureSampleLevel(nt, ns, q * vec3<f32>(0.42, 0.7, 0.42), 0.0).r + 0.9 * max(d - 0.25, 0.0)); } }
    if (k > 0.0002 && !met) { met = true; fresh = 6; continue; } // the first cloud: once more, and into it with finer strides. There all the grain came from
    if (k > 0.0002) { let run = min(ds, end - t); owed += left * (1.0 - exp(-k * H.bounce.w * F.eye.w * run / km)); if (!lit_ || owed > 0.035) { owed = 0.0; S = scatter(p, q, u, sd, mu, k, phase, l, left); lit_ = true; } var near = 1.0;
      if (far < 1.4) { let eddy = textureSampleLevel(nt, ns, q * 0.93 - H.way.z * 0.001, 0.0); let wet = smoothstep(0.12, 0.84, 0.62 * eddy.r + 0.38 * eddy.b); let close = smoothstep(0.16, 1.4, far); k *= mix(0.024 + 0.14 * wet, 1.0, close); near = mix(0.54 + wet * 0.87, 1.0, close); } // no even fog round the eye
      let w0 = left * (1.0 - exp(-k * H.bounce.w * F.eye.w * run / km)); // the ground cuts the last stride short: counted whole, lines ran across the snow
      let w = w0 * (1.0 - smoothstep(22000.0, 42000.0, t)); col += S * near * w; there += w; left -= w0; sumT += t * w; sumW += w; let g = w * smoothstep(60.0, 600.0, t); farT += t * g; farW += g; if (front < 0.0) { front = t; } T += w * clamp((KNOTS - t) / run, vec3<f32>(0.0), vec3<f32>(1.0)); }
    t += ds; } }
  if (end >= ground - 0.5) { T = beyond(T, there, ground); }
  left = 1.0 - there; left *= smoothstep(0.015, 0.12, left); // not even the sun shines through a thick one
  let veil = 1.0 - left; let faint = mix(smoothstep(0.0, 0.15, veil), 1.0, H.way.w); let full = veil * faint; // cloud is so much brighter than the blue behind it that the last hundredth of it would still draw a line round it
  let mid = select(30000.0, sumT / max(sumW, 1e-6), sumW > 1e-5); col = undone(film(col / max(there, 1e-5))) * full;
  if (full > 0.0) { // the air between
    let dy = dir.y * mid; let k = mid * exp(-eye.y / 2600.0) * mean(dy / 2600.0) * F.air.x; let through = exp(k * mix(vec3<f32>(-0.36e-4, -0.54e-4, -0.88e-4), vec3<f32>(-0.098e-4, -0.229e-4, -0.56e-4), F.air.y));
    col = col * through + turnOf(normalize(vec3<f32>(dir.x, max(dir.y, 0.02), dir.z))) * 0.85 * (1.0 - through) * full; }
  // By which distance the picture is carried on to the next one: that of what has edges. Mist round the eye has none, so the clouds behind it count, or the ground they end on: carried on by the mist's 50 metres, a far ridge fell into blocks while he rode.
  let holds = (farT + 0.03 * select(mid, mix(mid, ground, left), end >= ground - 0.5)) / (farW + 0.03);
  textureStore(out, id.xy, vec4<f32>(col, full));
  let open3 = 1.0 - T; textureStore(where_, id.xy, vec4<f32>(select(30000.0, holds, front >= 0.0), faint * (1.0 - open3 * smoothstep(vec3<f32>(0.015), vec3<f32>(0.12), open3)))); // what stands in it fades by its own distance
}`;
