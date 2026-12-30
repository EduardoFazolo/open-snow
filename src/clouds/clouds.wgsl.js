// What every step of the clouds knows, and the last one: from a few points looked at in each picture to the whole picture of the clouds. The clouds themselves: heaps.wgsl.js.
export const GROUP = 8,
  LAND = 1024; // the ground's shade, points across: 39 m apart over the 40 km the game has heights for

/** What every step knows. Written once a picture by clouds.js. */
export const frame = /* wgsl */ `
struct Frame {
  eye: vec4<f32>, right: vec4<f32>, up: vec4<f32>, ahead: vec4<f32>, // w: how much of the clouds is there (they fade in and out), width and height of the walked picture, how far it looks
  before: mat4x4<f32>, sun: vec4<f32>, // w: how many steps
  depth: vec4<f32>, // how the game packs depth (2), number of the picture, how many points share one look
  size: vec4<f32>, // of the finished cloud picture, and which point's turn it is
  air: vec4<f32>, // haze, clean air, movement of the field since the last picture (x, z)
  more: vec4<f32> // x, 1: forget the last picture; y: how much wider the cloud picture is than the screen (right and up reach to its edge)
}`;
/** Smaller and smaller copies, so that far clouds do not sparkle. */
export const smaller = /* wgsl */ `
@group(0) @binding(0) var from_: texture_3d<f32>; @group(0) @binding(1) var out: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var s = vec4<f32>(0.0);
  for (var k = 0u; k < 8u; k++) { s += textureLoad(from_, id * 2u + vec3<u32>(k & 1u, (k >> 1u) & 1u, k >> 2u), 0); } textureStore(out, id, s / 8.0); }`;

/** Beside each point of the cloud picture stands how far off it is (x) and how much of it lies before 60, 200 and 600 metres. Amounts, not distances: they change gently from point to point, so trees, people and slopes
    go into the mist without an edge. Where the ground ends the walk, the cloud is thought on at the same density, or every ridge would show as a line. */
export const KNOTS = /* wgsl */ `
const KNOTS = vec3<f32>(60.0, 200.0, 600.0);
fn beyond(T0: vec3<f32>, all_: f32, d: f32) -> vec3<f32> { if (d >= 600.0) { return T0; } let thick = -log(max(1.0 - all_, 0.003)); let known = -log(max(vec3<f32>(1.0) - T0, vec3<f32>(0.003))); var n = known;
  if (d < 60.0) { let q = 60.0 / max(d, 6.0); n = vec3<f32>(thick * q * q); n *= vec3<f32>(1.0, 3.0, 7.0); }
  else if (d < 200.0) { let per = (max(thick - known.x, 0.0) + known.x * 0.5) / (d - 30.0); n = known.x + per * vec3<f32>(0.0, 140.0, 540.0); }
  else { let per = (max(thick - known.y, 0.0) + (known.y - known.x) * 0.3) / (d - 158.0); n.z = known.y + per * 400.0; }
  return 1.0 - exp(-min(n, vec3<f32>(6.0))); }`;

const CRISP = /* wgsl */ `/** The last picture between its points, without going soft: read plainly, a cloud is blurred a little more in every picture he moves (Catmull-Rom in five readings). */
fn crisp(uv: vec2<f32>) -> vec4<f32> { let n = F.size.xy; let at = uv * n; let m = floor(at - 0.5) + 0.5; let f = at - m; let w0 = f * (f * (1.0 - 0.5 * f) - 0.5); let w3 = f * f * (0.5 * f - 0.5); let w2 = f * (f * (2.0 - 1.5 * f) + 0.5); let w1 = 1.0 + f * f * (1.5 * f - 2.5); let w = w1 + w2;
  let a = (m - 1.0) / n; let b = (m + w2 / w) / n; let c = (m + 2.0) / n; let k = array<f32, 5>(w.x * w0.y, w0.x * w.y, w.x * w.y, w3.x * w.y, w.x * w3.y);
  let v = textureSampleLevel(was, s, vec2<f32>(b.x, a.y), 0.0) * k[0] + textureSampleLevel(was, s, vec2<f32>(a.x, b.y), 0.0) * k[1] + textureSampleLevel(was, s, b, 0.0) * k[2] + textureSampleLevel(was, s, vec2<f32>(c.x, b.y), 0.0) * k[3] + textureSampleLevel(was, s, vec2<f32>(b.x, c.y), 0.0) * k[4];
  return max(v / (k[0] + k[1] + k[2] + k[3] + k[4]), vec4<f32>(0.0)); }
`;
/** Each picture looks at only a part of its points. Here they are put where they belong and the rest is taken from the last picture, moved along with the camera. */
export const gather = frame + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var now: texture_2d<f32>; @group(0) @binding(2) var nowAt: texture_2d<f32>; @group(0) @binding(3) var was: texture_2d<f32>; @group(0) @binding(4) var wasAt: texture_2d<f32>;
@group(0) @binding(5) var s: sampler; @group(0) @binding(6) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(7) var outAt: texture_storage_2d<rgba16float, write>; @group(0) @binding(8) var tile: texture_storage_2d<rgba8unorm, write>;
const HASTE = 8.0;
var<workgroup> some: atomic<u32>; // is there cloud in what this square makes
var<workgroup> cloud: atomic<u32>; // and in what it is made of
var<workgroup> looks: array<vec4<f32>, 64>; // The few points that were looked at round this square, read once for all 64 points of it. (Good for one in 4 and one in 9.)
var<workgroup> places: array<vec4<f32>, 64>;
fn corner(w: vec2<u32>) -> vec2<i32> { return vec2<i32>(floor((vec2<f32>(w * ${GROUP}u) - F.size.zw) / F.depth.w)) - 1; }
${CRISP}fn point(id: vec3<u32>, w0: vec2<u32>, busy: bool) {
  if (f32(id.x) >= F.size.x || f32(id.y) >= F.size.y) { return; }
  if (!busy) { textureStore(out, id.xy, vec4<f32>(0.0)); textureStore(outAt, id.xy, places[27]); return; } // clear all round: most of the picture
  let first = corner(w0);
  let many = F.depth.w; let n = vec2<f32>(F.right.w, F.up.w); let mine = vec2<f32>(id.xy); let q = (mine - F.size.zw) / many; // where this point lies in the few that were looked at
  let c = vec2<i32>(clamp(round(q), vec2<f32>(0.0), n - 1.0)); let own = all(abs(q - vec2<f32>(c)) < vec2<f32>(0.01));
  var m1 = vec4<f32>(0.0); var m2 = vec4<f32>(0.0); var close = 9e9; var wide = 0.0; var top = 0.0; var w = 0.0; var soft = vec4<f32>(0.0); var amounts = vec3<f32>(0.0);
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let e = c + vec2<i32>(x, y) - first; let k = e.x + e.y * 8; let v = looks[k]; m1 += v; m2 += v * v; let o = vec2<f32>(c + vec2<i32>(x, y)) - q; let g = exp(-1.4 * dot(o, o)); soft += v * g; w += g; let t = places[k]; amounts += t.yzw * g; top = max(top, v.a); } }
  // Whose distance? That of the cloud, not of a thin veil before it: carried on by the veil's, the rim of a far cloud tore into steps as he flew.
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let e = c + vec2<i32>(x, y) - first; let k = e.x + e.y * 8; if (looks[k].a > max(0.02, 0.3 * top)) { close = min(close, places[k].x); wide = max(wide, places[k].x); } } }
  m1 /= 9.0; let dev = sqrt(max(m2 / 9.0 - m1 * m1, vec4<f32>(0.0)));
  soft /= w; let f = fract(q); let e = vec2<i32>(floor(q)) - first; let a = e.x + e.y * 8; let blur = mix(mix(looks[a], looks[a + 1], f.x), mix(looks[a + 8], looks[a + 9], f.x), f.y); let mid = c - first; let b = mid.x + mid.y * 8; let here = select(blur, looks[b], own); var at = places[b]; if (!own) { at = vec4<f32>(at.x, amounts / w); }
  // carried on by the nearest distance round here, but kept is its own: with the nearest one the clouds behind a ridge covered the trees that stand on it
  if (close > 9e8) { close = at.x; wide = at.x; } else if (looks[b].a <= 0.02) { at.x = close; }
  let look = (mine + 0.5) / F.size.xy * 2.0 - 1.0; let dir = normalize(F.ahead.xyz + F.right.xyz * look.x - F.up.xyz * look.y);
  let world = F.eye.xyz + dir * close - vec3<f32>(F.air.z, 0.0, F.air.w); let clip = F.before * vec4<f32>(world, 1.0); let uv = vec2<f32>(clip.x, -clip.y) / clip.w * 0.5 + 0.5;
  var v = soft; var o = at; // out of sight a moment ago: what there is
  if (F.more.x < 0.5 && clip.w > 0.0 && all(uv > vec2<f32>(0.0)) && all(uv < vec2<f32>(1.0))) {
    let room = dev * 1.25 + 0.012 * m1; var old = crisp(uv); let wrong = abs(old - soft) / (room + dev * 0.6); old = mix(old, soft, clamp(max(max(wrong.r, wrong.g), max(wrong.b, wrong.a)) - 1.7, 0.0, 1.0)); // what no longer fits gives way to the soft picture of now: held at the nearest value that fits, whole squares showed
    var oldAt = textureSampleLevel(wasAt, s, uv, 0.0); oldAt.x = clamp(oldAt.x, close * 0.8, wide * 1.25); // it was somewhere else a moment ago: no distance in between, there is nothing there
    let edge = clamp(max(dev.a, max(dev.g / max(m1.g, 0.02) * m1.a, 0.0)) * 5.0 - 0.25, 0.0, 1.0);
    // Mist close by changes as fast as he passes through it, and nothing in it is sharp: the nearer it is and the further he came since the last picture, the sooner it is renewed. Without this it hung on after he had left it.
    let m = F.before * vec4<f32>(F.eye.xyz - vec3<f32>(F.air.z, 0.0, F.air.w), 1.0); let came = length(vec3<f32>(m.x * length(F.right.xyz), m.y * length(F.up.xyz), m.w)); let near = amounts / w;
    let haste = min(came * HASTE * (near.x / 25.0 + max(near.y - near.x, 0.0) / 100.0 + max(near.z - near.y, 0.0) / 300.0) / max(soft.a, 0.05), 0.6);
    // In motion a point that was looked at just now must not stand out from its neighbours: at rest that evens out within a few pictures, moved along it stayed, and every rim against the sky was a comb.
    let off = (uv * F.size.xy - mine - 0.5); let runs = clamp(length(off) * 2.0, 0.0, 1.0);
    let k = select(0.035 * (1.0 - edge) + 0.1 * edge * runs + haste * (1.0 - 0.7 * edge), min(mix(0.32, 0.2, runs) + haste, 0.8), own); v = mix(old, mix(here, soft, 0.6 * runs), k); o = mix(oldAt, o, select(0.05 + haste, min(0.4 + haste, 0.8), own)); }
  if (v.a < 0.0006) { v = vec4<f32>(0.0); } else { atomicOr(&some, select(1u, 3u, o.w > 0.004)); }
  textureStore(out, id.xy, max(v, vec4<f32>(0.0))); textureStore(outAt, id.xy, o);
}
// and which squares of the picture hold any cloud (x), and any nearer than 600 metres (y): only those are drawn
@compute @workgroup_size(${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) w: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  let spot = clamp(corner(w.xy) + vec2<i32>(i32(k & 7u), i32(k >> 3u)), vec2<i32>(0), vec2<i32>(i32(F.right.w), i32(F.up.w)) - 1); let v = textureLoad(now, spot, 0); looks[k] = v; places[k] = textureLoad(nowAt, spot, 0); if (v.a > 0.0) { atomicOr(&cloud, 1u); }
  workgroupBarrier(); point(id, w.xy, atomicLoad(&cloud) > 0u); workgroupBarrier(); if (k == 0u) { let any_ = atomicLoad(&some); textureStore(tile, w.xy, vec4<f32>(f32(any_ & 1u), f32(any_ >> 1u), 0.0, 1.0)); } }`;

/** A picture between two looks (LOOKS in clouds.js): the last one that was looked at, moved to where the camera is now. It is only shown, never carried on: nothing goes soft by it. What comes into sight
    meanwhile lies in the margin (WIDER in clouds.js); a camera that turns further is given a look of its own. Asking the few points of the last look here put them where the eye had been: squares, and clouds missing, whenever it swung round. */
export const between = frame + /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Frame; @group(0) @binding(1) var was: texture_2d<f32>; @group(0) @binding(2) var wasAt: texture_2d<f32>; @group(0) @binding(3) var s: sampler;
@group(0) @binding(4) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(5) var outAt: texture_storage_2d<rgba16float, write>; @group(0) @binding(6) var tile: texture_storage_2d<rgba8unorm, write>;
var<workgroup> some: atomic<u32>;
${CRISP}
fn seen(p: vec4<f32>) -> vec2<f32> { let c = F.before * p; return clamp(vec2<f32>(c.x, -c.y) / max(c.w, 1e-3) * 0.5 + 0.5, 0.5 / F.size.xy, 1.0 - 0.5 / F.size.xy); }
fn off(uv: vec2<f32>) -> f32 { return textureLoad(wasAt, vec2<i32>(uv * F.size.xy), 0).x; } // never between two distances: there is nothing there
@compute @workgroup_size(${GROUP}, ${GROUP}) fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) w: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  if (f32(id.x) < F.size.x && f32(id.y) < F.size.y) {
    let look = (vec2<f32>(id.xy) + 0.5) / F.size.xy * 2.0 - 1.0; let dir = normalize(F.ahead.xyz + F.right.xyz * look.x - F.up.xyz * look.y);
    let uv = seen(vec4<f32>(F.eye.xyz + dir * off(seen(vec4<f32>(dir, 0.0))) - vec3<f32>(F.air.z, 0.0, F.air.w), 1.0)); // how far off it is stands where it was seen: found by the turn alone first
    var v = vec4<f32>(0.0); if (textureSampleLevel(was, s, uv, 0.0).a > 0.0) { v = crisp(uv); }
    let at = vec4<f32>(off(uv), textureSampleLevel(wasAt, s, uv, 0.0).yzw);
    if (v.a < 0.0006) { v = vec4<f32>(0.0); } else { atomicOr(&some, select(1u, 3u, at.w > 0.004)); }
    textureStore(out, id.xy, v); textureStore(outAt, id.xy, at); }
  workgroupBarrier(); if (k == 0u) { let any_ = atomicLoad(&some); textureStore(tile, w.xy, vec4<f32>(f32(any_ & 1u), f32(any_ >> 1u), 0.0, 1.0)); } }`;
