// Cabins one can look into and out of. The shell is the one all cabins of that kind hang on the rope with; only the rider's own has a room inside: benches, floor,
// rails, lamps and real panes. Axes as for the chair: the rope is the origin, y up, -z ahead.
// The great one after the cabin of the new Jandri (three ropes, 24 seats and 8 places to stand, 3.63 x 3.64 m, 2.49 m high), from the lift company's drawings.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, dot, float, highpModelViewMatrix, max, min, mix, mrt, mx_noise_float, normalGeometry, normalWorldGeometry, normalize,
  positionGeometry, positionLocal, positionWorld, reflect, sign, smoothstep, step, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl'; // prettier-ignore

const alu = [0.23, 0.245, 0.26],
  edge = [0.045, 0.06, 0.085], // dark blue-grey profile round the ends
  coal = [0.02, 0.024, 0.03],
  smoke = [0.03, 0.045, 0.055], // a pane seen from far away
  lining = [0.24, 0.245, 0.25],
  rubber = [0.085, 0.092, 0.105],
  cloth = [0.055, 0.058, 0.066],
  shell = [0.36, 0.33, 0.28],
  red = [0.48, 0.038, 0.018],
  steel = [0.42, 0.43, 0.44];

/** Where the resort's name stands on the great cabin's long sides: metres under the rope, half its length. */
export const NAME = { lo: -6.05, hi: -5.71, half: 0.8 };
/** How much of the white letters is at a point of the shell. mark: the picture, p: the point, side: its normal across. */
export const lettered = (mark, { lo, hi, half }, p, side) => {
  const u = p.z.mul(sign(side)).negate().div(half).mul(0.5).add(0.5),
    v = p.y.sub(lo).div(hi - lo);
  return mark
    .sample(vec2(u, v))
    .r.mul(step(0.75, abs(side)))
    .mul(step(abs(u.sub(0.5)), 0.5))
    .mul(step(abs(v.sub(0.5)), 0.5));
};
/** w, l: half the width and the length. r: how round the corners are. rings: [metres under the rope, how far drawn in, colour of the band above]; null is glass.
 *  floor: where one stands. spot: where he is, [to the right, ahead], and how: standing or sitting. */
export const KINDS = {
  big: {
    w: 1.82, l: 1.82, r: 0.4, floor: -6.14, ceiling: -3.84, tuck: 0.16, stand: true, spot: [-0.42, 0.3], view: [7.6, 3.8, 1.35],
    rings: [[-6.24, 0.12, coal], [-6.16, 0.02, coal], [-5.6, 0, null], [-4.0, 0.05, edge], [-3.86, 0.08, edge], [-3.76, 0.2, coal]],
  },
  cabin: {
    w: 1.02, l: 1.16, r: 0.52, floor: -3.58, ceiling: -1.78, tuck: 0.27, stand: false, spot: [-0.5, -0.72], view: [5.4, 2.9, 1.05],
    rings: [[-3.7, 0.24, coal], [-3.6, 0.09, red], [-3.02, 0, null], [-1.92, 0.1, coal], [-1.76, 0.2, alu], [-1.56, 0.42, alu]],
  },
}; // prettier-ignore

/** The outline from above, once round: points with the way out, and whether a post begins there. */
function outline({ w, l, r }) {
  const P = [],
    posts = [w - r, l - r],
    N = 6;
  for (let k = 0; k < 4; k++) {
    // one corner, then the straight side after it
    const a0 = (k * Math.PI) / 2,
      sx = k === 0 || k === 3 ? 1 : -1,
      sz = k < 2 ? 1 : -1,
      cx = sx * posts[0],
      cz = sz * posts[1],
      half = k % 2 ? posts[1] : posts[0],
      dir = [-Math.sin(a0 + Math.PI / 2), Math.cos(a0 + Math.PI / 2)],
      out = [Math.cos(a0 + Math.PI / 2), Math.sin(a0 + Math.PI / 2)];
    for (let i = 0; i < N; i++) {
      const a = a0 + (i / N) * (Math.PI / 2);
      P.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) });
    }
    const at = (s, post) =>
      P.push({ x: cx + out[0] * r + dir[0] * s, z: cz + out[1] * r + dir[1] * s, nx: out[0], nz: out[1], post });
    at(0, true);
    at(0.06, false);
    at(half - 0.03, true);
    at(half + 0.03, false);
    at(2 * half - 0.06, true);
  }
  return P;
}
class Build {
  p = [];
  n = [];
  f = [];
  k = [];
  /** a b c d round, seen from the side it shows. n: one way for all, or one for each corner. */
  quad(q, n, rgb, room = 0) {
    for (const i of [0, 1, 2, 0, 2, 3]) (this.p.push(...q[i]), this.n.push(...(n[0].length ? n[i] : n)), this.f.push(...rgb), this.k.push(room));
  }
  box(w, h, d, x, y, z, rgb, room = 1) {
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        const n = [0, 0, 0],
          half = [w / 2, h / 2, d / 2],
          u = (a + 1) % 3,
          v = (a + 2) % 3;
        n[a] = s;
        const c = (i, j) => {
          const q = [x, y, z];
          ((q[a] += s * half[a]), (q[u] += i * half[u]), (q[v] += j * half[v]));
          return q;
        };
        this.quad(s > 0 ? [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)] : [c(-1, -1), c(-1, 1), c(1, 1), c(1, -1)], n, rgb, room);
      }
  }
  rod(a, b, r, rgb, room = 1) {
    const A = new THREE.Vector3(...a),
      B = new THREE.Vector3(...b),
      d = B.clone().sub(A).normalize(),
      u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(),
      v = d.clone().cross(u),
      N = 10,
      at = (o, i) => {
        const c = Math.cos((i / N) * Math.PI * 2),
          s = Math.sin((i / N) * Math.PI * 2),
          n = [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s];
        return [[o.x + n[0] * r, o.y + n[1] * r, o.z + n[2] * r], n];
      };
    for (let i = 0; i < N; i++) {
      const q = [at(A, i), at(A, i + 1), at(B, i + 1), at(B, i)];
      this.quad(q.map(e => e[0]), q.map(e => e[1]), rgb, room); // prettier-ignore
      this.quad([b, q[3][0], q[2][0], b], [d.x, d.y, d.z], rgb, room);
      this.quad([a, q[1][0], q[0][0], a], [-d.x, -d.y, -d.z], rgb, room);
    }
  }
  /** A flat lid over the outline. */
  lid(P, y, inset, up, rgb, room) {
    const at = q => [q.x - q.nx * inset, y, q.z - q.nz * inset];
    for (let i = 0; i < P.length; i++) {
      const a = at(P[i]),
        b = at(P[(i + 1) % P.length]);
      this.quad(up ? [[0, y, 0], b, a, a] : [[0, y, 0], a, b, b], [0, up ? 1 : -1, 0], rgb, room);
    }
  }
  /** One band of the wall between two rings, seen from outside or from inside. pick(point) says whether that piece belongs to it. */
  band(P, [y0, in0], [y1, in1], rgb, inside, pick = () => true, thick = 0) {
    const L = Math.hypot(y1 - y0, in1 - in0) || 1,
      ny = (in1 - in0) / L,
      flat = (y1 - y0) / L,
      s = inside ? -1 : 1,
      at = (q, y, d) => [q.x - q.nx * (d + thick), y, q.z - q.nz * (d + thick)],
      way = q => [q.nx * flat * s, ny * s, q.nz * flat * s];
    for (let i = 0; i < P.length; i++) {
      if (!pick(P[i])) continue;
      const a = P[i],
        b = P[(i + 1) % P.length],
        q = [at(a, y0, in0), at(a, y1, in1), at(b, y1, in1), at(b, y0, in0)],
        n = [way(a), way(a), way(b), way(b)];
      this.quad(inside ? q.toReversed() : q, inside ? n.toReversed() : n, rgb, inside ? 1 : 0);
    }
  }
  /** One seat of the bench, looking along `way` (0: ahead). Padding in front, a hard shell behind. */
  seat(x, floor, z, way, wide = 0.47) {
    const side = [[0.44, 0.4], [0.445, 0.44], [0.4, 0.462], [0.2, 0.446], [0.04, 0.45], [-0.02, 0.5], [-0.07, 0.7], [-0.115, 0.95], [-0.118, 1.0], [-0.122, 1.04], [-0.12, 1.09], [-0.135, 1.2], [-0.165, 1.245], [-0.19, 1.25]],
      wideAt = [0.94, 1, 1, 1, 1, 1, 1, 0.98, 0.9, 0.72, 0.62, 0.58, 0.5, 0.42],
      c = Math.cos(way),
      s = Math.sin(way),
      N = 8,
      at = (i, j, back) => {
        const u = (j / N) * 2 - 1,
          [f0, y0] = side[i],
          cup = 0.045 * u ** 4,
          f = f0 + (i > 4 ? cup : 0) - (back && i > 4 ? 0.045 : 0),
          y = y0 + (i > 1 && i < 6 ? cup * 0.8 : 0) - (back && i <= 4 ? 0.05 : 0),
          a = u * 0.5 * wide * wideAt[i];
        return [x + a * c - f * s, floor + y, z - a * s - f * c];
      }; // prettier-ignore
    for (const back of [0, 1])
      for (let i = 0; i < side.length - 1; i++)
        for (let j = 0; j < N; j++) {
          const q = [at(i, j, back), at(i, j + 1, back), at(i + 1, j + 1, back), at(i + 1, j, back)],
            smooth = (I, J) => {
              const A = at(Math.max(I - 1, 0), J, back),
                B = at(Math.min(I + 1, side.length - 1), J, back),
                C = at(I, Math.max(J - 1, 0), back),
                D = at(I, Math.min(J + 1, N), back),
                n = new THREE.Vector3(D[0] - C[0], D[1] - C[1], D[2] - C[2]).cross(new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2])).normalize();
              return back ? [n.x, n.y, n.z] : [-n.x, -n.y, -n.z];
            },
            n = [smooth(i, j), smooth(i, j + 1), smooth(i + 1, j + 1), smooth(i + 1, j)];
          this.quad(back ? q : q.toReversed(), back ? n : n.toReversed(), back ? shell : cloth, 1);
        }
  }
  geometry(plain) {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['finish', this.f, 3], ...(plain ? [] : [['room', this.k, 1]])])
      g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); // prettier-ignore
    return g;
  }
}
/** What hangs on the rope over the cabin. */
function hanger(b, kind) {
  if (kind === 'big') {
    // two long beams with four wheels each on the thick ropes, held apart, and the grip on the thin one between them
    for (const x of [-0.45, 0.45]) {
      b.box(0.09, 0.2, 3.1, x + Math.sign(x) * 0.16, 0.17, 0, [0.1, 0.11, 0.125], 0);
      for (const z of [-1.35, -0.5, 0.5, 1.35]) b.rod([x - 0.055, 0.17, z], [x + 0.055, 0.17, z], 0.17, [0.05, 0.052, 0.056], 0);
      for (const z of [-1.35, 1.35]) b.box(0.2, 0.06, 0.06, x + Math.sign(x) * 0.08, 0.17, z, steel, 0);
    }
    for (const z of [-0.95, 0, 0.95]) b.box(1.25, 0.11, 0.16, 0, 0.12, z, [0.1, 0.11, 0.125], 0);
    b.box(0.42, 0.42, 0.95, 0, -0.12, 0, alu, 0);
    b.rod([0, -0.3, 0], [0, -3.4, 0.35], 0.13, alu, 0);
    b.box(1.3, 0.24, 2.1, 0, -3.56, 0.1, alu, 0);
  } else {
    b.box(0.26, 0.19, 0.91, 0, -0.04, 0, [0.089, 0.107, 0.12], 0);
    b.rod([0, 0, 0], [0, -1.5, 0.12], 0.07, alu, 0);
  }
}
/** The shell from outside. panes: 'dark' for all the others, null where real glass goes in. */
function hull(kind, panes) {
  const K = KINDS[kind],
    P = outline(K),
    b = new Build(),
    R = K.rings;
  for (let i = 0; i < R.length - 1; i++) {
    const rgb = R[i][2];
    if (rgb) b.band(P, R[i], R[i + 1], rgb);
    else {
      b.band(P, R[i], R[i + 1], coal, false, q => q.post);
      if (panes) b.band(P, R[i], R[i + 1], smoke, false, q => !q.post);
    }
  }
  b.lid(P, R[0][0], R[0][1], false, coal, 0);
  b.lid(P, R.at(-1)[0], R.at(-1)[1], true, kind === 'big' ? coal : alu, 0);
  hanger(b, kind);
  return { b, P, K };
}
/** One of the many, all in one piece. */
export const shellGeo = kind => hull(kind, true).b.geometry(true);

/** The one he is in. */
function room(kind) {
  const { b, P, K } = hull(kind, false),
    { w, l, floor: F, ceiling: C, rings: R } = K,
    inner = 0.055,
    pane = R.findIndex(r => !r[2]);
  b.lid(P, F, inner, true, rubber, 1);
  b.lid(P, C, K.tuck, false, [0.13, 0.135, 0.145], 1);
  b.band(P, [F, R[pane][1]], R[pane], lining, true, undefined, inner);
  b.band(P, R[pane], R[pane + 1], coal, true, q => q.post, 0.03);
  b.band(P, [R[pane + 1][0], R[pane + 1][1] + inner], [C, K.tuck], lining, true);
  // the ledge under the glass
  b.band(P, [R[pane][0], R[pane][1] + inner], [R[pane][0] + 0.002, R[pane][1]], alu, true);
  const lamp = (x, z, sx, sz) => b.quad([[x - sx, C - 0.012, z - sz], [x + sx, C - 0.012, z - sz], [x + sx, C - 0.012, z + sz], [x - sx, C - 0.012, z + sz]], [0, -1, 0], [1, 0.9, 0.76], 2); // prettier-ignore
  if (kind === 'big') {
    // seven along either long wall, five and five back to back in the middle; free floor behind the front window
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) b.seat(s * (w - 0.27), F, -0.62 + i * 0.49, (s * Math.PI) / 2);
      b.box(0.3, 0.3, 2.4, s * (w - 0.3), F + 0.2, 0.36, [0.05, 0.053, 0.06]);
      for (let i = 0; i < 3; i++) b.seat(s * 0.2, F, 0.45 + i * 0.49, (-s * Math.PI) / 2);
      b.rod([s * (w - 0.42), F + 1.98, -1.45], [s * (w - 0.42), F + 1.98, 1.45], 0.017, steel);
      for (const z of [-1.3, 0, 1.3]) b.rod([s * (w - 0.42), F + 1.98, z], [s * (w - 0.42), C, z], 0.012, steel);
      for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) lamp(s * 0.72 + (k - 1.5) * 0.055, -1.2 + i * 0.6, 0.017, 0.017);
    }
    b.box(0.36, 0.3, 1.44, 0, F + 0.2, 0.94, [0.05, 0.053, 0.06]);
    b.box(0.08, 0.7, 1.44, 0, F + 0.7, 0.94, lining);
    // the rail along the front window, and the one at the back
    for (const s of [-1, 1]) {
      const z = s * (l - 0.17);
      b.rod([-1.28, F + 1.04, z], [1.28, F + 1.04, z], 0.02, steel);
      for (const x of [-1.2, 0, 1.2]) b.rod([x, F + 1.04, z], [x, F + 0.98, z + s * 0.1], 0.011, steel);
    }
    for (const x of [-0.8, 0.8]) b.rod([x, F, -0.62], [x, C, -0.62], 0.019, steel);
  } else {
    // four ahead, four behind, knee to knee
    for (const s of [-1, 1]) {
      const n = 3;
      for (let i = 0; i < n; i++) b.seat((i - (n - 1) / 2) * 0.5, F - 0.03, s * (l - 0.3), s > 0 ? 0 : Math.PI, 0.48);
      b.box(1.3, 0.28, 0.24, 0, F + 0.16, s * (l - 0.32), [0.05, 0.053, 0.06]);
    }
    b.rod([w - 0.16, F + 1.52, -0.5], [w - 0.16, F + 1.52, 0.5], 0.014, steel);
    for (const x of [-0.3, 0.3]) for (let k = 0; k < 3; k++) lamp(x + (k - 1) * 0.05, 0, 0.015, 0.015);
  }
  const g = new Build();
  g.band(P, R[pane], R[pane + 1], coal, false, q => !q.post, 0.012);
  return { solid: b.geometry(), glass: g.geometry(true) };
}

export class OwnCabin {
  matrix = new THREE.Matrix4();
  was = uniform(new THREE.Matrix4());
  sun = uniform(new THREE.Vector3(0, 1, 0)); // the sun, in the cabin's own axes
  constructor(resort, basic, kind, mark) {
    const t = (this.t = resort.t),
      K = (this.K = KINDS[kind]),
      pane = K.rings.findIndex(e => !e[2]),
      // as numbers from outside, so that both kinds share one program
      [w, l, r, floor, ceiling, sill, head, named] = [K.w, K.l, K.r, K.floor, K.ceiling, K.rings[pane][0], K.rings[pane + 1][0], kind === 'big' ? 1 : 0].map(v => uniform(v)),
      geo = room(kind);
    this.kind = kind;
    const m = basic(t, vec3(0)),
      p = positionLocal,
      n = normalize(varying(normalWorldGeometry)),
      inside = step(0.5, attribute('room', 'float')),
      lamp = step(1.5, attribute('room', 'float'));
    // Which windows does the sun come in by? From every point of the room straight towards it, to the wall it leaves through.
    const lit = Fn(() => {
      const s = this.sun,
        a = max(abs(s), 1e-3),
        tx = w.sub(p.x.mul(sign(s.x))).div(a.x),
        tz = l.sub(p.z.mul(sign(s.z))).div(a.z),
        far = min(tx, tz).max(0),
        end = step(tz, tx),
        y = p.y.add(s.y.mul(far)),
        c = abs(mix(p.z.add(s.z.mul(far)), p.x.add(s.x.mul(far)), end)),
        half = mix(l, w, end).sub(r),
        b = far.mul(0.007).add(0.012),
        post = min(c, abs(c.sub(half)));
      return smoothstep(b.negate(), b, y.sub(sill))
        .mul(smoothstep(b.negate(), b, head.sub(y)))
        .mul(smoothstep(b.negate(), b, post.sub(0.03)));
    });
    const facing = max(dot(n, t.sunDir), 0),
      sunlit = varying(t.sunlit(positionWorld.xz)),
      high = p.y.sub(floor).div(ceiling.sub(floor)).clamp(0, 1),
      // light that comes in through the glass all round: most at the height of the panes, little under the benches
      round = mix(float(0.34), float(1), smoothstep(0.0, 0.42, high)),
      outer = t.skyLight(n).add(t.sunColor.mul(sunlit.mul(0.1).add(0.05)).mul(n.y.mul(-0.5).add(0.6))),
      // walls and seats look at the bright slopes, the ceiling at the snow below, the floor at the ceiling
      room_ = t.skyLight(n).mul(0.45).add(t.sunColor.mul(sunlit.mul(0.72).add(smoothstep(0.02, 0.22, t.sunDir.y).mul(0.28))).mul(abs(n.y).oneMinus().mul(0.16).add(0.1).add(n.y.negate().max(0).mul(0.07)))).mul(round).add(vec3(1, 0.8, 0.58).mul(0.012)),
      wear = mx_noise_float(p.mul(vec3(11, 11, 11))).mul(0.1).add(1),
      light = t.sunColor.mul(sunlit).mul(facing).mul(mix(t.cast(positionWorld), lit(), inside)).add(mix(outer, room_, inside));
    const coat = mix(attribute('finish', 'vec3'), vec3(0.55), mark ? lettered(mark, NAME, varying(positionGeometry), varying(normalGeometry).x).mul(inside.oneMinus()).mul(named) : 0);
    m.colorNode = t.haze(coat.mul(wear).mul(light).add(attribute('finish', 'vec3').mul(lamp).mul(1.6)), positionWorld);
    m.vertexNode = cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(positionLocal, 1));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(this.was.mul(vec4(positionLocal, 1)).xyz)) });
    this.solid = new THREE.Mesh(geo.solid, m);
    // The panes: clear, a breath darker than air, with the sky on them where one looks along them, and a little frost in the corners.
    const g = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      look = normalize(positionWorld.sub(cameraPosition)),
      out = normalize(varying(normalWorldGeometry)),
      cosine = dot(out, look).negate(), // above 0: from outside
      mirror = float(0.04).add(float(0.96).mul(float(1).sub(abs(cosine)).clamp(0, 1).pow(5))).mul(1.7).min(1),
      ray = reflect(look, out),
      world = mix(t.sunColor.mul(sunlit.mul(0.16).add(0.04)).add(t.skyLight(vec3(0, 1, 0)).mul(0.7)), t.skyAt(normalize(vec3(ray.x, ray.y.max(0.03), ray.z))), smoothstep(-0.06, 0.08, ray.y)),
      own = room_.mul(0.1),
      seen = mix(own, world, step(0, cosine)),
      low = min(positionLocal.y.sub(sill), head.sub(positionLocal.y)),
      frost = smoothstep(0.17, 0, low.add(mx_noise_float(positionLocal.mul(17)).mul(0.055))).mul(mx_noise_float(positionLocal.mul(90)).mul(0.3).add(0.7)).mul(0.2),
      clear = float(1).sub(mirror).mul(0.9).mul(frost.oneMinus()),
      cover = clear.oneMinus();
    g.colorNode = seen.mul(mirror).add(t.skyLight(vec3(0, 1, 0)).add(t.sunColor.mul(sunlit).mul(0.12)).mul(frost).mul(0.8)).div(cover.max(0.01));
    g.opacityNode = cover;
    g.vertexNode = cameraProjectionMatrix.mul(highpModelViewMatrix).mul(vec4(positionLocal, 1));
    g.mrtNode = mrt({ velocity: vec4(0) });
    this.glass = new THREE.Mesh(geo.glass, g);
    this.glass.renderOrder = 2.6;
    for (const o of [this.solid, this.glass]) {
      o.frustumCulled = false;
      o.matrixAutoUpdate = false;
      o.visible = false;
      o.userData.noCast = true; // swing.js lays its shadow with all the others
      resort.group.add(o);
    }
  }
  get shown() {
    return this.solid.visible;
  }
  hide() {
    this.solid.visible = this.glass.visible = false;
    this.fresh = true;
  }
  /** place: the point on the rope, yaw: as the other carriers turn. Once a step. */
  set(place, yaw) {
    if (!this.fresh) this.was.value.copy(this.matrix);
    this.matrix.makeRotationY(yaw).setPosition(place);
    if (this.fresh) this.was.value.copy(this.matrix);
    this.fresh = false;
    this.sun.value.copy(this.t.sunDir.value).applyAxisAngle(UP, -yaw);
    for (const o of [this.solid, this.glass]) {
      o.matrix.copy(this.matrix);
      o.matrixWorldNeedsUpdate = true;
      o.visible = true;
    }
  }
  rest() {
    if (this.shown) this.was.value.copy(this.matrix);
  }
}
const UP = new THREE.Vector3(0, 1, 0);
