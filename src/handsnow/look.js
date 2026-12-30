// How snow in the hand looks: the same sun, sky, air and shade as the snow on the ground. Lumps are real shapes; only their grain is drawn.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, instancedDynamicBufferAttribute, length, mix, modelWorldMatrix, mrt, normalGeometry, normalize, positionGeometry, positionWorld, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { crumb } from './lump.js';
import { thingColor } from '../wobble/thing.js';

const sunAt = (t, wp) => t.sunlit(wp.xz).mul(t.castPlain(wp));

export function lumpMaterial(t) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false }),
    own = uniform(1).onObjectUpdate(({ object }) => object.userData.sun ?? 1), // his own body stands in the sun
    foot = uniform(new THREE.Vector2(-1e5, 0.1)).onObjectUpdate(({ object }, self) => (object.userData.foot ? self.value.copy(object.userData.foot) : self.value.set(-1e5, 0.1))), // where it stands in the snow, and how large it is
    sun = varying(sunAt(t, positionWorld)),
    open = varying(attribute('open', 'float').mul(smoothstep(-0.15, 0.9, positionWorld.y.sub(foot.x).div(foot.y)).mul(0.6).add(0.4)));
  m.colorNode = Fn(() => {
    const col = i => modelWorldMatrix.element(i).xyz, big = length(col(0)), axes = [0, 1, 2].map(i => normalize(col(i))), up = normalize(normalGeometry), n = normalize(modelWorldMatrix.mul(vec4(up, 0)).xyz); // the crust turns with the ball
    return t.haze(thingColor(t.wobble.look, { p: positionGeometry.mul(big), up, axes, view: cameraPosition.sub(positionWorld), thick: float(0.02), open, sunny: sun.mul(own), rough: 0.34, by: t.noise3 }).add(t.lampOnThing(positionWorld, n).mul(0.93)), positionWorld);
  })();
  return m; // the renderer's own way of writing motion is right for it: it moves as one piece
}

/** Bits of snow that fall and stay lying. */
export class Crumbs {
  next = 0;
  busy = 0;
  constructor(t, count = 360) {
    this.n = count;
    this.a = new Float32Array(4 * count); // where, how big
    this.b = new Float32Array(4 * count); // how far it went since the last picture, how it is turned
    this.v = new Float32Array(3 * count);
    this.fly = new Uint8Array(count);
    const g = new THREE.InstancedBufferGeometry(), c = crumb(1, 1), c2 = crumb(4, 1);
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.place, 3));
    g.setAttribute('other', new THREE.Float32BufferAttribute(c2.place, 3));
    g.setIndex(c.faces);
    g.instanceCount = count;
    this.pa = new THREE.InstancedBufferAttribute(this.a, 4);
    this.pb = new THREE.InstancedBufferAttribute(this.b, 4);
    const A = instancedDynamicBufferAttribute(this.pa), B = instancedDynamicBufferAttribute(this.pb), m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const a = B.w, k = a.mul(1.7).add(1), turned = q => {
      const x = q.x.mul(a.cos()).sub(q.z.mul(a.sin())), z = q.x.mul(a.sin()).add(q.z.mul(a.cos()));
      return vec3(x.mul(k.cos()).sub(q.y.mul(k.sin())), x.mul(k.sin()).add(q.y.mul(k.cos())), z);
    };
    const shape = turned(mix(positionGeometry, attribute('other', 'vec3'), a.mul(5.3).sin().mul(0.5).add(0.5))), wp = shape.mul(A.w).add(A.xyz), n = varying(normalize(shape)), at = varying(A.xyz), sun = varying(sunAt(t, A.xyz).mul(t.riderShade(A.xyz).oneMinus()));
    m.positionNode = wp;
    m.colorNode = Fn(() => t.haze(thingColor(t.wobble.look, { p: positionWorld.sub(at).add(at.mul(9).fract()), up: normalize(n), view: cameraPosition.sub(positionWorld), thick: varying(A.w), open: n.y.mul(0.2).add(0.8), sunny: sun, by: t.noise3 }), positionWorld))();
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(wp.sub(B.xyz))) });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  drop(x, y, z, r, vx = 0, vy = 0, vz = 0) {
    const i = (this.next = (this.next + 1) % this.n);
    this.a.set([x, y, z, r], 4 * i);
    this.b.set([0, 0, 0, Math.random() * 6.28], 4 * i);
    this.v.set([vx, vy, vz], 3 * i);
    this.fly[i] = 1;
    this.busy = 1;
    this.mesh.visible = true;
  }
  /** Hands work here: bits that lie there are pressed in (gone), or fall once more because the snow under them went. */
  stir(x, y, z, r, press) {
    const { a, v } = this;
    for (let i = 0; i < this.n; i++) {
      const o = 4 * i;
      if (!a[o + 3] || this.fly[i] || Math.hypot(a[o] - x, a[o + 1] - y, a[o + 2] - z) > r) continue;
      if (press) a[o + 3] = 0;
      else v[3 * i] = v[3 * i + 1] = v[3 * i + 2] = 0;
      this.fly[i] = this.busy = 1;
    }
  }
  /** floor(x, z): height of the snow. */
  pass(dt, floor) {
    if (!this.busy) return;
    const { a, b, v } = this;
    let some = 0;
    for (let i = 0; i < this.n; i++) {
      const o = 4 * i, q = 3 * i;
      if (!this.fly[i]) { b[o] = b[o + 1] = b[o + 2] = 0; continue; }
      some = 1;
      const x = a[o], y = a[o + 1], z = a[o + 2], s = Math.exp(-dt * 0.25);
      v[q] *= s; v[q + 1] = v[q + 1] * s - 9.81 * dt; v[q + 2] *= s;
      a[o] += v[q] * dt; a[o + 1] += v[q + 1] * dt; a[o + 2] += v[q + 2] * dt;
      b[o + 3] += dt * (3 + (i % 7)) * (i & 1 ? 1 : -1);
      const h = floor(a[o], a[o + 2]);
      if (a[o + 1] < h + a[o + 3] * 0.35) (a[o + 1] = h + a[o + 3] * 0.3), (this.fly[i] = 0); // it stays where it falls, half sunk
      b[o] = a[o] - x; b[o + 1] = a[o + 1] - y; b[o + 2] = a[o + 2] - z;
    }
    this.busy = some;
    this.pa.needsUpdate = this.pb.needsUpdate = true;
  }
}
