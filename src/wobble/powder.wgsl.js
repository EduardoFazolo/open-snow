import { NOISE, DITHER, SOAK } from './noise.js';
import { PLACES } from './sky.js';
import { NEAR, WIDE } from './look.js';
// Snow in the air: the port of powder/ and airborne of wobble-fx (MIT, see LICENSE). A box of air travels with him; its floor leans as the mountain does, so all of it lies where snow can fly.
// Speeds in the box are kept against that leaning floor (up = away from it, straight upwards), which makes the ground a flat floor for the air.
// The air: Jos Stam, "Stable Fluids" (1999); swirls put back after Fedkiw, Stam, Jensen (2001); edges kept after Selle and others (2008); light from grain to grain after Wrenninge, Kulla, Lundqvist (2013).
export const MOST = 48; // pushes at once
export const HEAD = 19; // rows of four numbers before the pushes
export const DRAG = 0.35;
const TUNE = { weight: 0.9, fall: 0.16, curl: 16, drag: DRAG, thin: 0.38 }, THICK = '9.0';
const AIR = `
struct Push { a: vec4<f32>, b: vec4<f32>, way: vec4<f32> } // from a to b; a.w: how wide, b.w: how fast air leaves its middle, way: the speed all of it shares, way.w: how much dust
struct Air { n: vec3<f32>, cell: f32, corner: vec3<f32>, dt: f32, lean: vec2<f32>, mid: vec2<f32>, corner0: vec3<f32>, cell0: f32, lean0: vec2<f32>, mid0: vec2<f32>, sun: vec3<f32>, count: f32, breeze: vec3<f32>, gust: f32, keep: vec4<f32>, rings: vec4<f32>,
  sunC: vec4<f32>, skyC: vec4<f32>, eye: vec4<f32>, right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, view: vec4<f32>, deep: vec4<f32>, live: vec4<f32>, him: vec4<f32>, push: array<Push, ${MOST}>, still: vec4<f32>, slid1: vec4<f32>, slid2: vec4<f32> }
@group(0) @binding(0) var<uniform> A: Air;
fn toGrid(p: vec3<f32>) -> vec3<f32> { return vec3<f32>(p.x - A.corner.x, p.y - A.corner.y - dot(A.lean, p.xz - A.mid), p.z - A.corner.z) / A.cell; }
fn oldGrid(p: vec3<f32>) -> vec3<f32> { return vec3<f32>(p.x - A.corner0.x, p.y - A.corner0.y - dot(A.lean0, p.xz - A.mid0), p.z - A.corner0.z) / A.cell0; }
fn wayGrid(v: vec3<f32>) -> vec3<f32> { return vec3<f32>(v.x, v.y - dot(A.lean, v.xz), v.z) / A.cell; }
fn toWorld(g: vec3<f32>) -> vec3<f32> { let q = A.corner.xz + g.xz * A.cell; return vec3<f32>(q.x, A.corner.y + g.y * A.cell + dot(A.lean, q - A.mid), q.y); }
fn within(g: vec3<f32>) -> bool { return all(g > vec3<f32>(0.0)) && all(g < A.n); }
fn inward(g: vec3<f32>) -> f32 { let d = min(g, A.n - g) * A.cell; return smoothstep(0.0, 0.4, min(d.x, d.z)) * smoothstep(0.0, 0.4, (A.n.y - g.y) * A.cell); }`;
const MAPS = (a, s) => `
@group(0) @binding(${a}) var nearH: texture_2d<f32>; @group(0) @binding(${a + 1}) var wideH: texture_2d<f32>; @group(0) @binding(${s}) var round1: sampler;
fn byNear(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(${NEAR.sure[0]}, ${NEAR.sure[1].toFixed(1)}, max(abs(p.x - A.rings.x), abs(p.y - A.rings.y))); }
fn snowHeight(p: vec2<f32>, gap: f32) -> f32 {
  let k = byNear(p); var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideH, round1, p / ${WIDE.size}.0, max(0.0, log2(gap * ${(WIDE.n / WIDE.size).toFixed(1)}))).r; }
  if (k > 0.0) { h = mix(h, textureSampleLevel(nearH, round1, p / ${NEAR.size}.0, max(0.0, log2(gap * ${(NEAR.n / NEAR.size).toFixed(1)}))).r, k); } return h; }`;
const SHADE = (a) => `
@group(0) @binding(${a}) var nearL: texture_2d<f32>; @group(0) @binding(${a + 1}) var wideL: texture_2d<f32>;
fn pastSnow(p: vec3<f32>) -> f32 { // how much sun reaches a point in the air: none below the height the snow shades
  let k = byNear(p.xz); var h = 0.0; if (k < 1.0) { h = textureSampleLevel(wideL, round1, p.xz / ${WIDE.size}.0, 0.0).b; } if (k > 0.0) { h = mix(h, textureSampleLevel(nearL, round1, p.xz / ${NEAR.size}.0, 0.0).b, k); }
  return smoothstep(-0.018, 0.018, p.y - snowHeight(p.xz, 0.02) + 0.010 - h); }`;
// Dust is in a few of a hundred blocks of 4 x 4 x 4 cells, so only the blocks on the list `awake` makes are worked out: those near dust or a push. Everywhere else every picture holds 0 in all four numbers,
// and whoever reads the wind or the noise's way there gets the air that nothing stirs (`still`, `slid1`, `slid2`: numbers of this moment, so nothing old can lie there). Two pictures long a block that fell asleep is on the list only to be wiped, as each map has two copies.
export const BLOCKS = [24, 9, 24], ALL = 24 * 9 * 24;
const LIST = '@group(0) @binding(14) var<storage, read> list: array<u32>;';
const BLOCK = (more = '') => `@compute @workgroup_size(4, 4, 4) fn main(@builtin(workgroup_id) group: vec3<u32>, @builtin(local_invocation_id) here1: vec3<u32>${more}) {
  if (group.x >= min(list[0], ${ALL}u)) { return; } let asked = list[group.x + 1u]; let block = vec3<u32>(asked & 31u, (asked >> 5u) & 31u, (asked >> 10u) & 31u); let c = vec3<i32>(block * 4u + here1); let g = vec3<f32>(c) + 0.5; let wakes = asked >= 32768u; _ = A.cell;`; // the last only so that every program asks for the same numbers
const REST = (...outs) => ` if (!wakes) { ${(outs.length ? outs : ['out1']).map(o => `textureStore(${o}, c, vec4<f32>(0.0));`).join(' ')} return; }`;
const CELL = `${LIST}\n${BLOCK()}${REST()}`;
const AIRY = `fn airy(v: vec4<f32>) -> vec3<f32> { return v.xyz + (1.0 - v.w) * A.still.xyz; } // w: 1 where the wind is worked out, 0 where nothing stirs it
fn windAt(c: vec3<i32>) -> vec3<f32> { return airy(textureLoad(wind, clamp(c, vec3<i32>(0), vec3<i32>(A.n) - 1), 0)); }`;
// Of all that pushes most reaches only a few cells: each block of 4 x 4 x 4 cells first finds out together what can touch it. far: how many widths a push reaches.
const TOUCHES = (far, more) => `fn touches(q: Push, m: vec3<f32>) -> bool { let e = 1.0 + abs(A.lean.x) + abs(A.lean.y); let ab = q.b.xyz - q.a.xyz; let away = m - q.a.xyz - ab * clamp(dot(m - q.a.xyz, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0); return length(away) <= q.a.w * ${far} + (${more} + 1.55 * sqrt(2.0 + e * e)) * A.cell; }`;
const FEW = far => `
var<workgroup> some1: array<atomic<u32>, 2>; ${LIST}
${TOUCHES(far, '0.0')}
${BLOCK(', @builtin(local_invocation_index) nr: u32')}
  if (wakes && nr < u32(min(i32(A.count), ${MOST}))) { if (touches(A.push[nr], toWorld(vec3<f32>(block) * 4.0 + 2.0))) { atomicOr(&some1[nr >> 5u], 1u << (nr & 31u)); } }
  workgroupBarrier();${REST()}`, EACH = 'for (var word = 0u; word < 2u; word++) { var left1 = atomicLoad(&some1[word]); for (var k1 = 0; k1 < 32 && left1 != 0u; k1++) { let i = word * 32u + firstTrailingBit(left1); left1 &= left1 - 1u;';
const T3 = (i, name) => `@group(0) @binding(${i}) var ${name}: texture_3d<f32>;`, OUT = (i, format, name = 'out1') => `@group(0) @binding(${i}) var ${name}: texture_storage_3d<${format}, write>;`, SMOOTH = i => `@group(0) @binding(${i}) var smooth1: sampler;`;
const AT = name => `fn ${name}At(c: vec3<i32>) -> vec4<f32> { return textureLoad(${name}, clamp(c, vec3<i32>(0), vec3<i32>(A.n) - 1), 0); }`;
const X = 'vec3<i32>(1, 0, 0)', Y = 'vec3<i32>(0, 1, 0)', Z = 'vec3<i32>(0, 0, 1)';
const NEAREST = `let ab = q.b.xyz - q.a.xyz; let away = p - q.a.xyz - ab * clamp(dot(p - q.a.xyz, ab) / max(dot(ab, ab), 1e-9), 0.0, 1.0); let r = length(away) / q.a.w;`;

/** Which blocks are worked out in this picture: within 8 cells of dust, or as far as the fastest air (25 m/s, see `press`) takes it at once, and where something pushes. dusty: one bit for each block of the box as it lay a picture ago. */
export const awake = `${AIR}@group(0) @binding(1) var<storage, read> dusty: array<u32>; @group(0) @binding(2) var<storage, read_write> ages: array<u32>; @group(0) @binding(3) var<storage, read_write> list: array<atomic<u32>>;
${TOUCHES('2.0', '4.0')}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (any(id >= vec3<u32>(${BLOCKS.join('u, ')}u))) { return; }
  let mid = vec3<f32>(id) * 4.0 + 2.0; let p = toWorld(mid); let o = oldGrid(p); let wide = (2.0 + max(8.0, 25.0 * A.dt / A.cell + 1.0)) * A.cell; let tips = dot(abs(A.lean - A.lean0), vec2<f32>(wide)); let e = vec3<f32>(wide, wide + tips, wide) / A.cell0 - 0.01;
  let low = vec3<i32>(floor(clamp((o - e) / 4.0, vec3<f32>(-1.0), vec3<f32>(99.0)))); let high = vec3<i32>(floor(clamp((o + e) / 4.0, vec3<f32>(-1.0), vec3<f32>(99.0)))); var some = false;
  let first = u32(clamp(low.x, 0, 24)); let past = u32(clamp(high.x + 1, 0, 24)); let row = ((1u << past) - 1u) & ~((1u << first) - 1u);
  for (var z = max(low.z, 0); z <= min(high.z, 23); z++) { for (var y = max(low.y, 0); y <= min(high.y, 8); y++) { some = some || (dusty[z * 9 + y] & row) != 0u; } }
  for (var i = 0; i < min(i32(A.count), ${MOST}); i++) { some = some || touches(A.push[i], p); }
  let k = (id.z * 9u + id.y) * 24u + id.x; let age = select(max(ages[k], 1u) - 1u, 3u, some); ages[k] = age;
  if (age > 0u) { let at = atomicAdd(&list[0], 1u); if (at < ${ALL}u) { atomicStore(&list[at + 1u], id.x | (id.y << 5u) | (id.z << 10u) | select(0u, 32768u, some)); } } }`;
/** How many groups that makes, never more than the box has; and a clean sheet for `feed` to say where dust is. */
export const asked = `@group(0) @binding(0) var<storage, read> list: array<u32>; @group(0) @binding(1) var<storage, read_write> groups: array<u32>; @group(0) @binding(2) var<storage, read_write> dusty: array<u32>;
@compute @workgroup_size(${9 * 24}) fn main(@builtin(local_invocation_index) i: u32) { dusty[i] = 0u; if (i == 0u) { groups[0] = min(list[0], ${ALL}u); groups[1] = 1u; groups[2] = 1u; } }`;
/** What air cannot enter: the snow. */
export const solids = `${AIR}${MAPS(1, 3)}${OUT(4, 'rgba8unorm')}
${CELL} let p = toWorld(g); textureStore(out1, c, vec4<f32>(step(p.y, snowHeight(p.xz, 0.06)), 0.0, 0.0, 0.0)); }`;
/** The wind carries itself: look upwind for what arrives here. */
export const carryWind = `${AIR}${T3(1, 'wind')}${SMOOTH(2)}${OUT(3, 'rgba16float')}${AIRY}
${CELL} let q = oldGrid(toWorld(g)); let came = q - A.dt * airy(textureSampleLevel(wind, smooth1, q / A.n, 0.0)) / A.cell0; var v = A.breeze; if (within(came)) { v = airy(textureSampleLevel(wind, smooth1, came / A.n, 0.0)); v.y += dot(A.lean0 - A.lean, v.xz); } textureStore(out1, c, vec4<f32>(v, 1.0)); }`;
/** Axis and speed of the spin in each cell. */
export const swirl = `${AIR}${T3(1, 'wind')}${OUT(2, 'rgba16float')}${AIRY}
${CELL} let dx = windAt(c + ${X}) - windAt(c - ${X}); let dy = windAt(c + ${Y}) - windAt(c - ${Y}); let dz = windAt(c + ${Z}) - windAt(c - ${Z});
  let spin = vec3<f32>(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x) * 0.5 / A.cell; textureStore(out1, c, vec4<f32>(spin, length(spin))); }`;
/** Weight of the dust, swirls that the cells blur away, the breeze, and everything that pushes. */
export const press = `${AIR}${T3(1, 'wind')}${T3(2, 'dust')}${T3(3, 'spin')}${T3(4, 'solid')}${SMOOTH(5)}${OUT(6, 'rgba16float')}${AT('spin')}${FEW('1.6')} let p = toWorld(g); var v = textureLoad(wind, c, 0).xyz; let q0 = oldGrid(p); if (within(q0)) { v.y -= A.dt * ${TUNE.weight} * min(2.0, textureSampleLevel(dust, smooth1, q0 / A.n, 0.0).r); }
  let toward = vec3<f32>(spinAt(c + ${X}).a - spinAt(c - ${X}).a, spinAt(c + ${Y}).a - spinAt(c - ${Y}).a, spinAt(c + ${Z}).a - spinAt(c - ${Z}).a);
  v += A.dt * ${TUNE.curl}.0 * A.cell * cross(toward / (length(toward) + 1e-3), textureLoad(spin, c, 0).xyz);
  let b = (A.breeze.xz - v.xz) * (1.0 - exp(-A.dt * (0.4 + 0.25 * A.gust))); v.x += b.x; v.z += b.y;
  ${EACH} let q = A.push[i]; ${NEAREST} if (r < 1.6) { var to = q.way.xyz + away / (length(away) + 0.01) * q.b.w; to.y -= dot(A.lean, to.xz); v = mix(v, to, exp(-r * r * 2.2) * 0.92); } } }
  v *= exp(-A.dt * ${TUNE.drag}) * pow(mix(0.9, 1.0, inward(g)), A.dt * 60.0); v *= 1.0 - textureLoad(solid, c, 0).r; textureStore(out1, c, vec4<f32>(clamp(v, vec3<f32>(-25.0), vec3<f32>(25.0)), 1.0)); }`;
/** How much more air flows out of each cell than into it; and, for `relax`, which of its six neighbours are snow (1) or outside (2), so that it need not look eight times. */
export const pile = `${AIR}${T3(1, 'wind')}${T3(2, 'solid')}${OUT(3, 'rg32float')}${AIRY}${AT('solid')}
fn kind(c: vec3<i32>, by: u32) -> u32 { if (c.y < 0 || solidAt(c).r > 0.5) { return 1u << by; } if (any(c < vec3<i32>(0)) || any(c >= vec3<i32>(A.n))) { return 2u << by; } return 0u; }
fn speedAt(c: vec3<i32>) -> vec3<f32> { if (c.y < 0) { return vec3<f32>(0.0); } return windAt(c) * (1.0 - solidAt(c).r); }
${CELL} textureStore(out1, c, vec4<f32>(0.5 * (speedAt(c + ${X}).x - speedAt(c - ${X}).x + speedAt(c + ${Y}).y - speedAt(c - ${Y}).y + speedAt(c + ${Z}).z - speedAt(c - ${Z}).z), f32(kind(c + ${X}, 0u) | kind(c - ${X}, 2u) | kind(c + ${Y}, 4u) | kind(c - ${Y}, 6u) | kind(c + ${Z}, 8u) | kind(c - ${Z}, 10u)), 0.0, 0.0)); }`;
const PRESSURE = `${AT('solid')}
fn pressureAt(c: vec3<i32>, here: f32) -> f32 { if (c.y < 0 || solidAt(c).r > 0.5) { return here; } if (any(c < vec3<i32>(0)) || any(c >= vec3<i32>(A.n))) { return 0.0; } return textureLoad(pressure, c, 0).r; }`;
export const relax = `${AIR}${T3(1, 'pressure')}${T3(2, 'piled')}${OUT(3, 'r32float')}
fn next(c: vec3<i32>, kinds: u32, by: u32, here: f32) -> f32 { let k = (kinds >> by) & 3u; if (k == 0u) { return textureLoad(pressure, c, 0).r; } return select(0.0, here, k == 1u); }
${CELL} let h = textureLoad(pressure, c, 0).r; let d = textureLoad(piled, c, 0).rg; let k = u32(d.g); textureStore(out1, c, vec4<f32>((next(c + ${X}, k, 0u, h) + next(c - ${X}, k, 2u, h) + next(c + ${Y}, k, 4u, h) + next(c - ${Y}, k, 6u, h) + next(c + ${Z}, k, 8u, h) + next(c - ${Z}, k, 10u, h) - d.r) / 6.0, 0.0, 0.0, 0.0)); }`;
export const settle = `${AIR}${T3(1, 'pressure')}${T3(2, 'solid')}${T3(3, 'wind')}${OUT(4, 'rgba16float')}${PRESSURE}
${CELL} let h = textureLoad(pressure, c, 0).r; let slope = 0.5 * vec3<f32>(pressureAt(c + ${X}, h) - pressureAt(c - ${X}, h), pressureAt(c + ${Y}, h) - pressureAt(c - ${Y}, h), pressureAt(c + ${Z}, h) - pressureAt(c - ${Z}, h));
  textureStore(out1, c, vec4<f32>((textureLoad(wind, c, 0).xyz - slope) * (1.0 - solidAt(c).r), 1.0)); }`;
// The wind carries the dust. One trip blurs it, so go there, come back, and take off half of what the round trip got wrong.
const SINKS = `- vec3<f32>(0.0, ${TUNE.fall}, 0.0)`;
export const forward = `${AIR}${T3(1, 'dust')}${T3(2, 'wind')}${SMOOTH(3)}${OUT(4, 'r32float')}
${CELL} let came = oldGrid(toWorld(g - A.dt * (textureLoad(wind, c, 0).xyz ${SINKS}) / A.cell)); textureStore(out1, c, vec4<f32>(select(0.0, textureSampleLevel(dust, smooth1, came / A.n, 0.0).r, within(came)), 0.0, 0.0, 0.0)); }`;
export const backward = `${AIR}${T3(1, 'ahead')}${T3(2, 'wind')}${SMOOTH(3)}${OUT(4, 'r32float')}
${CELL} let came = g + A.dt * (textureLoad(wind, c, 0).xyz ${SINKS}) / A.cell; textureStore(out1, c, vec4<f32>(textureSampleLevel(ahead, smooth1, came / A.n, 0.0).r, 0.0, 0.0, 0.0)); }`;
/** The rest of that, what is new, and what thins out. */
export const feed = `${AIR}${T3(1, 'dust')}${T3(2, 'ahead')}${T3(3, 'back1')}${T3(4, 'wind')}${T3(5, 'solid')}${SMOOTH(6)}${OUT(7, 'r32float')}@group(0) @binding(8) var<storage, read_write> dusty: array<atomic<u32>>;${FEW('2.0')} let p = toWorld(g); let was = oldGrid(p); let came = oldGrid(toWorld(g - A.dt * (textureLoad(wind, c, 0).xyz ${SINKS}) / A.cell)); var here = textureLoad(ahead, c, 0).r;
  if (within(was)) { here += 0.5 * (textureSampleLevel(dust, smooth1, was / A.n, 0.0).r - textureLoad(back1, c, 0).r); }
  var low = 1e3; var high = -1e3; let corner = vec3<i32>(floor(came - 0.5)); // never past the values it came came
  for (var i = 0; i < 8; i++) { let q = corner + vec3<i32>(i & 1, (i >> 1u) & 1, (i >> 2u) & 1); var v = 0.0; if (all(q >= vec3<i32>(0)) && all(q < vec3<i32>(A.n))) { v = textureLoad(dust, q, 0).r; } low = min(low, v); high = max(high, v); }
  here = clamp(here, low, high);
  ${EACH} let q = A.push[i]; if (q.way.w > 0.0) { ${NEAREST} if (r < 2.0) { here += q.way.w * exp(-r * r * 2.6); } } } }
  here = max(0.0, here * exp(-A.dt * ${TUNE.thin} * (1.0 + 0.35 * A.gust)) - A.dt * 0.012); here = min(4.0, here) * (1.0 - textureLoad(solid, c, 0).r) * pow(mix(0.92, 1.0, inward(g)), A.dt * 60.0); if (here > 0.0) { atomicOr(&dusty[block.z * 9u + block.y], 1u << block.x); } textureStore(out1, c, vec4<f32>(here, 0.0, 0.0, 0.0)); }`;
/** How far each cell's noise has travelled since its turn began: it rides along, or it would slide over the cloud like a projected picture. Two copies take turns starting over. */
export const stretch = `${AIR}${T3(1, 'one')}${T3(2, 'two')}${T3(3, 'wind')}${SMOOTH(4)}${OUT(5, 'rgba16float')}${OUT(6, 'rgba16float', 'out2')}
fn far1(v: vec4<f32>, still: vec3<f32>) -> vec3<f32> { return v.xyz + (1.0 - v.w) * still; }
${LIST}
${BLOCK()}${REST('out1', 'out2')} let v = textureLoad(wind, c, 0).xyz; let came = oldGrid(toWorld(g - A.dt * v / A.cell)) / A.n; let went = A.dt * vec3<f32>(v.x, v.y + dot(A.lean, v.xz), v.z);
  textureStore(out1, c, vec4<f32>((far1(textureSampleLevel(one, smooth1, came, 0.0), A.slid1.xyz) - went) * A.keep.x, 1.0)); textureStore(out2, c, vec4<f32>((far1(textureSampleLevel(two, smooth1, came, 0.0), A.slid2.xyz) - went) * A.keep.y, 1.0)); }`;
/** Once for every eight cells: how much sun and sky gets through the cloud, and how much sun gets past the snow. */
export const lighting = `${AIR}${MAPS(1, 3)}${SHADE(4)}${T3(6, 'dust')}${SMOOTH(7)}${OUT(8, 'rgba16float')}
fn dustAlong(g: vec3<f32>, way: vec3<f32>, far: f32) -> f32 { var sum = 0.0; var stride = A.cell * 1.4; var t = stride * 0.55; let w = wayGrid(way);
  for (var i = 0; i < 18; i++) { let c = g + w * t; if (t > far || !within(c)) { break; } sum += textureSampleLevel(dust, smooth1, c / A.n, 0.0).r * stride; t += stride; stride *= 1.12; } return sum; }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let g = (vec3<f32>(id) + 0.5) * 2.0; if (any(g > A.n)) { return; }
  textureStore(out1, vec3<i32>(id), vec4<f32>(0.0, exp(-dustAlong(g, A.sun, 5.0) * ${THICK} * 1.8), exp(-dustAlong(g, vec3<f32>(0.0, 1.0, 0.0), 2.5) * ${THICK} * 0.16), pastSnow(toWorld(g)))); }`;
/** How much sun gets past the cloud to the snow under it. */
export const cast = `${AIR}${MAPS(1, 3)}${T3(4, 'lit')}${SMOOTH(5)}@group(0) @binding(6) var out1: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let q = vec2<f32>(id.xy) + 0.5; if (any(q > A.n.xz)) { return; } let p = A.corner.xz + q * A.cell; let g = toGrid(vec3<f32>(p.x, snowHeight(p, 0.12), p.y)) + vec3<f32>(0.0, 0.8, 0.0);
  let room = min(q, A.n.xz - q); let k = clamp(min(room.x, room.y) * 0.12, 0.0, 1.0) * step(0.0, g.y) * step(g.y, A.n.y); textureStore(out1, vec2<i32>(id.xy), vec4<f32>(mix(1.0, textureSampleLevel(lit, smooth1, g / A.n, 0.0).g, k), 0.0, 0.0, 1.0)); }`;
/** Noise that fills space and repeats: a pile of soft balls in red, a finer pile in green (Steven Worley's noise; the numbers after PCG3D by Jarzynski and Olano). */
export const billows = `
@group(0) @binding(0) var out1: texture_storage_3d<rgba8unorm, write>;
fn random3(cell: vec3<f32>, period: f32) -> vec3<f32> { let w = cell - floor(cell / period) * period; var v = vec3<u32>(w) + vec3<u32>(u32(period) * 131u, 17u, 59u); v = v * 1664525u + 1013904223u; v += v.yzx * v.zxy; v ^= v >> vec3<u32>(16u); v += v.yzx * v.zxy; return vec3<f32>(v >> vec3<u32>(8u)) / 16777216.0; }
fn balls(q: vec3<f32>, period: f32) -> f32 { let p = q * period; let cell = floor(p); let f = p - cell; var nearest = 9.0;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) { let s = vec3<f32>(f32(x), f32(y), f32(z)); let d = s + random3(cell + s, period) - f; nearest = min(nearest, dot(d, d)); } } } return 1.0 - min(1.0, sqrt(nearest)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let p = (vec3<f32>(id) + 0.5) / vec3<f32>(textureDimensions(out1)); let a = balls(p, 8.0); let b = balls(p, 16.0);
  textureStore(out1, vec3<i32>(id), vec4<f32>(balls(p, 4.0) * 0.55 + a * 0.28 + b * 0.17, a * 0.5 + b * 0.3 + balls(p, 32.0) * 0.2, 0.0, 1.0)); }`;
const SEEN = `
fn farOf(d: f32) -> f32 { return select(1e5, A.deep.y / (d + A.deep.x), d > 1e-7); }`; // the game counts depth from 1 near the eye to 0 far away
/** For every point of a smaller picture: walk along the line of sight and add up the snow. */
export const march = `${AIR}${DITHER}${SEEN}${T3(1, 'dust')}${T3(2, 'lit')}${T3(3, 'one')}${T3(4, 'two')}${T3(5, 'balls3')}
@group(0) @binding(6) var smooth1: sampler; @group(0) @binding(7) var round1: sampler; @group(0) @binding(8) var depth: texture_depth_2d; @group(0) @binding(9) var out1: texture_storage_2d<rgba16float, write>; @group(0) @binding(10) var out2: texture_storage_2d<r32float, write>;
fn bumps(p: vec3<f32>) -> f32 { return textureSampleLevel(balls3, round1, p * 0.8515625, 0.0).r * 0.42 + textureSampleLevel(balls3, round1, p * 2.1015625, 0.0).g * 0.33 + textureSampleLevel(balls3, round1, p * 5.8984375, 0.0).g * 0.25; }
fn scatters(c: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let size = textureDimensions(out1); if (any(id.xy >= size)) { return; } let at = vec2<i32>(id.xy); let uv = (vec2<f32>(id.xy) + 0.5) / vec2<f32>(size); let z = farOf(textureLoad(depth, vec2<i32>(uv * vec2<f32>(textureDimensions(depth))), 0)); textureStore(out2, at, vec4<f32>(z, 0.0, 0.0, 0.0));
  var ray = A.right.xyz * ((uv.x * 2.0 - 1.0) * A.right.w) + A.up.xyz * ((1.0 - uv.y * 2.0) * A.up.w) - A.back.xyz; let long = length(ray); ray /= long; let reach = z * long;
  let g0 = toGrid(A.eye.xyz); let w = wayGrid(ray); let safe = select(w, vec3<f32>(1e-6), abs(w) < vec3<f32>(1e-6)); let one1 = -g0 / safe; let other = (A.n - g0) / safe; let near = min(one1, other); let past = max(one1, other);
  var t = max(0.02, max(near.x, max(near.y, near.z))); let end = min(reach, min(past.x, min(past.y, past.z))); if (t >= end) { textureStore(out1, at, vec4<f32>(0.0, 0.0, 0.0, 1.0)); return; }
  let full = max(A.cell * 0.7, (end - t) / A.deep.z); let c = dot(ray, A.sun); let toHim = A.him.xyz - A.eye.xyz; let apart = length(toHim); let beside = length(cross(ray, toHim / max(apart, 0.001))) / 0.8; let part = 1.0 - abs(A.keep.zw * 2.0 - 1.0); let sunshine = mix(A.sunC.rgb, vec3<f32>(dot(A.sunC.rgb, vec3<f32>(0.33))), 0.30);
  var bounces = array<vec2<f32>, 4>(); { var b = 1.0; var s = 0.25; for (var k = 0; k < 4; k++) { bounces[k] = vec2<f32>(b, s * min(5.5, mix(scatters(c, 0.74 * b), scatters(c, -0.2 * b), 0.24))); b *= 0.42; s *= 0.62; } } // light that goes from grain to grain: each bounce is dimmer, but gets deeper and spreads wider
  { let more = mix(2.1, 1.0, smoothstep(-0.2, 0.75, c)); for (var k = 1; k < 4; k++) { bounces[k].y *= more; } } // seen from the side or with the sun behind him, a cloud of snow is nearly as bright as the slope it came from: with his four bounces alone it was a lilac smoke before sunny snow (0.18 further down: what the sunny slope under it throws back)
  var light = vec3<f32>(0.0); var clear = 1.0; t += full * select(1.0, 0.35, t < 0.6) * 0.25 * (f32(((id.x & 1u) * 2u) ^ ((id.y & 1u) * 3u)) + wbDither(vec2<f32>(id.xy >> vec2<u32>(1u)) + A.live.w)); // any two by two points start a quarter of a step apart, so their mean (see lay) is always the same: started by the pattern alone, a cloud before a dark glove had a weave
  for (var i = 0; i < 110; i++) { if (t >= end || clear <= 0.015) { break; }
    let p = A.eye.xyz + ray * t; let q = g0 + w * t; let u = q / A.n; let room = min(q, A.n - q) * A.cell; let here = textureSampleLevel(dust, smooth1, u, 0.0).r * smoothstep(0.0, 0.55, min(room.x, room.z)) * smoothstep(0.0, 0.4, (A.n.y - q.y) * A.cell)
      * (1.0 - A.him.w * exp(-beside * beside * t * t) * (1.0 - smoothstep(apart - 0.8, apart, t))) * smoothstep(0.1, 0.7, t); // between the eye and him it is thinner, or he vanishes in his own cloud; right before the lens there is none: a few steps through it left a weave in the picture
    let close = full * mix(0.35, 1.0, smoothstep(0.4, 1.8, t)); var stride = close * mix(1.0, 2.0, step(1.2, t)); // near the lens every step shows
    if (here > 0.004) { stride = close;
      let a = p + 0.43 + textureSampleLevel(one, smooth1, u, 0.0).xyz; let b = p + textureSampleLevel(two, smooth1, u, 0.0).xyz; let shape = 0.40 + (dot(part, vec2<f32>(bumps(a), bumps(b))) - 0.40) / length(part);
      let left = clamp(0.5 + (shape - 0.40) * 5.2, 0.03, 1.0); let dense = clamp((here - (1.0 - left) * 0.80 * (1.0 + 0.9 * min(here, 2.2))) / left, 0.0, 4.0) * smoothstep(0.0, 0.10, here); // thin edges tear, and the thick middle has folds one sees into: left whole it was a fog without any form
      if (dense > 0.002) {
        let cell = textureSampleLevel(lit, smooth1, u, 0.0); let folds = max(0.0, bumps(select(b, a, part.x > part.y) + A.sun * 0.07) - 0.30) * min(1.0, here) * 2.4; let through = log(max(1e-4, cell.g)) - folds * ${THICK} * 0.42;
        var sum = 0.0; for (var k = 0; k < 4; k++) { sum += bounces[k].y * exp(through * bounces[k].x); }
        let kept = exp(-dense * ${THICK} * stride); light += clear * (1.0 - kept) * (sunshine * vec3<f32>(1.16, 1.25, 1.40) * (sum * 1.22 + 0.09) * cell.a + A.skyC.rgb * vec3<f32>(1.26, 1.18, 1.08) * mix(0.70, 1.75, cell.b) * (1.0 - 0.55 * min(1.0, folds)) * A.live.z); clear *= kept;
      } }
    t += stride; }
  textureStore(out1, at, vec4<f32>(light, clear)); }`;
/** The smaller picture over the whole one: sixteen points averaged, those at another distance count little. */
export const lay = `${AIR}${SEEN}
@group(0) @binding(1) var cloud: texture_2d<f32>; @group(0) @binding(2) var surface: texture_2d<f32>; @group(0) @binding(3) var depth: texture_depth_2d; @group(0) @binding(4) var smooth1: sampler;
@vertex fn vert(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn frag(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let size = vec2<f32>(textureDimensions(cloud)); let uv = pos.xy / A.view.zw; let q = uv * size - 0.5; let f = fract(q); let cell = floor(q); let a0 = cell / size; let a1 = (cell + vec2<f32>(2.0, 0.0)) / size; let a2 = (cell + vec2<f32>(0.0, 2.0)) / size; let a3 = (cell + 2.0) / size; // corners where four points meet: each read gives all four
  let k0 = textureGather(3, cloud, smooth1, a0); let k1 = textureGather(3, cloud, smooth1, a1); let k2 = textureGather(3, cloud, smooth1, a2); let k3 = textureGather(3, cloud, smooth1, a3); let one = vec4<f32>(1.0);
  if (dot(k0 + k1 + k2 + k3, one) > 15.998) { discard; }
  let far = farOf(textureLoad(depth, vec2<i32>(uv * vec2<f32>(textureDimensions(depth))), 0)); let wx0 = vec2<f32>(0.5 - 0.5 * f.x, 1.0 - 0.5 * f.x); let wx1 = vec2<f32>(0.5 + 0.5 * f.x, 0.5 * f.x); let wy0 = vec2<f32>(0.5 - 0.5 * f.y, 1.0 - 0.5 * f.y); let wy1 = vec2<f32>(0.5 + 0.5 * f.y, 0.5 * f.y);
  let s0 = share(wx0, wy0, textureGather(0, surface, smooth1, a0), far); let s1 = share(wx1, wy0, textureGather(0, surface, smooth1, a1), far); let s2 = share(wx0, wy1, textureGather(0, surface, smooth1, a2), far); let s3 = share(wx1, wy1, textureGather(0, surface, smooth1, a3), far); let all1 = dot(s0 + s1 + s2 + s3, one);
  let r = dot(textureGather(0, cloud, smooth1, a0), s0) + dot(textureGather(0, cloud, smooth1, a1), s1) + dot(textureGather(0, cloud, smooth1, a2), s2) + dot(textureGather(0, cloud, smooth1, a3), s3);
  let g = dot(textureGather(1, cloud, smooth1, a0), s0) + dot(textureGather(1, cloud, smooth1, a1), s1) + dot(textureGather(1, cloud, smooth1, a2), s2) + dot(textureGather(1, cloud, smooth1, a3), s3);
  let b = dot(textureGather(2, cloud, smooth1, a0), s0) + dot(textureGather(2, cloud, smooth1, a1), s1) + dot(textureGather(2, cloud, smooth1, a2), s2) + dot(textureGather(2, cloud, smooth1, a3), s3);
  return vec4<f32>(vec3<f32>(r, g, b) / all1, 1.0 - (dot(k0, s0) + dot(k1, s1) + dot(k2, s2) + dot(k3, s3)) / all1); }
fn share(x: vec2<f32>, y: vec2<f32>, z: vec4<f32>, far: f32) -> vec4<f32> { return vec4<f32>(x.x * y.y, x.y * y.y, x.y * y.x, x.x * y.x) / (0.02 + abs(log(z / far))) + 1e-5; }`; // the four in the order of a gather

// ---- pieces: each remembers only where, when and how fast it started; its path follows from that
const EYES = `
fn project(p: vec3<f32>) -> vec3<f32> { let r = p - A.eye.xyz; let z = -dot(r, A.back.xyz); return vec3<f32>(dot(r, A.right.xyz) / A.right.w, dot(r, A.up.xyz) / A.up.w, z); } // times the distance
fn swirl1(p: vec3<f32>, t: f32) -> vec3<f32> { return vec3<f32>(wbWave(p.zy * 0.9 + vec2<f32>(t * 0.23, 7.0)), 0.6 * wbWave(p.xz * 0.8 + vec2<f32>(t * 0.19, 31.0)), wbWave(p.xy * 0.9 + vec2<f32>(t * 0.21, 57.0))); }`;
const PIECES = '@group(0) @binding(6) var<storage, read> start: array<vec4<f32>>; @group(0) @binding(7) var<storage, read> thrown: array<vec4<f32>>;';
/** Bright grains: air slows them almost at once, then they sink and go with the wind. */
export const flyGrains = `${AIR}${NOISE}${SEEN}${MAPS(1, 3)}${SHADE(4)}${PIECES}${EYES}
struct Grain { ab: vec4<f32>, how: vec4<f32>, color: vec4<f32> }
@group(0) @binding(8) var<storage, read_write> out1: array<Grain>; @group(0) @binding(9) var depth: texture_depth_2d;
fn flown(s: vec3<f32>, v: vec3<f32>, age: f32, heavy: f32, fall: f32, sail: f32) -> vec3<f32> { let slowed = heavy * (1.0 - exp(-age / heavy)); var p = s + v * slowed; p.y -= fall * (age - slowed); return p + A.breeze * 1.25 * sail * (age - slowed); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let most = arrayLength(&start); if (f32(id.x) >= A.live.y) { return; } let k = (u32(A.live.x) + id.x) % most; let s = start[k]; let v = thrown[k]; out1[id.x].color = vec4<f32>(0.0); out1[id.x].how = vec4<f32>(0.0);
  let age = A.sunC.w - s.w; let luck = v.w; let life = 1.1 + 3.4 * luck * luck; if (age <= 0.0 || age > life) { return; }
  let heavy = 0.20 + 0.42 * pow(fract(luck * 7.31), 2.0); let fall = 0.30 + 1.7 * heavy; let sail = 0.95 - 1.1 * heavy; let loose = smoothstep(0.05, 1.4, age);
  let stray = swirl1(s.xyz * 1.3 + v.xyz * 0.35 + luck * 2.0, age) * 0.24 * loose + swirl1(s.xyz * 5.0 + v.xyz * 1.6 + luck * 9.0, age * 2.0) * 0.05 * loose; let now = flown(s.xyz, v.xyz, age, heavy, fall, sail) + stray; let before = flown(s.xyz, v.xyz, max(0.0, age - A.skyC.w), heavy, fall, sail) + stray;
  let above = now.y - snowHeight(now.xz, 0.03); if (above < 0.0) { return; }
  let b = project(now); let a = project(before); if (b.z < 0.12 || a.z < 0.1 || abs(b.x) > b.z * 1.05 || abs(b.y) > b.z * 1.05) { return; }
  let half1 = A.view.zw * 0.5; let pb = b.xy / b.z * half1; let pa = a.xy / a.z * half1; let dims = vec2<f32>(textureDimensions(depth)); let uv = vec2<f32>(b.x / b.z, -b.y / b.z) * 0.5 + 0.5; if (farOf(textureLoad(depth, vec2<i32>(clamp(uv, vec2<f32>(0.0), vec2<f32>(0.9999)) * dims), 0)) < b.z - 0.03) { return; }
  let far = distance(A.eye.xyz, now); let real = (0.0009 + 0.0022 * pow(fract(luck * 91.7), 5.0)) * half1.y / A.up.w / far; let disc = max(real, 1.15 * A.view.w / 1350.0); let streak = length(pb - pa); let cover = min(1.0, real * real / (disc * disc)) * disc / (disc + streak);
  let flash = pow(abs(sin(A.sunC.w * (4.0 + 9.0 * luck) + luck * 60.0)), 24.0) * step(0.72, fract(luck * 13.7)) * 9.0 * A.deep.w; let behind = dot(normalize(v.xz + 1e-4), normalize(A.sun.xz)); let thin = smoothstep(0.1, 1.1, age); // one in a few catches the sun on a flat face
  let g1 = 0.66; let toward = dot(normalize(now - A.eye.xyz), A.sun); let phase = min(1.1, (1.0 - g1 * g1) / pow(1.0 + g1 * g1 - 2.0 * g1 * toward, 1.5) * 0.105 + 0.07);
  var light = A.sunC.rgb * mix(vec3<f32>(0.92, 0.95, 1.05), vec3<f32>(1.04, 0.87, 0.64), 0.38) * phase * pastSnow(now) + A.skyC.rgb * 1.05; light = mix(A.skyC.rgb * 1.15, light, mix(mix(0.34, 1.0, smoothstep(-0.7, 0.6, behind)), 1.0, thin)) * (1.0 + flash);
  let fade = smoothstep(life, life * 0.55, age) * smoothstep(0.0, 0.02, above) * smoothstep(0.12, 0.5, b.z); var color = vec4<f32>(light * vec3<f32>(0.95, 0.97, 1.0) * 1.15, 0.35) * min(1.0, cover * 3.6) * fade * (0.20 + 2.5 * pow(fract(luck * 57.31), 3.0));
  out1[id.x] = Grain(vec4<f32>(pa, pb), vec4<f32>(disc * 0.6, 1.0, 0.0, 0.0), color); }`;
export const drawGrains = `${AIR}
struct Grain { ab: vec4<f32>, how: vec4<f32>, color: vec4<f32> }
@group(0) @binding(1) var<storage, read> grains: array<Grain>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) at: vec2<f32>, @location(1) @interpolate(flat) color: vec4<f32> }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { var o: V; let g = grains[k]; o.at = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; o.color = g.color; if (g.how.y < 0.5) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; }
  let along = g.ab.zw - g.ab.xy; let long = length(along); let ahead = select(vec2<f32>(1.0, 0.0), along / max(long, 1e-4), long > 0.01); let q = mix(g.ab.xy, g.ab.zw, o.at.x * 0.5 + 0.5) + (ahead * o.at.x + vec2<f32>(-ahead.y, ahead.x) * o.at.y) * max(g.how.x, 0.75); o.pos = vec4<f32>(q / (A.view.zw * 0.5), 0.5, 1.0); return o; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> { return v.color * smoothstep(1.0, 0.35, dot(v.at, v.at)); }`;
/** Heavier clumps: find when each comes down, then leave it lying there. */
export const flyClumps = `${AIR}${MAPS(1, 3)}${SHADE(4)}${PIECES}
struct Clump { middle: vec4<f32>, turn: vec4<f32>, how: vec4<f32> }
@group(0) @binding(8) var<storage, read_write> out1: array<Clump>;
fn path(s: vec3<f32>, v: vec3<f32>, t: f32) -> vec3<f32> { return s + v * t * 0.94 + vec3<f32>(0.0, -4.3 * t * t, 0.0); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= arrayLength(&start)) { return; } let s = start[id.x]; let v = thrown[id.x]; out1[id.x].middle = vec4<f32>(0.0); let age = A.sunC.w - s.w; let luck = v.w; if (age <= 0.0 || age > 60.0 || distance(s.xz, A.eye.xz) > 45.0) { return; }
  var landed = -1.0; var t = 0.0;
  for (var i = 1; i <= 18; i++) { let next = f32(i) * 0.085; let p = path(s.xyz, v.xyz, next); if (p.y < snowHeight(p.xz, 0.01) && v.y - 8.6 * next < 0.0) { var low = t; var high = next; for (var j = 0; j < 5; j++) { let m = (low + high) * 0.5; let q = path(s.xyz, v.xyz, m); if (q.y < snowHeight(q.xz, 0.01)) { high = m; } else { low = m; } } landed = high; break; } t = next; }
  if (landed < 0.0 && age > 1.5) { return; } let fly = select(age, min(age, landed), landed > 0.0); var size = 0.0022 + 0.012 * pow(fract(luck * 17.3), 4.0); var middle = path(s.xyz, v.xyz, fly); size *= smoothstep(0.2, 2.0, distance(A.eye.xyz, middle));
  if (landed > 0.0 && age >= landed) { middle.y = snowHeight(middle.xz, 0.01) - size * 0.15; } let spin = fly * (6.0 + 16.0 * fract(luck * 3.1)) + luck * 40.0; let axis = normalize(vec3<f32>(fract(luck * 5.3), fract(luck * 9.7), fract(luck * 2.9)) - 0.49);
  out1[id.x] = Clump(vec4<f32>(middle, size), vec4<f32>(axis, spin), vec4<f32>(luck, select(1.0, smoothstep(landed + 0.1, landed, age), landed > 0.0), pastSnow(middle + vec3<f32>(0.0, 0.008, 0.0)), 1.0)); }`;
export const drawClumps = `${AIR}${SEEN}${EYES.replace(/fn swirl1[^\n]*/, '')}
struct Clump { middle: vec4<f32>, turn: vec4<f32>, how: vec4<f32> }
@group(0) @binding(1) var<storage, read> clumps: array<Clump>; @group(0) @binding(2) var<storage, read> shape: array<vec4<f32>>; @group(0) @binding(3) var depth: texture_depth_2d; @group(0) @binding(4) var crystals: texture_2d<f32>; @group(0) @binding(5) var round1: sampler; @group(0) @binding(6) var skies: texture_2d<f32>;
struct V { @builtin(position) pos: vec4<f32>, @location(0) place: vec3<f32>, @location(1) facing: vec3<f32>, @location(2) @interpolate(flat) how: vec4<f32>, @location(3) far: f32 }
fn turned(v: vec3<f32>, t: vec4<f32>) -> vec3<f32> { let c = cos(t.w); let s = sin(t.w); return v * c + cross(t.xyz, v) * s + t.xyz * dot(t.xyz, v) * (1.0 - c); }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V { var o: V; let c = clumps[k]; if (c.middle.w <= 0.0) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; }
  o.facing = turned(shape[i * 2u + 1u].xyz, c.turn); o.place = c.middle.xyz + turned(shape[i * 2u].xyz * vec3<f32>(1.0, 0.8, 0.9), c.turn) * c.middle.w; o.how = vec4<f32>(c.how.xyz, c.middle.w); let p = project(o.place); o.far = p.z; o.pos = vec4<f32>(p.xy, 0.05, max(p.z, 1e-4)); if (p.z < 0.06) { o.pos = vec4<f32>(2.0, 2.0, 2.0, 1.0); } return o; }
fn skylight(facing: vec3<f32>) -> vec3<f32> { return textureSampleLevel(skies, round1, wbSkyPlace(facing, A.sun), 0.0).rgb * A.back.w; }
${PLACES}
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  if (farOf(textureLoad(depth, vec2<i32>(v.pos.xy / A.view.zw * vec2<f32>(textureDimensions(depth))), 0)) < v.far - 0.02) { discard; }
  let a = textureSampleLevel(crystals, round1, (v.place.xz + v.place.y) * 3.1 + v.how.x, 1.0); let b = textureSampleLevel(crystals, round1, (v.place.zy - v.place.x) * 2.3 + v.how.x, 1.0); let up = normalize(normalize(v.facing) + vec3<f32>(a.x + b.x, b.y, a.y) * 0.55); let view = normalize(A.eye.xyz - v.place);
  let flying = v.how.y; let sunny = v.how.z; let thick = 0.003 + v.how.w * 0.9; let open = mix(clamp(0.5 + 0.42 * up.y, 0.25, 1.0), 1.0, flying); let gaps = mix(a.z, b.z, 0.5); let facing = dot(up, A.sun); let on1 = max(0.0, dot(-view, A.sun)); let lands = max(0.0, (facing + 0.02) / 1.02);
  let through = 0.0020 / (thick + ${SOAK}) * exp(-thick * vec3<f32>(9.0, 4.0, 0.0)) * (0.10 + 0.90 * on1 * on1 * on1) * smoothstep(0.35, -0.35, facing); let arrives = (lands + through * 0.7) * sunny * (0.90 + 0.9 * pow(on1, 4.0)); let bounce = A.sunC.rgb * A.sun.y * 0.07 * (0.5 - 0.5 * up.y);
  var color = (arrives * A.sunC.rgb + (skylight(up) + bounce) * open / (1.0 - vec3<f32>(0.69, 0.81, 0.91) * (1.0 - open))) * vec3<f32>(0.91, 0.94, 0.97) * (0.52 + 0.84 * gaps);
  color = color * 1.3 + A.sunC.rgb * mix(0.17 * sunny, 0.05 + 0.13 * sunny, flying) + A.skyC.rgb * 0.55 * flying; return vec4<f32>(color, 1.0); }`;
