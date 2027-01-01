import { NEAR, WIDE } from './look.js';
// Thrown snow (powder.js). It flies as handfuls: each is a few dozen crumbs that left the edge together, on one arc. A handful opens as it flies while its crumbs keep their size,
// so the dense foot, the holes, and the single pieces beyond them come by themselves. The big clots are blocks cut by planes, every one another.
// How the light gets through: "Deep opacity maps" (Yuksel and Keyser 2008), four layers seen from the sun.
export const CELLS = 7; // crumbs from the middle of a handful to its rim
export const TILE = 22; // crumbs across the tile they come from
export const LIES = 60; // seconds until what lies there is gone at the latest
export const ROWS = 18;
/** Near the eye a handful's crumbs are blocks of their own (bits.wgsl.js), far away a picture on a sheet. Here it goes over, by the radius of its crumbs in points of the picture. */
export const BITTEN_AT = [0.9, 1.5], BODY = [0.3, 0.75], SHEETS_AT = [1.5, 2.8]; // BODY: how big a crumb is against the room between them. SHEETS_AT: metres from his eyes: from there on a handful is a sheet too
export const BITTEN = `
fn bitten(crumb: f32, far: f32) -> f32 { return smoothstep(${BITTEN_AT[0]}, ${BITTEN_AT[1]}, crumb * 0.5 * A.view.y / (A.up.w * max(far, 0.05))); }
fn bare(crumb: f32, wide: f32, far: f32) -> f32 { return bitten(crumb, far) * (1.0 - smoothstep(${BODY[0]}, ${BODY[1]}, ${CELLS}.0 * crumb / wide)) * (1.0 - smoothstep(${SHEETS_AT[0].toFixed(1)}, ${SHEETS_AT[1].toFixed(1)}, far)); }`; // bare: how far the sheet is gone and only its blocks are left. As long as they hang together they are one white mass, and so is a wave seen from a few metres: that is the sheet, and the blocks are what flies out of it
export const AIR = `
struct Air { now: vec4<f32>, eye: vec4<f32>, right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, view: vec4<f32>, sun: vec4<f32>, sunC: vec4<f32>, skyC: vec4<f32>, rings: vec4<f32>, wind: vec4<f32>, him: vec4<f32>,
  sa: vec4<f32>, sb: vec4<f32>, sd: vec4<f32>, floor1: vec4<f32>, hill: vec4<f32>, dim: vec4<f32> } // sa, sb: across the picture from the sun and its corner; sd: 1 / its width, where it begins in depth, layers a metre, how much every second handful stands for its neighbour too; floor1: corner and width of the shade on the snow; dim: the light flat snow gets in the shade here, w: 1 where a high sun is what lights this place, 0 in the shade and under a low one
@group(0) @binding(0) var<uniform> A: Air;`;
export const MAPS = (a, s) => `
@group(0) @binding(${a}) var nearH: texture_2d<f32>; @group(0) @binding(${a + 1}) var wideH: texture_2d<f32>; @group(0) @binding(${s}) var round1: sampler;
fn byNear(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, max(abs(p.x - A.rings.x), abs(p.y - A.rings.y))); }
fn snowHeight(p: vec2<f32>, gap: f32) -> f32 {
  let k = byNear(p); var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideH, round1, p / ${WIDE.size}.0, max(0.0, log2(gap * ${(WIDE.n / WIDE.size).toFixed(1)}))).r; }
  if (k > 0.0) { h = mix(h, textureSampleLevel(nearH, round1, p / ${NEAR.size}.0, max(0.0, log2(gap * ${(NEAR.n / NEAR.size).toFixed(1)}))).r, k); } return h; }`;
export const SHADE = a => `
@group(0) @binding(${a}) var nearL: texture_2d<f32>; @group(0) @binding(${a + 1}) var wideL: texture_2d<f32>;
fn pastSnow(p: vec3<f32>, soft: f32) -> f32 { // how much sun reaches a point in the air: none below the height the snow shades
  let k = byNear(p.xz); var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideL, round1, p.xz / ${WIDE.size}.0, 0.0).b; } if (k > 0.0) { h = mix(h, textureSampleLevel(nearL, round1, p.xz / ${NEAR.size}.0, 0.0).b, k); }
  return smoothstep(-soft, soft, p.y - snowHeight(p.xz, 0.02) + 0.010 - h); }`;
export const EYES = `
fn farOf(d: f32) -> f32 { return select(1e5, A.view.w / (d + A.view.z), d > 1e-7); }
fn project(p: vec3<f32>) -> vec3<f32> { let r = p - A.eye.xyz; return vec3<f32>(dot(r, A.right.xyz) / A.right.w, dot(r, A.up.xyz) / A.up.w, -dot(r, A.back.xyz)); }`; // times the distance; the game counts depth from 1 near the eye to 0 far away
/** Where something is that was thrown: air brakes it (heavy: after how many seconds it has the speed of the air), it falls, the wind takes it along. powder.js does the same sum. */
export const FLOWN = `
fn sinks(heavy: f32) -> f32 { return 9.81 * heavy * min(1.0, heavy / 0.3); }
fn flown(s: vec3<f32>, v: vec3<f32>, t: f32, heavy: f32) -> vec3<f32> { let slowed = heavy * (1.0 - exp(-t / heavy)); return s + v * slowed + (A.wind.xyz - vec3<f32>(0.0, sinks(heavy), 0.0)) * (t - slowed); }`;
export const PIECES = '@group(0) @binding(6) var<storage, read> start: array<vec4<f32>>; @group(0) @binding(7) var<storage, read> thrown: array<vec4<f32>>;';
/** It comes down where its arc meets the snow: found once, in the picture in which it happens, and written down (rest: when, and how the eye stood to it). */
const LANDS = (way, gap) => `
    let p = ${way('age')}; if (p.y < snowHeight(p.xz, ${gap}) && p.y < ${way('max(0.0, age - 0.004)')}.y) { var low = max(0.0, age - A.now.y); var high = age;
      for (var j = 0; j < 6; j++) { let m = (low + high) * 0.5; let q = ${way('m')}; if (q.y < snowHeight(q.xz, ${gap})) { high = m; } else { low = m; } } let hit = ${way('high')}; down = vec4<f32>(s.w + high, atan2(A.right.z, A.right.x), falls(hit.xz)); rest[k] = down; }`;
/** Snow knows the hill: what lands skids on for a hand's breadth, turns into the fall line and runs down with the speed it came with, the farther the steeper it is, slower and slower until it lies. It never stops first: snow that began to run from rest came long after the board. All of it follows from the landing, so it costs one line and nobody has to remember where a piece was.
 * v: how fast it came, fall: how steep the snow is there, pointing down the hill, run: metres it will go. Gives the way it has gone and how fast it still is. */
const SLIDES = `
fn falls(p: vec2<f32>) -> vec2<f32> { return vec2<f32>(snowHeight(p - vec2<f32>(0.6, 0.0), 0.4) - snowHeight(p + vec2<f32>(0.6, 0.0), 0.4), snowHeight(p - vec2<f32>(0.0, 0.6), 0.4) - snowHeight(p + vec2<f32>(0.0, 0.6), 0.4)) / 1.2; }
fn runs(fall: vec2<f32>, luck: f32, least: f32, most: f32) -> f32 { return smoothstep(0.20, 0.75, length(fall)) * (least + most * luck * luck * luck); }
fn slid(v: vec2<f32>, fall: vec2<f32>, run: f32, t: f32, luck: f32) -> vec3<f32> { let way = fall / max(length(fall), 1e-4); let sets = max(dot(v, way), 2.0 * sqrt(run)); let u = min(1.0, t * sets / (2.0 * max(run, 0.01))); let dies = exp(-t / 0.22); let far = run * u * (2.0 - u); let fast = sets * (1.0 - u);
  return vec3<f32>(v * 0.11 * (1.0 - dies) + way * far + vec2<f32>(-way.y, way.x) * sin(far * 1.4 + luck * 40.0) * 0.10 * min(1.0, far), length(v * 0.5 * dies + way * fast)); }`;
export const HELD = 'struct Held { at: vec4<f32>, how: vec4<f32>, more: vec4<f32> }'; // middle, half its width | radius of its crumbs, how thick the fine part is, 0 flies .. 1 lies, sunlight | how the eye stood as it came down, luck, age (below 0: it runs down the hill), which way it was thrown on the picture
/** Every handful, one picture on. how: half its width at the start, how fast it opens, radius of its crumbs (0: nothing but dust), how thick the fine part begins; below 0: it belongs to a slide and runs so many metres. */
export const flyHandfuls = `${AIR}${MAPS(1, 3)}${SHADE(4)}${PIECES}${FLOWN}${SLIDES}
${HELD}
@group(0) @binding(8) var<storage, read> how: array<vec4<f32>>; @group(0) @binding(9) var<storage, read_write> rest: array<vec4<f32>>; @group(0) @binding(10) var<storage, read_write> held: array<Held>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let k = id.x; let all = arrayLength(&start); if (k >= all) { return; } held[k].at = vec4<f32>(0.0);
  let s = start[k]; let v = thrown[k]; let h = how[k]; let age = A.now.x - s.w; if (age <= 0.0 || age > ${LIES}.0 || distance(s.xz, A.eye.xz) > 70.0) { return; }
  let luck = fract(v.w); let heavy = floor(v.w) * 0.01; let dust = h.z <= 0.0; let life = 0.35 + 1.5 * luck * luck; if (dust && age > life) { return; }
  var down = rest[k]; if (!(down.x >= s.w && down.x <= A.now.x)) { down = vec4<f32>(-1.0, 0.0, 0.0, 0.0);${LANDS(t => `flown(s.xyz, v.xyz, ${t}, heavy)`, '0.05')} }
  let landed = down.x >= 0.0; let since = A.now.x - down.x; let t = select(age, down.x - s.w, landed); var lies = select(0.0, smoothstep(0.0, 0.14, since), landed); if (dust && landed && since > 0.25) { return; }
  var p = flown(s.xyz, v.xyz, t, heavy); let tears = max(0.0, t - 0.12); let wide = h.x + h.y * heavy * (1.0 - exp(-t / heavy)) + select((0.35 + 0.65 * fract(luck * 37.3)) * tears * (0.45 + tears), 0.0, dust || h.w < 0.0) + select(0.0, 0.22 * sqrt(t), dust); // the longer it flies the faster it is torn apart: held together it stood high in the sky as a string of white stars
  var moves = 0.0; var way1 = vec2<f32>(0.0); if (landed) { let own = fract(luck * 91.7); way1 = down.zw; let g = slid(v.xz * exp(-t / heavy), down.zw, select(runs(down.zw, own, 0.15, 3.2), -h.w, h.w < 0.0), since, luck); moves = smoothstep(0.10, 1.1, g.z); p.x += g.x; p.z += g.y; p.y = mix(p.y, snowHeight(p.xz, 0.03) + moves * wide * 0.20, lies); lies = max(0.02, lies * (1.0 - select(0.0, 0.6, h.w < 0.0) * moves)); }
  let old = f32((u32(A.now.z) + all - 1u - k) % all) / f32(all); let kept = (1.0 - smoothstep(0.7, 0.97, old)) * (1.0 - smoothstep(${(LIES * 0.5).toFixed(1)}, ${LIES}.0, age)); // before its place in the list is needed again its crumbs have shrunk to nothing
  var thick = max(0.0, h.w) * h.x * h.x / (wide * wide) * exp(-age * select(2.6, 0.5, dust)); if (landed) { thick *= 1.0 - smoothstep(0.0, 0.25, since); } if (h.w < 0.0) { thick = 0.22 * moves * smoothstep(1.2, 2.6, distance(p, A.eye.xyz)); } if (dust) { thick *= 1.0 - smoothstep(0.35, 1.0, age / life); }
  let size1 = h.z * kept; if (size1 <= 0.0 && thick < 0.02) { return; }
  held[k] = Held(vec4<f32>(p, wide), vec4<f32>(size1, thick, lies, pastSnow(p + vec3<f32>(0.0, 0.02, 0.0), mix(max(0.02, wide * 0.8), 0.018, lies))), vec4<f32>(down.y, luck, select(age, -age, h.w < 0.0), atan2(dot(v.xyz, mix(A.up.xyz, vec3<f32>(-sin(down.y), 0.0, cos(down.y)), lies)), dot(v.xyz, mix(A.right.xyz, vec3<f32>(cos(down.y), 0.0, sin(down.y)), lies))))); }`;
/** What the sun sees of them: how much lies in front of each of four depths. */
export const fromSun = `${AIR}
${HELD}
@group(0) @binding(1) var<storage, read> held: array<Held>; @group(0) @binding(2) var<storage, read> order: array<u32>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) q: vec2<f32>, @location(1) @interpolate(flat) layers: vec4<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V { var o: V; let id = order[n] & 0xffffu; let g = held[id]; let q = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; o.q = q; if (g.at.w <= 0.0 || g.how.z > 0.5) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; }
  let wide = max(g.at.w * 0.8, 1.6 / (A.sd.x * 128.0)); let c = ${CELLS}.0 * g.how.x / g.at.w; let much = (min(2.5, g.how.y) + min(2.5, 1.5 * c * c)) * 0.6 * pow(g.at.w / wide, 2.0) * (1.0 - g.how.z) * select(1.0 + A.sd.w, 1.0 - A.sd.w, (id & 1u) == 1u);
  let x = (-dot(g.at.xyz, A.sun.xyz) - A.sd.y) * A.sd.z; o.layers = clamp(vec4<f32>(1.5, 2.5, 3.5, 9.0) - x, vec4<f32>(0.0), vec4<f32>(1.0)) * much;
  let at = (vec2<f32>(dot(g.at.xyz, A.sa.xyz) - A.sa.w, dot(g.at.xyz, A.sb.xyz) - A.sb.w) + q * wide) * A.sd.x; o.pos = vec4<f32>(at * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.5, 1.0); return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> { let r = dot(v.q, v.q); if (r >= 1.0) { discard; } return v.layers * (1.0 - r) * (1.0 - r) * 1.6; }`;
export const THROUGH = (a, k) => `
@group(0) @binding(${a}) var fromSun1: texture_2d<f32>;
fn sunThrough(p: vec3<f32>) -> f32 { let at = vec2<f32>(dot(p, A.sa.xyz) - A.sa.w, dot(p, A.sb.xyz) - A.sb.w) * A.sd.x; if (A.sd.x <= 0.0 || any(at <= vec2<f32>(0.0)) || any(at >= vec2<f32>(1.0))) { return 1.0; }
  let s = textureSampleLevel(fromSun1, round1, at, 0.0); let x = clamp((-dot(p, A.sun.xyz) - A.sd.y) * A.sd.z, 0.0, 4.0); var sum = min(x, 1.0) * s.r; sum += clamp(x - 1.0, 0.0, 1.0) * (s.g - s.r) + clamp(x - 2.0, 0.0, 1.0) * (s.b - s.g) + clamp(x - 3.0, 0.0, 1.0) * (s.a - s.b); return exp(-${k} * sum); }`;
/** How much sun gets past them to the snow. */
export const cast = `${AIR}${MAPS(1, 3)}${THROUGH(4, '1.7')}
@group(0) @binding(5) var out1: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let q = (vec2<f32>(id.xy) + 0.5) / vec2<f32>(textureDimensions(out1)); let p = A.floor1.xy + q * A.floor1.z; let room = min(q, 1.0 - q);
  textureStore(out1, vec2<i32>(id.xy), vec4<f32>(mix(1.0, sunThrough(vec3<f32>(p.x, snowHeight(p, 0.1), p.y)), smoothstep(0.0, 0.06, min(room.x, room.y))), 0.0, 0.0, 1.0)); }`;
const RANDOM = `
fn random3(c: vec2<f32>, period: f32, more: u32) -> vec3<f32> { let w = c - floor(c / period) * period; var v = vec3<u32>(vec3<f32>(w, 0.0)) + vec3<u32>(u32(period) * 131u, 17u, 59u + more); v = v * 1664525u + 1013904223u; v += v.yzx * v.zxy; v ^= v >> vec3<u32>(16u); v += v.yzx * v.zxy; return vec3<f32>(v >> vec3<u32>(8u)) / 16777216.0; }`; // PCG3D by Jarzynski and Olano
/** A tile of crumbs: how far it is to the nearest in its own sizes (0 its middle, more than that outside), which way, and its number. Many small ones and a few large, with corners. */
export const crumbs = `
@group(0) @binding(0) var out1: texture_storage_2d<rgba8unorm, write>;
fn turn2(d: vec2<f32>, a: f32) -> vec2<f32> { let c = cos(a); let s = sin(a); return vec2<f32>(d.x * c - d.y * s, d.x * s + d.y * c); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let p = (vec2<f32>(id.xy) + 0.5) / vec2<f32>(textureDimensions(out1)) * ${TILE}.0; let cell = floor(p); var best = 9.0; var way = vec2<f32>(0.0); var own = 0.0;
  for (var x = -2; x <= 2; x++) { for (var y = -2; y <= 2; y++) { let c = cell + vec2<f32>(f32(x), f32(y)); let h = random3(c, ${TILE}.0, 0u); let g = random3(c, ${TILE}.0, 7u); let d = p - c - 0.1 - 0.8 * h.xy; var e = turn2(d, g.y * 6.2832); e.y /= 0.55 + 0.45 * g.z;
    let side = 6.2832 / (4.0 + floor(g.x * 3.0)); let a = atan2(e.y, e.x) + 12.5664; let far = length(e) * cos(a - floor(a / side) * side - side * 0.5) / (0.40 + 0.95 * pow(h.z, 4.0)); if (far < best) { best = far; way = d / max(length(d), 1e-4); own = fract(h.z * 7.0 + g.x * 3.0); } } }
  textureStore(out1, vec2<i32>(id.xy), vec4<f32>(sqrt(min(best, 2.0) * 0.5), way * 0.5 + 0.5, own)); }${RANDOM}`;
/** A tile of soft folds: how it slopes, and its height. */
export const folds = `
@group(0) @binding(0) var out1: texture_storage_2d<rgba8unorm, write>;
fn balls(q: vec2<f32>, period: f32) -> f32 { let p = q * period; let cell = floor(p); let f = p - cell; var nearest = 9.0; for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { let s = vec2<f32>(f32(x), f32(y)); let d = s + random3(cell + s, period, 3u).xy - f; nearest = min(nearest, dot(d, d)); } } return 1.0 - min(1.0, nearest); }
fn high(q: vec2<f32>) -> f32 { return balls(q, 5.0) * 0.5 + balls(q, 11.0) * 0.3 + balls(q, 23.0) * 0.2; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let q = (vec2<f32>(id.xy) + 0.5) / vec2<f32>(textureDimensions(out1)); let h = high(q); let e = 1.0 / 128.0; let slope = vec2<f32>(high(q + vec2<f32>(e, 0.0)) - h, high(q + vec2<f32>(0.0, e)) - h) / e;
  textureStore(out1, vec2<i32>(id.xy), vec4<f32>(clamp(slope * 0.05 + 0.5, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0, smoothstep(0.25, 0.95, h))); }${RANDOM}`;
/** Snow in the light: a side towards the sun and one away from it. n: which way it faces, sun: what reaches it, open: how much of the sky it sees. Flat snow beside it is about sunC * (n . sun) + skyC, and dim in the shade: with less than that, what he threw there looked like blue gravel, and like sand under a low sun. */
export const LIT = `
fn lit(n: vec3<f32>, sun: f32, open: f32, thin: f32) -> vec3<f32> { let ahead = max(0.0, -dot(A.back.xyz, A.sun.xyz)); let back1 = A.sun.w * max(0.0, dot(A.hill.xyz, A.sun.xyz)) * (0.5 - 0.5 * dot(n, A.hill.xyz)) * (0.6 + 0.35 * sun); let lands = pow(max(0.0, (dot(n, A.sun.xyz) + 0.35) / 1.35), 1.5) * sun; let soaks = 0.25 * (0.48 * A.sun.w + 0.52 * sun); // light goes round inside a piece and from one to the next: it has half tones, and its shaded side is blue and never black
  return (A.sunC.rgb * (lands * 0.86 * vec3<f32>(0.95, 0.99, 1.06) + soaks * vec3<f32>(0.66, 0.86, 1.16)) + mix(A.dim.rgb * (0.3 + 0.7 * open) * max(0.42, 1.06 + 0.52 * n.y + 0.26 * dot(n, A.sun.xyz)), A.skyC.rgb * (vec3<f32>(1.0) + A.sunC.w * vec3<f32>(1.2, 0.75, 0.38)) * open * (0.68 + 0.24 * n.y + 0.16 * dot(n, A.sun.xyz)), A.dim.w) + A.sunC.rgb * (back1 + sun * thin * ahead * ahead) * vec3<f32>(0.88, 0.96, 1.08)) * vec3<f32>(0.91, 0.94, 0.97); }`; // back1: what the sunny slope throws up from below; thin: small pieces against the sun glow, as real spray does. Without the two he threw grey dirt there
/** The handfuls, the farthest first; those that lie on the snow before those that fly. */
export const drawHandfuls = `${AIR}${EYES}
${HELD}
@group(0) @binding(1) var<storage, read> held: array<Held>; @group(0) @binding(2) var<storage, read> order: array<u32>; @group(0) @binding(3) var round1: sampler; @group(0) @binding(5) var crumbs1: texture_2d<f32>; @group(0) @binding(6) var folds1: texture_2d<f32>; @group(0) @binding(7) var depth: texture_depth_2d;
${THROUGH(4, '0.42')}${LIT}${BITTEN}
struct V { @builtin(position) pos: vec4<f32>, @location(0) q: vec3<f32>, @location(1) sun: f32, @location(2) @interpolate(flat) how: vec4<f32>, @location(3) @interpolate(flat) across: vec4<f32>, @location(4) @interpolate(flat) along: vec4<f32>, @location(5) @interpolate(flat) more: vec4<f32>, @location(6) k: vec2<f32>, @location(7) plain1: vec3<f32>, @location(8) plain2: vec3<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V {
  var o: V; let k = order[n]; let g = held[k & 0xffffu]; let lies = g.how.z; let ground = (k & 0x10000u) != 0u; o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); if (g.at.w <= 0.0 || ground != (lies > 0.0)) { return o; } var some0 = f32(k >> 17u) / 127.0;
  let far = -dot(g.at.xyz - A.eye.xyz, A.back.xyz); let points = g.at.w * 0.5 * A.view.y / (A.up.w * max(far, 0.05)); if (far < 0.2) { return o; }
  let runs1 = select(0.0, clamp((1.0 - lies) / 0.6, 0.0, 1.0), g.more.z < 0.0); let size1 = g.how.x * smoothstep(0.055, 0.11, ${CELLS}.0 * g.how.x / g.at.w) * (1.0 - bare(g.how.x, g.at.w, far) * select(1.0, runs1, ground)); if (size1 <= 0.0 && g.how.y < 0.006) { return o; } // crumbs that cover not even a hundredth of their frame are left to the bright grains: they were a quarter of the work. And near the eye they are blocks of their own (bits.wgsl.js)
  var U = A.right.xyz; var W = A.up.xyz; if (ground) { let c = vec3<f32>(cos(g.more.x), 0.0, sin(g.more.x)); let flat1 = normalize(c - A.hill.xyz * dot(c, A.hill.xyz)); U = normalize(mix(U, flat1, lies)); W = normalize(mix(W, cross(A.hill.xyz, flat1), lies)); W = normalize(W - U * dot(U, W)); }
  if (points < 0.7 || points > A.view.y * 0.6) { return o; } let k1 = (vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0) * vec2<f32>(0.85, 0.5); let way = vec2<f32>(cos(g.more.w), sin(g.more.w)); let q = vec2<f32>(way.x * k1.x - way.y * k1.y, way.y * k1.x + way.x * k1.y); let p = g.at.xyz + (U * q.x + W * q.y) * g.at.w; let s = project(p); if (s.z < 0.1) { return o; } // the frame fits the heap, which is long the way it was thrown
  let toHim = A.him.xyz - A.eye.xyz; let apart = length(toHim); let beside = length(cross(normalize(g.at.xyz - A.eye.xyz), toHim)) / 0.9; let shows = 1.0 - A.him.w * exp(-beside * beside) * (1.0 - smoothstep(apart - 0.3, apart + 0.3, far)); // between the eye and him it is thinner, or he vanishes behind his own snow
  o.q = vec3<f32>(q, s.z); o.k = k1; o.sun = sunThrough(p) * g.how.w; o.how = vec4<f32>(${CELLS}.0 * size1 * some0 / g.at.w, g.how.y * shows * some0, g.more.y, g.at.w); o.across = vec4<f32>(U, points); o.along = vec4<f32>(W, lies); o.more = vec4<f32>(shows * smoothstep(0.35, 1.0, far) * (1.0 - smoothstep(0.3, 0.6, points / A.view.y)), abs(g.more.z), g.more.w, (1.0 - smoothstep(0.05, 0.3, points / A.view.y)));
  let toEye = cross(U, W); let open = openAt(o.sun, U.y * q.x + W.y * q.y); o.plain1 = lit(toEye, o.sun, open, (1.0 - lies) * 0.20); o.plain2 = lit(toEye, o.sun, open * mix(0.78, 0.95, A.dim.w), (1.0 - lies) * 0.30); // the light on crumbs that are too small to have a side of their own
  o.pos = vec4<f32>(s.xy, 0.05, s.z); return o; }
fn openAt(sun: f32, high: f32) -> f32 { return 0.7 + 0.3 * sun + (1.0 - A.dim.w) * 0.42 * high; } // without a sun the top of a heap sees the sky and its foot does not
struct Crumb { cover: f32, face: vec3<f32>, mean: f32 } // cover: what is seen of a single crumb here, mean: what those cover that are too small for that
// c: how big a crumb is against the room between them, room: that room in points of the picture, some1: which share of them is there. Where they get smaller than a point only what they cover together is left, so nothing changes to the eye as he comes nearer. Most points lie between the crumbs: they leave early.
fn crumb(q: vec2<f32>, turn: vec2<f32>, off: vec2<f32>, c0: f32, some1: f32, room: f32, spin: f32, flat1: f32) -> Crumb {
  if (some1 <= 0.0) { return Crumb(0.0, vec3<f32>(0.0, 0.0, 1.0), 0.0); } let mean = 1.0 - exp(-1.05 * c0 * c0 * some1); if (c0 * room < 0.3 || room < 2.0) { return Crumb(0.0, vec3<f32>(0.0, 0.0, 1.0), mean); } // too small to be seen one by one
  let u = vec2<f32>(q.x * turn.x - q.y * turn.y, q.x * turn.y + q.y * turn.x); let t = textureSampleLevel(crumbs1, round1, u / ${TILE}.0 + off, 0.0); let c = c0 * smoothstep(-0.10, 0.10, some1 - t.a); let sharp = smoothstep(0.35, 1.1, c0 * room) * smoothstep(2.0, 4.0, room); let plain = mean * (1.0 - sharp); if (sharp <= 0.0 || c <= 0.0 || 1.45 * t.r * t.r > c + 0.72 / room) { return Crumb(0.0, vec3<f32>(0.0, 0.0, 1.0), plain); } var rough = vec3<f32>(0.0); if (c0 * room > 1.5) { rough = (textureSampleLevel(folds1, round1, u * 0.31 + off.yx, 0.0).rga - 0.5) * smoothstep(1.5, 5.0, c0 * room); } let w = 2.0 * t.r * t.r * (1.0 + 0.55 * rough.b); let d = t.gb * 2.0 - 1.0; let away = vec2<f32>(d.x * turn.x + d.y * turn.y, d.y * turn.x - d.x * turn.y) * min(1.0, w / max(c, 1e-3));
  let a = t.a * 43.0 + spin * (t.a - 0.5) * 14.0; let ridge = vec2<f32>(cos(a), sin(a)); let side = select(-1.0, 1.0, dot(away, ridge) + (t.a - 0.5) * 0.7 > 0.0);
  let across1 = vec2<f32>(-ridge.y, ridge.x); let side2 = clamp((dot(away, across1) - (fract(t.a * 7.0) - 0.5) * 0.6) * 5.0, -1.0, 1.0);
  return Crumb(clamp((c - w) * room * 0.7 + 0.5, 0.0, 1.0) * min(1.0, c * room * 1.5) * sharp, normalize(vec3<f32>(ridge * side * 0.72 + across1 * side2 * 0.42 + away * 0.85 + rough.rg * 1.3, 0.5 + 0.9 * flat1)), plain); }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  let near1 = smoothstep(16.0, 90.0, v.across.w); // seen small it is torn into a few large lobes: many fine ones made a frost fern of it
  let fray = textureSampleLevel(folds1, round1, v.q.xy * mix(0.13, 0.36, near1) + vec2<f32>(v.how.z * 31.0, v.how.z * 7.0), 0.0); let torn = fray.a; let rim2 = 1.0 - max(abs(v.k.x) / 0.85, abs(v.k.y) / 0.5); let k1 = v.k + (fray.rg - 0.5) * vec2<f32>(0.9, 0.75); let slim = 2.2 + 5.5 * fract(v.how.z * 17.0); let d2 = (1.0 - (k1.x * k1.x + k1.y * k1.y * slim) * 1.35) * smoothstep(0.0, 0.25, rim2); if (d2 <= 0.0) { discard; } let heap = d2 * d2; // most of them near its middle, a long uneven heap: seen one by one they were round balls
  let some1 = smoothstep(0.05, 1.0, heap * 0.95 + (torn - 0.55) * 2.0 * min(1.0, heap * 3.0)) * mix(1.0, 0.6, v.along.w); let rim = heap * heap * smoothstep(0.0, 0.8, heap * 0.7 + (torn - 0.5) * 1.5); let veil = v.how.y * v.more.w * rim * (1.0 - v.along.w); if (some1 * v.how.x <= 0.0 && veil < 0.004) { discard; }
  let front = farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)) - v.q.z; let lies = v.along.w; let luck = v.how.z; let wide = v.how.w;
  let solid = clamp(mix(front / 0.03 + 1.0, (front + 0.06 + 0.012 * v.q.z) / 0.03, lies), 0.0, 1.0); if (solid <= 0.0) { discard; }
  let toEye = cross(v.across.xyz, v.along.xyz);
  let a = luck * 80.0; let turn = vec2<f32>(cos(a), sin(a)); let off = vec2<f32>(luck * 13.0, luck * 57.0); let c = v.how.x;
  let room = v.across.w / ${CELLS}.0; let open = openAt(v.sun, v.across.y * v.q.x + v.along.y * v.q.y);
  var color = vec3<f32>(0.0); var clear = 1.0;
  if (v.how.x > 0.0) { let big = crumb(v.q.xy * ${CELLS}.0, turn, off, c, some1, room, v.more.y, lies); var small = Crumb(0.0, vec3<f32>(0.0, 0.0, 1.0), 0.0); if (big.cover < 0.97) { small = crumb(v.q.xy * ${(CELLS * 2.6).toFixed(1)}, turn.yx, off.yx + 0.37, c * 1.15, some1, room / 2.6, v.more.y, lies); } // the same tile again, two and a half times finer
    let left = solid * (1.0 - (big.cover + big.mean) * solid); clear = 1.0 - (big.cover + big.mean) * solid - (small.cover + small.mean) * left; if (clear > 0.997 && veil < 0.004) { discard; }
    color = v.plain1 * (big.mean * solid) + v.plain2 * (small.mean * left);
    if (big.cover > 0.0) { color += lit(v.across.xyz * big.face.x + v.along.xyz * big.face.y + toEye * big.face.z, v.sun, open, (1.0 - lies) * (0.55 - 0.35 * big.face.z)) * (big.cover * solid); }
    if (small.cover > 0.0) { color += lit(v.across.xyz * small.face.x + v.along.xyz * small.face.y + toEye * small.face.z, v.sun, open * mix(0.78, 0.95, A.dim.w), (1.0 - lies) * (0.65 - 0.35 * small.face.z)) * (small.cover * left); } }
  if (veil >= 0.004) { let fold = textureSampleLevel(folds1, round1, v.q.xy * 0.17 + vec2<f32>(luck * 7.0, luck * 31.0), 0.0); let thick = veil * (0.25 + 1.1 * fold.a) * smoothstep(0.0, 0.35 * wide, front); let kept = exp(-thick); let n = normalize(v.across.xyz * (v.q.x * 0.8 - (fold.r - 0.5) * 1.6) + v.along.xyz * (v.q.y * 0.8 - (fold.g - 0.5) * 1.6) + toEye * 0.8); let ahead = max(0.0, -dot(toEye, A.sun.xyz)); // dust lets light through: bright with the sun behind it
    let soft = lit(n, v.sun, open, 0.0) + A.sunC.rgb * v.sun * (0.10 + 0.5 * ahead * ahead * ahead * kept) * vec3<f32>(0.80, 0.92, 1.06); color += soft * vec3<f32>(0.92, 0.97, 1.05) * (1.0 - kept) * clear; clear *= kept; }
  return vec4<f32>(color, 1.0 - clear) * v.more.x; }`;
/** Bright grains, some two dozen out of every handful: air slows them almost at once, then they sink. Port of the grains of wobble-fx (MIT, see LICENSE); there each is thrown by the page, here the chip makes them of the handful they left with, so they cost the page nothing.
 * A grain adds more light than it hides, many are faint and a few are bright: that is what makes thrown snow sparkle and not smoke. */
export const GRAINS = 32, FLY = 2.1, SEEN = 98304; // of a handful; seconds until the last one is gone; how many can be in the picture: more than ever fly at once
const GRAIN = 'struct Grain { ab: vec4<f32>, color: vec2<u32>, disc: f32, far: f32 }'; // where it was and is, in points of the picture
/** Worked out once for each and not at every corner of its little picture; only those in the picture are drawn. */
export const flyGrains = `${AIR}${MAPS(1, 3)}${SHADE(4)}${PIECES}${EYES}${THROUGH(8, '0.42')}
@group(0) @binding(9) var<storage, read> how: array<vec4<f32>>;
${GRAIN}
struct Draw { corners: u32, count: atomic<u32>, first: u32, base: u32 }
@group(0) @binding(10) var<storage, read_write> grains: array<Grain>; @group(0) @binding(11) var<storage, read_write> todo: Draw;
fn lucks(a: u32, b: u32) -> vec3<f32> { var v = vec3<u32>(a, b, a ^ (b * 2654435769u)) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v = v ^ (v >> vec3<u32>(16u)); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3<f32>(v >> vec3<u32>(8u)) / 16777216.0; }
fn flown(s: vec3<f32>, v: vec3<f32>, t: f32, heavy: f32) -> vec3<f32> { let slowed = heavy * (1.0 - exp(-t / heavy)); return s + v * slowed + (A.wind.xyz * (0.95 - 1.1 * heavy) - vec3<f32>(0.0, 0.3 + 1.7 * heavy, 0.0)) * (t - slowed); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = id.x; let all = arrayLength(&start); let k = (u32(A.now.z) + all - 1u - n / ${GRAINS}u) % all; let s = start[k]; let v = thrown[k]; let age = A.now.x - s.w; if (age <= 0.0 || age > ${FLY}) { return; }
  let r = lucks(bitcast<u32>(v.w), n % ${GRAINS}u); let life = 0.5 + ${(FLY - 0.5).toFixed(2)} * r.x * r.x; if (age > life) { return; } let q = lucks(bitcast<u32>(v.w) + 77u, n % ${GRAINS}u); let round2 = q * 2.0 - 1.0;
  let heavy = 0.20 + 0.42 * r.y * r.y; let high = dot(v.xyz, A.hill.xyz); let way = (v.xyz - A.hill.xyz * high) * (0.35 + 0.8 * r.z) + A.hill.xyz * max(0.0, high) * 1.25 * fract(q.z * 7.31) * (0.4 + 0.6 * fract(q.x * 5.17)) + round2 * (0.25 + 0.10 * length(v.xyz)); let born = s.xyz + round2.yzx * how[k].x; let loose = smoothstep(0.05, 1.4, age);
  let stray = (sin(born.zxy * 2.3 + age * vec3<f32>(1.1, 1.7, 1.3) + way.yzx) * 0.12 + sin(born.yzx * 7.1 + age * 2.9 + r * 9.0) * 0.03) * loose; let now = flown(born, way, age, heavy) + stray; let above = now.y - snowHeight(now.xz, 0.03); if (above < 0.0) { return; }
  let b = project(now); let a = project(flown(born, way, max(0.0, age - 0.004), heavy) + stray); if (b.z < 0.12 || a.z < 0.1 || abs(b.x) > b.z * 1.05 || abs(b.y) > b.z * 1.05) { return; }
  let half1 = A.view.xy * 0.5; let pb = b.xy / b.z * half1; let pa = a.xy / a.z * half1; let far = distance(A.eye.xyz, now); let real = (0.0009 + 0.0022 * pow(q.x, 5.0)) * half1.y / A.up.w / far; let disc = max(real, 1.15 * A.view.y / 1350.0); let along = pb - pa; let streak = length(along); let cover = min(1.0, real * real / (disc * disc)) * disc / (disc + streak);
  let toward = dot(normalize(now - A.eye.xyz), A.sun.xyz); let phase = min(1.1, 0.5644 / pow(1.4356 - 1.32 * toward, 1.5) * 0.105 + 0.07); let behind = dot(normalize(v.xz + 1e-4), normalize(A.sun.xz)); let thin = smoothstep(0.1, 1.1, age); let sun = pastSnow(now, 0.018) * mix(sunThrough(now), 1.0, 0.35);
  let flash = pow(abs(sin(A.now.x * (4.0 + 9.0 * r.x) + r.y * 60.0)), 24.0) * step(0.72, r.z) * 5.0 * sun * A.sun.w; var light = A.sunC.rgb * mix(vec3<f32>(0.92, 0.95, 1.05), vec3<f32>(1.04, 0.87, 0.64), 0.38 * (1.0 - A.dim.w)) * phase * sun + A.skyC.rgb * 1.05; light = mix(A.skyC.rgb * 1.15, light, mix(mix(0.34, 1.0, smoothstep(-0.7, 0.6, behind)), 1.0, thin)) * (1.0 + flash);
  let toHim = A.him.xyz - A.eye.xyz; let apart = length(toHim); let beside = length(cross(normalize(now - A.eye.xyz), toHim)) / 0.9; let shows = 1.0 - A.him.w * exp(-beside * beside) * (1.0 - smoothstep(apart - 0.3, apart + 0.3, b.z));
  let fade = smoothstep(life, life * 0.55, age) * smoothstep(0.0, 0.02, above) * smoothstep(0.12, 0.5, b.z) * shows; let color = vec4<f32>(light * vec3<f32>(0.95, 0.97, 1.0) * 1.15, 0.35) * min(1.0, cover * 3.6) * fade * (0.20 + 2.5 * pow(q.y, 3.0));
  if (color.a <= 0.0004) { return; } let m = atomicAdd(&todo.count, 1u); if (m >= ${SEEN}u) { return; } grains[m] = Grain(vec4<f32>(pa, pb), vec2<u32>(pack2x16float(color.rg), pack2x16float(color.ba)), max(disc * 0.6, 0.75), b.z); }`;
export const drawGrains = `${AIR}
${GRAIN}
@group(0) @binding(1) var<storage, read> grains: array<Grain>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) at: vec2<f32>, @location(1) @interpolate(flat) color: vec4<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V {
  var o: V; o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); if (n >= ${SEEN}u) { return o; } let g = grains[n]; let along = g.ab.zw - g.ab.xy; let streak = length(along); o.color = vec4<f32>(unpack2x16float(g.color.x), unpack2x16float(g.color.y));
  o.at = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; let ahead = select(vec2<f32>(1.0, 0.0), along / max(streak, 1e-4), streak > 0.01); let c = mix(g.ab.xy, g.ab.zw, o.at.x * 0.5 + 0.5) + (ahead * o.at.x + vec2<f32>(-ahead.y, ahead.x) * o.at.y) * g.disc; o.pos = vec4<f32>(c / (A.view.xy * 0.5) * g.far, 0.05, g.far); return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> { return v.color * smoothstep(1.0, 0.35, dot(v.at, v.at)); }`;
const CLOT = 'struct Clot { at: vec4<f32>, turn: vec4<f32>, how: vec4<f32>, shade: vec4<f32> }'; // middle, half its size | axis and angle | luck, 1 flies .. 0 lies, sunlight, - | where its shadow falls, how far away that is (less than 0: nowhere)
/** The clots: they tumble, come down and stay lying. In thrown.w: how large (whole part, tenths of a millimetre) and luck. */
export const flyClots = `${AIR}${MAPS(1, 3)}${SHADE(4)}${PIECES}${SLIDES}
${CLOT}
@group(0) @binding(8) var<storage, read_write> rest: array<vec4<f32>>; @group(0) @binding(9) var<storage, read_write> clots: array<Clot>;
fn path(s: vec3<f32>, v: vec3<f32>, t: f32) -> vec3<f32> { return s + v * t * (1.0 - 0.09 * t) + vec3<f32>(0.0, -4.6 * t * t, 0.0); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let k = id.x; let all = arrayLength(&start); if (k >= all) { return; } clots[k].at = vec4<f32>(0.0); let s = start[k]; let v = thrown[k]; let age = A.now.x - s.w; if (age <= 0.0 || age > ${LIES}.0 || distance(s.xz, A.eye.xz) > 60.0) { return; } let luck = fract(v.w);
  var down = rest[k]; if (!(down.x >= s.w && down.x <= A.now.x)) { down = vec4<f32>(-1.0, 0.0, 0.0, 0.0);${LANDS(t => `path(s.xyz, v.xyz, ${t})`, '0.03')} }
  let landed = down.x >= 0.0; let since = A.now.x - down.x; if (!landed && age > 4.0) { return; } let t = select(age, down.x - s.w, landed); var p = path(s.xyz, v.xyz, t); let old = f32((u32(A.now.w) + all - 1u - k) % all) / f32(all);
  let size = floor(v.w) * 0.0001 * (1.0 - smoothstep(0.75, 0.98, old)) * (1.0 - smoothstep(${(LIES * 0.7).toFixed(1)}, ${LIES}.0, age)); if (size <= 0.0) { return; } var rolls = vec3<f32>(0.0); if (landed) { rolls = slid(v.xz * 0.8, down.zw, runs(down.zw, fract(luck * 91.7), 0.4, 9.0), since, luck); p.x += rolls.x; p.z += rolls.y; rolls.z = smoothstep(0.05, 0.6, rolls.z); p.y = snowHeight(p.xz, 0.03) + size * (0.45 - 0.35 * fract(luck * 77.0) + rolls.z * (0.5 + 1.6 * abs(sin(length(rolls.xy) * 7.0 + luck * 40.0)))); }
  let spin = t * (3.0 + 13.0 * fract(luck * 3.1)) + luck * 40.0 + length(rolls.xy) * 9.0; let axis = normalize(vec3<f32>(fract(luck * 5.3), fract(luck * 9.7), fract(luck * 2.9)) - 0.49); var shade = vec4<f32>(0.0, 0.0, 0.0, -1.0); let sunny = pastSnow(p + vec3<f32>(0.0, 0.008, 0.0), 0.018 + size);
  if (A.sun.y > 0.03 && A.sun.w * sunny > 0.02) { var far = max(0.0, p.y - snowHeight(p.xz, 0.03)) / A.sun.y; for (var i = 0; i < 3; i++) { let q = p - A.sun.xyz * far; far = clamp(far + (q.y - snowHeight(q.xz, 0.03)) / (A.sun.y + 0.25), 0.0, 5.0); } let q = p - A.sun.xyz * far; shade = vec4<f32>(q.x, snowHeight(q.xz, 0.03), q.z, far); }
  clots[k] = Clot(vec4<f32>(p, size), vec4<f32>(axis, spin), vec4<f32>(luck, select(1.0, max(rolls.z, smoothstep(0.1, 0.0, since)), landed), sunny, 0.0), shade); }`;
/** The shadow of each on the snow: soft, and the softer the higher it flies. */
export const drawShades = `${AIR}${EYES}
${CLOT}
@group(0) @binding(1) var<storage, read> clots: array<Clot>; @group(0) @binding(2) var depth: texture_depth_2d;
struct V { @builtin(position) pos: vec4<f32>, @location(0) q: vec3<f32>, @location(1) @interpolate(flat) dark: f32 }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V { var o: V; o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); let g = clots[n]; if (g.at.w <= 0.0 || g.shade.w < 0.0) { return o; }
  let far = -dot(g.shade.xyz - A.eye.xyz, A.back.xyz); let dot1 = 2.0 * A.up.w * max(far, 0.05) / A.view.y; if (far < 0.3 || g.at.w < dot1 * 0.4) { return o; }
  let q = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; let s = -A.sun.xyz; var L = s - A.hill.xyz * dot(s, A.hill.xyz); let flat1 = length(L); L = L / max(flat1, 1e-3); let steep = max(dot(A.sun.xyz, A.hill.xyz), 0.12); let long = min(2.6, 1.0 / steep); let wide = g.at.w * 1.05 + 0.02 * g.shade.w;
  let p = g.shade.xyz + A.hill.xyz * 0.004 + L * (q.x * wide * long + g.at.w * (long - 1.0) * 0.5) + cross(A.hill.xyz, L) * q.y * wide; let e = project(p); if (e.z < 0.1) { return o; }
  o.q = vec3<f32>(q, e.z); o.dark = 0.85 * A.sun.w * g.how.z * pow(g.at.w * 1.05 / wide, 1.6) * smoothstep(0.4, 1.2, g.at.w / dot1); o.pos = vec4<f32>(e.xy, 0.05, e.z); return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> { let r = dot(v.q.xy, v.q.xy); if (r >= 1.0) { discard; } let scene = farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)); if (abs(scene - v.q.z) > 0.05 + 0.02 * v.q.z) { discard; }
  let k = v.dark * (1.0 - r) * (1.0 - r * 0.3); return vec4<f32>(mix(A.dim.rgb * 0.85, A.skyC.rgb * 0.9, A.dim.w) * k, k); }`; // what is left there is the light of the sky
/** A clot is what twelve planes leave of a block, looked at along the line of sight: no two are alike, and their edges are smooth. aside: a ball beside the middle of a wide picture looks long, and its square must be as long, or it is cut off straight. */
export const drawClots = `${AIR}${EYES}
${CLOT}
@group(0) @binding(1) var<storage, read> clots: array<Clot>; @group(0) @binding(2) var depth: texture_depth_2d; @group(0) @binding(3) var round1: sampler;
${THROUGH(4, '0.42')}${LIT}
struct V { @builtin(position) pos: vec4<f32>, @location(0) from1: vec3<f32>, @location(1) ray: vec3<f32>, @location(2) @interpolate(flat) turn: vec4<f32>, @location(3) @interpolate(flat) how: vec4<f32>, @location(4) @interpolate(flat) far: vec2<f32> }
fn turned(v: vec3<f32>, t: vec4<f32>) -> vec3<f32> { let c = cos(t.w); let s = sin(t.w); return v * c + cross(t.xyz, v) * s + t.xyz * dot(t.xyz, v) * (1.0 - c); }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V { var o: V; o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); let g = clots[n]; if (g.at.w <= 0.0) { return o; }
  let far = -dot(g.at.xyz - A.eye.xyz, A.back.xyz); if (far < 0.25) { return o; } let dot1 = 2.0 * A.up.w * far / A.view.y; let size = max(g.at.w, 0.75 * dot1); let aside = vec2<f32>(dot(g.at.xyz - A.eye.xyz, A.right.xyz), dot(g.at.xyz - A.eye.xyz, A.up.xyz)) / far; let q = (vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0) * (size * 1.06 * sqrt(1.0 + aside * aside) / sqrt(max(0.3, 1.0 - size * size / (far * far))) + dot1); let rel = A.right.xyz * q.x + A.up.xyz * q.y; let s = project(g.at.xyz + rel);
  let back1 = vec4<f32>(g.turn.xyz, -g.turn.w); o.from1 = turned(rel, back1) / size; o.ray = turned(g.at.xyz + rel - A.eye.xyz, back1) / size; o.turn = g.turn; o.how = vec4<f32>(g.how.x, sunThrough(g.at.xyz + A.sun.xyz * g.at.w * 2.0) * g.how.z, min(1.0, pow(g.at.w / size, 2.0)) * smoothstep(0.25, 0.6, far), g.how.y); o.far = vec2<f32>(far, dot1 / size);
  o.pos = vec4<f32>(s.xy, 0.05, s.z); return o; }
fn roll(n: f32) -> vec3<f32> { return fract(sin(vec3<f32>(n, n + 1.7, n + 3.1)) * vec3<f32>(4375.85, 2257.31, 1931.7)); }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  if (farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.xy * vec2<f32>(textureDimensions(depth))), 0)) < v.far.x - 0.03) { discard; } let ray = v.ray; let long = dot(ray, ray); let mid = -dot(v.from1, ray) / long; let room = 1.04 - dot(v.from1 + ray * mid, v.from1 + ray * mid); if (room <= 0.0) { discard; } var near = mid - sqrt(room / long); var past = mid + sqrt(room / long); var planes: array<vec4<f32>, 12>;
  for (var i = 0; i < 12; i++) { let h = roll(v.how.x * 91.0 + f32(i) * 5.3); var m = h * 2.0 - 1.0; if (i < 6) { var axis = vec3<f32>(0.0); axis[i % 3] = select(1.0, -1.0, i > 2); m = axis + m * 0.45; } m = normalize(m); let reach = (0.62 + 0.38 * h.y) * select(1.0, 0.72, i % 3 == 1 && i < 6);
    planes[i] = vec4<f32>(m, reach); let into = dot(m, ray); let left = (reach - dot(m, v.from1)) / select(into, 1e-6, abs(into) < 1e-6); if (into > 0.0) { past = min(past, left); } else if (left > near) { near = left; } }
  let chord = (past - near) * length(ray); if (chord <= 0.0) { discard; } let cover = clamp(chord / (1.6 * v.far.y), 0.0, 1.0) * v.how.z; let hit = v.from1 + ray * near; var n = hit * exp(17.0 * (length(hit) - 1.02)); for (var i = 0; i < 12; i++) { n += planes[i].xyz * exp(17.0 * (dot(planes[i].xyz, hit) - planes[i].w)); }
  let lump = sin(hit * vec3<f32>(6.1, 7.3, 5.7) + hit.yzx * 4.0 + v.how.x * 60.0) + 0.6 * sin(hit.zxy * vec3<f32>(13.0, 15.0, 17.0) + v.how.x * 90.0);
  let face = normalize(turned(normalize(normalize(n) + lump * 0.26), v.turn)); return vec4<f32>(lit(face, v.how.y, mix(0.85, 1.0, v.how.w) * (0.88 + 0.12 * face.y), 0.18 * v.how.w), 1.0) * cover; }`;
