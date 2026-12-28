// Shadows of chairs and cabins on the snow. The wide shadow picture is only redrawn when the camera has gone some way, so in it a moving chair would leave
// its shadow standing. Here every near carrier lays its own outline on the ground, along the sun, and it moves with the chair. Blurred by its distance: the sun is not a point.
import * as THREE from 'three/webgpu';
import {
  cameraPosition,
  instancedDynamicBufferAttribute,
  length,
  mrt,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

const ROOM = 90,
  REACH = 420,
  SIZE = 256,
  DEEP = 4.6; // metres from the rope to the lower edge of the picture
/** Outlines, drawn once: 0 chair, 1 cabin, 2 big cabin. Each fills a square: the full width of the carrier, DEEP (or 7) metres high. */
function outlines() {
  const c = document.createElement('canvas');
  c.width = SIZE * 3;
  c.height = SIZE;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  x.strokeStyle = x.fillStyle = '#fff';
  const y = m => (m / DEEP) * SIZE,
    u = f => SIZE * (0.5 + f * 0.42);
  x.lineWidth = 5;
  x.beginPath();
  x.moveTo(u(0), y(0));
  x.lineTo(u(0.05), y(0.9));
  x.lineTo(u(0), y(1.1));
  x.stroke();
  x.beginPath();
  x.moveTo(u(-0.66), y(1.45));
  x.lineTo(u(0), y(1));
  x.lineTo(u(0.66), y(1.45));
  x.closePath();
  x.fill();
  x.beginPath();
  x.moveTo(u(-0.66), y(1.4));
  x.quadraticCurveTo(u(-1), y(1.45), u(-1), y(1.9));
  x.lineTo(u(-1), y(3.55));
  x.moveTo(u(0.66), y(1.4));
  x.quadraticCurveTo(u(1), y(1.45), u(1), y(1.9));
  x.lineTo(u(1), y(3.55));
  x.stroke();
  x.lineWidth = 2.6;
  x.beginPath();
  x.moveTo(u(-1), y(2.25));
  x.lineTo(u(1), y(2.25));
  x.stroke();
  x.fillRect(u(-1), y(3.05), u(1) - u(-1), y(3.72) - y(3.05));
  x.fillRect(SIZE + u(-0.05), 0, 8, y(1.6));
  x.beginPath();
  x.roundRect(SIZE + u(-1), y(1.55), u(1) - u(-1), y(3.75) - y(1.55), 24);
  x.fill();
  const v = m => (m / 7) * SIZE;
  x.fillRect(SIZE * 2 + u(-0.06), 0, 12, v(3.8));
  x.fillRect(SIZE * 2 + u(-1), v(3.75), u(1) - u(-1), v(6.25) - v(3.75));
  const t = new THREE.CanvasTexture(c);
  Object.assign(t, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  return t;
}
export class CarrierShadows {
  count = 0;
  constructor(resort) {
    const { t } = resort,
      n = ROOM;
    this.ground = resort.ground;
    this.sun = t.sunDir;
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 12), 12).setUsage(THREE.DynamicDrawUsage);
    const A = instancedDynamicBufferAttribute(this.data, 'vec4', 12, 0), // rope point, height of the picture
      G = instancedDynamicBufferAttribute(this.data, 'vec4', 12, 4), // where the middle falls on the ground: x y z, distance
      K = instancedDynamicBufferAttribute(this.data, 'vec4', 12, 8), // half the width as the sun sees it, which outline, slope x, slope z
      S = t.sunDir,
      g = positionGeometry,
      across = vec3(S.z, 0, S.x.negate()).normalize();
    // The point of the outline, carried along the sun to the plane of the ground, then set down on the real snow.
    const P = A.xyz.add(across.mul(g.x.mul(2.4).mul(K.x))).sub(vec3(0, g.y.oneMinus().mul(A.w), 0)),
      normal = vec3(K.z.negate(), 1, K.w.negate()),
      far = P.sub(G.xyz).dot(normal).div(S.dot(normal).max(0.03)),
      flat = P.sub(S.mul(far)),
      snow = t.groundAt(flat.xz),
      second = flat.sub(S.mul(flat.y.sub(snow).div(S.y.max(0.12)).clamp(-6, 6))),
      wp = vec3(second.x, t.groundAt(second.xz).add(0.05), second.z);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    m.positionNode = wp.sub(wp.sub(cameraPosition).mul(0.012));
    m.colorNode = t.haze(t.skyLight(vec3(0, 1, 0)).mul(vec3(0.82, 0.86, 0.92)), positionWorld);
    m.mrtNode = mrt({ velocity: vec4(0) }); // the snow it lies on keeps its own motion
    const q = uv(),
      size = varying(A.w.div(SIZE)),
      soft = varying(G.w.mul(0.0093)).div(size).max(2.6).log2(),
      cell = vec2(q.x.mul(0.96).add(0.02).add(varying(K.y)).div(3), q.y);
    m.opacityNode = texture(outlines(), cell)
      .level(soft)
      .r.mul(t.sunlit(positionWorld.xz))
      .mul(varying(smoothstep(REACH, REACH * 0.7, length(G.xyz.sub(cameraPosition))).mul(smoothstep(0.04, 0.12, S.y))))
      .mul(0.92);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 8, 8).translate(0, 0.5, 0), m, n);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noCast = true;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    resort.group.add(this.mesh);
  }
  begin() {
    this.count = 0;
  }
  /** p: on the rope. yaw: which way it looks. wide, deep: its size. kind: which outline. */
  add(p, yaw, wide, deep, kind, cam, id) {
    const S = this.sun.value;
    if (this.count >= ROOM || S.y < 0.05) return;
    const high = kind === 2 ? 7 : DEEP,
      x0 = p.x,
      y0 = p.y - high * 0.7,
      z0 = p.z,
      ground = this.ground;
    // The shadow of a carrier far away can still fall near the camera, and the other way round.
    if ((x0 - S.x * 60 - cam.x) ** 2 + (z0 - S.z * 60 - cam.z) ** 2 > (REACH + 60) ** 2) return;
    let a = 0,
      b = 0;
    // From picture to picture the shadow hardly moves: look near the last place first, and all the way only now and then.
    const under = k => y0 - S.y * k < ground.height(x0 - S.x * k, z0 - S.z * k),
      was = this.found.get(id);
    if (was && ++was.age < 24 && !under(was.k - 1.5) && under(was.k + 1.5)) {
      a = was.k - 1.5;
      b = was.k + 1.5;
      for (let i = 0; i < 4; i++) {
        const k = (a + b) / 2;
        under(k) ? (b = k) : (a = k);
      }
      was.k = b;
      return this.#lay(p, yaw, wide, deep, kind, high, b);
    }
    for (let k = 3; k < 220; k += 3 + k * 0.04) {
      if (y0 - S.y * k < ground.height(x0 - S.x * k, z0 - S.z * k)) {
        b = k;
        break;
      }
      a = k;
    }
    if (!b) return;
    for (let i = 0; i < 6; i++) {
      const k = (a + b) / 2;
      under(k) ? (b = k) : (a = k);
    }
    if (this.found.size > 2000) this.found.clear();
    this.found.set(id, { k: b, age: Math.abs(Math.trunc(id)) % 16 });
    this.#lay(p, yaw, wide, deep, kind, high, b);
  }
  found = new Map();
  #lay(p, yaw, wide, deep, kind, high, b) {
    const S = this.sun.value,
      ground = this.ground,
      x0 = p.x,
      z0 = p.z,
      gx = x0 - S.x * b,
      gz = z0 - S.z * b,
      s = ground.sample(gx, gz),
      flat = Math.hypot(S.x, S.z) || 1,
      // how broad it looks from the sun: front and side together
      front = Math.abs((S.x * -Math.sin(yaw) + S.z * -Math.cos(yaw)) / flat),
      half = (wide * front + deep * Math.sqrt(Math.max(1 - front * front, 0))) / 2;
    this.data.array.set([x0, p.y, z0, high, gx, s.y, gz, b, half, kind, s.gx, s.gz], this.count++ * 12);
  }
  end() {
    this.mesh.count = this.count;
    if (this.count) this.data.needsUpdate = true;
  }
}
