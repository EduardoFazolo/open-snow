import { lightNew } from './snowlight/on.js';
import { LEAK, NEXT, PALER, ROUND, paler, snowSun } from './snowlight/rule.js';
import { SnowDay } from './snowday.js';
import * as THREE from 'three/webgpu';
import { bringPicture } from './bring.js';
import { graphics, halved, letGo, maps, smaller } from './graphics.js';
import { N, CELL, FAR_N, FAR_CELL, underFn, clearFn } from './tracks.js';
import { villageSpill } from './resort/spill.js';
import { setts, streetSnow, trampled, turned } from './snow/street.js';
import { boxed, crossed, firm, firmCode, inside, walks } from './snow/ways.js';
import { looks } from './looks.js';
import { Asphalt } from './snow/asphalt.js';
import { Ice } from './snow/ice.js';
import { lumpMap } from './snow/chop.js';
import { heaped } from './wobble/thing.js';
import { Lamps, lampGlow, lampSnow, lampThing } from './snow/lamps.js';
import { dye } from './resort/dye.js';
import { bringLamps, LAMPS } from './resort/lampfile.js';
import { noiseTexture } from './noise.js';
import { SnowPaint } from './snow-paint.js';
import { slopes } from './snow/slopes.js';
import { Walls, fold, unfold } from './walls.js';
import { FarTiles, QUADS as TILE, MOST } from './far-tiles.js';
import { Shades } from './shades.js';
import { ShadeEdges, softShadow } from './shade-edges.js';
import {
  If,
  bool,
  floor,
  texture3D,
  sampler,
  attribute,
  degrees,
  acos,
  pass,
  ivec2,
  screenUV,
  cameraProjectionMatrix,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  Fn,
  wgslFn,
  texture,
  ivec3,
  vec2,
  vec3,
  vec4,
  float,
  floatBitsToUint,
  varyingProperty,
  positionGeometry,
  cameraPosition,
  cameraViewMatrix,
  varying,
  textureStore,
  instanceIndex,
  uvec2,
  mrt,
  normalize,
  max,
  min,
  exp,
  mix,
  smoothstep,
  step,
  dot,
  pow,
  length,
  atan,
  asin,
  sign,
  sqrt,
  abs,
  log2,
  fract,
  sin,
  screenCoordinate,
  select,
  output,
  property, uniform as ownUniform } from 'three/tsl';
import { uniform } from './shared.js';
import { belt, mountain, wgsl } from './mountain.js';

const LAND = { wide: mountain.maps.wide.map(wgsl), far: mountain.maps.far.map(wgsl), top: wgsl(mountain.maps.top), base: mountain.maps.base ? ` + ${wgsl(mountain.maps.base)}` : '' }; // how high the maps beyond the near one begin and one step of their numbers; no summit reaches the top
const PALE = new THREE.Color(),
  BANDS = 200,
  QUADS = 256,
  LEVELS = 9,
  /* half width of the square the rings are sure to cover */ REACH = 488,
  SECTORS = 48,
  BASE = 0.015625;
const basis = /* wgsl */ `
fn wgt(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; }
fn slp(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(-s*s, 3.0*t*t - 4.0*t, -3.0*s*s + 4.0*s, t*t) * 0.5; }
`;
// The same curve over 16-bit numbers: half the memory, steps of a few centimetres.
const whole = /* wgsl */ `fn two(v: vec4<f32>) -> f32 { return v.r * 255.0 + v.g * 65280.0; }
`;
const packed =
  whole +
  /* wgsl */ `
fn splu(tex: texture_2d<f32>, uv: vec2<f32>, cell: f32, low: f32, unit: f32) -> vec3<f32> {
  let size = vec2<f32>(textureDimensions(tex)); let p = clamp(uv - 0.5, vec2<f32>(1.0), size - 3.0);
  let i = vec2<i32>(floor(p)); let f = p - floor(p);
  let wx = wgt(f.x); var wz = wgt(f.y); let dx = slp(f.x); var dz = slp(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) {
    let q = i + vec2<i32>(-1, r - 1);
    let h = vec4<f32>(two(textureLoad(tex, q, 0)), two(textureLoad(tex, q + vec2<i32>(1, 0), 0)), two(textureLoad(tex, q + vec2<i32>(2, 0), 0)), two(textureLoad(tex, q + vec2<i32>(3, 0), 0)));
    let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]);
  }
  return vec3<f32>(o.x * unit + low, o.yz * unit / cell);
}
fn peaks(tex: texture_2d<f32>, p: vec2<f32>) -> vec3<f32> { return splu(tex, (p + 20000.0) / 10.0, 10.0, ${LAND.wide[0]}, ${LAND.wide[1]}); }
fn skyline(tex: texture_2d<f32>, p: vec2<f32>) -> vec3<f32> { return splu(tex, (p + 50000.0) / 25.0, 25.0, ${LAND.far[0]}, ${LAND.far[1]}); }
fn massif(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(18800.0, 19800.0, max(abs(p.x), abs(p.y))); }
`;
const spline =
  basis +
  packed +
  /* wgsl */ `
// The 2 m map comes in tiles of 64 that repeat their neighbours' edge (see Ground.pack): all sixteen numbers lie in one tile.
// The chip fetches them four at once, which gives the same numbers in a third of the reads.
fn spl(tex: texture_2d<f32>, sm: sampler, uv: vec2<f32>, cell: f32) -> vec3<f32> {
  let size = vec2<f32>(textureDimensions(tex) / 68u * 64u); let p = clamp(uv - 0.5, vec2<f32>(1.0), size - 3.0);
  let i = vec2<i32>(floor(p)); let f = p - floor(p); let tile = (i >> vec2<u32>(6u)) * 68; let own = i & vec2<i32>(63);
  let low = byte2(textureLoad(tex, tile + vec2<i32>(67, 0), 0)) / 16.0${LAND.base}; let unit = byte2(textureLoad(tex, tile + vec2<i32>(67, 1), 0)) / 1048560.0;
  let wx = wgt(f.x); var wz = wgt(f.y); let dx = slp(f.x); var dz = slp(f.y); var o = vec3<f32>(0.0);
  let one = 1.0 / vec2<f32>(textureDimensions(tex)); let at = vec2<f32>(tile + own) + 1.0;
  for (var r = 0; r < 4; r += 2) {
    let a = four(tex, sm, (at + vec2<f32>(0.0, f32(r))) * one); let b = four(tex, sm, (at + vec2<f32>(2.0, f32(r))) * one);
    let h = vec4<f32>(a.wz, b.wz); let k = vec4<f32>(a.xy, b.xy); let rows = vec2<f32>(dot(h, wx), dot(k, wx)); let z = vec2<f32>(wz[r], wz[r + 1]);
    o += vec3<f32>(dot(rows, z), dot(vec2<f32>(dot(h, dx), dot(k, dx)), z), dot(rows, vec2<f32>(dz[r], dz[r + 1])));
  }
  return vec3<f32>(low + o.x * unit, o.yz * unit / cell);
}
fn four(tex: texture_2d<f32>, sm: sampler, uv: vec2<f32>) -> vec4<f32> { return textureGather(0, tex, sm, uv) * 255.0 + textureGather(1, tex, sm, uv) * 65280.0; }
fn byte2(v: vec4<f32>) -> f32 { return v.r * 255.0 + v.g * 65280.0; }
fn inside(p: vec2<f32>, area: vec4<f32>) -> f32 { let a = p - area.xy; let b = area.xy + area.zw - p; return smoothstep(20.0, 600.0, min(min(a.x, a.y), min(b.x, b.y))); }
`;
// Slope of the ground as seen from afar: the 2 m map near you, laser heights every 10 m further out, 25 m on the horizon.
// Each map is only read where a pixel can show it.
const slopeFn =
  wgslFn(`fn slopeFar(p: vec2<f32>, y: f32, pm: f32, near: texture_2d<f32>, sm: sampler, peak: texture_2d<f32>, far: texture_2d<f32>, area: vec4<f32>) -> vec3<f32> {
  let k = inside(p, area); let a = max(smoothstep(3.5, 9.0, pm), 1.0 - k); let m = massif(p); let b = max(smoothstep(9.0, 24.0, pm), 1.0 - m); var s = vec2<f32>(0.0);
  if (a < 1.0) { s = spl(near, sm, (p - area.xy) / 2.0, 2.0).yz * (1.0 - a); } if (a > 0.0 && b < 1.0) { s += peaks(peak, p).yz * a * (1.0 - b); } if (a > 0.0 && b > 0.0) { s += skyline(far, p).yz * a * b; }
  return vec3<f32>(y, s);
}
${spline}`); // for the paint; groundFn is for the shape, so the helpers never meet twice
const groundFn =
  wgslFn(`fn ground(p: vec2<f32>, near: texture_2d<f32>, sm: sampler, peak: texture_2d<f32>, far: texture_2d<f32>, area: vec4<f32>) -> vec3<f32> {
  let k = inside(p, area); if (k >= 1.0) { return spl(near, sm, (p - area.xy) / 2.0, 2.0); } let m = massif(p); var f = vec3<f32>(0.0);
  if (m > 0.0) { f = peaks(peak, p) * m; } if (m < 1.0) { f += skyline(far, p) * (1.0 - m); }
  if (k > 0.0) { f = mix(f, spl(near, sm, (p - area.xy) / 2.0, 2.0), k); } return f;
}
${spline}`);

// How the rock is layered, held still over a stretch of rock; at an uneven line it jumps to the next. The blocks count from the origin, kilometres away: when the frame followed the map
// smoothly, the smallest turn pushed them along by hundreds of metres and drew them out into ruler-straight stripes of rock and snow. y, how light the rock is, stays smooth.
const frame = name => `fn ${name}(lay: vec3<f32>, p: vec2<f32>) -> vec3<f32> {
  let a = sin(p.x * 0.31 + 1.7 * sin(p.y * 0.17)) + 0.6 * sin(p.y * 0.83 - 1.3 * sin(p.x * 0.47)) + 0.35 * sin(p.x * 2.1 + 2.0 * sin(p.y * 1.7)); let b = sin(p.y * 0.27 + 1.9 * sin(p.x * 0.21)) + 0.6 * sin(p.x * 0.71 - 1.3 * sin(p.y * 0.53)) + 0.35 * sin(p.y * 2.3 + 2.0 * sin(p.x * 1.9));
  return lay * vec3<f32>(3.0, 8.0, 8.0) + vec3<f32>(a, b, a - b) * 0.08;
}`;
const heldFn = wgslFn(`fn held(lay: vec4<f32>, p: vec2<f32>) -> vec4<f32> { let q = floor(heldAt(lay.xzw, p) + 0.5) / vec3<f32>(3.0, 8.0, 8.0); return vec4<f32>(q.x, lay.y, q.yz); }
${frame('heldAt')}`);
/** The red of a picture with a round soft edge (cubic B-spline, four reads a step of fineness), at any fineness. */
const roundFn = wgslFn(`fn roundRed(t: texture_2d<f32>, s: sampler, p: vec2<f32>, level: f32) -> f32 { let a = floor(level); return mix(roundOne(t, s, p, a), roundOne(t, s, p, a + 1.0), level - a); }
fn roundOne(t: texture_2d<f32>, s: sampler, p: vec2<f32>, l: f32) -> f32 {
  let n = vec2<f32>(textureDimensions(t, i32(l))); let q = p * n - 0.5; let f = fract(q); let e = 1.0 - f; let a = e * e * e / 6.0; let d = f * f * f / 6.0; let b = 2.0 / 3.0 - f * f * (1.0 - 0.5 * f); let g = a + b;
  let u = (floor(q) - 0.5 + b / g) / n; let v = (floor(q) + 1.5 + d / (1.0 - g)) / n;
  return mix(mix(textureSampleLevel(t, s, v, l).r, textureSampleLevel(t, s, vec2<f32>(u.x, v.y), l).r, g.x), mix(textureSampleLevel(t, s, vec2<f32>(v.x, u.y), l).r, textureSampleLevel(t, s, u, l).r, g.x), g.y);
}`);
// Where that frame jumps snow lies over the seam, or one slab ends there along a smooth curve, as if cut out. Steep rock has no snow to hide it, and needs none: rock goes on at both sides.
const seamFn = wgslFn(`fn heldSeam(p: vec2<f32>, much: f32, up: f32, tex: texture_2d<f32>, nt: texture_3d<f32>, s: sampler) -> f32 {
  if (much < 0.02 || up < 0.62) { return much; }
  let v = heldBt(textureSampleLevel(tex, s, (p + 20000.0) / 40000.0, 0.0).xzw, p); let x = p + vec2<f32>(0.5, 0.0); let z = p + vec2<f32>(0.0, 0.5);
  let vx = (heldBt(textureSampleLevel(tex, s, (x + 20000.0) / 40000.0, 0.0).xzw, x) - v) * 2.0; let vz = (heldBt(textureSampleLevel(tex, s, (z + 20000.0) / 40000.0, 0.0).xzw, z) - v) * 2.0;
  let f = fract(v + 0.5); let d = min(f, 1.0 - f) / max(sqrt(vx * vx + vz * vz), vec3<f32>(1e-4)); // metres to the next jump
  let t = textureSampleLevel(nt, s, vec3<f32>(p / 3.7, 0.3), 0.0).x + 0.6 * textureSampleLevel(nt, s, vec3<f32>(p / 1.3, 0.7), 0.0).x + 0.4 * textureSampleLevel(nt, s, vec3<f32>(p / 0.41, 0.1), 0.0).x - 1.0; // torn like any edge of snow on rock
  return much * mix(1.0, smoothstep(0.75, 1.0, min(d.x, min(d.y, d.z)) + t * 2.6), smoothstep(0.62, 0.76, up));
}
${frame('heldBt')}`);
// Column 0: world normal, roughness. Column 1: albedo, bare rock. Column 2: glint, groomed, cavity, facet.
const surfaceFn =
  wgslFn(`fn surface(cv: vec4<f32>, known: f32, w: vec3<f32>, g: vec3<f32>, c: vec4<f32>, k: f32, px: f32, dist: f32, cut: vec3<f32>, much: f32, whole: f32, crag: vec4<f32>, wall: vec4<f32>, to: vec3<f32>, lay: vec4<f32>, lane: vec4<f32>, road: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, grainT: texture_2d<f32>, crumbT: texture_2d<f32>, rockT: texture_2d<f32>, ss: sampler, alive: f32, used: f32, hang: f32, tread: vec4<f32>, only: f32) -> mat4x4<f32> {
  let life = max(alive, c.a * k); /* films keep their own snow, but untouched islands round pylons (src/snow/islands.js) lie in soft drifts there too */ let p = w.xz; let n0 = normalize(vec3<f32>(-g.y, 1.0, -g.z)); let slope = degrees(acos(clamp(n0.y, 0.0, 1.0)));
  let a1 = nz(nt, ns, w / 47.0).x; let a2 = nz(nt, ns, w / 13.0 + 5.0).x; let broad = nz(nt, ns, w / 310.0 + 9.0).x; /* round an island the groomer turned sharply: its edge is a metre wide, not the eight metres between two cells of the map */ let groomed = mix(c.r, smoothstep(0.40, 0.66, c.r + (a2 - 0.5) * 0.30), smoothstep(0.0, 0.10, c.a)) * k;
  let built = wall.w > 0.0; /* a wall with its own mesh: its true facing, and how much rock a pixel covers */ let pm = select(sqrt(max(length(dpx) * length(dpy), 1e-8)), wall.w, built); let f13 = 1.0 - smoothstep(0.10, 0.42, pm / 13.0); let f4 = 1.0 - smoothstep(0.10, 0.42, pm / 4.3); let f2 = 1.0 - smoothstep(0.10, 0.42, pm / 1.9); let f1 = 1.0 - smoothstep(0.10, 0.42, pm / 1.15); let f47 = 1.0 - smoothstep(0.10, 0.42, pm / 47.0);
  // Rock. much: how much of it the laser shows here, crag: its real shape at 1 m, lay: how it is layered. Snow and rock meet in detail of every
  // size down to the pixel; sizes too small to see turn into a soft share instead, so the amount of rock is the same from every distance.
  var bare = 0.0; var rim = 0.0; var rg = vec3<f32>(0.0); var cav = 0.0; var stone = vec3<f32>(0.0); let C0 = clamp(much, 0.0, 0.995) * (1.0 - groomed); let nR = select(normalize(vec3<f32>(-g.y - crag.y, 1.0, -g.z - crag.z)), wall.xyz, built); let own = crag.w * (1.0 - smoothstep(0.8, 3.0, pm));
  // Snow leans as the rock under it does. By 'whole', the rock before seamFn tears it: by the torn number clean snow showed that torn outline as grey patches.
  var nS = normalize(mix(n0, nR, 0.7 * own * smoothstep(0.03, 0.25, min(whole, 0.995) * (1.0 - groomed)))); if (C0 > 0.02) {
    let lb = (lay.zw * 255.0 - 128.0) / 127.0; let bn = normalize(vec3<f32>(lb.x, sqrt(max(1.0 - dot(lb, lb), 0.03)), lb.y)); let along = normalize(vec3<f32>(bn.z + 1e-3, 0.0, -bn.x)); let dipv = cross(bn, along); let sx = mix(1.4, 3.4, lay.x);
    // Rock breaks, it does not bend: blocks cut by three crossing sets of cracks, at five sizes, each tilted and set a little forward or back. Rows are shifted
    // against each other, so cracks end where they meet the next layer. Whole blocks are bare or carry snow, which puts the edge of the snow on real ledges.
    let qr = vec3<f32>(dot(w, along) / sx, dot(w, bn), dot(w, dipv) / 1.5); var F = 0.0; var Fb = 0.0; var miss = 0.0; var l = 61.0; var am = 1.0; var tone = 1.0; var gap = 0.0;
    for (var i = 0; i < 7; i++) { let see = 1.0 - smoothstep(0.20, 0.50, pm / l); if (see > 0.0) { let t = nz(nt, ns, qr / l + f32(i) * 3.7); var v = t.x - 0.5; var turn = (along * t.y / sx + bn * t.z + dipv * t.w / 1.5) * 0.13;
        if (i > 0 && i < 6) { var bq = joints(qr / l, i, t); if (pm < l * 0.10) { let chip = nz(nt, ns, qr / (l * 0.21) + 13.0 + f32(i)); bq += chip.yzw * 0.22 * (1.0 - smoothstep(0.05, 0.10, pm / l)); } let b = block(bq);
          // A block is a tilted broken face, not a lid: snow buries its low side, so the edge of the snow runs across it instead of round it.
          let bf = fract(shifted(bq)) - 0.5; // Seen from near, the side of a block of several metres is a ruler line: there the big sizes follow uneven forms and only the small ones stay angular.
          let straight = select(1.0, smoothstep(0.012, 0.05, pm / l), i < 4); v = v * mix(1.45, 0.85, straight) + ((b.w - 0.5) * 0.14 + dot(bf, b.xyz) * 0.80) * mix(0.12, 1.0, straight); turn += (along * b.x + bn * b.y + dipv * b.z) * 0.62; let wide = clamp(pm / l * 2.2, 0.030, 0.2); let e = blockEdge(bq); gap = max(gap, (1.0 - smoothstep(wide * 0.4, wide * 1.5, e)) * see * (0.030 / wide) * smoothstep(0.35, 0.65, b.w + t.x - 0.5)); }
        let made = select(1.0, 0.12, built && i < 4); /* what is larger than a metre the wall already has, for real */ F += v * am * see * mix(1.0, made, 0.6); /* seen from near, one even tone and one even tilt per block look like folded paper: there the scanned surface takes over */ let plain = mix(select(0.30, 0.55, built && i > 3), 1.0, smoothstep(0.004, 0.05, pm / l)); rg += turn * see * made * plain; tone += v * see * 0.30 * plain; } miss += am * am * (1.0 - see * see); if (i < 5) { Fb = F; } am *= 0.80; l *= 0.37; }
    // Layered rock: treads that hold snow, risers that shed it, each bed a little lighter or darker.
    let warp = nz(nt, ns, w / 27.0 + 4.0); var bl = 13.0; for (var i = 0; i < 2; i++) { let see = (1.0 - smoothstep(0.10, 0.30, pm / bl)) * lay.x; if (see > 0.01) { let sb = dot(w, bn) / bl + warp.x * 1.6 + (nz(nt, ns, w / (bl * 0.55) + 2.0).x - 0.5) * 0.42; let fb = fract(sb); let hb = hash(vec2<f32>(floor(sb), f32(i) + 3.0)); let tread = smoothstep(0.62, 0.80, fb) * smoothstep(1.0, 0.94, fb); F -= tread * see * 0.30 * (0.4 + 1.2 * hb); rg += bn * (0.35 - tread * 1.1) * see * (0.25 + 0.5 * hb); tone *= 1.0 + (hb - 0.5) * 0.34 * see; } bl = 2.1; }
    // The rock's own surface, scanned, at four sizes; the smallest only close by.
    // Seen along its face, real rock shows the sides of its bumps, never a print squeezed into streaks: there the scan is laid on facing you.
    let toEye = dot(nR, to); var pw = pow(abs(normalize(nR + (to - nR * toEye) * 1.3 * select(0.0, smoothstep(0.55, 0.15, abs(toEye)), built))), vec3<f32>(5.0)); pw /= pw.x + pw.y + pw.z; let dx3 = vec3<f32>(dpx.x, select(dot(g.yz, dpx), crag.y, built), dpx.y); let dy3 = vec3<f32>(dpy.x, select(dot(g.yz, dpy), crag.z, built), dpy.y); /* a wall brings its own, a slope says nothing on an overhang */ var size = 1.7; var crack = 0.0;
    for (var i = 0; i < 4; i++) { let see = 1.0 - smoothstep(0.02, 0.07, pm / size); if (see > 0.0) { var o = vec3<f32>(0.0); var t = 0.0; let f = 1.0 / size; let sh = f32(i) * 0.37;
      if (pw.x > 0.08) { let q = scan(rockT, ss, vec2<f32>(w.z, -w.y) * f + sh, vec2<f32>(dx3.z, -dx3.y) * f, vec2<f32>(dy3.z, -dy3.y) * f); o += vec3<f32>(0.0, -q.y, q.x) * pw.x; t += (q.z - 1.0) * pw.x; }
      if (pw.z > 0.08) { let q = scan(rockT, ss, vec2<f32>(w.x, -w.y) * f + sh, vec2<f32>(dx3.x, -dx3.y) * f, vec2<f32>(dy3.x, -dy3.y) * f); o += vec3<f32>(q.x, -q.y, 0.0) * pw.z; t += (q.z - 1.0) * pw.z; }
      if (pw.y > 0.08) { let q = scan(rockT, ss, w.xz * f + sh, dpx * f, dpy * f); o += vec3<f32>(q.x, 0.0, q.y) * pw.y; t += (q.z - 1.0) * pw.y; }
      rg += o * array<f32, 4>(0.60, 0.95, 0.60, 0.35)[i] * see; crack += t * see; } /* the scan is 6.8 m wide in truth, and there its relief stands at full height */ size *= 4.0; }
    let rough1 = normalize(nR - (rg - nR * dot(rg, nR))); let up = rough1.y - nR.y;
    // Rock shows where it is steep or sticks out; snow stays on whatever faces up and in every crack.
    let c1 = max(C0, 1.0 - C0); let far1 = 5.5556 * (1.0 - pow((1.0 - c1) / c1, 0.1186)) * select(-1.0, 1.0, C0 > 0.5);
    // Where the laser knows the wall, the laser decides which patches are bare: rock that is steep at 1 m or stands out of the snow. The invented blocks
    // only fray the edge there. Elsewhere they decide alone, in the measured amount.
    let steep1 = (smoothstep(0.80, 0.42, nR.y) - 0.5) * 1.1; let real = clamp(crag.x * 0.95 + 0.05, -0.75, 0.75) + steep1;
    var E = mix(far1 * 0.30 + F - gap * 0.35, far1 * 0.12 + F * 0.42 + real * 0.62 - gap * 0.10, own) + crack * 0.22 - up * mix(0.60, 0.42, own); if (built) { E = (0.5 - crag.x) * 1.3 + mix(F, Fb, 1.0 - smoothstep(0.02, 0.12, pm)) * mix(0.16, 0.80, smoothstep(0.03, 0.10, pm)) + 0.80 * smoothstep(0.80, 0.58, nR.y) - up * 0.05 * smoothstep(0.02, 0.12, pm) + 0.9 * smoothstep(0.52, 0.26, nR.y) + (nz(nt, ns, w / 1.9 + 3.0).x - 0.5) * mix(0.34, 0.10, smoothstep(0.03, 0.10, pm)) + (nz(nt, ns, w / 0.6 + 7.0).x - 0.5) * 0.16 * (1.0 - smoothstep(0.03, 0.15, pm)) + clamp(crack, -0.6, 0.4) * 0.22; /* snow stays in the cracks and leaves the chips first */ /* steeper than 60 to 75 degrees nothing stays lying */ } /* a wall has its own snow, lying where its shape over 1 to 3 m holds it (tools/bake_walls.py). Steeper than 37 to 55 degrees it sheds more of it, and from afar the broken blocks tear its edge: with round noise alone the rock lay in round patches, like a cow's coat. Near by the small forms only fray its rim: when they decided too, the whole wall was sprinkled with equal specks */ let soft1 = select(0.018, 0.005, built && pm < 0.03) + 0.30 * sqrt(miss) * 1.05; if (!built) { E += 1.6 * smoothstep(0.46, 0.27, n0.y); } /* the ground itself steeper than 63 to 74 degrees: a cliff, whatever the maps say */ bare = smoothstep(-soft1, soft1, E) * smoothstep(0.02, 0.06, C0);
    // Snow has thickness: within a hand or two of the rock it curls down to it, so the edge catches light and shade.
    let bank = exp(-max(-E, 0.0) / 0.07) * (1.0 - smoothstep(0.10, 0.6, pm)) * smoothstep(0.02, 0.08, C0); let lean1 = rg - n0 * dot(rg, n0);
    nS = normalize(nS + lean1 / max(length(lean1), 0.25) * bank * 0.5 * smoothstep(0.55, 0.90, nR.y)); // only where snow lies; on a wall it would turn every rim blue
    if (built) { nS = normalize(nR + normalize(vec3<f32>(nR.x, 1e-4, nR.z)) * 0.9 * exp(-max(-E, 0.0) / 0.06) * (1.0 - smoothstep(0.02, 0.12, pm))); } // the rim curls over, outwards
    // Dark stone: snow in the same light is 9 to 15 times brighter, in photographs from the ground and in the films. Not one tan but grey, olive brown, rust and
    // nearly black lichen side by side, and dark in every crack.
    let close1 = 1.0 - smoothstep(0.02, 0.12, pm); if (bare > 0.0) { // under whole snow nobody sees what colour the stone is
    let patchy = nz(nt, ns, w / 19.0 + 6.0).x; let streak = nz(nt, ns, vec3<f32>(w.x, w.y * 0.16, w.z) / 3.7 + 9.0).x;
    stone = mix(vec3<f32>(0.067, 0.054, 0.041), vec3<f32>(0.056, 0.055, 0.053), smoothstep(0.42, 0.62, a1 * 0.6 + broad * 0.4)) * (lay.y * 1.992) * clamp(tone * (0.72 + 0.56 * broad), 0.62, 1.65); stone = mix(stone, vec3<f32>(0.102, 0.062, 0.036), 0.55 * smoothstep(0.54, 0.74, patchy)); stone = mix(stone, vec3<f32>(0.036, 0.034, 0.030), 0.65 * smoothstep(0.50, 0.72, streak * 0.6 + a2 * 0.4)); if (built) { /* never one even tone over a few metres; and wet, dark runs down from the snow that melts above */ let m4 = nz(nt, ns, w / 4.3 + 11.0).x - 0.5; let m1 = nz(nt, ns, w / 1.1 + 15.0).x - 0.5; stone *= clamp(0.90 + m4 * 1.5 + m1 * 0.9, 0.45, 1.45); stone = mix(stone, vec3<f32>(dot(stone, vec3<f32>(0.3, 0.6, 0.1))) * vec3<f32>(0.96, 1.0, 1.05), clamp(0.15 - m4 * 2.6, 0.0, 0.8)); let runs = nz(nt, ns, vec3<f32>(w.x, w.y * 0.10, w.z) / 0.62 + 21.0).x; stone *= 1.0 - 0.55 * smoothstep(0.50, 0.66, runs) * smoothstep(1.1, 0.15, E) * smoothstep(0.75, 0.45, nR.y); } stone *= clamp(1.0 + crack * 0.95, 0.30, 1.6) * (1.0 - 0.18 * gap); /* a crack is a change of shape and light first, hardly a drawn line */
    // Snow on rock has thickness: the stone right under its rim lies in its shade, and the rim itself turns away from the light. Only near enough to see it.
    stone *= 1.0 - 0.55 * exp(-max(E, 0.0) / 0.07) * close1; }
    cav = clamp(crack * 1.4 + (F - 0.05) * 0.5 - gap * 0.32, -0.7, 0.0); rim = exp(-max(-E, 0.0) / 0.05) * close1 * (1.0 - bare); }
  if (bare < 0.002 && dist > 0.0 && only > 0.0) { // the snow of wobble-fx lies here (src/wobble/): all that counts is whether anything else shows
    let wood = max(k * smoothstep(0.03, 0.22, c.b) * smoothstep(1900.0, 2600.0, dist), (1.0 - k) * known * (1.0 - pow(1.0 - clamp(cv.r, 0.0, 1.0), 2.4)));
    if (wood <= 0.0) { return mat4x4<f32>(vec4<f32>(nS, 0.7), vec4<f32>(0.91, 0.93, 0.95, 0.0), vec4<f32>(1.0, groomed, 1.0, 0.0), vec4<f32>(0.5, 1.0, 0.0, 1.0)); }
    // Painted woods begin 1900 m off, where a point of the picture is wider than any form of the snow under them: only their own colour is left to work out (the same sums as at the end of this function).
    if (px >= 2.2) { let far9 = smoothstep(0.10, 0.62, wood + ((a2 - 0.5) * 0.35 * f13 + (a1 - 0.5) * 0.25 * f47) * smoothstep(0.02, 0.2, wood)) * 0.95; let hung9 = smoothstep(${wgsl(belt(1300))}, ${wgsl(belt(2200))}, g.x) * (0.35 + 0.9 * a2) * min(hang / 0.62, 1.4);
      return mat4x4<f32>(vec4<f32>(nS, mix(mix(0.72, 0.6, groomed), 0.9, far9)), vec4<f32>(mix(mix(vec3<f32>(0.88, 0.905, 0.94), vec3<f32>(0.94, 0.95, 0.96), a2), mix(vec3<f32>(0.019, 0.025, 0.020), vec3<f32>(0.105, 0.115, 0.122), hung9 * 0.55), far9), far9), vec4<f32>(1.0, groomed, 1.0, 0.0), vec4<f32>(0.5, 1.0, 0.0, 1.0)); } }
  // Snow relief: wind drifts, ripples and grain. Corduroy on groomed runs.
  var sg = vec3<f32>(0.0); var ridden = 1.0; let wind = vec3<f32>(w.x * 0.82 + w.z * 0.57, w.y, (w.z * 0.82 - w.x * 0.57) * (2.6 - 1.2 * alive)); let soft = 1.0 - 0.50 * groomed; var l = 21.0;
  var turnM = mat3x3<f32>(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0); let spin3 = mat3x3<f32>(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
  // Free riding: swells of 1 to 8 m gather in some places and leave others smooth. The same size everywhere looks like choppy water on a far slope.
  let patches = 1.0 - alive * (1.0 - 0.10 - 0.95 * smoothstep(0.46, 0.62, nz(nt, ns, w / 97.0 + 33.0).x));
  // None of it from afar: there the survey itself knows every form a pixel can show, and invented ones, all of one size, made whole mountains look like kneaded clay.
  let nearby = 1.0 - smoothstep(0.30, 1.5, px); if (nearby > 0.0) { for (var i = 0; i < 6; i++) { let see = (1.0 - smoothstep(0.25, 0.7, px / l)) * nearby * select(1.0, 1.0 - 0.7 * alive, i == 0); if (see <= 0.0) { break; } let windy = i < 4; let base = select(w, wind, windy); let t = nz(nt, ns, turnM * base / l + f32(i) * 2.3); let g0 = transpose(turnM) * t.yzw; let v = vec3<f32>(g0.x * 0.82 - g0.z * 0.57, g0.y, g0.x * 0.57 + g0.z * 0.82);
    let amt = array<f32, 6>(0.140, 0.105, 0.036, 0.016, 0.012, 0.012)[i]; sg += select(g0, v, windy) * see * amt * soft * (0.55 + 0.9 * a1) * select(select(1.0, patches, i > 0), 1.0 - 0.75 * life, i > 3); turnM = spin3 * turnM; l *= 0.36; } }
  // Wind-cut relief: long narrow crests. Two fixed wind directions blend over the slope. The axis itself must never vary:
  // turning coordinates kilometres from the origin by a stepped noise value breaks the snow into blocks.
  let blown = smoothstep(0.50, 0.74, nz(nt, ns, w / 71.0 + 2.0).x) * (1.0 - groomed) * 0.34 * (1.0 - life); let veer = smoothstep(0.38, 0.62, broad * 0.6 + a1 * 0.4); let bow = (nz(nt, ns, w / 5.7 + 3.0).x - 0.5) * 1.6; var sl = 2.7;
  if (blown > 0.0 && px < 0.97) { for (var i = 0; i < 3; i++) { let see = 1.0 - smoothstep(0.10, 0.36, px / sl); if (see <= 0.0) { break; }
    for (var j = 0; j < 2; j++) { let ax = select(vec2<f32>(0.921, 0.390), vec2<f32>(0.267, 0.964), j == 1); let cr = vec2<f32>(-ax.y, ax.x); let part = select(1.0 - veer, veer, j == 1); if (part <= 0.0) { continue; }
      let t = nz(nt, ns, vec3<f32>((dot(p, cr) + bow * sl * 0.3) / (sl * 0.55), w.y / 9.0, dot(p, ax) / (sl * 2.4)) + f32(i) * 4.1 + f32(j) * 7.7); let flank = clamp((t.x - 0.5) * 7.0, -1.0, 1.0); let crest = 1.0 - abs(t.x * 2.0 - 1.0); let dcr = cr * t.y; let dax = ax * t.w * 0.35; let amt = blown * part * see * (0.25 + 0.75 * crest) * (0.30 - 0.05 * f32(i));
      sg += vec3<f32>(dcr.x + dax.x, 0.0, dcr.y + dax.y) * -flank * amt; } sl *= 0.37; } }
  var sunk = 1.0; let open9 = life * (1.0 - smoothstep(0.10, 0.60, groomed)) * (1.0 - bare); if (open9 > 0.01) { let s9 = slopes(w, g.yz, px, open9, dpx, dpy, nt, ns, crumbT, ss, c.a * k * (1.0 - 0.38 * alive)); sg += vec3<f32>(s9.x, 0.0, s9.z) * nearby * ${lightNew ? 'mix(mix(2.0, 0.75, smoothstep(0.20, 0.42, length(g.yz))), 0.4, smoothstep(0.015, 0.20, px))' : '0.4'}; sunk = s9.y; }
  if (life > 0.0 && groomed > 0.1) { let roll = swells(w, px, nt, ns) * life * smoothstep(0.10, 0.60, groomed) * (1.0 - bare) * (1.0 - smoothstep(0.02, 0.2, road)); sg += vec3<f32>(roll.x, 0.0, roll.y); }
  // Streets: what cars and boots pressed flat keeps nothing of the wind's forms and has its own (src/snow/street.js). Runs win where they cross a road.
  let road9 = max(tread.z - 1.0, 0.0) * (1.0 - groomed) * (1.0 - bare); let firm = max(min(tread.z, 1.0) * (1.0 - groomed) * (1.0 - bare), min(road9 * 8.0, 1.0)); sg = sg * (1.0 - firm) + vec3<f32>(tread.x, 0.0, tread.y) * (1.0 - groomed) * (1.0 - bare); sunk = mix(sunk, select(min(tread.w, 1.0), 1.0, road9 > 0.0), firm);
  // The run itself: machine passes 5 m wide, ribs that survive only where nobody has ridden, and the day's old cuts.
  let onRun = groomed * step(abs(lane.x), 200.0); let side = lane.zw; let pass5 = abs(fract(lane.x / 5.2) - 0.5) * 5.2; var wear = 0.0; var press = 0.0;
  if (onRun > 0.05 && px < 2.2) {
    let busy = smoothstep(14.0, 2.0, abs(lane.x)); wear = smoothstep(0.30, 0.66, nz(nt, ns, vec3<f32>(lane.x / 1.9, lane.y / 17.0, 3.0)).x * 0.62 + a2 * 0.18 + busy * 0.26);
    let across = abs(dot(dpx, side)) + abs(dot(dpy, side)); var rib = 0.0; if (across < 0.013 && wear < 0.995 && road < 0.12) { let tuft = nz(nt, ns, vec3<f32>(lane.x / 0.16, lane.y / 0.55, 5.0)).x; let patchy = nz(nt, ns, vec3<f32>(lane.x / 1.1, lane.y / 3.2, 8.0)).x; let phase = lane.x * 139.6 + (nz(nt, ns, vec3<f32>(lane.x / 0.7, lane.y / 1.6, 1.0)).x - 0.5) * 1.6; rib = (cos(phase) + 0.22 * cos(phase * 2.0 + 0.6) * (1.0 - smoothstep(0.002, 0.006, across))) * 0.10 * (0.45 + 1.1 * tuft) * smoothstep(0.24, 0.46, patchy) * (1.0 - wear) * (1.0 - smoothstep(0.004, 0.013, across)) * (1.0 - smoothstep(0.04, 0.12, road)) * (1.0 - smoothstep(0.0004, 0.0030, abs(cut.x))); } let seam = exp(-pow((pass5 - 2.6) / 0.09, 2.0)) * 0.10 * (1.0 - smoothstep(0.03, 0.12, px));
    var pull = 0.0;
    for (var j = 0; j < 3; j++) { let fj = f32(j); let cellL = 61.0 + fj * 13.0; let run0 = floor(lane.y / cellL); let r1 = hash(vec2<f32>(run0, fj * 7.0 + 1.0)); let r2 = hash(vec2<f32>(run0, fj * 7.0 + 2.0)); let w0 = 6.2831853 / (17.0 + 26.0 * r1); let amp = 1.2 + 4.5 * r2; let ph = r1 * 40.0 + fj; let at = (r2 - 0.5) * 15.0 + amp * sin(lane.y * w0 + ph); let bend = amp * w0 * cos(lane.y * w0 + ph); let far = sqrt(1.0 + bend * bend); if (abs(lane.x - at) > 0.45 + 1.4 * far) { continue; } let t3 = nz(nt, ns, vec3<f32>(lane.y / 8.0, fj * 3.3 + r1 * 9.0, 2.0)); let gone = smoothstep(0.29, 0.44, t3.x); let u = (lane.x - at - (t3.y * 0.05 + (t3.x - 0.5) * 0.7)) / sqrt(1.0 + bend * bend);
      let ends = smoothstep(0.0, 6.0, lane.y - run0 * cellL) * smoothstep(0.0, 6.0, (run0 + 1.0) * cellL - lane.y); let hard = abs(sin(lane.y * w0 + ph)); let scrape = step(0.80, hash(vec2<f32>(run0, fj + 31.0))); var wide = mix(0.11, 0.030, hard) + 0.20 * scrape; wide *= 0.6 + 0.9 * t3.x; let see = ends * gone * (1.0 - smoothstep(wide * 0.8, wide * 3.5, px)); let q1 = u / wide; pull += q1 * exp(-q1 * q1) * see * mix(0.02, 0.09, hard) * (1.0 - 0.6 * scrape); press += exp(-q1 * q1) * see * 0.5; }
    pull += (rib + seam * (1.0 - wear * 0.6)) * (1.0 - life * smoothstep(0.14, 0.36, used)) * (1.0 - smoothstep(0.03, 0.22, press));
    sg += vec3<f32>(side.x, 0.0, side.y) * pull * onRun; sg *= 1.0 + 0.35 * wear * onRun * (1.0 - smoothstep(0.02, 0.2, px));
  }
  let broken = smoothstep(0.002, 0.012, abs(cut.x)) * smoothstep(0.75, 1.25, length(cut.yz));
  // Your own trail: a soft trough full of loose snow, never a polished wall.
  sg += vec3<f32>(cut.y, 0.0, cut.z) * (1.0 - bare) * 0.62; let trail = smoothstep(0.004, 0.035, abs(cut.x)) * (1.0 - smoothstep(0.03, 0.14, px)) * (1.0 - bare);
  if (trail > 0.0) { let q1 = nz(nt, ns, w / 0.42 + 3.0); let q2 = nz(nt, ns, w / 0.13 + 8.0); let c1 = scan(crumbT, ss, p / 0.83, dpx / 0.83, dpy / 0.83); sg += (vec3<f32>(q1.y, 0.0, q1.w) * 0.16 + vec3<f32>(q2.y, 0.0, q2.w) * 0.10 * (1.0 - smoothstep(0.01, 0.05, px)) + vec3<f32>(c1.x, 0.0, c1.y) * 0.055) * trail; }
  if (groomed > 0.05 && px < 1.3) { let near1 = 1.0 - smoothstep(0.7, 1.3, px);
    let fresh = 1.0 - smoothstep(0.0004, 0.0030, abs(cut.x)); let chop = smoothstep(0.30, 0.62, nz(nt, ns, w / 3.1 + 2.0).x) ; let lump = scan(crumbT, ss, p / 2.9, dpx / 2.9, dpy / 2.9);
    let rough3 = groomed * fresh * (1.0 - bare) * near1; let crowd = wear * onRun; sg += vec3<f32>(lump.x, 0.0, lump.y) * (0.007 + (0.012 + 0.030 * crowd) * chop) * rough3 * (1.0 - 0.75 * life); ridden = clamp(1.0 + (lump.z - 1.0) * 0.04 * chop, 0.90, 1.04) * rough3 + 1.0 - rough3; }
  // Real snow, scanned: fine grain on the open surface, crumbs wherever something broke it.
  let pg = p + cut.yz / max(length(cut.yz), 0.05) * cut.x; var pit = 0.0;
  if (px < 0.8 && dist >= 0.0) { let trade = smoothstep(0.35, 0.65, nz(nt, ns, w / 1.7 + 9.0).x); let r2 = mat2x2<f32>(0.7986, 0.6018, -0.6018, 0.7986);
    let ga = scan(grainT, ss, pg / 1.63, dpx / 1.63, dpy / 1.63); let gb = scan(grainT, ss, r2 * pg / 2.41, r2 * dpx / 2.41, r2 * dpy / 2.41); let gbs = transpose(r2) * gb.xy;
    let fine = mix(ga.xy, gbs, trade) * (0.019 + 0.036 * smoothstep(5.0, 0.8, dist)) * (1.0 - 0.45 * groomed) * (1.0 - smoothstep(0.3, 0.8, px)) * (1.0 - ${lightNew ? '0.88' : '0.8'} * life); sg += vec3<f32>(fine.x, 0.0, fine.y); pit = clamp((1.0 - mix(ga.z, gb.z, trade)) * 6.0, -1.0, 1.0) * (1.0 - smoothstep(0.3, 0.8, px)) * (1.0 - life); }
  var grit = 1.0; if (broken > 0.0) { let cr1 = scan(crumbT, ss, pg / 1.1, dpx / 1.1, dpy / 1.1); let deep = min(abs(cut.x), 0.16); let floor1 = smoothstep(0.0, -0.02, cut.x); sg += vec3<f32>(cr1.x, 0.0, cr1.y) * broken * (0.05 + deep * 0.85 * (0.4 + 0.6 * floor1)) * (1.0 - smoothstep(0.02, 0.10, px)); grit = mix(1.0, clamp(cr1.z, 0.6, 1.12), broken * min(0.10 + deep * 1.2, 0.30)); }
  let rn = normalize(nR - (rg - nR * dot(rg, nR)));
  let sn = normalize(nS - (sg - nS * dot(sg, nS)));
  let n = normalize(mix(sn, rn, smoothstep(0.30, 0.80, bare))); // fracture planes belong to open rock, never to a dusting over it
  // Woods too far away for single trees. Seen from the side they hide the snow between them, so half a wood already looks like a whole one; and a wood is
  // dark: needles, trunks and its own shade, a little lighter high up where more snow hangs in it. Checked against photographs (docs/SKYLINE.md).
  let wood = max(k * smoothstep(0.03, 0.22, c.b) * smoothstep(1900.0, 2600.0, dist), (1.0 - k) * known * (1.0 - pow(1.0 - clamp(cv.r, 0.0, 1.0), 2.4))); let trees = smoothstep(0.10, 0.62, wood + ((a2 - 0.5) * 0.35 * f13 + (a1 - 0.5) * 0.25 * f47) * smoothstep(0.02, 0.2, wood)) * 0.95;
  let hung = smoothstep(${wgsl(belt(1300))}, ${wgsl(belt(2200))}, g.x) * (0.35 + 0.9 * a2) * min(hang / 0.62, 1.4); let needles = mix(vec3<f32>(0.019, 0.025, 0.020), vec3<f32>(0.105, 0.115, 0.122), hung * 0.55);
  let albedo = mix(mix(mix(vec3<f32>(0.88, 0.905, 0.94), vec3<f32>(0.94, 0.95, 0.96), a2) * (1.0 - 0.05 * wear * onRun - 0.05 * min(press, 1.0)), stone, bare), needles, trees);
  let glint = (1.0 - bare) * (1.0 - firm); /* loose crystals sparkle, trodden ones do not */
  return mat4x4<f32>(vec4<f32>(n, mix(mix(mix(0.72, 0.6, groomed), 0.52, firm), 0.9, max(bare, trees))), vec4<f32>(albedo, max(bare, trees)), vec4<f32>(glint * (1.0 - 0.6 * wear), groomed, max(1.0 + cav * 0.3 * bare, 0.55) * (1.0 - 0.22 * rim) * (1.0 - 0.07 * pit * (1.0 - bare)) * mix(grit * ridden * sunk, 1.0, bare), 0.0), vec4<f32>(mix(a2, 0.5 * tread.w, step(0.02, road9)), 1.0 - 0.05 * wear * onRun - 0.05 * min(press, 1.0), wear, select(-0.001 * (firm + road9),  1.0, (C0 > 0.02 && (bare > 0.0 || rim > 0.004)) || trees > 0.001)));
}
${slopes}
fn scan(t: texture_2d<f32>, s: sampler, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec3<f32> { let v = textureSampleGrad(t, s, uv, dx, dy).xyz; return vec3<f32>((v.xy - 0.502) * 8.0, v.z * 2.0); }
fn nz(t: texture_3d<f32>, s: sampler, p: vec3<f32>) -> vec4<f32> { let v = textureSampleLevel(t, s, p / 24.0, 0.0); return vec4<f32>(v.x, (v.yzw - 0.5) * 4.05); }
fn hash(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// No two sizes of block share their cracks: each is turned and stretched its own way, and its rows wander.
fn joints(p: vec3<f32>, i: i32, t: vec4<f32>) -> vec3<f32> { let a = f32(i) * 2.17 + 0.4; let c = cos(a); let s = sin(a); let lean = 0.32 * sin(f32(i) * 1.7 + 1.0); let q = vec3<f32>(c * p.x + s * p.z, p.y + lean * p.x, c * p.z - s * p.x); return q * (vec3<f32>(1.15, 2.05, 1.5) + 0.45 * vec3<f32>(sin(a * 3.1), sin(a * 1.9), sin(a * 2.3))) + t.yzw * 0.16 + t.x * vec3<f32>(0.9, 1.3, 0.7) + f32(i) * 1.9; }
fn shifted(p: vec3<f32>) -> vec3<f32> { let row = floor(p.y); return vec3<f32>(p.x + hash(vec2<f32>(row, 1.7)), p.y, p.z + hash(vec2<f32>(row, 5.3))); }
fn block(p: vec3<f32>) -> vec4<f32> { let c = floor(shifted(p)); var q = fract(vec4<f32>(c.xyzx) * vec4<f32>(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); let h = fract((q.xxyz + q.yzzw) * q.zywx); return vec4<f32>(h.xyz - 0.5, h.w); }
fn blockEdge(p: vec3<f32>) -> f32 { let f = abs(fract(shifted(p)) - 0.5); return 0.5 - max(f.x, max(f.y, f.z)); }`);

// The rock as the laser saw it, against the winter surface: height, slope east and south, and whether it is known here (tools/bake_crags.py).
const cragFn =
  wgslFn(`fn cragAt(p: vec2<f32>, pm: f32, much: f32, area: vec4<f32>, idx: texture_2d<f32>, tex: texture_2d<f32>) -> vec4<f32> {
  if (pm > 3.0 || much < 0.01) { return vec4<f32>(0.0); } let u = p - area.xy; if (any(u < vec2<f32>(2.0)) || any(u > area.zw - 2.0)) { return vec4<f32>(0.0); }
  let c = floor(u${maps ? '' : ' * 0.5'}); let f = u${maps ? '' : ' * 0.5'} - c - 0.5; let cell = vec2<i32>(c)${maps ? '' : ' * 2'}; let e = textureLoad(idx, cell / 64, 0).rg; let n = i32(e.r * 255.0 + 0.5) + 256 * i32(e.g * 255.0 + 0.5); if (n == 0) { return vec4<f32>(0.0); }
  let at = vec2<i32>((n - 1) % 240, (n - 1) / 240) * ${maps ? '68 + 2 + cell % 64' : '34 + 1 + (cell % 64) / 2'}; let wx = vec3<f32>(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x)); let wy = vec3<f32>(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y)); let ex = vec3<f32>(f.x - 0.5, -2.0 * f.x, f.x + 0.5); let ey = vec3<f32>(f.y - 0.5, -2.0 * f.y, f.y + 0.5); var o = vec3<f32>(0.0);
  for (var r = 0; r < 3; r++) { let h = vec3<f32>(textureLoad(tex, at + vec2<i32>(-1, r - 1), 0).r, textureLoad(tex, at + vec2<i32>(0, r - 1), 0).r, textureLoad(tex, at + vec2<i32>(1, r - 1), 0).r); let row = dot(h, wx); o += vec3<f32>(row * wy[r], dot(h, ex) * wy[r], row * ey[r]); }
  // Where the neighbouring page is missing, the shape eases out instead of stopping at a straight line.
  let q = u - floor(u / 64.0) * 64.0; let ends = vec2<f32>(textureDimensions(idx)) - 1.0; let page = vec2<f32>(cell / 64); var keep = 1.0; let gap = min(q, 64.0 - q); let side = select(vec2<f32>(1.0), vec2<f32>(-1.0), q < vec2<f32>(32.0));
  if (gap.x < 6.0 && all(textureLoad(idx, vec2<i32>(clamp(page + vec2<f32>(side.x, 0.0), vec2<f32>(0.0), ends)), 0).rg == vec2<f32>(0.0))) { keep *= smoothstep(0.0, 6.0, gap.x); }
  if (gap.y < 6.0 && all(textureLoad(idx, vec2<i32>(clamp(page + vec2<f32>(0.0, side.y), vec2<f32>(0.0), ends)), 0).rg == vec2<f32>(0.0))) { keep *= smoothstep(0.0, 6.0, gap.y); }
  return vec4<f32>((o.x * 255.0 - 128.0) * 0.05 * keep, o.yz * ${maps ? 12.75 : 6.375} * keep, keep);
}`);

// The same rock as true relief, not only as light and shade: the laser's shape, and blocks down to a hand's width pushed out along the rock's own
// normal, so edges jut and overhang. It must follow the sizes, offsets and strengths of the paint in surfaceFn, or light and shape disagree.
const reliefFn =
  wgslFn(`fn relief(p: vec2<f32>, h: vec3<f32>, r: f32, much: f32, crag: vec4<f32>, lay: vec4<f32>, blocks: f32, nt: texture_3d<f32>, ns: sampler) -> vec3<f32> {
  let on = smoothstep(0.16, 0.50, much); if (on <= 0.0 || r > 250.0) { return vec3<f32>(0.0); } let up = clamp(crag.x, -1.2, 5.0) * crag.w * on * (1.0 - smoothstep(190.0, 245.0, r)); let w = vec3<f32>(p.x, h.x + up, p.y);
  let nW = normalize(vec3<f32>(-h.y, 1.0, -h.z)); let nR = normalize(vec3<f32>(-h.y - crag.y * crag.w, 1.0, -h.z - crag.z * crag.w)); let lb = (lay.zw * 255.0 - 128.0) / 127.0; let bn = normalize(vec3<f32>(lb.x, sqrt(max(1.0 - dot(lb, lb), 0.03)), lb.y)); let along = normalize(vec3<f32>(bn.z + 1e-3, 0.0, -bn.x)); let dipv = cross(bn, along); let sx = mix(1.4, 3.4, lay.x);
  let qr = vec3<f32>(dot(w, along) / sx, dot(w, bn), dot(w, dipv) / 1.5); var out1 = 0.0; var l = 61.0 * 0.37 * 0.37;
  for (var i = 2; i < 6; i++) { let see = 1.0 - smoothstep(l * 5.0, l * 11.0, r / max(nW.y, 0.15)); /* corners lie further apart on a wall: blocks smaller than that would become saw teeth */ if (see > 0.0) { let t = textureSampleLevel(nt, ns, (qr / l + f32(i) * 3.7) / 24.0, 0.0); let bp = rShift(rJoints(qr / l, i, vec4<f32>(t.x, (t.yzw - 0.5) * 4.05))); let c = floor(bp); var q = fract(vec4<f32>(c.xyzx) * vec4<f32>(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); let b = fract((q.xxyz + q.yzzw) * q.zywx); /* the same numbers as block() in the paint: what sticks out is what is bare */ out1 += ((t.x - 0.5) * 0.24 + (b.w - 0.5) * 0.12 + dot(fract(bp) - 0.5, b.xyz - 0.5) * 0.24) * l * see * select(crag.w, 0.0, i == 2); /* the laser knows everything from a metre up, so nothing that big is made up; and where it gave no shape, nothing is */ } l *= 0.37; }
  let steep = smoothstep(0.90, 0.60, nR.y); return vec3<f32>(0.0, up, 0.0) + nR * out1 * blocks * on * (0.25 + 0.75 * steep);
}
fn rJoints(p: vec3<f32>, i: i32, t: vec4<f32>) -> vec3<f32> { let a = f32(i) * 2.17 + 0.4; let c = cos(a); let s = sin(a); let lean = 0.32 * sin(f32(i) * 1.7 + 1.0); let q = vec3<f32>(c * p.x + s * p.z, p.y + lean * p.x, c * p.z - s * p.x); return q * (vec3<f32>(1.15, 2.05, 1.5) + 0.45 * vec3<f32>(sin(a * 3.1), sin(a * 1.9), sin(a * 2.3))) + t.yzw * 0.16 + t.x * vec3<f32>(0.9, 1.3, 0.7) + f32(i) * 1.9; }
fn rHash(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn rShift(p: vec3<f32>) -> vec3<f32> { let row = floor(p.y); return vec3<f32>(p.x + rHash(vec2<f32>(row, 1.7)), p.y, p.z + rHash(vec2<f32>(row, 5.3))); }`);

// What the painted maps cannot hold: your own trail, and grain too fine to store. xyz tilt, w shade.
const snowNearFn =
  wgslFn(`fn snowNear(w: vec3<f32>, cut: vec3<f32>, px: f32, dist: f32, groomed: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, grainT: texture_2d<f32>, crumbT: texture_2d<f32>, ss: sampler, life: f32) -> vec4<f32> {
  if (px >= 0.8) { return vec4<f32>(cut.y * 0.62, 0.0, cut.z * 0.62, 1.0); }
  let p = w.xz; var sg = vec3<f32>(cut.y, 0.0, cut.z) * 0.62; let trail = smoothstep(0.004, 0.035, abs(cut.x)) * (1.0 - smoothstep(0.03, 0.14, px)); let pg = p + cut.yz / max(length(cut.yz), 0.05) * cut.x;
  if (trail > 0.0) { let q1 = nzN(nt, ns, w / 0.42 + 3.0); let q2 = nzN(nt, ns, w / 0.13 + 8.0); let c1 = scanN(crumbT, ss, p / 0.83, dpx / 0.83, dpy / 0.83); sg += (vec3<f32>(q1.y, 0.0, q1.w) * 0.16 + vec3<f32>(q2.y, 0.0, q2.w) * 0.10 * (1.0 - smoothstep(0.01, 0.05, px)) + vec3<f32>(c1.x, 0.0, c1.y) * 0.055) * trail; }
  let trade = smoothstep(0.35, 0.65, nzN(nt, ns, w / 1.7 + 9.0).x); let r2 = mat2x2<f32>(0.7986, 0.6018, -0.6018, 0.7986); let seen = 1.0 - smoothstep(0.3, 0.8, px);
  let ga = scanN(grainT, ss, pg / 1.63, dpx / 1.63, dpy / 1.63); let gb = scanN(grainT, ss, r2 * pg / 2.41, r2 * dpx / 2.41, r2 * dpy / 2.41); let gbs = transpose(r2) * gb.xy;
  let fine = mix(ga.xy, gbs, trade) * (0.019 + 0.036 * smoothstep(5.0, 0.8, dist)) * (1.0 - 0.45 * groomed) * seen * (1.0 - 0.8 * life); sg += vec3<f32>(fine.x, 0.0, fine.y); let pit = clamp((1.0 - mix(ga.z, gb.z, trade)) * 6.0, -1.0, 1.0) * seen * (1.0 - life);
  var grit = 1.0; let broken = smoothstep(0.002, 0.012, abs(cut.x)) * smoothstep(0.75, 1.25, length(cut.yz));
  if (broken > 0.0) { let cr1 = scanN(crumbT, ss, pg / 1.1, dpx / 1.1, dpy / 1.1); let deep = min(abs(cut.x), 0.16); let floor1 = smoothstep(0.0, -0.02, cut.x); sg += vec3<f32>(cr1.x, 0.0, cr1.y) * broken * (0.05 + deep * 0.85 * (0.4 + 0.6 * floor1)) * (1.0 - smoothstep(0.02, 0.10, px)); grit = mix(1.0, clamp(cr1.z, 0.6, 1.12), broken * min(0.10 + deep * 1.2, 0.30)); }
  return vec4<f32>(sg, (1.0 - 0.07 * pit) * grit);
}
fn scanN(t: texture_2d<f32>, s: sampler, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec3<f32> { let v = textureSampleGrad(t, s, uv, dx, dy).xyz; return vec3<f32>((v.xy - 0.502) * 8.0, v.z * 2.0); }
fn nzN(t: texture_3d<f32>, s: sampler, p: vec3<f32>) -> vec4<f32> { let v = textureSampleLevel(t, s, p / 24.0, 0.0); return vec4<f32>(v.x, (v.yzw - 0.5) * 4.05); }`);

// Track depth and slope from the wrapping window, faded out at its rim.
const trackFn = wgslFn(`fn track(p: vec2<f32>, buf: ptr<storage, array<f32>, read>, focus: vec2<f32>) -> vec3<f32> {
  let e = abs(p - focus); let fade = 1.0 - smoothstep(16.0, 19.0, max(e.x, e.y)); if (fade <= 0.0) { return vec3<f32>(0.0); }
  let u = p / ${CELL} - 0.5; let i = vec2<i32>(floor(u)); let za = ((i.y - 1) & ${N - 1}) * ${N}; let zb = ((i.y + 2) & ${N - 1}) * ${N}; let ca = (i.x - 1) & ${N - 1}; let cb = (i.x + 2) & ${N - 1};
  if (buf[za + ca] == 0.0 && buf[za + cb] == 0.0 && buf[zb + ca] == 0.0 && buf[zb + cb] == 0.0) { return vec3<f32>(0.0); } // untouched snow, which is nearly all of it
  let f = u - floor(u); let wx = twgt(f.x); var wz = twgt(f.y); let dx = tslp(f.x); var dz = tslp(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) { var h = vec4<f32>(0.0); let y = ((i.y + r - 1) & ${N - 1}) * ${N}; for (var c = 0; c < 4; c++) { h[c] = buf[y + ((i.x + c - 1) & ${N - 1})]; } let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]); }
  return fade * vec3<f32>(o.x, o.yz / ${CELL});
}
fn twgt(t: f32) -> vec4<f32> { return 0.5 * vec4<f32>(-t*t*t + 2.0*t*t - t, 3.0*t*t*t - 5.0*t*t + 2.0, -3.0*t*t*t + 4.0*t*t + t, t*t*t - t*t); }
fn tslp(t: f32) -> vec4<f32> { return 0.5 * vec4<f32>(-3.0*t*t + 4.0*t - 1.0, 9.0*t*t - 10.0*t, -9.0*t*t + 8.0*t + 1.0, 3.0*t*t - 2.0*t); }`);
// The long memory: the same trail at 12.5 cm, handed over where the fine window ends.
const farFn = wgslFn(`fn farTrack(p: vec2<f32>, buf: ptr<storage, array<f32>, read>, focus: vec2<f32>, px: f32, near: f32) -> vec3<f32> {
  let e = abs(p - focus); let m = max(e.x, e.y); let on = smoothstep(near, near + 3.0, m) * (1.0 - smoothstep(108.0, 120.0, m)); if (on <= 0.0) { return vec3<f32>(0.0); }
  let u = p / ${FAR_CELL} - 0.5; let i = vec2<i32>(floor(u));
  // Nearly all snow is untouched. Four looks tell, and only ground near a trail pays for the smooth read.
  let y0 = ((i.y - 1) & ${FAR_N - 1}) * ${FAR_N}; let y1 = ((i.y + 1) & ${FAR_N - 1}) * ${FAR_N}; let y2 = ((i.y + 2) & ${FAR_N - 1}) * ${FAR_N}; let xa = (i.x - 1) & ${FAR_N - 1}; let xb = (i.x + 1) & ${FAR_N - 1}; let xc = (i.x + 2) & ${FAR_N - 1};
  if (buf[y0 + xa] == 0.0 && buf[y1 + xb] == 0.0 && buf[y0 + xc] == 0.0 && buf[y2 + xa] == 0.0 && buf[y2 + xc] == 0.0) { return vec3<f32>(0.0); }
  let f = u - floor(u); let wx = fwgt(f.x); var wz = fwgt(f.y); let dx = fslp(f.x); var dz = fslp(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) { var h = vec4<f32>(0.0); let y = ((i.y + r - 1) & ${FAR_N - 1}) * ${FAR_N}; for (var c = 0; c < 4; c++) { h[c] = buf[y + ((i.x + c - 1) & ${FAR_N - 1})]; } let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]); }
  return on * vec3<f32>(o.x, o.yz / ${FAR_CELL} * (1.0 - smoothstep(0.25, 1.2, px)));
}
fn fwgt(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; }
fn fslp(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(-s*s, 3.0*t*t - 4.0*t, -3.0*s*s + 4.0*s, t*t) * 0.5; }`);
// Ice crystals. Each cell of a grid sized to the pixel (the mean of its two sides: by the longer one, dots grew five wide where you look along the snow) holds one tiny mirror with its own tilt; it flashes only when that
// tilt sends the sun into the eye. Two grid sizes are blended, so sparkle neither swims nor pops as you move.
const glintFn = wgslFn(`fn glints(p: vec2<f32>, px: f32, n: vec3<f32>, h: vec3<f32>, dist: f32) -> f32 {
  if (dist > 48.0) { return 0.0; } let l = log2(max(px * 1.6, 0.006)); let lo = floor(l); let f = l - lo; let hs = h.xz / max(h.y, 0.08) - n.xz / max(n.y, 0.08); var sum = 0.0;
  for (var k = 0; k < 2; k++) { let cs = exp2(lo + f32(k)); let q = p / cs + f32(k) * 17.3 + lo * 3.7; let c = floor(q); let r = gh(c); let at = fract(q) - 0.5 - (r.xy - 0.5) * 0.5;
    ${lightNew ? 'let wide = step(0.5, fract(r.y * 5.3 + r.z * 2.7)); let miss = 2.0 * length(hs / (1.0 + sqrt(1.0 + dot(hs, hs))) - (r.zw - 0.5) * mix(0.50, 1.15, wide)); /* half the crystals lie nearly flat, the others stand at any angle: with the sun behind him a few still flash, as in the film */' : 'let tilt = (r.zw - 0.5) * 1.3; let miss = length(hs - tilt) ;'} let dotty = smoothstep(0.42, 0.10, length(at)); let luck = fract(r.x * 7.7 + r.w * 3.1); let bright = 0.12 + 2.0 * luck * luck * luck * luck${lightNew ? ' + 0.5 * wide * luck' : ''}; /* most crystals are tiny, a few flash */
    sum += dotty * bright * smoothstep(0.075, 0.010, miss) * select(1.0 - f, f, k == 1); }
  return sum * (1.0 - smoothstep(20.0, 48.0, dist));
}
fn gh(p: vec2<f32>) -> vec4<f32> { var q = fract(vec4<f32>(p.xyxy) * vec4<f32>(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }`);
// box: which part of the map `tex` holds, see `boxed` in snow/ways.js
const wayFirm = wgslFn(firmCode);
const laneFn = wgslFn(`fn lane(p: vec2<f32>, groomed: f32, tex: texture_2d<f32>, area: vec4<f32>, box: vec3<i32>) -> vec4<f32> {
  if (groomed < 0.004) { return vec4<f32>(999.0, 0.0, 1.0, 0.0); } let u = (p - area.xy) / 8.0 - 0.5; let i = vec2<i32>(floor(u)); let f = u - floor(u); let lo2 = vec2<i32>(0, box.z); let hi = vec2<i32>(textureDimensions(tex)) - 1; let to = lo2 - box.xy;
  // Smooth over nine cells, so groomed lines curve. Only where runs meet does it fall back to the four nearest.
  let ce = floor(u + 0.5); let q = u - ce; let wx = vec3<f32>(0.5 * (0.5 - q.x) * (0.5 - q.x), 0.75 - q.x * q.x, 0.5 * (0.5 + q.x) * (0.5 + q.x)); let wy = vec3<f32>(0.5 * (0.5 - q.y) * (0.5 - q.y), 0.75 - q.y * q.y, 0.5 * (0.5 + q.y) * (0.5 + q.y)); let ex = vec3<f32>(q.x - 0.5, -2.0 * q.x, q.x + 0.5); let ey = vec3<f32>(q.y - 0.5, -2.0 * q.y, q.y + 0.5);
  var sm = vec2<f32>(0.0); var sg = vec2<f32>(0.0); var s0 = vec2<f32>(1e9); var s1 = vec2<f32>(-1e9); for (var r = 0; r < 3; r++) { for (var k = 0; k < 3; k++) { let t = textureLoad(tex, clamp(vec2<i32>(ce) + vec2<i32>(k - 1, r - 1) + to, lo2, hi), 0).rg; s0 = min(s0, t); s1 = max(s1, t); sm += t * wx[k] * wy[r]; sg += vec2<f32>(t.x * ex[k] * wy[r], t.x * wx[k] * ey[r]); } }
  if (s1.x - s0.x < 24.0 && s1.y - s0.y < 44.0) { return vec4<f32>(sm, sg / max(length(sg), 1e-4)); } let a = textureLoad(tex, clamp(i + to, lo2, hi), 0).rg; let b = textureLoad(tex, clamp(i + vec2<i32>(1, 0) + to, lo2, hi), 0).rg; let c = textureLoad(tex, clamp(i + vec2<i32>(0, 1) + to, lo2, hi), 0).rg; let d = textureLoad(tex, clamp(i + vec2<i32>(1, 1) + to, lo2, hi), 0).rg;
  // Where two runs meet the numbers jump; use the nearest corner there instead of smearing between them.
  let lo = min(min(a, b), min(c, d)); let mx = max(max(a, b), max(c, d)); if (mx.x - lo.x > 13.0 || mx.y - lo.y > 26.0) { return vec4<f32>(999.0, 0.0, 1.0, 0.0); }
  let v = mix(mix(a, b, f.x), mix(c, d, f.x), f.y); let gr = vec2<f32>(mix(b.x - a.x, d.x - c.x, f.y), mix(c.x - a.x, d.x - b.x, f.x)); return vec4<f32>(v, gr / max(length(gr), 1e-4));
}`);
const grooveShade =
  wgslFn(`fn grooveShade(p: vec2<f32>, h0: f32, slope: vec2<f32>, sun: vec3<f32>, buf: ptr<storage, array<f32>, read>, focus: vec2<f32>) -> f32 {
  let e = abs(p - focus); if (max(e.x, e.y) > 16.0 || abs(h0) < 1e-4) { return 1.0; } let flat1 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat1; let rise = sun.y / flat1 - dot(slope, dir); var open = 1.0; let j = fract(sin(dot(p, vec2<f32>(91.7, 47.3))) * 4375.5);
  for (var k = 0; k < 9; k++) { let t = 0.012 + (f32(k) + j) * (0.016 + f32(k) * 0.010); let q = vec2<i32>(floor((p + dir * t) / ${CELL})); let h = buf[(q.y & ${N - 1}) * ${N} + (q.x & ${N - 1})]; open = min(open, 1.0 - smoothstep(0.003 + t * 0.012, 0.018 + t * 0.12, h - h0 - rise * t)); } return open;
}`);
// Sixteen looks with smooth weights: the edge of a shadow is soft and lies perfectly still.
// Read by hand: the ground has no sampler to spare (16 at most).
const wellsFn = wgslFn(`fn wells(p: vec2<f32>, at: vec2<f32>, eye: vec2<f32>, tex: texture_2d<f32>) -> vec4<f32> {
  let far = length(p - eye); let u = (p - at) / 64.0; if (far > 25.0 || max(abs(u.x), abs(u.y)) > 0.49) { return vec4<f32>(0.0); } // fades by true distance: the window itself moves in steps
  let q = (u + 0.5) * 1024.0 - 0.5; let i = vec2<i32>(floor(q)); let f = q - floor(q);
  return smoothstep(25.0, 16.0, far) * (vec4<f32>(-4.0, -4.0, -4.0, 0.0) + mix(mix(textureLoad(tex, i, 0), textureLoad(tex, i + vec2<i32>(1, 0), 0), f.x), mix(textureLoad(tex, i + vec2<i32>(0, 1), 0), textureLoad(tex, i + vec2<i32>(1, 1), 0), f.x), f.y));
}`);
// The highest thing in every small square of a shadow picture and right round it (as far as softShadow looks from any point in the square, and one dot more: src/shade-edges.js). One look here says that nothing stands before the sun, on most of the snow, or how far away the farthest of it can be.
const TOPS = 256;
const topsFn = wgslFn(`fn topsOf(at: vec2<f32>, tex: texture_2d<f32>) -> f32 {
  let c = i32(textureDimensions(tex).x) / ${TOPS}; let a = vec2<i32>(at) * c; let end = vec2<i32>(textureDimensions(tex)) - 1; var top = -1e5;
  for (var y = -3; y < c + 3; y++) { for (var x = -3; x < c + 3; x++) { top = max(top, textureLoad(tex, clamp(a + vec2<i32>(x, y), vec2<i32>(0), end), 0).r); } } return top;
}`);
const wideFn = wgslFn(`fn sunlitWide(id: vec2<u32>, peak: texture_2d<f32>, far: texture_2d<f32>, sun: vec3<f32>) -> f32 {
  let p0 = vec2<f32>(id) * 20.0 - 19990.0; let y0 = two(textureLoad(peak, vec2<i32>((p0 + 20000.0) / 10.0), 0)) * ${LAND.wide[1]} + ${wgsl(mountain.maps.wide[0] + 3)}; let flat2 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat2; let rise = sun.y / flat2; var open = 1.0; var t = 30.0;
  for (var i = 0; i < 120; i++) {
    let p = p0 + dir * t; let y = y0 + rise * t; if (y > ${LAND.top} || max(abs(p.x), abs(p.y)) > 49900.0) { break; } var h = 0.0;
    if (max(abs(p.x), abs(p.y)) < 19980.0) { h = two(textureLoad(peak, vec2<i32>((p + 20000.0) / 10.0), 0)) * ${LAND.wide[1]} + ${LAND.wide[0]}; } else { h = two(textureLoad(far, vec2<i32>((p + 50000.0) / 25.0), 0)) * ${LAND.far[1]} ${LAND.far[0][0] === '-' ? '-' : '+'} ${LAND.far[0].replace('-', '')}; }
    open = min(open, 0.5 + (y - h + t * t / 14800000.0) / (6.0 + t * 0.012)); if (open <= 0.0) { break; } t += max(12.0, t * 0.035);
  }
  return smoothstep(0.0, 1.0, open);
}
${whole}`);
/** meta: terrain.json, where the near map lies in the wide one. */
const shadowFn = meta => wgslFn(`fn sunlit(id: vec2<u32>, tex: texture_2d<f32>, peak: texture_2d<f32>, sun: vec3<f32>) -> f32 {
  let size = vec2<i32>(textureDimensions(tex) / 68u * 64u); let p0 = vec2<f32>(id) * 2.0 + 1.0; let y0 = tiled(tex, vec2<i32>(p0)) + 0.6;
  let flat2 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat2; let rise = sun.y / flat2; var open = 1.0; var t = 6.0;
  for (var i = 0; i < 190; i++) {
    let q = vec2<i32>(p0 + dir * t * 0.5); let y = y0 + rise * t; if (y > ${LAND.top}) { break; } var h = 0.0;
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) { let w = vec2<i32>((vec2<f32>(q) * 2.0 + vec2<f32>(${wgsl(20000 + meta.west)}, ${wgsl(20000 + meta.north)})) / 10.0); if (any(w < vec2<i32>(0)) || any(w > vec2<i32>(3999))) { break; } h = two(textureLoad(peak, w, 0)) * ${LAND.wide[1]} + ${LAND.wide[0]}; } else { h = tiled(tex, q); }
    open = min(open, 0.5 + (y - h) / (0.6 + t * 0.012)); if (open <= 0.0) { break; }
    t += max(3.0, t * 0.032);
  }
  return smoothstep(0.0, 1.0, open);
}
fn tiled(tex: texture_2d<f32>, i: vec2<i32>) -> f32 { let t = (i >> vec2<u32>(6u)) * 68; return two(textureLoad(tex, t + vec2<i32>(67, 0), 0)) / 16.0${LAND.base} + two(textureLoad(tex, t + (i & vec2<i32>(63)) + 1, 0)) * two(textureLoad(tex, t + vec2<i32>(67, 1), 0)) / 1048560.0; }
${whole}`);

const dataTex = (d, w, h, f, t, filter = THREE.NearestFilter) => {
  const x = new THREE.DataTexture(d, w, h, f, t);
  x.magFilter = x.minFilter = filter;
  x.needsUpdate = true;
  return x;
};

/** The lowest of every four. */
const lowest = ({ data, w, h }) => {
  const W = Math.ceil(w / 2), H = Math.ceil(h / 2), out = new Float32Array(W * H).fill(Infinity);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) { const k = (j >> 1) * W + (i >> 1); if (data[o] < out[k]) out[k] = data[o]; }
  return { data: out, w: W, h: H };
};
/** The laser's rock in pages of 68 (64 and a border of 2) becomes pages of 34: 2 m a point instead of 1. */
const coarser = (d, w) => {
  const W = w >> 1,
    H = Math.floor(d.length / w) >> 1,
    out = new Uint8Array(W * H);
  // every page starts on an even place, so two by two never mixes two pages
  for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o++) out[o] = (d[2 * j * w + 2 * i] + d[2 * j * w + 2 * i + 1] + d[(2 * j + 1) * w + 2 * i] + d[(2 * j + 1) * w + 2 * i + 1] + 2) >> 2;
  return out;
};
/** For maps only the graphics chip reads: once it has its own copy, ours is let go. */
const handOver = t => {
  t.onUpdate = () => {
    t.image.data = null;
    t.onUpdate = null;
  };
  return t;
};

const CRISP = 0.7; // the grain of the snow is read as if the picture had this much smaller points: the lens is shaken from picture to picture, and the smoothing adds up what each one saw
const FAR = 900; // metres before the camera, from where the ground is painted by its lighter program (see `color`)
// Unpacked beside the game, not by it: an <img> is unpacked at the moment it goes to the graphics chip, and everything waits.
// Asked for right here, while the map is still loading, so that they are there for the first picture.
const pictures = Object.fromEntries(
  ['grain', 'crumb', 'rock'].map(n => {
    const t = letGo(new THREE.Texture());
    bringPicture(`/scan/${n}.webp`, at => new THREE.ImageBitmapLoader().loadAsync(at)).then(image => smaller(image, maps === 2 ? 1 : 0.5)).then(image => Object.assign(t, { image, needsUpdate: true }));
    return [n, t];
  }),
);
// Street lamps: a warm white, bright under each lamp and soon dark between two of them (the map reaches from one to the next, and lit evenly the whole village lay in beige).
const pool = g => g.mul(g).mul(0.4);
const posts = bringLamps();
export class TerrainView {
  group = new THREE.Group();
  shapes = new THREE.Scene(); // the ground's bare form; what you see of it is `sheet`
  focus = uniform(new THREE.Vector2());
  rider = uniform(new THREE.Vector2());
  sunDir = uniform(new THREE.Vector3(0, 1, 0));
  sunColor = uniform(new THREE.Color());
  ambient = uniform(new THREE.Color());
  viewProj = uniform(new THREE.Matrix4());
  prevViewProj = uniform(new THREE.Matrix4());
  shadowMat = uniform(new THREE.Matrix4());
  riderEye = uniform(new THREE.Vector3());
  cloudMat = uniform(new THREE.Matrix4()); // the snow he throws, seen from the sun (src/snow/powder.js)
  riderReach = uniform(200);
  riderWent = uniform(new THREE.Vector3()); // how far he came since the last picture: his shadow with him
  rides = uniform(0); // 1 while the player rides, 0 in the films
  board = uniform(new THREE.Vector4()); // where his board touches the snow: middle, and which way it points (0 0 while he flies): no sky gets under it
  tick = uniform(0);
  time = uniform(0);
  wind = uniform(1);
  pixR = uniform(new THREE.Vector3());
  pixU = uniform(new THREE.Vector3());
  band = uniform(0, 'uint');
  nextBand = 0;
  left = 0;
  done = new THREE.Vector3();
  dusk = uniform(0); // src/sky.js
  lamps = uniform(0);
  air = uniform(1);
  mist = uniform(1);
  gold = uniform(1);
  glowBack = uniform(0);
  sea = uniform(0); // cloud lying in the valleys, see src/weather.js
  skyDir = uniform(new THREE.Vector3(0, 1, 0));
  skyLean = uniform(0);
  dawn = uniform(0); // the sun just under or over the horizon: snow is warm on its side and deep blue away from it
  posts = new Lamps();
  snowDay = new SnowDay(this);
  pure = uniform(0); // set by the weather
  back = uniform(0); // film days: how strongly the air between us and far mountains glows towards the sun
  cloudToday = uniform(1);
  beyond = uniform(new THREE.Color(1, 1, 1)); // light left on the land more than 14 km away, when clouds stand over it
  treeSnow = uniform(0.62); // snow on the trees today, 0 to 1 (set by the weather): woods too far away for single trees whiten with it
  snowing = uniform(0); // 0 to 1: it snows, and the air is full of white light from everywhere (src/weather.js)
  dims = uniform(new THREE.Vector3()); // what a metre of today's air takes away of each colour
  cloudLight = uniform(new THREE.Vector3()); // the light inside a cloud that snows, the same from every side. The sky of such a day is made of it too
  passing = uniform(1); // light left under the cloud that is over the rider now (src/weather.js)
  constructor(
    cam,
    meta,
    ground,
    { far, peak, cover, tiles, rock10, stone, crags, cragIdx, walls },
    sky,
    tracks,
    casterTex,
    lanes, // and below them where cars drive and people walk (src/snow/ways.js)
    roads,
  ) {
    if (walls) {
      this.walls = new Walls(...walls, this.focus);
      ground.touch = this.walls.touch;
      this.walls.hides = (...o) => ground.hides(...o);
    }
    const spill = villageSpill(),
      scans = {};
    for (const n in pictures) {
      const t = pictures[n];
      Object.assign(t, {
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        flipY: false,
        colorSpace: THREE.NoColorSpace,
        anisotropy: 4,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      // A shader may hold only 16 samplers. A texture marked `nearest` brings none of its own and is read through the one of `grain`.
      if (n !== 'grain') t.minFilter = t.magFilter = THREE.NearestFilter;
      scans[n] = texture(t);
    }
    const roadTex = new THREE.DataTexture(maps ? roads : halved(roads, meta.width >> 1, meta.height >> 1, 2), meta.width >> (maps ? 1 : 2), meta.height >> (maps ? 1 : 2), THREE.RGFormat, THREE.UnsignedByteType);
    // Only asked whether a mountain hides a tree: two bytes are enough, as they round down (a tree too many is drawn then, never one too few).
    const deepest = maps ? ground.low : lowest(ground.low);
    this.lowTex = dataTex(Uint16Array.from(deepest.data, THREE.DataUtils.toHalfFloat), deepest.w, deepest.h, THREE.RedFormat, THREE.HalfFloatType);
    Object.assign(roadTex, {
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      unpackAlignment: 1,
      needsUpdate: true,
    });
    this.lampAt = p => {
      const u = p.sub(this.area.xy).div(this.area.zw),
        e = abs(u.sub(0.5));
      return pool(texture(roadTex, u).level(0).g)
        .mul(this.lamps)
        .mul(smoothstep(0.495, 0.48, max(e.x, e.y)));
    };
    // Orange and white apart, as src/snow/lamps.js says.
    const glowAt = p => spill.lamps(p, lampGlow(texture(roadTex, p.sub(this.area.xy).div(this.area.zw)).level(0).g)),
      // The eye sets its white between the warm lamps and the sky: among lamps the light of the sky looks bluer, so what they do not reach is blue and never brown.
      warm = (s, sky) => {
        if (tracks.wobble) return vec3(1.3, 0.49, 0.08).mul(s.x).add(vec3(...LAMPS[1].tint).mul(s.y).mul(1.4)); // the camera of the new snow leaves colours as they are: the red it took to look orange turned snow pink here
        const c = vec3(...LAMPS[0].tint).mul(s.x).add(vec3(...LAMPS[1].tint).mul(s.y)), all = s.x.add(s.y).toVar();
        return c.mul(1.4).add(sky.mul(vec3(-0.25, 0.02, 0.25)).mul(all.div(all.add(dot(sky, vec3(0.3, 0.6, 0.1)).mul(0.3)).max(1e-6))));
      };
    /** Lamp light on snow at wp (its true height) that faces n: from where each lamp stands (src/snow/lamps.js). Only inside an `Fn`. */
    this.lampOnSnow = (wp, n, glow = glowAt(wp.xz), far, sky = this.skyLight(n).toVar()) => warm((far ? glow : lampSnow(this.posts, wp, n, glow)).mul(this.lamps).toVar(), sky);
    /** The same on walls, cars, people and all that stands about. By day nothing of it is worked out. Only inside an `Fn`. */
    this.lampOnThing = (wp, n) => {
      const all = vec3(0).toVar();
      If(this.lamps.greaterThan(0), () => { all.assign(warm(lampThing(this.posts, wp, n, glowAt(wp.xz)).mul(this.lamps).toVar(), this.skyLight(n).toVar())); });
      return all;
    };
    /** The same on level snow, for the shadows of people: worked out at every corner, so without the single lamps. */
    this.lampOnLevel = p => Fn(() => warm(glowAt(p).mul(this.lamps).toVar(), this.skyLight(vec3(0, 1, 0)).toVar()))();
    posts.then(b => b && (this.posts.hang(b.list, (x, z) => ground.height(x, z)), spill.lay(this.posts.all))).catch(e => console.warn('No lamp light on the snow', e));
    const box = boxed(lanes, meta), laneTex = handOver(new THREE.DataTexture(box.data, box.width, box.height, THREE.RGFormat, THREE.FloatType));
    Object.assign(laneTex, { needsUpdate: true, box, numbers: lanes });
    box.data = null; // the page itself reads the whole map, `numbers`
    Object.assign(this.snowDay, { ground, lanes: laneTex, cam });
    const W = meta.width,
      H = meta.height,
      cw = W >> 1,
      ch = H >> 1;
    this.area = uniform(new THREE.Vector4(meta.west, meta.north, W * 2, H * 2));
    this.heightTex = dataTex(new Uint8Array(ground.tiles.buffer), ground.tw, ground.th, THREE.RGFormat, THREE.UnsignedByteType);
    const pair = d => {
      const t = dataTex(new Uint8Array(d.buffer), 4000, 4000, THREE.RGFormat, THREE.UnsignedByteType);
      return t;
    };
    this.farTex = pair(far);
    this.peakTex = pair(peak); // 16 bits as two bytes
    // Real cover of the mountains around: R trees, G open sky, B bare rock, A broken ground.
    const coverTex = dataTex(maps ? cover : halved(cover, 2000, 2000, 4), maps ? 2000 : 1000, maps ? 2000 : 1000, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    coverTex.minFilter = THREE.LinearMipmapLinearFilter;
    coverTex.generateMipmaps = true;
    coverTex.anisotropy = 4;
    // How much rock, everywhere; how it is built; and in the ski area its true shape at 1 m, in pages.
    const mipped = t =>
        Object.assign(t, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, unpackAlignment: 1 }),
      rockTex = mipped(dataTex(maps ? rock10 : halved(rock10, 4000, 4000, 1), maps ? 4000 : 2000, maps ? 4000 : 2000, THREE.RedFormat, THREE.UnsignedByteType, THREE.LinearFilter)),
      stoneTex = dataTex(stone, 2000, 2000, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter),
      cragTex = dataTex(maps ? crags : coarser(crags, 16320), maps ? 16320 : 8160, crags.length / 16320 / (maps ? 1 : 2), THREE.RedFormat, THREE.UnsignedByteType),
      cragPage = Object.assign(
        dataTex(cragIdx, Math.ceil(meta.width / 32), Math.ceil(meta.height / 32), THREE.RGFormat, THREE.UnsignedByteType),
        { unpackAlignment: 1 },
      ),
      cragOf = (p, pm, much) => cragFn({ p, pm, much, area: this.area, idx: texture(cragPage), tex: texture(cragTex) });
    [this.farTex, this.peakTex, coverTex, rockTex, stoneTex, cragTex, cragPage, roadTex, this.lowTex].forEach(handOver);
    const ctl = dataTex(maps === 2 ? ground.control : halved(ground.control, cw, ch, 4), maps === 2 ? cw : cw >> 1, maps === 2 ? ch : ch >> 1, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    ctl.minFilter = THREE.LinearMipmapLinearFilter;
    ctl.generateMipmaps = true;
    ctl.anisotropy = 4;
    if (maps < 2) handOver(ctl); // a copy of its own
    const sw = maps === 2 ? cw : cw >> 1, sh = maps === 2 ? ch : ch >> 1; // 8 m a point: the edge of a mountain's shadow is wider than that anyway
    // One number a point needs one byte. Not every chip lets a program write such pictures: then it is four.
    const slim = graphics.slim ? { format: THREE.RedFormat, type: THREE.UnsignedByteType } : {};
    this.shadowTex = Object.assign(new THREE.StorageTexture(sw, sh), slim);
    Object.assign(this.shadowTex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    const lit = shadowFn(meta);
    this.shadowPass = Fn(() => {
      const id = uvec2(instanceIndex.mod(sw), instanceIndex.div(sw).add(this.band));
      textureStore(
        this.shadowTex,
        id,
        vec4(lit({ id: maps === 2 ? id : id.mul(2), tex: texture(this.heightTex), peak: texture(this.peakTex), sun: this.sunDir }), 0, 0, 1),
      ).toWriteOnly();
    })().compute(sw * Math.ceil(sh / BANDS)); // rows beyond the last are written nowhere
    // The same for every mountain around, 20 m at a time.
    this.wideTex = Object.assign(new THREE.StorageTexture(2000, 2000), slim);
    Object.assign(this.wideTex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.wideBand = uniform(0, 'uint');
    this.widePass = Fn(() => {
      const id = uvec2(instanceIndex.mod(2000), instanceIndex.div(2000).add(this.wideBand));
      textureStore(
        this.wideTex,
        id,
        vec4(wideFn({ id, peak: texture(this.peakTex), far: texture(this.farTex), sun: this.sunDir }), 0, 0, 1),
      ).toWriteOnly();
    })().compute(2000 * (2000 / BANDS));

    const noise3 = (this.noise3 = texture3D(noiseTexture()));
    // How many dots across the sun's pictures have (middle and wide; near), and how much wider a dot is than in the full ones.
    const dots = { low: 1024, medium: 1024, ultra: 2048 },
      CAST = dots[graphics.get('shadows')],
      across = uniform(CAST),
      nearer = uniform(CAST / 2),
      blunt = uniform(2048 / CAST);
    /** Smaller or larger pictures of the sun's view, from the next one on. True if anything changed. */
    this.castDots = step => {
      const n = dots[step];
      if (n === across.value) return false;
      across.value = n;
      nearer.value = n / 2;
      blunt.value = 2048 / n;
      this.castTex.setSize(n, n);
      this.castFar.setSize(n, n);
      this.castNear.setSize(n / 2, n / 2);
      this.castInto.forEach((t, k) => t.setSize(k ? n : n / 2, k ? n : n / 2));
      return true;
    };
    // Shadow map around the camera for trees, buildings and lifts: stores distance towards the sun, and how much of the dot the thing covers (src/shade-edges.js).
    const covered = (w, h) => new THREE.RenderTarget(w, h, { type: THREE.UnsignedIntType, format: THREE.RedIntegerFormat, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false }),
      drawn = n => new THREE.RenderTarget(n, n, { type: THREE.FloatType, format: THREE.RedFormat, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }),
      large = drawn(CAST);
    this.castInto = [drawn(CAST / 2), large, large]; // what the sun's view is drawn into: near, middle, wide
    this.castTex = covered(CAST, CAST);
    // Around the trunks (drawn by the forest): how deep the snow has sunk, its slope both ways, and how much sky the crown takes. 64 m wide.
    this.wells = new THREE.RenderTarget(1024, 1024, {
      type: THREE.HalfFloatType,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    this.wellAt = uniform(new THREE.Vector2(1e6, 1e6));
    const wellFn = (p, eye = cameraPosition.xz) => wellsFn({ p, at: this.wellAt, eye, tex: texture(this.wells.texture) });
    this.castMat = uniform(new THREE.Matrix4());
    this.castAt = uniform(new THREE.Vector3());
    this.castFar = covered(CAST, CAST);
    this.farMat = uniform(new THREE.Matrix4());
    this.farAt = uniform(new THREE.Vector3());
    // Right round the camera, 4.5 cm a dot: single branches. 46 m wide.
    this.castNear = covered(CAST / 2, CAST / 2);
    this.nearMat = uniform(new THREE.Matrix4());
    this.nearAt = uniform(new THREE.Vector3());
    // The highest thing in each square of these pictures, side by side: near, middle, wide.
    this.tops = new THREE.RenderTarget(TOPS * 3, TOPS, { type: THREE.FloatType, format: THREE.RedFormat, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false });
    const topsOf = this.castInto.map(from => new THREE.QuadMesh(Object.assign(new THREE.NodeMaterial(), { fragmentNode: vec4(topsFn({ at: screenCoordinate.xy.mod(TOPS), tex: texture(from.texture) }), 0, 0, 1), depthTest: false, depthWrite: false })));
    /** To be called when one of the three has been drawn: 0 near, 1 middle, 2 wide. */
    this.topped = (renderer, k) => {
      const { tops } = this, clear = renderer.autoClear;
      tops.viewport.set(k * TOPS, 0, TOPS, TOPS);
      renderer.autoClear = false;
      renderer.setRenderTarget(tops);
      topsOf[k].render(renderer);
      renderer.setRenderTarget(null);
      renderer.autoClear = clear;
      (this.shadeEdges ??= new ShadeEdges(renderer)).run(this.castInto[k], [this.castNear, this.castTex, this.castFar][k], [0.5, 0.6, 2.5][k], tops, k * TOPS);
    };
    this.castFrom = uniform(new THREE.Vector3());
    /** Where the camera is, also while the sun's own view is drawn (there `cameraPosition` is the sun, 2500 m off): whatever is only there near him asks this. */
    this.near = select(length(cameraPosition.sub(this.castFrom)).greaterThan(1200), this.castFrom, cameraPosition);
    this.castDepth = wp => dot(wp.sub(this.castFrom), this.sunDir).add(5000); // while a shadow picture is being drawn. Never below 0: colours are cut off there
    const look = (wp, far) => {
        const u = (far ? this.farMat : this.castMat).mul(vec4(wp, 1)).xy;
        return vec2(u.x, u.y.oneMinus()).mul(across);
      },
      deep = (wp, far) => dot(wp.sub(far ? this.farAt : this.castAt), this.sunDir).add(5000),
      low = max(this.sunDir.y, 0.12);
    const nearPart = d => smoothstep(158, 118, d),
      farPart = d => smoothstep(860, 640, d);
    // The sun is half a degree wide, so an edge is as wide as a hundredth of the way to what throws it: 15 cm under a fir, 2 m
    // from the top of a lift tower in the evening. Each picture has the edge its dots give it, and the three are mixed by that distance.
    // How far away it is only a look as wide as the widest of these edges can tell: asked of the finest picture alone, the soft edge of a lift tower broke off where that one saw the tower no more, along straight lines.
    // Each picture costs sixteen dots, read four at a time; whole numbers may only be read so by a sampler that mixes nothing, and three.js gives that to a depth alone (`exact`: nothing else is ever read of it). `tops` spares them where nothing stands before the sun, and where nothing stands far enough away for the coarser one.
    const exact = texture(new THREE.RenderTarget(1, 1, { count: 0, depthTexture: Object.assign(new THREE.DepthTexture(1, 1), { minFilter: THREE.LinearFilter, name: 'exact' }) }).depthTexture);
    const top = (k, u) => texture(this.tops.texture).load(ivec2(u.mul(TOPS)).clamp(0, TOPS - 1).add(ivec2(k * TOPS, 0))).r,
      both = (a, b) => a.x.mul(a.y).add(b.x.mul(b.y)).div(max(a.x.add(b.x), 1e-6)); // how far away what shades is, from two pictures
    this.cast = Fn(([wp]) => {
      const d = length(wp.sub(cameraPosition)).toVar(),
        k = nearPart(d).toVar(),
        fine = vec2(0).toVar(),
        mid = vec2(0).toVar(),
        wide = vec2(0).toVar(),
        ends = smoothstep(14, 18, d).toVar(); // where the near picture comes to its end
      If(d.lessThan(18), () => {
        const u = this.nearMat.mul(vec4(wp, 1)).xy.toVar(), at = vec2(u.x, u.y.oneMinus()).toVar(),
          deep1 = dot(wp.sub(this.nearAt), this.sunDir).add(5000).add(float(0.05).div(low).add(0.05).mul(blunt)).toVar();
        If(top(0, at).greaterThan(deep1), () => {
          fine.assign(softShadow({ sm: sampler(exact), tex: texture(this.castNear.texture), p: at.mul(nearer), d: deep1 }));
        });
      });
      If(k.greaterThan(0), () => {
        const at = look(wp, false).toVar(), deep1 = deep(wp, false).add(float(0.22).div(low).add(0.2).mul(blunt)).toVar();
        If(top(1, at.div(across)).greaterThan(deep1.add(select(ends.greaterThan(0), 0, 20))), () => {
          mid.assign(softShadow({ sm: sampler(exact), tex: texture(this.castTex.texture), p: at, d: deep1 }));
        });
      });
      const more = max(ends, smoothstep(20, 70, both(fine, mid))).toVar(); // how much the coarser pictures have to say
      If(d.lessThan(860), () => {
        const at = look(wp, true).toVar(), deep1 = deep(wp, true).add(float(0.75).div(low).add(0.6).mul(blunt)).toVar();
        If(top(2, at.div(across)).greaterThan(deep1.add(select(k.lessThan(1), 0, 50))), () => {
          wide.assign(softShadow({ sm: sampler(exact), tex: texture(this.castFar.texture), p: at, d: deep1 }));
        });
      });
      const own = max(k.oneMinus(), smoothstep(50, 200, both(mid, wide))); // high things near by: their edge is wider than the middle picture can draw
      return mix(fine.x, mix(mid.x, wide.x.mul(farPart(d)), own), more).oneMinus();
    });
    /** One plain look at the same shadow maps, for things lit per corner instead of per pixel. seen = where the thing itself stands.
        eye: where it is seen from. Compute steps have no camera and must name it. */
    this.castFor = (wp, seen, eye = cameraPosition) => {
      const d = length(seen.sub(eye)),
        k = nearPart(d),
        one = (map, far, bias) => step(deep(wp, far).add(blunt.mul(bias)), float(texture(map.texture).load(ivec2(look(wp, far).clamp(0, across.sub(1)))).r.shiftRight(12)).mul(0.01));
      return one(this.castTex, false, 0.6)
        .mul(k)
        .add(one(this.castFar, true, 1.4).mul(k.oneMinus()).mul(farPart(d)))
        .oneMinus();
    };
    /** The same answer, but a picture is only asked where it has a say: for the many corners of trees, nearly all of which need one of the two or none. */
    this.castOne = Fn(([wp, seen]) => {
      const d = length(seen.sub(cameraPosition)).toVar(),
        k = nearPart(d).toVar(),
        shut = float(0).toVar(),
        one = (map, far, bias) => step(deep(wp, far).add(blunt.mul(bias)), float(texture(map.texture).load(ivec2(look(wp, far).clamp(0, across.sub(1)))).r.shiftRight(12)).mul(0.01));
      If(k.greaterThan(0), () => {
        shut.assign(one(this.castTex, false, 0.6).mul(k));
      });
      If(k.lessThan(1).and(d.lessThan(860)), () => {
        shut.addAssign(one(this.castFar, true, 1.4).mul(k.oneMinus()).mul(farPart(d)));
      });
      return shut.oneMinus();
    });
    this.castPlain = wp => this.castFor(wp, wp);
    /** How much the rider's silhouette blocks the sun at a point. */
    this.riderShade = wp => {
      const s = this.shadowMat.mul(vec4(wp, 1)).xy;
      return texture(casterTex, vec2(s.x, s.y.oneMinus()))
        .level(0)
        .r.mul(step(max(abs(s.x.sub(0.5)), abs(s.y.sub(0.5))), 0.48));
    };
    const uvOf = p => p.sub(this.area.xy).div(this.area.zw);
    const ground3 = p =>
      groundFn({ p, near: texture(this.heightTex), sm: sampler(noise3), peak: texture(this.peakTex), far: texture(this.farTex), area: this.area });
    /** Height of the snow at a place, for things laid on it. */
    this.groundAt = p => ground3(p).x;
    this.groundShape = ground3;
    this.ctlOf = p => texture(ctl, uvOf(p)).level(0);
    if (this.walls) this.walls.slope = p => ground3(p).yz;
    if (this.walls) this.walls.rocky = p => texture(ctl, uvOf(p)).level(0).g;
    this.noiseAt = p => noise3.sample(p.div(24)).level(0).r;
    this.lumpAt = p => noise3.sample(p.div(24)).level(0).mul(vec4(1, 4.05, 4.05, 4.05)).sub(vec4(0, 2.025, 2.025, 2.025)); // both in one look: the noise, and its slope
    this.slopeAt = p => noise3.sample(p.div(24)).level(0).yzw.sub(0.5).mul(4.05); // which way the same noise rises
    this.sunlit = Fn(([p]) => {
      const u = uvOf(p),
        e = abs(u.sub(0.5));
      const w = p.add(20000).div(40000),
        o = abs(w.sub(0.5));
      return mix(
        texture(this.shadowTex, u).level(0).r,
        mix(texture(this.wideTex, w).level(0).r, 1, smoothstep(0.47, 0.499, max(o.x, o.y))),
        smoothstep(0.485, 0.499, max(e.x, e.y)),
      ).mul(this.overcast?.(p) ?? 1); // the shade of real clouds, src/clouds/clouds.js
    });
    const ownSky = Fn(([d]) => {
      const el = asin(d.y.clamp(-1, 1)).div(Math.PI / 2);
      return texture(
        sky.texture,
        vec2(
          atan(d.x, d.z.negate()).div(2 * Math.PI),
          sign(el)
            .mul(sqrt(abs(el)))
            .mul(0.5)
            .add(0.5),
        ),
      ).level(0).rgb;
    });
    this.skyAt = tracks.wobble ? Fn(([d]) => { const c = tracks.wobble.skyAt(d).toVar(); If(this.snowDay.filmed.greaterThan(0), () => void c.assign(ownSky(d))); return c; }) : ownSky; // a real film keeps its own sky
    // Haze thins with altitude, so valleys sit in blue air while summits stay crisp. Cold mist pools on the valley floors: bright
    // where the sun reaches it, blue where a mountain stands in the way. Towards the sun all of it glows.
    // eye: where it is seen from. Compute steps have no camera and must name it (the forest works out its air once per tree).
    // Nearer than 20 m all of it together is less than a thousandth, and high up there is no mist: neither is worked out there.
    const haze = Fn(([color, wp, eye]) => {
      const v = wp.sub(eye).toVar(),
        d = length(v).toVar(),
        out = vec3(color).toVar();
      If(d.greaterThan(20), () => {
        const a = air(wp, eye, v, d);
        out.assign(out.mul(a.pass).add(a.add));
      }).Else(() => {
        out.mulAssign(this.passing); // a cloud's shadow reaches the nearest snow too
      });
      return out;
    });
    /** The same air as two numbers for any colour behind it: what it lets through and what it adds. For whoever works it out once for a whole thing. */
    this.hazeOf = (wp, eye) => {
      const v = wp.sub(eye).toVar(),
        d = length(v).toVar(),
        pass = vec3(this.passing).toVar(),
        add = vec3(0).toVar();
      If(d.greaterThan(20), () => {
        const a = air(wp, eye, v, d);
        pass.assign(a.pass);
        add.assign(a.add);
      });
      return { pass, add };
    };
    const air = (wp, eye, v, d) => {
      const dir = v.div(max(d, 0.01)),
        dy = v.y,
        a = eye.y;
      // (1 - e^-x) / x tends to 1 at eye level. Its series is used there, or the haze vanishes in a line across every slope.
      const mean = x => {
        const flat = abs(x).lessThan(4e-3);
        return flat.select(
          float(1).sub(x.mul(0.5)),
          float(1)
            .sub(exp(x.negate()))
            .div(flat.select(float(1), x)),
        );
      };
      const t = exp(
        d
          .mul(exp(a.div(-2600)))
          .mul(mean(dy.div(2600)))
          .mul(this.air)
          .mul(this.dims),
      );
      const low = float(belt(1290) - 2.2 * 170),
        a1 = max(a, low),
        b1 = max(wp.y, low),
        lie = this.noiseAt(vec3(wp.x.div(1500).add(this.time.div(260)), wp.y.div(420).sub(this.time.div(900)), wp.z.div(1500))),
        swell = float(0).toVar(), // how the top of the cloud sea heaves where this look goes through it
        crest = float(0).toVar(), // and which sides of it face the sun
        small = float(0).toVar(); // free riding: lumps of 100 to 200 m on top, which also tear its edge
      If(this.sea.greaterThan(0).and(a.greaterThan(belt(1350))).and(wp.y.lessThan(belt(1560))), () => {
        const q = eye.xz.add(v.xz.mul(a.sub(belt(1300)).div(a.sub(wp.y).max(a.sub(belt(1300)))))).add(this.time.mul(1.6)).toVar(),
          at = o => this.noiseAt(vec3(q.x.add(o.x).div(1700), 0.31, q.y.add(o.y).div(1700))).mul(0.62).add(this.noiseAt(vec3(q.x.add(o.x).div(560), 0.77, q.y.add(o.y).div(560))).mul(0.38)),
          here = at(vec2(0)).toVar();
        small.assign(this.noiseAt(vec3(q.x.div(210), 0.53, q.y.div(210))).sub(0.5).mul(this.snowDay.life));
        swell.assign(here.sub(0.5).mul(2));
        crest.assign(here.sub(at(this.sunDir.xz.mul(230))).mul(this.sea));
      });
      const m = exp(
          d
            .mul(this.mist.mul(this.sea.mul(swell.mul(1.6).add(2.2).max(0.1)).mul(smoothstep(belt(1560), belt(1300), wp.y.add(small.mul(260)))).add(1)))
            .mul(-9e-4)
            .mul(exp(a1.sub(belt(1290)).div(-170)))
            .mul(mean(b1.sub(a1).div(170)))
            .mul(smoothstep(0.3, 0.66, lie).mul(1.35).add(0.25)),
        ).toVar();
      const mu = max(dot(dir, this.sunDir), 0).toVar(),
        glow = mu.pow(6).mul(0.2).add(mu.pow(40).mul(0.45)).mul(this.gold),
        far = smoothstep(300, 2500, d);
      const behind = this.skyAt(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z))).toVar();
      if (tracks.wobble) behind.assign(mix(behind, tracks.wobble.around, tracks.wobble.sunk)); // the sun is down: the air before the mountains lies in the shade of the earth and is lit by the whole sky, not by the glow behind them (dark rock turned green in it)
      const clean = behind
        .mul(0.85)
        .mul(mix(vec3(1), vec3(1.1, 0.9, 0.93), mu.pow(3).mul(this.gold)))
        .add(this.sunColor.mul(vec3(1.18, 0.86, 0.78)).mul(glow)),
        inscatter = mix(clean, tracks.wobble ? behind : this.cloudLight, this.snowing); // the air is as bright as the sky behind it, or every ridge stands out pale
      // Light goes round so often inside a cloud that it comes out nearly white, in shade too. Blue like the sky it reads as a lake.
      const own1 = mix(this.ambient, vec3(0.88, 1, 1.15).mul(dot(this.ambient, vec3(0.25, 0.5, 0.25))).mul(2.3), this.snowDay.life.mul(this.sea.min(1))), pale = tracks.wobble ? mix(vec3(0.88, 1, 1.15).mul(dot(this.ambient, vec3(0.25, 0.5, 0.25))).mul(this.sea.min(1).mul(1.3).add(1)), own1, this.snowDay.filmed) : own1;
      const bank = vec3(0).toVar();
      If(m.lessThan(0.998), () => {
        bank.assign(
          pale
            .mul(0.92)
            .add(this.sunColor.mul(mix(float(0.16), this.sunlit(wp.xz), far.mul(0.85)).mul(mu.pow(5).mul(0.9).add(0.26))))
            .mul(crest.mul(2.4).clamp(-0.4, 0.5).add(small.mul(0.45)).add(1)),
        );
        if (tracks.wobble) bank.assign(mix(bank, behind, this.snowing)); // while it snows the mist in the valley is part of the same grey, or it shone pale blue round far mountains
      }).Else(() => {
        m.assign(1);
      });
      // Measured in the reference film: 14 to 20 degrees from the sun dark faces 8 km away look 40 to 50 levels of 255 brighter, and blue; at 34 degrees hardly.
      const lit = this.sunColor.mul(vec3(0.5, 0.79, 1)).mul(this.back).mul(mu.pow(16)).mul(exp(d.div(-9000)).oneMinus()).mul(tracks.wobble ? this.snowing.oneMinus() : 1);
      // Under a cloud the camera balances for shade, so sunlit land further off looks warm (reference film, 490 and 790 s).
      const off = this.passing.oneMinus().max(0),
        away = mix(vec3(this.passing), vec3(off.mul(0.3).add(1), off.mul(0.05).add(1), off.mul(-0.3).add(1)), smoothstep(700, 2600, d)).mul(
          mix(vec3(1), this.beyond, smoothstep(10500, 17000, d)),
        );
      return { pass: t.mul(away).mul(m), add: inscatter.mul(t.oneMinus()).mul(m).add(bank.mul(m.oneMinus())).add(lit) };
    };
    this.haze = (color, wp, eye = cameraPosition) => haze(color, wp, eye);
    // Clouds draw slow patches of light and shade over the mountains around you, never over the slope you ride.
    this.cloudShade = (p, dist) =>
      texture(this.cloudTex, p.div(38000).add(0.5).add(this.sunDir.xz.mul(0.04)))
        .level(0)
        .b.mul(smoothstep(1500, 4200, dist))
        .mul(0.62)
        .mul(this.cloudToday)
        .oneMinus();
    // Sky light is not even: near dawn and dusk it pours in from the bright side, which is what shapes snow in shade.
    this.skyLight = Fn(([n]) => {
      const all = this.fullSky(n);
      return mix(vec3(dot(all, vec3(0.3, 0.52, 0.18))).mul(mix(vec3(1.02, 1.0, 1.1), vec3(0.93, 1.0, 1.1), this.snowDay.life)), all, this.snowDay.life.mul(0.18).add(0.42).mul(this.dusk.mul(-0.35).add(1))); // near by, at dusk, houses and snow throw it to and fro until little blue is left
    });
    this.fullSky = Fn(([n]) =>
      mix(this.sunColor, vec3(0.58, 0.92, 1.4).mul(dot(this.sunColor, vec3(0.3, 0.5, 0.2))), 0.94)
        .mul(this.glowBack)
        .mul(float(1.25).sub(n.y.mul(0.5)))
        .add(
          this.ambient
            .mul(n.y.mul(0.5).add(0.5))
            .mul(mix(vec3(1), mix(vec3(0.7, 0.9, 1.16), vec3(1.46, 1.0, 0.82), smoothstep(-0.05, 0.62, dot(n, this.skyDir))), this.dawn.mul(this.snowDay.life)))
            .mul(dot(n, this.skyDir).mul(this.skyLean).mul(1.5).add(this.skyLean.mul(-0.35)).add(1).max(0.62)),
        ),
    );
    // Shared light for everything standing on the mountain: same sun, shadows, sky and haze as the snow.
    this.shade = Fn(([albedo, n, wp, extra]) => {
      const up = n.y.mul(0.5).add(0.5),
        lit = this.sunlit(wp.xz).mul(this.cast(wp)),
        light = this.sunColor
          .mul(lit)
          .mul(max(dot(n, this.sunDir), 0))
          .add(this.skyLight(n))
          .add(this.sunColor.mul(mix(mix(0.09, 0.05, this.snowDay.film), 0.16, lit)).mul(up.oneMinus().add(0.1))); // sunlit snow in front of a shaded wall lights it
      const seen = albedo.mul(light).toVar();
      if (tracks.wobble) {
        // With the snow of wobble-fx whatever is as white as snow and looks up is snow (roofs, cars, caps on posts, huts) and takes the light of the snow round it, or the village stands beige in a white valley.
        const near3 = wp.sub(cameraPosition), white = smoothstep(0.72, 0.84, min(albedo.r, min(albedo.g, albedo.b))).mul(smoothstep(0.1, 0.35, n.y));
        seen.assign(mix(seen, tracks.wobble.look.color({ near3, away: true, far: length(near3), slope: n.xz.negate().div(n.y.max(0.2)), lit, by: noise3 }).mul(albedo.g.div(0.925)), white));
      }
      return this.haze(
        seen.add(albedo.mul(this.lampOnThing(wp, n))).add(extra),
        wp,
      );
    });
    /** Snow lying on the ground, heaps at the roadside: lit as the ground is, with the windows and lamps of the village, or it looks like another stuff. */
    this.snowShade = (n, wp, tone = 1) => Fn(() => {
      // The shadow pictures are asked a little nearer the sun: their dots drew steps on a heap's own flank.
      const lit = this.sunlit(wp.xz).mul(this.cast(wp.add(this.sunDir.mul(0.35)))), up = n.y.mul(0.5).add(0.5), wrap = vec3(0.075, 0.065, 0.06);
      const lamps = this.lampOnSnow(vec3(wp.x, wp.y.add(dot(wp.xz.sub(this.focus), wp.xz.sub(this.focus)).div(14800000)), wp.z), n);
      if (tracks.wobble) {
        const near3 = wp.sub(cameraPosition).toVar(); // the same light as the snow it lies on (src/wobble/look.js), or heaps stand grey beside blue shade
        const own = heaped(tracks.wobble.look, { near3, n, wp, pixel: length(this.pixR), by: noise3 }).toVar(), up1 = own.xyz;
        return this.haze(tracks.wobble.look.color({ near3, away: true, far: length(near3), slope: up1.xz.negate().div(up1.y.max(0.2)), lit, by: noise3 }).mul(own.w).mul(tone).add(spill(wp.xz, this.lamps).add(lamps).mul(0.93)), wp);
      }
      const light = this.sunColor.mul(lit).mul(max(dot(n, this.sunDir).add(wrap).div(wrap.add(1)), 0)).add(this.skyLight(n)).add(this.sunColor.mul(lit.mul(0.08).add(0.02)).mul(up.oneMinus().add(0.12)));
      const V = cameraPosition.sub(wp).normalize(), toward = max(dot(V, this.sunDir).negate(), 0), graze = float(1).sub(max(dot(n, V), 0)), glow = toward.pow(3).mul(graze.pow(3)).mul(0.34).add(toward.pow(12).mul(graze.pow(2)).mul(0.3)).mul(this.snowDay.life.mul(0.1).add(1)); // towards the sun it lights up like the ground
      return this.haze(vec3(0.91, 0.928, 0.95).mul(tone).mul(light.add(this.sunColor.mul(lit).mul(glow)).add(spill(wp.xz, this.lamps)).add(lamps)), wp);
    })();
    // was: where the same point stood one picture ago, for things that move by themselves
    this.velocity = (wp, was = wp) => {
      const a = this.viewProj.mul(vec4(wp, 1)),
        b = this.prevViewProj.mul(vec4(was, 1));
      return vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1);
    };

    const lod = ownUniform(1).onObjectUpdate(({ object }) => object.userData.step),
      at = ownUniform(new THREE.Vector2()).onObjectUpdate(({ object }, u) => u.value.set(object.position.x, object.position.z));
    const slopeAt = (p, y, pm) =>
        slopeFn({
          p,
          y,
          pm,
          near: texture(this.heightTex),
          sm: sampler(noise3),
          peak: texture(this.peakTex),
          far: texture(this.farTex),
          area: this.area,
        }),
      paintAt = o =>
        surfaceFn({
          cv: o.cover,
          known: o.known,
          w: vec3(o.p.x, o.g.x.add(o.cut.x), o.p.y),
          g: o.g,
          c: o.ctlAt,
          k: o.k,
          px: o.px,
          dist: o.dist,
          cut: o.cut,
          much: o.much,
          whole: o.whole,
          crag: o.wall ? o.wall.w.greaterThan(0).select(vec4(o.snowy, o.rise ?? vec2(0), 1), cragOf(o.p, o.pm, o.whole)) : cragOf(o.p, o.pm, o.whole),
          wall: o.wall ?? vec4(0),
          to: o.to ?? vec3(0),
          lay: o.lay,
          road: o.road,
          dpx: o.dpx,
          dpy: o.dpy,
          lane: laneFn({ p: o.p, groomed: o.ctlAt.r.mul(o.k), tex: texture(laneTex), area: this.area, box: ivec3(box.x, box.z, box.rows) }),
          nt: noise3,
          ns: sampler(noise3),
          grainT: scans.grain,
          crumbT: scans.crumb,
          rockT: scans.rock,
          ss: sampler(scans.grain),
          alive: this.snowDay.life,
          used: this.snowDay.used,
          hang: this.treeSnow,
          tread: o.tread ?? vec4(0, 0, 0, 1),
          only: float(tracks.wobble && !globalThis.wobbleSlow ? 1 : 0),
        });
    const seam = (p, much, up) => seamFn({ p, much, up, tex: texture(stoneTex), nt: noise3, s: sampler(noise3) });
    this.paint = new SnowPaint();
    const streetAt = (w, px) => streetSnow({ w, px, area: this.area, lanes: texture(laneTex), nt: noise3, ns: sampler(noise3) });
    const sprayed = dye(ground.jumps);
    this.crumbs = scans.crumb; // torn snow in close-up: slopes and hollows
    this.asphalt = new Asphalt(this, ground, noise3, streetAt, (w, px) => setts({ w, px, area: this.area, lanes: texture(laneTex) }));
    this.ice = new Ice(this, noise3, sampler(noise3));
    /** How deep a place lies inside a road without snow, in metres; below 0 it is snow. */
    this.bareness = (x, z) => inside(lanes, meta, x, z).bare;
    ground.ways = (x, z) => { const { bare, way, stone } = inside(lanes, meta, x, z); return way < 0.15 || ground.surface(x, z, 0) > 0.3 ? 0 : (bare > 0.25 || stone > 0.1) && this.snowing.value < 0.5 ? 2 : 1; };
    ground.beside = (x, z) => Math.max(-inside(lanes, meta, x, z).way, 0); // metres to the next street or path; further than some 8 m it is 99
    this.firmAt = p => wayFirm({ p, area: this.area, lanes: texture(laneTex) }); // how much of a place is street, 0..1; the same as numbers:
    ground.firm = (x, z) => firm(lanes, meta, x, z);
    Object.assign(ground, walks(lanes, meta)); // ground.paved, ground.trod: metres inside a pavement, inside a path trodden behind the bank of a bare road; below 0 beside it, -99 far from any
    this.paint.ways = (x, z) => crossed(lanes, meta, x, z);
    if (tracks.snow) this.paint.near = mix(1.05, 8, this.snowDay.life); // the snow the board cuts itself (src/grain/)
    if (tracks.wobble) this.paint.near = 1000; // of these maps the snow of wobble-fx only needs to know that nothing else shows: they serve right up to the eye
    this.paint.setup((p, px) => {
      const u = uvOf(p),
        e = abs(u.sub(0.5)),
        k = float(1).sub(smoothstep(0.47, 0.499, max(e.x, e.y))),
        g = ground3(p).toVar(),
        whole = mix(texture(rockTex, p.add(20000).div(40000)).level(0).r, texture(ctl, u).level(0).g, k).toVar(),
        tread = streetAt(vec3(p.x, g.x, p.y), px).toVar(),
        boots = trampled({ w: vec3(p.x, g.x, p.y), px, area: this.area, lanes: texture(laneTex), nt: noise3, ns: sampler(noise3), crumb: texture(scans.crumb), cs: sampler(scans.grain) }).toVar(),
        s = paintAt({
          p,
          g,
          px,
          dist: float(-1), // tells the paint to leave out what only the eye's own distance decides
          cut: vec3(0),
          dpx: vec2(px, 0),
          dpy: vec2(0, px),
          cover: texture(coverTex, p.add(20000).div(40000)).level(0),
          known: float(1),
          k,
          ctlAt: texture(ctl, u).level(0),
          road: texture(roadTex, u).level(0).r.mul(k),
          pm: px,
          much: seam(p, whole, vec3(g.y.negate(), 1, g.z.negate()).normalize().y),
          whole,
          lay: heldFn({ lay: texture(stoneTex, p.add(20000).div(40000)).level(0), p: p }),
          tread: tread.z.greaterThan(1.12).select(tread, vec4(tread.xy.add(boots.xy), max(tread.z, boots.w.mul(0.45)), tread.w)),
        }).toVar(),
        n = s.element(0),
        q = s.element(3);
      return { a: vec4(n.x, n.z, s.element(2).z.mul(tread.z.greaterThan(1.12).select(1, boots.z)), q.w), b: vec4(q.x, q.y, s.element(2).y, q.z) };
    });
    // The trail, and how the board lying in it lowers it right now.
    const yields = (p, t) => (tracks.snow ? t : underFn({ p, t, a: tracks.lieAt, b: tracks.lie })),
      trodden = p => yields(p, trackFn({ p, buf: tracks.read, focus: this.rider }));
    // The board planes away the bumps others left: they must not stand up through its deck. In the trail behind it they only sink a little and softly:
    // cut off at its border they left a scratch all along it.
    const planed = (p, cut) => (tracks.snow ? smoothstep(-0.025, -0.004, cut) : smoothstep(-0.14, 0, cut).mul(clearFn({ p, a: tracks.lieAt, b: tracks.lie })));
    const wob = (this.wobble = tracks.wobble), wobMark = property('float', 'wbMark'); // the snow of wobble-fx (src/wobble/)
    if (wob) Object.assign(wob.look.maps, this.snowDay.old, { heap: texture(lumpMap) });
    this.snowDay.anchor = (p, eye) => { // eye: compute steps have no camera and must name it
      if (wob) return vec2(ground3(p).x.add(wellFn(p, eye).x), texture(ctl, uvOf(p)).level(0).r);
      const cut = tracks.snow ? tracks.snow.dent(p, scans.grain) : trodden(p).x;
      return vec2(
        ground3(p).x.add(wellFn(p, eye).x).add(cut)
          .add(this.snowDay.height(p, length(p.sub(this.focus)), ctl, uvOf(p), sampler(scans.grain)).mul(planed(p, cut))),
        texture(ctl, uvOf(p)).level(0).r,
      );
    };
    this.rockShade = uniform(0.8);
    this.rockTint = uniform(new THREE.Vector3(1.3, 1.0, 0.78));
    const lean = varyingProperty('vec2', 'vLean'),
      spot2 = varyingProperty('vec2', 'vSpot'), under = varyingProperty('float', 'vUnder'), dug0 = varyingProperty('float', 'vDug'); // steep ground below a wall's own mesh
    const place = busy =>
      Fn(() => {
        const g = positionGeometry.xz,
          p = g.mul(lod).add(at),
          d = abs(p.sub(this.focus)).div(lod),
          m = smoothstep(QUADS * 0.36, QUADS * 0.46, max(d.x, d.y));
        const g2 = g.sub(abs(g).mod(2).mul(m)),
          q = g2.mul(lod).add(at),
          r = q.sub(this.focus);
        const dent = o => (tracks.snow ? tracks.snow.dent(q.add(o), scans.grain) : float(0)).add(trodden(q.add(o)).x),
          w = lod.mul(0.26).mul(m.add(1)), // at its rim a ring looks as wide as the next one, or a trail steps sideways there
          groove = wob ? wob.look.rise(q, lod.mul(m.add(1)), scans.grain).toVar() : lod.lessThan(0.2).select(
            dent(vec2(w, w))
              .add(dent(vec2(w.negate(), w)))
              .add(dent(vec2(w, w.negate())))
              .add(dent(vec2(w.negate(), w.negate())))
              .mul(0.25)
              .mul(lod.greaterThan(0.1).select(m.oneMinus(), 1)), // only the last ring lets the trail go
            0,
          );
        const h = ground3(q).toVar();
        let height = h.x
          .add(groove)
          .add(lod.lessThan(0.3).select(wellFn(q).x.mul(lod.greaterThan(0.2).select(m.oneMinus(), 1)), 0));
        if (busy) height = height.add(this.snowDay.height(q, length(r), ctl, uvOf(q), sampler(scans.grain)).mul(planed(q, groove)));
        lean.assign(h.yz);
        spot2.assign(q);
        dug0.assign(groove);
        const far1 = max(abs(r.x), abs(r.y)).toVar(),
          shift = vec3(0).toVar();
        under.assign(0);
        If(far1.lessThan(250), () => {
          const much = texture(ctl, uvOf(q)).level(0).g.toVar();
          If(much.greaterThan(0.16), () => {
            shift.assign(
              reliefFn({
                p: q,
                h,
                r: far1,
                much,
                crag: cragOf(q, float(0.5), much),
                lay: heldFn({ lay: texture(stoneTex, q.add(20000).div(40000)).level(0), p: q }),
                blocks: this.blocks,
                nt: noise3,
                ns: sampler(noise3),
              }),
            );
          });
          // Where a wall has its own mesh the ground goes down, straight down: pushed inwards it would come out behind a thin ridge.
          if (this.walls) {
            const own = this.walls.over(q).mul(smoothstep(245, 190, far1)).toVar();
            shift.mulAssign(own.oneMinus()); // the wall brings its own shape: raised by up to 5 m as well, the ground came out through it in stripes and splinters
            shift.y.subAssign(own.mul(length(vec3(h.y, 1, h.z)).clamp(1, 4)).mul(1.6));
            // Steep ground a step beside the wall is that same rock: left white it stood in the rock as a window with straight edges.
            const steep = smoothstep(1.1, 1.5, length(h.yz)).toVar();
            If(steep.greaterThan(0), () => {
              const by = [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(o => this.walls.over(q.add(vec2(...o)))).reduce((a, b) => a.max(b));
              under.assign(own.max(by.mul(this.walls.beside)).mul(steep));
            });
            // Through a hole in a wall the sunk ground shows: where it is steep it is rock too, or it stood there as a white window.
            under.assign(under.max(smoothstep(0.8, 0.95, own).mul(smoothstep(this.walls.floor.x, this.walls.floor.y, length(h.yz)))));
          }
        });
        return vec3(g2.x.add(shift.x.div(lod)), height.add(shift.y).sub(dot(r, r).div(14800000)), g2.y.add(shift.z.div(lod))); // earth curvature with refraction
      })();
    // far: the paint for ground beyond FAR metres, on its own sheet. No track, crumb, glint, stored snow or shadow of his reaches that far (each ends by
    // itself before 610 m), so that program leaves them out: same picture, a fraction of the work.
    const worked = tracks.worked; // snow that hands have shaped (src/handsnow/worked.js)
    const color = (busy, hit, lean, near3, far) =>
      Fn(() => {
        const skips = !globalThis.wobbleSlow; // wobbleSlow: everything is worked out everywhere, to compare (tools/wobble/pair.mjs)
        const wp = hit.toVar(), near0 = near3?.xz.toVar();
        if (tracks.close && !far) // round somebody who walks: from the coarse mesh on to the snow as it really lies there
          If(lean.z.lessThan(0.5).and(abs(lean.w).greaterThan(0.00002).or(tracks.close.weight(near0).greaterThan(0))).and(tracks.close.mid.z.greaterThan(0)).and(length(near3).lessThan(14)), () => {
            const D = normalize(near3).toVar(), go = D.mul(tracks.close.hit(near0, hit.xz, lean.w, D, lean.xy)).toVar();
            wp.addAssign(go); near0.addAssign(go.xz);
          });
        if (wob && !far)
          If(lean.z.lessThan(0.5).and(length(near3).lessThan(18)), () => {
            const D = normalize(near3).toVar(), go = D.mul(wob.look.hit(near3, lean.w, D, lean.xy, scans.grain)).toVar();
            wp.addAssign(go); near3.addAssign(go); near0.addAssign(go.xz);
          });
        const p = wp.xz,
          off = p.sub(this.focus),
          shaped = worked && !far ? lean.z.greaterThan(2.5).toVar() : bool(false),
          isWall = lean.z.greaterThan(0.5).toVar(), // or shaped by hand: both bring their own direction
          nw = unfold({ e: lean.xy }).toVar(),
          g = vec3(wp.y.add(dot(off, off).div(14800000)), isWall.select(nw.xz.negate().div(nw.y.max(0.2)), lean.xy)).toVar(),
          v = cameraPosition.sub(wp),
          dist = length(v),
          V = v.div(dist);
        const u = uvOf(p),
          e = abs(u.sub(0.5)),
          k = float(1).sub(smoothstep(0.47, 0.499, max(e.x, e.y))),
          D = V.negate(),
          sn = isWall.select(nw, normalize(vec3(g.y.negate(), 1, g.z.negate())));
        // Ground covered by one pixel, from the smooth slope. The mesh's own derivatives jump at every triangle and leave facets in the snow.
        const facing = dot(D, sn).min(-0.07),
          foot = q => {
            const o = q.mul(dist);
            return o.sub(D.mul(dot(o, sn).div(facing)));
          },
          foot1x = foot(this.pixR).toVar(),
          foot1y = foot(this.pixU).toVar(),
          dpx = foot1x.xz.toVar(),
          dpy = foot1y.xz.toVar(),
          wide3 = isWall.select(length(foot1x).mul(length(foot1y)).max(1e-8).sqrt(), 0).toVar(),
          px = max(length(dpx), length(dpy)).max(wide3);
        const wide = p.add(20000).div(40000),
          // How fine to read is said by the slope and never left to the chip: it compares the dots side by side, and along a crest the one beside it is a mountain kilometres away. It then took the mean of the whole map, and every crest had dark dashes.
          fine = (map, at, metres) => texture(map, at).grad(dpx.div(metres), dpy.div(metres)),
          cover = fine(coverTex, wide, 40000).toVar(),
          known = smoothstep(19900, 19000, max(abs(p.x), abs(p.y))),
          open = mix(float(0.92), cover.g, known);
        cover.x.mulAssign(max(smoothstep(0.499, 0.4999, max(e.x, e.y)), smoothstep(1900, 2600, dist))); // painted woods: only from where the real trees end, or a strip 500 m wide lay dark between them
        const ctlAt = fine(ctl, u, this.area.zw).toVar(),
          town = fine(roadTex, u, this.area.zw).toVar(),
          well = far ? vec4(0) : wellFn(p).toVar(),
          fresh = tracks.snow && !far ? { cut: tracks.snow.cut(p, dpx, dpy, scans.grain).toVar(), shade: tracks.snow.shade(p, dpx, dpy, scans.grain).toVar() } : null, // the snow the board cuts itself (src/grain/)
          close = far ? null : tracks.close, // somebody walks: 3 mm cells round the feet (src/grain/close.js)
          closer = close ? close.weight(near0).toVar() : float(0),
          closeLit = vec3(1, 1, 0).toVar(), // sun, sky, and what comes back from sunlit walls
          closeWall = float(0).toVar(), // how steep it is there
          afoot = float(0).toVar(), // where that light holds
          farAt = q => farFn({ p: q, buf: tracks.farRead, focus: this.rider, px, near: tracks.snow ? tracks.snow.rim : 16 }),
          farCut = far || wob ? vec3(0) : farAt(p).mul(tracks.snow ? tracks.snow.farther : 1).toVar(), // the new snow leaves a deeper groove
          farShade = float(1).toVar(),
          lain = far || wob ? vec3(0) : trackFn({ p, buf: tracks.read, focus: this.rider }).toVar(),
          pressed = far || wob ? lain : yields(p, lain).toVar(),
          cut = far
            ? vec3(0)
            : pressed
                .mul(closer.oneMinus())
                .add(fresh ? fresh.cut.xyz : vec3(0))
                .add(well.xyz)
                .add(farCut)
                .toVar(),
          old = fresh ? cut.x.sub(fresh.cut.x).sub(farCut.x) : far ? cut.x : cut.x.add(lain.x).sub(pressed.x), // the new snow brings its own shadows
          N = vec3(0, 1, 0).toVar(),
          base = vec3(1).toVar(),
          bare = float(0).toVar(),
          roughAt = float(0.7).toVar(),
          x = vec4(0).toVar(),
          firm = float(0).toVar(), // how firmly the snow is pressed in a street
          road = vec3(0).toVar(), // a road without snow on it (src/snow/asphalt.js): how much of it shows, how white it is painted, and whether tyres run there
          L = this.sunDir;
        // The far groove is shaded too, where its own rim stands before the sun; else it turned pale where the fine snow ends.
        if (fresh)
          If(farCut.x.lessThan(-0.01), () => {
            const way = L.xz.div(length(L.xz).max(1e-4)),
              rise = L.y.div(length(L.xz).max(1e-4)).sub(dot(g.yz, way)).max(0.05);
            const over = q => farAt(p.add(way.mul(q))).x.mul(tracks.snow.farther).sub(farCut.x).sub(rise.mul(q));
            farShade.assign(smoothstep(-0.03, 0.05, max(over(0.14), over(0.26))).oneMinus().mul(0.8).add(0.2));
          });
        const rocky = () => {
        // On a wall one cell of the map is a tall strip: read it broader there, and leave the detail to the rock itself.
        const lift = log2(max(length(dpx).mul(length(dpy)).max(1e-8).sqrt().div(4), float(0.7).div(sn.y.max(0.12))))
            .max(0)
            .toVar(),
          foot1 = texture(ctl, u).level(lift.add(3)).g, // broken rock lies scattered below and beside every cliff
          rockNear = max(texture(ctl, u).level(lift).g, smoothstep(0.1, 0.55, foot1).mul(0.085).mul(ctlAt.r.oneMinus()));
        const lay = heldFn({ lay: texture(stoneTex, wide).level(0), p: wide.mul(40000).sub(20000) }).toVar(),
          rockWide = texture(rockTex, wide).grad(dpx.div(40000), dpy.div(40000)).r,
          // beyond the surveyed 40 km only the slope can tell
          whole = isWall.select(0.55, mix(smoothstep(36, 52, degrees(acos(sn.y.clamp(0, 1)))), mix(rockWide, rockNear, k), known)).toVar(),
          much = isWall.select(0.55, seam(wide.mul(40000).sub(20000), whole, sn.y)).toVar();
          return { lay, whole, much };
        }, always = wob && skips ? null : rocky(); // only where rock may show
        const paintHere = () => {
          const pm = length(dpx).mul(length(dpy)).max(1e-8).sqrt().toVar();
          If(isWall.not(), () => g.assign(slopeAt(p, g.x, pm)));
          const { lay, whole, much } = always ?? rocky(), full = () => {
          const s = paintAt({
            p,
            g,
            px,
            dist,
            cut,
            dpx,
            dpy,
            cover,
            known,
            k,
            ctlAt,
            road: town.r.mul(k),
            pm,
            much,
            whole,
            wall: vec4(nw, wide3),
            snowy: lean.z.sub(1),
            rise: vec2(foot1x.y, foot1y.y),
            to: V,
            lay,
          }).toVar();
          N.assign(s.element(0).xyz);
          roughAt.assign(s.element(0).w);
          base.assign(s.element(1).xyz);
          bare.assign(s.element(1).w);
          x.assign(s.element(2));
          };
          if (always) full();
          else { // clean snow: nothing of the old paint is seen there
            const wood = max(k.mul(smoothstep(0.03, 0.22, ctlAt.b)).mul(smoothstep(1900, 2600, dist)), k.oneMinus().mul(known).mul(cover.r));
            N.assign(normalize(vec3(g.y.negate(), 1, g.z.negate()))); base.assign(vec3(0.91, 0.93, 0.95)); x.assign(vec4(1, smoothstep(0, 1, ctlAt.r.mul(k)), 1, 0));
            If(isWall.or(much.greaterThan(0.02)).or(wood.greaterThan(0)), full);
          }
        };
        if (far) { paintHere(); If(isWall.not().and(town.r.greaterThan(0.2)), () => { const q = streetAt(vec3(p.x, g.x, p.y), px).toVar(); road.assign(vec3(this.asphalt.shown(q.z.sub(1), p).mul(k), q.w.sub(1), 0.35)); }); }
        else {
          const kept = this.paint.read(p, dpx, dpy, wob && skips ? this.lamps.lessThanEqual(0).and(this.weather.line.lessThanEqual(1)).and(this.weather.thin.lessThanEqual(0)) : null);
          const byHand = worked && If(shaped, () => {
            if (wob) return void (N.assign(nw), base.assign(vec3(0.91, 0.93, 0.95)), x.assign(vec4(1, 0, 1, 0))); // its look comes from src/wobble/, below
            // Broken snow pressed together by hand: lumps and grain that hang in the snow itself; on top, the grain of the ground.
            const fade = smoothstep(9, 2.5, dist).toVar(), top = smoothstep(0.3, 0.9, nw.y).mul(fade).toVar(), lump = worked.lumps(near3, px).toVar(), m = lump.xyz.toVar(), t = close.grit(near0, dpx, dpy, scans.grain).toVar();
            m.addAssign(vec3(t.x, 0, t.y).mul(top));
            N.assign(normalize(nw.sub(m.sub(nw.mul(dot(m, nw))))));
            // It is the ground's own snow: as white or as grey as what it was taken from, or a heap looks cut out of paper.
            const same = kept.on.select(1, 0).toVar();
            base.assign(mix(vec3(0.915, 0.93, 0.95), mix(vec3(0.88, 0.905, 0.94), vec3(0.94, 0.95, 0.96), kept.b.x).mul(kept.b.y), same));
            roughAt.assign(0.7);
            x.assign(vec4(1, 0, t.z.mul(0.05).mul(top).add(lump.w).add(1).mul(mix(1, kept.a.z, same)), 0));
          });
          const orIf = (when, how) => (byHand ? byHand.ElseIf(when, how) : If(when, how));
          orIf(kept.on.and(isWall.not()), () => {
            firm.assign(kept.a.w.mul(-1000).clamp(0, 1)); // it shines a little and does not sparkle
            road.assign(vec3(this.asphalt.shown(kept.a.w.mul(-1000).sub(1), p), kept.b.x.mul(2).sub(1), smoothstep(0.66, 0.96, kept.a.w.mul(-1000).sub(1))));
            const tiltY = sqrt(max(float(1).sub(dot(kept.a.xy, kept.a.xy)), 0.01)),
              n0 = vec3(kept.a.x, tiltY, kept.a.y).toVar(),
              groomed = kept.b.z,
              grained = () => snowNearFn({ // no loose grain on what is trodden firm, see life
                w: vec3(p.x, g.x.add(cut.x), p.y),
                cut,
                px,
                dist,
                groomed,
                dpx,
                dpy,
                nt: noise3,
                ns: sampler(noise3),
                grainT: scans.grain,
                crumbT: scans.crumb,
                ss: sampler(scans.grain),
                life: this.snowDay.life.add(firm.mul(0.2)),
              }),
              near = (wob && skips ? vec4(0, 0, 0, 1) : grained()).toVar();
            if (wob && skips) If(road.x.greaterThan(0.002).or(this.weather.line.greaterThan(1)).or(this.weather.thin.greaterThan(0)), () => near.assign(grained())); // seen only beside bare roads and where the ground shows through
            const sg = near.xyz.toVar(),
              hollow = float(1).toVar();
            // Trodden snow beside the ways of the villages (`trampled`): the maps hold its prints and clods, the crumbs too small for them come here, out of the same place in the same picture.
            const torn = wob && skips ? float(0) : smoothstep(0.02, 0.25, firm).mul(smoothstep(1, 0.6, firm).mul(0.6).add(0.4)).mul(smoothstep(0.5, 0.1, road.x)).mul(smoothstep(0.016, 0.005, px)).toVar();
            If(torn.greaterThan(0.01), () => {
              const at = turned(p), fine = scans.crumb.sample(at).grad(turned(dpx), turned(dpy)).xyz.sub(scans.crumb.sample(at).level(2.7).xyz).toVar();
              sg.addAssign(vec3(fine.x.mul(0.8).add(fine.y.mul(0.6)), 0, fine.y.mul(0.8).sub(fine.x.mul(0.6))).mul(torn.mul(2.4)));
              hollow.assign(fine.z.min(0).mul(torn).mul(0.7).add(1));
            });
            N.assign(normalize(n0.sub(sg.sub(n0.mul(dot(sg, n0))))));
            base.assign(mix(vec3(0.88, 0.905, 0.94), vec3(0.94, 0.95, 0.96), kept.b.x).mul(kept.b.y));
            roughAt.assign(mix(mix(0.72, 0.6, groomed), 0.52, firm));
            x.assign(vec4(float(1).sub(kept.b.w.mul(0.6)).mul(firm.oneMinus()), groomed, kept.a.z.mul(near.w).mul(hollow), 0));
          }).Else(paintHere);
          // Beyond what the maps hold a road is still a dark line.
          If(kept.on.not().and(isWall.not()).and(town.r.greaterThan(0.2)), () => { const q = streetAt(vec3(p.x, g.x, p.y), px).toVar(); road.assign(vec3(this.asphalt.shown(q.z.sub(1), p).mul(k), q.w.sub(1), 0.35)); });
        }
        // Ridden snow has its own rolling maps and follows the live trail and sun.
        const flatN = isWall.select(nw, normalize(vec3(g.y.negate(), 1, g.z.negate()))).toVar();
        let icy = null; // scraped down to the ice (src/snow/ice.js)
        if (busy && far) this.snowDay.glow(N, flatN, bare);
        else if (busy) {
          // The hour's snow is a good deal greyer than white: a heap takes that tone too, and keeps its own shape.
          const own = N.toVar();
          if (busy && !far) icy = (this.ice.at({ p, px, street: firm, where: smoothstep(0.15, 0.6, x.y).max(firm).mul(bare.oneMinus()).mul(shaped.select(0, 1)) }));
          this.snowDay.apply(N, x, p, dpx, dpy, cut, bare, scans.crumb, sampler(scans.grain), flatN, V, icy ? firm.max(icy.on.mul(0.8)).max(pow(this.ice.cover(icy.today), 2).mul(0.85)) : firm);
          if (icy) this.ice.bury({ ice: icy, p, px, N, flatN, base, surface: x, rough: roughAt, firm });
          if (icy) this.ice.smooth({ ice: icy, p, px, N, flatN, base, surface: x, rough: roughAt });
          if (worked) If(shaped, () => { N.assign(own); });
        }
        if (close) {
          const tilt = vec3(0).toVar(), low = float(0).toVar(), whole = bare.oneMinus().mul(shaped.select(0, 1)).toVar(), dice = fract(sin(dot(screenCoordinate.xy.add(this.tick.mul(5.6)), vec2(12.9898, 78.233))).mul(43758.5453)).toVar();
          If(closer.greaterThan(0), () => {
            const c = close.cut(near0).toVar(), on = closer.mul(whole);
            closeLit.assign(mix(vec3(1, 1, 0), close.light(near0, c.x, g.yz, L, dice), on));
            N.assign(mix(N, flatN, smoothstep(0.003, 0.012, c.x.negate()).mul(0.85).mul(on))); // the sole irons out what lay there
            const sole = close.tread(near0, px).toVar(); low.assign(c.x);
            tilt.assign(vec3(c.y.add(sole.x), 0, c.z.add(sole.y)).mul(on).mul(smoothstep(0, 0.004, c.x).mul(-0.4).add(1))); // crumbs let light through
            closeLit.y.mulAssign(mix(1, sole.z, on));
            cut.addAssign(c.mul(on)); closeWall.assign(smoothstep(0.3, 1.6, length(tilt.xz)));
          });
          afoot.assign(closer);
          If(close.mid.z.greaterThan(0).and(closer.lessThan(1)).and(dist.lessThan(14)).and(abs(lain.x).greaterThan(0.002)), () => { // his prints further off: the same light, from the coarse map
            const on = smoothstep(14, 9, dist).mul(closer.oneMinus()).mul(whole).toVar(), t = close.lightAfar(p, lain.x, g.yz, L, dice).toVar();
            closeLit.y.assign(mix(closeLit.y, t.y, on)); closeLit.z.addAssign(t.z.mul(on)); afoot.addAssign(on);
            closeWall.assign(max(closeWall, smoothstep(0.3, 1.6, length(lain.yz)).mul(on)));
          });
          If(dist.lessThan(9), () => {
            const near1 = smoothstep(9, 2.5, dist).mul(whole).mul(firm.oneMinus()).mul(icy ? icy.on.mul(icy.dust.mul(0.7).oneMinus()).mul(0.9).oneMinus() : 1), grit = close.grit(near0, dpx, dpy, scans.grain).toVar();
            tilt.addAssign(vec3(grit.x, 0, grit.y).mul(near1));
            x.z.mulAssign(grit.z.mul(near1).mul(0.05).add(1));
            N.assign(normalize(N.sub(tilt).add(N.mul(dot(tilt, N)))));
          });
          If(closer.greaterThan(0).and(length(tilt.xz).greaterThan(0.7)), () => { // the wall of a print or a hole is broken snow too
            const t = close.wall(near0, low, N, px, scans.grain).toVar(), k = smoothstep(0.7, 2.2, length(tilt.xz)).mul(closer).mul(whole).toVar();
            N.assign(normalize(N.sub(t.xyz.mul(k).mul(2)))); x.z.mulAssign(t.w.mul(k).mul(0.09).add(1));
          });
        }
        if (sprayed) base.mulAssign(sprayed(p, px));
        If(this.weather.line.greaterThan(1), () => {
          // below today's snow line the ground lies bare (src/weather.js)
          const gone = this.weather.bare(wp, flatN, px).toVar();
          base.assign(mix(base.mul(mix(vec3(1), vec3(0.34, 0.3, 0.25), gone)), this.weather.soil(wp), gone.mul(bare.oneMinus()))); // rock and woods lose their white too
          bare.assign(max(bare, gone));
          x.x.mulAssign(gone.oneMinus());
        });
        if (!far) If(this.weather.thin.greaterThan(0).and(dist.lessThan(400)), () => {
          const tuft = this.weather.tufts(p, flatN, px, x.y).toVar(),
            on = tuft.x.mul(bare.oneMinus()).mul(smoothstep(400, 250, dist));
          base.assign(mix(base, mix(vec3(0.05, 0.04, 0.028), vec3(0.18, 0.13, 0.07), smoothstep(0.2, 0.85, tuft.y)), on));
          bare.assign(max(bare, on));
          x.x.mulAssign(on.oneMinus());
        });
        const shade = this.shades.here().toVar(), caster = shade.w, thrown1 = shade.x.oneMinus(), shut1 = shade.y.oneMinus(); // his own shadow; that of all other things, and of the snow he throws; what darkens the ground under boots and cars (src/shades.js)
        const road1 = road.x.greaterThan(0.003).select(road.x.oneMinus(), 1), snowShare = wob ? bare.oneMinus().mul(road1).toVar() : null; // how much of this point is the snow of wobble-fx
        const sunHere = this.sunlit(p).toVar(), castHere = thrown1, cloudHere = this.cloudShade(p, dist).toVar(), fromTown = spill(p, this.lamps).toVar(), own = vec3(0).toVar(),
          behind = smoothstep(0.06, 0.34, ctlAt.b).mul(k).mul(smoothstep(620, 860, dist)).mul(0.55).oneMinus().toVar();
        const before = () => { // the game's own snow, and whatever is not snow
        const hidden = far ? [] : [ // how much of the sun small forms leave, each kind for itself
          busy && !far ? this.snowDay.shadow(p, g.yz, px, x.y, L, sampler(scans.grain)) : 1,
          far || wob ? 1 : close ? mix(grooveShade({ p, h0: closer.lessThan(1).select(old, 0), slope: g.yz, sun: this.sunDir, buf: tracks.read, focus: this.rider }), 1, closer).mul(closeLit.x) : grooveShade({ p, h0: old, slope: g.yz, sun: this.sunDir, buf: tracks.read, focus: this.rider }),
          fresh ? fresh.shade.x.mul(farShade) : 1,
          busy && !far ? shaped.select(1, lightNew ? this.snowDay.lumps.w.oneMinus().mul(this.snowDay.filmed.mul(-0.58).add(1)).oneMinus() : this.snowDay.lumps.w) : 1, // shadows of the lumps on a ridden run
        ],
          all = () => hidden.reduce((a, b) => float(a).mul(b), float(1)),
          small = lightNew && !far ? hidden.reduce((a, b) => min(a, b), float(1)).toVar() : null; // ?light=new: one shadow is enough, src/snowlight/rule.js
        const lit = sunHere
          .mul(castHere)
          .mul(behind)
          .mul(small ? mix(small.mul(1 - LEAK).add(LEAK), all(), this.snowDay.filmed) : all())
          .mul((busy && !far ? this.snowDay.occlusion(caster, x.y) : caster).oneMinus())
          .mul(smoothstep(-0.02, 0.06, dot(flatN, L)))
          .mul(cloudHere)
          .toVar();
        const round = worked && !far && !wob ? shaped.select(vec4(0), vec4(worked.seen(p), 0)).toVar() : null;
        if (round) {
          If(shaped, () => {
            lit.assign(sunHere.mul(castHere).mul(cloudHere).mul(caster.oneMinus()).mul(lean.w).mul(smoothstep(-0.16, 0.2, dot(nw, L))));
            cut.assign(vec3(0));
          }).Else(() => { lit.mulAssign(round.y.oneMinus()); });
        }
        if (busy && !far) x.z.assign(this.snowDay.pale(x, lit));
        // Snow passes light around bumps: red travels furthest, so terminators go warm and shade goes blue.
        const nl = dot(N, L),
          wrap = vec3(0.075, 0.065, 0.06).mul(float(1).sub(bare)),
          // Broken rock shades itself: a third of what faces the sun lies behind some edge too small to draw. Photographs: sunlit rock is 9 to 15 times darker than the snow.
          level = dot(flatN, L),
          asBefore = max(nl.add(wrap).div(wrap.add(1)), 0),
          // Which of it is a form that also throws its shadow: old tracks, lumps, his own cut, boots.
          form = small ? max(busy ? max(this.snowDay.lumps.z.oneMinus(), x.y.mul(smoothstep(15, 8, dist)).mul(0.25)) : 0, max(smoothstep(0, 0.06, cut.x.negate()), small.oneMinus())).toVar() : float(0),
          diff = (lightNew ? mix(vec3(snowSun({ nl, level, own: form })), asBefore, max(bare, this.snowDay.filmed)) : asBefore).mul(bare.mul(-0.36).add(1)),
          free = small ? sunHere.mul(bare.oneMinus()).mul(this.snowDay.filmed.oneMinus()).toVar() : null; // sunlit snow all round, everyday light
        const Hv = normalize(L.add(V)),
          nh = max(dot(N, Hv), 0),
          rough = roughAt,
          sp = float(2).div(pow(rough, 4)).sub(1),
          fres = pow(float(1).sub(max(dot(Hv, V), 0)), 5)
            .mul(0.96)
            .add(0.03);
        const spec = pow(nh, sp).mul(sp.add(2)).div(8).mul(fres).mul(max(nl, 0)).min(0.16);
        const spark = far ? float(0) : x.x.mul(glintFn({ p, px: px.mul(this.snowDay.life.mul(-0.4).add(1)), n: N, h: Hv, dist })).mul(busy ? mix(float(12), float(9), this.snowDay.film) : 9); // a few fine glints, never confetti
        // Snow throws light forwards. Looking towards the sun the whole surface lights up, most of all where it falls away from you.
        const toward = max(dot(D, L), 0),
          graze = float(1).sub(max(dot(N, V), 0)),
          glow = toward
            .pow(3)
            .mul(graze.pow(3))
            .mul(0.34)
            .add(toward.pow(12).mul(graze.pow(2)).mul(0.3))
            .mul(float(1).sub(bare))
            .mul(this.snowDay.life.mul(0.1).add(1)); // everyday snow keeps its hollows even towards a low sun
        const up = N.y.mul(0.5).add(0.5),
          bounce = mix(this.sunColor, vec3(0.58, 0.92, 1.4).mul(dot(this.sunColor, vec3(0.3, 0.5, 0.2))), 0.94)
            .mul(0.1)
            .mul(float(1).sub(up).add(0.12))
            .mul(lit.mul(0.8).add(0.2));
        // Rock in the shade still sees the snow that lies in the sun: a third of what a wall looks at is right below it, a third within a stone's throw,
        // a third is the slopes across the valley.
        const across = float(0).toVar();
        If(bare.greaterThan(0.05).and(up.lessThan(0.93)), () => {
          const out = N.xz.div(max(length(N.xz), 0.05));
          across.assign(lit.add(this.sunlit(p.add(out.mul(60)))).add(this.sunlit(p.add(out.mul(900)))).div(3));
        });
        const snowlight = this.sunColor.mul(L.y.max(0)).mul(across).mul(up.oneMinus()).mul(bare).mul(0.5);
        const relief = dot(N.sub(flatN), this.skyDir)
          .mul(this.snowDay.life.mul(this.dawn.mul(0.9).add(0.6).add(smoothstep(0.3, 0, lit).mul(0.5))).add(0.55)) // most in full shade; where a little warm sun gets in, a darker sky turns the snow brown
          .mul(float(1).sub(lit.mul(0.75)))
          .mul(float(1).sub(bare))
          .clamp(-0.3, 0.3)
          .mul(closeWall.mul(-0.7).add(1))
          .mul(mix(vec3(1), mix(vec3(1.4, 1, 0.6), vec3(2.1, 1.35, 0.8), this.dawn), this.snowDay.life)) // hollows in shade get bluer, never beige
          .add(1);
        const under = p.sub(this.board.xy).toVar(),
          alongB = dot(under, this.board.zw),
          press = exp(length(vec2(max(abs(alongB).sub(0.6), 0), max(abs(dot(under, vec2(this.board.w.negate(), this.board.z))).sub(0.07), 0))).mul(-15))
            .mul(length(this.board.zw))
            .mul(0.5)
            .oneMinus()
            .toVar();
        if (!far) lit.mulAssign(press);
        if (!far) press.mulAssign(smoothstep(0, 0.09, cut.x.negate()).mul(this.rides).mul(0.2).oneMinus()); // and in the groove he leaves there is less sky
        if (fresh) press.mulAssign(fresh.shade.y.mul(0.6).add(0.4));
        if (close) press.mulAssign(closeLit.y);
        if (round) press.assign(shaped.select(lean.z.sub(3).mul(0.62).add(0.38), press.mul(round.z.mul(0.55).oneMinus())));
        const skyHere = mix(free ? paler({ sky: this.skyLight(N), much: free.mul(PALER) }) : this.skyLight(N), this.fullSky(N), this.dusk.mul(smoothstep(150, 900, dist))).toVar();
        if (close) If(closeWall.greaterThan(0), () => skyHere.assign(mix(skyHere, this.skyLight(flatN), closeWall.mul(0.5)))); // closeLight has counted already how little sky a wall sees
        const light = this.sunColor
          .mul(lit)
          .mul(diff)
          .add(
            skyHere
              // Snow throws most of the sky's light back up, so a wall above snow is never black.
              .mul(bare.mul(up.oneMinus()).mul(0.7).div(up.max(0.25)).add(1))
              // Rock in full shade is lit by all the bright snow around it, more than the sky alone gives: dark in photographs, never pure black. Further off the air does that.
              .mul(this.rockTint.mul(bare.mul(lit.oneMinus()).mul(this.rockShade).mul(exp(dist.div(-250)).add(exp(dist.div(-50)).mul(2)))).add(1))
              .mul(relief)
              .mul(press)
              .mul(mix(open.mul(open).mul(1.08).min(1), open.mul(0.55).add(0.45), bare).mul(well.w.mul(bare.mul(0.27).add(-0.62)).add(1))), // in a gorge the snowy walls light the rock where the sky does not,
          )
          .add(bounce)
          .add(close ? this.sunColor.mul(sunHere).mul(this.cloudShade(p, dist)).mul(closeLit.z) : vec3(0))
          .add(free ? this.sunColor.mul(free).mul(this.cloudShade(p, dist)).mul(level.max(0).sub(small.mul(diff.y)).max(0).mul(NEXT).max(caster.mul(level.max(0)).mul(ROUND))) : vec3(0)) // src/snowlight/rule.js
          .add(round ? this.sunColor.mul(sunHere).mul(this.cloudShade(p, dist)).mul(L.y.max(0)).mul(vec3(0.5, 0.86, 1.42)).mul(shaped.select(float(4).sub(lean.z).mul(0.13).add(up.oneMinus().mul(0.13)), round.z.mul(0.2))).mul(lit.mul(0.7).oneMinus()) : vec3(0)) // what hides the sky from it is itself snow, mostly in the sun
          .add(snowlight);
        const grooved = busy && !far ? this.snowDay.bounce(light, N, flatN, x.y, L, dist, bare, sunHere) : light, incident = round && busy ? shaped.select(light, grooved) : grooved; // that warm light belongs into shallow grooves
        const snowy = float(1).toVar(), black = vec3(0).toVar();
        if (!wob) If(this.lamps.greaterThan(0), () => { fromTown.addAssign(this.lampOnSnow(vec3(p.x, g.x, p.y), N, spill.lamps(p, lampGlow(town.g).mul(k)), far, skyHere)); });
        If(road.x.greaterThan(0.003), () => {
          snowy.assign(road.x.oneMinus());
          const tar = this.asphalt.shade({ wp, up: flatN, white: road.y, wheel: road.z, lit, V, px, extra: fromTown, grain: scans.grain, dpx, dpy, open: press }).toVar();
          black.assign(tar.xyz.mul(road.x)); if (wob) wobMark.assign(tar.w.mul(road.x).mul(0.4).add(1));
        });
        own.assign(
          base
            .mul(incident.add(fromTown))
            .mul(x.z)
            .mul(exp(cut.x.min(0).mul(close ? afoot.mul(-0.85).add(1) : 1).mul(vec3(1.1, 0.8, 0.5)))) // round his feet closeLight counts what a hole swallows
            .add(this.sunColor.mul(lit).mul(spec.add(spark).add(glow.mul(base))))
            .add(icy ? this.ice.shine({ ice: icy, N, V, L, sun: this.sunColor, lit }) : vec3(0))
            .mul(snowy)
            .add(black));
        };
        if (!wob) before();
        else { wobMark.assign(1); // where snow lies: that of wobble-fx, in the sun this place really gets
          If(this.lamps.greaterThan(0), () => { fromTown.addAssign(this.lampOnSnow(vec3(p.x, g.x, p.y), N, spill.lamps(p, lampGlow(town.g).mul(k)), far, mix(this.skyLight(N), this.fullSky(N), this.dusk.mul(smoothstep(150, 900, dist))))); });
          const open1 = sunHere.mul(castHere).mul(behind).mul(caster.oneMinus()).mul(cloudHere).toVar();
          if (skips) If(snowShare.lessThan(0.998), before); else before();
          If(snowShare.greaterThan(0.002), () => {
            const kind = !far ? this.ice.at({ p, px, street: this.firmAt(p).mul(0.8), where: smoothstep(0.15, 0.6, this.ctlOf(p).x).mul(isWall.select(0, 1)).toVar() }) : null, where1 = kind ? smoothstep(0.15, 0.6, this.ctlOf(p).x) : null, slick = kind ? kind.on.mul(kind.dust.mul(0.65).oneMinus()).toVar() : null, scraped = kind ? vec2(kind.streak.add(kind.edge.mul(0.035))).toVar() : null; // down to the ice to the ice, glazed, soaked (src/snow/ice.js)
            const look = (more = {}) => wob.look.color({ ...(kind ? { grain: wob.look.grain.mul(slick.mul(0.9).oneMinus()), ice: vec4(scraped, 0, kind.on), run: where1.mul(this.firmAt(p).oneMinus()) } : {}), near3, away: far, far: dist, dx: foot1x.mul(CRISP), dy: foot1y.mul(CRISP), slope: isWall.select(nw.xz.negate().div(nw.y.max(0.2)), g.yz.add(well.yz)), lit: open1, world: p, by: scans.grain, ...more });
            const snow = worked && !far ? vec3(0).toVar() : look();
            if (worked && !far) If(worked.there.greaterThan(0), () => { // what hands have shaped, or the shade and the walls it puts before the snow beside it. Asked only while there is any: else it cost every picture of a ride 0.4 ms
              const beside = vec2(1).toVar();
              If(shaped, () => { beside.assign(vec2(lean.w.mul(smoothstep(-0.16, 0.2, dot(nw, L))), lean.z.sub(3))); }).Else(() => { const s = worked.seen(p).toVar(); open1.mulAssign(s.y.oneMinus()); beside.y.assign(s.z.mul(0.7).oneMinus()); });
              snow.assign(look({ own: vec4(nw, shaped.select(1, 0)), given: beside }));
            }).Else(() => { snow.assign(look()); });
            if (kind) {
              const n1 = normalize(vec3(g.y.negate(), 1, g.z.negate())).toVar(), n2 = normalize(n1.sub(vec3(scraped.x, 0, scraped.y)));
              snow.mulAssign(this.ice.tint({ ice: kind, where: where1 }));
              snow.addAssign(this.ice.shine({ ice: kind, N: n2, V, L, sun: this.sunColor, lit: open1 }));
            }
            own.assign(mix(own, snow.add(fromTown.mul(0.93)), snowShare));
            wobMark.assign(select((kind ? snowShare.mul(slick.mul(0.6).oneMinus()) : snowShare).greaterThan(0.6), open1.add(2), wobMark)); // for whatever glints on snow (src/wobble/glints.wgsl.js): 1 no snow, up to 1.4 where lamps stand in a wet road (src/smooth.js), 2 snow in the shade, 3 in the sun
          });
        }
        return this.haze(own.mul(shut1), wp);
      })();
    // First only the shape of the ground is drawn, without any paint. Then one flat sheet over the picture paints every pixel exactly once.
    // Painted triangle by triangle, this heavy paint ran again along every edge, and fine mountains cost twice their worth.
    const shapeOf = (at, dug) => {
      const m = new THREE.MeshBasicNodeMaterial({ fog: false });
      m.positionNode = at;
      // Steep ground that still looks out from under a wall is the rock behind it, never snow: it is handed on as bare wall.
      m.fragmentNode = this.walls ? select(under.greaterThan(0.5), vec4(fold({ n: normalize(vec3(lean.x.negate(), 1, lean.y.negate())) }), 1, 1), vec4(lean, 0, dug0)) : vec4(lean, 0, dug0); // the last number: how deep the mesh lies in tracks and prints
      if (dug) {
        const plain = m.fragmentNode;
        m.fragmentNode = Fn(() => {
          const out = plain.toVar();
          worked.seen(spot2).x.greaterThan(0.5).discard();
          return out;
        })();
      }
      return m;
    };
    this.shapes.add(this.group);
    if (this.walls) this.group.add(this.walls.group);
    this.shape = pass(this.shapes, cam);
    Object.assign(this.shape.renderTarget.texture, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); // read exactly: needs no sampler, of which there are only 16
    const seen = this.shape.getTextureNode('output'),
      depthAt = this.shape.getTextureNode('depth'),
      here = ivec2(screenCoordinate.xy);
    // The paint is dear, so ground behind trees, houses and the rider must not be painted. `floor` first lays down only the ground's depth and marks its
    // pixels; whatever stands in front takes the mark away (see `mark`); the paint then runs only where the mark is left.
    const spotOf = depth =>
      Fn(() => {
        const v = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), depth, 1));
        return cameraWorldMatrix.mul(vec4(v.xyz.div(v.w), 1)).xyz;
      })();
    // How much of the sun things keep from every dot of the ground (src/shades.js), first of all the rider, the snow he throws and whatever stands in the sun's own pictures: read there, the paint of the ground has three pictures fewer to read (48 are all a chip may have).
    this.shades = new Shades(() => { const d = depthAt.load(here).r.toVar(); d.lessThanEqual(0).discard(); return spotOf(d); });
    const shape1 = this.shape.updateBefore.bind(this.shape);
    this.shape.updateBefore = frame => { shape1(frame); this.shades.draw(frame.renderer, cam, this.shape.renderTarget); };
    const his = this.shades.program(wp => {
      const sh = this.shadowMat.mul(vec4(wp, 1)).xy.toVar(), up = dot(this.riderEye.sub(wp), this.sunDir).toVar(), dist = length(wp.sub(cameraPosition)).toVar(), thrown = this.cloudMat.mul(vec4(wp, 1)).xy.toVar(),
        side = max(abs(sh.x.sub(0.5)), abs(sh.y.sub(0.5))).toVar(), aside = max(abs(thrown.x.sub(0.5)), abs(thrown.y.sub(0.5))).toVar(),
        blur = log2(up.max(0.4).mul(0.0093 / 5).min(0.05).mul(1024 * 0.34).max(1.5)), // his shadow is laid several times as long over the snow by a low sun: read in straight lines from point to point its edge was a staircase
        caster = float(0).toVar(), flying = float(0).toVar(), near = float(0).toVar(), ran = float(0).toVar();
      If(aside.lessThan(0.5).and(dist.lessThan(60)), () => {
        flying.assign(texture(casterTex, vec2(thrown.x, thrown.y.oneMinus())).level(3.9).g.mul(smoothstep(0.5, 0.4, aside)).mul(0.92));
      });
      If(side.lessThan(0.5).and(dist.lessThan(400)), () => {
        caster.assign(
          roundFn(texture(casterTex), sampler(scans.grain), vec2(sh.x, sh.y.oneMinus()), blur)
            .mul(smoothstep(0.5, 0.46, side))
            .mul(smoothstep(this.riderReach.add(3), this.riderReach, up))
            .mul(smoothstep(-0.4, -0.08, dot(this.riderEye.sub(vec3(0, 1.9, 0)).sub(wp), this.sunDir))), // his shadow never falls towards the sun
        );
      });
      // His own shadow runs over the snow by a hand's breadth or a metre a picture: where it is, and where it was up to three pictures ago, everything is painted, or its edge comes in stairs.
      If(length(wp.sub(this.riderEye)).lessThan(this.riderReach.min(60).add(3)), () => {
        for (let i = 0; i < 4; i++) { const s = this.shadowMat.mul(vec4(wp.add(this.riderWent.mul(i)), 1)).xy; near.assign(max(near, max(abs(s.x.sub(0.5)), abs(s.y.sub(0.5))).lessThan(0.5).select(texture(casterTex, vec2(s.x, s.y.oneMinus())).level(5).r, 0))); }
      });
      If(near.greaterThan(0.004).and(dist.lessThan(60)), () => { // how much of it has come or gone here since the last picture
        const here1 = back => { const s = this.shadowMat.mul(vec4(wp.add(this.riderWent.mul(back)), 1)).xy; return texture(casterTex, vec2(s.x, s.y.oneMinus())).level(blur).r.mul(step(max(abs(s.x.sub(0.5)), abs(s.y.sub(0.5))), 0.5)); };
        ran.assign(smoothstep(0.03, 0.3, abs(here1(0).sub(here1(1)))));
      });
      return vec4(max(flying, this.cast(wp).oneMinus()), 0, step(0.004, near).mul(ran.mul(3).add(1)), caster);
    }, null, THREE.FrontSide);
    his.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    this.shades.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), his));
    const offOf = depth => Fn(() => { // the same counted from the camera, exact to a fraction of a millimetre
      const v = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)), depth, 1));
      return cameraWorldMatrix.mul(vec4(v.xyz.div(v.w), 0)).xyz;
    })();
    const flat = () => {
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, stencilWrite: true, stencilRef: 1 });
      m.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
      return m;
    };
    const sheetOf = (busy, far) => {
      const m = flat(),
        spot = spotOf(depthAt.load(here).r).toVar();
      Object.assign(m, { depthWrite: false, stencilFunc: THREE.EqualStencilFunc, depthFunc: far ? THREE.LessEqualDepth : THREE.GreaterDepth });
      const edge = cameraProjectionMatrix.mul(vec4(0, 0, -FAR, 1)); // both sheets stand FAR metres away: one is seen where the ground lies behind it, the other where it lies before it
      m.vertexNode = vec4(positionGeometry.xy, edge.z.div(edge.w), 1);
      m.colorNode = color(busy, spot, seen.load(here).toVar(), tracks.close || wob ? offOf(depthAt.load(here).r).toVar() : null, far);
      if (wob) m.outputNode = vec4(output.rgb, wobMark);
      m.mrtNode = mrt({ velocity: this.velocity(spot) });
      return m;
    };
    const bed = flat();
    bed.stencilZPass = THREE.ReplaceStencilOp;
    bed.colorNode = Fn(() => {
      depthAt.load(here).r.lessThanEqual(0).discard();
      return vec3(0);
    })();
    bed.depthNode = depthAt.load(here).r;
    bed.mrtNode = mrt({ velocity: vec4(0, 0, 0, 1) });
    this.floor = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bed), { frustumCulled: false, renderOrder: -1e6 });
    /** For measuring: the same sheet without any paint. */
    this.blank = () => {
      const m = sheetOf(false);
      m.colorNode = vec3(0.8);
      this.sheet.material = m;
    };
    // Where the ground is even, half of it rests in every picture, and three quarters where it is quite smooth, in blocks of 2 x 2 points (smaller ones save nothing: the chip always paints four at a time).
    // A resting point only says where it is and how it moves; its colour is the one the smoothing knows from before (src/taau.js), and one of the next pictures paints it.
    // Whatever was not to be seen one picture ago is painted at once.
    this.resting = aa => {
      const m = flat(), { previousDepthNode: old, previousCameraViewMatrix: eye, previousCameraProjectionMatrix: lens, previousCameraProjectionMatrixInverse: back } = aa._reprojection, spot = spotOf(depthAt.load(here).r).toVar(), detail = texture(aa._resolveRenderTarget.texture);
      Object.assign(m, { depthWrite: false, depthFunc: THREE.AlwaysDepth, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.ZeroStencilOp });
      m.colorNode = Fn(() => {
        const size = ivec2(depthAt.size()).toVar(), block = ivec2(here.x.div(2), here.y.div(2)).toVar(), row = block.y.bitAnd(1).toVar(), turn = block.x.bitAnd(1).bitXor(row).add(row.mul(2)).toVar(), beat = aa.rests.beat; // whose turn it is: four blocks one after the other; or the two of them that touch at a corner, together
        aa.rests.on.lessThan(0.5).or(turn.equal(beat)).or(here.x.lessThan(2)).or(here.y.lessThan(2)).or(here.x.greaterThanEqual(size.x.sub(2))).or(here.y.greaterThanEqual(size.y.sub(2))).discard();
        this.shades.here().z.greaterThan(0).discard(); // a shadow that moves is painted in every picture, there and where it was a moment ago
        const v = eye.mul(vec4(spot, 1)).toVar(), c = lens.mul(v).toVar(), at = c.xy.div(c.w).mul(vec2(0.5, -0.5)).add(0.5).toVar();
        at.lessThan(0).any().or(at.greaterThan(1).any()).discard();
        const d = old.load(ivec2(at.mul(vec2(size)))).r.toVar(), u = back.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), d, 1)), gap = abs(u.z.div(u.w).sub(v.z));
        d.lessThanEqual(0).or(gap.greaterThan(v.z.negate().mul(0.03).add(0.05))).discard();
        if (looks.many) floatBitsToUint(d).bitAnd(1).equal(1).discard(); // something that moves by itself stood there (src/looks.js), and has gone on
        const rough = detail.load(ivec2(at.mul(vec2(detail.size())))).a.abs().fract().div(0.98).pow2().toVar();
        rough.greaterThan(aa.rests.calm).or(rough.greaterThan(aa.rests.smooth).and(turn.bitAnd(1).equal(beat.bitAnd(1)))).discard(); // fine detail is painted in every picture
        return vec3(0);
      })();
      m.outputNode = vec4(0, 0, 0, -1000);
      m.mrtNode = mrt({ velocity: this.velocity(spot) });
      this.rest = Object.assign(new THREE.Mesh(this.sheet.geometry, m), { frustumCulled: false, renderOrder: 0.49, onBeforeRender: () => (detail.value = aa._resolveRenderTarget.texture) }); // the last finished picture
      this.sheet.parent.add(this.rest);
      return this.rest;
    };
    this.sheet = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), { frustumCulled: false, renderOrder: 0.5 });
    this.away = Object.assign(new THREE.Mesh(this.sheet.geometry), { frustumCulled: false, renderOrder: 0.5 });
    this.sheet.add(this.away);
    let form;
    this.pierced = Object.assign(new THREE.Mesh(), { visible: false, frustumCulled: false }); // never drawn: with it the programs for dug ground are made behind the loading screen
    this.snowDay.looks(
      busy => [shapeOf(place(busy)), sheetOf(busy), sheetOf(busy, true), worked && shapeOf(place(busy), true)],
      ([shape, paint, away, open]) => {
        form = shape;
        this.dug = false;
        this.rings.forEach(ring => (ring.material = shape));
        if (open) this.pierced.material = open;
        this.holes = on => { // only where somebody has dug, and only while he is near: ground that can be left out costs more to draw
          if (!open || on === this.dug) return;
          this.dug = on;
          for (let i = 0; i < 3; i++) this.rings[i].material = on ? open : shape;
        };
        this.sheet.material = paint;
        this.away.material = away;
      },
    );
    const full = grid(false),
      ring = grid(true);
    for (let i = 0; i < LEVELS; i++) {
      const src = i ? ring : full,
        geo = new THREE.BufferGeometry();
      geo.setAttribute('position', src.attributes.position);
      geo.setIndex(src.index);
      const m = new THREE.Mesh(geo, form),
        s = BASE * 2 ** i;
      m.userData.starts = src.starts;
      m.scale.set(s, 1, s);
      m.renderOrder = 0.01 * (i + 1);
      m.userData.step = s; // after everything standing on the snow, nearest ring first: hidden ground is never painted
      m.frustumCulled = false;
      this.group.add(m);
      this.rings.push(m);
    }
    this.pierced.geometry = this.rings[0].geometry;
    this.group.add(this.pierced);
    // Everything beyond the rings: square tiles, each only as fine as its own shape needs. Their skirts close the gaps between sizes.
    this.far = new FarTiles(tiles, meta.tiles === 'seen');
    const tile = attribute('tile', 'vec4'),
      farMat = shapeOf(
        Fn(() => {
          const q = tile.xy.add(positionGeometry.xz.mul(tile.z)),
            e = q.sub(this.focus),
            h = ground3(q).toVar();
          lean.assign(h.yz);
          under.assign(0);
          return vec3(q.x, h.x.sub(dot(e, e).div(14800000)).sub(positionGeometry.y.mul(tile.w)), q.y);
        })(),
      );
    const fg = tileGrid();
    this.farList = new THREE.InstancedBufferAttribute(this.far.list, 4).setUsage(THREE.DynamicDrawUsage);
    fg.setAttribute('tile', this.farList);
    this.farMesh = Object.assign(new THREE.Mesh(fg, farMat), { frustumCulled: false, renderOrder: 0.01 * (LEVELS + 1) });
    this.group.add(this.farMesh);
    const A = meta.west,
      B = meta.north;
    this.rough = (x, z) => {
      // a quick height anywhere, good to a few metres: only for deciding what a ridge hides
      const i = ((x - A) / 2) | 0,
        j = ((z - B) / 2) | 0;
      if (i > 300 && j > 300 && i < W - 300 && j < H - 300) return ground.at(i, j);
      const m = Math.max(Math.abs(x), Math.abs(z)), { wide, far: wider } = mountain.maps;
      if (m < 19900) return peak[(((z + 20000) / 10) | 0) * 4000 + (((x + 20000) / 10) | 0)] * wide[1] + wide[0];
      return m < 49900 ? far[(((z + 50000) / 25) | 0) * 4000 + (((x + 50000) / 25) | 0)] * wider[1] + wider[0] : -999;
    };
  }
  rings = [];
  holes = () => {};
  blocks = uniform(1); // 0: only what the laser saw, for tools/check/outline.mjs
  marked = new WeakSet();
  /** Every solid thing in the scene takes away the ground's mark where it is drawn. Called each frame, so things added later join in by themselves. */
  mark(scene) {
    const one = (o, m) => {
      if (this.marked.has(m)) return;
      this.marked.add(m);
      if (m.transparent || o === this.sheet || o === this.away || o === this.floor || m === this.sheet.material || m.depthWrite === false) return;
      Object.assign(m, { stencilWrite: true, stencilRef: 0, stencilZPass: THREE.ReplaceStencilOp, needsUpdate: true });
    };
    scene.traverse(o => {
      if (Array.isArray(o.material)) for (const m of o.material) one(o, m);
      else if (o.material) one(o, o.material);
    });
  }
  fault = 0.8; // pixels a far crest may be off
  least = 3; // pixels a far triangle must at least measure
  #farther(cam) {
    const f = (this.frustum ??= new THREE.Frustum()).setFromProjectionMatrix(
        this.viewProj.value,
        THREE.WebGPUCoordinateSystem,
        cam.reversedDepth,
      ),
      P = (this.sides ??= new Float64Array(20)),
      E = cam.matrixWorld.elements,
      c = cam.position;
    for (let i = 0; i < 4; i++) {
      const p = f.planes[i];
      P.set([p.normal.x, p.normal.y, p.normal.z, p.constant + 4], i * 4);
    }
    P.set([-E[8], -E[9], -E[10], E[8] * c.x + E[9] * c.y + E[10] * c.z + 4], 16);
    this.walls?.update(c, P);
    this.far.horizon(this.rough, c.x, c.y, c.z);
    const n = this.far.choose(
      c.x,
      c.y,
      c.z,
      P,
      this.focus.value.x,
      this.focus.value.y,
      REACH,
      this.point,
      this.fault,
      this.least,
    );
    this.farMesh.geometry.instanceCount = n;
    this.farMesh.visible = n > 0;
    this.farList.clearUpdateRanges();
    this.farList.addUpdateRange(0, n * 4);
    this.farList.needsUpdate = true;
  }
  finer = 1;
  /** World size of one point of the finished picture at a distance of one metre, across and up: the scene is painted in larger points, but the smoothing lays many pictures over each other, and what one of them reads too finely the others fill in. */
  lens(cam, rows) {
    this.asphalt.follow(cam);
    const s = (2 * Math.tan((cam.fov * Math.PI) / 360)) / rows,
      m = cam.matrixWorld;
    this.point = s;
    this.pixR.value.setFromMatrixColumn(m, 0).multiplyScalar(s * this.finer);
    this.pixU.value.setFromMatrixColumn(m, 1).multiplyScalar(s * this.finer);
  }
  /** Once a picture: the marks of earlier riders round p. The snow of wobble-fx makes its own strips out of their pictures and reads them by how far they lie from the rider: so there p is he, never the camera, and this comes before that snow's step.
   * Painted afterwards and round a point behind him, their pictures ended short of its strips: every strip ahead of him missed its piece of each track, and a low sun drew the holes as squares. */
  ridden(p, gently = false) {
    const life = this.snowDay.life.value,
      used = this.snowDay.used.value;
    this.snowDay.follow(p, gently);
    if (life !== this.snowDay.life.value || (life && used !== this.snowDay.used.value)) this.paint.again(); // painted once per spot, so paint it again
  }
  /** marks: where the marks of earlier riders are wanted, if that is somewhere else (the camera is up over the mountain, he stands down there). */
  follow(p, marks = p, gently = marks !== p) {
    if (!this.wobble) this.ridden(marks, gently);
    this.focus.value.set(p.x, p.z);
    this.rings.forEach(m => {
      const s = m.userData.step * 2;
      m.position.set(Math.floor(p.x / s) * s, 0, Math.floor(p.z / s) * s);
    });
  }
  /** Mountain shadows are refreshed a strip at a time, so a moving sun never costs a full pass in one frame. */
  light(sky, renderer, all, quick = true, fresh = true) {
    this.snowDay.renderer = renderer;
    this.sunDir.value.copy(sky.key);
    this.sunColor.value.copy(sky.snowSun);
    this.passing.value = sky.night > 0 ? 1 : sky.passing;
    this.ambient.value.copy(sky.ambient);
    {
      const c = this.ambient.value,
        y = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
      c.lerp(PALE.setRGB(y, y, y), 0.06);
      c.multiplyScalar(1 - 0.4 * Math.min(1, Math.max(0, (sky.elevation - 1) / 10)));
    }
    {
      const a = this.ambient.value,
        lum = 0.98 * (0.3 * a.r + 0.55 * a.g + 0.15 * a.b),
        p = this.pure.value,
        s = this.snowing.value,
        // Misty air by eye; in pure air what molecules alone take away at 2000 m; falling snow hides every colour alike
        dim = (misty, pure) => -((misty + (pure - misty) * p) * (1 - s) + 0.54e-4 * s);
      this.cloudLight.value.set(0.965 * lum, lum, 1.05 * lum);
      this.dims.value.set(dim(0.36e-4, 0.098e-4), dim(0.54e-4, 0.229e-4), dim(0.88e-4, 0.56e-4));
    }
    if (fresh) renderer.compute(sky.pass);
    this.glowBack.value = 0.022 * Math.min(1, Math.max(0, (sky.elevation - 1) / 14));
    this.dusk.value = Math.min(1, sky.dusk);
    this.lamps.value = 0.16 * Math.min(1, Math.max(0, (3.5 - sky.elevation) / 2.5)); // lit all night at one strength; it is the sky that grows dark round them
    this.gold.value = Math.max(0, 1 - Math.max(0, sky.elevation - 4) / 34) * Math.min(1, Math.max(0, (sky.elevation + 3) / 5));
    this.mist.value = (0.55 + 0.45 * this.gold.value) * (this.mistToday ?? 1);
    this.air.value = (1 + 0.08 * this.gold.value) * (this.airToday ?? 1);
    this.skyDir.value.set(sky.sun.x, 0.25, sky.sun.z).normalize();
    this.dawn.value = Math.min(1, Math.max(0, (sky.elevation + 7) / 4)) * Math.min(1, Math.max(0, (3.5 - sky.elevation) / 3.5));
    this.skyLean.value = Math.max(0.3, 0.55 * Math.exp(-((sky.elevation - 1) ** 2) / 260)) * (1 - sky.night);
    if (!this.left && this.done.distanceToSquared(sky.key) > 3e-5) {
      this.left = BANDS;
      this.done.copy(sky.key);
    }
    const n = all ? BANDS : Math.min(this.left, quick ? 2 : 1);
    this.left = all ? 0 : this.left - n;
    const { height } = this.shadowTex.image,
      rows = Math.ceil(height / BANDS),
      home = Math.min(BANDS - 1, Math.max(0, Math.floor(((this.focus.value.y - this.area.value.y) / this.area.value.w) * (height / rows))));
    for (let i = 0; i < n; i++) {
      if (all) this.nextBand = i;
      else {
        const k = BANDS - 1 - this.left - (n - 1 - i),
          near = Math.min(home, BANDS - 1 - home);
        this.nextBand = k <= near * 2 ? home + (k % 2 ? (k + 1) / 2 : -k / 2) : home < BANDS / 2 ? k : BANDS - 1 - k;
      }
      this.band.value = this.nextBand * rows;
      this.wideBand.value = this.nextBand * (2000 / BANDS);
      renderer.compute(this.shadowPass);
      renderer.compute(this.widePass);
    }
  }
  /** Draw only the slice of every ring that the lens can see. Triangles lie sorted by direction, so a slice is one stretch of the list. */
  slice(cam) {
    const M = cam.matrixWorld.elements,
      ty = Math.tan((cam.fov * Math.PI) / 360) * 1.06,
      tx = ty * cam.aspect;
    let lo = 9,
      hi = -9,
      open = false;
    const fx = -M[8],
      fz = -M[10],
      mid = Math.atan2(fx, -fz);
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const x = fx + M[0] * a * tx + M[4] * b * ty,
        z = fz + M[2] * a * tx + M[6] * b * ty;
      if (x * fx + z * fz <= 0.05 * Math.hypot(fx, fz)) {
        open = true;
        break;
      }
      let d = Math.atan2(x, -z) - mid;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    open ||= Math.hypot(fx, fz) < 0.35;
    const A = mid + lo,
      B = mid + hi,
      n1x = Math.cos(A),
      n1z = Math.sin(A),
      n2x = -Math.cos(B),
      n2z = -Math.sin(B); // inward sides of the wedge
    this.rings.forEach(m => {
      const g = m.geometry,
        S = m.userData.starts;
      if (open) {
        g.setDrawRange(0, S[SECTORS]);
        return;
      }
      const s = m.userData.step,
        R = QUADS * 0.74 * s,
        r0 = s > BASE ? QUADS * 0.23 * s : 0,
        dx = m.position.x - cam.position.x,
        dz = m.position.z - cam.position.z;
      let first = -1,
        bits = 0;
      const seen = k => {
        let in1 = false,
          in2 = false;
        for (let q = 0; q < 4; q++) {
          const t = ((k + (q & 1)) / SECTORS) * 2 * Math.PI + (q & 1 ? 0.03 : -0.03),
            far = q > 1 ? R : r0,
            x = dx + Math.sin(t) * far,
            z = dz - Math.cos(t) * far;
          in1 ||= n1x * x + n1z * z >= 0;
          in2 ||= n2x * x + n2z * z >= 0;
        }
        return in1 && in2;
      };
      const on = [];
      for (let k = 0; k < SECTORS; k++) if (seen(k)) on.push(k);
      if (!on.length) {
        g.setDrawRange(0, 3);
        return;
      } // the longest dark gap decides where the slice begins
      let gap = -1,
        from = 0;
      for (let i = 0; i < on.length; i++) {
        const next = on[(i + 1) % on.length] + (i === on.length - 1 ? SECTORS : 0),
          d = next - on[i];
        if (d > gap) {
          gap = d;
          from = next % SECTORS;
        }
      }
      const count = SECTORS - gap + 1;
      g.setDrawRange(S[from], S[from + count] - S[from]);
    });
  }
  camera(cam) {
    this.slice(cam);
    this.prevViewProj.value.copy(this.viewProj.value);
    this.viewProj.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.lamps.value > 0) {
      const m = this.viewProj.value.elements, side = k => { const v = [0, 1, 2, 3].map(i => m[4 * i + 3] + k * m[4 * i]), long = Math.hypot(v[0], v[1], v[2]); return v.map(a => a / long); };
      this.posts.gather(cam.position.x, cam.position.z, [side(1), side(-1)]);
    }
    this.#farther(cam);
  }
}
/** One tile: 32 x 32 squares and a skirt (y = 1) hanging from its rim. */
function tileGrid() {
  const n = TILE + 1,
    v = [],
    idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.push(i, 0, j);
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const a = j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1;
      idx.push(...((i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b]));
    }
  for (const at of [i => [i, 0], i => [i, TILE], i => [0, i], i => [TILE, i]])
    for (let i = 0, was = -1; i < n; i++) {
      const [x, z] = at(i),
        k = v.length / 3,
        a = z * n + x;
      v.push(x, 1, z);
      if (i) idx.push(was, k - 1, a, a, k - 1, k, a, k - 1, was, k, k - 1, a);
      was = a;
    }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.setIndex(idx);
  return g;
}
function grid(hollow) {
  const n = QUADS + 1,
    half = QUADS / 2,
    hole = QUADS / 4 - 2,
    v = new Float32Array(n * n * 3),
    bins = Array.from({ length: SECTORS }, () => []);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      v[(j * n + i) * 3] = i - half;
      v[(j * n + i) * 3 + 2] = j - half;
    }
  for (let j = 0; j < QUADS; j++)
    for (let i = 0; i < QUADS; i++) {
      const x = i - half,
        z = j - half;
      if (hollow && x >= -hole && x < hole && z >= -hole && z < hole) continue;
      const a = j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1,
        t = Math.atan2(x + 0.5, -(z + 0.5)) / (2 * Math.PI) + 1;
      bins[Math.floor((t % 1) * SECTORS)].push(...((i + j) % 2 ? [a, c, b, b, c, d] : [a, c, d, a, d, b]));
    }
  // Sorted by direction and laid down twice, so a slice across north is still one stretch.
  const idx = [],
    starts = [];
  for (let k = 0; k < SECTORS * 2; k++) {
    starts.push(idx.length);
    for (const q of bins[k % SECTORS]) idx.push(q);
  }
  starts.push(idx.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex(idx);
  g.starts = starts;
  return g;
}
