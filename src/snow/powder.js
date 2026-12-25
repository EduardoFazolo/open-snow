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
  uniform,
  vec2,
  vec3,
  vec4,
  float,
  varying,
  smoothstep,
  length,
  normalize,
  dot,
  max,
  mix,
  pow,
} from 'three/tsl';
// Powder that flies in free riding: off the edge in a carve, a wall of it in a hard stop, a ring at a landing, bursts in a fall.
// White snow in front of white snow cannot be seen by its colour. What shows it is light: every puff has a bright and a cool side,
// thick parts stand in their own shade, and the whole cloud throws a soft shadow (see `shade`, drawn from the sun).
// The films keep the snow of src/spray.js.
const N = 1100,
  R = Math.random,
  V = () => new THREE.Vector3(),
  f = V(),
  s = V(),
  v = V(),
  o = V(),
  a = V(),
  b = V(),
  UP = new THREE.Vector3(0, 1, 0),
  sat = x => Math.min(1, Math.max(0, x)),
  ramp = (x, p, q) => {
    const t = sat((x - p) / (q - p));
    return t * t * (3 - 2 * t);
  };
const seedless = q => vec2(q.mul(97).cos(), q.mul(97).sin());
const G = 20,
  CELL = 0.5; // the cloud as the sun sees it: 20 by 20 fields of half a metre
/** How much snow the board throws now, 0..1.4, and how high it goes, in metres. */
export function thrown(r, soft, bare = 0) {
  const sp = r.vel.length(),
    lean = Math.abs(Math.sin(r.edge)),
    turn = ramp(lean * lean * Math.min(Math.max(r.g, 1), 2.2), 0.03, 0.8) * ramp(sp, 2, 8.5),
    skid = ramp(r.skid, 0.12, 0.85) * ramp(sp, 1.2, 8),
    glide = 0.34 * soft * ramp(sp, 1.5, 9),
    snow = 1 - Math.min(1, bare * 2.6);
  return {
    turn,
    skid,
    much: Math.min(1.4, Math.max(turn, skid * 1.25, glide)) * (0.62 + 0.55 * soft) * snow,
    high: (0.12 + sp * Math.max(0.07 * turn, 0.125 * skid) + 0.2 * glide) * (1 + 0.35 * soft),
  };
}
export class Powder {
  p = new Float32Array(N * 4); // place, width
  q = new Float32Array(N * 4); // thickness, age 0..1, own number, light that reaches it 0..1
  w = new Float32Array(N * 4); // way it flies, height above the snow
  size = new Float32Array(N);
  life = new Float32Array(N);
  span = new Float32Array(N);
  thick = new Float32Array(N);
  dens = new Float32Array(G * G);
  deep = new Float32Array(G * G);
  next = 0;
  debt = 0;
  pile = 0;
  gust = 0.3;
  slope = uniform(new THREE.Vector3(0, 1, 0)); // how the snow under him leans
  constructor(terrain) {
    this.terrain = terrain;
    this.A = [this.p, this.q, this.w].map(x => new THREE.InstancedBufferAttribute(x, 4));
    const [P, Q, W] = this.A.map(x => instancedDynamicBufferAttribute(x));
    const at = P.xyz,
      wide = P.w,
      seed = varying(Q.z),
      age = varying(Q.y),
      thick = varying(Q.x),
      open = varying(Q.w);
    /* A puff faces whoever looks, and while it is young it is drawn out along its flight: a sheet of snow, not a row of balls. */
    const fly = cameraViewMatrix.mul(vec4(W.xyz, 0)).xy,
      len = length(fly),
      turned = seedless(Q.z), // a puff that hangs still lies any way round
      dir = normalize(mix(turned, fly.div(max(len, 1e-4)), smoothstep(0.05, 0.6, len))),
      g = positionGeometry.xy,
      long = float(1.12)
        .add(Q.z.mul(0.5))
        .add(
          smoothstep(1, 6, len)
            .mul(smoothstep(0.45, 0, Q.y))
            .mul(smoothstep(1, 4.5, length(at.sub(cameraPosition)))) // close to the eye it would be a ray, not snow
            .mul(2),
        ),
      off = dir.mul(g.x.mul(long)).add(vec2(dir.y.negate(), dir.x).mul(g.y)).toVar(),
      flat = () => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)).add(vec4(off.mul(wide), 0, 0)));
    const geo = new THREE.CircleGeometry(0.5 / Math.cos(Math.PI / 8), 8), // eight corners: a square would draw a quarter more for nothing
      m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    m.vertexNode = flat();
    m.mrtNode = mrt({ velocity: vec4(0) });
    const x = varying(positionGeometry.xy.mul(2)),
      r = length(x),
      way = varying(dir),
      dist = length(at.sub(cameraPosition)),
      clear = varying(smoothstep(0.35, 1.3, dist).mul(smoothstep(0.55, 1.9, dist.div(max(wide, 0.1))))), // a wide puff in front of the eye would only be a grey pane
      // How far this corner stands above the slope. Without it the flat puffs cut into the snow in hard straight lines.
      rise = varying(
        W.w
          .mul(this.slope.y)
          .div(max(wide, 0.02))
          .add(dot(off, cameraViewMatrix.mul(vec4(this.slope, 0)).xy)),
      ),
      sunSeen = varying(normalize(cameraViewMatrix.mul(vec4(terrain.sunDir, 0)).xyz)),
      ahead = varying(max(dot(normalize(at.sub(cameraPosition)), terrain.sunDir), 0)),
      sun = varying(terrain.sunColor.mul(terrain.sunlit(at.xz)).mul(terrain.castPlain(at)).mul(terrain.passing)),
      // In the shade of a mountain flying snow gathers light from the whole sky, the ground only from the half above it: it stands out a little paler.
      sky = varying(
        terrain
          .skyLight(vec3(0, 1, 0))
          .mul(terrain.passing)
          .mul(float(1.42).sub(terrain.sunlit(at.xz).mul(0.42))),
      );
    m.fragmentNode = null;
    m.colorNode = Fn(() => {
      const out = vec4(0).toVar(),
        most = thick
          .mul(clear)
          .mul(smoothstep(0, 0.42, rise))
          .mul(smoothstep(1, 0.55, r))
          .toVar();
      // Big soft puffs lie many deep: whatever cannot be seen must stop before it looks anything up.
      If(most.greaterThan(0.006), () => {
        // One look into the noise gives the ragged edge, a second the fine grain; how the first one slopes gives the heaps their light and dark sides.
        const c = seed.mul(40).cos(),
          n = seed.mul(40).sin(),
          k = vec2(x.x.mul(c).sub(x.y.mul(n)), x.x.mul(n).add(x.y.mul(c))),
          at1 = vec3(k.mul(1.15).add(seed.mul(57)), seed.mul(31).add(age.mul(0.7))),
          lump = terrain.lumpAt(at1).toVar(),
          big = lump.x,
          tilt = lump.yz,
          rough = float(1)
            .sub(length(x.add(tilt.mul(0.3))))
            .add(big.sub(0.5).mul(1.15))
            .toVar();
        If(rough.greaterThan(-0.45), () => {
          const fine = terrain.noiseAt(vec3(k.mul(4.6).add(seed.mul(23)).add(big.mul(0.9)), seed.mul(11).add(age))).toVar(),
            dust = float(0.5).toVar();
          If(most.greaterThan(0.05), () => {
            dust.assign(terrain.noiseAt(vec3(k.mul(15).add(fine.mul(1.4)).add(seed.mul(91)), seed.mul(7))));
          });
          // It ends in dust, never in an outline: the thinner it gets, the more only its finest threads are left.
          const torn = rough.add(fine.sub(0.5).mul(0.75)).add(dust.sub(0.5).mul(0.5)),
            body = pow(smoothstep(0.02, 0.95, torn), 1.35).toVar(),
            lean = vec2(tilt.x.mul(c).add(tilt.y.mul(n)), tilt.y.mul(c).sub(tilt.x.mul(n))),
            own = x.mul(0.8).sub(lean.mul(0.5)).add(fine.sub(0.5).mul(0.5)),
            face = normalize(vec3(way.mul(own.x).add(vec2(way.y.negate(), way.x).mul(own.y)), 0.62)),
            lit = smoothstep(-0.7, 0.95, dot(face, sunSeen)),
            // Thin snow lets the sun through: a bright rim when you look towards it.
            through = pow(ahead, 4)
              .mul(float(1).sub(body.mul(0.75)))
              .mul(1.1),
            key = lit
              .mul(0.98)
              .add(0.1)
              .mul(open)
              .add(through.mul(open.mul(0.6).add(0.4)));
          out.assign(vec4(sun.mul(key).add(sky.mul(open.mul(0.3).add(0.72)).mul(face.y.mul(0.16).add(1))), body.mul(most)));
        });
      });
      If(out.a.lessThan(0.006), () => {
        Discard();
      });
      return out;
    })();
    this.mesh = new THREE.InstancedMesh(geo, m, N);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.count = 0;
    // The same puffs as the sun sees them. Written into the green of the rider's shadow picture (src/main.js), read by the snow.
    const d = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false });
    d.vertexNode = flat();
    d.blending = THREE.CustomBlending;
    d.blendSrc = THREE.OneFactor;
    d.blendDst = THREE.OneMinusSrcColorFactor;
    d.fragmentNode = vec4(
      0,
      smoothstep(1, 0.1, r)
        .mul(thick)
        .mul(smoothstep(0, 0.12, age))
        .mul(0.48),
      0,
      1,
    );
    this.shade = new THREE.InstancedMesh(geo, d, N);
    this.shade.frustumCulled = false;
    this.shade.count = 0;
  }
  /** One puff: where, which way, how wide, how long, how thick. */
  #puff(x, y, z, vx, vy, vz, size, span, thick) {
    const i = (this.next = (this.next + 1) % N),
      k = i * 4;
    this.p[k] = x;
    this.p[k + 1] = y;
    this.p[k + 2] = z;
    this.w[k] = vx;
    this.w[k + 1] = vy;
    this.w[k + 2] = vz;
    this.q[k + 2] = R();
    this.size[i] = size;
    this.life[i] = this.span[i] = span;
    this.thick[i] = thick;
  }
  /** A landing presses the snow out from under the board, to all sides. */
  burst(r, impact, soft) {
    if (impact < 1) return;
    r.nose(f);
    s.crossVectors(f, r.normal);
    const hit = Math.min(impact / 8, 1.4),
      n = Math.round((26 + 120 * hit) * (0.6 + 0.6 * soft));
    for (let i = 0; i < n; i++) {
      const h = (i / n) * 6.283 + R() * 0.3,
        out = (0.8 + 2.6 * hit) * (0.45 + 0.8 * R()),
        cx = Math.cos(h),
        cz = Math.sin(h);
      v.copy(r.vel)
        .multiplyScalar(0.5 + 0.4 * R())
        .addScaledVector(f, cx * out * 0.7)
        .addScaledVector(s, cz * out * 1.25)
        .addScaledVector(r.normal, (0.5 + 2.6 * hit) * (0.25 + R() * R()) * (1 + 0.3 * soft));
      o.copy(r.pos)
        .addScaledVector(f, cx * 0.7)
        .addScaledVector(s, cz * 0.22);
      this.#puff(
        o.x,
        o.y + 0.05,
        o.z,
        v.x,
        v.y,
        v.z,
        0.16 + 0.22 * R() + 0.12 * soft,
        0.9 + 1.1 * R() + 0.7 * soft,
        (0.3 + 0.28 * R()) * (1.25 - 0.5 * (out / (0.8 + 2.6 * hit))),
      );
    }
  }
  /** A body hits the snow. */
  throwUp(e, vel, soft) {
    const snow = e.material === 'powder' || e.material === 'piste' ? 1 : 0.25,
      hit = Math.min((e.force / 260) ** 0.6, 1.5) * snow,
      n = hit < 0.1 ? 0 : Math.round((12 + 75 * hit) * (0.6 + 0.6 * soft)),
      floor = Math.max(e.point.y, this.ground?.height(e.point.x, e.point.z) ?? e.point.y);
    for (let i = 0; i < n; i++) {
      const h = R() * 6.283,
        out = (0.5 + 0.24 * e.speed) * (0.3 + R());
      this.#puff(
        e.point.x + Math.cos(h) * 0.25 * R(),
        floor + 0.06,
        e.point.z + Math.sin(h) * 0.25 * R(),
        vel.x * (0.35 + 0.5 * R()) + Math.cos(h) * out,
        Math.max(vel.y * 0.4, -1) + (0.6 + 0.26 * e.speed) * (0.25 + R()) * (1 + 0.3 * soft),
        vel.z * (0.35 + 0.5 * R()) + Math.sin(h) * out,
        0.15 + 0.25 * R(),
        0.9 + 1.3 * R() + 0.6 * soft,
        (0.3 + 0.28 * R()) * (1.25 - (0.75 * out) / (0.65 + 0.31 * e.speed)), // the far flung ones are thin, or they fly as lone balls
      );
    }
  }
  /** A body sliding down the slope pushes snow up before it and leaves a cloud behind. slide: { speed, area, point } */
  plough(slide, vel, dt, soft) {
    this.pile = Math.min(this.pile + Math.min(slide.speed, 22) * (0.4 + 0.6 * slide.area) * (0.6 + 0.6 * soft) * 15 * dt, 30);
    const floor = Math.max(slide.point.y, this.ground?.height(slide.point.x, slide.point.z) ?? slide.point.y);
    while (this.pile >= 1) {
      this.pile--;
      const h = R() * 6.283,
        out = (0.4 + slide.speed * 0.11) * (0.3 + R()),
        t = R() * dt,
        keep = R() < 0.3 ? 1 + 0.35 * R() : 0.35 + 0.6 * R(); // some of it flies ahead of him
      this.#puff(
        slide.point.x + Math.cos(h) * 0.4 * R() - vel.x * t,
        floor + 0.06,
        slide.point.z + Math.sin(h) * 0.4 * R() - vel.z * t,
        vel.x * keep + Math.cos(h) * out,
        vel.y * keep + (0.5 + 0.17 * slide.speed) * (0.2 + R()),
        vel.z * keep + Math.sin(h) * out,
        0.16 + 0.26 * R(),
        0.8 + 1.2 * R() + 0.6 * soft,
        0.26 + 0.28 * R(),
      );
    }
  }
  clear() {
    this.life.fill(0);
    this.debt = this.pile = 0;
  }
  update(r, dt, ground, off, sun, gust) {
    this.ground = ground;
    this.slope.value.lerp(r.normal, Math.min(1, 6 * dt)).normalize();
    const live = !off && r.sink != null && r.grounded && !r.crash;
    if (live) {
      const soft = 1 - ground.surface(r.pos.x, r.pos.z, 0),
        t = thrown(r, soft, ground.surface(r.pos.x, r.pos.z, 1)),
        sp = r.vel.length();
      this.debt = Math.min(this.debt + t.much * (130 + 24 * sp) * (0.8 + 0.5 * soft) * dt, 30);
      r.nose(f);
      s.crossVectors(f, r.normal);
      const out = Math.abs(r.slip) > 0.3 ? Math.sign(r.vel.dot(s)) || 1 : -Math.sign(r.edge || 1),
        side = Math.max(t.turn, t.skid),
        up = 2.7 * Math.sqrt(Math.max(t.high, 0.05)) * 1.15;
      while (this.debt >= 1) {
        this.debt--;
        const nose = R() < 0.08 + 0.1 * side + 0.2 * soft, // the nose pushes some of it ahead: that is what he sees himself
          along = nose ? 0.7 + 0.2 * R() : -0.75 + 1.5 * R(),
          way = R() < 0.5 + 0.47 * sat(side * 1.6) ? out : -out,
          push = (0.35 + sp * (0.07 + 0.2 * side)) * (0.35 + 0.9 * R()),
          carry = nose ? 1.1 + (0.4 + 0.25 * soft) * R() : t.skid > t.turn ? 0.7 + 0.5 * R() : 0.38 + 0.5 * R(),
          back = R() * dt,
          tall = R();
        v.copy(r.vel)
          .multiplyScalar(carry)
          .addScaledVector(s, way * push)
          .addScaledVector(f, along * push * 0.35)
          .addScaledVector(r.normal, up * (0.18 + 0.95 * tall * Math.sqrt(tall)) * (nose ? 1 + 0.3 * soft : 1));
        o.copy(r.pos)
          .addScaledVector(f, along)
          .addScaledVector(s, way * 0.14)
          .addScaledVector(r.vel, -back);
        this.#puff(
          o.x,
          o.y + 0.04,
          o.z,
          v.x,
          v.y,
          v.z,
          (0.17 + 0.26 * R() * R() + 0.1 * soft) * (0.8 + 0.5 * side) * (nose ? 0.75 : 1),
          0.7 + 0.9 * R() + 0.9 * soft * R(),
          (0.28 + 0.32 * R()) * (0.55 + 0.45 * sat(side * 1.5)) * (1 - 0.2 * soft),
        );
      }
    }
    // Fly: a thrown puff brakes in the air within half a second, then it only sinks and goes with the wind.
    const still = Math.exp(-2.1 * dt),
      wx = 0.88 * (0.5 + 1.5 * gust),
      wz = -0.48 * (0.5 + 1.5 * gust);
    let last = 0;
    a.crossVectors(UP, sun).normalize();
    b.crossVectors(sun, a);
    const ax = a.dot(r.pos),
      bx = b.dot(r.pos);
    this.dens.fill(0);
    this.deep.fill(0);
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      if (this.life[i] <= 0) {
        this.p[k + 3] = this.q[k] = 0;
        continue;
      }
      this.life[i] -= dt;
      const age = Math.min(1 - this.life[i] / this.span[i], 1),
        old = this.span[i] * age;
      this.w[k] = wx + (this.w[k] - wx) * still;
      this.w[k + 1] = -0.55 + (this.w[k + 1] + 0.55) * still - 2.6 * dt * Math.exp(-1.6 * old);
      this.w[k + 2] = wz + (this.w[k + 2] - wz) * still;
      this.p[k] += this.w[k] * dt;
      this.p[k + 1] += this.w[k + 1] * dt;
      this.p[k + 2] += this.w[k + 2] * dt;
      const wide = this.size[i] * (1 + 3.6 * (1 - Math.exp(-1.9 * old))) + 0.12 * old,
        y = ground.height(this.p[k], this.p[k + 2]);
      if (this.p[k + 1] < y + 0.1 * wide) {
        this.p[k + 1] = y + 0.1 * wide;
        if (this.w[k + 1] < 0) this.w[k + 1] = 0;
      }
      this.p[k + 3] = wide;
      this.w[k + 3] = this.p[k + 1] - y;
      const thick = this.thick[i] * Math.min(old * 14, 1) * (1 - age) ** 1.15;
      this.q[k] = thick;
      this.q[k + 1] = age;
      if (thick < 0.014 && age > 0.3) {
        this.p[k + 3] = 0;
        continue;
      }
      last = i + 1;
      const c = this.#field(k, ax, bx);
      if (c >= 0) {
        const m = thick * Math.min(wide * wide, 1);
        this.dens[c] += m;
        this.deep[c] += m * (this.p[k] * sun.x + this.p[k + 1] * sun.y + this.p[k + 2] * sun.z);
      }
    }
    // What lies behind other puffs, seen from the sun, stands in their shade.
    for (let i = 0, k = 0; i < last; i++, k += 4) {
      if (!this.p[k + 3]) continue;
      const c = this.#field(k, ax, bx);
      let open = 1;
      if (c >= 0 && this.dens[c] > 0) {
        const mine = this.p[k] * sun.x + this.p[k + 1] * sun.y + this.p[k + 2] * sun.z,
          behind = sat(0.5 + (this.deep[c] / this.dens[c] - mine) * 1.3);
        open = Math.exp(-0.75 * this.dens[c] * behind);
      }
      const was = this.q[k + 1] * this.span[i] < 0.05 ? open : this.q[k + 3];
      this.q[k + 3] = was + (open - was) * Math.min(1, 9 * dt); // no jumps in the light
    }
    this.mesh.count = this.shade.count = last;
    this.mesh.visible = this.shade.visible = last > 0;
    if (last) for (const x of this.A) x.needsUpdate = true;
  }
  #field(k, ax, bx) {
    const p = this.p,
      x = Math.floor((a.x * p[k] + a.y * p[k + 1] + a.z * p[k + 2] - ax) / CELL + G / 2),
      y = Math.floor((b.x * p[k] + b.y * p[k + 1] + b.z * p[k + 2] - bx) / CELL + G / 2);
    return x < 0 || y < 0 || x >= G || y >= G ? -1 : y * G + x;
  }
}
