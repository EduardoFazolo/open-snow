import { wgslFn, sampler, vec3, dFdx, dFdy } from 'three/tsl';
import { PLACES } from './sky.js';
import { SOAK } from './noise.js';
import { TILE, FACES } from './tiles.js';
// Snow that is a thing of its own: a ball he rolls or holds, crumbs that fall. Port of crustOn and snowOnThings in world/look.mjs of wobble-fx (MIT, see LICENSE): crystals and lumps laid on from three sides,
// thin rims the sun shines through, blue undersides. p, up: place and direction in the thing's own axes, so the crust turns with it; x, y, z: those axes in the world.
const thing = wgslFn(`fn wbThing(p: vec3<f32>, up0: vec3<f32>, x: vec3<f32>, y: vec3<f32>, z: vec3<f32>, dx: vec3<f32>, dy: vec3<f32>, view: vec3<f32>, thick: f32, open: f32, sunny: f32, rough: f32, sun: vec3<f32>, sunColor: vec3<f32>, crystals: texture_2d<f32>, clods: texture_2d_array<f32>, sky: texture_2d<f32>, s: sampler) -> vec3<f32> {
  var side = up0 * up0 * up0 * up0; side /= side.x + side.y + side.z; let far = length(view);
  let a = textureSampleGrad(crystals, s, p.zy / 0.3, dx.zy / 0.3, dy.zy / 0.3) ${FACES}; let b = textureSampleGrad(crystals, s, p.xz / 0.3, dx.xz / 0.3, dy.xz / 0.3) ${FACES}; let c = textureSampleGrad(crystals, s, p.xy / 0.3, dx.xy / 0.3, dy.xy / 0.3) ${FACES};
  let d = textureSampleGrad(clods, s, p.zy / 0.62, 0, dx.zy / 0.62, dy.zy / 0.62).xy; let e = textureSampleGrad(clods, s, p.xz / 0.62, 0, dx.xz / 0.62, dy.xz / 0.62).xy; let f = textureSampleGrad(clods, s, p.xy / 0.62, 0, dx.xy / 0.62, dy.xy / 0.62).xy;
  let tip = side.x * vec3<f32>(0.0, a.y, a.x) + side.y * vec3<f32>(b.x, 0.0, b.y) + side.z * vec3<f32>(c.x, c.y, 0.0); let lump = side.x * vec3<f32>(0.0, d.y, d.x) + side.y * vec3<f32>(e.x, 0.0, e.y) + side.z * vec3<f32>(f.x, f.y, 0.0);
  let gaps = mix(0.55, dot(side, vec3<f32>(a.z, b.z, c.z)), 1.0); let own = normalize(up0 + tip * min(1.5, 0.42 + 0.16 * far) - lump * rough); let up = normalize(x * own.x + y * own.y + z * own.z); let to = -view / far;
  let facing = dot(up, sun); let lands = max(0.0, (facing + 0.02) / 1.02); let ahead = max(0.0, dot(to, sun));
  let through = 0.0020 / (thick + ${SOAK}) * exp(-thick * vec3<f32>(9.0, 4.0, 0.0)) * (0.10 + 0.90 * pow(ahead, 3.0)) * smoothstep(0.35, -0.35, facing);
  let arrives = (vec3<f32>(lands) + through * 0.7) * sunny * (0.90 + 0.9 * pow(ahead, 4.0)); let keeps = vec3<f32>(0.69, 0.81, 0.91);
  let bounce = sunColor * max(0.0, sun.y) * 0.07 * (0.5 - 0.5 * up.y);
  return (arrives * sunColor + (textureSampleLevel(sky, s, wbSkyPlace3(up, sun), 0.0).rgb + bounce) * open / (1.0 - keeps * (1.0 - open))) * vec3<f32>(0.91, 0.94, 0.97) * (0.52 + 0.84 * gaps); }
${PLACES.replace('wbSkyPlace', 'wbSkyPlace3')}`);
/** view: from the thing to the eye. by: any picture that repeats and is read smoothly; its sampler serves all of them. */
export const thingColor = (look, { p, up, axes = [vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1)], view, thick, open, sunny, rough = 0.17, by }) => {
  const at = p.toVar(), { crystals, clods, sky } = look.maps;
  return thing({ p: at, up0: up, x: axes[0], y: axes[1], z: axes[2], dx: dFdx(at), dy: dFdy(at), view, thick, open, sunny, rough, sun: look.sun, sunColor: look.sunHere, crystals, clods, sky, s: sampler(by) }).mul(look.level);
};

// Heaps the plough left, caps on boxes and posts: the ground's own crystals and clods laid on from three sides, clods as big as a fist and three times as large, and less sky between them. Without it a heap was a smooth
// plastic hump beside living snow, most of all in the shade. Gives the direction the surface then has, and how much of the light its hollows let in: in the shade by the same rule as the snow it lies on (side1 in look.js), where only the sky tells a side from a top.
// The large lumps are read as rounded as they are at a hand's breadth (big): three times their size, the flat faces of broken blocks looked like panes of glass.
const crust = wgslFn(`fn wbHeap(near: vec3<f32>, up0: vec3<f32>, wide: vec3<f32>, a30: vec3<f32>, a11: vec3<f32>, pixel: f32, crystals: texture_2d<f32>, clods: texture_2d_array<f32>, lumps: texture_2d<f32>, s: sampler, sun: vec3<f32>, velvet: f32) -> vec4<f32> {
  var side = up0 * up0 * up0 * up0; side /= side.x + side.y + side.z; let gap = length(near) * pixel; let fine = max(0.0, log2(gap / ${TILE} * 1024.0)); let mid = max(0.0, log2(gap / 1.1 * 1024.0)); let big = max(4.2, mid - 1.7);
  var tip = vec3<f32>(0.0); var lean = vec3<f32>(0.0); var high = 0.0; var pits = 0.0;
  for (var i = 0; i < 3; i++) { let much = side[i]; if (much < 0.03) { continue; }
    let q = select(select(near.xy, near.xz, i == 1), near.zy, i == 0); let a = select(select(a30.xy, a30.xz, i == 1), a30.zy, i == 0); let b = select(select(a11.xy, a11.xz, i == 1), a11.zy, i == 0); let w = select(select(wide.xy, wide.xz, i == 1), wide.zy, i == 0);
    let c = textureSampleLevel(crystals, s, q / ${TILE} + a, fine) ${FACES}; let d = textureSampleLevel(clods, s, q / 1.1 + b, 0, mid).xy; let e = textureSampleLevel(clods, s, w, 0, big).xy;
    high += much * (0.35 * textureSampleLevel(lumps, s, q / 1.1 + b, mid).x + 0.65 * textureSampleLevel(lumps, s, w, big).x); pits += much * c.z;
    let t = c.xy * 0.42 - d * 0.20 - e * 0.24; tip += much * select(select(vec3<f32>(t.x, t.y, 0.0), vec3<f32>(t.x, 0.0, t.y), i == 1), vec3<f32>(0.0, t.y, t.x), i == 0); }
  let up = normalize(up0 + tip); let to = sun.xz / max(length(sun.xz), 1e-4); let side1 = exp(clamp(velvet * dot(up - up0, vec3<f32>(0.51 * to.x, 0.86, 0.51 * to.y)), -0.7, 0.5));
  return vec4<f32>(up, side1 * (0.90 + 0.20 * smoothstep(0.05, 0.62, high)) * (0.80 + 0.54 * pits)); }`);
export const heaped = (look, { near3, n, wp, pixel, by }) => crust({ near: near3, up0: n, wide: wp.div(3.37).fract(), a30: look.a30, a11: look.a11, pixel, crystals: look.maps.crystals, clods: look.maps.clods, lumps: look.lumps, s: sampler(by), sun: look.sun, velvet: look.velvet.z });
