import { ownStation } from './summit.js';
import * as THREE from 'three/webgpu';
import { attribute, normalLocal, normalize, positionWorld, varying, vec3, step } from 'three/tsl';
import { paint, block, join, batch } from './details.js';

const iron = [0.089, 0.107, 0.12],
  metal = [0.38, 0.415, 0.437],
  rubber = [0.023, 0.029, 0.031],
  red = [0.48, 0.038, 0.018],
  glass = [0.032, 0.078, 0.092],
  snow = [0.88, 0.9, 0.92];
const rod = (a, b, r, color = metal) => {
  const p = new THREE.Vector3(...a),
    q = new THREE.Vector3(...b),
    d = q.clone().sub(p),
    mid = p.lerp(q, 0.5);
  const geo = new THREE.CylinderGeometry(r, r, d.length(), 6);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(geo.translate(mid.x, mid.y, mid.z), color);
};
export function chair() {
  const parts = [
    block(0.19, 0.18, 0.68, 0, -0.035, 0, iron),
    rod([0, 0, 0], [0, -0.38, 0.28], 0.068),
    rod([0, -0.38, 0.28], [0, -1.98, 0.28], 0.063),
    rod([-1.19, -2.66, -0.59], [1.19, -2.66, -0.59], 0.039),
    block(2.4, 0.085, 0.55, 0, -3.09, -0.22, iron),
  ];
  for (const x of [-0.885, -0.295, 0.295, 0.885]) {
    parts.push(
      block(0.568, 0.124, 0.55, x, -3, -0.215, rubber),
      block(0.57, 0.541, 0.105, x, -2.674, 0.083, iron),
      block(0.57, 0.075, 0.112, x, -2.386, 0.083, red),
      rod([x, -2.66, -0.59], [x, -3.54, -0.77], 0.021),
      block(0.39, 0.048, 0.13, x, -3.55, -0.77, rubber),
    );
  }
  for (const x of [-1.19, 1.19])
    parts.push(
      rod([0, -1.98, 0.28], [x, -2.2, 0.16], 0.045),
      rod([x, -2.2, 0.16], [x, -3.06, 0.04], 0.042),
      rod([x, -2.58, 0.14], [x, -2.66, -0.59], 0.031),
    );
  return join(parts);
}
export function cabinGeo() {
  const parts = [block(0.26, 0.19, 0.91, 0, -0.04, 0, iron), rod([0, 0, 0], [0, -1.46, 0.23], 0.091)];
  const band = (lo, hi, a, b, color) =>
    paint(new THREE.CylinderGeometry(b, a, hi - lo, 16).scale(1, 1, 1.15).translate(0, (hi + lo) / 2, 0), color);
  parts.push(
    band(-3.7, -3.53, 0.74, 0.97, iron),
    band(-3.53, -3.1, 0.97, 1.04, red),
    band(-3.1, -2.48, 1.04, 1.085, glass),
    band(-2.48, -1.84, 1.085, 1.015, glass),
    band(-1.84, -1.69, 1.015, 1, iron),
    band(-1.69, -1.43, 1, 0.75, metal),
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      x = Math.cos(a),
      z = Math.sin(a) * 1.15;
    parts.push(
      rod([x * 1.04, -3.12, z * 1.04], [x * 1.086, -2.48, z * 1.086], 0.036, iron),
      rod([x * 1.086, -2.48, z * 1.086], [x * 1.015, -1.8, z * 1.015], 0.036, iron),
    );
  }
  return join(parts);
}
export function hardware(resort, basic, ends) {
  const t = resort.t;
  const mat = basic(t, t.shade(attribute('finish', 'vec3'), normalize(varying(normalLocal)), positionWorld, vec3(0)));
  const wheels = [block(0.155, 0.18, 2.27, 0, -0.32, 0, iron), block(0.22, 0.53, 0.25, 0, -0.08, 0, metal)];
  for (const z of [-0.94, -0.55, -0.18, 0.18, 0.55, 0.94]) {
    wheels.push(
      paint(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 10).rotateZ(1.571).translate(0, -0.17, z), rubber),
      paint(new THREE.CylinderGeometry(0.11, 0.11, 0.19, 8).rotateZ(1.571).translate(0, -0.17, z), metal),
    );
  }
  const train = batch(resort, join(wheels), mat, 490, 380);
  const ladder = batch(
    resort,
    join([
      block(0.041, 1, 0.052, -0.21, 0.5, 0, metal),
      block(0.041, 1, 0.052, 0.21, 0.5, 0, metal),
      ...Array.from({ length: 3 }, (_, i) => block(0.43, 0.033, 0.032, 0, (i + 0.5) / 3, 0, iron)),
    ]),
    mat,
    178,
    1350,
  );
  for (const {
    p: [x, y, z],
    s,
    gauge,
    h,
    heavy,
  } of resort.masts) {
    for (const k of [-1, 1])
      train(x + s.x * gauge * k, y + h, z + s.z * gauge * k, s.x, s.z, 1, heavy ? 1 : 0.68, heavy ? 1 : 0.58);
    if (heavy) for (let i = 0; i < h - 1; i++) ladder(x - s.z * 0.59, y + i, z + s.x * 0.59, s.x, s.z);
  }
  const parts = [
    block(1, 0.39, 13, 0, 5.24, 0, iron),
    block(0.97, 1.31, 12.8, 0, 6, 0, [0.103, 0.17, 0.19]),
    block(1, 0.33, 13, 0, 6.69, 0, red),
    block(1.015, 0.36, 13.1, 0, 7, 0, snow),
    block(0.31, 4.65, 8, 0, 2.33, 0, [0.32, 0.31, 0.29]),
    block(0.38, 0.44, 10, 0, 4.72, 0, metal),
  ];
  for (const k of [-1, 1]) {
    parts.push(block(0.063, 6, 1, k * 0.46, 2, -4, metal), block(0.063, 6, 1, k * 0.46, 2, 4, metal));
    for (let i = -5; i <= 5; i += 2) parts.push(block(0.021, 1.26, 0.075, k * 0.486, 6, i, metal));
  }
  const station = batch(resort, join(parts), mat, 1300, 100);
  // Permanent bullwheels and foundations remain even beyond the canopy LOD.
  const terminal = new THREE.InstancedMesh(
    join([
      paint(new THREE.CylinderGeometry(1, 1, 0.24, 32), iron),
      paint(new THREE.CylinderGeometry(0.86, 0.86, 0.31, 24), red),
      block(0.44, 6.2, 0.44, 0, -2.76, 0, metal),
      block(0.88, 1.95, 0.88, 0, -4.73, 0, [0.3, 0.29, 0.27]),
      block(0.66, 0.32, 0.72, 0, 0.38, 0, iron),
    ]),
    mat,
    ends.length,
  );
  ends.forEach(({ p, s, gauge, heavy, h }, i) => {
    terminal.setMatrixAt(i, new THREE.Matrix4().makeScale(gauge, h / 4.6, gauge).setPosition(p[0], p[1] + h, p[2]));
    if (ownStation(p)) return void terminal.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    if (heavy) station(p[0], p[1], p[2], s.x, s.z, gauge * 2 + 4.3);
  });
  terminal.frustumCulled = false;
  resort.group.add(terminal);
}

export async function streetLights(resort, basic, points) {
  if (!points) {
    const res = await fetch('/data/baked/lamps.f32');
    if (!res.ok || res.headers.get('content-type')?.includes('text/html')) return;
    points = new Float32Array(await res.arrayBuffer());
  }
  const t = resort.t,
    finish = attribute('finish', 'vec3');
  const mat = basic(
    t,
    t.shade(
      finish,
      normalize(varying(normalLocal)),
      positionWorld,
      vec3(1, 0.535, 0.209).mul(step(0.8, finish.r)).mul(t.lamps).mul(9),
    ),
  );
  const geo = join([
    paint(new THREE.CylinderGeometry(0.047, 0.092, 5.45, 8).translate(0, 2.19, 0), iron),
    paint(new THREE.CylinderGeometry(0.13, 0.18, 0.87, 8).translate(0, 0.24, 0), iron),
    paint(new THREE.CylinderGeometry(0.23, 0.138, 0.41, 8).translate(0, 5.08, 0), [0.91, 0.84, 0.71]),
    paint(new THREE.CylinderGeometry(0.078, 0.32, 0.19, 8).translate(0, 5.37, 0), iron),
  ]);
  const add = batch(resort, geo, mat, 670, points.length / 3);
  for (let i = 0; i < points.length; i += 3)
    add(points[i], resort.ground.height(points[i], points[i + 2]) - 0.12, points[i + 2], 1, 0);
  // Fetch can complete after the initial population of nearby tiles.
  if (resort.at) resort.batches.at(-1)({ x: resort.at.x, z: resort.at.y });
}

// Survey positions are the wheel centres. Lay a shallow, terrain-following
// apron along the approach, with two worn channels and splayed queue fences.
export function loadingAreas(resort, basic, ends) {
  const t = resort.t;
  const mat = basic(t, t.shade(attribute('finish', 'vec3'), normalize(varying(normalLocal)), positionWorld, vec3(0)));
  const hurdle = batch(
    resort,
    join([
      block(0.084, 1.58, 0.084, -0.49, 0.44, 0, metal),
      block(0.092, 0.24, 0.092, -0.49, 1.08, 0, red),
      ...[0.42, 0.88].map(h => block(1.025, 0.105, 0.043, 0, h, 0, red)),
      ...[-0.28, -0.1, 0.08, 0.26, 0.44].map(x => block(0.021, 0.44, 0.026, x, 0.65, 0, red)),
    ]),
    mat,
    650,
    1500,
  );
  const p = [],
    rgb = [],
    idx = [];
  for (const [
    i,
    {
      p: [x, , z],
      s,
      gauge,
      heavy,
    },
  ] of ends.entries()) {
    if (i % 2) continue;
    const w = gauge + (heavy ? 3 : 1.9);
    const point = (u, d) => {
      const a = x + s.x * u - s.z * d,
        b = z + s.z * u + s.x * d;
      return [a, resort.ground.height(a, b), b];
    };
    for (const k of [-1, 1])
      for (let j = 0; j < 5; j++) {
        const a = point(k * (w + j * 0.35), 2 + j * 2),
          b = point(k * (w + (j + 1) * 0.35), 4 + j * 2);
        const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
        hurdle((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, (b[0] - a[0]) / length, (b[2] - a[2]) / length, length);
      }
    const columns = [-w - 0.52, -w, -w + 0.48];
    for (const k of [-1, 1]) for (const r of [-0.41, -0.28, -0.15, 0.15, 0.28, 0.41]) columns.push(k * gauge + r);
    columns.push(w - 0.48, w, w + 0.52);
    const n = columns.length;
    for (let j = 0; j <= 25; j++)
      for (let m = 0; m < n; m++) {
        const u = columns[m],
          d = j * 0.84 - 4;
        const [a, y, b] = point(u + Math.sin(d * 0.42 + i) * 0.12, d);
        const edge = Math.min(w - Math.abs(u), d + 3.8, 16 - d + Math.cos(u * 2.7) * 0.48);
        const track = Math.abs(Math.abs(u) - gauge);
        const groove = Math.exp(-((track - 0.28) ** 2) * 130);
        const h = edge < 0 ? -0.18 : 0.054 + 0.084 * Math.exp(-edge * 4) - 0.026 * groove;
        const c = 0.725 + 0.14 * Math.exp(-edge * edge) - 0.21 * groove + 0.03 * Math.sin(j * m * 7.14);
        const v = p.length / 3;
        p.push(a, y + h, b);
        rgb.push(c, c + 0.032, c + 0.064);
        if (j && m) idx.push(v - n - 1, v - 1, v, v - n - 1, v, v - n);
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setAttribute('finish', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const apron = new THREE.Mesh(geo, mat);
  apron.userData.noCast = true;
  resort.group.add(apron);
}
