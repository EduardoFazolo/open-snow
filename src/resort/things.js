import { mountain } from '../mountain.js';
import * as THREE from 'three/webgpu';
import { attribute, dot, length, mix, normalize, positionWorld, smoothstep, step, texture, varying, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { built, wayOf } from './stuff.js';
import { FIR, NAMES as K } from './thingfile.js';
// Draws what stands along the streets (town/things.bin, thingfile.js): wooden boxes for rubbish, baskets, bins, hydrants, parking meters, signs, boulders, the board walls and closed parasols of terraces.
// All of it is one drawing call: each kind is made once out of a few numbers, and whatever stands near him is written into one list of corners, a square of 24 m at a time. Nothing further than REACH, nothing at all outside villages.
const TILE = 24, REACH = 170, CORNERS = 65000, ORDER = 210000;
const FINE = 0, PLAIN = 1, STONE = 2, SNOW = 3; // how a part takes light: with the grain of its stuff, plain paint, rock, snow
const PINE = [0.21, 0.115, 0.055], DARK = [0.115, 0.066, 0.036], STEEL = [0.10, 0.112, 0.118], ZINC = [0.26, 0.275, 0.28], RED = [0.42, 0.022, 0.018], WHITE = [0.66, 0.67, 0.67], BLUE = [0.015, 0.075, 0.33], BLACK = [0.02, 0.021, 0.023], WHITEST = [0.9, 0.92, 0.95];
const { sin, cos, abs, floor, hypot, min, max, PI } = Math;

/** A part in one colour; how: see above. The colour is kept as its root, so that eight bits are enough for dark ones. */
function part(g, rgb, how = FINE, word, up = 0) {
  const n = g.attributes.position.count, tone = new Float32Array(4 * n), ink = new Float32Array(2 * n), grain = new Float32Array(n).fill(up), at = g.attributes.uv;
  for (let i = 0; i < n; i++) {
    tone.set([...rgb.map(Math.sqrt), how / 3], 4 * i);
    if (word !== undefined) ink.set([((word % 2) + at.getX(i)) / 2, (floor(word / 2) + 1 - at.getY(i)) / ROWS], 2 * i);
  }
  g.deleteAttribute('uv');
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  return g.setAttribute('tone', new THREE.BufferAttribute(tone, 4)).setAttribute('ink', new THREE.BufferAttribute(ink, 2)).setAttribute('grain', new THREE.BufferAttribute(grain, 1)); // grain 1: of upright boards
}
const box = (w, h, d, x, y, z, rgb, how, turn = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (turn) g.rotateZ(turn); return part(g.translate(x, y, z), rgb, how); };
const tube = (top, foot, h, y, rgb, how, round = 12, x = 0, z = 0) => part(new THREE.CylinderGeometry(top, foot, h, round).translate(x, y + h / 2, z), rgb, how);
/** A plate that looks to the front: a disc, or with three corners a triangle on its tip. */
const plate = (r, z, y, rgb, round = 40) => part(new THREE.CylinderGeometry(r, r, 0.012, round).rotateX(PI / 2).translate(0, y, z), rgb, PLAIN);
/** Snow that has settled on something flat: full in the middle, round at the rim, never two the same. round: on a disc. */
function cushion(w, d, h, x, y, z, seed = 1, round = false) {
  const nu = round ? 12 : max(6, min(12, Math.ceil(w / 0.16))), nv = round ? 4 : 6, at = [], index = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    let u, v, k;
    if (round) { const a = (i / nu) * 2 * PI, r = j / nv; (u = r * cos(a)), (v = r * sin(a)), (k = 1 - r ** 4); }
    else { (u = (2 * i) / nu - 1), (v = (2 * j) / nv - 1), (u = Math.sign(u) * abs(u) ** 0.7), (v = Math.sign(v) * abs(v) ** 0.7), (k = (1 - u ** 6) * (1 - v ** 6)); }
    at.push(x + (u * w) / 2, y - 0.012 + h * k ** 0.6 * (1 + 0.22 * sin(u * 2.3 + seed * 5) * cos(v * 1.9 + seed * 3)), z + (v * d) / 2);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; round ? index.push(a, a + 1, b, a + 1, b + 1, b) : index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.computeVertexNormals();
  return part(g, WHITEST, SNOW);
}
/** Upright boards in a ring, a finger apart. */
const slats = (n, r, high, y, rgb, thick = 0.028) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * PI, shade = 0.68 + 0.6 * abs(sin(i * 7.7)); return part(new THREE.BoxGeometry(((2 * PI * r) / n) * 0.8, high, thick).translate(0, y + high / 2, r).rotateY(a), rgb.map(v => v * shade), FINE, undefined, 1); });
/** Upright boards side by side along x. */
const boards = (from, to, high, y, z, rgb, turn = 0, off = 0) => { const n = Math.round((to - from) / 0.165), w = (to - from) / n; return Array.from({ length: n }, (_, i) => { const shade = 0.66 + 0.62 * abs(sin(i * 5.3 + z * 9)); return part(new THREE.BoxGeometry(w - 0.012, high, 0.026).translate(from + (i + 0.5) * w, y + high / 2, z).rotateY(turn).translate(off, 0, 0), rgb.map(v => v * shade), FINE, undefined, 1); }); };

function rubbish(seed) {
  return [
    ...boards(-1.16, 1.16, 1.78, 0.05, 0.71, PINE), ...boards(-1.16, 1.16, 1.78, 0.05, -0.71, PINE), ...[-1, 1].flatMap(k => boards(-0.7, 0.7, 1.78, 0.05, 1.17, PINE, (k * PI) / 2)),
    ...[-1, 1].flatMap(k => [-1, 1].map(j => box(0.1, 2.3, 0.1, 1.14 * k, 0.75, 0.69 * j, DARK))),
    box(2.3, 0.09, 0.05, 0, 0.45, 0.74, DARK), box(2.3, 0.09, 0.05, 0, 1.5, 0.74, DARK), box(0.035, 1.8, 0.05, 0, 0.95, 0.727, BLACK, PLAIN), ...[-1, 1].map(k => box(0.03, 0.2, 0.05, 0.12 * k, 1.05, 0.765, STEEL, PLAIN)),
    box(2.2, 0.1, 1.3, 0, 0.02, 0, BLACK, PLAIN), box(2.62, 0.06, 1.72, 0, 1.92, 0, DARK), cushion(2.62, 1.72, 0.2 + 0.1 * seed, 0, 1.95, 0, seed),
  ];
}
function basket(seed) {
  return [...slats(26, 0.73, 1.12, -0.12, PINE), part(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 26, 1, true).translate(0, 0.16, 0), STEEL, PLAIN), part(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 26, 1, true).translate(0, 0.86, 0), STEEL, PLAIN), tube(0.70, 0.70, 0.7, 0, BLACK, PLAIN, 18), cushion(1.42, 1.42, 0.2 + 0.12 * seed, 0, 0.71, 0, seed, true)];
}
function bin(seed) {
  return [...slats(15, 0.225, 0.68, 0.16, DARK.map(v => v * 1.25), 0.02), tube(0.205, 0.205, 0.62, 0.17, BLACK, PLAIN, 12), ...[-1, 1].map(k => box(0.035, 1.25, 0.035, 0.25 * k, 0.35, 0, STEEL, PLAIN)), tube(0.27, 0.28, 0.03, 0.965, STEEL, PLAIN, 16), cushion(0.54, 0.54, 0.09 + 0.05 * seed, 0, 0.995, 0, seed, true)];
}
function hydrant(seed) {
  return [
    tube(0.092, 0.092, 0.85, -0.25, RED, PLAIN, 14), tube(0.13, 0.13, 0.035, 0.06, RED, PLAIN, 14), tube(0.125, 0.125, 0.04, 0.55, RED, PLAIN, 14), tube(0.055, 0.118, 0.15, 0.59, RED, PLAIN, 14), tube(0.03, 0.035, 0.05, 0.74, ZINC, PLAIN, 6),
    ...[-1, 1].map(k => part(new THREE.CylinderGeometry(0.052, 0.052, 0.09, 10).rotateZ(PI / 2).translate(0.12 * k, 0.42, 0), ZINC, PLAIN)), part(new THREE.CylinderGeometry(0.068, 0.068, 0.1, 12).rotateX(PI / 2).translate(0, 0.38, 0.11), ZINC, PLAIN), cushion(0.17, 0.17, 0.055 + 0.03 * seed, 0, 0.735, 0, seed, true),
  ];
}
function meter(seed) {
  return [box(0.26, 1.75, 0.17, 0, 0.6, 0, [0.055, 0.062, 0.07], PLAIN), box(0.2, 0.12, 0.012, 0, 1.24, 0.088, [0.16, 0.20, 0.16], PLAIN), box(0.07, 0.09, 0.012, -0.055, 1.08, 0.088, ZINC, PLAIN), box(0.05, 0.02, 0.014, 0.05, 1.1, 0.088, BLACK, PLAIN), box(0.12, 0.07, 0.014, 0, 0.82, 0.088, BLACK, PLAIN), part(new THREE.PlaneGeometry(0.19, 0.19).translate(0, 0.55, 0.0875), BLUE, PLAIN, WORDS.indexOf('P')), box(0.3, 0.04, 0.21, 0, 1.49, 0, STEEL, PLAIN), cushion(0.3, 0.21, 0.08 + 0.04 * seed, 0, 1.51, 0, seed)];
}
/** A board with a tip, k: to which side it points, and its word on both faces. */
function arrow(k, y, word) {
  const s = new THREE.Shape([[-0.6, -0.092], [0.5, -0.092], [0.6, 0], [0.5, 0.092], [-0.6, 0.092]].map(([a, b]) => new THREE.Vector2(a * k, b))), face = (z, turn) => part(new THREE.PlaneGeometry(1.02, 0.146).rotateY(turn).translate(-0.05 * k, y, z), WHITE, PLAIN, word);
  return [part(new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false }).translate(0.1 * k, y, 0.045), WHITE, PLAIN), face(0.0725, 0).translate(0.1 * k, 0, 0), face(0.0415, PI).translate(0.1 * k, 0, 0)];
}
function ways(seed, v) {
  const n = 3 + (v % 3);
  return [tube(0.042, 0.042, 3.55, -0.4, ZINC, PLAIN, 10), ...Array.from({ length: n }, (_, i) => arrow((i * 2 + v) % 3 ? 1 : -1, 2.97 - i * 0.215, (v * 3 + i * 4 + (i >> 1)) % (WORDS.length - 1))).flat(), cushion(1.1, 0.05, 0.05, 0, 3.065, 0.057, seed), cushion(0.1, 0.1, 0.05, 0, 3.15, 0, seed, true)];
}
const pole = (high, seed) => [tube(0.03, 0.03, high + 0.4, -0.4, ZINC, PLAIN, 10), cushion(0.07, 0.07, 0.04, 0, high, 0, seed, true)];
const give = seed => [...pole(2.62, seed), plate(0.46, 0.04, 2.22, ZINC, 3), plate(0.46, 0.047, 2.22, RED, 3), plate(0.29, 0.054, 2.22, WHITE, 3), cushion(0.72, 0.03, 0.05 + 0.02 * seed, 0, 2.45, 0.045, seed)];
const park = seed => [...pole(2.62, seed), plate(0.3, 0.04, 2.25, ZINC), plate(0.3, 0.047, 2.25, RED), plate(0.245, 0.054, 2.25, BLUE), box(0.5, 0.055, 0.012, 0, 2.25, 0.058, RED, PLAIN, -PI / 4), cushion(0.3, 0.03, 0.04, 0, 2.535, 0.045, seed)];
/** A block broken out of the mountain and rounded by ice: what a dozen planes leave of a ball. One metre broad. */
function boulder(seed, v) {
  const g = new THREE.SphereGeometry(0.5, 15, 10), p = g.attributes.position, d = new THREE.Vector3(), rnd = k => { const w = sin(k * 91.7 + v * 37.3) * 43758.5; return w - floor(w); };
  const planes = Array.from({ length: 13 }, (_, i) => [new THREE.Vector3(rnd(i) - 0.5, (rnd(i + 20) - 0.45) * 0.9, rnd(i + 40) - 0.5).normalize(), 0.33 + 0.15 * rnd(i + 60)]);
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let r = 0; for (const [n, far] of planes) { const c = n.dot(d) / far; if (c > 0) r += c ** 11; }
    r = min(0.56, (r + 2 ** 11) ** (-1 / 11) * 1.03);
    p.setXYZ(i, d.x * r, d.y * r * 1.04 + 0.06, d.z * r);
  }
  g.computeVertexNormals();
  // The ball is sewn together along one line: both sides of the seam look the same way.
  const n = g.attributes.normal; for (let j = 0; j <= 10; j++) { const a = j * 16, b = a + 15; d.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, ...d.toArray()); n.setXYZ(b, ...d.toArray()); }
  return [part(g, [0.27 + 0.09 * rnd(3), 0.245 + 0.075 * rnd(3), 0.21 + 0.05 * rnd(5)], STONE)];
}
function board(seed) { // one metre long, drawn out to its length
  return [...[0, 1, 2, 3, 4].map(i => box(0.985, 0.186, 0.03, 0, 0.13 + i * 0.2, 0, (i ? PINE : PINE.map((v, k) => v * 0.5 + PINE[1] * [0.72, 0.64, 0.54][k])).map(v => v * (0.64 + 0.62 * abs(sin(i * 3.1 + seed * 9)))))), ...[-1, 1].map(k => box(0.05, 1.4, 0.075, 0.468 * k, 0.4, -0.02, DARK)), box(1, 0.035, 0.12, 0, 1.075, 0, DARK), cushion(1, 0.13, 0.05 + 0.04 * seed, 0, 1.09, 0, seed)];
}
function parasol(seed, v) {
  const rgb = [[0.42, 0.37, 0.28], [0.20, 0.016, 0.018], [0.42, 0.37, 0.28], [0.022, 0.065, 0.04]][v % 4], high = 10, at = [], index = [], rows = [[0.92, 0.05], [0.94, 0.15], [1.2, 0.165], [1.5, 0.125], [1.56, 0.105], [1.62, 0.13], [2.1, 0.105], [2.5, 0.06], [2.62, 0.035], [2.66, 0]];
  rows.forEach(([y, r], j) => { for (let i = 0; i <= 16; i++) { const a = (i / 16) * 2 * PI, R = r * (i % 2 ? 1.14 : 0.8); at.push(R * cos(a), y, R * sin(a)); if (i < 16 && j < high - 1) { const b = j * 17 + i, c = b + 17; index.push(b, c, b + 1, b + 1, c, c + 1); } } });
  const cloth = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  cloth.computeVertexNormals();
  return [part(cloth, rgb, PLAIN), tube(0.028, 0.028, 2.95, -0.2, ZINC, PLAIN, 8), tube(0.112, 0.112, 0.045, 1.535, BLACK, PLAIN, 12), box(0.62, 0.16, 0.62, 0, 0.02, 0, [0.2, 0.2, 0.2], PLAIN), cushion(0.64, 0.64, 0.09 + 0.05 * seed, 0, 0.095, 0, seed), cushion(0.1, 0.1, 0.05, 0, 2.64, 0, seed, true)];
}
// Made once: so many of each kind, a little different.
const MADE = { [K.box]: [3, rubbish], [K.basket]: [3, basket], [K.bin]: [3, bin], [K.hydrant]: [2, hydrant], [K.meter]: [2, meter], [K.ways]: [6, ways], [K.give]: [2, give], [K.park]: [2, park], [K.boulder]: [12, boulder], [K.wall]: [3, board], [K.parasol]: [4, parasol] };
/** The shapes of every kind: { at, normal, tone, ink, index }, plain numbers. */
export function shapes() {
  const out = {};
  for (const [kind, [n, make]] of Object.entries(MADE)) out[kind] = Array.from({ length: n }, (_, v) => { const g = mergeGeometries(make((v + 0.5) / n, v)), a = g.attributes; return { at: a.position.array, normal: a.normal.array, tone: a.tone.array, ink: a.ink.array, grain: a.grain.array, index: g.index.array }; });
  return out;
}

// The words on the signs: what such boards say in any village up here.
const { words: WORDS = ['Information', 'P'] } = mountain.village ?? {}, // on the signposts; an even number, the last one is the sign of a car park
  ROWS = WORDS.length / 2;
function letters() {
  const W = 256, H = 36, c = Object.assign(document.createElement('canvas'), { width: 2 * W, height: ROWS * H }), k = c.getContext('2d', { willReadFrequently: true });
  Object.assign(k, { fillStyle: '#fff', textBaseline: 'middle' });
  WORDS.forEach((w, i) => { const x = (i % 2) * W, y = (floor(i / 2) + 0.5) * H + 1; k.textAlign = w === 'P' ? 'center' : 'left'; if (w === 'P') { k.save(), k.translate(x + W / 2, y), k.scale(W / H, 1), (k.font = '700 34px Helvetica, Arial, sans-serif'), k.fillText('P', 0, 1), k.restore(); } else (k.font = '600 25px Helvetica, Arial, sans-serif'), k.fillText(w, x + 12, y, W - 24); });
  const all = k.getImageData(0, 0, c.width, c.height).data, map = new THREE.DataTexture(new Uint8Array(c.width * c.height), c.width, c.height, THREE.RedFormat);
  for (let i = 0; i < map.image.data.length; i++) map.image.data[i] = all[4 * i + 3];
  map.image.data[0] = 0; // where nothing is written
  return Object.assign(map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, unpackAlignment: 1, needsUpdate: true });
}

export function things(resort, basic, list) {
  const all = list.filter(o => o.kind !== FIR);
  if (!all.length) return;
  const { t, ground } = resort, made = shapes(), tiles = new Map(), key = (i, j) => i * 4096 + j;
  for (const o of all) { const i = floor(o.x / TILE), j = floor(o.z / TILE), k = key(i, j); if (!tiles.has(k)) tiles.set(k, { own: [], x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, y: 0, span: TILE, kept: null }); tiles.get(k).own.push(o); }
  /** The corners of one square, worked out when he first comes near and let go when he is far. */
  const build = tile => {
    const parts = tile.own.map(o => [o, made[o.kind][floor(o.own * 0.9999 * made[o.kind].length)]]), n = parts.reduce((s, [, g]) => s + g.at.length / 3, 0), m = parts.reduce((s, [, g]) => s + g.index.length, 0);
    const k = { at: new Float32Array(4 * n), normal: new Int8Array(4 * n), tone: new Uint8Array(4 * n), ink: new Uint16Array(2 * n), index: new Uint32Array(m) };
    let v = 0, q = 0, low = 1e9, top = -1e9;
    for (const [o, g] of parts) {
      const c = -cos(o.a), s = -sin(o.a), wide = o.kind === K.wall || o.kind === K.boulder ? o.size : 1, big = o.kind === K.boulder ? o.size : 1, y = ground.height(o.x, o.z) - 0.02, lean = o.kind === K.wall ? (ground.height(o.x + c * 0.6, o.z + s * 0.6) - ground.height(o.x - c * 0.6, o.z - s * 0.6)) / 1.2 : 0;
      (low = min(low, y)), (top = max(top, y));
      for (let i = 0; i < g.at.length / 3; i++) {
        const u = g.at[3 * i] * wide, h = g.at[3 * i + 1] * big, w = g.at[3 * i + 2] * big, a = g.normal[3 * i], b = g.normal[3 * i + 1], d = g.normal[3 * i + 2];
        k.at.set([o.x + c * u - s * w, y + h + lean * u, o.z + s * u + c * w, h], 4 * (v + i));
        k.normal.set([127 * (c * a - s * d), 127 * b, 127 * (s * a + c * d), 127 * g.grain[i]].map(Math.round), 4 * (v + i));
      }
      for (let i = 0; i < g.tone.length; i++) k.tone[4 * v + i] = Math.round(255 * g.tone[i]);
      for (let i = 0; i < g.ink.length; i++) k.ink[2 * v + i] = Math.round(65535 * g.ink[i]);
      for (let i = 0; i < g.index.length; i++) k.index[q + i] = g.index[i] + v;
      (v += g.at.length / 3), (q += g.index.length);
    }
    (tile.y = (low + top) / 2), (tile.span = TILE * 0.75 + (top - low) / 2 + 3);
    return (tile.kept = k);
  };
  const g = new THREE.BufferGeometry(), put = (name, array, size, plain) => { const a = new THREE.BufferAttribute(array, size, !plain); g.setAttribute(name, a); return a; };
  const A = { at: put('position', new Float32Array(4 * CORNERS), 4, true), normal: put('normal', new Int8Array(4 * CORNERS), 4), tone: put('tone', new Uint8Array(4 * CORNERS), 4), ink: put('ink', new Uint16Array(2 * CORNERS), 2) };
  g.setIndex(A.index = new THREE.BufferAttribute(new Uint32Array(ORDER), 1));
  g.setDrawRange(0, 0);

  const place = attribute('position', 'vec4'), up = smoothstep(REACH, REACH - 25, length(place.xz.sub(t.near.xz))), pos = vec3(place.x, place.y.sub(place.w.mul(up.oneMinus())), place.z);
  const tone = varying(attribute('tone', 'vec4')), rgb = tone.rgb.mul(tone.rgb), how = tone.w.mul(3), n0 = normalize(varying(attribute('normal', 'vec4').xyz)), wp = positionWorld, px = length(wp.sub(t.near)).mul(length(t.pixR));
  const isFine = how.lessThan(0.5), isStone = how.greaterThan(1.5).and(how.lessThan(2.5)), isSnow = step(2.5, how);
  // Rock: broad patches, fine grain, lichen; it shows its own small faces near by. Snow lies wherever it is flat enough, with a torn edge.
  const broad = t.noiseAt(wp.div(0.42).add(9)), mid = t.lumpAt(wp.div(0.16).add(31)), fine = t.noiseAt(wp.div(0.035).add(4)), near = smoothstep(0.03, 0.006, px), stoneN = normalize(n0.add(vec3(mid.y, 0, mid.w).mul(0.42)).add(vec3(0, fine.sub(0.5).mul(0.5).mul(near), 0)));
  const rock = rgb.mul(broad.mul(0.7).add(0.62)).mul(mid.x.mul(0.3).add(0.85)).mul(mix(1, fine.mul(0.7).add(0.65), near));
  const lies = smoothstep(0.50, 0.66, n0.y.add(broad.sub(0.5).mul(0.34)).add(mid.x.sub(0.5).mul(0.22)));
  const written = texture(letters(), varying(attribute('ink', 'vec2'))).r, light = dot(rgb, vec3(0.3, 0.6, 0.1)), plain = mix(rgb, mix(vec3(0.75), vec3(0.018, 0.022, 0.035), step(0.35, light)), written);
  const N = isStone.select(stoneN, n0), body = isFine.select(rgb, isStone.select(rock, plain)), white = isStone.select(lies, isSnow), snowN = normalize(isStone.select(n0.add(vec3(0, 0.8, 0)), n0));
  const mesh = new THREE.Mesh(g, basic(t, mix(built(t, resort.maps, { rgb: body, kind: rgb, n: N, upright: step(0.5, varying(attribute('normal', 'vec4').w)), boarded: step(varying(attribute('normal', 'vec4').w), 0.5), own: [isStone.select(1, 0), wayOf(0.82)] }), t.snowShade(snowN, wp), white), pos));
  mesh.frustumCulled = false;
  mesh.userData.street = true;
  const spots = (mesh.userData.spots = []);
  resort.group.add(mesh);
  resort.seldom.push(mesh);

  const fill = p => {
    const near = [...tiles.values()].map(o => [hypot(o.x - p.x, o.z - p.z), o]).sort((a, b) => a[0] - b[0]);
    let v = 0, q = 0;
    spots.length = 0;
    for (const [d, tile] of near) {
      if (d > REACH + TILE) { if (d > 2 * REACH) tile.kept = null; continue; }
      const k = tile.kept ?? build(tile), n = k.at.length / 4;
      if (v + n > CORNERS || q + k.index.length > ORDER) break; // the furthest are left out
      for (const name of ['at', 'normal', 'tone']) A[name].array.set(k[name], 4 * v);
      A.ink.array.set(k.ink, 2 * v);
      for (let i = 0; i < k.index.length; i++) A.index.array[q + i] = k.index[i] + v;
      (v += n), (q += k.index.length), spots.push(tile);
    }
    g.setDrawRange(0, max(q, 3)); // with nothing near: one empty corner, so that its program is made behind the loading screen
    if (!v) return;
    for (const [name, size] of [['at', 4], ['normal', 4], ['tone', 4], ['ink', 2]]) { A[name].clearUpdateRanges(), A[name].addUpdateRange(0, size * v), (A[name].needsUpdate = true); }
    A.index.clearUpdateRanges(), A.index.addUpdateRange(0, q), (A.index.needsUpdate = true);
  };
  resort.batches.push(fill);
  return mesh;
}
