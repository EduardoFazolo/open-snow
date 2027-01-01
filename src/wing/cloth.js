// The wings of the suit: cloth between his arms and his sides and between his legs, two layers filled with air, and the pack with the canopy on his back. Worked out from where his bones are in this picture,
// so it follows every reach of an arm; the air lifts it, fills it and shakes it. A thousand points on the page's side, no simulation: what a sheet does that is held on three sides is known beforehand.
// Only numbers here: the same runs in node (tests/cloth.test.js). What it looks like: src/wing/fabric.js. Where it is sewn: src/wing/suits.js.
import { Vector3 } from 'three';
import { AT, CHEST, PELVIS, FORE, SHIN } from '../motion/skeleton.js';
const { min, max, sin, cos, abs, sqrt, PI } = Math, clamp = (v, a, b) => min(max(v, a), b), soft = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v)), lerp = (a, b, t) => a + (b - a) * t;

/** Sheets of points, each n rows of m, in one list: what canopy and suit are both made of. seam: four numbers a point that never change (rib, metres to the rear edge, how far along, which kind of cloth), for src/wing/fabric.js. */
export class Sheets {
  constructor(sizes) {
    this.sizes = sizes; // [n, m, turned]: turned: its outer side looks the other way
    this.starts = [];
    let many = 0, corners = 0;
    for (const [n, m] of sizes) this.starts.push(many), (many += n * m), (corners += (n - 1) * (m - 1) * 6);
    this.count = many;
    this.position = new Float32Array(3 * many);
    this.was = new Float32Array(3 * many);
    this.normal = new Float32Array(3 * many);
    this.seam = new Float32Array(4 * many);
    this.index = new Uint16Array(corners);
    let o = 0;
    sizes.forEach(([n, m, turned], k) => {
      for (let i = 0; i + 1 < n; i++)
        for (let j = 0; j + 1 < m; j++) {
          const a = this.starts[k] + i * m + j, b = a + 1, c = a + m, d = c + 1;
          this.index.set(turned ? [a, b, c, b, d, c] : [a, c, b, b, c, d], o);
          o += 6;
        }
    });
  }
  put(o, x, y, z) {
    this.position[3 * o] = x;
    this.position[3 * o + 1] = y;
    this.position[3 * o + 2] = z;
  }
  sew(o, rib, edge, along, kind) {
    this.seam.set([rib, edge, along, kind], 4 * o);
  }
  /** Where every point looks, out of its neighbours. */
  light() {
    const P = this.position, N = this.normal;
    this.sizes.forEach(([n, m, turned], k) => {
      const s = this.starts[k], w = turned ? -1 : 1;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          // Where all of a row lie in one point (the armpit) the next row says how it lies.
          const r = i === 0 ? 1 : i, a = 3 * (s + max(r - 1, 0) * m + j), b = 3 * (s + min(r + 1, n - 1) * m + j), c = 3 * (s + r * m + max(j - 1, 0)), d = 3 * (s + r * m + min(j + 1, m - 1));
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
          const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = w / (sqrt(x * x + y * y + z * z) || 1), o = 3 * (s + i * m + j);
          N[o] = x * l;
          N[o + 1] = y * l;
          N[o + 2] = z * l;
        }
    });
  }
}
/** Kinds of cloth, the fourth number of `seam`: upper and lower layer of the arms' wings, both of the tail, the pack, and what the canopy has (src/wing/canopy.js). */
export const KIND = { top: 0, under: 1, tail: 2, pack: 3, cell: 4, lower: 5, inside: 6, line: 7 };

const ROWS = 15, COLS = 13, TAILROWS = 13, TAILCOLS = 13, PACK = [13, 18];
const v = () => new Vector3(), P = v(), Q = v(), N = v(), E = v(), F = v(), back = v();
const line = Array.from({ length: 4 }, v), rim = Array.from({ length: 5 }, v), lens = new Float64Array(5);
/** The point so far (0..1) along a line of a few points, by its length. */
const along = (points, many, t, out) => {
  let all = 0;
  for (let i = 1; i < many; i++) all += lens[i] = points[i].distanceTo(points[i - 1]);
  let left = clamp(t, 0, 1) * all, i = 1;
  while (i < many - 1 && left > lens[i]) left -= lens[i++];
  return out.lerpVectors(points[i - 1], points[i], lens[i] ? left / lens[i] : 0);
};

export class Suit {
  #fill = 0;
  #push = 0;
  #speed = 0;
  #time = 0;
  /** spec: src/wing/suits.js */
  constructor(spec) {
    this.spec = spec;
    this.sheets = new Sheets([[ROWS, COLS, false], [ROWS, COLS, true], [ROWS, COLS, true], [ROWS, COLS, false], [TAILROWS, TAILCOLS, false], [TAILROWS, TAILCOLS, true], [...PACK, false]]);
    const { sheets } = this, { arm, tail } = spec;
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < ROWS; i++)
        for (let j = 0; j < COLS; j++) {
          const s = i / (ROWS - 1), t = j / (COLS - 1), across = s * (1 - t) * arm.ribs;
          sheets.sew(sheets.starts[k] + i * COLS + j, across, (1 - s) * lerp(0.6, 0.98, t), s, k % 2 ? KIND.under : KIND.top);
        }
    for (let k = 4; k < 6; k++)
      for (let i = 0; i < TAILROWS; i++)
        for (let j = 0; j < TAILCOLS; j++) {
          const s = i / (TAILROWS - 1), t = j / (TAILCOLS - 1);
          sheets.sew(sheets.starts[k] + i * TAILCOLS + j, t * tail.ribs, (1 - s) * 0.75, s, k % 2 ? KIND.under : KIND.tail);
        }
    for (let i = 0; i < PACK[0]; i++) for (let j = 0; j < PACK[1]; j++) sheets.sew(sheets.starts[6] + i * PACK[1] + j, (j / (PACK[1] - 1)) * 4, 0.3, i / (PACK[0] - 1), KIND.pack);
  }
  /**
   * The cloth as it lies in this picture. world: the poses of his bones (figure.world). at: whatever point the numbers count from.
   * open 0..1: how far he has spread it; load: how many times his weight it carries; speed m/s; strain 0..1; empty: the canopy is out of its pack.
   */
  lay(world, at, { open = 0, load = 0, speed = 0, strain = 0, empty = 0 } = {}, dt = 0) {
    const { sheets, spec } = this;
    if (dt > 0) sheets.was.set(sheets.position);
    this.#time += dt;
    // The air fills it with a slap, and it swings after: a spring that goes over once.
    const goal = open * (0.55 + 0.45 * sqrt(clamp(load, 0, 2.5)));
    for (let left = min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = min(left, 1 / 120);
      this.#push += ((goal - this.#fill) * 520 - this.#push * 22) * h;
      this.#fill += this.#push * h;
    }
    if (!dt) (this.#fill = goal), (this.#push = 0);
    this.#speed += (speed - this.#speed) * (dt ? 1 - Math.exp(-6 * dt) : 1);
    const now = { fill: clamp(this.#fill, 0, 1.9), open: soft(open, 0, 1), shake: (0.0025 + 0.0075 * clamp(this.#speed / 50, 0, 1.4) ** 2 + 0.03 * strain) * open, time: this.#time, beat: 5.5 + this.#speed * 0.16 };
    back.set(-1, 0, 0).applyQuaternion(world[CHEST].q);
    for (let side = 0; side < 2; side++) this.#arm(world, at, side, now, spec.arm);
    this.#tail(world, at, now, spec.tail);
    this.#pack(world, at, empty);
    sheets.light();
    if (!dt) sheets.was.set(sheets.position);
  }
  #arm(world, at, side, { fill, open, shake, time, beat }, cut) {
    const { sheets } = this, k = 2 * side - 1, chest = world[CHEST], hips = world[PELVIS], fore = world[FORE + 2 * side], shin = world[SHIN + 2 * side];
    const put = (o, bone, x, y, z) => o.set(x, y, z).applyQuaternion(bone.q).add(bone.p).sub(at);
    // Along the sleeve: armpit, elbow, wrist. Along his side: ribs, hip, the outside of the leg.
    put(line[0], chest, -0.015, AT.shoulder[side].y - 0.05, k * (abs(AT.shoulder[side].z) - 0.05));
    put(line[1], fore, 0, 0.27, 0);
    put(line[2], fore, 0, 0.045, 0);
    put(rim[0], chest, -0.015, AT.shoulder[side].y - 0.07, k * (abs(AT.shoulder[side].z) - 0.06));
    put(rim[1], chest, -0.02, 0.1, k * 0.115);
    put(rim[2], hips, -0.02, -0.02, k * 0.13);
    put(rim[3], shin, 0, 0.42, k * 0.02);
    put(rim[4], shin, 0, 0.42 * (1 - cut.down), k * 0.02);
    const toArm = lerp(0.42, 1, open), toSide = lerp(0.24, 1, open), full = lerp(0.2, 1, open);
    // Which way is up for this wing: across both its edges, towards his back.
    E.copy(line[2]).sub(line[0]);
    F.copy(rim[4]).sub(rim[0]);
    N.crossVectors(E, F).multiplyScalar(-k);
    N.addScaledVector(back, 0.12).normalize();
    if (N.dot(back) < 0) N.addScaledVector(back, -2 * N.dot(back)).normalize();
    for (let i = 0; i < ROWS; i++)
      for (let j = 0; j < COLS; j++) {
        const s = i / (ROWS - 1), t = j / (COLS - 1), mid = 4 * t * (1 - t), r = s * (1 - cut.hollow * mid * s); // the rear edge is cut in
        along(line, 3, r * toArm, P);
        along(rim, 5, r * toSide, Q);
        P.lerp(Q, t);
        const rib = s * (1 - t) * cut.ribs, pinch = 1 - 0.3 * cos(PI * rib) ** 8 * mid;
        const free = Math.sqrt(mid) * soft(s, 0, 0.55), thick = cut.thick * full * (1 - 0.94 * s ** 5) * soft(s, -0.12, 0.3) * lerp(1, 1.25, t) * pinch * (0.75 + 0.25 * fill);
        const lift = cut.belly * fill * free * (0.55 + 0.45 * s);
        const flap = shake * s ** 3 * sqrt(mid) * (sin(time * beat * 6.283 - 5 * s + 4 * t + side * 1.7) + 0.6 * sin(time * beat * 9.7 - 9 * s - 6 * t + side));
        const o = sheets.starts[2 * side] + i * COLS + j, u = sheets.starts[2 * side + 1] + i * COLS + j, a = lift + flap + thick * 0.5, b = min(lift * 1.1 + flap - thick * 0.5, a - 0.002);
        sheets.put(o, P.x + N.x * a, P.y + N.y * a, P.z + N.z * a);
        sheets.put(u, P.x + N.x * b, P.y + N.y * b, P.z + N.z * b);
      }
  }
  #tail(world, at, { fill, open, shake, time, beat }, cut) {
    const { sheets } = this, hips = world[PELVIS], legs = [line, rim];
    const put = (o, bone, x, y, z) => o.set(x, y, z).applyQuaternion(bone.q).add(bone.p).sub(at);
    for (let side = 0; side < 2; side++) {
      const k = 2 * side - 1, l = legs[side];
      put(l[0], hips, -0.01, -0.03, k * 0.05);
      put(l[1], world[SHIN + 2 * side], 0, 0.42, -k * 0.015);
      put(l[2], world[SHIN + 2 * side], 0, 0.42 * (1 - cut.down), -k * 0.01);
    }
    N.set(-1, 0, 0).applyQuaternion(hips.q);
    E.copy(rim[2]).sub(line[2]);
    F.copy(line[2]).add(rim[2]).multiplyScalar(0.5).sub(line[0]);
    Q.crossVectors(F, E);
    if (Q.dot(N) < 0) Q.negate();
    N.multiplyScalar(0.15).add(Q).normalize();
    const reach = lerp(0.24, 1, open), full = lerp(0.3, 1, open);
    for (let i = 0; i < TAILROWS; i++)
      for (let j = 0; j < TAILCOLS; j++) {
        const s = i / (TAILROWS - 1), t = j / (TAILCOLS - 1), mid = 4 * t * (1 - t), r = s * (1 - cut.hollow * mid * s) * reach;
        along(line, 3, r, P);
        along(rim, 3, r, Q);
        P.lerp(Q, t);
        const pinch = 1 - 0.3 * cos(PI * t * cut.ribs) ** 8, thick = cut.thick * full * (1 - 0.94 * s ** 5) * pinch * lerp(1.15, 0.8, s), lift = cut.belly * fill * sqrt(mid) * s;
        const flap = shake * s ** 3 * sqrt(mid) * (sin(time * beat * 6.1 - 5 * s + 5 * t) + 0.6 * sin(time * beat * 10.3 - 8 * s - 7 * t));
        const a = lift + flap + thick * 0.5, b = min(lift * 1.1 + flap - thick * 0.5, a - 0.002), o = i * TAILCOLS + j;
        sheets.put(sheets.starts[4] + o, P.x + N.x * a, P.y + N.y * a, P.z + N.z * a);
        sheets.put(sheets.starts[5] + o, P.x + N.x * b, P.y + N.y * b, P.z + N.z * b);
      }
  }
  /** A flat box with round edges between shoulder blades and belt; half as thick once the canopy is out. */
  #pack(world, at, empty) {
    const { sheets } = this, [n, m] = PACK, chest = world[CHEST], deep = lerp(0.062, 0.03, empty), round = (c, p) => Math.sign(c) * abs(c) ** p;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = (i / (n - 1) - 0.5) * PI, b = (j / (m - 1)) * 2 * PI, ring = round(cos(a), 0.45);
        P.set(-0.135 - deep * (0.4 + ring * round(cos(b), 0.6)), 0.2 + 0.185 * round(sin(a), 0.5), ring * 0.125 * round(sin(b), 0.45) * (1 + 0.12 * sin(a)));
        P.applyQuaternion(chest.q).add(chest.p).sub(at);
        sheets.put(sheets.starts[6] + i * m + j, P.x, P.y, P.z);
      }
  }
}
