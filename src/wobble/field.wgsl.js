import { NOISE, DITHER, WIND, SOAK } from './noise.js';
import { RECT } from './job.js';
import { ROWS } from './shapes.js';
import { LOW, closeSpan, midSpan, wideSpan } from '../replay/snow-history.js';
// The snow as a map seen from above that travels with him: the port of drifts, field, tracks and light of wobble-fx (MIT, see LICENSE).
// There the snow lies on a flat clearing; here on the mountain. Every cell belongs to a place in the world (its number, wrapped round), so moving on only the new edge is worked out.
export const GIVES = 3; // metres over which the picture of 112 m passes into that of 512 m in the wide map
export const PUSHES = 32; // shapes pressed in at once: a body that falls needs nineteen
export const REST = 0.74; // how steep shoved snow comes to rest, counted from the level
const AREA = `
struct Area { cell: f32, n: i32, m: i32, step: i32, c0: vec2<i32>, wide: vec2<i32>, clod: vec4<f32>, sun: vec4<f32>, coarse: f32, a: f32, b: f32, c: f32, told: vec4<i32> }
@group(0) @binding(0) var<uniform> A: Area;
fn wrap(c: vec2<i32>) -> vec2<i32> { return c & vec2<i32>(A.n - 1); }
fn cellOf(c: vec2<i32>) -> u32 { let w = wrap(c); return u32(w.y * A.n + w.x); }
fn inside(c: vec2<i32>) -> bool { let r = c - A.c0; return all(r >= vec2<i32>(0)) && all(r < A.wide); }
fn uvIn(p: vec2<f32>) -> vec2<f32> { return (vec2<f32>(wrap(A.c0)) + p / A.cell) / f32(A.n); } // p: metres from the corner c0`;
const TRACK = `
struct Track { h: f32, packed: f32, loose: f32, swept: f32 } // swept: his board has gone over it. Snow covers what is packed, but not that: what earlier riders left there is gone for good, or it grew out of his floor again as it snowed
fn open1(v: vec2<u32>) -> Track { return Track(bitcast<f32>(v.x), f32(v.y & 4095u) / 4095.0, f32((v.y >> 12u) & 4095u) / 4095.0, f32(v.y >> 24u) / 255.0); }
fn leaves(t: Track) -> f32 { return 1.0 - t.swept; } // how much of what earlier riders left is still there: his board planes it away. t.h of a swept floor counts from the untouched snow, whatever their pictures say: they are made anew now and then, and what was taken out of his floor before stood in it as dents
fn shut1(t: Track) -> vec2<u32> { let k = clamp(vec3<f32>(t.packed, t.loose, t.swept), vec3<f32>(0.0), vec3<f32>(1.0)); return vec2<u32>(bitcast<u32>(t.h), u32(round(k.x * 4095.0)) | (u32(ceil(k.y * 4095.0 - 0.01)) << 12u) | (u32(round(k.z * 255.0)) << 24u)); } // loose is rounded up: it remembers how much lies there already, and what it forgot would be laid down again`;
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

/** What lies on untouched snow: wide calm swells, here and there a few round soft forms, and long ribs only where the wind really blows (`reached`). own: cells of the map to one of these, 1 or 2. The same sums stand in drift.js: change both.
 * plain: nobody asks the map far from him how high its drifts are nor how wild the place is. There it keeps two slow patterns of the snow's skin instead (x, w), which the picture of the ground (look.js) worked out anew for every dot. */
export const untouched = (own, plain) => `${AREA}${RECT}${NOISE}${BASE}
@group(0) @binding(1) var<storage, read> base: array<vec4<f32>>;
@group(0) @binding(2) var out1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<storage, read> kinds: array<u32>;
// How ridden out the runs are, in squares of 8 m round him (kinds in src/snow/state.js), softly from one to the next. R.v.x: how far the day was when its tracks were laid; R.v.y above 0: that much everywhere (a film). The same as worn there.
fn kindOf(c: vec2<i32>) -> f32 { let w = c & vec2<i32>(127); let k = kinds[w.y * 128 + w.x]; let held = f32(k >> 24u); return f32(k & 255u) / 255.0 * select(R.v.x, (held - 1.0) / 254.0, held > 0.0); }
// At p, and a cell further on each way.
fn kindAt(p: vec2<f32>, gap: f32) -> vec3<f32> { if (R.v.y > 0.0) { return vec3<f32>(R.v.y); } let u = p / 8.0 - 0.5; let i = vec2<i32>(floor(u)); let f = u - floor(u);
  let a = kindOf(i); let b = kindOf(i + vec2<i32>(1, 0)); let c = kindOf(i + vec2<i32>(0, 1)); let d = kindOf(i + vec2<i32>(1, 1)); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) + vec3<f32>(0.0, mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) * gap / 8.0; }
// A place and the two a cell further on, east and south, side by side: how steep the snow is follows from the three. They nearly always lie between the same corners of a wave, so its chance numbers are drawn once for all three.
struct Three { x: vec3<f32>, y: vec3<f32> }
fn times(p: Three, k: vec2<f32>, on: f32) -> Three { return Three(p.x * k.x + on, p.y * k.y + on); }
fn corners(c: vec2<i32>, x: vec3<f32>, y: vec3<f32>) -> vec3<f32> { var s = wbSeed(c); let a = 6.2831853 * wbRandom(&s); return cos(a) * x + sin(a) * y; }
// The same as wbWave at each of the three. Where they lie too far apart for that (small waves on a coarse map) each is asked by itself.
fn waves(p: Three) -> vec3<f32> {
  let c = vec2<i32>(floor(vec2<f32>(p.x.x, p.y.x))); let x = p.x - f32(c.x); let y = p.y - f32(c.y);
  if (any(max(abs(x - 0.5), abs(y - 0.5)) > vec3<f32>(0.6))) { return vec3<f32>(wbWave(vec2<f32>(p.x.x, p.y.x)), wbWave(vec2<f32>(p.x.y, p.y.y)), wbWave(vec2<f32>(p.x.z, p.y.z))); }
  let u = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let v = y * y * y * (y * (y * 6.0 - 15.0) + 10.0);
  return 1.5 * mix(mix(corners(c, x, y), corners(c + vec2<i32>(1, 0), x - 1.0, y), u), mix(corners(c + vec2<i32>(0, 1), x, y - 1.0), corners(c + vec2<i32>(1, 1), x - 1.0, y - 1.0), u), v);
}
fn layers(p: Three) -> vec3<f32> { return 0.5 * waves(p) + 0.25 * waves(Three(1.62 * p.x - 1.18 * p.y + 17.3, 1.18 * p.x + 1.62 * p.y + 17.3)); } // wbLayered with two
fn soft3(a: f32, b: f32, x: vec3<f32>) -> vec3<f32> { return smoothstep(vec3<f32>(a), vec3<f32>(b), x); }
fn windward(p: Three) -> Three { return Three(p.x * ${WIND[0]} + p.y * ${WIND[1]}, -p.x * ${WIND[1]} + p.y * ${WIND[0]}); }
// Soft mounds of a metre or three and as high as a hand, in fields of twenty metres with flatter snow between: what wind, skis and thaw make of every run. Never below the survey, so nothing that stands on it hangs in the air.
fn mounds(p: Three) -> vec3<f32> {
  let bend = Three(waves(times(p, vec2<f32>(0.31), 5.0)), waves(times(p, vec2<f32>(0.31), 19.0))); let n = layers(Three(p.x / 3.4 + 0.6 * bend.x, p.y / 3.4 + 0.6 * bend.y)); let here = 0.35 + 0.65 * soft3(-0.25, 0.40, layers(times(p, vec2<f32>(0.043), 70.0)));
  return (0.20 * soft3(-0.18, 0.46, n) + 0.030 * (0.6 + waves(times(p, vec2<f32>(0.83), 13.0)))) * here;
}
// Deep snow is calm: areas metres across with nothing on them but wide swells. In other places the wind has laid it into soft pillows a step wide and twice as long, a hand high, with round dents between: no crease and no edge anywhere.
fn calm(p: Three) -> vec3<f32> {
  let few = soft3(-0.10, 0.42, waves(times(p, vec2<f32>(0.071), 51.0))); var h = 0.18 + 0.34 * waves(times(p, vec2<f32>(1.0 / 7.3), 3.0)) + 0.11 * waves(times(p, vec2<f32>(1.0 / 2.9), 27.0));
  if (any(few > vec3<f32>(0.0))) { let q = windward(p); h += few * 0.13 * soft3(-0.62, 0.70, waves(times(q, 1.0 / vec2<f32>(3.4, 1.8), 83.0)) + 0.22 * waves(times(q, 1.0 / vec2<f32>(1.5, 1.1), 40.0))); } return h;
}
// Ribs along the wind: waves of one width from many small pieces, each a little out of step with the next. Where two pieces do not agree a rib forks or dies out; elsewhere it runs on for many metres, nearly straight: with twice the step between pieces it wandered by 40 cm, and seen lengthwise that was a zigzag. Gives 0 to 1.
fn ribs(q: Three, apart: f32) -> vec3<f32> {
  let g = times(q, 1.0 / (apart * vec2<f32>(11.0, 2.2)), 0.0); let c0 = vec2<i32>(floor(vec2<f32>(g.x.x, g.y.x))); let fx = g.x - f32(c0.x); let fy = g.y - f32(c0.y); var u = vec3<f32>(0.0); var v = vec3<f32>(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    var s = wbSeed(c0 + vec2<i32>(x, y)); let dx = f32(x) + wbRandom(&s) - fx; let dy = f32(y) + wbRandom(&s) - fy; let k = max(vec3<f32>(0.0), 1.0 - (dx * dx + dy * dy) / 1.7); let out = 1.7 * (wbRandom(&s) - 0.5); u += k * k * cos(out); v += k * k * sin(out);
  } }
  let strong = sqrt(u * u + v * v); let angle = 6.2831853 * fract(q.y / apart) + atan2(v, u + select(vec3<f32>(0.0), vec3<f32>(1.0), strong < vec3<f32>(1e-4))); let up = 0.5 + 0.5 * cos(angle + 0.45 * sin(angle)); return min(vec3<f32>(1.0), strong / 0.9) * up * (0.45 + 0.55 * up);
}
// wild: 1 where only the wind has been, 0 a groomed run, below 0 a street, down to -1 on bare asphalt: there lies no drift. What it is above 1 says how hard the wind blows there. worn: what kindAt says of the three places.
fn drift(p: Three, fine: f32, wild0: f32, worn: vec3<f32>) -> vec3<f32> { let wild = min(wild0, 1.0); let much = max(wild, 0.0); let blows = max(wild0 - 1.0, 0.0);
  var h = vec3<f32>(0.0); if (much < 1.0 && any(worn > vec3<f32>(0.0))) { h += worn * (1.0 - much) * mounds(p); } if (much > 0.0) { h += much * calm(p); }
  if (blows > 0.0) { let q0 = windward(p); let where1 = blows * soft3(0.08, 0.66, waves(times(q0, vec2<f32>(0.030, 0.105), 9.0))); if (any(where1 > vec3<f32>(0.0))) { let q = Three(q0.x, q0.y + 1.3 * waves(times(p, vec2<f32>(0.030), 33.0))); h += where1 * (0.135 * ribs(q, 1.45) + 0.010 * ribs(times(q, vec2<f32>(1.0), 40.0), 0.47)); } }
  h *= clamp(1.0 + wild, 0.0, 1.0);
  if (fine > 0.0) { h += 0.008 * layers(times(p, vec2<f32>(1.3), 7.0)); }
  if (fine > 0.75) { let loose = 1.0 - (1.0 - much) * (1.0 - smoothstep(0.02, 0.30, worn.x)); if (loose > 0.0) { h += loose * 0.0020 * vec3<f32>(wbLayered(vec2<f32>(p.x.x, p.y.x) * 13.0, 3), wbLayered(vec2<f32>(p.x.y, p.y.y) * 13.0, 3), wbLayered(vec2<f32>(p.x.z, p.y.z) * 13.0, 3)); } } // the wide map holds all but the smallest of it: what only the near one knew came up out of nothing six metres before him. A run the machine has just been over has none, it is pressed flat
  return h;
}
${MAIN}
  let gap = A.cell * ${own}.0; let p = (vec2<f32>(c) + 0.5) * gap; let wild = clamp(bedAt(c * ${own}).wild, -1.0, 2.0); let to = vec3<f32>(0.0, 1.0, 0.0); let so = vec3<f32>(0.0, 0.0, 1.0);
  let h = drift(Three(p.x + gap * to, p.y + gap * so), A.sun.w, wild, kindAt(p, gap));
  textureStore(out1, c & vec2<i32>(A.n / ${own} - 1), vec4<f32>(${plain ? 'wbLayered(p * 0.9 + 11.0, 2)' : 'h.x'}, (h.yz - h.x) / gap, ${plain ? 'wbLayered(p * 0.13 + 5.0, 2)' : 'max(wild, 0.0)'})); }`;

export const clear = `${AREA}${RECT}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
${MAIN} tracks[cellOf(c)] = vec2<u32>(0u); }`;

/** Earlier riders (src/replay/snow-history.js): how high their tracks and heaps stand at a cell, and how much broken snow lies there. The near map has a picture of its own for it, cell on cell; the middle one asks their picture of 32 m, the wide one that of 112 m as far as it reaches (`told`, cells of the world) and beyond it that of 512 m.
 * There their slopes stay out of `detail`: the picture of the ground reads them itself, far finer. They are in `height`, so in shade and light. */
export const oldNear = at => `@group(0) @binding(${at}) var old: texture_2d<f32>;
fn oldAt(c: vec2<i32>) -> vec2<f32> { if (!inside(c)) { return vec2<f32>(0.0); } return textureLoad(old, wrap(c), 0).xy; }
fn combAt(c: vec2<i32>) -> f32 { if (!inside(c)) { return 0.0; } return textureLoad(old, wrap(c), 0).z; }`; // how much of the groomer's work is left there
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
oldMid.comb = oldWide.comb = 'fn combAt(c: vec2<i32>) -> f32 { return 1.0; }'; oldNear.comb = '';
oldNear.sharper = () => 'fn sharper(p: vec2<f32>, reach: f32) -> f32 { return 0.0; }\nconst FROM = 1.0;\nfn tallAt1(p: vec2<f32>, reach: f32) -> f32 { return 0.0; }';

/** What presses: long narrow shapes that glide (shapes.js: his board, his skis) from one place to the next, a boot, a ball. Everything counted from the corner c0. */
export const pressing = old => `${AREA}${RECT}${NOISE}${BASE}${TRACK}
struct Push { a: vec4<f32>, aT: vec4<f32>, aS: vec4<f32>, b: vec4<f32>, bT: vec4<f32>, bS: vec4<f32>, go: vec4<f32>, much: vec4<f32> } // a.w: 1 what glides, 2 ball, 3 right boot, 4 left boot, 5 a bar with round ends, both of which go from a and aT to b and bT, 6 the bank a board lying across shoves before it (much: how high now, to which side, how high before), 7 a slide, 8 the tip of a pole. Of what glides: b.w which shape, aT.w and bT.w how much of its way goes to its right, aS.w and bS.w how it is bent (1/m, + to its right), go.w how many that glide beside it follow (they cut together, see below), much.y how much of it only scratches (ice), much.z so far beside it it changes the snow. much.w: how old his own trail is that is laid again, 1: snow has covered what was pressed
struct Shape { half1: f32, waist: f32, flare: f32, round1: f32, rise: f32, begins: f32, wide: f32, spare: f32 }
struct Pushes { all: array<Push, ${PUSHES}>, count: vec4<i32>, shapes: array<Shape, ${ROWS.length}> } // count.y: does anything but what glides press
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
fn onBoard(p: vec2<f32>, at: vec3<f32>, T: vec3<f32>, S: vec4<f32>) -> vec3<f32> { // along it, across it, and how high its base lies there. S.w: how it is bent; a ski in a turn lies along its own groove, not across it
  let det = T.x * S.z - T.z * S.x; let k = 1.0 / select(det, 0.15, abs(det) < 0.15); let d = p - at.xz; let u = (d.x * S.z - d.y * S.x) * k; let v = (T.x * d.y - T.z * d.x) * k - 0.5 * S.w * u * u; return vec3<f32>(u, v, at.y + u * T.y + v * S.y);
}
fn halfWide(f: Shape, u: f32) -> f32 { let e = min(abs(u) / f.half1, 1.0); return (f.waist + f.flare * e * e) * sqrt(max(0.0, 1.0 - pow(e, 7.0))); }
fn tips(f: Shape, u: f32) -> f32 { let e = max(0.0, abs(u) / f.half1 - f.begins) / (1.0 - f.begins); return f.rise * e * e; }
// The snow as a board leaves it that lies so (q: along it, across it, how high its base would lie there; climbT, climbS: how its two ways climb; goes: which way this place moves seen from the board; slip: how much of his way goes to the board's right, -1 to 1; lean: how much higher its right side lies than the slope; torn: this place's own number; tall: how much of a lip stays standing here; aside: so far beside it it changes the snow: the wall, the lip and what flies farthest). Gives how high snow may still stand here, how high its lip, how many pieces lie here (0 to 1) and how far the board is.
// One side is cut clean and steep, where the edge bites; on the other, where the snow goes, it lies as loose snow does. In a turn that slides, that is the end which comes last.
// What is narrower than a cell is drawn as wide as one and that much shallower, or a ski on the wide map was a row of dashes.
// Wall and lip are the mean over a cell, not the height at its middle: the crest stood a centimetre higher and lower by turns where an edge ran along the cells, and in a low sun that was a row of teeth.
fn above1(x: f32, high: f32, wide: f32) -> f32 { return select(high * (x - 0.5 * x * x / max(wide, 1e-5)), select(high * x, 0.5 * high * wide, x > wide), x <= 0.0 || x > wide); } // all that is dug away up to x: high as far as 0, then less and less, nothing beyond wide
fn beside(f: Shape, q: vec3<f32>, climbT: f32, climbS: f32, goes: vec2<f32>, ground: f32, slip: f32, lean: f32, torn: f32, tall: f32, aside: f32) -> vec4<f32> {
  let u = abs(q.x); let e1 = min(u / f.half1, 1.0); let n = vec2<f32>(sign(q.x) * max(0.0, u - f.half1 + f.round1), q.y); let l = length(n); let half2 = f.waist + f.flare * e1 * e1; let wide2 = max(half2, 0.8 * A.cell); let off = l - wide2; let o = max(off, 0.0); let d = n / max(l, 1e-4);
  let under = ground - (ground - q.z + o * (d.x * climbT + d.y * climbS) - tips(f, min(u, f.half1))) * half2 / wide2; let deep = clamp(ground - under, 0.0, 0.6);
  let slide = abs(slip); let thrown = mix(clamp(0.42 + 2.2 * d.y * lean, 0.08, 1.0), smoothstep(-0.8, 0.8, d.y * sign(slip)), slide); let comes = 1.0 - smoothstep(0.02, 0.12, dot(d, goes)); // what the board is leaving gets nothing more: else a rib lay across the floor behind the tail in every picture
  let steep = mix(2.3, 0.8, smoothstep(0.1, 0.8, thrown)) * (1.0 + 0.5 * torn * thrown);
  let beyond = o - deep / steep; let high = thrown * min(0.09, deep * (0.34 + 0.16 * slide)) * tall; let half1 = 0.5 * A.cell;
  let dug = ground + high - under; let far1 = dug / steep; var low = under + steep * o; if (dug > 0.0 && off < far1 + half1) { low = ground + high - (above1(off + half1, dug, far1) - above1(off - half1, dug, far1)) / A.cell; } let wide = 0.03 + 0.9 * high; let x = max(0.0, beyond) / wide;
  let ends = 1.0 - smoothstep(0.72 * aside, aside, o);
  return vec4<f32>(low, select(0.0, high * (1.0 + x) * exp(-x) * ends * comes, off > 0.0), select(0.0, thrown * smoothstep(0.004, 0.05, deep) * exp(-max(0.0, beyond) / (0.05 + 0.22 * slide + 0.5 * deep)) * ends * comes, beyond > 0.0), off);
}
// Lumps of snow that lie about: one to a square, or none. lot: how many of the squares have one.
fn pieces(w: vec2<f32>, size: f32, lot: f32) -> f32 {
  if (size < 1.6 * A.cell) { return 0.0; } let at = w / size; let c = vec2<i32>(floor(at)); var high = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let k = c + vec2<i32>(x, y); var seed = wbSeed(k + 911); if (wbRandom(&seed) > lot) { continue; } let r = 0.16 + 0.26 * wbRandom(&seed) * wbRandom(&seed) + 0.08 * lot; let m = vec2<f32>(k) + 0.25 + 0.5 * vec2<f32>(wbRandom(&seed), wbRandom(&seed));
    let e = at - m; let turn1 = 6.2831853 * wbRandom(&seed); let ax = vec2<f32>(cos(turn1), sin(turn1)); let f = vec2<f32>(dot(e, ax), 1.35 * dot(e, vec2<f32>(-ax.y, ax.x))); let far = length(f) / r; if (far >= 1.0) { continue; }
    let lean = dot(f, vec2<f32>(0.6, 0.3)); high = max(high, size * r * (1.15 * sqrt(1.0 - far * far) + lean)); // broken pieces, not balls: each leans its own way
  } }
  return max(high, 0.0);
}
// Ice gives way to nothing but a sharp edge: one bright line where it runs, and where he slides sideways as many as the edge has teeth. They hang on the place along the ski, not on the world, so each goes the way he went. The less he slides the closer together the lines of its teeth come, so then fewer of them bite: lines thinner than a cell were rows of dashes.
fn scratched(f: Shape, a: vec3<f32>, b: vec3<f32>, r: vec2<f32>, lean: vec2<f32>, slip: f32) -> f32 {
  let side = -sign(lean.x + lean.y); var best = 1e3; var u = 0.0; let half2 = max(0.006, 0.75 * A.cell);
  for (var j = 0; j <= 6; j++) { let q = mix(a, b, mix(r.x, r.y, f32(j) / 6.0)); if (abs(q.x) > f.half1 * 0.92) { continue; } let e = q.y * side - halfWide(f, q.x); if (abs(e) < abs(best)) { best = e; u = q.x; } }
  let ea = a.y * side - halfWide(f, a.x); let eb = b.y * side - halfWide(f, b.x); if (ea * eb < 0.0) { let t1 = ea / (ea - eb); let x = mix(a.x, b.x, t1); if (t1 >= r.x && t1 <= r.y && abs(x) < f.half1 * 0.92) { best = 0.0; u = x; } }
  let line = 1.0 - smoothstep(half2, 1.7 * half2, abs(best)); if (line <= 0.0) { return 0.0; }
  let f0 = log2(clamp(0.4 * abs(slip) / A.cell, 2.0, 40.0)); let k = floor(f0); let many = exp2(k); // how many teeth a metre the cells can still show; from one number to the next they melt over
  let bites = smoothstep(0.02, 0.4, mix(wbWave(vec2<f32>(u * many, 3.37 + 7.0 * k)), wbWave(vec2<f32>(u * many * 2.0, 10.37 + 7.0 * k)), f0 - k) + 0.5 * wbWave(vec2<f32>(u * 5.0, 31.37))); return line * clamp(1.6 * abs(lean.x + lean.y) + 0.15, 0.0, 1.0) * mix(1.0, bites, smoothstep(0.03, 0.14, abs(slip)));
}
// The bank before a board that slides to one side: how high it stands at q (seen from the board), and how much of it leans back on the board there and may not stand higher. Once the board is past, neither counts any more.
fn shoved(f: Shape, q: vec3<f32>, high: f32, side: f32, falls: vec2<f32>, goes: vec2<f32>) -> vec2<f32> {
  if (dot(vec2<f32>(sign(q.x) * max(0.0, abs(q.x) - f.half1 + f.round1), q.y), goes) > 0.0) { return vec2<f32>(0.0, 1e3); } // the board is leaving
  let e = q.y * side - halfWide(f, min(abs(q.x), f.half1 * 0.8)); if (e < 0.0) { return vec2<f32>(0.0, 1e3); } // only ahead of the edge: reaching back past it, it filled up again what the tip had just swept, a rib for every picture
  let far = length(vec2<f32>(max(0.0, abs(q.x) - f.half1 + 0.22 + 0.4 * high), max(0.0, e - 0.35 * high)) * falls); // from the ridge
  let h = high - sqrt(far * far + 0.0025) + 0.05; let foot = 0.03 + 0.16 * high; let bank = select(max(h, 0.0), (h + foot) * (h + foot) / (4.0 * foot), abs(h) < foot);
  return vec2<f32>(max(0.0, bank), 0.6 * high + 1.1 * e + 1.6 * max(0.0, abs(q.x) - f.half1));
}
fn sole(q: vec2<f32>) -> f32 {
  let toe = length(vec2<f32>(q.x - 0.006 * (1.0 - q.y * 6.0), max(0.0, abs(q.y - 0.062) - 0.045))) - 0.048; let heel = length(vec2<f32>(q.x, max(0.0, abs(q.y + 0.098) - 0.018))) - 0.036;
  return min(min(toe, heel), max(abs(q.x) - 0.027, abs(q.y + 0.03) - 0.06));
}
${MAIN}
  if (!inside(c)) { return; }
  let p = (vec2<f32>(c - A.c0) + 0.5) * A.cell; let w = (vec2<f32>(c) + 0.5) * A.cell; let bed = bedAt(c); let own = textureSampleLevel(small, smooth1, uvIn(p), 0.0);
  let others = oldAt(c).x; let ground = bed.h + own.x + others; let k = cellOf(c); var t = open1(tracks[k]); let level1 = ground - others; var height = level1 + t.h + others * leaves(t); let fine = A.coarse == 0.0;
  var rough = 0.0; if (P.count.y > 0) { rough = 0.30 + 1.15 * smoothstep(-0.5, 0.6, wbLayered(w * 3.6, 3)) + 0.30 * wbLayered(w * 11.0, 3); }
  // What glides side by side (two skis) cuts together: lowest floor, highest heap over all of them, and only then into the snow. One after the other the left one's lip lay on the floor of the right one, thicker or thinner as he came in many short steps or in few long ones.
  var low0 = 1e6; var heap0 = vec2<f32>(0.0); var close0 = 1e3; var goes0 = 0.0; var much0 = 0.0; var line0 = 0.0; var here0 = false; var known = false; var torn = 0.0; var tall0 = 0.0;
  for (var i = 0; i < min(P.count.x, ${PUSHES}); i++) {
    let s = P.all[i];
    if (s.a.w < 1.5) { // what glides, all the way it went since the last picture. Everything here is counted from the untouched snow and only ever taken once (lowest floor, highest heap): so it comes out the same in one long step as in twenty short ones, live as when his trail is laid again (trail.js)
      let f = P.shapes[i32(s.b.w)]; let aside = s.much.z; let a = onBoard(p, s.a.xyz, s.aT.xyz, s.aS); let b = onBoard(p, s.b.xyz, s.bT.xyz, s.bS); let r = clip(a.y, b.y, f.wide + aside, clip(a.x, b.x, f.half1 + aside, vec2<f32>(0.0, 1.0)));
      if (r.x <= r.y) {
        if (!known) { known = true; torn = wbLayered(w * 1.1 + 60.0, 3); let tears = smoothstep(-0.30, 0.16, wbLayered(w * 0.85 + 21.0, 3)); tall0 = (0.12 + 0.88 * tears) * (1.0 + 0.45 * wbLayered(w * 3.3, 3)); }
        let far = length(s.go.xz); let moves = b.xy - a.xy; let goes = smoothstep(0.0003, 0.003, max(far, length(moves))); let slide = moves / max(length(moves), 1e-6); let lean = vec2<f32>(s.aS.y - dot(bed.slope, s.aS.xz), s.bS.y - dot(bed.slope, s.bS.xz)); let tall = tall0 * s.much.x * goes;
        let looks = clamp(i32(max(abs(b.x - a.x), abs(b.y - a.y)) * (r.y - r.x) / 0.05) + 2, 3, 24); let part = (r.y - r.x) / f32(looks); var low = 1e6; var near = r.x; var heap = vec2<f32>(0.0); var most = r.x; var close = 1e3;
        for (var j = 0; j <= looks; j++) { let t1 = r.x + f32(j) * part; let k1 = beside(f, mix(a, b, t1), mix(s.aT.y, s.bT.y, t1), mix(s.aS.y, s.bS.y, t1), slide, ground, mix(s.aT.w, s.bT.w, t1), mix(lean.x, lean.y, t1), torn, tall, aside); if (k1.x < low) { low = k1.x; near = t1; } if (k1.y > heap.x) { heap.x = k1.y; most = t1; } heap.y = max(heap.y, k1.z); close = min(close, k1.w); }
        var step1 = 0.5 * part; // then the very moments when it came closest and when the lip stood highest: every few centimetres only, there were ribs along the wall
        for (var j = 0; j < 4; j++) { for (var k2 = -1; k2 <= 1; k2 += 2) {
          let t1 = clamp(near + f32(k2) * step1, r.x, r.y); let k1 = beside(f, mix(a, b, t1), mix(s.aT.y, s.bT.y, t1), mix(s.aS.y, s.bS.y, t1), slide, ground, mix(s.aT.w, s.bT.w, t1), mix(lean.x, lean.y, t1), torn, tall, aside); if (k1.x < low) { low = k1.x; near = t1; } heap.y = max(heap.y, k1.z); close = min(close, k1.w);
          if (heap.x > 0.0) { let t2 = clamp(most + f32(k2) * step1, r.x, r.y); let k3 = beside(f, mix(a, b, t2), mix(s.aT.y, s.bT.y, t2), mix(s.aS.y, s.bS.y, t2), slide, ground, mix(s.aT.w, s.bT.w, t2), mix(lean.x, lean.y, t2), torn, tall, aside); if (k3.y > heap.x) { heap.x = k3.y; most = t2; } }
        } step1 *= 0.5; }
        here0 = true; low0 = min(low0, low); heap0 = max(heap0, vec2<f32>(heap.x, heap.y * (1.0 - 0.7 * s.much.y))); close0 = min(close0, close); goes0 = max(goes0, goes); much0 = max(much0, s.much.x);
        if (s.much.y > 0.0) { line0 = max(line0, smoothstep(0.0, 0.5, s.much.y) * goes * scratched(f, a, b, r, lean, mix(s.aT.w, s.bT.w, 0.5))); }
      }
      if (s.go.w > 0.5) { continue; } if (!here0) { continue; } // the last of those that glide together: now into the snow
      // What it threw aside lies there in a torn lip and in single pieces beyond it, in groups with clean snow between them. t.loose remembers how much of it is there already.
      if (goes0 > 0.0 && max(heap0.x, heap0.y) > 0.001) {
        var lies = heap0.x;
        if (heap0.y > 0.01) { let groups = smoothstep(0.0, 0.38, wbLayered(w * 0.7 + 40.0, 3)); let size = mix(0.075, 0.19, clamp(bed.wild * 2.0, 0.0, 1.0)); let lot = heap0.y * (0.04 + 0.62 * groups); lies = max(lies, 0.6 * lies + much0 * goes0 * max(pieces(w, size, 0.6 * lot), pieces(w + 3.7, size * 0.42, lot))); }
        let more = max(0.0, lies - 0.25 * t.loose); height += more; if (more > 0.0) { t.loose = max(t.loose, min(1.0, lies / 0.25)); }
      }
      if (height > low0) {
        let floor1 = 1.0 - smoothstep(0.0, 0.03, close0); let cut1 = max(height, ground) - low0; t.packed = max(t.packed, max(0.3 * smoothstep(0.0, 0.005, cut1), 0.5 * smoothstep(0.0, 0.06, cut1)) * floor1 * (1.0 - s.much.w)); t.swept = max(t.swept, smoothstep(0.0, 0.0015, cut1) * floor1); t.loose = min(t.loose, mix(1.0, 0.03, floor1)); height = low0;
      }
      if (line0 > 0.0) { let deep = 0.0022 * line0; height = min(height, ground - deep); // where he cut a groove there is no scratch besides; and along his way it is now stronger, now fainter
        let there = smoothstep(0.06, 0.6, line0 * (0.55 + 0.45 * smoothstep(-0.35, 0.15, torn))) * (1.0 - smoothstep(0.008, 0.02, ground - height)) * step(s.much.w, 0.5); if (there > 0.02) { t.loose = max(select(min(t.loose, 0.8), t.loose, t.swept > 0.6), 0.8 + 0.2 * there); t.swept = 1.0; } }
      low0 = 1e6; heap0 = vec2<f32>(0.0); close0 = 1e3; goes0 = 0.0; much0 = 0.0; line0 = 0.0; here0 = false;
      continue;
    }
    if (s.a.w > 7.5) { // a pole: its basket presses a round dish with a soft rim (much.x: how deep), its tip a hole in the middle (much.z)
      let e = p - s.a.xz; let d = length(e); if (d > 0.13) { continue; } let here = ground + 0.25 * dot(bed.slope, e); let r = s.much.y; let soft1 = 0.5 * A.cell;
      let rim = 0.45 * s.much.x * exp(-pow((d - 1.28 * r) / (0.26 * r), 2.0)) * (0.7 + 0.6 * wbWave(w * 23.0)); height += rim * smoothstep(-0.02, -0.002, height - ground); if (rim > 0.0005) { t.loose = max(t.loose, min(0.5, rim * 60.0)); }
      let floor1 = here - s.much.x * (1.0 - smoothstep(r - 0.010 - soft1, r + soft1, d)) - s.much.z * (1.0 - smoothstep(0.009, 0.016 + soft1, length(e - 0.006))); if (d < 1.1 * r && floor1 < height) { t.packed = max(t.packed, 0.4 * (1.0 - s.much.w)); height = floor1; }
      continue;
    }
    if (s.a.w > 6.5) { // a slide (slide.js), as far as it came since the last picture: broken snow, thin where it began and thick where its tongues came to rest. It only ever adds, so it is the same in one step as in many
      let e = p - s.a.xz; let y = dot(e, s.aS.xz); if (y < s.much.z - 0.6 || y > s.much.w + 0.25 || y < 0.0) { continue; } let half1 = s.aT.y; let x = dot(e, vec2<f32>(-s.aS.z, s.aS.x)); if (abs(x) > 1.2 * half1) { continue; }
      let x1 = x + (0.10 + 0.22 * min(1.0, y / 2.0)) * wbLayered(w * 1.3 + 3.0, 3); let room = 1.0 - (x1 / half1) * (x1 / half1); if (room <= 0.0) { continue; } let ends = s.much.y * (0.35 + 0.65 * (0.5 + 0.5 * sin(x1 * 4.2 + s.aT.x) * cos(x1 * 1.7 + s.aT.x * 2.3))) * room;
      let body = smoothstep(0.0, 0.45, min(s.much.w, ends) - y + 0.22 * wbLayered(w * 2.9 + 8.0, 3)) * smoothstep(0.0, 0.5, y) * smoothstep(0.0, 0.3, room); if (body <= 0.0) { continue; }
      let lumps = select(0.5, 0.35 + 0.9 * abs(wbLayered(vec2<f32>(x1 * 3.4, y * 1.5) + s.aT.x, 2)) + 0.35 * abs(wbLayered(w * 6.0 + 3.0, 2)), fine); // drawn out the way it ran
      let thick = s.much.x * (0.35 + 0.65 * smoothstep(0.2, 0.95, y / ends)) * body * lumps + body * max(pieces(w, 0.24, 0.05 + 0.13 * y / ends), pieces(w + 3.7, 0.10, 0.09)) * min(1.0, s.much.x * 8.0);
      let more = thick * smoothstep(-0.03, -0.004, height - ground); if (more > 0.0) { height = max(height, ground + more); t.loose = max(t.loose, 0.7 * smoothstep(0.0, 0.03, more)); t.packed *= 0.5; }
      continue;
    }
    if (s.a.w > 5.5) { // What he shoves before him while he brakes: highest right before the board, running out ahead and past both tips as steep as loose snow lies. It only ever adds to what is there: as the board goes on, the same snow stands higher, and past the tips it stays as a wall on both sides
      let f = P.shapes[i32(s.b.w)]; let a = onBoard(p, s.a.xyz, s.aT.xyz, s.aS); let b = onBoard(p, s.b.xyz, s.bT.xyz, s.bS); let side = s.much.y; let most = max(s.much.x, s.much.z); let end1 = sign(a.x + b.x);
      let falls0 = clamp(${REST} + vec2<f32>(dot(bed.slope, normalize(s.aT.xz)) * end1, dot(bed.slope, normalize(s.aS.xz)) * side), vec2<f32>(0.30), vec2<f32>(0.95)); let falls1 = clamp(${REST} + vec2<f32>(dot(bed.slope, normalize(s.bT.xz)) * end1, dot(bed.slope, normalize(s.bS.xz)) * side), vec2<f32>(0.30), vec2<f32>(0.95)); let falls = min(falls0, falls1); // down the hill it runs out far, against the hill it stands steep: loose snow knows only the level
      let room = most * vec2<f32>(1.25) / falls + 0.15;
      if (min(abs(a.x), abs(b.x)) > f.half1 + room.x || max(a.y * side, b.y * side) < -0.3 || min(a.y * side, b.y * side) > 0.15 + room.y + 0.4 * most) { continue; }
      let torn = clamp(0.88 + 0.30 * wbLayered(w * 1.9 + 5.0, 3), 0.5, 1.25); let lumps = select(0.3, 1.0 * abs(wbLayered(w * 2.6, 2)) + 0.38 * abs(wbLayered(w * 7.0 + 3.0, 2)), fine); // round pieces with creases between them
      let goes = (b.xy - a.xy) / max(length(b.xy - a.xy), 1e-6); let looks = clamp(i32(max(abs(b.x - a.x), abs(b.y - a.y)) / 0.07) + 1, 1, 16); var bank = 0.0; var lid = 1e3; var most1 = 1.0; var least1 = 1.0;
      for (var j = 0; j <= looks; j++) { let t1 = f32(j) / f32(looks); let h = shoved(f, mix(a, b, t1), mix(s.much.z, s.much.x, t1) * torn, side, mix(falls0, falls1, t1), goes); if (h.x > bank) { bank = h.x; most1 = t1; } if (h.y < lid) { lid = h.y; least1 = t1; } }
      var step1 = 0.5 / f32(looks); // then the very moment it stood highest here: every few centimetres only, there were ribs along the wall
      for (var j = 0; j < 4; j++) { for (var k1 = -1; k1 <= 1; k1 += 2) {
        let t1 = clamp(most1 + f32(k1) * step1, 0.0, 1.0); let h = shoved(f, mix(a, b, t1), mix(s.much.z, s.much.x, t1) * torn, side, mix(falls0, falls1, t1), goes); if (h.x > bank) { bank = h.x; most1 = t1; }
        if (lid < 1e2) { let t2 = clamp(least1 + f32(k1) * step1, 0.0, 1.0); let h2 = shoved(f, mix(a, b, t2), mix(s.much.z, s.much.x, t2) * torn, side, mix(falls0, falls1, t2), goes); if (h2.y < lid) { lid = h2.y; least1 = t2; } }
      } step1 *= 0.5; }
      bank *= smoothstep(-0.02, -0.004, height - ground); // where a board has cut already nothing is heaped up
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
        // A leg that points the way it goes passes over this spot with all its length, and what stays is what its lower end leaves: that one by itself, or its floor was a saw with a tooth every piece.
        let first = select(gT, g, g.y + f.y < gT.y + fT.y); let last = select(fT, f, g.y + f.y < gT.y + fT.y); let run = first - last; let by = p - last.xz; let t2 = clamp(dot(by, run.xz) / max(dot(run.xz, run.xz), 1e-9), 0.0, 1.0); let low = last + run * t2;
        let bare2 = length(p - low.xz); let d2 = bare2 + ragged * smoothstep(0.45, 0.95, bare2 / radius); if (d2 < radius) { under = min(under, low.y - sqrt(radius * radius - d2 * d2)); }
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
  t.h = clamp(height - level1 - others * leaves(t), -1.5, 1.0); tracks[k] = shut1(t); }`;

export const LEAST_HOLD = 0.72; // the slope loose snow comes to rest on; everything else holds steeper
const STANDS = `// How much higher the snow stands at n than at c (t: what is stored there, was: earlier riders' relief there). That relief itself lies at rest and does not count, except where his board has taken it away on one side: there the true heights do.
fn rises(t: Track, was: f32, n: vec2<i32>) -> f32 { let u = look(n); let s = max(t.swept, u.swept); if (s <= 0.0) { return u.h - t.h; } let o = oldAt(n).x; return u.h + o * (1.0 - u.swept) - t.h - was * (1.0 - t.swept) - (1.0 - s) * (o - was); }`;
/** Where snow is too steep to stand some slides to the next cell. How steep it can stand changes from place to place, so an edge breaks in pieces. The mountain's own slope counts only a little: untouched it never moves. */
export const slumping = `${AREA}${RECT}${NOISE}${TRACK}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
@group(0) @binding(3) var small: texture_2d<f32>;
@group(0) @binding(4) var smooth1: sampler;
${oldNear(5)}
fn look(c: vec2<i32>) -> Track { if (!inside(c)) { return Track(0.0, 0.0, 0.0, 0.0); } return open1(tracks[cellOf(c)]); }
// Compared as they are stored, the edge of his floor was a cliff that is not there, and snow slid until there was a gutter along it.
${STANDS}
${MAIN}
  let here = look(c); let was = oldAt(c).x; let w = (vec2<f32>(c) + 0.5) * A.cell; var gained = 0.0; let slope = textureSampleLevel(small, smooth1, uvIn((vec2<f32>(c - A.c0) + 0.5) * A.cell), 0.0).yz;
  // Nothing here ever holds less than ${LEAST_HOLD}: where no neighbour is that steep nothing can move, and the noise is not asked. The same to the bit.
  var steep = false;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if ((x == 0 && y == 0) || !inside(c + vec2<i32>(x, y))) { continue; } let o = vec2<f32>(f32(x), f32(y)); if (abs(rises(here, was, c + vec2<i32>(x, y)) + dot(slope, o) * A.cell) > ${LEAST_HOLD - 0.0001} * A.cell * length(o)) { steep = true; } } }
  if (!steep) { let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(here); return; }
  let holds = mix(1.5, 2.4, smoothstep(-0.4, 0.4, wbLayered(w * 1.1 + 9.0, 2))); // long soft bends: finer noise drew every wall out into flutes
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if ((x == 0 && y == 0) || !inside(c + vec2<i32>(x, y))) { continue; } // over the rim of the map nothing slides: his trail goes on there, only nobody knows it yet
    let o = vec2<i32>(x, y); let there = look(c + o); let gap = A.cell * length(vec2<f32>(o)); let drop = rises(here, was, c + o) + dot(slope, vec2<f32>(o)) * A.cell; let firm = max(here.packed, there.packed); let loose = smoothstep(0.15, 0.7, max(here.loose, there.loose)) * (1.0 - firm);
    gained += sign(drop) * max(0.0, abs(drop) - mix(holds + 2.2 * firm * firm, ${LEAST_HOLD}, loose) * gap) * 0.12;
  } }
  var t = here; t.h += gained; t.loose = min(1.0, t.loose + abs(gained) * 90.0); let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(t); }`;
export const settled = `${AREA}${RECT}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
${MAIN} if (inside(c)) { let s = c & vec2<i32>(511); tracks[cellOf(c)] = spare[s.y * 512 + s.x]; } }`;

/** Fresh snow and wind-blown snow settle in the hollows and wear down the rims. R.v.x: how much has come down since this piece was last looked at. Written beside the map first (`settled` brings it back): each cell asks others up to 18 cm upwind.
 * On the wider maps the nearest cells count, and by as much less as they lie further off. */
export const burying = old => `${AREA}${RECT}${TRACK}
@group(0) @binding(1) var<storage, read_write> tracks: array<vec2<u32>>;
@group(0) @binding(2) var<storage, read_write> spare: array<vec2<u32>>;
@group(0) @binding(3) var smooth1: sampler;
${old(4)}
${STANDS}
fn look(c: vec2<i32>) -> Track { if (!inside(c)) { return Track(0.0, 0.0, 0.0, 0.0); } return open1(tracks[cellOf(c)]); }
${MAIN}
  if (!inside(c)) { return; } var t = look(c); let was = oldAt(c).x; let amount = clamp(R.v.x, 0.0, 1.0); var around = 0.0; let far = max(1.0, round(0.0234 / A.cell)); let wears = 0.0234 / (far * A.cell);
  for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785398; around += rises(t, was, c + vec2<i32>(round(vec2<f32>(cos(a), sin(a)) * far))) / 8.0; }
  // It falls evenly and settles, by the very numbers a trail is laid again with (aged, in trail.js), so it makes no difference whether he stayed or came back.
  // A drift in the lee of the wall was tried in four ways: filled up level it lay in fish scales, uneven it wound through the trail like a rope, and asked for step by step against the wind it had those steps in it.
  t.h += around * (min(0.6, amount * 2.4 * wears * wears)); if (t.h < 0.0) { t.h += min(-t.h, amount * 0.03); } else { t.h -= min(t.h, amount * t.h * 0.55); }
  t.packed = max(0.0, t.packed - amount * 1.4); t.loose = max(0.0, t.loose - amount * 1.5); let s = c & vec2<i32>(511); spare[s.y * 512 + s.x] = shut1(t); }`;

/** Mountain, wind, tracks and crumbs together: how it leans, how far it stands off the mountain, how loose it is; and its height for the light. */
export const composing = old => `${AREA}${RECT}${NOISE}${BASE}${TRACK}
${old.comb}
@group(0) @binding(1) var<storage, read> base: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> tracks: array<vec2<u32>>;
@group(0) @binding(3) var small: texture_2d<f32>;
@group(0) @binding(4) var smooth1: sampler;
@group(0) @binding(5) var clods: texture_2d<f32>;
@group(0) @binding(6) var detail: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var height: texture_storage_2d<r32float, write>;
${old(8)}
var<private> rough: f32; var<private> lies: f32; var<private> heaped: f32; var<private> theirs: f32; var<private> left1: f32; // theirs: how high earlier riders' relief stands here, left1: how much of it he left
fn added(c: vec2<i32>, p: vec2<f32>) -> f32 {
  var t = Track(0.0, 0.0, 0.0, 0.0); if (inside(c)) { t = open1(tracks[cellOf(c)]); } // beyond the edge nothing has happened yet; what is stored there belongs to the other side
  let l1 = max(0.0, log2(A.cell / 0.001074)); let l2 = max(0.0, log2(A.cell / 0.00042));
  let o = oldAt(c); theirs = o.x; left1 = leaves(t); lies = max(t.loose, o.y * left1) - select(0.0, max(t.packed, t.swept), A.coarse > 0.0); // on the wider maps less than 0: his own track, for the picture (look.js)
  if (A.coarse <= 0.0 && t.swept > 0.6 && t.loose > 0.8 && t.h < 0.02) { lies = -1.0 - 15.0 * (t.loose - 0.8); t.loose = 0.08; } // swept and rough at once: an edge has scratched the ice here, -1 to -4 for how much (scratch.js). Below 0, so that where the ice ends no broken snow lies in it: that was a row of grit
  return t.h + theirs * left1 + max(max(t.loose, heaped * min(lies, 1.0)), rough * (1.0 - t.packed)) * ((textureSampleLevel(clods, smooth1, p / 1.1 + A.clod.xy, l1).r - 0.14) * 0.032 + (textureSampleLevel(clods, smooth1, p / 0.43 + A.clod.zw, l2).r - 0.14) * 0.013);
}
${MAIN}
  let p = (vec2<f32>(c - A.c0) + 0.5) * A.cell; let bed = bedAt(c); let own = textureSampleLevel(small, smooth1, uvIn(p), 0.0); let g = A.cell;
  heaped = mix(0.08, 0.6, clamp(bed.wild * 2.0, 0.0, 1.0)); // on a run the crumbs come point by point (wbCrumbs in look.js)
  rough = mix(0.3, 1.0, clamp(bed.wild * 2.0, 0.0, 1.0)) * 0.30 * smoothstep(0.12, 0.55, wbLayered((vec2<f32>(c) + 0.5) * g * 0.75 + 5.0, 2));
  // On the wider maps what earlier riders left stays out of the slopes and, on a run, out of the height as well: the eye's ray goes down into their own pictures there (wbMeets in look.js).
  // How much of it still stands is asked once, here: asked at every neighbour the rim of his floor, where it ends, was a cliff in the slopes, a dashed line all along his trail.
  let here = added(c, p); let lies1 = lies; let left0 = left1; let gone = select(0.0, 1.0, A.coarse > 0.0) * left1; let theirs1 = gone * theirs; let l = added(c - vec2<i32>(1, 0), p - vec2<f32>(g, 0.0)) - gone * theirs; let r = added(c + vec2<i32>(1, 0), p + vec2<f32>(g, 0.0)) - gone * theirs; let d = added(c - vec2<i32>(0, 1), p - vec2<f32>(0.0, g)) - gone * theirs; let u = added(c + vec2<i32>(0, 1), p + vec2<f32>(0.0, g)) - gone * theirs;
  // Where skis have been, his or theirs, nothing of the groomer's ribs is left: on the near map that is less than 0 too, a quarter at most (wbLook draws the ribs).
  var lies2 = lies1; if (A.coarse == 0.0 && bed.wild < 0.5) { lies2 = lies1 - 0.25 * (1.0 - combAt(c) * left0) * (1.0 - smoothstep(0.0, 0.08, lies1)); }
  textureStore(detail, wrap(c), vec4<f32>(bed.slope + own.yz + vec2<f32>(r - l, u - d) / (2.0 * g), own.x + here - theirs1 * (1.0 - smoothstep(0.3, 0.8, bed.wild)), lies2)); textureStore(height, wrap(c), vec4<f32>(bed.h + own.x + here, 0.0, 0.0, 0.0)); }`;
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
// The same for how much sky is seen: beyond the rim lies what belongs to the other end of the map, many metres higher where he rides downhill. Every strip of the middle map was laid a fifth too dark there, in steps one could count at speed.
fn roundAbout(q: vec2<f32>, reach: f32, most: vec2<f32>) -> f32 {
  let rim = vec2<f32>(2.0 * reach + A.cell); if (A.c > 0.0 && (any(q < rim) || any(q > most - rim))) { return textureSampleLevel(around, smooth1, vec2<f32>(A.a, A.b) + q * A.c, max(0.0, log2(reach * A.c * f32(textureDimensions(around).x)))).r; }
  let at = clamp(q, vec2<f32>(0.0), most); return heightAt(at, reach) + sharper(at, reach);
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
    for (var j = 0; j < 6; j++) { let rise = roundAbout(p + way * far, far * 0.3, most) - here; horizon = max(horizon, rise / sqrt(rise * rise + far * far)); far *= 2.15; }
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
