import * as THREE from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, dot, float, int, length, max, min, mix, normalize, pow, reflect, sin, cos, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { uniform, uniformArray } from '../shared.js';
import { bringLamps, head, LAMPS } from '../resort/lampfile.js';
import { noiseAt } from '../noise.js';
import { chosen, chosenPanes } from './lights.js';
// The main roads of the villages are kept bare: black asphalt, wet from salt and melted snow (docs/VILLAGE.md). Where it shows and where it is painted white comes from src/snow/street.js, once a spot; here is
// what light does on it. By day it is dark and mirrors a dull sky, at night every lamp stands in it as a long soft streak: that is nothing but the shine of a rough wet floor seen at a flat angle.
const MOST = 18, PANES = 8; // lamps and cars that shine in it at once, and shops
const HIGH = 1.1; // half as high as a shop window
const BEAM = [0.92, 0.96, 1], TAIL = [1, 0.05, 0.03];
const WHITE = [1.9, 1.95, 2.08], WARM = [1.9, 1, 0.45]; // how bright a square metre of shop window is, and of a restaurant's

// Near black the picture's own curve makes a blue sky twice as blue: on the road it is taken back to what the eye sees there, a cool grey.
const dull = (c, k) => mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), k);

const turned = v => vec2(v.x.mul(0.8).sub(v.y.mul(0.6)), v.x.mul(0.6).add(v.y.mul(0.8))).div(2.7);
const GREY = vec3(0.3, 0.6, 0.1), SLAB = [vec3(0.225, 0.222, 0.218), vec3(0.285, 0.258, 0.222)], // a grey stone and a sandy one
  tarred = kind => smoothstep(0.85, 0.62, kind.negate()); // of what is swept: 1 a path of old asphalt, 0 stones

const smooth = (a, b, v) => { const t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
/** Black ice at a place, 0..1, as the picture shows it (`wet` and `glaze`: change both together). frost: how much of the water has frozen (src/snow/state.js). */
export function blackIce(x, y, z, frost) {
  if (frost < 0.02) return 0;
  const damp = noiseAt(x / 6.1, y / 6.1, z / 6.1) * 0.36 + noiseAt((x + 5) / 1.9, (y + 5) / 1.9, (z + 5) / 1.9) * 0.3 + noiseAt((x + 9) / 0.42, (y + 9) / 0.42, (z + 9) / 0.42) * 0.18 + 0.4 * 0.16 + 0.05, edge = 0.62 - 0.14 * frost;
  return smooth(edge, edge + 0.05, damp) * smooth(0, 0.2, frost);
}

export class Asphalt {
  at = uniformArray(Array.from({ length: MOST + PANES }, () => new THREE.Vector4())); // of a shop (from MOST on) w is half its width
  tint = uniformArray(Array.from({ length: MOST + PANES }, () => new THREE.Vector4())); // and here the way it looks
  many = uniform(0, 'int');
  open = uniform(0, 'int'); // so many shops
  shops = null; // the lit ones of the villages: { at: [x, y, z, ...], out, half, warm } (src/resort/details.js)
  lamps = null;
  cars = null; // () => what drives and stands near him (src/people/cars.js)
  /** t: the ground (terrain-view.js), noise: its cube of noise, streetAt, settsAt(place, metres a pixel): what street.js says. */
  constructor(t, ground, noise, streetAt, settsAt) {
    Object.assign(this, { t, ground, noise, streetAt, settsAt });
    bringLamps().then(b => b && Object.assign(this, { lamps: b.points, posts: b.list })).catch(() => {});
  }
  /** v: what street.js painted, 0 snow to 1 where wheels run. Falling snow closes the road from its edges inwards; the ways of the wheels stay open longest, till some 6 cm lie there. p: the place (src/snow/ice.js knows how much lies). */
  shown(v, p) {
    const lies = this.t.ice.onRoad(p).toVar(), thin = smoothstep(0.0005, 0.018, lies).toVar(), deep = smoothstep(0.035, 0.075, lies).mul(0.35);
    return smoothstep(thin.mul(0.73).add(0.02).add(deep), thin.mul(0.37).add(0.5).add(deep), v).mul(thin.mul(-0.08).add(1));
  }
  /** For what is laid over the ground, shadows and the like. color: what a shadow on snow looks like there. On the road it is what `shade` shows where no sun arrives: tar or stone, damp or dry, and the dull sky
   *  that stands in it. Without that sky it was four times darker than the shadow of a tree beside it. */
  shadow(color, wp) {
    const { t } = this;
    return Fn(() => {
      const q = this.streetAt(wp, float(0.06)).toVar(), much = this.shown(q.z.sub(1), wp.xz).toVar(), out = vec3(color).toVar();
      If(much.greaterThan(0.003), () => {
        const kind = q.w.sub(1), stone = smoothstep(0.05, 0.5, kind.negate()).toVar(), { broad, mid, small, pool, salt } = this.wet(wp, smoothstep(0.66, 0.96, q.z.sub(1)));
        const sett = vec4(0, 0, 0, 0.5).toVar(), px = length(cameraPosition.sub(wp)).mul(length(t.pixR));
        If(stone.greaterThan(0.01).and(px.lessThan(0.05)), () => { sett.assign(this.settsAt(wp, px)); }); // or the shadow lies on the stones like a sheet of paint
        const rough = this.rough(pool, salt, kind.max(0)).toVar(), n = normalize(vec3(broad.y.add(mid.y).sub(1).mul(-0.04), 1, broad.w.add(mid.w).sub(1).mul(-0.04))).toVar(), V = normalize(cameraPosition.sub(wp)).toVar(), sky = t.skyLight(vec3(0, 1, 0)).toVar();
        const base = mix(mix(this.tar(pool, salt), vec3(0.50, 0.51, 0.52), kind.max(0).mul(0.9)), this.paving(small, mid, broad, pool, salt, sett, tarred(kind)), stone);
        const here = base.mul(dull(sky, 0.7)).mul(1.25).add(this.mirrored(reflect(V.negate(), n).toVar(), sky).mul(this.film(max(dot(n, V), 0.02), rough)));
        out.assign(mix(out, here.mul(dot(out, GREY).div(dot(sky, GREY).mul(0.84).max(1e-5))), much)); // lamps, and what stands close over it, change it as they change the snow
      });
      return out;
    })();
  }
  /** Water stands in shallow places and in the ways of the wheels (pool); in between it is only damp, or dried up under a pale veil of salt and grit (salt): so the road is drawn out along the way one drives. wheel: 1 where tyres run. */
  wet(wp, wheel, stones = 0) {
    const nz = (p, s) => this.noise.sample(p.div(24 * s)).level(0), broad = nz(wp, 6.1).toVar(), mid = nz(wp.add(5), 1.9).toVar(), small = nz(wp.add(9), 0.42).toVar();
    const damp = broad.x.mul(0.36).add(mid.x.mul(0.30)).add(small.x.mul(0.18)).add(wheel.mul(0.16)).add(0.05).add(stones).toVar();
    const frost = this.t.ice.frost(wp.xz).toVar(), edge = frost.mul(-0.14).add(0.62), glaze = smoothstep(edge, edge.add(0.05), damp).mul(smoothstep(0, 0.2, frost)).toVar(); // black ice: what stood there has frozen
    return { broad, mid, small, glaze, pool: smoothstep(0.50, 0.60, damp).max(glaze).toVar(), salt: smoothstep(0.50, 0.37, damp).toVar() };
  }
  tar = (pool, salt) => mix(mix(vec3(0.050, 0.050, 0.052), vec3(0.135, 0.136, 0.138), salt), vec3(0.021, 0.022, 0.024), pool);
  dry = (pool, salt) => mix(mix(float(0.72), 1.05, salt), 0.42, pool); // how light a damp or dry stone of the pavement is
  /** A pavement: grey and sandy stones, no two alike, darker where they are damp; ice stays in the joints. path: 1 where it is a path of old asphalt instead, worn grey-brown, with salt and trodden rests of snow in its seams. */
  paving(small, mid, broad, pool, salt, sett, path, grain = 1) {
    const slab = mix(SLAB[0], SLAB[1], small.x.mul(0.5).add(sett.w.mul(0.5))).mul(sett.w.mul(0.5).add(0.75)).mul(this.dry(pool, salt)).mul(grain);
    const worn = mix(mix(vec3(0.098, 0.093, 0.086), vec3(0.158, 0.152, 0.143), salt), vec3(0.052, 0.050, 0.048), pool).mul(small.x.mul(0.18).add(0.91)).mul(grain);
    return mix(mix(slab, worn, path), mix(vec3(0.07, 0.067, 0.063).mul(path.mul(-0.4).add(1)), vec3(0.55, 0.57, 0.60).mul(path.mul(-0.35).add(1)), smoothstep(0.50, 0.60, mid.x.mul(0.6).add(broad.x.mul(0.4)).add(small.x.sub(0.62).mul(path).mul(0.5)))), sett.z);
  }
  rough = (pool, salt, white) => mix(mix(float(0.52), 0.80, salt), 0.20, pool).add(white.mul(0.1));
  film = (nv, rough) => pow(nv.oneMinus(), 5).mul(0.98).add(0.02).mul(rough.mul(-1.1).add(1).max(0.08));
  /** The dull picture of the sky in it; low rays end at houses and slopes, and snow and haze stand in it too, not only blue. */
  mirrored(ray, top) {
    const { t } = this, low = t.skyLight(normalize(vec3(ray.x, 0.05, ray.z))).mul(0.42), above = min(t.skyAt(normalize(vec3(ray.x, max(ray.y, 0.05), ray.z))), top.mul(2.2));
    return dull(mix(low, above, smoothstep(0.04, 0.34, ray.y)), 0.75);
  }
  /** Once a picture. cam: the eye. */
  follow(cam) {
    if (!this.lamps || this.t.lamps.value <= 0) return void (this.many.value = this.open.value = 0);
    const { x, z } = cam.position, e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, dx = -e[8] / l, dz = -e[10] / l;
    let n = 0;
    const put = (px, py, pz, c, s) => { if (n < MOST && s > 0.01) (this.at.array[n].set(px, py, pz, 0), this.tint.array[n++].set(c[0] * s, c[1] * s, c[2] * s, 0)); };
    for (const [i, s] of chosen(this.lamps, x, z, dx, dz, 11)) { const [a, y, b, kind] = head(this.posts[i], (u, v) => this.ground.height(u, v)); put(a, y, b, LAMPS[kind].hue, LAMPS[kind].streak * s); }
    // Cars: white towards whoever they come to, red to whoever they leave.
    const near = (this.cars?.() ?? []).filter(c => c.lit).map(c => ({ c, d: Math.hypot(c.x - x, c.z - z) })).filter(o => o.d < 90).sort((a, b) => a.d - b.d).slice(0, 4);
    for (const { c, d } of near) {
      const fx = Math.sin(c.yaw), fz = -Math.cos(c.yaw), to = ((x - c.x) * fx + (z - c.z) * fz) / (d || 1), front = to > 0, k = front ? c.half : -c.half, fade = Math.min(1, (90 - d) / 20) * Math.min(1, Math.abs(to) * 3);
      for (const w of [-0.62, 0.62]) put(c.x + fx * k - fz * w, c.y + (front ? 0.68 : 0.85), c.z + fz * k + fx * w, front ? BEAM : TAIL, (front ? 26 * Math.max(to, 0) ** 6 + 2 : c.brake > 0.3 ? 7 : 2.2) * fade);
    }
    this.many.value = n;
    n = 0;
    if (this.shops) for (const [i, s] of chosenPanes(this.shops, x, z, dx, dz, PANES)) {
      const { at, out, half, warm } = this.shops, c = warm[i] ? WARM : WHITE;
      this.at.array[MOST + n].set(at[3 * i], at[3 * i + 1], at[3 * i + 2], half[i]);
      this.tint.array[MOST + n++].set(c[0] * s, c[1] * s, c[2] * s, out[i]);
    }
    this.open.value = n;
  }
  /** What one sees of it. wp: the place, up: the ground's own normal, white: how much paint, below 0 the stones of a pavement, wheel: 1 where tyres run, lit: how much sun arrives, extra: lamps and windows on it (light, not yet its colour), grain: a picture of small slopes. */
  shade({ wp, up, white: kind, wheel, lit, V, px, extra, grain, dpx, dpy, open }) {
    const { t } = this;
    const nz = (p, s) => this.noise.sample(p.div(24 * s)).level(0);
    return Fn(() => {
      const white = kind.max(0), stone = smoothstep(0.05, 0.5, kind.negate()).toVar(), path = tarred(kind).mul(stone).toVar(), sett = vec4(0, 0, 0, 0.5).toVar();
      If(stone.greaterThan(0.01).and(px.lessThan(0.05)), () => { sett.assign(this.settsAt(wp, px)); });
      const gravel = grain.sample(turned(wp.xz)).grad(turned(dpx), turned(dpy)).xyz.toVar(); // the picture of snow grains four times as large: the coarse stones, 3 to 12 mm
      const { broad, mid, small, pool, salt, glaze } = this.wet(wp, wheel, gravel.x.sub(0.5).mul(0.22)), near = smoothstep(0.03, 0.004, px).toVar();
      const stones = grain.sample(wp.xz.div(0.62)).grad(dpx.div(0.62), dpy.div(0.62)).xyz.toVar(); // the stones in the tar
      const tilt = stones.xy.sub(0.502).mul(mix(5, path.mul(2.4).add(1.6), stone)).mul(near).mul(pool.mul(-0.8).add(1)).add(sett.xy.mul(stone)).add(small.yw.sub(0.5).mul(0.05)).add(mid.yw.sub(0.5).mul(0.04)).add(broad.yw.sub(0.5).mul(0.04)).mul(glaze.mul(-0.82).add(1)).toVar();
      const n = normalize(up.sub(vec3(tilt.x, 0, tilt.y))).toVar(), rough = mix(this.rough(pool, salt, white), 0.13, glaze).toVar();
      // Frost breaks every road up here: seams filled with tar, a finger wide, in some stretches.
      const lie = nz(wp.add(71), 3.3), hair = nz(wp.add(33), 0.13).x.sub(0.5), seam = smoothstep(px.mul(0.7).add(0.013), 0.004, lie.x.sub(0.5).add(mid.x.sub(0.5).mul(0.10)).add(small.x.sub(0.5).mul(0.05)).abs().div(length(lie.yw.sub(0.5).mul(4.05)).max(0.35)).mul(3.3).add(hair.mul(0.02))).mul(smoothstep(0.02, 0.008, px)).mul(smoothstep(0.50, 0.60, broad.x)).mul(stone.oneMinus());
      const black = this.tar(pool, salt).mul(stones.z.mul(2).sub(1).mul(near).mul(3).add(gravel.x.add(gravel.y).sub(1.004).mul(mix(3.4, 1.5, pool))).add(1).clamp(0.3, 2.8)).mul(seam.mul(-0.5).add(1));
      const paved = this.paving(small, mid, broad, pool, salt, sett, path, stones.z.sub(0.5).mul(near).mul(path.mul(2.2).add(1.2)).add(path.mul(near).mul(gravel.x.sub(0.5)).mul(1.6)).add(1).clamp(0.3, 2.4));
      // Ice on it is clear, one sees the dark road through it; only where it runs out thin, and round what froze in it, it is white.
      const rime = glaze.mul(glaze.oneMinus()).mul(0.22).add(glaze.mul(smoothstep(0.50, 0.75, broad.x.mul(0.5).add(mid.x.mul(0.5)))).mul(0.10)).mul(gravel.x.sub(0.5).mul(1.2).add(1));
      const base = mix(mix(mix(black, vec3(0.50, 0.51, 0.52), white.mul(0.9)), paved, stone).mul(glaze.mul(-0.25).add(1)), vec3(0.52, 0.56, 0.61), rime);
      const light = t.sunColor.mul(lit).mul(max(dot(n, t.sunDir), 0)).add(dull(t.skyLight(n), 0.7).mul(open).mul(1.25)).add(extra.mul(mix(float(0.5), 1, stone))); // among the lamps of the film tar stays at 42 to 55 of 255, whatever the snow beside it does
      const nv = max(dot(n, V), 0.02).toVar(), film = this.film(nv, rough).toVar();
      const ray = reflect(V.negate(), n).toVar(), seen = this.mirrored(ray, t.skyLight(vec3(0, 1, 0))).mul(film).toVar();
      const shine = (l, r) => { // how much of a light from there comes to the eye: the usual rough mirror
        const h = normalize(l.add(V)), a = r.mul(r), a2 = a.mul(a), nh = max(dot(n, h), 0), nl = max(dot(n, l), 0), f = pow(max(dot(V, h), 0).oneMinus(), 5).mul(0.98).add(0.02), d = nh.mul(nh).mul(a2.sub(1)).add(1);
        return a2.div(d.mul(d).mul(Math.PI)).mul(float(0.5).div(mix(nl.mul(nv).mul(2), nl.add(nv), a).max(0.004))).mul(f).mul(nl);
      };
      const glare = shine(t.sunDir, rough.max(0.36)).mul(Math.PI).toVar();
      seen.addAssign(t.sunColor.mul(lit).mul(glare.div(glare.mul(1.7).add(1))));
      If(this.many.greaterThan(0), () => {
        const wet = rough.max(px.mul(0.4).min(0.3)).toVar();
        Loop({ start: int(0), end: this.many, type: 'int', condition: '<' }, ({ i }) => {
          const to = this.at.element(i).xyz.sub(wp).toVar(), d2 = dot(to, to).toVar();
          seen.addAssign(this.tint.element(i).xyz.mul(t.lamps).mul(shine(to.div(d2.sqrt()), wet)).div(d2.max(1)));
        });
      });
      // Shop windows are broad: the road shows that point of each which lies nearest to where the ray goes, and the broader it is, the thinner its light is spread.
      If(this.open.greaterThan(0), () => {
        const wet = rough.max(px.mul(0.4).min(0.3)).max(0.32).toVar(), a = wet.mul(wet);
        Loop({ start: int(0), end: this.open, type: 'int', condition: '<' }, ({ i }) => {
          const l = this.at.element(i.add(MOST)), c = this.tint.element(i.add(MOST)), out = vec3(sin(c.w), 0, cos(c.w)).toVar(), mid = l.xyz.sub(wp).toVar(), far = length(mid).toVar(), before = dot(mid, out).negate().toVar();
          If(before.greaterThan(0), () => {
            const miss = ray.mul(min(before.div(max(dot(ray, out).negate(), 0.02)), far.mul(3))).sub(mid).toVar(), u = dot(miss, vec3(out.z, 0, out.x.negate())).clamp(l.w.negate(), l.w), v = miss.y.clamp(-HIGH, HIGH);
            const to = mid.add(vec3(out.z.mul(u), v, out.x.mul(u).negate())).toVar(), d2 = dot(to, to).max(1).toVar(), d = d2.sqrt();
            const thin = a.div(a.add(l.w.div(d).mul(0.5))).mul(a.div(a.add(float(HIGH * 0.5).div(d))));
            seen.addAssign(c.xyz.mul(t.lamps).mul(l.w.mul(4 * HIGH)).mul(before.div(far)).mul(smoothstep(0, 3, before)).mul(shine(to.div(d), wet)).mul(thin).div(d2));
          });
        });
      });
      return base.mul(light).add(seen);
    })();
  }
}
