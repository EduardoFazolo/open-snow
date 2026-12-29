import * as THREE from 'three/webgpu';
import { wgslFn, sampler, texture3D, property, float, vec2, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { Look, LOOK, NEAR, WIDE } from './look.js';
// A trial: snow drawn as what it is, a cloud of ice so dense that sight ends within millimetres. Not a cloud on top of the ground but a thin shell about the height the maps already know: the eye's way goes on from the
// depth that is drawn into lumps, crumbs and fluff, a few steps, until nothing shines through any more. The large light (shade of the maps, light that wanders, sky, bounces) stays word for word that of look.js,
// so where the shell is thinner than a dot of the picture nothing is left but the present surface, as bright as before.
// After Schneider and Vos (lumps cut out of a shape by noise), Hillaire (steps that lose no light) and Wrenninge (light that goes round many times, as a few plain ones that are each stopped less).
const N = 128;
/** Metres one side of the picture in space covers: lumps, and the grain between them. */
export const LUMPS = 0.31, GRAIN = 0.083;
/** What lies in that box. r: crumbs of one to three centimetres, each a ball for itself: how far inside (above 0.5) or outside one is, in cells of BIG. g: the same with balls half as large, in cells of SMALL. b: soft fluff, no ball in it, its middle at 0.5. a: where more and where less of all this lies. */
const BIG = 11, SMALL = 25, lumps = `
@group(0) @binding(0) var out: texture_storage_3d<rgba8unorm, write>;
fn hash(p: vec3<i32>) -> vec3<f32> { var q = vec3<u32>(p + vec3<i32>(4096)) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); let n = (q.x ^ q.y ^ q.z) * vec3<u32>(1597334673u, 3812015801u, 2798796415u); return vec3<f32>(n >> vec3<u32>(8u)) / 16777215.0; }
fn wrap(p: vec3<i32>, n: i32) -> vec3<i32> { return ((p % n) + n) % n; }
// Balls of very different size: many small ones, few large. Pressed a little out of round, and only just grown together where they touch.
fn balls(p: vec3<f32>, n: i32, salt: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); var sum = 0.0;
  for (var z = -1; z < 2; z++) { for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let o = vec3<i32>(x, y, z); let c = wrap(i + o, n) + n * 31 + salt; let h = hash(c); let k = hash(c + 977); let r = 0.13 + 0.42 * k.x * k.x; var v = vec3<f32>(o) + 0.15 + 0.7 * h - f; let ax = normalize(hash(c + 1733) - 0.5 + 1e-3); v += ax * dot(v, ax) * (0.9 * k.y - 0.15);
    sum += exp(26.0 * (r - length(v))); } } } return clamp(log(sum + 1e-7) / 26.0 + 0.5, 0.0, 1.0); }
fn soft(p: vec3<f32>, n: i32) -> f32 { let q = p * f32(n); let i = vec3<i32>(floor(q)); let f = fract(q); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); var c = array<f32, 8>();
  for (var k = 0; k < 8; k++) { let o = vec3<i32>(k & 1, (k >> 1) & 1, k >> 2); c[k] = dot(hash(wrap(i + o, n) + n * 17) * 2.0 - 1.0, f - vec3<f32>(o)); }
  let a = mix(vec4<f32>(c[0], c[2], c[4], c[6]), vec4<f32>(c[1], c[3], c[5], c[7]), u.x); let b = mix(a.xz, a.yw, u.y); return mix(b.x, b.y, u.z); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let p = (vec3<f32>(id) + 0.5) / ${N}.0; let bend = 0.012 * vec3<f32>(soft(p + 0.21, 17), soft(p + 0.47, 17), soft(p + 0.83, 17)); let q = p + bend;
  let big = balls(q, ${BIG}, 0) + 0.10 * soft(p, 21) + 0.09 * soft(p, 41); let small = balls(q, ${SMALL}, 3) + 0.10 * soft(p + 0.4, 43); let fluff = 0.5 + 0.55 * soft(q, 6) + 0.42 * soft(q, 13) + 0.30 * soft(p, 27); let thread = 0.5 + 0.9 * soft(p + 0.3, 3) + 0.4 * soft(p, 7);
  textureStore(out, id, clamp(vec4<f32>(big, small, fluff, thread), vec4<f32>(0.0), vec4<f32>(1.0))); }`,
  // Smaller copies, and the middle of all of it, which is taken off: noise may shift nothing.
  smaller = `
@group(0) @binding(0) var from1: texture_3d<f32>; @group(0) @binding(1) var out: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { var s = vec4<f32>(0.0);
  for (var k = 0u; k < 8u; k++) { s += textureLoad(from1, id * 2u + vec3<u32>(k & 1u, (k >> 1u) & 1u, k >> 2u), 0); } textureStore(out, id, s / 8.0); }`;
const MIPS = 6;
export function mist(device) {
  const t = device.createTexture({ label: 'dense snow', size: [N, N, N], dimension: '3d', format: 'rgba8unorm', mipLevelCount: MIPS, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }),
    pipe = code => device.createComputePipeline({ label: 'dense snow', layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } }), view = l => t.createView({ dimension: '3d', baseMipLevel: l, mipLevelCount: 1 }),
    e = device.createCommandEncoder(), p = e.beginComputePass(), run = (job, things, n) => { p.setPipeline(job); p.setBindGroup(0, device.createBindGroup({ layout: job.getBindGroupLayout(0), entries: things.map((resource, binding) => ({ binding, resource })) })); p.dispatchWorkgroups(n, n, n); };
  run(pipe(lumps), [view(0)], N / 4);
  const down = pipe(smaller);
  for (let l = 1; l < MIPS; l++) run(down, [view(l - 1), view(l)], Math.max(1, (N >> l) / 4));
  p.end(); device.queue.submit([e.finish()]);
  return t;
}
const cells = (NEAR.n / NEAR.size).toFixed(1), size = NEAR.size + '.0';
// The box of lumps lies askew to the ground: a plane cut through it at such an angle never meets the same lumps twice in a way one could find.
const TURN = [[0.7071, 0.5, 0.5], [-0.3536, 0.8536, -0.3827], [-0.6124, 0.1464, 0.7769]], turned = ([x, y, z]) => TURN.map(r => r[0] * x + r[1] * y + r[2] * z);
export const WALK = `
struct Walk { go: f32, sun: f32, sky: f32, torn: f32, foot: vec2<f32>, lean: vec2<f32> }
struct Shell { d: f32, wide: f32, e: f32, g: vec2<f32>, some: f32 }
fn dnTurn(p: vec3<f32>) -> vec3<f32> { return vec3<f32>(dot(p, vec3<f32>(${TURN[0]})), dot(p, vec3<f32>(${TURN[1]})), dot(p, vec3<f32>(${TURN[2]}))); }
// How far q lies outside the snow, metres, below 0 inside it, and over how many metres it thins out there. high: how far q stands over the mountain; px: how wide one looks.
// Crumbs are balls that lie on the snow the maps know: each shrinks with its height over it, so none hangs in the air, and where little broken snow lies all of them are smaller and most are gone.
fn dnShell(q: vec3<f32>, high: f32, px: f32, grain: f32, rings: vec4<f32>, at1: vec3<f32>, at2: vec3<f32>, D: vec4<f32>, E: vec4<f32>, s: sampler, nd: texture_2d<f32>, mist: texture_3d<f32>) -> Shell {
  let h = textureSampleLevel(nd, s, q.xz / ${size} + rings.xy, max(0.0, log2(px * ${cells}))); let r = dnTurn(q); let l = log2(px * ${N}.0);
  let a = textureSampleLevel(mist, s, r / ${LUMPS} + at1, max(0.0, l - ${Math.log2(LUMPS).toFixed(3)})); let loose = clamp(h.w, 0.0, 1.0); let some = smoothstep(0.03, 0.5, loose) * (1.0 - 0.75 * smoothstep(0.8, 1.8, dot(h.xy, h.xy))); let less = (1.0 - some) * 0.020 + 0.008 * (0.6 - a.a);
  let own = (high - h.z) / sqrt(1.0 + dot(h.xy, h.xy)); let e = own - D.x * (1.0 - 0.7 * some) * (a.b - 0.5); let up = max(0.0, e);
  let big = (0.5 - a.r) * ${(LUMPS / BIG).toFixed(5)} + 0.62 * up + less - 0.004 * D.y; let small = (0.5 - a.g) * ${(LUMPS / SMALL).toFixed(5)} + 0.62 * up + 0.5 * less - 0.0015 * D.y; var d = dnJoin(e + 0.009 * some, dnJoin(big, small, 0.0012), 0.0030); // broken snow is nothing but crumbs: what the map knows of it lies a little deeper, and one looks down between them
  if (grain > 0.0) { let b = textureSampleLevel(mist, s, r / ${GRAIN} + at2, max(0.0, l - ${Math.log2(GRAIN).toFixed(3)})); let fine = min((0.5 - b.r) * ${(GRAIN / BIG).toFixed(5)}, (0.5 - b.g) * ${(GRAIN / SMALL).toFixed(5)}); d -= grain * D.z * clamp(0.5 - fine / 0.0016, 0.0, 1.0) * mix(step(1e-6, D.x), 0.7, some); }
  return Shell(d, mix(E.x, E.y, some), own, h.xy, some);
}
// The same for the search alone, and no more than it needs: how far it is at least to the next crumb or to the snow itself.
fn dnNear(q: vec3<f32>, high: f32, l0: f32, l1: f32, rings: vec4<f32>, at1: vec3<f32>, D: vec4<f32>, s: sampler, nd: texture_2d<f32>, mist: texture_3d<f32>) -> f32 {
  let h = textureSampleLevel(nd, s, q.xz / ${size} + rings.xy, l0); let a = textureSampleLevel(mist, s, dnTurn(q) / ${LUMPS} + at1, l1); let g2 = dot(h.xy, h.xy); let some = smoothstep(0.03, 0.5, h.w) * (1.0 - 0.75 * smoothstep(0.8, 1.8, g2)); let e = (high - h.z) * inverseSqrt(1.0 + g2); let up = 0.62 * max(0.0, e); let less = (1.0 - some) * 0.020 + 0.008 * (0.6 - a.a);
  return min(e - D.x * (1.0 - 0.7 * some) * (a.b - 0.5) + 0.009 * some, up + min((0.5 - a.r) * ${(LUMPS / BIG).toFixed(5)} + less - 0.004 * D.y, (0.5 - a.g) * ${(LUMPS / SMALL).toFixed(5)} + 0.5 * less - 0.0015 * D.y)); }
fn dnJoin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
fn dnThick(d: f32, wide: f32) -> f32 { return clamp(0.5 - d / wide, 0.0, 1.0); }
fn dnPhase(c: f32, g: f32) -> f32 { return (1.0 - g * g) / pow(max(1e-3, 1.0 + g * g - 2.0 * g * c), 1.5); }
// The way of the eye through the shell. near: where it goes in, from the camera; high: how far that stands over the mountain. D: how far fluff, crumbs and grain stand out; w: how much light one metre of it stops.
// First to its skin, in steps as long as nothing can be in the way, then into it until nothing shines through. Only the start of the last steps shifts from picture to picture, a millimetre or two: shifted as a whole, every grain was drawn out into a streak that pointed at the eye.
fn dnWalk(near: vec3<f32>, far: f32, high: f32, slope: vec2<f32>, sun: vec3<f32>, px: f32, dither: f32, rings: vec4<f32>, at1: vec3<f32>, at2: vec3<f32>, D: vec4<f32>, E: vec4<f32>, s: sampler, nd: texture_2d<f32>, mist: texture_3d<f32>) -> Walk {
  let way = near / far; let rate = way.y - dot(slope, way.xz); let grain = smoothstep(0.0032, 0.0012, px);
  let l0 = max(0.0, round(log2(px * ${cells}))); let l1 = max(0.0, round(log2(px * ${N}.0) - ${Math.log2(LUMPS).toFixed(3)})); let stop = 0.5 * (E.y + px) + D.z * grain * 0.35; var t = 0.0; var last = 0.0; var d = 1.0;
  for (var i = 0; i < 32; i++) { d = dnNear(near + way * t, high + rate * t, l0, l1, rings, at1, D, s, nd, mist); if (d < stop) { break; } last = max(0.0006 + 0.4 * px + 0.0005 * f32(i) + 0.00007 * f32(i * i), (d - 0.5 * stop) * 0.9); t += last; }
  if (last > 0.004) { var a = t - last; for (var i = 0; i < 5; i++) { let m = 0.5 * (a + t); if (dnNear(near + way * m, high + rate * m, l0, l1, rings, at1, D, s, nd, mist) < stop) { t = m; } else { a = m; } } } // past a rim the steps grow long: back to where the snow really begins
  var k = dnShell(near + way * t, high + rate * t, px, grain, rings, at1, at2, D, E, s, nd, mist); let wide = k.wide + px; t += clamp(k.d - 0.3 * wide, -0.002, 0.004); k = dnShell(near + way * t, high + rate * t, px, grain, rings, at1, at2, D, E, s, nd, mist);
  let step1 = 0.55 * wide; var left = 1.0; var go = 0.0; t += step1 * (dither - 0.5) * 0.6;
  for (var i = 0; i < 4; i++) { let end1 = i == 3 || D.x == 0.0; let w = select(left * (1.0 - exp(-dnThick(k.d, wide) * D.w * step1)), left, end1); go += w * t; left -= w; if (left < 0.04 || end1) { break; } t += step1; k = dnShell(near + way * t, high + rate * t, px, grain, rings, at1, at2, D, E, s, nd, mist); }
  go /= 1.0 - left;
  // What the light of the sun crosses on its way in to there: looked for three times, each further off and wider. Then the sky, straight up out of the snow.
  let q = near + way * go; let m = high + rate * go; let rise = sun.y - dot(slope, sun.xz);
  let k0 = dnShell(q, m, max(px, 0.012), 0.0, rings, at1, at2, D, E, s, nd, mist); let n = normalize(vec3<f32>(-k0.g.x, 1.0, -k0.g.y)); let mu = max(0.12, -dot(way, n)); let mu0 = max(0.06, dot(sun, n)); let rise2 = n.y - dot(slope, n.xz); let s0 = dnShell(q + sun * 0.0040, m + rise * 0.0040, px, 0.0, rings, at1, at2, D, E, s, nd, mist); let s2 = dnShell(q + sun * 0.018, m + rise * 0.018, max(px, 0.0035), 0.0, rings, at1, at2, D, E, s, nd, mist); let u2 = dnShell(q + n * 0.012, m + rise2 * 0.012, max(px, 0.0045), 0.0, rings, at1, at2, D, E, s, nd, mist);
  let past = D.w * (0.0060 * dnThick(s0.d, wide + 0.001) + 0.0180 * dnThick(s2.d, wide + 0.005)); let over = clamp(dnThick(u2.d - 0.007, 0.017), 0.0, 1.0);
  // Light goes round many times in there: a few plain ones that are each stopped less and know less of where they came from. A level slab of the same stuff would send back what stands under the line, so only the shape is left of it here and the large light stays what it was.
  let c = dot(way, sun); let p3 = vec3<f32>(dnPhase(c, 0.55), dnPhase(c, 0.28), dnPhase(c, 0.10)) * vec3<f32>(1.0, 0.70, 0.50); let stops = vec3<f32>(0.80, 0.26, 0.07); let in1 = D.w * 0.0011; let some = p3 * exp(-stops * (past + in1)); let flat1 = p3 / (1.0 + stops * mu / mu0);
  return Walk(go, min(4.0, (some.x + some.y + some.z) / (flat1.x + flat1.y + flat1.z)), 1.12 - 0.85 * over, k0.some, q.xz + k0.g * clamp(k0.e, -0.03, 0.03) / sqrt(1.0 + dot(k0.g, k0.g)), k0.g);
}
// How far one dot of the picture reaches where the eye's way has really ended: r is what it was where it began.
fn dnReach(r: vec3<f32>, way: vec3<f32>, more: f32, lean: vec2<f32>) -> vec3<f32> { let n = normalize(vec3<f32>(-lean.x, 1.0, -lean.y)); let a = (r - way * dot(way, r)) * more; return a - way * (dot(n, a) / min(-0.12, dot(way, n))); }`;
/** The code of look.js with the shell put in. Every place must be found, or it says so. */
const put = (code, pairs) => pairs.reduce((c, [was, now]) => { if (c.split(was).length !== 2) throw new Error('dense.js: look.js no longer has "' + was.slice(0, 60) + '"'); return c.replace(was, () => now); }, code);
const PITS = (0.5 + 0.84 * 0.3702).toFixed(4); // how much the crust of look.js darkens snow on average
const made = () => wgslFn(put(LOOK, [
  ['fn wbLook(near: vec3<f32>, far: f32, dx: vec3<f32>, dy: vec3<f32>,', 'fn wbDense(near0: vec3<f32>, far0: f32, dx0: vec3<f32>, dy0: vec3<f32>,'],
  ['s: sampler,\n  crystals', 's: sampler, high0: f32, dither: f32, way: f32, at1: vec3<f32>, at2: vec3<f32>, body: vec4<f32>, edge1: vec4<f32>, mist: texture_3d<f32>,\n  crystals'],
  ['let p = near.xz; let bare', `var near = near0; var far = far0; var dx = dx0; var dy = dy0; var walk = Walk(0.0, 1.0, 1.0, 0.0, near.xz, vec2<f32>(0.0)); let en0 = max(abs(near.x - mids.x), abs(near.z - mids.y)); let shell = select(0.0, 1.0 - smoothstep(edge1.z, edge1.w, max(en0, far)), way > 0.5 && own.w < 0.5 && high0 > -0.99);
  if (shell > 0.001) { let px = min(length(dx), length(dy)); let mixed = way > 1.5; let loose0 = textureSampleLevel(nd, s, near.xz / ${size} + rings.xy, max(2.0, log2(px * ${cells}))).w; // calm snow keeps its skin: where nothing is broken within a hand there is nothing to walk through
    if (!mixed || loose0 > 0.06) { walk = dnWalk(near, far, high0, slope, sun, min(length(dx), length(dy)), dither, rings, at1, at2, body * vec4<f32>(select(1.0, 0.0, mixed), 1.0, 1.0, 1.0), edge1, s, nd, mist); let way0 = near0 / far0; near += way0 * walk.go; far += walk.go; if (walk.go > 0.03) { dx = dnReach(dx0, way0, far / far0, walk.lean); dy = dnReach(dy0, way0, far / far0, walk.lean); } if (mixed) { let on = smoothstep(0.0, 0.3, walk.torn); walk.sun = mix(1.0, walk.sun, on); walk.sky = mix(1.0, walk.sky, on); } } }
  let own1 = shell * select(1.0, 0.8 * smoothstep(0.0, 0.5, walk.torn), way > 1.5); let p = walk.foot; let bare`],
  ['detail = vec4<f32>(detail.xy + c.xy, detail.z,', 'detail = vec4<f32>(detail.xy + c.xy * (1.0 - own1), detail.z,'],
  ['tip *= tufts; pits = mix(pits, 0.5, max(0.55 * run, 0.9 * crumbs));', 'tip *= tufts * (1.0 - 0.45 * own1); pits = mix(pits, 0.5, max(0.55 * run, 0.9 * crumbs));'],
  ['mix(0.50 + 0.84 * pits, 0.40 + 1.02 * pits, close), grain * 0.85 * patchy);', `mix(0.50 + 0.84 * pits, 0.40 + 1.02 * pits, close), grain * 0.85 * patchy); pits = mix(pits, mix(1.0, ${PITS}, grain * 0.7225), own1);`],
  ['if (probe > 0.5) {', 'if (probe > 9.5) { return vec3<f32>(light.a, length(detail.xy) * 0.2, glow.g); } if (probe > 8.5) { return vec3<f32>(walk.go * 1.5, walk.sky * 0.4, walk.torn); } if (probe > 0.5) {'],
  ['* (1.0 - 0.72 * hidden); let lands = mix(', '* (1.0 - 0.72 * hidden); var lands = mix('],
  ['round2, crumbs) * open1;', 'round2, crumbs) * open1; lands = mix(lands, whole * open1, own1) * mix(1.0, walk.sun, shell);'],
  ['let bounces = vec3<f32>(light.a)', 'light.a *= mix(1.0, walk.sky, shell); let bounces = vec3<f32>(light.a)'],
]).replace(/$/, () => WALK));
let dense = null; // made when it is asked for: a change of look.js that this trial does not know must not stop the game
// Crumbs stand out of the snow the maps know: how far at most, where this much lies broken and it leans like that. The mesh and the eye's way begin there.
const OUT = `fn dnOut(d: vec4<f32>, thick: vec4<f32>) -> f32 { return thick.x * smoothstep(0.03, 0.2, d.w) * sqrt(1.0 + dot(d.xy, d.xy)); }`, cell = (NEAR.n / NEAR.size).toFixed(1), SURE = NEAR.sure.map(v => v.toFixed(1));
const rise = wgslFn(`fn dnRise(p: vec2<f32>, gap: f32, mids: vec4<f32>, thick: vec4<f32>, s: sampler, nd: texture_2d<f32>, wd: texture_2d<f32>) -> f32 {
  let en = max(abs(p.x - mids.x), abs(p.y - mids.y)); let ew = max(abs(p.x - mids.z), abs(p.y - mids.w)); let kn = 1.0 - smoothstep(${SURE[0]}, ${SURE[1]}, en); let kw = 1.0 - smoothstep(${WIDE.sure[0]}.0, ${WIDE.sure[1]}.0, ew); var h = 0.0;
  if (kw > 0.0 && kn < 1.0) { h = kw * textureSampleLevel(wd, s, p / ${WIDE.size}.0, max(0.0, log2(gap * ${WIDE.n / WIDE.size}.0))).z; }
  if (kn > 0.0) { let d = textureSampleLevel(nd, s, p / ${NEAR.size}.0, max(0.0, log2(gap * ${cell}))); h = mix(h, d.z + dnOut(d, thick) * (1.0 - smoothstep(thick.y, thick.z, en)), kn); }
  return h; }
${OUT}`);
// wbHit of look.js with the crumbs on top. x: metres to go along the ray, y: how far that place stands over the mountain.
const hit = wgslFn(`fn dnHit(q: vec3<f32>, m: f32, d: vec3<f32>, slope: vec2<f32>, mids: vec4<f32>, rings: vec4<f32>, thick: vec4<f32>, s: sampler, nd: texture_2d<f32>) -> vec2<f32> {
  let en = max(abs(q.x - mids.x), abs(q.z - mids.y)); if (en > ${SURE[0]}) { return vec2<f32>(0.0, m); }
  let base = q.xz / ${NEAR.size}.0 + rings.xy; let way = d.xz / ${NEAR.size}.0; let level = clamp(log2(length(q) * 0.0011 * ${cell}), 0.0, 4.0); let here = textureSampleLevel(nd, s, base, level); let e = here.xy - slope; let up = dnTop(here, q, thick);
  if (abs(up - m) < max(0.002, 0.0006 * length(q)) && dot(e, e) < 0.12) { return vec2<f32>(0.0, m); }
  let v = min(d.y - dot(slope, d.xz), -0.05); let flat1 = max(length(d.xz), 0.02); var b = -min(0.10 / -v, 0.22 / flat1); var a = b; var on = false; let fine = 0.8 / ${cell} * exp2(level);
  for (var k = 0; k < 36; k++) { let gap = m + v * b - dnTop(textureSampleLevel(nd, s, base + way * b, level), q, thick); if (gap <= 0.0) { on = true; break; } a = b; b += (fine + 0.35 * gap) / max(flat1, -v); }
  if (!on || a == b) { return vec2<f32>(0.0, m); }
  for (var k = 0; k < 6; k++) { let c = 0.5 * (a + b); if (m + v * c > dnTop(textureSampleLevel(nd, s, base + way * c, level), q, thick)) { a = c; } else { b = c; } }
  let go = b * (1.0 - smoothstep(${(NEAR.sure[0] - 0.6).toFixed(1)}, ${SURE[0]}, en)); return vec2<f32>(go, m + (d.y - dot(slope, d.xz)) * go); }
fn dnTop(h: vec4<f32>, q: vec3<f32>, thick: vec4<f32>) -> f32 { return h.z + dnOut(h, thick) * (1.0 - smoothstep(thick.y, thick.z, length(q))); }
${OUT}`);
/** The present look with the shell in it. */
export class DenseLook extends Look {
  way = uniform(2); // 0 the present surface, 1 the dense cloud everywhere, 2 the cloud where snow is broken and the skin of the present surface where it lies calm
  at1 = uniform(new THREE.Vector3()); at2 = uniform(new THREE.Vector3());
  body = uniform(new THREE.Vector4(0.009, 1, 0.0024, 900)); // how far fluff stands out, metres; how much larger the crumbs are; how far the grain stands out; how much light a metre of it stops
  edge = uniform(new THREE.Vector4(0.0016, 0.0010, 4.6, 5.8)); // over how many metres its outside thins out, calm and broken; from where to where it passes into the present surface
  thick = uniform(new THREE.Vector4()); // how far crumbs stand out of the snow the maps know at most; from where to where that ends
  // Where the way through the shell begins stands over the mountain by this much and one metre: 0 where nobody asked (walls, far ground, what hands have shaped), and there is no shell.
  over = property('float', 'dnOver');
  constructor(maps, device) { super(maps); this.mist = texture3D(Object.assign(new THREE.ExternalTexture(mist(device)), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, is3DTexture: true })); }
  follow(cam, ...more) {
    super.follow(cam, ...more); const b = this.body.value, e = this.edge.value; this.thick.value.set(this.way.value ? 0.013 + b.z + 0.002 : 0, e.z, e.w, 0);
    const f = v => v - Math.floor(v), r = turned([cam.x, cam.y, cam.z]); this.at1.value.set(...r.map(v => f(v / LUMPS))); this.at2.value.set(...r.map(v => f(v / GRAIN)));
  }
  rise(p, gap, by) { return rise({ p, gap, mids: this.world, thick: this.thick, s: sampler(by), nd: this.maps.nd, wd: this.maps.wd }); }
  hit(near, m, way, slope, by) { const h = hit({ q: near, m, d: way, slope, mids: this.mids, rings: this.rings, thick: this.thick, s: sampler(by), nd: this.maps.nd }).toVar(); this.over.assign(h.y.add(1)); return h.x; }
  /** high: how far near3 stands over the mountain. dither: 0 to 1, another one in every dot and picture; where only broken snow is drawn this way it changes next to nothing. */
  color({ near3, far, dx, dy, slope, lit, world, run = 0, grain = this.grain, by, high, dither = float(0.5), away, own = vec4(0), given = vec2(1), ice = vec4(0) }) {
    if (away) return super.color({ near3, away, far, dx, dy, slope, lit, world, by });
    const { maps, turned: t } = this; by.value.wrapR = THREE.RepeatWrapping; dense ??= made(); // the box of lumps goes on for ever in all three ways
    return dense({ near0: near3, far0: far, dx0: dx, dy0: dy, slope, lit0: lit, sun: this.sun, sunColor: this.sunHere, mids: this.mids, rings: this.rings, middle: this.middle, vast: this.vast, a11: this.a11, a30: this.a30, t1: t[0], t2: t[1], t3: t[2], world, grain, probe: this.probe, shadeAt: this.shadeAt, own, given, ice, ball: this.ball, off1: this.off1, off2: this.off2, velvet: this.velvet, wet: this.wet, run, used: this.used, crumbsAt: this.crumbsAt, s: sampler(by),
      high0: high ?? this.over.sub(1), dither, way: this.way, at1: this.at1, at2: this.at2, body: this.body, edge1: this.edge, mist: this.mist, ...maps }).mul(this.level);
  }
}
