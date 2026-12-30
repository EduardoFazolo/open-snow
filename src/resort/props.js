// Small things along the runs: marker poles, snow guns, nets, fences, tables and people. Everything is placed from plain data,
// { type, x, z, turn } or { type, pts }, and reads its height from the ground when it is put there.
//   props.show({ things, clear })   what a film or a place brings along; inside `clear` [x0, z0, x1, z1] only those stand, nothing placed by rule
//   props.show(null)                back to the everyday resort, whose poles and guns follow a few simple rules (see everyday)
//   props.at(seconds)               the clock the people move by
import { belt, mountain } from '../mountain.js';
import { signs } from '../signs.js';
import * as THREE from 'three/webgpu';
import { built } from './own.js';
import { blurred, stripe } from '../shades.js';
import { thin } from '../thin.js';
import {
  floor,
  min,
  attribute,
  cameraPosition,
  float,
  instancedBufferAttribute,
  instancedDynamicBufferAttribute,
  length,
  max,
  mix,
  normalLocal,
  cos,
  sin,
  vec2,
  dot,
  select,
} from 'three/tsl';
import {
  normalize,
  positionGeometry,
  normalGeometry,
  positionWorld,
  smoothstep,
  step,
  varying,
  vec3,
  vec4,
  uv,
  abs,
  fract,
  mrt,
} from 'three/tsl';
import { texture } from 'three/tsl';
import { block, join, paint } from './details.js';
import { lettering } from './lettering.js';
import { rod } from './lifts.js';
import { Bending, TALL } from './bend.js';
import { Fences } from './fence.js';

const snow = [0.86, 0.88, 0.91],
  black = [0.02, 0.024, 0.028],
  steel = [0.3, 0.32, 0.33],
  orange = [0.72, 0.1, 0.018],
  blue = [0.012, 0.115, 0.24],
  teal = [0.02, 0.17, 0.13],
  padding = [0.012, 0.055, 0.045],
  wood = [0.19, 0.085, 0.035],
  // these three are swapped for the clothes of each person
  JACKET = [2, 0, 0],
  TROUSERS = [3, 0, 0],
  HELMET = [4, 0, 0],
  skin = [0.42, 0.24, 0.16];
const tube = (r, R, h, x, y, z, rgb, n = 10) => paint(new THREE.CylinderGeometry(r, R, h, n).translate(x, y, z), rgb);
const ball = (rx, ry, rz, x, y, z, rgb) => paint(new THREE.SphereGeometry(1, 9, 6).scale(rx, ry, rz).translate(x, y, z), rgb);

// ---- the models: y = 0 is the snow, everything reaches a little below it --------------------------------------------------------------
/** A fan gun on its orange tripod, blowing along +z. */
function gun() {
  const lie = g => g.rotateX(Math.PI / 2 - 0.38).translate(0, 2.42, 0.05);
  const drum = (r, R, len, at, rgb, open = false) =>
    paint(lie(new THREE.CylinderGeometry(r, R, len, 14, 1, open).translate(0, at, 0)), rgb);
  return join([
    ball(2.1, 0.32, 1.9, 0, -0.06, 0, snow),
    tube(0.13, 0.2, 1.25, 0, 0.72, 0, orange),
    ...[0, 1, 2].flatMap(i => {
      const a = (i * Math.PI * 2) / 3 + 0.5,
        c = Math.sin(a),
        s = Math.cos(a);
      return [
        rod([c * 0.1, 0.45, s * 0.1], [c * 1.55, 0.3, s * 1.55], 0.075, orange),
        rod([c * 1.55, 0.1, s * 1.55], [c * 1.55, 0.42, s * 1.55], 0.09, orange),
      ];
    }),
    tube(0.46, 0.42, 0.36, 0, 1.5, 0, blue, 14),
    block(0.62, 0.5, 0.5, 0.05, 1.78, -0.2, blue),
    drum(0.5, 0.44, 1.05, 0, blue),
    drum(0.58, 0.58, 0.2, 0.6, black),
    drum(0.44, 0.44, 0.03, 0.71, [0.05, 0.055, 0.06]),
    drum(0.46, 0.4, 0.16, -0.58, black),
    ball(0.56, 0.2, 0.72, 0, 2.95, 0.02, snow), // what fell on it stays on it
    ball(0.4, 0.1, 0.34, 0.05, 2.06, -0.24, snow),
  ]);
}
/** A snow lance: a low pad with snow on it and a 5 m pole that leans over the run (film r9 at 12 to 28 s). */
const lance = () =>
  join([
    tube(0.42, 0.42, 1.6, 0, 0.25, 0, JACKET, 12),
    paint(new THREE.SphereGeometry(0.42, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).translate(0, 1.04, 0), snow),
    rod([0, 0.9, 0], [0, 4.7, 0.72], 0.05, steel),
    rod([0, 4.7, 0.72], [0, 4.85, 1.05], 0.075, steel),
  ]);
/** The tall kind, with two pads one on the other: beside the run at its lower end (film r9 at 1040 to 1047 s). */
const mast = () =>
  join([
    tube(0.45, 0.45, 2, 0, 0.5, 0, JACKET, 12),
    tube(0.36, 0.36, 1.3, 0, 2.2, 0.06, JACKET, 12),
    tube(0.24, 0.36, 0.08, 0, 2.88, 0.08, snow, 12),
    rod([0, 1.7, 0], [0, 9.4, 1.35], 0.055, steel),
    rod([0, 9.4, 1.35], [0, 9.55, 1.9], 0.09, steel),
  ]);
const sign = () =>
  join([
    tube(0.2, 0.2, 2.5, 0, 0.75, 0, padding, 10),
    tube(0.04, 0.04, 4.2, 0, 2.1, 0, steel, 6),
    block(1.25, 0.85, 0.05, 0, 4.15, 0, JACKET),
    block(1.27, 0.07, 0.09, 0, 4.61, 0, snow),
  ]);
const disc = () =>
  join([
    tube(0.03, 0.03, 2.8, 0, 0.95, 0, steel, 6),
    paint(new THREE.CylinderGeometry(0.29, 0.29, 0.035, 18).rotateX(Math.PI / 2).translate(0, 2.25, 0.03), JACKET),
    paint(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 18).rotateX(Math.PI / 2).translate(0, 2.25, 0.01), snow),
  ]);
/** A timber post in a thick red pad, 3.9 m tall, as at the edges and forks of the runs here (measured in films r3 and r9). */
const padded = arms =>
  join([
    tube(0.27, 0.29, 2.35, 0, 0.87, 0, [0.3, 0.014, 0.014], 14),
    tube(0.075, 0.075, 4.2, 0, 1.8, 0, [0.3, 0.15, 0.06], 8),
    ...arms.flatMap(([y, k]) => [
      block(1.35, 0.26, 0.03, k * 0.32, y, 0.09, JACKET),
      paint(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 4).rotateX(Math.PI / 2).translate(k * 1.0, y, 0.09), JACKET),
    ]),
  ]);
/** An upright board on a post in a thick red pad: names of runs and closures. */
const panel = () =>
  join([
    tube(0.27, 0.29, 2.35, 0, 0.87, 0, [0.3, 0.014, 0.014], 14),
    tube(0.06, 0.06, 4.3, 0, 1.75, 0, [0.3, 0.15, 0.06], 8),
    block(0.86, 1.25, 0.05, 0, 3.2, 0.09, JACKET),
    block(0.6, 0.16, 0.012, 0, 3.55, 0.12, snow),
    block(0.62, 0.05, 0.012, 0, 3.2, 0.12, snow),
    block(0.62, 0.05, 0.012, 0, 3.05, 0.12, snow),
  ]);
/** A small square blue board on a steel post in a low red pad: 'lift the bar', a little way out of a chairlift station (film r9 at 0 to 2 s). */
const notice = () =>
  join([
    tube(0.27, 0.29, 2.05, 0, 0.62, 0, [0.3, 0.014, 0.014], 14),
    tube(0.035, 0.035, 3.7, 0, 1.4, 0, [0.3, 0.31, 0.32], 8),
    block(0.62, 0.62, 0.04, 0, 2.85, 0.07, [0.012, 0.09, 0.3]),
    block(0.05, 0.34, 0.012, -0.1, 2.88, 0.097, snow),
    block(0.26, 0.05, 0.012, 0.02, 2.74, 0.097, snow),
    block(0.05, 0.16, 0.012, 0.13, 2.67, 0.097, snow),
  ]);
/** A slim marker post with a coloured top. */
const marker = () =>
  join([tube(0.045, 0.045, 1.8, 0, 0.5, 0, [0.3, 0.3, 0.29], 7), tube(0.055, 0.055, 0.62, 0, 1.65, 0, JACKET, 7)]);
/** A bare dark post at the edge of a run; `trestle` has a second leg and a green number plate, as at the corners of the nets. */
const stake = () => tube(0.06, 0.075, 3, 0, 1.1, 0, [0.085, 0.07, 0.055], 7);
const trestle = () =>
  join([
    tube(0.07, 0.085, 3.4, 0, 1.3, 0, [0.12, 0.085, 0.055], 7),
    rod([0, 2.9, 0], [1.25, -0.4, 0.1], 0.07, [0.12, 0.085, 0.055]),
    paint(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 16).rotateX(Math.PI / 2).translate(0, 3.0, 0.09), JACKET),
  ]);
/** A ski pole stuck in the snow. */
const stick = () =>
  join([
    rod([0, -0.2, 0], [0.06, 1.02, 0.03], 0.008, steel),
    rod([0.06, 1, 0.03], [0.068, 1.17, 0.034], 0.018, [0.02, 0.02, 0.022]),
  ]);
/** A pillow of fresh snow on a flat block, 1 m long; `top` in the list is the altitude it lies on, `size` its length. */
const cap = () => {
  const g = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    p = g.attributes.position,
    square = (v, k) => Math.sign(v) * Math.abs(v) ** k;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)],
      lump = 1 + 0.1 * Math.sin(x * 2.3 + z * 1.7 + 0.6) + 0.05 * Math.sin(x * 5.1 - z * 3.1);
    // full to the edges of the block, hanging a little over them
    p.setXYZ(i, square(x, 0.65) * 0.55, square(y, 0.7) * 0.2 * lump - 0.05, square(z, 0.7) * 0.3);
  }
  g.computeVertexNormals();
  return join([paint(g, snow)]);
};
/** A tall banner on a pole with a padded foot. */
const flag = () =>
  join([
    tube(0.24, 0.24, 2.5, 0, 0.8, 0, [0.2, 0.014, 0.014], 10),
    tube(0.035, 0.035, 5, 0, 2.5, 0, steel, 6),
    block(1.05, 2.3, 0.04, 0.42, 3.55, 0, JACKET),
  ]);
const feather = () =>
  join([
    rod([0, -0.4, 0], [0.5, 3.1, 0], 0.035, steel),
    ...[0, 1, 2, 3].map(i =>
      paint(
        new THREE.BoxGeometry(0.75 - i * 0.1, 0.84, 0.035).rotateZ(-0.16).translate(0.42 + i * 0.13, 0.85 + i * 0.78, 0),
        JACKET,
      ),
    ),
  ]);
/** A low padded barrier. */
const barrier = () =>
  join([
    // a cloth between two poles, not a box: 3 cm thick
    block(2.5, 0.62, 0.03, 0, 0.5, 0, orange),
    ...[-0.62, 0.5].map(x => block(0.42, 0.63, 0.035, x, 0.5, 0, [0.09, 0.03, 0.02])),
    ...[-1.27, 1.27].map(x => tube(0.025, 0.025, 1.3, x, 0.55, 0, [0.4, 0.06, 0.03], 5)),
  ]);
/** Skis and boards leaning on a timber frame. */
const rack = () =>
  join([
    ...[0.75, 1.58].map(y => block(2.7, 0.11, 0.08, 0, y, 0, wood)),
    ...[-1.25, 1.25].flatMap(x => [
      block(0.15, 1.85, 0.15, x, 0.85, 0, wood),
      block(0.14, 0.1, 1.3, x, 0.03, 0, wood),
      rod([x, 0.62, 0], [x, 0.06, 0.55], 0.05, wood),
      rod([x, 0.62, 0], [x, 0.06, -0.55], 0.05, wood),
    ]),
    // boards and pairs of skis leaning on both sides
    ...[
      [0, 1, [0.03, 0.03, 0.035]],
      [1, 0, [0.42, 0.42, 0.42]],
      [2, 0, [0.03, 0.09, 0.32]],
      [3, 1, [0.34, 0.35, 0.35]],
      [4, 0, [0.03, 0.03, 0.03]],
      [5, 0, [0.3, 0.03, 0.025]],
      [6, 1, [0.05, 0.13, 0.13]],
      [7, 0, [0.4, 0.42, 0.44]],
    ].flatMap(([i, wide, rgb]) => {
      const lean = i % 2 ? 0.2 : -0.2,
        put = g => g.rotateX(lean).translate(-1.05 + i * 0.3, 0.8, -lean * 0.8),
        blade = (w, x) => paint(put(new THREE.CapsuleGeometry(w / 2, 1.62 - w, 2, 8).scale(1, 1, 0.18).translate(x, 0, 0)), rgb),
        clamp = (w, y, x) => paint(put(new THREE.BoxGeometry(w, 0.2, 0.12).translate(x, y, lean > 0 ? 0.05 : -0.05)), black);
      return wide
        ? [blade(0.26, 0), clamp(0.2, 0.22, 0), clamp(0.2, -0.26, 0)]
        : [blade(0.085, -0.055), blade(0.085, 0.055), clamp(0.17, -0.08, 0)];
    }),
  ]);
/** A round shelter under a cap of snow. */
const dome = () =>
  join([
    tube(1.12, 1.08, 2.4, 0, 1, 0, [0.014, 0.015, 0.016], 14),
    tube(1.3, 1.28, 0.1, 0, 2.2, 0, black, 14),
    paint(new THREE.ConeGeometry(1.34, 1.15, 14).translate(0, 2.8, 0), snow),
  ]);
const table = () =>
  join([
    block(1.8, 0.07, 0.8, 0, 0.76, 0, wood),
    ...[-1, 1].flatMap(k => [block(1.8, 0.06, 0.3, 0, 0.45, k * 0.72, wood), block(0.09, 0.8, 1.3, k * 0.7, 0.36, 0, wood)]),
  ]);
/** Eight-sided summer house of the restaurant, 13 m wide in film r9: dark glass all round under a low, dull green tent roof with a pale edge. */
const pavilion = () => {
  const green = [0.013, 0.07, 0.053],
    shade = [0.012, 0.014, 0.014],
    ring = (r0, r1, y0, y1, c) =>
      paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, 8, 1, true).rotateY(Math.PI / 8).translate(0, (y0 + y1) / 2, 0), c);
  return join([
    ring(5.3, 5.3, -0.5, 2.3, shade), // glass all round, dark under the roof
    ring(5.4, 5.4, -0.5, 0.7, [0.06, 0.032, 0.016]),
    ring(6.4, 6.4, 2.2, 2.42, [0.3, 0.32, 0.31]),
    ring(6.42, 0.35, 2.42, 4.6, green),
    ring(0.35, 0.05, 4.6, 4.95, green),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return tube(0.06, 0.06, 2.8, Math.sin(a) * 6, 1, Math.cos(a) * 6, [0.2, 0.2, 0.19], 4);
    }),
  ]);
};
/** Canvas deck chair, sun side forward. */
const deckchair = () =>
  join([
    paint(new THREE.BoxGeometry(0.56, 0.02, 0.95).rotateX(0.95).translate(0, 0.6, -0.2), JACKET),
    paint(new THREE.BoxGeometry(0.56, 0.02, 0.6).rotateX(0.12).translate(0, 0.3, 0.33), JACKET),
    ...[-0.3, 0.3].flatMap(x => [
      rod([x, 0, 0.75], [x, 1.02, -0.5], 0.02, wood),
      rod([x, 0, -0.55], [x, 0.42, 0.62], 0.02, wood),
    ]),
  ]);
/** A big parasol, dark green, with a little snow on it. */
const umbrella = () =>
  join([
    tube(0.03, 0.03, 2.9, 0, 1.2, 0, steel, 6),
    paint(new THREE.ConeGeometry(1.75, 0.62, 8, 1, true).translate(0, 2.55, 0), [0.012, 0.04, 0.032]),
    paint(new THREE.CylinderGeometry(1.75, 1.72, 0.2, 8, 1, true).translate(0, 2.16, 0), [0.01, 0.03, 0.025]),
    paint(new THREE.ConeGeometry(1.15, 0.4, 8).translate(0, 2.72, 0), snow),
  ]);
/** The big awning over a terrace: a low tent roof on five posts. */
const canopy = () => {
  const roof = new THREE.ConeGeometry(1, 1.5, 4, 1, true)
    .rotateY(Math.PI / 4)
    .scale(7.4, 1, 5.4)
    .translate(0, 3.55, 0);
  return join([
    paint(roof, [0.004, 0.105, 0.066]),
    ...[-1, 1].flatMap(k => [
      block(10.4, 0.4, 0.05, 0, 2.68, k * 3.8, [0.004, 0.085, 0.055]),
      block(0.05, 0.4, 7.6, k * 5.2, 2.68, 0, [0.004, 0.085, 0.055]),
    ]),
    ...[
      [0, 0],
      [-5, -3.6],
      [5, -3.6],
      [-5, 3.6],
      [5, 3.6],
    ].map(([x, z]) => tube(0.06, 0.06, 3.4, x, 1.3, z, steel, 6)),
  ]);
};

// People: simple figures. Every pose faces +z.
const leg = (a, b, c) => [
  rod(a, b, 0.085, TROUSERS),
  rod(b, c, 0.07, TROUSERS),
  block(0.13, 0.17, 0.3, c[0], c[1] + 0.02, c[2] + 0.05, black),
];
const arm = (a, b, c) => [rod(a, b, 0.065, JACKET), rod(b, c, 0.055, JACKET), ball(0.06, 0.06, 0.06, ...c, black)];
const trunk = (y, z, lean = 0) => [
  paint(new THREE.CapsuleGeometry(0.17, 0.34, 3, 9).scale(1.12, 1, 0.8).rotateX(lean).translate(0, y, z), JACKET),
  ball(0.17, 0.12, 0.14, 0, y - 0.3, z - lean * 0.24, TROUSERS),
];
const head = (y, z, hat = HELMET) => [
  ball(0.105, 0.13, 0.115, 0, y, z, skin),
  ball(0.135, 0.13, 0.145, 0, y + 0.045, z - 0.018, hat),
  block(0.2, 0.075, 0.05, 0, y + 0.015, z + 0.115, black),
];
const ski = (x, turn = 0) =>
  paint(new THREE.BoxGeometry(0.085, 0.03, 1.66).rotateY(turn).translate(x, 0.035, 0.1), [0.16, 0.15, 0.14]);
const poses = {
  stand: () =>
    join([
      ...leg([-0.1, 0.86, 0], [-0.12, 0.46, 0.03], [-0.13, 0.08, 0]),
      ...leg([0.1, 0.86, 0], [0.13, 0.46, 0.02], [0.15, 0.08, 0.02]),
      ...trunk(1.19, 0),
      ...arm([-0.22, 1.4, 0], [-0.31, 1.13, 0.03], [-0.25, 0.92, 0.17]),
      ...arm([0.22, 1.4, 0], [0.31, 1.13, 0.02], [0.27, 0.92, 0.14]),
      ...head(1.64, 0.02),
    ]),
  // upright on skis, a small pack on the back
  wait: () =>
    join([
      ...leg([-0.1, 0.88, -0.02], [-0.12, 0.48, 0.07], [-0.14, 0.1, 0]),
      ...leg([0.1, 0.88, -0.02], [0.12, 0.48, 0.07], [0.14, 0.1, 0]),
      ...trunk(1.2, 0.02, 0.1),
      ...arm([-0.22, 1.42, 0.03], [-0.31, 1.15, 0.05], [-0.3, 1.02, 0.3]),
      ...arm([0.22, 1.42, 0.03], [0.31, 1.15, 0.05], [0.3, 1.02, 0.3]),
      ...head(1.65, 0.07, black),
      paint(new THREE.CapsuleGeometry(0.12, 0.2, 2, 8).scale(1.1, 1, 0.7).rotateX(0.1).translate(0, 1.27, -0.2), black),
      ski(-0.15),
      ski(0.15),
      rod([-0.3, 1.06, 0.32], [-0.38, 0.03, 0.42], 0.012, steel),
      rod([0.3, 1.06, 0.32], [0.38, 0.03, 0.42], 0.012, steel),
    ]),
  // on the snow, with the board flat beside
  sit: () =>
    join([
      ...leg([-0.1, 0.16, 0], [-0.14, 0.42, 0.36], [-0.14, 0.1, 0.68]),
      ...leg([0.1, 0.16, 0], [0.15, 0.42, 0.36], [0.17, 0.1, 0.68]),
      ...trunk(0.46, -0.05, 0.12),
      ...arm([-0.22, 0.66, 0], [-0.32, 0.44, 0.12], [-0.2, 0.42, 0.36]),
      ...arm([0.22, 0.66, 0], [0.33, 0.42, -0.08], [0.36, 0.1, -0.2]),
      ...head(0.92, 0.02),
      paint(
        new THREE.CapsuleGeometry(0.14, 1.24, 2, 8).rotateZ(1.571).scale(1, 0.16, 1).translate(1.35, 0.07, 0.4),
        [0.42, 0.44, 0.45],
      ),
    ]),
  bench: () =>
    join([
      ...leg([-0.1, 0.52, 0], [-0.12, 0.52, 0.4], [-0.12, 0.08, 0.44]),
      ...leg([0.1, 0.52, 0], [0.12, 0.52, 0.4], [0.14, 0.08, 0.42]),
      ...trunk(0.86, 0, 0.1),
      ...arm([-0.22, 1.06, 0.02], [-0.3, 0.82, 0.16], [-0.12, 0.84, 0.4]),
      ...arm([0.22, 1.06, 0.02], [0.3, 0.82, 0.16], [0.14, 0.84, 0.38]),
      ...head(1.32, 0.05),
    ]),
  // on a board, sideways to the way ahead
  ride: () =>
    join([
      ...leg([0, 0.7, -0.1], [0.12, 0.42, -0.24], [0.02, 0.1, -0.3]),
      ...leg([0, 0.7, 0.1], [0.12, 0.42, 0.24], [0.02, 0.1, 0.3]),
      ...trunk(1.0, 0, 0.1),
      ...arm([0, 1.2, -0.2], [0.05, 1.06, -0.46], [0.12, 0.98, -0.64]),
      ...arm([0, 1.2, 0.2], [0.07, 1.06, 0.44], [0.14, 1.0, 0.64]),
      ...head(1.45, 0.05),
      paint(
        new THREE.CapsuleGeometry(0.14, 1.26, 2, 8).rotateX(1.571).scale(1, 0.14, 1).translate(0, 0.04, 0),
        [0.06, 0.07, 0.08],
      ),
    ]),
  ski: () =>
    join([
      ...leg([-0.1, 0.78, -0.04], [-0.14, 0.45, 0.12], [-0.15, 0.1, 0]),
      ...leg([0.1, 0.78, -0.04], [0.14, 0.45, 0.12], [0.15, 0.1, 0]),
      ...trunk(1.08, 0.03, 0.28),
      ...arm([-0.22, 1.28, 0.08], [-0.36, 1.06, 0.16], [-0.38, 1.0, 0.42]),
      ...arm([0.22, 1.28, 0.08], [0.36, 1.06, 0.16], [0.38, 1.0, 0.42]),
      ...head(1.52, 0.16),
      ski(-0.17, 0.1),
      ski(0.17, -0.1),
      rod([-0.38, 1.02, 0.42], [-0.44, 0.03, -0.05], 0.014, steel),
      rod([0.38, 1.02, 0.42], [0.44, 0.03, -0.05], 0.014, steel),
    ]),
};
// [builder, width and height of the shadow it throws, farthest distance it is drawn from]
export const kinds = {
  gun: [gun, 1.0, 3, 1500],
  lance: [lance, 0.7, 1.4, 1100],
  mast: [mast, 0.6, 3, 1100],
  panel: [panel, 0.6, 3.6, 1300],
  notice: [notice, 0.5, 3.3, 900],
  marker: [marker, 0.12, 1.9, 700],
  sign: [sign, 0.34, 2.2, 1300],
  disc: [disc, 0.12, 2.3, 650],
  post: [() => padded([]), 0.5, 3.4, 1300],
  signpost: [() => padded([[3.45, -1]]), 0.5, 3.4, 1300],
  stake: [() => join([stake()]), 0.14, 2.5, 900],
  trestle: [trestle, 0.2, 2.8, 900],
  stick: [stick, 0.1, 1.2, 300],
  cap: [cap, 0, 0, 400],
  flag: [flag, 0.7, 4.4, 1500],
  feather: [feather, 0.5, 3.2, 1500],
  rack: [rack, 1.2, 1.7, 900],
  barrier: [barrier, 2.3, 0.6, 1100],
  dome: [dome, 2, 3, 1500],
  table: [table, 1.4, 0.7, 600],
  canopy: [canopy, 0, 0, 1800],
  umbrella: [umbrella, 0, 0, 1500],
  pavilion: [pavilion, 0, 0, 2500],
  deckchair: [deckchair, 0.5, 0.8, 700],
  ...Object.fromEntries(
    Object.entries(poses).map(([k, f]) => ['person-' + k, [f, 0.4, { sit: 0.9, bench: 0, ride: 1.5 }[k] ?? 1.7, 1100]]),
  ),
};
// What of a thin thing keeps the sun away: [width, thickness (0: round), from, to (heights), x and z of its lower end, x and z of its upper end]. A few steps from him the sun's finest picture shows them, from there on these.
const pad = [0.56, 0, -0.3, 2.05];
const parts = {
  lance: [[0.84, 0, -0.5, 1.12], [0.1, 0, 0.9, 4.7, 0, 0, 0, 0.72], [0.15, 0, 4.7, 4.87, 0, 0.72, 0, 1.05]],
  mast: [[0.9, 0, -0.5, 1.55], [0.72, 0, 1.55, 2.9, 0, 0.06, 0, 0.06], [0.11, 0, 2.9, 9.4, 0, 0.22, 0, 1.35], [0.18, 0, 9.4, 9.57, 0, 1.35, 0, 1.9]],
  panel: [pad, [0.12, 0, 2.05, 3.9], [0.86, 0.05, 2.57, 3.83, 0, 0.09, 0, 0.09]],
  notice: [[0.56, 0, -0.4, 1.65], [0.07, 0, 1.65, 3.25], [0.62, 0.04, 2.54, 3.16, 0, 0.07, 0, 0.07]],
  marker: [[0.1, 0, -0.4, 1.96]],
  sign: [[0.4, 0, -0.5, 2], [0.08, 0, 2, 4.2], [1.25, 0.05, 3.72, 4.64]],
  disc: [[0.06, 0, -0.45, 2], [0.6, 0.035, 1.96, 2.54]],
  post: [pad, [0.15, 0, 2.05, 3.9]],
  signpost: [pad, [0.15, 0, 2.05, 3.9], [1.35, 0.03, 3.32, 3.58, -0.32, 0.09, -0.32, 0.09]],
  stake: [[0.135, 0, -0.4, 2.6]],
  trestle: [[0.155, 0, -0.4, 3], [0.14, 0, -0.4, 2.9, 1.25, 0.1, 0, 0], [0.38, 0.04, 2.82, 3.18, 0, 0.09, 0, 0.09]],
  stick: [[0.018, 0, -0.2, 1.17, 0, 0, 0.068, 0.034]],
  flag: [[0.48, 0, -0.4, 2.05], [0.07, 0, 2.05, 5], [1.05, 0.04, 2.4, 4.7, 0.42, 0, 0.42, 0]],
  feather: [[0.07, 0, -0.4, 0.45, 0, 0, 0.12, 0], [0.62, 0.035, 0.45, 3.55, 0.36, 0, 0.88, 0]],
  barrier: [[2.5, 0.03, 0.19, 0.82], [0.05, 0, -0.1, 1.2, -1.27, 0, -1.27, 0], [0.05, 0, -0.1, 1.2, 1.27, 0, 1.27, 0]],
};
const jackets = [
  [0.016, 0.019, 0.026],
  [0.022, 0.032, 0.062],
  [0.13, 0.018, 0.016],
  [0.02, 0.05, 0.052],
  [0.15, 0.085, 0.02],
  [0.03, 0.03, 0.034],
  [0.2, 0.205, 0.21],
  [0.05, 0.014, 0.034],
  [0.012, 0.045, 0.09],
  [0.045, 0.05, 0.028],
];
const trousers = [
  [0.018, 0.02, 0.026],
  [0.05, 0.05, 0.055],
  [0.2, 0.17, 0.13],
  [0.03, 0.04, 0.07],
  [0.13, 0.13, 0.13],
];
const colours = {
  sign: teal,
  disc: [0.02, 0.12, 0.42],
  signpost: [0.012, 0.3, 0.05],
  trestle: [0.012, 0.3, 0.05],
  flag: [0.8, 0.42, 0.01],
  feather: [0.36, 0.015, 0.015],
  deckchair: [0.62, 0.42, 0.55],
  lance: padding,
  mast: [0.3, 0.018, 0.018],
  panel: blue,
  marker: blue,
};
const dice = seed => {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** One model, many places. The nearest ones are drawn; people that move tell where they stood a picture ago. */
class Crowd {
  constructor(props, geo, reach, live, thin) {
    const { t } = props;
    Object.assign(this, { props, reach, live, list: [], geo });
    const n = (this.room = live ? 48 : 420);
    // One buffer for the clothes and one for where they stood: a draw may only use eight.
    const row = (b, at) =>
      (live && b === this.was ? instancedDynamicBufferAttribute : instancedBufferAttribute)(b, 'vec4', b.stride, at);
    this.look = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 8), 8);
    if (live) this.was = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 12), 12).setUsage(THREE.DynamicDrawUsage);
    const jacket = varying(row(this.look, 0).xyz),
      legs = varying(row(this.look, 4).xyz),
      f = attribute('finish', 'vec3');
    const own = varying(f),
      dye = mix(own, mix(jacket, mix(legs, jacket.mul(0.35).add(0.05), step(3.5, own.x)), step(2.5, own.x)), step(1.5, own.x));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.colorNode = t.shade(dye, normalize(varying(normalLocal)), positionWorld, vec3(0));
    m.userData.cast = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    m.userData.cast.colorNode = vec4(t.castDepth(positionWorld), 0, 0, 1);
    let was = positionWorld;
    if (live) {
      const [a, b, c] = [0, 4, 8].map(at => row(this.was, at)),
        p = vec4(positionGeometry, 1);
      was = varying(vec3(a.dot(p), b.dot(p), c.dot(p)));
    }
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, was) });
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    if (live) this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.userData.noCast = live; // its shadow would stand still while it walks: the drawn streak moves with it
    this.mesh.userData.nearCast = thin; // the wider pictures from the sun cannot hold it: see #streaks
    props.resort.group.add(this.mesh);
  }
  /** Choose the ones near enough to matter. */
  pick(cam) {
    const clock = this.props.time,
      near = this.list.filter(
        o =>
          (!o.during || (clock >= o.during[0] && clock < o.during[1])) &&
          (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2 < this.reach ** 2,
      );
    if (near.length > this.room)
      near.sort((a, b) => (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 - (b.x - cam.x) ** 2 - (b.z - cam.z) ** 2).length = this.room;
    this.shown = near;
    this.mesh.count = near.length;
    near.forEach((o, i) => {
      this.look.array.set([...o.rgb, 0, ...o.legs, 0], i * 8);
      // Far away snow bleeds into small dark figures from all sides: they are drawn a little bigger and darker, as an eye or a camera sees them.
      if (o.person) {
        const f = Math.min(Math.max((Math.hypot(o.x - cam.x, o.z - cam.z) - 120) / 160, 0), 1);
        o.k = o.size * (1 + 0.22 * f);
        for (let c = 0; c < 7; c++) this.look.array[i * 8 + c] *= 1 - 0.5 * f;
      }
      // Thin things are widened a little far away, like the marker poles, or they dissolve in the snow.
      if (o.thin) o.w = Math.min(Math.max(Math.hypot(o.x - cam.x, o.z - cam.z) / 170, 1), 2.3);
      this.set(i, o);
    });
    this.look.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
    if (this.live) this.rest();
  }
  /** Upright, but skis, boards and feet lie along the slope: the model is sheared, not tipped over. What stands on one post is not. */
  set(i, { x, y, z, c, s, gx, gz, k = 1, tip = 0, w = 1, level }) {
    if (level) gx = gz = 0;
    const a = this.mesh.instanceMatrix.array,
      o = i * 16,
      lean = tip * 0.9;
    a.set(
      [
        ...[c * k * w, (gx * c - gz * s) * k * w, -s * k * w, 0],
        ...[lean * c * k, k, -lean * s * k, 0],
        ...[s * k * w, (gx * s + gz * c) * k * w, c * k * w, 0],
        ...[x, y, z, 1],
      ],
      o,
    );
  }
  /** Nothing moved since the last picture. */
  rest() {
    const a = this.mesh.instanceMatrix.array,
      w = this.was.array;
    for (let i = 0; i < this.mesh.count; i++)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) w[i * 12 + r * 4 + c] = a[i * 16 + c * 4 + r];
    this.was.needsUpdate = true;
  }
}

/** Where someone is on their way at a moment, and which way they face. */
export function along(way, t, out) {
  const n = way.length;
  let i = 0;
  while (i < n - 2 && way[i + 1][0] < t) i++;
  const at = (k, c) => way[Math.min(Math.max(k, 0), n - 1)][c],
    a = way[i],
    b = way[i + 1],
    f = Math.min(Math.max((t - a[0]) / (b[0] - a[0]), 0), 1);
  const curve = c => {
    const p = at(i - 1, c),
      q = a[c],
      r = b[c],
      s = at(i + 2, c);
    return [
      q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p))),
      0.5 * (r - p + f * (2 * (2 * p - 5 * q + 4 * r - s) + 3 * f * (3 * (q - r) + s - p))),
    ];
  };
  const [x, dx] = curve(1),
    [z, dz] = curve(2);
  out.x = x;
  out.z = z;
  const v = Math.hypot(dx, dz);
  if (v > 0.05) {
    out.s = dx / v;
    out.c = dz / v;
  }
  out.going = t > way[0][0] && t < way[n - 1][0] ? v / (b[0] - a[0]) : 0;
}

export class Props {
  constructor(resort, basic) {
    this.resort = resort;
    this.t = resort.t;
    this.ground = resort.ground;
    this.basic = basic;
    this.crowds = {};
    this.strips = [];
    this.last = new THREE.Vector2(1e9, 0);
    this.time = this.drawn = 0;
    this.rule = this.#everyday();
    this.#markers();
    this.#streaks();
    this.show(null);
  }
  /** Poles every 55 m on both sides of a marked run, orange tips on the right. Lances along one side of the lower, groomed runs, where a resort
      makes its snow, and a fan gun at every sixth place, on the gentler ground. A round plate in the colour of the run at every fourth pole. */
  #everyday() {
    const paint = { green: [0.05, 0.32, 0.1], blue: [0.03, 0.14, 0.5], red: [0.55, 0.035, 0.025], black: [0.012, 0.012, 0.014] },
      col = Object.fromEntries(Object.entries(signs(mountain.country)).map(([level, colour]) => [level, paint[colour]])),
      { ground, resort } = this,
      poles = [],
      things = [],
      runs = resort.data.pistes.filter(p => p.kind === 'downhill' && col[p.level] && !p.area);
    const grid = new Map(),
      key = (x, z) => Math.floor(x / 30) * 8192 + Math.floor(z / 30);
    const put = (x, z) => (grid.get(key(x, z)) ?? grid.set(key(x, z), []).get(key(x, z))).push([x, z]);
    const free = (x, z, r) => {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          if (grid.get(key(x + i * 30, z + j * 30))?.some(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r)) return false;
      return true;
    };
    // the middle of every run, lifts and houses are no place for a machine
    for (const p of runs)
      for (let i = 1; i < p.pts.length; i++) {
        const [a, b] = [p.pts[i - 1], p.pts[i]],
          n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6);
        for (let k = 0; k < n; k++) put(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
      }
    for (const m of resort.masts) put(m.p[0], m.p[2]);
    for (let i = 0; i < resort.boxes.length; i += 6) put(resort.boxes[i], resort.boxes[i + 1]);
    runs.forEach((p, r) => {
      let left = 25,
        walked = 0,
        count = 0;
      const side = dice(r) < 0.5 ? -1 : 1,
        makes = p.level !== 'expert' && p.pts.length > 3;
      for (let i = 1; i < p.pts.length; i++) {
        const [q, w] = [p.pts[i - 1], p.pts[i]],
          dx = w[0] - q[0],
          dz = w[1] - q[1],
          L = Math.hypot(dx, dz);
        while (left < L) {
          count++;
          for (const s of [-1, 1]) {
            // Nobody plants a pole in a rock wall: it moves towards the run until the ground holds it, or there is none here.
            const wide = [15, 12, 9, 7].find(d => {
              const x = q[0] + (dx * left) / L - (dz / L) * s * d,
                z = q[1] + (dz * left) / L + (dx / L) * s * d,
                g = ground.sample(x, z);
              return Math.hypot(g.gx, g.gz) < 0.84 && ground.surface(x, z, 1) < 0.12;
            });
            if (!wide) continue;
            const x = q[0] + (dx * left) / L - (dz / L) * s * wide,
              z = q[1] + (dz * left) / L + (dx / L) * s * wide;
            if (ground.surface(x, z, 0) >= 0.75) continue;
            poles.push([x, ground.height(x, z), z, ...col[p.level], s]);
            if (s > 0 && count % 4 === 1)
              things.push({
                type: 'disc',
                x: x + (dx / L) * 0.5,
                z: z + (dz / L) * 0.5,
                turn: (Math.atan2(-dx, -dz) * 180) / Math.PI,
                rgb: col[p.level],
              });
          }
          left += 55;
        }
        for (; makes && walked < L; walked += 72) {
          const x = q[0] + (dx * walked) / L - (dz / L) * side * 18.5,
            z = q[1] + (dz * walked) / L + (dx / L) * side * 18.5,
            g = ground.sample(x, z),
            slope = Math.hypot(g.gx, g.gz);
          if (g.y > belt(2750) || slope > 0.62 || ground.surface(x, z, 1) > 0.15 || ground.surface(x, z, 2) > 0.12 || !free(x, z, 13))
            continue;
          put(x, z);
          const fan = things.length % 6 === 0 && slope < 0.33;
          things.push({
            type: fan ? 'gun' : 'lance',
            x,
            z,
            turn: (Math.atan2((dz / L) * side + dx / L, (-dx / L) * side + dz / L) * 180) / Math.PI,
          });
        }
        left -= L;
        walked -= L;
      }
    });
    // The jumps of the snowpark (park.js): red poles at both ends of the lip and half way down the ramp, so the edge is seen coming.
    for (const k of ground.jumps ?? [])
      for (const s of [-1, 1])
        for (const u of [-0.3, -k.run * 0.55]) {
          const x = k.x + k.dx * u - k.dz * s * (k.wide / 2 + 0.5),
            z = k.z + k.dz * u + k.dx * s * (k.wide / 2 + 0.5);
          poles.push([x, ground.height(x, z), z, 0.6, 0.04, 0.02, s]);
        }
    return { poles, things };
  }
  /** The thin marker poles: thousands of them, so they stay one draw and are widened a little far away. */
  #markers() {
    const n = this.rule.poles.length + 64, // spare room for the poles a film brings along
      { t } = this;
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.paint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.lean = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); // x z now, x z in the last picture
    this.bending = new Bending();
    this.fences = new Fences();
    const P = instancedBufferAttribute(this.spot),
      B = instancedDynamicBufferAttribute(this.lean),
      K = varying(instancedBufferAttribute(this.paint)),
      y = varying(positionGeometry.y),
      wide = max(length(P.xyz.sub(cameraPosition)).mul(0.0009).div(0.028), 1).min(3);
    // Leaning, it is an arc: half the lean already at the foot, all of it at the tip.
    const stand = b => {
      const tip = max(length(b), 0.002),
        d = normalize(b.add(vec2(1e-5, 0))), // upright it still needs a direction
        k = tip.mul(0.5 / TALL),
        up = max(positionGeometry.y, 0),
        foot = tip.mul(0.5),
        a = foot.add(k.mul(up)),
        x = positionGeometry.x.mul(wide),
        z = positionGeometry.z.mul(wide),
        along = x.mul(d.x).add(z.mul(d.y)),
        aside = z.mul(d.x).sub(x.mul(d.y)),
        out = cos(foot).sub(cos(a)).div(k).add(along.mul(cos(a)));
      return vec3(
        d.x.mul(out).sub(d.y.mul(aside)),
        sin(a).sub(sin(foot)).div(k).sub(along.mul(sin(a))).add(min(positionGeometry.y, 0)),
        d.y.mul(out).add(d.x.mul(aside)),
      ).add(P.xyz);
    };
    const m = this.basic(
      t,
      t.shade(
        mix(K.xyz, vec3(0.75, 0.16, 0.02), step(1.5, y).mul(step(0, K.w))),
        normalize(varying(normalGeometry)),
        positionWorld,
        vec3(0),
      ),
      stand(B.xy),
    );
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(stand(B.zw))) });
    this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 2.1, 8).translate(0, 0.85, 0), m, n);
    this.poles.frustumCulled = false;
    this.poles.userData.noCast = true; // their shadows, near and far, are sticks before the sun: #streaks
    this.resort.group.add(this.poles);
  }
  /** The shadow of small things on the snow: sticks and boards before the sun (src/shades.js), as wide and as high as the thing's own parts. The sun's pictures hold thin things only a few steps from him:
      without this every pole's shadow came out of nothing as he rode up to it. */
  #streaks() {
    const n = (this.streakRoom = 2400),
      { t } = this,
      list = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.foot = list(); // x y z, height of its top
    this.lie = list(); // slope x, slope z, width, when: see `when` in #shadows
    this.form = list(); // height it begins at, which way its width points (x z), how thick it is (0: round)
    this.bent = list(); // how far it leans for every metre up, x z
    const [F, G, B, L] = [this.foot, this.lie, this.form, this.bent].map(a => instancedDynamicBufferAttribute(a)),
      S = t.sunDir,
      g = positionGeometry,
      flat = length(S.xz).max(0.05),
      level = normalize(S.xz),
      across = vec2(S.z, S.x.negate()).normalize(),
      dot1 = length(t.pixR).mul(0.5), // half a dot of the picture, one metre away
      moves = step(abs(G.w.sub(1)), 0.5);
    // Where on the picture it can fall: a slanting box from the shadow of its lower end to that of its top, a little over and under the slope.
    const run = flat.div(max(S.y.sub(G.x.mul(S.x)).sub(G.y.mul(S.z)), 0.06)),
      h = mix(B.x, F.w, g.x.add(0.5)),
      d = length(F.xyz.sub(cameraPosition)),
      width = mix(G.z, abs(dot(B.yz, across)).mul(G.z).add(abs(dot(vec2(B.z, B.y.negate()), across)).mul(B.w)), step(1e-4, B.w)),
      spare = d.mul(dot1).mul(d.div(3).clamp(1, 14)).add(mix(float(0.3), float(1.5), moves)),
      on = L.xy.mul(h).sub(level.mul(h.mul(run).min(120).add(g.x.mul(2).mul(spare)))).add(across.mul(g.z.mul(2).mul(width.mul(0.5).add(spare)))),
      wp = F.xyz.add(vec3(on.x, on.x.mul(G.x).add(on.y.mul(G.y)).add(g.y.mul(2).mul(h.mul(run).min(120).mul(0.08).add(0.7))), on.y)),
      foot = varying(F),
      low = varying(B.x),
      bent = varying(L.xy),
      half = varying(width.mul(0.5)),
      slope = varying(vec3(G.x.negate(), 1, G.y.negate())),
      moving = varying(moves),
      from = varying(select(G.w.greaterThan(0.5), vec2(-2, -1), select(G.w.lessThan(-0.5), vec2(9, 14), vec2(110, 160)))),
      strong = varying(smoothstep(0.04, 0.12, S.y));
    const m = t.shades.program(p => {
      const lean = bent.dot(level).toVar(), side = bent.dot(across).toVar(), deep = flat.sub(lean.mul(S.y)).max(0.05).toVar(),
        way = foot.xz.sub(p.xz).dot(level).add(lean.mul(p.y.sub(foot.y))).div(deep).toVar(), up = p.y.add(S.y.mul(way)).sub(foot.y).toVar(),
        x = p.xz.sub(foot.xz).dot(across).sub(side.mul(up)).toVar(),
        // How much of the shadow one dot of the picture covers: on snow seen at a flat angle many times more away from him than sideways. Left out, thin shadows broke up into crawling dashes.
        see = p.sub(cameraPosition).toVar(), away = length(see).toVar(), n = normalize(slope).toVar(), v = see.div(away).toVar(),
        dot2 = to => length(to.sub(n.mul(dot(v, to).div(min(dot(v, n), -0.05))))).mul(away).mul(dot1),
        rises = vec3(0, 1, 0).add(vec3(level.x.negate(), lean, level.y.negate()).mul(S.y.div(deep))).toVar(),
        softX = max(blurred(way), dot2(vec3(across.x, 0, across.y).sub(rises.mul(side)))).max(0.004), softY = max(blurred(way), dot2(rises)).max(0.004),
        there = stripe(x, half, softX).mul(stripe(up.sub(low.add(foot.w).mul(0.5)), foot.w.sub(low).mul(0.5), softY)).mul(smoothstep(-0.12, 0.05, way));
      return vec4(there.mul(strong).mul(smoothstep(from.x, from.y, away)), 0, moving.mul(step(-1.5, way)), 0);
    }, wp, THREE.DoubleSide);
    this.streak = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, n);
    this.streak.count = 0;
    t.shades.add(this.streak);
  }
  /** Take on a list of things. */
  show(list) {
    const LASTING = built.lasting ?? [];
    // Free riding has what the mountain's films show standing there all winter; a gun or lance placed by rule makes room for a real one. Films bring their own list.
    const real = list ? [] : LASTING.filter(o => o.type === 'gun' || o.type === 'lance'),
      crowded = o => (o.type === 'gun' || o.type === 'lance') && real.some(q => Math.hypot(q.x - o.x, q.z - o.z) < 40);
    list ??= { things: LASTING };
    const { resort, ground } = this,
      box = list?.clear,
      hidden = (x, z) => box && x > box[0] && x < box[2] && z > box[1] && z < box[3];
    for (const c of Object.values(this.crowds)) c.list = [];
    for (const o of this.strips.splice(0)) {
      resort.group.remove(o);
      o.geometry.dispose();
    }
    let n = 0;
    for (const [x, y, z, r, g, b, s] of this.rule.poles) {
      if (hidden(x, z)) continue;
      this.spot.setXYZW(n, x, y, z, 1);
      this.paint.setXYZW(n++, r, g, b, s);
    }
    // thin poles of a film's own list stand in the same draw as the everyday ones
    for (const { x, z, rgb = [0.05, 0.32, 0.1], tip = 1 } of (list?.things ?? []).filter(o => o.type === 'pole')) {
      if (n >= this.spot.count) break;
      this.spot.setXYZW(n, x, ground.height(x, z), z, 1);
      this.paint.setXYZW(n++, ...rgb, tip ? 1 : -1);
    }
    this.poles.count = n;
    this.spot.needsUpdate = this.paint.needsUpdate = this.lean.needsUpdate = true;
    this.lean.array.fill(0);
    this.bending.plant(this.spot.array, n);
    this.leaning = new Set();
    // what stops a rider; in a film he goes where he went
    this.fences.plant(
      box ? [] : list.things.filter(o => ['net', 'slats', 'boards'].includes(o.type)).map(o => ({ pts: o.pts, high: o.high ?? (o.type === 'net' ? 1.8 : 2.9), soft: o.type === 'net' })),
      (x, z) => ground.height(x, z),
    );
    const things = this.rule.things
      .filter(o => !hidden(o.x, o.z) && !crowded(o))
      .concat((list?.things ?? []).flatMap((o, i) => this.#unfold(o, i)));
    things.forEach((o, i) => this.#stand(o, i));
    this.guns = things.filter(o => o.type === 'gun' || o.type === 'lance'); // whoever gets off a lift is not put before one
    this.edges = [...new Set(things.flatMap(o => o.during ?? []))];
    this.dirty = true;
    this.resort.sat = this.resort.sat2 = null; // the shadow pictures are out of date
  }
  /** A terrace is tables, an awning and guests; a net is a strip; the rest is what it is. */
  #unfold(o, seed) {
    if (o.type === 'boards') {
      this.#boards(o);
      return [];
    }
    if (o.type === 'tracks') {
      this.#tracks(o, seed);
      return [];
    }
    if (o.type === 'pole') return []; // see show()
    if (o.type === 'band') {
      this.#band(o);
      return [];
    }
    if (o.type === 'banner') {
      this.#banner(o);
      return [];
    }
    if (o.type === 'barriers') {
      this.#barriers(o);
      return [];
    }
    if (o.type === 'net' || o.type === 'slats') {
      this.#strip(o);
      return [];
    }
    if (o.type === 'deckchairs') {
      // a row, a little untidy, in pairs, all looking at the sun
      const [[ax, az], [bx, bz]] = o.pts,
        L = Math.hypot(bx - ax, bz - az),
        n = Math.floor(L / 0.85);
      return Array.from({ length: n }, (_, i) => i)
        .filter(i => i % 5 !== 4)
        .map(i => {
          const f = (i + 0.5 + (dice(seed + i) - 0.5) * 0.3) / n,
            out = (dice(seed + i * 3.3) - 0.5) * 0.9;
          return {
            type: 'deckchair',
            x: ax + (bx - ax) * f - ((bz - az) / L) * out,
            z: az + (bz - az) * f + ((bx - ax) / L) * out,
            turn: (o.turn ?? 0) + (dice(seed + i * 7.1) - 0.5) * 26,
            rgb: o.rgb,
          };
        });
    }
    if (o.type === 'crowd') {
      // people stand about in twos, threes and fours, turned to each other
      const out = [];
      for (let g = 0; out.length < o.n; g++) {
        const a = dice(seed + g * 5.3) * 6.283,
          r = Math.sqrt(dice(seed + g * 9.1)) * o.r,
          x = o.x + Math.cos(a) * r,
          z = o.z + Math.sin(a) * r,
          n = Math.min(1 + Math.floor(dice(seed + g * 2.7) * 4), o.n - out.length);
        for (let i = 0; i < n; i++) {
          const b = (i / n) * 6.283 + a,
            w = n > 1 ? 0.75 : 0;
          out.push({
            type: 'person',
            during: o.during,
            x: x + Math.sin(b) * w,
            z: z + Math.cos(b) * w,
            turn: ((b + Math.PI) * 180) / Math.PI,
          });
        }
      }
      return out;
    }
    if (o.type !== 'terrace') return [o];
    const [[ax, az], [bx, bz]] = o.pts,
      L = Math.hypot(bx - ax, bz - az),
      u = [(bx - ax) / L, (bz - az) / L],
      v = [u[1], -u[0]], // away from the run
      deep = o.deep ?? 10,
      at = (a, b) => ({ x: ax + u[0] * a + v[0] * b, z: az + u[1] * a + v[1] * b }),
      face = (Math.atan2(u[0], u[1]) * 180) / Math.PI,
      out = [];
    const cols = Math.max(1, Math.floor(L / 3.4)),
      rows = Math.max(1, Math.floor(deep / 2.9)),
      people = o.people ?? 30;
    let guests = 0;
    const { boxes } = this.resort,
      inside = ({ x, z }) => {
        for (let i = 0; i < boxes.length; i += 6) {
          const c = Math.cos(boxes[i + 2]),
            s = Math.sin(boxes[i + 2]),
            p = x - boxes[i],
            q = z - boxes[i + 1];
          if (Math.abs(p * c + q * s) < boxes[i + 3] + 0.8 && Math.abs(q * c - p * s) < boxes[i + 4] + 0.8) return true;
        }
        return false;
      };
    if (o.shade) out.push({ type: 'canopy', ...at(L * o.shade[0], deep * o.shade[1]), turn: face + 90 });
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const a = ((c + 0.5) * L) / cols,
          b = 1.4 + ((r + 0.5) * (deep - 1.4)) / rows;
        out.push({ type: 'table', ...at(a, b), turn: face + 90 });
        if (o.umbrellas && dice(seed + r * 17 + c * 23) < 0.13)
          out.push({ type: 'umbrella', ...at(a, b), turn: dice(r + c * 3) * 360 });
        for (const [da, side] of [
          [-0.55, -1],
          [0.05, -1],
          [0.6, -1],
          [-0.5, 1],
          [0.1, 1],
          [0.62, 1],
        ]) {
          if (guests >= people * 0.8 || dice(seed + r * 31 + c * 7 + da * 13 + side) < 0.25) continue;
          guests++;
          out.push({
            type: 'person',
            pose: 'bench',
            ...at(a + da, b + side * 0.72),
            turn: Math.atan2(-v[0] * side, -v[1] * side) * (180 / Math.PI),
          });
        }
      }
    for (let i = guests; i < people; i++)
      out.push({
        type: 'person',
        ...at(dice(seed + i * 3.1) * (L + 3), dice(seed + i * 5.7) * deep),
        turn: dice(seed + i * 9.3) * 360,
      });
    return out.filter(p => p.type === 'canopy' || !inside(p));
  }
  #stand(o, i) {
    const live = !!o.way,
      name = o.type === 'person' ? 'person-' + (o.pose === 'ride' && o.skis ? 'ski' : (o.pose ?? 'stand')) : o.type,
      kind = kinds[name];
    if (!kind) return;
    const id = name + (live ? '*' : ''),
      crowd = (this.crowds[id] ??= new Crowd(this, (kind[4] ??= kind[0]()), kind[3], live, !!parts[name])),
      person = o.type === 'person',
      seed = i + (o.x ?? o.way[0][1]) * 0.37,
      turn = ((o.turn ?? dice(seed + 5) * 360) * Math.PI) / 180;
    const it = {
      x: o.x,
      z: o.z,
      c: Math.cos(turn),
      s: Math.sin(turn),
      top: o.top,
      k: person ? 0.93 + dice(seed + 2) * 0.13 : (o.size ?? 1),
      size: 0.93 + dice(seed + 2) * 0.13,
      person,
      rgb: o.rgb ?? (person ? jackets[Math.floor(dice(seed) * jackets.length)] : (colours[name] ?? snow)),
      legs: o.legs ?? trousers[Math.floor(dice(seed + 1) * trousers.length)],
      way: o.way,
      during: o.during,
      wide: kind[1],
      high: kind[2],
      parts: parts[name],
      phase: dice(seed + 3) * 6.28,
      level: [
        'sign',
        'disc',
        'flag',
        'feather',
        'lance',
        'mast',
        'panel',
        'notice',
        'marker',
        'post',
        'signpost',
        'stake',
        'trestle',
        'cap',
        'dome',
        'canopy',
        'umbrella',
        'pavilion',
      ].includes(name),
      thin:
        person ||
        ['sign', 'lance', 'mast', 'panel', 'notice', 'marker', 'disc', 'flag', 'post', 'signpost', 'stake', 'trestle'].includes(
          name,
        ),
    };
    if (live) along(o.way, this.time, it);
    this.#ground(it);
    crowd.list.push(it);
  }
  #ground(it) {
    const g = this.ground.sample(it.x, it.z);
    it.y = it.top ?? g.y - 0.03;
    it.gx = g.gx;
    it.gz = g.gz;
  }
  /** Snow fence of level boards on squared posts, as beside the lifts here: posts every 4.1 m, 2.9 m high, seven boards with gaps, snow on top. */
  #boards({ pts, high = 2.9, gap = 4.1, rows = 7 }) {
    const { ground, t } = this,
      near = [],
      wall = [],
      side = [],
      index = [],
      at = [],
      wood = i => {
        const k = 0.75 + dice(i) * 0.5;
        return [0.135 * k, 0.108 * k, 0.08 * k];
      };
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) at.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    const low = 0.42,
      pitch = (high - 0.12 - low) / rows;
    let run = 0;
    at.forEach(([x, z], i) => {
      const y = ground.height(x, z),
        [ax, az] = at[Math.max(i - 1, 0)],
        [bx, bz] = at[Math.min(i + 1, at.length - 1)],
        turn = Math.atan2(-(bz - az), bx - ax);
      const box = (w, h, d, up, out, c) =>
        near.push(paint(new THREE.BoxGeometry(w, h, d).translate(0, up, out).rotateY(turn).translate(x, y, z), c));
      box(0.2, high + 0.9, 0.2, high / 2 - 0.4, 0, [0.075, 0.05, 0.033]);
      box(0.27, 0.13, 0.27, high + 0.1, 0, snow);
      if (!i) return void (wall.push(x, y + low, z, x, y + high - 0.12, z), side.push(0, 0, 0, rows));
      const L = Math.hypot(x - ax, z - az),
        y0 = ground.height(ax, az),
        slope = Math.atan2(y - y0, L),
        way = Math.atan2(-(z - az), x - ax);
      for (let k = 0; k < rows; k++) {
        const sag = (dice(i * 7 + k) - 0.5) * 0.035,
          plank = (h, d, up, c) =>
            near.push(
              paint(
                new THREE.BoxGeometry(Math.hypot(L, y - y0) + 0.1, h, d)
                  .rotateZ(slope + sag * 0.2)
                  .translate(0, 0, 0.12)
                  .rotateY(way)
                  .translate((x + ax) / 2, (y + y0) / 2 + up, (z + az) / 2),
                c,
              ),
            );
        plank(0.16, 0.04, low + (k + 0.5) * pitch + sag, wood(i * 13 + k));
        if (k === rows - 1 || dice(i * 5 + k * 3) < 0.3) plank(0.05, 0.07, low + (k + 0.5) * pitch + 0.1 + sag, snow);
      }
      run += L;
      const v = wall.length / 3;
      wall.push(x, y + low, z, x, y + high - 0.12, z);
      side.push(run, 0, run, rows);
      index.push(v - 2, v, v - 1, v - 1, v, v + 1);
    });
    const add = (geo, m, cast) => {
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      o.userData.noCast = !cast;
      if (!cast) o.renderOrder = 2;
      this.strips.push(o);
      this.resort.group.add(o);
      return o;
    };
    // Real boards close by. From 45 m on one sheet that covers as much of each pixel as the boards would: thin boards far away blink.
    const away = length(positionWorld.sub(cameraPosition));
    if (!this.timber) {
      this.timber = this.basic(
        t,
        t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0)),
      );
      this.timber.alphaTestNode = float(0.5);
      this.timber.opacityNode = step(away, 45);
    }
    add(join(near), this.timber, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(side, 2));
    g.setIndex(index);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      q = uv(),
      wy = q.y.fwidth().max(0.02),
      wx = q.x.fwidth().div(gap).max(0.01),
      cover = (x, w, part) => {
        const sum = v =>
          floor(v)
            .mul(part)
            .add(min(fract(v), part));
        return sum(x.add(w.mul(0.5)))
          .sub(sum(x.sub(w.mul(0.5))))
          .div(w)
          .clamp(0, 1);
      },
      board = cover(q.y.add(0.26), wy, 0.52),
      post = cover(q.x.div(gap).add(0.035), wx, 0.07);
    // the side that is seen decides how it is lit
    const face = positionWorld.dFdx().cross(positionWorld.dFdy()).normalize(),
      // edge-on neither side counts: the light goes over from one to the other instead of jumping
      seen = face
        .dot(normalize(cameraPosition.sub(positionWorld)))
        .div(0.2)
        .clamp(-1, 1),
      toward = normalize(face.mul(seen).add(vec3(0, 0.4, 0).mul(abs(seen).oneMinus())));
    m.colorNode = t.shade(mix(vec3(0.135, 0.108, 0.08), vec3(0.07, 0.05, 0.035), post), toward, positionWorld, vec3(0));
    // the more one looks along the fence, the more its boards and posts hide what is behind
    const facing = abs(face.dot(cameraPosition.sub(positionWorld).normalize())).max(0.16);
    m.opacityNode = max(board, post).oneMinus().max(0.001).pow(facing.reciprocal().min(5)).oneMinus().mul(step(45, away));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    thin(add(g, m, false), t, 0.25);
  }
  /** Rows of steel snow bridges that hold the slope above the valley: rows lie along the contour, one above the other. */
  #barriers({ x, z, rows = 3, n = 8, step: up = 11 }) {
    const { ground, t } = this,
      parts = [],
      g = ground.sample(x, z),
      s = Math.hypot(g.gx, g.gz) || 1,
      rise = [g.gx / s, g.gz / s],
      way = [-rise[1], rise[0]],
      turn = Math.atan2(-way[1], way[0]),
      rust = [0.05, 0.042, 0.036];
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * 3.7 + dice(r * 3 + 1) * 5,
          b = (r - (rows - 1) / 2) * up,
          px = x + way[0] * a + rise[0] * b,
          pz = z + way[1] * a + rise[1] * b,
          y = ground.height(px, pz);
        const bar = (w, h, d, u, v, o) =>
          parts.push(
            paint(new THREE.BoxGeometry(w, h, d).translate(u, v, o).rotateX(0.28).rotateY(turn).translate(px, y, pz), rust),
          );
        for (let k = 0; k < 6; k++) bar(3.6, 0.24, 0.2, 0, 0.5 + k * 0.56, 0);
        for (const u of [-1.1, 1.1]) bar(0.12, 3.6, 0.16, u, 1.5, 0.18);
        parts.push(
          paint(
            new THREE.BoxGeometry(3.4, 0.16, 0.3)
              .translate(0, 3.05, 0.9)
              .rotateY(turn)
              .translate(px, y - 0.1, pz),
            snow,
          ),
        );
      }
    this.solid ??= this.basic(
      t,
      t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0)),
    );
    const o = new THREE.Mesh(join(parts), this.solid);
    o.frustumCulled = false;
    this.strips.push(o);
    this.resort.group.add(o);
  }
  /** Orange banner across the edge of a run that asks people to slow down: pts [[x, z], [x, z]] its two poles. */
  #banner({ pts: [a, b], high = 0.55, up = 0 }) {
    const { t, ground } = this,
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      y = p => ground.height(...p) + 0.16 + up, // up: it stands in a heap of snow
      words = (x, w, h) => {
        x.fillStyle = '#26190f';
        x.font = `bold ${h * 0.3}px sans-serif`;
        for (const [s, u, v] of [
          ['RALENTIR', 0.2, 0.3],
          ['SLOW', 0.13, 0.72],
          ['RALLENTARE', 0.8, 0.3],
          ['LANGSAM', 0.8, 0.72],
        ])
          x.fillText(s, u * w, v * h, w * 0.36);
        x.beginPath();
        x.moveTo(w * 0.5, h * 0.2);
        x.lineTo(w * 0.57, h * 0.78);
        x.lineTo(w * 0.43, h * 0.78);
        x.closePath();
        x.fillStyle = '#e8c81e';
        x.fill();
        x.lineWidth = h * 0.05;
        x.strokeStyle = '#26190f';
        x.stroke();
      },
      map = texture(lettering([], L / high, '#ee7a2b', '#111', words)),
      cloth = new THREE.BufferGeometry(),
      m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
      n = vec3(-(b[1] - a[1]) / L, 0, (b[0] - a[0]) / L),
      toward = n.mul(n.dot(cameraPosition.sub(positionWorld)).sign());
    cloth.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([a[0], y(a), a[1], b[0], y(b), b[1], b[0], y(b) + high, b[1], a[0], y(a) + high, a[1]], 3),
    );
    cloth.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    cloth.setIndex([0, 1, 2, 0, 2, 3]);
    m.colorNode = t.shade(map.rgb, toward, positionWorld, vec3(0));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    const poles = new THREE.Mesh(
      join([a, b].map(p => tube(0.014, 0.014, 1.5, p[0], y(p) + 0.1, p[1], [0.4, 0.05, 0.03], 6))),
      this.basic(t, t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0))),
    );
    for (const o of [new THREE.Mesh(cloth, m), poles]) {
      o.frustumCulled = false;
      o.userData.noCast = true;
      this.strips.push(o);
      this.resort.group.add(o);
    }
  }
  /** A long cloth on thin red stakes along the edge of a run: pts from stake to stake. With `text` one that says so, green or as `back` tells, else orange with black arrows. */
  #band({ pts, text, back, high = text ? 0.62 : 0.52, up = 0.4, flip }) {
    const { t, ground } = this,
      tile = text ? 3.4 : 0.8, // metres until the picture repeats
      map = texture(
        lettering(
          text ? [text] : [],
          tile / high,
          text ? (back ?? '#1fa04a') : '#ef5a33',
          text ? '#f2f5f0' : '#1c1512',
          (x, w, h) => {
            if (back) return;
            x.fillStyle = text ? '#c8d51e' : '#1c1512';
            x.fillRect(0, 0, w, h * 0.07);
            x.fillRect(0, h * 0.93, w, h * 0.07);
            if (text) return;
            x.beginPath();
            [
              [0.62, 0.2],
              [0.36, 0.5],
              [0.62, 0.8],
              [0.7, 0.8],
              [0.52, 0.5],
              [0.7, 0.2],
            ].forEach(([u, v]) => x.lineTo((flip ? 1 - u : u) * w, v * h));
            x.fill();
          },
        ),
      );
    map.value.wrapS = THREE.RepeatWrapping;
    const P = [],
      U = [],
      N = [],
      I = [];
    let s = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.round(L / 1.2));
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n,
          z = a[1] + ((b[1] - a[1]) * k) / n,
          sag = 0.05 * Math.sin((k / n) * Math.PI),
          y = ground.height(x, z) + up - sag,
          v = P.length / 3;
        P.push(x, y, z, x, y + high, z);
        U.push((s + (L * k) / n) / tile, 0, (s + (L * k) / n) / tile, 1);
        for (let e = 0; e < 2; e++) N.push(-(b[1] - a[1]) / L, 0, (b[0] - a[0]) / L);
        if (k) I.push(v - 2, v, v - 1, v - 1, v, v + 1);
      }
      s += L;
    }
    const cloth = new THREE.BufferGeometry(),
      m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }),
      side = varying(attribute('aside', 'vec3'));
    cloth.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    cloth.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    cloth.setAttribute('aside', new THREE.Float32BufferAttribute(N, 3));
    cloth.setIndex(I);
    m.colorNode = t.shade(map.rgb, side.mul(side.dot(cameraPosition.sub(positionWorld)).sign()), positionWorld, vec3(0));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    const poles = new THREE.Mesh(
      join(pts.map(p => tube(0.018, 0.018, 1.5, p[0], ground.height(...p) + 0.5, p[1], [0.4, 0.05, 0.03], 6))),
      this.basic(t, t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0))),
    );
    for (const o of [new THREE.Mesh(cloth, m), poles]) {
      o.frustumCulled = false;
      o.userData.noCast = true;
      this.strips.push(o);
      this.resort.group.add(o);
    }
  }
  /** Single old ski and board tracks beside a run: soft grooves that wander down a band of snow between pts, `wide` metres broad. */
  #tracks({ pts, wide = 14, n = 14 }, seed) {
    const { ground, t } = this,
      P = [],
      Q = [],
      I = [],
      d = [0];
    for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const on = s => {
      let i = 1;
      while (i < pts.length - 1 && d[i] < s) i++;
      const f = (s - d[i - 1]) / (d[i] - d[i - 1]);
      return [0, 1].map(c => pts[i - 1][c] + (pts[i][c] - pts[i - 1][c]) * f);
    };
    // the corners of the drawn line are rounded over some twenty metres
    const place = s => {
      const near = [-12, -6, 0, 6, 12].map(o => on(s + o)),
        [x, z] = [0, 1].map(c => near.reduce((a, p) => a + p[c], 0) / 5),
        [ux, uz] = [near[4][0] - near[0][0], near[4][1] - near[0][1]],
        L = Math.hypot(ux, uz) || 1;
      return [x, z, [ux / L, uz / L]];
    };
    const total = d.at(-1);
    for (let k = 0; k < n; k++) {
      const r = j => dice(seed * 17 + k * 7.7 + j * 3.1),
        from = r(1) * total * 0.55,
        to = Math.min(total, from + total * (0.3 + 0.6 * r(2))),
        home = (r(3) - 0.5) * wide * 0.8,
        swing = 0.4 + r(4) * wide * 0.16,
        beat = 9 + r(5) * 24,
        drift = (r(6) - 0.5) * wide * 0.5,
        half = 0.09 + r(7) ** 2 * 0.17;
      let last = null;
      for (let s = from; s <= to; s += 0.8) {
        const [x, z, u] = place(s),
          f = (s - from) / (to - from),
          off =
            home +
            drift * f +
            swing * Math.sin((s / beat) * 6.283 + r(8) * 6) +
            0.4 * swing * Math.sin((s / beat) * 2.9 + r(9) * 6);
        const at = (wide / 2) * Math.tanh((off / wide) * 2), // eases towards the edge of the band instead of turning a corner there
          cx = x - u[1] * at,
          cz = z + u[0] * at;
        if (last) {
          const L = Math.hypot(cx - last[0], cz - last[1]) || 1,
            nx = -(cz - last[1]) / L,
            nz = (cx - last[0]) / L,
            v = P.length / 3,
            fade = Math.min(f, 1 - f) < 0.03 ? 0 : 1;
          for (const e of [-1, 1]) {
            const px = cx + nx * half * 1.7 * e,
              pz = cz + nz * half * 1.7 * e;
            P.push(px, ground.height(px, pz) + 0.07, pz);
            Q.push(e, fade, nx, nz);
          }
          if (last[2]) I.push(v - 2, v, v - 1, v - 1, v, v + 1);
          last = [cx, cz, true];
        } else last = [cx, cz, false];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('groove', new THREE.Float32BufferAttribute(Q, 4));
    g.setIndex(I);
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
      q = varying(attribute('groove', 'vec4')),
      u = q.x,
      // a trough with a low soft bank on both sides: only its slope is needed for the light
      tilt = u
        .mul(3)
        .mul(u.mul(u).mul(-5.5).exp())
        .sub(u.mul(2.2).mul(abs(u).sub(0.72).mul(abs(u).sub(0.72)).mul(-26).exp())),
      n3 = normalize(vec3(q.z.mul(tilt).mul(-0.75), 1, q.w.mul(tilt).mul(-0.75))),
      deep = u.mul(u).mul(-5).exp().mul(0.16).oneMinus(); // a trough sees less sky
    m.colorNode = t.shade(vec3(0.86, 0.885, 0.92).mul(deep), n3, positionWorld, vec3(0));
    m.opacityNode = smoothstep(1, 0.72, abs(u))
      .mul(q.y)
      .mul(0.92)
      .mul(varying(smoothstep(420, 160, length(positionWorld.sub(cameraPosition)))))
      // right under the board the snow has its own fine marks
      .mul(varying(smoothstep(3, 9, length(positionWorld.sub(cameraPosition)))));
    m.positionNode = positionGeometry.sub(positionGeometry.sub(cameraPosition).mul(0.02));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.userData.noCast = true;
    o.renderOrder = 1.9;
    this.strips.push(o);
    this.resort.group.add(o);
  }
  /** Nets and slat fences follow the ground from post to post. */
  #strip({ type, pts, rgb = [0.02, 0.32, 0.2], high, posts = 4.2, gap }) {
    const slats = type === 'slats',
      { ground, t } = this,
      parts = [],
      net = [],
      far = [], // metres along
      index = [];
    high ??= slats ? 2.9 : 1.8;
    gap ??= slats ? 3 : posts ? 12 : 6;
    const at = [];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) at.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    let since = 1e9;
    at.forEach(([x, z], i) => {
      const y = ground.height(x, z),
        [ax, az] = at[Math.max(i - 1, 0)],
        [bx, bz] = at[Math.min(i + 1, at.length - 1)],
        turn = Math.atan2(-(bz - az), bx - ax);
      since += Math.hypot(x - ax, z - az);
      const post = since >= gap || i === at.length - 1;
      if (post) since = 0;
      const lean = posts ? 0 : (dice(x * 3.7 + z) - 0.5) * 0.34; // thin rods pushed in by hand never stand straight
      const add = (w, h, d, up, c) =>
        parts.push(paint(new THREE.BoxGeometry(w, h, d).translate(0, up, 0).rotateZ(lean).rotateY(turn).translate(x, y, z), c));
      if (post)
        slats
          ? add(0.14, high + 0.9, 0.14, high / 2 - 0.25, [0.1, 0.07, 0.045])
          : add(posts ? 0.13 : 0.028, (posts || high) + 0.6, posts ? 0.13 : 0.028, (posts || high) / 2 - 0.3, posts ? [0.05, 0.042, 0.04] : [0.3, 0.05, 0.045]); // thin rods of a low net are red
      const v = net.length / 3,
        run = i ? far.at(-2) + Math.hypot(x - ax, z - az) : 0;
      // between thin rods the net hangs through
      const top = high - (posts || slats || post || !i ? 0 : 0.16 + 0.1 * dice(x + z));
      net.push(x, y + (slats ? 0.12 : 0.04), z, x, y + top, z);
      far.push(run, 0, run, high);
      if (i) index.push(v - 2, v, v - 1, v - 1, v, v + 1);
    });
    const add = (geo, m, cast) => {
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      o.userData.noCast = !cast;
      if (!cast) o.renderOrder = 2;
      this.strips.push(o);
      this.resort.group.add(o);
      return o;
    };
    this.solid ??= this.basic(
      t,
      t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0)),
    );
    if (parts.length) add(join(parts), this.solid, true);
    if (net.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(net, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(far, 2));
      g.setIndex(index);
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
        q = uv(),
        wide = q.fwidth();
      // How much of a pixel the slats or threads cover, exactly, whatever the distance. Drawn as separate boards they shimmer in every turn.
      const cover = (x, w, part) => {
        const s = max(w, 0.02),
          sum = v =>
            floor(v)
              .mul(part)
              .add(min(fract(v), part));
        return sum(x.add(s.mul(0.5)))
          .sub(sum(x.sub(s.mul(0.5))))
          .div(s)
          .clamp(0, 1);
      };
      if (slats) {
        const n = q.x.div(0.24),
          tone = fract(floor(n).mul(0.754877))
            .sub(0.5)
            .mul(smoothstep(0.7, 0.25, wide.x.div(0.24)));
        m.colorNode = t.shade(vec3(0.225, 0.13, 0.058).mul(tone.mul(0.5).add(1)), vec3(0, 0.75, 0.66), positionWorld, vec3(0));
        m.opacityNode = cover(n, wide.x.div(0.24), 0.56);
      } else {
        m.colorNode = t.shade(vec3(...rgb), vec3(0, 0.8, 0.6), positionWorld, vec3(0));
        const open = posts ? 1 : 0.75, // a low net has thinner threads and wider holes
          a = cover(q.x.mul(10 * open), wide.x.mul(10 * open), posts ? 0.14 : 0.06),
          b = cover(q.y.mul(14 * open), wide.y.mul(14 * open), posts ? 0.14 : 0.06);
        // seen at a slant the threads close up
        m.opacityNode = a
          .add(b)
          .sub(a.mul(b))
          .mul(mix(float(1), float(1.75), smoothstep(8, 40, length(positionWorld.sub(cameraPosition)))));
      }
      m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
      thin(add(g, m, false), t, 0.25);
    }
  }
  at(time) {
    // people who were only there for a while
    for (const e of this.edges ?? []) if (e > Math.min(this.time, time) && e <= Math.max(this.time, time)) this.dirty = true;
    this.time = time;
  }
  /** Once per simulated step: who is near, and where everybody is now. */
  update(cam) {
    if (this.dirty || Math.hypot(cam.x - this.last.x, cam.z - this.last.y) > 40) {
      this.last.set(cam.x, cam.z);
      for (const c of Object.values(this.crowds)) c.pick(cam);
      if (this.dirty) this.resort.sat = this.resort.sat0 = this.resort.sat2 = null; // the shadow pictures were drawn before these things stood here
      this.dirty = false;
      this.#shadows(true);
    }
  }
  /** The poles that lean right now, where they are and where the last picture had them. */
  #lean() {
    const { live } = this.bending,
      A = this.lean.array;
    if (!live.size && !this.leaning.size) return;
    for (const n of live.keys()) this.leaning.add(n);
    for (const n of this.leaning) {
      const o = n * 4,
        b = live.get(n);
      A[o + 2] = A[o];
      A[o + 3] = A[o + 1];
      A[o] = b?.x ?? 0;
      A[o + 1] = b?.z ?? 0;
      const own = this.stuck?.get(n); // its shadow leans with it
      if (own !== undefined) {
        this.bent.setXY(own, (A[o] * 0.8) / TALL, (A[o + 1] * 0.8) / TALL);
        this.lie.setW(own, A[o] || A[o + 1] || A[o + 2] || A[o + 3] ? 1 : 2);
        for (const a of [this.bent, this.lie]) {
          a.clearUpdateRanges(); // all of it: a few poles bend now and then
          a.needsUpdate = true;
        }
      }
      if (!b && !A[o + 2] && !A[o + 3]) this.leaning.delete(n);
    }
    this.lean.needsUpdate = true;
  }
  /** Once per picture, right before it is drawn. */
  frame() {
    this.#lean();
    const moved = this.time !== this.drawn;
    if (!moved && this.still) return;
    for (const c of Object.values(this.crowds)) {
      if (!c.live || !c.shown?.length) continue;
      c.rest(); // where the last picture had them
      if (!moved) continue;
      c.shown.forEach((it, i) => {
        along(it.way, this.time, it);
        this.#ground(it);
        // a rider swings from edge to edge
        it.tip = Math.min(it.going / 9, 0.3) * Math.sin(this.time * 1.9 + it.phase);
        c.set(i, it);
      });
      c.mesh.instanceMatrix.needsUpdate = true;
    }
    if (moved) this.#shadows(false);
    this.still = !moved;
    // a jump in time is a cut, not a very fast walk
    if (Math.abs(this.time - this.drawn) > 0.5)
      for (const c of Object.values(this.crowds)) if (c.live && c.shown?.length) c.rest();
    this.drawn = this.time;
  }
  /** The list of all sticks near enough to be seen. `all`: he has come to another place; else only what moves is written again. */
  #shadows(all) {
    let n = 0;
    const { foot, lie, form, bent, streakRoom: room } = this,
      // when: 1 it moves, 2 always, -1 beyond the finest of the sun's pictures, 0 beyond the middle one
      put = (x, y, z, top, gx, gz, wide, when, low = -0.1, c = 1, s = 0, thick = 0, lx = 0, lz = 0) => {
        if (n >= room) return;
        foot.setXYZW(n, x, y, z, top);
        lie.setXYZW(n, gx, gz, wide, when);
        form.setXYZW(n, low, c, s, thick);
        bent.setXYZW(n++, lx, lz, 0, 0);
      },
      thing = (it, live) => {
        if (!it.parts) return it.high && put(it.x, it.y, it.z, it.high * it.k, it.gx, it.gz, it.wide * 0.65 * (it.w ?? 1), live ? 1 : 0);
        const { k, c, s } = it;
        for (const [w, d, y0, y1, x0 = 0, z0 = 0, x1 = x0, z1 = z0] of it.parts) {
          const ux = (x1 - x0) / (y1 - y0), uz = (z1 - z0) / (y1 - y0), ox = (x0 - ux * y0) * k, oz = (z0 - uz * y0) * k;
          put(it.x + ox * c + oz * s, it.y, it.z - ox * s + oz * c, y1 * k, it.gx, it.gz, w * k, live ? 1 : -1, y0 * k, c, -s, d * k, ux * c + uz * s, uz * c - ux * s);
        }
      };
    for (const c of Object.values(this.crowds)) if (c.live) for (const it of c.shown ?? []) thing(it, true);
    const living = n;
    if (all) {
      // What stands still, the nearest first; far away a thin thing's shadow is fainter than anybody sees.
      const { x: cx, y: cz } = this.last, near = [], P = this.spot.array, far = o => (o.x - cx) ** 2 + (o.z - cz) ** 2;
      for (const c of Object.values(this.crowds)) if (!c.live) for (const it of c.shown ?? []) if (it.high || it.parts) near.push([far(it), it]);
      for (let i = 0; i < this.poles.count; i++) {
        const e = (P[i * 4] - cx) ** 2 + (P[i * 4 + 2] - cz) ** 2;
        if (e < 320 ** 2) near.push([e, i]);
      }
      near.sort((a, b) => a[0] - b[0]);
      this.stuck = new Map(); // pole -> its stick
      for (const [, o] of near) {
        if (typeof o !== 'number') thing(o, false);
        else if (n < room) {
          const [x, y, z] = [0, 1, 2].map(k => P[o * 4 + k]), g = this.ground.sample(x, z);
          this.stuck.set(o, n);
          put(x, y, z, 1.9, g.gx, g.gz, 0.056, 2);
        }
      }
      this.streak.count = n;
      this.living = living;
      this.fresh = 2; // sent whole
    } else if (living !== this.living) return this.#shadows(true);
    else if (!living) return;
    const whole = all || this.fresh-- > 0;
    for (const a of [foot, lie, form, bent]) {
      a.clearUpdateRanges();
      if (!whole) a.addUpdateRange(0, living * 4);
      a.needsUpdate = true;
    }
  }
}
