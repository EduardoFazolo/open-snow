import { ownStation } from './own.js';
import { farLamps, farWindows } from './farlamps.js';
import { bringLamps, LAMPS } from './lampfile.js';
import { HALF, RAIL, canopy } from './terminal.js';
import { lattice, plinth } from './towers.js';
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, normalLocal, normalize, positionWorld, smoothstep, varying, vec3, step, mix } from 'three/tsl';
import { paint, block, join, batch } from './details.js';
import { PANELS, built, formed } from './stuff.js';

const iron = [0.089, 0.107, 0.12],
  metal = [0.38, 0.415, 0.437],
  rubber = [0.023, 0.029, 0.031],
  red = [0.48, 0.038, 0.018],
  snow = [0.88, 0.9, 0.92],
  pale = [0.36, 0.37, 0.35], // bare aluminium and galvanised steel
  worn = [0.115, 0.108, 0.095], // years of grease, rust and weather
  galv = [0.21, 0.215, 0.205],
  pad = [0.026, 0.034, 0.042],
  green = [0.007, 0.042, 0.02];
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
/** Boxes that carry their own middle and half size, so that the shader can keep each bar at least a pixel wide and fade it by what it really covers. */
export function bars(list) {
  const out = list.map(([w, h, d, x, y, z, rgb]) => {
    const g = block(w, h, d, x, y, z, rgb),
      n = g.attributes.position.count,
      mid = new Float32Array(n * 3),
      half = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      mid.set([x, y, z], i * 3);
      half.set([w / 2, h / 2, d / 2], i * 3);
    }
    g.setAttribute('mid', new THREE.BufferAttribute(mid, 3));
    g.setAttribute('half', new THREE.BufferAttribute(half, 3));
    return g;
  });
  return join(out);
}
/** How far everything below the bent arm hangs deeper: seat 3.65 m under the rope, measured in the film against the width of the chair. */
export const DEEP = 0.65;
const sink = g => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -1) p.setY(i, p.getY(i) - DEEP);
  return g;
};
/** cushions: colour of the padding, dark on most lifts. */
export function chair(seats, cushions = pad) {
  const steel = [0.1, 0.108, 0.112], // dark grey frame and a lighter truss, film r9 at 133 and 343 s
    truss = [0.17, 0.175, 0.17],
    w = chairWidth(seats),
    k = w / 2,
    q = seats > 2 ? k * 0.8 : 0.42;
  // grip and the bent arm it hangs on, then the pale beam that spreads the load to both sides
  const parts = [
    block(0.17, 0.2, 0.62, 0, -0.03, 0, iron),
    rod([0, 0, 0], [0, -0.3, 0.3], 0.06, steel),
    rod([0, -0.3, 0.3], [0, -1.18, 0.36], 0.06, steel),
    rod([0, -1.18, 0.36], [0, -1.6, 0.13], 0.06, steel),
    rod([-q, -1.95, 0.1], [q, -1.95, 0.1], 0.062, truss),
    block(Math.min(0.5, q), 0.12, 0.09, 0, -1.63, 0.1, truss),
  ];
  for (const s of [-1, 1])
    parts.push(
      rod([s * 0.1, -1.6, 0.1], [s * q, -1.93, 0.1], 0.066, truss),
      rod([s * q * 0.4, -1.72, 0.1], [s * q * 0.4, -1.95, 0.1], 0.04, truss),
      rod([s * q, -1.95, 0.1], [s * (k - 0.14), -2, 0.11], 0.042, steel),
      rod([s * (k - 0.14), -2, 0.11], [s * (k - 0.03), -2.1, 0.12], 0.042, steel),
      rod([s * (k - 0.03), -2.1, 0.12], [s * k, -2.26, 0.13], 0.042, steel),
      rod([s * k, -2.26, 0.13], [s * k, -3.04, 0.1], 0.042, steel),
      rod([s * k, -3.04, 0.1], [s * k, -3.07, -0.45], 0.042, steel),
      rod([s * k, -2.72, 0.1], [s * k, -2.7, -0.32], 0.032, iron),
    );
  parts.push(
    block(w - 0.06, 0.12, 0.54, 0, -3, -0.2, cushions),
    block(w - 0.06, 0.52, 0.09, 0, -2.69, 0.1, cushions),
    // aluminium shell behind the back rest, with its dark joint
    block(w - 0.08, 0.24, 0.03, 0, -2.56, 0.162, [0.34, 0.345, 0.34]),
    block(w - 0.08, 0.23, 0.03, 0, -2.83, 0.166, [0.29, 0.295, 0.29]),
    block(w - 0.1, 0.075, 0.5, 0, -3.09, -0.17, cushions === pad ? iron : cushions),
    block(w - 0.08, 0.13, 0.05, 0, -2.99, 0.17, truss),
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
  return join(parts.map(g => sink(g)));
}
/** Where the words stand on the black cabin's long sides, and its panes: metres under the rope, half the length of the words. */
export const words = { lo: -3.3, hi: -2.95, half: 0.82, panes: [-2.8, -1.78] };
/** Cabin of the lifts that carry chairs and cabins on one rope: a black rounded box on a bent arm, 2.4 m long (film r9 at 1033 to 1038 s: five frames). */
export function blackCabin() {
  const shell = [0.013, 0.0145, 0.017],
    pane = [0.04, 0.046, 0.055],
    end = [0.075, 0.09, 0.105],
    N = 28,
    rings = [
      [-3.6, 0.8, 0.98],
      [-3.42, 0.96, 1.09],
      [-2.8, 1.05, 1.2],
      [-2.3, 1.03, 1.17],
      [-1.78, 0.95, 1.05],
      [-1.56, 0.82, 0.9],
      [-1.47, 0.6, 0.68],
    ],
    at = ([y, w, l], i) => {
      const a = (i / N) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      return [Math.sign(c) * Math.abs(c) ** 0.42 * w, y, Math.sign(s) * Math.abs(s) ** 0.42 * l];
    },
    skin = (list, rgb) => {
      const v = [],
        f = [];
      for (let j = 1; j < list.length; j++)
        for (let i = 0; i < N; i++) {
          const q = [at(list[j - 1], i), at(list[j - 1], i + 1), at(list[j], i + 1), at(list[j], i)],
            // the panes in both ends are lighter than the smoked ones along the sides
            side = Math.abs(q[0][0] + q[1][0]) / 2 > list[j][1] * 0.86;
          for (const m of [0, 2, 1, 0, 3, 2]) (v.push(...q[m]), f.push(...(j === 3 || j === 4 ? (side ? pane : end) : rgb)));
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('finish', new THREE.Float32BufferAttribute(f, 3));
      g.computeVertexNormals();
      return g;
    },
    lid = (ring, y, rgb) => {
      const g = new THREE.Shape(Array.from({ length: N }, (_, i) => new THREE.Vector2(at(ring, i)[0], at(ring, i)[2])));
      return paint(new THREE.ShapeGeometry(g).rotateX(-Math.PI / 2).translate(0, y, 0), rgb);
    },
    parts = [
      skin(rings, shell),
      lid(rings.at(-1), -1.47, shell),
      paint(new THREE.BoxGeometry(1.25, 0.09, 1.45, 4, 1, 4).translate(0, -1.44, 0), snow),
      block(1.6, 0.1, 1.9, 0, -3.6, 0, iron),
      block(0.17, 0.2, 0.7, 0, -0.03, 0, iron),
      rod([0, 0, 0], [0, -0.28, 0.12], 0.05, metal),
      rod([0, -0.28, 0.12], [0, -0.62, 0.36], 0.05, metal),
      rod([0, -0.62, 0.36], [0, -1.02, 0.38], 0.05, metal),
      rod([0, -1.02, 0.38], [0, -1.3, 0.16], 0.05, metal),
      block(0.5, 0.07, 0.9, 0, -1.35, 0, metal),
    ];
  for (const k of [-1, 1]) {
    parts.push(block(0.09, 0.09, 2.4, k * 0.9, -3.62, 0, [0.09, 0.095, 0.1]));
    // corner posts between the side panes and the ends
    for (const z of [-1, 1])
      parts.push(
        rod([k * 1, -2.8, z * 0.98], [k * 0.9, -1.78, z * 0.86], 0.045, shell),
        rod([k * 1.05, -2.8, 0], [k * 0.96, -1.78, 0], 0.02, shell),
      );
  }
  return join(parts.map(g => (g.index ? g.toNonIndexed() : g)).map(g => (g.deleteAttribute('uv'), g)));
}
/** Open station of a lift with detachable grips: the section of terminal.js, 19 m long, stretched sideways to the lift's own width. */
function openStation() {
  const parts = [];
  canopy((geo, rgb, finish) => parts.push(finish === 'hood' ? formed(paint(geo, rgb), 0, 0, 0, PANELS) : paint(geo, rgb)), -9.5, 9.5);
  // all of it stands on two posts in the middle, between the chairs that come and go
  parts.push(
    paint(new THREE.CylinderGeometry(0.43, 0.43, 8.4, 16).translate(0, -5.8, -4.5), [0.12, 0.13, 0.135]),
    block(0.95, 8.4, 2.3, 0, -5.8, 4.4, [0.2, 0.225, 0.225]),
  );
  return join(parts.map(g => (g.index ? g.toNonIndexed() : g)));
}
export function hardware(resort, basic, ends) {
  const t = resort.t;
  const mat = basic(t, built(t, resort.maps, { rgb: attribute('finish', 'vec3'), sheets: true }));
  // One line of wheels under the rope. Its middle is the rope's own height at the pylon.
  const train = (n, r, step) => {
    const L = n * step + 0.2,
      odd = i => Math.sin(i * 12.9898) * 0.5 + 0.5,
      z = i => (i - (n - 1) / 2) * step,
      parts = [block(0.12, 0.24, L * 0.62, 0, -r * 3.7, 0, worn), block(0.24, 0.62, 0.3, 0, -r * 3.4, 0, worn)];
    for (let i = 0; i < n; i++) {
      const w = r * (0.985 + 0.03 * odd(i)),
        y = -r + (odd(i + 7) - 0.5) * 0.02;
      parts.push(
        paint(new THREE.CylinderGeometry(w, w, 0.13, 14).rotateZ(1.571).translate(0, y, z(i)), rubber),
        paint(new THREE.CylinderGeometry(w * 0.74, w * 0.74, 0.15, 10).rotateZ(1.571).translate(0, y, z(i)), [
          0.2 + 0.1 * odd(i),
          0.2 + 0.09 * odd(i),
          0.19,
        ]),
        paint(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 6).rotateZ(1.571).translate(0, y, z(i)), iron),
      );
      // Two wheels share a rocker, two rockers a longer one, and so on up to the beam: that is why a train bends with the rope.
      if (i % 2 === 0 && i + 1 < n)
        for (const x of [-0.11, 0.11])
          parts.push(
            block(0.025, 0.13, step * 1.3, x, -r * 1.55, z(i + 0.5), worn),
            block(0.03, r * 1.3, 0.1, x, -r * 2, z(i + 0.5), worn),
          );
      if (i % 4 === 0 && i + 3 < n)
        parts.push(
          block(0.1, 0.17, step * 2.5, 0, -r * 2.55, z(i + 1.5), worn),
          block(0.1, r * 1.4, 0.13, 0, -r * 3.1, z(i + 1.5), worn),
        );
    }
    return parts;
  };
  // Work platform with railings, on the inside of the wheels (-x): on the outside the arms of the chairs go by.
  const deck = (L, parts) => {
    const y = -1.3,
      out = -0.94;
    for (const x of [-0.36, -0.63, -0.9]) parts.push(block(0.05, 0.07, L, x, y, 0, galv));
    for (let z = -L / 2 + 0.2; z < L / 2; z += 0.2) parts.push(block(0.58, 0.035, 0.14, -0.63, y + 0.05, z, galv));
    for (let i = 0; i <= 4; i++) parts.push(block(0.045, 1.12, 0.045, out, y + 0.56, (i / 4 - 0.5) * (L - 0.05), galv));
    for (const h of [0.56, 1.1]) parts.push(block(0.04, 0.04, L, out, y + h, 0, galv));
    for (const z of [-L / 2, L / 2])
      parts.push(block(0.6, 0.04, 0.04, -0.65, y + 1.1, z, galv), block(0.045, 1.12, 0.045, -0.36, y + 0.56, z, galv));
    // stays back to the mast head
    for (const z of [-L * 0.4, L * 0.4]) parts.push(rod([-0.9, y - 0.05, z], [-1.9, y - 0.05, 0], 0.03, galv));
    return parts;
  };
  const wide = batch(resort, join(train(10, 0.23, 0.5)), mat, 560, 260);
  // Gratings and thin rails throw no shadow of their own: half the light falls through, and 50 m on the sun's width has washed the rest away.
  const airy = geo => {
    const put = batch(resort, geo, mat, 560, 260);
    resort.group.children.at(-1).userData.noCast = true;
    return put;
  };
  const decks = airy(join(deck(5.4, [])));
  const plain = batch(resort, join(train(6, 0.17, 0.37)), mat, 490, 420);
  // Frame on top, for lifting the rope off its wheels. As wide as the lift: x is in half spacings.
  const frame = batch(
    resort,
    join([
      block(1.86, 0.26, 0.26, 0, 2.02, 0, worn),
      ...[-1, 1].flatMap(k => [
        block(0.05, 2.9, 0.22, k * 0.5, 0.56, 0, worn),
        block(0.03, 0.46, 0.46, k * 0.93, 1.98, 0, iron),
        rod([k * 0.5, 0.9, 0], [k * 0.82, 1.92, 0], 0.05, worn),
        // brackets under the crossarm, and plates where they meet the mast
        rod([k * 0.62, -1.15, 0], [k * 0.1, -2.35, 0], 0.085, galv),
        block(0.05, 0.5, 0.62, k * 0.13, -1.25, 0, galv),
      ]),
    ]),
    mat,
    900,
    260,
  );
  const walk = airy(
    join([
      block(1.86, 0.05, 0.36, 0, 2.17, 0, snow),
      // the walk from the ladder to the wheels, with a rail
      ...[-1, 1].flatMap(k => [
        block(0.86, 0.05, 0.5, k * 0.5, -0.72, 0.52, galv),
        block(0.86, 0.035, 0.035, k * 0.5, 0.38, 0.76, galv),
        block(0.86, 0.03, 0.03, k * 0.5, -0.16, 0.76, galv),
        ...[0.2, 0.55, 0.9].map(x => block(0.014, 1.1, 0.04, k * x, -0.17, 0.76, galv)),
      ]),
    ]),
  );
  // Weld rings where the tubes of the mast meet.
  const seam = batch(
    resort,
    join([
      paint(new THREE.CylinderGeometry(0.515, 0.515, 0.09, 18), galv),
      paint(new THREE.CylinderGeometry(0.49, 0.49, 0.26, 18), [0.17, 0.174, 0.168]),
    ]),
    mat,
    420,
    600,
  );
  const boxes = batch(
    resort,
    join([block(0.34, 0.5, 0.2, 0, 0, -0.55, [0.5, 0.48, 0.38]), rod([0.05, -0.25, -0.52], [0.05, -1.5, -0.5], 0.025, iron)]),
    mat,
    300,
    260,
  );
  const ladder = batch(
    resort,
    join([
      block(0.05, 1, 0.052, -0.21, 0.5, 0, pale),
      block(0.05, 1, 0.052, 0.21, 0.5, 0, pale),
      ...Array.from({ length: 3 }, (_, i) => block(0.43, 0.036, 0.036, 0, (i + 0.5) / 3, 0, pale)),
      // the cage round the climber's back
      paint(
        new THREE.TorusGeometry(0.37, 0.014, 3, 9, Math.PI)
          .rotateX(-Math.PI / 2)
          .scale(1, 1, 1.6)
          .translate(0, 0.5, 0),
        galv,
      ),
      ...[0.25, 0.5, 0.75].map(f =>
        block(0.03, 1, 0.012, 0.37 * Math.cos(f * Math.PI), 0.5, -0.59 * Math.sin(f * Math.PI), galv),
      ),
    ]),
    mat,
    260,
    1500,
  );
  // Padding where people ride past: up to about 1.8 m above the snow. Sun and skis have bleached and scuffed it, snow leans against it.
  const scuffed = (geo, rgb, much) => {
    const p = geo.attributes.position,
      f = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)),
        n = Math.sin(a * 5 + p.getY(i) * 3.1) * 0.5 + Math.sin(a * 11 - p.getY(i) * 7.7) * 0.3 + Math.sin(a * 2 + 1.7) * 0.35;
      for (let c = 0; c < 3; c++) f[i * 3 + c] = rgb[c] * (1 + much * n);
    }
    geo.setAttribute('finish', new THREE.BufferAttribute(f, 3));
    geo.deleteAttribute('uv');
    return geo;
  };
  const drift = new THREE.SphereGeometry(1, 18, 8).scale(1.75, 0.55, 1.5);
  for (let i = 0, q = drift.attributes.position; i < q.count; i++) {
    const a = Math.atan2(q.getZ(i), q.getX(i));
    q.setY(i, q.getY(i) * (0.75 + 0.35 * Math.sin(a * 2 + 0.6) + 0.12 * Math.sin(a * 5)));
  }
  drift.computeVertexNormals();
  const mattress = batch(
    resort,
    join([
      scuffed(new THREE.CylinderGeometry(0.8, 0.82, 2.6, 26, 7).translate(0, 0.5, 0), green, 0.42),
      ...[-0.1, 0.75, 1.6].map(y =>
        scuffed(new THREE.CylinderGeometry(0.825, 0.825, 0.06, 26).translate(0, y, 0), [0.02, 0.024, 0.022], 0.3),
      ),
      ...[0.4, 2.5, 4.6].map(a => block(0.03, 2.55, 0.05, 0.815 * Math.cos(a), 0.5, 0.815 * Math.sin(a), [0.004, 0.02, 0.011])),
      paint(new THREE.SphereGeometry(0.8, 18, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 1).translate(0.03, 1.78, 0), snow),
      paint(drift, snow),
    ]),
    mat,
    900,
    200,
  );
  const steelwork = [],
    feet = batch(resort, plinth(), mat, 700, 60);
  for (const m of resort.masts) {
    const { p, s, gauge, h, heavy, modern, center: c, pitch } = m;
    if (m.saddles) {
      steelwork.push(...lattice(m, rod, resort.ground));
      for (const a of [-7.4, 7.4])
        for (const b of [-6.9, 6.9]) {
          const x = p[0] + s.z * a + s.x * b,
            z = p[2] - s.x * a + s.z * b;
          feet(x, resort.ground.height(x, z), z, s.x, s.z);
        }
      continue;
    }
    for (const k of [-1, 1])
      (modern ? wide : plain)(
        c.x + s.x * gauge * k, c.y, c.z + s.z * gauge * k, s.x * k, s.z * k, 1, heavy ? 1 : 0.68, heavy ? 1 : 0.58, 0, null, pitch * k); // prettier-ignore
    if (modern)
      for (const k of [-1, 1])
        decks(c.x + s.x * gauge * k, c.y, c.z + s.z * gauge * k, s.x * k, s.z * k, 1, 1, 1, 0, null, pitch * k);
    if (!heavy) continue;
    const lean = [(c.x - p[0]) / h, (c.z - p[2]) / h],
      out = modern ? 0.6 : 0.54; // on the uphill side
    if (modern) for (const put of [frame, walk]) put(c.x, c.y, c.z, s.x, s.z, gauge);
    if (modern) {
      for (let y = 3.2; y < h - 2.5; y += 5.6)
        seam(p[0] + lean[0] * y, p[1] + y, p[2] + lean[1] * y, s.x, s.z, 1 - y * 0.004, 1, 1 - y * 0.004, 0, lean);
      boxes(p[0] + lean[0] * 3.9, p[1] + 3.9, p[2] + lean[1] * 3.9, s.x, s.z);
    }
    for (let i = 0; i < h - 1.2; i++)
      ladder(p[0] + lean[0] * i + s.z * out, p[1] + i, p[2] + lean[1] * i - s.x * out, s.x, s.z, 1, 1, 1, 0, lean);
    // the snow round a pylon is left ungroomed (src/snow/islands.js): look past it, 14 m to either side
    if ([-14, -9, 0, 9, 14].some(d => resort.ground.surface(p[0] + s.x * d, p[2] + s.z * d, 0) > 0.35))
      mattress(...p, s.x, s.z, 1, 1, 1, 0, lean);
  }
  if (steelwork.length) {
    const towers = new THREE.Mesh(join(steelwork), mat);
    towers.frustumCulled = false;
    resort.group.add(towers);
  }
  const station = batch(resort, openStation(), mat, 1500, 60);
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
  ends.forEach(({ p, s, gauge, heavy, h, modern, center }, i) => {
    terminal.setMatrixAt(i, new THREE.Matrix4().makeScale(gauge, h / 4.6, gauge).setPosition(p[0], p[1] + h, p[2]));
    // Inside a hall or a station roof nobody sees the wheel; drawn all the same it stuck out above low roofs as a dark disc.
    const covered = ownStation(p) || (heavy && (modern || resort.housed.has(p[0] + ' ' + p[2])));
    if (covered) terminal.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    if (ownStation(p)) return;
    // Where the survey knows a building round the wheel, that building is the station: a second roof would stick out of it.
    if (!heavy || resort.housed.has(p[0] + ' ' + p[2])) return;
    if (modern) station(p[0], center.y, p[2], s.x, s.z, (gauge + HALF - RAIL) / HALF);
  });
  terminal.frustumCulled = false;
  resort.group.add(terminal);
}

// The two real kinds of street lamps (LAMPS in lampfile.js) on slim green posts: high ones with an arm and a warm orange lamp out over the road, low ones with a pair of white glass globes on curved arms.
export async function streetLights(resort, basic) {
  const { t, ground } = resort, lamps = await bringLamps();
  if (!lamps) return;
  resort.lamps = lamps.list;
  const post = [0.021, 0.07, 0.04], finish = attribute('finish', 'vec3'), sink = 0.12;
  const bar = (r0, r1, y0, y1, n = 8, rgb = post) => paint(new THREE.CylinderGeometry(r1, r0, y1 - y0, n).translate(0, (y0 + y1) / 2, 0), rgb);
  const arm = (r, ...p) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(...q))), 7, r, 6), post);
  const ball = (r, y, z, rgb, sx = 1, sy = 1, sz = 1, part = Math.PI) => paint(new THREE.SphereGeometry(r, 12, 8, 0, 2 * Math.PI, Math.PI - part, part).scale(sx, sy, sz).translate(0, y, z), rgb);
  const [H, L] = LAMPS, h = H.hang + sink, l = L.hang + sink, amber = [0.92, 0.72, 0.4], glass = [0.86, 0.93, 0.87];
  // Each stands in a square block of concrete that looks a foot out of the snow (the film of the reference walk, 60 s); snow lies on it and has blown up against it.
  const F = H.half, grey = [0.235, 0.215, 0.19], snow = [0.76, 0.78, 0.8], foot = () => [block(2 * F, 1.0, 2 * F, 0, sink - 0.16, 0, grey), ball(F * 0.98, sink + 0.33, 0, snow, 1.02, 0.2, 1.02, Math.PI / 2), ball(0.52, sink - 0.07, 0, snow, 1, 0.3, 0.9, Math.PI / 2)];
  const shapes = [
    [...foot(), bar(0.085, 0.05, 0, h + 0.1), bar(0.13, 0.12, 0, 1.0), bar(0.1, 0.1, 1.0, 1.05), bar(0.07, 0.07, 3.6, 3.66),
      arm(0.034, [0, h - 0.35, 0], [0, h + 0.02, 0.12], [0, h + 0.2, 0.55], [0, h + 0.2, H.out - 0.2]),
      ball(0.3, h + 0.08, H.out, post, 0.62, 0.5, 1.2), ball(0.24, h + 0.05, H.out, amber, 0.66, 0.62, 1.15, Math.PI / 2)],
    [...foot(), bar(0.075, 0.045, 0, l + 0.12), bar(0.12, 0.11, 0, 0.8), bar(0.09, 0.09, 0.8, 0.85), ball(0.06, l + 0.14, 0, post),
      ...[-1, 1].flatMap(k => [arm(0.022, [0, l - 0.75, 0], [0, l - 0.72, k * 0.25], [0, l - 0.5, k * 0.45], [0, l - 0.2, k * 0.45]), paint(new THREE.CylinderGeometry(0.1, 0.05, 0.08, 8).translate(0, l - 0.19, k * 0.45), post), ball(0.19, l, k * 0.45, glass)])],
  ];
  // Glass is what is pale; the white of the globes is soft, the orange lamp is small and strong.
  const facing = normalize(varying(normalLocal)), rim = smoothstep(0.97, 0.62, dot(facing, normalize(cameraPosition.sub(positionWorld))).abs()); // towards its edge a globe is less bright, and greener
  const light = mix(vec3(...H.hue).mul(8), mix(vec3(...L.hue).mul(3.4), vec3(0.02, 1.4, 2.6), rim), step(0.6, finish.b)).mul(step(0.8, finish.r)).mul(t.lamps);
  const mat = basic(t, built(t, resort.maps, { rgb: finish, n: facing, extra: light }));
  const add = shapes.map((parts, kind) => batch(resort, join(parts), mat, 670, lamps.list.filter(q => q.kind === kind).length));
  for (const { x, z, a, kind } of lamps.list) add[kind](x, ground.height(x, z) - sink, z, -Math.cos(a), -Math.sin(a)), resort.solids.post(x, z, LAMPS[kind].half, LAMPS[kind].high);
  farLamps(resort, lamps.list);
  farWindows(resort);
  // They may come after the first list of near things was made.
  if (resort.at) for (const fill of resort.batches.slice(-2)) fill({ x: resort.at.x, z: resort.at.y });
}

// Survey positions are the wheel centres. Lay a shallow, terrain-following
// apron along the approach, with two worn channels and splayed queue fences.
export function loadingAreas(resort, basic, ends) {
  const t = resort.t;
  const mat = basic(t, built(t, resort.maps, { rgb: attribute('finish', 'vec3') }));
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
    if (i % 2 || resort.halls.some(h => Math.hypot(...[h.place(h.mid, h.wheel)].flatMap(([a, b]) => [a - x, b - z])) < 0.1))
      continue; // a hall has a floor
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
