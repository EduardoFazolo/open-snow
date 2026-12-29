// Shadows of chairs and cabins on the snow. The wide shadow picture is only redrawn when the camera has gone some way, so in it a moving chair would leave
// its shadow standing. Here the snow itself looks back along the sun, whether a carrier's outline hangs before it (src/shades.js). Blurred by its distance: the sun is not a point.
import * as THREE from 'three/webgpu';
import {
  abs,
  cameraPosition,
  float,
  instancedDynamicBufferAttribute,
  length,
  log2,
  max,
  mix,
  positionGeometry,
  smoothstep,
  step,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { blurred } from '../shades.js';

const ROOM = 160,
  REACH = 420,
  MORE = 1.2, // metres round the outline that are painted in every picture, for it moves
  DEPTH = 4, // metres over and under the snow where it was looked up, in which the shadow is still found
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
    // Where on the picture its shadow can fall: a slanting box along the sun, from a little over the snow there to a little under it, and a step wider all round.
    const P = A.xyz.add(across.mul(g.x.mul(2).mul(K.x.mul(1.2).add(MORE)))).add(vec3(0, mix(A.w.negate().sub(MORE), float(MORE), g.y.add(0.5)), 0)),
      normal = vec3(K.z.negate(), 1, K.w.negate()),
      flat = P.sub(S.mul(P.sub(G.xyz).dot(normal).div(S.dot(normal).max(0.03)).clamp(-50, 300))),
      wp = flat.add(S.mul(g.z.mul(2 * DEPTH).div(S.y.max(0.08))));
    const rope = varying(A), box = varying(K.xy), strong = varying(smoothstep(REACH, REACH * 0.7, length(G.xyz.sub(cameraPosition))).mul(smoothstep(0.04, 0.12, S.y))), kinds = texture(outlines());
    const m = t.shades.program(p => {
      // From this place of the snow towards the sun, until it stands under the rope: there it looks through the carrier's outline.
      const level = S.xz.normalize(), way = rope.xz.sub(p.xz).dot(level).div(length(S.xz).max(0.05)).toVar(), q = p.add(S.mul(way)).toVar(),
        at = vec2(q.xz.sub(rope.xz).dot(across.xz).div(box.x.mul(2.4)).add(0.5), rope.y.sub(q.y).div(rope.w).oneMinus()).toVar(),
        dot1 = rope.w.div(SIZE), soft = max(blurred(way).mul(2), length(p.sub(cameraPosition)).mul(length(t.pixR)), dot1.mul(1.3)).toVar(), // as wide as its edge is blurred, or as a dot of the picture
        step1 = vec2(soft.div(box.x.mul(2.4)), soft.div(rope.w)).mul(0.36).toVar(), level1 = log2(soft.mul(0.6).div(dot1)).max(0).toVar(), sum = float(0).toVar(), near = step(-1, way).toVar();
      for (const [x, y, w] of [[0, 0, 0.25], [1, 0, 0.125], [-1, 0, 0.125], [0, 1, 0.125], [0, -1, 0.125], [1, 1, 0.0625], [-1, 1, 0.0625], [1, -1, 0.0625], [-1, -1, 0.0625]]) {
        const c = at.add(step1.mul(vec2(x, y))).toVar(), inside = step(max(abs(c.x.sub(0.5)), abs(c.y.sub(0.5))), 0.5);
        sum.addAssign(kinds.sample(vec2(c.x.mul(0.96).add(0.02).add(box.y.add(0.5).floor()).div(3), c.y)).level(level1).r.mul(inside).mul(w));
      }
      const room = vec2(box.x.mul(2.4), rope.w), off = max(abs(at.sub(0.5)).sub(0.5), 0).mul(room);
      return vec4(sum.mul(strong).mul(step(0, way)), 0, step(max(off.x, off.y), 1).mul(near), 0);
    }, wp);
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, n);
    this.mesh.count = 0;
    t.shades.add(this.mesh);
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
