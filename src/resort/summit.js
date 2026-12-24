// Top of the Crêtes chairlift, 2400 m. Built by hand from a helmet film
// and placed on the IGN aerial photo. The surveyed shells here are removed by tools/finish.py.
import * as THREE from 'three/webgpu';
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
  smoothstep,
  mix,
  step,
  fract,
  floor,
  abs,
  max,
  texture,
  uv,
  mx_noise_float,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PLAIN = 0,
  UPRIGHT = 1,
  LEVEL = 2,
  CONCRETE = 3,
  SNOW = 4,
  RIBS = 5,
  GLASS = 6,
  STONE = 7;
const red = [0.2, 0.05, 0.026],
  brown = [0.31, 0.145, 0.055],
  cream = [0.63, 0.6, 0.5],
  white = [0.64, 0.62, 0.55],
  grey = [0.3, 0.31, 0.31],
  steel = [0.16, 0.17, 0.18],
  black = [0.025, 0.028, 0.032],
  snow = [0.86, 0.88, 0.91],
  larch = [0.36, 0.2, 0.095],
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

export function summit(resort, basic) {
  const t = resort.t,
    ground = resort.ground,
    H = (x, z) => ground.height(x, z),
    all = [];

  {
    // The low red-brown hut beside the signpost. Its gable and white window face the plaza, two cream doors face the run.
    const g = H(-3971, 820.4),
      base = g - 3,
      p = gableHut({ w: 7.3, l: 9, base, eave: 2411.15, ridge: 2413.05, over: 0.85, wall: red, style: UPRIGHT, trim: brown }),
      f = 4.5;
    p.push(box(7.4, 1.2, 9.1, 0, g - 0.45, 0, concrete, CONCRETE), ...windowAt(2.05, 1.25, 1.05, g + 1.62, f + 0.03, cream, 3));
    const vent = [-1.15, f + 0.42];
    p.push(
      bar([vent[0], g + 2.35, f], [vent[0], g + 2.35, vent[1]], 0.1, white, 12),
      bar([vent[0], g + 2.3, vent[1]], [vent[0], g + 5.15, vent[1]], 0.1, white, 12),
      bar([vent[0], g + 5.1, vent[1]], [vent[0] - 0.4, g + 5.36, vent[1]], 0.115, [0.2, 0.17, 0.13], 12),
    );
    p.push(
      ...sideways([
        box(0.95, 2.05, 0.06, -0.6, g + 1.35, 3.68, cream),
        box(0.95, 2.05, 0.06, 1.35, g + 1.35, 3.68, cream),
        ...windowAt(0.8, 0.9, -2.9, g + 1.85, 3.67, cream, 2),
        box(6.2, 0.08, 1.25, 0.2, g + 0.28, 4.25, steel),
        ...[-2.9, -1.35, 0.2, 1.75, 3.3].flatMap(x => [bar([x, g - 0.6, 4.85], [x, g + 1.35, 4.85], 0.025, grey)]),
        ...[0.85, 1.35].map(y => bar([-2.9, g + y, 4.85], [3.3, g + y, 4.85], 0.022, grey)),
      ]),
    );
    all.push(place(p, -3972.8, 815.4, 3.4, 8.4));
    const tarp = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.35, 0.62, 0.55);
    all.push(place([dress(tarp, [0.33, 0.012, 0.03])], -3970.1, 820.9, 3.4, 8.4, g + 0.1));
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
    // Crêtes chairlift terminal: a pale hull on one column, tapering below, dark glass vault above.
    const g = H(-3969.6, 795.7),
      low = g + 3.7,
      p = [];
    const hull = [
      [-2.5, low],
      [2.5, low],
      [5.2, low + 1.55],
      [5.3, low + 2.35],
      [-5.3, low + 2.35],
      [-5.2, low + 1.55],
    ];
    p.push(prism(hull, 22, -11, [0.5, 0.51, 0.5], PLAIN));
    p.push(prism(arch(10.4, 2.1, low + 2.35, 0.1, 18).fill, 19.6, -9.8, [0.03, 0.036, 0.045], RIBS));
    for (const z of [-10.6, 10.2]) p.push(prism(arch(10.8, 2.25, low + 2.3, 0.05, 18).fill, 1.1, z - 0.4, [0.55, 0.56, 0.55]));
    p.push(
      prism(
        arch(10.9, 2.3, low + 2.36, 0.13, 18).shell.filter((_, i, l) => i > 5 && i < l.length - 6),
        21,
        -10.6,
        snow,
        SNOW,
      ),
    );
    p.push(
      bar([0, g - 3, -7.6], [0, low + 0.1, -7.6], 0.62, steel, 20),
      box(2, 1.6, 2, 0, g - 0.5, -7.6, concrete, CONCRETE),
      box(1.5, 4.6, 2.6, 0, g + 1.6, 6.4, [0.27, 0.32, 0.33]),
      box(3.4, 1.5, 0.08, 0, low + 1.2, 11.04, black, GLASS),
      box(0.9, 0.8, 0.06, -2.9, low + 2.8, 10.95, orange),
    );
    for (const k of [-1, 1])
      for (let i = 0; i < 9; i++) p.push(box(0.26, 0.34, 2.2, k * 3.1, low - 0.16, -9.6 + i * 2.4, i % 2 ? steel : grey));
    all.push(place(p, -3969.5, 795.7, 51, 106));
  }
  {
    // Lift operators' cabin on the uphill side: larch boards over a stone foot.
    const g = H(-3956.4, 794),
      p = gableHut({
        w: 8.4,
        l: 13.4,
        base: g - 3,
        eave: g + 2.75,
        ridge: g + 4.1,
        over: 0.8,
        wall: larch,
        style: LEVEL,
        trim: brown,
        drift: 0.24,
      });
    p.push(
      box(8.6, 3.9, 13.6, 0, g - 1.05, 0, [0.27, 0.25, 0.21], STONE),
      ...sideways([
        ...windowAt(1.4, 1.1, -3.4, g + 1.75, 4.24, white, 2),
        ...windowAt(1.4, 1.1, 1.2, g + 1.75, 4.24, white, 2),
        box(1, 2.1, 0.08, 4.4, g + 1.1, 4.25, brown, UPRIGHT),
      ]),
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
  const post = (x, z, tall, capped = true) => {
    const g = H(x, z) - 0.25,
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
  const sign = [-3968.3, 828.3],
    signY = post(...sign, 4.35);
  post(-3999, 827, 3.4);
  post(-4003, 790, 3.2);
  post(-4260, 181, 3.2);
  {
    const g = H(-4268.5, 203);
    all.push(
      place(
        [dress(new THREE.CylinderGeometry(0.75, 0.8, 1.9, 24).translate(0, g + 0.7, 0), [0.012, 0.085, 0.045])],
        -4268.5,
        203,
        0,
        1,
      ),
    );
  }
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
        [-3974.6, 826.4],
        [-3978.2, 822.6],
        [-3979.6, 814],
        [-3980.6, 804],
      ],
      2.2,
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
      all.push(place([bar([0, y - 0.3, 0], [0, y + 1.08, 0], 0.022, orange)], x, z, 0, 1));
      if (i) s += Math.hypot(x - barrier[i - 1][0], z - barrier[i - 1][1]);
      bp.push(x, y + 0.42, z, x, y + 0.92, z);
      bv.push(s, 0, s, 1);
      if (i) {
        const v = bp.length / 3 - 2;
        bi.push(v - 2, v, v - 1, v - 1, v, v + 1);
      }
    });
  const net = run(
      [
        [-3968.2, 826.6],
        [-3964.6, 824],
        [-3961.8, 818.4],
        [-3961.4, 811],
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
  for (const [x, z, a, b] of [
    [-3965.75, 827.5, 0.05, 0.03],
    [-3965.62, 827.42, -0.04, 0.06],
    [-3965.55, 827.6, 0.08, -0.03],
    [-3964.95, 827.1, 0.16, 0.05],
  ]) {
    const y = H(x, z);
    all.push(
      place(
        [bar([0, y - 0.2, 0], [a, y + 1.02, b], 0.008, grey), bar([a, y + 1.0, b], [a * 1.12, y + 1.17, b * 1.1], 0.018, black)],
        x,
        z,
        0,
        1,
      ),
    );
  }
  {
    const [x, z] = [-3967.2, 826.9],
      y = H(x, z);
    all.push(place([box(0.09, 1.7, 0.02, 0, y + 0.7, 0, blue)], x, z, 1, 0.4));
  }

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
    const cell = mx_noise_float(vec3(wp.x.mul(2.4), wp.y.mul(4.2), wp.z.mul(2.4)))
      .mul(0.42)
      .add(1);
    const c = look.xyz
      .mul(mix(float(1), board, wood))
      .mul(mix(float(1), damp, step(st, 3.5)))
      .mul(mix(float(1), rough, is(CONCRETE)))
      .mul(mix(float(1), ribs, is(RIBS)))
      .mul(mix(float(1), cell, is(STONE)));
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
    return t.shade(c, n, wp, shine);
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
      m.opacityNode = map.a;
      m.alphaTest = 0.5;
    }
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    if (cut) o.userData.noCast = true;
    resort.group.add(o);
    return o;
  };
  {
    const q = uv(),
      u = fract(q.x.div(0.5)),
      k = smoothstep(0.055, 0.03, abs(u.sub(0.55).add(abs(q.y.sub(0.5)).mul(0.36))))
        .mul(step(0.2, q.y))
        .mul(step(q.y, 0.8)),
      edge = step(0.93, q.y).add(step(q.y, 0.07)).min(1);
    ribbon(bp, bv, bi, { rgb: mix(vec3(...orange), vec3(0.02), max(k, edge)) });
  }
  {
    const q = uv(),
      w = max(q.x.fwidth(), q.y.fwidth()).mul(0.55).max(0.0022),
      line = v => smoothstep(w.mul(1.4), w.mul(0.6), abs(fract(v.div(0.14)).sub(0.5)).mul(0.14));
    ribbon(np, nv, ni, { rgb: vec3(0.03, 0.15, 0.33), a: max(line(q.x), line(q.y)).mul(smoothstep(0.03, 0.012, w)) }, true);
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
    I = [],
    aim = [-Math.sin(1.35), Math.cos(1.35)]; // boards face the plaza
  [
    [0, -1, 0.5],
    [1, 1, 0.12],
    [2, 1, 0.1],
  ].forEach(([row, dir, turn], i) => {
    const a = Math.atan2(29, 17) + turn - 0.35,
      rx = Math.cos(a) * 1,
      rz = -Math.sin(a),
      y = signY + 4.0 - i * 0.36,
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
/** Lift ends drawn here, so the general lift code leaves them alone. */
export const ownStation = p => Math.hypot(p[0] + 3972, p[2] - 791) < 25 || Math.hypot(p[0] + 3996, p[2] - 851) < 25;
