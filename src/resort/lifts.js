import { ownStation } from './summit.js';
import * as THREE from 'three/webgpu';
import { attribute, normalLocal, normalize, positionWorld, varying, vec3, step } from 'three/tsl';
import { paint, block, join, batch } from './details.js';

const iron = [0.089, 0.107, 0.12],
  metal = [0.38, 0.415, 0.437],
  rubber = [0.023, 0.029, 0.031],
  red = [0.48, 0.038, 0.018],
  glass = [0.032, 0.078, 0.092],
  snow = [0.88, 0.9, 0.92],
  pale = [0.47, 0.485, 0.46], // bare aluminium and galvanised steel
  pad = [0.026, 0.034, 0.042],
  green = [0.012, 0.088, 0.034];
export const rod = (a, b, r, color = metal) => {
  const p = new THREE.Vector3(...a),
    q = new THREE.Vector3(...b),
    d = q.clone().sub(p),
    mid = p.lerp(q, 0.5);
  const geo = new THREE.CylinderGeometry(r, r, d.length(), 6);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(geo.translate(mid.x, mid.y, mid.z), color);
};
/** Half a metre a head, as measured. */
export const chairWidth = seats => 0.5 * seats + 0.1;
export function chair(seats) {
  const w = chairWidth(seats),
    k = w / 2,
    q = seats > 2 ? k * 0.8 : 0.42;
  // grip and the bent arm it hangs on, then the pale beam that spreads the load to both sides
  const parts = [
    block(0.17, 0.2, 0.62, 0, -0.03, 0, iron),
    rod([0, 0, 0], [0, -0.3, 0.3], 0.06, metal),
    rod([0, -0.3, 0.3], [0, -1.18, 0.36], 0.06, metal),
    rod([0, -1.18, 0.36], [0, -1.6, 0.13], 0.06, metal),
    rod([-q, -1.95, 0.1], [q, -1.95, 0.1], 0.05, pale),
    block(Math.min(0.5, q), 0.12, 0.09, 0, -1.63, 0.1, pale),
  ];
  for (const s of [-1, 1])
    parts.push(
      rod([s * 0.16, -1.62, 0.1], [s * q, -1.93, 0.1], 0.052, pale),
      rod([s * q * 0.4, -1.72, 0.1], [s * q * 0.4, -1.95, 0.1], 0.04, pale),
      rod([s * q, -1.95, 0.1], [s * k, -2.18, 0.13], 0.042, metal),
      rod([s * k, -2.18, 0.13], [s * k, -3.04, 0.1], 0.042, metal),
      rod([s * k, -3.04, 0.1], [s * k, -3.07, -0.45], 0.042, metal),
      rod([s * k, -2.72, 0.1], [s * k, -2.7, -0.32], 0.032, iron),
    );
  parts.push(
    block(w - 0.06, 0.12, 0.54, 0, -3, -0.2, pad),
    block(w - 0.06, 0.52, 0.09, 0, -2.69, 0.1, pad),
    block(w - 0.1, 0.075, 0.5, 0, -3.09, -0.17, iron),
    block(w - 0.08, 0.13, 0.05, 0, -2.99, 0.17, pale),
    // the bar is up on an empty chair, foot rests folded behind it
    rod([-k + 0.05, -2.22, -0.28], [k - 0.05, -2.22, -0.28], 0.03, iron),
  );
  for (const s of [-1, 1]) parts.push(rod([s * (k - 0.05), -2.22, -0.28], [s * (k - 0.02), -2.62, 0.09], 0.028, iron));
  for (let i = 1; i < seats; i++)
    parts.push(
      block(0.016, 0.5, 0.1, -k + 0.05 + i * 0.5, -2.69, 0.095, iron),
      block(0.016, 0.13, 0.55, -k + 0.05 + i * 0.5, -3, -0.2, iron),
    );
  for (let i = 0; i < seats; i += 2) {
    const x = -k + 0.55 + i * 0.5;
    parts.push(rod([x, -2.22, -0.28], [x, -2.12, -0.72], 0.02, iron), block(0.62, 0.035, 0.1, x, -2.12, -0.74, iron));
  }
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
  // One line of wheels under the rope. Its middle is the rope's own height at the pylon.
  const train = (n, r, step) => {
    const L = n * step + 0.2,
      parts = [block(0.13, 0.2, L, 0, -r * 2.1, 0, iron), block(0.22, 0.5, 0.25, 0, -r * 2.6, 0, metal)];
    for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * step;
      parts.push(
        paint(new THREE.CylinderGeometry(r, r, 0.14, 12).rotateZ(1.571).translate(0, -r, z), rubber),
        paint(new THREE.CylinderGeometry(r * 0.72, r * 0.72, 0.17, 8).rotateZ(1.571).translate(0, -r, z), metal),
      );
    }
    return parts;
  };
  // Work platform with railings, hung on the outside of the wheels (+x).
  const deck = (L, parts) => {
    const y = -1.12,
      out = 0.94;
    for (const x of [0.36, 0.63, 0.9]) parts.push(block(0.05, 0.07, L, x, y, 0, metal));
    for (let z = -L / 2 + 0.2; z < L / 2; z += 0.42) parts.push(block(0.58, 0.035, 0.2, 0.63, y + 0.05, z, metal));
    for (let i = 0; i <= 4; i++) parts.push(block(0.045, 1.12, 0.045, out, y + 0.56, (i / 4 - 0.5) * (L - 0.05), metal));
    for (const h of [0.56, 1.1]) parts.push(block(0.04, 0.04, L, out, y + h, 0, metal));
    for (const z of [-L / 2, L / 2])
      parts.push(block(0.6, 0.04, 0.04, 0.65, y + 1.1, z, metal), block(0.045, 1.12, 0.045, 0.36, y + 0.56, z, metal));
    // stays back to the mast head
    for (const z of [-L * 0.4, L * 0.4]) parts.push(rod([0.4, y - 0.05, z], [-0.7, y - 0.05, 0], 0.045, metal));
    return parts;
  };
  const wide = batch(resort, join(deck(5.4, train(10, 0.23, 0.5))), mat, 560, 260);
  const plain = batch(resort, join(train(6, 0.17, 0.37)), mat, 490, 420);
  // Frame on top, for lifting the rope off its wheels. As wide as the lift: x is in half spacings.
  const frame = batch(
    resort,
    join([
      block(1.86, 0.24, 0.24, 0, 2.02, 0, metal),
      block(1.86, 0.05, 0.36, 0, 2.15, 0, metal),
      ...[-1, 1].flatMap(k => [
        block(0.07, 2.75, 0.2, k * 0.5, 0.62, 0, metal),
        block(0.03, 0.4, 0.42, k * 0.93, 1.98, 0, iron),
        rod([k * 0.5, 0.9, 0], [k * 0.8, 1.95, 0], 0.045, metal),
      ]),
    ]),
    mat,
    900,
    260,
  );
  const ladder = batch(
    resort,
    join([
      block(0.05, 1, 0.052, -0.21, 0.5, 0, pale),
      block(0.05, 1, 0.052, 0.21, 0.5, 0, pale),
      ...Array.from({ length: 3 }, (_, i) => block(0.43, 0.036, 0.036, 0, (i + 0.5) / 3, 0, pale)),
    ]),
    mat,
    260,
    1500,
  );
  // Padding where people ride past: up to about 1.8 m above the snow.
  const mattress = batch(
    resort,
    join([
      paint(new THREE.CylinderGeometry(0.8, 0.8, 2.6, 16).translate(0, 0.5, 0), green),
      paint(new THREE.CylinderGeometry(0.6, 0.78, 0.09, 16).translate(0, 1.84, 0), snow),
    ]),
    mat,
    900,
    200,
  );
  for (const m of resort.masts) {
    const { p, s, gauge, h, heavy, modern, center: c, pitch } = m;
    for (const k of [-1, 1])
      (modern ? wide : plain)(
        c.x + s.x * gauge * k, c.y, c.z + s.z * gauge * k, s.x * k, s.z * k, 1, heavy ? 1 : 0.68, heavy ? 1 : 0.58, 0, null, pitch * k); // prettier-ignore
    if (!heavy) continue;
    const lean = [(c.x - p[0]) / h, (c.z - p[2]) / h],
      out = modern ? 0.6 : 0.54; // on the uphill side
    if (modern) frame(c.x, c.y, c.z, s.x, s.z, gauge);
    for (let i = 0; i < h - 1.2; i++)
      ladder(p[0] + lean[0] * i + s.z * out, p[1] + i, p[2] + lean[1] * i - s.x * out, s.x, s.z, 1, 1, 1, 0, lean);
    if ([-9, 0, 9].some(d => resort.ground.surface(p[0] + s.x * d, p[2] + s.z * d, 0) > 0.35))
      mattress(...p, s.x, s.z, 1, 1, 1, 0, lean);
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
    if (heavy) station(p[0], p[1], p[2], s.x, s.z, gauge * 2 + 2.6, Math.min(Math.max(h / 4.6, 0.85), 1.5));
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
