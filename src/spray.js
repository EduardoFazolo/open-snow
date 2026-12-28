import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Discard,
  mrt,
  instancedDynamicBufferAttribute,
  positionGeometry,
  cameraViewMatrix,
  cameraProjectionMatrix,
  cameraPosition,
  vec2,
  vec3,
  vec4,
  uv,
  smoothstep,
  length,
  float,
  uniform,
  varying,
  dot,
  normalize,
  max,
  pow,
  mix,
  fract,
  sin,
  instanceIndex,
} from 'three/tsl';
// Thrown snow. Three kinds share one buffer: chunks that break off and fall, grains that sparkle, and
// smoke, the fine powder that hangs, spreads and lights up when the sun is behind it.
const N = 9000,
  v = new THREE.Vector3(),
  f = new THREE.Vector3(),
  s = new THREE.Vector3(),
  R = Math.random;
const CHUNK = 0,
  GRAIN = 1,
  SMOKE = 2;
export class Spray {
  a = new Float32Array(N * 4);
  b = new Float32Array(N * 4);
  vel = new Float32Array(N * 4);
  veil = new Float32Array(N).fill(1);
  gust = 0;
  blow = 0;
  life = new Float32Array(N);
  span = new Float32Array(N);
  size = new Float32Array(N);
  kind = new Uint8Array(N);
  next = 0;
  debt = [0, 0, 0];
  off = false;
  high = 0;
  constructor(terrain) {
    this.pa = new THREE.InstancedBufferAttribute(this.a, 4);
    this.pb = new THREE.InstancedBufferAttribute(this.b, 4);
    this.pv = new THREE.InstancedBufferAttribute(this.vel, 4);
    this.camVel = uniform(new THREE.Vector3());
    const vel = instancedDynamicBufferAttribute(this.pv);
    const p = instancedDynamicBufferAttribute(this.pa),
      b = instancedDynamicBufferAttribute(this.pb),
      alpha = varying(b.x),
      kind = varying(b.y),
      seed = varying(b.z),
      age = varying(b.w);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }),
      dist = length(p.xyz.sub(cameraPosition)),
      clear = varying(b.y.lessThan(1.5).select(smoothstep(0.35, 1.1, dist), smoothstep(0.9, 3.6, dist))),
      rise = varying(vel.w.add(positionGeometry.y.mul(p.w)).div(max(p.w, 0.02)));
    {
      const drag = cameraViewMatrix.mul(vec4(vel.xyz.sub(this.camVel), 0)).xy.div(320),
        len = length(drag),
        dir = drag.div(max(len, 1e-5)),
        wide = max(p.w, dist.mul(0.0011)),
        g = positionGeometry.xy,
        solid = b.y.lessThan(1.5).select(float(1), float(0.25)),
        off = dir.mul(g.x.mul(wide.add(len.mul(solid)))).add(vec2(dir.y.negate(), dir.x).mul(g.y).mul(wide));
      m.vertexNode = cameraProjectionMatrix.mul(
        cameraViewMatrix.mul(vec4(p.xyz, 1)).add(vec4(off.mul(dist.greaterThan(0.45).select(float(1), float(0))), 0, 0)),
      );
    }
    m.mrtNode = mrt({ velocity: vec4(0) });
    const q = uv().sub(0.5).mul(2),
      r = length(q),
      wp = varying(p.xyz),
      V = normalize(wp.sub(cameraPosition)),
      smoke = smoothstep(1.5, 1.6, kind);
    // Sun, shadow and sky are worked out once per flake or puff, not at every pixel of every overlapping puff.
    const open = terrain.sunlit(p.xz),
      clearSun = open.mul(terrain.castPlain(p.xyz)).mul(terrain.riderShade(p.xyz).oneMinus()),
      direct = varying(terrain.sunColor.mul(clearSun)),
      around = varying(terrain.skyLight(vec3(0, 1, 0)).add(terrain.sunColor.mul(open.mul(clearSun.oneMinus()).mul(0.06)))),
      sunView = varying(normalize(cameraViewMatrix.mul(vec4(terrain.sunDir, 0)).xyz)),
      ahead = varying(max(dot(normalize(p.xyz.sub(cameraPosition)), terrain.sunDir), 0));
    m.colorNode = Fn(() => {
      const facing = dot(normalize(vec3(q.x, q.y, float(1).sub(r.mul(r)).max(0).sqrt())), sunView),
        body = facing.mul(0.42).add(0.8),
        ball = max(facing, 0).mul(0.34).add(0.4),
        through = pow(ahead, 5).mul(1.5).add(pow(ahead, 40).mul(3)).add(body);
      return direct.mul(mix(ball, through.mul(0.62), smoke)).add(around.mul(mix(float(1.02), float(1.16), smoke))).mul(terrain.passing);
    })();
    m.opacityNode = Fn(() => {
      const shape = float(0).toVar();
      If(r.greaterThan(kind.greaterThan(1.5).select(float(1.0), float(1.42))), () => {
        Discard();
      });
      If(kind.greaterThan(1.5), () => {
        // Every puff is a torn wisp of its own shape and direction, never a disc. Growing old it falls apart into threads.
        const way = seed.mul(40),
          cs = way.cos(),
          sn = way.sin(),
          w = vec2(q.x.mul(cs).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(cs)).mul(seed.mul(1.1).add(1.25))),
          bend = terrain.noiseAt(vec3(w.mul(0.9).add(seed.mul(57)), seed.mul(31).add(age.mul(0.5)))),
          curl = terrain.noiseAt(vec3(w.mul(2.6).sub(seed.mul(23)).add(bend.mul(0.9)), seed.mul(11).add(age.mul(0.4)))),
          fine = terrain.noiseAt(vec3(w.mul(8.5).add(seed.mul(71)).add(curl), seed.mul(5))),
          thread = bend.mul(0.42).add(curl.mul(0.38)).add(fine.mul(0.2)),
          near = length(w).add(bend.sub(0.5).mul(1.1)).add(curl.sub(0.5).mul(0.55)); // the rim itself is torn
        shape.assign(
          smoothstep(0.95, 0.1, near)
            .mul(smoothstep(1.0, 0.6, r))
            .mul(smoothstep(age.mul(0.16).add(0.26), age.mul(0.1).add(0.78), thread.add(float(1).sub(r).mul(0.16))))
            .mul(smoothstep(-0.05, 0.55, rise)),
        );
      }).Else(() => {
        const ang = seed.mul(40).add(age.mul(seed.mul(9).sub(4.5))),
          cs = ang.cos(),
          sn = ang.sin(),
          t = vec2(q.x.mul(cs).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(cs)).mul(seed.mul(0.9).add(1.15))),
          crumb = terrain
            .noiseAt(vec3(t.mul(1.9).add(seed.mul(91)), seed.mul(17)))
            .mul(0.6)
            .add(terrain.noiseAt(vec3(t.mul(4.7).add(seed.mul(37)), 5)).mul(0.4));
        shape.assign(
          smoothstep(1.02, 0.8, length(t).add(crumb.sub(0.42).mul(1.5))).mul(smoothstep(0.6, 4.0, dist).mul(0.6).add(0.4)),
        );
      });
      return shape.mul(alpha).mul(clear);
    })();
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, N);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  #spawn(kind, x, y, z, vx, vy, vz, size, span, veil = 1) {
    const i = (this.next = (this.next + 1) % N),
      p = i * 4,
      o = p;
    this.veil[i] = veil;
    this.a[p] = x;
    this.a[p + 1] = y;
    this.a[p + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.kind[i] = kind;
    this.size[i] = size;
    this.life[i] = this.span[i] = span;
    this.b[p + 1] = kind;
    this.b[p + 2] = R();
  }
  /** Snow off a boot: crumbs at the heel, a flick of loose grains at push-off. */
  kick(e, w) {
    const toe = e.type === 'toe',
      soft = 1 - e.groomed,
      n = Math.round((toe ? 26 : 14) * (0.3 + soft) * (0.6 + e.speed * 0.4));
    for (let k = 0; k < n; k++) {
      const a = R() * 6.28,
        out = 0.04 + R() * 0.06,
        up = (toe ? 0.9 : 0.35) * (0.4 + R()) * (0.5 + soft * 0.6),
        c = toe ? 0.9 : 0.2,
        big = R() < 0.25;
      this.#spawn(
        big ? CHUNK : GRAIN,
        e.x + Math.cos(a) * out,
        e.y + e.depth + 0.01,
        e.z + Math.sin(a) * out,
        Math.cos(a) * 0.3 + w.vel.x * c,
        up,
        Math.sin(a) * 0.3 + w.vel.z * c,
        big ? 0.008 + R() * R() * 0.026 : 0.003 + R() * 0.004,
        0.9,
      );
    }
  }
  /** A glove dragged through the snow: it peels off crumbs and a little dust that roll out beside it, low, and stay behind. t: Figure.touch, vel: his speed. */
  brush(t, vel, dt, soft) {
    const sp = Math.min(vel.length(), 24) * t.on, deep = 0.35 + t.deep * 14;
    this.comb = Math.min((this.comb ?? 0) + sp * (34 + 40 * soft) * deep * dt, 60);
    while (this.comb >= 1) {
      this.comb--;
      const kind = R() < 0.4 ? SMOKE : R() < 0.5 ? CHUNK : GRAIN,
        keep = kind === SMOKE ? 0.45 + 0.4 * R() : 0.4 + 0.5 * R(),
        k = 0.5 + sp * 0.075,
        a = R() * 6.28,
        t0 = R() * dt;
      this.#spawn(
        kind,
        t.p.x - vel.x * t0 + (R() - 0.5) * 0.09,
        t.p.y + 0.015 + 0.03 * R() - vel.y * t0,
        t.p.z - vel.z * t0 + (R() - 0.5) * 0.09,
        vel.x * keep + Math.cos(a) * k * R(),
        vel.y * keep + k * (0.5 + 1.3 * R() * R()),
        vel.z * keep + Math.sin(a) * k * R(),
        kind === SMOKE ? 0.05 + R() * R() * 0.18 : kind === CHUNK ? 0.006 + 0.022 * R() ** 3 : 0.003 + R() * 0.005,
        kind === SMOKE ? 0.3 + R() * 0.7 : 0.4 + R() * 0.5,
        kind === SMOKE ? 0.2 + 0.5 * R() * R() : 1,
      );
    }
  }
  /** A landing presses the snow out from under the board: a low sheet off both edges, torn, still travelling with the rider. */
  burst(r, impact, soft) {
    r.nose(f);
    s.crossVectors(f, r.normal);
    const hit = Math.min(impact / 9, 1.3),
      depth = 0.22 + 0.78 * soft,
      free = r.sink != null, // free riding: the cloud is src/snow/powder.js, here only what falls
      sheet = (kind, n, wide, size, span, veil) => {
        for (let k = 0; k < n; k++) {
          const at = R() * 1.7 - 0.85,
            way = R() < 0.5 ? 1 : -1,
            tear = R() * R(),
            u = (0.6 + impact * wide * (0.35 + 1.1 * tear)) * (1 - 0.35 * Math.abs(at)),
            fore = 0.55 + R() * 0.4;
          v.copy(r.vel)
            .multiplyScalar(fore)
            .addScaledVector(s, way * u)
            .addScaledVector(r.normal, u * (0.12 + 0.75 * R() * R()))
            .addScaledVector(f, (at * 0.8 + (R() - 0.5) * 0.9) * u * 0.5);
          const o = 0.13 + R() * 0.12;
          this.#spawn(
            kind,
            r.pos.x + f.x * at + s.x * way * o,
            r.pos.y + 0.04,
            r.pos.z + f.z * at + s.z * way * o,
            v.x,
            v.y,
            v.z,
            size(),
            span(),
            veil(),
          );
        }
      };
    // a haze that hangs, crumbs that fall, grains that glitter
    sheet(
      SMOKE,
      free ? 0 : hit * 90 * depth,
      0.3,
      () => 0.09 + R() * R() * 0.34,
      () => 0.45 + R() * 1.3 * depth,
      () => (0.05 + 0.2 * R()) * (0.5 + 0.5 * depth),
    );
    sheet(
      CHUNK,
      hit * 70 * depth * (free ? 0.4 : 1),
      0.36,
      () => 0.005 + (free ? 0.008 * R() ** 3 : R() ** 5 * 0.04),
      () => 1.4,
      () => 1,
    );
    sheet(
      GRAIN,
      hit * 190 * depth * (free ? 0.15 : 1),
      0.44,
      () => 0.003 + R() * 0.005,
      () => 1.2,
      () => 1,
    );
  }
  /** A body hitting or ploughing the snow: thrown up at that spot, along the way it was going. */
  throwUp(e, vel, soft) {
    const hit = Math.min((e.force / 260) ** 0.6, 1.5) * (e.material === 'powder' || e.material === 'piste' ? 1 : 0.35),
      n = hit < 0.12 ? 0 : hit * 300 * (0.3 + 0.7 * soft),
      floor = Math.max(e.point.y, this.ground?.height(e.point.x, e.point.z) ?? e.point.y); // a body sinks in, the snow comes from the top
    for (let k = 0; k < n; k++) {
      const a = R() * 6.28,
        u = (0.4 + e.speed * 0.3) * (0.3 + R()),
        kind = R() < 0.6 ? SMOKE : R() < 0.4 ? CHUNK : GRAIN;
      this.#spawn(
        kind,
        e.point.x + Math.cos(a) * 0.2 * R(),
        floor + 0.05 + 0.1 * R(),
        e.point.z + Math.sin(a) * 0.2 * R(),
        vel.x * (0.45 + 0.55 * R()) + Math.cos(a) * u * 0.7 + e.normal.x * u * 0.6,
        vel.y * 0.45 + e.normal.y * u * (0.3 + R() * 0.8),
        vel.z * (0.45 + 0.55 * R()) + Math.sin(a) * u * 0.7 + e.normal.z * u * 0.6,
        kind === SMOKE ? 0.1 + R() * R() * 0.4 : kind === CHUNK ? 0.006 + R() ** 4 * 0.05 : 0.003 + R() * 0.005,
        kind === SMOKE ? 0.6 + R() * 1.3 : 1.3,
        kind === SMOKE ? 0.07 + 0.22 * R() * R() : 1, // many thin veils here too
      );
    }
  }
  /** A body ploughing down the slope: snow rolls up in front of it and hangs behind. slide: { speed, area, point } */
  plough(slide, vel, dt, soft) {
    const sp = Math.min(slide.speed, 26) * (0.45 + 0.55 * slide.area),
      floor = Math.max(slide.point.y, this.ground?.height(slide.point.x, slide.point.z) ?? slide.point.y);
    this.pile = Math.min((this.pile ?? 0) + sp * (0.3 + 0.7 * soft) * 66 * dt, 140);
    while (this.pile >= 1) {
      this.pile--;
      const a = R() * 6.28,
        kind = R() < 0.58 ? SMOKE : R() < 0.35 ? CHUNK : GRAIN,
        u = (0.4 + slide.speed * 0.1) * (0.3 + R()),
        t = R() * dt,
        keep = kind === SMOKE ? 0.4 + 0.5 * R() : 0.6 + 0.42 * R();
      this.#spawn(
        kind,
        slide.point.x + Math.cos(a) * 0.4 * R() - vel.x * t,
        floor + 0.05 + 0.12 * R(),
        slide.point.z + Math.sin(a) * 0.4 * R() - vel.z * t,
        vel.x * keep + Math.cos(a) * u,
        u * (0.3 + 0.9 * R()) + vel.y * keep,
        vel.z * keep + Math.sin(a) * u,
        kind === SMOKE ? 0.1 + R() * R() * 0.42 : kind === CHUNK ? 0.006 + R() ** 4 * 0.05 : 0.003 + R() * 0.005,
        kind === SMOKE ? 0.5 + R() * 1.2 : 1.2,
        kind === SMOKE ? (0.06 + 0.2 * R() * R()) * (0.4 + 0.6 * soft) : 1,
      );
    }
  }
  update(r, dt, ground) {
    this.ground = ground;
    const sp = this.off || !r.grounded ? 0 : r.vel.length(),
      soft = 1 - ground.surface(r.pos.x, r.pos.z, 0),
      lean = Math.abs(Math.sin(r.edge)),
      work = Math.min(r.load, 2),
      cut =
        sp *
        (lean * lean * 1.1 * work + 2.4 * r.skid + 0.05 * soft) *
        (0.45 + 1.1 * soft) *
        Math.max(0, 1 - ground.surface(r.pos.x, r.pos.z, 1) * 2.6);
    r.nose(f);
    s.crossVectors(f, r.normal);
    const out = Math.abs(r.slip) > 0.3 ? Math.sign(r.vel.dot(s)) || 1 : -Math.sign(r.edge || 1),
      // In free riding the powder itself is src/snow/powder.js. Here only crumbs that fall and a few grains that glint.
      free = r.sink != null,
      rates0 = free ? 0.45 * (1 - 0.7 * soft) : 1,
      rates = [cut * 26 * rates0, cut * 120 * rates0 * (free ? 0.3 : 1), (free ? 0 : cut) * (14 + 26 * soft) * (0.2 + 1.5 * Math.max(r.skid, soft * lean * lean * 0.5))];
    for (let kind = 0; kind < 3; kind++) {
      this.debt[kind] = Math.min(this.debt[kind] + rates[kind] * dt, 70);
      while (this.debt[kind] >= 1) {
        this.debt[kind]--;
        const back = -0.55 + R() * 1.25,
          k = sp * (0.1 + 0.2 * r.skid + 0.1 * lean) * (0.45 + R() * 0.9) + 0.5,
          carry = kind === SMOKE ? 0.42 + R() * 0.3 : 0.55 + R() * 0.35,
          fan = (R() - 0.5) * 0.5;
        // The slab leaves the edge as a sheet: sideways and up, fanned along the board, still carrying your speed.
        v.copy(r.vel)
          .multiplyScalar(carry)
          .addScaledVector(s, out * k)
          .addScaledVector(r.normal, k * (kind === SMOKE ? 0.16 + R() * R() * 0.55 : 0.26 + R() * 0.62))
          .addScaledVector(f, fan * k);
        const t = R() * dt;
        this.#spawn(
          kind,
          r.pos.x - f.x * back - s.x * out * -0.11 - r.vel.x * t,
          r.pos.y + 0.03,
          r.pos.z - f.z * back - s.z * out * -0.11 - r.vel.z * t,
          v.x,
          v.y,
          v.z,
          kind === CHUNK ? 0.004 + (free ? 0.007 * R() ** 3 : R() ** 7 * 0.03) : kind === GRAIN ? 0.0026 + R() * 0.005 : 0.035 + R() ** 2 * 0.11,
          kind === SMOKE ? 0.3 + R() ** 2 * 1.2 : 0.55 + R() * 0.7,
          kind === SMOKE ? 0.16 + 0.44 * R() * R() : free ? 0.6 : 1, // many thin veils, never a few solid puffs
        );
      }
    }
    // The cloud: soft banks of powder that roll off the edge, hang in the light and settle behind you.
    {
      const hard = free ? 0 : Math.max(0, Math.max(lean * lean * work * 0.8, r.skid) - 0.38),
        heavy = (0.45 + 0.55 * soft) * hard * 1.25;
      this.cloud = Math.min((this.cloud ?? 0) + Math.min(sp, 24) * heavy * 9.5 * dt, 14);
      const turny = Math.max(lean, r.skid);
      while (this.cloud >= 1) {
        this.cloud--;
        const side1 = R() < 0.5 + 0.45 * turny ? out : -out,
          back = 0.35 + R() * 0.5,
          push = (0.5 + sp * (0.05 + 0.17 * turny)) * (0.4 + R() * 0.8),
          up = (0.3 + sp * (0.024 + 0.06 * turny)) * (0.35 + R() * 0.9),
          t = R() * dt,
          big = 0.34 + R() * 0.42 + 0.34 * turny * soft;
        v.copy(r.vel)
          .multiplyScalar(0.58 + R() * 0.34)
          .addScaledVector(s, side1 * push)
          .addScaledVector(r.normal, up);
        this.#spawn(
          SMOKE,
          r.pos.x - f.x * back + s.x * side1 * 0.17 - r.vel.x * t,
          r.pos.y + 0.06,
          r.pos.z - f.z * back + s.z * side1 * 0.17 - r.vel.z * t,
          v.x,
          v.y,
          v.z,
          big,
          0.8 + R() * 0.9 + soft * 0.4,
          0.055 + 0.055 * soft + 0.05 * turny,
        );
      }
    }
    // Wind works the open slopes: thin veils slide over the crests even when nobody rides.
    {
      this.blow += dt;
      const g = (this.gust = Math.max(0, 0.45 + 0.55 * Math.sin(this.blow * 0.23) + 0.35 * Math.sin(this.blow * 0.61 + 2))),
        c = this.eye;
      this.airy = Math.min((this.airy ?? 0) + (c && !this.calm ? g * 15 : 0) * dt, 5);
      while (this.airy >= 1) {
        this.airy--;
        const a = Math.atan2(r.vel.x, -r.vel.z) + (R() - 0.5) * 3.2,
          d = 7 + R() * 46,
          x = r.pos.x + Math.sin(a) * d,
          z = r.pos.z - Math.cos(a) * d,
          high = ground.height(x, z);
        if (high < 1750 || ground.surface(x, z, 2) > 0.2) continue;
        const w = (2.6 + 3.8 * g) * (0.7 + R() * 0.6);
        this.#spawn(
          SMOKE,
          x,
          high + 0.1 + R() * 0.25,
          z,
          0.88 * w,
          0.25,
          -0.48 * w,
          0.35 + R() * 0.8,
          1.8 + R() * 2.2,
          (0.05 + R() * 0.1) * Math.min(g, 1),
        );
      }
    }
    let last = 0;
    for (let i = 0; i < N; i++) {
      const p = i * 4;
      if (this.life[i] <= 0) {
        this.b[p] = 0;
        this.a[p + 3] = 0;
        continue;
      }
      last = i + 1;
      const o = p,
        k = this.kind[i],
        fine = k === SMOKE,
        dr = Math.exp(-dt * (fine ? 1.7 : k ? 1.1 : 0.25)),
        age = 1 - (this.life[i] -= dt) / this.span[i];
      this.b[p + 3] = age;
      this.vel[o] *= dr;
      this.vel[o + 2] *= dr;
      this.vel[o + 1] = this.vel[o + 1] * dr - dt * (fine ? 4.6 * Math.max(1 - age * 1.5, 0.12) : k ? 7.5 : 9.81);
      if (fine) {
        const pull = (0.8 + 2.4 * this.gust) * dt;
        this.vel[o] += 0.88 * pull;
        this.vel[o + 2] -= 0.48 * pull;
        if (this.veil[i] < 0.151) this.vel[o + 1] += 4.2 * dt;
      }
      this.a[p] += this.vel[o] * dt;
      this.a[p + 1] += this.vel[o + 1] * dt;
      this.a[p + 2] += this.vel[o + 2] * dt;
      const y = ground.height(this.a[p], this.a[p + 2]);
      if (this.a[p + 1] < y) {
        this.a[p + 1] = y;
        if (fine) this.vel[o + 1] = 0.1;
        else {
          this.vel[o] = this.vel[o + 1] = this.vel[o + 2] = 0;
          this.life[i] = Math.min(this.life[i], 0.25);
        }
      }
      this.a[p + 3] = fine ? this.size[i] * (0.8 + 3.4 * Math.sqrt(age)) : this.size[i];
      this.vel[o + 3] = this.a[p + 1] - y;
      this.b[p] = fine ? this.veil[i] * Math.min(age * 26, 1) * Math.max(1 - age, 0) ** 1.7 : Math.min(this.life[i] * 6, 1) * this.veil[i];
      if (fine && age > 0.3 && this.b[p] < 0.0025) this.a[p + 3] = 0; // too thin to see, and as dear to draw as a thick one
    }
    this.mesh.count = Math.max(last, 1);
    this.mesh.visible = last > 0;
    this.pa.needsUpdate = this.pb.needsUpdate = this.pv.needsUpdate = true;
  }
}
/** Ice dust in the air. It lives only on the graphics chip: a box of flakes that wraps around the eye. */
export class Air {
  drift = uniform(new THREE.Vector3());
  amount = uniform(1);
  constructor(terrain, camVel) {
    const COUNT = 2200,
      BOX = 22,
      h = k => fract(sin(float(instanceIndex).mul(k)).mul(43758.5453)),
      seed = vec3(h(12.9898), h(78.233), h(39.425)),
      m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const t = this.drift,
      wob = vec3(
        sin(t.x.mul(0.9).add(seed.y.mul(40))),
        sin(t.x.mul(0.7).add(seed.z.mul(50))).mul(0.6),
        sin(t.x.mul(0.8).add(seed.x.mul(60))),
      ).mul(0.22),
      rel = fract(seed.add(t.add(wob).sub(cameraPosition).div(BOX)))
        .sub(0.5)
        .mul(BOX),
      wp = rel.add(cameraPosition),
      d = length(rel),
      size = max(h(93.9).pow(3).mul(0.0065).add(0.0022), d.mul(0.00085));
    const drag = cameraViewMatrix.mul(vec4(camVel.negate(), 0)).xy.div(260),
      len = length(drag),
      dir = drag.div(max(len, 1e-5)).toVar(),
      g = positionGeometry.xy,
      off = dir.mul(g.x.mul(size.add(len))).add(vec2(dir.y.negate(), dir.x).mul(g.y).mul(size));
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(wp, 1)).add(vec4(off, 0, 0)));
    m.mrtNode = mrt({ velocity: vec4(0) });
    const fade = varying(
        smoothstep(0.5, 1.6, d)
          .mul(smoothstep(BOX * 0.5, BOX * 0.3, d))
          .mul(float(0.0045).div(max(len, 0.0045)).pow(0.55)),
      ),
      tw = varying(
        sin(t.x.mul(h(7.7).mul(5).add(2)).add(seed.x.mul(80)))
          .mul(0.5)
          .add(0.5)
          .pow(3),
      ),
      q = uv().sub(0.5).mul(2);
    const mu = max(dot(normalize(wp.sub(cameraPosition)), terrain.sunDir), 0);
    m.colorNode = varying(
      terrain.sunColor
        .mul(terrain.sunlit(wp.xz))
        .mul(pow(mu, 6).mul(3).add(0.45).add(tw.mul(1.4)))
        .add(terrain.skyLight(vec3(0, 1, 0))),
    );
    m.opacityNode = smoothstep(1, 0.2, length(q)).mul(fade).mul(this.amount).mul(0.75);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  update(dt, gust, hour) {
    const w = 0.7 + 2.6 * gust,
      v = this.drift.value;
    v.x += 0.88 * w * dt;
    v.y -= 0.3 * dt;
    v.z -= 0.48 * w * dt;
  }
}
