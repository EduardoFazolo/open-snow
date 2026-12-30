import { NOISE } from './noise.js';
import { NEAR, WIDE } from './look.js';
import { OPEN } from './field.wgsl.js';
// Every glint is one crystal face that mirrors the sun into the lens: the port of snow/sparkle.mjs of wobble-fx (MIT, see LICENSE).
// Nothing is stored: a crystal's place and tilt come from the number of its square in the world. That number is worked out exactly on the processor for one square
// of each set (`cell`); on the chip everything is counted from the eye, because the mountain is kilometres wide.
export const LEVELS = 8, MOST = 24000, HEAD = 12; // sets of squares; glints seen at once; rows of four numbers before the sets
export const EYE = `
struct Level { cell: vec2<i32>, corner: vec2<f32>, reach: f32, size: f32, salt: i32, more: f32 }
struct Eye { right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, sun: vec4<f32>, sunC: vec4<f32>, mids: vec4<f32>, rings: vec4<f32>, view: vec4<f32>, deep: vec4<f32>, was: vec4<f32>, was1: vec4<f32>, was2: vec4<f32>, level: array<Level, ${LEVELS}> }
// right.w, up.w: how wide the eye sees; back.w: points of the picture a metre covers from a metre away; sun.w: height of the eye; sunC.w: the shutter; view: width, height, P10, P14; deep: focus, blur; was*: where the eye was one picture ago, and how it was turned (rows)
@group(0) @binding(0) var<uniform> E: Eye;
fn project(p: vec3<f32>) -> vec3<f32> { let z = -dot(p, E.back.xyz); return vec3<f32>(dot(p, E.right.xyz) / E.right.w, dot(p, E.up.xyz) / E.up.w, z); } // to be divided by z
fn farOf(d: f32) -> f32 { return E.view.w / (d + E.view.z); }
fn discOf(far: f32) -> f32 { return min(90.0, abs(1.0 / E.deep.x - 1.0 / far) * E.deep.y * E.back.w); } // how wide a point gets, out of focus
`;
export const MAPS = `
@group(0) @binding(1) var nearH: texture_2d<f32>; @group(0) @binding(2) var wideH: texture_2d<f32>; @group(0) @binding(3) var nearD: texture_2d<f32>; @group(0) @binding(4) var wideD: texture_2d<f32>; @group(0) @binding(5) var nearL: texture_2d<f32>; @group(0) @binding(6) var wideL: texture_2d<f32>; @group(0) @binding(7) var nearG: texture_2d<f32>; @group(0) @binding(8) var wideG: texture_2d<f32>;
@group(0) @binding(9) var smooth1: sampler; @group(0) @binding(10) var depth: texture_depth_2d; @group(0) @binding(11) var mark: texture_2d<f32>;
fn byNear(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, max(abs(p.x - E.mids.x), abs(p.y - E.mids.y))); }
fn byWide(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, max(abs(p.x - E.mids.z), abs(p.y - E.mids.w))); }
fn nearUv(p: vec2<f32>) -> vec2<f32> { return p / ${NEAR.size}.0 + E.rings.xy; }
fn wideUv(p: vec2<f32>) -> vec2<f32> { return p / ${WIDE.size}.0 + E.rings.zw; }
fn heightAt(p: vec2<f32>, k: f32, gap: f32) -> f32 { // of the snow, counted from the eye
  var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideH, smooth1, wideUv(p), max(0.0, log2(gap * ${(WIDE.n / WIDE.size).toFixed(1)}))).r; }
  if (k > 0.0) { h = mix(h, textureSampleLevel(nearH, smooth1, nearUv(p), max(0.0, log2(gap * ${(NEAR.n / NEAR.size).toFixed(1)}))).r, k); } return h - E.sun.w; }
// What the ground left in the fourth number of the picture: 1 is anything but snow, 2 is snow in the shade, 3 snow in the full sun. So nothing glints on rock, roads, houses, trees or people. Gives the sun, or -1.
fn sunOnSnow(b: vec3<f32>, slack: f32) -> f32 {
  if (b.z < 0.05 || abs(b.x) > b.z || abs(b.y) > b.z) { return -1.0; }
  let c = vec2<i32>((vec2<f32>(b.x, -b.y) / b.z * 0.5 + 0.5) * vec2<f32>(textureDimensions(depth))); let there = farOf(textureLoad(depth, c, 0)); if (b.z > there + slack || b.z < there - 4.0 * slack) { return -1.0; }
  let m = textureLoad(mark, c, 0).a; let around = vec4<f32>(m, textureLoad(mark, vec2<i32>(c.x ^ 2, c.y), 0).a, textureLoad(mark, vec2<i32>(c.x, c.y ^ 2), 0).a, textureLoad(mark, c ^ vec2<i32>(2), 0).a);
  // Points that rest (below 0) know nothing: then a neighbour tells, and always the one that lies deepest in the shade, or a glint beside an edge would come and go with whose turn it is.
  if (m > 0.0 && m < 1.9) { return -1.0; } let known = select(around, vec4<f32>(9.0), around < vec4<f32>(1.9)); let least = min(min(known.x, known.y), min(known.z, known.w)); return select(-1.0, clamp(least - 2.0, 0.0, 1.0), least < 8.0); }`;
const DOT = 'struct Dot { ab: vec4<f32>, color: vec4<f32> }'; // from a to b while the shutter was open; colour, width
export const choose = `${EYE}${NOISE}${MAPS}${OPEN}${DOT}
struct Draw { corners: u32, count: atomic<u32>, first: u32, base: u32 }
@group(0) @binding(12) var<storage, read_write> dots: array<Dot>; @group(0) @binding(13) var<storage, read_write> todo: Draw;
const ACROSS = 320; const EXACT = 0.9945; const POWER = 40.0; const RARE = 4.0; // how well a face has to line up, how bright it flashes, and how few of the crystals ever do: in wobble-fx it is 95 and all of them, and a slope towards the sun lay there like strewn with confetti
// Each group is a block of 8 x 8 squares; one of them finds out whether any of the block can be in the picture at all.
var<workgroup> outside1: bool;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) id: vec3<u32>, @builtin(local_invocation_index) nr: u32) {
  let blocks = u32(ACROSS * ACROSS) / 64u; let l = min(id.x / blocks + u32(E.deep.z), ${LEVELS - 1}u); let L = E.level[l]; let block = i32(id.x % blocks); let first1 = vec2<i32>(block % (ACROSS / 8), block / (ACROSS / 8)) * 8 - ACROSS / 2;
  if (nr == 0u) { let m = L.corner + (vec2<f32>(first1) + 4.0) * L.size; let wide1 = 5.7 * L.size; let q = vec3<f32>(m.x, heightAt(m, byNear(m), 8.0 * L.size), m.y); let room = 0.08 + 4.0 * wide1; let z = -dot(q, E.back.xyz);
    outside1 = z < 0.05 - room || abs(dot(q, E.right.xyz)) > E.right.w * z + room * (1.0 + E.right.w) || abs(dot(q, E.up.xyz)) > E.up.w * z + room * (1.0 + E.up.w); }
  if (workgroupUniformLoad(&outside1)) { return; }
  let square = first1 + vec2<i32>(i32(nr & 7u), i32(nr >> 3u)); let cell = L.cell + square; var seed = wbSeed(cell + L.salt);
  let px = wbRandom(&seed); let pz = wbRandom(&seed); let chance = RARE * wbRandom(&seed); if (chance > 0.578) { return; } let p = L.corner + (vec2<f32>(square) + vec2<f32>(px, pz)) * L.size;
  // What the rule below turns away at any height is turned away here, before a map is asked: no spot is nearer than seen from straight above, and past step 0.402 the rule only gets stricter.
  let least = 0.5 * log2(dot(p, p) + 1e-12) - log2(L.reach); if (least > 0.402 && chance > min(least + 0.5, 1.5 - least) * exp2(-1.6 * least) + 1e-4) { return; }
  let wide = byWide(p); if (wide <= 0.0) { return; }
  // Each set of squares covers ground twice as far away as the last, with squares twice as wide, so glints are as close together in the picture near and far.
  let k = byNear(p); let place = vec3<f32>(p.x, heightAt(p, k, 0.008) + 0.002, p.y); let far = length(place); let step1 = log2(far / L.reach);
  if (chance > min(step1 + 0.5, 1.5 - step1) * exp2(-1.6 * step1)) { return; }
  let b = project(place); let sunny = smoothstep(0.35, 0.95, sunOnSnow(b, 0.05 + far * 0.006)); if (sunny <= 0.0) { return; } // a glint outshines all shade by far: where the edge of a shadow begins it is over
  // Each crystal has a handful of faces. See how nearly one of them mirrors the sun.
  let view = -place / far; var slope = vec2<f32>(0.0); if (k > 0.5) { slope = textureSampleLevel(nearD, smooth1, nearUv(p), 1.0).xy; } else { slope = textureSampleLevel(wideD, smooth1, wideUv(p), 0.0).xy; }
  let up = normalize(vec3<f32>(-slope.x, 1.0, -slope.y)); let aim = normalize(E.sun.xyz + view); var lined = 0.0;
  for (var i = 0; i < 5; i++) { let around = 6.2831853 * wbRandom(&seed); let upward = wbRandom(&seed) * 2.0 - 1.0; let side = sqrt(1.0 - upward * upward) * vec2<f32>(cos(around), sin(around)); lined = max(lined, dot(normalize(up * 1.35 + vec3<f32>(side.x, upward, side.y)), aim)); }
  // In the shining band towards a low sun (wbGloss in look.js) far more of them catch it: there it glitters along the whole crest.
  let band = pow(max(0.0, dot(up, aim)), 60.0) * (1.0 - smoothstep(0.35, 0.75, dot(view, aim))); let exact = EXACT - 0.030 * band;
  let flash = smoothstep(exact, 1.0, lined); if (flash <= 0.0) { return; }
  // Only in the sun, past every crumb and track too.
  var light = 0.0; if (k > 0.5) { light = textureSampleLevel(nearL, smooth1, nearUv(p), 0.0).r; } else { light = textureSampleLevel(wideL, smooth1, wideUv(p), 0.0).r; }
  let lit = smoothstep(0.35, 0.95, wbOpen(light)) * sunny * wide;
  // A few blaze. Most barely show.
  let luck = wbRandom(&seed); let strength = (0.030 + 0.10 * luck + 0.9 * pow(luck, 6.0) + 5.0 * pow(luck, 18.0)) * clamp(3.2 / far, 0.25, 1.0);
  let point = 1.7 * E.back.w / 1850.0; let disc = max(point * (0.8 + 0.9 * pow(luck, 6.0)), discOf(far)); let area = disc / point;
  var color = E.sunC.rgb * vec3<f32>(0.215, 0.275, 0.36) * POWER * strength * flash * lit / (0.35 + 0.65 * area * area);
  // At speed the ones close by cross the picture so fast that nobody could follow them: a new crowd every picture is only flicker. They fade the further they come from picture to picture, and what is left is a short dash; the ones that stay in sight stay as bright as ever.
  let then = place + E.was.xyz; let z0 = -dot(then, E.was2.xyz); let half1 = E.view.xy * 0.5; let pb = b.xy / b.z * half1; var pa = pb;
  if (z0 > 0.05 && E.sunC.w > 0.0) { let up0 = cross(E.was2.xyz, E.was1.xyz); pa = mix(pb, vec2<f32>(dot(then, E.was1.xyz) / E.right.w, dot(then, up0) / E.up.w) / z0 * half1, E.sunC.w * 0.12); }
  // A glint is never painted smaller than a point. Where the picture has fewer of them (a phone), each covers more of the view and must shine that much less, or fine sparkle becomes white confetti. 1000: as many as on a computer's screen, there nothing changes.
  let few = min(1.0, E.back.w / 1000.0); let round2 = disc * disc * 0.25; color *= (round2 + 0.4 * few * few) / (round2 + 0.4);
  let run = length(pb - pa); color *= disc / (disc + run) / (1.0 + run / max(E.sunC.w * 0.12, 1e-3) / (5.0 * disc)); if (max(color.r, max(color.g, color.b)) < 0.02) { return; }
  let n = atomicAdd(&todo.count, 1u); if (n >= ${MOST}u) { return; }
  dots[n] = Dot(vec4<f32>(pa, pb), vec4<f32>(color * E.deep.w, disc)); }`;
/** More than fit were counted: draw only those that are there. */
export const bound = `struct Draw { corners: u32, count: u32, first: u32, base: u32 }
@group(0) @binding(0) var<storage, read_write> todo: Draw;
@compute @workgroup_size(1) fn main() { todo.count = min(todo.count, ${MOST}u); }`;
export const paint = `${EYE}${DOT}
@group(0) @binding(1) var<storage, read> dots: array<Dot>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) q: vec2<f32>, @location(1) @interpolate(flat) color: vec4<f32>, @location(2) @interpolate(flat) long: f32 }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V {
  let d = dots[k]; let along = d.ab.zw - d.ab.xy; let long = length(along); let ahead = select(vec2<f32>(1.0, 0.0), along / max(long, 1e-4), long > 0.01); let room = d.color.w * 0.5 + 0.75; let s = vec2<f32>(f32(i & 1u), f32(i >> 1u));
  var o: V; o.q = vec2<f32>(mix(-room, long + room, s.x), mix(-room, room, s.y)); let at = d.ab.xy + ahead * o.q.x + vec2<f32>(-ahead.y, ahead.x) * o.q.y; o.pos = vec4<f32>(at / (E.view.xy * 0.5), 0.5, 1.0); o.color = d.color; o.long = long; return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  let q = vec2<f32>(v.q.x - clamp(v.q.x, 0.0, v.long), v.q.y); let away = length(q); let disc = v.color.w; let edge = disc * 0.5;
  // A sharp glint is a soft dot. A blurred one is an even disc with a brighter rim.
  let inside = 1.0 - smoothstep(edge - 0.6, edge + 0.6, away); let body = select(inside * (0.72 + 0.5 * smoothstep(0.55, 1.0, away / edge)), exp(-3.0 * away * away / (edge * edge + 0.4)) * 1.6, disc < 5.0);
  return vec4<f32>(v.color.rgb * body, 0.0); }`;
