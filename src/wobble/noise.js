// Snow after wobble-fx "Snow" by dxu (github.com/dxu/wobble-fx, MIT, see LICENSE beside this file), brought from WebGL to this game's WebGPU.
// `scramble` is lowbias32 by Chris Wellons (public domain). All names start with `wb`: helpers must be unique in a shader of the game.
export const NOISE = `
fn wbScramble(v: u32) -> u32 { var x = v; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; return x ^ (x >> 16u); }
fn wbSeed(c: vec2<i32>) -> u32 { return wbScramble(u32(c.x) + wbScramble(u32(c.y) + 0x9e3779b9u)); }
fn wbRandom(seed: ptr<function, u32>) -> f32 { *seed = wbScramble(*seed + 0x9e3779b9u); return f32(*seed >> 8u) / 16777216.0; }
fn wbCorner(c: vec2<i32>, f: vec2<f32>) -> f32 { var s = wbSeed(c); let a = 6.2831853 * wbRandom(&s); return cos(a) * f.x + sin(a) * f.y; }
fn wbCornerIn(x: i32, row: u32, f: vec2<f32>) -> f32 { var s = wbScramble(u32(x) + row); let a = 6.2831853 * wbRandom(&s); return cos(a) * f.x + sin(a) * f.y; }
fn wbWave(p: vec2<f32>) -> f32 {
  let c = vec2<i32>(floor(p)); let f = fract(p); let b = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let r0 = wbScramble(u32(c.y) + 0x9e3779b9u); let r1 = wbScramble(u32(c.y + 1) + 0x9e3779b9u); // as in wbSeed, once a row
  return 1.5 * mix(mix(wbCornerIn(c.x, r0, f), wbCornerIn(c.x + 1, r0, f - vec2<f32>(1.0, 0.0)), b.x), mix(wbCornerIn(c.x, r1, f - vec2<f32>(0.0, 1.0)), wbCornerIn(c.x + 1, r1, f - vec2<f32>(1.0, 1.0)), b.x), b.y);
}
fn wbLayered(q: vec2<f32>, count: i32) -> f32 {
  var p = q; var sum = 0.0; var share = 0.5;
  for (var i = 0; i < count; i++) { sum += share * wbWave(p); p = vec2<f32>(1.62 * p.x - 1.18 * p.y, 1.18 * p.x + 1.62 * p.y) + 17.3; share *= 0.5; }
  return sum;
}`;
export const DITHER = `
fn wbDither(pixel: vec2<f32>) -> f32 { return fract(52.9829189 * fract(dot(pixel, vec2<f32>(0.06711056, 0.00583715)))); }`;
/** Which way the wind blows, seen from above (x, z). */
export const WIND = [0.93, 0.37];
/** How deep light gets into fresh snow before it has bounced every way, in metres. */
export const SOAK = 0.0028;
