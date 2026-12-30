// Steep rock from the laser points (tools/bake_walls.py). Every wall near you is a set of small meshes that face it squarely, each with its own picture of
// how far the rock stands out. The ground below sinks away where they take over, so nothing is ever drawn from a height map stretched over a cliff.
import * as THREE from 'three/webgpu';
import { weights, slopes } from './ground.js';
import { free, pause } from './load.js';
import { Fn, If, attribute, cameraPosition, fwidth, mix, smoothstep, positionGeometry, storage, texture, varying, varyingProperty, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { uniform } from './shared.js';

const SLOTS = 2048, // pictures held on the graphics chip at once
  SPAN = 512, // metres of the map that says where walls take over; it wraps round
  LIMIT = [45, 100, 260], // how far each fineness reaches: corners every 25 cm, 50 cm, 1 m
  TILE = 8, // a mesh is drawn in tiles of so many squares each way
  ROOM = 32768, // tiles of one fineness in one picture
  ROW = 7; // numbers that describe a tile
const helpers = /* wgsl */ `
fn wallAt(pics: ptr<storage, array<u32>, read>, slot: i32, q: vec2<i32>) -> vec2<f32> { let c = clamp(q, vec2<i32>(0), vec2<i32>(95)); let i = c.y * 96 + c.x; let v = pics[slot * 4608 + (i >> 1)]; let a = select(v & 0xffffu, v >> 16u, (i & 1) == 1); let s = a >> 13u; return vec2<f32>(f32(a & 8191u), select(f32(s) / 6.0, 9.0, s == 7u)); } // how far out, how snowy; 9 = the folded edge of a lip
`;
// A folded edge goes on a little further than whatever it was folded back to: ending just there, the two showed through each other in stripes.
// The corner of a mesh in the world; the fourth number is 0 where the picture is empty and 2 on the folded edge of a lip. Before a finer mesh gives way to a coarser one its corners slide together.
const cornerFn = wgslFn(`fn wallCorner(g: vec2<f32>, slot: f32, cell: f32, limit: f32, eye: vec3<f32>, C: vec3<f32>, A: vec3<f32>, pics: ptr<storage, array<u32>, read>) -> vec4<f32> {
  let U = normalize(vec3<f32>(A.z, 0.0, -A.x)); let V = cross(A, U); let s = i32(slot + 0.5); let o0 = (g + 0.5 - 48.0) * 0.25; let d = distance(eye, C + U * o0.x + V * o0.y); let m = smoothstep(limit * 0.72, limit * 0.94, d);
  let g2 = g - (g - floor(g / (2.0 * cell)) * 2.0 * cell) * m; let i = floor(g2); let f = g2 - i; let q = vec2<i32>(i);
  let a2 = wallAt(pics, s, q); let b2 = wallAt(pics, s, q + vec2<i32>(1, 0)); let c2 = wallAt(pics, s, q + vec2<i32>(0, 1)); let e2 = wallAt(pics, s, q + vec2<i32>(1, 1)); let a = a2.x; let b = b2.x; let c = c2.x; let e = e2.x; let lip = select(1.0, 2.0, max(mix(a2.y, b2.y, f.x), mix(c2.y, e2.y, f.x)) > 1.5 && mix(mix(a2.y, b2.y, f.x), mix(c2.y, e2.y, f.x), f.y) > 4.0);
  var v = mix(mix(a, b, f.x), mix(c, e, f.x), f.y); var there = min(min(a, b), min(c, e)) > 0.5;
  // One empty spot on a corner of a coarse mesh would tear a hole metres wide: that corner borrows from the nearest spot that has rock, and the picture then decides pixel by pixel (wallThere).
  if (!there && cell > 1.5) { for (var k = 0; k < 16 && !there; k++) { let w = f32(k % 8) * 0.785398; let n = wallAt(pics, s, vec2<i32>(round(g2 + vec2<f32>(cos(w), sin(w)) * cell * select(1.0, 0.5, k < 8)))); if (n.x > 0.5) { v = n.x; there = true; } } }
  let o = (g2 + 0.5 - 48.0) * 0.25; return vec4<f32>(C + U * o.x + V * o.y + A * ((v - 4096.0) * 0.003 - select(0.0, 0.2, lip > 1.5)), select(0.0, lip, there));
}
${helpers}`);
// Which way the rock faces at a pixel, and how snowy it is.
const normalFn = wgslFn(`fn wallNormal(g: vec2<f32>, slot: f32, A: vec3<f32>, pics: ptr<storage, array<u32>, read>) -> vec4<f32> {
  let U = normalize(vec3<f32>(A.z, 0.0, -A.x)); let V = cross(A, U); let s = i32(slot + 0.5); let c = floor(g + 0.5); let f = g - c; let q = vec2<i32>(c);
  let wx = vec3<f32>(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x)); let wy = vec3<f32>(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  let ex = vec3<f32>(f.x - 0.5, -2.0 * f.x, f.x + 0.5); let ey = vec3<f32>(f.y - 0.5, -2.0 * f.y, f.y + 0.5); var o = vec3<f32>(0.0); var known = 0.0;
  for (var r = 0; r < 3; r++) { let a = wallAt2(pics, s, q + vec2<i32>(-1, r - 1)); let b = wallAt2(pics, s, q + vec2<i32>(0, r - 1)); let c1 = wallAt2(pics, s, q + vec2<i32>(1, r - 1)); let h = vec3<f32>(a.x, b.x, c1.x); let y = vec3<f32>(a.y, b.y, c1.y); let ok = select(vec3<f32>(0.0), vec3<f32>(1.0), y < vec3<f32>(1.5)) * wx * wy[r]; o += vec3<f32>(dot(h, ex) * wy[r], dot(h, wx) * ey[r], dot(y, ok)); known += ok.x + ok.y + ok.z; }
  // The fold of a lip does not know its own snow: it is as snowy as the rock it was folded from.
  if (known < 0.98) { var more = vec2<f32>(0.0); for (var r = 0; r < 12; r++) { let turn = f32(r) * 2.0944 + 0.4; let far = f32(2 + (r / 3) * 2); let e = wallAt2(pics, s, q + vec2<i32>(round(vec2<f32>(cos(turn + far), sin(turn + far)) * far))); if (e.x > 0.5 && e.y < 1.5) { more += vec2<f32>(e.y, 1.0) / (far * far); } }
    let round1 = select(0.0, more.x / max(more.y, 1e-6), more.y > 0.0); o.z += round1 * (1.0 - known); }
  let k = o.xy * 0.012; let n = normalize(A - U * k.x - V * k.y); return vec4<f32>(n, o.z);
}
${helpers.replace('wallAt', 'wallAt2')}`);
// The coarser meshes step over the picture's gaps and would bridge them again. Is there rock in the picture (9 spots) where such a mesh puts this pixel? 1: yes.
const thereFn = wgslFn(`fn wallThere(g: vec2<f32>, slot: f32, out1: f32, pics: ptr<storage, array<u32>, read>) -> f32 {
  let q = vec2<i32>(floor(g + 0.5)); var off = 1e9;
  for (var r = 0; r < 9; r++) { let a = wallAt3(pics, i32(slot + 0.5), q + vec2<i32>(r % 3 - 1, r / 3 - 1)).x; if (a > 0.5) { off = min(off, abs((a - 4096.0) * 0.003 - out1)); } }
  return select(0.0, 1.0, off < 0.9);
}
${helpers.replace('wallAt', 'wallAt3')}`);
const sameFn = wgslFn(`fn wallSame(g: vec2<f32>, slot: f32, out1: f32, far: f32, pics: ptr<storage, array<u32>, read>) -> f32 {
  let c = floor(g + 0.5); let f = g - c; let q = vec2<i32>(c); let s = i32(slot + 0.5); var sum = 0.0;
  let wx = vec3<f32>(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x)); let wy = vec3<f32>(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  for (var r = 0; r < 9; r++) { let a = wallAt4(pics, s, q + vec2<i32>(r % 3 - 1, r / 3 - 1)).x; if (a > 0.5 && abs((a - 4096.0) * 0.003 - out1) < far) { sum += wx[r % 3] * wy[r / 3]; } }
  return sum;
}
${helpers.replace('wallAt', 'wallAt4')}`);
/** A direction folded into two numbers, and back. */
export const fold = wgslFn(`fn wallFold(n: vec3<f32>) -> vec2<f32> { let e = n.xz / (abs(n.x) + abs(n.y) + abs(n.z)); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); return select(w, e, n.y >= 0.0); }`);
export const unfold = wgslFn(`fn wallUnfold(e: vec2<f32>) -> vec3<f32> { let y = 1.0 - abs(e.x) - abs(e.y); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); let q = select(w, e, y >= 0.0); return normalize(vec3<f32>(q.x, y, q.y)); }`);

/** The two ways along a wall's picture, as `wallCorner` has them; the third is A, out of the rock. */
const ways = A => {
  const l = Math.hypot(A[0], A[2]),
    U = [A[2] / l, 0, -A[0] / l];
  return [U, [A[1] * U[2], A[2] * U[0] - A[0] * U[2], -A[1] * U[0]], A];
};
/**
 * The tiles of a wall that can show anything, for each fineness: rows of its number, its middle in the world, and half its size along U, V and A.
 * Most of a picture is empty or belongs to the next cube. Drawn all the same, each of those squares was filled and thrown away point by point: nine in ten on a steep slope.
 * pic: the n x n spots as they stand in the file. C: middle of the cube. half: how far from it rock still counts.
 */
export function tilesOf(pic, n, C, A, half) {
  const B = Math.ceil(n / 4), // first the picture in blocks of four spots: lowest, highest, is there the fold of a lip
    low = new Uint16Array(B * B).fill(65535),
    high = new Uint16Array(B * B),
    lips = new Uint8Array(B * B),
    W = ways(A);
  for (let j = 0, i1 = 0; j < n; j++)
    for (let i = 0; i < n; i++, i1++) {
      const a = pic[i1];
      if (!a) continue;
      const k = (j >> 2) * B + (i >> 2),
        h = a & 8191;
      if (a >> 13 === 7) lips[k] = 1;
      if (!h) continue;
      if (h < low[k]) low[k] = h;
      if (h > high[k]) high[k] = h;
    }
  return LIMIT.map((_, l) => {
    const span = TILE << l,
      more = l ? (1 << l) + 1 : 0, // a coarse corner on an empty spot looks this far for rock
      rows = [];
    for (let ty = 0; ty * span < n - 1; ty++)
      for (let tx = 0; tx * span < n - 1; tx++) {
        const x0 = tx * span,
          y0 = ty * span,
          x1 = Math.min(n - 1, x0 + span),
          y1 = Math.min(n - 1, y0 + span);
        let lo = 65535,
          hi = 0,
          lip = 0;
        for (let j = Math.max(0, y0 - more) >> 2, je = Math.min(n - 1, y1 + 1 + more) >> 2; j <= je; j++)
          for (let i = Math.max(0, x0 - more) >> 2, ie = Math.min(n - 1, x1 + 1 + more) >> 2; i <= ie; i++) {
            const k = j * B + i;
            if (low[k] < lo) lo = low[k];
            if (high[k] > hi) hi = high[k];
            lip |= lips[k];
          }
        if (!hi) continue; // no rock
        const a0 = (lo - 4096) * 0.003 - (lip ? 0.2 : 0),
          a1 = (hi - 4096) * 0.003,
          c = [(x0 + x1 + 1 - n) / 8, (y0 + y1 + 1 - n) / 8, (a0 + a1) / 2],
          size = [(x1 - x0) / 8 + 0.05, (y1 - y0) / 8 + 0.05, (a1 - a0) / 2 + 0.05],
          at = [0, 1, 2].map(e => W[0][e] * c[0] + W[1][e] * c[1] + W[2][e] * c[2]);
        // Beyond its cube the next picture carries on; only a lip goes further.
        if (!lip && at.some((v, e) => Math.abs(v) - Math.abs(W[0][e]) * size[0] - Math.abs(W[1][e]) * size[1] - Math.abs(W[2][e]) * size[2] > half)) continue;
        rows.push(ty * 16 + tx, C[0] + at[0], C[1] + at[1], C[2] + at[2], ...size);
      }
    return Float32Array.from(rows);
  });
}

const W1 = new Float64Array(4),
  W2 = new Float64Array(4),
  D1 = new Float64Array(4),
  D2 = new Float64Array(4);

export class Walls {
  group = new THREE.Group();
  eye = uniform(new THREE.Vector3());
  slope = null; // the ground's own slope at a spot, set by the terrain
  rocky = null; // how much of the ground is bare rock at a spot, set by the terrain
  on = uniform(1); // 0: as if there were none, to compare
  #have = new Map(); // squares on the chip: square -> slots
  #come = new Map(); // squares on their way from the file: square -> bytes, or null while waiting
  #failed = new Map(); // squares that did not come: square -> how often in a row, and when to ask again
  #near = []; // squares worth a look, renewed every few metres
  #feel = new Map(); // what you touch: how far the drawn rock stands above the plain ground, in steps of 2 mm
  #name = (x, z) => Math.floor(x / this.index.square) * 4096 + Math.floor(z / this.index.square);
  #from = new THREE.Vector2(1e9, 1e9);
  #free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  #mask = new Uint8Array(SPAN * SPAN);
  #boxes = new Float32Array(SLOTS * 3);
  #pics = 0; // where the pictures begin in a square's bytes
  #tiles = new Array(SLOTS); // of every slot, once it has been looked through
  #raw = new Map(); // slot -> its picture, until it has been looked through
  /** read(from, to): a stretch of walls.bin, as a promise. Only what lies round the rider is ever in memory. */
  constructor(index, read, focus) {
    Object.assign(this, { index, read, focus });
    this.#pics = index.square ** 2 + index.touch ** 2 * 2;
    this.map = new THREE.DataTexture(this.#mask, SPAN, SPAN, THREE.RedFormat, THREE.UnsignedByteType);
    Object.assign(this.map, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
    const { n } = index;
    this.pics = new THREE.StorageBufferAttribute(new Uint32Array(1), 1); // only its name: the 36 MB lie on the chip alone, see begin
    this.head = new THREE.StorageBufferAttribute(new Float32Array(SLOTS * 8), 4);
    const pics = storage(this.pics, 'uint', (SLOTS * n * n) / 2).toReadOnly(),
      head = storage(this.head, 'vec4', SLOTS * 2).toReadOnly(),
      half = index.cube / 2 + 0.3;
    const build = (limit, l, depth) => {
      const g = sheet(TILE, 2 ** l),
        tile = attribute('tile', 'float').toInt(), // slot, row and column in one number
        slot = tile.shiftRight(8).toFloat(),
        list = new THREE.InstancedBufferAttribute(new Float32Array(ROOM), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('tile', list);
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
        at = varyingProperty('vec4', 'vWallAt'),
        C = head.element(slot.toInt().mul(2)).xyz,
        A = head.element(slot.toInt().mul(2).add(1)).xyz,
        vC = varying(C, 'vWallC'),
        vA = varying(A, 'vWallA'),
        vS = varying(slot, 'vWallS'),
        vG = varyingProperty('vec2', 'vWallG'),
        vO = varyingProperty('vec3', 'vWallO'); // from the middle of its cube: next to the camera the places on the map are too coarse to see which way a pixel faces
      m.positionNode = Fn(() => {
        const g = positionGeometry.xy.add(vec2(tile.bitAnd(15), tile.shiftRight(4).bitAnd(15)).mul(TILE * 2 ** l)).min(n - 1),
          p = cornerFn({ g, slot, cell: 2 ** l, limit, eye: this.eye, C, A, pics }).toVar();
        at.assign(p);
        const U = vec3(A.z, 0, A.x.negate()).normalize(), o = p.xyz.sub(C);
        vO.assign(o);
        vG.assign(vec4(o.dot(U), o.dot(A.cross(U)), 0, 0).xy.mul(4).add(47.5));
        const r = p.xz.sub(focus);
        return vec3(p.x, p.y.sub(r.dot(r).div(14800000)), p.z);
      })();
      m.fragmentNode = Fn(() => {
        const o = at.xyz.sub(vC).abs();
        // One step of 25 cm that jumps by metres is no rock but two rocks with a gap between them: against the sky it stood there like a plank.
        const span = vO.dFdx().cross(vO.dFdy()).toVar(),
          thin = span.dot(vA).abs().div(span.length().max(1e-9)).toVar();
        thin.lessThan(at.w.lessThan(1.001).select(this.tear.x, this.tear.y)).discard();
        const same = depth ? null : sameFn({ g: vG, slot: vS, out1: vO.dot(vA), far: this.even.x, pics }).toVar();
        if (same) same.lessThan(this.even.y).discard();
        if (l) If(this.bridge.greaterThan(0).and(at.w.lessThan(1.001)), () => thereFn({ g: vG, slot: vS, out1: vO.dot(vA), pics }).lessThan(0.5).discard());
        // Beyond its cube the next picture carries on. Only the fold of a lip goes further: it runs back to whatever lies behind it.
        o.x.max(o.y).max(o.z).greaterThan(half).and(at.w.lessThan(1.001)).or(at.w.lessThan(0.999)).discard();
        if (depth) {
          const d = depth(at.xyz).toVar(); // set back by its own tilt, or the rock would throw specks of shadow on itself
          return vec4(d.sub(fwidth(d).mul(2.5)).sub(this.back), 0, 0, 1);
        }
        const own = this.over(at.xz).toVar();
        const n = normalFn({ g: vG, slot: vS, A: vA, pics }).toVar();
        // Rock that runs away from its picture so steeply that one step of 25 cm spans half a metre and more does not know its snow either: read spot by spot it
        // came out in long stripes, and two pictures of the same place disagreed. There both go by how steep the place itself is.
        const askew = n.xyz.dot(vA).abs().toVar();
        If(askew.lessThan(0.67), () => n.w.assign(mix(smoothstep(2.0, 1.0, this.slope(at.xz).length()), n.w, smoothstep(0.42, 0.67, askew))));
        // Where the sheet folds over, its picture no longer says which way it faces and the stone would be smeared along it: there the mesh itself decides.
        const flat = vO.dFdx().cross(vO.dFdy()).toVar(),
          face = flat.mul(flat.dot(n.xyz).lessThan(0).select(-1, 1)).div(flat.length().max(1e-9)).toVar();
        n.xyz.assign(mix(n.xyz, face, smoothstep(0.75, 0.45, face.dot(n.xyz))).normalize());
        // Stretched over a gap it is as steep as it is drawn, whatever the map says of the place: snow does not lie on it, or it stands there as a white sail.
        n.w.mulAssign(mix(1, smoothstep(0.35, 0.6, face.y), smoothstep(0.5, 0.3, thin).mul(this.sail)));
        // The fold behind a lip is seen from below as often as from above: it faces whoever looks at it, and its underside carries no snow.
        If(at.w.greaterThan(1.001), () => {
          const seen = flat.mul(flat.dot(cameraPosition.sub(at.xyz)).lessThan(0).select(-1, 1)).div(flat.length().max(1e-9)).toVar();
          n.xyz.assign(seen);
          n.w.mulAssign(smoothstep(0.35, 0.7, seen.y).mul(mix(1, smoothstep(0.3, 0.6, thin), this.sail)));
        });
        // Along the rim it lies on the ground and must take the ground's own light, or the join shows as a line in the snow.
        If(own.lessThan(0.7), () => {
          const s = this.slope(at.xz);
          n.xyz.assign(mix(vec3(s.x.negate(), 1, s.y.negate()).normalize(), n.xyz, smoothstep(0, 0.7, own)).normalize());
          // Snow on the ground runs a hand's breadth up the rock. Both then show the same where they cross, and the crossing, which follows the ground's
          // coarse mesh in saw teeth, is not seen.
          const q = at.xz,
            soft = this.over(q.add(vec2(0.5, 0.5))).add(this.over(q.add(vec2(-0.5, 0.5)))).add(this.over(q.add(vec2(0.5, -0.5)))).add(this.over(q.add(vec2(-0.5, -0.5)))).mul(0.25),
            lies = smoothstep(1.3, 0.9, s.length()).mul(smoothstep(0.5, 0.25, this.rocky(q)));
          n.w.assign(mix(n.w, 1, smoothstep(0.5, 0.2, soft).mul(lies)));
        });
        return vec4(fold({ n: n.xyz }), n.w.add(1), 1);
      })();
      const mesh = Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, renderOrder: -1 + l * 0.1, visible: false });
      return { mesh, list, limit };
    };
    this.meshes = LIMIT.map((limit, l) => build(limit, l));
    this.group.add(...this.meshes.map(m => m.mesh));
    /** The same walls for the sun's pictures, called by the resort (see castShadows there). */
    this.shades = depth => {
      this.throwers = LIMIT.map((_, l) => build(1e6, l, depth));
      for (const { mesh } of this.throwers) mesh.material.userData.cast = mesh.material;
      return this.throwers.map(m => m.mesh);
    };
  }
  /** The pictures go straight to the chip, or the page would keep them all as well, for nobody. */
  begin({ backend }) {
    const { device } = backend,
      buffer = (backend.get(this.pics).buffer = device.createBuffer({ label: 'rock walls', size: SLOTS * this.index.n ** 2 * 2, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }));
    this.#send = (s, pic) => device.queue.writeBuffer(buffer, s * pic.byteLength, pic);
  }
  #send = null;
  back = uniform(0.2); // metres
  tear = uniform(new THREE.Vector2(0.06, 0)); // squares of the sheet that run almost straight away from their picture (sine of the angle) are only stretched between two rocks and are left out (x: rock, y: folded lips). 0.03 leaves white stripes, 0.12 opens holes
  floor = uniform(new THREE.Vector2(0.6, 0.85)); // slope of sunk ground (rise by run) from which it is painted as rock where a hole in the wall shows it
  even = uniform(new THREE.Vector2(1, 0.8)); // a pixel stays when at least y of its surroundings in its own picture lie within x metres of it; else it hangs across a gap
  bridge = uniform(1); // 0: the coarser meshes are not held against the picture, to compare
  sail = uniform(1); // 0: snow on stretched squares as on any other, to compare
  beside = uniform(1); // 0: steep ground beside a wall keeps its own snow, to compare
  ready = false; // true: every mesh takes part in the drawing, also while it has nothing to show, so that its program is made (src/warm.js)
  fresh = false; // a wall has come in close by since the last shadow picture
  /** Walls for one shadow picture. half: half its width in metres. */
  cast(renderer, at, half, sun) {
    const fill = [0, 0, 0],
      B = this.#boxes,
      r = this.index.cube * 0.87,
      near = half < 50;
    this.back.value = near ? 0.06 : 0.25;
    if (this.on.value && half < 400) // the far picture stays without: walls further out are not in memory
      for (const slots of this.#have.values())
        for (const s of slots) {
          const x = B[s * 3] - at.x,
            y = B[s * 3 + 1] - at.y,
            z = B[s * 3 + 2] - at.z,
            up = x * sun.x + y * sun.y + z * sun.z,
            far = Math.hypot(x - sun.x * up, y - sun.y * up, z - sun.z * up);
          if (far > (near ? 23 : half * 1.42) + r) continue; // the fine picture is read within 18 m, and moves on after 4.5
          const l = near ? (Math.hypot(x, y, z) < 14 ? 0 : 1) : Math.hypot(x, y, z) < 60 ? 1 : 2;
          this.#lay(this.throwers, fill, l, s);
        }
    this.#show(this.throwers, fill);
    this.fresh = false;
  }
  /** Puts the tiles of one wall that can be seen on the list. planes: what they must stand inside of, or none. */
  #lay(meshes, fill, l, s, planes, r) {
    const out = meshes[l].list.array,
      rows = (this.#tiles[s] ??= this.#look(s))?.[l];
    if (!rows) {
      const n = Math.ceil((this.index.n - 1) / (TILE << l)); // not looked through yet: all of it
      for (let j = 0; j < n; j++) for (let i = 0; i < n && fill[l] < ROOM; i++) out[fill[l]++] = s * 256 + j * 16 + i;
      return;
    }
    const cut = []; // the planes that go through this wall, with how far a tile reaches along each for every metre of its size
    if (planes) {
      const H = this.head.array.subarray(s * 8, s * 8 + 7),
        W = ways(H.subarray(4));
      for (let k = 0; k < 20; k += 4) {
        const [x, y, z, w] = [planes[k], planes[k + 1], planes[k + 2], planes[k + 3]];
        if (x * H[0] + y * H[1] + z * H[2] + w < r) cut.push([x, y, z, w, ...W.map(v => Math.abs(v[0] * x + v[1] * y + v[2] * z))]);
      }
    }
    next: for (let i = 0; i < rows.length && fill[l] < ROOM; i += ROW) {
      for (const p of cut) if (p[0] * rows[i + 1] + p[1] * rows[i + 2] + p[2] * rows[i + 3] + p[3] < -p[4] * rows[i + 4] - p[5] * rows[i + 5] - p[6] * rows[i + 6]) continue next;
      out[fill[l]++] = s * 256 + rows[i];
    }
  }
  #looks = 0; // walls looked through since the last picture: a square brings thirty at once
  #look(s) {
    if (this.#looks > 7) return null;
    this.#looks++;
    const { n, cube } = this.index,
      H = this.head.array,
      pic = this.#raw.get(s);
    this.#raw.delete(s);
    const tiles = tilesOf(new Uint16Array(pic.buffer), n, H.subarray(s * 8, s * 8 + 3), H.subarray(s * 8 + 4, s * 8 + 7), cube / 2 + 0.3);
    free(pic.buffer);
    return tiles;
  }
  #show(meshes, fill) {
    meshes.forEach(({ mesh, list }, l) => {
      mesh.geometry.instanceCount = fill[l];
      mesh.visible = fill[l] > 0 || this.ready;
      list.clearUpdateRanges();
      list.addUpdateRange(0, fill[l]);
      list.needsUpdate = true;
    });
  }
  /** How far the ground gives way to a wall here, 0 to 1. */
  over = p => texture(this.map, p.div(SPAN)).level(0).r.mul(this.on);
  /** Adds the rock to the ground's own answer (see Ground.sample), so that you ride, fall and look from exactly what you see. */
  touch = (x, z, s) => {
    const a = this.#feel.get(this.#name(x, z));
    if (!a || !this.on.value) return;
    const { square: S, touch: n } = this.index,
      per = (n - 4) / S, // heights a metre
      u = (x - Math.floor(x / S) * S) * per + 1.5,
      v = (z - Math.floor(z / S) * S) * per + 1.5,
      i = Math.min(Math.floor(u), n - 3),
      j = Math.min(Math.floor(v), n - 3);
    weights(u - i, W1);
    weights(v - j, W2);
    slopes(u - i, D1);
    slopes(v - j, D2);
    for (let r = 0; r < 4; r++) {
      const o = (j - 1 + r) * n + i - 1;
      const row = a[o] * W1[0] + a[o + 1] * W1[1] + a[o + 2] * W1[2] + a[o + 3] * W1[3];
      s.y += row * W2[r] * 0.002;
      s.gz += row * D2[r] * 0.002 * per;
      s.gx += (a[o] * D1[0] + a[o + 1] * D1[1] + a[o + 2] * D1[2] + a[o + 3] * D1[3]) * W2[r] * 0.002 * per;
    }
  };
  #load(sq, bytes) {
    const [X, Z, count] = sq,
      { square: S, n } = this.index,
      size = 32 + n * n * 2;
    if (this.#free.length < count || !this.#send) return false;
    const slots = [];
    for (let k = 0; k < count; k++) {
      const s = this.#free.pop(),
        o = this.#pics + k * size;
      slots.push(s);
      this.#tiles[s] = null;
      const h = new Float32Array(bytes.slice(o, o + 32));
      this.head.array.set([h[0], h[1], h[2], 0, h[3], h[4], h[5], 0], s * 8);
      this.#boxes.set(h.subarray(0, 3), s * 3);
      const pic = new Uint32Array(bytes.slice(o + 32, o + size));
      this.#raw.set(s, pic);
      this.#send(s, pic);
      this.head.addUpdateRange(s * 8, 8);
    }
    this.head.needsUpdate = true;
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
    let two = 0; // of those nobody has asked about yet, so that their pictures can go
    for (const s of this.#raw.keys()) if (two++ > 1 || !(this.#tiles[s] = this.#look(s))) break;
    this.#looks = 0;
    const f = this.focus.value,
      S = this.index.square,
      off = sq => Math.max(sq[0] - f.x, f.x - sq[0] - S, sq[1] - f.y, f.y - sq[1] - S);
    for (const [sq, slots] of this.#have)
      if (off(sq) > 190) {
        this.#feel.delete(this.#name(sq[0], sq[1]));
        this.#paint(sq[0], sq[1]);
        this.#free.push(...slots);
        for (const s of slots) {
          free(this.#raw.get(s)?.buffer);
          this.#raw.delete(s);
        }
        this.#have.delete(sq);
      }
    if (Math.hypot(f.x - this.#from.x, f.y - this.#from.y) > 8) {
      this.#from.set(f.x, f.y);
      this.#near = this.index.squares.filter(sq => off(sq) < 300).sort((a, b) => off(a) - off(b));
      for (const sq of this.#come.keys())
        if (off(sq) > 320) {
          free(this.#come.get(sq));
          this.#come.delete(sq);
          this.#feel.delete(this.#name(sq[0], sq[1]));
        }
    }
    const size = 32 + this.index.n ** 2 * 2;
    let asked = 0; // of the server in this frame: every question costs a millisecond or more
    let sent = 0; // to the chip in this frame: half a megabyte a square, so not all at once
    for (const sq of this.#near) {
      if (this.#have.has(sq)) continue;
      if (!this.#come.has(sq)) {
        if (off(sq) > 280 || asked >= (off(sq) < 180 ? 4 : 1) || performance.now() < this.#failed.get(sq)?.again) continue;
        asked++;
        this.#come.set(sq, null);
        this.read(sq[3], sq[3] + this.#pics + sq[2] * size)
          .then(b => {
            this.#failed.delete(sq);
            if (!this.#come.has(sq)) return free(b); // he is past it already
            this.#come.set(sq, b);
            this.#feel.set(this.#name(sq[0], sq[1]), new Int16Array(b.slice(S * S, this.#pics)));
          })
          .catch(() => {
            const times = (this.#failed.get(sq)?.times ?? 0) + 1;
            this.#failed.set(sq, { times, again: performance.now() + pause(times) });
            this.#come.delete(sq); // asked for again after a pause, longer each time
          });
      } else if (off(sq) < 180 && this.#come.get(sq) && sent < (off(sq) < 158 ? 2 : 1) && this.#load(sq, this.#come.get(sq))) {
        free(this.#come.get(sq)); // half a megabyte each, 160 of them where he sets out
        this.#come.delete(sq);
        sent++;
        if (off(sq) < 158) this.fresh = true;
      }
    }
    this.sent = sent;
    /** Walls that should stand here and do not yet. */
    this.waiting = this.#near.reduce((n, sq) => n + (off(sq) < 180 && !this.#have.has(sq)), 0);
    /** How far away the nearest of them is. */
    this.gap = this.#near.reduce((d, sq) => (this.#have.has(sq) ? d : Math.min(d, Math.max(off(sq), 0))), Infinity);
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
          if (this.hides?.(eye, x, y, z, r)) continue; // behind a ridge
          const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r,
            l = d < LIMIT[0] * 0.94 ? 0 : d < LIMIT[1] * 0.94 ? 1 : 2;
          this.#lay(this.meshes, fill, l, s, planes, r);
        }
    this.#show(this.meshes, fill);
    this.count = fill;
  }
}
/** A mesh of n x n squares, `step` spots wide each. */
function sheet(n, step) {
  const m = n + 1,
    v = new Float32Array(m * m * 3),
    idx = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) v.set([i * step, j * step, 0], (j * m + i) * 3);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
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
