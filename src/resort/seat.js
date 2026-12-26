// The chair the rider sits in, seen from inside: side tubes, arms up to the hanger, back rest, safety bar with clamps and foot rests.
// Measured in film r9 at 125 to 342 s against a chair 4.1 m wide. Chair axes: the rope is the origin, y up, -z ahead.
//   bar(): where the hands belong. { left, right } points in the world, { axis } along the tube, { up } 0 lying down .. 1 folded away
import * as THREE from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, cross, float, highpModelViewMatrix, instancedDynamicBufferAttribute, instancedBufferAttribute, max, mix, mrt,
  mx_noise_float, modelWorldMatrix, normalize, positionGeometry, positionLocal, positionWorld, step, uniform, varying, vec3, vec4, abs, normalWorldGeometry,
} from 'three/tsl'; // prettier-ignore

export const EYE = 2.7, // metres from the rope down to the eyes of somebody sitting
  AHEAD = 0.12; // and how far the eyes are in front of the rope's plumb line
/** Middle of the bar and of the foot rests, metres over and ahead of the eyes, while the bar goes up. First number: seconds since it left the lap. */
const LIFT = [
  [0, -0.62, 0.45, -1.35, 0.75],
  [0.2, -0.38, 0.5, -1.2, 1],
  [0.6, -0.3, 0.5, -0.95, 1.3],
  [0.8, -0.21, 0.47, -0.7, 1.4],
  [1, -0.065, 0.34, -0.42, 1.33],
  [1.2, 0.09, 0.22, -0.135, 1.24],
  [1.4, 0.42, 0.02, 0.175, 0.98],
  [1.6, 0.75, -0.1, 0.42, 0.82],
  [1.8, 0.9, -0.16, 0.7, 0.62],
  [2.1, 0.95, -0.2, 0.95, 0.45],
];
export const RAISE = 2.1; // seconds the whole movement takes
const zinc = [0.17, 0.185, 0.19],
  dark = [0.09, 0.097, 0.1],
  clamp = [0.2, 0.205, 0.2],
  black = [0.012, 0.013, 0.014],
  navy = [0.034, 0.05, 0.072], // the padding, from the film at 347 s against the shaded snow beside it
  screw = [0.42, 0.43, 0.42];
const at = (x, up, ahead) => [x, up - EYE, -ahead - AHEAD];

export class OwnChair {
  matrix = new THREE.Matrix4();
  was = uniform(new THREE.Matrix4());
  raised = 0;
  grips = { left: new THREE.Vector3(), right: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), up: 0 };
  constructor(resort, basic, width) {
    const t = resort.t,
      w = (this.w = width / 2);
    this.fixed = this.#frame(w);
    const n = (this.room = this.fixed.length + 60);
    const data = k => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    [this.a, this.b, this.c, this.old] = [
      data(4),
      data(4),
      data(3),
      new THREE.InstancedInterleavedBuffer(new Float32Array(n * 8), 8).setUsage(THREE.DynamicDrawUsage),
    ];
    const A = instancedDynamicBufferAttribute(this.a),
      B = instancedDynamicBufferAttribute(this.b),
      oldA = instancedDynamicBufferAttribute(this.old, 'vec4', 8, 0).xyz,
      oldB = instancedDynamicBufferAttribute(this.old, 'vec4', 8, 4).xyz,
      g = positionGeometry;
    // one round tube from A to B, thickness in the fourth number
    const tube = (a, b) => {
      const d = normalize(b.sub(a)),
        side = normalize(cross(d, mix(vec3(0, 0, 1), vec3(0, 1, 0), step(0.9, abs(d.z))))),
        out = side.mul(g.x).add(cross(d, side).mul(g.z));
      return { p: mix(a, b, g.y).add(out.mul(mix(A.w, B.w, g.y))), out };
    };
    const now = tube(A.xyz, B.xyz),
      p = now.p,
      m = basic(t, vec3(0), p);
    const wp = modelWorldMatrix.mul(vec4(p, 1)).xyz,
      n3 = normalize(varying(modelWorldMatrix.mul(vec4(now.out, 0)).xyz)),
      lp = varying(p),
      rgb = varying(instancedBufferAttribute(this.c));
    // Hot-dip zinc: pale flakes, darker where gloves have rubbed it.
    const flakes = mx_noise_float(lp.mul(vec3(26, 34, 34)))
      .mul(0.16)
      .add(mx_noise_float(lp.mul(vec3(7, 60, 60))).mul(0.1))
      .add(1);
    m.colorNode = t.shade(rgb.mul(flakes), n3, positionWorld, vec3(0));
    const bend = v => v;
    m.vertexNode = cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(bend(p), 1));
    m.mrtNode = mrt({ velocity: t.velocity(varying(wp), varying(this.was.mul(vec4(tube(oldA, oldB).p, 1)).xyz)) });
    const geo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false).translate(0, 0.5, 0);
    this.tubes = new THREE.InstancedMesh(geo, m, n);
    // the pads: back rest and seat, blue-grey shell behind, dark blue cloth in front
    const pads = this.#pads(w),
      pm = basic(t, vec3(0));
    pm.colorNode = t.shade(
      attribute('finish', 'vec3').mul(
        mx_noise_float(positionLocal.mul(vec3(9, 14, 9)))
          .mul(0.12)
          .add(1),
      ),
      normalize(varying(normalWorldGeometry)),
      positionWorld,
      vec3(0),
    );
    pm.vertexNode = cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(positionLocal, 1));
    pm.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(this.was.mul(vec4(positionLocal, 1)).xyz)) });
    this.pads = new THREE.Mesh(pads, pm);
    for (const o of [this.tubes, this.pads]) {
      o.frustumCulled = false;
      o.matrixAutoUpdate = false;
      o.visible = false;
      o.userData.noCast = true; // its shadow is drawn with those of all other chairs
      resort.group.add(o);
    }
    this.#fill();
    this.#keep();
  }
  #frame(w) {
    const T = [];
    const add = (a, b, r, c = zinc, r2 = r) => T.push([a, b, r, r2, c]);
    for (const s of [-1, 1]) {
      const x = s * w;
      // side tube from the end of the seat up to the collar, then the thick arm in to the hanger with a thin rod on either side
      add(at(x, -0.98, -0.2), at(x, -0.45, -0.21), 0.024, dark);
      add(at(x, -0.45, -0.21), at(x, 0.8, 0.17), 0.024, dark);
      add(at(x, 0.72, 0.145), at(x, 0.84, 0.18), 0.05);
      add(at(x, 0.8, 0.17), at(s * 1.05, 1.62, 0.27), 0.046);
      for (const o of [-0.075, 0.075]) add(at(x - s * 0.03, 0.9, 0.18 + o), at(s * 1.08, 1.6, 0.27 + o), 0.017, dark);
      // strap round the collar with its rubber stop
      for (let i = 0; i < 7; i++) {
        const q = k => at(x + s * 0.005, 0.86 - 0.17 * Math.sin((k / 7) * Math.PI), 0.18 + 0.085 * Math.cos((k / 7) * Math.PI));
        add(q(i), q(i + 1), 0.011, dark);
      }
      add(at(x, 0.68, 0.17), at(x, 0.63, 0.18), 0.024, black);
      for (const o of [-0.06, 0.06]) add(at(x - 0.06, 0.88, 0.18 + o), at(x + 0.06, 0.88, 0.18 + o), 0.012, screw);
      // truss to the bent arm on the rope
      add(at(s * 1.08, 1.62, 0.25), at(0, 1.95, 0.2), 0.05, dark);
      add(at(s * 1.08, 1.6, 0.25), at(0, 1.62, 0.2), 0.03, dark);
      add(at(s * 0.55, 1.61, 0.22), at(s * 0.3, 1.86, 0.21), 0.022, dark);
      // arm rest: a black loop beside the last seat
      const loop = [
        at(s * (w - 0.1), -0.98, -0.15),
        at(s * (w - 0.08), -0.62, -0.1),
        at(s * (w - 0.09), -0.58, 0.16),
        at(s * (w - 0.12), -0.66, 0.24),
        at(s * (w - 0.14), -0.95, 0.12),
      ];
      for (let i = 1; i < loop.length; i++) add(loop[i - 1], loop[i], 0.017, black);
    }
    add(at(0, 1.9, 0.2), at(0, 2.35, -0.22), 0.055, zinc);
    add(at(0, 2.35, -0.22), at(0, 2.7, -0.12), 0.055, zinc);
    return T;
  }
  #pads(w) {
    const parts = [];
    const add = (sx, sy, sz, x, up, ahead, tilt, rgb) => {
      const g = new THREE.BoxGeometry(sx, sy, sz, 2, 2, 1).rotateX(tilt).translate(...at(x, up, ahead)),
        f = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < f.length; i += 3) f.set(rgb, i);
      g.setAttribute('finish', new THREE.BufferAttribute(f, 3));
      parts.push(g);
    };
    const n = Math.round((2 * w - 0.1) / 0.5);
    for (let i = 0; i < n; i++) {
      const x = -w + 0.3 + i * 0.5;
      add(0.485, 0.54, 0.06, x, -0.68, -0.4, 0.16, navy);
      add(0.485, 0.09, 0.6, x, -0.95, -0.05, 0.06, navy);
    }
    add(2 * w - 0.05, 0.56, 0.035, 0, -0.67, -0.45, 0.16, [0.075, 0.095, 0.108]);
    add(2 * w - 0.02, 0.03, 0.05, 0, -0.39, -0.49, 0.16, [0.26, 0.265, 0.26]);
    add(2 * w - 0.05, 0.05, 0.63, 0, -1.01, -0.05, 0.06, [0.2, 0.205, 0.2]);
    const at3 = k => new THREE.BufferAttribute(new Float32Array(parts.flatMap(g => [...g.attributes[k].array])), 3),
      out = new THREE.BufferGeometry(),
      idx = [];
    let base = 0;
    for (const g of parts) {
      for (const i of g.index.array) idx.push(i + base);
      base += g.attributes.position.count;
    }
    for (const k of ['position', 'normal', 'finish']) out.setAttribute(k, at3(k));
    out.setIndex(idx);
    return out;
  }
  /** Bar, its arms and the foot rests for the present height. */
  #moving() {
    const T = [],
      w = this.w,
      add = (a, b, r, c = zinc, r2 = r) => T.push([a, b, r, r2, c]),
      s = this.raised * RAISE;
    let i = 1;
    while (i < LIFT.length - 1 && LIFT[i][0] < s) i++;
    const [p, q] = [LIFT[i - 1], LIFT[i]],
      f = Math.min(Math.max((s - p[0]) / (q[0] - p[0]), 0), 1),
      [, by, bf, fy, ff] = p.map((v, k) => v + (q[k] - v) * f);
    // the tube bows forward in the middle
    const N = 10,
      bar = x => at(x, by + 0.05 * (x / w) ** 2, bf - 0.34 * Math.abs(x / w) ** 2.4);
    for (let k = 0; k < N; k++)
      add(bar(-w + 0.06 + ((2 * w - 0.12) * k) / N), bar(-w + 0.06 + ((2 * w - 0.12) * (k + 1)) / N), 0.024);
    for (const k of [-1, 1]) {
      const e = bar(k * (w - 0.06)),
        hinge = at(k * (w - 0.02), -0.52, -0.12);
      add(e, hinge, 0.02, dark);
      add([hinge[0] - 0.05, hinge[1], hinge[2]], [hinge[0] + 0.05, hinge[1], hinge[2]], 0.035, dark);
    }
    // one pair of foot rests for every two seats, on a bent tube held by a clamp; the clamps stand 0.8 m apart round the middle
    for (const [x, turn] of [
      [-1.54, 1],
      [-0.33, 1],
      [0.47, -1],
      [1.54, -1],
    ]) {
      if (Math.abs(x) > w - 0.3) continue;
      const c = bar(x),
        foot = at(x - turn * 0.32, fy, ff),
        knee = [c[0] - turn * 0.42, c[1] + (foot[1] - c[1]) * 0.72, c[2] + (foot[2] - c[2]) * 0.62];
      add([c[0] - 0.028, c[1], c[2]], [c[0] + 0.028, c[1], c[2]], 0.031, clamp);
      add([c[0] - 0.02, c[1], c[2]], [c[0] + 0.02, c[1], c[2]], 0.0345, clamp);
      for (const o of [-1, 1]) add([c[0], c[1] + o * 0.033, c[2] + 0.004], [c[0], c[1] + o * 0.033, c[2] + 0.02], 0.007, screw);
      add(c, knee, 0.016);
      add(knee, foot, 0.016);
      for (const o of [-1, 1])
        add([foot[0] + o * 0.03, foot[1], foot[2]], [foot[0] + o * 0.36, foot[1] - 0.012, foot[2] + 0.02], 0.026, black);
    }
    const hand = x => new THREE.Vector3(...bar(x));
    this.grips.left.copy(hand(-0.17)).applyMatrix4(this.matrix);
    this.grips.right.copy(hand(0.3)).applyMatrix4(this.matrix);
    this.grips.axis.set(1, 0, 0).transformDirection(this.matrix);
    this.grips.up = this.raised;
    return T;
  }
  #fill() {
    const list = [...this.fixed, ...this.#moving()].slice(0, this.room);
    list.forEach(([a, b, r, r2, c], i) => {
      this.a.setXYZW(i, ...a, r);
      this.b.setXYZW(i, ...b, r2);
      this.c.setXYZ(i, ...c);
    });
    this.tubes.count = list.length;
    this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
  /** What is drawn now is "one picture ago" for the next one. */
  #keep() {
    const o = this.old.array;
    for (let i = 0; i < this.room; i++) {
      o.set(this.a.array.subarray(i * 4, i * 4 + 4), i * 8);
      o.set(this.b.array.subarray(i * 4, i * 4 + 4), i * 8 + 4);
    }
    this.old.needsUpdate = true;
    this.was.value.copy(this.matrix);
  }
  get shown() {
    return this.tubes.visible;
  }
  hide() {
    this.tubes.visible = this.pads.visible = false;
    this.fresh = true;
  }
  /** place: the point on the rope, yaw: as the other carriers turn, raised: 0..1, land: 0..1, how far he holds his legs out to get off, rise: 0..1, how far he has drawn them in again to stand. Called once per step. */
  set(place, yaw, raised, land = 0, rise = 0) {
    this.grips.land = land;
    this.grips.rise = rise;
    if (!this.fresh) this.#keep();
    this.matrix.makeRotationY(yaw).setPosition(place);
    this.raised = raised;
    this.#fill();
    if (this.fresh) this.#keep();
    this.fresh = false;
    for (const o of [this.tubes, this.pads]) {
      o.matrix.copy(this.matrix);
      o.matrixWorldNeedsUpdate = true;
      o.visible = true;
    }
  }
  /** A picture without a step in between: nothing moved. */
  rest() {
    if (this.tubes.visible) this.#keep();
  }
}
