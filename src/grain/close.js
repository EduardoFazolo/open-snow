import { maps } from '../graphics.js';
import * as THREE from 'three/webgpu';
import { Fn, If, wgslFn, storage, instancedArray, instanceIndex, uniform, uniformArray, int, ivec2, vec2, vec3, vec4, float, select, sampler } from 'three/tsl';
import { N as WIDE_N, CELL as WIDE } from '../tracks.js';
// Snow seen from standing height. The map of the tracks has 1 cm cells, which on this screen are ten dots wide right under your eyes. So the 6 m round
// somebody who walks have cells of 3 mm, with every boot print pressed into both maps by one and the same shape. New ground is copied from the coarse map.
// Places near the eye are counted from the camera: a whole coordinate (4231.5971) is only good to half a millimetre on the graphics chip, and grain turns to blocks.
export const N = maps ? 2048 : 1024,
  CELL = 6.144 / N; // 3 mm
const part = (v, n) => v - Math.floor(v / n) * n,
  SPAN = N * CELL,
  STEP = N / 32,
  PRINTS = 256, // the last boot prints, kept behind the cells of the map: x, z, heading, side
  BOX = 0.140625 * N,
  WIDE_BOX = 104,
  MOST = 4;
const read = (name, n, cell, out) => /* wgsl */ `
  let i = vec2<i32>(floor(u)); let f = u - floor(u); let za = ((i.y - 1) & ${n - 1}) * ${n}; let zb = ((i.y + 2) & ${n - 1}) * ${n}; let ca = (i.x - 1) & ${n - 1}; let cb = (i.x + 2) & ${n - 1};
  if (buf[za + ca] == 0.0 && buf[za + cb] == 0.0 && buf[zb + ca] == 0.0 && buf[zb + cb] == 0.0) { return vec3<f32>(0.0); }
  let wx = ${name}w(f.x); var wz = ${name}w(f.y); let dx = ${name}s(f.x); var dz = ${name}s(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) { var h = vec4<f32>(0.0); let y = ((i.y + r - 1) & ${n - 1}) * ${n}; for (var c = 0; c < 4; c++) { h[c] = buf[y + ((i.x + c - 1) & ${n - 1})]; } let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]); }
  return ${out}vec3<f32>(o.x, o.yz / ${cell});
}
fn ${name}w(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; } // the soft curve: a sharper one shows the cells as teeth
fn ${name}s(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(-s*s, 3.0*t*t - 4.0*t, -3.0*s*s + 4.0*s, t*t) * 0.5; }`;
// q: place counted from the corner of cell 0 of this round of the map, in metres
const closeFn = wgslFn(`fn closeCut(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> vec3<f32> { let u = q / ${CELL} - 0.5; ${read('cl', N, CELL, '')}`);
const wideFn = wgslFn(`fn wideCut(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> vec3<f32> { let u = q / ${WIDE} - 0.5; ${read('wd', WIDE_N, WIDE, '')}`);
// The coarse map says which print a cell belongs to as well, so a print still has its tread when he comes back to it.
const copyFn = wgslFn(`fn copyCut(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> f32 { let h = wideCut(q, buf).x; let c = vec2<i32>(floor(q / ${WIDE})); let raw = buf[(c.y & ${WIDE_N - 1}) * ${WIDE_N} + (c.x & ${WIDE_N - 1})] * 65536.0; if (h == 0.0) { return 0.0; } return (floor(h * 65536.0) + floor(fract(raw) * 256.0 + 0.5) / 256.0) / 65536.0; }`, [wideFn]);
// Helpers for whatever presses into the snow. They travel with the function that uses them, one function to a program.
const helps = /* wgsl */ `fn bsmin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
// a broken lump: half sunk, with flat sides, never a ball
fn bcrumb(q: vec2<f32>, size: f32, many: f32, cell: f32) -> f32 {
  if (many < 0.02 || size < cell * 2.0) { return 0.0; } let g = q / size; let c0 = floor(g); var top = 0.0;
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { let c = c0 + vec2<f32>(f32(i), f32(j)); let r = vec3<f32>(bh(c + 0.5), bh(c + 31.7), bh(c + 77.1)); if (r.z > many) { continue; }
    let d = g - c - 0.25 - 0.5 * r.xy; let a = r.x * 6.283; let k = vec2<f32>(cos(a), sin(a)); let m = vec2<f32>(dot(d, k), dot(d, vec2<f32>(-k.y, k.x)) * (1.0 + 0.7 * r.y)); let R = 0.20 + 0.26 * r.y * (0.4 + r.x);
    let l = mix(length(m), max(abs(m.x), abs(m.y)) , 0.45) / R; top = max(top, (1.0 - smoothstep(0.35, 1.0, l)) * R * (0.75 + 0.5 * dot(m, k) / R)); } }
  return top * size * 0.9; }
fn bn(p: vec2<f32>) -> f32 { let i = floor(p); let g = p - i; let f = g * g * (3.0 - 2.0 * g); return mix(mix(bh(i), bh(i + vec2<f32>(1.0, 0.0)), f.x), mix(bh(i + vec2<f32>(0.0, 1.0)), bh(i + vec2<f32>(1.0, 1.0)), f.x), f.y); }
fn bh(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;
// A cell keeps its height in steps of 1/65536 m, and in what is left below them the number of the print whose sole it is (0: none).
const snap = /* wgsl */ `fn csnap(h: f32, id: f32) -> f32 { return (floor(h * 65536.0) + id / 256.0) / 65536.0; }`;
// The outline of a sole, x to the toes, y to the outside: below 0 is inside.
const sole = /* wgsl */ `fn bsole(p: vec2<f32>) -> f32 {
  let ball = length(vec2<f32>(max(abs(p.x - 0.058) - 0.042, 0.0), p.y - 0.004 + 0.40 * (p.x - 0.05) * (p.x - 0.05))) - 0.051; let heel = length(vec2<f32>(max(abs(p.x + 0.092) - 0.020, 0.0), p.y)) - 0.041; let arch = length(vec2<f32>(max(abs(p.x + 0.02) - 0.05, 0.0), p.y - 0.004)) - 0.037;
  return bsmin(bsmin(ball, arch, 0.03), heel, 0.03); }`;
// One boot. p: place in the print's own metres, x to the toes, y to the outside. All noise hangs on the print and its number, so no two are alike.
// The floor is flat right up to the wall. The wall stands: shin and boot rub it open in flutes a finger wide, before the toes most of all, and here and there a piece is broken out.
// The ribs of the sole are thinner than a cell: the floor only keeps the number of its print, and the picture lays the tread on it (closeTread).
const boot = wgslFn(`fn boot(p: vec2<f32>, raw: f32, depth: f32, firm: f32, seed: f32, toe: f32, cell: f32, id: f32) -> f32 {
  let old = floor(raw * 65536.0) / 65536.0; let q = p + seed * vec2<f32>(3.7, 1.9); let loose = 1.0 - firm; let out = bsole(p); if (out > 0.16) { return raw; }
  let ahead = smoothstep(0.075, 0.125, p.x); let round = max(ahead, smoothstep(-0.095, -0.125, p.x)); let along = mix(p.x, p.y, round);
  let fine = step(cell, 0.005); let flute = mix(0.5, bn(vec2<f32>(along * 62.0 + (bn(q / 0.02 + 33.0) - 0.5) * 1.6, seed * 3.1 + round * 4.0)), fine); let slow = bn(vec2<f32>(along * 17.0, seed * 1.7 + round * 9.0 + 20.0)); let bite = smoothstep(0.66, 0.74, bn(q / 0.034 + 13.0)) * (0.4 + 0.6 * loose);
  let lean = max(0.005 + 0.004 * loose + flute * flute * (0.004 + min(0.05 * depth, 0.007) * (0.4 + 0.6 * loose)) * (0.35 + 0.65 * ahead) + slow * min(0.10 * depth, 0.012) * loose + ahead * (0.25 + 0.75 * flute) * min(0.22 * depth, 0.034) + bite * min(0.12 * depth, 0.011), cell * 1.3);
  let e = out + (bn(q / 0.011 + 7.0) - 0.5) * 0.0022 * fine; let t = clamp(e / lean, 0.0, 1.0); let k = 1.0 - pow(1.0 - t, 1.55);
  let hollow = smoothstep(0.045, 0.02, abs(p.x + 0.033)); let press = 1.0 + (bn(vec2<f32>(seed * 7.1, 0.5)) - 0.5) * 0.7 * p.x + 5.5 * toe * p.x + (bn(vec2<f32>(seed * 5.3, 9.5)) - 0.5) * 1.0 * p.y;
  let floorY = -depth * press + hollow * min(0.06 * depth + 0.001, 0.004) + (bn(q / 0.024 + 5.0) - 0.5) * mix(0.0030, 0.0010, firm);
  var h = min(old, mix(floorY, old, k)); let own = select(0.0, id, e < 0.0012 && floorY <= old + 0.0005);
  // Outside: before the toes the top edge is dragged along; beside him the snow rises by next to nothing; few crumbs, and those in a heap or two.
  let away = e - lean; if (away > 0.0) {
    h -= ahead * (1.0 - smoothstep(0.0, 0.010 + 0.014 * slow, away)) * min(0.007, depth * 0.12) * smoothstep(0.25, 0.7, flute);
    let swell = away / (0.018 + 0.20 * depth); if (swell < 1.0) { h += (0.0010 + 0.035 * depth) * smoothstep(0.35, 0.75, bn(q / 0.06 + 21.0)) * sin(3.1416 * sqrt(swell)); }
  }
  let clump = smoothstep(0.50, 0.74, bn(q / 0.055 + 51.0)); let many = clump * mix(0.55, 0.85, loose) * exp(-max(away, 0.0) / (0.014 + 0.024 * ahead + 0.06 * depth)) * select(1.0, 0.35, t < 1.0);
  h += bcrumb(q, 0.011, many * 0.50, cell) + bcrumb(q + 5.3, 0.019, many * 0.26, cell) + bcrumb(q + 9.1, 0.032, many * mix(0.20, 0.07, firm), cell);
  if (abs(h - old) < 0.00002) { return raw; } return csnap(h, own);
}
${sole}
${snap}
${helps}`);

// Hands in the snow. p: place counted from where the stroke begins, q: the same counted from a fixed corner of the world, so one stroke goes on where the last one ended.
// s: the way of the stroke and its radius, m: how deep, how high what is laid on, how many crumbs, how firm. Below 0 depth is counted from the untouched snow.
const hand = wgslFn(`fn hand(p: vec2<f32>, q: vec2<f32>, raw: f32, s: vec4<f32>, m: vec4<f32>, cell: f32) -> f32 {
  let old = floor(raw * 65536.0) / 65536.0;
  let fine = 1.0 - smoothstep(0.0032, 0.008, cell); let R = s.z; let len = length(s.xy); let way = select(vec2<f32>(1.0, 0.0), s.xy / max(len, 1e-5), len > 0.004);
  let along = clamp(dot(p, way), 0.0, len); let d = length(p - way * along);
  let rag = (bn(q / 0.061) - 0.5) * 0.62 * R + (bn(q / 0.023 + 7.0) - 0.5) * 0.24 * R + (bn(q / 0.009 + 3.0) - 0.5) * 0.004;
  let t = max((d + rag) / R, 0.0); var h = old;
  if (m.x > 0.0) {
    // broken out, not cut out: steep torn sides, a lumpy floor, and the lines the fingers draw along the stroke
    let c = dot(p, vec2<f32>(-way.y, way.x)) / 0.023 + 0.3 * bn(q / 0.05); let lines = abs(fract(c) - 0.5) * 0.013 * smoothstep(0.02, 0.09, len);
    let bed = -m.x * (1.0 - smoothstep(0.45, 1.0, t)) * (0.86 + 0.28 * bn(q / 0.045 + 5.0)) + ((bn(q / 0.019 + 2.0) - 0.5) * 0.013 + (bn(q / 0.0085 + 9.0) - 0.5) * 0.006 * fine + lines) * (1.0 - smoothstep(0.8, 1.0, t)) * min(m.x / 0.04, 1.0);
    if (t < 1.0) { h = bsmin(old, bed, 0.006); }
  }
  // laid on: broken snow in a heap, higher in the middle
  if (m.y > 0.0) { let heap = (1.0 - smoothstep(0.0, 1.35, t)) * (0.55 + 0.9 * bn(q / 0.028 + 41.0)) + 0.35 * (bn(q / 0.011 + 44.0) - 0.4) * (1.0 - smoothstep(0.9, 1.7, t)); h += m.y * max(heap, 0.0); }
  if (m.z > 0.0) {
    let out = max(d - R, 0.0); let many = m.z * exp(-out / (0.45 * R + 0.02)) * select(1.0, 0.4, t < 0.8); let k = vec2<f32>(m.x + m.z, len) * 37.0;
    h += bcrumb(q + k, 0.012, many * 0.55, cell) + bcrumb(q + k + 5.3, 0.021, many * 0.36, cell) + bcrumb(q + k + 9.1, 0.036, many * 0.22 * (1.2 - m.w), cell);
  }
  if (abs(h - old) < 0.00002) { return raw; } return csnap(h, 0.0);
}
${snap}
${helps}`);
// Sun and sky that reach a point of the fine map: x the sun, y the sky, z what sunlit walls across the hole throw at it (times the sun).
const lit = (name, n, cell) => /* wgsl */ `fn ${name}Light(q: vec2<f32>, h0: f32, slope: vec2<f32>, sun: vec3<f32>, buf: ptr<storage, array<f32>, read>, turn: f32) -> vec3<f32> {
  var seen = 0.0; var any = abs(h0); let flat1 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat1; let a0 = atan2(dir.y, dir.x) + (turn - 0.5) * 0.8976; var back = 0.0;
  // Seven ways to look round, on each the highest of four points: how much of the sky stands above that edge. The first way is the sun's; untouched snow is known after three.
  for (var k = 0; k < 7; k++) { let a = a0 + f32(k) * 2.6928; let d = vec2<f32>(cos(a), sin(a)); var top = 0.0; var r = 0.007 + 0.006 * fract(turn * 7.0 + f32(k) * 0.618);
    for (var j = 0; j < 4; j++) { let c = vec2<i32>(floor((q + r * d) / ${cell})); let h = buf[(c.y & ${n - 1}) * ${n} + (c.x & ${n - 1})]; any += abs(h); top = max(top, (h - h0) / r - 0.08); r *= 2.4; }
    seen += 1.0 / (1.0 + top * top); back += min(top, 1.6) * max(-dot(d, dir), 0.0); if (k == 2 && any < 0.0004) { return vec3<f32>(1.0, 1.0, 0.0); } }
  let rise = sun.y / flat1 - dot(slope, dir); var open = 1.0;
  for (var k = 0; k < 12; k++) { let t = 0.004 + (f32(k) + turn) * (0.0045 + f32(k) * 0.0022); let h = ${name}LitAt(q + dir * t, buf); let over = h - h0 - rise * t; open = min(open, 1.0 - smoothstep(0.0008, 0.0025 + t * 0.10, over) * (0.4 + 0.6 * smoothstep(0.002, 0.016, over))); } // read smoothly, or the 3 mm cells show as teeth. A centimetre of snow lets light through: a crumb's shadow is pale, or it looks like dirt
  // Light that comes into a hole in snow is thrown on many times before it is lost: half the sky seen is nine tenths of its light.
  seen /= 7.0; let deep = clamp(0.22 * rise / max(-h0, 0.02), 0.0, 1.0);
  return vec3<f32>(open, seen / (1.0 - 0.84 * (1.0 - seen)), back * 0.08 * flat1 * deep); }
fn ${name}LitAt(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> f32 { let u = q / ${cell} - 0.5; let c = vec2<i32>(floor(u)); let f = u - floor(u); let r0 = (c.y & ${n - 1}) * ${n}; let r1 = ((c.y + 1) & ${n - 1}) * ${n}; let x0 = c.x & ${n - 1}; let x1 = (c.x + 1) & ${n - 1}; return mix(mix(buf[r0 + x0], buf[r0 + x1], f.x), mix(buf[r1 + x0], buf[r1 + x1], f.x), f.y); }`;
const lightFn = wgslFn(lit('close', N, CELL)),
  lightWide = wgslFn(lit('wide', WIDE_N, WIDE)); // prints further off, from the map of 1 cm
// The mesh of the ground is far coarser (16 mm) than a print. From where it was hit the ray of the eye goes on through the fine map to where the snow really begins.
// m: how deep the mesh lies there, d: way of the ray, fall: how fast it sinks against the slope. Gives the metres to go along the ray, also backwards.
const ray = (name, n, cell) => /* wgsl */ `fn ${name}Hit(q: vec2<f32>, m: f32, d: vec2<f32>, fall: f32, buf: ptr<storage, array<f32>, read>) -> f32 {
  if (abs(m) < 0.00002 && abs(${name}At(q, buf)) < 0.00002) { return 0.0; }
  let v = min(fall, -0.05); let flat1 = max(length(d), 0.02); let first = max((0.03 - m) / v, -0.05 / flat1); var a = first; var b = first; var on = false;
  for (var k = 0; k < 40; k++) { let gap = m + v * b - ${name}At(q + d * b, buf); if (gap <= 0.0) { on = true; break; } a = b; b += (${0.8 * cell} + 0.30 * gap) / max(flat1, -v); }
  if (!on) { return 0.0; } if (a == b) { return first; }
  for (var k = 0; k < 6; k++) { let c = 0.5 * (a + b); if (m + v * c > ${name}At(q + d * c, buf)) { a = c; } else { b = c; } }
  return b; }
fn ${name}At(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> f32 { let u = q / ${cell} - 0.5; let c = vec2<i32>(floor(u)); let f = u - floor(u); let r0 = (c.y & ${n - 1}) * ${n}; let r1 = ((c.y + 1) & ${n - 1}) * ${n}; let x0 = c.x & ${n - 1}; let x1 = (c.x + 1) & ${n - 1}; return mix(mix(buf[r0 + x0], buf[r0 + x1], f.x), mix(buf[r1 + x0], buf[r1 + x1], f.x), f.y); }`;
const hitFn = wgslFn(ray('close', N, CELL)),
  hitWide = wgslFn(ray('wide', WIDE_N, WIDE)); // the same through the map of 1 cm, further than 2.5 m from him
// The sole's own pattern on the floor of a print, worked out at every point of the picture. px: how wide such a point is there.
// Gives the slope to add and how much light the grooves between keep.
const treadFn = wgslFn(`fn closeTread(q: vec2<f32>, px: f32, buf: ptr<storage, array<f32>, read>) -> vec3<f32> {
  let c = vec2<i32>(floor(q / ${CELL})); let raw = buf[(c.y & ${N - 1}) * ${N} + (c.x & ${N - 1})] * 65536.0; let id = i32(fract(raw) * 256.0 + 0.5); if (id < 1 || id > 255 || px > 0.013) { return vec3<f32>(0.0, 0.0, 1.0); }
  let o = ${N * N} + id * 4; let at = vec2<f32>(buf[o], buf[o + 1]); let turn = buf[o + 2]; let side = buf[o + 3]; if (side == 0.0) { return vec3<f32>(0.0, 0.0, 1.0); }
  var d = q - at; d -= ${SPAN} * round(d / ${SPAN}); let s = vec2<f32>(sin(turn), -cos(turn)); let k = sign(side); let p = vec2<f32>(dot(d, vec2<f32>(-s.y, s.x)) * k, dot(d, s)); if (max(abs(p.x), abs(p.y)) > 0.2) { return vec3<f32>(0.0, 0.0, 1.0); }
  let e = max(0.0009, px * 0.35); let h = tribs(p, px); let g = vec2<f32>((tribs(p + vec2<f32>(e, 0.0), px) - h) * k, tribs(p + vec2<f32>(0.0, e), px) - h) / e;
  let r = 0.004; let beside = max(max(tribs(p + vec2<f32>(0.0, r), px), tribs(p - vec2<f32>(0.0, r), px)), max(tribs(p + vec2<f32>(r, 0.0), px), tribs(p - vec2<f32>(r, 0.0), px)));
  let fade = smoothstep(0.013, 0.008, px) * (abs(side) - 1.0); let far = 1.0 + 1.6 * smoothstep(0.0012, 0.0045, px);
  return vec3<f32>((g.x * vec2<f32>(-s.y, s.x) + g.y * s) * fade * 0.8 * sqrt(far), 1.0 + fade * far * (0.05 * h - 0.045 * max(0.0, beside - h)) / 0.004); }
fn tribs(q: vec2<f32>, px: f32) -> f32 { // the gaps between the lugs stand up as ridges: a zigzag either side of the middle, short ones across between them and longer ones out to the edge
  let u = abs(q.x); let w = max(0.0016, px * 0.45); let soft = w + 0.0022; let wide = 0.043 + 0.010 * smoothstep(-0.02, 0.05, q.y) - 0.030 * smoothstep(0.075, 0.145, q.y) - 0.026 * smoothstep(-0.105, -0.145, q.y);
  let on = smoothstep(-0.040, -0.032, q.y) + smoothstep(-0.062, -0.070, q.y); let P = 0.0195; let zig = 0.0125 + 0.0045 * abs(fract(q.y / P) * 2.0 - 1.0);
  let line = smoothstep(soft, w * 0.5, abs(u - zig) * 0.92); let mid = smoothstep(soft, w * 0.5, abs(fract((q.y + 0.25 * u) / P + 0.25) - 0.5) * P) * smoothstep(zig + 0.002, zig, u);
  let out = smoothstep(soft, w * 0.5, abs(fract((q.y - 0.42 * (u - zig)) / P) - 0.5) * P) * smoothstep(zig - 0.002, zig, u);
  let whole = 0.35 + 0.65 * smoothstep(0.25, 0.6, tnoise(q / 0.017) * 0.6 + tnoise(q / 0.006 + 9.0) * 0.4); return 0.0036 * max(line, max(mid, out)) * on * smoothstep(wide, wide - 0.005, u) * whole; }
fn tnoise(p: vec2<f32>) -> f32 { let i = floor(p); let g = p - i; let f = g * g * (3.0 - 2.0 * g); return mix(mix(thash(i), thash(i + vec2<f32>(1.0, 0.0)), f.x), mix(thash(i + vec2<f32>(0.0, 1.0)), thash(i + vec2<f32>(1.0, 1.0)), f.x), f.y); }
fn thash(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`);
// Grain of untouched snow close to the eye: clusters of a few millimetres. xy tilt, z shade.
const grainFn = wgslFn(`fn closeGrain(a: vec2<f32>, b: vec2<f32>, dxa: vec2<f32>, dya: vec2<f32>, t: texture_2d<f32>, s: sampler) -> vec3<f32> {
  let one = textureSampleGrad(t, s, a, dxa / 1.63, dya / 1.63).xyz; let two = textureSampleGrad(t, s, b, dxa / 0.71, dya / 0.71).xyz;
  return vec3<f32>((one.xy - 0.502) * 8.0 + (two.xy - 0.502) * 5.0, (one.z * 2.0 - 1.0) + 0.6 * (two.z * 2.0 - 1.0)); }`);

export class CloseSnow {
  map = instancedArray(N * N + PRINTS * 4, 'float');
  read = storage(this.map.value, 'float', N * N + PRINTS * 4).toReadOnly();
  from = uniform(new THREE.Vector2()); // the camera, counted from the corner of the map's round it stands in
  grainAt = uniform(new THREE.Vector4()); // the same for the two layers of grain
  mid = uniform(new THREE.Vector3()); // middle of the map counted from the camera, and how much of all this is there
  grain = uniform(0.09);
  jobs = [];
  number = 0;
  constructor(tracks) {
    this.tracks = tracks;
    tracks.boot = e => this.boot(e);
    const at = (c, n) => c.x.bitAnd(n - 1).add(c.y.bitAnd(n - 1).mul(n)),
      corner = (this.corner = uniform(new THREE.Vector2())),
      wide = (this.wide = uniform(STEP, 'int')),
      base = (this.base = uniform(new THREE.Vector2())); // the corner again, in metres from the coarse map's own round
    const fill = n => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(wide), i.div(wide)).toVar();
      this.map.element(at(o.add(ivec2(corner)), N)).assign(copyFn({ q: vec2(o).add(0.5).mul(CELL).add(base), buf: tracks.read }));
    })().compute(n);
    this.strip = fill(STEP * N);
    this.whole = fill(N * N);
    const a = (this.a = uniformArray(Array.from({ length: MOST }, () => new THREE.Vector4()))), // toe direction, side, number
      b = (this.b = uniformArray(Array.from({ length: MOST }, () => new THREE.Vector4()))); // where it lies from the corner of the box, depth, how firm
    const press = (map, n, cell, box, k) => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(box), i.div(box)).toVar(), c = o.add(ivec2(corner)), e = map.element(at(c, n)),
        p = vec2(o).add(0.5).mul(cell).sub(b.element(k).xy).toVar(), d = a.element(k);
      e.assign(boot({ p: vec2(p.dot(d.xy), p.dot(vec2(d.y.negate(), d.x)).mul(d.z)), raw: e, depth: b.element(k).z, firm: b.element(k).w, seed: d.w.floor(), toe: d.w.fract(), cell: float(cell), id: d.w.floor() }));
      if (n === N) If(i.lessThan(4), () => { // and its place goes into the list
        const at0 = vec2(ivec2(corner).bitAnd(N - 1)).mul(CELL).add(b.element(k).xy), v = vec4(at0, d.x.atan(d.y.negate()), d.z.mul(b.element(k).w.mul(0.4).add(1.6)));
        map.element(int(d.w.floor()).mul(4).add(N * N).add(i)).assign(select(i.equal(0), v.x, select(i.equal(1), v.y, select(i.equal(2), v.z, v.w))));
      });
    })().compute(box * box);
    this.near = press(this.map, N, CELL, BOX, 0);
    this.far = press(tracks.depth, WIDE_N, WIDE, WIDE_BOX, 0);
    const work = (map, n, cell, box) => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(box), i.div(box)).toVar(), e = map.element(at(o.add(ivec2(corner)), n)), g = vec2(o).add(0.5).mul(cell).toVar(), A = a.element(0), B = b.element(0);
      e.assign(hand({ p: g.sub(A.xy), q: g.add(A.zw), raw: e, s: B, m: a.element(1), cell: float(cell) }));
    })().compute(box * box);
    this.nearHand = work(this.map, N, CELL, BOX);
    this.farHand = work(tracks.depth, WIDE_N, WIDE, WIDE_BOX);
  }
  /** Hands take, push or lay down snow: from (x, z) along (ax, az), r wide. depth: how far below the untouched snow, pile: how much is laid on, crumbs 0..1. All in metres. */
  hand(x, z, { ax = 0, az = 0, r = 0.09, depth = 0, pile = 0, crumbs = 0, firm = 0 }) { this.jobs.push({ hand: true, x, z, ax, az, r, depth, pile, crumbs, firm }); }
  boot(e) { this.jobs.push({ x: e.x, z: e.z, heading: e.heading, side: e.side < 0 ? -1 : 1, depth: e.depth, firm: e.groomed, number: (this.number = (this.number % (PRINTS - 1)) + 1) + 0.9 * (e.run ?? 0) }); } // the fraction: he runs, the toe goes in deeper
  /** Before the ground is drawn: moves the fine map along, presses the new prints. */
  flush(renderer, eye, x, z, on) {
    const { value } = this.map;
    if (value.array.length && renderer.backend.get(value).buffer) value.array = new Float32Array(0); // the graphics chip has its own now
    const { corner, wide } = this, lay = (pass, cx, cz, w) => { corner.value.set(cx, cz); if (w) { wide.value = w; this.base.value.set(part(cx * CELL, WIDE_N * WIDE), part(cz * CELL, WIDE_N * WIDE)); } renderer.compute(pass); };
    for (const j of this.jobs) {
      if (j.hand) {
        const put = (pass, cell, box) => {
          const cx = Math.round((j.x + j.ax / 2) / cell) - box / 2, cz = Math.round((j.z + j.az / 2) / cell) - box / 2, X = cx * cell, Z = cz * cell;
          this.a.array[0].set(j.x - X, j.z - Z, X - Math.floor(j.x / 64) * 64, Z - Math.floor(j.z / 64) * 64);
          this.a.array[1].set(j.depth, j.pile, j.crumbs, j.firm);
          this.b.array[0].set(j.ax, j.az, j.r, 0);
          lay(pass, cx, cz);
        };
        if (Math.hypot(j.x - x, j.z - z) < 17) put(this.farHand, WIDE, WIDE_BOX);
        if (this.ox != null && on && Math.hypot(j.x - x, j.z - z) < 2.4) put(this.nearHand, CELL, BOX);
        continue;
      }
      const [f, g] = [Math.sin(j.heading), -Math.cos(j.heading)];
      this.a.array[0].set(f, g, j.side, j.number);
      const put = (pass, cell, box) => { const cx = Math.floor(j.x / cell) - box / 2, cz = Math.floor(j.z / cell) - box / 2; this.b.array[0].set(j.x - cx * cell, j.z - cz * cell, j.depth, j.firm); lay(pass, cx, cz); };
      put(this.far, WIDE, WIDE_BOX);
      if (this.ox != null && on) put(this.near, CELL, BOX);
    }
    this.jobs.length = 0;
    const r = [0.7986 * eye.x + 0.6018 * eye.z, -0.6018 * eye.x + 0.7986 * eye.z];
    this.from.value.set(part(eye.x, SPAN), part(eye.z, SPAN));
    this.grainAt.value.set(part(eye.x / 1.63, 1), part(eye.z / 1.63, 1), part(r[0] / 0.71, 1), part(r[1] / 0.71, 1));
    if (!on) { this.ox = null; this.mid.value.z = 0; return; }
    const snap = v => Math.round(v / CELL / STEP) * STEP - N / 2, ox = snap(x), oz = snap(z), dx = ox - this.ox, dz = oz - this.oz;
    if (this.ox == null || Math.abs(dx) > STEP || Math.abs(dz) > STEP) lay(this.whole, ox, oz, N);
    else {
      if (dx) lay(this.strip, dx > 0 ? ox + N - STEP : ox, oz, STEP);
      if (dz) lay(this.strip, ox, dz > 0 ? oz + N - STEP : oz, N);
    }
    this.ox = ox; this.oz = oz;
    this.mid.value.set(x - eye.x, z - eye.z, 1);
  }
  // ---- for the game's ground (src/terrain-view.js). off: the place counted from the camera, x and z
  weight(off) { const e = off.sub(this.mid.xy).abs(); return e.x.max(e.y).smoothstep(2.2, 2.9).oneMinus().mul(this.mid.z); }
  cut(off) { return closeFn({ q: off.add(this.from).add(SPAN), buf: this.read }); }
  /** Metres along the ray d of the eye from where the coarse mesh was hit (m deep) to the snow itself. */
  hit(off, p, m, d, slope) {
    const fall = d.y.sub(slope.dot(d.xz)), go = float(0).toVar(), near = this.weight(off).greaterThan(0);
    If(near, () => go.assign(hitFn({ q: off.add(this.from).add(SPAN), m, d: d.xz, fall, buf: this.read }))).Else(() => go.assign(hitWide({ q: p, m, d: d.xz, fall, buf: this.tracks.read })));
    return go;
  }
  tread(off, px) { return treadFn({ q: off.add(this.from).add(SPAN), px, buf: this.read }); }
  /** Grain on a steep side: laid on from the front and from the side, for from above it would be drawn out into threads. h: height there. Gives what to take from the direction n. */
  wall(off, h, n, px, by) {
    const w = n.abs(), one = (x, at) => grainFn({ a: vec2(x.div(1.63).add(at.x), h.div(1.63)), b: vec2(x.mul(0.94).add(h.mul(0.34)), h.mul(0.94).sub(x.mul(0.34))).div(0.71), dxa: vec2(px, 0), dya: vec2(0, px), t: by, s: sampler(by) }),
      a = one(off.x, this.grainAt.xz).mul(w.z), b = one(off.y, this.grainAt.yw).mul(w.x);
    return vec4(a.x, a.y.add(b.y), b.x, a.z.add(b.z)).mul(vec4(this.grain, this.grain, this.grain, 1));
  }
  light(off, h, slope, sun, turn) { return lightFn({ q: off.add(this.from).add(SPAN), h0: h, slope, sun, buf: this.read, turn }); }
  /** The same for prints further than the fine map reaches. p: place in the world. */
  lightAfar(p, h, slope, sun, turn) { return lightWide({ q: p, h0: h, slope, sun, buf: this.tracks.read, turn }); }
  grit(off, dx, dy, by) {
    const r = vec2(off.dot(vec2(0.7986, 0.6018)), off.dot(vec2(-0.6018, 0.7986)));
    const g = grainFn({ a: off.div(1.63).add(this.grainAt.xy), b: r.div(0.71).add(this.grainAt.zw), dxa: dx, dya: dy, t: by, s: sampler(by) });
    return vec3(g.xy.mul(this.grain), g.z);
  }
}
