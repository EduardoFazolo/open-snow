import { Vector4 } from 'three/webgpu';
import { If, Loop, distance, dot, mix, smoothstep, uint, vec2, wgslFn } from 'three/tsl';
import { uniform, uniformArray } from '../shared.js';
import { LAMPS, REACH, head } from '../resort/lampfile.js';
// The light of the street lamps on the snow. It comes from where the lantern hangs: the slopes of wheel ways, paths, dents and heaps turn towards it or away from it, most of
// all where it comes in flat between two lamps. A map of light could not do that: it says how much, never from where.
// The ground is handed the nearest lamps as plain numbers, a new list each picture. Looked up in a map by every pixel they cost 5 % of the whole picture, however short the lists.
// Further off, where no slope of a street can be seen any more, the glow map of the roads (roads_4m.rg8) goes on in the same brightness: `lampGlow`.
// There are two kinds (LAMPS in src/resort/lampfile.js): high orange ones and low pairs of white globes. Their light is added up apart, so everything here comes as two numbers: orange, white.
export const MOST = 24,
  FAR = 90; // lamps further than this from the eye are left to the glow map

export class Lamps {
  all = []; // [x, height of the lantern, z, which kind] each
  near = uniformArray(Array.from({ length: MOST }, () => new Vector4()));
  many = uniform(0, 'uint');
  eye = uniform(new Vector4(0, 0, 1, 2)); // x, z, and from where to where the glow map takes over
  /** list: from lampfile.js. height(x, z): the snow at the foot of a lamp. */
  hang(list, height) {
    for (const l of list) this.all.push(head(l, height));
  }
  /** The nearest to an eye at x, z. sides: planes [x, y, z, w] everything he sees lies inside of; a lamp that only lights snow beyond one of them is left out. The first one that finds no room decides how far they serve, so none ever lights up or goes out before his eyes. */
  gather(x, z, sides = []) {
    const found = [];
    for (const l of this.all) {
      const d = (l[0] - x) ** 2 + (l[2] - z) ** 2;
      if (d < FAR ** 2) found.push([d, l]);
    }
    found.sort((a, b) => a[0] - b[0]);
    const end = Math.max(1, (found.length > MOST ? Math.sqrt(found[MOST][0]) : FAR) - REACH);
    let n = 0;
    for (const [, l] of found.slice(0, MOST))
      if (sides.every(([a, b, c, w]) => a * l[0] + b * l[1] + c * l[2] + w > -REACH * Math.hypot(a, c) - 40 * Math.abs(b))) this.near.array[n++].set(...l); // the snow may lie up to 40 m higher or lower than the lamp
    this.many.value = n;
    this.eye.value.set(x, z, end * 0.6, end);
  }
}
const one = wgslFn(/* wgsl */ `fn oneLamp(d: vec3<f32>, r2: f32, n: vec3<f32>, low: f32) -> vec2<f32> {
  let h = clamp(d.y, 1.5, 14.0); let d2 = r2 + h * h; let end = 1.0 - r2 / ${REACH * REACH}.0;
  // A little of it goes round every bump inside the snow, and some comes back from the snow about.
  let much = (max((dot(n.xz, d.xz) + n.y * h) / sqrt(d2) + 0.06, 0.0) / 1.06 + 0.05) * end * end * mix(${LAMPS[0].power.toFixed(1)}, ${LAMPS[1].power.toFixed(1)}, low) * (1.0 - ${LAMPS[0].beam} * (1.0 - low) * (1.0 - pow(h * h / d2, 8.0))) / (d2 + mix(${LAMPS[0].soft.toFixed(1)}, ${LAMPS[1].soft.toFixed(1)}, low));
  return vec2<f32>(1.0 - low, low) * much;
}`);
/** p: x, height of the snow, z. n: the way the snow faces. glow: the same from the map, for far away. Comes back: how bright the lamps of each kind light it, about 0.4 right under one. Only inside an `Fn`. */
export function lampSnow({ near, many, eye }, p, n, glow) {
  const away = smoothstep(eye.z, eye.w, distance(p.xz, eye.xy)).toVar(), sum = vec2(0).toVar();
  If(away.lessThan(1), () => {
    Loop({ start: uint(0), end: many, type: 'uint', condition: '<' }, ({ i }) => {
      const l = near.element(i), d = l.xyz.sub(p).toVar(), r2 = dot(d.xz, d.xz).toVar();
      If(r2.lessThan(REACH * REACH), () => { sum.addAssign(one({ d, r2, n, low: l.w })); });
    });
  });
  return mix(sum, glow, away);
}
// A wall, a car, a person: here it matters whether they stand below the lamp or above it. The high one has a hood, over it all is dark; a globe shines to all sides.
// Beside its beam it is not as dark as on the snow: the bright place at its foot shines back at them.
const oneOn = wgslFn(/* wgsl */ `fn oneLampOn(d: vec3<f32>, r2: f32, n: vec3<f32>, low: f32) -> vec2<f32> {
  let d2 = max(r2 + d.y * d.y, 0.04); let long = sqrt(d2); let end = 1.0 - r2 / ${REACH * REACH}.0;
  let much = (max(dot(n, d) / long + 0.06, 0.0) / 1.06 + 0.05) * end * end * mix(${LAMPS[0].power.toFixed(1)} * smoothstep(-0.12, 0.3, d.y / long), ${LAMPS[1].power.toFixed(1)}, low) * (1.0 - ${LAMPS[0].beam * 0.6} * (1.0 - low) * (1.0 - pow(d.y * d.y / d2, 8.0))) / (d2 + mix(${LAMPS[0].soft.toFixed(1)}, ${LAMPS[1].soft.toFixed(1)}, low));
  return vec2<f32>(1.0 - low, low) * much;
}`);
/** The same for whatever stands on the ground, and what the lit snow at its feet throws back up. glow: the light on level snow there, from the map. */
export function lampThing({ near, many, eye }, p, n, glow) {
  const away = smoothstep(eye.z, eye.w, distance(p.xz, eye.xy)).toVar(), sum = vec2(0).toVar();
  If(away.lessThan(1), () => {
    Loop({ start: uint(0), end: many, type: 'uint', condition: '<' }, ({ i }) => {
      const l = near.element(i), d = l.xyz.sub(p).toVar(), r2 = dot(d.xz, d.xz).toVar();
      If(r2.lessThan(REACH * REACH), () => { sum.addAssign(oneOn({ d, r2, n, low: l.w })); });
    });
  });
  return mix(sum, glow.mul(n.y.mul(0.5).add(0.5)), away).add(glow.mul(n.y.mul(-0.22).add(0.22)));
}
/** The orange share from the glow map (g, 0 to 1), without a direction, for villages beyond the town map of src/resort/spill.js: measured against `lampSnow` on level snow. */
export const lampGlow = g => g.mul(g).mul(g).mul(g).mul(0.45);
