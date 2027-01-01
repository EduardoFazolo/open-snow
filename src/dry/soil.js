// What lies bare on a mountain is not rock everywhere. Where it is flat enough and nothing sticks out, stones lie loose, and below the belt where grass still grows they carry yellow, matted winter grass, most of all
// on slopes that face the sun. Twice the same rule: as a program for the chip (`SOIL`, part of `surfaceFn` in src/terrain-view.js) and in numbers for `ground.dry` (src/dry/rock.js): change both together.
import { belt, mountain, wgsl } from '../mountain.js';
const TOP = [belt(2050), belt(2500)], // metres: from where grass grows thinner, and where the last of it ends
  NOON = mountain.latitude < 0 ? -1 : 1, // which way the sun stands at noon: 1 south
  step = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }, // prettier-ignore
  clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const SOIL = `
// How much of what lies bare is grass (x) and loose stones (y); the rest is rock. stand: how far it sticks out of the snow, t: two slow noises of the place.
fn soilAt(y: f32, n: vec3<f32>, stand: f32, t: vec2<f32>) -> vec2<f32> {
  let sun = clamp(n.z * ${wgsl(2 * NOON)}, -1.0, 1.0);
  let grows = (1.0 - smoothstep(${wgsl(TOP[0])}, ${wgsl(TOP[1])}, y - sun * 200.0)) * (0.62 + 0.5 * sun); let grass = smoothstep(0.42, 0.58, grows + (t.y - 0.5) * 0.8);
  let even = mix(smoothstep(0.70, 0.85, n.y), smoothstep(0.54, 0.72, n.y), grass) * (1.0 - smoothstep(0.6, 1.6, stand)); let loose = smoothstep(0.40, 0.60, even + (t.x - 0.5) * 0.6); return loose * vec2<f32>(grass, 1.0 - grass); // grass holds on where stones have long rolled away
}
// Dead grass, matted and combed down the slope: how high it stands (0..1), how light it is, and which way it rises east and south. Its blades are noise drawn out along the way they lie, some points of it side by
// side: a pattern counted from the origin may not be turned by the slope itself, or it is torn into ruler lines. Blades come in three widths, 3.4, 1.3 and 0.5 cm, and the widest only from where the finest has gone: so there are always strands to see, and never more than two sizes to work out.
// Five looks along a blade, four fifths of the noise's own cell apart: they fall on five different places of a cell. A whole cell apart they all fell on the same one, and every blade was a string of beads.
fn straw(w: vec3<f32>, g: vec2<f32>, pm: f32, nt: texture_3d<f32>, ns: sampler) -> vec4<f32> {
  let a = nz(nt, ns, w / 0.62 + 51.0); let b = nz(nt, ns, w / 0.21 + 53.0); let c = nz(nt, ns, w / 0.074 + 55.0); let seen = 1.0 - smoothstep(0.012, 0.040, pm); let fall = -g / max(length(g), 0.02);
  let veer = clamp(a.y * 0.55 + b.w * 0.60 + c.y * 0.45 * seen, -1.2, 1.2); let d = (fall + vec2<f32>(-fall.y, fall.x) * veer) / sqrt(1.0 + veer * veer); let way = vec3<f32>(d.x, dot(g, d), d.y); // never further round than 50 degrees: turned freely it lay in whorls, like the fur of an animal
  let high = clamp(0.5 + (a.x - 0.5) * 1.5 + (b.x - 0.5) * 0.9, 0.0, 1.0); var o = vec4<f32>(high, 0.40 + (high - 0.5) * 0.74 + (c.x - 0.5) * 0.50 * seen, a.yw * 0.26 + b.yw * 0.30 + c.yw * 0.16 * seen); var l = 0.034;
  for (var k = 0; k < 3; k++) { let see = (1.0 - smoothstep(0.35, 0.80, pm / l)) * select(1.0, smoothstep(0.80, 1.60, pm / 0.0048), k == 0); if (see > 0.0) { var t = vec4<f32>(0.0); for (var i = 0; i < 5; i++) { t += nz(nt, ns, (w + way * ((f32(i) - 2.0) * l * 0.8)) / l + 57.0 + f32(k) * 3.0); }
      let v = t.x / 5.0 - 0.5; let blade = (clamp(v * 2.6, -0.5, 0.5) + 0.55 * smoothstep(0.06, 0.13, v)) * see * (0.60 + 0.8 * c.x); o.y += blade; o.x += blade * 0.30; o += vec4<f32>(0.0, 0.0, t.yw * (see * 0.18)); } l *= 0.376; } // here and there a single pale straw
  let lit = max(o.y, 0.0); return vec4<f32>(o.x, lit / pow(1.0 + lit * lit * lit * lit, 0.25) * 1.15, o.zw);
}
// Loose stones, big ones on top of small ones on top of grit. Each is cut by five faces of its own round a tilted top, so no two have the same outline: how light, how deep between its neighbours (0 deep), which way its face rises.
fn stones(p: vec2<f32>, pm: f32, nt: texture_3d<f32>, ns: sampler) -> vec4<f32> {
  var l = 0.80; var deep = 1.0; let wob = nz(nt, ns, vec3<f32>(p.x, 3.0, p.y) / 0.11).yw * 0.03;
  for (var k = 0; k < 4; k++) { let see = 1.0 - smoothstep(0.12, 0.30, pm / l); if (see <= 0.0) { break; } let q = p / l + wob * (0.4 + 0.5 * f32(k)) + f32(k) * 7.3; let c = floor(q - 0.25); var top = 0.0; var got = vec4<f32>(0.0); var by = 0.0;
    for (var i = 0; i < 4; i++) { let cell = c + vec2<f32>(f32(i & 1), f32(i >> 1u)); var r = fract(vec4<f32>(cell.xyx, cell.y + f32(k) * 17.0) * vec4<f32>(0.1031, 0.1030, 0.0973, 0.1099)); r += dot(r, r.wzxy + 33.33); r = fract((r.xxyz + r.yzzw) * r.zywx);
      if (r.w > array<f32, 4>(0.38, 0.62, 0.85, 2.0)[k]) { continue; } let e = q - cell - 0.25 - 0.5 * r.xy; let lie = (vec2<f32>(r.y, fract(r.z * 5.0)) - 0.5) * 0.9; let wide = 0.24 + 0.24 * fract(r.w * 13.0); var h = wide * (0.45 + 0.5 * r.x) + dot(e, lie); var way = lie;
      for (var j = 0; j < 5; j++) { let s = fract(r.z * f32(j * 7 + 3) + r.x * 3.0); let an = (f32(j) + 0.85 * s) * 1.2566 + r.y * 6.2832; let n = vec2<f32>(cos(an), sin(an)) * (1.1 + 2.2 * fract(s * 11.0)); let h2 = wide * (0.62 + 0.5 * fract(s * 7.0)) * length(n) - dot(e, n); if (h2 < h) { h = h2; way = -n * 0.55; } }
      if (h > top) { top = h; got = vec4<f32>(1.0 + (fract(r.x * 9.0) - 0.5) * 0.8, 0.55 + 0.45 * smoothstep(0.0, 0.16, h), way); } else { by = max(by, smoothstep(-0.30, 0.0, h)); } }
    if (top > 0.0) { return mix(vec4<f32>(1.0, 0.85, 0.0, 0.0), vec4<f32>(got.x, got.y * deep, got.zw), see); }
    deep *= 1.0 - 0.55 * by * see; l *= 0.42; }
  return vec4<f32>(0.80, 0.80 * deep, 0.0, 0.0);
}`;
const o = [0, 0];
/** `soilAt` in numbers; the same two numbers every time. */
export function soilAt(y, ny, nz, stand, t0, t1) {
  const sun = clamp(nz * 2 * NOON, -1, 1), grass = step(0.42, 0.58, (1 - step(TOP[0], TOP[1], y - sun * 200)) * (0.62 + 0.5 * sun) + (t1 - 0.5) * 0.8),
    a = step(0.7, 0.85, ny), even = (a + (step(0.54, 0.72, ny) - a) * grass) * (1 - step(0.6, 1.6, stand)), loose = step(0.4, 0.6, even + (t0 - 0.5) * 0.6);
  o[0] = loose * grass, o[1] = loose * (1 - grass);
  return o;
}
/** How high the grass stands there, 0..1: `straw` without its single blades. */
export const straw = (x, y, z, noise) => clamp(0.5 + (noise(x / 0.62 + 51, y / 0.62 + 51, z / 0.62 + 51) - 0.5) * 1.5 + (noise(x / 0.21 + 53, y / 0.21 + 53, z / 0.21 + 53) - 0.5) * 0.9, 0, 1);
