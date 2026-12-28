import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  wgslFn,
  instanceIndex,
  textureStore,
  texture,
  sampler,
  uvec2,
  ivec2,
  vec2,
  vec4,
  int,
  float,
  bool,
  log2,
  max,
  abs,
  floor,
  mix,
  fract,
  dot,
  sqrt,
  smoothstep,
} from 'three/tsl';
import { uniform, uniformArray } from './shared.js';
import { maps } from './graphics.js';
// The look of untouched snow does not depend on where you stand, so it is painted once per spot, not once per pixel per frame.
// Eight square maps lie nested around the rider, each twice as wide as the one inside. When the rider moves on, only the strip of
// new ground is painted, by the very same function the pixels use. Rock, roads and ground the maps do not hold yet are painted directly.
export const N = maps ? 1024 : 512, // half as fine, just as wide
  LEVELS = 8,
  FINEST = 8 / N,
  STRIP = N / 32;
const MAX = 40,
  PARTS = N / STRIP;

export class SnowPaint {
  jobs = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4()));
  focus = uniform(new THREE.Vector2());
  mid = uniformArray(Array.from({ length: LEVELS }, () => new THREE.Vector4(0, 0, -1, 0))); // centre x, z, half width that is painted
  level = Array.from({ length: LEVELS }, () => ({ x: null, z: null, left: PARTS }));
  near = 1.05; // how many pixels wide a point of the map may lie under the eye. Everyday snow has nothing finer than these points but its grain, which comes on top anyway: 8 looks the same and saves a millisecond
  // Streets lie only in these maps, never in what a pixel paints for itself (src/snow/street.js): where ways are near, the maps serve right up to the eye.
  ways = () => false; // (x, z): set by the terrain
  upClose = uniform(1);
  from = uniform(0); // the finest map that is full: right after a jump the coarser ones stand in for it there
  constructor() {
    const map = type => {
      const t = new THREE.StorageArrayTexture(N, N, LEVELS);
      return Object.assign(t, {
        type,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        generateMipmaps: false,
      });
    };
    this.a = map(THREE.HalfFloatType); // normal x, z, hollows, 1 where something other than snow shows
    this.b = map(THREE.UnsignedByteType); // tone, shade, groomed, wear
  }
  /** paint(p, px) -> { a, b }: the look of the ground at p for a pixel of px metres. */
  setup(paint) {
    this.pass = Fn(() => {
      const i = int(instanceIndex),
        per = STRIP * N,
        j = this.jobs.element(i.div(per)).toVar(),
        k = i.mod(per).toVar(),
        wide = j.w.greaterThan(0.5).select(int(N), int(STRIP)).toVar(),
        c = ivec2(j.xy)
          .add(ivec2(k.mod(wide), k.div(wide)))
          .toVar(),
        cell = float(FINEST).mul(j.z.exp2()).toVar(),
        v = paint(vec2(c).add(0.5).mul(cell), cell),
        at = uvec2(c.bitAnd(N - 1));
      textureStore(this.a, at).depth(int(j.z)).toWriteOnly().store(at, v.a);
      textureStore(this.b, at).depth(int(j.z)).toWriteOnly().store(at, v.b);
    })().computeKernel([64]);
  }
  /** The ground looks different now. Near ways the maps are painted over where they are and go on being read, else the street would be gone until they are done. */
  again() {
    for (const s of this.level) if (this.upClose.value > 1 && s.x !== null && !s.left) (s.left = PARTS), (s.over = true);
      else if (!s.over) s.x = null;
      else s.left = PARTS;
  }
  /** Follow the rider. Coarse maps first, so there is always something to show. */
  follow(renderer, x, z, most = 10) {
    const jobs = this.jobs.array;
    this.focus.value.set(x, z);
    const near = this.ways(x, z);
    this.upClose.value = near ? 1000 : 1;
    // Fast, with few pictures a second, he needs more new strips at once than `most`: a map left behind shows its straight edge before him for one picture.
    const now = this.level.map((s, l) => {
      const step = FINEST * 2 ** l * STRIP, x1 = Math.round(x / step) * STRIP - N / 2, z1 = Math.round(z / step) * STRIP - N / 2;
      return { x: x1, z: z1, dx: s.x === null ? 1e9 : (x1 - s.x) / STRIP, dz: s.x === null ? 1e9 : (z1 - s.z) / STRIP };
    });
    const way = o => Math.abs(o.dx) + Math.abs(o.dz);
    most = Math.min(Math.max(most, now.reduce((sum, o) => sum + (way(o) <= PARTS / 2 ? way(o) : 0), 0)), MAX);
    let n = 0;
    for (let l = LEVELS - 1; l >= 0; l--) { // first every map goes with him, one that is still being filled too: finished where he was when that began, it showed other ground for one picture
      const s = this.level[l], { x: ox, z: oz, dx, dz } = now[l];
      if (way(now[l]) > PARTS / 2) { Object.assign(s, { x: ox, z: oz, left: PARTS, over: false }); continue; }
      const rows = s.left ? Math.max(dz, 0) : Math.abs(dz); // it is filled from its far end down to row 0: what comes in new there is filled with the rest
      if (n + Math.abs(dx) + rows > most) continue;
      s.x = ox;
      s.z = oz;
      for (let k = 0; k < Math.abs(dx); k++) jobs[n++].set(dx > 0 ? ox + N - (k + 1) * STRIP : ox + k * STRIP, oz, l, 0);
      for (let k = 0; k < rows; k++) jobs[n++].set(ox, dz > 0 ? oz + N - (k + 1) * STRIP : oz + k * STRIP, l, 1);
      if (s.left) s.left = Math.min(Math.max(s.left - dz, 0), PARTS);
    }
    for (let l = LEVELS - 1; l >= 0; l--) { // what is left of this picture's work fills them, the coarse ones first
      const s = this.level[l], cell = FINEST * 2 ** l, behind = s.x !== now[l].x || s.z !== now[l].z;
      while (s.left && n < most) jobs[n++].set(s.x, s.z + --s.left * STRIP, l, 1);
      if (!s.left) s.over = false;
      this.mid.array[l].set((s.x + N / 2) * cell, (s.z + N / 2) * cell, (s.left && !s.over) || behind ? -1 : (N / 2 - 2) * cell, cell);
    }
    let full = LEVELS;
    while (full > 0 && this.mid.array[full - 1].z > 0) full--;
    this.from.value = near ? Math.min(full, LEVELS - 2) : 0;
    if (n) renderer.compute(this.pass, [(n * STRIP * N) / 64, 1, 1]);
    return n;
  }
  /** Read the maps. dpx, dpy: the ground one pixel covers. on: whether they hold this spot finely enough.
      Seen at a flat angle a pixel is long and thin. The map is chosen for its short side and read four times along the long one:
      choosing by the long side alone would wash every ski track out of the run.
      brief: true where only `on` and what is not snow are of use. Two looks into the coarser map then answer for plain snow, and all ten are taken only where something else may lie. */
  read(p, dpx, dpy, brief = null) {
    const la = dot(dpx, dpx).toVar(),
      lb = dot(dpy, dpy).toVar(),
      long = la.greaterThan(lb).select(dpx, dpy).toVar(),
      big = sqrt(max(la, lb)).toVar(),
      area = abs(dpx.x.mul(dpy.y).sub(dpx.y.mul(dpy.x))), // of the footprint, so area / long side = short side
      small = max(area.div(max(big, 1e-6)), big.mul(0.25)),
      e = abs(p.sub(this.focus)),
      // The smallest map that reaches this far, easing into the next one before its rim so no edge ever shows.
      t = log2(max(max(e.x, e.y).div(FINEST * (N / 2 - STRIP - 2)), 0.01)).toVar(),
      reach = floor(t)
        .add(1)
        .add(smoothstep(0.8, 1, fract(t))),
      want = max(log2(max(small.mul(0.7), FINEST).div(FINEST)), reach)
        .max(this.from)
        .toVar(),
      l0 = int(floor(want)).toVar(),
      cell = want.exp2().mul(FINEST),
      on = bool(false).toVar(),
      a = vec4(0).toVar(),
      b = vec4(0).toVar();
    // Hardly coarser than the pixel itself, or the pixel paints for itself. See `near`.
    If(l0.lessThan(LEVELS - 1).and(cell.lessThan(big.mul(this.near).mul(this.upClose))), () => {
      If(
        this.mid
          .element(l0)
          .z.greaterThan(0)
          .and(this.mid.element(l0.add(1)).z.greaterThan(0)),
        () => {
          const span = float(N * FINEST)
              .mul(float(l0).exp2())
              .toVar(),
            u = p.div(span).toVar(),
            s = long.div(span).toVar(),
            f = fract(want).toVar(),
            one = (t, k, l, o) =>
              texture(t, u.add(s.mul(o)).mul(k))
                .depth(l)
                .level(0),
            l1 = l0.add(1).toVar();
          const all = () => {
            for (const o of [-0.36, -0.12, 0.12, 0.36])
              a.addAssign(mix(one(this.a, 1, l0, o), one(this.a, 0.5, l1, o), f).mul(0.25));
            b.assign(mix(one(this.b, 1, l0, 0), one(this.b, 0.5, l1, 0), f));
            on.assign(a.w.lessThan(0.002));
          };
          if (!brief) return all();
          If(brief.and(max(abs(one(this.a, 0.5, l1, -0.25).w), abs(one(this.a, 0.5, l1, 0.25).w)).lessThan(1e-6)), () => { on.assign(true); }).Else(all);
        },
      );
    });
    return { on, a, b };
  }
}
