// The few buildings whose whole shape is one great slanted roof over a glass hall. Corners come from the laser (tools/resort/looks.json, great).
import * as THREE from 'three/webgpu';
import { attribute, fract, mix, normalGeometry, normalize, positionWorld, smoothstep, step, uv, varying, vec3 } from 'three/tsl';

import { block, join } from './details.js';
const steel = [0.2, 0.215, 0.22],
  white = [0.86, 0.88, 0.91];
/** Wooden railings and a dark eave round a roof people sit on. */
export function roofRails(resort, basic) {
  const parts = [],
    wood = [0.05, 0.027, 0.014],
    dark = [0.022, 0.014, 0.009];
  for (const { pts, y } of resort.data.rails ?? [])
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
        put = (w, h, d, u, up, out, c) => parts.push(block(w, h, d, u, up, out, c).rotateY(turn).translate(a[0], y, a[1]));
      put(L + 1.6, 0.34, 1.5, L / 2, -0.1, 0.25, dark);
      put(L + 1.5, 0.1, 1.3, L / 2, 0.1, 0.2, [0.8, 0.82, 0.85]);
      for (const h of [0.45, 0.75, 1.08]) put(L, h > 1 ? 0.1 : 0.12, 0.06, L / 2, h, 0.6, wood);
      for (let u = 0; u <= L; u += 1.6) put(0.11, 1.15, 0.11, u, 0.58, 0.6, wood);
      for (let u = 1; u < L; u += 2.4) put(0.16, 0.7, 0.9, u, -0.5, 0.35, dark); // brackets under the eave
    }
  if (!parts.length) return;
  const t = resort.t,
    o = new THREE.Mesh(
      join(parts),
      basic(t, t.shade(attribute('finish', 'vec3'), normalize(varying(normalGeometry)), positionWorld, vec3(0))),
    );
  o.frustumCulled = false;
  resort.group.add(o);
}
export function greatRoofs(resort, basic) {
  const P = [],
    F = [],
    U = [];
  const tri = (a, b, c, rgb, m = [0, 0, 0, 0, 0, 0]) => {
    P.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) F.push(...rgb);
    U.push(...m);
  };
  for (const g of resort.data.great ?? []) {
    const n = g.length,
      up = (p, h) => [p[0], p[1] + h, p[2]],
      mid = [0, 1, 2].map(k => g.reduce((s, p) => s + p[k], 0) / n);
    const inner = g.map(p => {
      const d = Math.hypot(p[0] - mid[0], p[2] - mid[2]),
        k = Math.max(0, 1 - 2.6 / d);
      return [mid[0] + (p[0] - mid[0]) * k, mid[1] + (p[1] - mid[1]) * k, mid[2] + (p[2] - mid[2]) * k];
    });
    for (let i = 0; i < n; i++) {
      const a = g[i],
        b = g[(i + 1) % n];
      if (i > 1) {
        const q = [g[0], g[i - 1], g[i]];
        tri(...q.map(p => up(p, 0.35)), white);
        tri(...q.map(p => up(p, -0.5)), steel);
      }
      tri(up(a, -0.5), up(b, -0.5), up(b, 0.15), steel);
      tri(up(a, -0.5), up(b, 0.15), up(a, 0.15), steel);
      tri(up(a, 0.15), up(b, 0.15), up(b, 0.35), white);
      tri(up(a, 0.15), up(b, 0.35), up(a, 0.35), white);
      // glass and ribbed metal from the snow up to the roof; uv in metres, x negative marks it as wall
      const [c, d] = [inner[i], inner[(i + 1) % n]],
        L = Math.hypot(d[0] - c[0], d[2] - c[2]),
        low = p => [p[0], resort.ground.height(p[0], p[2]) - 1, p[2]],
        hi = p => up(p, -0.45),
        hc = hi(c)[1] - low(c)[1],
        hd = hi(d)[1] - low(d)[1];
      tri(low(c), low(d), hi(d), steel, [1, hc, 1 + L, hd, 1 + L, 0]);
      tri(low(c), hi(d), hi(c), steel, [1, hc, 1 + L, 0, 1, 0]);
    }
  }
  if (!P.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('finish', new THREE.Float32BufferAttribute(F, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  const t = resort.t,
    q = uv(),
    wall = step(0.5, q.x),
    px = q.x.fwidth(),
    // a band of windows under the roof, held by posts every 2.4 m; metal below
    post = smoothstep(0.03, 0.05, fract(q.x.div(2.4))).mul(smoothstep(1, 0.98, fract(q.x.div(2.4)))),
    glass = smoothstep(0.7, 0.8, q.y)
      .mul(smoothstep(3.6, 3.5, q.y))
      .mul(mix(post, 0.95, smoothstep(0.05, 0.3, px))),
    n = normalize(varying(normalGeometry)),
    c = mix(attribute('finish', 'vec3'), mix(vec3(0.26, 0.28, 0.285), vec3(0.035, 0.045, 0.052), glass), wall),
    eye = t
      .skyAt(normalize(vec3(n.x, 0.35, n.z)))
      .mul(glass)
      .mul(wall)
      .mul(0.06),
    m = basic(t, t.shade(c, n, positionWorld, eye));
  m.side = THREE.DoubleSide;
  const o = new THREE.Mesh(geo, m);
  o.frustumCulled = false;
  resort.group.add(o);
}
