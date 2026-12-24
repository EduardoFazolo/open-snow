import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Return,
  Discard,
  storage,
  uniform,
  uniformArray,
  instanceIndex,
  positionGeometry,
  normalGeometry,
  attribute,
  varying,
  positionWorld,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  texture,
  vec2,
  vec3,
  vec4,
  float,
  uint,
  int,
  sin,
  cos,
  atan,
  asin,
  mix,
  smoothstep,
  step,
  normalize,
  dot,
  length,
  max,
  min,
  abs,
  floor,
  fract,
  sqrt,
  log2,
  mrt,
  screenCoordinate,
  atomicAdd,
  atomicStore,
  atomicMin,
  uv,
} from 'three/tsl';
import { pruning } from './trees.js';
// Every tree of the real forest, chosen and drawn by the graphics chip. Close trees are full models. Distant ones are
// pictures taken of those same models at start-up, from 16 sides and 3 heights, holding brightness and surface direction
// instead of finished colour, so they answer to the same sun. In between, one melts into the other pixel by pixel.
const KINDS = 5,
  SIDES = 16,
  RISES = [0, 0.49, 1.05],
  TILE = 128,
  HW = 0.3,
  HH = 0.58,
  NEAR_MAX = 700,
  CARDS = 200000,
  REACH = 2560,
  BAND = 14,
  TAU = Math.PI * 2;
// half width, droop, snow load, whorls, crown shape, tint of needles
const FORM = [
  [0.215, 0.62, 0.05, 23, 0.86],
  [0.165, 0.84, 0.15, 25, 0.74],
  [0.235, 0.6, 0.26, 22, 0.88],
  [0.185, 0.76, 0.38, 24, 0.82],
  [0.165, 0.9, 0.54, 24, 0.72],
]; // from green to frosted
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** One branch seen from above: G where there are needles, R how deep snow lies on it. */
function branchTexture() {
  const W = 512,
    H = 256,
    r = random(91),
    canvas = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.fillStyle = '#000';
      x.fillRect(0, 0, W, H);
      x.lineCap = 'round';
      return x;
    },
    green = canvas(),
    snow = canvas();
  const line = (c, a, b, u, v, w, k = 1) => {
      const g = Math.round(255 * k);
      c.strokeStyle = `rgb(${g},${g},${g})`;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(a, b);
      c.lineTo(u, v);
      c.stroke();
    },
    blob = (x, y, s, k) => {
      const g = Math.round(255 * k);
      snow.fillStyle = `rgba(${g},${g},${g},.85)`;
      snow.beginPath();
      snow.ellipse(x, y, s * (1 + r() * 0.6), s, r() * 3, 0, 7);
      snow.fill();
    };
  line(green, 0, 128, 500, 128, 7);
  for (let i = 0; i < 40; i++)
    for (const side of [-1, 1]) {
      const u = 0.01 + i / 41,
        env = (1 - u) ** 0.72 * Math.min(1, u * 5 + 0.42) * 122 * (0.74 + r() * 0.36),
        a = 0.72 + r() * 0.35,
        x0 = u * 500,
        dx = Math.cos(a) * env * 0.9,
        dy = side * Math.sin(a) * env * 1.12,
        L = Math.hypot(dx, dy);
      line(green, x0, 128, x0 + dx, 128 + dy, 3.4);
      for (let s = 0; s < L; s += 2.6) {
        const f = s / L,
          px = x0 + dx * f,
          py = 128 + dy * f,
          n = 8 + r() * 8 * (1 - f * 0.5);
        for (const q of [-1, 1]) {
          const b = Math.atan2(dy, dx) + q * (0.62 + r() * 0.5);
          line(green, px, py, px + Math.cos(b) * n, py + Math.sin(b) * n, 1.5 + r() * 0.9, 0.86 + r() * 0.14);
        }
        if (r() < 0.34) blob(px, py, 4 + r() * 8 * (1 - f * 0.45), 0.42 + r() * 0.58);
      }
    }
  for (let i = 0; i < 90; i++) {
    const u = r() ** 1.2 * 0.96;
    blob(u * 500, 128 + (r() - 0.5) * 34 * (1 - u), 7 + r() * 11 * (1 - u * 0.6), 0.6 + r() * 0.4);
  }
  const s = snow.canvas,
    soft = canvas();
  soft.filter = 'blur(3px)';
  soft.drawImage(s, 0, 0);
  const A = green.getImageData(0, 0, W, H).data,
    B = soft.getImageData(0, 0, W, H).data,
    d = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    d[i * 4] = B[i * 4];
    d[i * 4 + 1] = A[i * 4];
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, H);
  Object.assign(t, {
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: 4,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    colorSpace: THREE.NoColorSpace,
    needsUpdate: true,
  });
  return t;
}

/** A spruce one metre tall. leaf = place on the branch picture, shade inside the crown, part (0 needles, 1 snow pillow, 2 wood). */
function spruce(kind) {
  const [wide, droop, load, whorls, shape] = FORM[kind],
    r = random(1981 + kind * 977),
    P = [],
    N = [],
    F = [],
    I = [],
    add = (p, n, u, v, shade, part) => {
      P.push(...p);
      const l = Math.hypot(...n) || 1;
      N.push(n[0] / l, n[1] / l, n[2] / l);
      F.push(u, v, shade, part);
      return P.length / 3 - 1;
    };
  const branch = (y, a, len, sag, shade) => {
    const share = r() * 0.4; // how much this bough has kept: some were shaken bare, some are loaded
    const dx = Math.sin(a),
      dz = Math.cos(a),
      sx = dz,
      sz = -dx,
      T = [0, 0.36, 0.7, 1],
      span = len * 0.46,
      lift = 0.1 + r() * 0.12,
      curl = (r() - 0.35) * 0.3,
      twist = (r() - 0.5) * 0.5;
    const at = (t, s, up) => {
      const q = len * t,
        w = span * s,
        h =
          y + len * (lift * t - sag * t ** 1.55 + curl * t ** 3.2) - Math.abs(s) * span * (0.34 + 0.22 * t) + w * twist * t + up;
      return [dx * q + sx * w, h, dz * q + sz * w];
    };
    for (const part of [0, 1]) {
      const rows = part ? [0.04, 0.34, 0.64, 0.95] : T,
        half = part ? 0.44 + 0.3 * load + 0.35 * share : 1,
        up = part ? (0.0065 + 0.01 * load) * (0.55 + share * 2.6) : 0,
        id = [];
      for (const t of rows)
        for (const s of [-half, 0, half]) {
          const bend = Math.abs(s) > 0 ? Math.sign(s) * 0.62 : 0;
          id.push(
            add(
              at(t, s, part ? (s ? up * 0.12 : up * (1.25 - 0.55 * t) * (0.65 + r() * 0.8)) : 0),
              [dx * (0.25 + 0.5 * t) + sx * bend, 1, dz * (0.25 + 0.5 * t) + sz * bend],
              t,
              0.5 + 0.5 * s,
              shade * (0.38 + 0.62 * Math.min(1, t * 1.25)),
              part + share,
            ),
          );
        }
      for (let i = 0; i < rows.length - 1; i++)
        for (let j = 0; j < 2; j++) {
          const a0 = id[i * 3 + j],
            b0 = id[i * 3 + j + 1],
            c0 = id[i * 3 + 3 + j],
            d0 = id[i * 3 + 4 + j];
          I.push(a0, c0, b0, b0, c0, d0);
        }
    }
  };
  for (let k = 0; k < whorls; k++) {
    const f = k / (whorls - 1),
      n = f > 0.86 ? 4 : f > 0.6 ? 6 : 7,
      spin = k * 2.39996 + r(),
      base = wide * ((1 - f) ** shape * 0.96 + 0.035) * (f < 0.1 ? 0.8 + 2 * f : 1);
    const ring = 0.82 + r() * 0.34;
    for (let j = 0; j < n; j++) {
      if (f > 0.08 && f < 0.9 && r() < 0.07) continue;
      branch(
        0.045 + 0.925 * f ** 0.94 + (r() - 0.5) * 0.046,
        spin + ((j + (r() - 0.5) * 0.8) * TAU) / n,
        base * ring * (0.62 + r() * 0.62),
        droop * (0.55 + 0.62 * (1 - f)) * (0.7 + r() * 0.6),
        0.7 + 0.3 * f,
      );
    }
  }
  for (let j = 0; j < 5; j++) branch(0.962 + j * 0.007, j * 2.4, 0.02 - j * 0.003, 0.9, 1);
  // Dark heart of the crown, so daylight never shines straight through, then the trunk.
  {
    const top = add([0, 0.9, 0], [0, 1, 0], 0.02, 0.5, 0.2, 2),
      ring = [];
    for (let j = 0; j < 9; j++) {
      const a = (j * TAU) / 9,
        q = wide * 0.4 * (0.8 + r() * 0.4);
      ring.push(add([Math.sin(a) * q, 0.06 + r() * 0.05, Math.cos(a) * q], [Math.sin(a), 0.2, Math.cos(a)], 0.02, 0.5, 0.16, 2));
    }
    for (let j = 0; j < 9; j++) I.push(top, ring[j], ring[(j + 1) % 9]);
  }
  {
    const o = [];
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6,
        x = Math.sin(a),
        z = Math.cos(a);
      o.push(
        add([x * 0.015, -0.05, z * 0.015], [x, 0, z], 0.02, 0.5, 0.75, 2),
        add([x * 0.003, 0.985, z * 0.003], [x, 0, z], 0.02, 0.5, 0.75, 2),
      );
    }
    for (let j = 0; j < 6; j++) {
      const a = o[j * 2],
        b = o[(j * 2 + 2) % 12];
      I.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a, s] of [
    ['position', P, 3],
    ['normal', N, 3],
    ['leaf', F, 4],
  ])
    g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  g.setIndex(I);
  return g;
}
const crownNormal = p => normalize(vec3(p.x, length(p.xz).mul(0.42).add(0.012), p.z));
const grainOf = k => fract(fract(dot(screenCoordinate.xy.add(k), vec2(0.06711056, 0.00583715))).mul(52.9829189));

export class Forest {
  lod = uniform(1);
  planes = uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4()));
  eye = uniform(new THREE.Vector3());
  center = uniform(new THREE.Vector3());
  reach = uniform(290);
  want = 1;
  wait = 0;
  constructor(resort) {
    const T = (this.T = resort.trees),
      n = (this.n = T.length / 4),
      g = resort.ground,
      trim = pruning(resort),
      info = new Float32Array(n * 2),
      t = (this.t = resort.t);
    this.resort = resort;
    // Roots follow the snow you really see, whatever was baked. A little of the trunk always stays buried.
    for (let i = 0; i < n; i++) {
      const o = i * 4,
        h = T[o + 3];
      T[o + 1] = g.height(T[o], T[o + 2]) - 0.08 - 0.018 * h;
      const s = Math.sin(T[o] * 12.9898 + T[o + 2] * 78.233) * 43758.5453,
        u = s - Math.floor(s),
        frost = ((T[o + 1] - 1530) / 700) * 3.4 + (((u * 57.31) % 1) - 0.5) * 2.4,
        id = (Math.min(Math.max(Math.floor(frost), 0), KINDS - 1) + u * 0.998) / KINDS,
        room = trim[i * 3 + 2]; // the higher it stands, the more snow it carries
      info[i * 2] = id;
      info[i * 2 + 1] = (0.86 + 0.3 * ((u * 13.7) % 1)) * (room ? Math.min(1, Math.max(room / (h * 0.22), 0.18)) : 1);
    }
    this.trees = new THREE.StorageBufferAttribute(T, 4);
    this.info = new THREE.StorageBufferAttribute(info, 2);
    this.models = Array.from({ length: KINDS }, (_, k) => spruce(k));
    this.branch = branchTexture();
    const quad = new THREE.PlaneGeometry(2, 2, 1, 5);
    const D = KINDS + 2,
      args = new Uint32Array(D * 5);
    this.models.forEach((m, k) => {
      args[k * 5] = m.index.count;
    });
    args[KINDS * 5] = args[KINDS * 5 + 5] = quad.index.count;
    this.args = new THREE.IndirectStorageBufferAttribute(args, 1);
    this.nearList = new THREE.StorageBufferAttribute(new Uint32Array(NEAR_MAX * KINDS), 1);
    this.cardList = new THREE.StorageBufferAttribute(new Uint32Array(CARDS), 1);
    this.castList = new THREE.StorageBufferAttribute(new Uint32Array(CARDS), 1);
    this.#pick(D);
    this.#pictures();
    this.group = [];
    for (let k = 0; k < KINDS; k++) {
      const geo = this.models[k].clone();
      geo.setIndirect(this.args, k * 20);
      this.group.push(this.#model(geo, k));
    }
    const far = quad.clone(),
      cast = quad.clone();
    far.setIndirect(this.args, KINDS * 20);
    cast.setIndirect(this.args, KINDS * 20 + 20);
    this.group.push(this.#card(far, false));
    this.caster = this.#card(cast, true);
    this.caster.visible = false;
    for (const m of [...this.group, this.caster]) {
      m.frustumCulled = false;
      m.userData.noCast = m !== this.caster;
      resort.group.add(m);
    }
  }
  /** Distance at which this tree starts to melt into its picture. Every tree has its own, so no ring ever shows. */
  #switch(id) {
    return this.lod.mul(fract(id.mul(7.31)).mul(16).add(44));
  }
  #pick(D) {
    const { n } = this,
      trees = storage(this.trees, 'vec4', n).toReadOnly(),
      info = storage(this.info, 'vec2', n).toReadOnly(),
      args = storage(this.args, 'uint', D * 5).toAtomic(),
      near = storage(this.nearList, 'uint', NEAR_MAX * KINDS),
      cards = storage(this.cardList, 'uint', CARDS),
      casts = storage(this.castList, 'uint', CARDS);
    this.zero = Fn(() => {
      atomicStore(args.element(instanceIndex.mul(5).add(1)), uint(0));
    })().compute(KINDS + 1);
    this.pick = Fn(() => {
      const T = trees.element(instanceIndex).toVar(),
        d = length(T.xyz.sub(this.eye)).toVar();
      If(d.greaterThan(REACH), () => {
        Return();
      });
      const c = T.xyz.add(vec3(0, T.w.mul(0.5), 0)),
        r = T.w.mul(0.62).add(0.5),
        inside = float(1).toVar();
      for (let i = 0; i < 4; i++) {
        const p = this.planes.element(i);
        inside.mulAssign(step(r.negate(), dot(p.xyz, c).add(p.w)));
      }
      If(inside.lessThan(0.5), () => {
        Return();
      });
      const id = info.element(instanceIndex).x.toVar(),
        from = this.#switch(id).toVar();
      If(d.lessThan(from.add(BAND)), () => {
        const k = uint(min(id.mul(KINDS), KINDS - 1)).toVar(),
          slot = atomicAdd(args.element(k.mul(5).add(1)), uint(1)).toVar();
        If(slot.lessThan(NEAR_MAX), () => {
          near.element(k.mul(NEAR_MAX).add(slot)).assign(instanceIndex);
        });
      });
      If(d.greaterThan(from), () => {
        const slot = atomicAdd(args.element(uint(KINDS * 5 + 1)), uint(1)).toVar();
        If(slot.lessThan(CARDS), () => {
          cards.element(slot).assign(instanceIndex);
        });
      });
    })().compute(n);
    this.clamp = Fn(() => {
      atomicMin(args.element(instanceIndex.mul(5).add(1)), instanceIndex.lessThan(KINDS).select(uint(NEAR_MAX), uint(CARDS)));
    })().compute(D);
    this.zeroCast = Fn(() => {
      atomicStore(args.element(uint(KINDS * 5 + 6)), uint(0));
    })().compute(1);
    this.pickCast = Fn(() => {
      const T = trees.element(instanceIndex).toVar(),
        d = length(T.xz.sub(this.center.xz));
      If(d.lessThan(this.reach), () => {
        const slot = atomicAdd(args.element(uint(KINDS * 5 + 6)), uint(1)).toVar();
        If(slot.lessThan(CARDS), () => {
          casts.element(slot).assign(instanceIndex);
        });
      });
    })().compute(n);
  }
  /** Brightness of the surface: dark needles, bright snow. It averages correctly, so a tree keeps its tone at any distance. */
  #surface(kind, below) {
    const leaf = varying(attribute('leaf', 'vec4')),
      tex = texture(this.branch, leaf.xy),
      snowy = leaf.z,
      load = FORM[kind][2],
      share = fract(leaf.w).mul(2.5),
      cut = float(0.94 - 0.52 * load).sub(share.mul(0.42)),
      part = floor(leaf.w.add(0.02)),
      pillow = step(0.5, part).mul(step(part, 1.5)),
      wood = step(1.5, part),
      lod = log2(max(length(leaf.xy.dFdx().mul(vec2(512, 256))), length(leaf.xy.dFdy().mul(vec2(512, 256)))).max(1)).min(6);
    const cover = tex.g.mul(lod.mul(0.2).add(1)),
      heap = smoothstep(cut.sub(0.1), cut.add(0.12), tex.r).mul(lod.mul(0.12).add(1)),
      solid = mix(mix(cover, heap, pillow), float(1), wood),
      snow = mix(smoothstep(cut.add(0.06), cut.add(0.34), tex.r).mul(0.9), float(1), pillow)
        .mul(wood.oneMinus())
        .mul(below.oneMinus());
    const shade = snowy.mul(snowy).mul(0.75).add(snowy.mul(0.25)),
      dark = mix(float(0.066), float(0.05), wood)
        .mul(mix(float(0.24), float(1.25), shade))
        .mul(tex.g.mul(0.5).add(0.55))
        .mul(below.mul(0.45).oneMinus()),
      tone = mix(
        dark,
        float(0.84)
          .mul(mix(float(0.55), float(1), shade))
          .mul(tex.r.mul(0.3).add(0.76))
          .mul(
            tex.r
              .sub(texture(this.branch, leaf.xy.add(vec2(0.014, 0.03))).r)
              .mul(0.75)
              .add(0.96)
              .clamp(0.62, 1.12),
          ),
        snow,
      );
    return { solid, tone };
  }
  static colour(tone, id) {
    const bright = smoothstep(0.1, 0.42, tone),
      warm = fract(id.mul(31.7));
    return mix(mix(vec3(0.7, 1.1, 0.78), vec3(1.02, 1.06, 0.62), warm.mul(warm).mul(0.8)), vec3(0.965, 1.0, 1.05), bright).mul(
      tone,
    );
  }
  /** Same light for models and pictures. The shadow test starts outside the crown, so a tree never blackens itself. */
  #sun(wp, h) {
    const t = this.t,
      out = wp.add(t.sunDir.mul(h.mul(0.3).add(1.4)));
    return t.sunlit(wp.xz).mul(t.castFor(out, wp));
  }
  /** Air between the eye and a tree, worked out at its corners: what it lets through and what it adds. */
  #air(wp) {
    const add = this.t.haze(vec3(0), wp);
    return {
      add: varying(add),
      pass: varying(this.t.haze(vec3(1), wp).sub(add)),
      lamp: varying(vec3(1.0, 0.58, 0.27).mul(this.t.lampAt(wp.xz)).mul(0.7)),
    };
  }
  #light(tone, id, normal, wp, lit, air) {
    const t = this.t,
      nl = dot(normal, t.sunDir),
      wrap = max(nl.add(0.32).div(1.32), 0),
      col = Forest.colour(tone, id),
      through = max(dot(normalize(wp.sub(cameraPosition)), t.sunDir), 0)
        .pow(4)
        .mul(0.3)
        .mul(smoothstep(0.35, 0.05, tone).add(0.25));
    return col
      .mul(
        t.sunColor
          .mul(lit)
          .mul(wrap.mul(0.94).add(through))
          .add(t.skyLight(normal))
          .add(t.sunColor.mul(mix(0.05, 0.15, lit)).mul(normal.y.mul(-0.5).add(0.6)))
          .add(air.lamp),
      )
      .mul(air.pass)
      .add(air.add);
  }
  #model(geo, kind) {
    const list = storage(this.nearList, 'uint', NEAR_MAX * KINDS).toReadOnly(),
      T = storage(this.trees, 'vec4', this.n)
        .toReadOnly()
        .element(list.element(instanceIndex.add(uint(kind * NEAR_MAX)))),
      I = storage(this.info, 'vec2', this.n)
        .toReadOnly()
        .element(list.element(instanceIndex.add(uint(kind * NEAR_MAX)))),
      a = fract(I.x.mul(KINDS)).mul(TAU),
      c = cos(a),
      s = sin(a),
      rot = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    const p = positionGeometry,
      d = length(T.xyz.sub(this.eye)),
      breeze = sin(this.t.time.mul(1.7).add(I.x.mul(90)).add(p.y.mul(5)))
        .mul(length(p.xz))
        .mul(0.02)
        .mul(smoothstep(40, 14, d)),
      wp = rot(vec3(p.x.mul(I.y), p.y.add(breeze), p.z.mul(I.y)))
        .mul(T.w)
        .add(T.xyz);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
      id = varying(I.x),
      fade = varying(smoothstep(this.#switch(I.x), this.#switch(I.x).add(BAND), d)),
      flat = varying(rot(normalGeometry)),
      round = varying(rot(crownNormal(p))),
      lit = varying(this.#sun(wp, T.w)),
      air = this.#air(wp);
    m.positionNode = wp;
    m.colorNode = Fn(() => {
      const face = normalize(flat),
        below = step(0.02, dot(normalize(positionWorld.sub(cameraPosition)), face)),
        { solid, tone } = this.#surface(kind, below);
      const keep = solid
          .greaterThanEqual(0.5)
          .and(grainOf(this.t.tick.mul(5.588)).greaterThanEqual(fade))
          .toVar(),
        out = vec4(0, 0, 0, 1).toVar();
      Discard(keep.not());
      If(keep, () => {
        out.rgb.assign(this.#light(tone, id, normalize(mix(face, round, 0.55)), positionWorld, lit, air));
      });
      return out;
    })();
    m.mrtNode = mrt({ velocity: this.t.velocity(positionWorld) });
    return new THREE.Mesh(geo, m);
  }
  /** Take the pictures: all kinds, all sides, one pass. */
  #pictures() {
    const W = SIDES * TILE,
      H = KINDS * RISES.length * TILE * 2,
      rt = (this.film = new THREE.RenderTarget(W, H, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        colorSpace: THREE.NoColorSpace,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true,
        depthBuffer: true,
      }));
    rt.texture.anisotropy = 2;
    this.stage = new THREE.Scene();
    const rise = uniformArray(RISES);
    for (let k = 0; k < KINDS; k++) {
      const geo = new THREE.InstancedBufferGeometry(),
        src = this.models[k];
      for (const n in src.attributes) geo.setAttribute(n, src.attributes[n]);
      geo.setIndex(src.index);
      geo.instanceCount = SIDES * RISES.length;
      const i = int(instanceIndex),
        col = float(i.mod(SIDES)),
        row = i.div(SIDES),
        a = col.mul(TAU / SIDES),
        e = rise.element(row),
        toward = vec3(sin(a).mul(cos(e)), sin(e), cos(a).mul(cos(e))),
        right = vec3(cos(a), 0, sin(a).negate()),
        up = vec3(sin(a).mul(sin(e)).negate(), cos(e), cos(a).mul(sin(e)).negate()),
        q = positionGeometry.sub(vec3(0, 0.5, 0)),
        x = dot(q, right).div(HW),
        y = dot(q, up).div(HH);
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
      m.vertexNode = vec4(
        col.add(0.5).add(x.mul(0.5)).div(SIDES).mul(2).sub(1),
        float(1).sub(
          float(row)
            .add(k * RISES.length + 0.5)
            .sub(y.mul(0.5))
            .div(KINDS * RISES.length)
            .mul(2),
        ),
        dot(q, toward).mul(0.75).add(0.5),
        1,
      );
      const n0 = varying(normalGeometry),
        round = varying(crownNormal(positionGeometry)),
        R = varying(right),
        U = varying(up),
        V = varying(toward);
      m.fragmentNode = Fn(() => {
        const face = normalize(n0),
          below = step(0.02, dot(V, face).negate()),
          { solid, tone } = this.#surface(k, below);
        Discard(solid.lessThan(0.5));
        const n = normalize(mix(face, round, 0.55));
        return vec4(tone, dot(n, R).mul(0.5).add(0.5), dot(n, U).mul(0.5).add(0.5), 1);
      })();
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false;
      this.stage.add(mesh);
    }
  }
  develop(renderer) {
    if (this.ready) return;
    this.ready = true;
    const a = renderer.getClearAlpha(),
      c = renderer.getClearColor(new THREE.Color());
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.film);
    renderer.render(this.stage, new THREE.OrthographicCamera());
    renderer.setRenderTarget(null);
    renderer.setClearColor(c, a);
  }
  #card(geo, cast) {
    const t = this.t,
      list = storage(cast ? this.castList : this.cardList, 'uint', CARDS).toReadOnly(),
      k = list.element(instanceIndex),
      T = storage(this.trees, 'vec4', this.n).toReadOnly().element(k),
      I = storage(this.info, 'vec2', this.n).toReadOnly().element(k);
    const mid = T.xyz.add(vec3(0, T.w.mul(0.5), 0)),
      see = cast ? t.sunDir : normalize(this.eye.sub(mid)),
      az = atan(see.x, see.z),
      el = asin(see.y.clamp(-1, 1)).clamp(0, RISES[2]),
      right = vec3(cos(az), 0, sin(az).negate()),
      up = vec3(sin(az).mul(sin(el)).negate(), cos(el), cos(az).mul(sin(el)).negate()),
      g = positionGeometry.xy;
    const wp = mid.add(
        right
          .mul(g.x.mul(HW).mul(I.y))
          .add(up.mul(g.y.mul(HH)))
          .mul(T.w),
      ),
      turn = fract(
        az
          .div(TAU)
          .sub(fract(I.x.mul(KINDS)))
          .add(2),
      ).mul(SIDES),
      level = el.lessThan(RISES[1]).select(
        el.div(RISES[1]),
        el
          .sub(RISES[1])
          .div(RISES[2] - RISES[1])
          .add(1),
      );
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
      at = varying(g),
      spin = varying(turn),
      tall = varying(level),
      id = varying(I.x),
      d = length(T.xyz.sub(this.eye));
    m.positionNode = wp;
    const film = this.film.texture,
      rows = KINDS * RISES.length,
      picture = Fn(() => {
        const c0 = floor(spin),
          fc = smoothstep(0.22, 0.78, spin.sub(c0)),
          r0 = floor(min(tall, RISES.length - 1.001)),
          fr = smoothstep(0.2, 0.8, tall.sub(r0)),
          first = floor(min(id.mul(KINDS), KINDS - 1)).mul(RISES.length),
          look = (c, r) =>
            texture(
              film,
              vec2(c.mod(SIDES).add(0.5).add(at.x.mul(0.5)).div(SIDES), first.add(r).add(0.5).sub(at.y.mul(0.5)).div(rows)),
            );
        return mix(mix(look(c0, r0), look(c0.add(1), r0), fc), mix(look(c0, r0.add(1)), look(c0.add(1), r0.add(1)), fc), fr);
      });
    if (cast) {
      m.colorNode = Fn(() => {
        Discard(picture().a.lessThan(0.42));
        return vec4(t.castDepth(positionWorld), 0, 0, 1);
      })();
      m.userData.cast = m;
      return new THREE.Mesh(geo, m);
    }
    const from = this.#switch(I.x),
      fade = varying(smoothstep(from, from.add(BAND), d).mul(smoothstep(REACH, REACH - 380, d))),
      lit = varying(this.#sun(wp, T.w)),
      air = this.#air(wp),
      R = varying(right),
      U = varying(up),
      V = varying(see);
    m.colorNode = Fn(() => {
      const px = max(length(at.dFdx()), length(at.dFdy())).mul(TILE),
        blur = log2(max(px, 1)).min(6),
        s = picture().toVar(),
        grain = grainOf(t.tick.mul(5.588)).toVar();
      const keep = s.a
          .mul(blur.mul(0.16).add(1))
          .greaterThanEqual(grain.sub(0.5).mul(0.3).add(0.46))
          .and(grain.lessThan(fade))
          .toVar(),
        out = vec4(0, 0, 0, 1).toVar();
      Discard(keep.not());
      If(keep, () => {
        const v = s.xyz.div(max(s.a, 0.02)),
          nx = v.y.mul(2).sub(1),
          ny = v.z.mul(2).sub(1),
          nz = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.02));
        out.rgb.assign(this.#light(v.x, id, normalize(R.mul(nx).add(U.mul(ny)).add(V.mul(nz))), positionWorld, lit, air));
      });
      return out;
    })();
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    return new THREE.Mesh(geo, m);
  }
  /** Once a frame: which trees are in view, and as what. */
  choose(renderer, cam, dt = 1 / 60) {
    this.develop(renderer);
    const f = (this.f ??= new THREE.Frustum()),
      m = (this.m ??= new THREE.Matrix4());
    f.setFromProjectionMatrix(
      m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      renderer.coordinateSystem,
      cam.reversedDepth,
    );
    for (let i = 0; i < 4; i++) {
      const p = f.planes[i];
      this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
    this.eye.value.copy(cam.position);
    // Thick forest gets a shorter reach for full models. It eases there, so nothing jumps.
    if ((this.wait -= 1) <= 0) {
      this.wait = 12;
      let k = 0;
      this.around(cam.position.x, cam.position.z, 70, () => {
        k++;
      });
      this.want = Math.min(1, Math.max(0.42, Math.sqrt(260 / Math.max(k, 1))));
    }
    this.lod.value += (this.want - this.lod.value) * 0.03;
    renderer.compute(this.zero);
    renderer.compute(this.pick);
    renderer.compute(this.clamp);
  }
  /** Every tree within reach of a point, on the processor: for sound and for judging how thick the forest is. */
  around(x, z, reach, each) {
    const T = this.T,
      done = (this.done ??= new Set());
    done.clear();
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const c = this.resort.cellAt(x + a * reach, z + b * reach);
        if (!c || done.has(c[0])) continue;
        done.add(c[0]);
        for (let k = c[0]; k < c[1]; k++) if ((T[k * 4] - x) ** 2 + (T[k * 4 + 2] - z) ** 2 < reach * reach) each(k, T);
      }
  }
  /** Trees for one shadow picture. */
  shade(renderer, at, reach) {
    this.develop(renderer);
    this.center.value.copy(at);
    this.reach.value = reach;
    renderer.compute(this.zeroCast);
    renderer.compute(this.pickCast);
    renderer.compute(this.clamp);
  }
}
