// Top of the Crêtes chairlift, 2400 m. Built by hand from a helmet film
// and placed on the IGN aerial photo. The surveyed shells here are removed by tools/finish.py.
import * as THREE from 'three/webgpu';
import { canopy } from './terminal.js';
import { above0 } from '../looks.js';
import { plaza } from './plaza.js';
import { lettering } from './lettering.js';
import {
  Fn,
  cameraPosition,
  attribute,
  positionWorld,
  normalWorldGeometry,
  normalize,
  varying,
  vec2,
  vec3,
  float,
  sin,
  exp,
  smoothstep,
  mix,
  step,
  fract,
  floor,
  abs,
  max,
  texture,
  uv,
  wgslFn,
  mx_noise_float,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const INNER = 3.9; // metres, see the Crêtes station
const PLAIN = 0,
  UPRIGHT = 1,
  LEVEL = 2,
  CONCRETE = 3,
  SNOW = 4,
  RIBS = 5,
  GLASS = 6,
  STONE = 7,
  GRAVEL = 9,
  SLABS = 10, // thin flat stones, as on the porch column
  LOGS = 11, // rounded larch boards, silvered by the weather
  PLATE = 12, // chequered steel
  HOOD = 13; // white sheet that the snow below lights up
const red = [0.07, 0.028, 0.019],
  brown = [0.31, 0.145, 0.055],
  cream = [0.63, 0.6, 0.5],
  white = [0.64, 0.62, 0.55],
  grey = [0.3, 0.31, 0.31],
  steel = [0.16, 0.17, 0.18],
  black = [0.025, 0.028, 0.032],
  snow = [0.86, 0.88, 0.91],
  larch = [0.4, 0.275, 0.165],
  concrete = [0.3, 0.3, 0.28],
  pad = [0.33, 0.012, 0.016],
  orange = [0.86, 0.1, 0.045],
  blue = [0.02, 0.13, 0.36];

const dress = (geo, rgb, style = PLAIN) => {
  // flat shaded, with metres along and up each face for the material
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position,
    n = g.attributes.normal,
    k = p.count,
    f = new Float32Array(k * 4),
    m = new Float32Array(k * 2);
  for (let i = 0; i < k; i++) {
    f.set([...rgb, style], i * 4);
    const nx = n.getX(i),
      ny = n.getY(i),
      nz = n.getZ(i);
    m.set(
      Math.abs(ny) > 0.8 ? [p.getX(i), p.getZ(i)] : Math.abs(nx) > Math.abs(nz) ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)],
      i * 2,
    );
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', p);
  o.setAttribute('normal', n);
  o.setAttribute('look', new THREE.BufferAttribute(f, 4));
  o.setAttribute('face', new THREE.BufferAttribute(m, 2));
  return o;
};
const box = (w, h, d, x, y, z, rgb, style) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), rgb, style);
const bar = (a, b, r, rgb, sides = 7) => {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    d = B.clone().sub(A),
    g = new THREE.CylinderGeometry(r, r, d.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const c = A.add(B).multiplyScalar(0.5);
  return dress(g.translate(c.x, c.y, c.z), rgb);
};
const prism = (pts, depth, z, rgb, style) =>
  dress(
    new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth, bevelEnabled: false }).translate(
      0,
      0,
      z,
    ),
    rgb,
    style,
  );
/** A flat body over a ground plan [[x, z], ...] in map metres, from one altitude to another. */
const slab = (plan, y0, y1, rgb, style) =>
  dress(
    new THREE.ExtrudeGeometry(new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z))), {
      depth: y1 - y0,
      bevelEnabled: false,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, y0, 0),
    rgb,
    style,
  );
const arch = (w, rise, base, thick, n = 14) => {
  const R = ((w * w) / 4 + rise * rise) / (2 * rise),
    a = Math.asin(w / 2 / R),
    top = [],
    low = [];
  for (let i = 0; i <= n; i++) {
    const t = -a + (2 * a * i) / n;
    top.push([Math.sin(t) * (R + thick), base + Math.cos(t) * (R + thick) - (R - rise)]);
    low.push([Math.sin(t) * R, base + Math.cos(t) * R - (R - rise)]);
  }
  return { shell: [...low, ...top.reverse()], fill: low };
};
/** Local axes to the world: z looks along bearing (dx, dz), y is altitude. */
const place = (parts, x, z, dx, dz, y = 0) => {
  const g = mergeGeometries(parts);
  return g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(dx, dz)).setPosition(x, y, z));
};
const windowAt = (w, h, x, y, z, frame, panes = 1, out = 1) => {
  const p = [box(w, h, 0.06, x, y, z, frame), box(w + 0.1, 0.09, 0.16, x, y - h / 2, z + 0.05 * out, frame)];
  const s = (w - 0.1) / panes;
  for (let i = 0; i < panes; i++)
    p.push(box(s - 0.1, h - 0.2, 0.05, x - w / 2 + 0.05 + s * (i + 0.5), y, z + 0.022 * out, black, GLASS));
  return p;
};
const sideways = parts => parts.map(g => g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2))); // built facing +z, turned to face -x

function gableHut({ w, l, base, eave, ridge, over, wall, style, trim, roof = [0.05, 0.05, 0.055], drift = 0.16 }) {
  const s = (ridge - eave) / (w / 2),
    oy = eave - over * s,
    W = w / 2 + over,
    L = l + over * 1.6,
    p = [
      prism(
        [
          [-w / 2, base],
          [w / 2, base],
          [w / 2, eave],
          [0, ridge],
          [-w / 2, eave],
        ],
        l,
        -l / 2,
        wall,
        style,
      ),
    ];
  for (const k of [-1, 1]) {
    const strip = (lo, hi, len, rgb, st, grow = 0) =>
      p.push(
        prism(
          [
            [0, ridge + lo],
            [k * (W + grow), oy + lo - grow * s],
            [k * (W + grow), oy + hi - grow * s],
            [0, ridge + hi],
          ]
            .slice(...(k > 0 ? [0] : [0]))
            .sort(() => 0),
          len,
          -len / 2,
          rgb,
          st,
        ),
      );
    strip(0.02, 0.14, L, roof);
    strip(0.14, 0.14 + drift, L - 0.1, snow, SNOW, -0.04);
    for (const e of [-1, 1])
      p.push(
        prism(
          [
            [0, ridge - 0.2],
            [k * W, oy - 0.2],
            [k * W, oy + 0.1],
            [0, ridge + 0.1],
          ],
          0.07,
          (e * L) / 2 - 0.035,
          trim,
          LEVEL,
        ),
      );
  }
  for (let i = -1; i <= 1; i++) p.push(box(0.16, 0.2, L - 0.2, i * (w / 2 - 0.1), i ? eave - 0.02 : ridge - 0.16, 0, trim));
  return p;
}

/** A station roof of terminal.js in the finishes used here, at the height of its rope. */
const crest = (rope, a, b) => {
  const p = [],
    kind = { hood: HOOD, ribs: RIBS, glass: GLASS, snow: SNOW };
  canopy(
    (geo, rgb, finish) => p.push(dress(geo.translate(0, rope, 0), rgb, kind[finish])),
    a,
    b,
    (from, to) => p.push(bar([from[0], from[1] + rope, from[2]], [to[0], to[1] + rope, to[2]], 0.005, [0.34, 0.34, 0.33], 4)),
  );
  // where the chairs turn: the pale housing of the big wheel under the keel, and an orange warning board
  p.push(
    dress(new THREE.CylinderGeometry(3.2, 3.2, 0.75, 40).translate(0, rope - 1.3, b - 4.6), [0.6, 0.605, 0.595], HOOD),
    box(0.9, 0.8, 0.05, -4.35, rope - 0.45, b + 0.05, orange),
  );
  return p;
};
/** Broad concrete post whose front leans towards the chairs that arrive (-z), a chequer plate on it, over a low plinth. z: its front foot. */
const leaning = (x, z, base, deck, top) =>
  [
    [
      [
        [-1.2, base],
        [1.3, base],
        [1.3, deck + 0.08],
        [-1.2, deck + 0.08],
      ],
      1.9,
      0,
      [0.27, 0.32, 0.33],
    ],
    [
      [
        [1.15, base],
        [4, base],
        [4, top],
        [2.35, top],
      ],
      1.9,
      0,
      [0.2, 0.235, 0.24],
    ],
    [
      [
        [1.05, deck + 0.08],
        [1.13, deck + 0.08],
        [2.33, top],
        [2.25, top],
      ],
      1.94,
      -0.02,
      [0.42, 0.4, 0.36],
      PLATE,
    ],
  ].map(([pts, wide, off, rgb, style]) =>
    prism(
      pts.map(([u, v]) => [u + z, v]),
      wide,
      x + off,
      rgb,
      style,
    ).applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2)),
  );

/** Natural stone: cells of uneven size with straight-ish joints. x: number of the stone 0..1, y: distance to the joint, zw: spare. */
const rubble = wgslFn(`fn rubble(p: vec2<f32>) -> vec4<f32> {
  let w = p + 0.09 * vec2<f32>(sin(p.y * 2.3 + sin(p.x * 1.1)), sin(p.x * 1.9 + 1.7 * sin(p.y * 0.7)));
  let c = floor(w); var a = 9.0; var b = 9.0; var id = vec2<f32>(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = c + vec2<f32>(f32(i), f32(j)); let h = fract(sin(vec2<f32>(dot(q, vec2<f32>(127.1, 311.7)), dot(q, vec2<f32>(269.5, 183.3)))) * 43758.5453);
    let s = 0.75 + 0.5 * fract(h.x * 17.0); let d = abs(w - q - 0.18 - 0.64 * h); let m = (max(d.x * 0.8, d.y) * 0.93 + 0.07 * (d.x + d.y)) * s;
    if (m < a) { b = a; a = m; id = q; } else if (m < b) { b = m; }
  } }
  return vec4<f32>(fract(sin(dot(id, vec2<f32>(12.9898, 78.233))) * 43758.5453), b - a, 0.0, 0.0);
}`);
export function summit(resort, basic) {
  const t = resort.t,
    ground = resort.ground,
    H = (x, z) => ground.height(x, z),
    discs = [], // round signs at the Crêtes station, in its own axes
    all = [];
  let board; // the ramp's red edge: corners, places on it, triangles

  {
    // The low red-brown hut beside the signpost. Its gable and white window face the plaza, two cream doors open on a grating beside the run.
    // The survey's outline is the ROOF, 7.46 m wide. With that as the scale, film r3 (70 to 100 s) and film r9 (418 to 432 s) give the same hut to a few pixels.
    const fl = 2407.4, // doorstep
      foot = 2408.3, // red boards of the gable end here, below them a dark band and white concrete
      hx = 2.81,
      f = 4.2,
      p = gableHut({
        w: hx * 2,
        l: f * 2,
        base: fl - 0.05,
        eave: 2409.99,
        ridge: 2411.06,
        over: 0.92,
        wall: red,
        style: UPRIGHT,
        trim: brown,
      });
    p.push(
      box(hx * 2 - 0.1, 5, f * 2 - 0.1, 0, fl - 2.55, 0, white, CONCRETE),
      box(hx * 2 - 0.5, foot - 0.55 - fl + 1.2, 0.06, 0.3, (foot - 0.55 + fl - 1.2) / 2, f + 0.02, white, CONCRETE),
      box(hx * 2 - 0.5, 0.55, 0.08, 0.3, foot - 0.27, f + 0.02, [0.06, 0.065, 0.07]),
      ...windowAt(1.52, 1.16, 0.72, 2408.89, f + 0.03, cream, 3),
    );
    const vent = [-0.95, f + 0.36];
    p.push(
      bar([vent[0], 2410.34, f - 0.05], [vent[0], 2410.34, vent[1] + 0.55], 0.085, white, 12),
      bar([vent[0], 2410.3, vent[1] + 0.55], [vent[0], 2411.4, vent[1] + 0.55], 0.085, white, 12),
      bar([vent[0], 2411.36, vent[1] + 0.55], [vent[0] - 0.3, 2411.52, vent[1] + 0.55], 0.1, [0.2, 0.17, 0.13], 12),
    );
    // built facing +z, turned to face the run: x counts along the wall towards the plaza
    const y = fl - 0.02,
      wall = hx + 0.02,
      out = wall + 1.25,
      grate = [0.1, 0.11, 0.115],
      rails = [];
    for (const x of [-1.9, -0.75, 0.6]) rails.push(bar([x, y - 0.6, out], [x, y + 0.98, out], 0.026, grey));
    for (const h of [0.3, 0.7, 0.98])
      rails.push(
        bar([-1.9, y + h, out], [0.75, y + h, out], 0.022, grey),
        bar([-1.9, y + h, wall], [-1.9, y + h, out], 0.022, grey),
      );
    p.push(
      ...sideways([
        box(1.2, 2.07, 0.07, 1.35, fl + 1.03, wall, cream),
        box(1.1, 2.07, 0.07, 3.05, fl + 1.03, wall, cream),
        box(0.5, 0.75, 0.03, 1.45, fl + 1.5, wall + 0.05, black, GLASS),
        ...windowAt(1.3, 1.15, -1.85, 2408.88, wall - 0.01, cream, 2),
        box(6, 0.07, 1.25, 1.1, y, wall + 0.62, grate, LEVEL),
        ...[0, 1].map(i => box(0.42, 0.06, 1.2, 4.3 + i * 0.42, y - 0.18 - i * 0.18, wall + 0.62, grate, LEVEL)),
        ...rails,
        ...[-1.6, 0.4, 2.6].map(x => bar([x, y - 0.05, out - 0.1], [x, y - 1.4, wall], 0.045, steel)),
        bar([-4.15, 2409.6, wall + 0.75], [-4.15, fl - 1.4, wall + 0.05], 0.045, grey),
      ]),
    );
    // Before the gable: a heap under a red sheet, and old concrete blocks (r3, 85 and 90 s). How much of them shows depends on the snow.
    const tarp = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1.25, 0.75, 0.5)
      .translate(-0.45, fl + 0.25, f + 0.75);
    p.push(dress(tarp, [0.33, 0.012, 0.03]));
    for (const [x, z, w, turn, top] of [
      [-2.4, f + 0.6, 1.7, 0.05, 0.6],
      [-2.9, f + 1.7, 1.3, -0.25, 0.15],
      [-1.5, f + 1.8, 1.3, 0.12, 0.2],
      [-0.1, f + 1.7, 1.5, 0.04, 0.25],
      [1.2, f + 1.5, 1.9, 0.1, 0.02],
    ])
      p.push(
        dress(new THREE.BoxGeometry(w, 0.55, 0.6).rotateY(turn).translate(x, fl + top - 0.27, z), [0.3, 0.29, 0.26], CONCRETE),
      );
    all.push(place(p, -3972.75, 815.45, 0.3986, 0.9171));
  }
  {
    // White control hut of the Diable gondola: barrel roof, raised floor, balcony round the front and the plaza side.
    const g = H(-3985, 840),
      fl = 2410.25,
      eave = 2412.55,
      a = arch(8.4, 1.25, eave - 0.1, 0.16),
      s = arch(8.5, 1.27, eave + 0.05, 0.2),
      wall = arch(6.6, 0.85, eave, 0.01),
      p = [];
    p.push(
      prism(
        [
          [-3.3, fl],
          [3.3, fl],
          ...wall.fill
            .slice()
            .reverse()
            .map(([x, y]) => [x, y]),
        ],
        12.6,
        -6.3,
        white,
        UPRIGHT,
      ),
      prism(a.shell, 14.6, -7.1, brown, LEVEL),
      prism(s.shell, 14.4, -7, snow, SNOW),
    );
    p.push(
      box(5.6, 5, 9.5, 0.4, fl - 2.5, -1.2, [0.42, 0.41, 0.38], CONCRETE),
      box(0.1, 1.5, 4.2, -2.44, g + 0.8, 0.8, brown, LEVEL),
      box(1.1, 1.3, 0.08, -0.5, g + 1, 3.58, white),
    );
    p.push(box(9.2, 0.14, 1.5, 0, fl - 0.02, 7.0, grey), box(1.4, 0.14, 12, -3.95, fl - 0.02, 0.4, grey));
    const post = (x, z) => p.push(bar([x, fl, z], [x, fl + 1.08, z], 0.03, steel));
    for (let i = 0; i <= 5; i++) post(-4.6 + i * 1.84, 7.7);
    for (let i = 0; i < 7; i++) post(-4.6, 5.9 - i * 1.8);
    for (const y of [0.4, 0.75, 1.08])
      p.push(
        bar([-4.6, fl + y, 7.7], [4.6, fl + y, 7.7], 0.024, steel),
        bar([-4.6, fl + y, 7.7], [-4.6, fl + y, -4.9], 0.024, steel),
      );
    p.push(box(9.2, 0.1, 0.16, 0, fl + 1.16, 7.7, snow, SNOW));
    for (const x of [-3.6, 0, 3.6]) p.push(bar([x * 0.75, fl - 1.5, 4], [x, fl - 0.1, 7.4], 0.06, steel));
    p.push(...windowAt(1.75, 1.15, 0.4, fl + 1.35, 6.32, brown, 1));
    p.push(
      ...sideways([
        box(1, 2.1, 0.06, 2.6, fl + 1.1, 3.33, brown, UPRIGHT),
        box(1, 2.1, 0.06, -1.2, fl + 1.1, 3.33, [0.2, 0.02, 0.02]),
        ...windowAt(1.2, 1.1, 0.8, fl + 1.4, 3.33, brown, 1),
        ...windowAt(1.2, 1.1, -3.4, fl + 1.4, 3.33, brown, 1),
      ]),
    );
    for (let i = 0; i < 9; i++) p.push(box(1.3, 0.06, 0.3, -4.0, fl - 0.12 - i * 0.22, -5.8 - i * 0.3, grey));
    p.push(
      box(0.05, 0.75, 1.5, -4.66, fl + 0.55, -3.9, [0.62, 0.36, 0.02]),
      bar([-4.65, fl + 1.08, -5.6], [-4.65, fl - 0.9, -8.4], 0.025, steel),
    );
    all.push(place(p, -3989.9, 841.6, 5.8, -13.6));
  }
  {
    // Diable gondola station: a long vault of dark panels over an open hall.
    const g = H(-3988, 856),
      eave = g + 4.3,
      p = [
        prism(arch(9.4, 2.5, eave, 0.22, 20).shell, 31, -15.5, [0.045, 0.05, 0.058], RIBS),
        prism(
          arch(9.6, 2.55, eave + 0.24, 0.12, 20).shell.filter((_, i, l) => i > 5 && i < l.length - 6),
          30.8,
          -15.4,
          snow,
          SNOW,
        ),
      ];
    for (const k of [-1, 1]) {
      p.push(
        box(0.5, 1.15, 31, k * 4.6, eave - 0.5, 0, white, RIBS),
        box(0.25, 2.4, 13, k * 4.5, eave - 2.1, -7, [0.05, 0.06, 0.07], GLASS),
      );
      for (let i = 0; i < 5; i++) p.push(box(0.42, 9, 0.42, k * 4.3, eave - 5, -14 + i * 7, steel));
    }
    p.push(box(8.8, 6, 17, 0, g - 3.1, -7, concrete, CONCRETE), box(5.4, 0.9, 26, 0, eave - 0.6, -1, grey));
    all.push(place(p, -3998.4, 852.3, 30, 10.6));
  }
  {
    // Top station of the Crêtes chairlift, open all round, chairs passing on both sides. Its cross-section: terminal.js. Posts and ramp from the film
    // (330 to 349 s), rope height and length from the laser.
    const g = H(-3969.6, 795.7),
      rope = 2414.09,
      deck = 2410.1,
      p = [...crest(rope, -11.7, 12.5)];
    // The post at the drop: a steel tube with a ribbed foot on a concrete block, from three frames (336, 337, 338 s) to about 0.1 m.
    const [px, pz] = [-0.63, -6.54],
      foot = 2407.95,
      tube = [0.075, 0.082, 0.088],
      round = (r, y0, y1, rgb, n = 20) =>
        p.push(dress(new THREE.CylinderGeometry(r, r, y1 - y0, n).translate(px, (y0 + y1) / 2, pz), rgb));
    round(0.43, foot, rope - 1.05, tube);
    round(0.62, foot, foot + 0.07, tube);
    round(0.58, foot + 0.8, foot + 0.88, tube);
    for (let i = 0; i < 10; i++)
      p.push(
        dress(
          new THREE.BoxGeometry(0.2, 0.82, 0.035)
            .translate(0.51, foot + 0.42, 0)
            .rotateY((i / 10) * Math.PI * 2)
            .translate(px, 0, pz),
          tube,
        ),
      );
    p.push(
      box(1.85, 4, 1.95, -0.5, foot - 2, -6.7, concrete, CONCRETE),
      box(1.88, 0.03, 1.98, -0.5, foot - 0.85, -6.7, [0.16, 0.16, 0.15]),
      box(7.4, 0.06, 0.8, px, rope - 1.12, pz, [0.02, 0.022, 0.024]),
    );
    // its ladder, a little aslant
    const rung = (k, side) => [0.32 - 0.3 * k + side * 0.13, foot + 0.1 + k * 4.8, -5.55 - 0.45 * k + side * 0.36];
    for (const side of [0, 1]) p.push(bar(rung(0, side), rung(1, side), 0.03, grey));
    for (let i = 1; i < 15; i++) p.push(bar(rung(i / 15, 0), rung(i / 15, 1), 0.018, grey, 4));
    // Film r9 ran 4 m behind along the rope here (found on the surveyed hut): what was read from it stands that much further in.
    // the broad post beside the ramp: grey steel, its front a slanting chequer plate over a low plinth
    p.push(...leaning(-0.15, INNER, g - 1, deck, rope - 0.9));
    for (const [x, y, z, tilt, r] of [
      [-0.36, deck + 2.1, 1.74 + INNER, 0.42, 0.39],
      [0.24, 2410.85, -5.95, 0, 0.29],
      [0.42, 2412.6, -6.15, 0, 0.29],
    ]) {
      // faces the chairs that arrive (-z)
      const face = (geo, rgb, off) =>
        p.push(dress(geo.translate(0, 0, off).rotateY(Math.PI).rotateX(tilt).translate(x, y, z), rgb));
      face(new THREE.CylinderGeometry(r, r, 0.03, 32).rotateX(1.571), [0.5, 0.52, 0.52], 0.02);
      discs.push({ x, y, z, tilt, r, kind: tilt ? 0 : 1 });
    }
    all.push(place(p, -3969.95, 795.92, 51, 106));
    // The unloading ramp is snow (tools/finish.py heaps it up) behind a red wooden edge.
    const at = (x, z) => [-3969.5 + x * 0.9011 + (z + INNER) * 0.4336, 795.7 - x * 0.4336 + (z + INNER) * 0.9011],
      edge = [];
    const sheet = (nu, nv, f, rgb, style) => {
      const q = new THREE.PlaneGeometry(1, 1, nu, nv),
        v = q.attributes.position;
      for (let i = 0; i < v.count; i++) v.setXYZ(i, ...f(v.getX(i) + 0.5, 0.5 - v.getY(i)));
      edge.push(dress(q, rgb, style));
    };
    // One curved red board along the front, leaning outwards; at its far end it dives into the snow. Drawn further down, see "worn band".
    const plane = new THREE.PlaneGeometry(1, 1, 40, 6),
      corners = plane.attributes.position;
    for (let i = 0; i < corners.count; i++) {
      const [u, v] = [corners.getX(i) + 0.5, 0.5 - corners.getY(i)],
        under = THREE.MathUtils.smoothstep(u, 0.6, 0.86),
        [x, z] = at(0.25 + u * 5.2, -0.35 * Math.sin(u * Math.PI) - v * 0.55 + under * 0.45);
      corners.setXYZ(i, x, deck + 0.02 - v * 0.6 - under * 0.35, z);
    }
    board = [[...corners.array], [...plane.attributes.uv.array], [...plane.index.array]];
    // Bare ground beside the ramp: a sheet that dives under the snow at its ragged rim.
    sheet(
      34,
      34,
      (u, v) => {
        const x = -0.9 + (u - 0.5) * 5.4,
          z = -3.6 + (v - 0.5) * 5,
          a = Math.atan2(z + 3.6, x + 0.9),
          r =
            Math.hypot((x + 0.9) / 2.2, (z + 3.6) / 1.9) *
            (1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 7) + 0.07 * Math.sin(a * 13 + 2)),
          lump = 0.02 * Math.sin(x * 9.1 + z * 4.3) + 0.02 * Math.sin(z * 11.7 - x * 3.1);
        return [x, H(...at(x, z)) + 0.05 - 0.13 * Math.max(r - 0.55, 0) ** 1.5 * 3 + lump * Math.max(1 - r, 0), z];
      },
      [0.1, 0.088, 0.074],
      GRAVEL,
    );
    edge.push(
      box(0.16, 0.2, 9.5, 0.2, deck - 0.12, 4.7, larch, LEVEL),
      box(2.6, 0.07, 3.4, 6, deck - 0.05, 1.7, [0.07, 0.065, 0.06], LEVEL),
    );
    all.push(place(edge, ...at(0, 0), 51, 106));
  }
  {
    // Bottom station of the same lift: same make, 34.7 m long. Middle, direction, length and heights from the laser, its two posts from film r9 (1030 to 1040 s).
    const { x, z, rope } = BOTTOM,
      p = [
        ...crest(rope, -17.35, 17.35),
        dress(new THREE.CylinderGeometry(0.45, 0.45, 8, 20).translate(0, rope - 5.4, -12.7), [0.075, 0.082, 0.088]),
        ...leaning(-0.95, -1.4, 2145, 2148.5, rope - 1.4),
        // planks for the people who get on
        box(6, 0.14, 2.6, -1.5, 2148.75, 1.2, [0.42, 0.3, 0.13], LEVEL),
      ];
    for (const k of [0, 0.42]) p.push(bar([1.1, 2146.4, -12.3 + k], [0.55, rope - 1.5, -12.6 + k], 0.03, grey));
    for (let i = 0; i < 14; i++) p.push(box(0.03, 0.03, 0.42, 1.06 - i * 0.038, 2146.8 + i * 0.31, -12.11 - i * 0.02, grey));
    all.push(place(p, x, z, ...BOTTOM.to));
  }
  {
    // The operators' hut beside it: corners of the roof from the laser, walls from the film at 1040 and 1042 s. The ridge runs across the lift; two windows look
    // up the line, two dark doors with stone between them towards the run.
    const eave = 2150.1,
      sill = 2148.75,
      stone = [0.2, 0.2, 0.19],
      door = [0.05, 0.033, 0.022],
      wood = [0.17, 0.115, 0.07],
      p = gableHut({
        w: 6.9,
        l: 7.7,
        base: eave - 0.06,
        eave,
        ridge: 2151.42,
        over: 0.6,
        wall: wood,
        style: LEVEL,
        trim: [0.1, 0.065, 0.04],
        drift: 0.36,
      });
    p.push(
      box(6.9, eave - sill, 7.7, 0, (eave + sill) / 2, 0, wood, LEVEL),
      box(7.1, sill - 2145, 7.9, 0, (sill + 2145) / 2, 0, stone, STONE),
      ...sideways([-2.16, 1.39].flatMap(u => windowAt(1.15, 0.95, u, 2149.35, 3.48, door, 1))),
      ...[-1.55, 1.55].map(u => box(1.05, 2.1, 0.08, u, 2148.75, 3.97, door, UPRIGHT)),
      box(1.1, eave - 2145, 0.35, 0, (eave + 2145) / 2, 3.95, stone, STONE),
    );
    all.push(place(p, -4606.4, -494.4, 0.8863, -0.4627));
  }
  {
    // Lift operators' cabin beside the ramp, from the film at 339 to 343 s: silvered larch over natural stone, and at the corner towards the chairs that arrive
    // a porch: the walls step back under the roof, which rests on a post on a column of thin slabs.
    const g = H(-3956.4, 794),
      eave = g + 2.75,
      ridge = g + 4.1,
      sill = g + 1.12, // the stone ends here
      [bx, bz] = [2.05, -4.35], // inner corner of the porch
      hut = gableHut({
        w: 8.4,
        l: 13.4,
        base: eave - 0.06,
        eave,
        ridge,
        over: 0.95,
        wall: larch,
        style: LOGS,
        trim: [0.13, 0.085, 0.05],
        drift: 0.34,
      }),
      p = [...hut];
    const walls = (x0, x1, z0, z1) =>
      p.push(
        box(x1 - x0, eave - sill, z1 - z0, (x0 + x1) / 2, (eave + sill) / 2, (z0 + z1) / 2, larch, LOGS),
        box(
          x1 - x0 + 0.24,
          sill - g + 3,
          z1 - z0 + 0.24,
          (x0 + x1) / 2,
          (sill + g - 3) / 2,
          (z0 + z1) / 2,
          [0.2, 0.2, 0.19],
          STONE,
        ),
      );
    walls(-4.2, 4.2, bz, 6.7);
    walls(-4.2, bx, -6.7, bz + 0.01);
    const board = [0.2, 0.155, 0.105],
      doorWood = [0.085, 0.052, 0.03];
    p.push(
      // corner boards
      ...[
        [-4.2, -6.7],
        [bx, -6.7],
        [4.2, bz],
        [4.2, 6.7],
      ].map(([x, z]) => box(0.24, eave - sill, 0.24, x, (eave + sill) / 2, z, board, UPRIGHT)),
      // ramp side: a wide window and a narrow door at the far end
      ...windowAt(2.2, 1.15, -0.2, g + 1.95, -6.72, doorWood, 2, -1),
      box(0.95, 2.15, 0.1, -3.2, g + 1.1, -6.78, doorWood, UPRIGHT),
      // porch: door in the back, a window beside the corner, the floor, the column and its post, a beam under the eave
      box(0.95, 2.15, 0.1, 3.3, g + 1.1, bz - 0.06, doorWood, UPRIGHT),
      ...windowAt(0.75, 1.05, 2.45, g + 1.95, bz - 0.04, doorWood, 1, -1),
      box(3.3, 0.16, 3.2, 3.6, g + 0.02, -5.7, [0.24, 0.215, 0.185], LEVEL),
      box(3.6, 0.14, 1.1, 2.6, g - 0.02, -7.5, [0.24, 0.215, 0.185], LEVEL),
      box(0.72, sill - g + 1.1, 0.72, 4.05, (sill + g - 0.9) / 2, -6.5, [0.2, 0.2, 0.19], SLABS),
      box(0.36, eave - sill, 0.36, 4.05, (eave + sill) / 2, -6.5, [0.34, 0.28, 0.205], UPRIGHT),
      box(0.24, 0.3, 13.6, 4.2, eave - 0.12, 0, board, UPRIGHT),
      box(8.6, 0.3, 0.24, 0, eave - 0.12, -6.7, board, LEVEL),
    );
    // rafters, dark gutter with its brackets, a red hose hung over the end
    for (let i = 0; i < 15; i++) p.push(box(1.1, 0.13, 0.1, 4.75, eave - 0.2, -6.6 + i * 0.94, board));
    p.push(bar([5.25, eave - 0.32, -7.6], [5.25, eave - 0.32, 7.6], 0.085, [0.05, 0.056, 0.062], 8));
    for (let i = 0; i < 12; i++) p.push(box(0.2, 0.2, 0.025, 5.25, eave - 0.3, -7 + i * 1.27, [0.09, 0.096, 0.1]));
    p.push(
      ...sideways([
        ...windowAt(1.6, 1.1, 0.4, g + 1.95, 4.24, doorWood, 2),
        ...windowAt(1.6, 1.1, 4.2, g + 1.95, 4.24, doorWood, 2),
      ]).map(q => q.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI))),
    );
    all.push(place(p, -3956.4, 792.6, 63, -35));
  }
  {
    // Small hut by the picnic tables. On the aerial photo, absent from the survey.
    const g = H(-3956.3, 853.4),
      p = gableHut({
        w: 4.6,
        l: 6.6,
        base: g - 1.5,
        eave: g + 2.3,
        ridge: g + 3.35,
        over: 0.55,
        wall: red,
        style: UPRIGHT,
        trim: brown,
      });
    p.push(...windowAt(1.2, 0.95, 0, g + 1.4, 3.33, cream, 2));
    all.push(place(p, -3956.3, 853.4, -38, -8));
  }

  // Signposts in thick red pads, chevron barrier, blue net, poles left standing in the snow.
  const post = (x, z, tall, foot = H(x, z) - 0.25, capped = true) => {
    const g = foot,
      p = [
        bar([0, g, 0], [0, g + tall, 0], 0.075, [0.42, 0.21, 0.07], 12),
        dress(new THREE.CylinderGeometry(0.27, 0.29, 2.05, 24).translate(0, g + 1.05, 0), pad),
      ];
    if (capped)
      p.push(
        dress(new THREE.SphereGeometry(0.31, 16, 9, 0, 6.2832, 0, 1.6).scale(1, 0.85, 1).translate(0, g + 2.03, 0), snow, SNOW),
      );
    all.push(place(p, x, z, 0, 1));
    return g;
  };
  // By the red hut: 3.95 m tall, as solved from r3 and r9.
  const sign = [-3971.75, 824.1],
    signY = post(...sign, 3.95, H(...sign) - 0.05, false); // bare in film r3; film r9 brings its own cap of snow
  // above the first slope, 4.8 m over the snow: seen from three places in r9 (421, 431, 440 s)
  post(-4005.3, 822.9, 5.05);
  post(-4260, 181, 3.2);
  const run = (pts, gap) => {
    const o = [];
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    return o;
  };
  const bp = [],
    bv = [],
    bi = [];
  let s = 0; // by the red hut, and on the outside of the hairpin
  for (const barrier of [
    run(
      [
        // six stakes; film r9 (418, 425, 432 s) and film r3 (100 s) put each on the same spot within 0.3 m
        [-3975.1, 825.1],
        [-3976.8, 824.1],
        [-3978.1, 822.7],
        [-3979.4, 821.3],
        [-3980.5, 819.5],
        [-3981.7, 818],
      ],
      9,
    ),
    run(
      [
        [-4263.5, 188],
        [-4266.8, 195],
        [-4268.2, 201.6],
      ],
      2.2,
    ),
  ])
    barrier.forEach(([x, z], i) => {
      const y = H(x, z);
      all.push(
        place(
          [
            bar([0, y - 0.3, 0], [0, y + 1, 0], 0.014, [0.33, 0.012, 0.03]),
            bar([0, y + 0.96, 0], [0, y + 1.04, 0], 0.024, black),
          ],
          x,
          z,
          0,
          1,
        ),
      );
      if (i) s += Math.hypot(x - barrier[i - 1][0], z - barrier[i - 1][1]);
      bp.push(x, y + 0.4, z, x, y + 0.76, z);
      bv.push(s, 0, s, 1);
      if (i) {
        const v = bp.length / 3 - 2;
        bi.push(v - 2, v, v - 1, v - 1, v, v + 1);
      }
    });
  const net = run(
      [
        [-3971.9, 823.4],
        [-3969.06, 822.66],
        [-3967.7, 817.9],
        [-3966.6, 811],
      ],
      2.6,
    ),
    np = [],
    nv = [],
    ni = [];
  s = 0;
  net.forEach(([x, z], i) => {
    const y = H(x, z);
    all.push(place([bar([0, y - 0.3, 0], [0, y + 1.42, 0], 0.02, blue)], x, z, 0, 1));
    if (i) s += Math.hypot(x - net[i - 1][0], z - net[i - 1][1]);
    np.push(x, y - 0.05, z, x, y + 1.12, z);
    nv.push(s, 0, s, 1.17);
    if (i) {
      const v = i * 2;
      ni.push(v - 2, v, v - 1, v - 1, v, v + 1);
    }
  });
  {
    const [x, z] = [-3971.95, 823.45],
      y = H(x, z);
    all.push(place([box(0.09, 1.7, 0.02, 0, y + 0.7, 0, blue)], x, z, 1, 0.4));
  }

  const places = plaza({ box, bar, dress, prism, slab, place, windowAt, gableHut, CONCRETE, SNOW, UPRIGHT, LEVEL }, H);
  all.push(...places.parts);
  const geo = mergeGeometries(all),
    look = attribute('look', 'vec4'),
    face = attribute('face', 'vec2'),
    n0 = normalize(varying(normalWorldGeometry));
  const color = Fn(() => {
    const st = look.w,
      is = k => step(k - 0.5, st).mul(step(st, k + 0.5)),
      px = max(face.x.fwidth(), face.y.fwidth()),
      near = smoothstep(0.03, 0.006, px),
      wp = positionWorld;
    const along = mix(face.x, face.y, is(LEVEL)),
      across = mix(face.y, face.x, is(LEVEL)),
      wood = is(UPRIGHT).add(is(LEVEL)),
      id = floor(along.div(0.135)),
      at = fract(along.div(0.135));
    const tint = fract(sin(id.mul(91.7)).mul(437.5)),
      grain = mx_noise_float(vec2(along.mul(60), across.mul(2.2).add(id.mul(7)))),
      gap = smoothstep(0.0, 0.07, at)
        .mul(smoothstep(1, 0.93, at))
        .oneMinus()
        .mul(near);
    const board = tint.sub(0.5).mul(0.34).add(1).mul(grain.mul(0.16).mul(near).add(1)).mul(gap.mul(0.62).oneMinus()),
      damp = mx_noise_float(wp.mul(vec3(0.7, 0.35, 0.7)))
        .mul(0.13)
        .add(1);
    const rough = mx_noise_float(wp.mul(5))
        .mul(0.1)
        .add(mx_noise_float(wp.mul(23)).mul(0.08).mul(near))
        .add(1),
      ribs = smoothstep(0.42, 0.5, abs(fract(face.y.div(1.15)).sub(0.5)))
        .mul(0.45)
        .oneMinus();
    const slab = is(SLABS),
      masonry = is(STONE).add(slab),
      wall = rubble({ p: vec2(face.x, face.y).mul(mix(vec2(2.5, 7.2), vec2(2.8, 13), slab)) }).toVar(), // stone's own number, how near its joint is, its lean
      joint = smoothstep(0.01, 0.055, wall.y),
      hue = fract(wall.x.mul(7.31)),
      // slate grey, a few pale ones, now and then a rusty brown
      stone = mix(mix(vec3(0.17, 0.165, 0.15), vec3(0.35, 0.335, 0.295), wall.x), vec3(0.26, 0.215, 0.155), step(0.9, hue)),
      worn = mix(vec3(0.085, 0.08, 0.072), stone.mul(mx_noise_float(wp.mul(9)).mul(0.22).add(1)), joint),
      row = face.y.div(0.165),
      logs = sin(fract(row).mul(3.14159))
        .max(0)
        .pow(0.45)
        .mul(0.75)
        .add(0.3)
        .mul(
          fract(sin(floor(row).mul(12.7)).mul(43.7))
            .mul(0.25)
            .add(0.88),
        )
        .mul(
          mx_noise_float(vec2(face.x.mul(1.6), face.y.mul(38)))
            .mul(0.22)
            .mul(near)
            .add(1),
        ),
      // raised five-bar pattern, 4 cm apart
      lozenge = smoothstep(0.25, 0.75, abs(sin(face.x.add(face.y).mul(78)).mul(sin(face.x.sub(face.y).mul(78))))).mul(
        smoothstep(0.03, 0.012, px),
      );
    const c = look.xyz
      .mul(mix(float(1), board, wood))
      .mul(mix(float(1), damp, step(st, 3.5)))
      .mul(mix(float(1), rough, is(CONCRETE)))
      .mul(mix(float(1), ribs, is(RIBS)))
      .mul(mix(float(1), logs, is(LOGS)))
      .mul(mix(float(1), lozenge.mul(0.55).add(0.82), is(PLATE)));
    // Snow holds on in patches, more of it towards the upper edge; gravel is small stones of many greys with snow between them.
    const patch = mx_noise_float(vec3(wp.x.mul(1.9), wp.y.mul(3.2), wp.z.mul(1.9)))
        .add(mx_noise_float(wp.mul(7)).mul(0.55))
        .add(mx_noise_float(wp.mul(23)).mul(0.3)),
      stuck = smoothstep(0.42, 0.6, patch).mul(is(GRAVEL)),
      stones = mx_noise_float(wp.mul(31))
        .mul(0.55)
        .add(mx_noise_float(wp.mul(11)).mul(0.45))
        .add(1),
      laid = mix(mix(c.mul(mix(float(1), stones, is(GRAVEL))), worn, masonry), vec3(...snow), stuck);
    const eye = normalize(wp.sub(cameraPosition)),
      bump = is(SNOW),
      n = normalize(
        n0.add(
          vec3(mx_noise_float(wp.mul(3.1)), 0, mx_noise_float(wp.mul(3.1).add(40)))
            .mul(0.16)
            .mul(bump),
        ),
      );
    const r = eye.sub(n0.mul(eye.dot(n0).mul(2))),
      shine = t.skyAt(normalize(vec3(r.x, max(r.y, 0.03), r.z))).mul(
        is(GLASS)
          .mul(
            float(1)
              .sub(abs(eye.dot(n0)))
              .pow(3)
              .mul(0.4)
              .add(0.035),
          )
          .add(is(RIBS).mul(0.03)),
      );
    // The snow under a white hood throws its light back up. Nothing in the general light knows that.
    const glow = laid.mul(t.sunColor.mul(0.09).add(t.ambient.mul(0.45))).mul(
      n0.y
        .negate()
        .max(0)
        .mul(is(HOOD))
        // panels that lean towards the sunlit side get more of it
        .mul(n0.xz.dot(t.sunDir.xz).mul(2.6).add(0.95).clamp(0.45, 1.4))
        // walls beside the ramp see half snow, half hood
        .add(
          abs(n0.y)
            .oneMinus()
            .mul(0.5)
            .mul(is(LOGS).add(masonry).add(is(PLATE))),
        ),
    );
    return t.shade(laid, n, wp, shine.add(glow));
  })();
  const mesh = new THREE.Mesh(geo, basic(t, color));
  mesh.material.side = THREE.DoubleSide;
  mesh.frustumCulled = false;
  mesh.name = 'summit';
  resort.group.add(mesh);

  const ribbon = (p, v, i, map, cut) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(v, 2));
    g.setIndex(i);
    g.computeVertexNormals();
    const m = basic(t, t.shade(map.rgb, normalize(varying(normalWorldGeometry)), positionWorld, vec3(0)));
    m.side = THREE.DoubleSide;
    if (cut) {
      m.maskNode = Fn(() => above0(map.a.sub(0.5)))();
    }
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    if (cut) o.userData.noCast = true;
    resort.group.add(o);
    return o;
  };
  for (const { text, at, to, w, h, back, ink } of places.signs) {
    const c = [-1, 1].map(i => [at[0] + (i * to[0] * w) / 2, at[2] + (i * to[1] * w) / 2]),
      map = texture(lettering([text], w / h, back, ink));
    ribbon(
      [
        c[0][0],
        at[1] - h / 2,
        c[0][1],
        c[1][0],
        at[1] - h / 2,
        c[1][1],
        c[1][0],
        at[1] + h / 2,
        c[1][1],
        c[0][0],
        at[1] + h / 2,
        c[0][1],
      ],
      [0, 0, 1, 0, 1, 1, 0, 1],
      [0, 1, 2, 0, 2, 3],
      map,
      !back,
    );
  }
  {
    const q = uv(),
      u = fract(q.x.div(0.5)),
      k = smoothstep(0.055, 0.03, abs(u.sub(0.55).add(abs(q.y.sub(0.5)).mul(0.36))))
        .mul(step(0.2, q.y))
        .mul(step(q.y, 0.8)),
      edge = step(0.93, q.y).add(step(q.y, 0.07)).min(1);
    ribbon(bp, bv, bi, { rgb: mix(vec3(0.95, 0.2, 0.12), vec3(0.02), max(k, edge)) });
  }
  {
    // The worn band of the unloading ramp (film r9, 343 s): red planks, clean at the post. Towards the hut the snow closes over them from above and below.
    // Where snow lies the board is simply not there, so what shows is the ramp's own snow.
    const u = uv().x,
      v = uv().y.oneMinus(),
      wp = positionWorld,
      snowed = smoothstep(0.16, 0.42, u)
        .mul(abs(v.sub(0.55)).pow(1.2).mul(2.1).add(0.12))
        .add(exp(u.sub(0.52).div(0.07).pow(2).negate()).mul(0.3))
        .add(smoothstep(0.72, 0.95, u).mul(0.8))
        .add(0.05),
      scuffed = mx_noise_float(wp.mul(5))
        .mul(0.3)
        .add(mx_noise_float(wp.mul(14)).mul(0.3))
        .add(mx_noise_float(wp.mul(41)).mul(0.22)),
      gap = smoothstep(0.46, 0.485, abs(fract(u.div(0.045)).sub(0.5)));
    ribbon(
      ...board,
      { rgb: mix(vec3(0.19, 0.042, 0.036), vec3(0.05, 0.01, 0.01), gap), a: snowed.add(scuffed).oneMinus() },
      true,
    );
  }
  {
    // a thread narrower than a pixel is drawn a pixel wide and lets so much more through
    const q = uv(),
      w = max(q.x.fwidth(), q.y.fwidth()).mul(0.55).max(0.0022),
      line = v => smoothstep(w.mul(1.4), w.mul(0.6), abs(fract(v.div(0.14)).sub(0.5)).mul(0.14));
    ribbon(
      np,
      nv,
      ni,
      {
        rgb: vec3(0.03, 0.15, 0.33),
        a: max(line(q.x), line(q.y))
          .mul(smoothstep(0.03, 0.012, w))
          .mul(w.reciprocal().mul(0.0022).sqrt()),
      },
      true,
    );
  }

  {
    // Two round signs: get up and leave to the front; open the bar. Drawn here.
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const x = cv.getContext('2d');
    x.lineCap = x.lineJoin = 'round';
    for (const k of [0, 1]) {
      x.save();
      x.translate(k * 256 + 128, 128);
      x.fillStyle = '#0b4a86';
      x.beginPath();
      x.arc(0, 0, 127, 0, 7);
      x.fill();
      x.strokeStyle = '#fff';
      x.lineWidth = 5;
      x.beginPath();
      x.arc(0, 0, 116, 0, 7);
      x.stroke();
      x.fillStyle = '#fff';
      const line = (w, ...q) => {
        x.lineWidth = w;
        x.beginPath();
        q.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
        x.stroke();
      };
      // hanger and seat
      line(8, [-58, -84], [-66, -20], [-70, 36], [-26, 44]);
      if (k) {
        x.beginPath();
        x.arc(-26, -44, 15, 0, 7);
        x.fill();
        line(24, [-32, -14], [-34, 24]);
        line(17, [-30, 26], [12, 30], [16, 74]);
        line(12, [-26, -10], [10, -2]);
        line(9, [58, 40], [58, -30]);
        line(9, [40, -12], [58, -34], [76, -12]);
      } else {
        x.beginPath();
        x.arc(6, -54, 15, 0, 7);
        x.fill();
        line(24, [-2, -24], [-14, 14]);
        line(16, [-14, 18], [14, 40], [6, 78]);
        line(16, [-16, 18], [-28, 48], [-20, 80]);
        line(11, [0, -20], [26, 0]);
        line(9, [44, -8], [88, -8]);
        line(9, [70, -26], [90, -8], [70, 10]);
        line(9, [40, 80], [84, 80]);
      }
      x.restore();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const P = [],
      U = [],
      I = [],
      own = new THREE.Matrix4().makeRotationY(Math.atan2(51, 106)).setPosition(-3969.95, 0, 795.92);
    for (const { x: dx, y, z, tilt, kind, r: size } of discs) {
      const m = new THREE.Matrix4()
          .makeTranslation(dx, y, z)
          .multiply(new THREE.Matrix4().makeRotationX(tilt))
          .multiply(new THREE.Matrix4().makeRotationY(Math.PI)),
        base = P.length / 3;
      for (let i = 0; i <= 32; i++) {
        const a = (i / 32) * Math.PI * 2,
          r = i === 32 ? 0 : size - 0.005,
          v = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.045).applyMatrix4(m).applyMatrix4(own);
        P.push(v.x, v.y, v.z);
        U.push((kind + 0.5 + (Math.cos(a) * r) / (2 * size)) / 2, 0.5 + (Math.sin(a) * r) / (2 * size));
        if (i < 32) I.push(base + 32, base + i, base + ((i + 1) % 32));
      }
    }
    if (P.length) ribbon(P, U, I, { rgb: texture(tex).rgb });
  }
  // Trail signs, painted like the real ones: arrow-ended boards, white letters.
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 512;
  const x = cv.getContext('2d');
  [
    ['Petites Crêtes', '#1f9d38', -1],
    ['Crêtes', '#0b57a6', 1],
    ['Bellecombe 1', '#0b57a6', 1],
  ].forEach(([s, col, dir], i) => {
    const y = i * 170;
    x.fillStyle = col;
    x.fillRect(0, y, 1024, 160);
    x.strokeStyle = '#fff';
    x.lineWidth = 9;
    x.beginPath();
    const e = dir > 0 ? 1024 : 0;
    x.moveTo(e - dir * 120, y + 12);
    x.lineTo(e - dir * 34, y + 80);
    x.lineTo(e - dir * 120, y + 148);
    x.stroke();
    x.fillStyle = '#fff';
    x.font = '600 104px "Avenir Next", Helvetica, sans-serif';
    x.textBaseline = 'middle';
    x.fillText(s, dir > 0 ? 36 : 150, y + 86);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const P = [],
    U = [],
    I = [];
  // Which way each board points, from its two ends in films r3 (100 s) and r9 (418 s): the green one almost straight away from the plaza.
  [
    [0, -1, -0.07],
    [1, 1, 0.7],
    [2, 1, 0.78],
  ].forEach(([row, dir, a], i) => {
    const rx = Math.cos(a),
      rz = -Math.sin(a),
      y = signY + 3.6 - i * 0.31,
      L = 1.45,
      h = 0.15,
      off = dir > 0 ? 0.5 : -0.5,
      v0 = 1 - (row * 170 + 160) / 512,
      v1 = 1 - (row * 170) / 512,
      c = [sign[0] + rx * off * 0.7 + Math.sin(a) * 0.09, sign[1] + rz * off * 0.7 + Math.cos(a) * 0.09],
      b = P.length / 3;
    const tip = dir > 0 ? 1 : 0;
    const q = [
      [-0.5, 0],
      [0.5 - 0.09 * tip, 0],
      [0.5, 0.5],
      [0.5 - 0.09 * tip, 1],
      [-0.5, 1],
      [-0.5 - 0.09 * (1 - tip), 0.5],
    ];
    for (const [u, w] of q) {
      P.push(c[0] + rx * u * L, y + (w - 0.5) * 2 * h, c[1] + rz * u * L);
      U.push(Math.min(Math.max(u + 0.5, 0), 1), v0 + (v1 - v0) * w);
    }
    for (let k = 1; k < 5; k++) I.push(b, b + k, b + k + 1);
  });
  ribbon(P, U, I, { rgb: texture(tex).rgb });
}
/** The two ends of the Crêtes chairlift. Middle of the roof, the way it looks along the rope (from the arriving end on), height of the rope. */
const BOTTOM = { x: -4615.46, z: -488.02, to: [-0.4627, -0.8863], rope: 2152.09 };
/** Lift ends drawn here, so the general lift code leaves them alone. */
export const ownStation = p =>
  Math.hypot(p[0] + 3972, p[2] - 791) < 25 ||
  Math.hypot(p[0] + 3996, p[2] - 851) < 25 ||
  Math.hypot(p[0] + 4616, p[2] + 490) < 12;
/** Metres of rail past the wheel there. */
export const railsPast = p => (p[2] < 0 ? 8 : 13);
/** Where the wheel really hangs under a roof whose laser section is known; the survey line ends 0.3 m beside it and half a metre too high. */
export const wheels = [{ lift: 'Crêtes', end: 0, at: [BOTTOM.x + 5 * BOTTOM.to[0], BOTTOM.rope, BOTTOM.z + 5 * BOTTOM.to[1]] }];
/** Middles of surveyed shells that are built by hand here and not yet in the bake's own list (tools/resort/looks.json has them for the next one). */
export const replaced = [
  [-4616, -488.3],
  [-4606.4, -494.4],
];
