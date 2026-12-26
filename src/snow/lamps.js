import { Vector4 } from 'three/webgpu';
import { If, Loop, distance, dot, float, mix, smoothstep, uint, uniform, uniformArray, wgslFn } from 'three/tsl';
// The light of the street lamps on the snow. It comes from where the lantern hangs: the slopes of wheel ways, paths, dents and heaps turn towards it or away from it, most of
// all where it comes in flat between two lamps. A map of light could not do that: it says how much, never from where.
// The ground is handed the nearest lamps as plain numbers, a new list each picture. Looked up in a map by every pixel they cost 5 % of the whole picture, however short the lists.
// Further off, where no slope of a street can be seen any more, the glow map of the roads (roads_4m.rg8) goes on in the same brightness: `lampGlow`.
export const REACH = 28, // so far a lamp lights the snow
  HANG = 4.95, // the lantern over the snow (streetLights in src/resort/lifts.js)
  MOST = 24,
  FAR = 90; // lamps further than this from the eye are left to the glow map

export class Lamps {
  all = []; // [x, height of the lantern, z] each
  near = uniformArray(Array.from({ length: MOST }, () => new Vector4()));
  many = uniform(0, 'uint');
  eye = uniform(new Vector4(0, 0, 1, 2)); // x, z, and from where to where the glow map takes over
  /** points: [x, y, z, ...]. height(x, z): the snow at the foot of a lamp. */
  hang(points, height) {
    for (let k = 0; k + 2 < points.length; k += 3) this.all.push([points[k], height(points[k], points[k + 2]) + HANG, points[k + 2]]);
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
      if (sides.every(([a, b, c, w]) => a * l[0] + b * l[1] + c * l[2] + w > -REACH * Math.hypot(a, c) - 40 * Math.abs(b))) this.near.array[n++].set(...l, 0); // the snow may lie up to 40 m higher or lower than the lamp
    this.many.value = n;
    this.eye.value.set(x, z, end * 0.6, end);
  }
}
const one = wgslFn(/* wgsl */ `fn oneLamp(d: vec3<f32>, r2: f32, n: vec3<f32>) -> f32 {
  let h = clamp(d.y, 1.5, 12.0); let d2 = r2 + h * h; let end = 1.0 - r2 / ${REACH * REACH}.0;
  // A little of it goes round every bump inside the snow, and some comes back from the snow about.
  return (max((dot(n.xz, d.xz) + n.y * h) / sqrt(d2) + 0.06, 0.0) / 1.06 + 0.05) * end * end * 37.0 / (d2 + 12.0);
}`);
/** p: x, height of the snow, z. n: the way the snow faces. glow: `lampGlow` there. Comes back: how bright lamps light it, about 1 right under one. Only inside an `Fn`. */
export function lampSnow({ near, many, eye }, p, n, glow) {
  const away = smoothstep(eye.z, eye.w, distance(p.xz, eye.xy)).toVar(), sum = float(0).toVar();
  If(away.lessThan(1), () => {
    Loop({ start: uint(0), end: many, type: 'uint', condition: '<' }, ({ i }) => {
      const d = near.element(i).xyz.sub(p).toVar(), r2 = dot(d.xz, d.xz).toVar();
      If(r2.lessThan(REACH * REACH), () => { sum.addAssign(one({ d, r2, n })); });
    });
  });
  return mix(sum, glow, away);
}
/** The same from the glow map (g, 0 to 1), without a direction: measured against `lampSnow` on level snow round all 1986 lamps. */
export const lampGlow = g => g.mul(g).mul(g).mul(g).mul(0.8);
