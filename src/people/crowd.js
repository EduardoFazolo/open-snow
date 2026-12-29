// Draws many people as one: two bodies (snowboarder, skier) out of public/people/people.bin, thinned out from the rider himself, each with a few poses
// written down corner by corner (tools/rider/people.mjs). One look at two or three poses and a mix of them is the whole animation, so nobody has bones and
// a hundred people cost what one house costs. Nearby in full, further away with a quarter of the triangles, and from 130 m on as a few bars that never get
// thinner than a pixel. Their shadows are the same body laid flat along the sun.
// The people in the village (street.js) are the same bodies in other poses, further down in the same maps (bodies.js): no drawing of their own.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, cameraPosition, cos, cross, dot, exp, float, instancedDynamicBufferAttribute, instanceIndex, int, ivec2, length, max, min, mix, mrt, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture,
  varying, vec2, vec3, vec4, vertexIndex,
} from 'three/tsl';
import { Dust, DUSTY } from './dust.js';
import { thin } from '../thin.js';
import { Bodies } from './bodies.js';
import { Near, FROM, MOST } from './near.js';
import { broadOf, metres } from './build.js';
import { PIECE, PLAIN, quilted, wear } from './wear.js';

const NEAR = 24, MID = 130, SHADE = 150, // metres
  ROOM = [40, 130, 760], SIZE = 20, VILLAGE = 262, DARK = 60; // people at most, in full, thinner, as bars; numbers for each
/** Colours, sRGB. What people really wear up there: much dark, some white, and now and then one that shines. */
const JACKETS = ['#1d2430', '#16181c', '#2c3e57', '#8f1f1c', '#c4481c', '#d9a514', '#2f5d3a', '#0f6f86', '#c9c6bd', '#5b2b5e', '#3a3f45', '#b63a5f', '#1f4f9a', '#6d7a3a', '#e2dfd6', '#7a5a3c'],
  TROUSERS = ['#14161a', '#1b1f27', '#2a2d31', '#3b3326', '#51565c', '#1f3048', '#6b6250', '#b9b4a6', '#101114', '#26303a'],
  HELMETS = ['#15161a', '#d8d6cf', '#23262b', '#4a4f55', '#1c2f4d', '#7d1b1a', '#c7c4bc', '#0f1012'],
  HATS = ['#8d2f2a', '#20304d', '#d9d4c8', '#1a1b1e', '#c98a1f', '#5d6b52', '#7c7f86', '#a8476a', '#2f6f7c', '#3a2b26', '#e6e3dc', '#474c54'],
  SKINS = ['#d9a88c', '#c99478', '#e0b49b', '#8a5a43', '#b98368', '#d3a084'],
  HAIR = ['#2a1c14', '#1a1411', '#4a3020', '#7a5534', '#a88455', '#6f6b66'],
  DECKS = ['#1f6fa8', '#c8c4ba', '#a32a22', '#20242a', '#d2a21a', '#2c7a5a', '#7b3a8c', '#e06a1e'];
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  // three bytes in one number; the roots, or dark cloth would only have two or three shades to choose from
  packed = list => list.map(c => [1, 3, 5].reduce((a, i) => a * 256 + Math.round(255 * Math.sqrt(lin(parseInt(c.slice(i, i + 2), 16) / 255))), 0)),
  [COATS, LEGS, HEADS, BOARDS, WOOL, FACES, LOCKS] = [JACKETS, TROUSERS, HELMETS, DECKS, HATS, SKINS, HAIR].map(packed),
  colour = n => vec3(n.div(65536).floor(), n.div(256).floor().mod(256), n.mod(256)).div(255).pow(2);

/** The far person: legs, coat, head, and what he stands on; x half width, y half height, z half depth, then the middle, then which colour. */
const BARS = { ski: [[0.17, 0.4, 0.13, 0, 0.44, 0, 2], [0.24, 0.31, 0.16, 0, 1.12, 0, 0], [0.115, 0.13, 0.13, 0, 1.55, -0.03, 5], [0.17, 0.02, 0.84, 0, 0.03, 0, 9]], board: [[0.13, 0.4, 0.25, 0, 0.45, 0, 2], [0.16, 0.31, 0.24, 0, 1.1, 0, 0], [0.13, 0.13, 0.115, 0, 1.5, 0, 5], [0.13, 0.02, 0.77, 0, 0.03, 0, 8]] };
function barred(all) {
  // the bars of both bodies in one piece: `kit` says whose they are, and the shader leaves out the others
  const list = Object.values(all).flat(), kit = Object.values(all).flatMap((l, k) => l.flatMap(() => Array(24).fill(k ? 0 : 1)));
  const at = [], n = [], half = [], look = [], index = [];
  for (const [a, b, c, x, y, z, kind] of list)
    for (const [ax, side] of [0, 1, 2].flatMap(k => [[k, 1], [k, -1]])) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, h = [a, b, c], o = at.length / 3;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], m = [0, 0, 0]; (p[ax] = side), (p[u] = s * side), (p[v] = t), (m[ax] = side); at.push(x + p[0] * a, y + p[1] * b, z + p[2] * c), n.push(...m), half.push(...h), look.push(kind, 1); }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  const g = new THREE.BufferGeometry(), mid = list.flatMap(l => Array.from({ length: 24 }, () => l.slice(3, 6))).flat();
  for (const [k, a, s] of [['position', at, 3], ['normal', n, 3], ['half', half, 3], ['mid', mid, 3], ['look', look, 2], ['kit', kit, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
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
    // Both bodies share the bars far away and the fine body close by: one call each.
    const far = this.#mesh(barred(BARS), ROOM[2], who => this.#bar(who), true);
    for (const l of Object.values(this.lists)) l.bars = far;
    this.near = new Near(head.near, bytes, base, this.village, this.first);
    this.fine = this.#mesh(this.near.geometry, MOST, who => this.#close(who, head.near));
    this.fine.mesh.onAfterRender = renderer => this.#sent(renderer);
    this.all = [...new Set([...Object.values(this.lists).flatMap(Object.values), this.fine])];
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
    const feet = this.#feet(shape(1), looks, at16, n, village ? b.poses + village.stand.free : turn + 1);
    return {
      full: this.#mesh(shape(0), ROOM[0], who => this.#posed(who, places, turns, turn)),
      thin: this.#mesh(shape(1), ROOM[1], who => this.#posed(who, places, turns, turn)),
      shade: this.#shade(feet, ROOM[1], who => this.#posed(who, places, turns, turn)),
      ...(village && { hall: this.#shade(feet, 60, who => this.#posed(who, places, turns, turn), true) }),
    };
  }
  /** Behind the corners of a body three soft round sheets: what darkens the ground under each boot, and under the whole of him. `position`: where on the sheet, and which one (1, 2 boots, 3 the body); `sole`: the corners at toe and heel. */
  #feet(g, looks, at16, n, row) {
    const S = 4, more = 3 * (S + 1) ** 2, position = new Float32Array(3 * (n + more)), look = new Float32Array(2 * (n + more)), sole = new Float32Array(2 * (n + more)), index = [...g.index.array], at = (i, k) => THREE.DataUtils.fromHalfFloat(at16[4 * (row * n + i) + k]);
    look.set(g.attributes.look.array);
    let o = n;
    for (let which = 1; which < 4; which++) {
      let toe = 0, heel = 0, a = 9, b = -9;
      for (let i = 0; i < n; i++) if (looks[4 * i] === 4 && at(i, 1) < 0.09 && at(i, 0) > 0 === (which === 2)) { const z = at(i, 2); if (z < a) (a = z), (toe = i); if (z > b) (b = z), (heel = i); }
      for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++, o++) {
        position.set([(2 * i) / S - 1, (2 * j) / S - 1, which], 3 * o), sole.set([toe, heel], 2 * o);
        if (i && j) index.push(o - S - 2, o - S - 1, o, o - S - 2, o, o - 1);
      }
    }
    for (const [k, a, size] of [['position', position, 3], ['look', look, 2], ['sole', sole, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, size));
    return g.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1));
  }
  /** The numbers of one person, as the shader sees them. */
  #who(room) {
    const a = new THREE.InstancedInterleavedBuffer(new Float32Array(room * SIZE), SIZE).setUsage(THREE.DynamicDrawUsage), part = k => instancedDynamicBufferAttribute(a, 'vec4', SIZE, k),
      place = part(0), // x y z, yaw
      move = part(4), // slope x, slope z, which pose of the turn, how hard
      still = part(8), // at rest, which way at rest, size + 4 * (how broad, 0..15 + 16 for a skier), mirrored: the sign; its amount less 1: which poses, first + 64 * (this one + 64 * that one) at rest
      dress = part(12), // coat, trousers, helmet, board
      old = part(16); // place one picture ago
    const up = normalize(vec3(move.x.negate(), 1, move.y.negate())), ahead = yaw => { const f = vec3(sin(yaw), 0, cos(yaw).negate()); return normalize(f.sub(up.mul(dot(f, up)))); },
      stand = (p, f) => cross(f, up).mul(p.x).add(up.mul(p.y)).sub(f.mul(p.z));
    const rows = still.w.abs().sub(1).toVar(), first = rows.mod(64).toVar(), afoot = step(0.5, first);
    const f = ahead(place.w).toVar(), was = ahead(old.w).toVar();
    const code = still.z.div(4).floor().toVar(), ski = step(15.5, code), size = still.z.sub(code.mul(4)).toVar(), broad = metres(code.sub(ski.mul(16))).toVar(), wide = vec3(broad.mul(1.6).add(1), 1, broad.mul(1.6).add(1)).mul(size);
    // Cloth stands off by as much as he is broad; boots, gloves, helmet and what he holds do not.
    const built = (at, n, kind) => at.add(n.mul(broad).mul(step(kind, 1.5).add(step(1.5, kind).mul(step(kind, 2.5)).mul(0.6)))).mul(wide);
    return { a, size, ski, wide, built, place, move, still, dress, old, up, first, afoot, bare: this.village ? step(this.first + this.village.go.free - 0.5, first) : float(0), rest: [rows.div(64).floor().mod(64), rows.div(4096).floor()], turned: p => stand(p, f), before: p => stand(p, was) };
  }
  /** Corner and direction of a body in its pose, in the person's own frame. */
  #posed({ move, still, built, first, afoot, rest, wide }, places, turns, turn) {
    const own = vec3(still.w.sign(), 1, 1), z = move.z.floor(), k = z.add(first), next = z.add(1).mod(mix(float(turn), this.village?.head.walk ?? turn, afoot)).add(first), part = move.z.fract(),
      mixed = (map, open, corner = vertexIndex) => {
        const at = pose => open(texture(map).load(ivec2(int(corner), int(pose))));
        return mix(mix(at(mix(float(turn), first, afoot)), mix(at(k), at(next), part), move.w), mix(at(rest[0]), at(rest[1]), still.y), still.x);
      },
      round = v => { const z = float(1).sub(abs(v.x)).sub(abs(v.y)), fold = max(z.negate(), 0); return normalize(vec3(v.x.sub(v.x.sign().mul(fold)), v.y.sub(v.y.sign().mul(fold)), z)); };
    const n = mixed(turns, v => round(v.xy)).mul(own).toVar(), look = attribute('look', 'vec2');
    return { at: built(mixed(places, v => v.xyz).mul(own), n, look.x.floor()).toVar(), n, cover: null, corner: i => mixed(places, v => v.xyz, i).mul(own).mul(wide) };
  }
  /** The nearest: bones worked out in near.js, `move.w` says how much of the fine shape there is; 0: exactly where the coarse body is. */
  #close({ move, still, built, bare }, { reach, shift }) {
    const { map } = this.near, own = vec3(still.w.sign(), 1, 1), w = move.w, bones = attribute('bones', 'uvec4'), much = attribute('much', 'vec4'), look = attribute('look', 'vec4').mul(255), kind = look.x.add(0.5).floor(), row = int(instanceIndex);
    // What he wears (wear.js): still.y. A piece he does not have is one point; what the coarse body does not show grows as he comes near, and the hood behind him shrinks.
    const other = attribute('hat', 'vec4'), piece = other.w.mul(32767).add(0.5).floor(), old = step(PIECE.old - 0.5, piece), away = step(PIECE.away - 0.5, piece).mul(old.oneMinus()), fresh = step(0.5, piece).mul(step(piece, PIECE.away - 0.5)), slot = int(piece.mod(16)).sub(1).max(0),
      has = float(int(still.y.add(0.5)).shiftRight(slot).bitAnd(1)), soon = smoothstep(0, 0.45, w), worn = mix(float(1), has.mul(mix(float(1), soon, step(15.5, piece))), fresh.mul(bare)).mul(has.oneMinus().mul(away).mul(bare).mul(soon).oneMinus());
    const point = mix(vec3(-0.03, 0, -0.029), vec3(-0.1, 0.35, 0), away), own0 = mix(attribute('position', 'vec4').xyz, other.xyz, bare).mul(reach).add(attribute('coarse', 'vec4').xyz.mul(shift).mul(w.oneMinus()).mul(mix(mix(float(1), bare, look.w), bare.oneMinus(), old)));
    const rest = vec4(mix(point, own0, worn), 1).toVar(), dir = mix(attribute('normal0', 'vec4').xyz, attribute('normal', 'vec4').xyz, w).toVar();
    // Stout or slim: cloth moves straight out from the middle of the limb it is on. Along its own folds seams, zip and hem would push through one another.
    const off = length(rest.xz), thick = vec3(rest.x, 0, rest.z).div(off.max(0.02)).mul(smoothstep(0.02, 0.17, off).mul(0.75).add(0.25)).mul(mix(smoothstep(0.56, 0.42, rest.y.add(step(6.5, float(bones.x)).mul(step(float(bones.x), 10.5)).mul(0.09))), float(1), step(1.5, kind))); // least at the top, where sleeve and coat meet
    const lines = row => [0, 1, 2].map(k => ['x', 'y', 'z', 'w'].reduce((sum, c) => { const l = texture(map).load(ivec2(int(bones[c]).mul(3).add(k), row)).mul(much[c]); return sum ? sum.add(l) : l; }, null).toVar()), at = l => vec3(l[0].dot(rest), l[1].dot(rest), l[2].dot(rest));
    const now = lines(row), n = normalize(vec3(now[0].xyz.dot(dir), now[1].xyz.dot(dir), now[2].xyz.dot(dir))).mul(own).toVar();
    const swell = mix(n, vec3(now[0].xyz.dot(thick), now[1].xyz.dot(thick), now[2].xyz.dot(thick)).mul(own), w).toVar();
    return { at: built(at(now).mul(own), swell, kind).toVar(), was: built(at(lines(row.add(MOST))).mul(own), swell, kind), n, cover: null, kind, shade: look.y.div(255), paint: look.z, rest: rest.xyz };
  }
  #bar({ place, move, still, size, ski, wide, afoot, rest }) {
    const { t } = this, px = length(place.xyz.sub(cameraPosition)).mul(length(t.pixR)), half = attribute('half', 'vec3'), mid = attribute('mid', 'vec3'), drawn = max(half, px.mul(0.52)), share = half.div(drawn);
    // He leans as the full one does: over to the side he turns to.
    const lean = sin(move.z.mul((2 * Math.PI) / this.turn)).mul(move.w).mul(-0.55).mul(still.x.oneMinus()).mul(afoot.oneMinus()), on = step(7.5, attribute('look', 'vec2').x).mul(afoot).oneMinus().mul(step(abs(attribute('kit', 'float').sub(ski)), 0.5)), away = length(place.xyz.sub(cameraPosition)), kind = attribute('look', 'vec2').x,
      // sitting on a lift: his legs, and what is under them, are in front of him
      fore = step(1.5, kind).mul(step(kind, 2.5)).mul(0.26).add(step(7.5, kind).mul(0.45)).mul(still.x).mul(step(this.turn + 2.5, rest[0])).mul(afoot.oneMinus()), p = mid.mul(size).add(positionGeometry.sub(mid).mul(drawn.div(half)).mul(wide.div(size))).sub(vec3(0, 0, fore));
    return { at: vec3(p.x.add(p.y.mul(lean)), p.y.mul(lean.abs().mul(-0.3).add(1)), p.z).mul(on), n: attribute('normal', 'vec3'), cover: share.x.mul(share.y).mul(share.z).div(min(share.x, min(share.y, share.z))).mul(mix(float(1), smoothstep(VILLAGE, VILLAGE - 30, away), afoot)) };
  }
  #mesh(g, room, pose, bars) {
    const { t } = this, who = this.#who(room), shape = pose(who), fine = !!shape.was, look = fine ? null : attribute('look', 'vec2'), kind = fine ? shape.kind : look.x, worn = fine ? shape.shade : look.y,
      m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5));
    // Worked out once a corner: the place, the direction, the colour.
    const here = who.turned(shape.at).add(who.place.xyz), before = who.before(shape.was ?? shape.at).add(who.old.xyz);
    m.positionNode = here;
    // A face where the runs have goggles, and no scarf over the mouth: only for those in a hat.
    const face = (fine ? is(10) : step(0.1, kind.fract()).add(is(7))).mul(who.bare), coat = colour(who.dress.x), dyed = coat.mul(is(0)).add(coat.mul(0.32).add(0.012).mul(is(1))).add(colour(who.dress.y).mul(is(2))).add(vec3(0.021, 0.022, 0.024).mul(is(3))).add(vec3(0.045, 0.043, 0.042).mul(is(4)))
        .add(colour(who.dress.z).mul(is(5))).add(vec3(0.03, 0.034, 0.04).mul(is(6))).add(vec3(0.05, 0.048, 0.05).mul(is(7))).add(colour(who.dress.w).mul(is(8))).add(vec3(0.055, 0.058, 0.062).mul(is(9))).add(fine ? colour(who.still.x).mul(is(11)).add(colour(who.move.z).mul(is(12))).add(coat.mul(is(13))) : 0),
      // Under an orange street lamp the eye takes back much of the colour, most of all on a face; under a white one there is nothing to take back.
      own = colour(who.dress.w), warm = t.lampOnLevel(who.place.xz).toVar(), orange = warm.z.div(warm.x.max(1e-4)).oneMinus().clamp(0, 1).mul(t.lamps.clamp(0, 1)), skin = mix(own, vec3(1.04, 0.97, 0.93).mul(dot(own, vec3(0.3, 0.6, 0.1))), orange.mul(0.8)), at = k => step(abs(shape.paint.sub(k)), 0.5), // lips, the dark and the white of the eye
      dye = mix(dyed, fine ? mix(mix(mix(mix(skin, skin.mul(vec3(1, 0.76, 0.74)), shape.paint.sub(16).div(100).clamp(0, 1).mul(step(shape.paint, 120))), skin.mul(vec3(0.85, 0.58, 0.58)), at(2)), colour(who.still.x).mul(0.6), shape.paint.sub(128).div(100).clamp(0, 1)), mix(vec3(0.03, 0.022, 0.017), vec3(0.42, 0.4, 0.385), at(4)), step(2.5, shape.paint).mul(step(shape.paint, 4.5))) : skin, face);
    // Whatever of him one sees looks towards the eye. Where cloth lies in folds (the end of a sleeve on the shoulder) a corner's direction may point away: it stayed black in the sun.
    const given = normalize(varying(who.turned(shape.n))), eye = normalize(cameraPosition.sub(positionWorld)), smooth = given.sub(eye.mul(given.dot(eye).min(0).mul(2))).toVar(), cloth = fine ? this.#cloth(varying(shape.rest), varying(kind), varying(who.still.y), smooth) : null, n = cloth ? cloth.n : smooth, glass = varying(is(6).mul(face.oneMinus()));
    m.colorNode = t.shade(varying(dye.add(0.018).mul(worn.mul(0.75).add(0.25))).mul(cloth ? cloth.tone : 1), n, positionWorld, t.skyAt(normalize(vec3(n.x, n.y.max(0.12), n.z))).mul(glass).mul(0.3));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(before)) });
    if (shape.cover) {
      // smaller than a pixel: drawn a pixel wide, and as faint as he is small
      m.opacityNode = varying(shape.cover.clamp(0, 1));
      m.transparent = true;
      m.depthWrite = false;
    }
    const made = this.#add(g, m, room, who, bars ? 2.1 : 2);
    if (shape.cover) thin(made.mesh, t);
    return made;
  }
  /** What cloth shows from close by, worked out where it lies on the body: ribs of a knitted hat, quilting, seams. All of it goes before it gets finer than a pixel. */
  #cloth(at, kind, code, n) {
    const { t } = this, worn = int(code.add(0.5)).toVar() /* on its way to the pixel a whole number loses a hair */, px = length(cameraPosition.sub(positionWorld)).mul(length(t.pixR)), is = k => step(k - 0.5, kind).mul(step(kind, k + 0.5)), seen = size => smoothstep(size * 0.5, size * 0.2, px);
    const turn = atan(at.z.add(0.029), at.x.add(0.012)), rib = cos(turn.mul(64)), knit = is(5).mul(worn.bitAnd(1).toFloat()).mul(seen(0.009));
    const coat = is(0).add(is(13)), quilt = coat.mul(worn.shiftRight(Math.log2(quilted)).bitAnd(1).toFloat()).mul(seen(0.075)), row = at.y.div(0.072).fract(), roll = row.sub(0.5), dent = smoothstep(0.42, 0.5, roll.abs());
    // a weave, only felt, and the seam of the yoke across chest and back
    const thread = sin(at.y.mul(1500)).mul(sin(at.x.add(at.z).mul(1500))).mul(0.05).mul(coat.add(is(2))).mul(seen(0.0055)), yoke = smoothstep(0.0035, 0.001, abs(at.y.sub(0.335))).mul(is(0)).mul(seen(0.01)).mul(quilt.oneMinus());
    const tone = float(1).add(knit.mul(rib.mul(0.2).sub(0.12))).add(thread).mul(dent.mul(quilt).mul(-0.38).add(1)).mul(yoke.mul(-0.35).add(1));
    return { n: normalize(n.add(vec3(0, roll.mul(quilt).mul(0.95), 0))), tone };
  }
  #shade(g, room, pose, hall) {
    const { t } = this, who = this.#who(room), { at, corner } = pose(who), S = t.sunDir, p = who.turned(at).add(who.place.xyz),
      // Along the sun to the plane he stands on, and from there down to the real snow.
      flat = p.sub(S.mul(p.sub(who.place.xyz).dot(who.up).div(S.dot(who.up).max(0.035)))), // In the village also what darkens the ground round his boots and under him, under every lamp and in the shade of a house, or they would seem to float: soft round sheets (#feet), all else of him is then one point.
      under = step(who.dress.x, -0.5), floor = step(who.dress.x, -1.5) /* in a hall: on its floor */, sheet = positionGeometry, which = sheet.z, isBoot = step(which, 2.5), sole = attribute('sole', 'vec2'), toe = corner(sole.x).toVar(), heel = corner(sole.y).toVar(), along = toe.sub(heel).toVar(), high = min(toe.y, heel.y).max(0).toVar(),
      wideAs = high.mul(1.5).add(1), long = length(along.xz).max(0.1), ahead = along.xz.div(long), boot = toe.xz.add(heel.xz).mul(0.5).add(ahead.mul(sheet.y).mul(long.mul(0.5).add(0.17)).mul(wideAs)).add(vec2(ahead.y.negate(), ahead.x).mul(sheet.x).mul(0.21).mul(wideAs)),
      foot = who.turned(vec3(mix(sheet.xy.mul(vec2(0.5, 0.46)), boot, isBoot), 0).xzy).xz.add(who.place.xz), on = mix(mix(flat.xz, who.place.xz, step(0.5, which)), mix(who.place.xz, foot, step(0.5, which)), under), wp = vec3(on.x, mix(t.groundAt(on).add(0.03), who.place.y.add(0.012), floor), on.y);
    const d = length(who.place.xyz.sub(cameraPosition)), sun = varying(smoothstep(SHADE, SHADE * 0.75, d).mul(smoothstep(0.04, 0.12, S.y)).mul(under.oneMinus())), dark = varying(under.mul(mix(float(0.5), exp(high.mul(-9)).mul(0.85), isBoot)).mul(smoothstep(DARK, DARK * 0.6, d))), round = varying(sheet.xy), soft = smoothstep(1, 0.15, length(round));
    if (hall) { // on the floor of a hall there is no snow to ask: there it is a dark sheet
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      m.positionNode = wp.sub(wp.sub(cameraPosition).mul(0.008));
      m.colorNode = vec3(0);
      m.opacityNode = soft.mul(dark);
      m.mrtNode = mrt({ velocity: vec4(0) });
      return this.#add(g, m, room, who, 1);
    }
    // Not laid on the snow: the snow asks for it (src/shades.js). Where the snow of this dot lies far from the place this corner fell on, it is another slope, before or behind it.
    const fell = varying(wp), m = t.shades.program(p => { const lies = smoothstep(1.6, 0.8, length(p.sub(fell)).div(length(p.sub(cameraPosition)).mul(0.03).add(1))).toVar(); return vec4(sun.mul(lies), soft.mul(dark).mul(lies), 0, 0); }, wp, THREE.DoubleSide);
    const made = this.#add(g, m, room, who, 1);
    this.meshes.pop(); // not in the scene
    // All round it, and where it was up to four pictures ago, the snow is painted in every picture.
    const level = normalize(S.xz), away = vec2(S.z, S.x.negate()).normalize(), went = length(who.old.xyz.sub(who.place.xyz)).mul(4).min(5), reach = mix(length(S.xz).div(S.dot(who.up).max(0.05)).mul(2).min(40), float(0.4), under), more = went.add(0.7), box = positionGeometry,
      lie = level.negate().mul(mix(more.negate(), reach.add(more), box.x.add(0.5))).add(away.mul(box.z.mul(2).mul(more))), slope = who.move.xy, there = who.place.xyz.add(vec3(lie.x, lie.dot(slope).add(box.y.mul(2).mul(reach.mul(0.08).add(0.7))), lie.y)), mid = varying(who.place.xyz), ends = varying(vec2(reach.add(more), more));
    const guard = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), t.shades.program(p => { const o = p.xz.sub(mid.xz), a = o.dot(level).negate(); return vec4(0, 0, step(a, ends.x).mul(step(ends.y.negate(), a)).mul(step(abs(o.dot(away)), ends.y)), 0); }, there, THREE.DoubleSide));
    Object.assign(guard, { isInstancedMesh: true, instanceMatrix: made.mesh.instanceMatrix, instanceColor: null, morphTexture: null });
    Object.defineProperty(guard, 'count', { get: () => made.mesh.count });
    t.shades.add(made.mesh, guard);
    return made;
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
  /** Once the graphics chip has the fine body, ours goes. The rehearsal of the start draws nothing: then it waits. */
  #sent({ backend }) {
    const g = this.near.geometry, own = [...new Set(Object.values(g.attributes).map(a => a.data)), g.index];
    if (!own.every(b => backend.get(b)?.buffer)) return;
    for (const b of own) b.array = new b.array.constructor(0);
    this.fine.mesh.onAfterRender = () => {};
  }
  far = 1;
  /** How far away people are drawn finely, 1: as in the full picture (src/graphics.js). */
  reach(share) {
    this.far = share;
  }
  /** Two pictures without a step between them: nobody has moved. */
  rest() {
    if (this.rested) return;
    this.rested = true;
    this.near.rest();
    for (const l of this.all) {
      const a = l.a.array;
      for (let o = 0; o < l.n * SIZE; o += SIZE) a.copyWithin(o + 16, o, o + 4);
      if (l.n) l.a.needsUpdate = true;
    }
  }
  /** Everybody of this picture, and who sits on the lifts. sees(p, r): is a ball of r metres round him in the picture, or null. since: seconds since the last one, 0 when nothing moved. */
  show(people, riders, ground, eye, sees, since) {
    this.rested = false;
    const lists = this.all, { near } = this, sun = this.t.sunDir.value;
    for (const l of lists) l.n = 0;
    this.dust.begin();
    near.begin(since);
    // The nearest first go on a list: only the closest dozen is drawn finely.
    const put = (L, p, d) => (d < FROM ? near.add(p, d) : this.#write(d < NEAR * this.far ? L.full : d < MID * this.far ? L.thin : L.bars, p, ground, since));
    for (const p of riders) if (sees(p.x, p.y + 1, p.z, 1.6)) { const L = this.lists[p.ski ? 'ski' : 'board'], d = p.far < 2 * FROM ? Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) : p.far; put(L, p, d); }
    for (const p of people) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), L = this.lists[p.ski ? 'ski' : 'board'], inside = sees(p.x, p.y + 1, p.z, 1.6);
      if (inside) put(L, p, d);
      if (inside && d < DUSTY && !p.foot) this.dust.add(p);
      if (d < SHADE && !p.queue?.at.hall && sun.y > 0.05 && (inside || sees(p.x - sun.x * 4, p.y, p.z - sun.z * 4, 2 + 2 / Math.max(sun.y, 0.1)))) this.#write(L.shade, p, ground, since);
      if ((p.foot || p.queue?.at.hall) && inside && d < DARK) this.#write((p.queue?.at.hall && L.hall) || L.shade, p, ground, since, p.queue?.at.hall ? -2 : -1);
    }
    near.chosen(p => this.#write(this.lists[p.ski ? 'ski' : 'board'].full, p, ground, since)).forEach((q, k) => {
      const a = this.fine.a.array, o = k * SIZE;
      this.#write(this.fine, q.p, ground, since);
      near.pose(k, q, a, o, this.turn, this.village?.head.walk, since);
      a[o + 7] = q.w;
      // The bones are worked out: these three numbers are free, and carry hair, what is worn, and the scarf.
      const { look } = q.p;
      (a[o + 8] = LOCKS[(look >> 5) % LOCKS.length]), (a[o + 9] = q.p.foot && !q.p.load ? wear(look, q.p.size < 0.9).code : PLAIN), (a[o + 6] = WOOL[((look >> 8) + 5) % WOOL.length]);
    });
    near.end();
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
    const o = l.n++ * SIZE, a = l.a.array, { look } = p, broad = broadOf(p);
    if (!p.sits && (p.far < SHADE || p.gone === undefined)) {
      const s = ground.sample(p.x, p.z);
      p.gone = [s.gx, s.gz];
    }
    if (p.foot) return this.#afoot(a, o, p, since, coat, broad);
    // the painted turn begins where he points furthest to his right; mirrored riders are half a turn on
    let pose = ((p.phase / (2 * Math.PI)) * this.turn + (p.mirror < 0 ? this.turn / 2 : 0)) % this.turn;
    if (pose < 0) pose += this.turn;
    a[o] = p.x, a[o + 1] = p.y + (p.sits ? 0.5 * Math.max(metres(broad), 0) : 0) /* on the seat, not in it */, a[o + 2] = p.z, a[o + 3] = p.yaw;
    a[o + 4] = p.gone[0], a[o + 5] = p.gone[1], a[o + 6] = Math.min(pose, this.turn - 0.001), a[o + 7] = p.hard;
    a[o + 8] = p.rest * p.rest * (3 - 2 * p.rest), a[o + 9] = 0.5 + 0.5 * Math.sin((p.clock ?? 0) * 0.7 + (look % 63)), a[o + 10] = p.size + 4 * (broad + (p.ski ? 16 : 0)), a[o + 11] = p.mirror * (1 + 64 * (p.sits ? 65 * (this.turn + 3) : this.turn + 1 + 64 * (this.turn + 2)));
    a[o + 12] = coat ?? COATS[look % COATS.length], a[o + 13] = LEGS[(look >> 4) % LEGS.length], a[o + 14] = HEADS[(look >> 8) % HEADS.length], a[o + 15] = BOARDS[(look >> 12) % BOARDS.length];
    a[o + 16] = p.x - (p.vx ?? 0) * since, a[o + 17] = a[o + 1] - (p.vy ?? 0) * since, a[o + 18] = p.z - (p.vz ?? 0) * since, a[o + 19] = p.yaw - (p.spin ?? 0) * since;
  }
  /** Somebody in the village: upright on any slope, his legs as far as he has come, and between two ways to stand. */
  #afoot(a, o, p, since, coat, broad) {
    const V = this.village, { look } = p, set = p.load ? 'loaded' : 'free', n = V.head[set], one = p.stand % n, two = (one + 1 + (Math.floor(p.stand / n) % (n - 1 || 1))) % n, calm = Math.sin((p.clock ?? 0) * 0.33 + (look % 63)), row = this.first + V.stand[set];
    a[o] = p.x, a[o + 1] = p.y, a[o + 2] = p.z, a[o + 3] = p.yaw;
    a[o + 4] = 0.25 * p.gone[0], a[o + 5] = 0.25 * p.gone[1], a[o + 6] = Math.min(p.phase * V.head.walk, V.head.walk - 0.001), a[o + 7] = 1;
    a[o + 8] = p.rest, a[o + 9] = Math.min(Math.max(0.5 + 1.4 * calm, 0), 1), a[o + 10] = p.size + 4 * (broad + (p.ski ? 16 : 0)), a[o + 11] = p.mirror * (1 + this.first + V.go[set] + 64 * (row + one + 64 * (row + two)));
    a[o + 12] = coat ?? COATS[look % COATS.length], a[o + 13] = LEGS[(look >> 4) % LEGS.length], a[o + 14] = p.load ? HEADS[(look >> 8) % HEADS.length] : [WOOL[(look >> 8) % WOOL.length], LOCKS[(look >> 5) % LOCKS.length], COATS[look % COATS.length]][wear(look, p.size < 0.9).hat], a[o + 15] = p.load ? BOARDS[(look >> 12) % BOARDS.length] : FACES[(look >> 12) % FACES.length];
    a[o + 16] = p.x - p.vx * since, a[o + 17] = p.y - p.vy * since, a[o + 18] = p.z - p.vz * since, a[o + 19] = p.yaw - p.spin * since;
  }
}
