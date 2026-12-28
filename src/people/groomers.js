// The groomers: when everybody has gone home, tracked machines go up and down the runs with all their lamps on and lay the snow for tomorrow.
// `Work` is where they are, numbers only: each takes a stretch of a real run, drives it up and down, a machine's width further over each time, and turns
// on the spot at its ends. `Groomers` draws them: the machine itself nearby, its lamps as far as one sees, and the light they throw on the snow.
// By day there is nothing: no machine, no drawing, no work.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, cameraPosition, cross, dot, exp, float, fract, fwidth, length, luminance, max, min, mix, mrt, normalize, normalWorld, positionGeometry, positionWorld, pow, sin, smoothstep, step,   varying, vec2, vec3, vec4, uniform as ownUniform } from 'three/tsl';
import { uniform } from '../shared.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from '../resort/details.js';

const { sin: sn, cos: cs, atan2, hypot, min: least, max: most, abs: size, PI } = Math;
const REACH = 3200, // metres round the eye in which they work
  LEAVE = 4200, // from here on one starts again elsewhere
  LANE = 4.4, // what one way lays
  LONG = 420, // of one stretch
  STEEP = 0.42, // no machine without a rope up there
  BODY = 900; // from here on only its lamps are seen
const clamp = (v, a, b) => least(most(v, a), b), soft = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)), turned = (a, b) => a + atan2(sn(b - a), cs(b - a));

/** Are they out at this hour? They wait until the last skier is down. */
export const out = hour => hour > 17.7 || hour < 5.5;

export class Work {
  list = [];
  /** flow: the runs and the room on them (flow.js). many: how many machines. */
  constructor({ flow, height, rnd = Math.random, many = 7 }) {
    Object.assign(this, { flow, height, rnd, many });
    this.runs = flow.runs.filter(r => r.love > 0.2 && r.long > 260);
  }
  #o = {};
  #wide(l, s) {
    const o = this.flow.spot(l, s, this.#o);
    return size(o.fall) < STEEP ? o.left + o.right : 0;
  }
  /** A new stretch of a run for one machine, where nobody sees it come. */
  #send(m, eye, ok) {
    for (let k = 0; k < 6; k++) {
      const run = this.runs[Math.floor(this.rnd() * this.runs.length)], [a, b, c, d] = run.box;
      if (hypot(eye.x - clamp(eye.x, a, c), eye.z - clamp(eye.z, b, d)) > REACH) continue;
      const l = this.flow.line(run), end = (l.n - 1) * 5 - 20, s = 20 + this.rnd() * (end - 20), at = this.flow.spot(l, s, {});
      if (hypot(at.x - eye.x, at.z - eye.z) > REACH || at.left + at.right < 8 || size(at.fall) > STEEP || !ok(at.x, at.z)) continue;
      if (this.list.some(o => o !== m && o.alive && hypot(o.x - at.x, o.z - at.z) < 60)) continue;
      let from = s, to = s;
      while (from > 20 && s - from < LONG / 2 && this.#wide(l, from - 10) > 8) from -= 10;
      while (to < end && to - from < LONG && this.#wide(l, to + 10) > 8) to += 10;
      if (to - from < 120) continue;
      const way = this.rnd() < 0.5 ? 1 : -1;
      Object.assign(m, { alive: true, l, s, from, to, way, over: this.rnd() < 0.5 ? 1 : -1, off: (this.rnd() - 0.5) * (at.left + at.right - 6) + (at.right - at.left) / 2, v: 2.6, turn: 0, run: 0, lit: 0, yaw: null, x: at.x, z: at.z });
      m.goal = m.off;
      this.#place(m, 0);
      return;
    }
  }
  #place(m, dt) {
    const o = this.flow.spot(m.l, m.s, this.#o), wide = most(least(o.right, 13) - 2.6, 0), left = -most(least(o.left, 13) - 2.6, 0);
    m.left = left, m.right = wide;
    const was = m.off, goal = clamp(m.goal, left, wide);
    m.off += clamp(goal - m.off, -0.5 * dt, 0.5 * dt) * least(m.v, 1);
    m.x = o.x - o.dz * m.off, m.z = o.z + o.dx * m.off;
    const aside = dt && m.v > 0.3 ? (m.off - was) / dt / m.v : 0, dx = o.dx * m.way - o.dz * aside, dz = o.dz * m.way + o.dx * aside;
    return atan2(dx, -dz);
  }
  /** One step. eye: who looks; him: {x, z} of the rider, for whom they stop, or null. ok(x, z): may one appear there. */
  update(dt, eye, him, hour, ok) {
    const night = out(hour);
    while (night && this.list.length < this.many) this.list.push({ alive: false, kind: this.list.length });
    this.working = 0;
    for (const m of this.list) {
      if (m.alive && (hypot(m.x - eye.x, m.z - eye.z) > LEAVE || (!night && ok(m.x, m.z)))) m.alive = false;
      if (!m.alive) {
        if (night) this.#send(m, eye, ok);
        if (!m.alive) continue;
      }
      this.working++;
      m.lit = clamp(m.lit + dt / 2.5, 0, 1);
      if (m.turn > 0) {
        // Its tracks run against each other: it turns where it stands.
        const part = least(dt, m.turn);
        m.turn -= part;
        m.yaw += (part / 9) * PI * m.over;
        m.v = 0;
        if (m.turn <= 0) {
          m.way = -m.way;
          // the next lane; at the side of the run it goes back over the other way
          if (m.off + LANE * m.over > m.right + 1 || m.off + LANE * m.over < m.left - 1) m.over = -m.over;
          m.goal = clamp(m.off + LANE * m.over, m.left, m.right);
        }
        this.#stand(m);
        continue;
      }
      const left = m.way > 0 ? m.to - m.s : m.s - m.from;
      let goal = (m.way > 0 ? 3.4 : 2.5) * clamp(left / 5, 0.12, 1);
      if (him) {
        // Somebody in front of the blade: it stops and waits.
        const dx = him.x - m.x, dz = him.z - m.z, ahead = dx * sn(m.yaw ?? 0) - dz * cs(m.yaw ?? 0), side = dx * cs(m.yaw ?? 0) + dz * sn(m.yaw ?? 0);
        if (ahead > 0 && ahead < 17 && size(side) < 4.5) goal = 0;
      }
      m.v += clamp(goal - m.v, -2.2 * dt, 0.9 * dt);
      m.s += m.v * m.way * dt, m.run += m.v * dt;
      const yaw = this.#place(m, dt);
      m.yaw = m.yaw === null ? yaw : m.yaw + clamp(turned(m.yaw, yaw) - m.yaw, -0.5 * dt, 0.5 * dt);
      if (left < 0.5 && goal > 0) m.turn = 9;
      this.#stand(m);
    }
  }
  /** On the snow with all of its tracks: height and tilt from the ground under its four corners. */
  #stand(m) {
    const fx = sn(m.yaw), fz = -cs(m.yaw), h = (a, b) => this.height(m.x + fx * a - fz * b, m.z + fz * a + fx * b), a = h(2, 1.3), b = h(2, -1.3), c = h(-2, 1.3), d = h(-2, -1.3);
    m.y = (a + b + c + d) / 4, m.nose = (a + b - c - d) / 8, m.roll = (a + c - b - d) / 5.2;
  }
}

/* ---- the machine ---- metres, y up, -z ahead */
const RED = [0.43, 0.026, 0.016], COAL = [0.018, 0.02, 0.023], IRON = [0.07, 0.074, 0.08], ALLOY = [0.34, 0.35, 0.36], RUBBER = [0.024, 0.025, 0.027], PANE = [0.02, 0.028, 0.034];
const WHITE = [1, 0.95, 0.86], WARM = [1, 0.8, 0.55], AMBER = [1, 0.42, 0.04], TAIL = [1, 0.03, 0.015];
/** Where a lamp sits, which way it shines, its colour, its radius, how strong. The beacon has no way: it turns. */
const LAMPS = [
  ...[-0.92, -0.55, 0.55, 0.92].map(x => [[x, 2.98, -1.86], [x * 0.12, -0.2, -1], WHITE, 0.1, 1]),
  ...[-0.86, 0.86].map(x => [[x, 1.36, -2.46], [0, -0.09, -1], WARM, 0.09, 0.8]),
  ...[-0.8, 0.8].map(x => [[x, 2.98, 0.52], [x * 0.2, -0.34, 1], WHITE, 0.095, 0.75]),
  ...[-1.1, 1.1].map(x => [[x, 1.5, 2.34], [0, 0, 1], TAIL, 0.05, 0.02]),
  [[0, 3.13, -0.5], [0, 0, 0], AMBER, 0.08, 0.5],
];
const part = (g, rgb, kind = 0) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'along'].includes(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count, along = g.attributes.along?.array, a = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) (a[2 * i] = kind), (a[2 * i + 1] = along?.[i] ?? 0);
  g.deleteAttribute('along');
  g.setAttribute('part', new THREE.BufferAttribute(a, 2));
  return paint(g, rgb);
};
const box = (w, h, d, x, y, z, rgb, kind) => part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), rgb, kind);
/** A side view [z, y], drawn out to a width; bevel rounds its edges. */
const slab = (side, w, x, rgb, kind, bevel = 0.03) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(side.map(p => new THREE.Vector2(...p))), { depth: w - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, steps: 1 });
  return part(g.rotateY(-PI / 2).translate(x + w / 2 - bevel, 0, 0), rgb, kind);
};
const rod = (r, a, b, rgb, n = 8) => {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), n);
  return part(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2), rgb);
};
/** A band round front and rear wheel, with how far along it every point lies, so that it can run. */
function band(x, w) {
  const pts = [], arc = (z, y, r, a, b, n) => { for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n; pts.push([z + r * sn(t), y - r * cs(t)]); } };
  arc(1.95, 0.6, 0.52, 0.15, PI, 9), arc(-2.2, 0.5, 0.44, PI, 2 * PI - 0.2, 9), arc(-1.7, 0.36, 0.36, -0.1, 0.1, 1);
  const P = [], N = [], along = [];
  let s = 0;
  pts.forEach(([z, y], i) => {
    const [z2, y2] = pts[(i + 1) % pts.length], d = hypot(z2 - z, y2 - y), n = [0, -(z2 - z) / d, (y2 - y) / d], L = x - w / 2, R = x + w / 2, quad = [[L, y, z, s], [R, y, z, s], [R, y2, z2, s + d], [L, y, z, s], [R, y2, z2, s + d], [L, y2, z2, s + d]];
    for (const [a, b, c, u] of quad) P.push(a, b, c), N.push(...n), along.push(u);
    // its edge, as thick as a hand
    for (const [e, o] of [[L, -1], [R, 1]]) for (const [a, b, u, k] of [[y, z, s, 0], [y2, z2, s + d, 0], [y2, z2, s + d, 1], [y, z, s, 0], [y2, z2, s + d, 1], [y, z, s, 1]]) P.push(e, a - n[1] * 0.07 * k, b - n[2] * 0.07 * k), N.push(o, 0, 0), along.push(u);
    s += d;
  });
  const g = new THREE.BufferGeometry();
  for (const [k, a, c] of [['position', P, 3], ['normal', N, 3], ['along', along, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, c));
  return part(g, RUBBER, 1);
}
function machine() {
  const both = f => [-1, 1].flatMap(f), wheel = (r, w, x, y, z, rgb) => part(new THREE.CylinderGeometry(r, r, w, 18).rotateZ(PI / 2).translate(x, y, z), rgb);
  return mergeGeometries([
    ...both(k => [
      band(1.32 * k, 1.5),
      ...[-1.35, -0.6, 0.15, 0.9].flatMap(z => [wheel(0.36, 0.42, 1.32 * k, 0.45, z, COAL), wheel(0.19, 0.44, 1.32 * k, 0.45, z, ALLOY)]),
      box(0.2, 0.74, 3.9, 1.18 * k, 0.47, -0.1, COAL),
      wheel(0.4, 0.42, 1.32 * k, 0.5, -2.2, COAL), wheel(0.2, 0.44, 1.32 * k, 0.5, -2.2, ALLOY), wheel(0.46, 0.4, 1.32 * k, 0.6, 1.95, IRON), wheel(0.24, 0.43, 1.32 * k, 0.6, 1.95, ALLOY),
      // over the tracks: the red sides with their dark edge
      slab([[-2.3, 1.12], [-2.15, 1.34], [2.35, 1.4], [2.5, 1.24], [2.35, 1.14]], 1.05, 1.18 * k, RED),
      box(1.0, 0.05, 1.1, 1.2 * k, 1.44, 1.4, COAL),
      // posts of the cab, mirrors, handrails
      rod(0.045, [1.06 * k, 1.62, -2.34], [0.98 * k, 2.72, -1.72], COAL), rod(0.04, [1.1 * k, 1.6, -0.95], [1.02 * k, 2.74, -0.95], COAL), rod(0.05, [1.08 * k, 1.6, 0.28], [1.0 * k, 2.74, 0.22], COAL),
      rod(0.02, [1.05 * k, 2.4, -1.98], [1.5 * k, 2.36, -2.1], COAL), box(0.2, 0.42, 0.07, 1.55 * k, 2.2, -2.1, COAL),
      rod(0.022, [1.62 * k, 1.42, 0.5], [1.62 * k, 2.0, 0.5], IRON), rod(0.022, [1.62 * k, 1.42, 2.2], [1.62 * k, 2.0, 2.2], IRON), rod(0.022, [1.62 * k, 2.0, 0.5], [1.62 * k, 2.0, 2.2], IRON),
      // arms to the blade and the tiller
      rod(0.085, [0.62 * k, 0.72, -2.1], [0.95 * k, 0.42, -3.75], IRON), rod(0.05, [0.45 * k, 1.05, -2.3], [0.6 * k, 0.86, -3.7], ALLOY), rod(0.08, [0.55 * k, 0.85, 2.3], [0.7 * k, 0.6, 3.5], IRON), rod(0.05, [0.4 * k, 1.25, 2.4], [0.5 * k, 0.78, 3.55], ALLOY),
      // the wings of the blade reach forward
      slab([[-4.02, 0.06], [-3.88, 0.1], [-3.92, 0.6], [-4.08, 1.0], [-4.24, 1.04], [-4.0, 0.55]], 0.62, 0, RED, 0, 0.015).rotateY(0.62 * k).translate(2.25 * k + 2.42 * k, 0, 0.62),
      box(0.05, 0.62, 1.0, 2.62 * k, 0.42, 3.95, RED),
    ]),
    box(1.2, 0.56, 4.5, 0, 0.72, 0.05, COAL),
    slab([[-2.42, 1.05], [-2.52, 1.38], [-2.4, 1.62], [0.36, 1.62], [0.36, 1.05]], 2.2, 0, RED),
    slab([[-2.36, 1.62], [-1.74, 2.74], [0.24, 2.76], [0.32, 1.62]], 2.06, 0, PANE, 2, 0.02),
    slab([[-1.98, 2.72], [-1.8, 2.86], [0.3, 2.88], [0.4, 2.74]], 2.24, 0, RED),
    box(2.1, 0.07, 0.07, 0, 2.93, -1.74, COAL), box(1.8, 0.06, 0.07, 0, 2.93, 0.44, COAL), ...LAMPS.slice(0, 8).map(([[x, y, z], d]) => box(0.21, 0.17, 0.12, x, y, z - Math.sign(d[2]) * 0.075, COAL)),
    part(new THREE.CylinderGeometry(0.07, 0.085, 0.16, 12).translate(0, 2.97, -0.5), AMBER.map(v => v * 0.5)),
    // the engine, its grilles, the pipe
    slab([[0.42, 1.3], [0.42, 2.02], [1.6, 1.94], [2.3, 1.7], [2.36, 1.3]], 1.7, 0, RED), box(1.72, 0.3, 0.8, 0, 1.68, 1.02, COAL), box(1.2, 0.03, 0.9, 0, 1.99, 0.98, COAL),
    rod(0.07, [0.62, 1.9, 0.62], [0.62, 2.95, 0.62], ALLOY, 12),
    // blade, tiller, the smooth mat behind it
    slab([[-3.78, 0.05], [-3.62, 0.06], [-3.66, 0.6], [-3.82, 1.02], [-4.0, 1.1], [-3.82, 0.58]], 3.7, 0, RED, 0, 0.015), box(3.72, 0.13, 0.05, 0, 0.08, -3.81, ALLOY), box(3.5, 0.1, 0.16, 0, 0.62, -3.58, IRON),
    slab([[3.42, 0.24], [3.48, 0.7], [3.8, 0.82], [4.2, 0.66], [4.34, 0.24]], 5.1, 0, COAL), box(5.0, 0.05, 0.3, 0, 0.8, 3.82, RED),
    slab([[4.28, 0.36], [4.3, 0.42], [5.05, 0.09], [5.05, 0.04]], 5.0, 0, RUBBER, 0, 0),
  ]);
}

export class Groomers {
  meshes = [];
  constructor({ terrain, ground, flow, rnd, many = 7 }) {
    this.terrain = terrain;
    this.work = new Work({ flow, height: (x, z) => ground.height(x, z), rnd, many });
    const body = machine(), sheet = this.#sheet(), dots = this.#dots(), [m, l, d] = this.#materials();
    this.drawn = Array.from({ length: many }, (_, i) => {
      const own = { place: new THREE.Matrix4(), was: new THREE.Matrix4(), run: 0, lit: 0, phase: i * 1.7 }, one = (g, mat, order) => {
        const o = new THREE.Mesh(g, mat);
        Object.assign(o, { frustumCulled: false, matrixAutoUpdate: false, visible: false, renderOrder: order });
        Object.assign(o.userData, own, { own, noCast: true });
        this.meshes.push(o);
        return o;
      };
      return { own, body: one(body, m, 0), light: one(sheet, l, 1), lamps: one(dots, d, 3) };
    });
  }
  /** The snow round the machine, in its own directions: close steps near it, wide ones far ahead. */
  #sheet() {
    const g = new THREE.PlaneGeometry(1, 1, 26, 52), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = 2 * p.getX(i), v = p.getY(i) + 0.5;
      p.setXYZ(i, 24 * u * (0.45 + 0.55 * size(u)), 0, 22 - 82 * v);
    }
    g.computeBoundingSphere();
    return g;
  }
  #dots() {
    const g = new THREE.BufferGeometry(), at = [], way = [], tint = [], corner = [], idx = [];
    LAMPS.forEach(([p, d, c, r, k], i) => {
      const n = hypot(...d) || 1;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) at.push(...p), way.push(...d.map(a => a / n)), tint.push(...c.map(a => a * k)), corner.push(u, v, r);
      idx.push(...[0, 1, 2, 0, 2, 3].map(k => k + 4 * i));
    });
    for (const [k, a] of [['position', at], ['way', way], ['tint', tint], ['corner', corner]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
    return g.setIndex(idx);
  }
  #materials() {
    const t = this.terrain, each = (v, k) => ownUniform(v).onObjectUpdate(({ object }, u) => (typeof v === 'number' ? object.userData.own[k] : void u.value.copy(object.userData.own[k]))),
      place = each(new THREE.Matrix4(), 'place'), was = each(new THREE.Matrix4(), 'was'), run = each(0, 'run'), lit = each(0, 'lit'), phase = each(0, 'phase');
    this.time = uniform(0);

    const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide }), about = attribute('part', 'vec2'), isBand = step(abs(about.x.sub(1)), 0.5), isPane = step(1.5, about.x), n = normalize(normalWorld);
    // The band runs: alloy bars across the rubber, a hand's width apart, melted into one tone where they are finer than the picture.
    const u = about.y.add(run).div(0.19), bars = mix(step(0.68, fract(u)), 0.32, smoothstep(0.25, 0.7, fwidth(about.y.div(0.19)))), base = mix(attribute('finish', 'vec3'), vec3(0.2, 0.205, 0.21), bars.mul(isBand));
    // Its own lamps shine back from the snow all round it, so its underside and its ends are never black.
    const own = vec3(0.9, 0.86, 0.78).mul(lit).mul(t.lamps).mul(n.y.mul(-0.6).add(0.5).max(0.03)).mul(smoothstep(2.6, 0.1, positionGeometry.y)).mul(smoothstep(1.4, 4.2, abs(positionGeometry.z)).mul(0.36).add(0.04));
    m.colorNode = t.shade(base, n, positionWorld, t.skyAt(normalize(vec3(n.x, n.y.max(0.12), n.z))).mul(isPane).mul(0.35).add(base.mul(own)).add(vec3(1, 0.62, 0.3).mul(isPane).mul(t.lamps).mul(lit).mul(smoothstep(2.7, 1.6, positionGeometry.y)).mul(0.016)));
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld, varying(was.mul(vec4(positionGeometry, 1)).xyz)) });

    // Light on the snow. It multiplies what is there, so every rib and lump under it stays, only brighter: how many times brighter is lamp light over night light.
    const l = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    l.transparent = true;
    const flat = place.mul(vec4(positionGeometry, 1)).xyz, wp = vec3(flat.x, t.groundAt(flat.xz).add(length(positionGeometry.xz).mul(0.012).add(0.05)), flat.z), q = varying(positionGeometry.xz); // a little over the snow, more where its steps are wide: hollows and humps between them would cut holes into the light
    l.positionNode = wp.sub(wp.sub(cameraPosition).mul(0.006));
    const beam = (z0, way, wide, reach, height) => {
      // a lamp at z0, `height` over the snow: narrower across than it reaches, weaker with the square of the way, and flatter on the snow the further it goes
      const z = q.y.sub(z0).mul(way), d = length(vec2(q.x, z)), a = atan(q.x, z.max(0.01));
      return exp(a.mul(a).div(-wide * wide)).mul(smoothstep(0.5, 4.5, z)).div(d.mul(d).div(reach * reach).add(1)).mul(float(height).div(length(vec2(d, height)))).mul(smoothstep(reach * 5.4, reach * 2.6, d));
    };
    const under = smoothstep(1.9, 2.7, abs(q.x)).max(smoothstep(4.0, 5.4, abs(q.y))), light = beam(-1.8, -1, 0.52, 11, 3).mul(3.2).add(beam(0.5, 1, 0.75, 6, 3).mul(1.5)).add(exp(dot(q, q).div(-60)).mul(0.1)).mul(under);
    const night = luminance(t.skyLight(vec3(0, 1, 0))).add(luminance(t.sunColor).mul(t.sunDir.y.max(0))).max(0.0005);
    // Under the machine the sky is hidden. (outputNode, because a colour may not be less than nothing.)
    const hidden = smoothstep(3.1, 1.5, abs(q.x)).mul(smoothstep(5.4, 3.2, abs(q.y))).mul(0.62);
    l.outputNode = vec4(vec3(1, 0.9, 0.74).mul(light).mul(t.lamps).mul(1.5).mul(lit).div(night).mul(exp(length(positionWorld.sub(cameraPosition)).div(-7000))).sub(hidden), 1);
    l.mrtNode = mrt({ velocity: vec4(0) });

    // The lamps: discs that never get smaller than a pixel, only fainter, and strong only for whom they shine at.
    const d = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending }), corner = attribute('corner', 'vec3'), way = attribute('way', 'vec3');
    const at = place.mul(vec4(positionGeometry, 1)).xyz.toVar(), to = cameraPosition.sub(at).toVar(), far = length(to).toVar(), eye = to.div(far).toVar(), shines = place.mul(vec4(way, 0)).xyz, turns = step(dot(way, way), 0.5),
      px = far.mul(length(t.pixR)), r = max(corner.z, px.mul(1.15)).toVar(), right = normalize(cross(vec3(0, 1, 0), eye)), up = cross(eye, right),
      facing = max(dot(shines, eye), 0), swing = pow(max(sin(this.time.mul(6.5).add(phase).add(atan(eye.x, eye.z))), 0), 14).mul(1.6).add(0.05);
    d.positionNode = at.add(right.mul(corner.x).add(up.mul(corner.y)).mul(r.mul(1.5))).add(eye.mul(min(0.3, far.mul(0.1))));
    const how = mix(facing.pow(3).add(0.012), swing, turns).mul(corner.z.div(r).pow(2)).mul(3400).min(60).mul(t.lamps).mul(lit).mul(exp(far.div(-7000)));
    d.colorNode = vec4(varying(attribute('tint', 'vec3').mul(how)).mul(smoothstep(1, 0.35, length(varying(corner.xy)))), 1);
    d.mrtNode = mrt({ velocity: vec4(0) });
    return [m, l, d];
  }
  /** sees(x, y, z, r): is such a ball in the picture. hides(x, y, z): is a mountain in front of it. */
  update(dt, eye, him, hour, sees, hides) {
    if (!out(hour) && !this.work.list.some(m => m.alive)) return this.hide();
    this.shown = true;
    this.time.value = (this.time.value + dt) % 1000;
    this.work.update(dt, eye, him, hour, (x, z) => { const y = this.work.height(x, z) + 2; return !sees(x, y, z, 30) || hides(x, y, z); });
    this.drawn.forEach(({ own, body, light, lamps }, i) => {
      const m = this.work.list[i], far = m?.alive ? hypot(m.x - eye.x, m.z - eye.z) : 1e9, seen = m?.alive && sees(m.x, m.y + 1.5, m.z, 5), lights = m?.alive && (seen || sees(m.x, m.y, m.z, 60));
      if (!m?.alive) return void ((body.visible = light.visible = lamps.visible = false), (own.fresh = true));
      if (dt) own.was.copy(own.place);
      const f = [sn(m.yaw), m.nose, -cs(m.yaw)], fl = hypot(...f), r = [cs(m.yaw), m.roll, sn(m.yaw)], F = new THREE.Vector3(...f).divideScalar(fl), U = new THREE.Vector3(...r).cross(F).normalize(), R = F.clone().cross(U);
      own.place.makeBasis(R, U, F.negate()).setPosition(m.x, m.y - 0.03, m.z);
      if (own.fresh !== false) own.was.copy(own.place), (own.fresh = false);
      own.run = m.run % 190, own.lit = m.lit;
      body.visible = seen && far < BODY, lamps.visible = seen, light.visible = lights && far < REACH;
      body.matrix.copy(own.place), (body.matrixWorldNeedsUpdate = true);
    });
  }
  /** Two pictures without a step between them: nothing has moved. */
  rest() {
    if (this.shown) for (const { own } of this.drawn) own.was.copy(own.place);
  }
  hide() {
    if (!this.shown) return;
    this.shown = false;
    for (const o of this.meshes) o.visible = false;
  }
  /** Somebody at p runs into one: push(nx, nz, depth) puts him out again. */
  meet(p, push) {
    if (!this.shown) return;
    for (const m of this.work.list) {
      if (!m.alive) continue;
      const dx = p.x - m.x, dz = p.z - m.z;
      if (dx * dx + dz * dz > 49 || p.y > m.y + 3.1) continue;
      const fx = sn(m.yaw), fz = -cs(m.yaw), ahead = dx * fx + dz * fz, side = -dx * fz + dz * fx, mid = 0.45, L = 4.85 - size(ahead + mid), W = 2.75 - size(side);
      if (L <= 0 || W <= 0) continue;
      if (L < W) push(fx * Math.sign(ahead + mid), fz * Math.sign(ahead + mid), L);
      else push(-fz * Math.sign(side), fx * Math.sign(side), W);
    }
  }
}
