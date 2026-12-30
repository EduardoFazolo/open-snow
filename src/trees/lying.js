import { wgslFn, sampler } from 'three/tsl';
import { uniform } from '../shared.js';
import { PLACES } from '../wobble/sky.js';
import { SOAK } from '../wobble/noise.js';
import { FACES } from '../wobble/tiles.js';
// How snow looks that lies on things: the port of world/look.mjs of wobble-fx (MIT, see src/wobble/LICENSE). Its colours, times `look.filled` the brightness of this game.
// Only there when the snow of wobble-fx is (forest.js asks for `t.lies`); without it the forest is drawn as it always was.
const lying = wgslFn(`fn wtLying(up: vec3<f32>, view: vec3<f32>, thick: f32, open: f32, sunny: f32, gaps: f32, sun: vec3<f32>, sunColor: vec3<f32>, sky: texture_2d<f32>, s: sampler) -> vec3<f32> {
  let facing = dot(up, sun); let lands = max(0.0, (facing + 0.02) / 1.02); let toward = max(0.0, dot(-view, sun));
  let through = 0.0020 / (thick + ${SOAK}) * exp(-thick * vec3<f32>(9.0, 4.0, 0.0)) * (0.10 + 0.90 * toward * toward * toward) * smoothstep(0.35, -0.35, facing);
  let arrives = (vec3<f32>(lands) + through * 0.7) * sunny * (0.90 + 0.9 * toward * toward * toward * toward);
  let fromSky = textureSampleLevel(sky, s, wtSkyPlace(up, sun), 0.0).rgb + sunColor * max(sun.y, 0.0) * 0.07 * (0.5 - 0.5 * up.y);
  return (arrives * sunColor + fromSky * open / (1.0 - vec3<f32>(0.69, 0.81, 0.91) * 0.9 * (1.0 - open))) * vec3<f32>(0.91, 0.94, 0.97) * (0.52 + 0.84 * gaps);
}
${PLACES.replace('wbSkyPlace', 'wtSkyPlace')}`);
// Loose snow among needles takes the light as they do: from both sides, and against the sun it lights up (less than there: our crowns shade themselves more coarsely).
const dusted = wgslFn(`fn wtDusted(up: vec3<f32>, view: vec3<f32>, open: f32, sunny: f32, sun: vec3<f32>, sunColor: vec3<f32>, above: vec3<f32>, spread: f32) -> vec3<f32> {
  let toward = max(0.0, dot(-view, sun)); let around = sqrt(dot(up, sun) * dot(up, sun) + spread * 0.64) * 0.32 + 0.34 * toward * toward * toward;
  return vec3<f32>(0.78, 0.82, 0.88) * (sunColor * (sunny * around + max(sun.y, 0.0) * 0.07 * (0.5 - 0.5 * up.y) * open) + above * 1.7 * open); }`);
// The sky over a corner of a twig: worked out per corner, there are far fewer of them than dots.
const above = wgslFn(`fn wtAbove(up: vec3<f32>, sun: vec3<f32>, sky: texture_2d<f32>, s: sampler) -> vec3<f32> { return textureSampleLevel(sky, s, wtSkyPlace2(up, sun), 0.0).rgb; }
${PLACES.replace('wbSkyPlace', 'wtSkyPlace2')}`);
// Crystals, clumps and lumps on any surface, looked at from three sides so they never stretch. p: a place that moves with the bough. Gives the tipped surface, and how deep the gaps are.
// Beyond some 25 m (dot: metres one point of the picture covers) nothing smaller than a fist is left.
const crust = wgslFn(`fn wtCrust(p: vec3<f32>, up: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, far: f32, grain: f32, crystals: texture_2d<f32>, clods: texture_2d_array<f32>, s: sampler) -> vec4<f32> {
  let dot1 = max(length(dx), length(dy)); if (dot1 > 0.09) { return vec4<f32>(up, mix(0.55, 0.3702, grain)); }
  let flat1 = cross(dx, dy); let true1 = select(up, normalize(flat1), dot(flat1, flat1) > 1e-20); // which way the surface really faces: by the smoothed direction steep sides drew ribs
  var a = true1 * true1 * true1 * true1; a /= max(a.x + a.y + a.z, 1e-6); var b = true1 * true1; b /= b.x + b.y + b.z; let fine = smoothstep(0.036, 0.022, dot1); let mid1 = smoothstep(0.09, 0.05, dot1);
  var tip = vec3<f32>(0.0); var lump = vec3<f32>(0.0); var big = vec3<f32>(0.0); var gaps = 0.0; let more = min(1.5, 0.42 + 0.16 * far);
  for (var i = 0; i < 3; i++) {
    let share = a[i]; let wide = b[i]; if (wide < 0.05) { gaps += share * 0.3702; continue; }
    var q = p.zy; var qx = dx.zy; var qy = dy.zy; if (i == 1) { q = p.xz; qx = dx.xz; qy = dy.xz; } if (i == 2) { q = p.xy; qx = dx.xy; qy = dy.xy; }
    var v = vec2<f32>(0.0); var w = textureSampleGrad(clods, s, q / 1.7, 0, qx / 1.7, qy / 1.7).xy * 0.28; var deep = 0.3702;
    if (fine > 0.0) { w += textureSampleGrad(clods, s, q * 1.8235, 0, qx * 1.8235, qy * 1.8235).xy * 0.18 * fine; 
      if (share > 0.03) { let c = textureSampleGrad(crystals, s, q / 0.3, qx / 0.3, qy / 0.3) ${FACES}; v = (c.xy * more + textureSampleGrad(clods, s, q / 0.62, 0, qx / 0.62, qy / 0.62).xy * 0.17) * fine; deep = mix(0.3702, c.z, fine); } }
    gaps += share * deep; if (i == 0) { tip += share * vec3<f32>(0.0, v.y, v.x); big += wide * vec3<f32>(0.0, w.y, w.x); } else if (i == 1) { tip += share * vec3<f32>(v.x, 0.0, v.y); big += wide * vec3<f32>(w.x, 0.0, w.y); } else { tip += share * vec3<f32>(v, 0.0); big += wide * vec3<f32>(w, 0.0); }
  }
  return vec4<f32>(normalize(up - (tip * 0.5 + big * mid1) * grain + vec3<f32>(0.0, 1e-5, 0.0)), mix(0.55, gaps, grain));
}`);
const clumps = wgslFn(`fn wtClumps(p: vec3<f32>, up: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, heights: texture_2d<f32>, s: sampler) -> f32 {
  var a = up * up; a /= max(a.x + a.y + a.z, 1e-5); var sum = 0.0;
  if (a.x > 0.05) { sum += a.x * textureSampleGrad(heights, s, p.zy, dx.zy, dy.zy).r; } if (a.y > 0.05) { sum += a.y * textureSampleGrad(heights, s, p.xz, dx.xz, dy.xz).r; } if (a.z > 0.05) { sum += a.z * textureSampleGrad(heights, s, p.xy, dx.xy, dy.xy).r; }
  return sum; }`);
/** snow: WobbleSnow (src/wobble/game.js). by: a picture whose sampler repeats and is smooth. heights: how high the clods lie, as a node. */
export function lies({ look, heights, by, laden = 0.85 }) {
  const { maps } = look, s = () => sampler(by), light = { sun: look.sun, sunColor: look.sunHere };
  return {
    look, laden: uniform(laden), // how much snow the trees carry: 0 none, 1 as much as they hold
    lying: o => lying({ ...o, ...light, sky: maps.sky, s: s() }).mul(look.level),
    above: up => above({ up, sun: look.sun, sky: maps.sky, s: s() }),
    dusted: o => dusted({ ...o, ...light }).mul(look.level),
    crust: o => crust({ ...o, grain: look.grain, crystals: maps.crystals, clods: maps.clods, s: s() }),
    clumps: o => clumps({ ...o, heights, s: s() }),
  };
}
