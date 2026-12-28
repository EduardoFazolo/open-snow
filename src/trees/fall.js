import * as THREE from 'three/webgpu';
import { Fn, mrt, instanceIndex, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, varying, vec2, vec3, vec4, float, uint, fract, sin, cos, exp, max, min, mix, step, smoothstep, length, dot, normalize, pow, select } from 'three/tsl';
import { uniform, uniformArray } from '../shared.js';
// Snow let go by a tree: lumps that drop straight, and the powder that hangs behind them, drifts off and lights up against the sun.
// Every flake's whole way is worked out from its number and the time since the tree was touched, so nothing has to be kept or moved about.
const THICK = 0.85; // how much powder: at 1 it closed up to a flat white ball
const SLOTS = 12, EACH = 640, WIND = [0.88, -0.48];
export class Fall {
  root = uniformArray(Array.from({ length: SLOTS }, () => new THREE.Vector4()));
  what = uniformArray(Array.from({ length: SLOTS }, () => new THREE.Vector4(1, -1e6, 0, 0)));
  lean = uniformArray(Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 1, 1, 0)));
  from = uniformArray(Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, 6.2832))); // carried along x, z (m/s); which side of the tree, how much of its round
  gust = uniform(0.5);
  next = 0;
  constructor(t) {
    const slot = instanceIndex.div(uint(EACH)), i = float(instanceIndex.mod(uint(EACH))), A = this.root.element(slot), B = this.what.element(slot), C = this.lean.element(slot), D = this.from.element(slot),
      h = k => fract(sin(i.mul(k).add(B.w.mul(17.3)).add(1.7)).mul(43758.5453)), h1 = h(12.9898), h2 = h(78.233), h3 = h(39.425), h4 = h(93.989), h5 = h(27.17),
      smoke = step(i, EACH * 0.36), few = step(fract(h5.mul(7.7)), B.z.mul(1.1).add(0.05)), thin = fract(B.w), // a light touch lets little go; thin: much powder in a small place must not close up to a white ball
      f = mix(C.y, C.z, pow(h1, 0.85)), wide = B.x.mul(pow(max(float(1).sub(f), 0), 0.75).add(0.06)), a = D.z.add(h3.sub(0.5).mul(D.w)), out = vec2(cos(a), sin(a)), r = wide.mul(h2.mul(0.45).add(0.6)),
      late = f.mul(0.35).add(h4.mul(0.45)).mul(smoothstep(0, 0.4, B.z).mul(0.6).add(0.4)).mul(step(6.28, D.w).mul(0.7).add(0.3)), age = max(t.time.sub(B.y).sub(late), 0).toVar(), born = step(0.0001, age),
      life = mix(float(2.6), h4.mul(2.4).add(2.2), smoke), way = age.div(life).clamp(0, 1),
      drop = mix(age.mul(age).mul(4.4), age.mul(h5.mul(h5).mul(2.2).add(0.25)).add(float(1).sub(exp(age.mul(-1.7))).mul(h5.mul(1.6).add(0.5))), smoke), push = mix(age.mul(0.35), age.mul(0.42).add(age.mul(age).mul(0.13)), smoke),
      along = float(1).sub(exp(age.mul(-1.8))).div(1.8).mul(mix(float(0.6), float(1), h4)),
      x = A.x.add(D.x.mul(along)).add(out.x.mul(r.add(push.mul(0.5)))).add(push.mul(WIND[0]).mul(this.gust.add(0.35))), z = A.z.add(D.y.mul(along)).add(out.y.mul(r.add(push.mul(0.5)))).add(push.mul(WIND[1]).mul(this.gust.add(0.35))),
      floorY = A.y.sub(x.sub(A.x).mul(C.x)).sub(z.sub(A.z).mul(C.w)).add(0.02), y0 = A.y.add(A.w.mul(f)).sub(drop), y = max(y0, floorY.add(smoke.mul(0.25))), landed = step(y0, floorY),
      size = mix(pow(h2, 4).mul(0.06).add(0.009), mix(float(0.3), float(1.7), pow(way, 0.5)).mul(h2.mul(0.8).add(0.6)).mul(B.z.mul(0.7).add(0.35)), smoke), wp = vec3(x, y, z), far = length(wp.sub(cameraPosition)), near = smoothstep(0.5, 2.6, far);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), g = positionGeometry.xy;
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(wp, 1)).add(vec4(g.mul(size).mul(born).mul(few), 0, 0)));
    m.mrtNode = mrt({ velocity: vec4(0) });
    const mu = max(dot(normalize(wp.sub(cameraPosition)), t.sunDir), 0), lit = t.sunlit(wp.xz).mul(t.castFor(wp.add(t.sunDir.mul(5)), wp)),
      half = C.z.sub(C.y).mul(A.w).mul(0.5).add(0.5), bulk = dot(normalize(vec3(out.x.mul(h2.add(0.15)), y.sub(A.y.add(A.w.mul(C.y.add(C.z)).mul(0.5))).add(age.mul(0.9)).div(half), out.y.mul(h2.add(0.15)))), t.sunDir), sunny = mix(float(1), bulk.mul(0.6).add(0.7).clamp(0.15, 1.3), smoke), // where in the cloud it hangs: towards the sun or behind the rest
      light = varying(t.sunColor.mul(lit).mul(sunny).mul(pow(mu, 5).mul(1.5).add(mix(float(0.52), float(0.95), smoke))).add(t.skyLight(vec3(0, 1, 0)).mul(mix(float(0.95), float(1.7).sub(lit.mul(0.6)), smoke)))) /* powder in the air gathers light from all round: thin and grey it looked like smoke */, at = varying(g),
      fade = varying(mix(select(way.lessThan(1), float(1), float(0)).mul(landed.mul(smoothstep(0, 0.4, way)).oneMinus().max(0.0)).mul(smoothstep(0.8, 1.8, far)), min(age.mul(7), 1).mul(pow(way.oneMinus(), 1.6)).mul(B.z.mul(0.32).add(0.24)).mul(thin).mul(THICK).mul(near), smoke)), soft = varying(smoke), id = varying(vec3(h3, h4, way)), side = varying(cameraViewMatrix.mul(vec4(t.sunDir, 0)).xy); // where the sun stands, seen on the picture: every puff has a bright and a shaded side
    m.colorNode = light.mul(mix(float(1), dot(at, side).add(side.y.mul(0.3)).mul(0.36).add(1.06).clamp(0.62, 1.3), soft));
    m.opacityNode = Fn(() => {
      const d = length(at), puff = t.noiseAt(vec3(at.mul(1.5).add(id.xy.mul(20)), id.z.mul(1.6))).sub(0.5).mul(1.9);
      return fade.mul(mix(smoothstep(0.95, 0.5, d.add(t.noiseAt(vec3(at.mul(1.1), id.x.mul(90))).sub(0.5).mul(1.1))), smoothstep(1, 0.12, d.add(puff.mul(0.5))).mul(puff.mul(0.8).add(0.8).clamp(0, 1)), soft));
    })();
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), m, SLOTS * EACH);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    this.mesh.userData.noCast = true;
    this.t = t;
  }
  /** low, high: the part of the crown that lets go, 0 to 1. slope: how the ground falls away, per metre, east and south.
      wait: seconds until it does. way, spread: which side of the tree (angle in x, z) and how much of its round, radians. pull: speed of whatever takes the snow along. */
  drop(x, y, z, h, reach, force, slope, low = 0.05, high = 1, { wait = 0, way = 0, spread = Math.PI * 2, pull = [0, 0] } = {}) {
    const i = (this.next = (this.next + 1) % SLOTS);
    this.root.array[i].set(x, y, z, h);
    const round = Math.min(spread, 3) * reach * 0.8 * (1 - (low + high) / 2) ** 0.75 + 1.2, tall = (high - low) * h + 1.2; // the picture the cloud fills, metres
    this.what.array[i].set(reach, this.t.time.value + wait, force, Math.floor(Math.random() * 50) + Math.min(Math.max((round * tall) / 70, 0.06), 0.98));
    this.lean.array[i].set(slope[0], low, high, slope[1]);
    this.from.array[i].set(pull[0], pull[1], way, spread);
    this.mesh.visible = true;
    this.last = this.t.time.value;
  }
  update(gust) {
    this.gust.value = gust;
    const w = this.t.time.value - (this.last ?? -1e6);
    if (this.mesh.visible && (w > 7 || w < 0)) this.mesh.visible = !!this.mesh.userData.held; // held: src/warm.js
  }
}
