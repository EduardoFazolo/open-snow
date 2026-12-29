import { Matrix4 } from 'three/webgpu';
// The smoothing over time (src/taau.js), on the graphics chip's own terms. The scene is painted in fewer points than the screen has dots, each picture a little beside the last one. What is known of every dot
// of the screen is kept, moved along with the world, and *put right* by the points painted now: what it should have shown there and did not is added to it. It is never mixed with their coarse colours, so detail
// finer than a point stays, also in full ride, and grows with every picture until it is as good as a scene painted in all dots. How it was found and measured: docs/HOW.md, "Sharp while riding".
// It runs in squares of 16 x 16 dots that share what they have read: first the points and the past are fetched, then every point is compared with the past, then with its neighbours, and last come the dots.
// He himself moves against the snow, and no coarse point can say where exactly he ends: that is drawn at every dot (src/outline.js). In the squares his rim runs through, each dot belongs either to him or to what lies
// behind him, and only takes from points, and from a past, of its own kind (rimDot). Which it was stays in the sign of the fourth number: below 0 it is him.
const PHASES = 32;
/** How large the squares are: dots each way, points of the scene (its own and one more on each side), and dots of the past (its own, those of the points round it, and three more on each side). The first serves scenes painted in up to 0.6 of the screen's dots each way, the second any. */
const kinds = [{ dots: 16, side: 12, past: 28 }, { dots: 8, side: 10, past: 18 }], kindFor = share => (Math.ceil(15 * share - 1e-6) + 3 <= kinds[0].side ? 0 : 1);
/** The memory one square needs on the chip, in bytes. Every chip allows 16384; without half-size numbers (many cards of before 2019) the large square needs 25792, and a program that asks for too much draws nothing at all. */
export const room = (half, { side, past }) => (past * past + 5 * side * side) * (half ? 8 : 16) + side * side * 20 + 4, sizes = kinds;
/** What both ways of smoothing begin with (the other: src/smooth-plain.js). */
export const eye = `
struct Eye { still: mat4x4<f32>, seen: mat4x4<f32>, jitter: vec2<f32>, nearFar: vec2<f32>, limits: vec4<f32>, tune: vec4<f32>, doubt: vec4<f32>, edges: vec4<f32>, curve: array<vec4<f32>, ${4 * PHASES + 4}> }
@group(0) @binding(0) var<uniform> E: Eye; // still: from where something is to be seen now to where it was; seen: from where it was to be seen to how far off that is now; limits: how quickly it is forgotten while it grows, depth that is another thing, depth that is an edge, -
@group(0) @binding(1) var moved: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var colour: texture_2d<f32>;
@group(0) @binding(4) var depthWas: texture_depth_2d;
@group(0) @binding(5) var before: texture_2d<f32>; // a: four times the pictures that are known of a dot, and behind the point how uneven it is there; below 0 where it is him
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
fn wayOf(told: vec2<f32>, uv: vec2<f32>, d: f32, size: vec2<f32>) -> vec2<f32> {
  let w = E.still * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0); let exact = uv - (w.xy / w.w * vec2<f32>(0.5, -0.5) + 0.5);
  return select(told, exact, length((told - exact) * size) < 0.15 + 0.01 * length(told * size));
}

// The nearest thing among the four points round a place, a picture ago: a thin pole is easily missed by one of them, and its colour stayed behind as if it belonged to the snow.
fn frontAt(p: vec2<f32>) -> f32 {
  let n = vec2<i32>(textureDimensions(depthWas)) - 1; let c = vec2<i32>(floor(p * vec2<f32>(n + 1) - 0.5)); let a = clamp(c, vec2<i32>(0), n); let b = clamp(c + 1, vec2<i32>(0), n);
  return max(max(textureLoad(depthWas, a, 0), textureLoad(depthWas, vec2<i32>(b.x, a.y), 0)), max(textureLoad(depthWas, vec2<i32>(a.x, b.y), 0), textureLoad(depthWas, b, 0)));
}
fn depthAt(p: vec2<f32>) -> f32 { let n = vec2<f32>(textureDimensions(depthWas)); return textureLoad(depthWas, vec2<i32>(clamp(floor(p * n), vec2<f32>(0.0), n - 1.0)), 0); }
`;
export const code = (half, { dots, side, past } = kinds[1]) => `${half ? 'enable f16;' : ''}
${eye}@group(0) @binding(7) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(8) var rim: texture_2d<f32>; // how much of a dot is him; asked only where E.edges.z says so
alias H = ${half ? 'f16' : 'f32'}; alias V = vec3<H>; alias C = vec4<H>;
const NEAR = array<H, 3>(1.0, 0.607, 0.368);
const SIDE = ${side}; const PAST = ${past}; const POINTS = ${side * side}u;
var<workgroup> pastHere: array<C, ${past * past}>; // the picture so far where this square was, pressed together
var<workgroup> shown: array<C, ${side * side}>; // what was painted, pressed together (tone); a: 0 where the point rests, 2 where it shows him
var<workgroup> wrong: array<C, ${side * side}>; // how far the picture so far was off there
var<workgroup> shownDepth: array<f32, ${side * side}>;
var<workgroup> went: array<vec2<f32>, ${side * side}>; // how far it moved since the last picture
var<workgroup> low: array<C, ${side * side}>; // between what a dot may lie there; a: how uneven it is
var<workgroup> high: array<C, ${side * side}>; // a: how much of what was known still holds, 0 where the place was hidden
var<workgroup> sorts: atomic<u32>; // what this square knows of: 1 the world, 2 him, 3 both
var<workgroup> light: array<C, ${side * side}>; // by how much the light there has changed; a: how near what stands in front is, 0 where there is no outline
var<workgroup> lead: array<vec2<f32>, ${side * side}>; // how far what stands in front there has moved
${basics}// The past between its dots, from six of them each way. That loses next to nothing, however often it is done: a wave of four dots keeps 99 % each time instead of 94 %, and forty pictures later that is all or nothing.
// At an outline a shorter curve (the second half of the table), or the long one draws combs along it. a: what is known there.
fn pastOf(p: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>, short: bool) -> vec4<f32> {
  let c = floor(p - 0.5); let q = vec2<i32>(c) - 2 - origin; if (any(q < vec2<i32>(0)) || any(q > vec2<i32>(PAST - 6))) { return pastFar(p, wide); }
  let n = vec2<i32>(p) - origin; let known = abs(f32(pastHere[n.y * PAST + n.x].a));
  let f = (p - 0.5 - c) * ${PHASES}.0; let i = vec2<i32>(f); let t = f - vec2<f32>(i); let j = i * 2 + select(0, ${2 * PHASES + 2}, short || known < E.limits.w);
  let xa = mix(E.curve[j.x], E.curve[j.x + 2], t.x); let xb = mix(E.curve[j.x + 1], E.curve[j.x + 3], t.x).xy; let ya = mix(E.curve[j.y], E.curve[j.y + 2], t.y); let yb = mix(E.curve[j.y + 1], E.curve[j.y + 3], t.y).xy;
  let wy = array<f32, 6>(ya.x, ya.y, ya.z, ya.w, yb.x, yb.y); var sum = vec3<f32>(0.0);
  for (var y = 0; y < 6; y++) { let o = (q.y + y) * PAST + q.x; sum += wy[y] * (vec3<f32>(pastHere[o].rgb) * xa.x + vec3<f32>(pastHere[o + 1].rgb) * xa.y + vec3<f32>(pastHere[o + 2].rgb) * xa.z + vec3<f32>(pastHere[o + 3].rgb) * xa.w + vec3<f32>(pastHere[o + 4].rgb) * xb.x + vec3<f32>(pastHere[o + 5].rgb) * xb.y); }
  return vec4<f32>(max(sum, vec3<f32>(0.0)), known);
}

// For comparing, four points each way are enough: what is lost here is not carried on from picture to picture.
fn pastFour(p: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) -> vec3<f32> {
  let c = floor(p - 0.5); let q = vec2<i32>(c) - 1 - origin; if (any(q < vec2<i32>(0)) || any(q > vec2<i32>(PAST - 4))) { return pastFar(p, wide).rgb; }
  let s = E.tune.x; let f = p - 0.5 - c; let g = 1.0 - f; let w0 = s * f * g * g; let w3 = s * g * f * f; let w2 = f * (-s + f * ((2.0 * s + 3.0) - (s + 2.0) * f)); let w1 = 1.0 - w0 - w2 - w3; let wy = array<f32, 4>(w0.y, w1.y, w2.y, w3.y); var sum = vec3<f32>(0.0);
  for (var y = 0; y < 4; y++) { let o = (q.y + y) * PAST + q.x; sum += wy[y] * (vec3<f32>(pastHere[o].rgb) * w0.x + vec3<f32>(pastHere[o + 1].rgb) * w1.x + vec3<f32>(pastHere[o + 2].rgb) * w2.x + vec3<f32>(pastHere[o + 3].rgb) * w3.x); }
  return max(sum, vec3<f32>(0.0));
}

// The past of one kind only, him or the world: what is missing among the sixteen dots round the place counts as much as those that are there. a: what is known, -1 where nothing of that kind was.
fn pastSort(p: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>, him: bool) -> vec4<f32> {
  let c = floor(p - 0.5); let f = p - 0.5 - c; let g = 1.0 - f; let s = E.tune.x; let w0 = s * f * g * g; let w3 = s * g * f * f; let w2 = f * (-s + f * ((2.0 * s + 3.0) - (s + 2.0) * f)); let w1 = 1.0 - w0 - w2 - w3;
  let wx = array<f32, 4>(w0.x, w1.x, w2.x, w3.x); let wy = array<f32, 4>(w0.y, w1.y, w2.y, w3.y); let q0 = vec2<i32>(c) - 1; let q = q0 - origin; let held = all(q >= vec2<i32>(0)) && all(q <= vec2<i32>(PAST - 4)); let edge = vec2<i32>(wide) - 1;
  var sum = vec3<f32>(0.0); var part = 0.0; var fill = vec3<f32>(0.0); var all_ = 0.0; var known = 0.0;
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    var v: vec4<f32>; if (held) { v = vec4<f32>(pastHere[(q.y + y) * PAST + q.x + x]); } else { v = textureLoad(before, clamp(q0 + vec2<i32>(x, y), vec2<i32>(0), edge), 0); v = vec4<f32>(tone(v.rgb), v.a); }
    if ((v.a < 0.0) != him) { continue; }
    let d = vec2<f32>(f32(x), f32(y)) - 1.0 - f; let near = exp(-dot(d, d)); let w = wx[x] * wy[y]; sum += v.rgb * w; part += w; fill += v.rgb * near; known += floor(abs(v.a)) * near; all_ += near;
  } }
  if (all_ < 0.3) { return vec4<f32>(0.0, 0.0, 0.0, -1.0); }
  return vec4<f32>(clamp(sum + fill * ((1.0 - part) / all_), vec3<f32>(0.0), vec3<f32>(0.9995)), known / all_);
}

// A dot at his rim, him or the world beside him: from the points round it that show the same, and from the same past.
fn rimDot(him: bool, mid: i32, from1: vec2<f32>, uv: vec2<f32>, size: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) -> vec4<f32> {
  var all_ = 0.0; var m = vec2<f32>(0.0); var mm = vec3<f32>(0.0); var v = vec2<f32>(0.0); var vx = vec2<f32>(0.0); var vy = vec2<f32>(0.0); let own = shown[mid].rgb;
  var lo = V(2.0); var hi = V(-2.0); var one = V(0.0); var two = V(0.0); var taps = H(0.0); var sum = vec3<f32>(0.0); var weight = 0.0; var fix = vec3<f32>(0.0); var close = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = mid + y * SIDE + x; let c = shown[o]; if ((c.a > 1.5) != him) { continue; }
    let d = vec2<f32>(f32(x), f32(y)) - from1; let d2 = dot(d, d); let g = exp(-d2); let go = went[o]; all_ += g; m += g * d; mm += g * vec3<f32>(d.x * d.x, d.x * d.y, d.y * d.y); v += g * go; vx += g * d.x * go; vy += g * d.y * go;
    if (c.a > 0.5) { let r = c.rgb - own; one += r; two += r * r; lo = min(lo, c.rgb); hi = max(hi, c.rgb); taps += 1.0; let t = max(1.0 - d2 * 0.25, 0.0); let w = t * t * t * t; sum += vec3<f32>(c.rgb) * w; weight += w; }
    let e = d * wide / size; let r = vec4<f32>(wrong[o]); let k = exp(-dot(e, e) * E.tune.y) * r.a; fix += r.rgb * k; close += k;
  } }
  // How far this very place has moved: the plane that lies best through what its neighbours did.
  m /= all_; v /= all_; let xx = mm.x / all_ - m.x * m.x + 0.02; let xy = mm.y / all_ - m.x * m.y; let yy = mm.z / all_ - m.y * m.y + 0.02; let bx = vx / all_ - m.x * v; let by = vy / all_ - m.y * v; let whole = xx * yy - xy * xy;
  let go = v - (yy * bx - xy * by) / whole * m.x - (xx * by - xy * bx) / whole * m.y; let was = uv - go;
  let n = max(taps, H(1.0)); let m1 = one / n; let give = vec3<f32>(sqrt(max(two / n - m1 * m1, V(0.0)))) * E.tune.w + select(0.01, 0.04, taps < 3.0); var low1 = vec3<f32>(lo) - give; var high1 = vec3<f32>(hi) + give; if (taps < 0.5) { low1 = vec3<f32>(0.0); high1 = vec3<f32>(1.0); }
  var old = vec4<f32>(0.0, 0.0, 0.0, -1.0); if (all(was >= vec2<f32>(0.0)) && all(was <= vec2<f32>(1.0))) { old = pastSort(was * wide, wide, origin, him); }
  if (old.a < 0.0) { var now = vec3<f32>(own); if (weight > 0.00001) { now = sum / weight; } return vec4<f32>(back(now), 1.98); }
  let known = min(old.a * 0.25 + close, max(E.tune.z, 15.0 / (1.0 + length(go * wide)))); return vec4<f32>(back(clamp(clamp(old.rgb + fix / max(known, close + 0.0001), low1, high1), vec3<f32>(0.0), vec3<f32>(0.9995))), floor(known * 4.0 + 0.5) + 0.98); // as uneven as can be: the snow beside him never rests
}

// A point and the eight round it: which of them stands in front, whether the place was to be seen a picture ago, between which colours it lies, and whether the light has changed.
fn compare(i: i32, q: vec2<i32>, size: vec2<f32>) {
  var near1 = -1.0; var far1 = 2.0; var nearest = i; var farthest = i; // reversed: the nearest is the largest
  // Counted from the point itself, so that half the digits are enough.
  let own = shown[i].rgb; var one = V(0.0); var two = V(0.0); var lo = V(2.0); var hi = V(-2.0); var taps = H(0.0); var off1 = V(0.0); var off2 = V(0.0); var all1 = H(0.0); var all2 = H(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = i + y * SIDE + x; let d = shownDepth[o]; if (d > near1) { near1 = d; nearest = o; } if (d < far1) { far1 = d; farthest = o; }
    let c = shown[o]; if (c.a > 0.5) { let v = c.rgb - own; one += v; two += v * v; lo = min(lo, c.rgb); hi = max(hi, c.rgb); taps += 1.0; } // those that rest were not painted and do not count
    let r = wrong[o]; let w = NEAR[abs(x) + abs(y)] * r.a; let v = r.rgb * w; off1 += v; off2 += v * r.rgb; all1 += w; all2 += w * w;
  } }
  // An outline moves with whatever stands in front. It is one only where the two move apart: far trees before a mountain, or anything while he stands, are a picture like any other.
  let apart = length((went[nearest] - went[farthest]) * vec2<f32>(textureDimensions(before))); let outline = near1 >= far1 * 1.25 && apart > E.edges.x; let go = went[select(i, nearest, outline)]; let uv = (vec2<f32>(q) + 0.5 + E.jitter) / size; let was = uv - go;
  let sizeWas = vec2<f32>(textureDimensions(depthWas)); let there = vec2<i32>(clamp(floor(was * sizeWas), vec2<f32>(0.0), sizeWas - 1.0)); // the scene may have been painted in fewer points then, or in more
  let depth1 = textureLoad(depthWas, there, 0); let b = E.seen * vec4<f32>(was.x * 2.0 - 1.0, 1.0 - was.y * 2.0, depth1, 1.0); let z = b.z / b.w;
  let expected = ((E.nearFar.x + z) * E.nearFar.y) / ((E.nearFar.y - E.nearFar.x) * z); let nearer = 1.0 - near1; var hidden = nearer - expected > E.limits.y;
  if (hidden) { // what travels with the camera is still the same thing: where it would have come from as a part of the world says nothing
    let n = nearest - i + SIDE + 1; let e = (vec2<f32>(q + vec2<i32>(n % SIDE, n / SIDE) - 1) + 0.5) / size; let f = E.still * vec4<f32>(e.x * 2.0 - 1.0, 1.0 - e.y * 2.0, near1, 1.0);
    hidden = !(length((e - (f.xy / f.w * vec2<f32>(0.5, -0.5) + 0.5) - go) * size) > 1.5) || nearer - (1.0 - depth1) > max((1.0 - nearer) * 0.04, E.limits.y);
  }
  if (!hidden) { hidden = frontAt(was) > near1 * 1.25; }
  lead[i] = go; let kept = (near1 - far1 > E.limits.z && length(go * size) < 0.35) || !hidden;
  let n = max(taps, H(1.0)); let m1 = one / n; let mean = vec3<f32>(own + m1); let spread = sqrt(max(two / n - m1 * m1, V(0.0))); let uneven = min(f32(spread.g) / max(mean.g * (1.0 - most3(mean)), 1e-4), 1.0);
  let give = spread * H(E.tune.w * select(1.0, 1.0 - smoothstep(E.edges.x, E.edges.y, apart), outline)) + 0.004; if (taps < 0.5) { lo = V(0.0); hi = V(1.0); }
  // By how much this place has grown since: what one saw then of a point is spread over more of them now.
  var holds = 1.0; if (!outline) { let gx = (went[i + 1] - went[i - 1]) * size.x * 0.5; let gy = (went[i + SIDE] - went[i - SIDE]) * size.y * 0.5; holds = pow(clamp((1.0 - gx.x) * (1.0 - gy.y) - gx.y * gy.x, 0.3, 1.0), E.limits.x); }
  var other = V(0.0);
  if (all1 > 0.0) { // all of them off in the same way: the light has changed there (a shadow passes), and not only the grain
    let m = off1 / all1; let scatter = max(off2 / all1 - m * m, V(0.0)); let sure = f32(dot(abs(m), V(1.0))) / (sqrt(f32(dot(scatter, V(1.0)) * 3.0 * all2 / (all1 * all1))) + E.doubt.w);
    let changed = smoothstep(E.doubt.x, E.doubt.y, sure); other = m * H(changed); holds *= 1.0 - changed * E.doubt.z;
  }
  low[i] = C(lo - give, H(uneven)); high[i] = C(hi + give, H(select(0.0, max(holds, 0.001), kept))); light[i] = C(other, H(sqrt(select(0.0, near1, outline))));
}

// How far the picture so far was off at a point, had it moved another way than it did.
fn beside(i: i32, corner: vec2<i32>, go: vec2<f32>, size: vec2<f32>, wide: vec2<f32>, origin: vec2<i32>) -> vec4<f32> {
  let was = (vec2<f32>(corner + vec2<i32>(i % SIDE, i / SIDE)) + 0.5 + E.jitter) / size - go; if (shown[i].a < 0.5 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { return vec4<f32>(0.0); }
  return vec4<f32>(vec3<f32>(shown[i].rgb) - pastFour(was * wide, wide, origin), 1.0);
}

@compute @workgroup_size(${dots}, ${dots})
fn main(@builtin(global_invocation_id) id: vec3<u32>, @builtin(workgroup_id) tile: vec3<u32>, @builtin(local_invocation_index) k: u32) {
  let size = vec2<f32>(textureDimensions(colour)); let wide = vec2<f32>(textureDimensions(before)); let last = vec2<i32>(size) - 1; let ratio = size / wide;
  let corner = vec2<i32>(round((vec2<f32>(tile.xy * ${dots}u) + 0.5) * ratio - (0.5 + E.jitter))) - 1;
  let marks = E.edges.z > 0.5; var him = marks && textureLoad(rim, vec2<i32>(id.xy), 0).r >= 0.5; var sorts1 = select(1u, 2u, him);
  for (var i = k; i < POINTS; i += ${dots * dots}u) {
    let q = clamp(corner + vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)), vec2<i32>(0), last); let c = textureLoad(colour, q, 0); let d = textureLoad(depth, q, 0); let told = textureLoad(moved, q, 0); let him = marks && told.z < -0.5; shownDepth[i] = d; went[i] = wayOf(told.xy * vec2<f32>(0.5, -0.5), (vec2<f32>(q) + 0.5 + E.jitter) / size, d, size); sorts1 |= select(1u, 2u, him);
    if (c.a <= -0.5) { shown[i] = C(0.0); } else { shown[i] = C(vec4<f32>(tone(sound(c.rgb)), select(1.0, 2.0, him))); }
  }
  let middle = clamp(vec2<i32>((vec2<f32>(tile.xy * ${dots}u) + ${dots / 2}.0) * ratio), vec2<i32>(0), last); let origin = vec2<i32>(round(vec2<f32>(tile.xy * ${dots}u) + ${dots / 2}.0 - textureLoad(moved, middle, 0).xy * vec2<f32>(0.5, -0.5) * wide)) - PAST / 2; let edge = vec2<i32>(wide) - 1;
  for (var i = k; i < ${past * past}u; i += ${dots * dots}u) { let c = textureLoad(before, clamp(origin + vec2<i32>(i32(i % ${past}u), i32(i / ${past}u)), vec2<i32>(0), edge), 0); pastHere[i] = C(vec4<f32>(tone(c.rgb), c.a)); sorts1 |= select(1u, 2u, marks && c.a < 0.0); }
  atomicOr(&sorts, sorts1); workgroupBarrier(); let both = atomicLoad(&sorts) == 3u;
  for (var i = k; i < POINTS; i += ${dots * dots}u) {
    wrong[i] = C(0.0); if (shown[i].a < 0.5) { continue; }
    let q = clamp(corner + vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)), vec2<i32>(0), last); let was = (vec2<f32>(q) + 0.5 + E.jitter) / size - went[i];
    if (any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { continue; }
    if (both) { let old = pastSort(was * wide, wide, origin, shown[i].a > 1.5); if (old.a >= 0.0) { wrong[i] = C(vec4<f32>(vec3<f32>(shown[i].rgb) - old.rgb, 1.0)); } continue; }
    wrong[i] = C(vec4<f32>(vec3<f32>(shown[i].rgb) - pastFour(was * wide, wide, origin), 1.0));
  }
  workgroupBarrier();
  for (var i = k; i < POINTS; i += ${dots * dots}u) { let o = vec2<i32>(i32(i % ${side}u), i32(i / ${side}u)); if (all(o > vec2<i32>(0)) && all(o < vec2<i32>(SIDE - 1))) { compare(i32(i), clamp(corner + o, vec2<i32>(0), last), size); } }
  workgroupBarrier();
  let uv = (vec2<f32>(id.xy) + 0.5) / wide; if (any(uv > vec2<f32>(1.0))) { return; }
  let at = uv * size; let here = vec2<i32>(round(at - (0.5 + E.jitter))); let home = clamp(here - corner, vec2<i32>(1), vec2<i32>(SIDE - 2)); let mid = home.y * SIDE + home.x; let from1 = at - (vec2<f32>(here) + 0.5 + E.jitter);
  if (both) {
    var same = 0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { same += select(0, 1, (shown[mid + y * SIDE + x].a > 1.5) == him); } }
    if (same == 0) { him = !him; same = 9; } // no point shows what should be here: then it is what they show
    if (same == 9) { let p = vec2<i32>(floor((uv - went[mid]) * wide - 0.5)) - 2 - origin; if (any(p < vec2<i32>(0)) || any(p > vec2<i32>(PAST - 6))) { same = 0; } else { for (var i = 0; i < 36; i++) { if ((pastHere[(p.y + i / 6) * PAST + p.x + i % 6].a < 0.0) != him) { same = 0; break; } } } }
    if (same < 9) { let c = rimDot(him, mid, from1, uv, size, wide, origin); textureStore(into, vec2<i32>(id.xy), vec4<f32>(c.rgb, select(c.a, -c.a, him))); return; }
  }
  let sign1 = select(1.0, -1.0, him); let lo = vec4<f32>(low[mid]); let hi = vec4<f32>(high[mid]); let new_ = vec4<f32>(light[mid]); let outline = new_.a > 0.0;
  // The four points round this dot.
  let sx = select(-1, 1, from1.x > 0.0); let sy = select(-SIDE, SIDE, from1.y > 0.0); let part = min(abs(from1), vec2<f32>(1.0)); let four = vec4<i32>(mid, mid + sx, mid + sy, mid + sy + sx);
  // Where a thing stands in front of another, everything beside its edge moves with it and is put right by all points, those that show it and those that show what lies behind: what is known there is by how much it covers each dot, and that grows
  // with every picture. When each dot was given wholly to one of the two, guessed anew from other points every time, a crest crawled in stairs with dark teeth. Out of its reach what lies behind goes its own way.
  // Everywhere else the way is worked out for this very place between the points round it: that of a neighbour, a thousandth too long, once pushed all detail a third of a dot outwards.
  var go = went[mid]; var holds = hi.a; let line = new_.a * new_.a * 0.8; let deep = vec4<f32>(shownDepth[four.x], shownDepth[four.y], shownDepth[four.z], shownDepth[four.w]); var beside_ = false;
  if (outline) {
    beside_ = any(deep >= vec4<f32>(line)) || frontAt(uv - lead[mid]) >= line;
    if (beside_) { go = lead[mid]; } else { holds = select(0.0, 1.0, frontAt(uv - go) < line); }
  } else { go = mix(mix(went[four.x], went[four.y], part.x), mix(went[four.z], went[four.w], part.x), part.y); }
  let was = uv - go;
  if (holds <= 0.0 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { // seen for the first time: nothing but the points painted now
    var sum = vec3<f32>(0.0); var weight = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = mid + y * SIDE + x; let c = vec4<f32>(shown[o]); let off = from1 - vec2<f32>(f32(x), f32(y)); let d2 = dot(off, off); let taper = max(1.0 - d2 * 0.25, 0.0); let w = select(1.0 - d2, select(0.0, taper, beside_ || shownDepth[o] < line), outline) * taper * taper * taper * c.a; sum += c.rgb * w; weight += w; } }
    var now = vec3<f32>(shown[mid].rgb); if (weight <= 0.00001 && shown[mid].a < 0.5) { now = vec3<f32>(pastOf(was * wide, wide, origin, true).rgb); /* everything here rests: the picture so far is all there is, or a black dot flashes up */ } else if (weight > 0.00001) { now = clamp(sum / weight, max(lo.rgb, vec3<f32>(0.0)), hi.rgb); } textureStore(into, vec2<i32>(id.xy), vec4<f32>(back(now), sign1 * (1.0 + sqrt(lo.a) * 0.98))); return;
  }
  // What is known of this place: the picture so far, moved here. It is put right by what the points painted now say it should have shown there: not by laying their coarse colours over it.
  let old = pastOf(was * wide, wide, origin, outline); let note = abs(old.a); let unevenWas = fract(note) / 0.98; let uneven = max(lo.a, unevenWas * unevenWas * 0.94);
  // A point speaks for the dot it hits and hardly for those beside it, or detail would be lost. But where little is known, as on the snow that rushes towards him and grows with every picture, it has to speak for all of them: else the dots that were hit stand among the others as little squares.
  let o2 = vec4<f32>(part, 1.0 - part) * (wide / size).xyxy; let w1 = exp(o2 * o2 * -mix(0.7, E.tune.y, smoothstep(0.5, 2.0, floor(note) * 0.25 * holds))); var r0 = vec4<f32>(wrong[four.x]); var r1 = vec4<f32>(wrong[four.y]); var r2 = vec4<f32>(wrong[four.z]); var r3 = vec4<f32>(wrong[four.w]);
  if (beside_) { r0 = beside(four.x, corner, go, size, wide, origin); r1 = beside(four.y, corner, go, size, wide, origin); r2 = beside(four.z, corner, go, size, wide, origin); r3 = beside(four.w, corner, go, size, wide, origin); }
  let near2 = vec4<f32>(w1.x * w1.y, w1.z * w1.y, w1.x * w1.w, w1.z * w1.w) * vec4<f32>(r0.a, r1.a, r2.a, r3.a); let close = near2.x + near2.y + near2.z + near2.w;
  let fix = r0.rgb * near2.x + r1.rgb * near2.y + r2.rgb * near2.z + r3.rgb * near2.w - new_.rgb * close;
  let known = min(floor(note) * 0.25 * holds + close, max(select(E.tune.z, 8.0, beside_), 15.0 / (1.0 + length(go * wide)))); let out = clamp(old.rgb + new_.rgb + fix / max(known, close + 0.0001), lo.rgb, hi.rgb);
  textureStore(into, vec2<i32>(id.xy), vec4<f32>(back(clamp(out, vec3<f32>(0.0), vec3<f32>(0.9995))), sign1 * max(floor(known * 4.0 + 0.5) + sqrt(uneven) * 0.98, 0.01)));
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

// The usual cubic one, for outlines, as six weights too.
const short = s => {
  const out = new Float32Array((PHASES + 1) * 8);
  for (let i = 0; i <= PHASES; i++) { const f = i / PHASES, g = 1 - f, a = s * f * g * g, d = s * g * f * f, c = f * (-s + f * (2 * s + 3 - (s + 2) * f)); out.set([0, a, 1 - a - c - d, c, d, 0], i * 8); }
  return out;
};

const still = new Matrix4(), seen = new Matrix4(), back = new Matrix4(), OWN = 52; // numbers before the table of the curves
export class Squares {
  constructor(renderer) {
    this.renderer = renderer;
    this.device = renderer.backend.device;
    this.data = new Float32Array(OWN + (PHASES + 1) * 16);
    this.data.set(curve(), OWN);
    this.data.set(short(-0.5), OWN + (PHASES + 1) * 8);
    this.numbers = this.device.createBuffer({ size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const on = GPUShaderStage.COMPUTE, seen = (sampleType, binding) => ({ binding, visibility: on, texture: { sampleType } }), soft = 'float', flat = 'unfilterable-float';
    this.frame = this.device.createBindGroupLayout({ label: 'smoothing', entries: [{ binding: 0, visibility: on, buffer: {} }, seen(flat, 1), seen('depth', 2), seen(flat, 3), seen('depth', 4), seen(soft, 5), { binding: 6, visibility: on, sampler: {} }, { binding: 7, visibility: on, storageTexture: { format: 'rgba16float' } }, seen(flat, 8)] });
    this.change();
    this.kept = [];
  }
  /** Makes the programs, one for each size of a square; f changes their text (for measuring). */
  change(f = t => t, half = this.device.features.has('shader-f16'), most = this.device.limits.maxComputeWorkgroupStorageSize) {
    const { device } = this, layout = device.createPipelineLayout({ bindGroupLayouts: [this.frame] });
    this.pipes = kinds.map(kind => room(half, kind) <= most && device.createComputePipeline({ label: `smoothing ${kind.dots}`, layout, compute: { module: device.createShaderModule({ label: 'smoothing', code: f(code(half, kind)) }), entryPoint: 'main' } }));
  }
  /** taau: the node of src/taau.js, its history and its aim already changed places. */
  run(taau) {
    const { renderer, device, data } = this, own = t => renderer.backend.get(t).texture, r = taau._reprojection, into = taau._resolveRenderTarget;
    for (const target of [into, taau._historyRenderTarget]) if (!own(target.texture)) renderer.initRenderTarget(target);
    const things = [taau.velocityNode.value, taau.depthNode.value, taau.beautyNode.value, r.previousDepthNode.value, taau._historyRenderTarget.texture, into.texture].map(own);
    const rim = (taau.outline && own(taau.outline.target.texture)) ?? (this.none ??= device.createTexture({ size: [1, 1], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING }));
    if (things.some(t => !t)) return false;
    const { x, y } = taau._jitterOffset.value, near = taau._cameraNearFar.value;
    data.set([x, y, near.x, near.y, ...[taau.fades, taau.depthThreshold, taau.edgeDepthDiff, taau.young], ...taau.tune, ...taau.doubt, ...taau.edges, taau.outline?.on && !this.plain ? 1 : 0, 0], 32);
    // from where a point is to be seen now to where it was, both without the shaking of the lens, in one step of double precision: here the numbers are kilometres
    const lens = taau._originalProjectionMatrix;
    still.copy(this.lensWas ?? lens).multiply(r.previousCameraViewMatrix.value).multiply(r.cameraWorldMatrix.value).multiply(back.copy(lens).invert());
    (this.lensWas ??= still.clone()).copy(lens);
    data.set(still.elements, 0);
    data.set(seen.copy(r.cameraViewMatrix.value).multiply(r.previousCameraWorldMatrix.value).multiply(r.previousCameraProjectionMatrixInverse.value).elements, 16);
    device.queue.writeBuffer(this.numbers, 0, data);
    if (this.plain) return this.plain.run(this.numbers, this.sampler, things), true;
    things.push(rim); const [moved, depth, colour, depthWas, before, aim] = things;
    let group = this.kept.find(q => q.things.every((t, i) => t === things[i]));
    if (!group) {
      const only = t => t.createView({ aspect: 'depth-only' });
      group = { things, made: device.createBindGroup({ layout: this.frame, entries: [{ buffer: this.numbers }, moved.createView(), only(depth), colour.createView(), only(depthWas), before.createView(), this.sampler, aim.createView(), rim.createView()].map((resource, binding) => ({ binding, resource })) }) };
      this.kept = [...this.kept.slice(-3), group]; // the two pictures change places every time
    }
    const n = this.pipes[0] ? kindFor(colour.width / aim.width) : 1, { dots } = kinds[n], e = device.createCommandEncoder({ label: 'smoothing' }), pass = e.beginComputePass({ label: 'smoothing' });
    pass.setPipeline(this.pipes[n]); pass.setBindGroup(0, group.made); pass.dispatchWorkgroups(Math.ceil(aim.width / dots), Math.ceil(aim.height / dots)); pass.end();
    device.queue.submit([e.finish()]);
    return true;
  }
}
