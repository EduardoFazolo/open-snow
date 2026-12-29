// Real clouds: a field of water drops 33 km wide that repeats, lit by the sun through its own depth, and walked through by every look into the sky.
// After Schneider and Vos (Guerrilla, "Nubis" 2015 to 2023), Hillaire (Frostbite 2016) and Wrenninge (light that goes round many times).
import { belt, mountain, wgsl } from '../mountain.js';
const HIGH = mountain.maps.wide.map(wgsl), // where the wide map's heights begin, and one step of them
  at2 = p => `vec2<f32>(${p.map(wgsl).join(', ')})`,
  { clear = [[0, 0], [1, 0]] } = mountain, // a line along the runs, x and z of its corners: no cloud of the mountains hangs over it. Without one, round the middle of the maps
  away = clear.slice(1).map((p, i) => `off(at, ${at2(clear[i])}, ${at2(p)})`).reduce((a, b) => `min(${a}, ${b})`);
export const SX = 384, // cells of the field, across
  SY = 64, // and up
  NOISE = 128,
  FAR = 3000, // metres: the furthest empty stretch the field can tell of
  GROUP = 8;

/** What every step knows. Written once a picture by clouds.js. */
export const frame = /* wgsl */ `
struct Frame {
  eye: vec4<f32>, right: vec4<f32>, up: vec4<f32>, ahead: vec4<f32>, // w: seconds, width and height of the walked picture, how far it looks
  before: mat4x4<f32>, sun: vec4<f32>, sunC: vec4<f32>, sky: vec4<f32>, // w: how many steps, how much of the clouds is there (they fade in and out), light thrown up by the snow
  layer: vec4<f32>, // base, height, width of the field, drops per metre
  wind: vec4<f32>, // how far the field has drifted (x, z), how torn the edges are, how fine
  depth: vec4<f32>, // how the game packs depth (2), number of the picture, how many points share one look
  size: vec4<f32>, // of the finished cloud picture, and which point's turn it is
  kind: vec4<f32>, // cover, flat 0..1, seed, over 0.3: soft and drawn out, 1: and made by the mountains
  air: vec4<f32>, // haze, clean air, movement of the field since the last picture (x, z)
  more: vec4<f32> // soft edge, how tall big clouds grow, 1: forget the last picture, share of light from inside
}`;
const tools = /* wgsl */ `
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn remap(x: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + clamp((x - a) / (b - a), 0.0, 1.0) * (d - c); }`;

/** The noise all shapes are made of. r: billows on soft hills. g: large billows. b: small billows. a: fine threads. */
export const noise = /* wgsl */ `
@group(0) @binding(0) var out: texture_storage_3d<rgba8unorm, write>;
fn hash(p: vec3<i32>) -> vec3<f32> { var q = vec3<u32>(p + vec3<i32>(4096)) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); let n = (q.x ^ q.y ^ q.z) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); return vec3<f32>(n >> vec3<u32>(8u)) / 16777215.0; }
fn wrap(p: vec3<i32>, n: i32) -> vec3<i32> { return ((p % n) + n) % n; }
fn worley(p: vec3<f32>, n: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); var d = 9.0;
  for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let o = vec3<i32>(x, y, z); let r = vec3<f32>(o) + hash(wrap(i + o, n) + n * 31) - f; d = min(d, dot(r, r)); } } } return 1.0 - clamp(sqrt(d), 0.0, 1.0); }
fn perlin(p: vec3<f32>, n: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var c = array<f32, 8>();
  for (var k = 0; k < 8; k++) { let o = vec3<i32>(k & 1, (k >> 1) & 1, k >> 2); c[k] = dot(hash(wrap(i + o, n) + n * 17) * 2.0 - 1.0, f - vec3<f32>(o)); }
  let a = mix(vec4<f32>(c[0], c[2], c[4], c[6]), vec4<f32>(c[1], c[3], c[5], c[7]), u.x); let b = mix(a.xz, a.yw, u.y); return mix(b.x, b.y, u.z); }
fn hills(p: vec3<f32>, n: i32) -> f32 { return perlin(p, n) * 0.62 + perlin(p, n * 2) * 0.27 + perlin(p, n * 4) * 0.13 + perlin(p, n * 8) * 0.06; }
fn heaps(p: vec3<f32>, n: i32) -> f32 { return worley(p, n) * 0.625 + worley(p, n * 2) * 0.25 + worley(p, n * 4) * 0.125; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = (vec3<f32>(id) + 0.5) / ${NOISE}.0; let big = heaps(p, 4); let h = clamp(hills(p, 4) * 1.05 + 0.5, 0.0, 1.0);
  let t = p + (vec3<f32>(perlin(p + 0.21, 8), perlin(p + 0.47, 8), perlin(p + 0.83, 8))) * 0.05;
  let thread = 1.0 - abs(perlin(t, 8) * 1.1 + perlin(t, 16) * 0.6 + perlin(t, 32) * 0.3) * 1.7;
  textureStore(out, id, vec4<f32>(clamp((h - (1.0 - big)) / big * 0.5 + 0.5, 0.0, 1.0), big, heaps(p, 10), clamp(thread, 0.0, 1.0)));
}`;
/** Smaller and smaller copies, so that far clouds do not sparkle. */
export const smaller = /* wgsl */ `
@group(0) @binding(0) var from_: texture_3d<f32>; @group(0) @binding(1) var out: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var s = vec4<f32>(0.0);
  for (var k = 0u; k < 8u; k++) { s += textureLoad(from_, id * 2u + vec3<u32>(k & 1u, (k >> 1u) & 1u, k >> 2u), 0); } textureStore(out, id, s / 8.0); }`;

/** The mountains as the wind feels them, over the 40 km of land. r: rounded height, some 700 m wide. g: the country round it, 6 km wide. */
export const crest = `
@group(0) @binding(0) var peak: texture_2d<f32>; @group(0) @binding(1) var out: texture_storage_2d<rgba16float, write>;
fn high(p: vec2<f32>) -> f32 { let c = textureLoad(peak, vec2<i32>(clamp((p + 20000.0) / 10.0, vec2<f32>(0.0), vec2<f32>(3999.0))), 0).xy * 255.0; return (c.x + c.y * 256.0) * ${HIGH[1]} + ${HIGH[0]}; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = (vec2<f32>(id.xy) + 0.5) / ${SX}.0 * 40000.0 - 20000.0; var a = 0.0; var b = 0.0; var w = 0.0;
  for (var y = -4; y < 5; y++) { for (var x = -4; x < 5; x++) { let o = vec2<f32>(f32(x), f32(y)); let k = exp(-dot(o, o) / 9.0); a += high(p + o * 115.0) * k; b += high(p + o * 850.0) * k; w += k; } }
  textureStore(out, id.xy, vec4<f32>(a / w, b / w, 0.0, 1.0)); }`;
/** Where cloud may be: 0 outside, rising to 1 some 200 m inside. Everything finer is cut out of it later. */
export const shape = frame + tools + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var nt: texture_3d<f32>; @group(0) @binding(2) var ns: sampler; @group(0) @binding(3) var out: texture_storage_3d<rgba8unorm, write>; @group(1) @binding(0) var<uniform> first: vec4<u32>; @group(0) @binding(4) var crests: texture_2d<f32>;
fn hash(p: vec3<i32>) -> vec3<f32> { var q = vec3<u32>(p + vec3<i32>(4096)) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); let n = (q.x ^ q.y ^ q.z) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); return vec3<f32>(n >> vec3<u32>(8u)) / 16777215.0; }
fn N(p: vec3<f32>) -> vec4<f32> { return textureSampleLevel(nt, ns, p, 0.0); }
fn off(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 { let d = b - a; return distance(p, a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
/** Cloud made by the mountains: banks behind the crests, caps on the peaks, rags in the valleys, a few shreds in the open sky. It stays where it is, the wind blows through it. */
fn hung(u: vec3<f32>) -> f32 {
  let y = F.layer.x + u.y * F.layer.y; let q = fract(u.xz + 0.5); let at = (q - 0.5) * F.layer.z; let s = F.kind.z; let c = textureSampleLevel(crests, ns, q, 0.0).rg; let over = c.r - c.g;
  // where a bank ends is another place at every height, or its sides stand upright like the walls of a box
  let lean = (N(vec3<f32>(u.x * 8.0, u.y * 1.7 + s, u.z * 8.0)).rgb - vec3<f32>(0.5, 0.45, 0.45)) * 0.045; let ux = u.x + lean.x; let uz = u.z + lean.z;
  let big = N(vec3<f32>(ux * 2.0, s + 0.37, uz * 3.0)).r; let mid = N(vec3<f32>(ux * 5.0, s + 0.71, uz * 7.0)).r; let lump = N(vec3<f32>(u.x * 13.0, u.y * 1.3 + s, u.z * 17.0)).r; let fine = N(vec3<f32>(u.x * 31.0, u.y * 2.6 + s, u.z * 37.0)).r;
  // not on the runs, or he rides in fog; and none at the edge of the land, where the field begins again
  let clear = smoothstep(900.0, 2600.0, ${away}) * smoothstep(20000.0, 17500.0, max(abs(at.x), abs(at.y)));
  let there = big * 0.5 + mid * 0.5 + clamp(over / 2600.0, -0.12, 0.2) - (0.62 - 0.3 * F.kind.x); let level = ${wgsl(belt(2350))} + 1100.0 * big;
  let heart = mix(level, c.r + 90.0, 0.6) + (lump - 0.5) * 500.0; let thick = (sat(there * 4.0) * (180.0 + 700.0 * mid) + 120.0 * sat(there * 8.0)) * clear + (lump - 0.5) * 700.0 * sat(there * 6.0) + (fine - 0.5) * 300.0 * sat(there * 6.0);
  let dy = y - heart; let bank = sat((thick - abs(dy) * select(1.0, 1.5, dy < 0.0)) / 760.0) * clear;
  let rag = N(vec3<f32>(u.x * 3.0, s + 0.23, u.z * 8.0)).r * 0.6 + mid * 0.4; let up = ${wgsl(belt(3500))} + 700.0 * (big - 0.5); let shred = 0.42 * sat((rag - 0.56 + 0.1 * F.kind.x) * 5.0) * sat(1.0 - abs(y - up) / 260.0) * clear;
  return max(bank, shred);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = id0 + vec3<u32>(0u, 0u, first.x); let u = (vec3<f32>(id) + 0.5) / vec3<f32>(${SX}.0, ${SY}.0, ${SX}.0);
  if (F.kind.w > 0.5) { textureStore(out, id, vec4<f32>(hung(u) * smoothstep(0.0, 0.05, u.y) * smoothstep(1.0, 0.95, u.y), 0.0, 0.0, 1.0)); return; }
  let tall = F.layer.y; let wide = F.layer.z; let h = u.y; let s = F.kind.z;
  let warp = (vec2<f32>(N(vec3<f32>(u.x * 2.0, s + 0.13, u.z * 2.0)).g, N(vec3<f32>(u.x * 2.0, s + 0.63, u.z * 2.0)).g) - 0.5) * 0.045; let q = u.xz + warp;
  // groups of clouds, clouds, and their heads
  let group = N(vec3<f32>(q.x, s + 0.37, q.y)).r; let cloud = N(vec3<f32>(q.x * 3.0, s + 0.71, q.y * 3.0)).r; let head = N(vec3<f32>(q.x * 7.0, s + 0.19, q.y * 7.0)).g;
  let c = clamp((group * 0.42 + cloud * 0.38 + head * 0.2 - 0.36) / 0.36, 0.0, 1.0); let there = (c - (1.0 - F.kind.x)) / max(F.kind.x, 0.05);
  let y = h * tall / wide; let lump = N(vec3<f32>(u.x * 9.0, y * 9.0 + s, u.z * 9.0)).g - 0.45; let lump2 = N(vec3<f32>(u.x * 21.0, y * 21.0 + s, u.z * 21.0)).g - 0.45;
  // heaped cloud: bubbles that rise from a level base, broad below and narrower above. Only looked at where one of the clouds round here is near
  // pushed about by slow noise, or the bubbles show as balls
  let push = N(vec3<f32>(u.x * 13.0, y * 13.0 + s, u.z * 13.0)); let push2 = N(vec3<f32>(u.x * 29.0 + 0.4, y * 29.0 + s, u.z * 29.0 + 0.7));
  let big = mix(0.5, 1.0, smoothstep(1400.0, 3600.0, tall)); // small clouds are pushed about less, or they fall into scraps
  let P0 = u * vec3<f32>(wide, tall, wide); let P = P0 + big * (vec3<f32>(push.r - 0.5, (push.g - 0.45) * 0.5, push.b - 0.45) * 420.0 + vec3<f32>(push2.r - 0.5, push2.g - 0.45, push2.b - 0.45) * 170.0); var d = 1e5;
  if (F.kind.y < 0.99 && F.kind.x > 0.0) { let count = i32(clamp(round(wide / (tall * 0.75 + 1250.0)), 5.0, 15.0)); let cell = wide / f32(count); let mine = vec2<i32>(floor(P.xz / cell));
    for (var a = -1; a < 2; a++) { for (var b = -1; b < 2; b++) { let at = mine + vec2<i32>(a, b); let w = ((at % count) + count) % count; let r = hash(vec3<i32>(w.x, w.y, i32(s * 100.0)));
      let crowd = N(vec3<f32>((f32(w.x) + 0.5) / f32(count), s + 0.37, (f32(w.y) + 0.5) / f32(count))).r; let odds = F.kind.x * 1.7 * smoothstep(0.36, 0.6, crowd); if (r.x >= odds) { continue; }
      let R = cell * mix(0.13, 0.4, sat((odds - r.x) * 1.5)) * (0.8 + 0.4 * r.y); let mid = (vec2<f32>(at) + 0.5 + (r.yz - 0.5) * 0.7) * cell; if (distance(mid, P.xz) > R * 2.1 + 300.0) { continue; }
      let H = min(R * F.more.y * (0.6 + 0.8 * r.z), tall - R * 0.75);
      for (var k = 1; k < 30; k++) { let q = hash(vec3<i32>(w.x + 64 * k, w.y, 7)); let up = select(pow(q.x, 1.3), q.x * 0.12, k < 11); let turn = q.y * 6.2831853; let out_ = R * sqrt(q.z) * (1.0 - up * mix(0.8, 0.45, big)) * (0.55 + 0.45 * step(up, 0.13));
        let rad = R * mix(mix(0.46, 0.42, big), mix(0.36, 0.34, big), up) * (0.6 + 0.7 * fract(q.x * 17.0)); let c0 = vec3<f32>(mid.x + cos(turn) * out_ * 1.35 + up * H * 0.12, up * H + rad * 0.3, mid.y + sin(turn) * out_ * 0.9);
        let e = distance(P, c0) - rad; let soft = R * 0.17; let m = max(soft - abs(d - e), 0.0) / soft; d = min(d, e) - m * m * soft * 0.25; } } } }
  let knob = N(vec3<f32>(u.x * 23.0, y * 23.0 + s, u.z * 23.0)).g - 0.5; let knob2 = N(vec3<f32>(u.x * 41.0, y * 41.0 + s, u.z * 41.0)).g - 0.5; d -= (knob * 420.0 + knob2 * 190.0) * mix(0.7, 1.0, big); d = max(d, 35.0 + (lump2 + 0.3) * 60.0 - P0.y);
  let heaped = sat(-d / 190.0);
  // layered cloud: a floor and a rolling top
  let top = (0.4 + 0.42 * (cloud * 0.55 + head * 0.45)) * tall; let foot = (0.05 + 0.1 * (1.0 - head)) * tall; let gap = ((1.0 - F.kind.x) * 0.9 - 0.02 - c) * 1500.0;
  let layered = sat((min(min(top - P0.y, P0.y - foot), -gap) + (knob * 260.0 + knob2 * 150.0) * select(1.0, 0.75, F.kind.w > 0.3)) / select(170.0, 230.0, F.kind.w > 0.3)) * smoothstep(0.0, 40.0, P0.y);
  textureStore(out, id, vec4<f32>(mix(heaped, layered, F.kind.y), 0.0, 0.0, 1.0));
}`;
/** How far it is to the nearest cloud, on a grid four times as coarse. First pass: is there anything here? Then the word spreads cell by cell. */
export const reach = [`
@group(0) @binding(0) var from_: texture_3d<f32>; @group(0) @binding(1) var<storage, read_write> a: array<u32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var m = 0.0;
  for (var k = 0u; k < 64u; k++) { m = max(m, textureLoad(from_, id * 4u + vec3<u32>(k & 3u, (k >> 2u) & 3u, k >> 4u), 0).r); }
  a[id.x + ${SX / 4}u * (id.y + ${SY / 4}u * id.z)] = select(99u, 0u, m > 0.004); }`, `
@group(0) @binding(0) var<storage, read> a: array<u32>; @group(0) @binding(1) var<storage, read_write> b: array<u32>;
const X = ${SX / 4}; const Y = ${SY / 4};
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var m = 99u; let p = vec3<i32>(id);
  for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let q = vec3<i32>((p.x + x + X) % X, clamp(p.y + y, 0, Y - 1), (p.z + z + X) % X);
    m = min(m, a[u32(q.x + X * (q.y + Y * q.z))] + select(1u, 0u, x == 0 && y == 0 && z == 0)); } } }
  b[id.x + ${SX / 4}u * (id.y + ${SY / 4}u * id.z)] = min(m, a[id.x + ${SX / 4}u * (id.y + ${SY / 4}u * id.z)]); }`];
/** The finished field. r: cloud. g: how much drop lies between here and the sun. b: and above. a: how far to the next cloud. One slice after another, for the sun moves slowly. */
export const light = frame + tools + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var from_: texture_3d<f32>; @group(0) @binding(2) var s: sampler; @group(0) @binding(3) var<storage, read> far: array<u32>; @group(0) @binding(4) var out: texture_storage_3d<rgba8unorm, write>;
@group(1) @binding(0) var<uniform> first: vec4<u32>;
fn drops(u: vec3<f32>) -> f32 { if (u.y <= 0.0 || u.y >= 1.0) { return 0.0; } let v = textureSampleLevel(from_, s, u, 0.0).r; return v * v * 0.75; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = id0 + vec3<u32>(0u, 0u, first.x); let n = vec3<f32>(${SX}.0, ${SY}.0, ${SX}.0); let u = (vec3<f32>(id) + 0.5) / n; let scale = vec3<f32>(F.layer.z, F.layer.y, F.layer.z);
  var sun = 0.0; var t = 0.0; var len = 45.0; let dir = normalize(vec3<f32>(F.sun.x, max(F.sun.y, 0.03), F.sun.z));
  for (var i = 0; i < 12; i++) { sun += drops(u + dir * (t + len * 0.5) / scale) * len; t += len; len *= 1.42; }
  var sky = 0.0; t = 0.0; len = 60.0; for (var i = 0; i < 5; i++) { sky += drops(u + vec3<f32>(0.0, (t + len * 0.5) / scale.y, 0.0)) * len; t += len; len *= 1.7; }
  let c = id / 4u; let d = f32(far[c.x + ${SX / 4}u * (c.y + ${SY / 4}u * c.z)]); let cell = min(scale.x / n.x, scale.y / n.y) * 4.0;
  textureStore(out, id, vec4<f32>(textureLoad(from_, id, 0).r, 1.0 - sqrt(min(sun * F.layer.w / 40.0, 1.0)), exp(-sky * F.layer.w * 0.18), sat(max(d - 1.0, 0.0) * cell / ${FAR}.0)));
}`;

/** How much sun comes down to every place on the ground, 39 m apart over the 40 km the game has heights for. 64 rows at a time. */
export const LAND = 1024;
export const land = frame + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var field: texture_3d<f32>; @group(0) @binding(2) var s: sampler; @group(0) @binding(3) var peak: texture_2d<f32>; @group(0) @binding(4) var out: texture_storage_2d<rgba8unorm, write>;
@group(1) @binding(0) var<uniform> first: vec4<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id0: vec3<u32>) {
  let id = vec2<u32>(id0.x, id0.y + first.x * 8u); let at = (vec2<f32>(id) + 0.5) / ${LAND}.0 * 40000.0 - 20000.0; let c = textureLoad(peak, vec2<i32>(clamp((at + 20000.0) / 10.0, vec2<f32>(0.0), vec2<f32>(3999.0))), 0).xy * 255.0;
  let y = (c.x + c.y * 256.0) * ${HIGH[1]} + ${HIGH[0]}; let up = max(F.layer.x + 1.0 - y, 0.0) / max(F.sun.y, 0.05); let p = vec3<f32>(at.x, y, at.y) + F.sun.xyz * up; let h = (p.y - F.layer.x) / F.layer.y;
  let g = 1.0 - textureSampleLevel(field, s, vec3<f32>((p.x - F.wind.x) / F.layer.z, clamp(h, 0.008, 0.992), (p.z - F.wind.y) / F.layer.z), 0.0).g;
  textureStore(out, id, vec4<f32>(select(0.05 + 0.95 * exp(-g * g * 22.0), 1.0, h > 1.0), 0.0, 0.0, 1.0)); }`;

/** The walk: from the eye through the field until nothing more shines through. */
export const walk = frame + tools + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var field: texture_3d<f32>; @group(0) @binding(2) var nt: texture_3d<f32>; @group(0) @binding(3) var s: sampler;
@group(0) @binding(4) var deep: texture_depth_2d; @group(0) @binding(5) var heaven: texture_2d<f32>; @group(0) @binding(6) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(7) var where_: texture_storage_2d<rgba16float, write>; @group(0) @binding(8) var ns: sampler; // the noise repeats upwards too, the field does not
fn turnOf(d: vec3<f32>) -> vec3<f32> { let el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963; return textureSampleLevel(heaven, s, vec2<f32>(atan2(d.x, -d.z) / 6.2831853, sign(el) * sqrt(abs(el)) * 0.5 + 0.5), 0.0).rgb; }
fn mean(x: f32) -> f32 { if (abs(x) < 4e-3) { return 1.0 - x * 0.5; } return (1.0 - exp(-x)) / x; }
fn hg(c: f32, g: f32) -> f32 { let q = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (q * sqrt(q)); } // 1 all round
fn put(p: vec3<f32>) -> vec3<f32> { return vec3<f32>((p.x - F.wind.x) / F.layer.z, (p.y - F.layer.x) / F.layer.y, (p.z - F.wind.y) / F.layer.z); }
/** How much drop is here. v: the field at this place. wide: size of a point of the picture at this distance. */
fn drops(p: vec3<f32>, v: f32, wide: f32, fine: bool) -> f32 {
  if (F.kind.w > 0.3) { // torn: the wind blows through, draws it out along its way and leans it over
    let r = p - vec3<f32>(6.4, 0.7, 2.7) * F.eye.w; let q = vec3<f32>((r.x * 0.92 + r.z * 0.39 - r.y * 0.7) * 0.42, r.y, r.z * 0.92 - r.x * 0.39); let l = log2(max(wide / 9.4, 1.0));
    let w = textureSampleLevel(nt, ns, q / 2300.0, max(l - 1.0, 0.0)); let q2 = q + (w.rgb - vec3<f32>(0.5, 0.45, 0.45)) * 520.0; let a = textureSampleLevel(nt, ns, q2 / 1700.0, l); let b = textureSampleLevel(nt, ns, q2.zxy / 610.0, l + 1.48);
    // heaps where there is much of it, threads where it frays
    var n = mix(a.a * 0.3 + b.a * 0.45 + b.r * 0.25, a.g * 0.4 + b.g * 0.35 + b.a * 0.25 + 0.03, smoothstep(0.2, 0.9, v)); if (fine) { let k = smoothstep(60.0, 8.0, wide); if (k > 0.0) { let c = textureSampleLevel(nt, ns, q2 / 190.0, log2(max(wide / 1.5, 1.0))); n += (mix(c.a, c.b, v) - 0.45) * 0.42 * k; } }
    let d = sat((v - 0.02 - (1.0 - sat((n - 0.22) * 2.1)) * F.wind.z) / (F.more.x * mix(1.25, 0.42, smoothstep(0.15, 0.7, v)))); return d * d * (0.2 + 0.8 * v); }
  let q = p - vec3<f32>(F.wind.x * 0.86, F.eye.w * 1.1, F.wind.y * 0.86); // the edges boil slowly
  let low = sat((p.y - F.layer.x) / 260.0); let l = log2(max(wide / 9.4, 1.0)); let a = textureSampleLevel(nt, ns, q / 1200.0, l);
  var cut = (1.0 - (a.g * 0.62 + a.b * 0.38)); cut = mix(1.0 - cut * 0.9, cut, low); // billows above, wisps below
  if (fine) { let k = smoothstep(26.0, 5.0, wide); if (k > 0.0) { let b = textureSampleLevel(nt, ns, q / 263.0, log2(max(wide / 2.05, 1.0))); cut += (mix(b.a, 1.0 - b.b, low) - 0.5) * 0.42 * k; } }
  return sat((v - cut * F.wind.z) / F.more.x) * (0.4 + 0.6 * v);
}
@compute @workgroup_size(${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = vec2<f32>(F.right.w, F.up.w); if (f32(id.x) >= n.x || f32(id.y) >= n.y) { return; }
  let many = F.depth.w; let at = (vec2<f32>(id.xy) * many + F.size.zw + 0.5) / F.size.xy; let look = at * 2.0 - 1.0;
  let ray = F.ahead.xyz + F.right.xyz * look.x - F.up.xyz * look.y; let dir = normalize(ray); let eye = F.eye.xyz; let tile = F.layer.z;
  // how far the ground is: the furthest of a few points round here, so that nothing is cut too soon at a ridge
  let dn = vec2<f32>(textureDimensions(deep)); var z = 9.0; let e = many / F.size.xy * 0.5;
  for (var k = 0; k < 5; k++) { let o = array<vec2<f32>, 5>(vec2<f32>(0.0), vec2<f32>(1.0, 1.0), vec2<f32>(-1.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0, -1.0))[k]; z = min(z, textureLoad(deep, vec2<i32>(clamp((at + o * e) * dn, vec2<f32>(0.0), dn - 1.0)), 0)); }
  let along = dot(dir, F.ahead.xyz); var ground = F.ahead.w; if (z > 0.0) { ground = min(ground, F.depth.y / (z + F.depth.x) / along); }
  // the slab of air that holds cloud
  let a = (F.layer.x - eye.y) / dir.y; let b = (F.layer.x + F.layer.y - eye.y) / dir.y; var t = max(min(a, b), 0.0); let end = min(max(a, b), ground);
  var col = vec3<f32>(0.0); var left = 1.0; var there = 0.0; var front = -1.0; var sumT = 0.0; var sumW = 0.0;
  let c = dot(dir, F.sun.xyz); let dot_ = 2.0 * length(F.up.xyz) / F.size.y; // metres a point covers, one metre away
  let ph = array<f32, 3>(mix(hg(c, 0.78), hg(c, -0.22), 0.42) * 0.75 + 0.25, mix(hg(c, 0.4), hg(c, -0.12), 0.45), 1.0);
  let noiseAt = fract(52.9829189 * fract(dot(vec2<f32>(id.xy), vec2<f32>(0.06711056, 0.00583715)))); let jit = fract(noiseAt + F.depth.z * 0.61803399);
  if (t < end) { let most = i32(F.sun.w); var inside = false; var empty = 0; t += jit * clamp(t * 0.011, 3.0, 160.0);
    for (var i = 0; i < most; i++) { if (t >= end || left < 0.012) { break; }
      let p = eye + dir * t; let u = put(p); let v = textureSampleLevel(field, s, u, 0.0); let step_ = clamp(t * 0.009, clamp(t * 0.05, 3.0, 14.0), 320.0);
      if (v.r < 0.01) { t += max(v.a * ${FAR}.0, step_); inside = false; continue; }
      let wide = max(dot_ * t, 1.0); var shred = 0.5; var milk = 0.0; var d = drops(p, v.r, wide, t < 9000.0);
      // round the eye a cloud is no even fog: shreds come at you and rush past
      if (t < 420.0 && d > 0.0) { let close = smoothstep(420.0, 90.0, t); let q = p - vec3<f32>(F.wind.x, 0.0, F.wind.y); let a = textureSampleLevel(nt, ns, q / 310.0, 0.0); let b = textureSampleLevel(nt, ns, q / 97.0, 0.0); shred = smoothstep(0.42, 0.78, a.r * 0.45 + a.a * 0.25 + b.a * 0.3); d *= mix(1.0, 0.03 + 0.42 * shred, close); shred = mix(0.5, shred, close); milk = close; }
      if (d > 0.004 && !inside) { inside = true; empty = 0; t -= step_ * 0.8; continue; } // the edge lies in the last stride: go back and take small ones
      let small = max(step_ * select(1.0, mix(0.55, 0.22, left), inside), min(3.0 + t * 0.01, step_)); if (d > 0.004) { empty = 0; let sigma = d * F.layer.w * F.sunC.w; let len = min(small, end - t + 1.0);
        // light from the sun, through what lies between; once more close by with every billow, or they have no form
        var od = (1.0 - v.g) * (1.0 - v.g) * 40.0; let near = select(38.0, 120.0, F.kind.w > 0.3) + wide; let pn = p + F.sun.xyz * near; let vn = textureSampleLevel(field, s, put(pn), 0.0).r; let dn_ = drops(pn, vn, wide * 2.0, false); od = od * 0.72 + (dn_ * 1.9 + d * 0.4) * F.layer.w * near * 1.35;
        var sun = 0.0; for (var o = 0; o < 3; o++) { let k = array<f32, 3>(1.0, 0.42, 0.1)[o]; sun += array<f32, 3>(0.62, 0.36, 0.2)[o] * ph[o] * exp(-od * k); }
        let crease = mix(1.0, 1.0 - sat(v.r * 1.15), sat(t / 700.0)); let up = pow(v.b, 1.6) * (0.35 + 0.65 * crease); let hi = sat(u.y); var S = F.sunC.rgb * sun * F.more.w * (0.55 + 0.45 * crease) + F.sky.rgb * (0.3 + 0.7 * up) * (0.72 + 0.28 * hi) + F.sunC.rgb * F.sky.w * (1.0 - hi) * exp(-od * 0.05);
        S = S * (0.65 + 0.7 * shred) + (F.sunC.rgb * 0.1 * exp(-od * 0.03) + F.sky.rgb * 0.22) * milk * (0.4 + 1.2 * shred); // in the middle of it light comes from all sides
        let gone = exp(-sigma * len); let w = left * (1.0 - gone) * (1.0 - smoothstep(22000.0, 42000.0, t)); col += S * w; there += w; left *= gone; sumT += t * w; sumW += w; if (front < 0.0) { front = t; } }
      if (d <= 0.004) { empty++; if (empty > 5) { inside = false; } } t += small; } }
  left = 1.0 - there; let shut = smoothstep(0.015, 0.12, left); col *= (1.0 - left * shut) / max(1.0 - left, 1e-4); left *= shut; // not even the sun shines through a thick one
  let full = 1.0 - left; let mid = select(30000.0, sumT / max(sumW, 1e-6), sumW > 1e-5);
  if (full > 0.0) { // the air between
    let dy = dir.y * mid; let k = mid * exp(-eye.y / 2600.0) * mean(dy / 2600.0) * F.air.x; let through = exp(k * mix(vec3<f32>(-0.36e-4, -0.54e-4, -0.88e-4), vec3<f32>(-0.098e-4, -0.229e-4, -0.56e-4), F.air.y));
    col = col * through + turnOf(normalize(vec3<f32>(dir.x, max(dir.y, 0.02), dir.z))) * 0.85 * (1.0 - through) * full; }
  textureStore(out, id.xy, vec4<f32>(col, full)); textureStore(where_, id.xy, vec4<f32>(max(front, 0.0), mid, 0.0, 0.0));
}`;

/** Each picture looks at only a part of its points. Here they are put where they belong and the rest is taken from the last picture, moved along with the camera. */
export const gather = frame + tools + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var now: texture_2d<f32>; @group(0) @binding(2) var nowAt: texture_2d<f32>; @group(0) @binding(3) var was: texture_2d<f32>; @group(0) @binding(4) var wasAt: texture_2d<f32>;
@group(0) @binding(5) var s: sampler; @group(0) @binding(6) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(7) var outAt: texture_storage_2d<rgba16float, write>; @group(0) @binding(8) var tile: texture_storage_2d<rgba8unorm, write>;
var<workgroup> some: atomic<u32>;
fn point(id: vec3<u32>) {
  if (f32(id.x) >= F.size.x || f32(id.y) >= F.size.y) { return; }
  let many = F.depth.w; let n = vec2<f32>(F.right.w, F.up.w); let mine = vec2<f32>(id.xy); let q = (mine - F.size.zw) / many; let uvN = (q + 0.5) / n; // where this point lies in the few that were looked at
  let c = vec2<i32>(clamp(round(q), vec2<f32>(0.0), n - 1.0)); let own = all(abs(q - vec2<f32>(c)) < vec2<f32>(0.01));
  var m1 = vec4<f32>(0.0); var m2 = vec4<f32>(0.0); var close = vec2<f32>(9e9); var w = 0.0;
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let k = clamp(c + vec2<i32>(x, y), vec2<i32>(0), vec2<i32>(n) - 1); let v = textureLoad(now, k, 0); m1 += v; m2 += v * v; let t = textureLoad(nowAt, k, 0).xy; if (v.a > 0.02 && t.y < close.y) { close = t; } } }
  m1 /= 9.0; let dev = sqrt(max(m2 / 9.0 - m1 * m1, vec4<f32>(0.0)));
  let blur = textureSampleLevel(now, s, uvN, 0.0); let here = select(blur, textureLoad(now, c, 0), own); var at = textureLoad(nowAt, c, 0).xy; if (close.y < 9e8) { at = close; }
  let look = (mine + 0.5) / F.size.xy * 2.0 - 1.0; let dir = normalize(F.ahead.xyz + F.right.xyz * look.x - F.up.xyz * look.y);
  let world = F.eye.xyz + dir * at.y - vec3<f32>(F.air.z, 0.0, F.air.w); let clip = F.before * vec4<f32>(world, 1.0); let uv = vec2<f32>(clip.x, -clip.y) / clip.w * 0.5 + 0.5;
  var v = here; var o = textureLoad(nowAt, c, 0).xy; // out of sight a moment ago: what there is
  if (F.more.z < 0.5 && clip.w > 0.0 && all(uv > vec2<f32>(0.0)) && all(uv < vec2<f32>(1.0))) {
    let room = dev * 1.25 + 0.012 * m1; var old = textureSampleLevel(was, s, uv, 0.0); old = clamp(old, m1 - room - dev * 0.6, m1 + room + dev * 0.6); let oldAt = textureSampleLevel(wasAt, s, uv, 0.0).xy;
    let k = select(0.035, 0.32, own); v = mix(old, here, k); o = mix(oldAt, o, select(0.05, 0.4, own)); }
  if (v.a < 0.003) { v = vec4<f32>(0.0); } else { atomicStore(&some, 1u); }
  textureStore(out, id.xy, max(v, vec4<f32>(0.0))); textureStore(outAt, id.xy, vec4<f32>(o, 0.0, 0.0));
}
// and which squares of the picture hold any cloud: only those are drawn
@compute @workgroup_size(${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) w: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  point(id); workgroupBarrier(); if (k == 0u) { textureStore(tile, w.xy, vec4<f32>(f32(atomicLoad(&some)), 0.0, 0.0, 1.0)); } }`;
