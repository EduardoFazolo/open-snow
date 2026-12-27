import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, dot, exp, float, instancedBufferAttribute, length, max, mix, mrt, normalize, positionLocal, positionWorld, sin, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bring } from '../bring.js';
import { kinds } from '../trees/library.js';
// What stands along the avenue in the reference walk (docs/VILLAGE.md): round wooden posts with a thick pale rope from one to the next, between the bank of the plough and the pavement (public/resort/posts.bin,
// from tools/resort/ways.mjs), and what hangs there at Christmas: a star of small white-blue lamps on every second lamp post, firs wound with chains of cold white bulbs. Four calls, none where there is no pavement.
const TILE = 24, REACH = 150, HIGH = 0.9, HOLE = 0.72;
const COLD = [0.62, 0.8, 1];

/** A post with its cap of snow and the rope to the next. leg: 0 wood, 1 rope (position: how far along, then round it), 2 snow on top, 3 snow at its foot. */
function postGeo() {
  const at = [], normal = [], leg = [], index = [], ring = 9, put = (p, n, k) => (at.push(...p), normal.push(...n), leg.push(k), leg.length - 1);
  const band = (rows, k) => { // rows: [radius, height, how far the normal looks up]
    const first = leg.length;
    for (const [r, y, up] of rows) for (let i = 0; i <= ring; i++) { const a = (i / ring) * 2 * Math.PI, f = Math.sqrt(1 - up * up); put([r * Math.cos(a), y, r * Math.sin(a)], [f * Math.cos(a), up, f * Math.sin(a)], k); }
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < ring; i++) { const a = first + j * (ring + 1) + i, b = a + ring + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  band([[0.077, -0.45, 0], [0.074, HIGH - 0.02, 0], [0.066, HIGH, 0.5]], 0);
  band([[0.079, HIGH - 0.012, 0.1], [0.078, HIGH + 0.02, 0.45], [0.05, HIGH + 0.05, 0.85], [0, HIGH + 0.06, 1]], 2);
  band([[0.21, -0.05, 0.95], [0.15, 0.012, 0.93], [0.105, 0.045, 0.85], [0.070, 0.085, 0.75]], 3); // snow that lies blown against its foot
  const first = leg.length, long = 7, round = 5;
  for (let i = 0; i <= long; i++) for (let k = 0; k <= round; k++) { const a = (k / round) * 2 * Math.PI; put([i / long, Math.sin(a), Math.cos(a)], [0, Math.sin(a), Math.cos(a)], 1); }
  for (let i = 0; i < long; i++) for (let k = 0; k < round; k++) { const a = first + i * (round + 1) + k, b = a + round + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)).setAttribute('leg', new THREE.Float32BufferAttribute(leg, 1)).setIndex(index);
}
/** Many of one thing, each with its own numbers, as in src/people/crowd.js. */
const many = (geo, mat, count = 0) => Object.assign(new THREE.Mesh(geo, mat), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null, count, frustumCulled: false });

function posts(resort, basic, all) {
  const { t, ground } = resort, n = all.length / 2, tiles = new Map(), a = new Float32Array(4 * n), b = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    const x = all[2 * i], z = all[2 * i + 1], y = ground.height(x, z), X = all[2 * i + 2], Z = all[2 * i + 3], long = Math.hypot(X - x, Z - z), rope = long < 3.1, k = Math.floor(x / TILE) * 4096 + Math.floor(z / TILE), s = Math.sin(x * 12.9 + z * 78.2) * 43758.5, own = s - Math.floor(s);
    a.set([x, y, z, rope ? Math.atan2(X - x, -(Z - z)) : own * 6], 4 * i);
    b.set([rope ? long : 0, rope ? ground.height(X, Z) - y : 0, own, 0], 4 * i);
    const tile = tiles.get(k) ?? { own: [], x: (Math.floor(x / TILE) + 0.5) * TILE, z: (Math.floor(z / TILE) + 0.5) * TILE, y, span: TILE };
    tile.own.push(i), tiles.set(k, tile);
  }
  const room = 330, A = new THREE.InstancedBufferAttribute(new Float32Array(4 * room), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(4 * room), 4), place = instancedBufferAttribute(A), form = instancedBufferAttribute(B);
  const leg = attribute('leg', 'float'), rope = leg.equal(1), al = vec2(sin(place.w), cos(place.w).negate()), ac = vec2(al.y.negate(), al.x), p = positionLocal, u = p.x, own = form.z;
  const up = smoothstep(REACH, REACH - 20, length(place.xz.sub(t.near.xz))), thick = smoothstep(0.01, 0.1, form.x).mul(0.019), sag = own.mul(0.09).add(0.10);
  // The posts do not stand to the plumb line, and the rope hangs through a hole in them.
  const lean = vec2(own.sub(0.5), own.mul(7.3).fract().sub(0.5)).mul(0.09), tall = own.mul(3.7).fract().mul(0.1).sub(0.05);
  // The snow at its foot: more on one side, no two the same.
  const foot = leg.greaterThan(2.5), drift = foot.select(own.mul(0.9).add(0.7).add(sin(own.mul(40).add(p.x.mul(9)).add(p.z.mul(5))).mul(0.35)), 1);
  const post = vec3(al.x.mul(p.x).add(ac.x.mul(p.z)).add(lean.x.mul(p.y)), foot.select(p.y.mul(drift), p.y.add(tall)).mul(up), al.y.mul(p.x).add(ac.y.mul(p.z)).add(lean.y.mul(p.y)));
  const line = vec3(al.x.mul(u.mul(form.x)).add(ac.x.mul(p.z).mul(thick)).add(lean.x.mul(HOLE).mul(u.oneMinus())), float(HOLE).add(form.y.mul(u)).sub(sag.mul(4).mul(u).mul(u.oneMinus())).add(p.y.mul(thick)).mul(up), al.y.mul(u.mul(form.x)).add(ac.y.mul(p.z).mul(thick)).add(lean.y.mul(HOLE).mul(u.oneMinus())));
  const pos = place.xyz.add(rope.select(line, post)), nl = attribute('normal', 'vec3');
  const N = normalize(varying(vec3(al.x.mul(nl.x).add(ac.x.mul(nl.z)), nl.y, al.y.mul(nl.x).add(ac.y.mul(nl.z))))), what = varying(leg), on = varying(vec3(rope.select(u.mul(form.x), p.y), rope.select(p.y, p.x), own)), wp = positionWorld;
  // Weathered wood: grey, split along the grain, dark where the snow wets it. The rope is laid of strands that wind round it.
  const grain = t.noiseAt(vec3(wp.x.mul(22), wp.y.mul(0.9), wp.z.mul(22)).add(on.z.mul(40))), fine = t.noiseAt(vec3(wp.x.mul(75), wp.y.mul(2.4), wp.z.mul(75)).add(on.z.mul(17))), split = smoothstep(0.045, 0.0, t.noiseAt(vec3(wp.x.mul(16), wp.y.mul(0.35), wp.z.mul(16)).add(on.z.mul(90))).sub(0.5).abs()).mul(0.62).oneMinus();
  const wood = mix(vec3(0.085, 0.062, 0.042), vec3(0.30, 0.255, 0.205), smoothstep(0.3, 0.7, grain.mul(0.6).add(fine.mul(0.4)))).mul(split).mul(smoothstep(0.02, 0.42, on.x.add(grain.sub(0.5).mul(0.3))).mul(0.5).add(0.5)).mul(on.z.mul(0.5).add(0.72));
  const px = length(wp.sub(cameraPosition)).mul(length(t.pixR)), strand = on.x.mul(24).add(on.y.mul(0.5)).fract().sub(0.5).abs().mul(2), hemp = vec3(0.50, 0.43, 0.32).mul(mix(1, strand.mul(0.7).add(0.62), smoothstep(0.02, 0.005, px)));
  const mat = basic(t, what.greaterThan(1.5).select(t.snowShade(N, wp), t.shade(what.greaterThan(0.5).select(hemp, wood), N, wp, vec3(0))), pos), mesh = many(postGeo(), mat);
  mesh.userData.spots = [];
  resort.group.add(mesh);
  const fill = p => {
    let n = 0;
    mesh.userData.spots.length = 0;
    const near = [...tiles.values()].map(o => [Math.hypot(o.x - p.x, o.z - p.z), o]).filter(o => o[0] < REACH + 17).sort((a, b) => a[0] - b[0]);
    for (const [, o] of near) {
      if (n + o.own.length > room) break;
      mesh.userData.spots.push(o);
      for (const i of o.own) A.array.set(a.subarray(4 * i, 4 * i + 4), 4 * n), B.array.set(b.subarray(4 * i, 4 * i + 4), 4 * n), n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    for (const q of [A, B]) { q.clearUpdateRanges(); q.addUpdateRange(0, 4 * n); q.needsUpdate = true; }
  };
  resort.batches.push(fill);
  fill({ x: resort.at.x, z: resort.at.y });
}

/** A star of light, 1.3 m across, flat in x and y round the origin, on two arms to its post at x = -0.95: its outline twice, bright, and the thin frame that carries it. */
function starGeo() {
  const at = [], normal = [], glow = [], index = [];
  const bar = (ax, ay, bx, by, r, k, z = 0) => { // a square rod
    const L = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / L) * r, ny = ((bx - ax) / L) * r, o = glow.length;
    for (const [x, y] of [[ax, ay], [bx, by]]) for (const [s, d, n] of [[1, r, [nx / r, ny / r, 0]], [1, -r, [0, 0, -1]], [-1, -r, [-nx / r, -ny / r, 0]], [-1, r, [0, 0, 1]]]) at.push(x + nx * s, y + ny * s, z + d), normal.push(...n), glow.push(k);
    for (let i = 0; i < 4; i++) { const a = o + i, b = o + ((i + 1) % 4); index.push(a, b, a + 4, b, b + 4, a + 4); }
  };
  const star = (R, r, k, turn = 0) => { const q = Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + turn + (i * Math.PI) / 5, d = i % 2 ? r : R; return [d * Math.cos(a), d * Math.sin(a)]; }); q.forEach((p, i) => bar(...p, ...q[(i + 1) % 10], 0.013, k)); return q; };
  star(0.64, 0.28, 1);
  star(0.40, 0.175, 2);
  bar(-0.95, 0.19, 0.26, 0.19, 0.010, 0, 0.02), bar(-0.95, -0.22, 0.17, -0.22, 0.010, 0, 0.02);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)).setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1)).setIndex(index);
}
function stars(resort, basic, lamps) {
  const { t, ground } = resort, list = [];
  for (let i = 0; i < lamps.length; i += 3) {
    const x = lamps[i], z = lamps[i + 2];
    if (ground.paved(x, z) < -4 || list.some(s => Math.hypot(s[0] - x, s[2] - z) < 38)) continue;
    // Out over the road, across it: whoever drives or walks along sees them one behind the other.
    let dx = t.bareness(x + 0.5, z) - t.bareness(x - 0.5, z), dz = t.bareness(x, z + 0.5) - t.bareness(x, z - 0.5);
    const l = Math.hypot(dx, dz);
    if (l > 0.3) list.push([x, ground.height(x, z), z, Math.atan2(dx / l, -dz / l)]);
  }
  if (!list.length) return;
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(list.flat()), 4)), al = vec2(sin(place.w), cos(place.w).negate()), ac = vec2(al.y.negate(), al.x), p = positionLocal, nl = attribute('normal', 'vec3'), glow = varying(attribute('glow', 'float'));
  const pos = place.xyz.add(vec3(al.x.mul(p.x.add(1.02)).add(ac.x.mul(p.z)), p.y.add(3.72), al.y.mul(p.x.add(1.02)).add(ac.y.mul(p.z)))), N = normalize(varying(vec3(al.x.mul(nl.x).add(ac.x.mul(nl.z)), nl.y, al.y.mul(nl.x).add(ac.y.mul(nl.z)))));
  // Small lamps in a row in a clear tube: close to one sees each of them.
  const wp = positionWorld, px = length(wp.sub(cameraPosition)).mul(length(t.pixR)), run = varying(p.x.add(p.y)).mul(18).fract().sub(0.5).abs().mul(2), beads = mix(1, run.pow(3).mul(2.6).add(0.35), smoothstep(0.02, 0.006, px));
  const light = mix(vec3(0.80, 0.90, 1), vec3(0.22, 0.45, 1), smoothstep(1.4, 1.6, glow)).mul(smoothstep(0.4, 0.6, glow)).mul(beads).mul(t.lamps).mul(16);
  const mesh = many(starGeo(), basic(t, t.shade(mix(vec3(0.16, 0.17, 0.18), vec3(0.55, 0.57, 0.60), smoothstep(0.4, 0.6, glow)), N, wp, light), pos), list.length);
  mesh.userData.spots = list.map(([x, y, z]) => ({ x, y: y + 3.7, z, span: 2 }));
  resort.group.add(mesh);
}

/** Chains of bulbs round firs near the pavement. Only drawn while the lamps burn. */
function chains(resort) {
  const { t, ground, trees: T, firs } = resort, info = resort.forest.I, lit = [];
  for (let i = 0; i < T.length; i += 4) {
    const d = ground.paved(T[i], T[i + 2]), full = firs.some(f => Math.hypot(f.x - T[i], f.z - T[i + 2]) < 0.5); // the large one on the roundabout is full of them
    if (!full && (d < -7.5 || d > -0.8)) continue;
    const k = kinds[Math.floor(info[i])], h = T[i + 3];
    if (!k.evergreen || k.name === 'pine' || (!full && (h < 3.5 || h > 17 || lit.some(o => Math.hypot(o.x - T[i], o.z - T[i + 2]) < 24)))) continue;
    lit.push({ x: T[i], y: T[i + 1], z: T[i + 2], h, r: ((k.reach * h) / k.H) * info[i + 1], foot: (k.foot * h) / k.H, many: full ? 110 : 26, gap: full ? 0.36 : 0.62 });
  }
  const at = [], spots = [];
  for (const o of lit) {
    const turns = o.h / o.gap, first = Math.max(o.foot, 0.1 * o.h) + 0.1, high = 0.985 * o.h, n = Math.round(o.many * o.h);
    spots.push({ x: o.x, y: o.y + o.h / 2, z: o.z, span: o.h / 2 + 1 });
    for (let i = 0; i < n; i++) {
      // As many on each metre of the chain, so more below, where it is longer round.
      const f = 1 - Math.sqrt(1 - (0.985 * (i + 0.5)) / n), a = 2 * Math.PI * turns * f + o.x, w = Math.sin(i * 12.99 + o.z) * 43758.5, v = w - Math.floor(w), r = 0.80 * o.r * (1 - f) ** 0.85 * (0.86 + 0.28 * v) + 0.05;
      at.push(o.x + r * Math.cos(a), o.y + first + (high - first) * f + 0.10 * Math.sin(a * 5) * (1 - f), o.z + r * Math.sin(a), v);
    }
  }
  if (!at.length) return;
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from(at), 4)), eye = cameraPosition.sub(place.xyz), far = length(eye), px = far.mul(length(t.pixR)), size = max(px.mul(1.5), 0.026), V = eye.div(far), R = normalize(vec3(V.z, 0, V.x.negate())), U = vec3(V.y.mul(R.z), V.z.mul(R.x).sub(V.x.mul(R.z)), V.y.mul(R.x).negate());
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
  m.positionNode = place.xyz.add(R.mul(positionLocal.x.mul(size))).add(U.mul(positionLocal.y.mul(size))).add(V.mul(0.05));
  const c = uv().sub(0.5).mul(2), power = varying(float(0.026).div(size).pow(2).mul(place.w.mul(0.5).add(0.75)).mul(smoothstep(420, 300, far)));
  m.colorNode = vec4(vec3(...COLD).mul(exp(dot(c, c).mul(-4)).sub(0.018).max(0)).mul(power).mul(t.lamps).mul(26), 1);
  m.mrtNode = mrt({ velocity: vec4(0) });
  const mesh = many(new THREE.PlaneGeometry(2, 2), m, at.length / 4);
  Object.assign(mesh.userData, { spots, noCast: true });
  resort.group.add(mesh);
  resort.bulbs = mesh; // only seen while the lamps burn (update in src/resort.js)
}

export async function avenue(resort, basic, lamps) {
  const [bytes, points] = await Promise.all([bring('/resort/posts.bin', { optional: true }), lamps ?? bring('/data/baked/lamps.f32', { optional: true })]);
  if (bytes?.byteLength) posts(resort, basic, new Float32Array(bytes));
  if (points) stars(resort, basic, lamps ?? new Float32Array(points));
  chains(resort);
}
