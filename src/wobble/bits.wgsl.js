import { AIR, BITTEN, EYES, FLOWN, HELD, LIT, MAPS, PIECES, SHADE, THROUGH } from './powder.wgsl.js';
// Near the eye a handful of thrown snow (powder.js) is no picture of crumbs on a sheet but its crumbs themselves: each a little block with corners that flies its own arc, tumbles, is lit and shaded by itself and comes down by itself.
// Seen from close up a sheet covers a hundred times more of the picture than the snow on it, and where twenty of them hung before his eyes most had to be left out. Blocks cost what is seen of them.
// Far away a crumb is smaller than a point of the picture; there the sheets stay. In between one goes over into the other, crumb by crumb (`share`).
export const BITS = 192, LARGE = 14; // out of one handful; so many of them are large, the others finer
export const ROOM = 131072; // how many can be in the picture at once
const BIT = 'struct Bit { at: vec4<f32>, how: vec4<f32> }'; // middle, half its size | luck, how far it has turned, sunlight, how much of it is seen
export const flyBits = `${AIR}${MAPS(1, 3)}${SHADE(4)}${PIECES}${FLOWN}${EYES}${THROUGH(8, '0.42')}${BITTEN}
${HELD}
${BIT}
struct Draw { corners: atomic<u32>, count: u32, first: u32, base: u32 } // three corners each: one triangle round it, which costs the chip half of what a square drawn as a copy does
@group(0) @binding(9) var<storage, read> how: array<vec4<f32>>; @group(0) @binding(10) var<storage, read> held: array<Held>; @group(0) @binding(11) var<storage, read> near: array<u32>;
@group(0) @binding(12) var<storage, read_write> bits: array<Bit>; @group(0) @binding(13) var<storage, read_write> todo: Draw;
fn lucks(a: u32, b: u32) -> vec3<f32> { var v = vec3<u32>(a, b, a ^ (b * 2654435769u)) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v = v ^ (v >> vec3<u32>(16u)); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3<f32>(v >> vec3<u32>(8u)) / 16777216.0; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let k = near[id.x / ${BITS}u]; let j = id.x % ${BITS}u; let g = held[k]; let h = how[k]; if (g.at.w <= 0.0 || h.z <= 0.0) { return; }
  let middle = -dot(g.at.xyz - A.eye.xyz, A.back.xyz); let share = bitten(g.how.x, middle); if (share <= 0.0 || middle < -2.0) { return; }
  let s = start[k]; let v = thrown[k]; let age = A.now.x - s.w; let own = bitcast<u32>(v.w); let r = lucks(own, j + 300u); let q = lucks(own + 13u, j + 300u); let w = lucks(own + 29u, j + 300u);
  var size = g.how.x * select((0.17 + 0.33 * r.x * r.x) * A.eye.w * smoothstep(-0.12, 0.12, pow(A.eye.w, -3.0) * 1.24 - 0.12 - fract(f32(j) * 0.618034)), 0.34 + 0.80 * pow(r.x, 3.0), j < ${LARGE}u) * smoothstep(-0.12, 0.12, share * 1.24 - 0.12 - r.y); if (size <= 0.0) { return; } // with many near, two in three are left out: nothing more is worked out for them
  // A handful holds together in a few lumps, denser in the middle, and is longer the way it was thrown.
  let lump = lucks(own + 7u, 900u + u32(r.z * 6.0)) * 2.0 - 1.0; let a = q.y * 6.2832; let u = q.x * 2.0 - 1.0; let ring = sqrt(1.0 - u * u); var off = lump * 0.62 + vec3<f32>(ring * cos(a), u, ring * sin(a)) * pow(q.z, 0.8) * 0.55; let way = normalize(v.xyz + vec3<f32>(0.0, 1e-4, 0.0)); off = off * 0.62 + way * dot(off, way) * 0.55;
  let heavy = floor(v.w) * 0.01; let tears = max(0.0, age - 0.12); var p = vec3<f32>(0.0); var turns = age * (4.0 + 15.0 * w.x);
  if (h.w < 0.0 && g.how.z > 0.0) { // it runs down the hill: each rolls and hops along with the others
    let moves = clamp((1.0 - g.how.z) / 0.6, 0.0, 1.0); size *= smoothstep(0.03, 0.4, moves); let went = distance(g.at.xz, s.xz); let high = g.at.y - snowHeight(g.at.xz, 0.03); p = g.at.xyz + off * g.at.w * 1.3; p.y = snowHeight(p.xz, 0.03) + high * 0.3 + size * 0.5 + (0.015 + 0.09 * w.y * w.y) * moves * abs(sin(went * (2.5 + 5.0 * w.z) + r.x * 40.0)); turns = went * (5.0 + 9.0 * w.x);
  } else {
    let wide = h.x + h.y * heavy * (1.0 - exp(-age / heavy)) + select((0.35 + 0.65 * fract(fract(v.w) * 37.3)) * tears * (0.45 + tears), 0.0, h.w < 0.0);
    p = flown(s.xyz, v.xyz * (0.88 + 0.24 * w.y), age, heavy * (0.85 + 0.35 * w.z)) + off * wide; if (p.y < snowHeight(p.xz, 0.03) - size * 0.4) { return; }
  }
  let e = project(p); size *= smoothstep(0.16, 0.5, e.z); let edge = e.z + size * 2.0; if (e.z < 0.12 || abs(e.x) > edge || abs(e.y) > edge) { return; }
  let toHim = A.him.xyz - A.eye.xyz; let apart = length(toHim); let beside = length(cross(normalize(p - A.eye.xyz), toHim)) / 0.9; let shows = 1.0 - A.him.w * exp(-beside * beside) * (1.0 - smoothstep(apart - 0.3, apart + 0.3, e.z)); size *= smoothstep(-0.1, 0.1, shows * 1.2 - 0.1 - w.x); // between the eye and him there are fewer, or he vanishes behind his own snow
  // What is not as wide as a point is left to the grains.
  let dot1 = 2.0 * A.up.w * e.z / A.view.y; let seen = smoothstep(0.5, 0.75, size / dot1); if (seen <= 0.0) { return; } let m = atomicAdd(&todo.corners, 3u) / 3u; if (m >= ${ROOM}u) { return; }
  bits[m] = Bit(vec4<f32>(p, size), vec4<f32>(r.y, turns + w.y * 40.0, pastSnow(p + vec3<f32>(0.0, 0.01, 0.0), 0.018) * mix(0.45, 1.0, sunThrough(p)), seen)); }`;
/** A block is what three pairs of sides and four pairs of cut corners leave of a cube, looked at along the line of sight; where its sides lie differs from one to the next. */
export const drawBits = `${AIR}${EYES}${LIT}
${BIT}
@group(0) @binding(1) var<storage, read> bits: array<Bit>; @group(0) @binding(2) var depth: texture_depth_2d;
struct V { @builtin(position) pos: vec4<f32>, @location(0) from1: vec3<f32>, @location(1) ray: vec3<f32>, @location(2) @interpolate(flat) turn: vec4<f32>, @location(3) @interpolate(flat) how: vec4<f32>, @location(4) @interpolate(flat) low: vec4<f32>, @location(5) @interpolate(flat) high: vec4<f32>, @location(6) at: vec2<f32>, @location(7) @interpolate(flat) plain: vec4<f32> }
fn turned(v: vec3<f32>, t: vec4<f32>) -> vec3<f32> { let c = cos(t.w); let s = sin(t.w); return v * c + cross(t.xyz, v) * s + t.xyz * dot(t.xyz, v) * (1.0 - c); }
@vertex fn vert(@builtin(vertex_index) i: u32) -> V { var o: V; o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); let n = i / 3u; if (n >= ${ROOM}u) { return o; } let g = bits[n]; let corner = array<vec2<f32>, 3>(vec2<f32>(0.0, 2.0), vec2<f32>(-1.7321, -1.0), vec2<f32>(1.7321, -1.0))[i % 3u];
  let rel0 = g.at.xyz - A.eye.xyz; let far = -dot(rel0, A.back.xyz); let dot1 = 2.0 * A.up.w * far / A.view.y; let size = max(g.at.w, 0.75 * dot1); let aside = vec2<f32>(dot(rel0, A.right.xyz), dot(rel0, A.up.xyz)) / far;
  let q = corner * (size * sqrt(1.0 + aside * aside) / sqrt(max(0.3, 1.0 - size * size / (far * far))) + 0.6 * dot1); let rel = A.right.xyz * q.x + A.up.xyz * q.y; let s = project(g.at.xyz + rel);
  let luck = g.how.x; o.at = q / size; if (size < 2.0 * dot1) { let a = luck * 80.0 + g.how.y; let u = sin(luck * 50.0 + g.how.y * 0.7); let n1 = normalize(A.back.xyz * 0.55 + vec3<f32>(cos(a) * sqrt(1.0 - u * u), u, sin(a) * sqrt(1.0 - u * u))); o.plain = vec4<f32>(lit(n1, g.how.z, 1.0 + 0.1 * n1.y, 0.6 - 0.3 * dot(n1, A.back.xyz)), 1.0); } // too small to have sides: one light for all of it
  let axis = normalize(fract(luck * vec3<f32>(53.0, 97.0, 29.0)) - 0.49); let back1 = vec4<f32>(axis, -g.how.y); o.from1 = turned(rel, back1) / size; o.ray = turned(rel0 + rel, back1) / size; o.turn = vec4<f32>(axis, g.how.y);
  o.how = vec4<f32>(g.how.z, min(1.0, pow(g.at.w / size, 2.0)) * g.how.w, dot1 / size, far); let slim = vec3<f32>(1.0, 0.62 + 0.38 * fract(luck * 311.0), 0.72 + 0.28 * fract(luck * 173.0)); // how far its sides lie from the middle
  o.low = vec4<f32>((0.56 + 0.34 * fract(luck * vec3<f32>(701.0, 433.0, 577.0))) * slim, 0.66 + 0.16 * fract(luck * 811.0)); o.high = vec4<f32>((0.56 + 0.34 * fract(luck * vec3<f32>(641.0, 887.0, 379.0))) * slim, 0.60 + 0.20 * fract(luck * 977.0));
  o.pos = vec4<f32>(s.xy, 0.05, s.z); return o; }
fn across4(p: vec3<f32>) -> vec4<f32> { return vec4<f32>(p.x + p.y + p.z, p.x - p.y - p.z, p.y - p.x - p.z, p.z - p.x - p.y) * 0.57735; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  if (v.plain.a > 0.0) { let cover = clamp((0.8 - length(v.at)) / v.how.z + 0.5, 0.0, 1.0) * v.how.y; if (cover <= 0.0 || farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)) < v.how.w - 0.02) { discard; } return vec4<f32>(v.plain.rgb, 1.0) * cover; }
  let ray = v.ray; let inv = 1.0 / select(ray, vec3<f32>(1e-5), abs(ray) < vec3<f32>(1e-5)); let a = (-v.low.xyz - v.from1) * inv; let b = (v.high.xyz - v.from1) * inv; let in3 = min(a, b); let out3 = max(a, b);
  let f4 = across4(v.from1); let r4 = across4(ray); let inv4 = 1.0 / select(r4, vec4<f32>(1e-5), abs(r4) < vec4<f32>(1e-5)); let c = (-v.low.w - f4) * inv4; let d = (v.high.w - f4) * inv4; let in4 = min(c, d); let out4 = max(c, d);
  let near = max(max(in3.x, max(in3.y, in3.z)), max(max(in4.x, in4.y), max(in4.z, in4.w))); let past = min(min(out3.x, min(out3.y, out3.z)), min(min(out4.x, out4.y), min(out4.z, out4.w))); let chord = (past - near) * length(ray); if (chord <= 0.0) { discard; }
  if (farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)) < v.how.w - 0.02) { discard; }
  let hit = v.from1 + ray * near; let h4 = across4(hit); let n3 = sign(hit) * exp(13.0 * (abs(hit) - select(v.low.xyz, v.high.xyz, hit > vec3<f32>(0.0)))); let n4 = sign(h4) * exp(13.0 * (abs(h4) - select(vec4<f32>(v.low.w), vec4<f32>(v.high.w), h4 > vec4<f32>(0.0)))) * 0.57735;
  let n = normalize(n3 + vec3<f32>(n4.x + n4.y - n4.z - n4.w, n4.x - n4.y + n4.z - n4.w, n4.x - n4.y - n4.z + n4.w)); let face = normalize(turned(normalize(n + hit * 0.35), v.turn)); let cover = clamp(chord / (1.5 * v.how.z), 0.0, 1.0) * v.how.y; let front = dot(face, A.back.xyz);
  return vec4<f32>(lit(face, v.how.x, 1.0 + 0.1 * face.y, 0.6 - 0.3 * front), 1.0) * cover; }`;
