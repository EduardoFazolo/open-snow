// Steep rock from the laser points (tools/bake_walls.py): how far it stands out of the height map, every 25 cm. The ground itself takes that shape near the rider, on the chip and under his feet alike.
// Each cliff once had meshes of its own, some thirty pictures a square that faced the rock. Where two of them met there were slits and teeth, and single spots of one came through the other as white diamonds.
// One surface has no seams. What it cannot have is a roof one can stand under: there the rock goes straight down from its edge.
import * as THREE from 'three/webgpu';
import { weights, slopes } from './ground.js';
import { free, pause } from './load.js';
import { Fn, attribute, float, fwidth, positionGeometry, smoothstep, texture, varying, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { uniform } from './shared.js';

const SPAN = 512, // metres of the maps on the chip; they wrap round
  FULL = 135, NONE = 183, // metres from the rider, east or north: up to where the rock has its whole shape, from where on it is the height map alone. No square is missing within that
  KEEP = 186, // a square further away than that lies on the chip no more. With its own 64 m it must stay below half of SPAN
  PATCH = 16, // metres: the rock throws its shadow in patches of that size
  ROOM = 1600; // patches of one fineness in one picture
/** The height and slope of the rock over the plain ground: the curve of `touch` below, letter for letter. step1: 1, or of coarser ground every second, fourth ... height, which is a smoother rock. */
const riseFn = wgslFn(`fn wallRise(p: vec2<f32>, step1: f32, tex: texture_2d<f32>) -> vec3<f32> {
  let u = (p * 4.0 - 0.5) / step1; let k = i32(step1); let c = floor(u); let t = u - c; let s = 1.0 - t; let i = vec2<i32>(c) * k; var o = vec3<f32>(0.0);
  let wa = s * s * s / 6.0; let wb = (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0; let wc = (3.0 * s * s * s - 6.0 * s * s + 4.0) / 6.0; let wd = t * t * t / 6.0; let da = -0.5 * s * s; let db = 1.5 * t * t - 2.0 * t; let dc = 2.0 * s - 1.5 * s * s; let dd = 0.5 * t * t;
  let wx = vec4<f32>(wa.x, wb.x, wc.x, wd.x); let dx = vec4<f32>(da.x, db.x, dc.x, dd.x); var wz = vec4<f32>(wa.y, wb.y, wc.y, wd.y); var dz = vec4<f32>(da.y, db.y, dc.y, dd.y);
  for (var r = 0; r < 4; r++) { let q = i + vec2<i32>(-1, r - 1) * k; let h = vec4<f32>(wallStep(tex, q), wallStep(tex, q + vec2<i32>(k, 0)), wallStep(tex, q + vec2<i32>(2 * k, 0)), wallStep(tex, q + vec2<i32>(3 * k, 0))); let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]); }
  return o * vec3<f32>(0.002, 0.008 / step1, 0.008 / step1);
}
fn wallStep(tex: texture_2d<f32>, q: vec2<i32>) -> f32 { let v = textureLoad(tex, q & vec2<i32>(${SPAN * 4 - 1}), 0).rg; let n = v.r * 255.0 + v.g * 65280.0; return n - select(0.0, 65536.0, n > 32767.5); }`);
/** A direction folded into two numbers, and back. */
export const fold = wgslFn(`fn wallFold(n: vec3<f32>) -> vec2<f32> { let e = n.xz / (abs(n.x) + abs(n.y) + abs(n.z)); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); return select(w, e, n.y >= 0.0); }`);
export const unfold = wgslFn(`fn wallUnfold(e: vec2<f32>) -> vec3<f32> { let y = 1.0 - abs(e.x) - abs(e.y); let w = (1.0 - abs(e.yx)) * select(vec2<f32>(-1.0), vec2<f32>(1.0), e >= vec2<f32>(0.0)); let q = select(w, e, y >= 0.0); return normalize(vec3<f32>(q.x, y, q.y)); }`);


/**
 * No thorn and no pit narrower than a metre and a half goes further than 30 cm beyond what is round it. And where the rock hardly stands out of the slope (LOW), no single spot goes further than 3 cm beyond the two middle ones
 * of its four neighbours: snow lies there, and a spot that jumps by 30 cm sets one triangle of the mesh upright, which showed as a black diamond in it. An edge or a corner keeps its place: two neighbours stand as it does.
 * a: n x n heights in steps of 2 mm.
 */
export function mend(a, n) {
  const from = a.slice(), D = 3, MORE = 150, LOW = 500, LONE = 15;
  for (let j = 0; j < n; j++) {
    const up = Math.max(j - D, 0) * n, down = Math.min(j + D, n - 1) * n, row = j * n;
    for (let i = 0; i < n; i++) {
      const v = from[row + i], w = from[row + (i < D ? 0 : i - D)], e = from[row + (i + D < n ? i + D : n - 1)], o = from[up + i], u = from[down + i];
      const low = Math.min(w, e, o, u) - MORE, high = Math.max(w, e, o, u) + MORE;
      if (v < low) a[row + i] = low;
      else if (v > high) a[row + i] = high;
    }
  }
  const now = a.slice();
  for (let j = 1; j < n - 1; j++) for (let q = j * n + 1, end = q + n - 2; q < end; q++) {
    const w = now[q - 1], e = now[q + 1], o = now[q - n], u = now[q + n], p = Math.max(Math.min(w, e), Math.min(o, u)), r = Math.min(Math.max(w, e), Math.max(o, u)); // the two middle ones
    if (Math.abs(p + r) < LOW * 2) a[q] = Math.min(Math.max(now[q], Math.min(p, r) - LONE), Math.max(p, r) + LONE);
  }
  return a;
}

/**
 * Closes the holes of the bake. Where the laser found no rock the bake (`touch` in tools/bake_walls.py) left the old sunk ground, 1.6 m under the slope: pits with cut edges along the foot of a wall. Rock showed on their
 * sides and snow inside, like letters "O" in the snow. They are known by that very depth, and get a skin from rim to rim. mask: S x S shares of rock, tilt(i, j): how long a metre of the plain ground is at a height, 1 where it is level.
 */
export function fill(a, n, mask, S, tilt) {
  const D = 800, LOW = -300, NEAR = 200, off = (n - S * 4) / 2, open = new Uint8Array(n * n), hole = []; // steps of 2 mm: 1.6 m; what is less deep than 60 cm is let be; how near that depth
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = a[j * n + i];
    if (v > LOW) continue;
    const u = Math.min(Math.max((i - off - 1.5) / 4, 0), S - 1.001), w = Math.min(Math.max((j - off - 1.5) / 4, 0), S - 1.001), x = u | 0, z = w | 0, f = u - x, g = w - z, o = z * S + x, // the share of rock there, between the middles of four metres
      m = ((mask[o] * (1 - f) + mask[o + 1] * f) * (1 - g) + (mask[o + S] * (1 - f) + mask[o + S + 1] * f) * g) / 255;
    if (v < NEAR - D * m && v < NEAR - D * m * Math.min(tilt(i, j), 4)) (open[j * n + i] = 1), hole.push(j * n + i);
  }
  const beside = q => [q % n ? q - 1 : q, q % n < n - 1 ? q + 1 : q, q < n ? q : q - n, q < n * (n - 1) ? q + n : q]; // at the edge of the square he is his own neighbour
  for (let k = 0, to = hole.length; k < to; k++) for (const q of beside(hole[k])) if (!open[q]) (open[q] = 1), hole.push(q); // and the spot round it, which hangs half way down
  for (let ring = hole.filter(q => beside(q).some(e => !open[e])); ring.length; ) { // from the rim inwards, ring by ring
    const v = ring.map(q => { const rim = beside(q).filter(e => !open[e]); return rim.reduce((sum, e) => sum + a[e], 0) / rim.length; }), next = [];
    ring.forEach((q, k) => ((a[q] = v[k]), (open[q] = 0)));
    for (const q of ring) for (const e of beside(q)) if (open[e] === 1) (open[e] = 2), next.push(e);
    ring = next;
  }
  for (let k = 0; k < 6; k++) for (const q of hole) a[q] = beside(q).reduce((sum, e) => sum + a[e], 0) / 4;
  return a;
}

/** Marks in the map of rock every metre within three of which any height stands, with 1 of 255 where it knows no rock: only there the ground asks for heights, sixteen looks for each of its corners. a: n x n heights, mask: S x S shares. */
export function mark(a, n, mask, S) {
  const off = (n - S * 4) / 2, from = new Uint8Array(S * S), row = new Uint8Array(S * S), D = 3;
  for (let j = 0; j < S * 4; j++) for (let i = 0; i < S * 4; i++) if (a[(j + off) * n + i + off]) from[(j >> 2) * S + (i >> 2)] = 1;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (from[j * S + i]) row.fill(1, j * S + Math.max(i - D, 0), j * S + Math.min(i + D + 1, S));
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (row[j * S + i]) for (let k = Math.max(j - D, 0); k <= Math.min(j + D, S - 1); k++) mask[k * S + i] ||= 1;
  return mask;
}

const W1 = new Float64Array(4),
  W2 = new Float64Array(4),
  D1 = new Float64Array(4),
  D2 = new Float64Array(4);

export class Walls {
  on = uniform(1); // 0: as if there were none, to compare
  back = uniform(0.06); // metres a shadow is set back
  fresh = false; // rock has come in close by since the last shadow picture
  ready = false; // true: every mesh takes part in the drawing, also while it has nothing to show, so that its program is made (src/warm.js)
  waiting = 0; // squares that should lie here and do not yet
  gap = Infinity; // how far away the nearest of them is
  sent = 0; // squares that went to the chip with this picture
  #have = new Map(); // squares on the chip -> the patches in them that have rock
  #come = new Map(); // squares on their way from the file: square -> bytes, or null while waiting
  #failed = new Map(); // squares that did not come: square -> how often in a row, and when to ask again
  #near = []; // squares worth a look, renewed every few metres
  #feel = new Map(); // the same heights for who rides, walks or looks
  #name = (x, z) => Math.floor(x / this.index.square) * 4096 + Math.floor(z / this.index.square);
  #from = new THREE.Vector2(1e9, 1e9);
  /** read(from, to): a stretch of walls.bin, as a promise. Only what lies round the rider is ever in memory. tilt(x, z): how long a level metre of the plain ground is there, up or down its slope (see fill). */
  constructor(index, read, focus, device, tilt = () => 1) {
    Object.assign(this, { index, read, focus, device, tilt });
    // 4 | 2: read by programs, written from here
    const map = (label, size, format) => device.createTexture({ label, size: [size, size], format, usage: 4 | 2 }),
      own = t => Object.assign(new THREE.ExternalTexture(t), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.tops = map('height of the rock', SPAN * 4, 'rg8unorm'); // 8 MB
    this.mask = map('where rock stands', SPAN, 'r8unorm');
    this.topTex = own(this.tops);
    this.maskTex = own(this.mask);
  }
  /** Is this place, seen from the rider, near enough for the rock's own shape: 1 to 0. */
  near = p => { const d = p.sub(this.focus).abs(); return smoothstep(NONE, FULL, d.x.max(d.y)).mul(this.on); };
  /** How much of a place is rock with a shape of its own, 0 to 1. A trace (see mark) says: some height stands there. */
  over = p => texture(this.maskTex, p.div(SPAN)).level(0).r.mul(this.near(p));
  /** How far that shape stands above the plain ground, and its slope east and south. */
  rise = (p, step1 = float(1)) => riseFn({ p, step1, tex: texture(this.topTex) }).mul(this.near(p));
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
  /** The share of rock at a place, as the maps have it: 0 where no square has come. */
  share = (x, z) => {
    const m = this.#feel.get(this.#name(x, z))?.mask, S = this.index.square;
    if (!m || !this.on.value) return 0;
    const u = Math.min(Math.max(x - Math.floor(x / S) * S - 0.5, 0), S - 1.001), v = Math.min(Math.max(z - Math.floor(z / S) * S - 0.5, 0), S - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * S + i;
    return ((m[o] * (1 - f) + m[o + 1] * f) * (1 - g) + (m[o + S] * (1 - f) + m[o + S + 1] * f) * g) / 255;
  };
  /** Lays a square on the chip, or wipes it off. */
  #lay(X, Z, a) {
    const { square: S, touch: n } = this.index, mod = v => ((v % SPAN) + SPAN) % SPAN, { queue } = this.device, off = (n - S * 4) / 2;
    a ??= (this.none ??= Object.assign(new Int16Array(n * n), { mask: new Uint8Array(S * S) }));
    queue.writeTexture({ texture: this.tops, origin: [mod(X) * 4, mod(Z) * 4] }, a, { offset: (off * n + off) * 2, bytesPerRow: n * 2 }, [S * 4, S * 4]);
    queue.writeTexture({ texture: this.mask, origin: [mod(X), mod(Z)] }, a.mask, { bytesPerRow: S }, [S, S]);
  }
  /** The patches of a square that have rock: the middle of each. */
  #patches(X, Z, mask) {
    const S = this.index.square, out = [];
    for (let z = 0; z < S; z += PATCH) for (let x = 0; x < S; x += PATCH) {
      let any = false;
      for (let j = z; j < z + PATCH && !any; j++) for (let i = x; i < x + PATCH && !any; i++) any = mask[j * S + i] > 50;
      if (any) out.push([X + x + PATCH / 2, Z + z + PATCH / 2]);
    }
    return out;
  }
  /** Bring in what comes near, drop what is far. */
  update() {
    const f = this.focus.value,
      { square: S, touch: n } = this.index,
      size = S * S + n * n * 2, // what stands first in every square; the pictures of the old walls behind it are never asked for
      off = sq => Math.max(sq[0] - f.x, f.x - sq[0] - S, sq[1] - f.y, f.y - sq[1] - S);
    for (const sq of this.#have.keys())
      if (off(sq) > KEEP + 4) {
        this.#feel.delete(this.#name(sq[0], sq[1]));
        this.#lay(sq[0], sq[1]);
        this.#have.delete(sq);
      }
    if (Math.hypot(f.x - this.#from.x, f.y - this.#from.y) > 8) {
      this.#from.set(f.x, f.y);
      this.#near = this.index.squares.filter(sq => off(sq) < 300).sort((a, b) => off(a) - off(b));
      for (const sq of this.#come.keys())
        if (off(sq) > 320) {
          this.#come.delete(sq);
          this.#feel.delete(this.#name(sq[0], sq[1]));
        }
    }
    let asked = 0; // of the server in this frame: every question costs a millisecond or more
    this.waiting = this.sent = 0;
    this.gap = Infinity;
    for (const sq of this.#near) {
      if (this.#have.has(sq)) continue;
      const d = off(sq);
      if (!this.#come.has(sq)) {
        if (d < 280 && asked < (d < KEEP ? 4 : 1) && !(performance.now() < this.#failed.get(sq)?.again)) {
          asked++;
          this.#come.set(sq, null);
          this.read(sq[3], sq[3] + size)
            .then(b => {
              this.#failed.delete(sq);
              if (!this.#come.has(sq)) return free(b); // he is past it already
              const mask = new Uint8Array(b.slice(0, S * S)), a = mend(fill(new Int16Array(b.slice(S * S)), n, mask, S, (i, j) => this.tilt(sq[0] + (i - 1.5) / 4, sq[1] + (j - 1.5) / 4)), n); // the holes first: cut less deep by mend, nobody would know them any more
              a.mask = mark(a, n, mask, S);
              free(b);
              this.#come.set(sq, a);
              this.#feel.set(this.#name(sq[0], sq[1]), a);
            })
            .catch(() => {
              const times = (this.#failed.get(sq)?.times ?? 0) + 1;
              this.#failed.set(sq, { times, again: performance.now() + pause(times) });
              this.#come.delete(sq); // asked for again after a pause, longer each time
            });
        }
      } else if (d < KEEP && this.#come.get(sq) && this.sent < 4) {
        const a = this.#come.get(sq);
        this.#lay(sq[0], sq[1], a);
        this.#have.set(sq, this.#patches(sq[0], sq[1], a.mask));
        this.#come.delete(sq);
        this.sent++;
        if (d < 158) this.fresh = true;
        continue;
      }
      if (d < KEEP) (this.waiting++, (this.gap = Math.min(this.gap, Math.max(d, 0))));
    }
  }
  /** The rock for the sun's pictures, called by the resort (see castShadows there). depth: as the pictures want it; ground: the height map on the chip, height and slope. */
  shades(depth, ground) {
    this.throwers = [4, 1].map(fine => {
      const n = PATCH * fine, g = new THREE.InstancedBufferGeometry(), v = new Float32Array((n + 1) ** 2 * 3), idx = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.set([i / fine - PATCH / 2, 0, j / fine - PATCH / 2], (j * (n + 1) + i) * 3);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, c = a + n + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      g.setAttribute('position', new THREE.BufferAttribute(v, 3));
      g.setIndex(idx);
      const list = new THREE.InstancedBufferAttribute(new Float32Array(ROOM * 2), 2).setUsage(THREE.DynamicDrawUsage), m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), at = varying(vec3(0), 'vRockAt');
      g.setAttribute('spot', list);
      m.positionNode = Fn(() => {
        const q = attribute('spot', 'vec2').add(positionGeometry.xz), r = q.sub(this.focus), p = vec3(q.x, ground(q).x.add(this.rise(q).x).sub(r.dot(r).div(14800000)), q.y);
        at.assign(p);
        return p;
      })();
      m.fragmentNode = Fn(() => {
        this.over(at.xz).lessThan(0.25).discard();
        const d = depth(at).toVar(); // set back by its own tilt, or the rock would throw specks of shadow on itself
        return vec4(d.sub(fwidth(d).mul(2.5)).sub(this.back), 0, 0, 1);
      })();
      m.userData.cast = m;
      return Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, visible: false, userData: { list } });
    });
    return this.throwers;
  }
  /** Rock for one shadow picture. half: half its width in metres. */
  cast(renderer, at, half, sun) {
    const near = half < 50, r = PATCH, mesh = this.throwers[near ? 0 : 1], { list } = mesh.userData;
    let n = 0;
    this.back.value = near ? 0.06 : 0.25;
    if (this.on.value && half < 400) // the far picture stays without
      for (const patches of this.#have.values()) for (const [x, z] of patches) {
        // How far it lies beside the ray through the middle of the picture, whatever its height: a cliff is at most some hundred metres above or below him.
        const dx = x - at.x, dz = z - at.z, l = Math.hypot(sun.x, sun.z) || 1, side = Math.abs(dx * sun.z - dz * sun.x) / l;
        if (side > (near ? 23 : half * 1.42) + r || Math.hypot(dx, dz) > (near ? 23 / Math.max(sun.y, 0.12) : NONE * 1.42) + r || n >= ROOM) continue;
        list.array.set([x, z], n++ * 2);
      }
    for (const m of this.throwers) (m.geometry.instanceCount = m === mesh ? n : 0), (m.visible = (m === mesh && n > 0) || this.ready);
    list.clearUpdateRanges();
    list.addUpdateRange(0, n * 2);
    list.needsUpdate = true;
    this.fresh = false;
  }
}
