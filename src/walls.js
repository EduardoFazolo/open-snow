// Steep rock from the laser points (tools/bake_walls.py). Every wall near you is a set of small meshes that face it squarely, each with its own picture of
// how far the rock stands out. The ground below sinks away where they take over, so nothing is ever drawn from a height map stretched over a cliff.
import * as THREE from 'three/webgpu';
import { Fn, If, attribute, mix, smoothstep, positionGeometry, storage, texture, uniform, varying, varyingProperty, vec3, vec4, wgslFn } from 'three/tsl';

const SLOTS = 2048, // pictures held on the graphics chip at once
  SPAN = 512, // metres of the map that says where walls take over; it wraps round
  LIMIT = [45, 100, 260]; // how far each fineness reaches: corners every 25 cm, 50 cm, 1 m
const helpers = /* wgsl */ `
fn wallAt(pics: ptr<storage, array<u32>, read>, slot: i32, q: vec2<i32>) -> vec2<f32> { let c = clamp(q, vec2<i32>(0), vec2<i32>(95)); let i = c.y * 96 + c.x; let v = pics[slot * 4608 + (i >> 1)]; let a = select(v & 0xffffu, v >> 16u, (i & 1) == 1); return vec2<f32>(f32(a & 8191u), f32(a >> 13u) / 7.0); } // how far out, how snowy
`;
// The corner of a mesh in the world, and 0 in the fourth number where the picture is empty. Before a finer mesh gives way to a coarser one its corners slide together.
const cornerFn = wgslFn(`fn wallCorner(g: vec2<f32>, slot: f32, cell: f32, limit: f32, eye: vec3<f32>, C: vec3<f32>, A: vec3<f32>, pics: ptr<storage, array<u32>, read>) -> vec4<f32> {
  let U = normalize(vec3<f32>(A.z, 0.0, -A.x)); let V = cross(A, U); let s = i32(slot + 0.5); let o0 = (g + 0.5 - 48.0) * 0.25; let d = distance(eye, C + U * o0.x + V * o0.y); let m = smoothstep(limit * 0.72, limit * 0.94, d);
  let g2 = g - (g - floor(g / (2.0 * cell)) * 2.0 * cell) * m; let i = floor(g2); let f = g2 - i; let q = vec2<i32>(i);
  let a = wallAt(pics, s, q).x; let b = wallAt(pics, s, q + vec2<i32>(1, 0)).x; let c = wallAt(pics, s, q + vec2<i32>(0, 1)).x; let e = wallAt(pics, s, q + vec2<i32>(1, 1)).x;
  let v = mix(mix(a, b, f.x), mix(c, e, f.x), f.y); let o = (g2 + 0.5 - 48.0) * 0.25; return vec4<f32>(C + U * o.x + V * o.y + A * (v - 4096.0) * 0.003, select(1.0, 0.0, min(min(a, b), min(c, e)) < 0.5));
}
${helpers}`);
// Which way the rock faces at a pixel, and how snowy it is.
const normalFn = wgslFn(`fn wallNormal(g: vec2<f32>, slot: f32, A: vec3<f32>, pics: ptr<storage, array<u32>, read>) -> vec4<f32> {
  let U = normalize(vec3<f32>(A.z, 0.0, -A.x)); let V = cross(A, U); let s = i32(slot + 0.5); let c = floor(g + 0.5); let f = g - c; let q = vec2<i32>(c);
  let wx = vec3<f32>(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x)); let wy = vec3<f32>(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  let ex = vec3<f32>(f.x - 0.5, -2.0 * f.x, f.x + 0.5); let ey = vec3<f32>(f.y - 0.5, -2.0 * f.y, f.y + 0.5); var o = vec3<f32>(0.0);
  for (var r = 0; r < 3; r++) { let a = wallAt2(pics, s, q + vec2<i32>(-1, r - 1)); let b = wallAt2(pics, s, q + vec2<i32>(0, r - 1)); let c1 = wallAt2(pics, s, q + vec2<i32>(1, r - 1)); let h = vec3<f32>(a.x, b.x, c1.x); o += vec3<f32>(dot(h, ex) * wy[r], dot(h, wx) * ey[r], dot(vec3<f32>(a.y, b.y, c1.y), wx) * wy[r]); }
  let k = o.xy * 0.012; let n = normalize(A - U * k.x - V * k.y); return vec4<f32>(n, o.z);
}
${helpers.replace('wallAt', 'wallAt2')}`);
/** A direction folded into two numbers, and back. */
const fold = wgslFn(`fn wallFold(n: vec3<f32>) -> vec2<f32> { let e = n.xz / (abs(n.x) + abs(n.y) + abs(n.z)); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); return select(w, e, n.y >= 0.0); }`);
export const unfold = wgslFn(`fn wallUnfold(e: vec2<f32>) -> vec3<f32> { let y = 1.0 - abs(e.x) - abs(e.y); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); let q = select(w, e, y >= 0.0); return normalize(vec3<f32>(q.x, y, q.y)); }`);

export class Walls {
  group = new THREE.Group();
  eye = uniform(new THREE.Vector3());
  slope = null; // the ground's own slope at a spot, set by the terrain
  on = uniform(1); // 0: as if there were none, to compare
  #have = new Map(); // squares on the chip: square -> slots
  #come = new Map(); // squares on their way from the file: square -> bytes, or null while waiting
  #near = []; // squares worth a look, renewed every few metres
  #from = new THREE.Vector2(1e9, 1e9);
  #free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  #mask = new Uint8Array(SPAN * SPAN);
  #boxes = new Float32Array(SLOTS * 3);
  /** read(from, to): a stretch of walls.bin, as a promise. Only what lies round the rider is ever in memory. */
  constructor(index, read, focus) {
    Object.assign(this, { index, read, focus });
    this.map = new THREE.DataTexture(this.#mask, SPAN, SPAN, THREE.RedFormat, THREE.UnsignedByteType);
    Object.assign(this.map, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
    const { n } = index;
    this.pics = new THREE.StorageBufferAttribute(new Uint32Array((SLOTS * n * n) / 2), 1);
    this.head = new THREE.StorageBufferAttribute(new Float32Array(SLOTS * 8), 4);
    const pics = storage(this.pics, 'uint', this.pics.count).toReadOnly(),
      head = storage(this.head, 'vec4', SLOTS * 2).toReadOnly(),
      half = index.cube / 2 + 0.3;
    this.meshes = LIMIT.map((limit, l) => {
      const g = sheet(n, 2 ** l),
        slot = attribute('slot', 'float'),
        list = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('slot', list);
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
        at = varyingProperty('vec4', 'vWallAt'),
        C = head.element(slot.toInt().mul(2)).xyz,
        A = head.element(slot.toInt().mul(2).add(1)).xyz,
        vC = varying(C, 'vWallC'),
        vA = varying(A, 'vWallA'),
        vS = varying(slot, 'vWallS'),
        vG = varyingProperty('vec2', 'vWallG');
      m.positionNode = Fn(() => {
        const p = cornerFn({ g: positionGeometry.xy, slot, cell: 2 ** l, limit, eye: this.eye, C, A, pics }).toVar();
        at.assign(p);
        const U = vec3(A.z, 0, A.x.negate()).normalize(), o = p.xyz.sub(C);
        vG.assign(vec4(o.dot(U), o.dot(A.cross(U)), 0, 0).xy.mul(4).add(47.5));
        const r = p.xz.sub(focus);
        return vec3(p.x, p.y.sub(r.dot(r).div(14800000)), p.z);
      })();
      m.fragmentNode = Fn(() => {
        const o = at.xyz.sub(vC).abs();
        o.x.max(o.y).max(o.z).greaterThan(half).or(at.w.lessThan(0.999)).discard();
        const own = this.over(at.xz).toVar();
        const n = normalFn({ g: vG, slot: vS, A: vA, pics }).toVar();
        // Along the rim it lies on the ground and must take the ground's own light, or the join shows as a line in the snow.
        If(own.lessThan(0.7), () => {
          const s = this.slope(at.xz);
          n.xyz.assign(mix(vec3(s.x.negate(), 1, s.y.negate()).normalize(), n.xyz, smoothstep(0, 0.7, own)).normalize());
        });
        return vec4(fold({ n: n.xyz }), n.w.add(1), 1);
      })();
      const mesh = Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, renderOrder: -1 + l * 0.1, visible: false });
      this.group.add(mesh);
      return { mesh, list, limit };
    });
  }
  /** How far the ground gives way to a wall here, 0 to 1. */
  over = p => texture(this.map, p.div(SPAN)).level(0).r.mul(this.on);
  #load(sq, bytes) {
    const [X, Z, count] = sq,
      { square: S, n } = this.index,
      size = 32 + n * n * 2;
    if (this.#free.length < count) return false;
    const slots = [];
    for (let k = 0; k < count; k++) {
      const s = this.#free.pop(),
        o = S * S + k * size;
      slots.push(s);
      const h = new Float32Array(bytes.slice(o, o + 32));
      this.head.array.set([h[0], h[1], h[2], 0, h[3], h[4], h[5], 0], s * 8);
      this.#boxes.set(h.subarray(0, 3), s * 3);
      this.pics.array.set(new Uint32Array(bytes.slice(o + 32, o + size)), (s * n * n) / 2);
      this.pics.addUpdateRange((s * n * n) / 2, (n * n) / 2);
      this.head.addUpdateRange(s * 8, 8);
    }
    this.pics.needsUpdate = this.head.needsUpdate = true;
    this.#paint(X, Z, new Uint8Array(bytes, 0, S * S));
    this.#have.set(sq, slots);
    return true;
  }
  #paint(X, Z, a) {
    const S = this.index.square;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) this.#mask[((Z + j) & (SPAN - 1)) * SPAN + ((X + i) & (SPAN - 1))] = a ? a[j * S + i] : 0;
    this.map.needsUpdate = true;
  }
  /** Bring in what comes near, drop what is far, and list what the lens can see. planes: from the far ground's own test. */
  update(eye, planes) {
    this.eye.value.copy(eye);
    const f = this.focus.value,
      S = this.index.square,
      off = sq => Math.max(sq[0] - f.x, f.x - sq[0] - S, sq[1] - f.y, f.y - sq[1] - S);
    for (const [sq, slots] of this.#have)
      if (off(sq) > 190) {
        this.#paint(sq[0], sq[1]);
        this.#free.push(...slots);
        this.#have.delete(sq);
      }
    if (Math.hypot(f.x - this.#from.x, f.y - this.#from.y) > 8) {
      this.#from.set(f.x, f.y);
      this.#near = this.index.squares.filter(sq => off(sq) < 300).sort((a, b) => off(a) - off(b));
      for (const sq of this.#come.keys()) if (off(sq) > 320) this.#come.delete(sq);
    }
    const size = 32 + this.index.n ** 2 * 2;
    let sent = 0; // to the chip in this frame: half a megabyte a square, so not all at once
    for (const sq of this.#near) {
      if (this.#have.has(sq)) continue;
      if (!this.#come.has(sq)) {
        if (off(sq) > 280) continue;
        this.#come.set(sq, null);
        this.read(sq[3], sq[3] + S * S + sq[2] * size)
          .then(b => this.#come.has(sq) && this.#come.set(sq, b))
          .catch(() => this.#come.delete(sq)); // asked for again on the next frame
      } else if (off(sq) < 180 && this.#come.get(sq) && sent < 2 && this.#load(sq, this.#come.get(sq))) {
        this.#come.delete(sq);
        sent++;
      }
    }
    /** Walls that should stand here and do not yet. */
    this.waiting = this.#near.reduce((n, sq) => n + (off(sq) < 180 && !this.#have.has(sq)), 0);
    const r = this.index.cube * 0.87,
      fill = LIMIT.map(() => 0),
      B = this.#boxes;
    if (this.on.value)
      for (const slots of this.#have.values())
        for (const s of slots) {
          const x = B[s * 3],
            y = B[s * 3 + 1],
            z = B[s * 3 + 2];
          let seen = true;
          for (let k = 0; k < 5 && seen; k++) seen = planes[k * 4] * x + planes[k * 4 + 1] * y + planes[k * 4 + 2] * z + planes[k * 4 + 3] > -r;
          if (!seen) continue;
          const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r,
            l = d < LIMIT[0] * 0.94 ? 0 : d < LIMIT[1] * 0.94 ? 1 : 2;
          this.meshes[l].list.array[fill[l]++] = s;
        }
    this.meshes.forEach(({ mesh, list }, l) => {
      mesh.geometry.instanceCount = fill[l];
      mesh.visible = fill[l] > 0;
      list.clearUpdateRanges();
      list.addUpdateRange(0, fill[l]);
      list.needsUpdate = true;
    });
    this.count = fill;
  }
}
function sheet(n, step) {
  const at = [];
  for (let i = 0; i < n - 1; i += step) at.push(i);
  at.push(n - 1);
  const m = at.length,
    v = new Float32Array(m * m * 3),
    idx = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) v.set([at[i], at[j], 0], (j * m + i) * 3);
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < m - 1; i++) {
      const a = j * m + i,
        b = a + 1,
        c = a + m,
        d = c + 1;
      idx.push(...((i + j) % 2 ? [a, b, c, b, d, c] : [a, d, c, a, b, d]));
    }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex(idx);
  return g;
}
