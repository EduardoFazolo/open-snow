import { vec2, wgslFn } from 'three/tsl';
import { CELL, FINE, ROOM } from './ways.js';
// The snow in the streets: pressed firm and bright by cars and boots, two soft wheel ways where cars drive, a trodden path along the houses and to every door, on it the
// shallow dents of boots. All of it is slope of the surface along the real roads (ways.js), never a painted tone, so light brings it out and shade hides it.
// Only the painting of the ground's maps asks for it (src/snow-paint.js), once a spot: near ways they serve right up to the eye and hold everything within some 450 m, and further off no pixel is fine enough to
// show a wheel way. In the program that runs for every pixel it cost 4 % of the whole picture on slopes without any street.
// The main roads are kept bare by plough and salt: wet black asphalt (docs/VILLAGE.md), torn snow and ice at its edges, white lines worn by tyres.
// Beside the avenue runs a pavement of stone setts, swept clear, with rests of ice at its edge; where one crosses a bare road there is a zebra crossing.
// Along streets that were measured (tools/resort/measured.mjs) there are yards too, asphalt without wheel ways: parking bays with their white lines, crusts of ice between them and the lanes; and swept paths of old asphalt.
// x, y: slope along x and z. z: how firmly the snow is pressed, 0..1; above 1 no snow lies there, up to 2 where wheels keep it clear even while it snows. w: 1 = open, less in a dent; on asphalt 1 + how white it is painted, on a pavement 0, on a path of asphalt 0.5.
export const streetSnow = wgslFn(/* wgsl */ `fn streetSnow(w: vec3<f32>, px: f32, area: vec4<f32>, lanes: texture_2d<f32>, nt: texture_3d<f32>, ns: sampler) -> vec4<f32> {
  let q = w.xz - area.xy; let across = u32(ceil(area.z / ${CELL}.0)); let row = textureDimensions(lanes).x; /* the ways lie above the lanes of the runs */ if (px > 9.0 || q.x < 0.0 || q.y < 0.0 || q.x >= area.z || q.y >= area.w) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let c = floor(q / ${CELL}.0); let k = u32(c.y) * across + u32(c.x); let head = u32(textureLoad(lanes, vec2<u32>((k / 2u) % row, k / 2u / row), 0)[k & 1u]); let many = head & 255u; if (many == 0u) { return vec4<f32>(0.0, 0.0, 0.0, 1.0); }
  let o = q - c * ${CELL}.0 + ${ROOM}.0; let first = (across * u32(ceil(area.w / ${CELL}.0)) + 1u) / 2u + (head >> 8u);
  let n1 = streetNoise(nt, ns, w / 7.3 + 21.0); let n2 = streetNoise(nt, ns, w / 1.35 + 41.0); let n3 = streetNoise(nt, ns, w / 0.42 + 13.0).x - 0.5;
  let stray = (n1.x - 0.5) * 0.9 + (n2.x - 0.5) * 0.16; /* nobody drives or walks along a ruler */ let fray = (n1.x - 0.5) * 1.5 + (n2.x - 0.5) * 0.9 + n3 * 0.35;
  let seeWay = 1.0 - smoothstep(0.10, 0.34, px); let seeFoot = 1.0 - smoothstep(0.02, 0.07, px);
  var firm = 0.0; var trod = 0.0; var way = vec2<f32>(1.0, 0.0); var deep = 0.0; var s = vec2<f32>(0.0); var rim = vec2<f32>(0.0); var dip = 0.0; var ds = vec2<f32>(0.0); var edge = 99.0; var wheel = 0.0; var mid = vec4<f32>(1.0, 0.0, 9.0, 9.0); var line = 0u; var stony = 99.0; var sort = 0u; var stripe = 0.0; var toStone = vec2<f32>(0.0); var toRoad = vec2<f32>(0.0); var yard = 99.0; var laneE = 99.0; var paint = 0.0;
  for (var i = 0u; i < many; i++) {
    let e = vec2<u32>(textureLoad(lanes, vec2<u32>((first + i) % row, (first + i) / row), 0).xy);
    let at = vec4<f32>(vec4<u32>(e.x, e.x >> 11u, e.y, e.y >> 11u) & vec4<u32>(2047u)) / ${FINE}; let kind = (e.x >> 22u) | ((e.y >> 22u) << 2u); let two = kind > 5u; let wide = streetWide(kind);
    let ab = at.zw - at.xy; let L = length(ab); if (L < 0.02) { continue; } let al = ab / L; let ac = vec2<f32>(-al.y, al.x); let d = o - at.xy; let v = dot(d, al); let out = max(-v, v - L); let over = max(out, 0.0); let u = dot(d, ac); let D = length(vec2<f32>(u, over)); if (D > wide * 0.5 + 3.3) { continue; }
    if (kind == 5u) { paint = max(paint, streetLine(D, 0.06, px)); continue; }
    let away = (ac * u + al * (over * select(1.0, -1.0, v < 0.0))) / max(D, 0.05);
    if (kind == 1u || kind == 8u) { if (D - 1.25 < stony) { stony = D - 1.25; toStone = away; sort = kind; stripe = v; } continue; }
    if (kind == 3u) { let beside = abs(u) - 2.75; let e1 = max(beside, out); let to = select(al * select(1.0, -1.0, v < 0.5 * L), ac * sign(u), beside > out); yard = min(yard, e1); if (e1 < edge) { edge = e1; toRoad = to; }
      let bank = clamp((1.9 - e1 - fray) / 1.6, 0.0, 1.0); let f0 = bank * bank * (3.0 - 2.0 * bank); if (f0 > firm) { firm = f0; rim = to * bank * (1.0 - bank) * 3.75 * 0.13; } continue; }
    let ends = 1.0 - smoothstep(0.0, 0.7, over);
    if (kind > 8u) { let e1 = D - wide * 0.5; laneE = min(laneE, e1); if (e1 < edge) { edge = e1; toRoad = away; } let lane1 = select(u, abs(u) - wide * 0.25, kind > 11u); wheel = max(wheel, (1.0 - smoothstep(0.12, 0.40, abs(abs(lane1 + stray * 0.55) - 0.76) + n3 * 0.30 + (n2.x - 0.5) * 0.24)) * ends);
      if (D / wide < mid.w) { mid = vec4<f32>(al, u, D / wide); line = kind; } }
    if (kind == 0u) { let x = u + stray * 0.45; let t = smoothstep(0.85, 0.25, length(vec2<f32>(x, over)) + n3 * 0.3); if (t > trod) { trod = t; way = al; }
      let g = exp(-pow(x / 0.42, 2.0)) * ends * 0.055; if (g > dip) { dip = g; ds = ac * g * 2.0 * x / 0.1764; } continue; }
    // The plough leaves it a hand lower than the snow beside it: a soft, uneven bank on both sides, where its heaps stand.
    let bank = clamp((wide * 0.5 + 1.9 - D - fray) / 1.6, 0.0, 1.0); let f0 = bank * bank * (3.0 - 2.0 * bank);
    if (f0 > firm) { firm = f0; rim = away * bank * (1.0 - bank) * 3.75 * 0.13; }
    // Wheel ways: a flat floor a tyre and a half wide, soft shoulders, in a broader hollow where cars wander a little.
    let lane = select(u, abs(u) - wide * 0.25, two); let turn = select(1.0, sign(u), two); let x = lane + stray * 0.5; let y = abs(x) - 0.76; let a = y / 0.21; let a2 = a * a; let f = exp(-a2 * a2); let m = y / 0.46; let h = exp(-m * m);
    let g = (0.024 * f + 0.026 * h) * ends * (0.9 + 1.0 * smoothstep(0.36, 0.60, n1.x + (n2.x - 0.5) * 0.4));
    if (g > deep) { deep = g; s = ac * (turn * sign(x) * (0.024 * f * 4.0 * a2 * a / 0.21 + 0.026 * h * 2.0 * m / 0.46)) * g / max(0.024 * f + 0.026 * h, 1e-5); }
  }
  s = (s * (1.0 - 0.7 * trod) + ds) * seeWay + rim * (1.0 - smoothstep(0.35, 0.8, px)); var open = 1.0;
  // Boots: dents a hand wide and a centimetre and a half deep, edges rounded, each only just beside the last. Where many have walked they run into one another.
  if (trod > 0.02 && seeFoot > 0.0) {
    let C = 0.40; let c0 = floor(w.xz / C); let bend = (streetNoise(nt, ns, w / 0.31 + 5.0).yw) * 0.012; var most = 0.0; var fs = vec2<f32>(0.0);
    for (var j = 0; j < 9; j++) { let cc = c0 + vec2<f32>(f32(j % 3) - 1.0, f32(j / 3) - 1.0); let r1 = streetDice(cc + 17.0); if (r1 > 0.80) { continue; } let r2 = streetDice(cc + 43.0); let r3 = fract(r1 * 57.0); let r4 = fract(r2 * 91.0);
      let turn = (r4 - 0.5) * 0.9; let al = way * cos(turn) + vec2<f32>(-way.y, way.x) * sin(turn); let d = w.xz + bend - (cc + 0.15 + 0.7 * vec2<f32>(r2, r3)) * C; let x = vec2<f32>(dot(d, al) / 0.165, dot(d, vec2<f32>(-al.y, al.x)) / 0.078); let qq = dot(x, x); if (qq > 4.0) { continue; }
      let h = (0.010 + 0.012 * r4) * exp(-qq * qq * 0.7); if (h > most) { most = h; fs = (al * x.x / 0.165 + vec2<f32>(-al.y, al.x) * x.y / 0.078) * qq * 2.8 * h; } }
    let on = trod * seeFoot; s += fs * on; open = 1.0 - most * on * 2.0; }
  // Pressed snow is not a floor: broad, low waves stay in it.
  firm = max(firm, 0.8 * trod); s += (n1.yw * 0.050 + n2.yw * 0.045) * firm * seeWay; firm *= 1.0 - smoothstep(0.5, 0.8, px);
  if (min(edge, stony) > 0.6 + px) { return vec4<f32>(s, firm, open); }
  // The plough does not cut along a ruler: snow reaches in at the edge, islands of trodden ice lie just inside, and it breaks off in flakes.
  let torn = 0.10 + 0.55 * max(n1.x - 0.36, 0.0) * 2.0 + (n2.x - 0.5) * 0.55 + n3 * 0.34; let flake = streetNoise(nt, ns, w / 0.13 + 3.0).x - 0.5; let far = clamp(px / 0.4, 0.0, 1.0); wheel = clamp(wheel + (flake * 1.3 + n3 * 0.8) * 4.0 * wheel * (1.0 - wheel) * (1.0 - far), 0.0, 1.0);
  let chip = (streetNoise(nt, ns, w / 0.055 + 9.0).x - 0.5 + 0.6 * (streetNoise(nt, ns, w / 0.023 + 27.0).x - 0.5)) * (1.0 - smoothstep(0.012, 0.05, px)); /* its very edge is crumbs, sharp close by */ let clear = smoothstep(-0.008 - 0.5 * px, 0.022 + 0.5 * px, -edge - mix(torn + flake * 0.13 + chip * 0.10, 0.22, far)); let crust = select(0.0, 0.2 + 0.8 * exp(-pow((laneE - 0.9) / 0.8, 2.0)), yard < 0.0 && laneE > -0.2); /* where wheels no longer run and cars only turn in */ let ice = smoothstep(0.626 - 0.03 * far, 0.650 + 0.03 * far, n2.x * 0.65 + n1.x * 0.35 + n3 * 0.25 + flake * 0.18 + chip * 0.12 + 0.06 * crust - 0.16 * (1.0 - max(smoothstep(-1.9, -0.5, edge), crust))) * (1.0 - far); let bare = clear * (1.0 - 0.9 * ice);
  let swept = smoothstep(-0.008 - 0.5 * px, 0.022 + 0.5 * px, -stony - mix(0.45 * max(n1.x - 0.40, 0.0) + (n2.x - 0.5) * 0.30 + n3 * 0.14 + flake * 0.10 + chip * 0.09, 0.06, far)) * (1.0 - 0.9 * smoothstep(0.658 - 0.02 * far, 0.680 + 0.02 * far, n2.x * 0.6 + n1.x * 0.4 + n3 * 0.2 + flake * 0.20 + chip * 0.14) * (1.0 - far));
  // Snow ends there with a broken edge a few centimetres high, not like a sheet of paper; along the road grit and spray lie in it.
  let e2 = -edge - torn - flake * 0.13 - chip * 0.10; let e3 = -stony - 0.45 * max(n1.x - 0.40, 0.0) - (n2.x - 0.5) * 0.30 - n3 * 0.14 - flake * 0.10 - chip * 0.09; let seeEdge = 1.0 - smoothstep(0.02, 0.09, px);
  s += (toRoad * smoothstep(-0.17, 0.0, e2) * smoothstep(0.16, 0.04, e2) + toStone * smoothstep(-0.13, 0.0, e3) * smoothstep(0.14, 0.04, e3)) * 0.8 * seeEdge; open *= 1.0 - 0.16 * smoothstep(0.42, 0.70, n2.x * 0.5 + 0.25 + n3 * 0.7 + flake * 0.5) * smoothstep(-0.9, -0.1, e2) * smoothstep(0.3, 0.1, e2) * (1.0 - far);
  if (swept * smoothstep(-1.0, -0.7, edge) > bare && swept > 0.004) { return vec4<f32>(s * (1.0 - swept), 1.0 + swept * 0.62, select(0.0, 0.5, sort == 8u)); }
  if (bare < 0.004) { return vec4<f32>(s, firm, open); }
  // White lines: along both edges, broken in the middle, short dashes towards a yard; none where another road comes in.
  var white = streetLine(abs(laneE + 0.34), 0.05, px); if (yard < -0.1) { white = streetLine(abs(laneE + 0.08), 0.07, px) * (1.0 - smoothstep(0.25 - px, 0.25 + px, abs(fract(dot(w.xz, mid.xy)) - 0.5))); } if (line < 10u) { white = 0.0; }
  if (line > 11u) { var crossing = false; for (var i = 0u; i < many; i++) { let e = vec2<u32>(textureLoad(lanes, vec2<u32>((first + i) % row, (first + i) / row), 0).xy); let k9 = (e.x >> 22u) | ((e.y >> 22u) << 2u); if (k9 == 0u || k9 == 3u || k9 == 5u || k9 == 8u) { continue; } /* a zebra crossing stops them too */
      let at = vec4<f32>(vec4<u32>(e.x, e.x >> 11u, e.y, e.y >> 11u) & vec4<u32>(2047u)) / ${FINE}; let ab = at.zw - at.xy; let L = length(ab); if (L < 0.02 || abs(dot(ab, mid.xy)) > 0.9 * L) { continue; } let d = o - at.xy; let t = clamp(dot(d, ab) / (L * L), 0.0, 1.0); if (length(d - ab * t) < 0.5 * streetWide(k9) + 1.5) { crossing = true; } }
    if (crossing) { white *= 0.0; } else { let dash = abs(fract(dot(w.xz, mid.xy) / 4.33) - 0.5) * 4.33; white = max(white, streetLine(abs(mid.z), 0.06, px) * (1.0 - smoothstep(1.5 - px, 1.5 + px, dash))); } }
  white = max(white, paint); if (stony < 0.0 && sort == 1u) { white = streetLine(abs(fract(stripe) - 0.5), 0.25, px) * clamp(-stony / max(px, 0.01), 0.0, 1.0) * step(0.25, -edge); }
  white *= clamp(1.15 - 1.5 * smoothstep(0.42, 0.75, n2.x * 0.6 + n3 * 0.5 + 0.2 + flake * 0.35) * (1.0 - far), 0.0, 1.0);
  return vec4<f32>(s * (1.0 - bare), 1.0 + bare * (0.62 + 0.38 * wheel * (1.0 - far)), 1.0 + white * bare);
}
fn streetWide(kind: u32) -> f32 { let k = f32(kind); /* KINDS in ways.js */ if (kind == 3u) { return 5.5; } if (kind == 5u) { return 0.12; } if (kind == 8u) { return 2.5; } if (kind < 6u) { return 2.0 + 0.5 * k; } if (kind < 9u) { return k - 1.0; } if (kind < 12u) { return 1.5 * k - 9.5; } return k - 6.5; }
fn streetLine(d: f32, half: f32, px: f32) -> f32 { return clamp((half + 0.5 * px - d) / px, 0.0, min(1.0, 2.0 * half / px)); }
fn streetNoise(t: texture_3d<f32>, s: sampler, p: vec3<f32>) -> vec4<f32> { let v = textureSampleLevel(t, s, p / 24.0, 0.0); return vec4<f32>(v.x, (v.yzw - 0.5) * 4.05); }
fn streetDice(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`);
// Beside a pavement and a trodden path nobody keeps to the line: people let others by, dogs and children run there, and the shovel throws its snow there. Torn, lumpy snow full of old boot prints that run every
// way, thinner and in patches further out, whole again some four metres away. For the painted maps alone. x, y: slope, z: how much light the hollows leave, w: how much of it is trampled.
export const turned = v => vec2(v.x.mul(0.8).sub(v.y.mul(0.6)), v.x.mul(0.6).add(v.y.mul(0.8))).div(2.6); // where in the picture of torn snow a place lies, as below
export const trampled = wgslFn(/* wgsl */ `fn trampled(w: vec3<f32>, px: f32, area: vec4<f32>, lanes: texture_2d<f32>, nt: texture_3d<f32>, ns: sampler, crumb: texture_2d<f32>, cs: sampler) -> vec4<f32> {
  let none = vec4<f32>(0.0, 0.0, 1.0, 0.0); let q = w.xz - area.xy; let across = u32(ceil(area.z / ${CELL}.0)); let row = textureDimensions(lanes).x; if (px > 0.12 || q.x < 0.0 || q.y < 0.0 || q.x >= area.z || q.y >= area.w) { return none; }
  let c = floor(q / ${CELL}.0); let k = u32(c.y) * across + u32(c.x); let head = u32(textureLoad(lanes, vec2<u32>((k / 2u) % row, k / 2u / row), 0)[k & 1u]); let many = head & 255u; if (many == 0u) { return none; }
  let o = q - c * ${CELL}.0 + ${ROOM}.0; let first = (across * u32(ceil(area.w / ${CELL}.0)) + 1u) / 2u + (head >> 8u); var far = 9.0; var road = 9.0; var way = vec2<f32>(1.0, 0.0);
  for (var i = 0u; i < many; i++) { let e = vec2<u32>(textureLoad(lanes, vec2<u32>((first + i) % row, (first + i) / row), 0).xy); let kind = (e.x >> 22u) | ((e.y >> 22u) << 2u); if (kind == 2u || (kind > 3u && kind < 8u)) { continue; }
    let at = vec4<f32>(vec4<u32>(e.x, e.x >> 11u, e.y, e.y >> 11u) & vec4<u32>(2047u)) / ${FINE}; let ab = at.zw - at.xy; let L = length(ab); if (L < 0.02) { continue; } let d = o - at.xy; let a = ab / L; let D0 = length(d - a * clamp(dot(d, a), 0.0, L)); if (kind > 8u || kind == 3u) { road = min(road, D0 - 0.5 * streetWide(kind)); continue; } let D = D0 - select(0.7, 1.25, kind > 0u) + select(1.6, 0.0, kind > 0u); if (D < far) { far = D; way = a; } }
  let thrown = smoothstep(1.7, 0.3, road); if (far > 5.5 && thrown <= 0.0) { return none; } // beside a road the plough and the wheels leave crumbs
  let n1 = streetNoise(nt, ns, w / 3.1 + 77.0); let n2 = streetNoise(nt, ns, w / 0.9 + 15.0); let much = smoothstep(4.0, 0.3, far + (n1.x - 0.5) * 7.0 + (n2.x - 0.5) * 2.0); if (max(much, thrown) < 0.01) { return none; }
  let turned = vec2<f32>(w.x * 0.8 - w.z * 0.6, w.x * 0.6 + w.z * 0.8); let t = textureSampleLevel(crumb, cs, turned / 2.6, max(log2(px * 2048.0 / 2.6), 0.0)).xyz - 0.5; let lumps = vec2<f32>(t.x * 0.8 + t.y * 0.6, t.y * 0.8 - t.x * 0.6);
  let bend = t.xy * 0.05; var most = 0.0; var fs = vec2<f32>(0.0); let C = 0.36; let c0 = floor(w.xz / C);
  for (var j = 0; j < 9; j++) { let cc = c0 + vec2<f32>(f32(j % 3) - 1.0, f32(j / 3) - 1.0); let r1 = streetDice(cc + 117.0); if (r1 > much * 0.95) { continue; } let r2 = streetDice(cc + 243.0); let r3 = fract(r1 * 57.0); let r4 = fract(r2 * 91.0); let r5 = fract(r2 * 313.0);
    let turn = (r4 - 0.5) * select(1.4, 6.28, r5 > 0.6); let al = way * cos(turn) + vec2<f32>(-way.y, way.x) * sin(turn); let ac = vec2<f32>(-al.y, al.x); let d = w.xz + bend - (cc + 0.1 + 0.8 * vec2<f32>(r2, r3)) * C; let x = vec2<f32>(dot(d, al) / 0.155, dot(d, ac) / 0.070); let r = length(x); if (r > 1.5) { continue; }
    let v = clamp((r - 0.55) / 0.85, 0.0, 1.0); let dp = 0.012 + 0.026 * r5; let h = dp * (1.0 - v * v * (3.0 - 2.0 * v)); if (h > most) { most = h; fs = (al * x.x / 0.155 + ac * x.y / 0.070) / max(r, 0.1) * dp * 6.0 * v * (1.0 - v) / 0.85; } }
  let fine = 1.0 - smoothstep(0.03, 0.12, px); let see = max(much, thrown * 0.8) * fine;
  return vec4<f32>((lumps * 1.5 + n2.yw * 0.10) * see + fs * much * fine, 1.0 - most * 5.0 * much * fine - max(-t.z, 0.0) * 0.30 * see, see); }`, [streetSnow]);
// The setts of a pavement near the eye: x, y slope, z: how much of the pixel is joint, w: how light this stone is, 0..1. Rows across the way one walks, half a stone apart, a kerb of long stones on both sides.
// A path of asphalt has only the seams where it was laid: one along it, others across.
export const setts = wgslFn(/* wgsl */ `fn setts(w: vec3<f32>, px: f32, area: vec4<f32>, lanes: texture_2d<f32>) -> vec4<f32> {
  let q = w.xz - area.xy; let across = u32(ceil(area.z / ${CELL}.0)); let row = textureDimensions(lanes).x; if (q.x < 0.0 || q.y < 0.0 || q.x >= area.z || q.y >= area.w) { return vec4<f32>(0.0, 0.0, 0.0, 0.5); }
  let c = floor(q / ${CELL}.0); let k = u32(c.y) * across + u32(c.x); let head = u32(textureLoad(lanes, vec2<u32>((k / 2u) % row, k / 2u / row), 0)[k & 1u]); let many = head & 255u;
  let o = q - c * ${CELL}.0 + ${ROOM}.0; let first = (across * u32(ceil(area.w / ${CELL}.0)) + 1u) / 2u + (head >> 8u); var best = 9.0; var sort = 1u; var al = vec2<f32>(1.0, 0.0); var uv = vec2<f32>(0.0);
  for (var i = 0u; i < many; i++) { let e = vec2<u32>(textureLoad(lanes, vec2<u32>((first + i) % row, (first + i) / row), 0).xy); let kind = (e.x >> 22u) | ((e.y >> 22u) << 2u); if (kind != 1u && kind != 8u) { continue; }
    let at = vec4<f32>(vec4<u32>(e.x, e.x >> 11u, e.y, e.y >> 11u) & vec4<u32>(2047u)) / ${FINE}; let ab = at.zw - at.xy; let L = length(ab); if (L < 0.02) { continue; } let d = o - at.xy; let a = ab / L; let v = dot(d, a); let D = length(d - a * clamp(v, 0.0, L)); if (D < best) { best = D; sort = kind; al = a; uv = vec2<f32>(dot(d, vec2<f32>(-a.y, a.x)), v); } }
  if (sort == 8u) { let bent = 0.03 * sin(uv.y * 0.9) + 0.012 * sin(uv.y * 3.7); let run = (uv.y + 0.02 * sin(uv.x * 5.0)) / 5.5; let rag = 0.004 * sin(uv.y * 23.0) * sin(uv.y * 7.3 + 1.0) + 0.003 * sin(uv.x * 31.0); let near = min(abs(uv.x - 0.42 - bent + rag), abs(fract(run) - 0.5) * 5.5 + rag); let half = 0.008 + rag * 0.5; return vec4<f32>(0.0, 0.0, clamp((half + 0.5 * px - near) / max(px, 0.006), 0.0, min(1.0, 2.0 * half / max(px, 0.006))) * 0.85, 0.5); }
  let ac = vec2<f32>(-al.y, al.x); let kerb = abs(uv.x) > 1.09; let size = select(vec2<f32>(0.21, 0.105), vec2<f32>(0.16, 0.80), kerb); let line = floor(uv.y / size.y);
  let g = select(vec2<f32>(uv.x / size.x + 0.5 * fract(line * 0.5) * 2.0 + 0.09 * sin(line * 2.4), uv.y / size.y), vec2<f32>((abs(uv.x) - 1.09) / size.x, uv.y / size.y), kerb); let id = floor(g); let p = (fract(g) - 0.5) * size; let r = settDice(id + select(vec2<f32>(3.0), vec2<f32>(91.0), kerb));
  let e = size * 0.5 - abs(p); let near = min(e.x, e.y); let j = 0.0045 + 0.0025 * r.y; let joint = clamp((j + 0.5 * px - near) / max(px, 0.003), 0.0, min(1.0, 2.0 * j / max(px, 0.003)));
  let see = 1.0 - smoothstep(0.012, 0.05, px); let close = 1.0 - smoothstep(0.003, 0.010, px); let round = smoothstep(0.020, 0.004, near) * close * 0.35; let lean = (r.xy - 0.5) * 0.05 * see + select(vec2<f32>(0.0, sign(p.y)), vec2<f32>(sign(p.x), 0.0), e.x < e.y) * round;
  return vec4<f32>(-(ac * lean.x + al * lean.y), joint, mix(0.5, r.z, see)); }
fn settDice(p: vec2<f32>) -> vec3<f32> { var q = fract(vec3<f32>(p.xyx) * vec3<f32>(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }`);
