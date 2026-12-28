import { NOISE } from './noise.js';
import { air, MAPS, DRAWN, STEPS } from './airborne.js';
// Snow blown along the ground: the port of snow/stream.mjs of wobble-fx (MIT, see LICENSE). Grains skip downwind close to the surface and bunch up into long ribbons that wander from side to side. Behind every crest they fly on.
// There one square of 10 m holds all of it; a rider sees further, so two more lie round it, 3 and 7 times as large, with veils as much larger and nothing where the finer one lies.
export const SQUARE = 10, RINGS = [1, 3, 7], EACH = 8, ROWS = RINGS.length * EACH; // rows of each ring: [0] its corner (wrapped) and how far the wind carried speed 1; [1] middle from the eye, size, scale; [2..6] places in the noise; [7] middle and half of the finer ring inside
const AIR = air(ROWS, 'more');
const FLOW = `
fn ribbon(p: vec2<f32>, k: i32) -> f32 { // how much snow is blowing past a place, from 0 to 1. p: from the eye
  let s = A.more[k * ${EACH} + 1].w; let q = vec2<f32>(dot(p, WINDWAY.xz), dot(p, vec2<f32>(-WINDWAY.z, WINDWAY.x))) / s; let b = k * ${EACH} + 2;
  let bend = 0.55 * waveAt(A.more[b], q * vec2<f32>(0.22, 0.3)) + 0.34 * waveAt(A.more[b + 1], q * vec2<f32>(0.55, 0.5)) + 0.15 * waveAt(A.more[b + 2], q * vec2<f32>(1.3, 0.9));
  return smoothstep(0.0, 0.66, waveAt(A.more[b + 3], vec2<f32>(q.x * 0.15, (q.y + bend) * 2.1)) + 0.55 * waveAt(A.more[b + 4], vec2<f32>(q.x * 0.42, (q.y + bend) * 5.6))); }
struct Floor { h: f32, much: f32 }
// The floor of the wind: it follows the snow up a slope and flies on past the top. The mountain's own lean is taken out first, or on every bank the snow behind would lift it. much: more on ridges, less in hollows.
fn floorAt(p: vec2<f32>) -> Floor {
  let w = WINDWAY.xz; let h = snowHeight(p, 0.03); let behind = snowHeight(p - w * 6.0, 4.0); let ahead = snowHeight(p + w * 6.0, 4.0); let lean = (ahead - behind) / 12.0; var top = h;
  for (var i = 1; i <= 5; i++) { let back = 0.16 * f32(i * i); top = max(top, snowHeight(p - w * back, 0.06) + back * (lean - 0.19) - 0.01); }
  return Floor(top, 0.45 + 1.15 * smoothstep(-0.35, 0.55, snowHeight(p, 4.0) - 0.5 * (ahead + behind))); }
struct Spot { p: vec2<f32>, edge: f32 }
fn spotOf(home: vec2<f32>, pace: f32, k: i32) -> Spot {
  let a = A.more[k * ${EACH}]; let m = A.more[k * ${EACH} + 1]; let q = (home * m.z + a.zw * pace - a.xy) / m.z; let p = m.xy + (q - floor(q) - 0.5) * m.z; let e = abs(p - m.xy) / m.z * 2.0;
  var o: Spot; o.p = p; o.edge = 1.0 - smoothstep(0.72, 1.0, max(e.x, e.y)); let i = A.more[k * ${EACH} + 7]; if (i.z > 0.0) { let d = abs(p - i.xy) / i.z; o.edge *= smoothstep(0.62, 0.95, max(d.x, d.y)); } o.edge *= known(p); return o; }`;
export const grains = `${AIR}${MAPS}${FLOW}
@group(0) @binding(7) var<storage, read_write> out1: array<Piece>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = id.x; if (n >= arrayLength(&out1) || f32(n) >= A.lens.w) { return; } out1[n].color = vec4<f32>(0.0); let clock = A.eye.w; let gust = A.sun.w; let shutter = A.back.w; if (gust < 0.3) { return; }
  var seed = wbScramble(n + 4242u); var home = vec2<f32>(0.0); home.x = wbRandom(&seed); home.y = wbRandom(&seed); let luck = wbRandom(&seed); let low = -log(1.0 - 0.94 * wbRandom(&seed)); let pace = round((1.25 + 0.65 * luck) * ${STEPS}.0) / ${STEPS}.0; let start = 6.283 * wbRandom(&seed);
  let s = spotOf(home, pace, 0); let chance = wbRandom(&seed); if (s.edge <= 0.0 || chance > smoothstep(0.5, 2.4, gust * 1.6) * ribbon(s.p, 0)) { return; }
  let f = floorAt(s.p); let blows = gust * f.much; if (chance > smoothstep(0.5, 2.4, blows)) { return; } // most stay within a few centimetres of the snow and hop as they go
  let hop = abs(sin(clock * (5.0 + 7.0 * luck) + start)); let now = vec3<f32>(s.p.x, f.h + 0.004 + low * (0.014 + 0.011 * gust) * (0.35 + hop), s.p.y); let far = length(now);
  let b = project(now); let a = project(now - (WINDWAY * gust * pace - A.went.xyz) * shutter); if (a.z < 0.1 || far < 0.3 || hidden(b, 0.02 + far * 0.004)) { return; }
  let screen = A.view.xy; let real = 0.0013 * A.lens.z / far; let disc = max(real, 0.95 * screen.y / 1350.0) + discOf(far) * 0.5; let pa = a.xy / a.z * screen * 0.5; let pb = b.xy / b.z * screen * 0.5; let streak = length(pb - pa);
  let near = 1.0 - smoothstep(1.2, 4.5, far); let cover = min(1.0, real * real / (disc * disc) * 3.0) * (0.05 + 0.15 * near + 0.80 * disc / (disc + streak)) * s.edge * (0.30 + 0.7 * near * pow(luck, 5.0)); // most are too faint to see one by one: together they shimmer
  out1[n] = Piece(vec4<f32>(pa, pb), vec4<f32>(disc * 0.5, 0.0, disc, 0.0), vec4<f32>(lightInAir(now, 0.72, 0.6) * 1.25, 0.8) * min(0.8, cover)); }`;
export const drawGrains = `${AIR}${DRAWN}
@fragment fn frag(v: V) -> @location(0) vec4<f32> { return v.color * (1.0 - smoothstep(0.2, 1.0, dot(v.at, v.at))); }`;

/** Between the grains hangs finer dust: long, low, soft strips stand in for it. A little thicker than there (0.16 for 0.12): this lens is much wider, and each strip smaller on the picture. */
const VEIL = 'struct Veil { at: vec4<f32>, way: vec4<f32>, lit: vec4<f32> } // from the eye, its own number; way on the picture, half its length and height; light, how much';
export const veils = `${AIR}${MAPS}${FLOW}${VEIL}
@group(0) @binding(7) var<storage, read_write> out1: array<Veil>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = id.x; if (n >= arrayLength(&out1)) { return; } out1[n].lit = vec4<f32>(0.0); let gust = A.sun.w; if (gust < 0.3) { return; } let one = u32(A.home.z); let more = u32(A.home.w); let k = select(select(2, 1, n < one + more), 0, n < one); let size = A.more[k * ${EACH} + 1].w;
  var seed = wbScramble(n + 909u); var home = vec2<f32>(0.0); home.x = wbRandom(&seed); home.y = wbRandom(&seed); let luck = wbRandom(&seed); let pace = round((1.2 + 0.3 * luck) * ${STEPS}.0) / ${STEPS}.0;
  let s = spotOf(home, pace, k); if (s.edge <= 0.0) { return; } let thick = ribbon(s.p, k); if (thick < 0.05) { return; }
  let tall = (0.015 + 0.026 * luck) * (0.7 + 0.22 * gust) * size; let wide = (0.35 + 0.65 * wbRandom(&seed)) * size; let f = floorAt(s.p); let now = vec3<f32>(s.p.x, f.h + tall * 0.55, s.p.y); let z = -dot(now, A.back.xyz); if (z < 0.25) { return; }
  let ahead = WINDWAY * 0.3 * size; let ends = normalize(vec3<f32>(ahead.x, floorAt(s.p + ahead.xz).h - f.h, ahead.z)); var way = vec2<f32>(dot(ends, A.right.xyz), dot(ends, A.up.xyz)); let across = length(way); way = select(vec2<f32>(1.0, 0.0), way / max(across, 1e-4), across > 0.05); // along the wind, and it follows the slope
  let fade = 0.16 * thick * s.edge * smoothstep(0.5, 3.0, gust * f.much) * smoothstep(0.3 * size, 0.9 * size, z);
  out1[n] = Veil(vec4<f32>(now, luck), vec4<f32>(way, wide * max(0.25, across), tall), vec4<f32>(lightInAir(now + vec3<f32>(0.0, 0.02, 0.0), 0.72, 0.2), fade)); }`;
export const drawVeils = `${AIR}${VEIL}
@group(0) @binding(1) var<storage, read> all1: array<Veil>; @group(0) @binding(2) var depth: texture_depth_2d; @group(0) @binding(3) var torn: texture_2d<f32>; @group(0) @binding(4) var smooth1: sampler;
struct V { @builtin(position) pos: vec4<f32>, @location(0) at: vec2<f32>, @location(1) @interpolate(flat) lit: vec4<f32>, @location(2) @interpolate(flat) how: vec3<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V {
  var o: V; let v = all1[k]; if (v.lit.a <= 0.0) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; } let c = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; let b = project(v.at.xyz); let off = v.way.xy * c.x * v.way.z + vec2<f32>(-v.way.y, v.way.x) * c.y * v.way.w;
  o.at = c; o.lit = v.lit; o.how = vec3<f32>(b.z, v.at.w, max(1.0, v.way.w / 0.045)); o.pos = vec4<f32>(b.xy + off / vec2<f32>(A.right.w, A.up.w), 0.5 * b.z, b.z); return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  let ends = 1.0 - v.at.x * v.at.x; var body = ends * ends * (1.0 - v.at.y * v.at.y); body *= 0.80 + 1.3 * (textureSampleLevel(torn, smooth1, (v.at * vec2<f32>(3.4, 1.1) + 3.5 + vec2<f32>(9.0 * v.how.y, 9.0 * fract(v.how.y * 7.7))) / 16.0, 0.0).r * 2.0 - 1.0);
  let room = farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)) - v.how.x; let alpha = clamp(body, 0.0, 1.0) * v.lit.a * smoothstep(-0.05, 0.12, room / v.how.z);
  return vec4<f32>(v.lit.rgb * alpha * 1.25, alpha * 0.6); } // it adds light more than it hides what is behind it`;
/** The torn edges of the veils: three sizes of noise, worked out once. */
export const torn = `${NOISE}
@group(0) @binding(0) var out1: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { textureStore(out1, id.xy, vec4<f32>(wbLayered((vec2<f32>(id.xy) + 0.5) / 32.0, 3) * 0.5 + 0.5, 0.0, 0.0, 1.0)); }`;
