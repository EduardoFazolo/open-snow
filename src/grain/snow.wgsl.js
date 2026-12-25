// Snow as matter: grains that carry mass, stick when pressed and break when pulled. Plain WGSL without any engine, so the same text runs
// in the browser and, one day, in a native program. All lengths in grid cells, all movement in cells per step.
// Method: material points (Hu 2018): grains hand their movement and their push to a grid, the grid moves them back. Every grain remembers how it is
// squeezed and bent, and gives way for good where snow would. No matrix decompositions, so a step is cheap.
export const CRUMBS = 16; // small pieces drawn for every grain that has come loose
export const common = /* wgsl */ `
struct Sim { n: vec4<u32>, g: vec4<f32>, stuff: vec4<f32>, more: vec4<f32>, hand: array<vec4<f32>, 8>, last: vec4<f32> }; // hand: centre + radius, then movement + kind (0 off, 1 pushes, 2 holds)
// wx, wy, wz: how far it is from where it lay. packed: how dense the snow is when nothing presses on it (1 = as it fell). a, b, c: how the movement changes round the grain. s, t: the bend it holds elastically; press: the squeeze (minus) or pull (plus)
struct Grain { x: vec3<f32>, packed: f32, d: vec3<f32>, dense: f32, a: vec3<f32>, wx: f32, b: vec3<f32>, wy: f32, c: vec3<f32>, wz: f32, s: vec3<f32>, press: f32, t: vec3<f32>, spare: f32 };
const FIX = 1048576.0;
fn at(c: vec3<i32>, n: vec4<u32>) -> i32 { return c.x + i32(n.x) * (c.z + i32(n.z) * c.y); }
fn block(c: vec3<i32>, n: vec4<u32>) -> u32 { let b = vec3<u32>(c) / 4u; let m = n.xyz / 4u; return b.x + m.x * (b.z + m.z * b.y); }
fn weights(f: vec3<f32>) -> array<vec3<f32>, 3> { let q = f - 0.5; return array<vec3<f32>, 3>(0.5 * (0.5 - q) * (0.5 - q), 0.75 - q * q, 0.5 * (0.5 + q) * (0.5 + q)); }
`;
export const toGrid = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> P: array<Grain>;
@group(0) @binding(2) var<storage, read_write> G: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read> L: array<u32>; // who is awake: count first, then the grains; the top bit marks neighbours that lie still
@group(0) @binding(4) var<storage, read> A: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= L[3]) { return; } let who = L[id.x + 4u]; let still = (who >> 31u) == 1u; let p = P[who & 0x7fffffffu]; let base = vec3<i32>(floor(p.x)); let w = weights(p.x - floor(p.x));
  // squeezed snow does not spring back: it returns only a part of the push
  let open = p.a.x + p.b.y + p.c.z; let k3 = S.stuff.x * p.press * (1.0 - S.last.y * step(p.press, 0.0) * smoothstep(0.0, 0.002, open)); let g2 = 2.0 * S.stuff.y; // the push of the snow itself, per mass
  let T = mat3x3<f32>(vec3<f32>(k3 + g2 * p.s.x, g2 * p.t.x, g2 * p.t.y), vec3<f32>(g2 * p.t.x, k3 + g2 * p.s.y, g2 * p.t.z), vec3<f32>(g2 * p.t.y, g2 * p.t.z, k3 + g2 * p.s.z));
  let R = mat3x3<f32>(p.a, p.b, p.c); let D = R - (T + S.g.z * 0.5 * (R + transpose(R)) * min(p.packed, 1.0)) * 4.0;
  for (var y = 0; y < 3; y++) { for (var z = 0; z < 3; z++) { for (var x = 0; x < 3; x++) {
    let k = w[x].x * w[y].y * w[z].z; let c = base + vec3<i32>(x, y, z) - 1; if (still && A[block(c, S.n)] < 2u) { continue; } let m = k * (p.d + D * (vec3<f32>(c) + 0.5 - p.x)); let i = 4 * at(c, S.n);
    atomicAdd(&G[i], i32(m.x * FIX)); atomicAdd(&G[i + 1], i32(m.y * FIX)); atomicAdd(&G[i + 2], i32(m.z * FIX)); atomicAdd(&G[i + 3], i32(k * FIX));
  } } }
}`;
export const onGrid = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> G: array<i32>;
@group(0) @binding(2) var<storage, read_write> V: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> B: array<u32>; // the blocks of 4 x 4 x 4 cells in use, three numbers for the dispatch and a spare first
@group(0) @binding(4) var<storage, read> A: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3<u32>, @builtin(local_invocation_index) l: u32) {
  let b = B[g.x + 4u]; let m4 = S.n.xyz / 4u; let q = vec3<u32>(b % m4.x, b / (m4.x * m4.z), (b / m4.x) % m4.z) * 4u + vec3<u32>(l & 3u, (l >> 4u) & 3u, (l >> 2u) & 3u);
  let i = q.x + S.n.x * (q.z + S.n.z * q.y);
  let raw = vec4<f32>(f32(G[4 * i]), f32(G[4 * i + 1]), f32(G[4 * i + 2]), f32(G[4 * i + 3])) / FIX;
  if (A[b] < 2u) { V[i] = vec4<f32>(vec3<f32>(0.0), V[i].w); G[4 * i] = 0; G[4 * i + 1] = 0; G[4 * i + 2] = 0; G[4 * i + 3] = 0; return; }
  if (raw.w < 1e-4) { V[i] = vec4<f32>(0.0); if (raw.w != 0.0) { G[4 * i] = 0; G[4 * i + 1] = 0; G[4 * i + 2] = 0; G[4 * i + 3] = 0; } return; }
  G[4 * i] = 0; G[4 * i + 1] = 0; G[4 * i + 2] = 0; G[4 * i + 3] = 0;
  var d = raw.xyz / raw.w; d.y -= S.g.x; let c = vec3<f32>(f32(i % S.n.x), f32(i / (S.n.x * S.n.z)), f32((i / S.n.x) % S.n.z)) + 0.5; let hi = vec3<f32>(S.n.xyz);
  for (var k = 0; k < 4; k++) { let h = S.hand[2 * k]; let m = S.hand[2 * k + 1]; if (m.w < 0.5) { continue; }
    let e = c - h.xyz; let r = length(e); if (r > h.w) { continue; }
    if (m.w > 1.5) { d = m.xyz - e * (m.w - 2.0) * 0.0023; } else { let n = e / max(r, 0.001); let rel = d - m.xyz; let into = dot(rel, n); if (into < 0.0) { let slip = rel - n * into; let l = length(slip); d = m.xyz + slip * max(1.0 + S.g.y * into / max(l, 1e-6), 0.0); } } }
  if (c.y < 3.0) { d = vec3<f32>(0.0); } // the old firm snow below
  if (c.x < 3.0) { d.x = max(d.x, 0.0); } if (c.x > hi.x - 3.0) { d.x = min(d.x, 0.0); }
  if (c.z < 3.0) { d.z = max(d.z, 0.0); } if (c.z > hi.z - 3.0) { d.z = min(d.z, 0.0); } if (c.y > hi.y - 3.0) { d.y = min(d.y, 0.0); }
  V[i] = vec4<f32>(d, raw.w / S.g.w);
}`;
export const toGrains = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> P: array<Grain>;
@group(0) @binding(2) var<storage, read> V: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> L: array<u32>;
@group(0) @binding(4) var<storage, read_write> M: array<atomic<u32>>; // which blocks move
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= L[3]) { return; } let who = L[id.x + 4u]; if ((who >> 31u) == 1u) { return; } var p = P[who]; let base = vec3<i32>(floor(p.x)); let w = weights(p.x - floor(p.x));
  var d = vec4<f32>(0.0); var B = mat3x3<f32>();
  for (var y = 0; y < 3; y++) { for (var z = 0; z < 3; z++) { for (var x = 0; x < 3; x++) {
    let c = base + vec3<i32>(x, y, z) - 1; let v = V[at(c, S.n)]; let o = vec3<f32>(c) + 0.5 - p.x; let k = w[x].x * w[y].y * w[z].z; let q = k * v;
    d += q; B += mat3x3<f32>(q.xyz * o.x, q.xyz * o.y, q.xyz * o.z);
  } } }
  // Snow in a closed hand is one firm piece with a ragged edge: a grain is either held or it drops, nothing slides off slowly.
  var held = 0.0; var firm = false; var drops = false; var hers = vec3<f32>(0.0); let ragged = 1.6 * fract(f32(who) * 0.61803399) - 0.8;
  for (var k = 0; k < 4; k++) { let h = S.hand[2 * k]; let m = S.hand[2 * k + 1]; if (m.w < 1.5) { continue; } let far = length(p.x - h.xyz);
    if (far < h.w + 2.5) { held = 1.0; if (m.w < 2.001) { if (far < h.w + ragged) { firm = true; hers = m.xyz; } else if (d.w < 0.5) { drops = true; } } } }
  let before = p.d; if (firm) { d = vec4<f32>(hers, d.w); B = mat3x3<f32>(); } else if (drops) { d.y = min(d.y, before.y - S.g.x); }
  let D = B * 4.0; p.d = clamp(d.xyz, vec3<f32>(-0.5), vec3<f32>(0.5)); if (!firm && !drops) { p.d *= 1.0 - 0.05 * (1.0 - smoothstep(0.0027, 0.01, length(p.d))) * min(d.w, 1.0); }
  // Snow that still lies where it fell does not travel in waves: below a slow walk it sticks to its place. Snow that has been moved is free, or a lump would float.
  p.d *= 1.0 - S.last.x * (1.0 - held) * smoothstep(0.0003, 0.003, -p.press) * (1.0 - 0.7 * p.spare) * (1.0 - smoothstep(0.5, 2.0, length(vec3<f32>(p.wx, p.wy, p.wz)))) * (1.0 - smoothstep(S.last.z, 3.0 * S.last.z, length(p.d)));
  p.x = clamp(p.x + p.d, vec3<f32>(2.5), vec3<f32>(S.n.xyz) - 2.5);
  p.a = D[0]; p.b = D[1]; p.c = D[2]; p.dense = d.w; p.wx += p.d.x; p.wy += p.d.y; p.wz += p.d.z;
  // the bend it already holds turns with it, then takes the new bend
  if (dot(p.d, p.d) > S.more.w * S.more.w) { atomicStore(&M[block(vec3<i32>(floor(p.x)), S.n)], 1u); }
  let t = D[0][0] + D[1][1] + D[2][2]; let W = 0.5 * (D - transpose(D)); let H = mat3x3<f32>(vec3<f32>(p.s.x, p.t.x, p.t.y), vec3<f32>(p.t.x, p.s.y, p.t.z), vec3<f32>(p.t.y, p.t.z, p.s.z));
  var E = H + W * H - H * W + 0.5 * (D + transpose(D)); let third = (E[0][0] + E[1][1] + E[2][2]) / 3.0; E[0][0] -= third; E[1][1] -= third; E[2][2] -= third;
  // What snow does not hold gives way for good: pressed too hard it collapses and gets harder, torn or sheared apart it loses its bonds and is loose powder.
  var e = p.press + t; let hard = max(p.packed - 1.0, 0.0); let bond = smoothstep(0.7, 1.0, p.packed); var broke = 0.0;
  let most = min(S.stuff.z * exp(min(S.stuff.w * hard, 5.0)) * bond / S.stuff.x, mix(0.035, 0.12, smoothstep(3.0, 4.5, d.w))); // it never stores more than a few percent, or a ball would burst when let go
  let pull = S.more.y * (0.06 + S.more.z * hard) * bond / S.stuff.x;
  if (e < -most) { p.packed *= 1.0 + min(-most - e, 0.2); broke = -most - e; e = -most; } else if (e > pull) { broke = 4.0 * (e - pull); p.packed = max(p.packed - 6.0 * (e - pull), min(p.packed, 0.85)) * (1.0 - min(e - pull, 0.2)); e = 0.0; }
  let much = sqrt(dot(E[0], E[0]) + dot(E[1], E[1]) + dot(E[2], E[2])) + 1e-9; let hold = (S.more.x * max(-e, 0.0) * S.stuff.x + S.more.y * (0.08 + S.more.z * hard) * bond) / (2.0 * S.stuff.y);
  if (much > hold) { broke += much - hold; p.packed = max(p.packed - 0.6 * (much - hold) * step(-e, 0.5 * most), min(p.packed, 0.85)); }
  p.packed = clamp(p.packed, 0.2, 5.0); p.press = max(e, -0.3); p.spare = clamp(p.spare + 3.0 * max(broke - 0.0015, 0.0), 0.0, 1.0); // how broken up it is
  E *= min(hold / much, 1.0) * (1.0 - S.last.w * smoothstep(0.0005, 0.003, length(p.d))); p.s = vec3<f32>(E[0][0], E[1][1], E[2][2]); p.t = vec3<f32>(E[0][1], E[0][2], E[1][2]); P[who] = p;
}`;

// Once a picture: which blocks are awake (something moves in them or beside them, or a hand is near), and the lists of blocks and grains that follow.
export const wake = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> M: array<u32>;
@group(0) @binding(2) var<storage, read_write> T: array<u32>; // pictures left before it sleeps
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let m = S.n.xyz / 4u; let i = id.x; if (i >= m.x * m.y * m.z) { return; }
  let mid = vec3<f32>(f32(i % m.x), f32(i / (m.x * m.z)), f32((i / m.x) % m.z)) * 4.0 + 2.0; var on = M[i] > 0u; M[i] = 0u;
  for (var k = 0; k < 4; k++) { let h = S.hand[2 * k]; if (S.hand[2 * k + 1].w > 0.5 && length(max(abs(mid - h.xyz) - 2.0, vec3<f32>(0.0))) < h.w + 1.0) { on = true; } }
  if (on) { T[i] = 12u; } else if (T[i] > 0u) { T[i] -= 1u; }
}`;
export const spread = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> T: array<u32>;
@group(0) @binding(2) var<storage, read_write> A: array<u32>;
@group(0) @binding(3) var<storage, read_write> B: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let m = vec3<i32>(S.n.xyz / 4u); let i = i32(id.x); if (i >= m.x * m.y * m.z) { return; } let c = vec3<i32>(i % m.x, i / (m.x * m.z), (i / m.x) % m.z); var a = 0u;
  for (var z = -2; z <= 2; z++) { for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let q = c + vec3<i32>(x, y, z); if (any(q < vec3<i32>(0)) || any(q >= m)) { continue; }
    if (T[q.x + m.x * (q.z + m.z * q.y)] > 0u) { a = max(a, select(1u, 2u, max(abs(x), max(abs(y), abs(z))) < 2)); } } } }
  A[i] = a; if (a > 0u) { B[atomicAdd(&B[0], 1u) + 4u] = u32(i); }
}`.replace('B[atomicAdd(&B[0], 1u) + 4u] = u32(i);', 'atomicStore(&B[atomicAdd(&B[0], 1u) + 4u], u32(i));');
export const gather = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> P: array<Grain>;
@group(0) @binding(2) var<storage, read> A: array<u32>;
@group(0) @binding(3) var<storage, read_write> L: array<atomic<u32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= S.n.w) { return; } let a = A[block(vec3<i32>(floor(P[id.x].x)), S.n)]; if (a == 0u) { return; }
  let k = atomicAdd(&L[3], 1u); atomicStore(&L[k + 4u], id.x | select(0x80000000u, 0u, a == 2u)); if (k % 64u == 0u) { atomicAdd(&L[0], 1u); }
}`;
export const loose = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> P: array<Grain>;
@group(0) @binding(2) var<storage, read> V: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> Z: array<atomic<u32>>; // numbers for the draw call first, then the grains
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= S.n.w) { return; } let p = P[id.x]; if (p.spare < 0.12 || dot(vec3<f32>(p.wx, p.wy, p.wz), vec3<f32>(p.wx, p.wy, p.wz)) < 0.2) { return; }
  let c = vec3<i32>(floor(p.x)); let hi = vec3<i32>(S.n.xyz) - 1; var least = 9.0;
  for (var k = 0; k < 6; k++) { var o = vec3<i32>(0); o[k / 2] = select(-2, 2, (k & 1) == 0); least = min(least, V[at(clamp(c + o, vec3<i32>(0), hi), S.n)].w); }
  if (least > 0.8) { return; } let k = atomicAdd(&Z[1], CRUMBSu) / CRUMBSu; atomicStore(&Z[k + 4u], id.x);
}`.replaceAll('CRUMBS', CRUMBS);
// The snow as one body for the eye: a field twice as fine as the grid. Untouched and pressed snow is smooth, broken snow shows its crumbs.
export const splat = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> P: array<Grain>;
@group(0) @binding(2) var<storage, read_write> F: array<atomic<i32>>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= S.n.w) { return; } let p = P[id.x]; let y = p.x * 2.0; let base = vec3<i32>(floor(y)); let n = S.n * 2u;
  let moved = smoothstep(0.3, 1.0, length(vec3<f32>(p.wx, p.wy, p.wz))); let broken = moved * p.spare * (1.0 - 0.6 * smoothstep(2.0, 3.2, p.dense)); let own = mix(1.0, 0.25 + 1.5 * fract(f32(id.x) * 0.61803399), broken); // no two grains weigh the same: that makes the clods, and they travel with the snow
  let wide = moved > 0.5; let lo = select(-1, -2, wide); let up = -lo; let f = y - floor(y) - 0.5; var w: array<vec3<f32>, 5>; var sum = vec3<f32>(0.0);
  for (var a = lo; a <= up; a++) { let u = abs(vec3<f32>(f32(a)) - f) / select(1.0, 1.45, wide); let k = select(0.5 * max(1.5 - u, vec3<f32>(0.0)) * max(1.5 - u, vec3<f32>(0.0)), 0.75 - u * u, u < vec3<f32>(0.5)); w[a + 2] = k; sum += k; }
  for (var a = lo; a <= up; a++) { for (var b = lo; b <= up; b++) { for (var c = lo; c <= up; c++) { let k = w[c + 2].x * w[a + 2].y * w[b + 2].z / (sum.x * sum.y * sum.z) * 4096.0 * own; if (k < 0.5) { continue; } let i = 6 * at(base + vec3<i32>(c, a, b), n);
    atomicAdd(&F[i], i32(k)); if (moved <= 0.0) { continue; } atomicAdd(&F[i + 1], i32(k * broken)); atomicAdd(&F[i + 2], i32(k * moved)); let go = vec3<i32>(vec3<f32>(p.wx, p.wy, p.wz) * k * moved * 0.25); atomicAdd(&F[i + 3], go.x); atomicAdd(&F[i + 4], go.y); atomicAdd(&F[i + 5], go.z); } } }
}`;
export const body = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read_write> F: array<i32>;
@group(0) @binding(2) var<storage, read> V: array<vec4<f32>>;
@group(0) @binding(3) var O: texture_storage_3d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> Q: array<f32>; // height of the snow as it lay
@group(0) @binding(5) var J: texture_storage_3d<rgba16float, write>; // how far the snow here has travelled
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let i = 6 * at(vec3<i32>(id), S.n * 2u); let m = f32(F[i]) / 4096.0; let broken = f32(F[i + 1]) / 4096.0 / max(m, 0.02); let moved = f32(F[i + 2]) / 4096.0 / max(m, 0.002); textureStore(J, id, vec4<f32>(vec3<f32>(f32(F[i + 3]), f32(F[i + 4]), f32(F[i + 5])) * 4.0 / max(f32(F[i + 2]), 1.0), 0.0)); for (var k = 0; k < 6; k++) { F[i + k] = 0; }
  let q = (vec3<f32>(id) + 0.5) * 0.5 - 0.5; let c = vec3<i32>(floor(q)); let f = q - floor(q); var big = 0.0; let hi = vec3<i32>(S.n.xyz) - 1;
  for (var k = 0; k < 8; k++) { let o = vec3<i32>(k & 1, (k >> 1) & 1, k >> 2); let w = mix(1.0 - f, f, vec3<f32>(o)); big += w.x * w.y * w.z * V[at(clamp(c + o, vec3<i32>(0), hi), S.n)].w; }
  var h = 0.0; for (var k = 0; k < 4; k++) { let o = vec2<i32>(k & 1, k >> 1); let w = mix(1.0 - f.xz, f.xz, vec2<f32>(o)); let g = clamp(c.xz + o, vec2<i32>(0), hi.xz); h += w.x * w.y * Q[g.x + i32(S.n.x) * g.y]; }
  let lay = select(clamp(h - q.y, -1.5, 2.5), 0.0, h - q.y < -2.0); let still = (1.0 - smoothstep(0.05, 0.5, moved)) * (1.0 - smoothstep(0.25, 0.5, clamp(lay, 0.0, 1.0) - big)); // where nothing has left its place the snow is exactly the ground it was
  let fine = m * 8.0 / S.g.w; textureStore(O, id, vec4<f32>(mix(mix(big, mix(big, fine, 0.8), broken), lay, still), broken, 0.0, 0.0));
}`;
export const air = common + /* wgsl */ `
@group(0) @binding(0) var<uniform> S: Sim;
@group(0) @binding(1) var<storage, read> V: array<vec4<f32>>;
@group(0) @binding(2) var O: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (any(id >= S.n.xyz / 4u)) { return; } var most = 0.0; let lo = vec3<i32>(id) * 4 - 1;
  for (var y = 0; y < 6; y++) { for (var z = 0; z < 6; z++) { for (var x = 0; x < 6; x++) { most = max(most, V[at(clamp(lo + vec3<i32>(x, y, z), vec3<i32>(0), vec3<i32>(S.n.xyz) - 1), S.n)].w); } } }
  textureStore(O, id, vec4<f32>(most, 0.0, 0.0, 0.0));
}`;
// Drawn by walking along the sight line into the field. Round the box the same snow goes on as a plain surface.
const seen = /* wgsl */ `
struct View { right: vec4<f32>, up: vec4<f32>, back: vec4<f32>, sun: vec4<f32>, eye: vec4<f32>, size: vec4<f32>, hand: vec4<f32> };
@group(0) @binding(0) var<uniform> C: View; @group(0) @binding(1) var F: texture_3d<f32>; @group(0) @binding(2) var L: sampler; @group(0) @binding(3) var H: texture_3d<f32>; @group(0) @binding(4) var J: texture_3d<f32>;
fn top(p: vec2<f32>) -> f32 { let far = smoothstep(60.0, 220.0, length(p - 32.0)); return C.size.w + 1.3 * sin(p.x * 0.11) * cos(p.y * 0.09) + 0.5 * sin(p.y * 0.27 + p.x * 0.1) + far * 5.0 * sin(p.x * 0.021 + 1.0) * cos(p.y * 0.017); }
fn field(p: vec3<f32>) -> f32 { let e = min(p.xz, C.size.xz - p.xz); let k = smoothstep(4.0, 6.5, min(e.x, e.y)); if (p.y < 3.4) { return 1.0; }
  if (k >= 1.0) { return textureSampleLevel(F, L, p / C.size.xyz, 0.0).x; } let g = clamp(top(p.xz) - p.y + 0.5, -1.5, 2.5); if (k <= 0.0) { return g; } return mix(g, textureSampleLevel(F, L, p / C.size.xyz, 0.0).x, k); }
fn skip(p: vec3<f32>, ray: vec3<f32>) -> f32 { // how far there is nothing but air
  let b = floor(p / 4.0); if (any(b < vec3<f32>(0.0)) || any(b >= C.size.xyz / 4.0) || textureLoad(H, vec3<i32>(b), 0).x > 0.06) { return 0.0; }
  let e = (b * 4.0 + select(vec3<f32>(0.0), vec3<f32>(4.0), ray > vec3<f32>(0.0)) - p) / (ray + vec3<f32>(1e-6)); return min(e.x, min(e.y, e.z)) + 0.02; }
fn hash(p: vec3<f32>) -> f32 { let q = fract(p * vec3<f32>(0.1031, 0.1030, 0.0973)); let r = q + dot(q, q.yzx + 33.33); return fract((r.x + r.y) * r.z); }
fn noise(p: vec3<f32>) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); var s = 0.0; for (var k = 0; k < 8; k++) { let o = vec3<f32>(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2)); let w = mix(1.0 - u, u, o); s += w.x * w.y * w.z * hash(i + o); } return s; }
fn grade(c: vec3<f32>) -> vec4<f32> { let x = c * 0.92; let y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return vec4<f32>(pow(clamp(y, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(0.4545)), 1.0); }
fn ball(p: vec3<f32>, ray: vec3<f32>) -> f32 { if (C.hand.w <= 0.0) { return 1e9; } let o = p - C.hand.xyz; let b = dot(o, ray); let q = b * b - dot(o, o) + C.hand.w * C.hand.w; if (q < 0.0) { return 1e9; } let t = -b - sqrt(q); return select(1e9, t, t > 0.0); }
fn light(n: vec3<f32>, thick: f32, open: f32) -> vec3<f32> { let face = dot(n, C.sun.xyz); let sun = vec3<f32>(1.0, 0.92, 0.80) * 2.5 * clamp((face + 0.12) / 1.12, 0.0, 1.0) * exp(-thick * vec3<f32>(2.1, 1.9, 1.7));
  let up = 0.55 + 0.45 * n.y; let blue = vec3<f32>(0.30, 0.44, 0.70) * 0.92 * up * mix(0.55, 1.0, open) + vec3<f32>(0.17, 0.19, 0.22) * (1.0 - open) * 0.6 + vec3<f32>(0.27, 0.30, 0.36) * (1.0 - up); return (sun + blue) * 0.47 * mix(0.82, 1.0, open); }
`;
export const draw = seen + /* wgsl */ `
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32> };
struct Out { @location(0) c: vec4<f32>, @builtin(frag_depth) z: f32 };
@vertex fn vs(@builtin(vertex_index) v: u32) -> O { var o: O; o.q = vec2<f32>(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0; o.at = vec4<f32>(o.q, 0.0, 1.0); return o; }
@fragment fn fs(o: O) -> Out {
  let ray = normalize(o.q.x * C.right.w * C.right.xyz + o.q.y * C.up.w * C.up.xyz - C.back.xyz); let sky = mix(vec3<f32>(0.50, 0.66, 0.88), vec3<f32>(0.16, 0.33, 0.68), clamp(ray.y * 2.0, 0.0, 1.0));
  if (ray.y > 0.02 && C.eye.y > C.size.y) { return Out(grade(sky), 0.9999); }
  var t = max((C.size.y - C.eye.y) / ray.y, 0.0); var last = t; var hit = false; var p = C.eye.xyz; let start = hash(vec3<f32>(o.at.xy, 1.0));
  t += start * 0.4; let palm = ball(C.eye.xyz, ray);
  for (var i = 0; i < 110; i++) { p = C.eye.xyz + ray * t; let edge = min(min(p.x, p.z), min(C.size.x - p.x, C.size.z - p.z)); let air = p.y - top(p.xz);
    if (edge < 6.5) { if (air < 0.0 && edge < 4.0) { hit = true; break; } if (edge < 3.0) { last = t; t += max(0.3, air * 0.8); if (t > 900.0) { break; } continue; } }
    else { let far = skip(p, ray); if (far > 0.0) { last = t; t += far; continue; } }
    if (field(p) > 0.5) { hit = true; break; } last = t; t += 0.7; }
  if (palm < t) { let n = normalize(C.eye.xyz + ray * palm - C.hand.xyz); return Out(grade(vec3<f32>(0.035, 0.06, 0.10) * (0.7 + 0.5 * n.y) + vec3<f32>(0.11, 0.12, 0.14) * max(dot(n, C.sun.xyz), 0.0)), palm / 1000.0); }
  if (!hit) { return Out(grade(select(vec3<f32>(0.50, 0.66, 0.88), sky, ray.y > 0.0)), 0.9999); }
  let rim = min(min(p.x, p.z), min(C.size.x - p.x, C.size.z - p.z)); let plain = rim < 3.5; var b = t; var n = vec3<f32>(0.0, 1.0, 0.0);
  if (plain) { b += (top(p.xz) - p.y) / min(ray.y, -0.02) * 0.9; b = clamp(b, last, t); p = C.eye.xyz + ray * b; let y = top(p.xz); n = normalize(vec3<f32>(y - top(p.xz + vec2<f32>(0.6, 0.0)), 0.6, y - top(p.xz + vec2<f32>(0.0, 0.6)))); }
  else { var a = last; for (var i = 0; i < 5; i++) { let m = 0.5 * (a + b); if (field(C.eye.xyz + ray * m) > 0.5) { b = m; } else { a = m; } } p = C.eye.xyz + ray * b; let h = 0.42; let k = vec2<f32>(1.0, -1.0); // four looks instead of six
    n = -normalize(k.xyy * field(p + k.xyy * h) + k.yyx * field(p + k.yyx * h) + k.yxy * field(p + k.yxy * h) + k.xxx * field(p + k.xxx * h) + vec3<f32>(0.0, -1e-4, 0.0)); }
  let near = 1.0 - smoothstep(55.0, 100.0, b);
  let rough = textureSampleLevel(F, L, p / C.size.xyz, 0.0).y * step(0.0, min(min(p.x, p.z), min(C.size.x - p.x, C.size.z - p.z))); if (near > 0.0) { var home = p; var whole = 1.0; if (!plain) { let j = textureSampleLevel(J, L, p / C.size.xyz, 0.0).xyz; let j2 = textureSampleLevel(J, L, (p + vec3<f32>(0.9, 0.9, -0.9)) / C.size.xyz, 0.0).xyz; home = p - j; whole = 1.0 - smoothstep(0.3, 1.2, length(j2 - j)); } // the texture belongs to the snow and travels with it; where the snow is mixed up there is none to carry
    let q = home * mix(1.6, 2.6, rough); let e = 0.2; let n0 = noise(q); var g = (vec3<f32>(noise(q + vec3<f32>(e, 0.0, 0.0)), noise(q + vec3<f32>(0.0, e, 0.0)), noise(q + vec3<f32>(0.0, 0.0, e))) - n0) * (0.05 + 0.17 * rough) * whole / e;
    if (rough > 0.05) { let u = home * 8.0; let u0 = noise(u); g += (vec3<f32>(noise(u + vec3<f32>(e, 0.0, 0.0)), noise(u + vec3<f32>(0.0, e, 0.0)), noise(u + vec3<f32>(0.0, 0.0, e))) - u0) * 0.2 * rough * whole / e; } n = normalize(n - near * g); }
  var thick = select(0.0, 4.0, ball(p + n * 0.4, C.sun.xyz) < 1e8); var s = 0.5 + 0.5 * start; for (var i = 0; i < 44; i++) { let x = p + n * 0.35 + C.sun.xyz * s; if (x.y > C.size.y) { break; }
    if (any(x.xz < vec2<f32>(4.0)) || any(x.xz > C.size.xz - 4.0)) { let u = (vec2<f32>(4.0) - x.xz) / C.sun.xz; let v = (C.size.xz - 4.0 - x.xz) / C.sun.xz; let into = max(min(u.x, v.x), min(u.y, v.y)); let gone = min(max(u.x, v.x), max(u.y, v.y)); if (into <= 0.0 || gone < into) { break; } s += into + 0.05; continue; }
    let far = skip(x, C.sun.xyz); if (far > 0.0) { s += far; continue; }
    let d = 0.5 + s * 0.09; thick += d * smoothstep(0.25, 0.75, field(x)); s += d; if (thick > 4.0) { break; } }
  var open = 0.0; if (plain) { open = 1.0; } else { for (var i = 1; i <= 5; i++) { let r = f32(i * i) * 0.42; open += (1.0 - smoothstep(0.2, 0.9, field(p + normalize(n + vec3<f32>(0.0, 0.5, 0.0)) * r))) * 0.2; } }
  let far = 1.0 - exp(-b / 520.0); return Out(grade(mix(light(n, thick, open), vec3<f32>(0.50, 0.66, 0.88), far)), min(b / 1000.0, 0.99)); }
`;
// The crumbs: every loose grain is a handful of small pieces that travel with it.
export const crumbs = common + seen.replaceAll('@group(0)', '@group(1)') + /* wgsl */ `
@group(0) @binding(0) var<storage, read> P: array<Grain>; @group(0) @binding(1) var<storage, read> Z: array<u32>;
struct O { @builtin(position) at: vec4<f32>, @location(0) q: vec2<f32>, @location(1) @interpolate(flat) n: vec3<f32>, @location(2) @interpolate(flat) k: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> O {
  let who = Z[i / CRUMBSu + 4u]; let p = P[who]; let a = f32(who % 8191u); let b = f32(i % CRUMBSu); let h = vec3<f32>(hash(vec3<f32>(a, b, 1.0)), hash(vec3<f32>(a, b, 2.0)), hash(vec3<f32>(a, b, 3.0)));
  let size = hash(vec3<f32>(a, b, 4.0)); let x = p.x + (h - 0.5) * 1.7; var r = (0.028 + 0.075 * pow(size, 6.0)) * smoothstep(0.1, 0.4, p.spare);
  let e = x - C.eye.xyz; let z = -dot(e, C.back.xyz); var o: O; o.q = vec2<f32>(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  let g = vec3<f32>(field(x + vec3<f32>(0.8, 0.0, 0.0)) - field(x - vec3<f32>(0.8, 0.0, 0.0)), field(x + vec3<f32>(0.0, 0.8, 0.0)) - field(x - vec3<f32>(0.0, 0.8, 0.0)), field(x + vec3<f32>(0.0, 0.0, 0.8)) - field(x - vec3<f32>(0.0, 0.0, 0.8)));
  let here = field(x); r *= (1.0 - smoothstep(0.55, 0.85, here)) * (1.0 - (1.0 - smoothstep(0.15, 0.4, here)) * smoothstep(0.35, 0.55, field(p.x))); r = max(r, 0.55 * z * C.up.w / C.back.w) * step(0.012, r); if (z < 1.0) { r = 0.0; } // a piece of a clod lies on it and does not hover beside it
   let q = (vec2<f32>(dot(e, C.right.xyz), dot(e, C.up.xyz)) + o.q * r) / vec2<f32>(C.right.w, C.up.w);
  o.at = vec4<f32>(q, (length(e) - 0.35) / 1000.0 * z, z); o.n = normalize(-g / max(length(g), 0.15) + (h.yzx - 0.5) * 0.5 + vec3<f32>(0.0, 0.1, 0.0));
  var thick = select(0.0, 4.0, ball(x, C.sun.xyz) < 1e8); for (var s = 1.6; s < 26.0; s *= 1.5) { thick += 0.22 * s * smoothstep(0.45, 0.9, field(x + o.n * 0.7 + C.sun.xyz * s)); } o.k = vec2<f32>(thick, clamp(1.15 - field(x + vec3<f32>(0.0, 1.0, 0.0)), 0.6, 1.0)); return o; } // light reaches a small piece from all round: never dark like dirt
@fragment fn fs(o: O) -> @location(0) vec4<f32> { let r = dot(o.q, o.q); if (r > 1.0) { discard; } let n = normalize(o.n + 0.3 * (o.q.x * C.right.xyz + o.q.y * C.up.xyz + sqrt(1.0 - r) * C.back.xyz)); return grade(light(n, o.k.x, o.k.y)); }
`.replaceAll('CRUMBS', CRUMBS);
