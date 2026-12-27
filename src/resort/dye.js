// The coloured lines in a snowpark, sprayed on by hand every morning: across the lip, down both edges of the ramp, and where the landing begins.
// White on white nobody sees an edge coming; with them the eye knows where the snow ends. The colour sits in the snow itself: it only takes red
// and green out of what the snow throws back, so sun, shade, tracks and thrown snow stay what they are.
import { wgslFn } from 'three/tsl';

/** A function (place, metres a pixel covers) -> colour the snow is multiplied with, or null when there are no jumps (src/resort/park.js). The few numbers stand in the program itself. */
export function dye(jumps) {
  if (!jumps?.length) return null;
  const f = v => v.toFixed(3),
    rows = jumps.flatMap(k => [`vec4f(${[k.x, k.z, k.dx, k.dz].map(f)})`, `vec4f(${[k.run, k.wide / 2, k.table, k.x * 0.37].map(f)})`]),
    [x0, x1, z0, z1] = [Math.min(...jumps.map(k => k.x)), Math.max(...jumps.map(k => k.x)), Math.min(...jumps.map(k => k.z)), Math.max(...jumps.map(k => k.z))];
  return wgslFn(`fn dyeFn(p: vec2f, px: f32) -> vec3f {
    if (p.x < ${f(x0 - 40)} || p.x > ${f(x1 + 40)} || p.y < ${f(z0 - 40)} || p.y > ${f(z1 + 40)}) { return vec3f(1.0); }
    var jumps = array<vec4f, ${rows.length}>(${rows.join(', ')});
    var much = 0.0;
    for (var i = 0; i < ${jumps.length}; i++) {
      let a = jumps[i * 2]; let b = jumps[i * 2 + 1]; let d = p - a.xy;
      if (dot(d, d) > 1600.0) { continue; }
      // sprayed from a can on a stick: the hand wavers and the line is thin where it went fast
      let u = dot(d, a.zw); let v = d.y * a.z - d.x * a.w;
      let wave = 0.05 * sin(v * 1.9 + b.w) + 0.03 * sin(v * 4.7 + b.w * 2.0); let sway = 0.05 * sin(u * 1.3 + b.w) + 0.03 * sin(u * 3.1);
      let at = abs(v); let inside = 1.0 - smoothstep(b.y - 0.1, b.y + 0.15, at);
      let lip = dyeLine(u + 1.05 + wave, 0.22, px) * inside;
      let edge = dyeLine(at - b.y + 0.2 + sway, 0.11, px) * step(-0.75 * b.x, u) * step(u, -0.9) * (0.75 + 0.25 * sin(u * 2.3 + b.w));
      let down = dyeLine(u - b.z - 1.0 + wave * 2.0, 0.16, px) * (1.0 - smoothstep(b.y + 1.6, b.y + 2.0, at)) * smoothstep(-0.2, 0.2, sin(at * 2.6));
      let side = dyeLine(at - b.y - 1.8 + sway, 0.12, px) * step(b.z + 1.0, u) * step(u, b.z + 19.0) * smoothstep(-0.2, 0.2, sin(u * 2.1));
      much = max(much, max(lip, max(edge * 0.8, max(down, side) * 0.8)));
    }
    if (much <= 0.0) { return vec3f(1.0); }
    let mist = 0.62 + 0.38 * smoothstep(0.15, 0.7, mix(dyeNoise(p * 4.0) * 0.5 + dyeNoise(p * 31.0) * 0.5, 0.55, smoothstep(0.02, 0.15, px)));
    return mix(vec3f(1.0), vec3f(0.05, 0.26, 0.82), much * mist);
  }
  fn dyeHash(c: vec2f) -> f32 { let h = fract(c * vec2f(0.1031, 0.103)); let k = h + dot(h, h.yx + 33.33); return fract((k.x + k.y) * k.x); }
  fn dyeNoise(p: vec2f) -> f32 {
    let c = floor(p); let f = p - c; let w = f * f * (3.0 - 2.0 * f);
    return mix(mix(dyeHash(c), dyeHash(c + vec2f(1.0, 0.0)), w.x), mix(dyeHash(c + vec2f(0.0, 1.0)), dyeHash(c + vec2f(1.0, 1.0)), w.x), w.y);
  }
  fn dyeLine(d: f32, wide: f32, px: f32) -> f32 {
    // soft at the edge, and thinner than a pixel it only grows paler
    let soft = max(0.05, px * 0.6);
    return (1.0 - smoothstep(wide - soft, wide + soft, abs(d))) * min(1.0, 2.0 * wide / max(px, 1e-4));
  }`);
}
