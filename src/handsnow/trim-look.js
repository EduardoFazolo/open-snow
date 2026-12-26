// How stones, twigs and carrots look: three small shapes, one material, one call for each kind that is there. trim.js says where they are.
import * as THREE from 'three/webgpu';
import { Fn, attribute, dot, float, max, mix, mrt, normalWorldGeometry, normalize, positionGeometry, positionWorld, cameraPosition, pow, smoothstep, varying, vec3 } from 'three/tsl';
import { KINDS, MOST, ORDER } from './trim.js';
import { noise } from './lump.js';

const { cos, sin, PI, hypot } = Math, FAR = 70; // metres; beyond that they are smaller than a pixel or two
/** Tubes along points, with a colour for each ring: [r, g, b, how rough]. */
class Shape {
  p = []; c = []; f = [];
  tube(at, r, sides, paint) {
    const base = this.p.length / 3, n = at.length, way = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      way.subVectors(at[Math.min(i + 1, n - 1)], at[Math.max(i - 1, 0)]).normalize();
      u.set(1, 0, 0).addScaledVector(way, -way.x);
      if (u.lengthSq() < 0.05) u.set(0, 0, 1).addScaledVector(way, -way.z);
      u.normalize();
      v.crossVectors(way, u);
      for (let k = 0; k < sides; k++) {
        const w = (k / sides) * 2 * PI, l = r(i / (n - 1), w);
        this.p.push(at[i].x + (u.x * cos(w) + v.x * sin(w)) * l, at[i].y + (u.y * cos(w) + v.y * sin(w)) * l, at[i].z + (u.z * cos(w) + v.z * sin(w)) * l);
        this.c.push(...paint(i / (n - 1), w));
        if (i) { const a = base + (i - 1) * sides + k, b = base + (i - 1) * sides + ((k + 1) % sides); this.f.push(a, b, a + sides, b, b + sides, a + sides); }
      }
    }
    return this;
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.f);
    g.computeVertexNormals();
    g.deleteAttribute('uv');
    return g;
  }
}
const smooth = (x, a, b) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const at = (...p) => new THREE.Vector3(...p);
/** Origin on the snow, y out of it. */
const SHAPES = {
  stone() {
    const s = new Shape(), n = 15, q = [];
    for (let i = 0; i < n; i++) q.push(at(0, 0.003 - 0.0085 * cos((i / (n - 1)) * PI), 0));
    return s.tube(q, (t, w) => {
      const a = sin(t * PI), x = cos(w) * a, y = cos(t * PI), z = sin(w) * a;
      return Math.max(a, 0.01) * 0.0152 * (1 + 0.3 * noise(x * 1.2, y * 1.2, z * 1.2, 5) + 0.09 * noise(x * 2.6, y * 2.6, z * 2.6, 8));
    }, 26, () => [0.062, 0.063, 0.068, 1]).done();
  },
  twig() {
    const s = new Shape(), bend = (k, l) => at(0.028 * noise(l * 9, 0, 0, k) + 0.012 * sin(l * 17 + k), l, 0.028 * noise(0, l * 9, 0, k + 3)), bark = (t, w) => { const k = 0.8 + 0.5 * noise(t * 22, w, 0, 4); return [0.115 * k, 0.076 * k, 0.05 * k, 0.7]; };
    const main = Array.from({ length: 15 }, (_, i) => bend(1, -0.06 + (0.44 * i) / 14));
    const zero = bend(1, 0);
    for (const p of main) p.sub(at(zero.x, 0, zero.z));
    s.tube(main, (t, w) => (0.0062 - 0.0036 * t) * (t > 0.99 ? 0.25 : 1) * (1 + 0.16 * noise(t * 30, w * 1.3, 0, 2)), 8, bark);
    for (const [i, l, x, y, z] of [[7, 0.12, 0.62, 0.7, 0.3], [9, 0.1, -0.6, 0.72, -0.24], [11, 0.085, 0.2, 0.75, -0.62], [12, 0.06, -0.3, 0.8, 0.55]]) {
      const from = main[i], n = 7, w = at(x, y, z).normalize();
      s.tube(Array.from({ length: n }, (_, k) => { const o = (k / (n - 1)) * l; return at(from.x + w.x * o + 0.006 * noise(o * 40, i, 0, 1), from.y + w.y * o + 0.2 * o * o / l, from.z + w.z * o + 0.006 * noise(0, o * 40, i, 1)); }), t => (0.0032 - 0.0018 * t) * (t > 0.99 ? 0.25 : 1), 6, bark);
    }
    return s.done();
  },
  carrot() {
    // thick where it goes in, thin at the end, with fine creases round it
    const s = new Shape(), n = 64, all = 0.146, creases = [0.07, 0.15, 0.21, 0.3, 0.36, 0.43, 0.52, 0.57, 0.66, 0.74, 0.8, 0.88], crease = (t, w) => creases.reduce((k, c, i) => Math.max(k, Math.exp(-(((t - c - 0.004 * sin(w + i)) / 0.0075) ** 2)) * smooth(cos(w - i * 2.1), -0.55, 0.35)), 0);
    return s.tube(Array.from({ length: n }, (_, i) => { const l = -0.03 + (all * i) / (n - 1); return at(0.0035 * sin(l * 24), l, 0.0025 * sin(l * 31)); }), (t, w) =>
      0.0158 * ((1 - t) ** 0.72 * 0.94 + 0.06 * (1 - t)) * (1 + 0.05 * noise(cos(w), sin(w), t * 5, 3) - 0.045 * crease(t, w)) + 0.0004, 20, (t, w) => { const k = 1 - 0.42 * crease(t, w), l = 1 + 0.1 * noise(cos(w) * 2, sin(w) * 2, t * 9, 5); return [0.66 * k * l, 0.185 * k * k * l, 0.012, 0.25]; }).done();
  },
};

function material(t) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), own = attribute('own', 'vec4'), paint = varying(attribute('paint', 'vec4')), y = varying(attribute('position', 'vec3').y),
    sun = varying(t.sunlit(positionWorld.xz).mul(t.castPlain(positionWorld)).mul(own.w)), was = varying(positionWorld.sub(own.xyz));
  m.colorNode = Fn(() => {
    const n = normalize(normalWorldGeometry.add(t.slopeAt(positionGeometry.mul(vec3(900, 260, 900))).mul(paint.w).mul(0.2))), L = t.sunDir, eye = normalize(cameraPosition.sub(positionWorld)),
      open = smoothstep(-0.004, 0.02, y).mul(0.6).add(0.4), // snow all round where it goes in
      light = t.sunColor.mul(sun).mul(max(dot(n, L), 0)).add(t.skyLight(n).mul(open)).add(t.sunColor.mul(mix(float(0.05), float(0.24), sun)).mul(n.y.mul(-0.35).add(0.65)).mul(open)), // bright snow all about lights it
      gloss = pow(max(dot(n, normalize(L.add(eye))), 0), mix(float(60), float(14), paint.w)).mul(mix(float(0.05), float(0.012), paint.w)).mul(sun);
    return t.haze(paint.xyz.mul(light).add(t.sunColor.mul(gloss)), positionWorld);
  })();
  m.mrtNode = mrt({ velocity: t.velocity(positionWorld, was) });
  return m;
}

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), one = new THREE.Vector3(), m4 = new THREE.Matrix4();
export class TrimLook {
  constructor(terrain) {
    const m = material(terrain);
    this.meshes = ORDER.map(kind => {
      const g = SHAPES[kind](), mesh = new THREE.InstancedMesh(g, m, MOST + 1); // one more for his hand
      mesh.own = new THREE.InstancedBufferAttribute(new Float32Array(4 * (MOST + 1)), 4);
      g.setAttribute('own', mesh.own);
      mesh.frustumCulled = mesh.visible = false;
      mesh.count = 1;
      return mesh;
    });
  }
  /** held: { kind, x, y, z, d, turn, sun } or null. shade(thing): his own shadow on it. */
  draw(trim, held, at, shade) {
    const near = held || trim.moving || trim.list.some(t => hypot(t.x - at.x, t.z - at.z) < 3); // his shadow wanders over them
    if (this.did === trim.did && !near && !this.again && this.from && this.from.distanceToSquared(at) < 64) return;
    this.again = !!held || trim.moving; // once more: then they stand still
    this.did = trim.did;
    const from = (this.from ??= new THREE.Vector3()), jump = from.distanceToSquared(at) >= 64;
    if (jump) from.copy(at).round();
    ORDER.forEach((kind, k) => {
      const mesh = this.meshes[k], own = mesh.own.array;
      let n = 0;
      if (jump) mesh.position.copy(from), mesh.updateMatrixWorld();
      const lay = (t, o) => {
        d.set(...t.d);
        q.setFromUnitVectors(Y, d).multiply(q2.setFromAxisAngle(Y, t.turn));
        const s = t.size ?? 1;
        mesh.setMatrixAt(n, m4.compose(p.set(t.x, t.y, t.z).sub(from), q, kind === 'stone' ? one.set(s, 0.9, 2 - s) : one.setScalar(s)));
        const w = o.was ?? t;
        own.set([t.x - w.x, t.y - w.y, t.z - w.z, (t.open ?? 1) * shade(t)], 4 * n++);
        (o.was ??= {}).x = t.x; o.was.y = t.y; o.was.z = t.z;
      };
      for (const t of trim.list) if (t.kind === kind && n < MOST && hypot(t.x - at.x, t.z - at.z) < FAR && trim.shown(t)) lay(t, t);
      if (held?.kind === kind) lay(held, (this.hand ??= {}));
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = mesh.own.needsUpdate = true;
    });
    if (!held) this.hand = null;
  }
}
