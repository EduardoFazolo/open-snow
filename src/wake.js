import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Discard,
  attribute,
  varying,
  positionWorld,
  cameraPosition,
  vec3,
  vec4,
  float,
  uniform,
  smoothstep,
  length,
  max,
  mix,
  pow,
  dot,
  normalize,
  mrt,
  cross,
} from 'three/tsl';
// The powder that rises off the trail. It is one living piece of cloth made while you ride: every few decimetres the tail leaves a
// rib behind, the rib spreads, lifts, drifts outwards in a turn and sinks back into the snow. Three layers give it body.
const RIBS = 72,
  ACROSS = 13,
  LAYERS = 4,
  STEP = 0.3,
  LIFE = 2.6,
  V = () => new THREE.Vector3(),
  f = V(),
  s = V(),
  up = V(),
  c = V(),
  L = THREE.MathUtils.lerp,
  sat = x => Math.min(1, Math.max(0, x));
export class Wake {
  ribs = [];
  time = uniform(0);
  clock = 0;
  run = 0;
  constructor(terrain) {
    const n = (RIBS + 1) * ACROSS * LAYERS;
    this.pos = new Float32Array(n * 3);
    this.info = new Float32Array(n * 4);
    this.flow = new Float32Array(n * 2);
    const idx = [];
    for (let l = 0; l < LAYERS; l++)
      for (let i = 0; i < RIBS; i++)
        for (let j = 0; j < ACROSS - 1; j++) {
          const a = (l * (RIBS + 1) + i) * ACROSS + j,
            b = a + ACROSS;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    const g = (this.geo = new THREE.BufferGeometry());
    this.A = [
      new THREE.BufferAttribute(this.pos, 3),
      new THREE.BufferAttribute(this.info, 4),
      new THREE.BufferAttribute(this.flow, 2),
    ];
    this.A.forEach(a => a.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('position', this.A[0]);
    g.setAttribute('info', this.A[1]);
    g.setAttribute('flow', this.A[2]);
    g.setIndex(idx);
    // info: across -1..1, thickness of the cloud here, age 0..1, layer 0..1. flow: metres along the trail, own number.
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }),
      info = varying(attribute('info', 'vec4')),
      flow = varying(attribute('flow', 'vec2')),
      wp = positionWorld,
      sun = varying(
        terrain.sunColor
          .mul(terrain.sunlit(attribute('position', 'vec3').xz))
          .mul(terrain.castPlain(attribute('position', 'vec3'))),
      ),
      sky = varying(terrain.skyLight(vec3(0, 1, 0)));
    m.mrtNode = mrt({ velocity: vec4(0) });
    m.colorNode = Fn(() => {
      const x = info.x,
        thick = info.y,
        age = info.z,
        layer = info.w,
        to = wp.sub(cameraPosition),
        d = length(to),
        t = this.time;
      const soft = float(1).sub(x.mul(x)),
        p = vec3(flow.x.mul(1.25), x.mul(1.25), layer.mul(2.3)),
        n = terrain
          .noiseAt(p.mul(1.5).add(vec3(0, t.mul(0.1), t.mul(-0.22))))
          .mul(0.6)
          .add(terrain.noiseAt(p.mul(4.3).add(vec3(3, t.mul(0.2), t.mul(-0.5)))).mul(0.4));
      // Wisps: the cloud is torn by slow noise, more the older it gets, and it thins out to nothing at both sides.
      const face = normalize(cross(wp.dFdx(), wp.dFdy())),
        flatOn = dot(face, to.div(max(d, 0.01))).abs(),
        torn = terrain.noiseAt(p.mul(9.5).add(vec3(t.mul(-0.7), 5, t.mul(0.3)))),
        edge = n.mul(0.72).add(torn.mul(0.28)).add(soft.sub(0.55).mul(0.34)).add(layer.mul(-0.07));
      const wisp = smoothstep(age.mul(0.16).add(0.4), age.mul(0.12).add(0.66), edge),
        body = pow(max(soft, 0), 1.3).mul(mix(wisp, float(1), smoothstep(0.1, 0, age).mul(0.25))),
        a = body
          .mul(thick)
          .mul(smoothstep(0.03, 0.34, flatOn))
          .mul(smoothstep(1.6, 5.2, d))
          .mul(1.12)
          .toVar();
      If(a.lessThan(0.004), () => {
        Discard();
      });
      const mu = max(dot(to.div(max(d, 0.01)), terrain.sunDir), 0),
        glow = pow(mu, 4).mul(0.9).add(0.66).add(n.sub(0.5).mul(0.35)).add(layer.mul(0.1));
      return vec4(sun.mul(glow).add(sky.mul(1.1)), a);
    })();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  clear() {
    this.ribs.length = 0;
    this.live = false;
  }
  /** r: the rider. soft: how much loose snow lies here, 0..1. */
  update(r, dt, soft, off) {
    this.clock += dt;
    this.time.value = this.clock % 3600;
    for (const q of this.ribs) q.age += dt;
    while (this.ribs.length && this.ribs.at(-1).age > LIFE) this.ribs.pop();
    const v = r.vel.length();
    if (this.ribs[0] && Math.hypot(r.pos.x - this.ribs[0].x, r.pos.z - this.ribs[0].z) > 6) this.clear();
    r.nose(f);
    s.crossVectors(f, r.normal).normalize();
    up.copy(r.normal);
    const lean = Math.abs(Math.sin(r.edge)),
      back = r.vel.dot(f) < 0 ? -1 : 1,
      work = Math.min(r.load, 2),
      turn = sat(lean * lean * work * 0.95 + r.skid * 1.1),
      dir = Math.abs(r.slip) > 0.3 ? Math.sign(r.vel.dot(s)) || 1 : -Math.sign(r.edge || 1),
      on = !off && r.grounded && v > 1.2 && !r.crash;
    if (on) {
      const fluff = r.sink == null ? 0 : sat(r.sink / 0.12) * soft,
        force = sat((v - 1.0) / 6.5) * (0.42 + 0.58 * soft),
        rib = () => ({
          x: r.pos.x - f.x * 0.5 * back,
          y: r.pos.y,
          z: r.pos.z - f.z * 0.5 * back,
          sx: s.x,
          sy: s.y,
          sz: s.z,
          ux: up.x,
          uy: up.y,
          uz: up.z,
          age: 0,
          run: this.run,
          much: force * (0.72 + 0.55 * turn) * (1 - 0.3 * fluff), // in deep snow wider and thinner: the cloud of src/spray.js fills it
          push: dir * turn * (0.35 + v * 0.075) * (0.5 + 0.5 * soft) * (1 + 0.5 * fluff),
          lift: (0.1 + 0.03 * v * turn) * (0.55 + 0.45 * soft),
          wide: 0.2 + 0.1 * soft + 0.22 * fluff + 0.45 * Math.abs(Math.sin(Math.atan2(f.x, -f.z) - Math.atan2(r.vel.x, -r.vel.z))),
          seed: Math.random(),
          gap: !this.live,
        });
      const now = rib(),
        last = this.ribs[1] ?? this.ribs[0];
      if (!this.live) this.ribs.unshift({ ...now }, now);
      else {
        this.ribs[0] = Object.assign(now, { age: 0, gap: false });
        const d = Math.hypot(now.x - last.x, now.z - last.z);
        now.run = last.run + d;
        if (d > STEP) {
          this.run = now.run;
          this.ribs.unshift({ ...now });
          if (this.ribs.length > RIBS + 1) this.ribs.pop();
        }
      }
      this.live = true;
    } else {
      this.live = false;
    }
    const Q = this.ribs,
      count = Q.length;
    let k = 0;
    for (let l = 0; l < LAYERS; l++) {
      const high = (l + 0.35) / LAYERS;
      for (let i = 0; i <= RIBS; i++) {
        const q = Q[Math.min(i, count - 1)];
        for (let j = 0; j < ACROSS; j++, k++) {
          const x = (j / (ACROSS - 1)) * 2 - 1;
          if (!q) {
            this.info[k * 4 + 1] = 0;
            this.pos[k * 3 + 1] = -9e3;
            continue;
          }
          const t = q.age,
            grow = 1 - Math.exp(-2.6 * t),
            w = q.wide + (0.34 + 0.4 * Math.abs(q.push)) * grow,
            side = q.push * (1 - Math.exp(-2.8 * t)) * 0.62,
            rise = 0.04 + (0.2 + q.lift * 2.0) * (1 - Math.exp(-6 * t)) * Math.exp(-0.85 * t),
            dome = (1 - x * x) * rise * (0.35 + high * 1.25) + side * x * 0.1 * (q.push > 0 ? 1 : 1),
            o = side + x * w * (1 - 0.16 * high);
          this.pos[k * 3] = q.x + q.sx * o + q.ux * dome;
          this.pos[k * 3 + 1] = q.y + q.sy * o + q.uy * dome + 0.015;
          this.pos[k * 3 + 2] = q.z + q.sz * o + q.uz * dome;
          const end = i >= count - 1 ? 0 : 1,
            gap = Q[Math.min(i + 1, count - 1)]?.gap && i > 0 ? 0 : 1,
            a = q.much * (0.35 + 0.65 * sat(t * 9)) * Math.exp(-1.35 * t) * sat((LIFE - t) / 0.8) * end * (q.gap ? 0 : 1) * gap;
          this.info[k * 4] = x;
          this.info[k * 4 + 1] = a * L(0.62, 0.46, high);
          this.info[k * 4 + 2] = Math.min(t / LIFE, 1);
          this.info[k * 4 + 3] = high;
          this.flow[k * 2] = q.run;
          this.flow[k * 2 + 1] = q.seed;
        }
      }
    }
    this.mesh.visible = count > 1;
    for (const a of this.A) a.needsUpdate = true;
  }
}
