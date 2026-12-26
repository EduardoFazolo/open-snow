// The snow other people throw up in their turns. Nothing is kept or moved here: every puff works out its own way from where its rider is now, how fast he
// goes and to which side he pushes the snow, so a hundred of them are one draw and no work for the processor.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, dot, exp, float, instancedDynamicBufferAttribute, length, max, mrt, normalize, pow, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';

const PUFFS = 20, LIFE = 0.85, SIZE = 12, ROOM = 36; // puffs a rider, seconds, numbers a rider, riders
export const DUSTY = 110; // metres

export class Dust {
  n = 0;
  constructor(t) {
    const g = new THREE.BufferGeometry(), at = [], index = [];
    for (let i = 0; i < PUFFS; i++) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) at.push(x, y, i / PUFFS);
    for (let i = 0; i < PUFFS; i++) index.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
    const a = (this.a = new THREE.InstancedInterleavedBuffer(new Float32Array(ROOM * SIZE), SIZE).setUsage(THREE.DynamicDrawUsage)), part = k => instancedDynamicBufferAttribute(a, 'vec4', SIZE, k),
      A = part(0), // x y z, his clock
      B = part(4), // how he moves m/s, how much snow
      C = part(8), // to which side x z, his own number
      corner = attribute('position', 'vec3'), beat = A.w.div(LIFE).add(corner.z).toVar(), age = beat.fract().toVar(), s = age.mul(LIFE), v = B.xyz, fast = length(v),
      dice = k => beat.floor().mul(12.9898).add(corner.z.mul(78.233)).add(C.z.mul(37.719)).add(k).sin().mul(43758.5453).fract(),
      r1 = dice(1.3).toVar(), r2 = dice(4.7).toVar(), r3 = dice(8.1).toVar();
    // Off the edge to the outside of the turn and up, a part of his speed still in it, and soon stopped by the air.
    const push = v.mul(0.42).add(vec3(C.x, 0, C.y).mul(r2.mul(0.2).add(0.1).mul(fast))).add(vec3(0, r3.mul(1.7).add(0.5), 0)),
      p = A.xyz.sub(v.mul(s)).add(v.div(fast.max(1)).mul(r1.sub(0.5))).add(push.mul(float(1).sub(exp(s.mul(-3.2))).div(3.2))).add(vec3(0, 0.06, 0)),
      size = age.mul(0.5).add(0.1).mul(r1.mul(0.7).add(0.65)).mul(B.w.mul(0.5).add(0.6)), to = normalize(cameraPosition.sub(p)), right = normalize(cross(vec3(0, 1, 0), to)),
      wp = p.add(right.mul(corner.x.mul(size))).add(cross(to, right).mul(corner.y.mul(size))).add(to.mul(size.mul(0.7)));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false }), q = varying(corner.xy), life = varying(vec4(age, r1, r2, B.w)), lit = varying(t.sunColor.mul(t.sunlit(p.xz))), sky = varying(t.skyLight(vec3(0, 1, 0))),
      ahead = varying(pow(max(dot(to.negate(), t.sunDir), 0), 5)), side = varying(vec2(dot(right, t.sunDir), dot(cross(to, right), t.sunDir)));
    m.positionNode = wp;
    const torn = t.noiseAt(vec3(q.mul(1.1).add(life.y.mul(53)), life.z.mul(29).add(life.x.mul(0.6)))).mul(0.6).add(t.noiseAt(vec3(q.mul(3.1).sub(life.z.mul(41)), life.y.mul(17))).mul(0.4)), rim = length(q).add(torn.sub(0.5).mul(1.1));
    // Snow in the air is bright towards the sun and has a shaded side, or it would vanish before the snow behind it.
    m.colorNode = lit.mul(dot(q, side).add(torn.sub(0.5).mul(0.9)).mul(0.6).add(0.42).clamp(0.06, 1).add(ahead.mul(1.1))).add(sky.mul(0.92)).mul(t.passing);
    m.opacityNode = smoothstep(0.95, 0.15, rim).mul(smoothstep(1, 0.7, length(q))).mul(smoothstep(life.x.mul(0.22).add(0.2), life.x.mul(0.1).add(0.72), torn.add(float(1).sub(length(q)).mul(0.2)))).mul(smoothstep(0, 0.12, life.x)).mul(pow(life.x.oneMinus(), 1.4)).mul(life.w.min(1)).mul(1.5).min(0.95);
    m.mrtNode = mrt({ velocity: vec4(0) });
    this.mesh = Object.assign(new THREE.Mesh(g, m), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null, count: 0, frustumCulled: false, renderOrder: 3 });
    this.mesh.userData.noCast = true;
  }
  begin() {
    this.n = 0;
  }
  add(p) {
    const turn = Math.sin(p.phase), much = Math.min(Math.max((p.v - 3) / 6, 0), 1) * Math.min(p.hard * 1.25, 1.15) * Math.sqrt(Math.abs(turn));
    if (much < 0.04 || this.n >= ROOM || p.rest > 0.1) return;
    const o = this.n++ * SIZE, a = this.a.array, c = Math.cos(p.yaw), s = Math.sin(p.yaw), out = Math.sign(turn);
    a[o] = p.x, a[o + 1] = p.y, a[o + 2] = p.z, a[o + 3] = (p.clock ?? 0) % 900;
    a[o + 4] = p.vx, a[o + 5] = p.vy, a[o + 6] = p.vz, a[o + 7] = much;
    a[o + 8] = out * c, a[o + 9] = out * s, a[o + 10] = p.look % 97, a[o + 11] = 0;
  }
  end() {
    if (this.n || this.mesh.count) this.a.clearUpdateRanges(), this.a.addUpdateRange(0, Math.max(this.n, 1) * SIZE), (this.a.needsUpdate = true);
    this.mesh.count = this.n;
  }
}
