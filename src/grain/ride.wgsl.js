// One snow in three states. Resting: a height map, 2.5 cm fine. Moving: grains, only where the board works. In the air: the same grains, flying, and the dust they shed.
// What leaves the height map becomes grains of exactly that much snow, and what comes to rest is added back, so nothing appears, vanishes or jumps.
// Lengths in metres, movement in metres per second. The world is a ring: every map repeats after 51.2 m and is written anew ahead of the rider.
import { maps } from '../graphics.js';
// On the smaller maps the fine snow reaches 12 m round him instead of 25; beyond it the long memory of src/tracks.js takes over sooner.
export const NX = 128, NY = 64, MAP = maps === 2 ? 2048 : 1024, TEXEL = 0.025, SPAN = MAP * TEXEL, TILE = 0.1, PATCH = 64, SIDE = MAP / PATCH;
export const common = /* wgsl */ `
struct Sim { n: vec4<u32>, g: vec4<f32>, down: vec4<f32>, stuff: vec4<f32>, more: vec4<f32>, firm: vec4<f32>, bAt: vec4<f32>, bT: vec4<f32>, bS: vec4<f32>, bN: vec4<f32>, bV: vec4<f32>, win: vec4<f32>, misc: vec4<f32>, home: vec4<f32>, sky: vec4<f32>, zen: vec4<f32> };
// zen: x how hard a landing throws, y away from the ground, z how much a sideways slide throws ahead + how much of a push bursts upwards. home.y: height of this piece of the ring. n.w: how deep snow wakes up. sky: middle of the dust and of the piece of map that changes. n: slots, frame, tiles, 0. g: cell, dt, grip, calm. down: gravity, grains per cell. bAt: middle of the board, 0 if it is not there, else 2 + how far it is tipped (positive: its base faces the way of bS). bT: along + half length. bS: across + half width. bN: up out of the deck + tip rise. bV: speed + turning. win: middle of the grid + time. misc: dt of the picture, how hard the base packs, depth of the soft snow, dust. home: where this piece of the ring lies in the world
struct Grain { x: vec3<f32>, size: f32, d: vec3<f32>, packed: f32, a: vec3<f32>, moved: f32, b: vec3<f32>, broken: f32, c: vec3<f32>, lie: f32, s: vec3<f32>, press: f32, t: vec3<f32>, rest: f32, dense: f32, born: f32, age: f32, air: f32 };
const FIX = 1048576.0; const N = vec3<i32>(${NX}, ${NY}, ${NX}); const MAP = ${MAP}; const TX = ${TEXEL}; const SPAN = ${SPAN.toFixed(1)};
fn at(c: vec3<i32>) -> i32 { let q = c & (N - 1); return q.x + N.x * (q.z + N.z * q.y); }
fn block(b: vec3<i32>) -> i32 { let m = N / 4; let q = b & (m - 1); return q.x + m.x * (q.z + m.z * q.y); }
fn tex(c: vec2<i32>) -> i32 { let q = c & vec2<i32>(MAP - 1); return q.x + MAP * q.y; }
fn weights(f: vec3<f32>) -> array<vec3<f32>, 3> { let q = f - 0.5; return array<vec3<f32>, 3>(0.5 * (0.5 - q) * (0.5 - q), 0.75 - q * q, 0.5 * (0.5 + q) * (0.5 + q)); }
fn rnd(n: u32) -> f32 { var v = n * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return f32((v >> 22u) ^ v) / 4294967295.0; }
fn tip(u: f32, half: f32) -> f32 { let o = max(abs(u) - half * 0.72, 0.0) / (half * 0.28); return o * o; }
fn climb(u: f32, half: f32) -> f32 { return 2.0 * max(abs(u) - half * 0.72, 0.0) / (half * half * 0.0784) * sign(u); } // how steeply the ends rise, for a rise of 1
`;
// How high snow may stand here: under the board no higher than its base, beside it a soft slope up from the edge. more: metres the outline is widened by. All four vectors as in Sim.
const under = /* wgsl */ `
fn limit(p: vec2<f32>, more: f32, bAt: vec4<f32>, bT: vec4<f32>, bS: vec4<f32>, bN: vec4<f32>) -> f32 { let o = p - bAt.xz; if (bAt.w < 0.5 || dot(o, o) > 1.4) { return 1e9; }
  let ny = max(bN.y, 0.25); var e = vec3<f32>(o.x, -(bN.x * o.x + bN.z * o.y) / ny, o.y); let lift = bN.w * tip(clamp(dot(e, bT.xyz), -bT.w, bT.w), bT.w); e.y += lift / ny;
  let u = clamp(dot(e, bT.xyz), -bT.w, bT.w); let end = max(abs(u) - bT.w + 0.15, 0.0) / 0.15; let wide = (0.124 + 0.024 * u * u / (bT.w * bT.w)) * sqrt(max(1.0 - end * end, 0.0)); let v = clamp(dot(e, bS.xyz), -wide, wide);
  let c = bT.xyz * u + bS.xyz * v + bN.xyz * bN.w * tip(u, bT.w); return bAt.y + c.y + 2.4 * max(length(o - c.xz) - more, 0.0); }`;
// The untouched mountain: big soft forms, drifts, wind pillows, dents. Nothing small.
export const land = /* wgsl */ `
fn lh(p: vec2<f32>) -> f32 { var v = (bitcast<u32>(i32(p.x)) * 73856093u) ^ (bitcast<u32>(i32(p.y)) * 19349663u); v = (v ^ (v >> 15u)) * 2246822519u; v = (v ^ (v >> 13u)) * 3266489917u; return f32((v ^ (v >> 16u)) >> 8u) / 16777216.0; }
fn ln(p: vec2<f32>) -> f32 { let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(lh(i), lh(i + vec2<f32>(1.0, 0.0)), u.x), mix(lh(i + vec2<f32>(0.0, 1.0)), lh(i + vec2<f32>(1.0, 1.0)), u.x), u.y) - 0.5; }
fn ground(p: vec2<f32>) -> f32 { let r = vec2<f32>(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8); let drift = ln(r * vec2<f32>(0.55, 0.9) + 40.0); let calm = smoothstep(-0.25, 0.25, ln(p * 0.09 + 11.0));
  return 2.6 * ln(p * 0.035 + 7.0) + 0.55 * ln(r * 0.13) + 0.16 * ln(p * 0.31 + 3.0) + calm * (0.10 * drift + 0.045 * ln(r * 1.6 + 9.0)) + 0.012 * ln(p * 3.7); }
`;
const map = (rw = 'read') => `var<storage, ${rw === 'read' ? 'read' : 'read_write'}> H: array<${rw === 'atomic' ? 'atomic<i32>' : 'i32'}>`; // four numbers a texel, all changes of the untouched snow: what was taken or laid down, height of grains that lie on it, broken for good, broken now
const spline = /* wgsl */ `
fn sp(u: f32) -> f32 { let a = abs(u); return select(0.5 * max(1.5 - a, 0.0) * max(1.5 - a, 0.0), 0.75 - a * a, a < 0.5); }
fn lay(p: vec2<f32>, size: f32, vol: f32, slot: i32, broken: f32) { let q = p / TX - 0.5; let r = 1.5 * size / TX; let lo = vec2<i32>(ceil(q - r)); let n = i32(floor(2.0 * r)) + 1; var sum = vec2<f32>(0.0);
  for (var i = 0; i < n; i++) { sum += vec2<f32>(sp((f32(lo.x + i) - q.x) * TX / size), sp((f32(lo.y + i) - q.y) * TX / size)); } let k = vol / (sum.x * sum.y * TX * TX) * FIX;
  for (var y = 0; y < n; y++) { let ky = k * sp((f32(lo.y + y) - q.y) * TX / size); for (var x = 0; x < n; x++) { let v = i32(round(ky * sp((f32(lo.x + x) - q.x) * TX / size))); if (v == 0) { continue; } let i = 4 * tex(lo + vec2<i32>(x, y)); atomicAdd(&H[i + slot], v); if (broken != 0.0) { atomicAdd(&H[i + slot + 2], i32(f32(v) * broken)); } } } }
fn spot(p: Grain) -> vec2<f32> { return select(p.x.xz, (floor(p.x.xz / p.size) + 0.5) * p.size, p.moved == 0.0); } // untouched snow counts from the middle of its column: what it leaves behind is perfectly even
fn wide(p: Grain) -> f32 { return p.size + max(0.6 * p.size, min(1.5 * p.size, 0.075)) * smoothstep(0.03, 0.3, p.moved); } // moved snow lies softer than a square grid of heaps
fn bulk(p: Grain) -> f32 { return p.size * p.size * p.size / S.down.w * clamp(p.born / max(p.packed, 0.05), 0.08, 1.7); }
`;
export const fresh = common + land + /* wgsl */ `
struct Rect { lo: vec2<i32>, size: vec2<i32>, home: vec4<f32> };
@group(0) @binding(0) var<uniform> R: Rect; @group(0) @binding(1) ${map('w')}; @group(0) @binding(2) var<storage, read_write> B: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let c = vec2<i32>(id.xy); if (any(c >= R.size)) { return; } let q = R.lo + c; let i = 4 * tex(q); H[i] = 0; if (R.home.w > 0.5) { B[tex(q)] = ground((vec2<f32>(q) + 0.5) * TX + R.home.xz); } H[i + 1] = 0; H[i + 2] = 0; H[i + 3] = 0; }`;
// Snow under and beside the board wakes up: the tile gives its snow to grains, down to the firm layer.
export const dig = common + land + spline + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> P: array<Grain>; @group(0) @binding(2) ${map('atomic')}; @group(0) @binding(3) var<storage, read> T: array<vec2<i32>>; @group(0) @binding(4) var<storage, read_write> K: atomic<u32>; @group(0) @binding(5) var D: texture_2d<f32>;
fn rests(p: vec2<f32>) -> vec2<f32> { let q = p / TX - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q); let m = vec2<i32>(MAP - 1); return mix(mix(textureLoad(D, c & m, 0).xy, textureLoad(D, (c + vec2<i32>(1, 0)) & m, 0).xy, f.x), mix(textureLoad(D, (c + vec2<i32>(0, 1)) & m, 0).xy, textureLoad(D, (c + 1) & m, 0).xy, f.x), f.y); }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let cell = S.g.x; let m = max(i32(round(${TILE} / cell)), 1); let per = i32(S.down.w); let tile = T[g.x]; let layers = max(i32(round(bitcast<f32>(S.n.w) / cell)), 1); let all = m * m * layers * per;
  for (var k = i32(l); k < all; k += 64) { let col = k % (m * m); let j = (k / (m * m)) % layers; let i = k / (m * m * layers); let seed = u32(k) + g.x * 4096u + S.n.y * 262144u; let a = rnd(seed); let b = rnd(seed + 77777u); let c = rnd(seed + 991u);
    let x = vec2<f32>(tile) * ${TILE} + (vec2<f32>(f32(col % m), f32(col / m)) + vec2<f32>(fract(f32(i) * 0.618 + a * 0.35), fract(f32(i) * 0.382 + 0.2 + b * 0.35))) * cell;
    let way = normalize(S.bV.xz + vec2<f32>(1e-5, 0.0)); let side = vec2<f32>(-way.y, way.x); let reach = abs(dot(S.bT.xz, side)) * S.bT.w + abs(dot(S.bS.xz, side)) * S.bS.w + S.sky.w; let mid = (floor(x / cell) + 0.5) * cell; let part = clamp((reach + 0.14 * ln((mid + S.home.xz) * 1.7) - abs(dot(mid - S.bAt.xz, side))) / (1.4 * cell) + 0.5, 0.0, 1.0); if (part < 0.12) { continue; } // a clean, slightly torn edge along the way of the board
    let lies = rests(x); let high = lies.x - S.home.y; let y = high - (f32(j) + (f32(i) + c) / f32(per)) * cell; if (high - f32(j + 1) * cell < lies.y - S.home.y - S.misc.z - 0.03) { continue; }
    let who = atomicAdd(&K, 1u) % S.n.x; let was = P[who]; if (was.size > 0.0) { lay(spot(was), wide(was), bulk(was), 0, was.broken); }
    var p: Grain; p.x = vec3<f32>(x.x, y, x.y); p.size = cell; let load = 9.81 * (high - y); p.packed = 1.0 + max(0.0, log((1.5 * load + 0.5) / S.stuff.z)) / S.stuff.w; p.born = p.packed * part; p.press = -load / S.stuff.x; p.dense = 1.0; p.lie = 1.0; P[who] = p; lay(spot(p), cell, -bulk(p), 0, 0.0); } }`;
// Once a picture: who is near the board and pushes on others (first list), who flies alone (second list), and which blocks of the grid are needed.
export const sort = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read> P: array<Grain>; @group(0) @binding(2) var<storage, read_write> L: array<atomic<u32>>; @group(0) @binding(3) var<storage, read_write> Y: array<atomic<u32>>; @group(0) @binding(4) var<storage, read_write> M: array<atomic<u32>>; @group(0) @binding(5) var<storage, read_write> X: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= S.n.x || P[id.x].size <= 0.0) { return; } let p = P[id.x]; let e = atomicAdd(&X[3], 1u); atomicStore(&X[e + 4u], id.x); if (e % 64u == 0u) { atomicAdd(&X[0], 1u); } let cell = S.g.x; let half = vec3<f32>(N) * 0.5 * cell - 6.0 * cell; let o = abs(p.x - S.win.xyz);
  if (p.air > 0.0 || any(o > half)) { let k = atomicAdd(&Y[3], 1u); atomicStore(&Y[k + 4u], id.x); if (k % 64u == 0u) { atomicAdd(&Y[0], 1u); } return; }
  let k = atomicAdd(&L[3], 1u); atomicStore(&L[k + 4u], id.x); if (k % 64u == 0u) { atomicAdd(&L[0], 1u); }
  let a = p.x / cell; let b = a + p.d * S.misc.x / cell; let lo = vec3<i32>(floor((min(a, b) - 2.0) / 4.0)); let hi = min(vec3<i32>(floor((max(a, b) + 2.0) / 4.0)), lo + 5);
  for (var y = lo.y; y <= hi.y; y++) { for (var z = lo.z; z <= hi.z; z++) { for (var x = lo.x; x <= hi.x; x++) { atomicStore(&M[block(vec3<i32>(x, y, z))], 1u); } } }
}`;
const unwrap = /* wgsl */ `fn real(q: vec3<i32>) -> vec3<f32> { let c = vec3<f32>(q) + 0.5; let n = vec3<f32>(N); return c + n * round((S.win.xyz / S.g.x - c) / n); }`;
export const blocks = common + unwrap + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> M: array<u32>; @group(0) @binding(2) var<storage, read_write> B: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let m = N / 4; let i = i32(id.x); if (i >= m.x * m.y * m.z) { return; } var on = M[i] > 0u; M[i] = 0u;
  let mid = (real(vec3<i32>(i % m.x, i / (m.x * m.z), (i / m.x) % m.z) * 4 + 2) - 0.5) * S.g.x; let go = S.bV.xyz * S.misc.x; let e = mid - S.bAt.xyz; let s = clamp(dot(e, go) / max(dot(go, go), 1e-6), 0.0, 1.0); let f = e - go * s; let u = clamp(dot(f, S.bT.xyz), -S.bT.w, S.bT.w);
  if (S.bAt.w > 0.5 && length(f - S.bT.xyz * u) < S.bS.w + 9.0 * S.g.x) { on = true; }
  if (on) { atomicStore(&B[atomicAdd(&B[0], 1u) + 4u], u32(i)); } }`;
export const toGrid = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read> P: array<Grain>; @group(0) @binding(2) var<storage, read_write> G: array<atomic<i32>>; @group(0) @binding(3) var<storage, read> L: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= L[3]) { return; } let p = P[L[id.x + 4u]]; let X = p.x / S.g.x; let base = vec3<i32>(floor(X)); let w = weights(X - floor(X)); let own = pow(p.size / S.g.x, 3.0) / S.down.w; let go = p.d * S.g.y / S.g.x;
  let open = p.a.x + p.b.y + p.c.z; let k3 = S.stuff.x * p.press * (1.0 - S.firm.y * step(p.press, 0.0) * smoothstep(0.0, 0.002, open)); let g2 = 2.0 * S.stuff.y;
  let k = (S.g.y / S.g.x) * (S.g.y / S.g.x); let T = k * mat3x3<f32>(vec3<f32>(k3 + g2 * p.s.x, g2 * p.t.x, g2 * p.t.y), vec3<f32>(g2 * p.t.x, k3 + g2 * p.s.y, g2 * p.t.z), vec3<f32>(g2 * p.t.y, g2 * p.t.z, k3 + g2 * p.s.z));
  let R = mat3x3<f32>(p.a, p.b, p.c); let D = R - (T + S.g.w * 0.5 * (R + transpose(R)) * min(p.packed, 1.0)) * 4.0;
  for (var y = 0; y < 3; y++) { for (var z = 0; z < 3; z++) { for (var x = 0; x < 3; x++) { let q = own * w[x].x * w[y].y * w[z].z; let c = base + vec3<i32>(x, y, z) - 1; let m = q * (go + D * (vec3<f32>(c) + 0.5 - X)); let i = 4 * at(c);
    atomicAdd(&G[i], i32(m.x * FIX)); atomicAdd(&G[i + 1], i32(m.y * FIX)); atomicAdd(&G[i + 2], i32(m.z * FIX)); atomicAdd(&G[i + 3], i32(q * FIX)); } } } }`;
export const onGrid = common + unwrap + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> G: array<i32>; @group(0) @binding(2) var<storage, read_write> V: array<vec4<f32>>; @group(0) @binding(3) var<storage, read> B: array<u32>; @group(0) @binding(4) ${map()}; @group(0) @binding(5) var<storage, read> Base: array<f32>;
fn floorAt(c: vec2<i32>) -> f32 { let i = tex(c); return f32(H[4 * i]) / FIX + (Base[i] - S.home.y); }
fn burst(push: f32, n: vec3<f32>, rate: f32) -> vec3<f32> { let top = S.home.w * rate; let k = 1.0 - exp(-push / top); return normalize(vec3<f32>(0.0, S.zen.y, 0.0) + (0.5 + 0.5 * k) * vec3<f32>(n.x, 0.0, n.z)) * top * k; }
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let b = i32(B[g.x + 4u]); let m4 = N / 4; let q = vec3<i32>(b % m4.x, b / (m4.x * m4.z), (b / m4.x) % m4.z) * 4 + vec3<i32>(i32(l & 3u), i32((l >> 4u) & 3u), i32((l >> 2u) & 3u)); let i = at(q);
  let raw = vec4<f32>(f32(G[4 * i]), f32(G[4 * i + 1]), f32(G[4 * i + 2]), f32(G[4 * i + 3])) / FIX; G[4 * i] = 0; G[4 * i + 1] = 0; G[4 * i + 2] = 0; G[4 * i + 3] = 0; if (raw.w < 1e-4) { V[i] = vec4<f32>(0.0); return; }
  let cell = S.g.x; let rate = S.g.y / cell; var d = raw.xyz / raw.w + S.down.xyz * S.g.y * rate; let x = real(q) * cell;
  if (S.bAt.w > 0.5) { let e = x - S.bAt.xyz; let u = dot(e, S.bT.xyz); let v = dot(e, S.bS.xyz); let w = dot(e, S.bN.xyz) - S.bN.w * tip(u, S.bT.w); let thick = max(0.75 * cell, 0.02); let pen = vec3<f32>(S.bT.w - abs(u), S.bS.w + 0.3 * cell - abs(v), thick - abs(w));
    if (all(pen > vec3<f32>(0.0))) { var n = normalize(S.bN.xyz - S.bT.xyz * S.bN.w * climb(u, S.bT.w)) * select(-1.0, 1.0, w > 0.6 * thick); // a lifted nose that slides ahead presses the snow down if (pen.y < pen.z) { n = S.bS.xyz * sign(v); } if (pen.x < min(pen.y, pen.z)) { n = S.bT.xyz * sign(u); }
      let own = (S.bV.xyz + S.bV.w * cross(S.bN.xyz, e)) * rate; let rel = d - own; let into = dot(rel, n); if (into < 0.0) { let slip = rel - n * into; let s = length(slip); d = own + slip * max(1.0 + S.g.z * into / max(s, 1e-6), 0.0) + burst(max(-into - 0.6 * rate, 0.0) * S.zen.w, n + S.bS.xyz * clamp(v / 0.08, -1.0, 1.0) * S.zen.x * 0.5, rate); } } }
  // powder does not swallow a hard push: it bursts up and away (zen.w)
  let c = vec2<i32>(floor(x.xz / TX)); let h = floorAt(c); if (x.y < h - 0.3 * cell) { d = vec3<f32>(0.0); } else if (x.y < h + 0.5 * cell) { let k = i32(max(cell / TX, 1.0)); let n = normalize(vec3<f32>(floorAt(c - vec2<i32>(k, 0)) - floorAt(c + vec2<i32>(k, 0)), 2.0 * f32(k) * TX, floorAt(c - vec2<i32>(0, k)) - floorAt(c + vec2<i32>(0, k)))); let into = min(dot(d, n), 0.0); let slip = d - n * into; d = slip * max(1.0 + 0.5 * into / max(length(slip), 1e-6), 0.0); }
  V[i] = vec4<f32>(d, raw.w); }`;
export const toGrains = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> P: array<Grain>; @group(0) @binding(2) var<storage, read> V: array<vec4<f32>>; @group(0) @binding(3) var<storage, read> L: array<u32>; @group(0) @binding(4) ${map()}; @group(0) @binding(5) var<storage, read> Base: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= L[3]) { return; } let who = L[id.x + 4u]; var p = P[who]; let cell = S.g.x; let rate = S.g.y / cell; let X = p.x / cell; let base = vec3<i32>(floor(X)); let w = weights(X - floor(X)); var d = vec4<f32>(0.0); var B = mat3x3<f32>();
  for (var y = 0; y < 3; y++) { for (var z = 0; z < 3; z++) { for (var x = 0; x < 3; x++) { let c = base + vec3<i32>(x, y, z) - 1; let v = V[at(c)]; let o = vec3<f32>(c) + 0.5 - X; let k = w[x].x * w[y].y * w[z].z; let q = k * v; d += q; B += mat3x3<f32>(q.xyz * o.x, q.xyz * o.y, q.xyz * o.z); } } }
  let D = B * 4.0; var go = clamp(d.xyz, vec3<f32>(-0.62), vec3<f32>(0.62)); go *= 1.0 - 0.05 * (1.0 - smoothstep(0.0027, 0.01, length(go))) * min(d.w, 1.0);
  go *= 1.0 - S.firm.x * smoothstep(0.0003, 0.003, -p.press) * (1.0 - 0.7 * p.broken) * (1.0 - smoothstep(0.5, 2.0, p.moved / cell)) * (1.0 - smoothstep(S.firm.z * rate, 3.0 * S.firm.z * rate, length(go)));
  if (p.moved == 0.0 && length(go) < 0.12 * rate) { go = vec3<f32>(0.0); } // snow at rest does not stir until something really hits it
  p.d = go / rate; let thin = 1.0 - smoothstep(0.1, 0.5, d.w); let drag = mix(0.08, 0.7, rnd(who) * rnd(who)); p.d /= 1.0 + thin * drag * length(p.d) * S.g.y; p.x += p.d * S.g.y; let hi = tex(vec2<i32>(floor(p.x.xz / TX))); let h = f32(H[4 * hi]) / FIX + (Base[hi] - S.home.y); if (p.x.y < h) { p.x.y = h; p.d.y = max(p.d.y, 0.0); }
  p.a = D[0]; p.b = D[1]; p.c = D[2]; p.dense = d.w; if (length(p.d) > 0.02) { p.moved += length(p.d) * S.g.y; }
  let t = D[0][0] + D[1][1] + D[2][2]; let W = 0.5 * (D - transpose(D)); let Hh = mat3x3<f32>(vec3<f32>(p.s.x, p.t.x, p.t.y), vec3<f32>(p.t.x, p.s.y, p.t.z), vec3<f32>(p.t.y, p.t.z, p.s.z));
  var E = Hh + W * Hh - Hh * W + 0.5 * (D + transpose(D)); let third = (E[0][0] + E[1][1] + E[2][2]) / 3.0; E[0][0] -= third; E[1][1] -= third; E[2][2] -= third;
  var e = p.press + t; let hard = max(p.packed - 1.0, 0.0); let bond = smoothstep(0.7, 1.0, p.packed); var broke = 0.0;
  let most = min(S.stuff.z * exp(min(S.stuff.w * hard, 5.0)) * bond / S.stuff.x, mix(0.035, 0.12, smoothstep(3.0, 4.5, d.w))); let pull = S.more.y * (0.06 + S.more.z * hard) * bond / S.stuff.x;
  if (e < -most) { p.packed *= 1.0 + min(-most - e, 0.2); broke = -most - e; e = -most; } else if (e > pull) { broke = 4.0 * (e - pull); p.packed = max(p.packed - 6.0 * (e - pull), min(p.packed, 0.85)) * (1.0 - min(e - pull, 0.2)); e = 0.0; }
  let much = sqrt(dot(E[0], E[0]) + dot(E[1], E[1]) + dot(E[2], E[2])) + 1e-9; let hold = (S.more.x * max(-e, 0.0) * S.stuff.x + S.more.y * (0.08 + S.more.z * hard) * bond) / (2.0 * S.stuff.y);
  if (much > hold) { broke += much - hold; p.packed = max(p.packed - 0.6 * (much - hold) * step(-e, 0.5 * most), min(p.packed, 0.85)); }
  p.packed = clamp(p.packed, 0.4, 5.0); p.press = max(e, -0.3); p.broken = clamp(p.broken + 3.0 * max(broke - 0.0015, 0.0), 0.0, 1.0); E *= min(hold / much, 1.0) * (1.0 - S.firm.w * smoothstep(0.0005, 0.003, length(go))); p.s = vec3<f32>(E[0][0], E[1][1], E[2][2]); p.t = vec3<f32>(E[0][1], E[0][2], E[1][2]); P[who] = p; }`;
// Part of what a sideways slide or a landing throws up runs ahead of him, so that he rides into his own cloud. Which part: always the same grains.
const ahead = /* wgsl */ `fn runs(who: u32) -> bool { return length(S.bV.xyz) > 2.0 && rnd(who * 7u + 3u) < S.zen.z * (0.5 * smoothstep(1.5, 5.0, abs(dot(S.bV.xyz, S.bS.xyz))) + 0.75 * min(S.zen.x, 1.0)); }`;
// Snow in the air: its own weight, the drag of the air (fine snow brakes hard, clods fly on), and the ground.
const look = /* wgsl */ `fn seenAt(p: vec2<f32>) -> f32 { return textureLoad(D, vec2<i32>(floor(p / TX)) & vec2<i32>(MAP - 1), 0).x - S.home.y; }`;
export const fly = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> P: array<Grain>; @group(0) @binding(2) var<storage, read> Y: array<u32>; @group(0) @binding(3) var D: texture_2d<f32>;
${look}
${ahead}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (id.x >= Y[3]) { return; } let who = Y[id.x + 4u]; var p = P[who]; if (p.lie > 0.9 && length(p.d) < 0.3) { p.d = vec3<f32>(0.0); P[who] = p; return; } let dt = S.misc.x * 0.5; var drag = mix(0.08, 0.7, rnd(who) * rnd(who)); p.air = max(p.air, 1e-4); if (runs(who)) { drag *= smoothstep(0.05, 0.8, p.air); } // a dense puff takes its air along at first
  for (var i = 0; i < 2; i++) { p.d += S.down.xyz * dt; p.d /= 1.0 + drag * length(p.d) * dt; p.x += p.d * dt; let h = seenAt(p.x.xz); if (p.x.y < h) { p.x.y = h; p.d = vec3<f32>(p.d.x, 0.0, p.d.z) * 0.35; p.dense = 1.0; } else if (p.x.y > h + p.size) { p.dense = 0.0; } }
  p.air += S.misc.x; p.moved += 1.0; p.broken = max(p.broken, 0.6); P[who] = p; }`;
// Who has come to rest becomes ground again. Who only lies there for the moment is counted into the ground the eye sees.
export const settle = common + spline + under + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> P: array<Grain>; @group(0) @binding(2) ${map('atomic')}; @group(0) @binding(3) var D: texture_2d<f32>; @group(0) @binding(4) var<storage, read> X: array<u32>; @group(0) @binding(5) var<storage, read_write> U: array<atomic<u32>>;
${look}
${ahead}
fn mark(p: vec2<f32>, r: f32) { let a = vec2<i32>(floor((p - r) / (TX * ${PATCH}.0))); let b = vec2<i32>(floor((p + r) / (TX * ${PATCH}.0))); for (var z = a.y; z <= b.y; z++) { for (var x = a.x; x <= b.x; x++) { atomicStore(&U[(x & ${SIDE - 1}) + ${SIDE} * (z & ${SIDE - 1})], 1u); } } }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (id.x >= X[3]) { return; } let who = X[id.x + 4u]; var p = P[who]; let dt = S.misc.x; p.age += dt; let above = (p.x.y - seenAt(p.x.xz)) / p.size; let slow = length(p.d);
  let want = (1.0 - smoothstep(0.5, 1.8, above)) * max(smoothstep(0.1, 0.35, p.dense), 1.0 - smoothstep(0.3, 1.0, slow)); p.lie += clamp(want - p.lie, -dt / 0.05, dt / 0.08); if (p.moved == 0.0) { p.lie = 1.0; } p.rest = select(0.0, p.rest + dt, slow < 0.35); let e = p.x - S.bAt.xyz; let u = clamp(dot(e, S.bT.xyz), -S.bT.w, S.bT.w); let gap = length(e - S.bT.xyz * u);
  // The base packs what it runs over, for every metre it slides along: that is what leaves a groove and not a heap.
  if (S.misc.y > 0.0 && S.bAt.w > 0.5 && p.air == 0.0) { let T = normalize(S.bT.xz + vec2<f32>(1e-5, 0.0)); let along = dot(e.xz, T); let bent = 0.5 * along * along * S.bV.w / max(length(S.bV.xz), 2.0); let aside = abs(e.x * T.y - e.z * T.x) - abs(bent); let half = S.bS.w * length(S.bS.xz);
    p.born *= exp(-S.misc.y * (1.0 - smoothstep(half - 0.05, half + 0.13, aside)) * (1.0 - smoothstep(0.8, 1.1, abs(along) / S.bT.w)) * abs(dot(S.bV.xz, T)) * dt / (2.0 * S.bT.w));
    // Whatever would still stand above the base is squeezed to its height now, not some pictures later: the groove begins under the nose.
    let most = limit(p.x.xz, 0.02, S.bAt, S.bT, S.bS, S.bN); let ground = textureLoad(D, vec2<i32>(floor(p.x.xz / TX)) & vec2<i32>(MAP - 1), 0); let foot = ground.y - S.home.y - bitcast<f32>(S.n.w); let high = ground.x - S.home.y; let squeezed = high > most; if (squeezed) { p.born *= clamp((most - foot) / max(high - foot, 1e-3), 0.1, 1.0); }
    // A tipped board throws part of it out from under its base, to the outside of the turn: the ribbon along the edge, small when slow.
    let tipped = S.bAt.w - 2.0; let pace = length(S.bV.xyz); if (abs(e.x * S.bS.x + e.y * S.bS.y + e.z * S.bS.z) < S.bS.w + 0.05 && abs(dot(e, S.bT.xyz)) < S.bT.w && above > -1.5 && rnd(who * 13u + S.n.y * 31u) < 1.0 - exp(-S.zen.y * 1.1 * smoothstep(0.05, 0.5, abs(tipped)) * smoothstep(1.0, 4.0, pace) * pace * dt)) {
      let r = vec3<f32>(rnd(who * 3u + S.n.y), rnd(who * 5u + S.n.y), rnd(who * 7u + S.n.y)); p.air = 1e-4; p.x.y = max(p.x.y, most) + 0.01; p.dense = 0.0; p.lie = 0.0; p.moved += 0.1;
      p.d = S.bV.xyz * (0.35 + 0.4 * r.z) + S.bS.xyz * sign(tipped) * pace * abs(tipped) * (0.15 + 0.6 * r.x) + vec3<f32>(0.0, 0.35 + 0.24 * pace * r.y * r.y, 0.0); } }
  // A landing tears the snow round the board out at once. Left to the push alone it came loose half a second later, when the blow was long over: a drop of five metres threw next to nothing.
  if (S.zen.x > 0.1 && S.bAt.w > 0.5 && p.air == 0.0 && above > -4.0) { let out = dot(e, S.bS.xyz); let along = dot(e, S.bT.xyz); let wide = S.bS.w + 0.12 + 0.12 * min(S.zen.x, 1.5);
    if (abs(out) < wide && abs(along) < S.bT.w + 0.25 && rnd(who * 17u + S.n.y * 29u) < 1.0 - exp(-4.5 * S.zen.x * S.zen.x * dt)) { let r = vec3<f32>(rnd(who * 3u + 1u), rnd(who * 5u + 2u), rnd(who * 11u + 3u)); let hard = min(S.zen.x, 1.6);
      let on = S.bV.xyz - S.bN.xyz * min(dot(S.bV.xyz, S.bN.xyz), 0.0); let pace = length(on); let up = normalize(S.bN.xyz + vec3<f32>(0.0, 1.0, 0.0)); let side = select(-1.0, 1.0, out + 0.16 * (rnd(who * 19u) - 0.5) > 0.0);
      p.air = 1e-4; p.x += up * 0.04; p.dense = 0.0; p.lie = 0.0; p.rest = 0.0; p.moved += 0.1; p.broken = max(p.broken, 0.6);
      if (runs(who)) { p.d = on * (1.04 + 0.3 * r.x) + S.bS.xyz * (side * 0.12 * r.z + 0.10 * (r.z - 0.5)) * pace + up * (0.5 + (0.6 + 0.16 * pace) * r.y) * min(hard, 1.0); }
      else { p.d = on * (0.50 + 0.42 * r.z) + S.bS.xyz * side * hard * (0.8 + 3.6 * r.x) + up * hard * (0.9 + 3.4 * r.y * r.y); } } }
  if (p.air == 0.0 && p.dense < 0.12 && above > 1.5 && gap > 0.25 + 1.5 * S.g.x) { p.air = 1e-4;
    // What leaves the board: a landing throws it out to both sides, a board that slides sideways throws it ahead, up into the air.
    let r = vec3<f32>(rnd(who + S.n.y * 7u), rnd(who * 3u + 5u), rnd(who * 5u + 11u)); let out = dot(e, S.bS.xyz); let slide = dot(S.bV.xyz, S.bS.xyz); let lead = step(0.0, out * slide) * S.zen.z * abs(slide);
    p.d += S.zen.x * (S.bS.xyz * sign(out) * (0.9 + 4.2 * r.x) + vec3<f32>(0.0, 0.8 + 3.2 * r.y * r.y, 0.0) + S.bT.xyz * (r.z - 0.5) * 2.0) + lead * (S.bS.xyz * sign(out) * (0.05 + 0.45 * r.x) + vec3<f32>(0.0, 0.10 + 0.34 * r.y, 0.0));
    // Part of it runs ahead of him, so that he rides into his own cloud, as in a real hard stop.
    let pace = length(S.bV.xyz); if (runs(who)) { p.d = S.bV.xyz * (1.0 + 0.15 * min(S.zen.x, 1.0) + 0.45 * r.x) + S.bS.xyz * (r.z - 0.5) * 0.35 * pace + vec3<f32>(0.0, 0.6 + 0.26 * pace * r.y, 0.0); } }
  let far = any(abs(p.x.xz - S.sky.xz) > vec2<f32>(11.5)); if ((p.lie > 0.98 && p.rest > 0.05 && p.age > 0.15 && gap > 0.75) || far || p.age > 8.0) { lay(spot(p), wide(p), bulk(p), 0, p.broken * smoothstep(0.02, 0.2, p.moved)); p.size = 0.0; P[who] = p; mark(spot(p), 1.5 * wide(p) + 2.0 * TX); return; }
  if (p.lie > 0.0) { lay(spot(p), wide(p), bulk(p) * p.lie, 1, p.broken * smoothstep(0.02, 0.2, p.moved)); mark(spot(p), 1.5 * wide(p) + 2.0 * TX); } P[who] = p; }`;
// Patches of 64 texels that changed now or a moment ago (first list), and those whose light may have changed with them (second list).
export const gather = /* wgsl */ `
@group(0) @binding(0) var<uniform> sun: vec4<f32>; @group(0) @binding(1) var<storage, read_write> U: array<u32>; @group(0) @binding(2) var<storage, read> New: array<u32>; @group(0) @binding(3) var<storage, read_write> E: array<atomic<u32>>; @group(0) @binding(4) var<storage, read_write> F: array<atomic<u32>>;
const S = ${SIDE}; fn idx(c: vec2<i32>) -> i32 { let q = c & vec2<i32>(S - 1); return q.x + S * q.y; }
fn hot(c: vec2<i32>) -> bool { let i = idx(c); return U[i] + U[i + S * S] + New[i] > 0u; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let i = i32(id.x); let c = vec2<i32>(i % S, i / S); if (hot(c)) { let k = atomicAdd(&E[0], 1u); atomicStore(&E[k + 16u], id.x); }
  let s = vec2<i32>(round(normalize(sun.xz + vec2<f32>(1e-5, 0.0)))); var near = false; for (var z = -1; z <= 1; z++) { for (var x = -1; x <= 1; x++) { let q = c + vec2<i32>(x, z); near = near || hot(q) || hot(q + s); } }
  if (near) { let k = atomicAdd(&F[0], 1u); atomicStore(&F[k + 16u], id.x); atomicAdd(&F[4], 1u); atomicAdd(&F[8], 1u); atomicAdd(&F[12], 1u); } }`;
export const forget = /* wgsl */ `
@group(0) @binding(0) var<uniform> sun: vec4<f32>; @group(0) @binding(1) var<storage, read_write> U: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { U[id.x + ${SIDE * SIDE}u] = U[id.x]; U[id.x] = 0u; }`; // what changed now is "a moment ago" next time
const patch = /* wgsl */ `
@group(0) @binding(0) var<uniform> sun: vec4<f32>; @group(0) @binding(1) var<storage, read> E: array<u32>;
fn spot2(g: vec3<u32>, l: vec3<u32>, across: u32) -> vec2<i32> { let t = E[g.x + 16u]; return vec2<i32>(vec2<u32>(t % ${SIDE}u, t / ${SIDE}u) * across * 8u + vec2<u32>(g.y % across, g.y / across) * 8u + l.xy); }`;
// The ground the eye sees: height, and how it leans.
const place = under + /* wgsl */ `
struct Plank { at: vec4<f32>, T: vec4<f32>, S: vec4<f32>, N: vec4<f32> };
fn most(q: vec2<i32>, more: f32) -> f32 { let p = (vec2<f32>(q) + 0.5) * TX; return limit(p - SPAN * round((p - Bd.at.xz) / SPAN), more, Bd.at, Bd.T, Bd.S, Bd.N); }`; // the board as it is drawn in this very picture
export const shape = common + patch + place + /* wgsl */ `
@group(0) @binding(2) ${map('w')}; @group(0) @binding(3) var D: texture_storage_2d<rgba32float, write>; @group(0) @binding(4) var<storage, read> B: array<f32>; @group(0) @binding(5) var<uniform> Bd: Plank;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) { let q = spot2(g, l, 8u); let i = 4 * tex(q); let rest = f32(H[i]) / FIX; let on = f32(H[i + 1]) / FIX; let rough = f32(H[i + 2] + H[i + 3]) / FIX; H[i + 1] = 0; H[i + 3] = 0; let b = B[tex(q)]; let w = min(rest + on, most(q, 0.045) - b); textureStore(D, q, vec4<f32>(b + w, b, rough, w)); }`;
export const lean = part => common + patch + /* wgsl */ `
@group(0) @binding(2) var D: texture_2d<f32>; @group(0) @binding(3) var O: texture_storage_2d<rgba16float, write>;
fn h(c: vec2<i32>) -> f32 { return textureLoad(D, c & vec2<i32>(MAP - 1), 0).${part}; }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l3: vec3<u32>) { let q = spot2(g, l3, 8u); let k = 1.0 / (8.0 * TX);
  let l = h(q + vec2<i32>(-1, -1)) + 2.0 * h(q + vec2<i32>(-1, 0)) + h(q + vec2<i32>(-1, 1)); let r = h(q + vec2<i32>(1, -1)) + 2.0 * h(q + vec2<i32>(1, 0)) + h(q + vec2<i32>(1, 1)); let u = h(q + vec2<i32>(-1, -1)) + 2.0 * h(q + vec2<i32>(0, -1)) + h(q + vec2<i32>(1, -1)); let d = h(q + vec2<i32>(-1, 1)) + 2.0 * h(q + vec2<i32>(0, 1)) + h(q + vec2<i32>(1, 1));
  textureStore(O, q, vec4<f32>((r - l) * k, (d - u) * k, clamp(textureLoad(D, q, 0).z / 0.05, 0.0, 1.0), textureLoad(D, q, 0).w)); }`;
// The same for the game, in two passes (along x, then along z). Snow is dug away in columns of 5 or 10 cm: a cut across them had steps like a staircase. So what differs
// from untouched snow is softened over a hand's breadth: height, lean and light all come from that. Untouched snow is not touched.
const SOFT = 1.8, // texels
  bell = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => Math.exp((-i * i) / (2 * SOFT * SOFT))), whole1 = bell.reduce((a, b) => a + b), side1 = bell.reduce((a, b, i) => a + b * (i - 4) * (i - 4), 0),
  bells = /* wgsl */ `const G = array<f32, 9>(${bell.map(v => (v / whole1).toFixed(6))}); const GD = array<f32, 9>(${bell.map((v, i) => ((v * (i - 4)) / (side1 * TEXEL)).toFixed(6))});`;
export const softX = common + patch + bells + /* wgsl */ `
@group(0) @binding(2) var D: texture_2d<f32>; @group(0) @binding(3) var O: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) { let q = spot2(g, l, 8u); var s = vec4<f32>(0.0); for (var i = 0; i < 9; i++) { let v = textureLoad(D, (q + vec2<i32>(i - 4, 0)) & vec2<i32>(MAP - 1), 0); s += vec4<f32>(v.w * G[i], v.w * GD[i], v.z * G[i], 0.0); } textureStore(O, q, s); }`;
export const softZ = common + patch + bells + place + /* wgsl */ `
@group(0) @binding(2) var D: texture_2d<f32>; @group(0) @binding(3) var I: texture_2d<f32>; @group(0) @binding(4) var O: texture_storage_2d<rgba16float, write>; @group(0) @binding(5) var T: texture_storage_2d<r32float, write>; @group(0) @binding(6) var<uniform> Bd: Plank;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) { let q = spot2(g, l, 8u); var s = vec4<f32>(0.0); for (var i = 0; i < 9; i++) { let v = textureLoad(I, (q + vec2<i32>(0, i - 4)) & vec2<i32>(MAP - 1), 0); s += vec4<f32>(v.y * G[i], v.x * GD[i], v.z * G[i], v.x * G[i]); }
  let b = textureLoad(D, q, 0).y; s.w = min(s.w, most(q, 0.02) - b); textureStore(O, q, vec4<f32>(s.xy, clamp(s.z / 0.05, 0.0, 1.0), s.w)); textureStore(T, q, vec4<f32>(b + s.w, 0.0, 0.0, 0.0)); }`;
// Sun that gets through the snow (first number) and open sky (second), once for every spot of snow, not for every point of every picture.
export const lit = common + patch + place + /* wgsl */ `
@group(0) @binding(2) var D: texture_2d<f32>; @group(0) @binding(3) var O: texture_storage_2d<rgba8unorm, write>; @group(0) @binding(4) var<uniform> Bd: Plank;
fn h(c: vec2<i32>) -> f32 { return textureLoad(D, c & vec2<i32>(MAP - 1), 0).x; }
fn high(q: vec2<f32>) -> f32 { let c = vec2<i32>(floor(q)); let f = q - floor(q); return mix(mix(h(c), h(c + vec2<i32>(1, 0)), f.x), mix(h(c + vec2<i32>(0, 1)), h(c + 1), f.x), f.y); }
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) { let q = spot2(g, l, 8u); let far = abs((vec2<f32>(q) + 0.5) * TX - Bd.at.xz); let ring = min(far, abs(SPAN - far)); if (sun.w < 1.5 && (Bd.at.w < 0.5 || max(ring.x, ring.y) > 1.3) && ((q.x / ${PATCH} + q.y / ${PATCH}) & 1) != i32(sun.w)) { return; } let at = vec2<f32>(q); let y = h(q); let lean = vec2<f32>(h(q + vec2<i32>(1, 0)) - h(q - vec2<i32>(1, 0)), h(q + vec2<i32>(0, 1)) - h(q - vec2<i32>(0, 1))) / (2.0 * TX); let n = normalize(vec3<f32>(-lean.x, 1.0, -lean.y)); let y0 = y + n.y * 0.012; let start = at + n.xz * 0.012 / TX;
  var thick = 0.0; var s = 0.02; for (var i = 0; i < 22; i++) { let d = 0.018 + s * 0.16; let m = s + 0.5 * d; thick += smoothstep(-0.005, 0.03 + 0.05 * m, high(start + sun.xz * m / TX) - y0 - sun.y * m) * d * 22.0; s += d; if (thick > 4.0 || s > 2.8) { break; } }
  var o = 0.0; for (var i = 0; i < 4; i++) { let a = 1.571 * f32(i) + 0.6; let r = vec2<f32>(cos(a), sin(a)); o += clamp((high(at + r * 0.12 / TX) - y) / 0.12, 0.0, 1.5) + clamp((high(at + r * 0.35 / TX) - y) / 0.35, 0.0, 1.5); }
  textureStore(O, q, vec4<f32>(exp(-thick), clamp(1.0 - o * 0.17, 0.0, 1.0), 0.0, 1.0)); }`;
export const halve = across => patch + /* wgsl */ `
@group(0) @binding(2) var I: texture_2d<f32>; @group(0) @binding(3) var O: texture_storage_2d<rgba16float, write>; @group(0) @binding(4) var I2: texture_2d<f32>; @group(0) @binding(5) var O2: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_id) l: vec3<u32>) { let q = spot2(g, l, ${across}u); var s = vec4<f32>(0.0); var t = vec4<f32>(0.0); for (var i = 0; i < 4; i++) { let c = q * 2 + vec2<i32>(i & 1, i >> 1); s += textureLoad(I, c, 0); t += textureLoad(I2, c, 0); } textureStore(O, q, s * 0.25); textureStore(O2, q, t * 0.25); }`;
// The dust: a coarse ring of air that moves. Flying snow drags it along and sheds the finest part into it.
// A cell of air. In the game a slope climbs beside him, so the space for dust must be larger; three (or four) of these rings fill the ring of maps exactly.
// Over the smaller maps one ring covers all of them, in cells of 20 cm, half as high.
export const AIR = maps === 2 ? [128, 64, 128] : [128, 32, 128], PUFF = maps < 2 ? 0.2 : globalThis.location?.pathname.includes('snowrun') ? 0.1 : 0.4 / 3;
const airy = /* wgsl */ `const AN = vec3<i32>(${AIR}); const PUFF = ${PUFF}; fn cell3(c: vec3<i32>) -> i32 { let q = c & (AN - 1); return q.x + AN.x * (q.z + AN.z * q.y); }`;
export const shed = common + airy + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read> P: array<Grain>; @group(0) @binding(2) var<storage, read_write> A: array<atomic<i32>>; @group(0) @binding(3) var<storage, read> X: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3<u32>) { if (gid.x >= X[3]) { return; } let id = vec2<u32>(X[gid.x + 4u]); let p = P[id.x]; if (p.size <= 0.0 || p.lie > 0.9 || p.broken < 0.05 || any(abs(p.x - S.sky.xyz) > vec3<f32>(AN) * PUFF * 0.5 - 0.3)) { return; }
  let v = length(p.d); let m = p.size * p.size * p.size / S.down.w * p.broken * (1.0 - p.lie) * S.misc.w * (1.0 + length(S.bV.xyz) * 0.09) * min(v * 0.12, 1.5) * exp(-p.air * 0.9) * S.misc.x / (PUFF * PUFF * PUFF); if (m < 1e-6) { return; }
  let q = p.x / PUFF - 0.5 + (vec3<f32>(rnd(id.x), rnd(id.x + 9999u), rnd(id.x + 5555u)) - 0.5) * 1.5; let c = vec3<i32>(floor(q)); let f = q - floor(q);
  for (var k = 0; k < 8; k++) { let o = vec3<i32>(k & 1, (k >> 1) & 1, k >> 2); let w = mix(1.0 - f, f, vec3<f32>(o)); let g = m * w.x * w.y * w.z; let i = 4 * cell3(c + o); atomicAdd(&A[i], i32(g * p.d.x * 65536.0)); atomicAdd(&A[i + 1], i32(g * p.d.y * 65536.0)); atomicAdd(&A[i + 2], i32(g * p.d.z * 65536.0)); atomicAdd(&A[i + 3], i32(g * 65536.0)); } }`;
export const blow = common + airy + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> A: array<i32>; @group(0) @binding(2) var I: texture_3d<f32>; @group(0) @binding(3) var O: texture_storage_3d<rgba16float, write>; @group(0) @binding(4) var W: sampler; @group(0) @binding(5) var D: texture_2d<f32>; @group(0) @binding(6) var some: texture_3d<f32>;
fn wave(p: vec3<f32>, t: f32) -> vec3<f32> { return vec3<f32>(sin(p.y * 5.1 + t * 1.7) + 0.7 * cos(p.z * 8.3 - t * 2.3 + p.x * 3.0), sin(p.z * 5.7 + t * 1.3) + 0.7 * cos(p.x * 7.9 + t * 2.9), sin(p.x * 4.9 - t * 1.9) + 0.7 * cos(p.y * 8.7 + t * 2.1 + p.z * 2.0)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let n = vec3<f32>(AN); let c = vec3<f32>(id) + 0.5; let mid = S.sky.xyz / PUFF; let X = c + n * round((mid - c) / n); let x = X * PUFF; let i = 4 * cell3(vec3<i32>(id)); if (A[i + 3] == 0 && textureLoad(some, vec3<i32>(id) / 8, 0).x == 0.0) { textureStore(O, id, vec4<f32>(0.0)); return; } let add = vec4<f32>(f32(A[i]), f32(A[i + 1]), f32(A[i + 2]), f32(A[i + 3])) / 65536.0; A[i] = 0; A[i + 1] = 0; A[i + 2] = 0; A[i + 3] = 0;
  let dt = S.misc.x; let was = abs(X * PUFF - S.sky.xyz + S.bV.xyz * dt); var v = vec4<f32>(0.0); if (all(was < n * PUFF * 0.5 - PUFF * 1.5)) { let v0 = textureLoad(I, vec3<i32>(id), 0); let back = X - v0.xyz * dt / PUFF; if (all(abs(back - mid) < n * 0.5 - 2.0)) { v = textureSampleLevel(I, W, back / n, 0.0); let spread = (textureSampleLevel(I, W, (back + vec3<f32>(1.0, 0.0, 0.0)) / n, 0.0) + textureSampleLevel(I, W, (back - vec3<f32>(1.0, 0.0, 0.0)) / n, 0.0) + textureSampleLevel(I, W, (back + vec3<f32>(0.0, 1.0, 0.0)) / n, 0.0) + textureSampleLevel(I, W, (back - vec3<f32>(0.0, 1.0, 0.0)) / n, 0.0) + textureSampleLevel(I, W, (back + vec3<f32>(0.0, 0.0, 1.0)) / n, 0.0) + textureSampleLevel(I, W, (back - vec3<f32>(0.0, 0.0, 1.0)) / n, 0.0)) / 6.0; v = mix(v, spread, 0.06); } }
  let speed = length(v.xyz); var d = v.w + add.w; var u = v.xyz; if (add.w > 0.0) { u = mix(u, add.xyz / add.w, clamp(add.w / (v.w * 0.5 + add.w + 1e-5), 0.0, 0.6)); } u += wave(x, S.win.w) * min(speed, 4.0) * 1.6 * dt; u *= exp(-dt * (1.4 + 0.16 * speed)); u.y -= 0.35 * dt * min(d * 40.0, 1.0);
  let h = textureLoad(D, vec2<i32>(floor(x.xz / TX)) & vec2<i32>(MAP - 1), 0).x - S.home.y; if (x.y < h - 0.05) { d = 0.0; u = vec3<f32>(0.0); } else if (x.y < h + 0.12) { u.y = max(u.y, 0.0); } d *= exp(-dt * (0.55 + 0.02 / (d + 0.02))); if (d < 2e-5) { d = 0.0; } textureStore(O, id, vec4<f32>(u, min(d, 4.0))); }`;
export const dim = common + airy + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var I: texture_3d<f32>; @group(0) @binding(2) var O: texture_storage_3d<rgba16float, write>; @group(0) @binding(3) var W: sampler; @group(0) @binding(4) var<uniform> sun: vec4<f32>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let n = vec3<f32>(AN); let c = vec3<f32>(id) * 2.0 + 1.0; let mid = S.sky.xyz / PUFF; let X = c + n * round((mid - c) / n); var sum = 0.0; var s = 1.0; for (var i = 0; i < 9; i++) { let d = 0.9 + s * 0.28; let q = X + sun.xyz * (s + 0.5 * d); if (any(abs(q - mid) > n * 0.5 - 1.0)) { break; } sum += d * PUFF * textureSampleLevel(I, W, q / n, 0.0).w; s += d; } var most = 0.0; for (var k = 0; k < 8; k++) { most = max(most, textureLoad(I, vec3<i32>(id) * 2 + vec3<i32>(k & 1, (k >> 1) & 1, k >> 2), 0).w); } textureStore(O, id, vec4<f32>(sum, most, 0.0, 0.0)); }`;
// The shadow of the dust where it meets the snow, as a flat map, for the game's own ground.
export const cast = common + airy + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var J: texture_3d<f32>; @group(0) @binding(2) var O: texture_storage_2d<rgba16float, write>; @group(0) @binding(3) var W: sampler; @group(0) @binding(4) var D: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { let n = vec2<f32>(AN.xz / 2); let c = vec2<f32>(id.xy) + 0.5; let mid = S.sky.xz / (2.0 * PUFF); let x = (c + n * round((mid - c) / n)) * 2.0 * PUFF; let y = textureLoad(D, vec2<i32>(floor(x / TX)) & vec2<i32>(MAP - 1), 0).x - S.home.y + 0.1; let p = vec3<f32>(x.x, y, x.y); let e = vec3<f32>(AN) * PUFF * 0.5 - abs(p - S.sky.xyz); textureStore(O, id.xy, vec4<f32>(textureSampleLevel(J, W, p / (vec3<f32>(AN) * PUFF), 0.0).x * smoothstep(0.2, 1.6, min(e.x, min(e.y, e.z))), 0.0, 0.0, 1.0)); }`;
// Where there is any dust at all, in blocks of a metre with a margin of 40 cm: what is blown further than that in one picture is lost, and the cloud gets the flat walls of these blocks. Each smooth reading takes eight cells.
export const some = airy + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: vec4<f32>; @group(0) @binding(1) var I: texture_3d<f32>; @group(0) @binding(2) var O: texture_storage_3d<rgba16float, write>; @group(0) @binding(3) var W: sampler;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var m = 0.0; for (var z = -2; z < 7; z += 2) { for (var y = -2; y < 7; y += 2) { for (var x = -2; x < 7; x += 2) { m = max(m, textureSampleLevel(I, W, vec3<f32>(vec3<i32>(id) * 4 + vec3<i32>(x, y, z)) / vec3<f32>(AN / 2), 0.0).y); } } } textureStore(O, id, vec4<f32>(select(0.0, 1.0, m > 0.0))); }`;
// ---- pictures ----
const seen = common + land + airy + /* wgsl */ `
struct View { right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, sun: vec4<f32>, eye: vec4<f32>, size: vec4<f32>, mid: vec4<f32>, home: vec4<f32>, zen: vec4<f32>, bAt: vec4<f32>, bT: vec4<f32>, bS: vec4<f32>, bN: vec4<f32>, sunC: vec4<f32>, skyC: vec4<f32> }; // sunC, skyC: light of the sun and the sky; their .w: how depth is packed in the game. right.w, up.w: half the picture at 1 m; back.w: half its height in pixels; eye.w: cloud strength; size: width, height; mid: middle of the ring; zen: straight up in the world
@group(0) @binding(0) var<uniform> C: View; @group(0) @binding(1) var F: texture_2d<f32>; @group(0) @binding(2) var Q: texture_2d<f32>; @group(0) @binding(3) var W: sampler; @group(0) @binding(4) var I: texture_3d<f32>; @group(0) @binding(5) var J: texture_3d<f32>; @group(0) @binding(6) var L2: texture_2d<f32>; @group(0) @binding(7) var any3: texture_3d<f32>; @group(0) @binding(8) var dots: texture_3d<f32>;
fn within(p: vec2<f32>) -> f32 { let e = SPAN * 0.5 - 2.0 - max(abs(p.x - C.size.z), abs(p.y - C.size.w)); return smoothstep(0.0, 3.0, e); }
fn tall(p: vec2<f32>) -> f32 { let q = p / TX - 0.5; let c = vec2<i32>(floor(q)); let f = q - floor(q); let m = vec2<i32>(MAP - 1); return mix(mix(textureLoad(F, c & m, 0).x, textureLoad(F, (c + vec2<i32>(1, 0)) & m, 0).x, f.x), mix(textureLoad(F, (c + vec2<i32>(0, 1)) & m, 0).x, textureLoad(F, (c + 1) & m, 0).x, f.x), f.y); }
fn high(p: vec2<f32>) -> f32 { let k = within(p); if (k <= 0.0) { return ground(p + C.home.xz); } let h = tall(p); if (k >= 1.0) { return h; } return mix(ground(p + C.home.xz), h, k); }
fn hash(p: vec3<f32>) -> f32 { let q = fract(p * vec3<f32>(0.1031, 0.1030, 0.0973)); let r = q + dot(q, q.yzx + 33.33); return fract((r.x + r.y) * r.z); }
fn noise(p: vec3<f32>) -> f32 { let i = floor(p); let f = p - i; return textureSampleLevel(dots, W, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 64.0, 0.0).x; }
fn grade(c: vec3<f32>) -> vec3<f32> { let x = c * 0.74; let y = select(x, 0.62 + 0.38 * (1.0 - exp(-(x - 0.62) / 0.38)), x > vec3<f32>(0.62)); return pow(clamp(y, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(0.4545)); }
fn sky(ray: vec3<f32>) -> vec3<f32> { let e = dot(ray, C.zen.xyz); let s = max(dot(ray, C.sun.xyz), 0.0); return mix(vec3<f32>(0.46, 0.62, 0.86), vec3<f32>(0.07, 0.19, 0.50), 1.0 - exp(-max(e, 0.0) * 2.6)) + vec3<f32>(1.0, 0.85, 0.6) * (0.25 * pow(s, 8.0) + 0.5 * pow(s, 64.0)) + vec3<f32>(6.0) * smoothstep(0.9994, 0.9998, s); }
fn light(n: vec3<f32>, thick: f32, open: f32) -> vec3<f32> { let face = dot(n, C.sun.xyz); let sun = C.sunC.xyz * clamp((face + 0.12) / 1.12, 0.0, 1.0) * exp(-thick * vec3<f32>(2.1, 1.9, 1.7)); let up = 0.55 + 0.45 * n.y;
  let blue = vec3<f32>(0.27, 0.44, 0.78) * 1.05 * up * mix(0.55, 1.0, open) + vec3<f32>(0.17, 0.19, 0.22) * (1.0 - open) * 0.6 + vec3<f32>(0.27, 0.30, 0.36) * (1.0 - up); return (sun + blue) * 0.47 * mix(0.82, 1.0, open); }
fn inAir(p: vec3<f32>) -> bool { return all(abs(p - C.mid.xyz) < vec3<f32>(AN) * PUFF * 0.5 - 0.25); }
fn dusty(p: vec3<f32>) -> f32 { if (!inAir(p)) { return 0.0; } return textureSampleLevel(J, W, p / (vec3<f32>(AN) * PUFF), 0.0).x * C.eye.w; } // how much dust the sun crosses on its way to p
fn deck(p: vec3<f32>) -> f32 { let k = dot(C.sun.xyz, C.bN.xyz); let e = C.bAt.xyz - p; let t = dot(e, C.bN.xyz) / k; if (t < 0.0) { return 1.0; } let q = p + C.sun.xyz * t - C.bAt.xyz; let soft = 0.01 + 0.03 * t; let u = abs(dot(q, C.bT.xyz)) - C.bT.w; let v = abs(dot(q, C.bS.xyz)) - C.bS.w; return smoothstep(-soft, soft, max(u, v)); }
`;
export const rim = seen + /* wgsl */ `
struct O { @builtin(position) at: vec4<f32>, @location(0) p: vec3<f32> };
fn put(p: vec3<f32>) -> vec4<f32> { let e = p - C.eye.xyz; let z = -dot(e, C.back.xyz); return vec4<f32>(dot(e, C.right.xyz) / C.right.w, dot(e, C.up.xyz) / C.up.w, 0.05, z); }
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) l: u32) -> O { let step = 0.05 * f32(1u << l); let g = vec2<f32>(f32(v % 257u), f32(v / 257u)) - 128.0; let snap = floor(C.eye.xz / (2.0 * step)) * 2.0 * step; let p = snap + g * step; let e = max(abs(p.x - C.eye.x), abs(p.y - C.eye.z)) / step; let k = smoothstep(96.0, 122.0, e);
  var h = high(p); if (k > 0.0) { let o = (vec2<i32>(g + 128.0) & vec2<i32>(1)); if (o.x + o.y > 0) { let d = vec2<f32>(o) * step; h = mix(h, 0.5 * (high(p - d) + high(p + d)), k); } } let f = p - C.bAt.xz; let y = -(C.bN.x * f.x + C.bN.z * f.y) / max(C.bN.y, 0.2); let on = vec3<f32>(f.x, y, f.y); let u = dot(on, C.bT.xyz); let v2 = dot(on, C.bS.xyz); let gap = max(abs(u) - C.bT.w, abs(v2) - C.bS.w); h = mix(h, min(h, C.bAt.y + y + C.bN.w * tip(u, C.bT.w) - 0.012), 1.0 - smoothstep(0.0, 0.07, gap)); var r: O; r.p = vec3<f32>(p.x, h, p.y); r.at = put(r.p); return r; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let p = o.p; let e = p - C.eye.xyz; let far = length(e); let ray = e / far; let k = within(p.xz); var g = vec2<f32>(0.0); var rough = 0.0; let w = p.xz + C.home.xz;
  let foot = far / (C.back.w / C.up.w); let dx = dpdx(p.xz); let dy = dpdy(p.xz); if (k < 1.0) { let s = max(0.05, foot * 1.5); let h0 = ground(w); g = vec2<f32>(ground(w + vec2<f32>(s, 0.0)) - h0, ground(w + vec2<f32>(0.0, s)) - h0) / s; }
  let q = textureSampleGrad(Q, W, p.xz / SPAN, dx / SPAN, dy / SPAN); if (k > 0.0) { g = mix(g, q.xy, k); rough = q.z * k; }
  let near = 1.0 - smoothstep(1.5, 9.0, far); if (near > 0.0) { let u = vec3<f32>(w.x, p.y, w.y); let a = 0.2; let s = u * mix(55.0, 90.0, rough); let n0 = noise(s); g += near * (0.035 + 0.24 * rough) * vec2<f32>(noise(s + vec3<f32>(a, 0.0, 0.0)) - n0, noise(s + vec3<f32>(0.0, 0.0, a)) - n0) / a; if (rough > 0.03) { let t = u * 260.0; let t0 = noise(t); g += near * near * 0.22 * rough * vec2<f32>(noise(t + vec3<f32>(a, 0.0, 0.0)) - t0, noise(t + vec3<f32>(0.0, 0.0, a)) - t0) / a; } }
  let n = normalize(vec3<f32>(-g.x, 1.0, -g.y)); var thick = 0.0; var open = 1.0; if (k > 0.0) { let l = textureSampleGrad(L2, W, p.xz / SPAN, dx / SPAN, dy / SPAN); thick = -log(max(mix(1.0, l.x, k), 0.018)); open = mix(1.0, max(l.y, 0.3), k); }
  let shade = thick + dusty(p) * 0.6 - log(max(deck(p + n * 0.02), 0.02)) * 0.6; var c = light(n, shade, open); let h = normalize(C.sun.xyz - ray); let spark = step(0.9986, hash(floor(vec3<f32>(w.x, p.y, w.y) * 190.0))) * pow(max(dot(n, h), 0.0), 6.0) * near * exp(-shade * 2.0); c += C.sunC.xyz * spark * 0.8; c = mix(c, sky(normalize(ray + C.zen.xyz * max(0.02 - dot(ray, C.zen.xyz), 0.0))), 1.0 - exp(-far / 900.0)); return vec4<f32>(c, far); }`;
export const board = seen + /* wgsl */ `
struct O { @builtin(position) at: vec4<f32>, @location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) q: vec3<f32> };
fn put(p: vec3<f32>) -> vec4<f32> { let e = p - C.eye.xyz; let z = -dot(e, C.back.xyz); return vec4<f32>(dot(e, C.right.xyz) / C.right.w, dot(e, C.up.xyz) / C.up.w, 0.05, z); }
@vertex fn vs(@location(0) q: vec3<f32>, @location(1) n: vec3<f32>) -> O { var o: O; o.q = q; o.p = C.bAt.xyz + C.bT.xyz * q.x + C.bS.xyz * q.y + C.bN.xyz * q.z; o.n = C.bT.xyz * n.x + C.bS.xyz * n.y + C.bN.xyz * n.z; o.at = put(o.p); return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let n = normalize(o.n); let e = o.p - C.eye.xyz; let ray = normalize(e); let top = smoothstep(0.4, 0.9, dot(n, C.bN.xyz)); var base = mix(vec3<f32>(0.03, 0.035, 0.045), vec3<f32>(0.055, 0.075, 0.095), top); let line = smoothstep(0.004, 0.0, abs(abs(o.q.y) - 0.055)) * step(abs(o.q.x), 0.62) * top; base = mix(base, vec3<f32>(0.75, 0.36, 0.10), line);
  let snowy = smoothstep(0.55, 0.75, noise(vec3<f32>(o.q.xy * 14.0, 3.0)) * 0.7 + noise(vec3<f32>(o.q.xy * 55.0, 1.0)) * 0.35 + 0.12 * abs(o.q.x)) * top; let s = max(dot(n, C.sun.xyz), 0.0) * exp(-dusty(o.p) * 1.2); let r = reflect(ray, n); var c = base * (C.sunC.xyz * s + vec3<f32>(0.45, 0.55, 0.75)) + (0.04 + 0.5 * pow(1.0 - max(dot(n, -ray), 0.0), 5.0)) * sky(r) * 0.8 * (1.0 - snowy); c = mix(c, light(n, 0.0, 1.0), snowy * 0.9); return vec4<f32>(c, length(e)); }`;
// Flying pieces: a grain of the computation stands for a handful of snow, drawn as many small pieces that drift apart while it flies.
export const CRUMBS = 40,
  CLODS = '0.45', // how many grains carry a clod
  RAGS = '0.4', // and how many a tatter
  MOST_RAGS = 8192;
const pieces = /* wgsl */ `fn pieces(e: vec3<f32>) -> f32 { return clamp(${CRUMBS}.0 * pow(3.0 / max(length(e), 0.1), 1.4), 6.0, ${CRUMBS}.0); }`;
// Three kinds from one grain: fine crumbs; now and then a clod, torn, with a bright and a dark side; and a tatter of fine snow that is still one body as it leaves the edge.
// Dots of one size alone look like salt: what makes thrown snow real is that every size from a speck to a fist flies in it.
const piece = /* wgsl */ `
struct Own { x: vec3<f32>, own: vec3<f32>, h: vec3<f32>, size: f32 };
fn piece(p: Grain, who: u32, nth: u32, near: f32) -> Own { let k = who * 64u + nth; let h = vec3<f32>(rnd(k), rnd(k + 1000003u), rnd(k + 2000003u)); let own = normalize(h - 0.5) * pow(rnd(k + 4000037u), 0.5); let spread = 0.55 * (1.0 - exp(-p.air * 1.5)) * min(length(p.d) * 0.25 + 0.4, 1.6); let tongue = p.d * ((h.y - 0.5) * 0.11 * (1.0 - 0.85 * C.sun.w) * near * (1.0 - exp(-p.air * 4.0))); /* right before his own eyes such lines are fur: there they are nearly round */ return Own(p.x + own * (p.size * 0.9 + spread * near * (0.35 + 0.65 * h.z)) + tongue, own, h, rnd(k + 3000017u)); } // drawn out along its way, or the throw is a round ball
// Snow leaves the board in tongues with gaps between them. Told from where a grain set out, so a gap flies along with it.
fn tongues(p: Grain) -> f32 { let q = p.x + vec3<f32>(C.home.x, 0.0, C.home.z) - p.d * min(p.air, 0.6); return smoothstep(0.34, 0.60, 0.68 * noise(q * 2.3) + 0.32 * noise(q * 6.1)); }
// The open sky deep inside a cloud is hidden by the cloud itself.
fn billow(p: vec3<f32>) -> f32 { let q = (p + vec3<f32>(C.home.x, 0.0, C.home.z)) * 2.4; let to = (C.sun.xyz * 0.45 + C.zen.xyz * 0.55) * 0.75; return clamp(0.82 + 2.6 * (noise(q) - noise(q + to)), 0.34, 1.10); } // soft forms of half a metre with a light and a shaded side, also with the sun behind the camera
fn inside(thick: f32) -> f32 { return 0.82 + 0.18 * exp(-thick * 0.8); } // however much lies before the sun: a cloud of snow is never darker than snow in shade, or it is smoke
fn along(d: vec3<f32>) -> vec3<f32> { let f = vec2<f32>(dot(d, C.right.xyz), dot(d, C.up.xyz)) * C.home.w; let l = length(f); return vec3<f32>(select(vec2<f32>(1.0, 0.0), f / max(l, 1e-6), l > 1e-5), l); }
fn toEye(z: f32) -> f32 { return smoothstep(mix(0.7, 0.25, C.sun.w), mix(2.6, 0.9, C.sun.w), z); }
fn glows(e: vec3<f32>) -> f32 { return 0.35 + 0.65 * pow(max(dot(normalize(e), C.sun.xyz), 0.0), 3.0); }
fn reach(thick: f32, k: f32) -> vec3<f32> { return C.sunC.xyz * (0.58 * exp(-thick * k) + 0.42 * exp(-min(thick, 5.0) * 0.08)); } // most of the light comes straight, some of it from grain to grain, and that reaches far in`;
export const crumbs = (deep = '') => seen + deep + piece + /* wgsl */ `
@group(1) @binding(0) var<storage, read> P: array<Grain>; @group(1) @binding(1) var<storage, read> Z: array<u32>;
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32>, @location(1) @interpolate(flat) c: vec4<f32>, @location(2) @interpolate(flat) k: vec3<f32>, @location(3) @interpolate(flat) s: vec4<f32>, @location(4) @interpolate(flat) sun: vec3<f32>, @location(5) @interpolate(flat) up: vec3<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> O { var o: O; let z0 = Z[i / 8u + 4u]; let who = z0 & 262143u; let p = P[who]; let nth = ((z0 >> 18u) & 7u) * 8u + i % 8u; let many = f32(z0 >> 21u) / 32.0; let clod = nth == 0u && rnd(who * 7u + 3u) < ${CLODS}; let w = piece(p, who, nth, select(1.0, 0.5, clod)); let size = w.size; let x = w.x;
  var r = 0.0010 + 0.0026 * pow(size, 6.0) + 0.004 * pow(size, 60.0); if (clod) { let close = smoothstep(0.8, 4.0, -dot(x - C.eye.xyz, C.back.xyz)); /* close to the lens a whole clod is a ball of popcorn: smaller there, and gone right before it */ r = (0.35 + 0.65 * close) * (0.004 + 0.013 * pow(size, 3.0) + 0.02 * pow(size, 24.0)); } let e = x - C.eye.xyz; let z = -dot(e, C.back.xyz); let px = z * C.up.w / C.back.w; let big = max(r, 0.75 * px); var a = min(r * r / (big * big) * 1.6, 1.0) * (1.0 - p.lie) * smoothstep(0.1, 0.35, p.broken)${deep ? ' * smoothstep(0.2, 1.6, length(p.d)) * (1.0 - 0.75 * smoothstep(0.1, 0.45, p.dense) * step(p.air, 0.0))' : ''}; // a heap that slides is ground, not spray
  if (!clod) { a = min(a * ${CRUMBS}.0 / many, 1.0) * 0.8; } a *= clamp(many - f32(nth), 0.0, 1.0) * toEye(z); if (clod) { a *= smoothstep(0.7, 1.6, z); } let part = tongues(p); a *= mix(1.0, part, 0.85 * smoothstep(0.02, 0.12, p.air)); if (z < 0.2 || a < 0.004) { o.at = vec4<f32>(2.0, 2.0, 2.0, 1.0); return o; }
  let m = along(p.d); let dir = m.xy; let c = vec2<f32>(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; let long = big + 0.5 * m.z; a *= big / long; let at = vec2<f32>(dot(e, C.right.xyz), dot(e, C.up.xyz)) + dir * c.x * long + vec2<f32>(-dir.y, dir.x) * c.y * big; o.at = vec4<f32>(at / vec2<f32>(C.right.w, C.up.w), 0.05, z); o.q = c;
  let n = normalize(w.own + (w.h.zxy - 0.5) * 0.6 + vec3<f32>(0.0, 0.25, 0.0)); let glow = glows(e); let deepIn = dusty(x); let form = billow(x); o.sun = reach(deepIn, 1.2) * form; o.c = vec4<f32>((o.sun * (0.45 * clamp((dot(n, C.sun.xyz) + 0.5) / 1.5, 0.0, 1.0) + 0.5 * glow) + C.skyC.xyz * 0.83 * inside(deepIn) * mix(1.0, form, 0.5)) * 0.62, a);
  let X = C.right.xyz * dir.x + C.up.xyz * dir.y; let Y = C.up.xyz * dir.x - C.right.xyz * dir.y; o.s = vec4<f32>(dot(C.sun.xyz, X), dot(C.sun.xyz, Y), dot(C.sun.xyz, C.back.xyz), glow); o.up = vec3<f32>(dot(C.zen.xyz, X), dot(C.zen.xyz, Y), dot(C.zen.xyz, C.back.xyz)); o.k = vec3<f32>(select(0.0, 1.0, r > 1.2 * px), w.h.x * 40.0 + w.h.y * 9.0, clamp(1.4 * px / big + 0.25 * smoothstep(2.2, 0.8, z), 0.06, 0.6)); if (!clod) { o.k = vec3<f32>(0.0, w.h.x * 6.28, smoothstep(1.2, 3.0, r / px)); } return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let r = dot(o.q, o.q); if (r > 1.0) { discard; } ${deep ? 'let there = deepAt(o.at.xy, C.back.xyz * -1.0); if (there > 0.0 && 1.0 / o.at.w > there) { discard; }' : ''}
  if (o.k.x < 0.5) { if (o.k.z <= 0.0) { let a = o.c.a * (1.0 - r) * 1.3; return vec4<f32>(o.c.rgb * a, a); }
    // A crumb large enough to have a shape: a splinter, a wedge, a flake, each its own, and one side of it brighter. Round ones look like polka dots.
    let t = vec2<f32>(cos(o.k.y), sin(o.k.y)); let u = vec2<f32>(dot(o.q, t), dot(o.q, vec2<f32>(-t.y, t.x))) * 1.12; let thin = 1.3 + 1.9 * fract(o.k.y * 5.7); let wedge = 0.9 * (fract(o.k.y * 9.1) - 0.2);
    let shape = u.x * u.x + thin * u.y * u.y + wedge * (u.x * u.x * u.x - 3.0 * u.x * u.y * u.y) + 0.35 * sin(u.x * 5.0 + o.k.y * 7.0) * u.y; let a = o.c.a * mix((1.0 - r) * 1.3, clamp((0.72 - shape) * 2.6, 0.0, 1.0), o.k.z) * smoothstep(1.0, 0.85, r);
    let c = o.c.rgb * (1.0 + 0.34 * o.k.z * dot(o.q, o.s.xy)); return vec4<f32>(c * a, a); }
  // A clod: broken outline, flat broken faces, one side in the sun.
  let at = vec3<f32>(o.q, o.k.y); let fine = vec3<f32>(3.7, 3.7, 1.0); let n1 = noise(at * vec3<f32>(1.5, 1.5, 1.0)); let n2 = noise(at * fine + 7.0); let a = o.c.a * smoothstep(0.80, 0.80 - o.k.z, sqrt(r) + 0.06 + (n1 - 0.5) * 1.25 + (n2 - 0.5) * 0.62); if (a < 0.01) { discard; }
  let turn = vec2<f32>(noise((at + vec3<f32>(0.22, 0.0, 0.0)) * fine + 7.0), noise((at + vec3<f32>(0.0, 0.22, 0.0)) * fine + 7.0)) - n2; let n = normalize(vec3<f32>(o.q * 0.95 - turn * 2.4, sqrt(max(1.0 - r, 0.0)) * 0.6 + 0.12));
  // A lump of snow is no stone: where it is thin, at its torn edge, the light comes through, and its dark side is lit by the snow it flies over.
  let thin = exp(-1.9 * sqrt(max(1.0 - r, 0.0)) * (0.7 + 0.6 * n1)); let through = (0.10 + 0.62 * thin) * (0.45 + 0.55 * o.s.w) * (1.0 - 0.5 * clamp(o.s.z, 0.0, 1.0));
  let c = (o.sun * (0.78 * clamp((dot(n, o.s.xyz) + 0.1) / 1.1, 0.0, 1.0) + through) + C.skyC.xyz * (0.72 + 0.14 * dot(n, o.up))) * 0.62; return vec4<f32>(c * a, a); }`;
// The tatters, for the game's picture: large and soft, so they are drawn into the half-size picture of the cloud. In full size they alone cost 2 ms.
export const rags = deep => seen + deep + piece + /* wgsl */ `
@group(1) @binding(0) var<storage, read> P: array<Grain>; @group(1) @binding(1) var<storage, read> Z: array<u32>;
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32>, @location(1) @interpolate(flat) s: vec4<f32>, @location(2) @interpolate(flat) sun: vec3<f32>, @location(3) @interpolate(flat) k: vec3<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> O { var o: O; o.at = vec4<f32>(2.0, 2.0, 2.0, 1.0); if (i >= ${MOST_RAGS}u) { return o; } let who = Z[i + 4u]; let p = P[who]; let w = piece(p, who, 1u, 0.5); let x = w.x; let e = x - C.eye.xyz; let z = -dot(e, C.back.xyz); let r = (0.045 + 0.05 * w.size) * (1.0 + 1.7 * (1.0 - exp(-p.air * 2.6)));
  let much = select(0.0, textureSampleLevel(I, W, x / (vec3<f32>(AN) * PUFF), 0.0).w, inAir(x)) * C.eye.w; // alone in the air it would be a little cloud of its own
  let him = C.bAt.xyz + C.zen.xyz * 0.9 - C.eye.xyz; let l = length(him); let on = dot(e, him / l); let thin = 1.0 - 0.85 * C.bAt.w * smoothstep(l + 0.2, l - 0.4, on) * smoothstep(1.3, 0.6, length((e - him / l * on) * vec3<f32>(1.0, 0.62, 1.0)));
  let part = tongues(p); let a = 0.85 * exp(-p.air * 2.0) * smoothstep(0.0, 0.03, p.air) * smoothstep(0.03, 0.45, much) * thin * (1.0 - p.lie) * smoothstep(0.1, 0.35, p.broken) * smoothstep(0.2, 1.6, length(p.d)) * toEye(z) * mix(1.0, part, 0.8); if (z < 0.2 || a < 0.015) { return o; }
  let m = along(p.d); let turn = (w.h.z - 0.5) * 1.7; /* no two of them lie quite the same way: all in parallel they hung there as threads */ let dir = vec2<f32>(m.x * cos(turn) - m.y * sin(turn), m.x * sin(turn) + m.y * cos(turn)); let c = vec2<f32>(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0; let drawn = 1.0 + mix(1.3, 0.75, C.sun.w) * smoothstep(0.8, 4.0, length(vec2<f32>(dot(p.d, C.right.xyz), dot(p.d, C.up.xyz)))) * (0.25 + 0.75 * w.h.y); let at = vec2<f32>(dot(e, C.right.xyz), dot(e, C.up.xyz)) + dir * c.x * (r * drawn + 0.5 * m.z) + vec2<f32>(-dir.y, dir.x) * c.y * r * 1.1; o.at = vec4<f32>(at / vec2<f32>(C.right.w, C.up.w), 0.05, z); o.q = c;
  let thick = dusty(x); let form = billow(x); o.sun = reach(thick, 1.5) * form; o.s = vec4<f32>(dot(C.sun.xyz, C.right.xyz * dir.x + C.up.xyz * dir.y), dot(C.sun.xyz, C.up.xyz * dir.x - C.right.xyz * dir.y), glows(e), a); o.k = vec3<f32>(w.h.x * 40.0 + w.h.y * 9.0, (0.72 + 0.28 * exp(-much * 0.9 - thick * 0.35)) * mix(1.0, form, 0.5), drawn); return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let r = dot(o.q, o.q); if (r > 1.0) { discard; } let there = deepAt(o.at.xy * 2.0, C.back.xyz * -1.0); let gap = select(there - 1.0 / o.at.w, 1.0, there <= 0.0); if (gap <= 0.0) { discard; }
  // Dense in the middle, frayed, lighter where it looks at the sun, soft where it meets the ground or him.
  let q = vec3<f32>(o.q * vec2<f32>(1.1, 1.0 + 0.75 * o.k.z), o.k.x); let two = vec3<f32>(2.7, 2.7, 1.0); let n1 = 0.55 * noise(q) + 0.45 * noise(q * two + 3.0); let n2 = noise(q * vec3<f32>(9.0, 9.0, 1.0) + 11.0); let a = smoothstep(0.42, 0.78, (1.0 - r) * 0.60 + (n1 - 0.5) * 1.15 + (n2 - 0.5) * 0.55 + 0.12) * o.s.w * smoothstep(0.0, 0.10, gap); if (a < 0.01) { discard; }
  let q2 = q + vec3<f32>(o.s.xy * 0.34, 0.0); let lit = smoothstep(0.1, 0.95, 0.5 + 0.12 * dot(o.q, o.s.xy) + 1.0 * (n1 - 0.6 * noise(q2) - 0.4 * noise(q2 * two + 3.0))); let c = (o.sun * (0.03 + 0.68 * lit + 0.2 * (o.s.z - 0.35)) + C.skyC.xyz * (0.56 + 0.24 * lit) * o.k.y) * 0.62; return vec4<f32>(c * a, a); }`;
export const loose = common + pieces + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read> P: array<Grain>; @group(0) @binding(2) var<storage, read_write> Z: array<atomic<u32>>; @group(0) @binding(3) var<storage, read> X: array<u32>; @group(0) @binding(4) var<uniform> eye: vec4<f32>; @group(0) @binding(5) var<storage, read> Y: array<u32>; @group(0) @binding(6) var<storage, read_write> R: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (id.x >= X[3]) { return; } let who = X[id.x + 4u]; let p = P[who]; if (p.size <= 0.0 || p.lie > 0.95 || p.broken < 0.1) { return; } let many = max(pieces(p.x - eye.xyz) * clamp(7000.0 / f32(Y[3] + 1u), 0.35, 1.0), 4.0); let tag = u32(many * 32.0) << 21u; let n = u32(ceil(many / 8.0)); let k = atomicAdd(&Z[1], n * 8u) / 8u; for (var i = 0u; i < n; i++) { if (k + i + 4u < arrayLength(&Z)) { atomicStore(&Z[k + i + 4u], who | (i << 18u) | tag); } }
  if (p.air > 0.0 && p.air < 2.1 && rnd(who * 11u + 5u) < ${RAGS}) { let j = atomicAdd(&R[1], 1u); if (j < ${MOST_RAGS}u) { atomicStore(&R[j + 4u], who); } } }`;
// The cloud is drawn at half size, then laid over the picture.
// How far away the picture is at a place (0: sky): from our own picture, or from the depth of the game's.
export const own = /* wgsl */ `
@group(1) @binding(0) var X: texture_2d<f32>;
fn deepAt(q: vec2<f32>, ray: vec3<f32>) -> f32 { return textureLoad(X, vec2<i32>(q), 0).w; }`;
export const theirs = (slot = 1) => /* wgsl */ `
@group(${slot}) @binding(0) var X: texture_depth_2d;
fn deepAt(q: vec2<f32>, ray: vec3<f32>) -> f32 { let d = textureLoad(X, vec2<i32>(q / C.size.xy * vec2<f32>(textureDimensions(X))), 0); return select(C.skyC.w / (d + C.sunC.w) / max(-dot(ray, C.back.xyz), 1e-3), 0.0, d <= 0.0); }`;
export const cloud = deep => seen + deep + /* wgsl */ `
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32) -> O { var o: O; o.q = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0; o.at = vec4<f32>(o.q, 0.0, 1.0); return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let ray = normalize(o.q.x * C.right.w * C.right.xyz + o.q.y * C.up.w * C.up.xyz - C.back.xyz); let deep = deepAt(o.at.xy * 2.0, ray); let end = select(deep, 1e5, deep <= 0.0); let half = vec3<f32>(AN) * PUFF * 0.5 - 0.3; let a = (C.mid.xyz - half - C.eye.xyz) / ray; let b = (C.mid.xyz + half - C.eye.xyz) / ray; let lo = min(a, b); let hi = max(a, b); let t0 = max(max(lo.x, max(lo.y, lo.z)), 0.1); let t1 = min(min(hi.x, min(hi.y, hi.z)), end); if (t1 <= t0) { return vec4<f32>(0.0); }
  let size = vec3<f32>(AN) * PUFF; var first = -1.0; var end2 = -1.0; let hop = 0.6; let hops = i32(clamp(ceil((t1 - t0) / hop), 0.0, 64.0)); for (var i = 0; i <= hops; i++) { let s = min(t0 + f32(i) * hop, t1); if (textureSampleLevel(any3, W, (C.eye.xyz + ray * s) / size, 0.0).x > 0.0) { if (first < 0.0) { first = s; } end2 = s; } } if (first < 0.0) { return vec4<f32>(0.0); } first = max(first - hop, t0); end2 = min(end2 + hop, t1);
  let him = C.bAt.xyz + C.zen.xyz * 0.9 - C.eye.xyz; let far2 = dot(him, ray); let off = him - ray * far2; let tall = C.zen.xyz - ray * dot(C.zen.xyz, ray); let along = clamp(dot(off, tall) / max(dot(tall, tall), 0.05), -0.95, 0.85); let thin = C.bAt.w * smoothstep(1.35, 0.5, length(off - tall * along)); // between the camera and him, from the board to the helmet, the cloud is thinner, so he is never lost in it
  let n = 32; let d = max((end2 - first) / f32(n), 0.09); var t = first + d * hash(vec3<f32>(o.at.xy, C.mid.w)); var see = 1.0; var c = vec3<f32>(0.0); let f = dot(ray, C.sun.xyz); let phase = 0.56 + 0.5 * pow(max(f, 0.0), 4.0) + 0.35 * pow(max(f, 0.0), 24.0); 
  for (var i = 0; i < n; i++) { if (t > end2) { break; } let p = C.eye.xyz + ray * t; t += d; let v = textureSampleLevel(I, W, p / size, 0.0); if (v.w < 0.0008) { t += d; i++; continue; } let e = half - abs(p - C.mid.xyz); let q = (p + vec3<f32>(C.home.x, 0.0, C.home.z)) - v.xyz * 0.12; let big = noise(q * 1.45); let mid = noise(q * 3.7); /* billows of half a metre, torn by the two finest; what lies between read as cotton wool */ let fine = 0.56 * big + 0.16 * mid + select(0.14, 0.11 * noise(q * 19.0) + 0.17 * noise(q * 47.0), see > 0.3); let full = v.w / (1.0 + 0.35 * v.w); let rho = full * smoothstep(0.0, 1.8, min(e.x, min(e.y, e.z))) * smoothstep(0.38, 0.62, fine + min(v.w * 0.25, 0.09)) * 1.3 * C.eye.w * smoothstep(mix(0.6, 0.15, C.sun.w), mix(3.2, 1.3, C.sun.w), t) * (1.0 - thin * smoothstep(far2 + 0.3, far2 - 0.5, t)); let own = exp(-rho * d); var puffs = 1.0; if (see > 0.12) { puffs = clamp(0.9 + 2.9 * (0.56 * (big - noise((q + (C.sun.xyz + C.zen.xyz) * 0.17) * 1.45)) + 0.10 * (mid - noise((q + C.sun.xyz * 0.12) * 3.7))), 0.3, 1.5); } let shade = dusty(p) * (1.0 + C.zen.w); let sun = C.sunC.xyz * puffs * phase * (0.52 * exp(-shade * 1.2) + 0.48 * exp(-min(shade, 5.0) * 0.08)); let lit = (sun + C.skyC.xyz * (0.82 + 0.18 * exp(-shade * 0.8))) * 0.56; c += see * (1.0 - own) * lit; see *= own; if (see < 0.01) { break; } }
  return vec4<f32>(c, 1.0 - see); }`;
export const last = seen + /* wgsl */ `
@group(1) @binding(0) var X: texture_2d<f32>; @group(1) @binding(1) var Y: texture_2d<f32>; @group(1) @binding(2) var E: sampler;
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32) -> O { var o: O; o.q = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0; o.at = vec4<f32>(o.q, 0.0, 1.0); return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let c = textureLoad(X, vec2<i32>(o.at.xy), 0); let uv = o.at.xy / C.size.xy; let px = 1.0 / vec2<f32>(textureDimensions(Y)); var s = vec4<f32>(0.0); for (var i = 0; i < 4; i++) { s += textureSampleLevel(Y, E, uv + (vec2<f32>(f32(i & 1), f32(i >> 1)) - 0.5) * 1.6 * px, 0.0) * 0.25; } let g = hash(vec3<f32>(o.at.xy, C.mid.w)) - 0.5; return vec4<f32>(grade(c.rgb * (1.0 - s.a) + s.rgb) + g * 0.006, 1.0); }`;
export const heaven = seen + /* wgsl */ `
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32) -> O { var o: O; o.q = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0; o.at = vec4<f32>(o.q, 0.0, 1.0); return o; }
@fragment fn fs(o: O) -> @location(0) vec4<f32> { return vec4<f32>(sky(normalize(o.q.x * C.right.w * C.right.xyz + o.q.y * C.up.w * C.up.xyz - C.back.xyz)), 1e5); }`;

export const move = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim; @group(0) @binding(1) var<storage, read_write> P: array<Grain>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (id.x >= S.n.x) { return; } P[id.x].x -= S.sky.xyz; }`;
// The finished cloud laid over the crumbs, for the game's picture.
export const over = seen + /* wgsl */ `
@group(1) @binding(0) var Y: texture_2d<f32>; @group(1) @binding(1) var E: sampler;
@vertex fn vs(@builtin(vertex_index) v: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> { let uv = at.xy / C.size.xy; let px = 1.0 / vec2<f32>(textureDimensions(Y)); var s = vec4<f32>(0.0); for (var i = 0; i < 4; i++) { s += textureSampleLevel(Y, E, uv + (vec2<f32>(f32(i & 1), f32(i >> 1)) - 0.5) * 1.6 * px, 0.0) * 0.25; } return s; }`;
