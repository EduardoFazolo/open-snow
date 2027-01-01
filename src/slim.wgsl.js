// The chip packs pictures by itself: blocks of 4 x 4 dots become 16 bytes (bc7: four channels, in place of 64; bc5: two, in place of 32) or 8 (bc4: one, in place of 16).
// Each block is tried in several of the ways bc7 knows (its "modes") and keeps the one that misses the picture least. What the format says: https://learn.microsoft.com/windows/win32/direct3d11/bc7-format
const head = words => /* wgsl */ `
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> blocks: array<${words}>;
@group(0) @binding(2) var<uniform> how: vec4u; // blocks in a row of \`blocks\`, is the picture in the curve of a screen
var<private> px: array<vec4f, 16>;
fn take(block: vec2u) {
  let most = vec2i(textureDimensions(pic)) - 1;
  for (var i = 0; i < 16; i++) {
    var c = textureLoad(pic, min(vec2i(block) * 4 + vec2i(i & 3, i >> 2), most), 0);
    if (how.y > 0u) { c = vec4f(select(1.055 * pow(max(c.rgb, vec3f(1e-9)), vec3f(1.0 / 2.4)) - 0.055, c.rgb * 12.92, c.rgb <= vec3f(0.0031308)), c.a); }
    px[i] = round(c * 255.0);
  }
}`;

/** One channel a block: both ends and for every dot one of eight steps between them. */
const line = /* wgsl */ `
fn steps(k: i32) -> vec2u {
  var lo = 255.0; var hi = 0.0;
  for (var i = 0; i < 16; i++) { lo = min(lo, px[i][k]); hi = max(hi, px[i][k]); }
  if (lo == hi) { return vec2u(u32(hi) | (u32(lo) << 8u), 0u); }
  var best = 1e30; var out = vec2u(0u); let a = lo; let b = hi;
  // the ends a little further in often meet more dots
  for (var s = 0; s < 9; s++) {
    let e1 = a + f32(s % 3); let e0 = b - f32(s / 3);
    if (e0 <= e1) { continue; }
    var miss = 0.0; var bits = vec2u(0u);
    for (var i = 0; i < 16; i++) {
      let t = u32(clamp(round((e0 - px[i][k]) / (e0 - e1) * 7.0), 0.0, 7.0)); // 0: the first end, 7: the second
      let d = (e0 * f32(7u - t) + e1 * f32(t)) / 7.0 - px[i][k]; miss += d * d;
      let code = select(select(t + 1u, 1u, t == 7u), 0u, t == 0u); let at = 16u + u32(i) * 3u;
      if (at < 32u) { bits.x |= code << at; if (at > 29u) { bits.y |= code >> (32u - at); } } else { bits.y |= code << (at - 32u); }
    }
    if (miss < best) { best = miss; out = bits | vec2u(u32(e0) | (u32(e1) << 8u), 0u); }
  }
  return out;
}`;
export const one = head('vec2u') + line + /* wgsl */ `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy * 4u >= textureDimensions(pic))) { return; }
  take(g.xy); blocks[g.y * how.x + g.x] = steps(0);
}`;
export const two = head('vec4u') + line + /* wgsl */ `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy * 4u >= textureDimensions(pic))) { return; }
  take(g.xy); blocks[g.y * how.x + g.x] = vec4u(steps(0), steps(1));
}`;

// The 64 ways to part a block in two: bit n says which part dot n belongs to. And the dot of the second part whose step is written one bit shorter.
const PARTS = '0xCCCC,0x8888,0xEEEE,0xECC8,0xC880,0xFEEC,0xFEC8,0xEC80,0xC800,0xFFEC,0xFE80,0xE800,0xFFE8,0xFF00,0xFFF0,0xF000,0xF710,0x008E,0x7100,0x08CE,0x008C,0x7310,0x3100,0x8CCE,0x088C,0x3110,0x6666,0x366C,0x17E8,0x0FF0,0x718E,0x399C,0xAAAA,0xF0F0,0x5A5A,0x33CC,0x3C3C,0x55AA,0x9696,0xA55A,0x73CE,0x13C8,0x324C,0x3BDC,0x6996,0xC33C,0x9966,0x0660,0x0272,0x04E4,0x4E40,0x2720,0xC936,0x936C,0x39C6,0x639C,0x9336,0x9CC6,0x817E,0xE718,0xCCF0,0x0FCC,0x7744,0xEE22'.replace(/,/g, 'u,') + 'u',
  SHORT = '15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,2,8,2,2,8,8,15,2,8,2,2,8,8,2,2,15,15,6,8,2,8,15,15,2,8,2,2,2,15,15,6,6,2,6,8,15,15,2,2,15,15,15,15,15,2,2,15';
export const four = head('vec4u') + /* wgsl */ `
const PARTS = array<u32, 64>(${PARTS});
const SHORT = array<u32, 64>(${SHORT});
const W2 = array<f32, 4>(0.0, 21.0, 43.0, 64.0);
const W3 = array<f32, 8>(0.0, 9.0, 18.0, 27.0, 37.0, 46.0, 55.0, 64.0);
const W4 = array<f32, 16>(0.0, 4.0, 9.0, 13.0, 17.0, 21.0, 26.0, 30.0, 34.0, 38.0, 43.0, 47.0, 51.0, 55.0, 60.0, 64.0);
fn weight(n: u32, k: u32) -> f32 { if (n == 4u) { return W2[k]; } if (n == 8u) { return W3[k]; } return W4[k]; }

var<private> word: vec4u; var<private> at: u32;
fn put(v: u32, bits: u32) { let w = at >> 5u; let s = at & 31u; word[w] |= v << s; if (s + bits > 32u) { word[w + 1u] |= v >> (32u - s); } at += bits; }

struct Ends { a: vec4u, b: vec4u, pa: u32, pb: u32, miss: f32 } // a, b: as they are written, without the last shared bit
var<private> step1: array<u32, 16>; // the last answer of \`fit\`, for the dots it was asked about

/** The nearest end that can be written: \`bits\` a channel, and below them one more bit that all channels share (last: 0, 1; 2: there is none). As it is read again. */
fn whole(q: vec4u, bits: u32, last: u32) -> vec4f { let n = bits + select(1u, 0u, last == 2u); let v = select((q << vec4u(1u)) | vec4u(last), q, last == 2u) << vec4u(8u - n); return vec4f(v | (v >> vec4u(n))); }
fn near(e: vec4f, bits: u32, last: u32) -> vec4u { let most = f32((1u << bits) - 1u); if (last == 2u) { return vec4u(clamp(round(e / 255.0 * most), vec4f(0.0), vec4f(most))); }
  let n = f32((2u << bits) - 1u); return vec4u(clamp(round((e / 255.0 * n - f32(last)) * 0.5), vec4f(0.0), vec4f(most))); }

/** The line through the colours of the dots in \`who\` that misses them least. use: which channels count; bits a channel; shared: 0 no shared bit, 1 one for each end, 2 one for both; n: steps along it. */
fn fit(who: u32, use1: vec4f, bits: u32, shared1: u32, n: u32) -> Ends {
  var mid = vec4f(0.0); var many = 0.0;
  for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 1u) { mid += px[i]; many += 1.0; } }
  mid /= many;
  var c0 = vec4f(0.0); var c1 = vec4f(0.0); var c2 = vec4f(0.0); var c3 = vec4f(0.0);
  for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 1u) { let d = (px[i] - mid) * use1; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; c3 += d * d.w; } }
  var way = c0; if (c1.y > way.x) { way = c1; } if (c2.z > max(c0.x, c1.y)) { way = c2; } if (c3.w > max(c0.x, max(c1.y, c2.z))) { way = c3; }
  for (var k = 0; k < 6; k++) { let m = max(max(abs(way.x), abs(way.y)), max(abs(way.z), abs(way.w))); if (m < 1e-6) { break; } way /= m; way = vec4f(dot(c0, way), dot(c1, way), dot(c2, way), dot(c3, way)); }
  let long = length(way); if (long > 1e-6) { way /= long; } else { way = vec4f(0.0); }
  var lo = 1e9; var hi = -1e9;
  for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 1u) { let t = dot((px[i] - mid) * use1, way); lo = min(lo, t); hi = max(hi, t); } }
  var a = mid + way * lo; var b = mid + way * hi;
  var best: Ends; best.miss = 1e30;
  for (var round1 = 0; round1 < 3; round1++) {
    a = clamp(a, vec4f(0.0), vec4f(255.0)); b = clamp(b, vec4f(0.0), vec4f(255.0));
    var pa = 2u; var pb = 2u;
    if (shared1 > 0u) {
      var m: array<f32, 4>; // how far off each end is with 0 and with 1 as its last bit
      for (var p = 0u; p < 2u; p++) { let da = (whole(near(a, bits, p), bits, p) - a) * use1; let db = (whole(near(b, bits, p), bits, p) - b) * use1; m[p] = dot(da, da); m[p + 2u] = dot(db, db); }
      if (shared1 == 2u) { pa = select(0u, 1u, m[1] + m[3] < m[0] + m[2]); pb = pa; } else { pa = select(0u, 1u, m[1] < m[0]); pb = select(0u, 1u, m[3] < m[2]); }
    }
    let qa = near(a, bits, pa); let qb = near(b, bits, pb); let ea = whole(qa, bits, pa); let eb = whole(qb, bits, pb);
    let d = (eb - ea) * use1; let dd = max(dot(d, d), 1e-6); var miss = 0.0; var now: array<u32, 16>;
    var aa = 0.0; var ab = 0.0; var bb = 0.0; var ax = vec4f(0.0); var bx = vec4f(0.0);
    for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 0u) { continue; }
      let t = clamp(dot((px[i] - ea) * use1, d) / dd, 0.0, 1.0); let k = u32(round(t * f32(n - 1u))); let w = weight(n, k);
      let r = (floor((ea * (64.0 - w) + eb * w + 32.0) / 64.0) - px[i]) * use1; miss += dot(r, r); now[i] = k;
      let v = w / 64.0; let u = 1.0 - v; aa += u * u; ab += u * v; bb += v * v; ax += px[i] * u; bx += px[i] * v;
    }
    if (miss < best.miss) { best = Ends(qa, qb, pa, pb, miss); for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 1u) { step1[i] = now[i]; } } }
    if (miss == 0.0) { break; }
    let det = aa * bb - ab * ab; if (abs(det) < 1e-4) { break; } // the best ends for these steps
    a = (ax * bb - bx * ab) / det; b = (bx * aa - ax * ab) / det;
  }
  return best;
}
struct Sums { mid: vec4f, many: f32, c: mat4x4f } // what some dots add up to, and their products
fn sums(who: u32, use1: vec4f) -> Sums { var s: Sums; for (var i = 0u; i < 16u; i++) { if (((who >> i) & 1u) == 1u) { let d = (px[i] - 128.0) * use1; s.mid += d; s.many += 1.0; s.c += mat4x4f(d * d.x, d * d.y, d * d.z, d * d.w); } } return s; }
/** What is left beside the best line through these dots, roughly: enough to choose how to part a block. */
fn beside(s: Sums) -> f32 {
  let m = s.mid / s.many; let c = s.c - mat4x4f(s.mid * m.x, s.mid * m.y, s.mid * m.z, s.mid * m.w);
  var way = c * vec4f(1.0, 0.9, 0.8, 0.7); if (dot(way, way) < 1e-3) { way = c * vec4f(1.0, -1.0, 1.0, -1.0); }
  for (var k = 0; k < 3; k++) { let l = length(way); if (l < 1e-6) { break; } way = c * (way / l); }
  return max(c[0].x + c[1].y + c[2].z + c[3].w - length(way), 0.0);
}
fn turned(e: Ends, flip: bool) -> Ends { if (flip) { return Ends(e.b, e.a, e.pb, e.pa, e.miss); } return e; }
fn steps(n: u32, bits: u32, short0: u32, short1: u32, flip0: bool, flip1: bool, who: u32, s: array<u32, 16>) {
  for (var i = 0u; i < 16u; i++) { let second = ((who >> i) & 1u) == 1u; var k = s[i]; if (select(flip0, flip1, second)) { k = n - 1u - k; } put(k, bits - select(0u, 1u, i == short0 || i == short1)); }
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy * 4u >= textureDimensions(pic))) { return; }
  take(g.xy);
  var lo = vec4f(255.0); var hi = vec4f(0.0); for (var i = 0; i < 16; i++) { lo = min(lo, px[i]); hi = max(hi, px[i]); }
  let plain = lo.w == 255.0; let each = vec4f(1.0); let rgb = vec4f(1.0, 1.0, 1.0, 0.0);
  // mode 6: one line through all four channels, sixteen steps
  let e6 = fit(0xffffu, each, 7u, 1u, 16u); var best = e6.miss; var s = step1;
  word = vec4u(0u); at = 0u; let f6 = s[0] > 7u; let t6 = turned(e6, f6);
  put(64u, 7u); for (var c = 0; c < 4; c++) { put(t6.a[c], 7u); put(t6.b[c], 7u); } put(t6.pa, 1u); put(t6.pb, 1u); steps(16u, 4u, 0u, 99u, f6, f6, 0u, s);
  var out = word;
  if (best > 0.0) {
    // mode 5: one channel goes its own way, four steps each. Which one: where the other three then lie best on a line
    { var turn = 0u; var least = 1e30;
      for (var k = select(0u, 1u, plain); k < 4u; k++) { var use5 = each; use5[(k + 3u) & 3u] = 0.0; let m = beside(sums(0xffffu, use5)); if (m < least) { least = m; turn = k; } }
      let was = px;
      if (turn > 0u) { for (var i = 0; i < 16; i++) { let c = px[i][turn - 1u]; px[i][turn - 1u] = px[i].w; px[i].w = c; } }
      let c5 = fit(0xffffu, rgb, 7u, 0u, 4u); let sc = step1; let a5 = fit(0xffffu, vec4f(0.0, 0.0, 0.0, 1.0), 8u, 0u, 4u); let sa = step1; px = was;
      if (c5.miss + a5.miss < best) { best = c5.miss + a5.miss; word = vec4u(0u); at = 0u; let fc = sc[0] > 1u; let fa = sa[0] > 1u; let tc = turned(c5, fc); let ta = turned(a5, fa);
        put(32u, 6u); put(turn, 2u); for (var c = 0; c < 3; c++) { put(tc.a[c], 7u); put(tc.b[c], 7u); } put(ta.a.w, 8u); put(ta.b.w, 8u); steps(4u, 2u, 0u, 99u, fc, fc, 0u, sc); steps(4u, 2u, 0u, 99u, fa, fa, 0u, sa); out = word; }
    }
    // modes 1 and 3 (no alpha) and 7: the block in two parts, a line for each
    if (best <= 16.0) { blocks[g.y * how.x + g.x] = out; return; } // less than half a step of 255 off: good
    let use1 = select(each, rgb, plain); let whole1 = sums(0xffffu, use1); var least = vec2f(1e30); var which = vec2u(0u);
    for (var k = 0u; k < 64u; k++) { let a = sums(PARTS[k], use1); let m = beside(a) + beside(Sums(whole1.mid - a.mid, whole1.many - a.many, whole1.c - a.c));
      if (m < least.x) { least = vec2f(m, least.x); which = vec2u(k, which.x); } else if (m < least.y) { least.y = m; which.y = k; } }
    for (var t = 0; t < 2; t++) {
      if (least[t] >= best) { break; }
      let p = which[t]; let who = PARTS[p]; let short1 = SHORT[p];
      for (var m = 0; m < 2; m++) { // 1, then 3; with alpha only 7
        if (!plain && m == 1) { break; }
        let bits = select(5u, select(7u, 6u, m == 0), plain); let n = select(4u, 8u, plain && m == 0); let one1 = select(1u, 2u, plain && m == 0);
        let a = fit(~who & 0xffffu, use1, bits, one1, n); let b = fit(who, use1, bits, one1, n); let sb = step1;
        if (a.miss + b.miss >= best) { continue; }
        best = a.miss + b.miss; word = vec4u(0u); at = 0u; let fa = sb[0] >= n / 2u; let fb = sb[short1] >= n / 2u; let ta = turned(a, fa); let tb = turned(b, fb);
        if (!plain) { put(128u, 8u); } else if (m == 0) { put(2u, 2u); } else { put(8u, 4u); } put(p, 6u);
        for (var c = 0; c < select(4, 3, plain); c++) { put(ta.a[c], bits); put(ta.b[c], bits); put(tb.a[c], bits); put(tb.b[c], bits); }
        if (one1 == 2u) { put(ta.pa, 1u); put(tb.pa, 1u); } else { put(ta.pa, 1u); put(ta.pb, 1u); put(tb.pa, 1u); put(tb.pb, 1u); }
        steps(n, select(2u, 3u, n == 8u), 0u, short1, fa, fb, who, sb); out = word;
      }
    }
  }
  blocks[g.y * how.x + g.x] = out;
}`;
