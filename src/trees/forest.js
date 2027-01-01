import { WIND } from '../wobble/noise.js';
import { footOf } from './foot.js';
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, clamp, Return, Discard, wgslFn, storage, instanceIndex, positionGeometry, attribute, varying,
  positionWorld, cameraPosition, texture, vec2, vec3, vec4, float, uint, sin, cos, atan, asin, mix, smoothstep, step, normalize,
  dot, cross, length, max, min, abs, floor, fract, sqrt, pow, exp, log2, mrt, screenCoordinate, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, vertexIndex, atomicAdd, atomicStore, atomicLoad, mat3, mat4, output, bool,
} from 'three/tsl';
import { uniform, uniformArray } from '../shared.js';
import { Fall } from './fall.js';
import { Litter } from './litter.js';
import { kinds, boughs, records, size as unit, shapes, leaf, form, barks, spines, KNOTS, thorns } from './library.js';
import { ROWS, PACK, SPAN } from './needles.js';
import { graphics, maps } from '../graphics.js';
import { slim } from '../slim.js';
import { above0, looks, seen } from '../looks.js';
// A forest of any size, chosen and drawn by the graphics chip. A tree is a trunk and up to 250 boughs out of a small library, and each
// bough picks its own detail by its own distance: twigs and rounded snow at arm's length, one bent sheet at 40 m. Beyond that the whole tree is a
// picture taken of the very same model at start-up, with surface direction and depth kept, so it answers to the same sun and turns without a jump.
// Is a tree top behind the mountain? Twelve looks along the line of sight, closer together near the eye. The ground must stand clearly above the line, the more
// so further out, where it is drawn coarser: a tree is dropped only when nobody could see it, so nothing pops at a ridge.
// tex: the lowest ground of every 8 m (Ground.low), so it never hides too much, and the looks of many trees lie close together in memory.
const behindFn = wgslFn(`fn behind(eye: vec3<f32>, top: vec3<f32>, tex: texture_2d<f32>, area: vec4<f32>) -> f32 {
  let way = top - eye; let d = length(way.xz); let size = vec2<i32>(textureDimensions(tex)) - 1;
  for (var k = 0; k < 12; k++) {
    let f = pow((f32(k) + 0.5) / 12.0, 1.6); if (d * (1.0 - f) < 12.0) { break; }
    let p = eye + way * f; let i = clamp(vec2<i32>((p.xz - area.xy) / ${maps ? 8 : 16}.0), vec2<i32>(0), size);
    if (textureLoad(tex, i, 0).r > p.y + 3.0 + 0.008 * d * f) { return 1.0; }
  }
  return 0.0;
}`);
const TAU = Math.PI * 2,
  NB = boughs.length,
  NK = kinds.length,
  LODS = 5,
  CAP = [96, 512, 1536, 4096, 6144],
  TCAP = [16, 32, 96, 192, 320],
  CAPS = CAP.reduce((a, b) => a + b),
  TCAPS = TCAP.reduce((a, b) => a + b),
  BINS = (NB * 3 + NK) * LODS,
  LIST = NB * 3 * CAPS + NK * TCAPS,
  NEAR = BINS, CARD = BINS + 1, CAST = BINS + 2,
  // The boughs next to the eye carry real needles (needles.js). CLOSE: such boughs, SHEET: their twigs in view, PACKS and CRUMBS: packs of needles and of snow
  // to draw, WISH: packs there would be if nobody counted, WISHED: the same in the picture before. When it is too many, real needles
  // reach less far (the first four numbers of `pages`), so what is a little further keeps its full picture instead of going bare.
  CLOSE = BINS + 3, SHEET = BINS + 4, PACKS = BINS + 5, CRUMBS = BINS + 6, WISH = BINS + 7, WISHED = BINS + 8, TALLY = BINS + 9,
  NEEDLES = 3.6, // metres: no bough further off has a twig with real needles
  CLOSE_MAX = 192, SHEET_MAX = 3072, PACKS_MAX = 4096, CRUMBS_MAX = 1536, MOST = 192, // MOST: twigs a bough may have
  CLOSE_AT = LIST, PACKS_AT = LIST + CLOSE_MAX, CRUMBS_AT = PACKS_AT + PACKS_MAX, WHOLE = CRUMBS_AT + CRUMBS_MAX,
  PAGE = 14, // four-number entries a twig in view takes
  NEAR_MAX = 512,
  EDGE = [0, 2.31, 6.18, 13.1, 28, 1e6], // metres at which a bough has taken its next, plainer shape. A quarter further looks the same and costs about 0.5 ms
  MELT = 0.054, // over this share of that distance both shapes are drawn and melt into each other. Twice as long looks the same, and one bough in four is drawn twice
  CARDS = 200000,
  REACH = 5200, // metres, for the tallest. A tree is drawn until it is two dots tall: 400 times its height, never less than 2560 m. Dark forest ground must never lie there without its trees
  WIDER = 1.8, // so much wider is the second look round for how thick the forest stands
  TUFT = { at: vec2(0.8144, 0.482), size: vec2(0.025, 0.13), often: vec2(5.6, 3.2) }, // where in the picture of the twigs a bough is thick with needles, and how many of that go into a metre
  BARK = vec3(1.18, 0.98, 0.69), // the colour of old bark, at brightness 1 (GREY)
  reachOf = h => h.mul(400).clamp(2560, REACH),
  BAND = 7, // metres over which a whole tree melts into its picture: drawn twice as well
  SIDES = 12,
  RISES = [0.03, 0.62],
  TW = [64, 96, 128][maps], TH = 2 * TW,
  PILES = Math.ceil((NK * RISES.length * 256) / 8192), PILE = Math.ceil(NK / PILES), // kinds lie on the sheet in piles side by side: no picture may be higher than 8192 dots
  SPOTS = 31, // so many brushed trees are remembered at once (a bough names its own in five bits, 0 is none)
  LADEN = 0.85, // the same where the snow of wobble-fx lies (lying.js)
  leafDots = maps ? vec2(4096, 2048) : vec2(2048, 1024),
  GREY = vec3(0.3, 0.55, 0.15),
  NEEDLE = 0.1, // in the pictures of far trees needles have at least this much loose snow, and wood none: so one can tell them apart, however bent the trunk
  FULL = 0.3; // snow load of the trees in the pictures. A tree that carries less loses some of it, clump by clump.
const grainOf = (k, wide = 1) => fract(fract(dot((wide > 1 ? floor(screenCoordinate.xy.div(wide)) : screenCoordinate.xy).add(k), vec2(0.06711056, 0.00583715))).mul(52.9829189)); // wide: so many points share a lot
const turn = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const spin = (a, v) => {
  const c = cos(a), s = sin(a);
  return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
};
// How much sun is left after its way through the tree's own crown, and how open the place is to the sky. p in metres of the model.
const inside = wgslFn(`fn inside(p: vec3<f32>, l: vec3<f32>, size: vec4<f32>, shape: vec2<f32>, sun: f32) -> vec2<f32> {
  let span = max(size.x - size.w, 0.5); var o = 0.0; let s = size.z * 0.42;
  if (sun > 0.004) { for (var i = 0; i < 5; i++) { let q = p + l * s * (f32(i) + 0.6); let f = (q.y - size.w) / span; let r = size.z * pow(clamp(1.0 - f, 0.0, 1.0), shape.x) + 0.04; o += smoothstep(1.02, 0.62, length(q.xz) / r) * smoothstep(-0.04, 0.03, f); } }
  let f = (p.y - size.w) / span; let r = size.z * pow(clamp(1.0 - f, 0.0, 1.0), shape.x) + 0.08; let e = clamp(length(p.xz) / r, 0.0, 1.0);
  let k = min(shape.y * 1.6, 1.0); return vec2<f32>(exp(-o * s * shape.y), mix(1.0, mix(0.5, 1.0, e * e) * mix(0.82, 1.0, clamp(f * 1.6 + 0.2, 0.0, 1.0)), k));
}`);

/** Which copy of a map to ask four times whether there is a leaf: the middle between how fine it is along and across. The four questions together make good what one alone would miss, and cost a third of reading the map fully each time. Each look takes one whole size, the larger or the smaller by lot (`floor(fine + g)`), never a mix of two: together they are as smooth, for half the work. a, b: from dot to dot, in dots of the map. */
const evenly = (a, b) => log2(dot(a, a).mul(dot(b, b)).max(1)).mul(0.25);
/** It knows nothing of the place it stands in. It is given
    stand   trees   Float32Array, four numbers a tree: x, y of the root, z, height. Trees of one cell stand together in the list (standOf in stand.js sorts them)
            info    Float32Array, four numbers a tree: which kind (number in the library, plus 0 to 0.9 for how closed the stand round it is), width (1 = as drawn), chance (0 to 1, its own), snow it carries (0 to 1)
            cells   { west, north, size, at(x, z) } squares of `size` metres; at() answers [first, last + 1] of the trees in that square, or null
            normal  (x, z, out) which way the ground faces
    air     sun, sky, haze and noise: every entry is named and explained in air.js. Parts a scene does not have may be left out there.
    group   where its meshes go. Call choose(renderer, camera) once a frame before drawing. */
export class Forest {
  lod = uniform(1);
  stay = uniform(1); // how far off a tree keeps its boughs before its picture takes over
  more = 1; // by how much further that may be where few trees stand (src/main.js)
  least = 0; // and how far it reaches in the thickest forest
  zoom = uniform(1);
  planes = uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4()));
  eye = uniform(new THREE.Vector3());
  center = uniform(new THREE.Vector3());
  reach = uniform(290);
  want = 1;
  far = 1; // the furthest he may see them in full, and the least (src/graphics.js)
  thick = 0.6;
  span = 14; // metres: how far a leaning top may wander is a share of this
  before = uniform(0);
  busy = uniform(0);
  swing = uniform(0); // how far the view turned in this frame, in picture dots
  glide = uniform(0); // and how far something one metre away slid past
  shakes = uniformArray(Array.from({ length: 4 }, () => new THREE.Vector4(-1, -1e6, 0, 0)));
  // Where somebody went past close by. spots: the point of his way nearest to the tree, x y z, and how fast he was. passed: which tree, when, how hard, which way.
  spots = uniformArray(Array.from({ length: SPOTS }, () => new THREE.Vector4()));
  passed = uniformArray(Array.from({ length: SPOTS }, () => new THREE.Vector4(-1, -1e6, 0, 0)));
  brushed = uniform(0);
  shedding = [];
  wait = 0;
  constructor({ trees: T, info, cells, normal }, air, group) {
    const n = (this.n = T.length / 4);
    Object.assign(this, { T, I: info, cells, normal, t: air, laden: air.lies?.laden ?? air.weather.trees, full: air.lies ? LADEN : FULL });
    // Trees lie sorted by place, so 64 in a row stand close together. One ball round each block lets the processor skip whole blocks out of view.
    const B = (this.balls = new Float32Array(Math.ceil(n / 64) * 4));
    for (let b = 0; b < B.length / 4; b++) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = b * 64; i < Math.min(b * 64 + 64, n); i++) for (let a = 0; a < 3; a++) {
        const v = T[i * 4 + a], h = T[i * 4 + 3];
        lo[a] = Math.min(lo[a], v - (a === 1 ? 1 : h * 0.4));
        hi[a] = Math.max(hi[a], v + (a === 1 ? h * 1.1 : h * 0.4));
      }
      B.set([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2], b * 4);
    }
    this.blocks = new THREE.StorageBufferAttribute(new Uint32Array(B.length / 4), 1);
    this.trees = new THREE.StorageBufferAttribute(T, 4);
    this.info = new THREE.StorageBufferAttribute(info, 4);
    this.recs = new THREE.StorageBufferAttribute(records, 4);
    this.plan = storage(this.recs, 'vec4', records.length / 4).toReadOnly(); // one for all: asked for twice in a shader it would count as two of the eight lists allowed
    this.kind = uniformArray(kinds.flatMap(k => [
      new THREE.Vector4(k.H, k.first, k.reach, k.foot),
      new THREE.Vector4(k.shape, k.dense, air.lies ? k.r0 : k.dust, k.bark), // with the snow of wobble-fx #dust gives every kind the same: there the third number is how thick the trunk is
      new THREE.Vector4(k.reach * 1.32, k.top * 0.53, k.count, k.top * 0.5),
      new THREE.Vector4(...k.far, k.tone),
    ]));
    this.long = uniformArray(boughs.map(b => b.L));
    this.spine = uniformArray(spines);
    this.book = uniformArray(thorns.book.flatMap(b => [new THREE.Vector4(...b.slice(0, 4)), new THREE.Vector4(...b.slice(4), 0, 0)]));
    this.twig = uniformArray(thorns.twigs.flatMap(t => [new THREE.Vector4(t.at, t.pieces, t.leaves, t.crumbs), new THREE.Vector4(t.z[0], t.z[1], t.half, thorns.names.indexOf(t.name)), new THREE.Vector4(t.reach, 0, 0, 0)]));
    this.real = uniform(0);
    this.calm = uniform(1); // less at speed: what is so near then only streaks past, and single needles are not worth their time
    this.dot = uniform(0.002); // how wide one dot of the picture is, one metre away
    this.#draws();
    this.#pick();
    this.#film();
    this.group = [this.#model(this.leafGeo, true), this.#model(this.solidGeo, false), this.#model(this.farGeo, false, true), this.#card(this.cardGeo, false)];
    this.group.push(this.#needles(), this.#crumbs());
    if (this.t.wells) {
      this.#wells();
      this.litter = new Litter(this.t);
      group.add(...this.litter.meshes);
    }
    this.fall = new Fall(this.t);
    group.add(this.fall.mesh);
    this.caster = this.#card(this.castGeo, true);
    this.caster.visible = false;
    for (const m of [...this.group, this.caster]) {
      m.frustumCulled = false;
      m.userData.noCast = m !== this.caster;
      m.renderOrder = m === this.group[1] ? -0.3 : m === this.group[0] ? -0.2 : m === this.group[2] ? -0.1 : m === this.group[4] || m === this.group[5] ? -0.25 : 0; // solid snow and wood first: they hide needles that then cost nothing
      group.add(m);
    }
  }
  /** Below the snow line of the day trees stand green. */
  #load(I, T) {
    const line = this.t.weather.line;
    return I.w.mul(line.greaterThan(1).select(smoothstep(line.sub(90), line.add(160), T.y), 1)).mul(this.laden);
  }
  /** How much snow lies between the needles of this tree. */
  #dust(K1, I, T, gone) {
    if (this.t.lies) return this.#load(I, T).mul(0.95).clamp(0, 0.85).mul(gone.mul(-0.75).add(1)); // on every kind the same
    return K1.z.mul(this.#load(I, T)).mul(1.7).add(smoothstep(0, 0.2, this.#load(I, T)).mul(0.16)).clamp(0, 0.8).mul(gone.mul(-0.75).add(1));
  }
  /** One long list of draws, each reading its own stretch of the list of chosen boughs. */
  #draws() {
    const args = [], from = [], leafAt = [], near = [], far = [];
    const add = (to, [first, count, corner = 0], bin, start, cap) => {
      if (!count) return;
      to.push(args.length * 4);
      (to.who ??= []).push(bin < NB * 3 * LODS ? Math.floor(bin / (3 * LODS)) * LODS + (bin % LODS) : bin - NB * 2 * LODS); // which bough or trunk, at which level
      from.push(bin, cap);
      args.push(count, 0, first, corner, start);
    };
    this.start = (lib, type, l) => lib < NB ? (lib * 3 + type) * CAPS + CAP.slice(0, l).reduce((a, b) => a + b, 0) : NB * 3 * CAPS + (lib - NB) * TCAPS + TCAP.slice(0, l).reduce((a, b) => a + b, 0);
    for (let l = 0; l < LODS; l++) {
      const solidAt = l < LODS - 1 ? near : far; // close snow and wood never dissolve, so the chip can skip whatever they hide
      boughs.forEach((b, i) => {
        const s = b.lod[l];
        add(leafAt, s.leaf, i * 3 * LODS + l, this.start(i, 0, l), CAP[l]);
        add(solidAt, s.solid, i * 3 * LODS + l, this.start(i, 0, l), CAP[l]);
        add(solidAt, s.snow0, (i * 3 + 1) * LODS + l, this.start(i, 1, l), CAP[l]);
        add(solidAt, s.snow1, (i * 3 + 2) * LODS + l, this.start(i, 2, l), CAP[l]);
      });
      kinds.forEach((k, i) => add(solidAt, k.lod[l].solid, (NB * 3 + i) * LODS + l, this.start(NB + i, 0, l), TCAP[l]));
    }
    const quad = new THREE.PlaneGeometry(2, 2, 1, 2);
    this.cardGeo = quad.clone();
    this.castGeo = quad.clone();
    const cardAt = [], castAt = [];
    add(cardAt, [0, quad.index.count], CARD, 0, CARDS);
    add(castAt, [0, quad.index.count], CAST, 0, CARDS);
    this.needleAt = args.length * 4;
    add([], [0, PACK * 3], PACKS, PACKS_AT, PACKS_MAX);
    this.crumbAt = args.length * 4;
    add([], [0, PACK * 3], CRUMBS, CRUMBS_AT, CRUMBS_MAX);
    this.args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(args), 1);
    this.from = new THREE.StorageBufferAttribute(new Uint32Array(from), 2);
    this.drawn = from.length / 2;
    this.offers = [leafAt, near, far];
    this.uses = kinds.map(k => [...new Set(Array.from({ length: k.count }, (_, b) => records[(k.first + b) * 12 + 8]))]);
    this.wanted = new Uint8Array((NB + NK) * LODS);
    this.leafGeo = shapes().setIndirect(this.args, leafAt);
    this.solidGeo = shapes().setIndirect(this.args, near);
    this.farGeo = shapes().setIndirect(this.args, far);
    this.cardGeo.setIndirect(this.args, cardAt);
    this.castGeo.setIndirect(this.args, castAt);
    this.pages = new THREE.StorageBufferAttribute(new Float32Array(SHEET_MAX * PAGE * 4).fill(1, 0, 1), 4);
    this.table = new THREE.StorageBufferAttribute(thorns.data, 4);
    this.list = new THREE.StorageBufferAttribute(new Uint32Array(WHOLE), 1);
    this.nearList = new THREE.StorageBufferAttribute(new Uint32Array(NEAR_MAX), 1);
    this.cardList = new THREE.StorageBufferAttribute(new Uint32Array(CARDS), 1);
    this.castList = new THREE.StorageBufferAttribute(new Uint32Array(CARDS), 1);
    this.counts = new THREE.StorageBufferAttribute(new Uint32Array(TALLY), 1);
    this.breath = new THREE.StorageBufferAttribute(new Float32Array((NEAR_MAX + CARDS) * 8), 4); // per drawn tree: what the air adds, sun on its place | what the air lets through, lamp light
  }
  /** 1 where a tree crosses the screen fast. The smoothing then has no past to lean on, so twigs get one steady edge instead of a new grain every frame. */
  #rush(d) {
    return smoothstep(1.2, 4.5, this.swing.add(this.glide.div(max(d, 1))));
  }
  /** Distance at which this tree starts to melt into its picture. Every tree has its own, so no ring ever shows. */
  #switch(u, h) {
    // The picture is 256 dots high. It takes over as soon as the tree is no taller than that on the screen: small trees early, tall ones late.
    return this.stay.mul(this.zoom).mul(fract(u.mul(7.31)).mul(12).add(h.mul(3.3).clamp(30, 42))).add(2.5);
  }
  #pick() {
    const { n } = this,
      blocks = storage(this.blocks, 'uint', this.blocks.count).toReadOnly(),
      trees = storage(this.trees, 'vec4', n).toReadOnly(),
      info = storage(this.info, 'vec4', n).toReadOnly(),
      recs = this.plan,
      counts = storage(this.counts, 'uint', TALLY).toAtomic(),
      near = storage(this.nearList, 'uint', NEAR_MAX),
      cards = storage(this.cardList, 'uint', CARDS),
      casts = storage(this.castList, 'uint', CARDS),
      list = storage(this.list, 'uint', WHOLE),
      breath = storage(this.breath, 'vec4', (NEAR_MAX + CARDS) * 2);
    // The air between the eye and a tree, and whether its place lies in the sun: once per tree. Within a tree they hardly differ.
    const breathe = (slot, T) => {
      const wp = T.xyz.add(vec3(0, T.w.mul(0.5), 0)).toVar(), { pass, add } = this.t.hazeOf(wp, this.eye);
      breath.element(slot.mul(2)).assign(vec4(add, this.t.sunlit(T.xz)));
      breath.element(slot.mul(2).add(1)).assign(vec4(pass, this.t.lampAt(T.xz)));
    };
    const seen = (c, r) => {
      const k = float(1).toVar();
      for (let i = 0; i < 4; i++) {
        const p = this.planes.element(i);
        k.mulAssign(step(r.negate(), dot(p.xyz, c).add(p.w)));
      }
      return k.greaterThan(0.5);
    };
    const ease = storage(this.pages, 'vec4', SHEET_MAX * PAGE).element(0);
    this.zero = Fn(() => {
      If(instanceIndex.equal(uint(WISH)), () => {
        const wish = atomicLoad(counts.element(uint(WISH))).toVar(), full = float(wish).div(PACKS_MAX), now = ease.x.toVar();
        atomicStore(counts.element(uint(WISHED)), wish);
        ease.assign(vec4(now.add(full.greaterThan(0.9).select(now.mul(float(0.85).div(max(full, 0.85)).pow(0.4).sub(1)).max(-0.05), full.lessThan(0.7).select(0.006, 0))).clamp(0.3, 1), 0, 0, 0));
      });
      If(instanceIndex.notEqual(uint(CAST)).and(instanceIndex.notEqual(uint(WISHED))), () => { atomicStore(counts.element(instanceIndex), uint(0)); });
    })().compute(TALLY);
    this.pick = Fn(() => {
      const me = blocks.element(instanceIndex.div(64)).mul(64).add(instanceIndex.mod(64)).toVar();
      If(me.greaterThanEqual(uint(n)), () => { Return(); });
      const T = trees.element(me).toVar(),
        d = length(T.xyz.sub(this.eye)).toVar();
      If(d.greaterThan(reachOf(T.w)), () => { Return(); });
      If(seen(T.xyz.add(vec3(0, T.w.mul(0.5), 0)), T.w.mul(0.62).add(0.5)).not(), () => { Return(); });
      const from = this.#switch(info.element(me).z, T.w).toVar();
      If(d.lessThan(from.add(BAND)), () => {
        const slot = atomicAdd(counts.element(uint(NEAR)), uint(1)).toVar();
        If(slot.lessThan(NEAR_MAX), () => { near.element(slot).assign(me); breathe(slot, T); });
      });
      If(d.greaterThan(from), () => {
        if (this.t.lowTex) If(d.greaterThan(120), () => {
          If(behindFn({ eye: this.eye, top: T.xyz.add(vec3(0, T.w.mul(1.06), 0)), tex: texture(this.t.lowTex), area: this.t.area }).greaterThan(0.5), () => { Return(); });
        });
        const slot = atomicAdd(counts.element(uint(CARD)), uint(1)).toVar();
        If(slot.lessThan(CARDS), () => { cards.element(slot).assign(me); breathe(slot.add(NEAR_MAX), T); });
      });
    })().computeKernel([64]);
    // Each bough of each close tree picks its own detail. Two neighbours overlap for a short stretch and melt into each other.
    const edge = EDGE,
      caps = uniformArray(CAP, 'uint'), tcaps = uniformArray(TCAP, 'uint');
    this.pickBoughs = Fn(() => {
      const slot = instanceIndex.div(256).toVar(), b = instanceIndex.mod(256).toVar();
      If(slot.greaterThanEqual(atomicLoad(counts.element(uint(NEAR))).min(NEAR_MAX)), () => { Return(); });
      const who = near.element(slot).toVar(), T = trees.element(who).toVar(), I = info.element(who).toVar(),
        k = uint(I.x).toVar(), K = this.kind.element(k.mul(4)).toVar(), K2 = this.kind.element(k.mul(4).add(2)), trunk = b.equal(uint(255)).toVar();
      If(trunk.not().and(b.greaterThanEqual(uint(K2.z))), () => { Return(); });
      const s = T.w.div(K.x).toVar(), m = float(0).toVar(), lib = uint(0).toVar(), snowy = float(0).toVar(), gone = uint(0).toVar(), spot = uint(0).toVar();
      If(trunk, () => {
        lib.assign(k.add(NB));
        const v = this.eye.sub(T.xyz);
        m.assign(length(vec3(v.x, v.y.sub(v.y.clamp(0, T.w)), v.z)).mul(0.8));
      }).Else(() => {
        const at = uint(K.y).add(b).mul(3).toVar(), A = recs.element(at).toVar(), Q = recs.element(at.add(1)).toVar(), M = recs.element(at.add(2)).toVar();
        lib.assign(uint(M.x));
        If(this.#own(M.y, I.z.add(0.37)).lessThan(0.07), () => { Return(); });
        const L = this.long.element(lib).mul(A.w).toVar(), a = I.z.mul(TAU),
          p = spin(a, A.xyz.add(turn(Q, vec3(0, 0, L.mul(0.5)))).mul(vec3(I.y, 1, I.y))).mul(s).add(T.xyz).toVar(), r = L.mul(s).mul(0.62).add(0.25).toVar();
        If(seen(p, r).not(), () => { Return(); });
        m.assign(max(length(p.sub(this.eye)).sub(r.mul(0.7)), 0.1).mul(M.y.mul(0.24).add(0.88)));
        const today = this.#load(I, T).toVar();
        if (this.t.lies) { // only where a bough stands nearly upright nothing holds
          const rise = Q.y.mul(Q.z).sub(Q.w.mul(Q.x)).mul(2).abs();
          snowy.assign(M.w.lessThan(0).select(smoothstep(0.92, 0.72, rise).mul(0.75), M.w.mul(0.4).add(0.6)).mul(today).add(fract(M.y.mul(17.7).add(I.z.mul(31))).sub(0.5).mul(0.4).mul(smoothstep(0, 0.12, today))));
        } else snowy.assign(M.w.mul(today).add(fract(M.y.mul(17.7).add(I.z.mul(31))).sub(0.5).mul(0.62).mul(smoothstep(0, 0.12, today))).sub(M.w.lessThan(0).select(1, 0)));
        // The camera pushing through a bough must never look out from inside its snow: the snow round the lens is left out.
        const from = spin(a, A.xyz.mul(vec3(I.y, 1, I.y))).mul(s).add(T.xyz), way = p.sub(from).mul(2), t = dot(this.eye.sub(from), way).div(max(dot(way, way), 1e-4)).clamp(0, 1);
        If(length(this.eye.sub(from.add(way.mul(t)))).lessThan(min(L.mul(s).mul(this.t.lies ? this.kind.element(k.mul(4).add(3)).w.greaterThanEqual(0.5).select(0.05, 0.36) : 0.36), 0.75).add(0.08)), () => { snowy.assign(0); });
        If(this.brushed.greaterThan(0.5), () => {
          const last = float(-1e5).toVar(), loose = float(0).toVar(), at = from.add(way.mul(0.75)).toVar();
          Loop(SPOTS, ({ i }) => {
            const P = this.passed.element(i);
            If(abs(float(who).sub(P.x)).lessThan(0.5), () => {
              const B = this.#brush(at, this.spots.element(i), P), hard = B.near.mul(P.z).toVar(), age = this.t.time.sub(P.y).sub(B.late);
              If(hard.greaterThan(0.02).and(P.y.greaterThan(last)), () => { last.assign(P.y); spot.assign(uint(i).add(1)); });
              // the harder he brushes it, the likelier it lets go
              If(this.#own(M.y, I.z.add(0.71)).lessThan(hard.mul(2.2)), () => { loose.assign(max(loose, age.div(0.24).clamp(0, 1))); });
            });
          });
          gone.assign(uint(loose.mul(31)));
          If(gone.greaterThanEqual(uint(31)), () => { snowy.assign(0); });
        });
      });
      m.divAssign(this.lod.mul(this.zoom));
      const all = slot.bitOr(b.shiftLeft(uint(9))).bitOr(gone.shiftLeft(uint(22))).bitOr(spot.shiftLeft(uint(27))).toVar(); // which near tree, which bough, how far its snow has fallen, who brushed it
      If(trunk.not().and(m.lessThan(this.calm.mul(NEEDLES))).and(this.book.element(lib.min(uint(NB - 1)).mul(2)).y.greaterThan(0)), () => {
        const i = atomicAdd(counts.element(uint(CLOSE)), uint(1)).toVar();
        If(i.lessThan(uint(CLOSE_MAX)), () => { list.element(uint(CLOSE_AT).add(i)).assign(all); });
      });
      for (let l = 0; l < LODS; l++) {
        const lo = edge[l], hi = edge[l + 1];
        If(m.greaterThanEqual(lo * (1 - MELT)).and(m.lessThan(hi)), () => {
          const f = uint(15).toVar();
          if (l) If(m.lessThan(lo), () => { f.assign(uint(m.div(lo).sub(1 - MELT).div(MELT).mul(15))); });
          if (l < LODS - 1) If(m.greaterThan(hi * (1 - MELT)), () => { f.assign(uint(m.div(hi).sub(1 - MELT).div(MELT).mul(15)).add(16)); });
          const e = all.bitOr(f.shiftLeft(uint(17))).toVar(); // and how far melted
          const put = (bin, start, cap) => {
            const i = atomicAdd(counts.element(bin), uint(1)).toVar();
            If(i.lessThan(cap), () => { list.element(start.add(i)).assign(e); });
          };
          const o = CAP.slice(0, l).reduce((a, b) => a + b, 0), q = TCAP.slice(0, l).reduce((a, b) => a + b, 0);
          If(trunk, () => {
            put(uint(NB * 3 * LODS + l).add(k.mul(LODS)), uint(NB * 3 * CAPS + q).add(k.mul(TCAPS)), uint(TCAP[l]));
          }).Else(() => {
            put(lib.mul(3 * LODS).add(l), lib.mul(3 * CAPS).add(o), uint(CAP[l]));
            If(snowy.greaterThan(0.26), () => {
              const heavy = snowy.greaterThan(this.t.lies ? 0.45 : 0.6).select(uint(1), uint(2)).toVar();
              put(lib.mul(3).add(heavy).mul(LODS).add(l), lib.mul(3).add(heavy).mul(CAPS).add(o), uint(CAP[l]));
            });
          });
        });
      }
    })().computeKernel([64]);
    this.#sort();
    const args = storage(this.args, 'uint', this.args.count), from = storage(this.from, 'uvec2', this.drawn).toReadOnly();
    this.finish = Fn(() => {
      const f = from.element(instanceIndex);
      args.element(instanceIndex.mul(5).add(1)).assign(atomicLoad(counts.element(f.x)).min(f.y));
    })().compute(this.drawn);
    this.zeroCast = Fn(() => { atomicStore(counts.element(uint(CAST)), uint(0)); })().compute(1);
    this.pickCast = Fn(() => {
      const T = trees.element(instanceIndex).toVar();
      If(length(T.xz.sub(this.center.xz)).lessThan(this.reach), () => {
        const slot = atomicAdd(counts.element(uint(CAST)), uint(1)).toVar();
        If(slot.lessThan(CARDS), () => { casts.element(slot).assign(instanceIndex); });
      });
    })().compute(n);
  }
  /** A corner of bough b of kind k, in metres of the model tree. b = 255 is the trunk. */
  #own(phase, u) {
    return fract(sin(phase.mul(91.7).add(u.mul(263.1))).mul(4375.85));
  }
  #bend(u, high, p) {
    const a = u.mul(171), w = high.mul(high).mul(fract(u.mul(53.7)).pow(2).mul(0.075)), side = p.x.mul(cos(a)).add(p.z.mul(sin(a))).mul(0.2);
    return vec3(p.x.add(cos(a).mul(side)), p.y, p.z.add(sin(a).mul(side))).add(vec3(cos(a), 0, sin(a)).mul(w).mul(this.span));
  }
  /** Somebody passes a bough whose middle is at q: how near he comes (0 to 1), how much later than the tree itself he reaches it, and which way it is pushed. */
  #brush(q, S, P) {
    const way = vec2(cos(P.w), sin(P.w)), d = q.xz.sub(S.xz), along = dot(d, way), off = d.sub(way.mul(along)), side = length(off);
    return {
      near: smoothstep(1.5, 0.45, side).mul(smoothstep(1.9, 0.9, abs(q.y.sub(S.y)))).mul(smoothstep(3.2, 2, abs(along))),
      late: along.div(max(S.w, 1)),
      push: way.mul(0.8).add(off.div(max(side, 0.05)).mul(0.5)),
    };
  }
  /** Of a few cushions of snow every bough makes its own: thick or thin, wide or high, with lumps and bare gaps where the wind or its own weight took it.
      p: a corner of the cushion in metres of the bough, z along it. gone: how far it has fallen off, 0 to 1. */
  #cushion(p, n, lib, size, seed, tone, gone) {
    const o = i => fract(sin(seed.mul(61.3).add(i * 17.31)).mul(9341.77)).toVar(),
      a = o(1), b = o(2), c = o(3), d = o(4), e = o(5), bare = step(0.5, tone), L = this.long.element(lib),
      at = p.z.div(L).clamp(0, 1).mul(KNOTS - 1), i = floor(at).min(KNOTS - 2), S = j => this.spine.element(lib.mul(KNOTS).add(uint(i)).add(uint(j))), mid = mix(S(0), S(1), at.sub(i)).toVar(),
      much = mix(mix(float(0.42), float(1.12), a), mix(float(0.7), float(1.15), a), bare),
      // one bough in four is whole, others are broken once or twice
      full = z => {
        const lumps = sin(z.mul(b.mul(5).add(8)).add(c.mul(40))).mul(0.2).add(sin(z.mul(c.mul(8).add(17)).add(d.mul(40))).mul(0.13)).add(sin(z.mul(4.1).add(e.mul(40))).mul(0.16)),
          gap = smoothstep(mix(float(0.5), float(1.7), d), mix(float(0.5), float(1.7), d).add(0.42), sin(z.mul(e.mul(3).add(4.5)).add(a.mul(60))).add(sin(z.mul(b.mul(4).add(9.5)).add(e.mul(60))).mul(0.5)));
        return much.mul(lumps.mul(0.8).add(1)).mul(gap.oneMinus()).add(0.03);
      },
      z = p.z.mul(size), f0 = full(z).toVar(), slope = full(z.add(0.02)).sub(f0).div(0.02).div(f0).mul(size).clamp(-14, 14),
      kx = f0.mul(mix(float(0.8), float(1.15), c)), ky = f0.mul(mix(float(0.7), float(1.1), e)),
      // crumbs along the hem: no edge of snow is smooth
      hem = sin(p.z.mul(83).add(p.x.mul(57)).add(c.mul(9))).mul(sin(p.x.mul(91).sub(p.z.mul(39)).add(p.y.mul(70)))).mul(0.014).add(sin(p.z.mul(37).add(p.x.mul(31)).add(e.mul(9))).mul(0.012)).mul(smoothstep(0.55, 0.1, attribute('what', 'vec4').y)).mul(bare.oneMinus()),
      off = p.xy.sub(mid.xy).add(n.xy.mul(hem)), left = gone.mul(gone).oneMinus(),
      lean = b.sub(0.5).mul(0.35).mul(bare.oneMinus());
    return {
      p: vec3(mid.x.add(off.x.mul(kx).add(off.y.mul(ky).mul(lean)).mul(left)), mid.y.add(off.y.mul(ky).mul(left)), p.z),
      n: normalize(vec3(n.x.div(kx), n.y.div(ky).sub(n.x.div(kx).mul(lean)), n.z.sub(off.x.mul(n.x).add(off.y.mul(n.y)).mul(slope)))),
    };
  }
  /** Fingers of snow (fingers.js) as in wobble-fx: the whole load swells or shrinks over the bough, never sideways. bare: how high the bough lies under this corner. */
  #finger(p, n, bare, L, seed, gone) {
    const o = i => fract(sin(seed.mul(61.3).add(i * 17.31)).mul(9341.77)), z = p.z.mul(9).div(L),
      much = o(1).mul(0.65).add(0.6).mul(sin(z.add(o(2).mul(40))).mul(0.2).add(1)).mul(gone.mul(gone).oneMinus()).toVar();
    return { p: vec3(p.x, bare.add(p.y.sub(bare).mul(much)), p.z), n: normalize(vec3(n.x, n.y.div(max(much, 0.25)), n.z)), much };
  }
  #shape(k, b, whose = null, isLeaf = false, gone = float(0)) {
    const recs = this.plan, K = this.kind.element(k.mul(4)),
      at = uint(K.y).add(b.min(uint(254))).mul(3), A = recs.element(at), Q = recs.element(at.add(1)), M = recs.element(at.add(2)), trunk = b.equal(uint(255)), big = whose ? A.w.mul(this.#own(M.y, whose).mul(0.55).add(0.7)) : A.w;
    const n0 = attribute('normal', 'vec4').xyz, u = attribute('along', 'vec4').xyz, w = attribute('what', 'vec4').x;
    const raw = attribute('position', 'vec4'), p0 = raw.xyz.mul(unit), white = trunk.not().and(w.greaterThan(0.0025)).and(w.lessThan(0.006)),
      // place and direction in one go: apart, the chip works out every cushion twice
      both = Fn(() => {
        const p = vec3(p0).toVar(), n = vec3(n0).toVar(), much = float(1).toVar();
        if (!isLeaf) If(white, () => {
          const c = this.#cushion(p0, n0, uint(M.x), big, M.y.add(whose ?? 0.5), this.kind.element(k.mul(4).add(3)).w, gone);
          p.assign(c.p);
          n.assign(c.n);
          if (this.t.lies) If(raw.w.notEqual(0), () => { // laid along the twigs: no cushion
            const c = this.#finger(p0, n0, raw.w.mul(unit), this.long.element(uint(M.x)), M.y.add(whose ?? 0.5), gone);
            p.assign(c.p);
            n.assign(c.n);
            much.assign(c.much);
          });
        });
        If(trunk.not(), () => {
          p.assign(A.xyz.add(turn(Q, p.mul(big))));
          n.assign(turn(Q, n));
        });
        return mat3(p, n, vec3(much, 0, 0));
      })().toVar();
    return {
      p: both.element(0),
      n: both.element(1),
      much: both.element(2).x,
      u: trunk.select(u, turn(Q, u)),
      phase: trunk.select(float(0), M.y),
      shade: trunk.select(float(1), M.z),
      swing: trunk.select(float(0), A.w),
      mid: A.xyz.add(turn(Q, vec3(0, 0, this.long.element(uint(M.x)).mul(big).mul(0.75)))),
    };
  }
  /** What the surface is at this pixel: its colour, its direction, and how it holds snow. Same for models and for their pictures. */
  #surface(isLeaf, N, U, what, q, barkNo, dust, eyeDir, bare = float(0), wob = null, take = (map, uv) => texture(map, uv)) { // wob: { still, far }: snow as in wobble-fx (lying.js); film: for the pictures of whole trees, twigs: 1 where no needles are
    const uv = isLeaf ? attribute('uv', 'vec2') : attribute('uv', 'vec2').mul(64);
    if (isLeaf) {
      const c0 = take(leaf, uv), grey0 = dot(c0.rgb, vec3(0.3, 0.55, 0.15)), c = vec4(mix(vec3(grey0), c0.rgb, 0.78), c0.a), f = take(form, uv),
        px = max(length(uv.dFdx().mul(leafDots)), length(uv.dFdy().mul(leafDots))),
        cover = c.a.mul(log2(max(px, 1)).min(5).mul(0.09).add(1)),
        n0 = normalize(N), u0 = normalize(U.sub(n0.mul(dot(U, n0)))), v0 = cross(u0, n0), a = f.x.mul(2).sub(1), b = f.y.mul(2).sub(1),
        n1 = normalize(u0.mul(a).add(v0.mul(b)).add(n0.mul(sqrt(max(float(1).sub(a.mul(a)).sub(b.mul(b)), 0.05))))),
        back = step(0, dot(eyeDir, n0)),
        n = mix(n1, n1.sub(n0.mul(dot(n1, n0).mul(2))), back),
        patch1 = this.t.noiseAt(q.mul(5)).sub(0.5).mul(0.9).toVar(), fine = this.t.noiseAt(q.mul(31)).sub(0.5).mul(0.55);
      // Lumps of 3 cm fade out where they are finer than a point: there they could only shimmer, and asking for them is dear.
      if (wob?.far) { const w = smoothstep(0.032, 0.016, wob.far.mul(this.dot).mul(1.8)).toVar(); If(w.greaterThan(0), () => { patch1.addAssign(fine.mul(w)); }); } else patch1.addAssign(fine);
      let lies = smoothstep(dust.oneMinus(), dust.oneMinus().add(0.34), n.y.mul(0.42).add(f.z.mul(0.55)).add(c.g.mul(1.1)).add(patch1)).mul(back.mul(-0.75).add(1)).mul(0.85);
      const plain = c.rgb.mul(0.92).mul(back.mul(-0.2).add(1));
      if (wob) { // loose snow dusts the needles wherever it can hold on
        const up = n.y.mul(back.mul(-2).add(1)), loose = smoothstep(0.2, 0.72, patch1.mul(0.85).add(0.36).add(up.mul(0.25))).mul(0.62 / 0.8).mul(dust);
        lies = max(lies.mul(smoothstep(-0.1, 0.55, up).mul(0.55).add(0.08)), loose).mul((wob.twigs ?? bare).mul(-0.4).add(1)); // hanging sprays stay green, and bare twigs brown
      }
      if (wob) return { cover, albedo: plain, plain, n, snow: lies, thin: float(0.6), wood: bare, gaps: null };
      return { cover, albedo: mix(c.rgb.mul(0.92).mul(back.mul(-0.2).add(1)), vec3(0.8, 0.84, 0.9), lies), n, snow: lies, thin: float(0.6), wood: bare };
    }
    const snow = step(0.0025, what.x).mul(step(what.x, 0.006)).toVar(), n0 = normalize(N).toVar(), skin = vec3(0).toVar(), n = vec3(n0).toVar(), stuck = float(0).toVar(), gaps = float(0.45).toVar(), white = vec3(0.9, 0.925, 0.96), dx = uv.dFdx(), dy = uv.dFdy(), qx = q.dFdx(), qy = q.dFdy();
    If(snow.lessThan(0.5), () => {
      const bk = vec4(0).toVar();
      const old = barkNo.greaterThan(0.5).and(barkNo.lessThan(1.5)).and(what.y.greaterThan(0.5)); // only a trunk is old enough for plates and furrows
      If(old, () => { bk.assign(texture(barks[1], uv).grad(dx, dy)); }).Else(() => { bk.assign(texture(barks[0], uv).grad(dx, dy)); });
      const grey = dot(bk.rgb, vec3(0.3, 0.5, 0.2)), side = normalize(cross(n0, vec3(0.02, 1, 0.03))), hx = old.select(texture(barks[1], uv.add(vec2(0.004, 0))).grad(dx, dy).a, texture(barks[0], uv.add(vec2(0.004, 0))).grad(dx, dy).a);
      skin.assign(mix(bk.rgb.mul(2.7), vec3(grey).mul(vec3(2.45, 2.2, 1.9)), step(1.5, barkNo)).mul(smoothstep(0.1, 0.6, bk.a).mul(0.75).add(0.4)).mul(this.t.noiseAt(q.mul(vec3(5, 1.3, 5))).mul(0.7).add(0.65)).mul(smoothstep(-0.1, 0.9, q.y).mul(0.4).add(0.6)));
      If(max(length(qx), length(qy)).lessThan(0.03), () => { skin.assign(mix(skin, vec3(grey).mul(vec3(2.0, 2.25, 1.6)), smoothstep(0.54, 0.7, this.t.noiseAt(q.mul(vec3(8, 4, 8)).add(17))).mul(step(0.5, what.y)).mul(0.6))); });
      const wind = dot(n0, vec3(-0.822, 0.46, -0.548)), patch = this.t.noiseAt(q.mul(vec3(14, 3, 14))).sub(0.5).mul(0.62).add(bk.a.sub(0.5).mul(old.select(float(-0.7), float(-2.1)))).add(this.t.noiseAt(q.mul(70)).sub(0.5).mul(0.5)).add(-0.19);
      stuck.assign(smoothstep(0.4, 0.66, wind.mul(0.52).add(patch).add(max(n0.y, 0).mul(0.45))).mul(step(0.5, what.y)).mul(0.95).mul(step(barkNo, 1.5).mul(0.55).add(0.45)));
      n.assign(normalize(n0.add(side.mul(hx.sub(bk.a).mul(4.5).mul(stuck.oneMinus())))));
    }).Else(() => {
      if (wob?.film) return;
      if (wob) {
        const c = this.t.lies.crust({ p: wob.still, up: n0, dx: qx, dy: qy, far: wob.far }).toVar();
        n.assign(c.xyz);
        gaps.assign(c.w);
        return;
      }
      // Snow up close is a heap of crumbs: dents the size of a fist, of a finger, of a grain, each only where a pixel can show it.
      const px = max(length(qx), length(qy)), bump = vec3(0).toVar();
      bump.addAssign(this.t.slopeAt(q.mul(11)).mul(smoothstep(0.05, 0.02, px)).mul(0.17));
      If(px.lessThan(0.012), () => { bump.addAssign(this.t.slopeAt(q.mul(37).add(5)).mul(smoothstep(0.012, 0.004, px)).mul(0.22)); });
      If(px.lessThan(0.004), () => { bump.addAssign(this.t.slopeAt(q.mul(131).add(9)).mul(smoothstep(0.004, 0.0012, px)).mul(0.24)); });
      If(px.lessThan(0.0016), () => { bump.addAssign(this.t.slopeAt(q.mul(410).add(2)).mul(smoothstep(0.0016, 0.0005, px)).mul(0.2)); });
      n.assign(normalize(n0.sub(bump.sub(n0.mul(dot(bump, n0))))));
    });
    const s = max(snow, stuck).toVar(), crumbs = float(0).toVar(), depth = wob ? what.y.mul(0.12).toVar() : null;
    if (wob && !wob.film) If(snow.greaterThan(0.5).and(depth.lessThan(0.034)).and(n0.y.greaterThan(0.05)).and(length(qx).lessThan(0.03)), () => { // the rim crumbles away into the needles instead of ending in a clean line (nothing is cut out: then the chip could no longer skip what is hidden)
      const c = this.t.lies.clumps({ p: wob.still.mul(1.9), up: n0, dx: qx.mul(1.9), dy: qy.mul(1.9) });
      crumbs.assign(step(depth, c.mul(0.026).mul(this.t.lies.look.grain).mul(bare.mul(-0.7).add(1))));
    });
    const rim = wob ? float(0) : smoothstep(0.42, 0.04, what.y.mul(bare.mul(5).add(1))).mul(snow).mul(smoothstep(0.03, 0.012, max(length(qx), length(qy)))).mul(smoothstep(0.003, 0.009, max(length(qx), length(qy)))).toVar(); // close up they were blots of paint
    If(rim.greaterThan(0.02), () => { // only at thin edges (on a bare branch all snow is thin: there only the very rim), and only where a dot on the screen is finer than a needle tuft
      const through = smoothstep(0.62, 0.74, this.t.noiseAt(q.mul(vec3(46, 30, 46))).mul(0.6).add(this.t.noiseAt(q.mul(118).add(4)).mul(0.4)).add(rim.mul(0.24))).mul(rim);
      s.mulAssign(through.oneMinus());
      skin.assign(bare.greaterThan(0.5).select(vec3(0.11, 0.07, 0.042), vec3(0.036, 0.055, 0.024)));
    });
    if (wob) {
      // From below one sees the needles the snow rests on: a thick piece of bough out of the picture of the twigs, laid on mirrored, with a little snow in the gaps between them. (Patches of one green and one white looked like camouflage cloth.)
      const under = smoothstep(-0.1, -0.5, n0.y).mul(snow).toVar();
      If(under.greaterThan(0.01), () => {
        const flat = x => x.xz.add(x.y.mul(vec2(0.7, -0.5))), at = flat(q).add(this.t.slopeAt(q.mul(3)).xz.mul(0.05)).mul(TUFT.often), piece = texture(leaf, at.mul(0.5).fract().sub(0.5).abs().mul(2).mul(TUFT.size).add(TUFT.at)).grad(flat(qx).mul(TUFT.often).mul(TUFT.size), flat(qy).mul(TUFT.often).mul(TUFT.size)).toVar();
        skin.assign(mix(skin, mix(mix(vec3(0.016, 0.022, 0.012), piece.rgb.mul(1.5), piece.a), vec3(0.13, 0.09, 0.055), bare), under));
        under.mulAssign(mix(smoothstep(0.35, 0.75, this.t.noiseAt(q.mul(vec3(15, 9, 15)))).mul(piece.a.oneMinus()).mul(-0.75).add(0.97), smoothstep(0.42, 0.6, this.t.noiseAt(q.mul(vec3(34, 20, 34)))).mul(0.6).add(0.12), bare));
      });
      skin.assign(mix(skin, mix(vec3(0.05, 0.066, 0.04), vec3(0.13, 0.09, 0.055), bare), crumbs.mul(0.6).mul(under.oneMinus())));
      under.assign(max(under, crumbs.mul(0.6)));
      return { cover: float(1), albedo: skin, plain: skin, n, snow: s.mul(under.oneMinus()), thin: float(0), wood: snow.oneMinus(), gaps, depth: mix(float(0.03), what.y.mul(0.12), snow), solid: snow };
    }
    // light that reaches the underside of a cushion has come through snow: it is blue
    return { cover: float(1), albedo: mix(skin, white.mul(mix(vec3(1), vec3(0.66, 0.8, 1), smoothstep(0.25, -0.6, n0.y).mul(snow))), s), n, snow: s, thin: what.y.oneMinus().mul(snow), wood: snow.oneMinus() };
  }
  /** In a closed stand the neighbours take the sky from all but the tops. closed: 0 alone to 1, high: 0 foot to 1 top. */
  #stand(closed, high) {
    return closed.mul(-0.62).mul(smoothstep(1.02, 0.6, high)).add(1);
  }
  /** What the air does to a drawn tree, as worked out when it was chosen. */
  #air(slot) {
    const A = storage(this.breath, 'vec4', (NEAR_MAX + CARDS) * 2).toReadOnly(), a = varying(A.element(slot.mul(2))), b = varying(A.element(slot.mul(2).add(1)));
    return { sunny: A.element(slot.mul(2)).w, add: a.xyz, field: a.w, pass: b.xyz, lamp: vec3(0.7, 0.41, 0.19).mul(b.w) };
  }
  /** Light on needles, bark and snow. s.gloss: less shine where single needles are too far to be seen (they shade each other). sun: how much of it arrives, sky: how open the place is. */
  #light(s, wp, sun, sky, air, field) { // field: how much of the open snow round the tree lies in the sun
    const t = this.t, L = t.sunDir, D = normalize(wp.sub(cameraPosition)), nl = dot(s.n, L), firmly = s.firmly ?? s.n, over = x => (s.spread ? x.add(sqrt(x.mul(x).add(s.spread.mul(0.64)))).mul(0.5) : max(x, 0)), // spread: how far apart the many needles in one dot face; the mean of what each of them gets, not what their mean direction would get
      toward = max(dot(D, L), 0),
      white = s.loose ? s.snow.add(s.loose).min(1) : s.snow, wrap = mix(float(0.22), float(0.3), white), diff = over(nl.add(wrap)).div(wrap.add(1)),
      // light that comes through: a glow at the thin rims of snow, a green shine through needles against the sun
      through = mix(toward.pow(5).mul(0.55).add(over(nl.negate()).mul(0.16)), toward.pow(4).mul(0.5).add(over(nl.negate()).mul(0.3)).mul(s.thin.mul(0.85).add(0.15)), white).mul(s.wood.mul(white.oneMinus()).oneMinus()),
      h = normalize(L.sub(D)), shine = pow(max(dot(s.n, h), 0), 18).mul(max(nl, 0)).mul(white.oneMinus()).mul(0.055), rim = pow(float(1).sub(abs(dot(D, s.n))), 4).mul(0.06).add(s.wood.mul(-0.012).add(0.024)).mul(white.oneMinus()),
      sk = t.skyLight(s.n).add(t.skyLight(vec3(0, 1, 0)).mul(s.n.y.mul(-0.5).add(0.62).mul(white.mul(-0.55).add(1))));
    const real = s.albedo
      .mul(t.sunColor.mul(sun).mul(diff.add(through)).add(sk.mul(sky).mul(white.max(s.wood).mul(-0.45).add(1.45))).add(t.sunColor.mul(t.sunDir.y.max(0)).mul(field).mul(0.42).mul(s.n.y.mul(-0.5).add(0.62)).mul(sky.mul(0.7).add(0.3))).add(air.lamp))
      .add(t.sunColor.mul(sun).mul(shine).add(sk.mul(rim).mul(sky)).mul(s.gloss ?? 1))
      .mul(air.pass).add(air.add);
    if (!t.lies || s.snow.value === 0) return real;
    // Snow takes the light of wobble-fx; needles and wood keep the game's. Here s.albedo is only what is not snow.
    return Fn(() => {
      const c = real.toVar(), view = D.negate(), up = firmly, lay = (white, much) => c.assign(mix(c, white.add(air.lamp.mul(0.9)).mul(air.pass).add(air.add), much));
      if (s.loose) If(s.loose.greaterThan(0.004), () => { lay(t.lies.dusted({ up: s.n, view, open: sky, sunny: sun, above: s.above, spread: s.spread }), s.loose); }); // the picture of a whole tree has both kinds
      If(s.snow.greaterThan(0.004), () => {
        lay(s.gaps
          ? t.lies.lying({ up, view, thick: max(s.depth.mul(1.3), 0.014), open: clamp(up.y.mul(0.5).add(0.45), 0.2, 0.95).mul(mix(float(0.6), float(1), smoothstep(0, 0.05, s.depth))).mul(s.room ?? sky), sunny: sun, gaps: s.gaps })
          : t.lies.dusted({ up, view, open: sky, sunny: sun, above: s.above, spread: float(0) }), s.snow);
      });
      return c;
    })();
  }
  /** Every tree has its own green. */
  #tint(u, tone) { // 0 greens, 1 autumn browns, 2 bare wood
    const a = fract(u.mul(31.7)), b = fract(u.mul(77.1));
    const green = mix(vec3(0.88, 0.92, 0.82), vec3(1.28, 1.1, 0.72), a).mul(b.mul(0.5).add(0.8)),
      // one larch in twenty still holds its golden needles (as bright and yellow as the one in the reference film), the others go from brown to rust
      gold = mix(mix(vec3(0.86, 0.9, 0.95), vec3(1.25, 0.98, 0.72), a), vec3(1.65, 1.33, 0.78), step(0.95, b)).mul(fract(b.mul(9.1)).mul(0.75).add(0.62));
    return tone.greaterThan(1.5).select(vec3(b.mul(0.35).add(0.82)), tone.greaterThan(0.5).select(gold, green));
  }
  /** Where the wind, or somebody's shoulder, has moved a corner at a given moment. */
  #moved({ T, I, K, s, a, spot, who1, high, tip, phase, mid }) {
    return Fn(([time]) => {
      const gust = sin(time.mul(0.31).add(T.x.mul(0.021)).add(T.z.mul(0.017))).mul(0.5).add(0.5), bend = high.mul(high).mul(sin(time.mul(1.15).add(I.z.mul(40)))).mul(gust.mul(0.05).add(0.012)),
        nod = tip.mul(sin(time.mul(phase.mul(1.1).add(1.7)).add(phase.mul(50)).add(I.z.mul(90)))).mul(gust.mul(0.022).add(0.006)), o = vec3(bend, nod, bend.mul(0.6)).toVar();
      If(this.busy.greaterThan(0.5), () => {
        for (let i = 0; i < 4; i++) {
          const S = this.shakes.element(i), age = max(time.sub(S.y), 0), on = step(abs(who1.sub(S.x)), 0.5).mul(S.z);
          o.addAssign(vec3(cos(S.w), 0, sin(S.w)).mul(pow(high, 1.4)).mul(sin(age.mul(8.5)).mul(exp(age.mul(-1.5)))).mul(on.mul(0.32)));
          o.y.addAssign(tip.mul(sin(age.mul(phase.mul(6).add(13))).mul(exp(age.mul(-2)))).mul(on.mul(0.16)));
        }
      });
      // Somebody goes past: the bough is taken along a little, springs back, and nods lighter once its snow is off.
      If(spot.greaterThan(uint(0)), () => {
        const P = this.passed.element(spot.sub(uint(1))), S = this.spots.element(spot.sub(uint(1))), B = this.#brush(spin(a, mid.mul(vec3(I.y, 1, I.y))).mul(s).add(T.xyz), S, P),
          age = max(time.sub(P.y).sub(B.late), 0), ring = smoothstep(0, 0.13, age).mul(exp(age.mul(-2.4))).mul(tip).mul(B.near).mul(P.z).div(s),
          beat = cos(max(age.sub(0.1), 0).mul(phase.mul(2.5).add(7.5)));
        o.addAssign(vec3(B.push.x, 0, B.push.y).mul(ring.mul(beat).mul(0.42)));
        o.y.addAssign(ring.mul(sin(age.mul(phase.mul(3).add(10)))).mul(0.2));
      });
      return o;
    });
  }
  #model(geo, isLeaf, melts = isLeaf) {
    const t = this.t, e = storage(this.list, 'uint', WHOLE).toReadOnly().element(instanceIndex), slot = e.bitAnd(uint(511)), b = e.shiftRight(uint(9)).bitAnd(uint(255)), f = e.shiftRight(uint(17)).bitAnd(uint(31)), gone = float(e.shiftRight(uint(22)).bitAnd(uint(31))).div(31), spot = e.shiftRight(uint(27)), who = storage(this.nearList, 'uint', NEAR_MAX).toReadOnly().element(slot),
      T = storage(this.trees, 'vec4', this.n).toReadOnly().element(who), I = storage(this.info, 'vec4', this.n).toReadOnly().element(who), k = uint(I.x),
      K = this.kind.element(k.mul(4)), K1 = this.kind.element(k.mul(4).add(1)), s = T.w.div(K.x), a = I.z.mul(TAU), g = this.#shape(k, b, I.z, isLeaf, gone), what = attribute('what', 'vec4');
    const high = g.p.y.div(K.x).max(0), flat = this.#bend(I.z, high, g.p).mul(vec3(I.y, 1, I.y)), tip = what.z.mul(what.z).mul(g.swing), who1 = float(who);
    const moved = this.#moved({ T, I, K, s, a, spot, who1, high, tip, phase: g.phase, mid: g.mid });
    const sway = moved(t.time), isSnow = isLeaf ? float(0) : step(0.0025, what.x).mul(step(what.x, 0.006)), p = spin(a, flat).add(sway).sub(vec3(0, gone.mul(gone).mul(isSnow).mul(0.9).div(s), 0)), wp = p.mul(s).add(T.xyz), d = length(T.xyz.sub(this.eye));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: isLeaf ? THREE.DoubleSide : THREE.FrontSide }),
      real = isLeaf ? this.#given({ k, b, I, T, a, s }).toVar() : float(0),
      N = varying(spin(a, g.n)), U = varying(spin(a, g.u)), W = varying(t.lies && !isLeaf ? what.mul(vec4(1, g.much.mul(s), 1, 1)) : what), q = varying(p), one = varying(vec4(I.z, K1.w, this.#dust(K1, I, T, gone), max(smoothstep(this.#switch(I.z, T.w), this.#switch(I.z, T.w).add(BAND), d), real))),
      u = one.x, bark = one.y, dust = one.z, fade = one.w, air = this.#air(slot), lit = this.#sun(air.sunny, wp, T.w).toVar(), own = inside({ p, l: t.sunDir, size: vec4(K.x, 0, K.z.mul(I.y), K.w), shape: K1.xy, sun: lit }).toVar(), // a corner in the shade does not ask how much sun its own crown leaves it
      two = varying(vec4(own.y.mul(what.w).mul(g.shade).mul(this.#stand(fract(I.x).div(0.9), high)), own.x.mul(lit).mul(what.w.mul(0.5).add(0.5)), float(f), this.kind.element(k.mul(4).add(3)).w)), open = two.x, sun = two.y, cut = two.z, sort = two.w, bareTree = step(0.5, sort), still = t.lies && !isLeaf ? varying(spin(a, flat)) : null, room = t.lies && !isLeaf ? varying(own.y.mul(g.shade).mul(this.#stand(fract(I.x).div(0.9), high))) : null, leafUv = attribute('uv', 'vec2'), crisp = bareTree.mul(smoothstep(2.2, 1, max(length(leafUv.dFdx().mul(vec2(4096, 2048))), length(leafUv.dFdy().mul(vec2(4096, 2048)))))), field = air.field, slide = varying(vec4(sway.sub(moved(this.before)).mul(s), this.#rush(d))), slid = slide.xyz, rush = slide.w;
    m.positionNode = isLeaf ? real.greaterThanEqual(1).select(T.xyz, wp) : wp; // a picture that is quite gone is folded into one point: the nearest ones cover most of the screen
    const above = t.lies && isLeaf ? varying(t.lies.above(normalize(spin(a, g.n).add(vec3(0, 0.3, 0))))) : null;
    m.colorNode = Fn(() => {
      const grain = grainOf(t.tick.mul(5.588)).toVar(), lvl = floor(cut.add(0.5)).toVar(), out = lvl.greaterThan(15.5).toVar(), w = lvl.sub(out.select(16, 0)).div(15).toVar(), many = looks.many && melts, dx = leafUv.dFdx().toVar(), dy = leafUv.dFdy().toVar(),
        fine = many && isLeaf ? evenly(dx.mul(leafDots), dy.mul(leafDots)).toVar() : null,
        full = isLeaf ? log2(max(length(dx.mul(leafDots)), length(dy.mul(leafDots))).max(1)).min(5).mul(0.09).add(1).toVar() : null, // a picture seen from afar grows thin: that much is given back
        here = (cover, g) => cover.greaterThanEqual(isLeaf ? mix(fract(g.mul(5.31).add(0.37)).mul(mix(0.86, 0.34, crisp)).add(mix(0.08, 0.2, crisp)), float(0.36), rush) : 0.5).and(g.greaterThanEqual(fade)).and(out.select(g.greaterThanEqual(w), g.lessThanEqual(w))),
        // The picture is read once: how it goes on towards the four looks its slope says, from this point to the next (points of one square of two take the same size of it, or their difference would be no slope).
        leafy = many && isLeaf ? texture(leaf, leafUv).level(floor(fine.add(grainOf(t.tick.mul(5.588), 2)))).a.mul(full).toVar() : null, lx = leafy?.dFdx().toVar(), ly = leafy?.dFdy().toVar(),
        four = many ? seen((way, turn) => { const g = fract(grain.add(turn)).toVar(); return here(isLeaf ? leafy.add(lx.mul(way.x)).add(ly.mul(way.y)) : float(1), g); }) : null,
        V = positionWorld.sub(cameraPosition), paint = () => this.#surface(isLeaf, N, U, W, q, bark, dust, V, bareTree, t.lies && { still, far: length(V) }, many && isLeaf ? (map, uv) => texture(map, uv.add(dx.mul(four.middle.x)).add(dy.mul(four.middle.y))).level(fine) : undefined),
        early = many && isLeaf ? null : paint(), // with four looks the holes are known before: the paint waits until it is sure that there is a needle
        keep = (many ? four.many.greaterThan(0) : here(early.cover, grain)).toVar(),
        c = vec4(0, 0, 0, 1).toVar();
      if (melts) Discard(keep.not());
      If(melts ? keep : bool(true), () => {
        const x = early ?? paint();
        x.albedo = x.albedo.mul(t.lies ? mix(this.#tint(u, sort), vec3(1), isLeaf ? 0 : 0.7) : mix(this.#tint(u, sort), vec3(1), max(x.snow, isLeaf ? 0 : 0.7)));
        if (t.lies) (x.room = isLeaf ? null : room), (x.above = above);
        const foot = isLeaf ? float(1) : smoothstep(-0.42, 0.3, q.y).toVar(); // the rim of the hollow keeps the sun, and half the sky, from the foot of the trunk
        c.rgb.assign(this.#light(x, positionWorld, isLeaf ? sun : sun.mul(foot.mul(foot)), isLeaf ? open : open.mul(foot.mul(0.6).add(0.4)), air, isLeaf ? field : field.mul(foot)));
      });
      return c;
    })();
    const v0 = t.viewProj.mul(vec4(positionWorld, 1)), v1 = t.prevViewProj.mul(vec4(positionWorld.sub(slid), 1));
    m.mrtNode = mrt({ velocity: vec4(v0.xy.div(v0.w).sub(v1.xy.div(v1.w)), 0, 1) });
    return new THREE.Mesh(geo, m);
  }
  /** How far from the eye one twig hangs (its nearer end), and up to where such twigs carry real needles. The same for its needles and for its picture. */
  #near(table, pages, row, { A, Q, big, s, a, I, from }) {
    const twig = uint(table.element(row.add(6)).w.add(0.5)).toVar(), W1 = this.twig.element(twig.mul(3).add(1)), p = spin(a, A.xyz.add(turn(Q, table.element(row.add(4)).xyz.mul(big))).mul(vec3(I.y, 1, I.y))).mul(s).add(from),
      d = max(length(p).sub(W1.y.sub(W1.x).mul(0.3).mul(length(table.element(row.add(5)).xyz)).mul(big).mul(s)), 0.08).toVar();
    return { twig, d, reach: this.twig.element(twig.mul(3).add(2)).x.mul(this.lod.mul(this.zoom)).mul(pages.element(0).x).mul(this.calm).toVar() };
  }
  /** Every twig of the nearest boughs that is in view gets a page: how it lies and bends in the world, seen from the eye, its light, and how many needles it may
      have. All that is the same for a whole twig is worked out here, so a needle costs next to nothing. */
  #sort() {
    const t = this.t, list = storage(this.list, 'uint', WHOLE), counts = storage(this.counts, 'uint', TALLY).toAtomic(), table = storage(this.table, 'vec4', this.table.count).toReadOnly(), pages = storage(this.pages, 'vec4', SHEET_MAX * PAGE);
    this.sort = Fn(() => {
      const j = instanceIndex.div(MOST).toVar(), c = instanceIndex.mod(MOST).toVar();
      If(j.greaterThanEqual(atomicLoad(counts.element(uint(CLOSE))).min(CLOSE_MAX)), () => { Return(); });
      const e = list.element(uint(CLOSE_AT).add(j)).toVar(), slot = e.bitAnd(uint(511)), b = e.shiftRight(uint(9)).bitAnd(uint(255)), gone = float(e.shiftRight(uint(22)).bitAnd(uint(31))).div(31).toVar(), spot = e.shiftRight(uint(27)).toVar(),
        who = storage(this.nearList, 'uint', NEAR_MAX).toReadOnly().element(slot).toVar(), T = storage(this.trees, 'vec4', this.n).toReadOnly().element(who).toVar(), I = storage(this.info, 'vec4', this.n).toReadOnly().element(who).toVar(), k = uint(I.x).toVar(),
        K = this.kind.element(k.mul(4)).toVar(), K1 = this.kind.element(k.mul(4).add(1)).toVar(), recs = this.plan, at = uint(K.y).add(b).mul(3).toVar(), A = recs.element(at).toVar(), Q = recs.element(at.add(1)).toVar(), M = recs.element(at.add(2)).toVar(), B = this.book.element(uint(M.x).mul(2)).toVar();
      If(float(c).greaterThanEqual(B.y), () => { Return(); });
      const row = uint(B.x).add(c).mul(SPAN).toVar(), s = T.w.div(K.x).toVar(), a = I.z.mul(TAU).toVar(), big = A.w.mul(this.#own(M.y, I.z).mul(0.55).add(0.7)).toVar(), wide = vec3(I.y, 1, I.y), from = T.xyz.sub(this.eye).toVar(),
        place = i => A.xyz.add(turn(Q, table.element(row.add(i * 2)).xyz.mul(big))), m = place(2).toVar(), high = m.y.div(K.x).max(0).toVar(), along = table.element(row.add(2)).w, sky = table.element(row.add(4)).w, { twig, d, reach } = this.#near(table, pages, row, { A, Q, big, s, a, I, from });
      If(d.greaterThanEqual(reach), () => { Return(); });
      const W0 = this.twig.element(twig.mul(3)).toVar(), W1 = this.twig.element(twig.mul(3).add(1)).toVar();
      const moved = this.#moved({ T, I, K, s, a, spot, who1: float(who), high, tip: along.mul(along).mul(A.w), phase: M.y, mid: A.xyz.add(turn(Q, vec3(0, 0, this.long.element(uint(M.x)).mul(big).mul(0.75)))) }), sway = moved(t.time).toVar(),
        lay = p => spin(a, this.#bend(I.z, p.y.div(K.x).max(0), p).mul(wide)).add(sway).toVar(), P = Array.from({ length: ROWS }, (_, i) => lay(i === 2 ? m : place(i))), per = big.mul(s).toVar(),
        S = Array.from({ length: ROWS }, (_, i) => spin(a, turn(Q, table.element(row.add(i * 2 + 1)).xyz.mul(big)).mul(wide)).mul(s).toVar()), size = length(S[2]).toVar(), centre = P[2].mul(s).add(from).toVar(), r = length(P[4].sub(P[0])).mul(s).mul(0.55).add(size.mul(W1.z)).toVar();
      const inView = float(1).toVar();
      for (let i = 0; i < 4; i++) { const p = this.planes.element(i); inView.mulAssign(step(r.negate(), dot(p.xyz, centre.add(this.eye)).add(p.w))); }
      If(inView.lessThan(0.5), () => { Return(); });
      // Where a needle is thinner than a dot, fewer and thicker ones cover as much. While a twig melts into its picture, they go one by one.
      const melt = smoothstep(reach, reach.mul(0.8), d).toVar(), thin = float(0.0013).mul(size).div(this.dot.mul(d).mul(2)).clamp(0.12, 1).toVar(), pieces = W0.y.mul(thin.mul(1.2).clamp(0.2, 1)).max(30).min(W0.y).div(5).ceil().mul(5).toVar(),
        wish = W0.z.mul(thin).toVar(), much = float(PACKS_MAX * 0.9).div(max(float(atomicLoad(counts.element(uint(WISHED)))), 1)).min(1), shown = max(wish.mul(much).mul(melt), 8).toVar();
      atomicAdd(counts.element(uint(WISH)), uint(pieces.add(wish).div(PACK).ceil()));
      const page = atomicAdd(counts.element(uint(SHEET)), uint(1)).add(1).toVar(); // the first one is taken, see `ease`
      If(page.greaterThanEqual(uint(SHEET_MAX)), () => { Return(); });
      const o = page.mul(PAGE).toVar(), put = (i, v) => pages.element(o.add(i)).assign(v), dust = this.#dust(K1, I, T, gone).toVar(), crumbs = W0.w.mul(thin.mul(2).min(1)).toVar(), shade = p => {
        const wp = p.mul(s).add(T.xyz).toVar(), lit = t.castFor(wp.add(t.sunDir.mul(T.w.mul(0.3).add(1.4))), wp, this.eye).toVar(); // no camera in here: castOne would ask for one
        return inside({ p, l: t.sunDir, size: vec4(K.x, 0, K.z.mul(I.y), K.w), shape: K1.xy, sun: lit }).mul(vec2(lit, 1)).toVar();
      }, near = shade(P[0]), out = shade(P[4]);
      const free = [table.element(row).w, size, W1.x, W1.y, W0.x];
      for (let i = 0; i < ROWS; i++) { put(i * 2, vec4(P[i].mul(s).add(from), free[i])); put(i * 2 + 1, vec4(S[i], [pieces, shown, W1.w, I.z, float(slot)][i])); }
      put(10, vec4(near.x, out.x, near.y.add(out.y).mul(0.5).mul(sky).mul(M.z).mul(this.#stand(fract(I.x).div(0.9), high)), sky.mul(0.5).add(0.5)));
      put(11, vec4(sway.sub(moved(this.before)).mul(s), melt));
      put(12, vec4(dust, W0.z, crumbs, M.y.mul(37).add(float(c).mul(0.73)).add(I.z.mul(91))));
      put(13, vec4(d, per, W0.y, 0));
      const send = (bin, start, cap, n) => {
        const i = atomicAdd(counts.element(uint(bin)), n).toVar();
        Loop({ start: uint(0), end: n, type: 'uint', condition: '<' }, ({ i: q }) => { If(i.add(q).lessThan(uint(cap)), () => { list.element(uint(start).add(i).add(q)).assign(page.bitOr(q.shiftLeft(uint(12)))); }); });
      };
      send(PACKS, PACKS_AT, PACKS_MAX, uint(pieces.add(shown).div(PACK).ceil()));
      If(dust.greaterThan(0.12), () => { send(CRUMBS, CRUMBS_AT, CRUMBS_MAX, uint(crumbs.div(PACK).ceil())); });
    })().computeKernel([64]);
  }
  /** Of a sheet with a twig's picture: how much of it has given way to real needles, 0 to 1. Only the two finest levels of a bough can have any. */
  #given({ k, b, I, T, a, s }) {
    const recs = this.plan, table = storage(this.table, 'vec4', this.table.count).toReadOnly(), pages = storage(this.pages, 'vec4', SHEET_MAX * PAGE).toReadOnly();
    return Fn(() => {
      const out = float(0).toVar();
      If(this.real.greaterThan(0.5).and(length(T.xz.sub(this.eye.xz)).lessThan(T.w.mul(0.5).add(NEEDLES * 1.6 + 1))), () => { // trees further away need not ask
        const at = uint(this.kind.element(k.mul(4)).y).add(b.min(uint(254))).mul(3).toVar(), M = recs.element(at.add(2)).toVar(), B = this.book.element(uint(M.x).mul(2)).toVar(), B1 = this.book.element(uint(M.x).mul(2).add(1)).toVar(), no = float(vertexIndex).sub(B.z).toVar(), per = float(B.w).toVar();
        If(float(vertexIndex).greaterThanEqual(B1.x), () => { no.assign(float(vertexIndex).sub(B1.x)); per.assign(B1.y); }); // the second level comes after the first in the store
        If(no.greaterThanEqual(0).and(no.lessThan(B.y.mul(per))), () => {
          const A = recs.element(at).toVar(), Q = recs.element(at.add(1)).toVar(), big = A.w.mul(this.#own(M.y, I.z).mul(0.55).add(0.7)), { d, reach } = this.#near(table, pages, uint(B.x.add(floor(no.div(per).add(1e-3)))).mul(SPAN).toVar(), { A, Q, big, s, a, I, from: T.xyz.sub(this.eye) });
          out.assign(smoothstep(reach.mul(0.9), reach.mul(0.72), d));
        });
      });
      return out;
    })();
  }
  /** What a corner of a pack belongs to: its page, the number of its triangle there, which corner it is, and how a place on the twig lies seen from the eye. */
  #pack() {
    const e = storage(this.list, 'uint', WHOLE).toReadOnly().element(instanceIndex).toVar(), o = e.bitAnd(uint(4095)).mul(PAGE).toVar(), pages = storage(this.pages, 'vec4', SHEET_MAX * PAGE).toReadOnly(), page = i => pages.element(o.add(i)), table = storage(this.table, 'vec4', this.table.count).toReadOnly(),
      no = e.shiftRight(uint(12)).mul(PACK).add(vertexIndex.div(uint(3))).toVar(), corner = vertexIndex.mod(uint(3)).toVar(), foot = page(4).w, end = page(6).w, size = page(2).w;
    const lie = p => {
      const g = p.z.sub(foot).div(end.sub(foot)).mul(ROWS - 1).toVar(), j = g.floor().clamp(0, ROWS - 2).toVar(), f = g.sub(j), r = uint(j).mul(2).toVar(), M0 = page(r).xyz.toVar(), M1 = page(r.add(2)).xyz.toVar(), X = mix(page(r.add(1)).xyz, page(r.add(3)).xyz, f).toVar(), Z = normalize(M1.sub(M0)).toVar(), Y = normalize(cross(Z, X)).mul(size).toVar();
      return { at: mix(M0, M1, f).add(X.mul(p.x)).add(Y.mul(p.y.sub(page(0).w.mul(abs(p.x))))).toVar(), way: v => X.mul(v.x).add(Y.mul(v.y)).add(Z.mul(v.z).mul(size)), place: g.div(ROWS - 1).clamp(0, 1) };
    };
    return { page, table, no, corner, lie, size, first: uint(page(8).w) };
  }
  /** The light on a twig, as worked out once for all of it. */
  #lamp(page, place) {
    const L = page(10), air = this.#air(uint(page(9).w)), lit = varying(vec2(mix(L.x, L.y, place).mul(air.sunny).mul(L.w), L.z));
    return { air, sun: lit.x, open: lit.y };
  }
  #fleck(geo, seen, colour, page, depth) {
    const t = this.t, m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), rel = varying(seen), wp = rel.add(cameraWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz), slid = varying(page(11).xyz); // the eye out of the camera's own matrix: with a vertexNode three.js asks for the inverse projection by itself, and who asks first settles the order of the numbers all programs share (warm.mjs)
    m.vertexNode = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(seen, 0)).xyz, 1)); // counted from the eye: five kilometres from the middle of the map a needle would tremble
    m.colorNode = colour(wp);
    if (depth) m.depthNode = depth;
    const v0 = t.viewProj.mul(vec4(wp, 1)), v1 = t.prevViewProj.mul(vec4(wp.sub(slid), 1));
    m.mrtNode = mrt({ velocity: vec4(v0.xy.div(v0.w).sub(v1.xy.div(v1.w)), 0, 1) });
    return new THREE.Mesh(geo, m);
  }
  #packs() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Int8Array(PACK * 3 * 4), 4));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(PACK * 3).map((_, i) => i), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g.setIndirect(this.args, []);
  }
  /** Needles are single slim triangles, shoots flat pieces; both turn to the eye and take the light as if they were round. */
  #needles() {
    const { page, table, no, corner, lie, size, first } = this.#pack(), pieces = page(1).w, shown = page(3).w, kind = page(5).w, u = page(7).w, colours = uniformArray(thorns.colours);
    const row = float(no).lessThan(pieces).select(no, no.sub(uint(pieces)).add(uint(page(13).z))).mul(2).toVar(); // far shoots are left out, needles follow after the last
    const E0 = table.element(first.add(row)).toVar(), E1 = table.element(first.add(row).add(1)).toVar(), there = lie(E0.xyz), wood = E0.w.lessThan(0).toVar(), point = E0.w.lessThan(-2.5), other = E0.w.lessThan(-1.5).and(point.not()), square = wood.and(point.not()), one = float(corner.equal(uint(1))), two = float(corner.equal(uint(2))),
      left = float(no).sub(pieces).toVar(), grown = wood.select(float(1), shown.sub(left).div(shown.mul(0.25)).clamp(0, 1)).toVar(),
      far = other.select(one.oneMinus(), two).toVar(), across = square.select(other.select(corner.equal(uint(0)).select(-1, 1), one.mul(2).sub(1)), one.sub(corner.equal(uint(0)).select(1, 0))).toVar(), // V: a shoot ends where the next piece begins, also on a bent twig
      V = Fn(() => {
        const v = there.way(E1.xyz).toVar();
        If(wood, () => v.assign(lie(E0.xyz.add(E1.xyz)).at.sub(there.at)));
        return v;
      })().mul(grown).toVar(), d = max(length(there.at), 0.02).toVar(), side = normalize(cross(V.add(vec3(1e-7, 0, 0)), there.at)).toVar(), thick = max(E1.w.mul(size).mul(wood.select(float(0.58), smoothstep(0.25, 1, d).mul(0.45).add(1))), this.dot.mul(d).mul(wood.select(1.1, 1.6))).mul(grown).toVar(),
      seen = there.at.add(V.mul(far)).add(side.mul(across).mul(thick.mul(0.5))), face = normalize(cross(V, side)).toVar(), toEye = face.mul(dot(face, there.at).lessThan(0).select(1, -1)),
      N = varying(toEye.mul(0.6).add(side.mul(across).mul(0.85)).add(normalize(V.add(1e-7)).mul(far.mul(0.25)))), look = varying(vec4(E0.w.clamp(0, 2), far, float(wood), u)), base = uint(kind).mul(3), dark = varying(colours.element(base).xyz), light = varying(colours.element(base.add(1)).xyz), bark = varying(colours.element(base.add(2)).xyz), { air, sun, open } = this.#lamp(page, there.place);
    this.needleGeo = this.#packs();
    return this.#fleck(this.needleGeo, seen, wp => Fn(() => {
      const isWood = step(0.5, look.z), needle = look.x.greaterThan(1.5).select(vec3(0.1, 0.062, 0.028), mix(dark, light, look.x.min(1))).mul(this.#tint(look.w, float(0))), plain = mix(needle.mul(mix(float(0.62), float(1.12), look.y)), bark.mul(0.8), isWood).toVar(), grey = dot(plain, vec3(0.3, 0.55, 0.15)); // as in the pictures
      return vec4(this.#light({ albedo: mix(vec3(grey), plain, isWood.mul(-0.3).add(0.78)).mul(isWood.mul(-0.4).add(1.12)), n: normalize(N), snow: float(0), thin: float(1), wood: isWood.mul(0.55) }, wp, sun, open.mul(mix(look.y.mul(0.3).add(0.85), float(0.8), isWood)), air, air.field), 1);
    })(), page);
  }
  /** Snow on the shoots: soft crumbs side by side, thick where much of it lies, with the needles sticking out between them. */
  #crumbs() {
    const t = this.t, { page, table, no, corner, lie, size, first } = this.#pack(), D = page(12), pieces = page(13).z, E = first.add(uint(pieces.add(D.y)).add(no).mul(2)).toVar(), E0 = table.element(E).toVar(), E1 = table.element(E.add(1)).toVar(), there = lie(E0.xyz), way = normalize(there.way(E1.xyz)).toVar(),
      lump = t.noiseAt(E0.xyz.mul(9).add(D.w)).sub(0.5).mul(1.5).add(t.noiseAt(E0.xyz.mul(37).add(D.w)).sub(0.5).mul(0.7)), much = float(no).greaterThanEqual(D.z).select(0, smoothstep(D.x.oneMinus(), D.x.oneMinus().add(0.45), lump.add(0.5))).mul(smoothstep(0.93, 0.6, abs(way.y))).mul(page(11).w).toVar(),
      r = max(E1.w.mul(size).mul(much.mul(0.8).add(0.25)), this.dot.mul(length(there.at)).mul(0.9)).mul(step(0.03, much)).mul(smoothstep(0.1, 0.35, length(there.at))).toVar(), to = normalize(there.at).negate().toVar(), flat = way.sub(to.mul(dot(way, to))).add(vec3(1e-4, 0, 0)).toVar(), right = normalize(flat).toVar(), up = cross(to, right).toVar(), stretch = length(flat).mul(0.7).add(1.05), // laid along the shoot: a roll, not a string of pearls
      turnBy = float(corner).mul(TAU / 3).add(E0.w.mul(TAU)), q = vec2(cos(turnBy), sin(turnBy)).mul(2),
      seen = there.at.add(vec3(0, r.mul(0.55).add(size.mul(0.002)), 0)).add(right.mul(q.x.mul(stretch)).add(up.mul(q.y)).mul(r)), Q = varying(q), seed = varying(E0.w), R = varying(right), U = varying(up), To = varying(to), { air, sun, open } = this.#lamp(page, there.place);
    this.crumbGeo = this.#packs();
    // every crumb is a ball for the depth too, so neighbours run into each other without an edge
    const round = varying(seen).add(To.mul(varying(r).mul(sqrt(max(dot(Q, Q).oneMinus(), 0))))), spot = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(round, 0)).xyz, 1));
    return this.#fleck(this.crumbGeo, seen, wp => Fn(() => {
      const rag = t.noiseAt(vec3(Q.mul(0.9), seed.mul(90))).sub(0.5).mul(1.1).add(t.noiseAt(vec3(Q.mul(2.7), seed.mul(40))).sub(0.5).mul(0.6)), d = length(Q).add(rag).toVar();
      Discard(above0(d.oneMinus()).not());
      // the same dents and grains as the snow of the cushions (#surface), and blue light from below
      const n0 = normalize(R.mul(Q.x).add(U.mul(Q.y)).add(To.mul(sqrt(max(d.mul(d).oneMinus(), 0.03))))).toVar(), grain = wp.sub(vec3(floor(this.eye.x), 0, floor(this.eye.z))), bump = t.slopeAt(grain.mul(131)).mul(0.22).add(t.slopeAt(vec3(Q.mul(1.4), seed.mul(70))).mul(0.2)), n = normalize(n0.mul(0.8).add(vec3(0, 0.25, 0)).sub(bump)).toVar();
      return vec4(this.#light({ albedo: vec3(0.9, 0.925, 0.96).mul(mix(vec3(1), vec3(0.66, 0.8, 1), smoothstep(0.35, -0.6, n0.y))), n, snow: float(1), thin: smoothstep(0.5, 1, d).mul(0.6), wood: float(0), ...(t.lies && { gaps: float(0.45), depth: smoothstep(1, 0.4, d).mul(0.03) }) }, wp, sun, open.mul(smoothstep(-0.9, 0.7, n0.y).mul(0.45).add(0.55)), air, air.field), 1);
    })(), page, spot.z.div(spot.w));
  }
  /** Shade of the mountain (sunny: once per tree), of other trees and of houses. The test starts outside the crown: the tree's own shade is worked out exactly. */
  #sun(sunny, wp, h) {
    return sunny.mul(this.t.castOne(wp.add(this.t.sunDir.mul(h.mul(0.3).add(1.4))), wp));
  }
  /** Take the pictures: every kind from all sides, drawn twice as fine and then averaged down. */
  #film() {
    const opts = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, count: 2 },
      name = rt => {
        rt.textures[0].name = 'output'; rt.textures[1].name = 'second';
        rt.textures[0].colorSpace = THREE.SRGBColorSpace; rt.textures[1].colorSpace = THREE.NoColorSpace;
        return rt;
      };
    this.film = name(new THREE.RenderTarget(PILES * SIDES * TW, PILE * RISES.length * TH, { ...opts, generateMipmaps: true, depthBuffer: false }));
    this.rough = name(new THREE.RenderTarget(SIDES * TW * 2, RISES.length * TH * 2, { ...opts, minFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true, samples: 4 }));
    for (const x of this.film.textures) (maps < 2 ? slim.take(x) : x).anisotropy = 2; // packed it shows faintly in the crowns (2 % of the dots by more than 6 of 255): not with the full maps
    const views = SIDES * RISES.length, entries = [], args = [], runs = kinds.map(() => ({ leaf: [], solid: [] }));
    kinds.forEach((k, ki) => {
      const by = new Map(), put = (key, e) => (by.has(key) ? by.get(key).push(e) : by.set(key, [e]));
      for (let b = 0; b < k.count; b++) {
        const o = (k.first + b) * 12, lib = records[o + 8], load = records[o + 11], rise = Math.abs(2 * (records[o + 5] * records[o + 6] - records[o + 7] * records[o + 4])), chance = ((records[o + 9] * 17.7) % 1) - 0.5, // the same choice as in #pick
          w = this.t.lies ? (load < 0 ? 0.75 * Math.min(Math.max((0.92 - rise) / 0.2, 0), 1) : load * 0.4 + 0.6) * LADEN + chance * 0.4 : load * FULL + chance * 0.62, heavy = w > (this.t.lies ? 0.45 : 0.6) ? 'snow0' : w > 0.26 ? 'snow1' : null, s = boughs[lib].lod[2];
        put(`leaf ${s.leaf}`, b); put(`solid ${s.solid}`, b);
        if (heavy) put(`solid ${s[heavy]}`, b);
      }
      put(`solid ${k.lod[2].solid}`, 255);
      for (const [key, all] of by) {
        const [part, range] = key.split(' '), [first, count, corner] = range.split(',').map(Number);
        if (!count) continue;
        runs[ki][part].push(args.length * 4);
        args.push(count, all.length * views, first, corner, entries.length);
        for (let v = 0; v < views; v++) for (const b of all) entries.push(b | (v << 8) | (ki << 16));
      }
    });
    const list = storage(new THREE.StorageBufferAttribute(new Uint32Array(entries), 1), 'uint', entries.length).toReadOnly(), ind = new THREE.IndirectStorageBufferAttribute(new Uint32Array(args), 1), rises = uniformArray(RISES);
    const mat = isLeaf => {
      const e = list.element(instanceIndex), b = e.bitAnd(uint(255)), v = e.shiftRight(uint(8)).bitAnd(uint(255)), k = e.shiftRight(uint(16)), K = this.kind.element(k.mul(4)), K1 = this.kind.element(k.mul(4).add(1)), K2 = this.kind.element(k.mul(4).add(2)), g = this.#shape(k, b, null, isLeaf),
        col = float(v.mod(uint(SIDES))), row = v.div(uint(SIDES)), a = col.mul(TAU / SIDES), el = rises.element(row), tw = vec3(sin(a).mul(cos(el)), sin(el), cos(a).mul(cos(el))), rt = vec3(cos(a), 0, sin(a).negate()), up = vec3(sin(a).mul(sin(el)).negate(), cos(el), cos(a).mul(sin(el)).negate()),
        c = g.p.sub(vec3(0, K2.w, 0)), x = dot(c, rt).div(K2.x).clamp(-0.99, 0.99), y = dot(c, up).div(K2.y).clamp(-0.995, 0.995), z = dot(c, tw).div(K2.x), what = attribute('what', 'vec4');
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: isLeaf ? THREE.DoubleSide : THREE.FrontSide });
      m.vertexNode = vec4(col.add(0.5).add(x.mul(0.5)).div(SIDES).mul(2).sub(1), float(1).sub(float(row).add(0.5).sub(y.mul(0.5)).div(RISES.length).mul(2)), z.mul(0.24).add(0.5), 1);
      const N = varying(g.n), U = varying(g.u), W = varying(what), q = varying(g.p), R = varying(rt), Up = varying(up), To = varying(tw), some = varying(vec4(K1.w, this.t.lies ? float(0.8) : K1.z.mul(0.85), z, what.w.mul(g.shade))), bark = some.x, dust = some.y, Z = some.z, op = some.w;
      const s = Fn(() => {
        const x = this.#surface(isLeaf, N, U, W, q, bark, dust, To.negate(), float(0), this.t.lies && { still: q, film: true, twigs: varying(step(0.5, this.kind.element(k.mul(4).add(3)).w)) });
        if (isLeaf) Discard(x.cover.lessThan(grainOf(float(3)).mul(0.86).add(0.08)));
        return mat4of(x, R, Up, Z, op, isLeaf);
      });
      const r = s().toVar();
      m.colorNode = r.element(0);
      m.mrtNode = mrt({ second: r.element(1) });
      return m;
    };
    const mat4of = (x, R, Up, Z, op, isLeaf) => mat4(vec4(x.plain ? vec3(dot(x.plain, GREY), ...(isLeaf ? [x.snow.mul(1 - NEEDLE).add(NEEDLE), 0] : [0, x.snow])) : x.albedo, 1), // where snow lies as in wobble-fx: how bright needles and wood are, loose snow among the needles, thick snow. Each is lit as on the model
      vec4(dot(x.n, R).mul(0.5).add(0.5), dot(x.n, Up).mul(0.5).add(0.5), Z.mul(0.5).add(0.5).clamp(0, 1), op.mul(0.8).add(0.2)), vec4(0), vec4(0));
    const ml = mat(true), ms = mat(false);
    this.sets = kinds.map((k, i) => {
      const stage = new THREE.Scene();
      for (const [m, p] of [[ml, 'leaf'], [ms, 'solid']]) {
        if (!runs[i][p].length) continue;
        const o = new THREE.Mesh(shapes().setIndirect(ind, runs[i][p]), m);
        o.frustumCulled = false;
        stage.add(o);
      }
      return stage;
    });
    this.shelf = uniform(0);
    const cm = new THREE.MeshBasicNodeMaterial({ fog: false, depthTest: false, depthWrite: false, blending: THREE.NoBlending, transparent: true }), rows = PILE * RISES.length, pile = floor(this.shelf.div(PILE)), uvq = positionGeometry.xy.mul(vec2(0.5, -0.5)).add(0.5);
    cm.vertexNode = vec4(pile.add(uvq.x).div(PILES).mul(2).sub(1), float(1).sub(this.shelf.sub(pile.mul(PILE)).add(uvq.y).mul(RISES.length).div(rows).mul(2)), 0.5, 1);
    cm.colorNode = texture(this.rough.textures[0], varying(uvq));
    cm.mrtNode = mrt({ second: texture(this.rough.textures[1], varying(uvq)) });
    const copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cm);
    copy.frustumCulled = false;
    this.copy = new THREE.Scene();
    this.copy.add(copy);
  }
  develop(renderer) {
    if (this.ready) return;
    this.ready = true;
    const a = renderer.getClearAlpha(), c = renderer.getClearColor(new THREE.Color()), auto = renderer.autoClear, was = renderer.getMRT(), cam = new THREE.OrthographicCamera();
    renderer.setClearColor(0, 0);
    renderer.setMRT(mrt({ output, second: vec4(0) }));
    this.sets.forEach((s, i) => {
      renderer.autoClear = true;
      renderer.setRenderTarget(this.rough);
      renderer.render(s, cam);
      this.shelf.value = i;
      renderer.autoClear = i === 0;
      renderer.setRenderTarget(this.film);
      renderer.render(this.copy, cam);
    });
    renderer.setRenderTarget(null);
    renderer.setMRT(was);
    renderer.autoClear = auto;
    renderer.setClearColor(c, a);
    this.rough.dispose();
    this.sets = this.copy = null;
    for (const x of this.film.textures) slim.pack(x);
  }
  #card(geo, cast) {
    const t = this.t, who = storage(cast ? this.castList : this.cardList, 'uint', CARDS).toReadOnly().element(instanceIndex), T = storage(this.trees, 'vec4', this.n).toReadOnly().element(who), I = storage(this.info, 'vec4', this.n).toReadOnly().element(who),
      k = uint(I.x), K = this.kind.element(k.mul(4)), K1 = this.kind.element(k.mul(4).add(1)), K2 = this.kind.element(k.mul(4).add(2)), s = T.w.div(K.x);
    const mid = T.xyz.add(vec3(0, K2.w.mul(s), 0)), see = cast ? t.sunDir : normalize(this.eye.sub(mid)), az = atan(see.x, see.z), el = asin(see.y.clamp(-1, 1)).clamp(-0.12, 1.0),
      right = vec3(cos(az), 0, sin(az).negate()), up = vec3(sin(az).mul(sin(el)).negate(), cos(el), cos(az).mul(sin(el)).negate()), to = vec3(sin(az).mul(cos(el)), sin(el), cos(az).mul(cos(el))),
      f = positionGeometry.y.mul(-0.5).add(0.5), slim = this.kind.element(k.mul(4).add(3)).w.lessThan(1.5).select(pow(f, K1.x).mul(0.8).add(max(sin(el), 0).mul(0.3)).add(0.2).min(1), 1), g = vec2(positionGeometry.x.mul(slim), cast ? positionGeometry.y.lessThan(-0.9).select(float(-1.7), positionGeometry.y) : positionGeometry.y),
      half = K2.xy, wp = mid.add(right.mul(g.x.mul(half.x).mul(I.y)).add(up.mul(g.y.mul(half.y))).mul(s));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), at = varying(g), angle = varying(fract(az.div(TAU).sub(I.z).add(2)).mul(SIDES)), one = varying(vec4(el, floor(I.x), I.z, I.y)), rise = one.x, id = one.y, u = one.z, wide = one.w, two = varying(vec4(half, s, this.#load(I, T))), H = two.xy, S = two.z, load = two.w,
      film = this.film.textures[0], film2 = this.film.textures[1], rows = PILE * RISES.length, no = floor(id.add(0.5)), pile = floor(no.div(PILE).add(1e-3)), shelf = no.sub(pile.mul(PILE)), d = length(T.xyz.sub(this.eye));
    m.positionNode = wp;
    // One of the nearest pictures, chosen pixel by pixel. Its depth moves every point to where it belongs from here, so the pictures agree.
    const look = (pick, pick2, low = at.y) => {
      const c0 = floor(angle), c = c0.add(step(pick, smoothstep(0.3, 0.7, angle.sub(c0)))), r = step(pick2, smoothstep(0.25, 0.75, rise.sub(RISES[0]).div(RISES[1] - RISES[0]))), da = angle.sub(c).mul(TAU / SIDES), de = rise.sub(mix(float(RISES[0]), float(RISES[1]), r)),
        cell = q => vec2(c.mod(SIDES).add(0.5).add(q.x.clamp(-0.985, 0.985).mul(0.5)).div(SIDES).add(pile).div(PILES), shelf.mul(RISES.length).add(r).add(0.5).sub(q.y.clamp(-0.99, 0.99).mul(0.5)).div(rows)),
        dx = at.dFdx(), dy = at.dFdy(), gx = vec2(dx.x.div(2 * SIDES * PILES), dx.y.div(-2 * rows)), gy = vec2(dy.x.div(2 * SIDES * PILES), dy.y.div(-2 * rows)),
        px = max(length(dx.mul(vec2(TW / 2, TH / 2))), length(dy.mul(vec2(TW / 2, TH / 2)))).toVar(), q = vec2(at.x, low).toVar();
      If(px.lessThan(1.7), () => {
        const a0 = texture(film, cell(q)).grad(gx, gy).a.toVar(), z = texture(film2, cell(q)).grad(gx, gy).z.div(max(a0, 0.05)).mul(2).sub(1).mul(step(0.1, a0)).toVar();
        q.assign(vec2(at.x.mul(cos(da)).add(z.mul(sin(da))), low.mul(cos(de)).add(z.mul(sin(de)).mul(H.x.div(H.y)))));
      });
      const fine = cast || !looks.many ? null : evenly(dx.mul(vec2(TW / 2, TH / 2)), dy.mul(vec2(TW / 2, TH / 2))).toVar();
      return { a: () => texture(film, cell(q)).grad(gx, gy).toVar(), b: () => texture(film2, cell(q)).grad(gx, gy).toVar(), px, once: g => texture(film, cell(q)).level(floor(fine.add(g))).a.toVar() };
    };
    if (cast) {
      m.colorNode = Fn(() => {
        const x = look(float(0.5), float(0.5), max(at.y, -0.9)), a = x.a();
        Discard(a.a.lessThan(0.4).or(grainOf(float(0)).greaterThan(smoothstep(-1.7, -0.98, at.y))));
        const z = x.b().z.div(max(a.a, 0.05)).mul(2).sub(1);
        return vec4(t.castDepth(positionWorld).add(z.mul(H.x).mul(S)), 0, 0, 1);
      })();
      m.userData.cast = m;
      return new THREE.Mesh(geo, m);
    }
    const air = this.#air(instanceIndex.add(NEAR_MAX)), from = this.#switch(I.z, T.w), three = varying(vec4(smoothstep(from, from.add(BAND), d).mul(smoothstep(reachOf(T.w), reachOf(T.w).mul(0.86), d)), this.#sun(air.sunny, wp, T.w).mul(fract(I.x).mul(smoothstep(620, 860, d)).mul(-0.6).add(1)), this.#rush(d), fract(I.x).div(0.9))), fade = three.x, shade = three.y, rush = three.z, field = air.field, R = varying(right), Up = varying(up), To = varying(to), size = varying(vec4(K.x, K2.w, K.z.mul(I.y), K.w)), shape = varying(K1.xy);
    m.colorNode = Fn(() => {
      const grain = grainOf(t.tick.mul(5.588)).toVar(), lot = looks.many ? grainOf(t.tick.mul(5.588), 2).toVar() : grain /* points of one square of two look at the same picture, or there would be no slope between them */, x = look(mix(lot, float(0.5), rush), mix(fract(lot.mul(7.13)), float(0.5), rush)), full = log2(max(x.px, 1)).min(6).mul(0.1).add(1.05).toVar(), whole = looks.many ? null : x.a(),
        here = (a, g) => a.mul(full).greaterThanEqual(mix(fract(g.mul(5.31).add(0.37)).mul(0.29).add(0.285), float(0.38), rush)).and(g.lessThan(fade)),
        once = looks.many ? x.once(lot) : null, lx = once?.dFdx().toVar(), ly = once?.dFdy().toVar(),
        keep = (looks.many ? seen((way, turn) => { const g = fract(grain.add(turn)).toVar(); return here(once.add(lx.mul(way.x)).add(ly.mul(way.y)), g); }).many.greaterThan(0) : here(whole.a, grain)).toVar(), c = vec4(0, 0, 0, 1).toVar();
      Discard(keep.not());
      If(keep, () => {
        const a = whole ?? x.a(), w = max(a.a, 0.02), alb = a.rgb.div(w).toVar() /* most of a tree's picture is empty: its colour is read only where one of the looks sees it */, v = x.b().div(w).toVar(), nx = v.x.mul(2).sub(1), ny = v.y.mul(2).sub(1), nz = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.02)), n = normalize(R.mul(nx).add(Up.mul(ny)).add(To.mul(nz))),
          p = R.mul(at.x.mul(H.x).mul(wide)).add(Up.mul(at.y.mul(H.y))).add(To.mul(v.z.mul(2).sub(1).mul(H.x))).add(vec3(0, size.y, 0)), own = inside({ p, l: t.sunDir, size, shape, sun: shade }).toVar(), open = v.w.sub(0.2).div(0.8), snow = smoothstep(0.34, 0.66, dot(alb, vec3(0.3, 0.4, 0.3))).toVar();
        const look4 = this.kind.element(uint(no).mul(4).add(3)).toVar(), plain = look4.xyz,
          tint = this.#tint(u, look4.w), far = smoothstep(1.2, 2.6, x.px).toVar();
        if (t.lies) { // a tree that carries less than the one in the picture: its loose snow thins, and bough after bough has lost its cushion
          const held = load.div(this.full).min(1), holds = held.mul(1.7).sub(0.15).clamp(0, 1).toVar(), loose = alb.y.sub(NEEDLE).max(0).div(1 - NEEDLE).mul(held).toVar(), firm = alb.z.toVar();
          If(firm.greaterThan(0.004).and(holds.lessThan(1)), () => { firm.mulAssign(mix(smoothstep(-0.12, 0.12, holds.sub(t.noiseAt(p.mul(1.6).add(u.mul(300))).sub(0.5).mul(1.9).add(0.5))), holds, far)); });
          // facing: many needles share one dot, and the mean of their directions always points at the eye. So that part of it is held small, and what is missing to a whole length says how far they are spread.
          // firmly: the same for cushions, which lie on boughs and so look up. The pictures are taken level with the tree, but one looks up at its top: snow that faces away from the eye lies hidden there behind the needles that carry it.
          const side = R.mul(nx).add(Up.mul(ny)).toVar(), firmly = normalize(side.add(To.mul(nz.mul(0.4))).add(vec3(0, 0.3, 0))).toVar(), eyeward = normalize(cameraPosition.sub(positionWorld)), away = dot(firmly, eyeward), lum = dot(plain, GREY), facing = side.add(To.mul(nz.min(0.2))).toVar();
          firm.mulAssign(smoothstep(-0.08, 0.1, away)); const bared = alb.z.sub(firm).toVar(); loose.addAssign(bared.mul(held).mul(0.25)); // where a cushion is gone one sees the needles that carried it
          const bark = smoothstep(NEEDLE * 0.7, NEEDLE * 0.2, alb.y).mul(smoothstep(0.75, 0.45, alb.z)).mul(step(look4.w, 1.5)).toVar(); // wood is brown and not green
          c.rgb.assign(this.#light({ albedo: mix(plain.div(lum).mul(tint), BARK.mul(mix(tint, vec3(1), 0.7)), bark).mul(alb.x.add(lum.mul(bared))), n: facing, spread: float(1).sub(dot(facing, facing)).max(0).div(3), firmly, snow: firm, loose, above: t.lies.above(normalize(facing.add(vec3(0, 0.3, 0)))), thin: float(0.6), wood: step(0.5, look4.w), gloss: far.mul(-0.85).add(1), gaps: mix(float(0.55), float(0.3702), t.lies.look.grain), depth: float(0.03) },
            positionWorld, shade.mul(own.x).mul(open.mul(0.5).add(0.5)), own.y.mul(open).mul(this.#stand(three.w, p.y.div(size.x))), air, field));
          return;
        }
        // Far off, snow and needles share one dot. Take them apart, leave as much snow as this tree carries, and colour only the needles.
        const shed = float(0).toVar(), share = dot(alb.sub(plain), vec3(0.3, 0.4, 0.3)).div(dot(vec3(0.88).sub(plain), vec3(0.3, 0.4, 0.3))).clamp(0, 1).mul(load.div(this.full).min(1));
        // clump by clump, where a clump can still be seen
        If(far.lessThan(0.99).and(snow.greaterThan(0.01)), () => { shed.assign(smoothstep(-0.05, 0.05, t.noiseAt(p.mul(6).add(u.mul(300))).sub(0.5).mul(1.9).add(0.5).sub(load.div(this.full)).sub(0.02)).mul(snow).mul(0.92)); });
        alb.assign(mix(mix(alb, plain, shed).mul(mix(tint, vec3(1), snow.mul(shed.oneMinus()))), mix(plain.mul(tint), vec3(0.88, 0.905, 0.94), share), far));
        snow.assign(mix(snow.mul(shed.oneMinus()), share, far));
        c.rgb.assign(this.#light({ albedo: alb, n, snow, thin: float(0.4), wood: step(0.5, look4.w), gloss: far.mul(-0.85).add(1) }, positionWorld, shade.mul(own.x).mul(open.mul(0.5).add(0.5)).mul(0.76), own.y.mul(open).mul(this.#stand(three.w, p.y.div(size.x))).mul(mix(float(1), float(0.69), far.mul(snow.oneMinus()))), air, field)); // 0.69: no lift for needles too far to be seen singly
      });
      return c;
    })();
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    return new THREE.Mesh(geo, m);
  }
  /** The snow at the feet of the trees (what each gets: foot.js), and the pits of clumps that fell from the crown. Drawn from above for the ground. */
  #wells() {
    const t = this.t, MAX = 220, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2), side = 9;
    g.setAttribute('position', q.attributes.position);
    g.setIndex(q.index);
    this.wa = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.wb = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    this.wc = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
    g.setAttribute('wa', this.wa);
    g.setAttribute('wb', this.wb);
    g.setAttribute('wc', this.wc);
    g.instanceCount = 0;
    this.wellGeo = g;
    this.wellMax = MAX;
    const A = attribute('wa', 'vec4'), B = attribute('wb', 'vec4'), C = attribute('wc', 'vec4'), p = A.xy.add(positionGeometry.xy.mul(side)), n = p.sub(t.wellAt).div(32), at = varying(p), a = varying(A), b = varying(B), e = varying(C); // where, trunk, crown | gap, hollow, mound, wind | which way it leans, shade, how wide it stands in the wind
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide });
    m.vertexNode = vec4(n.x, n.y.negate(), 0.5, 1);
    m.colorNode = Fn(() => {
      const d = at.sub(a.xy), far = length(d), r = max(far.sub(a.z), 0), way = d.div(far.max(1e-3)), rag = t.noiseAt(vec3(at.mul(3.2), a.x)).sub(0.5), rag2 = t.noiseAt(vec3(at.mul(13), a.y)).sub(0.5), rag3 = t.noiseAt(vec3(at.mul(1.1), a.x.add(9))).sub(0.5), wind = vec2(...WIND),
        bell = x => exp(x.mul(x).negate()), lean = dot(way, e.xy), // e.xy: down the hill, as long as the ramp is high
        gap = bell(r.div(rag.mul(0.12).add(0.13))), under = smoothstep(1.02, 0.3, far.div(a.w).add(rag3.mul(0.5)).add(rag.mul(0.12))), // the edge of the hollow follows the boughs, and those are not even
        along = dot(d, wind).sub(a.z), beside = d.x.mul(wind.y).sub(d.y.mul(wind.x)).div(e.w.mul(0.7).add(along.max(0).mul(0.12))), tail = smoothstep(0.1, 0.75, along).mul(smoothstep(e.w.mul(5).add(0.9), e.w.mul(1.5), along)).mul(bell(beside)).mul(rag.mul(0.6).add(1)).mul(e.w.mul(0.1).add(0.09)).mul(b.w), // behind it a soft drift
        scoop = bell(far.sub(e.w).div(e.w.mul(0.55))).mul(max(dot(way, wind).negate().mul(1.25).sub(0.25), 0)).mul(rag.mul(0.8).add(1)).mul(0.13).mul(b.w),
        leans = bell(r.div(rag3.mul(0.3).add(0.62))).mul(gap.mul(-0.5).add(1)).mul(lean), // snow against the uphill side, and less of it below
        pits = smoothstep(0.1, 0.3, t.noiseAt(vec3(at.mul(7.5), a.x.add(5))).sub(0.44)).mul(0.055).mul(smoothstep(1.05, 0.45, far.div(a.w))).mul(e.z.mul(0.75).add(0.25)),
        down = gap.mul(b.x).add(under.mul(b.y).mul(lean.mul(0.5).add(1))).add(max(leans, 0).mul(0.6)).add(scoop).add(pits), up = max(leans.negate(), 0).add(bell(far.div(a.w.mul(rag3.mul(0.4).add(0.95)).add(0.2))).mul(b.z).mul(rag.mul(0.35).add(1))).add(tail).add(rag2.add(0.5).mul(0.02).mul(under));
      return vec4(down, up, 0, // colours are cut off below 0, so down and up are kept apart
        gap.mul(0.4).add(under.mul(e.z).mul(0.5)));
    })();
    const deep = (this.deep = new THREE.RenderTarget(1024, 1024, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: false })), stamps = new THREE.Mesh(g, m);
    stamps.frustumCulled = false;
    this.wellScene = new THREE.Scene();
    this.wellScene.add(stamps);
    const s = new THREE.MeshBasicNodeMaterial({ fog: false, depthTest: false, depthWrite: false, transparent: true, blending: THREE.NoBlending }), uvq = varying(positionGeometry.xy.mul(vec2(0.5, -0.5)).add(0.5)), h = (x, y) => { const t = texture(deep.texture, uvq.add(vec2(x, y).div(1024))).level(0); return t.g.sub(t.r); }, c = texture(deep.texture, uvq).level(0);
    s.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    s.colorNode = vec4(c.g.sub(c.r).max(-1.5).add(4), h(1, 0).sub(h(-1, 0)).mul(8).clamp(-3, 3).add(4), h(0, 1).sub(h(0, -1)).mul(8).clamp(-3, 3).add(4), c.a.min(1)); // + 4 for the same reason
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), s);
    face.frustumCulled = false;
    this.slopeScene = new THREE.Scene();
    this.slopeScene.add(face);
  }
  sink(renderer, x, z) {
    const at = this.t.wellAt.value;
    if (Math.abs(at.x - x) < 5 && Math.abs(at.y - z) < 5) return;
    at.set(Math.round(x * 16) / 16, Math.round(z * 16) / 16);
    let n = 0;
    const N = (this.wn ??= new THREE.Vector3()), I = this.I;
    this.around(x, z, 38, (k, T) => {
      if (n >= this.wellMax) return;
      const o = k * 4, kd = kinds[I[o] | 0], s = T[o + 3] / kd.H;
      this.normal(T[o], T[o + 2], N);
      const trunk = kd.r0 * s * 1.35, crown = Math.min(kd.reach * s * I[o + 1], 7), flat = Math.hypot(N.x, N.z) || 1,
        f = footOf({ height: T[o + 3], crown, low: kd.foot * s, trunk, roof: kd.roof ?? (kd.evergreen ? 1 : 0.2), load: I[o + 3] * Math.min(this.laden.value ?? 1, 1), loose: this.t.looseAt?.(T[o], T[o + 2]), steep: flat / Math.max(N.y, 0.2), shelter: Math.min((I[o] % 1) / 0.9, 1), luck: I[o + 2] });
      this.wa.array.set([T[o], T[o + 2], trunk, crown], n * 4);
      this.wb.array.set([f.gap, f.under, f.mound, f.blown], n * 4);
      this.wc.array.set([(N.x / flat) * f.ramp, (N.z / flat) * f.ramp, f.shade, f.wide], n * 4);
      n++;
    });
    this.wellGeo.instanceCount = n;
    this.litter.set(add => this.around(x, z, 17, (k, T) => {
      const o = k * 4, kd = kinds[I[o] | 0], s = T[o + 3] / kd.H;
      this.normal(T[o], T[o + 2], N);
      add({ x: T[o], y: T[o + 1], z: T[o + 2], reach: Math.min(kd.reach * s * I[o + 1], 4), nx: N.x / N.y, nz: N.z / N.y, r: kd.r0 * s * 1.35, chance: I[o + 2], species: kd.species, snow: I[o + 3], evergreen: kd.evergreen });
    }));
    this.wa.needsUpdate = this.wb.needsUpdate = this.wc.needsUpdate = true;
    const a = renderer.getClearAlpha(), c = renderer.getClearColor(new THREE.Color()), cam = (this.flat ??= new THREE.OrthographicCamera());
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.deep);
    renderer.render(this.wellScene, cam);
    renderer.setRenderTarget(this.t.wells);
    renderer.render(this.slopeScene, cam);
    renderer.setRenderTarget(null);
    renderer.setClearColor(c, a);
  }
  /** Once a frame: which trees are in view, and as what. */
  choose(renderer, cam) {
    this.develop(renderer);
    const f = (this.f ??= new THREE.Frustum()), m = (this.m ??= new THREE.Matrix4());
    f.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), renderer.coordinateSystem, cam.reversedDepth);
    for (let i = 0; i < 4; i++) {
      const p = f.planes[i];
      this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
    this.before.value = this.was ?? this.t.time.value;
    {
      const e = cam.matrixWorld.elements, L = (this.last ??= { x: e[8], y: e[9], z: e[10], p: cam.position.clone() }), dots = 450 / Math.tan((cam.fov * Math.PI) / 360),
        cut = cam.position.distanceTo(L.p) > 25, // nobody moves so far in one picture: the camera was put somewhere else
        turned = cut ? 0 : Math.acos(Math.min(1, e[8] * L.x + e[9] * L.y + e[10] * L.z)) * dots, went = cut ? 0 : cam.position.distanceTo(L.p) * dots, ease = (u, v) => { u.value = cut ? 0 : u.value + (Math.min(v, 400) - u.value) * (v > u.value ? 0.5 : 0.12); };
      ease(this.swing, turned);
      ease(this.glide, went);
      const fast = Math.min(Math.max((this.glide.value - 80) / 160, 0), 1);
      this.calm.value = 1 - 0.45 * fast * fast * (3 - 2 * fast); // from some 25 km/h on
      Object.assign(L, { x: e[8], y: e[9], z: e[10] });
      L.p.copy(cam.position);
    }
    this.eye.value.copy(cam.position);
    if (this.t.wells) this.sink(renderer, cam.position.x, cam.position.z);
    this.#settle();
    this.zoom.value = Math.min(Math.max(0.7 / Math.tan((cam.fov * Math.PI) / 360), 0.8), 1.6);
    // Thick forest gets a shorter reach for full models. It eases there, so nothing jumps.
    if ((this.wait -= 1) <= 0) {
      this.wait = 12;
      let k = 0, wide = 0;
      const { x, z } = cam.position;
      this.around(x, z, 62 * WIDER, (i, T) => { wide++; if ((T[i * 4] - x) ** 2 + (T[i * 4 + 2] - z) ** 2 < 62 * 62) k++; });
      const room = Math.sqrt(78 / Math.max(k, 1));
      this.want = Math.min(this.far, Math.max(this.thick, room));
      this.hold = Math.max(this.want, this.least, Math.min(this.far * this.more, room, WIDER * Math.sqrt(78 / Math.max(wide, 1)))); // a tree that stands alone keeps its boughs much further: there one would see it change
    }
    this.lod.value += (this.want - this.lod.value) * 0.03;
    this.stay.value += ((this.hold ?? this.want) - this.stay.value) * 0.03;
    const B = this.balls, P = this.planes.array, out = this.blocks.array, { x, y, z } = cam.position;
    let seen = 0;
    for (let b = 0; b < B.length; b += 4) {
      const bx = B[b], by = B[b + 1], bz = B[b + 2], r = B[b + 3];
      if ((bx - x) ** 2 + (by - y) ** 2 + (bz - z) ** 2 > (REACH + r) ** 2) continue;
      let k = 0;
      while (k < 4 && P[k].x * bx + P[k].y * by + P[k].z * bz + P[k].w > -r) k++;
      if (k === 4) out[seen++] = b / 4;
    }
    this.blocks.clearUpdateRanges();
    this.blocks.addUpdateRange(0, Math.max(seen, 1));
    this.blocks.needsUpdate = true;
    // Even an empty draw costs the chip time. Only shapes that some near tree in view can be using are offered at all.
    const W = this.wanted.fill(0), T = this.T, I = this.I, scale = this.lod.value * this.zoom.value;
    let close = 0, real = false; // real: a tree with needles stands within reach
    this.around(x, z, this.stay.value * this.zoom.value * 54 + 2.5 + BAND + 1, i => {
      close++;
      const o = i * 4, h = T[o + 3], low = T[o + 1];
      for (let k = 0; k < 4; k++) if (P[k].x * T[o] + P[k].y * (low + h / 2) + P[k].z * T[o + 2] + P[k].w <= -(h * 0.62 + 0.5)) return;
      const k = I[o] | 0, kd = kinds[k], s = h / kd.H, R = (kd.reach * 1.3 + 4.5) * s + 0.5, flat = Math.hypot(T[o] - x, T[o + 2] - z), up = Math.max(y - low - h * 1.1, low - y, 0), tall = Math.max(Math.abs(y - low), Math.abs(y - low - h * 1.1)),
        least = (Math.max(Math.hypot(Math.max(flat - R, 0), up) - 1, 0) * 0.86) / scale, most = (Math.hypot(flat + R, tall) * 1.14) / scale;
      real ||= kd.evergreen && least < NEEDLES * this.calm.value;
      for (let l = 0; l < LODS; l++) {
        if (most < EDGE[l] * (1 - MELT)) break;
        if (least * 0.8 < EDGE[l + 1]) W[(NB + k) * LODS + l] = 1;
        if (least < EDGE[l + 1]) for (const b of this.uses[k]) W[b * LODS + l] = 1;
      }
    });
    this.real.value = +real;
    this.needleGeo.indirectOffset = real ? [this.needleAt] : [];
    this.crumbGeo.indirectOffset = real ? [this.crumbAt] : [];
    this.sort.dispatchSize = [real ? (CLOSE_MAX * MOST) / 64 : 1, 1, 1];
    this.dot.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / renderer.getDrawingBufferSize((this.wide ??= new THREE.Vector2())).y;
    [this.leafGeo, this.solidGeo, this.farGeo].forEach((g, j) => { g.indirectOffset = this.offers[j].filter((_, i) => W[this.offers[j].who[i]]); });
    this.pick.dispatchSize = [seen, 1, 1];
    this.pickBoughs.dispatchSize = [Math.min(close, NEAR_MAX) * 4, 1, 1];
    renderer.compute((this.steps ??= [this.zero, this.pick, this.pickBoughs, this.sort, this.finish])); // one pass: the chip need not stop and start between them
    if (this.breath.array.length) this.breath.array = new Float32Array(0); // written and read by the chip alone: it has its own copy now, ours is let go
    if (this.kept !== null) { // the same for the shapes and the plans of the boughs: some 25 MB that nobody here reads again
      const own = renderer.backend; this.kept = (this.kept ?? [this.recs, ...[this.leafGeo, this.solidGeo, this.farGeo].flatMap(g => [g.index, ...Object.values(g.attributes)])]).filter(a => a.array.length && (!own.get(a).buffer || void (a.array = new a.array.constructor(0))));
      if (!this.kept.length) this.kept = null;
    }
    this.busy.value = this.shakes.array.some(v => this.t.time.value - v.y < 6 && this.t.time.value >= v.y) ? 1 : 0;
    this.brushed.value = this.passed.array.some(v => v.x >= 0) ? 1 : 0;
    this.was = this.t.time.value;
  }
  /** Every tree within reach of a point, on the processor: for sound, for touch, and for judging how thick the forest is. */
  around(x, z, reach, each) {
    const T = this.T, { west, north, size } = this.cells;
    for (let j = Math.floor((z - reach - north) / size); j <= (z + reach - north) / size; j++)
      for (let i = Math.floor((x - reach - west) / size); i <= (x + reach - west) / size; i++) {
        const c = this.cells.at(west + (i + 0.5) * size, north + (j + 0.5) * size);
        if (c) for (let k = c[0]; k < c[1]; k++) if (T[k * 4 + 3] > 0.1 && (T[k * 4] - x) ** 2 + (T[k * 4 + 2] - z) ** 2 < reach * reach) each(k, T);
      }
  }
  /** Somebody ran into tree `index`, or brushed it. force 0..1: 0.1 a sleeve against a bough, 1 a crash at speed. way: heading of the push, radians in the
      x/z plane. The tree shudders and lets go of its snow in a cloud; what has fallen stays fallen. */
  shake(index, force = 0.5, way = 0) {
    const o = index * 4, T = this.T, I = this.I, k = kinds[I[o] | 0], now = this.t.time.value, s = T[o + 3] / k.H, f = Math.min(Math.max(force, 0), 1), n = this.normal(T[o], T[o + 2], (this.up ??= new THREE.Vector3()));
    let i = this.shakes.array.findIndex(v => v.x === index);
    if (i >= 0 && now - this.shakes.array[i].y < 0.35) return; // still ringing from the last knock
    if (i < 0) i = this.ring = ((this.ring ?? 0) + 1) % 4;
    this.shakes.array[i].set(index, now, f * Math.min(1, 9 / T[o + 3] + 0.25), way);
    const load = Math.max(I[o + 3] * this.laden.value, 0);
    if (load > 0.12) {
      this.fall.drop(T[o], T[o + 1], T[o + 2], T[o + 3], k.reach * s * I[o + 1], f * Math.min(load + 0.25, 1), [n.x / n.y, n.z / n.y], k.foot / k.H, f > 0.3 ? 1 : 0.45);
      this.shedding.push({ o, from: I[o + 3], to: I[o + 3] * (1 - f * 0.85), at: now });
    }
  }
  /** Somebody goes past at p (his feet) with speed vx, vz, metres a second: call it every frame. Boughs within an arm's length of his way are taken along and
      let go of their snow just as he reaches them. The tree itself need not be touched. */
  pass(p, vx, vz) {
    const v = Math.hypot(vx, vz), now = this.t.time.value;
    if (v < 1) return;
    const wx = vx / v, wz = vz / v, look = v * 0.25 + 0.4, S = this.passed.array;
    this.around(p.x + wx * look * 0.5, p.z + wz * look * 0.5, 5.5 + look * 0.5, (k, T) => {
      const o = k * 4, kd = kinds[this.I[o] | 0], s = T[o + 3] / kd.H, dx = T[o] - p.x, dz = T[o + 2] - p.z, along = dx * wx + dz * wz, off = dx * wz - dz * wx;
      if (along < -0.3 || along > look) return;
      const low = T[o + 1] + kd.foot * s, y = Math.max(p.y + 0.7, low), crown = kd.reach * s * this.I[o + 1] * Math.max(1 - (y - low) / ((kd.H - kd.foot) * s), 0) ** kd.shape, gap = Math.abs(off) - crown * 1.15; // single boughs reach past the crown
      if (low > p.y + 2.4 || gap > 0.6 || S.some(q => q.x === k && now - q.y < 1.6 && now - q.y > -1)) return;
      // the oldest, or the one furthest behind him, makes room
      let to = 0, worst = -1;
      for (let i = 0; i < SPOTS; i++) {
        const age = now - S[i].y, bad = age < 0 || age > 300 ? 1e9 : age < 2 ? 0 : Math.hypot(this.spots.array[i].x - p.x, this.spots.array[i].z - p.z);
        if (bad > worst) (worst = bad), (to = i);
      }
      const hard = Math.min(Math.max(v / 11, 0.15), 1) * Math.min(Math.max(1 - gap / 0.8, 0.3), 1), wait = Math.max(along - 0.9, 0) / v, /* shoulder and air reach the boughs before his feet do */ load = Math.max(this.I[o + 3] * this.laden.value, 0);
      this.spots.array[to].set(p.x + wx * along, p.y + 1.1, p.z + wz * along, v);
      S[to].set(k, now + wait, hard, Math.atan2(wz, wx));
      if (load < 0.12 || !kd.evergreen) return;
      const h = T[o + 3], a = Math.max((p.y + 0.3 - T[o + 1]) / h, kd.foot / kd.H, 0.02), b = Math.max((p.y + 2.5 - T[o + 1]) / h, a + 0.04), f = (a + b) / 2, n = this.normal(T[o], T[o + 2], (this.up ??= new THREE.Vector3()));
      const out = Math.min(Math.max(Math.abs(off), 0.4), crown); // the snow comes from where he brushed it
      this.fall.drop(T[o], T[o + 1], T[o + 2], h, out / (0.8 * ((1 - f) ** 0.75 + 0.06)), (0.25 + 0.5 * hard) * Math.min(load + 0.35, 1), [n.x / n.y, n.z / n.y], a, b,
        { wait, way: Math.atan2(off * wx, -off * wz), spread: Math.min(2.2 / out, 3), pull: [vx * 0.35, vz * 0.35] });
    });
  }
  /** What a body at p (radius r) touches: { index, trunk, depth, nx, nz } of the nearest trunk hit, or of the boughs it is brushing. */
  touch(p, r = 0.25) {
    let hit = null;
    this.around(p.x, p.z, 7, (k, T) => {
      const o = k * 4, kd = kinds[this.I[o] | 0], s = T[o + 3] / kd.H, dx = p.x - T[o], dz = p.z - T[o + 2], d = Math.hypot(dx, dz) || 1e-3, y = (p.y + 0.9 - T[o + 1]) / s;
      if (y > kd.H * 0.97 || y < -2) return;
      const trunk = kd.r0 * s * Math.max(1 - Math.max(y, 0) / kd.H, 0.1) + r, f = (y - kd.foot) / (kd.H - kd.foot), crown = kd.broad || f < -0.02 ? 0 : kd.reach * s * this.I[o + 1] * Math.max(1 - Math.max(f, 0), 0) ** kd.shape * 0.8;
      const wood = d < trunk;
      if (!wood && (d > crown || hit?.trunk)) return;
      const depth = (wood ? trunk : crown) - d;
      if (!hit || (wood && !hit.trunk) || depth > hit.depth) hit = { index: k, trunk: wood, depth, nx: dx / d, nz: dz / d };
    });
    return hit;
  }
  /** Snow that has let go leaves the boughs within half a second. Now and then the sun loosens a little by itself. */
  #settle() {
    const now = this.t.time.value, I = this.I;
    if (this.shedding.length) {
      this.shedding = this.shedding.filter(d => {
        const a = Math.min(Math.max((now - d.at - 0.05) / 0.55, 0), 1);
        I[d.o + 3] = d.from + (d.to - d.from) * a;
        this.info.addUpdateRange(d.o, 4);
        return a < 1;
      });
      this.info.needsUpdate = true;
    }
    if (now > (this.slide ?? 0) || now < (this.slide ?? 0) - 60) {
      this.slide = now + 2.5 + Math.random() * 6;
      const e = this.eye.value, near = [];
      this.around(e.x, e.z, 42, k => { if (I[k * 4 + 3] > 0.55 && kinds[I[k * 4] | 0].tone < 2) near.push(k); });
      if (near.length) {
        const k = near[Math.floor(Math.random() * near.length)], o = k * 4, T = this.T, kd = kinds[I[o] | 0], n = this.normal(T[o], T[o + 2], (this.up ??= new THREE.Vector3())), at = 0.25 + Math.random() * 0.6;
        this.fall.drop(T[o], T[o + 1], T[o + 2], T[o + 3], ((kd.reach * T[o + 3]) / kd.H) * I[o + 1], 0.05 + Math.random() * 0.07, [n.x / n.y, n.z / n.y], at, at + 0.06);
      }
    }
    this.fall.update(0.5 + 0.5 * Math.sin(now * 0.31));
  }
  /** Trees for one shadow picture. */
  shade(renderer, at, reach) {
    this.develop(renderer);
    this.center.value.copy(at);
    this.reach.value = reach;
    renderer.compute((this.castSteps ??= [this.zeroCast, this.pickCast, this.finish]));
  }
}
