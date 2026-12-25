// The station of a chairlift with detachable grips, as the laser survey cut it open at both ends of Crêtes (the two are the same make) and as film r9 shows it
// at 336 to 343 s and 1024 to 1040 s: a flat crest under snow, dark glass round the shoulders, a white sill, and a shallow keel under the machinery.
// Metres from the rope: x across (the hangers run at 3.6), y up, z along, the rope arriving at the -z end. Shared by the hand-built stations and the everyday ones.
import * as THREE from 'three/webgpu';

/** Half the widest breadth, and where the hangers run. */
export const HALF = 5.78,
  RAIL = 3.6;
const WHITE = [0.74, 0.735, 0.715],
  SILL = [0.6, 0.605, 0.595],
  DARK = [0.02, 0.0205, 0.0225],
  SNOW = [0.86, 0.88, 0.91],
  RED = [0.13, 0.022, 0.014],
  ARM = [0.42, 0.15, 0.035],
  IRON = [0.02, 0.022, 0.024],
  STEEL = [0.16, 0.17, 0.18],
  shoulder = [
    [4.15, 1.57],
    [4.6, 1.42],
    [5.02, 1.1],
    [5.35, 0.62],
    [5.58, 0.08],
    [5.7, -0.4],
  ],
  sill = [
    [5.7, -0.4],
    [5.78, -0.95],
    [5.5, -1.5],
    [4.3, -1.56],
    [3.86, -1.36],
  ],
  // The ceiling over the riders, from film r9 (337 to 342 s): a lip at the end where the chairs come in, from there it rises to the first post, stays flat, and
  // drops again to a belly round the big wheel. Metres from either end, height. Towards the slots it rises a little.
  across = [0, 1.3, 2.5, 3.42],
  rise = [0, 0.02, 0.06, 0.14],
  front = [
    [0, -1.6],
    [5.2, -1.08],
  ],
  belly = [
    [0, -1.55],
    [1.2, -1.72],
    [8.4, -1.72],
    [10.4, -1.08],
  ];
const prism = (pts, a, b) =>
    new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), {
      depth: b - a,
      bevelEnabled: false,
    }).translate(0, 0, a),
  box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z),
  sheet = v => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  };
/**
 * Hands every piece to add(geometry, colour, finish): finish is 'hood' for the white sheet, 'glass', 'snow' or nothing.
 * a, b: where it begins and ends along the rope. seam(from, to): thin joints of the panels, only worth their triangles where one rides right under them.
 */
export function canopy(add, a, b, seam) {
  const mid = (a + b) / 2,
    half = (b - a) / 2,
    long = half * 2,
    k = Math.min(1, long / 17), // a short station keeps the shape, only shorter
    [f, g] = [front, belly].map(l => l.map(([d, y]) => [d * k, y])),
    // rows of panels along the rope, at every bend and at most 2.2 m apart
    bends = [0.04, f[1][0], ...g.map(([d]) => long - d - (d ? 0 : 0.04)).reverse()],
    along = bends.flatMap((d, i) => {
      const from = bends[i - 1] ?? d,
        n = Math.max(1, Math.ceil((d - from) / 2.2));
      return i ? Array.from({ length: n }, (_, j) => from + ((d - from) * (j + 1)) / n - half) : [d - half];
    }),
    ramp = (l, d) => {
      const i = l.findIndex(p => p[0] >= d);
      if (i < 1) return i ? l.at(-1)[1] : l[0][1];
      const [p, q] = [l[i - 1], l[i]];
      return p[1] + ((q[1] - p[1]) * (d - p[0])) / (q[0] - p[0]);
    },
    under = (i, z) => Math.min(ramp(f, half + z), ramp(g, half - z)) + rise[i];
  // crest, and the snow that lies on it
  add(
    prism(
      [
        [-4.15, 1.35],
        [4.15, 1.35],
        [4.15, 1.57],
        [-4.15, 1.57],
      ],
      a,
      b,
    ),
    WHITE,
    'hood',
  );
  const top = [
    [4.42, 1.5],
    [4.4, 1.62],
    [4.05, 1.78],
    [3.1, 1.87],
    [1.2, 1.9],
  ];
  add(prism([...top, ...top.map(([x, y]) => [-x, y]).reverse()], a + 0.12, b - 0.12), SNOW, 'snow');
  for (const k of [-1, 1]) {
    const side = pts => pts.map(([x, y]) => [k * x, y]),
      shell = (pts, thick, a, b, rgb, kind) => add(prism([...side(pts), ...side(pts.map(([x, y]) => [x - thick, y - thick * 0.5])).reverse()], a, b), rgb, kind); // prettier-ignore
    // the glass stops two metres short of each end
    const w = Math.min(2, half * 0.2);
    shell(shoulder, 0.1, a + w, b - w, DARK, 'ribs');
    shell(shoulder, 0.12, a, a + w, WHITE, 'hood');
    shell(shoulder, 0.12, b - w, b, WHITE, 'hood');
    add(prism(side([...sill, [3.86, -0.35]]), a, b), SILL, 'hood');
    // Snow slides off the crest over the glass and stays in slanting tongues.
    const v = [];
    for (let z = a + w + 0.3, i = 0; z < b - w - 0.5; z += 0.6, i++) {
      const odd = Math.abs(Math.sin(i * 12.9898 + k) * 43758.5453) % 1,
        wide = 0.12 + 0.36 * odd,
        far = 3 + Math.floor(((odd * 7.3) % 1) * 3),
        at = (j, s) => {
          const [x, y] = shoulder[j];
          return [k * (x + 0.025), y + 0.02, z + j * 0.13 + s * wide * (1 - (j / far) * 0.55)];
        };
      for (let j = 1; j <= far; j++) {
        const q = [at(j - 1, 0), at(j - 1, 1), at(j, 1), at(j, 0)];
        for (const m of k > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) v.push(...q[m]);
      }
    }
    add(sheet(v), SNOW, 'snow');
    const u = [];
    for (let j = 1; j < along.length; j++)
      for (let i = 1; i < across.length; i++) {
        const q = [
          [i - 1, j - 1],
          [i, j - 1],
          [i, j],
          [i - 1, j],
        ].map(([m, n]) => [k * across[m], under(m, along[n]), mid + along[n]]);
        for (const m of k > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) u.push(...q[m]);
      }
    add(sheet(u), WHITE, 'hood');
    // the slot: dark inside, with the rail the chairs run on
    add(box(0.56, 0.9, b - a - 0.2, k * 3.64, 0.1, mid), IRON);
    add(box(0.16, 0.24, b - a - 1, k * RAIL, -0.62, mid), STEEL);
    add(box(0.06, 1.05, b - a - 0.1, k * 3.4, -0.7, mid), SILL);
    if (seam) {
      const inner = along.slice(1, -1);
      for (const z of inner)
        for (let i = 1; i < across.length; i++)
          seam([k * across[i - 1], under(i - 1, z), mid + z], [k * across[i], under(i, z), mid + z]);
      for (const i of k > 0 ? [0, 2] : [2])
        for (let j = 1; j < along.length; j++)
          seam([k * across[i], under(i, along[j - 1]), mid + along[j - 1]], [k * across[i], under(i, along[j]), mid + along[j]]);
      for (const z of inner) seam([k * 4.3, -1.57, mid + z], [k * 5.5, -1.51, mid + z]);
    }
  }
  // Closed at both ends by a white plate that leaves the two slots open.
  const slot = k => [
      [k * 3.95, -1.38],
      [k * 3.95, -0.3],
      [k * 3.25, -0.3],
      [k * 3.25, -1.36],
    ],
    outer = [...shoulder, ...sill.slice(1, 4)],
    plate = [...outer, ...slot(1), ...slot(-1).reverse(), ...outer.map(([x, y]) => [-x, y]).reverse()];
  for (const [z, s] of [
    [a, -1],
    [b, 1],
  ]) {
    const at = z - s * 0.05;
    add(prism(plate, at - 0.05, at + 0.05), WHITE, 'hood');
    for (const k of [-1, 1]) add(box(0.7, 0.85, 0.05, k * RAIL, -0.72, z - s * 0.12), RED);
    // a band of dark panes between the slots; at the end where the chairs turn it is narrower
    const [w, h, x, y] = s < 0 ? [6.3, 2.38, -0.2, 0.21] : [5.6, 1.85, -0.35, 0.4];
    add(box(w, h, 0.05, x, y, z + s * 0.02), DARK, 'glass');
    for (let i = 1; i < 5; i++) add(box(0.07, h, 0.06, x - w / 2 + (w * i) / 5, y, z + s * 0.025), IRON);
  }
  // orange arms reach out to meet the rope, and a small balcony with its ladder hangs before the panes
  for (const k of [-1, 1]) add(box(0.2, 0.34, 3, k * (RAIL + 0.32), 0.42, a - 1.2), ARM);
  const [x, y] = [-1.25, -0.72];
  add(box(1.6, 0.08, 0.85, x, y, a - 0.45), SILL);
  for (const [px, pz] of [
    [-0.78, -0.4],
    [0, -0.4],
    [0.78, -0.4],
    [-0.78, 0],
    [0.78, 0],
  ])
    add(box(0.045, 1.05, 0.045, x + px, y + 0.52, a - 0.45 + pz), SILL);
  for (const h of [0.55, 1.05]) {
    add(box(1.6, 0.04, 0.04, x, y + h, a - 0.85), SILL);
    for (const k of [-1, 1]) add(box(0.04, 0.04, 0.8, x + k * 0.78, y + h, a - 0.45), SILL);
  }
  for (const k of [0, 0.42]) add(box(0.05, 2.7, 0.05, x + 0.3 + k, y + 1.35, a - 0.14), SILL);
  for (let i = 0; i < 8; i++) add(box(0.42, 0.035, 0.04, x + 0.51, y + 0.2 + i * 0.33, a - 0.14), SILL);
}
