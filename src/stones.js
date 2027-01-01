import * as THREE from 'three/webgpu';
import { bringPicture } from './bring.js';
import { looks, seen } from './looks.js';
import { mountain, wgsl } from './mountain.js';
import {
  Fn,
  If,
  Return,
  Discard,
  storage,
  instanceIndex,
  positionGeometry,
  attribute,
  varying,
  varyingProperty,
  positionWorld,
  cameraPosition,
  texture,
  wgslFn,
  vec2,
  vec3,
  vec4,
  float,
  uint,
  sin,
  cos,
  mix,
  smoothstep,
  step,
  normalize,
  dot,
  length,
  max,
  min,
  abs,
  floor,
  fract,
  sqrt,
  mrt,
  screenCoordinate,
  sampler,
  atomicAdd,
  atomicStore,
  atomicMin, uniform as ownUniform } from 'three/tsl';
import { uniform, uniformArray } from './shared.js';
import { StoneField } from './stone-field.js';
import { maps, halved } from './graphics.js';
import { slim } from './slim.js';
import { gathered, number } from './sixteen.js';
import { nearby } from './nearby.js';
// The stones of the real mountain, chosen and drawn by the graphics chip. Every shape is one measured surface (tools/bake_stone_shapes.py):
// three meshes of it, fine to coarse, all painted from the same map, so they melt into each other pixel by pixel, at another distance for
// every stone, and in the end into the painted ground. The two nearer ones carry the snow that the wind banked against the stone.
const ROOM = [128, 1536, 8192], // most stones of one shape per model
  CASTS = 2048,
  GRID = [128, 32, 8, 16], // near, middle, far, and the one that throws the shadow
  FARTHEST = 2600,
  BAND = 0.16,
  NEARLY = [15, 110].map(m => m * 1.18 * (1 + BAND)), // no stone is drawn as the near or the middle model further off than this (#ranges)
  AGAIN = 8; // metres he goes before it is asked again which shapes lie near
const grainOf = k => fract(fract(dot(screenCoordinate.xy.add(k), vec2(0.06711056, 0.00583715))).mul(52.9829189));

const BASE = mountain.maps.base ? ` + ${wgsl(mountain.maps.base)}` : '';
/** The game's own ground (cubic B-spline over the 2 m map), so banked snow meets it exactly. */
const underFn = wgslFn(!maps ? nearby('stoneGround', BASE) : `fn stoneGround(p: vec2<f32>, tex: texture_2d<f32>, sm: sampler, area: vec4<f32>) -> vec3<f32> {
  let q = clamp((p - area.xy) * 0.5 - 0.5, vec2<f32>(1.0), vec2<f32>(textureDimensions(tex) / 68u * 64u) - 3.0); let i = vec2<i32>(floor(q)); let f = q - floor(q);
  let tile = (i >> vec2<u32>(6u)) * 68; let k = tile + (i & vec2<i32>(63)); let low = stoneTwo(tex, tile + vec2<i32>(67, 0)) / 16.0${BASE}; let unit = stoneTwo(tex, tile + vec2<i32>(67, 1)) / 1048560.0; // see Ground.pack
  let s = 1.0 - f; let wa = s * s * s / 6.0; let wb = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0; let wc = (3.0 * s * s * s - 6.0 * s * s + 4.0) / 6.0; let wd = f * f * f / 6.0;
  let da = -0.5 * s * s; let db = 1.5 * f * f - 2.0 * f; let dc = -1.5 * s * s + 2.0 * s; let dd = 0.5 * f * f;
  let wx = vec4<f32>(wa.x, wb.x, wc.x, wd.x); let dx = vec4<f32>(da.x, db.x, dc.x, dd.x); let wy = vec4<f32>(wa.y, wb.y, wc.y, wd.y); let dy = vec4<f32>(da.y, db.y, dc.y, dd.y); var o = vec3<f32>(0.0);
  let one = 1.0 / vec2<f32>(textureDimensions(tex)); let at = vec2<f32>(k) + 1.0;
  for (var r = 0; r < 4; r += 2) { let a = stoneFour(tex, sm, (at + vec2<f32>(0.0, f32(r))) * one); let b = stoneFour(tex, sm, (at + vec2<f32>(2.0, f32(r))) * one);
    let g = vec4<f32>(a.wz, b.wz); let h = vec4<f32>(a.xy, b.xy); let rows = vec2<f32>(dot(g, wx), dot(h, wx)); let y = vec2<f32>(wy[r], wy[r + 1]);
    o += vec3<f32>(dot(rows, y), dot(vec2<f32>(dot(g, dx), dot(h, dx)), y) * 0.5, dot(rows, vec2<f32>(dy[r], dy[r + 1])) * 0.5); }
  return vec3<f32>(low + o.x * unit, o.yz * unit);
}
fn stoneFour(tex: texture_2d<f32>, sm: sampler, uv: vec2<f32>) -> vec4<f32> { return ${gathered('tex', 'sm', 'uv')}; }
fn stoneTwo(tex: texture_2d<f32>, q: vec2<i32>) -> f32 { let v = textureLoad(tex, q, 0); return ${number('v')}; }`);

/** One shape as a mesh. part: x how well snow lies here, or for the banked snow how far out (0 to 1); y 0 rock, 1 banked snow; z, w place on the map. */
function model(S, k, grid, bank) {
  const P = [],
    K = [],
    I = [],
    n = grid + 1,
    step = S.m / grid,
    size = S.size,
    lies = (i, j) => {
      const x = Math.min(Math.floor((i / grid) * size), size - 1),
        y = Math.min(Math.floor((j / grid) * size), size - 1);
      return S.map[(k * size * size + y * size + x) * 4 + 3] / 255;
    };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      P.push(...S.point(k, i * step, j * step));
      K.push(lies(i, j), 0, i / grid, j / grid);
    }
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const a = j * n + i,
        b = a + 1,
        c = a + n,
        d = c + 1,
        x = i + 0.5 - grid / 2,
        z = j + 0.5 - grid / 2;
      // The square is folded along its diagonals: the cut through a cell must follow the fold.
      if (x * z > 0) I.push(a, c, b, b, c, d);
      else I.push(a, c, d, a, d, b);
    }
  if (bank) {
    const first = P.length / 3,
      around = bank * 4;
    for (let r = 0; r <= bank; r++)
      for (let i = 0; i < around; i++) {
        const a = (i / around) * 2 * Math.PI;
        P.push(Math.cos(a), 0, Math.sin(a));
        K.push(r / bank, 1, 0, 0);
      }
    for (let r = 0; r < bank; r++)
      for (let i = 0; i < around; i++) {
        const a = first + r * around + i,
          b = first + r * around + ((i + 1) % around);
        I.push(a, b, a + around, b, b + around, a + around);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(K, 4));
  g.setIndex(I);
  return g;
}

export class Stones {
  group = new THREE.Group();
  planes = uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4()));
  eye = uniform(new THREE.Vector3());
  first = uniform(0, 'uint');
  center = uniform(new THREE.Vector3());
  reach = uniform(200);
  least = uniform(0);
  /** data: a StoneField. The ground must already be carved (StoneField.carve).
      cover: the game's cover map, for how much sky a stone sees. */
  constructor(terrain, ground, data, cover) {
    this.t = terrain;
    this.field = data;
    this.ground = ground;
    const { n, at, form, shapes } = this.field,
      SHAPES = (this.kinds = shapes.n),
      LISTS = SHAPES * 4;
    if (!n) return;
    this.field.settle(ground, cover);
    this.at = new THREE.StorageBufferAttribute(at, 4);
    this.form = new THREE.StorageBufferAttribute(form, 4);
    const models = GRID.map((g, l) => Array.from({ length: SHAPES }, (_, k) => model(shapes, k, g, [10, 5, 0, 0][l]))),
      args = new Uint32Array(LISTS * 5);
    models.forEach((m, l) => m.forEach((g, k) => (args[(l * SHAPES + k) * 5] = g.index.count)));
    this.args = new THREE.IndirectStorageBufferAttribute(args, 1);
    this.lists = [...ROOM, CASTS].map(r => new THREE.StorageBufferAttribute(new Uint32Array(r * SHAPES), 1));
    this.#pick();
    this.rock = this.#scan();
    this.skin = this.#skin(shapes);
    this.casters = [];
    const materials = [0, 1, 2, 3].map(l => this.#material(l));
    for (let l = 0; l < 4; l++)
      for (let k = 0; k < SHAPES; k++) {
        const g = models[l][k].clone();
        g.setIndirect(this.args, (l * SHAPES + k) * 20);
        const m = new THREE.Mesh(g, materials[l]);
        m.frustumCulled = false;
        m.userData.shape = k;
        m.matrixAutoUpdate = false;
        if (l < 2) this.close[l].push(m);
        if (l === 3) {
          m.visible = false;
          m.userData.cast = true;
          materials[3].userData.cast = materials[3];
          this.casters.push(m);
        } else this.group.add(m);
      }
  }
  close = [[], []]; // the near and the middle model of every shape
  ready = false; // true behind the loading screen: there all are shown, so that their programs are made
  /** Which shapes lie near: 24 meshes are handed to the chip in every picture, and mostly there is no such stone. */
  #near(p) {
    if (this.ready || (this.was && this.was.distanceToSquared(p) < AGAIN ** 2)) return;
    this.was = (this.was ?? new THREE.Vector3()).copy(p);
    this.close.forEach((meshes, l) => {
      const any = this.field.around(p.x, p.z, NEARLY[l] + AGAIN);
      for (const m of meshes) m.visible = !!((any >> m.userData.shape) & 1);
    });
  }
  /** The maps of all shapes: direction of the surface, open sky, where snow lies. */
  #skin(S) {
    const t = maps ? new THREE.DataArrayTexture(S.map, S.size, S.size, S.n) : new THREE.DataArrayTexture(halved(S.map, S.size, S.size * S.n, 4), S.size / 2, S.size / 2, S.n);
    Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, colorSpace: THREE.NoColorSpace, needsUpdate: true });
    // Once the graphics chip has it, the copy in main memory (13 MB) can go.
    t.onUpdate = () => {
      t.onUpdate = null;
      t.image.data = S.map = null;
      slim.pack(t);
    };
    return slim.take(t);
  }
  /** The project's own scan of broken rock, at half size: that is all a block needs, and it saves 16 MB. */
  #scan() {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const t = new THREE.CanvasTexture(c);
    Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, flipY: false, colorSpace: THREE.NoColorSpace, anisotropy: 4 });
    const x = c.getContext('2d');
    x.fillStyle = '#808080';
    x.fillRect(0, 0, 1024, 1024);
    bringPicture('/scan/rock.webp', at => new THREE.ImageLoader().loadAsync(at)).then(img => {
      x.drawImage(img, 0, 0, 1024, 1024);
      t.needsUpdate = true;
    });
    return t;
  }
  #read(k) {
    return {
      A: storage(this.at, 'vec4', this.field.n).toReadOnly().element(k),
      F: storage(this.form, 'vec4', this.field.n).toReadOnly().element(k),
    };
  }
  /** Where the three models hand over, and where the stone is gone. Every stone has its own distances, so no ring ever shows. */
  static #ranges(A, F) {
    const own = fract(sin(dot(A.xz, vec2(12.9898, 78.233))).mul(43758.5453)),
      size = sqrt(F.x.mul(F.y)),
      kind = floor(F.w.div(256)).mod(4);
    // A block on a cliff goes earlier than a lone boulder in the snow: the painted cliff already shows it.
    const reach = min(size.mul(kind.equal(1).select(float(165), float(330))), FARTHEST);
    return vec3(size.mul(2.5).add(4).min(15), size.mul(16).add(8).min(110), reach).mul(own.mul(0.36).add(0.82));
  }
  #pick() {
    const SHAPES = this.kinds,
      LISTS = SHAPES * 4;
    const args = storage(this.args, 'uint', LISTS * 5).toAtomic(),
      lists = [...ROOM, CASTS].map((r, l) => storage(this.lists[l], 'uint', r * SHAPES));
    const put = (l, k, id) => {
      const slot = atomicAdd(args.element(k.add(l * SHAPES).mul(5).add(1)), uint(1)).toVar(),
        room = l > 2 ? CASTS : ROOM[l];
      If(slot.lessThan(room), () => {
        lists[l].element(k.mul(room).add(slot)).assign(id);
      });
    };
    this.zero = Fn(() => {
      atomicStore(args.element(instanceIndex.mul(5).add(1)), uint(0));
    })().compute(SHAPES * 3);
    this.pick = Fn(() => {
      const id = instanceIndex.add(this.first).toVar(),
        { A, F } = this.#read(id),
        a = A.toVar(),
        d = length(a.xyz.sub(this.eye)).toVar();
      If(d.greaterThan(FARTHEST * 1.2), () => {
        Return();
      });
      const f = F.toVar(),
        R = Stones.#ranges(a, f).toVar();
      If(d.greaterThan(R.z), () => {
        Return();
      });
      const h = min(f.z, f.x).mul(0.5),
        c = a.xyz.sub(vec3(0, h, 0)),
        r = f.x.mul(0.62).add(f.y.mul(0.5)).add(h).add(0.5),
        inside = float(1).toVar();
      for (let i = 0; i < 4; i++) {
        const p = this.planes.element(i);
        inside.mulAssign(step(r.negate(), dot(p.xyz, c).add(p.w)));
      }
      If(inside.lessThan(0.5), () => {
        Return();
      });
      const k = uint(floor(f.w.div(1024)).mod(256).mod(SHAPES)).toVar();
      If(d.lessThan(R.x.mul(1 + BAND)), () => put(0, k, id));
      If(d.greaterThan(R.x).and(d.lessThan(R.y.mul(1 + BAND))), () => put(1, k, id));
      If(d.greaterThan(R.y), () => put(2, k, id));
    })().compute(this.field.n);
    const room = instanceIndex.div(SHAPES);
    this.clamp = Fn(() => {
      atomicMin(
        args.element(instanceIndex.mul(5).add(1)),
        room.equal(0).select(uint(ROOM[0]), room.equal(1).select(uint(ROOM[1]), room.equal(2).select(uint(ROOM[2]), uint(CASTS)))),
      );
    })().compute(LISTS);
    this.zeroCast = Fn(() => {
      atomicStore(args.element(instanceIndex.add(SHAPES * 3).mul(5).add(1)), uint(0));
    })().compute(SHAPES);
    this.pickCast = Fn(() => {
      const id = instanceIndex.add(this.first).toVar(),
        { A, F } = this.#read(id),
        a = A.toVar();
      If(length(a.xz.sub(this.center.xz)).greaterThan(this.reach), () => {
        Return();
      });
      const f = F.toVar();
      If(f.x.lessThan(this.least), () => {
        Return();
      });
      put(3, uint(floor(f.w.div(1024)).mod(256).mod(SHAPES)).toVar(), id);
    })().compute(this.field.n);
  }
  #material(level) {
    const t = this.t,
      SHAPES = this.kinds,
      cast = level === 3,
      room = cast ? CASTS : ROOM[level],
      which = ownUniform(0, 'uint').onObjectUpdate(({ object }) => object.userData.shape),
      id = storage(this.lists[level], 'uint', room * SHAPES)
        .toReadOnly()
        .element(instanceIndex.add(which.mul(room))),
      { A, F } = this.#read(id),
      turn = A.w.mod(256).mul(Math.PI / 128),
      open = varying(floor(A.w.div(256)).mod(256).div(255)),
      c = cos(turn),
      s = sin(turn),
      rot = v => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.z.mul(c).add(v.x.mul(s))),
      part = attribute('part', 'vec4'),
      p = positionGeometry,
      lean = floor(F.w.div(262144)).mul(0.0625),
      own = fract(floor(F.w.div(1024)).mod(256).mul(0.381966)),
      // Some stones carry snow, about a third are swept nearly bare.
      load = smoothstep(0.15, 0.95, fract(own.mul(7.31))),
      size = sqrt(F.x.mul(F.y)),
      lift = level < 2 ? smoothstep(0.35, 0.9, part.x).mul(load).mul(size.mul(0.014).min(0.05)) : float(0),
      whole = rot(vec3(p.x.mul(F.x), p.y.mul(F.z).sub(p.z.mul(F.y).mul(lean)).add(lift), p.z.mul(F.y))).add(A.xyz),
      // What stands lower than this over the snow goes under it: no splinters round a stone (StoneField.cut).
      trim = floor(A.w.div(65536)).div(100),
      down = () => {
        const at = whole.toVar(),
          d = at.y.sub(underFn({ p: at.xz, tex: texture(t.heightTex), sm: sampler(t.exact), area: t.area, eye: t.eye }).x);
        at.y.subAssign(trim.mul(smoothstep(trim, trim.mul(2.5).add(0.001), d).oneMinus()));
        return at;
      },
      m = new THREE.MeshBasicNodeMaterial({ fog: false, side: cast ? THREE.DoubleSide : THREE.FrontSide });
    if (cast) {
      m.positionNode = whole;
      // Straight out, not through colorNode: that cuts everything below zero, and what stands beyond the camera would shade itself.
      m.fragmentNode = vec4(t.castDepth(positionWorld), 0, 0, 1);
      return m;
    }
    const near = varyingProperty('vec3', 'vStoneAt'),
      box = varying(vec4(F.xyz, lean)),
      cs = varying(vec2(c, s)),
      spot = varying(part),
      carry = varying(load),
      free = varying(step(0.5, abs(floor(F.w.div(256)).mod(4).sub(1)))), // a piece of a cliff keeps the plain colour of the wall
      bankN = varyingProperty('vec4', 'vStoneBank'); // and how high it lies over the ground
    const banked = () => {
      // Snow banked against the uphill and the sheltered side, dying out into the ground. The other sides stay open: there the ground itself
      // has the shallow hollow of sun and wind (StoneField.carve).
      const kind = floor(F.w.div(256)).mod(4),
        out = rot(vec3(p.x.mul(F.x), 0, p.z.mul(F.y))).xz.mul(mix(0.22, 0.85, part.x)),
        under = o => underFn({ p: A.xz.add(o), tex: texture(t.heightTex), sm: sampler(t.exact), area: t.area, eye: t.eye }),
        mid = under(vec2(0)).toVar(),
        steep = length(mid.yz),
        up = mid.yz.div(max(steep, 0.02)),
        lee = vec2(-0.6, -0.8),
        rise = o => {
          const l = vec2(o.x.mul(c).add(o.y.mul(s)).div(F.x), o.y.mul(c).sub(o.x.mul(s)).div(F.y)),
            e = length(l).sub(0.22).div(0.6),
            dir = o.div(max(length(o), 0.01)),
            wob = t.noiseAt(vec3(A.x.add(o.x), own.mul(50), A.z.add(o.y)).div(size.mul(0.35).add(0.25))),
            side = dot(dir, up).mul(steep.mul(2.2).min(1)).add(dot(dir, lee).mul(0.3)).add(wob.sub(0.5).mul(1.1)),
            // Highest at the foot of the stone; inside its outline it never climbs, or it would swallow a low stone.
            wall = smoothstep(1, 0.4, e).mul(smoothstep(-0.1, 0.4, e).mul(0.6).add(0.4)).pow(1.4).mul(smoothstep(-0.05, 0.9, side));
          // Below the ground wherever there is no bank, so no rim ever shows.
          return wall.mul(A.y.sub(mid.x).max(0).mul(0.34).min(size.mul(0.11)).min(0.45)).mul(wob.mul(0.7).add(0.65)).sub(0.035);
        },
        step1 = size.mul(0.04).add(0.02),
        g0 = under(out).toVar(),
        h0 = rise(out).toVar(),
        hx = rise(out.add(vec2(step1, 0))).sub(h0).div(step1),
        hz = rise(out.add(vec2(0, step1))).sub(h0).div(step1),
        // None on a cliff, nor on ground too steep to hold it.
        none = step(1.1, steep).add(step(0.5, kind).mul(step(kind, 1.5))).min(1);
      // Where it thins out it takes the direction of the ground itself, so its border cannot be seen.
      const over = h0.div(size.mul(0.06).add(0.04)).toVar(),
        part2 = smoothstep(0, 1, over);
      bankN.assign(vec4(normalize(vec3(g0.y.add(hx.mul(part2)).negate(), 1, g0.z.add(hz.mul(part2)).negate())), over));
      return vec3(A.x.add(out.x), g0.x.add(h0).sub(none.mul(30)), A.z.add(out.y));
    };
    m.positionNode = Fn(() => {
      if (level > 1) {
        const at = whole.toVar();
        near.assign(at.sub(A.xyz));
        return at;
      }
      const at = vec3(0).toVar();
      // The stone and its bank are two sets of corners, and each only asks the ground what it needs itself.
      If(part.y.lessThan(0.5), () => {
        at.assign(down());
        bankN.assign(vec4(0, 1, 0, 1)); // not used, but never empty: it is made one long in the picture
      }).Else(() => {
        at.assign(banked());
      });
      near.assign(at.sub(A.xyz));
      return at;
    })();
    const d = length(A.xyz.sub(this.eye)),
      R = Stones.#ranges(A, F),
      from = level ? (level > 1 ? R.y : R.x) : float(0),
      to = level > 1 ? R.z : level ? R.y : R.x,
      come = varying(level ? smoothstep(from, from.mul(1 + BAND), d) : float(1)),
      go = varying(level > 1 ? smoothstep(R.z.mul(0.74), R.z, d) : smoothstep(to, to.mul(1 + BAND), d)),
      look = varying(vec3(F.w.mod(32).div(31), floor(F.w.div(32)).mod(8).div(7), own));
    m.colorNode = Fn(() => {
      const grain = grainOf(t.tick.mul(5.588)).toVar(),
        bank = level < 2 ? step(0.5, spot.y).toVar() : float(0);
      // Two models share the pixels between them: what one leaves out the other draws. Banked snow melts into the ground the same way.
      const here = level < 2 ? null : g => (level ? g.lessThan(come).and(g.greaterThanEqual(go)) : g.greaterThanEqual(go));
      if (level > 1) Discard(looks.many ? seen((way, turn) => here(fract(grain.add(turn)))).many.lessThan(1) : here(grain).not());
      else {
        const thin = bankN.w.mul(t.noiseAt(positionWorld.div(0.5)).add(0.5)).toVar(), // nothing at all where it meets the ground
          rim = smoothstep(0.46, 0.62, spot.x); // against the rock a clean ragged edge, only the outer rim melts away
        const lies = g => thin.greaterThanEqual(mix(float(0.05), g.mul(1.5), rim)); // changes slowly from point to point: only the chance differs from look to look
        Discard(bank.greaterThan(0.5).and(looks.many ? seen((way, turn) => bank.lessThan(0.5).or(lies(fract(grain.add(turn))))).many.lessThan(1) : lies(grain).not()));
      }
      const map = texture(this.skin, spot.zw).depth(which).toVar(),
        st = map.xy.sub(0.5).mul(4),
        qq = dot(st, st),
        ny = float(1).sub(qq).div(qq.add(1)),
        o = vec3(st.x.mul(ny.add(1)), ny, st.y.mul(ny.add(1))).div(vec3(box.x, box.z, box.y)),
        l = vec3(o.x, o.y, o.z.add(o.y.mul(box.w))),
        n0 = normalize(vec3(l.x.mul(cs.x).sub(l.z.mul(cs.y)), l.y, l.z.mul(cs.x).add(l.x.mul(cs.y)))).toVar(),
        n = n0.toVar(),
        w = near.add(look.z.mul(91)),
        tone = float(0.5).toVar(),
        fine = t.noiseAt(w.div(0.09)).toVar(),
        big = t.noiseAt(w.div(1.3)).toVar(),
        mid = t.noiseAt(w.div(0.37).add(9)).toVar();
      if (level < 2) {
        // Grain from the scan of real rock, laid on from three sides so it never stretches.
        const pw = n0.abs().pow(4).toVar(),
          sum = pw.x.add(pw.y).add(pw.z),
          q = vec3(0).toVar(),
          tint = float(0).toVar(),
          lay = (k, uv, u, v) => {
            const a = texture(this.rock, uv.div(1.9).add(look.z.mul(7))).toVar(),
              e = a.xy.sub(0.502).mul(8).toVar();
            if (!level) {
              const b = texture(this.rock, uv.div(0.61).add(0.37)).toVar();
              e.addAssign(b.xy.sub(0.502).mul(6));
              a.z.assign(a.z.mul(0.55).add(b.z.mul(0.45)));
            }
            q.addAssign(u.mul(e.x).add(v.mul(e.y)).mul(k));
            tint.addAssign(a.z.mul(k));
          };
        lay(pw.x.div(sum), near.zy, vec3(0, 0, 1), vec3(0, 1, 0));
        lay(pw.y.div(sum), near.xz, vec3(1, 0, 0), vec3(0, 0, 1));
        lay(pw.z.div(sum), near.xy, vec3(1, 0, 0), vec3(0, 1, 0));
        tone.assign(tint);
        n.assign(normalize(n0.sub(q.sub(n0.mul(dot(q, n0))).mul(level ? 0.3 : 0.38))));
      }
      // Snow: where the shape holds it, more on the sheltered side, off the windward one. Ragged at the edge, down to the grain of the rock.
      const hold = map.w
          .add(dot(n0, vec3(-0.12, 0, -0.16)))
          .add(big.sub(0.5).mul(0.45))
          .add(mid.sub(0.5).mul(0.3))
          .add(fine.sub(0.5).mul(level > 1 ? 0 : 0.22))
          .add(tone.sub(0.5).mul(-0.25)),
        bar = mix(float(0.76), float(0.3), carry),
        dust = max(smoothstep(bar, bar.add(0.13), hold), bank).toVar();
      // Rock colour measured on photographs of this very ground (docs/ROCK.md): warm grey, twice as light in one place as in another.
      const light0 = mix(float(0.62), float(1.3), look.x.mul(0.6).add(big.mul(0.55)).sub(0.08).clamp(0, 1)),
        rust = smoothstep(0.56, 0.74, t.noiseAt(w.div(0.8).add(31)).mul(0.7).add(mid.mul(0.3)).add(look.y.sub(0.5).mul(0.12))),
        lichen = smoothstep(0.5, 0.62, t.noiseAt(w.div(0.7).add(57)).mul(0.4).add(t.noiseAt(w.div(0.045)).mul(0.2)).add(fine.mul(0.3)).add(tone.oneMinus().mul(0.1)).add(n0.y.mul(0.03))),
        stone = mix(mix(vec3(0.13, 0.108, 0.082), vec3(0.142, 0.088, 0.052), rust.mul(mix(0.25, 0.6, free))), vec3(0.05, 0.047, 0.041), lichen.mul(0.4))
          .mul(light0)
          .mul(mix(1, 0.66, free)) // loose stones are weathered and far darker than the living rock: measured on three photographs
          .mul(tone.sub(0.5).mul(1.3).add(1).clamp(0.4, 1.5))
          .mul(1),
        pale = mix(vec3(0.88, 0.905, 0.94), vec3(0.94, 0.95, 0.96), big),
        albedo = mix(stone, pale, dust);
      const bumps = vec3(mid.sub(0.5), 0, fine.sub(0.5)).mul(0.16);
      n.assign(normalize(mix(n, normalize(n0.add(vec3(0, 0.55, 0)).add(bumps)), dust)));
      if (level < 2) n.assign(normalize(mix(n, normalize(bankN.xyz.add(bumps.mul(0.15))), bank)));
      // Baked darkness of hollows and cracks: only for light that comes from all sides, never for the sun.
      const dim = mix(map.z.max(0.45), float(1), bank).toVar(),
        wide = open.mul(open).mul(1.08).min(1),
        up = n.y.mul(0.5).add(0.5),
        // The snow all round throws seven tenths of the sky's light back up: a side face in the shade is far from black.
        relief = dot(n.sub(n0), t.skyDir).mul(0.8).clamp(-0.35, 0.35).add(1),
        around = t.skyLight(n).mul(relief).add(t.skyLight(vec3(0, 1, 0)).mul(up.oneMinus()).mul(0.7)).mul(wide).mul(dim).toVar();
      // The same light as on the snow round it, down to how much sky the mountains leave open.
      // All of it per pixel: most stones cover fewer pixels than they have corners.
      const day = t.sunlit(positionWorld.xz).toVar(), // is the snow round it in the sun?
        sun = day.mul(level > 1 ? t.castFor(positionWorld.add(t.sunDir.mul(0.6)), positionWorld) : t.cast(positionWorld)),
        lamp = t.lampOnThing(positionWorld, n),
        light = t.sunColor
          .mul(sun)
          .mul(max(dot(n, t.sunDir), 0))
          .mul(dust.oneMinus().mul(-0.36).add(1)) // broken rock shades itself, as on the walls
          .add(around)
          .add(t.sunColor.mul(mix(0.015, 0.2, day)).mul(n.y.mul(-0.5).add(0.6)).mul(dim)) // bright snow lights the shaded side from below
          .add(lamp);
      if (level > 1) return vec4(t.haze(albedo.mul(light), positionWorld), 1);
      // Snow gets the very light the ground gives its own snow (mat.colorNode in terrain-view.js), or the drift shows as a patch.
      const wn = normalize(mix(n, bankN.xyz, bank)),
        nl = dot(n, t.sunDir),
        wrap = vec3(0.075, 0.065, 0.06),
        shine = sun.mul(t.cloudShade(positionWorld.xz, length(positionWorld.sub(cameraPosition)))).mul(smoothstep(-0.02, 0.06, dot(wn, t.sunDir))).toVar(),
        view = normalize(cameraPosition.sub(positionWorld)),
        toward = max(dot(view, t.sunDir).negate(), 0),
        graze = float(1).sub(max(dot(n, view), 0)),
        glow = toward.pow(3).mul(graze.pow(3)).mul(0.34).add(toward.pow(12).mul(graze.pow(2)).mul(0.3)),
        bounce = mix(t.sunColor, vec3(0.58, 0.92, 1.4).mul(dot(t.sunColor, vec3(0.3, 0.5, 0.2))), 0.94)
          .mul(0.1)
          .mul(n.y.mul(-0.5).add(0.62))
          .mul(shine.mul(0.8).add(0.2)),
        ownPale = mix(vec3(0.88, 0.905, 0.94), vec3(0.94, 0.95, 0.96), t.noiseAt(positionWorld.div(13).add(5))),
        snow = ownPale
          .mul(t.sunColor.mul(shine).mul(max(nl.add(wrap).div(wrap.add(1)), 0).add(glow)).add(t.skyLight(n).mul(wide).mul(dim)).add(bounce).add(lamp));
      return vec4(t.haze(mix(albedo.mul(light), snow, dust), positionWorld), 1);
    })();
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    return m;
  }
  /** Stones lie sorted from north to south, so only the strip within reach is looked at. */
  #strip(z, reach, pass) {
    const { north, across, cells } = this.field,
      row = v => Math.min(Math.max(Math.floor((v - north) / 32), 0), cells / across) * across,
      a = this.field.start[row(z - reach)],
      b = this.field.start[Math.min(row(z + reach) + across, cells)];
    this.first.value = a;
    pass.count = Math.max(b - a, 1);
  }
  /** Once a frame: which stones are in view, and as which model. */
  choose(renderer, cam) {
    if (!this.field.n || !this.group.visible) return;
    const f = (this.f ??= new THREE.Frustum()),
      m = (this.m ??= new THREE.Matrix4());
    f.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), renderer.coordinateSystem, cam.reversedDepth);
    for (let i = 0; i < 4; i++) {
      const p = f.planes[i];
      this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
    this.eye.value.copy(cam.position);
    this.#near(cam.position);
    this.#strip(cam.position.z, FARTHEST, this.pick);
    renderer.compute((this.steps ??= [this.zero, this.pick, this.clamp])); // one pass for all three
  }
  /** Stones for one shadow picture, called by the resort while it draws the sun's view. half: half its width in metres. */
  cast(renderer, at, half) {
    if (!this.field.n) return;
    this.center.value.copy(at);
    this.reach.value = half * 1.5;
    this.least.value = half > 400 ? 4.5 : half > 50 ? 0.7 : 0.2;
    this.#strip(at.z, half * 1.5, this.pickCast);
    renderer.compute((this.castSteps ??= [this.zeroCast, this.pickCast, this.clamp]));
    for (const m of this.casters) m.visible = this.group.visible;
  }
  /** See StoneField.hit. */
  hit(p, v, r) {
    return this.field.hit(p, v, r);
  }
}
