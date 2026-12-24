import { SnowDay, addSnow, snowRelief } from './snowday.js';
import * as THREE from 'three/webgpu';
import { N, CELL, FAR_N, FAR_CELL } from './tracks.js';
import { villageSpill } from './resort/spill.js';
import { noiseTexture } from './noise.js';
import { SnowPaint } from './snow-paint.js';
import {
  If,
  floor,
  texture3D,
  sampler,
  Fn,
  wgslFn,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  float,
  varyingProperty,
  positionGeometry,
  positionWorld,
  cameraPosition,
  cameraViewMatrix,
  varying,
  textureStore,
  instanceIndex,
  uvec2,
  mrt,
  normalize,
  max,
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
  screenCoordinate,
} from 'three/tsl';

const PALE = new THREE.Color(),
  BANDS = 200,
  QUADS = 256,
  LEVELS = 15,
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
fn peaks(tex: texture_2d<f32>, p: vec2<f32>) -> vec3<f32> { return splu(tex, (p + 20000.0) / 10.0, 10.0, 600.0, 0.06); }
fn skyline(tex: texture_2d<f32>, p: vec2<f32>) -> vec3<f32> { return splu(tex, (p + 50000.0) / 25.0, 25.0, -10.0, 0.075); }
fn massif(p: vec2<f32>) -> f32 { return 1.0 - smoothstep(18800.0, 19800.0, max(abs(p.x), abs(p.y))); }
`;
const spline =
  basis +
  packed +
  /* wgsl */ `
fn spl(tex: texture_2d<f32>, uv: vec2<f32>, cell: f32) -> vec3<f32> {
  let size = vec2<f32>(textureDimensions(tex)); let p = clamp(uv - 0.5, vec2<f32>(1.0), size - 3.0);
  let i = vec2<i32>(floor(p)); let f = p - floor(p);
  let wx = wgt(f.x); var wz = wgt(f.y); let dx = slp(f.x); var dz = slp(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) {
    let q = i + vec2<i32>(-1, r - 1);
    let h = vec4<f32>(textureLoad(tex, q, 0).r, textureLoad(tex, q + vec2<i32>(1, 0), 0).r, textureLoad(tex, q + vec2<i32>(2, 0), 0).r, textureLoad(tex, q + vec2<i32>(3, 0), 0).r);
    let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]);
  }
  return vec3<f32>(o.x, o.yz / cell);
}
fn inside(p: vec2<f32>, area: vec4<f32>) -> f32 { let a = p - area.xy; let b = area.xy + area.zw - p; return smoothstep(20.0, 600.0, min(min(a.x, a.y), min(b.x, b.y))); }
`;
// Slope of the ground as seen from afar: the 2 m map near you, laser heights every 10 m further out, 25 m on the horizon.
// Each map is only read where a pixel can show it.
const slopeFn =
  wgslFn(`fn slopeFar(p: vec2<f32>, y: f32, pm: f32, near: texture_2d<f32>, peak: texture_2d<f32>, far: texture_2d<f32>, area: vec4<f32>) -> vec3<f32> {
  let k = inside(p, area); let a = max(smoothstep(1.4, 3.6, pm), 1.0 - k); let m = massif(p); let b = max(smoothstep(9.0, 24.0, pm), 1.0 - m); var s = vec2<f32>(0.0);
  if (a < 1.0) { s = spl(near, (p - area.xy) / 2.0, 2.0).yz * (1.0 - a); } if (a > 0.0 && b < 1.0) { s += peaks(peak, p).yz * a * (1.0 - b); } if (a > 0.0 && b > 0.0) { s += skyline(far, p).yz * a * b; }
  return vec3<f32>(y, s);
}
${spline}`); // for the paint; groundFn is for the shape, so the helpers never meet twice
const groundFn =
  wgslFn(`fn ground(p: vec2<f32>, near: texture_2d<f32>, peak: texture_2d<f32>, far: texture_2d<f32>, area: vec4<f32>) -> vec3<f32> {
  let k = inside(p, area); if (k >= 1.0) { return spl(near, (p - area.xy) / 2.0, 2.0); } let m = massif(p); var f = vec3<f32>(0.0);
  if (m > 0.0) { f = peaks(peak, p) * m; } if (m < 1.0) { f += skyline(far, p) * (1.0 - m); }
  if (k > 0.0) { f = mix(f, spl(near, (p - area.xy) / 2.0, 2.0), k); } return f;
}
${spline}`);

// Column 0: world normal, roughness. Column 1: albedo, bare rock. Column 2: glint, groomed, cavity, facet.
const surfaceFn = busy =>
  wgslFn(`fn surface(${busy ? 'day: vec4<f32>, bed: texture_2d<f32>, ' : ''}cv: vec4<f32>, known: f32, w: vec3<f32>, g: vec3<f32>, c: vec4<f32>, k: f32, px: f32, dist: f32, cut: vec3<f32>, lane: vec4<f32>, road: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, grainT: texture_2d<f32>, crumbT: texture_2d<f32>, rockT: texture_2d<f32>, trackT: texture_2d<f32>, ss: sampler) -> mat4x4<f32> {
  let p = w.xz; let n0 = normalize(vec3<f32>(-g.y, 1.0, -g.z)); let slope = degrees(acos(clamp(n0.y, 0.0, 1.0)));
  let a1 = nz(nt, ns, w / 47.0).x; let a2 = nz(nt, ns, w / 13.0 + 5.0).x; let broad = nz(nt, ns, w / 310.0 + 9.0).x; let groomed = c.r * k;
  let pm = sqrt(max(length(dpx) * length(dpy), 1e-8)); let f13 = 1.0 - smoothstep(0.10, 0.42, pm / 13.0); let f4 = 1.0 - smoothstep(0.10, 0.42, pm / 4.3); let f2 = 1.0 - smoothstep(0.10, 0.42, pm / 1.9); let f1 = 1.0 - smoothstep(0.10, 0.42, pm / 1.15); let f47 = 1.0 - smoothstep(0.10, 0.42, pm / 47.0); let lost = 0.10 * (1.0 - f13) + 0.08 * (1.0 - f4) + 0.05 * (1.0 - f1);
  // Away from the resort the rock is where the laser found it too steep for snow.
  let steep = smoothstep(36.0, 50.0, slope); let wild = mix(steep, clamp(cv.b * 0.80 + steep * 0.42 + (cv.a - 0.32) * 0.25 * steep, 0.0, 1.0), known); let farMask = c.g * k + (1.0 - k) * wild; var rocky = 0.0;
  if (farMask > 0.055) { rocky = smoothstep(0.36 - lost * 0.5, 0.56 + lost * 0.5, farMask + ((a2 - 0.5) * 0.55 * f13 + (a1 - 0.5) * 0.5 * f47 + (broad - 0.5) * 0.35 * (1.0 - f47) + (nz(nt, ns, w.zxy / 1.9 + 7.0).x - 0.5) * 0.26 * f2) * smoothstep(0.06, 0.34, farMask)); }
  // Rock relief from cliffs down to finger holds, each size dropped before it can shimmer. Only where there is rock at all.
  var rg = vec3<f32>(0.0); var rv = 0.0; var cav = 0.0; let bedN = normalize(vec3<f32>(0.30, 0.90, 0.26)); var ledge = 0.0; let jointA = normalize(vec3<f32>(0.80, 0.12, 0.58)); let jointB = normalize(vec3<f32>(-0.52, 0.10, 0.85));
  if (rocky > 0.004) { var l = 23.0; for (var i = 0; i < 3; i++) { var see = 1.0 - smoothstep(0.10, 0.34, px / l); if (i == 0) { see *= smoothstep(0.25, 1.0, px); } if (see <= 0.0) { l *= 0.33; continue; } let t = nz(nt, ns, w / (l * 2.1) + f32(i) * 5.3);
    let t2 = nz(nt, ns, w / (l * 6.3) + f32(i) * 2.9 + 11.0); let sb = dot(w, bedN) / l + t.x * 0.55 + t2.x * 1.3; let strong = smoothstep(0.30, 0.62, t2.x * 0.55 + a1 * 0.45); let fb = fract(sb); let hb = hash(vec2<f32>(floor(sb), f32(i))); let edgeB = 0.16 + 0.24 * hb; let onLedge = smoothstep(1.0 - edgeB, 1.0 - edgeB * 0.55, fb); ledge = max(ledge, onLedge * see * strong * (0.9 - 0.16 * f32(i)));
    let sa = dot(w, jointA) / (l * 1.35) + t.x * 0.9 + t2.x * 1.7 + hb * 3.0; let sc = dot(w, jointB) / (l * 1.8) + t.x * 1.0 + t2.x * 1.9 + hb * 5.0; let pa = hash(vec2<f32>(floor(sa), floor(sb))) - 0.5; let pc = hash(vec2<f32>(floor(sc), floor(sb) + 7.0)) - 0.5; let crack = max(smoothstep(0.07, 0.0, min(fract(sa), 1.0 - fract(sa))), smoothstep(0.05, 0.0, fb) * strong) * see * (0.35 + 0.65 * strong);
    rg += ((jointA * pa + jointB * pc + bedN * (hb - 0.5) * 0.7) * (0.35 + 0.65 * strong) * 1.30 + t.yzw * 0.24) * see * 0.85; cav -= crack * (0.16 + 0.34 * step(0.62, hb)); rv += (pa + pc) * see * 0.55; l *= 0.33; } }
  // Snow lies wherever the rock itself is flat enough to hold it.
  var bare = 0.0; if (rocky > 0.004) { let d1 = nz(nt, ns, vec3<f32>(w.z * 0.7 - w.x * 0.7, w.y * 1.6, w.x * 0.7 + w.z * 0.7) / 4.3 + 2.0).x; let d2 = nz(nt, ns, vec3<f32>(w.y * 1.4, w.x * 0.8 + w.z * 0.6, w.z * 0.8 - w.x * 0.6) / 1.15 + 6.0).x; let d3 = nz(nt, ns, w.zxy / 0.31 + 4.0).x * (1.0 - smoothstep(0.08, 0.25, px));
    // From afar the ledges are bands and gullies as big as houses.
    let band = nz(nt, ns, vec3<f32>(dot(w, bedN) * 2.6, dot(w, jointA), dot(w, jointB)) / 95.0 + 3.0).x; let gully = nz(nt, ns, vec3<f32>(w.x + w.z * 0.3, w.y * 0.22, w.z - w.x * 0.3) / 60.0 + 8.0).x; let big = 1.0 - smoothstep(0.10, 0.42, pm / 60.0);
    let hold = smoothstep(0.60 - lost * 0.6, 0.74 + lost * 0.6, n0.y * 0.96 + (a2 - 0.5) * 0.34 * f13 + (d1 - 0.5) * 0.36 * f4 + (d2 - 0.5) * 0.22 * f1 + (d3 - 0.5) * 0.12 + ((band - 0.5) * 0.55 + (gully - 0.5) * 0.45) * big * smoothstep(0.3, 2.0, pm)); bare = smoothstep(0.50 - lost * 0.6, 0.74 + lost * 0.6, rocky * (1.0 - hold)) * (1.0 - groomed); } // no ghost of the rock under deep snow
  // Snow relief: wind drifts, ripples and grain. Corduroy on groomed runs.
  var sg = vec3<f32>(0.0); var ridden = 1.0; let wind = vec3<f32>(w.x * 0.82 + w.z * 0.57, w.y, (w.z * 0.82 - w.x * 0.57) * 2.6); let soft = 1.0 - 0.50 * groomed; var l = 21.0;
  var turnM = mat3x3<f32>(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0); let spin3 = mat3x3<f32>(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60);
  for (var i = 0; i < 6; i++) { let see = 1.0 - smoothstep(0.25, 0.7, px / l); if (see <= 0.0) { break; } let windy = i < 4; let base = select(w, wind, windy); let t = nz(nt, ns, turnM * base / l + f32(i) * 2.3); let g0 = transpose(turnM) * t.yzw; let v = vec3<f32>(g0.x * 0.82 - g0.z * 0.57, g0.y, g0.x * 0.57 + g0.z * 0.82);
    let amt = array<f32, 6>(0.140, 0.105, 0.036, 0.016, 0.012, 0.012)[i]; sg += select(g0, v, windy) * see * amt * soft * (0.55 + 0.9 * a1); turnM = spin3 * turnM; l *= 0.36; }
  // Wind-cut relief: long narrow crests. Two fixed wind directions blend over the slope. The axis itself must never vary:
  // turning coordinates kilometres from the origin by a stepped noise value breaks the snow into blocks.
  let blown = smoothstep(0.50, 0.74, nz(nt, ns, w / 71.0 + 2.0).x) * (1.0 - groomed) * 0.34; let veer = smoothstep(0.38, 0.62, broad * 0.6 + a1 * 0.4); let bow = (nz(nt, ns, w / 5.7 + 3.0).x - 0.5) * 1.6; var sl = 2.7;
  if (blown > 0.0 && px < 0.97) { for (var i = 0; i < 3; i++) { let see = 1.0 - smoothstep(0.10, 0.36, px / sl); if (see <= 0.0) { break; }
    for (var j = 0; j < 2; j++) { let ax = select(vec2<f32>(0.921, 0.390), vec2<f32>(0.267, 0.964), j == 1); let cr = vec2<f32>(-ax.y, ax.x); let part = select(1.0 - veer, veer, j == 1); if (part <= 0.0) { continue; }
      let t = nz(nt, ns, vec3<f32>((dot(p, cr) + bow * sl * 0.3) / (sl * 0.55), w.y / 9.0, dot(p, ax) / (sl * 2.4)) + f32(i) * 4.1 + f32(j) * 7.7); let flank = clamp((t.x - 0.5) * 7.0, -1.0, 1.0); let crest = 1.0 - abs(t.x * 2.0 - 1.0); let dcr = cr * t.y; let dax = ax * t.w * 0.35; let amt = blown * part * see * (0.25 + 0.75 * crest) * (0.30 - 0.05 * f32(i));
      sg += vec3<f32>(dcr.x + dax.x, 0.0, dcr.y + dax.y) * -flank * amt; } sl *= 0.37; } }
  // The run itself: machine passes 5 m wide, ribs that survive only where nobody has ridden, and the day's old cuts.
  let onRun = groomed * step(abs(lane.x), 200.0); let side = lane.zw; let pass5 = abs(fract(lane.x / 5.2) - 0.5) * 5.2; var wear = 0.0; var press = 0.0;
  if (onRun > 0.05 && px < 2.2) {
    let busy = smoothstep(14.0, 2.0, abs(lane.x)); wear = smoothstep(0.30, 0.66, nz(nt, ns, vec3<f32>(lane.x / 1.9, lane.y / 17.0, 3.0)).x * 0.62 + a2 * 0.18 + busy * 0.26);
    let across = abs(dot(dpx, side)) + abs(dot(dpy, side)); var rib = 0.0; if (across < 0.013 && wear < 0.995 && road < 0.12) { let tuft = nz(nt, ns, vec3<f32>(lane.x / 0.16, lane.y / 0.55, 5.0)).x; let patchy = nz(nt, ns, vec3<f32>(lane.x / 1.1, lane.y / 3.2, 8.0)).x; let phase = lane.x * 139.6 + (nz(nt, ns, vec3<f32>(lane.x / 0.7, lane.y / 1.6, 1.0)).x - 0.5) * 1.6; rib = (cos(phase) + 0.22 * cos(phase * 2.0 + 0.6) * (1.0 - smoothstep(0.002, 0.006, across))) * 0.10 * (0.45 + 1.1 * tuft) * smoothstep(0.24, 0.46, patchy) * (1.0 - wear) * (1.0 - smoothstep(0.004, 0.013, across)) * (1.0 - smoothstep(0.04, 0.12, road)) * (1.0 - smoothstep(0.0004, 0.0030, abs(cut.x))); } let seam = exp(-pow((pass5 - 2.6) / 0.09, 2.0)) * 0.10 * (1.0 - smoothstep(0.03, 0.12, px));
    var pull = 0.0;
    for (var j = 0; j < 3; j++) { let fj = f32(j); let cellL = 61.0 + fj * 13.0; let run0 = floor(lane.y / cellL); let r1 = hash(vec2<f32>(run0, fj * 7.0 + 1.0)); let r2 = hash(vec2<f32>(run0, fj * 7.0 + 2.0)); let w0 = 6.2831853 / (17.0 + 26.0 * r1); let amp = 1.2 + 4.5 * r2; let ph = r1 * 40.0 + fj; let at = (r2 - 0.5) * 15.0 + amp * sin(lane.y * w0 + ph); let bend = amp * w0 * cos(lane.y * w0 + ph); let far = sqrt(1.0 + bend * bend); if (abs(lane.x - at) > 0.45 + 1.4 * far) { continue; } let t3 = nz(nt, ns, vec3<f32>(lane.y / 8.0, fj * 3.3 + r1 * 9.0, 2.0)); let gone = smoothstep(0.29, 0.44, t3.x); let u = (lane.x - at - (t3.y * 0.05 + (t3.x - 0.5) * 0.7)) / sqrt(1.0 + bend * bend);
      let ends = smoothstep(0.0, 6.0, lane.y - run0 * cellL) * smoothstep(0.0, 6.0, (run0 + 1.0) * cellL - lane.y); let hard = abs(sin(lane.y * w0 + ph)); let scrape = step(0.80, hash(vec2<f32>(run0, fj + 31.0))); var wide = mix(0.11, 0.030, hard) + 0.20 * scrape; wide *= 0.6 + 0.9 * t3.x; let see = ends * gone * (1.0 - smoothstep(wide * 0.8, wide * 3.5, px)); let q1 = u / wide; pull += q1 * exp(-q1 * q1) * see * mix(0.02, 0.09, hard) * (1.0 - 0.6 * scrape); press += exp(-q1 * q1) * see * 0.5; }
    pull += (rib + seam * (1.0 - wear * 0.6)) * (1.0 - smoothstep(0.03, 0.22, press));
    sg += vec3<f32>(side.x, 0.0, side.y) * pull * onRun; sg *= 1.0 + 0.35 * wear * onRun * (1.0 - smoothstep(0.02, 0.2, px));
  }
  let broken = smoothstep(0.002, 0.012, abs(cut.x)) * smoothstep(0.75, 1.25, length(cut.yz));
  // Your own trail: a soft trough full of loose snow, never a polished wall.
  sg += vec3<f32>(cut.y, 0.0, cut.z) * (1.0 - bare) * 0.62; let trail = smoothstep(0.004, 0.035, abs(cut.x)) * (1.0 - smoothstep(0.03, 0.14, px)) * (1.0 - bare);
  if (trail > 0.0) { let q1 = nz(nt, ns, w / 0.42 + 3.0); let q2 = nz(nt, ns, w / 0.13 + 8.0); let c1 = scan(crumbT, ss, p / 0.83, dpx / 0.83, dpy / 0.83); sg += (vec3<f32>(q1.y, 0.0, q1.w) * 0.16 + vec3<f32>(q2.y, 0.0, q2.w) * 0.10 * (1.0 - smoothstep(0.01, 0.05, px)) + vec3<f32>(c1.x, 0.0, c1.y) * 0.055) * trail; }
  if (groomed > 0.05 && px < 1.3) { let near1 = 1.0 - smoothstep(0.7, 1.3, px);
    let down = normalize(-g.yz + vec2<f32>(1e-4, 2e-4)); let flat3 = smoothstep(0.03, 0.10, length(g.yz)); let way = vec2<f32>(-lane.w, lane.z); let onLane = step(abs(lane.x), 200.0); let fall = normalize(mix(down, way * select(-1.0, 1.0, dot(way, down) > 0.0), 0.62 * onLane) + vec2<f32>(1e-4, 0.0)); let sure = max(flat3, onLane); let fresh = 1.0 - smoothstep(0.0004, 0.0030, abs(cut.x)); var laid = vec2<f32>(0.0); var sum = 0.0; var low = 0.0;
    for (var i = 0; i < 3; i++) { let th = 1.0472 * f32(i) + 0.31; let al = vec2<f32>(cos(th), sin(th)); let ac = vec2<f32>(-al.y, al.x); let wt = pow(abs(dot(fall, al)), 7.0) * sure + mix(0.12, 0.035, sure); let k3 = select(vec2<f32>(6.0, 12.0), vec2<f32>(7.1, 14.3), i == 1);
      let t = scan(trackT, ss, vec2<f32>(dot(p, ac), dot(p, al)) / k3 + f32(i) * 0.37, vec2<f32>(dot(dpx, ac), dot(dpx, al)) / k3, vec2<f32>(dot(dpy, ac), dot(dpy, al)) / k3); laid += (ac * t.x + al * t.y) * wt; low += (t.z - 1.0) * wt; sum += wt; }
    laid /= sum; let chop = smoothstep(0.30, 0.62, nz(nt, ns, w / 3.1 + 2.0).x) ; let lump = scan(crumbT, ss, p / 2.9, dpx / 2.9, dpy / 2.9);
    let rough3 = groomed * fresh * (1.0 - bare) * near1; let crowd = wear * onRun; sg += vec3<f32>(laid.x, 0.0, laid.y) * (0.016 + 0.022 * crowd) * rough3; sg += vec3<f32>(lump.x, 0.0, lump.y) * (0.007 + (0.012 + 0.030 * crowd) * chop) * rough3; ridden = clamp(1.0 + (low / sum) * 0.16 + (lump.z - 1.0) * 0.04 * chop, 0.90, 1.04) * rough3 + 1.0 - rough3; }
  ${busy ? addSnow : ''}
  // Real snow, scanned: fine grain on the open surface, crumbs wherever something broke it.
  let pg = p + cut.yz / max(length(cut.yz), 0.05) * cut.x; var pit = 0.0;
  if (px < 0.8 && dist >= 0.0) { let trade = smoothstep(0.35, 0.65, nz(nt, ns, w / 1.7 + 9.0).x); let r2 = mat2x2<f32>(0.7986, 0.6018, -0.6018, 0.7986);
    let ga = scan(grainT, ss, pg / 1.63, dpx / 1.63, dpy / 1.63); let gb = scan(grainT, ss, r2 * pg / 2.41, r2 * dpx / 2.41, r2 * dpy / 2.41); let gbs = transpose(r2) * gb.xy;
    let fine = mix(ga.xy, gbs, trade) * (0.019 + 0.036 * smoothstep(5.0, 0.8, dist)) * (1.0 - 0.45 * groomed) * (1.0 - smoothstep(0.3, 0.8, px)); sg += vec3<f32>(fine.x, 0.0, fine.y); pit = clamp((1.0 - mix(ga.z, gb.z, trade)) * 6.0, -1.0, 1.0) * (1.0 - smoothstep(0.3, 0.8, px)); }
  var grit = 1.0; if (broken > 0.0) { let cr1 = scan(crumbT, ss, pg / 1.1, dpx / 1.1, dpy / 1.1); let deep = min(abs(cut.x), 0.16); let floor1 = smoothstep(0.0, -0.02, cut.x); sg += vec3<f32>(cr1.x, 0.0, cr1.y) * broken * (0.05 + deep * 0.85 * (0.4 + 0.6 * floor1)) * (1.0 - smoothstep(0.02, 0.10, px)); grit = mix(1.0, clamp(cr1.z, 0.6, 1.12), broken * min(0.10 + deep * 1.2, 0.30)); }
  if (bare > 0.01) { var pw = pow(abs(n0), vec3<f32>(4.0)); pw /= pw.x + pw.y + pw.z; let dx3 = vec3<f32>(dpx.x, dot(g.yz, dpx), dpx.y); let dy3 = vec3<f32>(dpy.x, dot(g.yz, dpy), dpy.y); var tone = 0.0; var size = 6.3;
    for (var i = 0; i < 2; i++) { var o = vec3<f32>(0.0); var t = 0.0; let f = 1.0 / size; let sh = f32(i) * 0.37;
      if (pw.x > 0.02) { let q = scan(rockT, ss, vec2<f32>(w.z, -w.y) * f + sh, vec2<f32>(dx3.z, -dx3.y) * f, vec2<f32>(dy3.z, -dy3.y) * f); o += vec3<f32>(0.0, -q.y, q.x) * pw.x; t += q.z * pw.x; }
      if (pw.z > 0.02) { let q = scan(rockT, ss, vec2<f32>(w.x, -w.y) * f + sh, vec2<f32>(dx3.x, -dx3.y) * f, vec2<f32>(dy3.x, -dy3.y) * f); o += vec3<f32>(q.x, -q.y, 0.0) * pw.z; t += q.z * pw.z; }
      if (pw.y > 0.02) { let q = scan(rockT, ss, w.xz * f + sh, dpx * f, dpy * f); o += vec3<f32>(q.x, 0.0, q.y) * pw.y; t += q.z * pw.y; }
      rg += o * select(0.34, 0.42, i == 1); tone += (t - 1.0) * 0.8; size = 27.0; }
    rv += tone * 1.6; cav += min(tone, 0.0) * 1.2; }
  let rn = normalize(n0 - (rg - n0 * dot(rg, n0)) * 0.9);
  let sn = normalize(n0 - (sg - n0 * dot(sg, n0)));
  let n = normalize(mix(sn, rn, smoothstep(0.30, 0.80, bare))); // fracture planes belong to open rock, never to a dusting over it
  var stone = vec3<f32>(0.0); if (bare > 0.001) { let bed = nz(nt, ns, vec3<f32>(dot(w, vec3<f32>(0.21, 0.93, 0.30)) / 7.0, a1 * 3.0, broad * 4.0)).x; stone = mix(vec3<f32>(0.175, 0.168, 0.165), vec3<f32>(0.36, 0.33, 0.30), smoothstep(0.2, 0.8, bed * 0.6 + a2 * 0.4));
  stone = mix(stone, vec3<f32>(0.23, 0.155, 0.105), 0.45 * smoothstep(0.52, 0.75, broad)) * (0.85 + rv * 0.4) * max(1.0 + cav * 0.7, 0.55); }
  let trees = k * smoothstep(0.08, 0.3, c.b) * 0.9 * smoothstep(1900.0, 2600.0, dist) + (1.0 - k) * known * smoothstep(0.10, 0.75, cv.r + (a2 - 0.5) * 0.35 * f13 + (a1 - 0.5) * 0.25 * f47) * 0.92;
  let albedo = mix(mix(mix(vec3<f32>(0.88, 0.905, 0.94), vec3<f32>(0.94, 0.95, 0.96), a2) * (1.0 - 0.05 * wear * onRun - 0.05 * min(press, 1.0)), stone, bare), mix(vec3<f32>(0.030, 0.043, 0.035), vec3<f32>(0.20, 0.225, 0.24), smoothstep(1250.0, 2000.0, g.x) * 0.55 * (0.4 + 1.2 * a2)), trees);
  var clearRoad = 0.0; var paved = vec3<f32>(0.0); if (road > 0.12) { clearRoad = smoothstep(0.20, 0.42, road + (a2 - 0.5) * 0.10); let through = smoothstep(0.62, 0.86, road); let slush = clearRoad * mix(0.10, 1.0, through) * smoothstep(0.36, 0.62, nz(nt, ns, w / 2.3 + 6.0).x * 0.6 + nz(nt, ns, w / 0.31).x * 0.4); paved = mix(mix(vec3<f32>(0.66, 0.67, 0.69), vec3<f32>(0.42, 0.42, 0.43), through), vec3<f32>(0.075, 0.077, 0.082), slush); }
  let glint = (1.0 - bare) * (1.0 - clearRoad);
  return mat4x4<f32>(vec4<f32>(n, mix(mix(0.72, 0.6, groomed), 0.9, max(bare, trees))), vec4<f32>(mix(albedo, paved, clearRoad), max(max(bare, trees), clearRoad)), vec4<f32>(glint * (1.0 - 0.6 * wear), groomed, max(1.0 + cav * 0.3 * bare, 0.55) * (1.0 - 0.07 * pit * (1.0 - bare)) * mix(grit * ridden, 1.0, bare), 0.0), vec4<f32>(a2, 1.0 - 0.05 * wear * onRun - 0.05 * min(press, 1.0), wear, select(0.0, 1.0, max(max(bare, trees), max(clearRoad, smoothstep(0.10, 0.12, road))) > 0.001)));
}
${busy ? snowRelief : ''}
fn scan(t: texture_2d<f32>, s: sampler, uv: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec3<f32> { let v = textureSampleGrad(t, s, uv, dx, dy).xyz; return vec3<f32>((v.xy - 0.502) * 8.0, v.z * 2.0); }
fn nz(t: texture_3d<f32>, s: sampler, p: vec3<f32>) -> vec4<f32> { let v = textureSampleLevel(t, s, p / 24.0, 0.0); return vec4<f32>(v.x, (v.yzw - 0.5) * 4.05); }
fn hash(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`);

// What the painted maps cannot hold: your own trail, and grain too fine to store. xyz tilt, w shade.
const snowNearFn =
  wgslFn(`fn snowNear(w: vec3<f32>, cut: vec3<f32>, px: f32, dist: f32, groomed: f32, dpx: vec2<f32>, dpy: vec2<f32>, nt: texture_3d<f32>, ns: sampler, grainT: texture_2d<f32>, crumbT: texture_2d<f32>, ss: sampler) -> vec4<f32> {
  if (px >= 0.8) { return vec4<f32>(cut.y * 0.62, 0.0, cut.z * 0.62, 1.0); }
  let p = w.xz; var sg = vec3<f32>(cut.y, 0.0, cut.z) * 0.62; let trail = smoothstep(0.004, 0.035, abs(cut.x)) * (1.0 - smoothstep(0.03, 0.14, px)); let pg = p + cut.yz / max(length(cut.yz), 0.05) * cut.x;
  if (trail > 0.0) { let q1 = nzN(nt, ns, w / 0.42 + 3.0); let q2 = nzN(nt, ns, w / 0.13 + 8.0); let c1 = scanN(crumbT, ss, p / 0.83, dpx / 0.83, dpy / 0.83); sg += (vec3<f32>(q1.y, 0.0, q1.w) * 0.16 + vec3<f32>(q2.y, 0.0, q2.w) * 0.10 * (1.0 - smoothstep(0.01, 0.05, px)) + vec3<f32>(c1.x, 0.0, c1.y) * 0.055) * trail; }
  let trade = smoothstep(0.35, 0.65, nzN(nt, ns, w / 1.7 + 9.0).x); let r2 = mat2x2<f32>(0.7986, 0.6018, -0.6018, 0.7986); let seen = 1.0 - smoothstep(0.3, 0.8, px);
  let ga = scanN(grainT, ss, pg / 1.63, dpx / 1.63, dpy / 1.63); let gb = scanN(grainT, ss, r2 * pg / 2.41, r2 * dpx / 2.41, r2 * dpy / 2.41); let gbs = transpose(r2) * gb.xy;
  let fine = mix(ga.xy, gbs, trade) * (0.019 + 0.036 * smoothstep(5.0, 0.8, dist)) * (1.0 - 0.45 * groomed) * seen; sg += vec3<f32>(fine.x, 0.0, fine.y); let pit = clamp((1.0 - mix(ga.z, gb.z, trade)) * 6.0, -1.0, 1.0) * seen;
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
const farFn = wgslFn(`fn farTrack(p: vec2<f32>, buf: ptr<storage, array<f32>, read>, focus: vec2<f32>, px: f32) -> vec3<f32> {
  let e = abs(p - focus); let m = max(e.x, e.y); let on = smoothstep(16.0, 19.0, m) * (1.0 - smoothstep(108.0, 120.0, m)); if (on <= 0.0) { return vec3<f32>(0.0); }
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
// Ice crystals. Each cell of a grid sized to the pixel holds one tiny mirror with its own tilt; it flashes only when that
// tilt sends the sun into the eye. Two grid sizes are blended, so sparkle neither swims nor pops as you move.
const glintFn = wgslFn(`fn glints(p: vec2<f32>, px: f32, n: vec3<f32>, h: vec3<f32>, dist: f32) -> f32 {
  if (dist > 48.0) { return 0.0; } let l = log2(max(px * 1.6, 0.006)); let lo = floor(l); let f = l - lo; let hs = h.xz / max(h.y, 0.08) - n.xz / max(n.y, 0.08); var sum = 0.0;
  for (var k = 0; k < 2; k++) { let cs = exp2(lo + f32(k)); let q = p / cs + f32(k) * 17.3 + lo * 3.7; let c = floor(q); let r = gh(c); let at = fract(q) - 0.5 - (r.xy - 0.5) * 0.5;
    let tilt = (r.zw - 0.5) * 1.9; let miss = length(hs - tilt) ; let dotty = smoothstep(0.42, 0.10, length(at)); let bright = 0.35 + 1.3 * fract(r.x * 7.7 + r.w * 3.1);
    sum += dotty * bright * smoothstep(0.075, 0.010, miss) * select(1.0 - f, f, k == 1); }
  return sum * (1.0 - smoothstep(20.0, 48.0, dist));
}
fn gh(p: vec2<f32>) -> vec4<f32> { var q = fract(vec4<f32>(p.xyxy) * vec4<f32>(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }`);
const laneFn = wgslFn(`fn lane(p: vec2<f32>, groomed: f32, tex: texture_2d<f32>, area: vec4<f32>) -> vec4<f32> {
  if (groomed < 0.004) { return vec4<f32>(999.0, 0.0, 1.0, 0.0); } let u = (p - area.xy) / 8.0 - 0.5; let i = vec2<i32>(floor(u)); let f = u - floor(u); let hi = vec2<i32>(textureDimensions(tex)) - 1;
  // Smooth over nine cells, so groomed lines curve. Only where runs meet does it fall back to the four nearest.
  let ce = floor(u + 0.5); let q = u - ce; let wx = vec3<f32>(0.5 * (0.5 - q.x) * (0.5 - q.x), 0.75 - q.x * q.x, 0.5 * (0.5 + q.x) * (0.5 + q.x)); let wy = vec3<f32>(0.5 * (0.5 - q.y) * (0.5 - q.y), 0.75 - q.y * q.y, 0.5 * (0.5 + q.y) * (0.5 + q.y)); let ex = vec3<f32>(q.x - 0.5, -2.0 * q.x, q.x + 0.5); let ey = vec3<f32>(q.y - 0.5, -2.0 * q.y, q.y + 0.5);
  var sm = vec2<f32>(0.0); var sg = vec2<f32>(0.0); var s0 = vec2<f32>(1e9); var s1 = vec2<f32>(-1e9); for (var r = 0; r < 3; r++) { for (var k = 0; k < 3; k++) { let t = textureLoad(tex, clamp(vec2<i32>(ce) + vec2<i32>(k - 1, r - 1), vec2<i32>(0), hi), 0).rg; s0 = min(s0, t); s1 = max(s1, t); sm += t * wx[k] * wy[r]; sg += vec2<f32>(t.x * ex[k] * wy[r], t.x * wx[k] * ey[r]); } }
  if (s1.x - s0.x < 24.0 && s1.y - s0.y < 44.0) { return vec4<f32>(sm, sg / max(length(sg), 1e-4)); } let a = textureLoad(tex, clamp(i, vec2<i32>(0), hi), 0).rg; let b = textureLoad(tex, clamp(i + vec2<i32>(1, 0), vec2<i32>(0), hi), 0).rg; let c = textureLoad(tex, clamp(i + vec2<i32>(0, 1), vec2<i32>(0), hi), 0).rg; let d = textureLoad(tex, clamp(i + vec2<i32>(1, 1), vec2<i32>(0), hi), 0).rg;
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
const wellsFn = wgslFn(`fn wells(p: vec2<f32>, at: vec2<f32>, tex: texture_2d<f32>) -> vec4<f32> {
  let u = (p - at) / 64.0; let e = max(abs(u.x), abs(u.y)); if (e > 0.42) { return vec4<f32>(0.0); }
  let q = (u + 0.5) * 1024.0 - 0.5; let i = vec2<i32>(floor(q)); let f = q - floor(q);
  return smoothstep(0.42, 0.3, e) * mix(mix(textureLoad(tex, i, 0), textureLoad(tex, i + vec2<i32>(1, 0), 0), f.x), mix(textureLoad(tex, i + vec2<i32>(0, 1), 0), textureLoad(tex, i + vec2<i32>(1, 1), 0), f.x), f.y);
}`);
const softShadow = wgslFn(`fn softShadow(tex: texture_2d<f32>, p: vec2<f32>, d: f32) -> f32 {
  let q = p - 0.5; let i = vec2<i32>(floor(q)); let f = q - floor(q); let wx = swgt(f.x); var wy = swgt(f.y); var sum = 0.0;
  if (any(i < vec2<i32>(1)) || any(i > vec2<i32>(2044))) { return 0.0; }
  for (var r = 0; r < 4; r++) { var h = vec4<f32>(0.0); for (var c = 0; c < 4; c++) { h[c] = step(d, textureLoad(tex, i + vec2<i32>(c - 1, r - 1), 0).r); } sum += dot(h, wx) * wy[r]; }
  return sum;
}
fn swgt(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; }`);
const wideFn = wgslFn(`fn sunlitWide(id: vec2<u32>, peak: texture_2d<f32>, far: texture_2d<f32>, sun: vec3<f32>) -> f32 {
  let p0 = vec2<f32>(id) * 20.0 - 19990.0; let y0 = two(textureLoad(peak, vec2<i32>((p0 + 20000.0) / 10.0), 0)) * 0.06 + 603.0; let flat2 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat2; let rise = sun.y / flat2; var open = 1.0; var t = 30.0;
  for (var i = 0; i < 120; i++) {
    let p = p0 + dir * t; let y = y0 + rise * t; if (y > 4100.0 || max(abs(p.x), abs(p.y)) > 49900.0) { break; } var h = 0.0;
    if (max(abs(p.x), abs(p.y)) < 19980.0) { h = two(textureLoad(peak, vec2<i32>((p + 20000.0) / 10.0), 0)) * 0.06 + 600.0; } else { h = two(textureLoad(far, vec2<i32>((p + 50000.0) / 25.0), 0)) * 0.075 - 10.0; }
    open = min(open, 0.5 + (y - h + t * t / 14800000.0) / (6.0 + t * 0.012)); if (open <= 0.0) { break; } t += max(12.0, t * 0.035);
  }
  return smoothstep(0.0, 1.0, open);
}
${whole}`);
const shadowFn = wgslFn(`fn sunlit(id: vec2<u32>, tex: texture_2d<f32>, peak: texture_2d<f32>, sun: vec3<f32>) -> f32 {
  let size = vec2<i32>(textureDimensions(tex)); let p0 = vec2<f32>(id) * 2.0 + 1.0; let y0 = textureLoad(tex, vec2<i32>(p0), 0).r + 0.6;
  let flat2 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat2; let rise = sun.y / flat2; var open = 1.0; var t = 6.0;
  for (var i = 0; i < 190; i++) {
    let q = vec2<i32>(p0 + dir * t * 0.5); let y = y0 + rise * t; if (y > 4100.0) { break; } var h = 0.0;
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) { let w = vec2<i32>((vec2<f32>(q) * 2.0 + vec2<f32>(11000.0, 12000.0)) / 10.0); if (any(w < vec2<i32>(0)) || any(w > vec2<i32>(3999))) { break; } h = two(textureLoad(peak, w, 0)) * 0.06 + 600.0; } else { h = textureLoad(tex, q, 0).r; }
    open = min(open, 0.5 + (y - h) / (0.6 + t * 0.012)); if (open <= 0.0) { break; }
    t += max(3.0, t * 0.032);
  }
  return smoothstep(0.0, 1.0, open);
}
${whole}`);

const dataTex = (d, w, h, f, t, filter = THREE.NearestFilter) => {
  const x = new THREE.DataTexture(d, w, h, f, t);
  x.magFilter = x.minFilter = filter;
  x.needsUpdate = true;
  return x;
};

export class TerrainView {
  group = new THREE.Group();
  focus = uniform(new THREE.Vector2());
  rider = uniform(new THREE.Vector2());
  sunDir = uniform(new THREE.Vector3(0, 1, 0));
  sunColor = uniform(new THREE.Color());
  ambient = uniform(new THREE.Color());
  viewProj = uniform(new THREE.Matrix4());
  prevViewProj = uniform(new THREE.Matrix4());
  shadowMat = uniform(new THREE.Matrix4());
  riderEye = uniform(new THREE.Vector3());
  riderReach = uniform(200);
  tick = uniform(0);
  time = uniform(0);
  wind = uniform(1);
  pixR = uniform(new THREE.Vector3());
  pixU = uniform(new THREE.Vector3());
  band = uniform(0, 'uint');
  nextBand = 0;
  left = 0;
  done = new THREE.Vector3();
  lamps = uniform(0);
  air = uniform(1);
  mist = uniform(1);
  gold = uniform(1);
  glowBack = uniform(0);
  skyDir = uniform(new THREE.Vector3(0, 1, 0));
  skyLean = uniform(0);
  snowDay = new SnowDay(this);
  constructor(meta, ground, { far, peak, cover }, sky, tracks, casterTex, lanes, roads) {
    const spill = villageSpill(),
      scans = {};
    for (const n of ['grain', 'crumb', 'rock', 'tracks']) {
      const t = new THREE.TextureLoader().load(`/scan/${n}.webp`);
      Object.assign(t, {
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        flipY: false,
        colorSpace: THREE.NoColorSpace,
        anisotropy: 4,
      });
      scans[n] = texture(t);
    }
    const roadTex = new THREE.DataTexture(roads, meta.width >> 1, meta.height >> 1, THREE.RGFormat, THREE.UnsignedByteType);
    Object.assign(roadTex, {
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      unpackAlignment: 1,
      needsUpdate: true,
    });
    this.lampAt = p => {
      const u = p.sub(this.area.xy).div(this.area.zw),
        e = abs(u.sub(0.5));
      return texture(roadTex, u)
        .level(0)
        .g.mul(this.lamps)
        .mul(smoothstep(0.495, 0.48, max(e.x, e.y)));
    };
    const laneTex = new THREE.DataTexture(lanes, meta.width >> 2, meta.height >> 2, THREE.RGFormat, THREE.FloatType);
    laneTex.needsUpdate = true;
    const W = meta.width,
      H = meta.height,
      cw = W >> 1,
      ch = H >> 1;
    this.area = uniform(new THREE.Vector4(meta.west, meta.north, W * 2, H * 2));
    this.heightTex = dataTex(ground.data, W, H, THREE.RedFormat, THREE.FloatType);
    const pair = d => {
      const t = dataTex(new Uint8Array(d.buffer), 4000, 4000, THREE.RGFormat, THREE.UnsignedByteType);
      return t;
    };
    this.farTex = pair(far);
    this.peakTex = pair(peak); // 16 bits as two bytes
    // Real cover of the mountains around: R trees, G open sky, B bare rock, A broken ground.
    const coverTex = dataTex(cover, 2000, 2000, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    coverTex.minFilter = THREE.LinearMipmapLinearFilter;
    coverTex.generateMipmaps = true;
    coverTex.anisotropy = 4;
    const ctl = dataTex(ground.control, cw, ch, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    ctl.minFilter = THREE.LinearMipmapLinearFilter;
    ctl.generateMipmaps = true;
    ctl.anisotropy = 4;
    this.shadowTex = new THREE.StorageTexture(cw, ch);
    Object.assign(this.shadowTex, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.shadowPass = Fn(() => {
      const id = uvec2(instanceIndex.mod(cw), instanceIndex.div(cw).add(this.band));
      textureStore(
        this.shadowTex,
        id,
        vec4(shadowFn({ id, tex: texture(this.heightTex), peak: texture(this.peakTex), sun: this.sunDir }), 0, 0, 1),
      ).toWriteOnly();
    })().compute(cw * (ch / BANDS));
    // The same for every mountain around, 20 m at a time.
    this.wideTex = new THREE.StorageTexture(2000, 2000);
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

    const noise3 = texture3D(noiseTexture());
    // Shadow map around the camera for trees, buildings and lifts: stores distance towards the sun.
    this.castTex = new THREE.RenderTarget(2048, 2048, {
      type: THREE.FloatType,
      format: THREE.RedFormat,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
    });
    // Around the trunks (drawn by the forest): how deep the snow has sunk, its slope both ways, and how much sky the crown takes. 64 m wide.
    this.wells = new THREE.RenderTarget(1024, 1024, {
      type: THREE.HalfFloatType,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      depthBuffer: false,
    });
    this.wellAt = uniform(new THREE.Vector2(1e6, 1e6));
    const wellFn = p => wellsFn({ p, at: this.wellAt, tex: texture(this.wells.texture) });
    this.castMat = uniform(new THREE.Matrix4());
    this.castAt = uniform(new THREE.Vector3());
    this.castFar = new THREE.RenderTarget(2048, 2048, {
      type: THREE.FloatType,
      format: THREE.RedFormat,
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
    });
    this.farMat = uniform(new THREE.Matrix4());
    this.farAt = uniform(new THREE.Vector3());
    this.castFrom = uniform(new THREE.Vector3());
    this.castDepth = wp => dot(wp.sub(this.castFrom), this.sunDir).add(5000); // while a shadow picture is being drawn. Never below 0: colours are cut off there
    const look = (wp, far) => {
        const u = (far ? this.farMat : this.castMat).mul(vec4(wp, 1)).xy;
        return vec2(u.x, u.y.oneMinus()).mul(2048);
      },
      deep = (wp, far) => dot(wp.sub(far ? this.farAt : this.castAt), this.sunDir).add(5000),
      low = max(this.sunDir.y, 0.12);
    const nearPart = d => smoothstep(158, 118, d),
      farPart = d => smoothstep(860, 640, d);
    this.cast = Fn(([wp]) => {
      const d = length(wp.sub(cameraPosition)).toVar(),
        k = nearPart(d).toVar(),
        dark = float(0).toVar();
      If(k.greaterThan(0), () => {
        dark.assign(
          softShadow({
            tex: texture(this.castTex.texture),
            p: look(wp, false),
            d: deep(wp, false).add(float(0.22).div(low).add(0.2)),
          }).mul(k),
        );
      });
      If(k.lessThan(1).and(d.lessThan(860)), () => {
        dark.addAssign(
          softShadow({
            tex: texture(this.castFar.texture),
            p: look(wp, true),
            d: deep(wp, true).add(float(0.75).div(low).add(0.6)),
          })
            .mul(k.oneMinus())
            .mul(farPart(d)),
        );
      });
      return dark.oneMinus();
    });
    /** One plain look at the same shadow maps, for things lit per corner instead of per pixel. seen = where the thing itself stands. */
    this.castFor = (wp, seen) => {
      const d = length(seen.sub(cameraPosition)),
        k = nearPart(d),
        one = (map, far, bias) => step(deep(wp, far).add(bias), texture(map.texture, look(wp, far).div(2048)).level(0).r);
      return one(this.castTex, false, 0.6)
        .mul(k)
        .add(one(this.castFar, true, 1.4).mul(k.oneMinus()).mul(farPart(d)))
        .oneMinus();
    };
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
      groundFn({ p, near: texture(this.heightTex), peak: texture(this.peakTex), far: texture(this.farTex), area: this.area });
    this.noiseAt = p => noise3.sample(p.div(24)).level(0).r;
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
      );
    });
    this.skyAt = Fn(([d]) => {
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
    // Haze thins with altitude, so valleys sit in blue air while summits stay crisp. Cold mist pools on the valley floors: bright
    // where the sun reaches it, blue where a mountain stands in the way. Towards the sun all of it glows.
    this.haze = Fn(([color, wp]) => {
      const v = wp.sub(cameraPosition),
        d = length(v),
        dir = v.div(max(d, 0.01)),
        dy = v.y,
        a = cameraPosition.y;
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
          .mul(vec3(-0.36e-4, -0.54e-4, -0.88e-4)),
      );
      const low = float(1290 - 2.2 * 170),
        a1 = max(a, low),
        b1 = max(wp.y, low),
        lie = this.noiseAt(vec3(wp.x.div(1500).add(this.time.div(260)), wp.y.div(420).sub(this.time.div(900)), wp.z.div(1500))),
        m = exp(
          d
            .mul(this.mist)
            .mul(-9e-4)
            .mul(exp(a1.sub(1290).div(-170)))
            .mul(mean(b1.sub(a1).div(170)))
            .mul(smoothstep(0.3, 0.66, lie).mul(1.35).add(0.25)),
        );
      const mu = max(dot(dir, this.sunDir), 0),
        glow = mu.pow(6).mul(0.2).add(mu.pow(40).mul(0.45)).mul(this.gold),
        far = smoothstep(300, 2500, d);
      const inscatter = this.skyAt(normalize(vec3(dir.x, max(dir.y, 0.02), dir.z)))
        .mul(0.85)
        .mul(mix(vec3(1), vec3(1.1, 0.9, 0.93), mu.pow(3).mul(this.gold)))
        .add(this.sunColor.mul(vec3(1.18, 0.86, 0.78)).mul(glow));
      const bank = this.ambient
        .mul(0.92)
        .add(this.sunColor.mul(mix(float(0.16), this.sunlit(wp.xz), far.mul(0.85)).mul(mu.pow(5).mul(0.9).add(0.26))));
      return color.mul(t).add(inscatter.mul(t.oneMinus())).mul(m).add(bank.mul(m.oneMinus()));
    });
    // Clouds draw slow patches of light and shade over the mountains around you, never over the slope you ride.
    this.cloudShade = (p, dist) =>
      texture(this.cloudTex, p.div(38000).add(0.5).add(this.sunDir.xz.mul(0.04)))
        .level(0)
        .b.mul(smoothstep(1500, 4200, dist))
        .mul(0.62)
        .oneMinus();
    // Sky light is not even: near dawn and dusk it pours in from the bright side, which is what shapes snow in shade.
    this.skyLight = Fn(([n]) => {
      const all = this.fullSky(n);
      return mix(vec3(dot(all, vec3(0.3, 0.52, 0.18))).mul(vec3(1.02, 1.0, 1.1)), all, 0.42);
    });
    this.fullSky = Fn(([n]) =>
      mix(this.sunColor, vec3(0.58, 0.92, 1.4).mul(dot(this.sunColor, vec3(0.3, 0.5, 0.2))), 0.94)
        .mul(this.glowBack)
        .mul(float(1.25).sub(n.y.mul(0.5)))
        .add(
          this.ambient
            .mul(n.y.mul(0.5).add(0.5))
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
          .add(this.sunColor.mul(mix(0.05, 0.16, lit)).mul(up.oneMinus().add(0.1)));
      return this.haze(
        albedo.mul(light.add(vec3(1.0, 0.58, 0.27).mul(this.lampAt(wp.xz)).mul(n.y.mul(-0.25).add(0.75)))).add(extra),
        wp,
      );
    });
    this.velocity = wp => {
      const a = this.viewProj.mul(vec4(wp, 1)),
        b = this.prevViewProj.mul(vec4(wp, 1));
      return vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), smoothstep(75, 14, length(wp.sub(cameraPosition))), 1);
    };

    const lod = uniform(1).onObjectUpdate(({ object }) => object.userData.step),
      at = uniform(new THREE.Vector2()).onObjectUpdate(({ object }, u) => u.value.set(object.position.x, object.position.z));
    const slopeAt = (p, y, pm) =>
        slopeFn({
          p,
          y,
          pm,
          near: texture(this.heightTex),
          peak: texture(this.peakTex),
          far: texture(this.farTex),
          area: this.area,
        }),
      plain = surfaceFn(false),
      paintAt = (busy, o) =>
        (busy ? surfaceFn(true) : plain)({
          ...(busy && { day: this.snowDay.amount, bed: this.snowDay.bed }),
          cv: o.cover,
          known: o.known,
          w: vec3(o.p.x, o.g.x.add(o.cut.x), o.p.y),
          g: o.g,
          c: o.ctlAt,
          k: o.k,
          px: o.px,
          dist: o.dist,
          cut: o.cut,
          road: o.road,
          dpx: o.dpx,
          dpy: o.dpy,
          lane: laneFn({ p: o.p, groomed: o.ctlAt.r.mul(o.k), tex: texture(laneTex), area: this.area }),
          nt: noise3,
          ns: sampler(noise3),
          grainT: scans.grain,
          crumbT: scans.crumb,
          rockT: scans.rock,
          trackT: scans.tracks,
          ss: sampler(scans.grain),
        });
    this.paint = new SnowPaint();
    this.paint.setup((p, px) => {
      const u = uvOf(p),
        e = abs(u.sub(0.5)),
        k = float(1).sub(smoothstep(0.47, 0.499, max(e.x, e.y))),
        g = ground3(p).toVar(),
        s = paintAt(false, {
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
        }).toVar(),
        n = s.element(0),
        q = s.element(3);
      return { a: vec4(n.x, n.z, s.element(2).z, q.w), b: vec4(q.x, q.y, s.element(2).y, q.z) };
    });
    const lean = varyingProperty('vec2', 'vLean');
    const place = busy =>
      Fn(() => {
        const g = positionGeometry.xz,
          p = g.mul(lod).add(at),
          d = abs(p.sub(this.focus)).div(lod),
          m = smoothstep(QUADS * 0.36, QUADS * 0.46, max(d.x, d.y));
        const g2 = g.sub(abs(g).mod(2).mul(m)),
          q = g2.mul(lod).add(at),
          r = q.sub(this.focus);
        const dent = o => trackFn({ p: q.add(o), buf: tracks.read, focus: this.rider }).x,
          w = lod.mul(0.26),
          groove = lod.lessThan(0.2).select(
            dent(vec2(w, w))
              .add(dent(vec2(w.negate(), w)))
              .add(dent(vec2(w, w.negate())))
              .add(dent(vec2(w.negate(), w.negate())))
              .mul(0.25)
              .mul(m.oneMinus()),
            0,
          );
        const h = ground3(q).toVar();
        let height = h.x.add(groove).add(lod.lessThan(0.3).select(wellFn(q).x.mul(m.oneMinus()), 0));
        if (busy) height = height.add(this.snowDay.height(q, length(r), ctl, uvOf(q), sampler(scans.grain)));
        lean.assign(h.yz);
        return vec3(g2.x, height.sub(dot(r, r).div(14800000)), g2.y); // earth curvature with refraction
      })();
    const color = busy =>
      Fn(() => {
        const wp = positionWorld,
          p = wp.xz,
          off = p.sub(this.focus),
          g = vec3(wp.y.add(dot(off, off).div(14800000)), lean).toVar(),
          v = cameraPosition.sub(wp),
          dist = length(v),
          V = v.div(dist);
        const u = uvOf(p),
          e = abs(u.sub(0.5)),
          k = float(1).sub(smoothstep(0.47, 0.499, max(e.x, e.y))),
          D = V.negate(),
          sn = normalize(vec3(g.y.negate(), 1, g.z.negate()));
        // Ground covered by one pixel, from the smooth slope. The mesh's own derivatives jump at every triangle and leave facets in the snow.
        const facing = dot(D, sn).min(-0.07),
          foot = q => {
            const o = q.mul(dist);
            return o.sub(D.mul(dot(o, sn).div(facing))).xz;
          },
          dpx = foot(this.pixR).toVar(),
          dpy = foot(this.pixU).toVar(),
          px = max(length(dpx), length(dpy));
        const wide = p.add(20000).div(40000),
          cover = texture(coverTex, wide).toVar(),
          known = smoothstep(19900, 19000, max(abs(p.x), abs(p.y))),
          open = mix(float(0.92), cover.g, known);
        const ctlAt = texture(ctl, u).toVar(),
          town = texture(roadTex, u).toVar(),
          well = wellFn(p).toVar(),
          cut = trackFn({ p, buf: tracks.read, focus: this.rider })
            .add(well.xyz)
            .add(farFn({ p, buf: tracks.farRead, focus: this.rider, px }))
            .toVar(),
          N = vec3(0, 1, 0).toVar(),
          base = vec3(1).toVar(),
          bare = float(0).toVar(),
          roughAt = float(0.7).toVar(),
          x = vec4(0).toVar(),
          L = this.sunDir;
        const paintHere = () => {
          g.assign(slopeAt(p, g.x, length(dpx).mul(length(dpy)).max(1e-8).sqrt()));
          const s = paintAt(busy, { p, g, px, dist, cut, dpx, dpy, cover, known, k, ctlAt, road: town.r.mul(k) }).toVar();
          N.assign(s.element(0).xyz);
          roughAt.assign(s.element(0).w);
          base.assign(s.element(1).xyz);
          bare.assign(s.element(1).w);
          x.assign(s.element(2));
        };
        // On a ridden-out afternoon the snow changes with the hour, so that look paints itself.
        if (busy) paintHere();
        else {
          const kept = this.paint.read(p, dpx, dpy);
          If(kept.on, () => {
            const tiltY = sqrt(max(float(1).sub(dot(kept.a.xy, kept.a.xy)), 0.01)),
              n0 = vec3(kept.a.x, tiltY, kept.a.y).toVar(),
              groomed = kept.b.z,
              near = snowNearFn({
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
              }).toVar(),
              sg = near.xyz;
            N.assign(normalize(n0.sub(sg.sub(n0.mul(dot(sg, n0))))));
            base.assign(mix(vec3(0.88, 0.905, 0.94), vec3(0.94, 0.95, 0.96), kept.b.x).mul(kept.b.y));
            roughAt.assign(mix(0.72, 0.6, groomed));
            x.assign(vec4(float(1).sub(kept.b.w.mul(0.6)), groomed, kept.a.z.mul(near.w), 0));
          }).Else(paintHere);
        }
        const flatN = normalize(vec3(g.y.negate(), 1, g.z.negate())).toVar();
        If(this.weather.line.greaterThan(1), () => {
          // below today's snow line the ground lies bare (src/weather.js)
          const gone = this.weather.bare(wp, flatN, px).toVar();
          base.assign(
            mix(base.mul(mix(vec3(1), vec3(0.62, 0.55, 0.42), gone)), this.weather.soil(wp), gone.mul(bare.oneMinus())),
          ); // rock and woods lose their white too
          bare.assign(max(bare, gone));
          x.x.mulAssign(gone.oneMinus());
        });
        const sh = this.shadowMat.mul(vec4(wp, 1)).xy,
          soft = dot(this.riderEye.sub(wp), L)
            .max(0.4)
            .mul(0.0093 / 5)
            .min(0.05)
            .toVar(),
          blur = log2(soft.mul(1024 * 0.42).max(1)),
          o = soft.mul(0.27),
          shAt = (x, y) => texture(casterTex, vec2(sh.x.add(o.mul(x)), sh.y.oneMinus().add(o.mul(y)))).level(blur).r,
          caster = float(0).toVar();
        If(
          max(abs(sh.x.sub(0.5)), abs(sh.y.sub(0.5)))
            .lessThan(0.5)
            .and(dist.lessThan(400)),
          () => {
            caster.assign(
              shAt(0, 0)
                .mul(2)
                .add(shAt(1, 0.4))
                .add(shAt(-0.4, 1))
                .add(shAt(-1, -0.4))
                .add(shAt(0.4, -1))
                .div(6)
                .mul(smoothstep(0.5, 0.46, max(abs(sh.x.sub(0.5)), abs(sh.y.sub(0.5)))))
                .mul(smoothstep(this.riderReach.add(3), this.riderReach, dot(this.riderEye.sub(wp), L))),
            );
          },
        );
        const lit = this.sunlit(p)
          .mul(this.cast(wp))
          .mul(
            smoothstep(0.06, 0.34, ctlAt.b)
              .mul(k)
              .mul(smoothstep(620, 860, dist))
              .mul(0.55)
              .oneMinus(),
          )
          .mul(busy ? this.snowDay.shadow(p, g.yz, px, x.y, L, sampler(scans.grain)) : 1)
          .mul(grooveShade({ p, h0: cut.x, slope: g.yz, sun: this.sunDir, buf: tracks.read, focus: this.rider }))
          .mul(caster.oneMinus())
          .mul(smoothstep(-0.02, 0.06, dot(flatN, L)))
          .mul(this.cloudShade(p, dist))
          .toVar();
        // Snow passes light around bumps: red travels furthest, so terminators go warm and shade goes blue.
        const nl = dot(N, L),
          wrap = vec3(0.075, 0.065, 0.06).mul(float(1).sub(bare)),
          diff = max(nl.add(wrap).div(wrap.add(1)), 0);
        const Hv = normalize(L.add(V)),
          nh = max(dot(N, Hv), 0),
          rough = roughAt,
          sp = float(2).div(pow(rough, 4)).sub(1),
          fres = pow(float(1).sub(max(dot(Hv, V), 0)), 5)
            .mul(0.96)
            .add(0.03);
        const spec = pow(nh, sp).mul(sp.add(2)).div(8).mul(fres).mul(max(nl, 0)).min(0.16);
        const spark = x.x.mul(glintFn({ p, px, n: N, h: Hv, dist })).mul(9);
        // Snow throws light forwards. Looking towards the sun the whole surface lights up, most of all where it falls away from you.
        const toward = max(dot(D, L), 0),
          graze = float(1).sub(max(dot(N, V), 0)),
          glow = toward
            .pow(3)
            .mul(graze.pow(3))
            .mul(0.34)
            .add(toward.pow(12).mul(graze.pow(2)).mul(0.3))
            .mul(float(1).sub(bare));
        const up = N.y.mul(0.5).add(0.5),
          bounce = mix(this.sunColor, vec3(0.58, 0.92, 1.4).mul(dot(this.sunColor, vec3(0.3, 0.5, 0.2))), 0.94)
            .mul(0.1)
            .mul(float(1).sub(up).add(0.12))
            .mul(lit.mul(0.8).add(0.2));
        const relief = dot(N.sub(flatN), this.skyDir)
          .mul(0.55)
          .mul(float(1).sub(lit.mul(0.75)))
          .mul(float(1).sub(bare))
          .clamp(-0.3, 0.3)
          .add(1);
        const light = this.sunColor
          .mul(lit)
          .mul(diff)
          .add(this.skyLight(N).mul(relief).mul(open.mul(open).mul(1.08).min(1).mul(well.w.mul(-0.62).add(1))))
          .add(bounce);
        return this.haze(
          base
            .mul(light.add(spill(p, this.lamps)).add(vec3(1.0, 0.58, 0.27).mul(town.g).mul(this.lamps).mul(k).mul(1.6)))
            .mul(x.z)
            .mul(exp(cut.x.min(0).mul(vec3(1.1, 0.8, 0.5))))
            .add(this.sunColor.mul(lit).mul(spec.add(spark).add(glow.mul(base)))),
          wp,
        );
      })();
    const mat = this.snowDay.material(place, color, mrt({ velocity: this.velocity(positionWorld) }));
    const full = grid(false),
      ring = grid(true);
    for (let i = 0; i < LEVELS; i++) {
      const src = i ? ring : full,
        geo = new THREE.BufferGeometry();
      geo.setAttribute('position', src.attributes.position);
      geo.setIndex(src.index);
      const m = new THREE.Mesh(geo, mat),
        s = BASE * 2 ** i;
      m.userData.starts = src.starts;
      m.scale.set(s, 1, s);
      m.renderOrder = 0.01 * (i + 1);
      m.userData.step = s; // after everything standing on the snow, nearest ring first: hidden ground is never painted
      m.frustumCulled = false;
      this.group.add(m);
    }
  }
  /** World size of one rendered pixel at a distance of one metre, across and up. */
  lens(cam, rows) {
    const s = (2 * Math.tan((cam.fov * Math.PI) / 360)) / rows,
      m = cam.matrixWorld;
    this.pixR.value.setFromMatrixColumn(m, 0).multiplyScalar(s);
    this.pixU.value.setFromMatrixColumn(m, 1).multiplyScalar(s);
  }
  follow(p) {
    this.focus.value.set(p.x, p.z);
    this.group.children.forEach(m => {
      const s = m.userData.step * 2;
      m.position.set(Math.floor(p.x / s) * s, 0, Math.floor(p.z / s) * s);
    });
  }
  /** Mountain shadows are refreshed a strip at a time, so a moving sun never costs a full pass in one frame. */
  light(sky, renderer, all) {
    this.sunDir.value.copy(sky.key);
    this.sunColor.value.copy(sky.keyColor);
    this.ambient.value.copy(sky.ambient);
    {
      const c = this.ambient.value,
        y = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
      c.lerp(PALE.setRGB(y, y, y), 0.06);
      c.multiplyScalar(1 - 0.4 * Math.min(1, Math.max(0, (sky.elevation - 1) / 10)));
    }
    renderer.compute(sky.pass);
    this.glowBack.value = 0.022 * Math.min(1, Math.max(0, (sky.elevation - 1) / 14));
    this.lamps.value = 0.16 * Math.min(1, Math.max(0, (3 - sky.elevation) / 9));
    this.gold.value = Math.max(0, 1 - Math.max(0, sky.elevation - 4) / 34) * Math.min(1, Math.max(0, (sky.elevation + 3) / 5));
    this.mist.value = (0.55 + 0.45 * this.gold.value) * (this.mistToday ?? 1);
    this.air.value = (1 + 0.08 * this.gold.value) * (this.airToday ?? 1);
    this.skyDir.value.set(sky.sun.x, 0.25, sky.sun.z).normalize();
    this.skyLean.value = Math.max(0.3, 0.55 * Math.exp(-((sky.elevation - 1) ** 2) / 260));
    if (!this.left && this.done.distanceToSquared(sky.key) > 3e-5) {
      this.left = BANDS;
      this.done.copy(sky.key);
    }
    const n = all ? BANDS : Math.min(this.left, 2);
    this.left = all ? 0 : this.left - n;
    const rows = this.shadowTex.image.height / BANDS,
      home = Math.min(BANDS - 1, Math.max(0, Math.floor(((this.focus.value.y - this.area.value.y) / this.area.value.w) * BANDS)));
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
    this.group.children.forEach(m => {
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
  }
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
