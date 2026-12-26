// Draws many people as one: two bodies (snowboarder, skier) out of public/people/people.bin, thinned out from the rider himself, each with a few poses
// written down corner by corner (tools/rider/people.mjs). One look at two or three poses and a mix of them is the whole animation, so nobody has bones and
// a hundred people cost what one house costs. Nearby in full, further away with a quarter of the triangles, and from 130 m on as a few bars that never get
// thinner than a pixel. Their shadows are the same body laid flat along the sun.
// The people in the village (street.js) are the same bodies in other poses, further down in the same maps (bodies.js): no drawing of their own.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cos, cross, dot, float, instancedDynamicBufferAttribute, int, ivec2, length, max, min, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture,
  varying, vec3, vec4, vertexIndex,
} from 'three/tsl';
import { Dust, DUSTY } from './dust.js';
import { Bodies } from './bodies.js';

const NEAR = 24, MID = 130, SHADE = 150, // metres
  ROOM = [40, 130, 400], SIZE = 20, VILLAGE = 262, DARK = 60; // people at most, in full, thinner, as bars; numbers for each
/** Colours, sRGB. What people really wear up there: much dark, some white, and now and then one that shines. */
const JACKETS = ['#1d2430', '#16181c', '#2c3e57', '#8f1f1c', '#c4481c', '#d9a514', '#2f5d3a', '#0f6f86', '#c9c6bd', '#5b2b5e', '#3a3f45', '#b63a5f', '#1f4f9a', '#6d7a3a', '#e2dfd6', '#7a5a3c'],
  TROUSERS = ['#14161a', '#1b1f27', '#2a2d31', '#3b3326', '#51565c', '#1f3048', '#6b6250', '#b9b4a6', '#101114', '#26303a'],
  HELMETS = ['#15161a', '#d8d6cf', '#23262b', '#4a4f55', '#1c2f4d', '#7d1b1a', '#c7c4bc', '#0f1012'],
  HATS = ['#8d2f2a', '#20304d', '#d9d4c8', '#1a1b1e', '#c98a1f', '#5d6b52', '#7c7f86', '#a8476a', '#2f6f7c', '#3a2b26', '#e6e3dc', '#474c54'],
  SKINS = ['#d9a88c', '#c99478', '#e0b49b', '#8a5a43', '#b98368', '#d3a084'],
  DECKS = ['#1f6fa8', '#c8c4ba', '#a32a22', '#20242a', '#d2a21a', '#2c7a5a', '#7b3a8c', '#e06a1e'];
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  // three bytes in one number; the roots, or dark cloth would only have two or three shades to choose from
  packed = list => list.map(c => [1, 3, 5].reduce((a, i) => a * 256 + Math.round(255 * Math.sqrt(lin(parseInt(c.slice(i, i + 2), 16) / 255))), 0)),
  [COATS, LEGS, HEADS, BOARDS, WOOL, FACES] = [JACKETS, TROUSERS, HELMETS, DECKS, HATS, SKINS].map(packed),
  colour = n => vec3(n.div(65536).floor(), n.div(256).floor().mod(256), n.mod(256)).div(255).pow(2);

/** The far person: legs, coat, head, and what he stands on; x half width, y half height, z half depth, then the middle, then which colour. */
const BARS = { ski: [[0.17, 0.4, 0.13, 0, 0.44, 0, 2], [0.24, 0.31, 0.16, 0, 1.12, 0, 0], [0.115, 0.13, 0.13, 0, 1.55, -0.03, 5], [0.17, 0.02, 0.84, 0, 0.03, 0, 9]], board: [[0.13, 0.4, 0.25, 0, 0.45, 0, 2], [0.16, 0.31, 0.24, 0, 1.1, 0, 0], [0.13, 0.13, 0.115, 0, 1.5, 0, 5], [0.13, 0.02, 0.77, 0, 0.03, 0, 8]] };
function barred(list) {
  const at = [], n = [], half = [], look = [], index = [];
  for (const [a, b, c, x, y, z, kind] of list)
    for (const [ax, side] of [0, 1, 2].flatMap(k => [[k, 1], [k, -1]])) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, h = [a, b, c], o = at.length / 3;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], m = [0, 0, 0]; (p[ax] = side), (p[u] = s * side), (p[v] = t), (m[ax] = side); at.push(x + p[0] * a, y + p[1] * b, z + p[2] * c), n.push(...m), half.push(...h), look.push(kind, 1); }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  const g = new THREE.BufferGeometry(), mid = list.flatMap(l => Array.from({ length: 24 }, () => l.slice(3, 6))).flat();
  for (const [k, a, s] of [['position', at, 3], ['normal', n, 3], ['half', half, 3], ['mid', mid, 3], ['look', look, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  return g.setIndex(index);
}

export class Crowd {
  /** t: the light and the ground of this mountain (terrain-view.js): shade, velocity, sunDir, skyLight, haze, sunlit, groundAt, pixR. */
  constructor(bytes, t, village) {
    const size = new Uint32Array(bytes, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, size))), base = 4 + size;
    this.t = t;
    this.turn = head.turn;
    this.first = head.bodies[0].poses; // the poses of the runs; those of the village lie behind them
    this.village = village && new Bodies(village, THREE.DataUtils.toHalfFloat, THREE.DataUtils.fromHalfFloat);
    this.meshes = [];
    this.lists = {};
    for (const b of head.bodies) this.lists[b.name] = this.#body(b, bytes, base);
    this.dust = new Dust(t);
    this.meshes.push(this.dust.mesh);
  }
  #body(b, bytes, base) {
    const { t, turn, village } = this, { corners: n } = b, poses = b.poses + (village?.rows ?? 0), all = (Type, at) => { const a = new Type(4 * n * poses); return a.set(new Type(bytes, base + at, 4 * n * b.poses)), a; }, at16 = all(Uint16Array, b.places), dir = all(Int8Array, b.turns), face = village?.fill(b.name, b.poses, at16, dir),
      sheet = (data, type) => Object.assign(new THREE.DataTexture(data, n, poses, THREE.RGBAFormat, type), { needsUpdate: true, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, onUpdate: t => ((t.image.data = null), (t.onUpdate = null)) }) /* once the graphics chip has them ours go */,
      places = sheet(at16, THREE.HalfFloatType), turns = sheet(dir, THREE.ByteType),
      looks = new Uint8Array(bytes, base + b.looks, 4 * n), look = new Float32Array(2 * n), first = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) look.set([looks[4 * i] + (face?.[i] ? 0.25 : 0), looks[4 * i + 1] / 255], 2 * i);
    const at = new THREE.BufferAttribute(first, 3), looksLike = new THREE.BufferAttribute(look, 2),
      shape = k => { const g = new THREE.BufferGeometry(); g.setAttribute('position', at), g.setAttribute('look', looksLike); const l = b.lists[k]; return g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, base + l.at, l.n).slice(), 1)); };
    const far = barred(BARS[b.name]);
    return {
      full: this.#mesh(shape(0), ROOM[0], who => this.#posed(who, places, turns, turn)),
      thin: this.#mesh(shape(1), ROOM[1], who => this.#posed(who, places, turns, turn)),
      bars: this.#mesh(far, ROOM[2], who => this.#bar(who), true),
      shade: this.#shade(shape(1), ROOM[1], who => this.#posed(who, places, turns, turn)),
    };
  }
  /** The numbers of one person, as the shader sees them. */
  #who(room) {
    const a = new THREE.InstancedInterleavedBuffer(new Float32Array(room * SIZE), SIZE).setUsage(THREE.DynamicDrawUsage), part = k => instancedDynamicBufferAttribute(a, 'vec4', SIZE, k),
      place = part(0), // x y z, yaw
      move = part(4), // slope x, slope z, which pose of the turn, how hard
      still = part(8), // at rest, which way at rest, size, mirrored: the sign; its amount less 1: which poses, first + 64 * (this one + 64 * that one) at rest
      dress = part(12), // coat, trousers, helmet, board
      old = part(16); // place one picture ago
    const up = normalize(vec3(move.x.negate(), 1, move.y.negate())), ahead = yaw => { const f = vec3(sin(yaw), 0, cos(yaw).negate()); return normalize(f.sub(up.mul(dot(f, up)))); },
      stand = (p, f) => cross(f, up).mul(p.x).add(up.mul(p.y)).sub(f.mul(p.z));
    const rows = still.w.abs().sub(1).toVar(), first = rows.mod(64).toVar(), afoot = step(0.5, first);
    const f = ahead(place.w).toVar(), was = ahead(old.w).toVar();
    return { a, place, move, still, dress, old, up, first, afoot, bare: this.village ? step(this.first + this.village.go.free - 0.5, first) : float(0), rest: [rows.div(64).floor().mod(64), rows.div(4096).floor()], turned: p => stand(p, f), before: p => stand(p, was) };
  }
  /** Corner and direction of a body in its pose, in the person's own frame. */
  #posed({ move, still, first, afoot, rest }, places, turns, turn) {
    const own = vec3(still.w.sign(), 1, 1), z = move.z.floor(), k = z.add(first), next = z.add(1).mod(mix(float(turn), this.village?.head.walk ?? turn, afoot)).add(first), part = move.z.fract(),
      mixed = (map, open) => {
        const at = pose => open(texture(map).load(ivec2(int(vertexIndex), int(pose))));
        return mix(mix(at(mix(float(turn), first, afoot)), mix(at(k), at(next), part), move.w), mix(at(rest[0]), at(rest[1]), still.y), still.x);
      },
      round = v => { const z = float(1).sub(abs(v.x)).sub(abs(v.y)), fold = max(z.negate(), 0); return normalize(vec3(v.x.sub(v.x.sign().mul(fold)), v.y.sub(v.y.sign().mul(fold)), z)); };
    return { at: mixed(places, v => v.xyz).mul(own).mul(still.z).toVar(), n: mixed(turns, v => round(v.xy)).mul(own), cover: null };
  }
  #bar({ place, move, still, afoot, rest }) {
    const { t } = this, px = length(place.xyz.sub(cameraPosition)).mul(length(t.pixR)), half = attribute('half', 'vec3'), mid = attribute('mid', 'vec3'), drawn = max(half, px.mul(0.52)), share = half.div(drawn);
    // He leans as the full one does: over to the side he turns to.
    const lean = sin(move.z.mul((2 * Math.PI) / this.turn)).mul(move.w).mul(-0.55).mul(still.x.oneMinus()).mul(afoot.oneMinus()), on = step(7.5, attribute('look', 'vec2').x).mul(afoot).oneMinus(), away = length(place.xyz.sub(cameraPosition)), kind = attribute('look', 'vec2').x,
      // sitting on a lift: his legs, and what is under them, are in front of him
      fore = step(1.5, kind).mul(step(kind, 2.5)).mul(0.26).add(step(7.5, kind).mul(0.45)).mul(still.x).mul(step(this.turn + 2.5, rest[0])).mul(afoot.oneMinus()), p = mid.mul(still.z).add(positionGeometry.sub(mid).mul(drawn.div(half))).sub(vec3(0, 0, fore));
    return { at: vec3(p.x.add(p.y.mul(lean)), p.y.mul(lean.abs().mul(-0.3).add(1)), p.z).mul(on), n: attribute('normal', 'vec3'), cover: share.x.mul(share.y).mul(share.z).div(min(share.x, min(share.y, share.z))).mul(mix(float(1), smoothstep(VILLAGE, VILLAGE - 30, away), afoot)) };
  }
  #mesh(g, room, pose, bars) {
    const { t } = this, who = this.#who(room), look = attribute('look', 'vec2'), kind = look.x,
      m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5));
    // Worked out once a corner: the place, the direction, the colour.
    const shape = pose(who), here = who.turned(shape.at).add(who.place.xyz), before = who.before(shape.at).add(who.old.xyz);
    m.positionNode = here;
    // A face where the runs have goggles, and no scarf over the mouth: only for those in a hat.
    const face = step(0.1, kind.fract()).add(is(7)).mul(who.bare), coat = colour(who.dress.x), dyed = coat.mul(is(0)).add(coat.mul(0.32).add(0.012).mul(is(1))).add(colour(who.dress.y).mul(is(2))).add(vec3(0.021, 0.022, 0.024).mul(is(3))).add(vec3(0.045, 0.043, 0.042).mul(is(4)))
        .add(colour(who.dress.z).mul(is(5))).add(vec3(0.03, 0.034, 0.04).mul(is(6))).add(vec3(0.05, 0.048, 0.05).mul(is(7))).add(colour(who.dress.w).mul(is(8))).add(vec3(0.055, 0.058, 0.062).mul(is(9))), dye = mix(dyed, colour(who.dress.w), face);
    const n = normalize(varying(who.turned(shape.n))), glass = varying(is(6).mul(face.oneMinus()));
    m.colorNode = t.shade(varying(dye.add(0.018).mul(look.y.mul(0.75).add(0.25))), n, positionWorld, t.skyAt(normalize(vec3(n.x, n.y.max(0.12), n.z))).mul(glass).mul(0.3));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(before)) });
    if (shape.cover) {
      // smaller than a pixel: drawn a pixel wide, and as faint as he is small
      m.opacityNode = varying(shape.cover.clamp(0, 1));
      m.transparent = true;
      m.depthWrite = false;
    }
    return this.#add(g, m, room, who, bars ? 2.1 : 2);
  }
  #shade(g, room, pose) {
    const { t } = this, who = this.#who(room), { at } = pose(who), S = t.sunDir, p = who.turned(at).add(who.place.xyz),
      // Along the sun to the plane he stands on, and from there down to the real snow.
      flat = p.sub(S.mul(p.sub(who.place.xyz).dot(who.up).div(S.dot(who.up).max(0.035)))), // In the village also straight down, faint, wide and darkest round the boots: under every lamp and in the shade of a house, or they would seem to float.
      under = step(who.dress.x, -0.5), floor = step(who.dress.x, -1.5) /* in a hall: on its floor */, on = mix(flat.xz, who.place.xz.add(p.xz.sub(who.place.xz).mul(1.5)), under), wp = vec3(on.x, mix(t.groundAt(on).add(0.03), who.place.y.add(0.012), floor), on.y);
    // Mixed over the snow like anything transparent, but among the solid things and before the people: laid on last it would cover their skis.
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }), d = length(who.place.xyz.sub(cameraPosition));
    m.positionNode = wp.sub(wp.sub(cameraPosition).mul(0.008));
    // The lamps of the village light it all the same: where they are stronger than the moon its shadow is hardly there.
    const lamp = varying(t.lampAt(who.place.xz)), moon = dot(t.sunColor, vec3(0.3, 0.6, 0.1)).mul(S.y.max(0.02));
    m.colorNode = t.haze(t.skyLight(vec3(0, 1, 0)).add(vec3(1.0, 0.68, 0.42).mul(lamp).mul(1.5)).mul(vec3(0.8, 0.84, 0.9)).mul(varying(under.mul(-0.7).add(1))).mul(varying(floor.mul(-0.93).add(1))), positionWorld);
    m.opacityNode = t.sunlit(positionWorld.xz).mul(varying(smoothstep(SHADE, SHADE * 0.75, d).mul(smoothstep(0.04, 0.12, S.y)))).mul(0.9).mul(moon.div(moon.add(lamp).max(1e-5))).mul(varying(under.oneMinus())).add(varying(under.mul(mix(float(0.34), float(0.05), smoothstep(0.05, 0.9, at.y))).mul(smoothstep(DARK, DARK * 0.6, d))));
    m.mrtNode = mrt({ velocity: vec4(0) });
    return this.#add(g, m, room, who, 1);
  }
  #add(g, m, room, who, order) {
    // Drawn many times, but without the matrix for each that THREE.InstancedMesh brings along: four inputs of a corner now and four a picture ago, more than the chip has.
    const mesh = Object.assign(new THREE.Mesh(g, m), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null });
    mesh.frustumCulled = false;
    mesh.userData.noCast = true; // their shadows are laid by themselves: the sun's pictures are only redrawn now and then
    mesh.renderOrder = order;
    mesh.count = 0;
    this.meshes.push(mesh);
    return { mesh, a: who.a, n: 0 };
  }
  /** Two pictures without a step between them: nobody has moved. */
  rest() {
    if (this.rested) return;
    this.rested = true;
    for (const l of Object.values(this.lists).flatMap(Object.values)) {
      const a = l.a.array;
      for (let o = 0; o < l.n * SIZE; o += SIZE) a.copyWithin(o + 16, o, o + 4);
      if (l.n) l.a.needsUpdate = true;
    }
  }
  /** Everybody of this picture, and who sits on the lifts. sees(p, r): is a ball of r metres round him in the picture, or null. since: seconds since the last one, 0 when nothing moved. */
  show(people, riders, ground, eye, sees, since) {
    this.rested = false;
    const lists = Object.values(this.lists).flatMap(Object.values), sun = this.t.sunDir.value;
    for (const l of lists) l.n = 0;
    this.dust.begin();
    for (const p of riders) if (sees(p.x, p.y + 1, p.z, 1.6)) { const L = this.lists[p.ski ? 'ski' : 'board'], d = p.far; this.#write(d < NEAR ? L.full : d < MID ? L.thin : L.bars, p, ground, since); }
    for (const p of people) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), L = this.lists[p.ski ? 'ski' : 'board'], inside = sees(p.x, p.y + 1, p.z, 1.6);
      if (inside) this.#write(d < NEAR ? L.full : d < MID ? L.thin : L.bars, p, ground, since);
      if (inside && d < DUSTY && !p.foot) this.dust.add(p);
      if (d < SHADE && !p.queue?.at.hall && sun.y > 0.05 && (inside || sees(p.x - sun.x * 4, p.y, p.z - sun.z * 4, 2 + 2 / Math.max(sun.y, 0.1)))) this.#write(L.shade, p, ground, since);
      if ((p.foot || p.queue?.at.hall) && inside && d < DARK) this.#write(L.shade, p, ground, since, p.queue?.at.hall ? -2 : -1);
    }
    for (const l of lists) {
      if (l.n || l.mesh.count) {
        l.a.clearUpdateRanges();
        l.a.addUpdateRange(0, Math.max(l.n, 1) * SIZE);
        l.a.needsUpdate = true;
      }
      l.mesh.count = l.n;
    }
    this.dust.end();
  }
  #write(l, p, ground, since, coat) {
    if (l.n >= l.a.array.length / SIZE) return;
    const o = l.n++ * SIZE, a = l.a.array, { look } = p;
    if (!p.sits && (p.far < SHADE || p.gone === undefined)) {
      const s = ground.sample(p.x, p.z);
      p.gone = [s.gx, s.gz];
    }
    if (p.foot) return this.#afoot(a, o, p, since, coat);
    // the painted turn begins where he points furthest to his right; mirrored riders are half a turn on
    let pose = ((p.phase / (2 * Math.PI)) * this.turn + (p.mirror < 0 ? this.turn / 2 : 0)) % this.turn;
    if (pose < 0) pose += this.turn;
    a[o] = p.x, a[o + 1] = p.y, a[o + 2] = p.z, a[o + 3] = p.yaw;
    a[o + 4] = p.gone[0], a[o + 5] = p.gone[1], a[o + 6] = Math.min(pose, this.turn - 0.001), a[o + 7] = p.hard;
    a[o + 8] = p.rest * p.rest * (3 - 2 * p.rest), a[o + 9] = 0.5 + 0.5 * Math.sin((p.clock ?? 0) * 0.7 + (look % 63)), a[o + 10] = p.size, a[o + 11] = p.mirror * (1 + 64 * (p.sits ? 65 * (this.turn + 3) : this.turn + 1 + 64 * (this.turn + 2)));
    a[o + 12] = coat ?? COATS[look % COATS.length], a[o + 13] = LEGS[(look >> 4) % LEGS.length], a[o + 14] = HEADS[(look >> 8) % HEADS.length], a[o + 15] = BOARDS[(look >> 12) % BOARDS.length];
    a[o + 16] = p.x - (p.vx ?? 0) * since, a[o + 17] = p.y - (p.vy ?? 0) * since, a[o + 18] = p.z - (p.vz ?? 0) * since, a[o + 19] = p.yaw - (p.spin ?? 0) * since;
  }
  /** Somebody in the village: upright on any slope, his legs as far as he has come, and between two ways to stand. */
  #afoot(a, o, p, since, coat) {
    const V = this.village, { look } = p, set = p.load ? 'loaded' : 'free', n = V.head[set], one = p.stand % n, two = (one + 1 + (Math.floor(p.stand / n) % (n - 1 || 1))) % n, calm = Math.sin((p.clock ?? 0) * 0.33 + (look % 63)), row = this.first + V.stand[set];
    a[o] = p.x, a[o + 1] = p.y, a[o + 2] = p.z, a[o + 3] = p.yaw;
    a[o + 4] = 0.25 * p.gone[0], a[o + 5] = 0.25 * p.gone[1], a[o + 6] = Math.min(p.phase * V.head.walk, V.head.walk - 0.001), a[o + 7] = 1;
    a[o + 8] = p.rest, a[o + 9] = Math.min(Math.max(0.5 + 1.4 * calm, 0), 1), a[o + 10] = p.size, a[o + 11] = p.mirror * (1 + this.first + V.go[set] + 64 * (row + one + 64 * (row + two)));
    a[o + 12] = coat ?? COATS[look % COATS.length], a[o + 13] = LEGS[(look >> 4) % LEGS.length], a[o + 14] = p.load ? HEADS[(look >> 8) % HEADS.length] : WOOL[(look >> 8) % WOOL.length], a[o + 15] = p.load ? BOARDS[(look >> 12) % BOARDS.length] : FACES[(look >> 12) % FACES.length];
    a[o + 16] = p.x - p.vx * since, a[o + 17] = p.y - p.vy * since, a[o + 18] = p.z - p.vz * since, a[o + 19] = p.yaw - p.spin * since;
  }
}
