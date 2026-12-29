import { NOISE, DITHER, WIND, SOAK } from './noise.js';
import { RECT } from './job.js';
import { RUNS } from './drift.js';
import { LOW, closeSpan, midSpan, wideSpan } from '../replay/snow-history.js';
// The snow as a map seen from above that travels with him: the port of drifts, field, tracks and light of wobble-fx (MIT, see LICENSE).
// There the snow lies on a flat clearing; here on the mountain. Every cell belongs to a place in the world (its number, wrapped round), so moving on only the new edge is worked out.
export const GIVES = 3; // metres over which the picture of 112 m passes into that of 512 m in the wide map
export const PUSHES = 32; // shapes pressed in at once: a body that falls needs nineteen
export const HALF = 0.78; // half the length of the board, metres
export const REST = 0.74; // how steep shoved snow comes to rest, counted from the level
const AREA = `
struct Area { cell: f32, n: i32, m: i32, step: i32, c0: vec2<i32>, wide: vec2<i32>, clod: vec4<f32>, sun: vec4<f32>, coarse: f32, a: f32, b: f32, c: f32, told: vec4<i32> }
@group(0) @binding(0) var<uniform> A: Area;
fn wrap(c: vec2<i32>) -> vec2<i32> { return c & vec2<i32>(A.n - 1); }
fn cellOf(c: vec2<i32>) -> u32 { let w = wrap(c); return u32(w.y * A.n + w.x); }
fn inside(c: vec2<i32>) -> bool { let r = c - A.c0; return all(r >= vec2<i32>(0)) && all(r < A.wide); }
fn uvIn(p: vec2<f32>) -> vec2<f32> { return (vec2<f32>(wrap(A.c0)) + p / A.cell) / f32(A.n); } // p: metres from the corner c0`;
const TRACK = `
struct Track { h: f32, packed: f32, loose: f32 }
fn open1(v: vec2<u32>) -> Track { let k = unpack2x16unorm(v.y); return Track(bitcast<f32>(v.x), k.x, k.y); }
fn shut1(t: Track) -> vec2<u32> { return vec2<u32>(bitcast<u32>(t.h), pack2x16unorm(clamp(vec2<f32>(t.packed, t.loose), vec2<f32>(0.0), vec2<f32>(1.0)))); }`;
// The mountain between its stored points: heights and slopes every few cells, joined smoothly. Gives height and slope.
const BASE = `
fn baseAt(c: vec2<i32>) -> vec4<f32> { let n = A.n / A.step; let w = c & vec2<i32>(n - 1); return base[w.y * n + w.x]; }
struct Bed { h: f32, slope: vec2<f32>, wild: f32 }
fn bedAt(cell: vec2<i32>) -> Bed {
  let k = f32(A.step) * A.cell; let g = vec2<i32>(floor(vec2<f32>(cell) / f32(A.step))); let f = (vec2<f32>(cell - g * A.step) + 0.5) / f32(A.step);
  let a = baseAt(g); let b = baseAt(g + vec2<i32>(1, 0)); let c = baseAt(g + vec2<i32>(0, 1)); let d = baseAt(g + vec2<i32>(1, 1)); let w = f * f * (3.0 - 2.0 * f);
  // Height: a curve through the corners that leaves each of them with its slope. Lean: straight from corner to corner. It once came from the corners' planes laid over each other: on any ground that bends it swung to and fro
  // from one stored point to the next, and wherever the sun grazed there were thin parallel lines a hand apart.
  let v = 1.0 - f; let p0 = f * v * v * k; let p1 = -f * f * v * k; let hb = b.x - a.x; let hc = c.x - a.x; let hd = d.x - a.x; let bend = (hd - hb - hc) / k;
  let low = w.x * hb + p0.x * a.y + p1.x * b.y; let high = mix(hc, hd, w.x) + p0.x * c.y + p1.x * d.y; let both = (p0.x + p1.x) / k * bend;
  var o: Bed; o.h = a.x + mix(low, high, w.y) + p0.y * (mix(a.z, b.z, w.x) + both) + p1.y * (mix(c.z, d.z, w.x) + both);
  o.slope = mix(mix(a.yz, b.yz, f.x), mix(c.yz, d.yz, f.x), f.y); o.wild = mix(mix(a.w, b.w, w.x), mix(c.w, d.w, w.x), w.y); return o;
}`;
const MAIN = '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (any(vec2<i32>(id.xy) >= R.n)) { return; } let c = R.at + vec2<i32>(id.xy);';

/** What lies on untouched snow: wide calm swells, here and there a few round soft forms, and long ribs only where the wind really blows (`reached`). own: cells of the map to one of these, 1 or 2. The same sums stand in drift.js: change both. */
export const untouched = own => `${AREA}${RECT}${NOISE}${BASE}
@group(0) @binding(1) var<storage, read> base: array<vec4<f32>>;
@group(0) @binding(2) var out1: texture_storage_2d<rgba16float, write>;
fn windward(p: vec2<f32>) -> vec2<f32> { return vec2<f32>(p.x * ${WIND[0]} + p.y * ${WIND[1]}, -p.x * ${WIND[1]} + p.y * ${WIND[0]}); }
// Soft mounds of a metre or three and as high as a hand, in fields of twenty metres with flatter snow between: what wind, skis and thaw make of every run. Never below the survey, so nothing that stands on it hangs in the air.
fn mounds(p: vec2<f32>) -> f32 {
  let bend = vec2<f32>(wbWave(p * 0.31 + 5.0), wbWave(p * 0.31 + 19.0)); let n = wbLayered(p / 3.4 + 0.6 * bend, 2); let here = 0.35 + 0.65 * smoothstep(-0.25, 0.40, wbLayered(p * 0.043 + 70.0, 2));
  return (0.20 * smoothstep(-0.18, 0.46, n) + 0.030 * (0.6 + wbWave(p * 0.83 + 13.0))) * here;
}
// Deep snow is calm: areas metres across with nothing on them but wide swells. In other places the wind has laid it into soft pillows a step wide and twice as long, a hand high, with round dents between: no crease and no edge anywhere.
fn calm(p: vec2<f32>) -> f32 {
  let few = smoothstep(-0.10, 0.42, wbWave(p * 0.071 + 51.0)); var h = 0.18 + 0.34 * wbWave(p / 7.3 + 3.0) + 0.11 * wbWave(p / 2.9 + 27.0);
  if (few > 0.0) { let q = windward(p); h += few * 0.13 * smoothstep(-0.62, 0.70, wbWave(q / vec2<f32>(3.4, 1.8) + 83.0) + 0.22 * wbWave(q / vec2<f32>(1.5, 1.1) + 40.0)); } return h;
}
// Ribs along the wind: waves of one width from many small pieces, each a little out of step with the next. Where two pieces do not agree a rib forks or dies out; elsewhere it runs on for many metres, nearly straight: with twice the step between pieces it wandered by 40 cm, and seen lengthwise that was a zigzag. Gives 0 to 1.
fn ribs(q: vec2<f32>, apart: f32) -> f32 {
  let g = q / (apart * vec2<f32>(11.0, 2.2)); let c0 = vec2<i32>(floor(g)); let f = fract(g); let turn = 6.2831853 * fract(q.y / apart); var sum = vec2<f32>(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2<i32>(x, y); var s = wbSeed(c0 + o); let mx = wbRandom(&s); let my = wbRandom(&s); let d = vec2<f32>(o) + vec2<f32>(mx, my) - f; let k = max(0.0, 1.0 - dot(d, d) / 1.7); let out = 1.7 * (wbRandom(&s) - 0.5); sum += k * k * vec2<f32>(cos(out), sin(out));
  } }
  let strong = length(sum); if (strong < 1e-4) { return 0.0; } let angle = turn + atan2(sum.y, sum.x); let up = 0.5 + 0.5 * cos(angle + 0.45 * sin(angle)); return min(1.0, strong / 0.9) * up * (0.45 + 0.55 * up);
}
// wild: 1 where only the wind has been, 0 a groomed run, below 0 a street, down to -1 on bare asphalt: there lies no drift. What it is above 1 says how hard the wind blows there.
fn drift(p: vec2<f32>, fine: f32, wild0: f32) -> f32 { let wild = min(wild0, 1.0); let much = max(wild, 0.0); let blows = max(wild0 - 1.0, 0.0);
  var h = 0.0; if (much < 1.0) { h += ${RUNS} * (1.0 - much) * mounds(p); } if (much > 0.0) { h += much * calm(p); }
  if (blows > 0.0) { let q0 = windward(p); let where1 = blows * smoothstep(0.08, 0.66, wbWave(q0 * vec2<f32>(0.030, 0.105) + 9.0)); if (where1 > 0.0) { let q = q0 + vec2<f32>(0.0, 1.3 * wbWave(p * 0.030 + 33.0)); h += where1 * (0.135 * ribs(q, 1.45) + 0.010 * ribs(q + 40.0, 0.47)); } }
  h *= clamp(1.0 + wild, 0.0, 1.0);
  if (fine > 0.0) { h += 0.008 * wbLayered(p * 1.3 + 7.0, 2); } if (fine > 0.75) { h += 0.0020 * wbLayered(p * 13.0, 3); } // the wide map holds all but the smallest of it: what only the near one knew came up out of nothing six metres before him
  return h;
}
${MAIN}
  let gap = A.cell * ${own}.0; let p = (vec2<f32>(c) + 0.5) * gap; let wild = clamp(bedAt(c * ${own}).wild, -1.0, 2.0); let fine = A.sun.w; let h = drift(p, fine, wild);
  var o = vec4<f32>(h, (drift(p + vec2<f32>(gap, 0.0), fine, wild) - h) / gap, (drift(p + vec2<f32>(0.0, gap), fine, wild) - h) / gap, 0.0);
  o.w = max(wild, 0.0); textureStore(out1, c & vec2<i32>(A.n / ${own} - 1), o); }`;

export const clear = `${AREA}${RECT}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
${MAIN} tracks[cellOf(c)] = vec2<u32>(0u); }`;

/** Earlier riders (src/replay/snow-history.js): how high their tracks and heaps stand at a cell, and how much broken snow lies there. The near map has a picture of its own for it, cell on cell; the middle one asks their picture of 32 m, the wide one that of 112 m as far as it reaches (`told`, cells of the world) and beyond it that of 512 m.
 * There their slopes stay out of `detail`: the picture of the ground reads them itself, far finer. They are in `height`, so in shade and light. */
export const oldNear = at => `@group(0) @binding(${at}) var old: texture_2d<f32>;
fn oldAt(c: vec2<i32>) -> vec2<f32> { if (!inside(c)) { return vec2<f32>(0.0); } return textureLoad(old, wrap(c), 0).xy; }`;
const told = `fn told(o: vec2<f32>) -> vec2<f32> { return vec2<f32>(o.x * 0.4 - ${LOW}, clamp(2.2 * (o.y - 0.5), 0.0, 1.0)); }`;
/** Light needs their tracks and pieces as sharp as their own picture has them, not as the cells of the map do: averaged over 3 cm the crests that throw the shade are gone. What is missing at p, seen as wide as `reach`; read at level `kept` it is in the map already. */
const sharper = (at, span, cell, kept) => `@group(0) @binding(${at}) var old: texture_2d<f32>;
fn theirsAt(p: vec2<f32>) -> vec2<f32> { let k = i32(round(${span}.0 / A.cell)); return (vec2<f32>(((A.c0 % k) + k) % k) + p / A.cell) / f32(k); }
fn sharper(p: vec2<f32>, reach: f32) -> f32 { if (reach > 1.5 * A.cell) { return 0.0; } let uv = theirsAt(p); let l = log2(max(reach, 1e-4) * f32(textureDimensions(old).x) / ${span}.0); let was = ${kept}; if (l >= was) { return 0.0; } return 0.4 * (textureSampleLevel(old, smooth1, uv, max(0.0, l)).z - textureSampleLevel(old, smooth1, uv, was).z); }
const FROM = ${cell};
fn tallAt1(p: vec2<f32>, reach: f32) -> f32 { return 0.4 * textureSampleLevel(old, smooth1, theirsAt(p), max(0.0, log2(max(reach, 1e-4) * f32(textureDimensions(old).x) / ${span}.0))).z; }`;
export const oldMid = at => `@group(0) @binding(${at}) var old: texture_2d<f32>;
${told}
fn oldAt(c: vec2<i32>) -> vec2<f32> { let w = A.cell / ${closeSpan}.0; return told(textureSampleLevel(old, smooth1, fract((vec2<f32>(c & vec2<i32>(65535)) + 0.5) * w), max(0.0, log2(w * f32(textureDimensions(old).x)) - 0.5)).zw); }`;
oldMid.sharper = at => sharper(at, closeSpan, 0.4, `max(0.0, log2(A.cell / ${closeSpan}.0 * f32(textureDimensions(old).x)) - 0.5)`);
export const oldWide = at => `@group(0) @binding(${at}) var old: texture_2d<f32>; @group(0) @binding(${at + 1}) var older: texture_2d<f32>;
${told}
fn oldAt(c: vec2<i32>) -> vec2<f32> {
  let n = i32(round(${wideSpan}.0 / A.cell)); let apart = vec2<f32>(min(c - A.told.xy, A.told.zw - c)) * A.cell; let near = clamp(min(apart.x, apart.y) / ${GIVES}.0, 0.0, 1.0); var o = vec2<f32>(0.0);
  if (near < 1.0) { o = textureSampleLevel(older, smooth1, (vec2<f32>(c & vec2<i32>(n - 1)) + 0.5) / f32(n), 0.0).zw; }
  if (near > 0.0) { let k = i32(round(${midSpan}.0 / A.cell)); o = mix(o, textureSampleLevel(old, smooth1, (vec2<f32>(((c % k) + k) % k) + 0.5) / f32(k), max(0.0, log2(f32(textureDimensions(old).x) / f32(k)) - 0.3)).zw, near); }
  return told(o); }`;
oldWide.sharper = at => sharper(at, midSpan, 0.6, `max(0.0, log2(A.cell / ${midSpan}.0 * f32(textureDimensions(old).x)) - 0.3)`);
oldNear.sharper = () => 'fn sharper(p: vec2<f32>, reach: f32) -> f32 { return 0.0; }\nconst FROM = 1.0;\nfn tallAt1(p: vec2<f32>, reach: f32) -> f32 { return 0.0; }';

/** What presses: his board from one place to the next, a boot, a ball. Everything counted from the corner c0. */
export const pressing = old => `${AREA}${RECT}${NOISE}${BASE}${TRACK}
struct Push { a: vec4<f32>, aT: vec4<f32>, aS: vec4<f32>, b: vec4<f32>, bT: vec4<f32>, bS: vec4<f32>, go: vec4<f32>, much: vec4<f32> } // a.w: 1 board, 2 ball, 3 right boot, 4 left boot, 5 a bar with round ends, both of which go from a and aT to b and bT, 6 the bank a board lying across shoves before it (much: how high now, to which side, how high before)
struct Pushes { all: array<Push, ${PUSHES}>, count: vec4<i32> }
@group(0) @binding(1) var<storage, read> base: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(3) var<uniform> P: Pushes;
@group(0) @binding(4) var small: texture_2d<f32>;
@group(0) @binding(5) var smooth1: sampler;
${old(6)}
fn clip(a: f32, b: f32, m: f32, s: vec2<f32>) -> vec2<f32> {
  let d = b - a; if (abs(d) < 1e-6) { return select(vec2<f32>(1.0, 0.0), s, abs(a) <= m); }
  let x = (-m - a) / d; let y = (m - a) / d; return vec2<f32>(max(s.x, min(x, y)), min(s.y, max(x, y)));
}
fn onBoard(p: vec2<f32>, at: vec3<f32>, T: vec3<f32>, S: vec3<f32>) -> vec3<f32> { // along it, across it, and how high its base lies there
  let det = T.x * S.z - T.z * S.x; let k = 1.0 / select(det, 0.15, abs(det) < 0.15); let d = p - at.xz; let u = (d.x * S.z - d.y * S.x) * k; let v = (T.x * d.y - T.z * d.x) * k; return vec3<f32>(u, v, at.y + u * T.y + v * S.y);
}
fn halfWide(u: f32) -> f32 { let e = min(abs(u) / ${HALF}, 1.0); return (0.124 + 0.024 * e * e) * sqrt(max(0.0, 1.0 - pow(e, 7.0))); }
fn tips(u: f32) -> f32 { let e = max(0.0, abs(u) / ${HALF} - 0.74) / 0.26; return 0.075 * e * e; }
// The bank before a board that slides to one side: how high it stands at q (seen from the board), and how much of it leans back on the board there and may not stand higher. Once the board is past, neither counts any more.
fn shoved(q: vec3<f32>, high: f32, side: f32, falls: vec2<f32>) -> vec2<f32> {
  let e = q.y * side - halfWide(min(abs(q.x), ${HALF} * 0.8)); let gone = 4.0 * max(0.0, -0.04 - e); if (gone > 0.8) { return vec2<f32>(0.0, 1e3); }
  let far = length(vec2<f32>(max(0.0, abs(q.x) - ${HALF} + 0.22 + 0.4 * high), max(0.0, e - 0.35 * high)) * falls); // from the ridge
  let h = high - sqrt(far * far + 0.0025) + 0.05; let foot = 0.03 + 0.16 * high; let bank = select(max(h, 0.0), (h + foot) * (h + foot) / (4.0 * foot), abs(h) < foot);
  return vec2<f32>(max(0.0, bank - gone), 0.6 * high + 1.1 * max(e, -0.04) + 1.6 * max(0.0, abs(q.x) - ${HALF}) + gone);
}
fn sole(q: vec2<f32>) -> f32 {
  let toe = length(vec2<f32>(q.x - 0.006 * (1.0 - q.y * 6.0), max(0.0, abs(q.y - 0.062) - 0.045))) - 0.048; let heel = length(vec2<f32>(q.x, max(0.0, abs(q.y + 0.098) - 0.018))) - 0.036;
  return min(min(toe, heel), max(abs(q.x) - 0.027, abs(q.y + 0.03) - 0.06));
}
${MAIN}
  if (!inside(c)) { return; }
  let p = (vec2<f32>(c - A.c0) + 0.5) * A.cell; let w = (vec2<f32>(c) + 0.5) * A.cell; let bed = bedAt(c); let own = textureSampleLevel(small, smooth1, uvIn(p), 0.0);
  let ground = bed.h + own.x + oldAt(c).x; let k = cellOf(c); var t = open1(tracks[k]); var height = ground + t.h; let fine = A.coarse == 0.0;
  let rough = 0.30 + 1.15 * smoothstep(-0.5, 0.6, wbLayered(w * 3.6, 3)) + 0.30 * wbLayered(w * 11.0, 3);
  for (var i = 0; i < min(P.count.x, ${PUSHES}); i++) {
    let s = P.all[i];
    if (s.a.w < 1.5) { // the board, all the way it went since the last picture: no steps and no teeth however fast he is
      let a = onBoard(p, s.a.xyz, s.aT.xyz, s.aS.xyz); let b = onBoard(p, s.b.xyz, s.bT.xyz, s.bS.xyz); var r = clip(a.x, b.x, ${HALF} - 0.004, vec2<f32>(0.0, 1.0));
      if (r.x > r.y) { continue; }
      // Looked at every few centimetres of his way, then exactly at the moments when the board comes over this spot and leaves it: asked only now and then, the outline of the tail left teeth in the wall.
      let ragged = select(0.0, 0.012 + 0.022 * wbLayered(w * 2.3, 4), fine); let looks = clamp(i32(max(abs(b.x - a.x), abs(b.y - a.y)) * (r.y - r.x) / 0.03) + 3, 4, 28); let part = (r.y - r.x) / f32(looks); var near = r.x; var comes = 2.0; var goes = -1.0; var d = 1e3; var under = 1e6; // higher than any mountain: heights count from ZERO
      var beside = vec3<f32>(0.0);
      for (var j = 0; j < looks; j++) {
        let t1 = r.x + (f32(j) + 0.5) * part; let q = mix(a, b, t1); let e = abs(q.y) - halfWide(q.x) - ragged; let y = q.z + tips(q.x);
        if (e < d) { d = e; near = t1; } if (e < 0.0) { under = min(under, y); comes = min(comes, t1); goes = max(goes, t1); beside = vec3<f32>(0.0); } // what lay heaped before it the board has taken along
        let side = sign(q.y); let lean = mix(s.aS.y, s.bS.y, t1); let deep = clamp(ground - y + e * 0.2 * side * lean, 0.0, 0.5); let outward = e / (0.012 + 0.54 * (0.05 + 0.35 * deep));
        if (outward > 0.0 && outward < 6.0 && deep > 0.002) { let pile = outward * exp(1.0 - outward) * deep * (1.0 - smoothstep(0.26, 0.48, e)); beside += vec3<f32>(pile * clamp(1.0 + 2.5 * side * lean, 0.15, 2.6), pile * side, 0.0); }
      }
      var step1 = 0.5 * part;
      for (var j = 0; j < 4; j++) { for (var k1 = -1; k1 <= 1; k1 += 2) { let t1 = clamp(near + f32(k1) * step1, r.x, r.y); let q = mix(a, b, t1); let e = abs(q.y) - halfWide(q.x) - ragged; if (e < d) { d = e; near = t1; } if (e < 0.0) { under = min(under, q.z + tips(q.x)); comes = min(comes, t1); goes = max(goes, t1); } } step1 *= 0.5; }
      if (goes >= 0.0) { var lo = max(r.x, comes - part); var hi = min(r.y, goes + part);
        for (var j = 0; j < 7; j++) { let t1 = 0.5 * (lo + comes); let q = mix(a, b, t1); if (abs(q.y) - halfWide(q.x) - ragged < 0.0) { comes = t1; under = min(under, q.z + tips(q.x)); } else { lo = t1; } let t2 = 0.5 * (hi + goes); let q2 = mix(a, b, t2); if (abs(q2.y) - halfWide(q2.x) - ragged < 0.0) { goes = t2; under = min(under, q2.z + tips(q2.x)); } else { hi = t2; } }
      }
      if (d < A.cell) {
        if (under > 1e5) { let q = mix(a, b, near); under = q.z + tips(q.x); }
        if (d < 0.0 && r.x <= 0.0) { let q = a - (b - a) * (A.cell / max(length(b.xy - a.xy), A.cell)); d = min(d, abs(q.y) - halfWide(q.x) - ragged); } // it lay under the board already in the last picture: where the board leaves it right now it is no cell at the edge. Taken for one it kept a little of its height, a faint line across the floor for every picture
        let cover = clamp(0.5 - d / A.cell, 0.0, 1.0); let floor1 = mix(select(max(ground, height), ground, fine), under, cover); // a cell at the edge keeps how much of it was cut: whole cells made a staircase, and a sun along the trail drew every step out into a tooth. Counted from the untouched snow it stays the same however often he presses there
        if (cover > 0.0 && height > floor1) { t.packed = max(t.packed, 0.5 * smoothstep(0.0, 0.06, height - floor1) * cover); t.loose *= mix(1.0, 0.6, cover); height = floor1; }
      }
      // Part of what it pushes away is squeezed together. The rest piles up beside it: most on the side its base faces, and where it slides to.
      if (beside.x > 0.0) {
        let S = normalize(mix(s.aS.xyz, s.bS.xyz, near)); let along = length(s.go.xz); let across = max(0.0, beside.y * dot(s.go.xz, S.xz));
        let more = min((along / ${(2 * HALF).toFixed(2)} * 0.30 * beside.x + across * 1.1) * s.much.x * max(0.0, rough), 0.6) * part * (1.0 - smoothstep(0.04, 0.24, height - ground));
        height += more; t.loose = min(1.0, t.loose + more * 40.0);
      }
      continue;
    }
    if (s.a.w > 5.5) { // What he shoves before him while he brakes: highest right before the board, running out ahead and past both tips as steep as loose snow lies. It only ever adds to what is there: as the board goes on, the same snow stands higher, and past the tips it stays as a wall on both sides
      let a = onBoard(p, s.a.xyz, s.aT.xyz, s.aS.xyz); let b = onBoard(p, s.b.xyz, s.bT.xyz, s.bS.xyz); let side = s.much.y; let most = max(s.much.x, s.much.z); let F = normalize(s.bS.xz) * side; let T = normalize(s.bT.xz) * sign(b.x);
      let falls = clamp(vec2<f32>(${REST} + dot(bed.slope, T), ${REST} + dot(bed.slope, F)), vec2<f32>(0.30), vec2<f32>(0.95)); // down the hill it runs out far, against the hill it stands steep: loose snow knows only the level
      let room = most * vec2<f32>(1.25) / falls + 0.15;
      if (min(abs(a.x), abs(b.x)) > ${HALF} + room.x || max(a.y * side, b.y * side) < -0.3 || min(a.y * side, b.y * side) > 0.15 + room.y + 0.4 * most) { continue; }
      let torn = clamp(0.88 + 0.30 * wbLayered(w * 1.9 + 5.0, 3), 0.5, 1.25); let lumps = select(0.3, 1.0 * abs(wbLayered(w * 2.6, 2)) + 0.38 * abs(wbLayered(w * 7.0 + 3.0, 2)), fine); // round pieces with creases between them
      let looks = clamp(i32(max(abs(b.x - a.x), abs(b.y - a.y)) / 0.07) + 1, 1, 16); var bank = 0.0; var lid = 1e3; var most1 = 1.0; var least1 = 1.0;
      for (var j = 0; j <= looks; j++) { let t1 = f32(j) / f32(looks); let h = shoved(mix(a, b, t1), mix(s.much.z, s.much.x, t1) * torn, side, falls); if (h.x > bank) { bank = h.x; most1 = t1; } if (h.y < lid) { lid = h.y; least1 = t1; } }
      var step1 = 0.5 / f32(looks); // then the very moment it stood highest here: every few centimetres only, there were ribs along the wall
      for (var j = 0; j < 4; j++) { for (var k1 = -1; k1 <= 1; k1 += 2) {
        let t1 = clamp(most1 + f32(k1) * step1, 0.0, 1.0); let h = shoved(mix(a, b, t1), mix(s.much.z, s.much.x, t1) * torn, side, falls); if (h.x > bank) { bank = h.x; most1 = t1; }
        if (lid < 1e2) { let t2 = clamp(least1 + f32(k1) * step1, 0.0, 1.0); let h2 = shoved(mix(a, b, t2), mix(s.much.z, s.much.x, t2) * torn, side, falls); if (h2.y < lid) { lid = h2.y; least1 = t2; } }
      } step1 *= 0.5; }
      if (bank > 0.0) {
        let more = lumps * min(0.09, 0.45 * bank); let before = height; height = max(height, ground + bank + more);
        if (height > before + 0.001) { t.loose = max(t.loose, 0.62 * smoothstep(0.0, 0.05, bank)); t.packed *= 0.4; }
      }
      if (fine && lid < 1e2 && height > ground) { height = min(height, ground + max(0.0, lid + lumps * min(0.09, 0.45 * max(lid, 0.0)))); }
      continue;
    }
    if (s.a.w > 4.5) { // an arm, a leg, his back: all it swept since the last picture, in pieces of a few centimetres. In one piece, what it shoves aside lay in heaps as far apart as he comes in a picture, and a leg that trails behind left a step at each: the furrow had ribs like a tyre
      let radius = s.much.y; let room = radius * 3.4 + 0.06; if (any(p < min(min(s.a.xz, s.b.xz), min(s.aT.xz, s.bT.xz)) - room) || any(p > max(max(s.a.xz, s.b.xz), max(s.aT.xz, s.bT.xz)) + room)) { continue; }
      let looks = clamp(i32(max(length(s.b.xz - s.a.xz), length(s.bT.xz - s.aT.xz)) / 0.04) + 1, 1, 40); let ragged = 0.35 * radius * wbLayered(w * 3.1, 3);
      var under = 1e6; var free = 1e3; var heap = 0.0; var g = s.a.xyz; var gT = s.aT.xyz;
      for (var j = 1; j <= looks; j++) {
        let f = g; let fT = gT; let part = f32(j) / f32(looks); g = mix(s.a.xyz, s.b.xyz, part); gT = mix(s.aT.xyz, s.bT.xyz, part);
        let go = 0.5 * (g + gT - f - fT); let bar = 0.5 * (fT + gT - f - g); let e = p - 0.5 * (f.xz + fT.xz) + 0.5 * bar.xz; let turn1 = bar.x * go.z - bar.z * go.x;
        var u = 0.5; var t1 = 1.0; var middle = g; if (abs(turn1) > 1e-6) { u = clamp((e.x * go.z - e.y * go.x) / turn1, 0.0, 1.0); t1 = clamp((bar.x * e.y - bar.z * e.x) / turn1, 0.0, 1.0); } // exact where it swept over this spot; else the nearest point, along the way and along the bar in turns
        for (var k1 = 0; k1 < 3; k1++) {
          let from1 = mix(f, g, t1); let on = mix(fT, gT, t1) - from1; let l1 = dot(on.xz, on.xz); if (l1 > 1e-8) { u = clamp(dot(p - from1.xz, on.xz) / l1, 0.0, 1.0); }
          let start = mix(f, fT, u); let to = mix(g, gT, u) - start; let l2 = dot(to.xz, to.xz); if (l2 > 1e-8) { t1 = clamp(dot(p - start.xz, to.xz) / l2, 0.0, 1.0); } middle = start + to * t1;
        }
        let off = p - middle.xz; let bare1 = length(off); let d = bare1 + ragged * smoothstep(0.45, 0.95, bare1 / radius);
        let deep = max(0.0, ground - dot(bed.slope, off) - (middle.y - radius)); let mouth = sqrt(max(1e-6, radius * radius - pow(max(0.0, radius - deep), 2.0)));
        if (d < radius) { under = min(under, middle.y - sqrt(radius * radius - d * d)); }
        let far = length(go.xz); let outward = (d - mouth * 0.96) / (0.012 + mouth * 0.54); free = min(free, outward);
        if (outward > 0.0 && outward < 6.0 && deep > 0.002 && far > 1e-4) { heap += outward * exp(1.0 - outward) * smoothstep(-0.25, 0.6, dot(off, go.xz) / (bare1 * far + 1e-6)) * deep * far / (2.0 * mouth); } // it shoves up what lies before and beside it, never what it has just left behind
      }
      if (height > under) { t.packed = max(t.packed, 0.35 * smoothstep(0.0, 0.06, height - under)); t.loose *= 0.82; height = under; }
      if (free > 0.0 && heap > 0.0) { let more = min(heap * 0.17 * s.much.x, 0.05) * max(0.0, rough) * (1.0 - smoothstep(0.02, 0.16, height - ground)); height += more; t.loose = min(1.0, t.loose + more * 40.0); }
      continue;
    }
    if (s.a.w > 2.5) { // a boot: flat, with a tread, pressed straight down
      let cs = cos(s.b.w); let sn = sin(s.b.w); let e = p - s.a.xz; var q = vec2<f32>(cs * e.x - sn * e.y, sn * e.x + cs * e.y); if (s.a.w > 3.5) { q.x = -q.x; }
      let edge = sole(q) + 0.006 * wbWave(w * 13.0) + 0.0012 * wbWave(w * 41.0); let ahead = smoothstep(0.0, 0.16, q.y); let tread = 0.006 * smoothstep(0.0, 0.5, sin(q.y * 260.0 + 2.2 * abs(q.x) * 60.0)) * smoothstep(0.0, -0.010, edge); let floor1 = s.a.y + tread + 0.05 * q.y + 0.8 * dot(bed.slope, e); // on a hill the foot bends with it
      if (edge < 0.0 && height > floor1) { t.packed = max(t.packed, smoothstep(0.0, 0.05, height - floor1)); height = mix(height, floor1, smoothstep(0.0, -0.016, edge)); }
      else if (edge < 0.13 && edge > 0.0) {
        let outward = edge / (0.026 + 0.022 * ahead); var ragged = 0.25 + 0.55 * min(1.7, rough * rough) + 0.7 * max(0.0, wbLayered(w * 34.0, 2)); ragged *= smoothstep(0.13, 0.035, edge + 0.03 * wbLayered(w * 9.0, 2));
        height += (0.007 + 0.009 * ahead) * outward * exp(1.0 - outward) * ragged; t.loose = min(1.0, t.loose + 0.60 * exp(-outward * 0.7) * ragged);
      }
      continue;
    }
    let radius = s.much.y; let way = s.b.xz - s.a.xz; let along = clamp(dot(p - s.a.xz, way) / max(dot(way, way), 1e-9), 0.0, 1.0); let middle = mix(s.a.xyz, s.b.xyz, along); var d = distance(p, middle.xz); if (d > radius * select(1.1, 4.4, s.much.x > 0.0) + 0.08) { continue; } d += 0.06 * min(1.0, radius / 0.3) * wbLayered(w * 3.1, 3) * smoothstep(0.45, 0.95, d / radius);
    let deep = max(0.0, ground - dot(bed.slope, p - middle.xz) - (middle.y - radius)); let mouth = sqrt(max(1e-6, radius * radius - pow(max(0.0, radius - deep), 2.0)));
    if (d < radius) { let under = middle.y - sqrt(radius * radius - d * d); if (height > under) { t.packed = max(t.packed, 0.35 * smoothstep(0.0, 0.06, height - under)); t.loose *= 0.82; height = under; } }
    let outward = (d - mouth * 0.96) / (0.012 + mouth * 0.54);
    if (outward > 0.0 && outward < 6.0 && deep > 0.002) { let pile = outward * exp(1.0 - outward) * max(0.0, rough); let share = (deep * length(way) / (2.0 * mouth) * 0.17 + max(0.0, s.a.y - s.b.y + dot(bed.slope, way)) * 0.26) * s.much.x; height += pile * share; t.loose = min(1.0, t.loose + pile * share * 40.0); }
  }
  t.h = clamp(height - ground, -1.5, 1.0); tracks[k] = shut1(t); }`;

export const LEAST_HOLD = 0.72; // the slope loose snow comes to rest on; everything else holds steeper
/** Where snow is too steep to stand some slides to the next cell. How steep it can stand changes from place to place, so an edge breaks in pieces. The mountain's own slope counts only a little: untouched it never moves. */
export const slumping = `${AREA}${RECT}${NOISE}${TRACK}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
@group(0) @binding(3) var small: texture_2d<f32>;
@group(0) @binding(4) var smooth1: sampler;
fn look(c: vec2<i32>) -> Track { if (!inside(c)) { return Track(0.0, 0.0, 0.0); } return open1(tracks[cellOf(c)]); }
${MAIN}
  let here = look(c); let w = (vec2<f32>(c) + 0.5) * A.cell; var gained = 0.0; let slope = textureSampleLevel(small, smooth1, uvIn((vec2<f32>(c - A.c0) + 0.5) * A.cell), 0.0).yz;
  // Nothing here ever holds less than ${LEAST_HOLD}: where no neighbour is that steep nothing can move, and the noise is not asked. The same to the bit.
  var steep = false;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if (x == 0 && y == 0) { continue; } let o = vec2<f32>(f32(x), f32(y)); if (abs(look(c + vec2<i32>(x, y)).h - here.h + dot(slope, o) * A.cell) > ${LEAST_HOLD - 0.0001} * A.cell * length(o)) { steep = true; } } }
  if (!steep) { let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(here); return; }
  let holds = mix(0.8, 1.35, smoothstep(-0.4, 0.4, wbLayered(w * 3.5 + 9.0, 4)));
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if (x == 0 && y == 0) { continue; }
    let o = vec2<i32>(x, y); let there = look(c + o); let gap = A.cell * length(vec2<f32>(o)); let drop = there.h - here.h + dot(slope, vec2<f32>(o)) * A.cell; let firm = max(here.packed, there.packed); let loose = smoothstep(0.15, 0.7, max(here.loose, there.loose)) * (1.0 - firm);
    gained += sign(drop) * max(0.0, abs(drop) - mix(holds + 2.2 * firm * firm, ${LEAST_HOLD}, loose) * gap) * 0.12;
  } }
  var t = here; t.h += gained; t.loose = min(1.0, t.loose + abs(gained) * 90.0); let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(t); }`;
export const settled = `${AREA}${RECT}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
${MAIN} if (inside(c)) { let s = c & vec2<i32>(511); tracks[cellOf(c)] = spare[s.y * 512 + s.x]; } }`;

/** Fresh snow and wind-blown snow settle in the hollows and wear down the rims. R.v.x: how much has come down since this piece was last looked at. Written beside the map first (`settled` brings it back): each cell asks others up to 18 cm upwind.
 * On the wide map three cells are 37 cm: there the nearest ones count, and by as much less as they lie further off. */
export const burying = `${AREA}${RECT}${NOISE}${TRACK}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
fn look(c: vec2<i32>) -> Track { if (!inside(c)) { return Track(0.0, 0.0, 0.0); } return open1(tracks[cellOf(c)]); }
${MAIN}
  if (!inside(c)) { return; } var t = look(c); let amount = clamp(R.v.x, 0.0, 1.0); let fine = A.coarse == 0.0; var around = 0.0; let step1 = round(0.125 / A.cell); let far = select(step1, 3.0, fine);
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785398; around += look(c + vec2<i32>(round(vec2<f32>(cos(a), sin(a)) * far))).h / 8.0; }
  // Snow drops out of the wind right behind anything that blocks it.
  var shelter = 0.0; let gap = select(step1, 0.035 / A.cell, fine); for (var i = 1; i <= select(2, 5, fine); i++) { shelter = max(shelter, look(c - vec2<i32>(round(vec2<f32>(${WIND[0]}, ${WIND[1]}) * f32(i) * gap))).h - t.h); }
  let fill = amount * (0.35 + 5.0 * smoothstep(0.0, 0.09, shelter)) * (1.0 + 0.6 * wbWave((vec2<f32>(c) + 0.5) * A.cell * 5.0));
  t.h = mix(t.h, around, min(0.6, amount * select(0.09, 2.4, fine))); if (t.h < 0.0) { t.h += min(-t.h, fill * 0.085); } else { t.h -= min(t.h, amount * t.h * 0.55); }
  t.packed = max(0.0, t.packed - amount * 1.4); t.loose = max(0.0, t.loose - amount * 1.5); let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(t); }`;

/** Mountain, wind, tracks and crumbs together: how it leans, how far it stands off the mountain, how loose it is; and its height for the light. */
export const composing = old => `${AREA}${RECT}${NOISE}${BASE}${TRACK}
@group(0) @binding(1) var<storage, read> base: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> tracks: array<vec2<u32>>;
@group(0) @binding(3) var small: texture_2d<f32>;
@group(0) @binding(4) var smooth1: sampler;
@group(0) @binding(5) var clods: texture_2d<f32>;
@group(0) @binding(6) var detail: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var height: texture_storage_2d<r32float, write>;
${old(8)}
var<private> rough: f32; var<private> lies: f32; var<private> heaped: f32; var<private> theirs: f32;
fn added(c: vec2<i32>, p: vec2<f32>) -> f32 {
  var t = Track(0.0, 0.0, 0.0); if (inside(c)) { t = open1(tracks[cellOf(c)]); } // beyond the edge nothing has happened yet; what is stored there belongs to the other side
  let l1 = max(0.0, log2(A.cell / 0.001074)); let l2 = max(0.0, log2(A.cell / 0.00042));
  let o = oldAt(c); theirs = o.x; lies = max(t.loose, o.y * (1.0 - smoothstep(0.0, 0.3, t.packed))) - select(0.0, t.packed, A.coarse > 0.0); // on the wider maps less than 0: his own track, for the picture (look.js)
  return t.h + o.x + max(max(t.loose, heaped * lies), rough * (1.0 - t.packed)) * ((textureSampleLevel(clods, smooth1, p / 1.1 + A.clod.xy, l1).r - 0.14) * 0.032 + (textureSampleLevel(clods, smooth1, p / 0.43 + A.clod.zw, l2).r - 0.14) * 0.013);
}
${MAIN}
  let p = (vec2<f32>(c - A.c0) + 0.5) * A.cell; let bed = bedAt(c); let own = textureSampleLevel(small, smooth1, uvIn(p), 0.0); let g = A.cell;
  heaped = mix(0.08, 0.6, clamp(bed.wild * 2.0, 0.0, 1.0)); // on a run the crumbs come point by point (wbCrumbs in look.js)
  rough = mix(0.3, 1.0, clamp(bed.wild * 2.0, 0.0, 1.0)) * 0.30 * smoothstep(0.12, 0.55, wbLayered((vec2<f32>(c) + 0.5) * g * 0.75 + 5.0, 2));
  // On the wider maps what earlier riders left stays out of the slopes and, on a run, out of the height as well: the eye's ray goes down into their own pictures there (wbMeets in look.js).
  let mine = select(0.0, 1.0, A.coarse > 0.0); let l = added(c - vec2<i32>(1, 0), p - vec2<f32>(g, 0.0)) - mine * theirs; let r = added(c + vec2<i32>(1, 0), p + vec2<f32>(g, 0.0)) - mine * theirs; let d = added(c - vec2<i32>(0, 1), p - vec2<f32>(0.0, g)) - mine * theirs; let u = added(c + vec2<i32>(0, 1), p + vec2<f32>(0.0, g)) - mine * theirs; let here = added(c, p);
  textureStore(detail, wrap(c), vec4<f32>(bed.slope + own.yz + vec2<f32>(r - l, u - d) / (2.0 * g), own.x + here - mine * theirs * (1.0 - smoothstep(0.3, 0.8, bed.wild)), lies)); textureStore(height, wrap(c), vec4<f32>(bed.h + own.x + here, 0.0, 0.0, 0.0)); }`;
const four = (from, at) => `0.25 * (textureLoad(${from}, ${at}, 0) + textureLoad(${from}, ${at} + vec2<i32>(1, 0), 0) + textureLoad(${from}, ${at} + vec2<i32>(0, 1), 0) + textureLoad(${from}, ${at} + vec2<i32>(1, 1), 0))`;
export const shrinkShape = `${RECT}
@group(0) @binding(0) var d0: texture_2d<f32>; @group(0) @binding(1) var h0: texture_2d<f32>; @group(0) @binding(2) var d1: texture_storage_2d<rgba16float, write>; @group(0) @binding(3) var h1: texture_storage_2d<r32float, write>;
${MAIN} let w = c & (vec2<i32>(textureDimensions(d1)) - 1); let f = w * 2; textureStore(d1, w, ${four('d0', 'f')}); textureStore(h1, w, ${four('h0', 'f')}); }`;
export const shrinkGlow = `${RECT}
@group(0) @binding(0) var d0: texture_2d<f32>; @group(0) @binding(1) var d1: texture_storage_2d<rgba16float, write>;
${MAIN} let w = c & (vec2<i32>(textureDimensions(d1)) - 1); let f = w * 2; textureStore(d1, w, ${four('d0', 'f')}); }`;

const LIGHTCELL = 'let per = A.n / A.m; let p = (vec2<f32>(c * per - A.c0) + 0.5 * f32(per)) * A.cell; let to = c & vec2<i32>(A.m - 1);';
/** From each spot walk towards the sun and see what is in the way: how open it is, how much snow the light would have to cross, how high the shade reaches, and how much sky is seen. */
// out1.r is not the light itself but how far a spot lies under the edge of the shade, in halves of its soft rim (`OPEN` makes light of it, in the picture): the light itself, kept in cells, had steps on every steep wall.
export const OPEN = 'fn wbOpen(r: f32) -> f32 { return 1.0 - smoothstep(-1.0, 1.0, r); }';
export const lighting = old => `${AREA}${RECT}${DITHER}
@group(0) @binding(1) var heights: texture_2d<f32>;
@group(0) @binding(2) var smooth1: sampler;
@group(0) @binding(3) var out1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var around: texture_2d<f32>; // the heights of the wide map: where the fine one ends, the way to the sun goes on in it
${old.sharper(5)}
fn heightAt(p: vec2<f32>, reach: f32) -> f32 { return textureSampleLevel(heights, smooth1, uvIn(p), max(0.0, log2(reach / A.cell))).r; }
// A coarse copy read plainly has corners: a cut edge that lies across it threw a shade with teeth. Weighed over four cells each way it is round.
fn softly(p: vec2<f32>, reach: f32) -> f32 {
  let level = max(0.0, log2(reach / A.cell)); if (level < 0.5) { return heightAt(p, reach); } let l = min(floor(level + 0.5), f32(textureNumLevels(heights) - 1)); let n = f32(A.n) / exp2(l); let u = uvIn(p) * n - 0.5; let f = fract(u); let c = u - f;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0; let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0; let w3 = f * f * f / 6.0; let w2 = 1.0 - w0 - w1 - w3; let g0 = w0 + w1; let g1 = w2 + w3; let a = (c - 0.5 + w1 / g0) / n; let b = (c + 1.5 + w3 / g1) / n;
  return g0.y * (g0.x * textureSampleLevel(heights, smooth1, vec2<f32>(a.x, a.y), l).r + g1.x * textureSampleLevel(heights, smooth1, vec2<f32>(b.x, a.y), l).r) + g1.y * (g0.x * textureSampleLevel(heights, smooth1, vec2<f32>(a.x, b.y), l).r + g1.x * textureSampleLevel(heights, smooth1, vec2<f32>(b.x, b.y), l).r);
}
// How high the snow stands at q, t metres off towards the sun. Near the rim of the map its coarse copies already hold what belongs to its other end, and what comes into the map last would never see as far as the rest:
// every new strip then began in the sun and ended in shade, ruler-straight lines all over a slope.
fn towardSun(q: vec2<f32>, t: f32, reach: f32, most: vec2<f32>) -> vec2<f32> {
  let rim = vec2<f32>(3.0 * A.cell + t * 0.22); if (all(q >= rim) && all(q <= most - rim)) { return vec2<f32>(softly(q, reach) + sharper(q, reach), 1.0); } if (A.c == 0.0) { return vec2<f32>(0.0); }
  return vec2<f32>(textureSampleLevel(around, smooth1, vec2<f32>(A.a, A.b) + q * A.c, max(0.0, log2(reach * A.c * f32(textureDimensions(around).x)))).r - 0.012, 1.0); // it knows less of the smallest forms
}
${MAIN} ${LIGHTCELL}
  let here = heightAt(p, 0.0) + sharper(p, 0.0); let first = A.cell * FROM; let flat1 = max(length(A.sun.xz), 1e-3); let toward = A.sun.xz / flat1; let climb = A.sun.y / flat1; let most = vec2<f32>(A.wide) * A.cell;
  let doubts = A.coarse > 0.5; var mine = 0.0; if (doubts) { mine = tallAt1(p, 0.0); } // the wide map knows the mountain only every half metre: where the sun grazes it, its own small errors threw ruler-straight shades. What a track throws up is known: there it may be sure
  var unsure = 0.0005;
  var under = -60.0; var snow = 0.0; var reaches = -1.0; var last = 0.0; var lastAt = 0.0; var squarely = 1.0; var outside = false; var t = first * 1.2; var worstAt = t; var gap = 0.0;
  for (var i = 0; i < 44; i++) {
    let stride = max(first * 0.8, t * 0.115); let high = towardSun(p + toward * t, t, t * 0.05, most); if (high.y == 0.0) { break; }
    let over = high.x - (here + t * climb); reaches = max(reaches, over); if (doubts) { unsure = 0.0005 + 0.018 * (1.0 - smoothstep(0.004, 0.022, tallAt1(p + toward * t, t * 0.05) - mine)); } let deep = (over - unsure) / (t * 0.012 + 0.0015); if (deep > under) { under = deep; worstAt = t; gap = stride; }
    if (over < -0.001 && !outside) { let falls = (last - over) / (t - lastAt); squarely = falls / sqrt(1.0 + falls * falls); outside = true; }
    last = over; lastAt = t; snow += stride * smoothstep(0.0, 0.006, over) * select(1.0, 40.0, outside); if (i == 0 && outside) { snow = 0.0; } t += stride;
  }
  // The steps are long by then, and an edge that runs nearly along the sun's way threw a shade like a saw: look closer round the place that stood highest.
  if (under > -4.0) { for (var i = 0; i < 5; i++) { gap *= 0.5; for (var k = -1; k <= 1; k += 2) { // wbOpen: from -1 down all of the sun reaches it. Most of the snow lies in plain sun, and there this was a fifth of the whole search
    let t1 = max(first * 1.2, worstAt + f32(k) * gap); let high = towardSun(p + toward * t1, t1, t1 * 0.03, most); if (high.y == 0.0) { continue; }
    let over = high.x - (here + t1 * climb); reaches = max(reaches, over); if (doubts) { unsure = 0.0005 + 0.018 * (1.0 - smoothstep(0.004, 0.022, tallAt1(p + toward * t1, t1 * 0.03) - mine)); } let deep = (over - unsure) / (t1 * 0.012 + 0.0015); if (deep > under) { under = deep; worstAt = t1; }
  } } }
  snow = (snow + ${SOAK}) / clamp(squarely, 0.004, 1.0) - ${SOAK};
  var sky = 0.0; let turn = 0.5 * wbDither(vec2<f32>(to));
  for (var i = 0; i < 8; i++) {
    let angle = (f32(i) + turn) * 0.785398; let way = vec2<f32>(cos(angle), sin(angle)); var horizon = 0.0; var far = A.cell * 1.6;
    for (var j = 0; j < 6; j++) { let at = clamp(p + way * far, vec2<f32>(0.0), most); let rise = heightAt(at, far * 0.3) + sharper(at, far * 0.3) - here; horizon = max(horizon, rise / sqrt(rise * rise + far * far)); far *= 2.15; }
    sky += 1.0 - horizon;
  }
  textureStore(out1, to, vec4<f32>(min(under, 60.0), min(snow, 100.0), max(0.0, reaches), sky / 8.0)); }`;
/** Sunlight that lands on each spot, and what comes through thin snow from behind. Ice takes the red out of it on the way. */
export const arriving = (old, fine) => `${AREA}${RECT}
@group(0) @binding(1) var ${fine ? 'detail' : 'heights'}: texture_2d<f32>;
@group(0) @binding(2) var light1: texture_2d<f32>;
@group(0) @binding(3) var smooth1: sampler;
@group(0) @binding(4) var out1: texture_storage_2d<rgba16float, write>;
${OPEN}
${fine ? '' : '' + old.sharper(5) + '\nfn at1(p: vec2<f32>) -> f32 { return textureSampleLevel(heights, smooth1, uvIn(p), 0.0).r + sharper(p, 0.0); }\nfn leans(p: vec2<f32>) -> vec2<f32> { let g = 0.5 * A.cell * f32(A.n / A.m); return vec2<f32>(at1(p + vec2<f32>(g, 0.0)) - at1(p - vec2<f32>(g, 0.0)), at1(p + vec2<f32>(0.0, g)) - at1(p - vec2<f32>(0.0, g))) / (2.0 * g); }'}
${MAIN} ${LIGHTCELL}
  let light = textureLoad(light1, to, 0); let slope = ${fine ? 'textureSampleLevel(detail, smooth1, uvIn(p), 0.0).xy' : 'leans(p)'}; let up = normalize(vec3<f32>(-slope.x, 1.0, -slope.y));
  let through = 0.0056 / (light.g + ${SOAK}) * exp(-light.g * vec3<f32>(9.0, 4.0, 0.0)) * smoothstep(0.0, 0.010, light.g);
  textureStore(out1, to, vec4<f32>(vec3<f32>(max(0.0, dot(up, A.sun.xyz)) * wbOpen(light.r)) + through, light.a)); }`;
/** Light wanders in the snow before it comes out: two blurs, 6 and 22 mm wide. */
export const spreading = `${AREA}${RECT}
@group(0) @binding(1) var arrived: texture_2d<f32>;
@group(0) @binding(2) var smooth1: sampler;
@group(0) @binding(3) var out1: texture_storage_2d<rgba16float, write>;
fn soft(at: vec2<f32>, level: f32) -> vec4<f32> { let size = vec2<f32>(textureDimensions(arrived, i32(level))); let q = at * size - 0.5; let f = fract(q); let g = f * f * (3.0 - 2.0 * f); return textureSampleLevel(arrived, smooth1, (floor(q) + g + 0.5) / size, level); }
${MAIN} ${LIGHTCELL}
  let cell = A.cell * f32(per); let at = uvIn(p); textureStore(out1, to, soft(at, max(0.0, log2(0.006 / cell))) * 0.7 + soft(at, max(0.0, log2(0.022 / cell))) * 0.3); }`;
