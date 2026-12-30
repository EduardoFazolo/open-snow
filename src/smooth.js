import { Matrix4 } from 'three/webgpu';
// The smoothing over time (src/taau.js), on the graphics chip's own terms. The scene is painted in fewer points than the screen has dots, each picture a little beside the last one. What is known of every dot
// of the screen is kept, moved along with the world, and *put right* by the points painted now: what it should have shown there and did not is added to it. It is never mixed with their coarse colours, so detail
// finer than a point stays, also in full ride, and grows with every picture until it is as good as a scene painted in all dots. How it was found and measured: docs/HOW.md, "Sharp while riding".
// It runs in squares of 16 x 16 dots that share what they have read: first the points and the past are fetched, then every point is compared with the past, then with its neighbours, and last come the dots.
// Where one thing ends before another that moves differently, a dot must not learn from a neighbour that shows the other one. The scene is painted with four looks a point (src/looks.js), so every such dot has looks of
// its own. The squares only write down which dots these are; a second step (edgeCode) does them, all at once and nothing else, or every quick dot of a square would wait for its slow ones.
const PHASES = 32;
/** How large the squares are: dots each way, points of the scene (its own and one more on each side), and dots of the past (its own, those of the points round it, and three more on each side). The first serves scenes painted in up to 0.6 of the screen's dots each way, the second any. */
const kinds = [{ dots: 16, side: 12, past: 28 }, { dots: 8, side: 10, past: 18 }], kindFor = share => (Math.ceil(15 * share - 1e-6) + 3 <= kinds[0].side ? 0 : 1);
/** The memory one square needs on the chip, in bytes. Every chip allows 16384; without half-size numbers (many cards of before 2019) the large square needs more, and a program that asks for too much draws nothing at all. */
export const room = (half, { dots, side, past }) => (past * past + 5 * side * side) * (half ? 8 : 16) + side * side * 12 + (dots * dots) / 8, sizes = kinds;
/** What both ways of smoothing begin with (the other: src/smooth-plain.js). */
export const eye = `
struct Eye { still: mat4x4<f32>, seen: mat4x4<f32>, jitter: vec2<f32>, nearFar: vec2<f32>, limits: vec4<f32>, tune: vec4<f32>, doubt: vec4<f32>, edges: vec4<f32>, curve: array<vec4<f32>, ${4 * PHASES + 4}> }
@group(0) @binding(0) var<uniform> E: Eye; // still: from where something is to be seen now to where it was; seen: from where it was to be seen to how far off that is now; limits: how quickly it is forgotten while it grows, depth that is another thing, depth that is an edge, -
@group(0) @binding(1) var moved: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var colour: texture_2d<f32>;
@group(0) @binding(4) var depthWas: texture_depth_2d;
@group(0) @binding(5) var before: texture_2d<f32>; // a: four times the pictures that are known of a dot, and behind the point how uneven it is there
@group(0) @binding(6) var edge_: sampler;
const PHASES = ${PHASES}.0;`;
export const basics = `
fn most3(v: vec3<f32>) -> f32 { return max(max(v.x, v.y), v.z); }
fn sound(v: vec3<f32>) -> vec3<f32> { return select(vec3<f32>(0.0), min(v, vec3<f32>(65504.0)), v > vec3<f32>(0.0)); }
fn tone(v: vec3<f32>) -> vec3<f32> { return v / (1.0 + most3(v)); } // all sums are done between 0 and 1, or one sparkle outweighs everything round it
fn back(v: vec3<f32>) -> vec3<f32> { return v / max(1.0 - most3(v), 0.0005); }
// The past outside of what the square holds: five smooth reads.
fn pastFar(p: vec2<f32>, wide: vec2<f32>) -> vec4<f32> {
  let s = E.tune.x; let c0 = floor(p - 0.5) + 0.5; let f = p - c0; let g = 1.0 - f; let w0 = s * f * g * g; let w3 = s * g * f * f; let w12 = 1.0 - w0 - w3; let w2 = f * (-s + f * ((2.0 * s + 3.0) - (s + 2.0) * f));
  let a0 = (c0 - 1.0) / wide; let a1 = (c0 + w2 / w12) / wide; let a3 = (c0 + 2.0) / wide; let k0 = w12.x * w0.y; let k1 = w0.x * w12.y; let k2 = w12.x * w12.y; let k3 = w3.x * w12.y; let k4 = w12.x * w3.y;
  return vec4<f32>(max((tone(textureSampleLevel(before, edge_, vec2<f32>(a1.x, a0.y), 0.0).rgb) * k0 + tone(textureSampleLevel(before, edge_, vec2<f32>(a0.x, a1.y), 0.0).rgb) * k1 + tone(textureSampleLevel(before, edge_, a1, 0.0).rgb) * k2 + tone(textureSampleLevel(before, edge_, vec2<f32>(a3.x, a1.y), 0.0).rgb) * k3 + tone(textureSampleLevel(before, edge_, vec2<f32>(a1.x, a3.y), 0.0).rgb) * k4) / (k0 + k1 + k2 + k3 + k4), vec3<f32>(0.0)), textureLoad(before, vec2<i32>(p), 0).a);
}
// How far a painted point has moved since the last picture. Where the world stands still that follows from its depth and the two views, to a thousandth of a dot; the written motion has only 11 bits, and those errors add up from picture to picture until the grain of the snow is gone.
fn way(q: vec2<i32>, uv: vec2<f32>, d: f32, size: vec2<f32>) -> vec2<f32> { return wayOf(textureLoad(moved, q, 0).xy * vec2<f32>(0.5, -0.5), uv, d, size); }
var<private> own: bool; // does what wayOf was asked for last move by itself
fn wayOf(told: vec2<f32>, uv: vec2<f32>, d: f32, size: vec2<f32>) -> vec2<f32> {
  let w = E.still * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let exact = uv - (w.xy / w.w * vec2<f32>(0.5, -0.5) + 0.5);
  own = length((told - exact) * size) >= 0.15 + 0.01 * length(told * size); return select(exact, told, own);
}

// What src/looks.js wrote into the last two bits of how deep a point is: 1 something in it moves by itself, 2 an edge runs through it.
fn goes(d: f32) -> bool { return (bitcast<u32>(d) & 1u) == 1u; }
// The nearest thing among the four points round a place, a picture ago: a thin pole is easily missed by one of them, and its colour stayed behind as if it belonged to the snow.
var<private> gone1: bool; // did one of them move by itself
fn frontAt(p: vec2<f32>) -> f32 {
  let n = vec2<i32>(textureDimensions(depthWas)) - 1; let c = vec2<i32>(floor(p * vec2<f32>(n + 1) - 0.5)); let a = clamp(c, vec2<i32>(0), n); let b = clamp(c + 1, vec2<i32>(0), n);
  let d = vec4<f32>(textureLoad(depthWas, a, 0), textureLoad(depthWas, vec2<i32>(b.x, a.y), 0), textureLoad(depthWas, vec2<i32>(a.x, b.y), 0), textureLoad(depthWas, b, 0));
  let u = clamp(c - 1, vec2<i32>(0), n); let v = clamp(c + 2, vec2<i32>(0), n); // the past is read three dots round a place: what goes by itself must be further away than that
  let e = vec4<f32>(textureLoad(depthWas, u, 0), textureLoad(depthWas, vec2<i32>(v.x, u.y), 0), textureLoad(depthWas, vec2<i32>(u.x, v.y), 0), textureLoad(depthWas, v, 0));
  gone1 = any(((bitcast<vec4<u32>>(d) | bitcast<vec4<u32>>(e)) & vec4<u32>(1u)) == vec4<u32>(1u)); return max(max(d.x, d.y), max(d.z, d.w));
}
fn depthAt(p: vec2<f32>) -> f32 { let n = vec2<f32>(textureDimensions(depthWas)); return textureLoad(depthWas, vec2<i32>(clamp(floor(p * n), vec2<f32>(0.0), n - 1.0)), 0); }
`;
// Small sums are written out, one line for each place: the browser hands every loop on as one without an end, and asks at every number out of a list whether it lies in the list. Written out, a picture's smoothing takes an eighth less.
const RING = [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => [x, y])), add = n => (n < 0 ? ` - ${-n}` : ` + ${n}`), rows = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(' ');
const points = (all, own, f) => (own >= all ? `if (k < ${all}u) { ${f('k')} }` : `for (var i = k; i < ${all}u; i += ${own}u) { ${f('i')} }`); // every one of the `own` that work together takes its share of `all`
export const code = (half, { dots, side, past } = kinds[1]) => `${half ? 'enable f16;' : ''}
${eye}@group(0) @binding(7) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> todo: array<u32>; // the squares an edge runs through: which one, and a bit for each of its dots
@group(0) @binding(12) var edges: texture_2d<f32>; // 1: an edge runs through this point
@group(0) @binding(13) var shades: texture_2d<f32>; // the shade on the ground (src/shades.js); z: over a quarter where a shadow has run on since the last picture
@group(0) @binding(14) var shadesWas: texture_2d<f32>; // the same a picture ago
@group(1) @binding(0) var<storage, read_write> count: array<atomic<u32>, 3>; // how many they are
alias H = ${half ? 'f16' : 'f32'}; alias V = vec3<H>; alias C = vec4<H>;
const SIDE = ${side}; const PAST = ${past}; const POINTS = ${side * side}u;
var<workgroup> pastHere: array<C, ${past * past}>; // the picture so far where this square was, pressed together
var<workgroup> shown: array<C, ${side * side}>; // what was painted, pressed together (tone); a: 0 where the point rests, 1 where not, down to 0.6 where it is a lamp's picture in a wet road (src/snow/asphalt.js) or his shadow ran over the snow
var<workgroup> wrong: array<C, ${side * side}>; // how far the picture so far was off there
var<workgroup> shownDepth: array<f32, ${side * side}>;
var<workgroup> went: array<vec2<f32>, ${side * side}>; // how far it moved since the last picture
var<workgroup> low: array<C, ${side * side}>; // between what a dot may lie there; a: how uneven it is
var<workgroup> high: array<C, ${side * side}>; // a: how much of what was known still holds, 0 where the place was hidden
var<workgroup> edged: array<atomic<u32>, ${(dots * dots) / 32}>; // its dots at an edge
var<workgroup> light: array<C, ${side * side}>; // by how much the light there has changed; a: 1 where an edge runs through the point or beside it, -1 where something else stood in front of it a picture ago
${basics}// The past between its dots, from six of them each way. That loses next to nothing, however often it is done: a wave of four dots keeps 99 % each time instead of 94 %, and forty pictures later that is all or nothing.
// Where little is known a shorter curve (the second half of the table), or the long one draws combs. a: what is known there.
fn pastOf(p: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) -> vec4<f32> {
  let c = floor(p - 0.5); let q = vec2<i32>(c) - 2 - origin; if (any(q < vec2<i32>(0)) || any(q > vec2<i32>(PAST - 6))) { return pastFar(p, wide); }
  let n = vec2<i32>(p) - origin; let known = abs(f32(pastHere[n.y * PAST + n.x].a));
  let f = (p - 0.5 - c) * ${PHASES}.0; let i = vec2<i32>(f); let t = f - vec2<f32>(i); let j = i * 2 + select(0, ${2 * PHASES + 2}, known < E.limits.w);
  let xa = mix(E.curve[j.x], E.curve[j.x + 2], t.x); let xb = mix(E.curve[j.x + 1], E.curve[j.x + 3], t.x).xy; let ya = mix(E.curve[j.y], E.curve[j.y + 2], t.y); let yb = mix(E.curve[j.y + 1], E.curve[j.y + 3], t.y).xy;
  var sum = vec3<f32>(0.0); let o = u32(q.y * PAST + q.x);
  ${rows(6, y => `sum += ${['ya.x', 'ya.y', 'ya.z', 'ya.w', 'yb.x', 'yb.y'][y]} * (${[0, 1, 2, 3, 4, 5].map(x => `vec3<f32>(pastHere[o + ${y * past + x}u].rgb) * ${['xa.x', 'xa.y', 'xa.z', 'xa.w', 'xb.x', 'xb.y'][x]}`).join(' + ')});`)}
  return vec4<f32>(max(sum, vec3<f32>(0.0)), known);
}

// For comparing, four points each way are enough: what is lost here is not carried on from picture to picture.
fn pastFour(p: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) -> vec3<f32> {
  let c = floor(p - 0.5); let q = vec2<i32>(c) - 1 - origin; if (any(q < vec2<i32>(0)) || any(q > vec2<i32>(PAST - 4))) { return pastFar(p, wide).rgb; }
  let s = E.tune.x; let f = p - 0.5 - c; let g = 1.0 - f; let w0 = s * f * g * g; let w3 = s * g * f * f; let w2 = f * (-s + f * ((2.0 * s + 3.0) - (s + 2.0) * f)); let w1 = 1.0 - w0 - w2 - w3; var sum = vec3<f32>(0.0); let o = u32(q.y * PAST + q.x);
  ${rows(4, y => `sum += w${y}.y * (${[0, 1, 2, 3].map(x => `vec3<f32>(pastHere[o + ${y * past + x}u].rgb) * w${x}.x`).join(' + ')});`)}
  return max(sum, vec3<f32>(0.0));
}

// How much of a shadow has come or gone here since the last picture, 0..1. A shadow does not run along with the snow it lies on. Whatever throws one that moves says so (z), and then it is enough to look what lay on this place a picture ago:
// people, cars, chairs and cabins need nothing of their own for it. Not between what the four points round it had: it has moved.
fn ranOn(q: vec2<i32>, was: vec2<f32>) -> f32 {
  let s = textureLoad(shades, q, 0); if (s.z < 0.05) { return 0.0; } let told = clamp(s.z * 1.3333 - 0.3333, 0.0, 1.0);
  if (told > 0.99 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { return told; }
  let x = textureGather(0, shadesWas, edge_, was); let hi = max(max(x.x, x.y), max(x.z, x.w)); let lo = min(min(x.x, x.y), min(x.z, x.w)); return max(told, smoothstep(0.05, 0.3, max(s.x - hi, lo - s.x)));
}

// A point and the eight round it: does an edge run here, was the place to be seen a picture ago, between which colours it lies, and whether the light has changed.
fn compare(i: i32, q: vec2<i32>, size: vec2<f32>) {
  var near1 = -1.0; var far1 = 2.0; var nearest = i; var farthest = i; var mover = -1; var lies = -1; // reversed: the nearest is the largest
  ${RING.map(([x, y]) => `{ let o = i${add(y * side + x)}; let d = shownDepth[o]; if (d > near1) { near1 = d; nearest = o; } if (d < far1) { far1 = d; farthest = o; } let bits = bitcast<u32>(d) & 3u; if (bits == 3u) { mover = o; } if ((bits & 1u) == 0u) { lies = o; } }`).join('\n  ')}
  // It is an edge only where the two move apart: far trees before a mountain, or anything while he stands, are a picture like any other.
  // Something that moves by itself is one thing and what it stands on another, however near they lie: the snow behind a skier's legs is a few metres further off, and that is nothing at fifty.
  var apart = near1 >= far1 * 1.25 && length((went[nearest] - went[farthest]) * vec2<f32>(textureDimensions(before))) > E.edges.x;
  if (mover >= 0 && lies >= 0) { apart = apart || length((went[mover] - went[lies]) * vec2<f32>(textureDimensions(before))) > E.edges.x; }
  low[i] = C(0.0); high[i] = C(1.0); let gone = light[i].a < 0.0; let left = light[i].a < -1.5; if (apart || light[i].a > 0.5) { light[i] = C(0.0, 0.0, 0.0, 1.0); return; }
  // Counted from the point itself, so that half the digits are enough.
  let own = shown[i].rgb; var one = V(0.0); var two = V(0.0); var lo = V(2.0); var hi = V(-2.0); var taps = H(0.0); var off1 = V(0.0); var off2 = V(0.0); var all1 = H(0.0); var all2 = H(0.0);
  // Those that rest were not painted and do not count.
  ${RING.map(([x, y]) => `{ let o = i${add(y * side + x)}; let c = shown[o]; if (c.a > 0.5) { let v = c.rgb - own; one += v; two += v * v; lo = min(lo, c.rgb); hi = max(hi, c.rgb); taps += 1.0; }
    let r = wrong[o]; let w = H(${['1.0', '0.607', '0.368'][Math.abs(x) + Math.abs(y)]}) * r.a; let v = r.rgb * w; off1 += v; off2 += v * r.rgb; all1 += w; all2 += w * w; }`).join('\n  ')}
  let go = went[i]; let uv = (vec2<f32>(q) + 0.5 + E.jitter) / size; let was = uv - go;
  let sizeWas = vec2<f32>(textureDimensions(depthWas)); let there = vec2<i32>(clamp(floor(was * sizeWas), vec2<f32>(0.0), sizeWas - 1.0)); // the scene may have been painted in fewer points then, or in more
  let depth1 = textureLoad(depthWas, there, 0); let b = E.seen * vec4<f32>(was.x * 2.0 - 1.0, 1.0 - was.y * 2.0, depth1, 1.0); let z = b.z / b.w;
  let expected = ((E.nearFar.x + z) * E.nearFar.y) / ((E.nearFar.y - E.nearFar.x) * z); let nearer = 1.0 - near1; var hidden = nearer - expected > E.limits.y;
  if (hidden) { // what travels with the camera is still the same thing: where it would have come from as a part of the world says nothing
    let n = nearest - i + SIDE + 1; let e = (vec2<f32>(q + vec2<i32>(n % SIDE, n / SIDE) - 1) + 0.5) / size; let f = E.still * vec4<f32>(e.x * 2.0 - 1.0, 1.0 - e.y * 2.0, near1, 1.0);
    hidden = !(length((e - (f.xy / f.w * vec2<f32>(0.5, -0.5) + 0.5) - go) * size) > 1.5) || nearer - (1.0 - depth1) > max((1.0 - nearer) * 0.04, E.limits.y);
  }
  hidden = hidden || gone; let kept = (near1 - far1 > E.limits.z && length(go * size) < 0.35 && !left) || !hidden;
  let n = max(taps, H(1.0)); let m1 = one / n; let mean = vec3<f32>(own + m1); let spread = sqrt(max(two / n - m1 * m1, V(0.0))); var uneven = min(f32(spread.g) / max(mean.g * (1.0 - most3(mean)), 1e-4), 1.0);
  let give = spread * H(E.tune.w) + H(E.doubt.w); if (taps < 0.5) { lo = V(0.0); hi = V(1.0); }
  // By how much this place has grown since: what one saw then of a point is spread over more of them now.
  let gx = (went[i + 1] - went[i - 1]) * size.x * 0.5; let gy = (went[i + SIDE] - went[i - SIDE]) * size.y * 0.5; var holds = pow(clamp((1.0 - gx.x) * (1.0 - gy.y) - gx.y * gy.x, 0.3, 1.0), E.limits.x);
  var other = V(0.0);
  if (all1 > 0.0) { // all of them off in the same way: the light has changed there (a shadow passes), and not only the grain
    let m = off1 / all1; let scatter = max(off2 / all1 - m * m, V(0.0)); let sure = f32(dot(abs(m), V(1.0))) / (sqrt(f32(dot(scatter, V(1.0)) * 3.0 * all2 / (all1 * all1))) + E.doubt.w);
    let changed = smoothstep(E.doubt.x, E.doubt.y, sure); other = m * H(changed); holds *= 1.0 - changed * E.doubt.z;
  }
  // A lamp in the wet road does not run along with the road, nor his shadow with the snow: what was known of that place a picture ago says little now. Kept as for snow, it left a tail of old light, and a mesh of dots that were hit and dots that were not.
  if (shown[i].a > 0.5 && shown[i].a < 0.99) { let mirror = (1.0 - f32(shown[i].a)) * 2.5; holds *= 1.0 - 0.9 * mirror; uneven = max(uneven, mirror); }
  holds *= 1.0 - E.edges.z;
  low[i] = C(lo - give, H(uneven)); high[i] = C(hi + give, H(select(0.0, max(holds, 0.001), kept))); light[i] = C(other, 0.0);
}

// One dot of the screen that no edge comes near.
fn plainDot(dot1: vec2<u32>, corner: vec2<i32>, origin: vec2<i32>, uv: vec2<f32>, at: vec2<f32>, size: vec2<f32>, wide: vec2<f32>, mid: i32, from1: vec2<f32>) {
  let lo = vec4<f32>(low[mid]); let hi = vec4<f32>(high[mid]); let new_ = vec4<f32>(light[mid]);
  // The four points round this dot. How far it has moved is worked out for this very place between them: the way of a neighbour, a thousandth too long, once pushed all detail a third of a dot outwards.
  let sx = select(-1, 1, from1.x > 0.0); let sy = select(-SIDE, SIDE, from1.y > 0.0); let part = min(abs(from1), vec2<f32>(1.0)); let four = vec4<i32>(mid, mid + sx, mid + sy, mid + sy + sx);
  let go = mix(mix(went[four.x], went[four.y], part.x), mix(went[four.z], went[four.w], part.x), part.y); let holds = hi.a; let was = uv - go;
  if (holds <= 0.0 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { // seen for the first time: nothing but the points painted now
    var sum = vec3<f32>(0.0); var weight = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let c = vec4<f32>(shown[mid + y * SIDE + x]); let off = from1 - vec2<f32>(f32(x), f32(y)); let taper = max(1.0 - dot(off, off) * 0.25, 0.0); let w = taper * taper * taper * taper * c.a; sum += c.rgb * w; weight += w; } }
    var now = vec3<f32>(shown[mid].rgb); if (weight <= 0.00001 && shown[mid].a < 0.5) { now = pastOf(was * wide, wide, origin).rgb; /* everything here rests: the picture so far is all there is, or a black dot flashes up */ } else if (weight > 0.00001) { now = clamp(sum / weight, max(lo.rgb, vec3<f32>(0.0)), hi.rgb); }
    textureStore(into, vec2<i32>(dot1), vec4<f32>(back(now), 1.0 + sqrt(lo.a) * 0.98)); return;
  }
  // What is known of this place: the picture so far, moved here. It is put right by what the points painted now say it should have shown there: not by laying their coarse colours over it.
  let old = pastOf(was * wide, wide, origin); let unevenWas = fract(old.a) / 0.98; let uneven = max(lo.a, unevenWas * unevenWas * 0.94);
  // A point speaks for the dot it hits and hardly for those beside it, or detail would be lost. But where little is known, as on the snow that rushes towards him and grows with every picture, it has to speak for all of them: else the dots that were hit stand among the others as little squares.
  let o2 = vec4<f32>(part, 1.0 - part) * (wide / size).xyxy; let w1 = exp(o2 * o2 * -mix(0.7, E.tune.y, smoothstep(0.5, 2.0, floor(old.a) * 0.25 * holds)));
  let near2 = vec4<f32>(w1.x * w1.y, w1.z * w1.y, w1.x * w1.w, w1.z * w1.w); var fix = vec3<f32>(0.0); var close = 0.0;
  // A point that something else hid a picture ago has no past of its own: then it is compared with what is known of this dot.
  ${['x', 'y', 'z', 'w'].map(c => `{ let o = four.${c}; let s = shown[o]; if (s.a >= 0.5) { let e = wrong[o]; var r = vec3<f32>(e.rgb); if (e.a < 0.5) { r = vec3<f32>(s.rgb) - old.rgb; } fix += r * near2.${c}; close += near2.${c}; } }`).join('\n  ')}
  let known = min(floor(old.a) * 0.25 * holds + close, max(E.tune.z, 15.0 / (1.0 + length(go * wide)))); let out = clamp(old.rgb + new_.rgb + (fix - new_.rgb * close) / max(known, close + 0.0001), lo.rgb, hi.rgb);
  textureStore(into, vec2<i32>(dot1), vec4<f32>(back(clamp(out, vec3<f32>(0.0), vec3<f32>(0.9995))), max(floor(known * 4.0 + 0.5) + sqrt(uneven) * 0.98, 0.01)));
}

// How far the picture so far was off at a point.
fn judge(i: u32, corner: vec2<i32>, last: vec2<i32>, size: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) {
  wrong[i] = C(0.0); if (shown[i].a < 0.5 || light[i].a > 0.5) { return; } // where an edge runs through it, each dot has a look of its own
  let q = clamp(corner + vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)), vec2<i32>(0), last); let was = (vec2<f32>(q) + 0.5 + E.jitter) / size - went[i];
  if (any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { return; }
  let o = vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)); let a = max(o - 1, vec2<i32>(0)); let b = min(o + 1, vec2<i32>(SIDE - 1)); let ya = a.y * SIDE; let ym = o.y * SIDE; let yb = b.y * SIDE;
  let near1 = max(max(max(max(shownDepth[ya + a.x], shownDepth[ya + o.x]), max(shownDepth[ya + b.x], shownDepth[ym + a.x])), max(max(shownDepth[ym + o.x], shownDepth[ym + b.x]), max(shownDepth[yb + a.x], shownDepth[yb + o.x]))), shownDepth[yb + b.x]);
  let then = frontAt(was); if (gone1 && !goes(shownDepth[i])) { light[i].a = -2.0; return; } if (then > near1 * 1.25) { light[i].a = -1.0; return; } // something stood in front there a picture ago that has gone on: how far the past was off says nothing, and what it said once stood beside everything that moves as white and dark specks
  wrong[i] = C(vec4<f32>(vec3<f32>(shown[i].rgb) - pastFour(was * wide, wide, origin), 1.0));
}

@compute @workgroup_size(${dots}, ${dots})
fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) tile: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  let size = vec2<f32>(textureDimensions(colour)); let wide = vec2<f32>(textureDimensions(before)); let last = vec2<i32>(size) - 1; let ratio = size / wide;
  let corner = vec2<i32>(round((vec2<f32>(tile.xy * ${dots}u) + 0.5) * ratio - (0.5 + E.jitter))) - 1;
  ${points(side * side, dots * dots, i => `let i = ${i};
    let q = clamp(corner + vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)), vec2<i32>(0), last); let c = textureLoad(colour, q, 0); let d = textureLoad(depth, q, 0); let told = textureLoad(moved, q, 0); light[i] = C(0.0, 0.0, 0.0, H(textureLoad(edges, q, 0).r)); shownDepth[i] = d; went[i] = wayOf(told.xy * vec2<f32>(0.5, -0.5), (vec2<f32>(q) + 0.5 + E.jitter) / size, d, size);
    if (c.a <= -0.5) { shown[i] = C(0.0); } else { shown[i] = C(vec4<f32>(tone(sound(c.rgb)), select(1.0 - 0.4 * ranOn(q, (vec2<f32>(q) + 0.5 + E.jitter) / size - went[i]), 1.0 - clamp(c.a - 1.0, 0.0, 0.4), c.a < 1.6))); }`)}
  let middle = clamp(vec2<i32>((vec2<f32>(tile.xy * ${dots}u) + ${dots / 2}.0) * ratio), vec2<i32>(0), last); let origin = vec2<i32>(round(vec2<f32>(tile.xy * ${dots}u) + ${dots / 2}.0 - textureLoad(moved, middle, 0).xy * vec2<f32>(0.5, -0.5) * wide)) - PAST / 2; let edge = vec2<i32>(wide) - 1;
  ${rows(Math.ceil((past * past) / (dots * dots)), n => { const all = Math.min(past * past - n * dots * dots, dots * dots), one = `let i = k + ${n * dots * dots}u; let c = textureLoad(before, clamp(origin + vec2<i32>(i32(i % ${past}u), i32(i / ${past}u)), vec2<i32>(0), edge), 0); pastHere[i] = C(vec4<f32>(tone(c.rgb), c.a));`; return all < dots * dots ? `if (k < ${all}u) { ${one} }` : `{ ${one} }`; })}
  workgroupBarrier();
  ${points(side * side, dots * dots, i => `judge(${i}, corner, last, size, wide, origin);`)}
  workgroupBarrier();
  ${points((side - 2) ** 2, dots * dots, i => `let o = vec2<i32>(i32(${i} % ${side - 2}u), i32(${i} / ${side - 2}u)) + 1; compare(o.y * SIDE + o.x, clamp(corner + o, vec2<i32>(0), last), size);`)}
  workgroupBarrier();
  let uv = (vec2<f32>(id.xy) + 0.5) / wide; let at = uv * size; let here = vec2<i32>(round(at - (0.5 + E.jitter))); let home = clamp(here - corner, vec2<i32>(1), vec2<i32>(SIDE - 2)); let mid = home.y * SIDE + home.x;
  if (all(uv < vec2<f32>(1.0))) { if (light[mid].a > 0.5) { atomicOr(&edged[k >> 5u], 1u << (k & 31u)); } else { plainDot(id.xy, corner, origin, uv, at, size, wide, mid, at - (vec2<f32>(here) + 0.5 + E.jitter)); } }
  workgroupBarrier();
  if (k == 0u) {
    var any_ = 0u; for (var i = 0u; i < ${(dots * dots) / 32}u; i++) { any_ |= atomicLoad(&edged[i]); }
    if (any_ != 0u) { let slot = atomicAdd(&count[0], 1u) * ${(dots * dots) / 32 + 1}u; todo[slot] = tile.x | (tile.y << 16u); for (var i = 0u; i < ${(dots * dots) / 32}u; i++) { todo[slot + 1u + i] = atomicLoad(&edged[i]); } }
  }
}`;

/** The dots at an edge. The nine looks round each say what stands in front there and how it moves, between which colours the dot lies, and what it shows now, each by how near it is; and it keeps only a past that was the same thing. */
export const edgeRoom = (half, { dots }) => (dots + 4) ** 2 * (half ? 16 : 28); // bytes on the chip for one square
export const edgeCode = (half, { dots } = kinds[1], row = dots + 4) => `${half ? 'enable f16;' : ''}
${eye}@group(0) @binding(7) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var<storage, read_write> todo: array<u32>;
@group(0) @binding(9) var colour4: texture_multisampled_2d<f32>; // what lies at four places inside of each point (src/looks.js)
@group(0) @binding(10) var depth4: texture_depth_multisampled_2d; @group(0) @binding(11) var moved4: texture_multisampled_2d<f32>;
${basics}const CAP = 8.0; const LEAST = 1.5; const PACE = 60.0; const GROW = 2.0; const SAME = 1.12; const WIDE = 2.0; const GIVE = 1.25; const APART = 1.3; const PLAY = 0.3; const BROAD = 0.5; 
// Was the same thing to be seen there a picture ago? d: how near it is now. 0: no; else how much of what was known still holds, for what comes nearer was smaller then, and known more coarsely.
fn sameAt(p: vec2<f32>, d: f32) -> f32 {
  let n = vec2<i32>(textureDimensions(depthWas)); let c = vec2<i32>(floor(p * vec2<f32>(n) - 0.5));
  for (var i = 0; i < 4; i++) {
    let q = clamp(c + vec2<i32>(i & 1, i >> 1u), vec2<i32>(0), n - 1); let was = textureLoad(depthWas, q, 0); if (max(was, d) < 0.00002) { return 1.0; } if (goes(was) && !goes(d)) { return 0.0; } // it stood there and has gone on
    let e = (vec2<f32>(q) + 0.5) / vec2<f32>(n); let b = E.seen * vec4<f32>(e.x * 2.0 - 1.0, 1.0 - e.y * 2.0, was, 1.0); let z = b.z / b.w; let now = 1.0 - ((E.nearFar.x + z) * E.nearFar.y) / ((E.nearFar.y - E.nearFar.x) * z);
    if ((now < d * SAME + 0.000002 && d < now * SAME + 0.000002) || (was < d * SAME && d < was * SAME)) { return min(pow(was / d, GROW), 1.0); }
  }
  return 0.0;
}
alias H = ${half ? 'f16' : 'f32'};
// The look nearest to each dot of this square and to the two rows round it, fetched once: every dot beside it asks for the same. Its colour, pressed together (tone; a: 0 where the point rests), how near it is, and where it lies, counted from the middle of the dot, in dots.
const ROW = ${row}; var<workgroup> tints: array<vec4<H>, ${row * row}>; var<workgroup> depths: array<f32, ${row * row}>; var<workgroup> aside: array<vec2<H>, ${row * row}>;
fn lookOf(p: vec2<f32>, last: vec2<i32>) -> vec3<i32> { let c = p - E.jitter; let h = floor(c); let f = c - h; return vec3<i32>(clamp(vec2<i32>(h), vec2<i32>(0), last), select(0, 1, f.x > 0.5) + select(0, 2, f.y > 0.5)); } // the look nearest to a place
const LOOKS = array<vec2<f32>, 4>(vec2<f32>(-0.125, -0.375), vec2<f32>(0.375, -0.125), vec2<f32>(-0.375, 0.125), vec2<f32>(0.125, 0.375)); // where, counted from its middle
@compute @workgroup_size(${dots}, ${dots})
fn main(@builtin(workgroup_id) one: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  // The k-th of the marked dots of this square.
  let slot = one.x * ${(dots * dots) / 32 + 1}u; let tile = todo[slot]; let size = vec2<f32>(textureDimensions(colour)); let wide = vec2<f32>(textureDimensions(before)); let last = vec2<i32>(size) - 1; let ratio = size / wide;
  let first = vec2<f32>(vec2<u32>(tile & 65535u, tile >> 16u) * ${dots}u) - 1.5;
  for (var j = k; j < ${row * row}u; j += ${dots * dots}u) {
    let p = (first + vec2<f32>(f32(j % ${row}u), f32(j / ${row}u))) * ratio; let l = lookOf(p, last); let c = textureLoad(colour4, l.xy, l.z); let d = textureLoad(depth4, l.xy, l.z); var self1 = 0u;
    if (goes(textureLoad(depth, l.xy, 0))) { let told = wayOf(textureLoad(moved4, l.xy, l.z).xy * vec2<f32>(0.5, -0.5), (vec2<f32>(l.xy) + 0.5 + E.jitter) / size, d, size); if (own) { self1 = 1u; } }
    depths[j] = bitcast<f32>((bitcast<u32>(d) & ~1u) | self1);
    tints[j] = vec4<H>(vec4<f32>(tone(sound(c.rgb)), select(0.0, 1.0, c.a > -0.5))); aside[j] = vec2<H>((vec2<f32>(l.xy) + 0.5 + E.jitter + LOOKS[l.z] - p) / ratio);
  }
  workgroupBarrier();
  var left = k; var i = 0u; var word = 0u;
  for (; i < ${(dots * dots) / 32}u; i++) { word = todo[slot + 1u + i]; let n = countOneBits(word); if (left < n) { break; } left -= n; } if (i == ${(dots * dots) / 32}u) { return; }
  var bit = 0u; for (var s = 16u; s > 0u; s >>= 1u) { let n = countOneBits(extractBits(word, bit, s)); if (left >= n) { left -= n; bit += s; } }
  let nr = i * 32u + bit; let id = vec2<u32>(tile & 65535u, tile >> 16u) * ${dots}u + vec2<u32>(nr % ${dots}u, nr / ${dots}u);
  let uv = (vec2<f32>(id) + 0.5) / wide; let at = uv * size; let mid = (i32(nr / ${dots}u) + 2) * ROW + i32(nr % ${dots}u) + 2;
  var front = -1.0; var low = 2.0; var nearest = vec2<i32>(0); let deep = depths[mid]; let rests = tints[mid].a < 0.5; var movers = 0; 
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let d = depths[mid + y * ROW + x]; low = min(low, d); if (d > front) { front = d; nearest = vec2<i32>(x, y); } movers += select(0, 1, goes(d)); } }
  let at4 = lookOf(at + vec2<f32>(nearest) * ratio, last); let go = wayOf(textureLoad(moved4, at4.xy, at4.z).xy * vec2<f32>(0.5, -0.5), (vec2<f32>(at4.xy) + 0.5 + E.jitter + LOOKS[at4.z]) / size, front, size); let was = uv - go; let len = length(go * wide); let split = movers > 0 && movers < 9 && front <= low * APART + 0.00001; let mine = own || split; // split: one of the two moves by itself, and they are as far off as each other
  // Where one thing ends well before another, the edge is laid anew through the looks round the dot: how much of the front one is there, each look the less the further off, made as steep again as an edge is.
  // The 13 nearest do where the pictures before this one help; whatever moves by itself has only this one, and takes 25: its outline slides over the cloth, and a past that is a hair off gave it teeth.
  var top = front; if (mine) { for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let d = depths[mid + y * ROW + x]; top = max(top, d); low = min(low, d); } } }
  let two = split || top > low * APART + 0.00001; var out = vec4<f32>(0.0, 0.0, 0.0, 1.0); var lo = vec3<f32>(2.0); var hi = vec3<f32>(-2.0); var n = 0.0; // lo, hi: between what the past may lie
  if (two) {
    let cut = sqrt(max(low, top * 0.06) * top); var all_ = vec2<f32>(0.0); var tint = array<vec4<f32>, 2>(); var most = vec2<f32>(0.0); var next = array<vec2<i32>, 2>();
    for (var y = -2; y <= 2; y++) { let far = select(2 - abs(y), 2, mine); for (var x = -far; x <= far; x++) {
      let o = mid + y * ROW + x; let c = vec4<f32>(tints[o]); let k2 = select(0, 1, select(depths[o] > cut, goes(depths[o]), split));
      let e = vec2<f32>(aside[o]) + vec2<f32>(f32(x), f32(y)); let w = exp(-BROAD * dot(e, e)); all_[k2] += w; tint[k2] += vec4<f32>(c.rgb, 1.0) * w * c.a; if (w > most[k2]) { most[k2] = w; next[k2] = vec2<i32>(x, y); }
    } }
    let much = clamp((all_.y / (all_.x + all_.y) - 0.5) * select(1.5, 1.75, mine) + 0.5, 0.0, 1.0);
    for (var s = 0; s < 2; s++) { // What rests was not painted this time: its colour is the one the middle of its point had a picture ago. There it was clean, or it would not rest ("resting" in src/terrain-view.js).
      if (tint[s].a > 0.0) { tint[s] /= tint[s].a; continue; } if (all_[s] == 0.0) { continue; }
      let l = lookOf(at + vec2<f32>(next[s]) * ratio, last); let p = (vec2<f32>(l.xy) + 0.5 + E.jitter + LOOKS[l.z]) / size; let then = p - wayOf(textureLoad(moved4, l.xy, l.z).xy * vec2<f32>(0.5, -0.5), p, depths[mid + next[s].y * ROW + next[s].x], size) - LOOKS[l.z] / size;
      tint[s] = vec4<f32>(tone(textureLoad(before, clamp(vec2<i32>(then * wide), vec2<i32>(0), vec2<i32>(wide) - 1), 0).rgb), 1.0);
    }
    out = vec4<f32>(mix(tint[0].rgb, tint[1].rgb, much), 1.0); let play = abs(tint[1].rgb - tint[0].rgb) * PLAY + E.doubt.w; lo = out.rgb - play; hi = out.rgb + play;
  } else {
    var sum1 = vec3<f32>(0.0); var sum2 = vec3<f32>(0.0); var now = vec4<f32>(0.0);
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = mid + y * ROW + x; let c = vec4<f32>(tints[o]); if (c.a < 0.5) { continue; }
      let t = c.rgb; lo = min(lo, t); hi = max(hi, t); sum1 += t; sum2 += t * t; n += 1.0; let e = vec2<f32>(aside[o]) + vec2<f32>(f32(x), f32(y)); now += vec4<f32>(t, 1.0) * exp(-WIDE * dot(e, e));
    } }
    out = vec4<f32>(now.rgb / max(now.a, 0.0001), 1.0); let m = sum1 / max(n, 1.0); let give = sqrt(max(sum2 / max(n, 1.0) - m * m, vec3<f32>(0.0))) * GIVE + E.doubt.w; lo = max(lo - E.doubt.w, m - give); hi = min(hi + E.doubt.w, m + give);
  }
  if (!(two && mine)) { // what moves by itself is this picture's alone at its outline
  var still1 = 0.0; if (all(was >= vec2<f32>(0.0)) && all(was <= vec2<f32>(1.0))) { still1 = sameAt(was, front) * (1.0 - 0.99 * E.edges.z); }
  if (still1 > 0.0 || (!two && n < 0.5)) { // that all of it rests and was hidden can hardly be: then the picture so far is all there is
    let old = pastFar(was * wide, wide);
    let known = min(floor(old.a) * 0.25 * still1 + 1.0, max(clamp(PACE / (1.0 + len), LEAST, CAP), 15.0 / (1.0 + len)));
    if (rests && !two) { out = vec4<f32>(old.rgb, known); } else { out = vec4<f32>(clamp(old.rgb + (out.rgb - old.rgb) / known, lo, hi), known); }
  } else if (!two) { // seen for the first time: from all points round it that show the same thing, or it would stand there as a speck
    var sum = out.rgb * 0.5; var weight = 0.5; let here = vec2<i32>(round(at - (0.5 + E.jitter)));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let q = clamp(here + vec2<i32>(x, y), vec2<i32>(0), last); let d = textureLoad(depth, q, 0); if (d > deep * SAME || deep > d * SAME) { continue; } let c = textureLoad(colour, q, 0); if (c.a <= -0.5) { continue; }
      let e = vec2<f32>(q) + 0.5 + E.jitter - at; let w = max(1.0 - dot(e, e) * 0.25, 0.0); sum += tone(sound(c.rgb)) * w * w * w; weight += w * w * w;
    } }
    out = vec4<f32>(sum / weight, 1.0);
  }
  }
  textureStore(into, vec2<i32>(id), vec4<f32>(back(clamp(out.rgb, vec3<f32>(0.0), vec3<f32>(0.9995))), floor(out.a * 4.0 + 0.5) + 0.98)); // as uneven as can be: what lies beside an edge never rests
}`;

// The six weights for a place between two points, for 33 steps from one to the next: the ones that change waves of three dots and longer least, never drift, and hardly ever make one larger.
export const curve = (edge = 0.28, soft = 0.07) => {
  const N = 6, waves = Array.from({ length: 120 }, (_, i) => 0.002 + (i * 0.498) / 119), out = new Float32Array((PHASES + 1) * 8);
  for (let s = 0; s <= PHASES; s++) {
    const at = s / PHASES, k = Array.from({ length: N }, (_, i) => i - 2 - at), M = Array.from({ length: N + 2 }, () => new Float64Array(N + 3));
    for (const f of waves) {
      const w = Math.max(1 / (1 + Math.exp(((f - edge) / soft) * 4)), 1e-4), a = 2 * Math.PI * f;
      for (let i = 0; i < N; i++) { M[i][N + 2] += w * Math.cos(a * k[i]); for (let j = 0; j < N; j++) M[i][j] += w * Math.cos(a * (k[i] - k[j])); }
    }
    for (let i = 0; i < N; i++) { M[i][N] = M[N][i] = 1; M[i][N + 1] = M[N + 1][i] = k[i]; } // all of it together is 1, and its middle lies where it should
    M[N][N + 2] = 1;
    for (let c = 0; c < N + 2; c++) {
      let top = c; for (let i = c + 1; i < N + 2; i++) if (Math.abs(M[i][c]) > Math.abs(M[top][c])) top = i;
      [M[c], M[top]] = [M[top], M[c]];
      for (let i = 0; i < N + 2; i++) if (i !== c) { const q = M[i][c] / M[c][c]; for (let j = c; j < N + 3; j++) M[i][j] -= q * M[c][j]; }
    }
    for (let i = 0; i < N; i++) out[s * 8 + i] = M[i][N + 2] / M[i][i];
  }
  return out;
};

// The usual cubic one, for dots little is known of, as six weights too.
const short = s => {
  const out = new Float32Array((PHASES + 1) * 8);
  for (let i = 0; i <= PHASES; i++) { const f = i / PHASES, g = 1 - f, a = s * f * g * g, d = s * g * f * f, c = f * (-s + f * (2 * s + 3 - (s + 2) * f)); out.set([0, a, 1 - a - c - d, c, d, 0], i * 8); }
  return out;
};

const still = new Matrix4(), seen = new Matrix4(), back = new Matrix4(), OWN = 52; // numbers before the table of the curves
export class Squares {
  /** The scene must be painted with four looks a point (src/looks.js), but for `plain`. */
  constructor(renderer) {
    this.renderer = renderer;
    this.device = renderer.backend.device;
    this.data = new Float32Array(OWN + (PHASES + 1) * 16);
    this.data.set(curve(), OWN);
    this.data.set(short(-0.5), OWN + (PHASES + 1) * 8);
    this.numbers = this.device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const on = GPUShaderStage.COMPUTE, seen = (sampleType, binding) => ({ binding, visibility: on, texture: { sampleType } }), soft = 'float', flat = 'unfilterable-float';
    this.frame = this.device.createBindGroupLayout({ label: 'smoothing', entries: [{ binding: 0, visibility: on, buffer: {} }, seen(flat, 1), seen('depth', 2), seen(flat, 3), seen('depth', 4), seen(soft, 5), { binding: 6, visibility: on, sampler: {} }, { binding: 7, visibility: on, storageTexture: { format: 'rgba16float' } }, { binding: 8, visibility: on, buffer: { type: 'storage' } }, ...[9, 10, 11].map(binding => ({ binding, visibility: on, texture: { sampleType: binding === 10 ? 'depth' : flat, multisampled: true } })), seen(flat, 12), seen(flat, 13), seen(soft, 14)] });
    this.tally = this.device.createBindGroupLayout({ label: 'smoothing: how many edges', entries: [{ binding: 0, visibility: on, buffer: { type: 'storage' } }] });
    this.count = this.device.createBuffer({ label: 'smoothing: how many edges', size: 12, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.count, 0, new Uint32Array([0, 1, 1]));
    this.counts = this.device.createBindGroup({ layout: this.tally, entries: [{ binding: 0, resource: { buffer: this.count } }] });
    this.change();
    this.kept = [];
  }
  /** Makes the programs, one for each size of a square; f changes their text (for measuring). */
  change(f = t => t, half = this.device.features.has('shader-f16'), most = this.device.limits.maxComputeWorkgroupStorageSize) {
    const { device } = this, make = (label, text, ...groups) => device.createComputePipeline({ label, layout: device.createPipelineLayout({ bindGroupLayouts: [this.frame, ...groups] }), compute: { module: device.createShaderModule({ label, code: f(text) }), entryPoint: 'main' } });
    this.pipes = kinds.map(kind => room(half, kind) <= most && [make(`smoothing ${kind.dots}`, code(half, kind), this.tally), make(`smoothing edges ${kind.dots}`, edgeCode(half, kind))]);
  }
  /** taau: the node of src/taau.js, its history and its aim already changed places. */
  run(taau) {
    const { renderer, device, data } = this, own = t => renderer.backend.get(t).texture, r = taau._reprojection, into = taau._resolveRenderTarget;
    for (const target of [into, taau._historyRenderTarget]) if (!own(target.texture)) renderer.initRenderTarget(target);
    const things = [taau.velocityNode.value, taau.depthNode.value, taau.beautyNode.value, r.previousDepthNode.value, taau._historyRenderTarget.texture, into.texture].map(own);
    if (things.some(t => !t)) return false;
    const { x, y } = taau._jitterOffset.value, near = taau._cameraNearFar.value;
    data.set([x, y, near.x, near.y, ...[taau.fades, taau.depthThreshold, taau.edgeDepthDiff, taau.young], ...taau.tune, ...taau.doubt, ...taau.edges, taau.gone, 0], 32);
    data[47] *= Math.min(1, 0.53 / renderer.toneMappingExposure); // what is nothing by day is a bright dot at night, when the eye stands thirteen times as open
    // from where a point is to be seen now to where it was, both without the shaking of the lens, in one step of double precision: here the numbers are kilometres
    const lens = taau._originalProjectionMatrix;
    still.copy(this.lensWas ?? lens).multiply(r.previousCameraViewMatrix.value).multiply(r.cameraWorldMatrix.value).multiply(back.copy(lens).invert());
    (this.lensWas ??= still.clone()).copy(lens);
    data.set(still.elements, 0);
    data.set(seen.copy(r.cameraViewMatrix.value).multiply(r.previousCameraWorldMatrix.value).multiply(r.previousCameraProjectionMatrixInverse.value).elements, 16);
    device.queue.writeBuffer(this.numbers, 0, data);
    if (this.plain) return this.plain.run(this.numbers, this.sampler, things), true;
    const { of, deep, moved4, edges: marks } = taau.looks; things.push(of, deep, moved4, marks, (taau.shades && own(taau.shades)) ?? (this.none ??= device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING })));
    const shade = things.at(-1); // and as it was a picture ago
    if (this.shade?.width !== shade.width || this.shade.height !== shade.height) { this.shade?.destroy(); this.shade = device.createTexture({ label: 'the shade a picture ago', size: [shade.width, shade.height], format: shade.format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); }
    things.push(this.shade);
    const [moved, depth, colour, depthWas, before, aim] = things;
    const squares = Math.ceil(aim.width / 8) * Math.ceil(aim.height / 8) * 12; // bytes: enough for either size
    if (!(this.todo?.size >= squares)) { this.todo?.destroy(); this.todo = device.createBuffer({ label: 'smoothing: edges', size: squares, usage: GPUBufferUsage.STORAGE }); this.kept = []; }
    let group = this.kept.find(q => q.things.every((t, i) => t === things[i]));
    if (!group) {
      const only = t => t.createView({ aspect: 'depth-only' });
      group = { things, made: device.createBindGroup({ layout: this.frame, entries: [{ buffer: this.numbers }, moved.createView(), only(depth), colour.createView(), only(depthWas), before.createView(), this.sampler, aim.createView(), { buffer: this.todo }, of.createView(), only(deep), moved4.createView(), marks.createView(), shade.createView(), this.shade.createView()].map((resource, binding) => ({ binding, resource })) }) };
      this.kept = [...this.kept.slice(-3), group]; // the two pictures change places every time
    }
    const n = this.pipes[0] ? kindFor(colour.width / aim.width) : 1, { dots } = kinds[n], e = device.createCommandEncoder({ label: 'smoothing' }); e.clearBuffer(this.count, 0, 4);
    const pass = e.beginComputePass({ label: 'smoothing' }), [plain, edges] = this.pipes[n];
    pass.setPipeline(plain); pass.setBindGroup(0, group.made); pass.setBindGroup(1, this.counts); pass.dispatchWorkgroups(Math.ceil(aim.width / dots), Math.ceil(aim.height / dots));
    pass.setPipeline(edges); pass.dispatchWorkgroupsIndirect(this.count, 0); pass.end();
    if (shade !== this.none) e.copyTextureToTexture({ texture: shade }, { texture: this.shade }, [shade.width, shade.height]);
    device.queue.submit([e.finish()]);
    return true;
  }
}
