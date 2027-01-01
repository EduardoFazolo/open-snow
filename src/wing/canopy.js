// The canopy: a wing of cloth in cells, its lines, the little chute that pulls it out and the sheet that slides down the lines and keeps it from opening too hard. How it flies is in flight.js;
// here is only what it looks like at every moment: it streams out behind him as a bundle, blooms from the middle to the tips, breathes, bends its rear edge with the toggles, and once he
// stands it falls behind him on to the snow and he gathers it in. Only numbers, so it runs in node too (tests/cloth.test.js). Cloth and colour: src/wing/fabric.js, sizes: src/wing/suits.js.
import { Vector3, Quaternion } from 'three';
import { AT, CHEST, HAND } from '../motion/skeleton.js';
import { framed } from './pose.js';
import { Sheets, KIND } from './cloth.js';
const { min, max, sin, cos, abs, exp, PI, sqrt } = Math, clamp = (v, a, b) => min(max(v, a), b), soft = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v)), lerp = (a, b, t) => a + (b - a) * t;
const v = () => new Vector3(), UP = new Vector3(0, 1, 0);
const TOP = 10, LOW = 6, EACH = 4, CAP = [5, 11], SLIDE = [3, 7], ROWS = [0.05, 0.32, 0.6, 0.86]; // where along the wing its lines are sewn on
export const FALLS = 1.25, GONE = 2.7; // s after he stands: it lies on the snow, it is in its pack again
const FAT = c => 2.6 * (0.2969 * sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4); // the shape of any wing, half a thickness of 1 at its fattest

const o = v(), U = v(), F = v(), R = v(), A = v(), radial = v(), p = v(), stream = v(), q = new Quaternion(), tip = new Quaternion();
export class Canopy {
  stage = 'packed'; // 'out', 'falls'
  time = 0; // s in this stage
  #frame = new Quaternion();
  #fresh = true;
  #harness = v();
  #down = v();
  #clock = 0;
  #side = 1;
  #seed = 0;
  constructor(spec) {
    this.spec = spec;
    const { cells, chord } = spec, cols = (this.cols = cells * EACH + 1);
    this.sheets = new Sheets([[TOP, cols, false], [LOW, cols, true], [...CAP, false], [...SLIDE, false]]);
    const { sheets } = this, { starts } = sheets;
    for (let i = 0; i < TOP; i++) for (let j = 0; j < cols; j++) sheets.sew(starts[0] + i * cols + j, j / EACH, (1 - this.#chord(i, TOP)) * chord, this.#chord(i, TOP), KIND.cell);
    for (let i = 0; i < LOW; i++) for (let j = 0; j < cols; j++) sheets.sew(starts[1] + i * cols + j, j / EACH, (1 - i / (LOW - 1)) * chord, i / (LOW - 1), KIND.lower);
    for (const [k, [n, m]] of [[2, CAP], [3, SLIDE]]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) sheets.sew(starts[k] + i * m + j, j, 0.5, i / (n - 1), k === 2 ? KIND.inside : KIND.pack);
    // Every line is its two ends: from, to, how thick (m).
    this.many = (cells + 1) * ROWS.length + 4 + 2 + 2 + 1;
    this.lines = { from: new Float32Array(3 * this.many), to: new Float32Array(3 * this.many), wide: new Float32Array(this.many) };
  }
  #chord(i, n) {
    return (i / (n - 1)) ** 1.7; // finer where the nose is round
  }
  get seen() {
    return this.stage !== 'packed';
  }
  /** How far it is out of its pack: 0 folded away, 1 all of it. */
  get out() {
    return this.stage === 'packed' ? 0 : this.stage === 'out' ? 1 : 1 - soft(this.time, 1.9, GONE);
  }
  throw() {
    this.stage = 'out';
    this.time = 0;
    this.#fresh = true;
    this.#side = (this.#seed = (this.#seed * 7 + 3) % 11) % 2 ? 1 : -1;
  }
  /** He stands (or lies): nothing holds it up any more. */
  drop() {
    if (this.stage !== 'out') return;
    this.stage = 'falls';
    this.time = 0;
  }
  pack() {
    this.stage = 'packed';
  }
  /** One picture. world: his bones, at: what the numbers count from, f: the flight (flight.js), ground: height(x, z) of the snow. */
  lay(world, at, f, ground, dt) {
    if (this.stage === 'packed') return;
    this.time += dt;
    this.#clock += dt;
    if (this.stage === 'falls' && this.time >= GONE) return this.pack();
    const { spec, sheets, cols } = this, { chord, cells } = spec, falls = this.stage === 'falls', t = falls ? this.time : 0, chest = world[CHEST];
    const first = this.#fresh;
    if (!first && dt > 0) sheets.was.set(sheets.position);
    o.set(-0.05, AT.neck.y - 0.05, 0).applyQuaternion(chest.q).add(chest.p).sub(at);
    if (!falls) {
      framed(f.heading, PI / 2 + 0.75 * f.pitch + 0.1 * f.flare, f.bank * 1.05, q);
      first ? this.#frame.copy(q) : this.#frame.slerp(q, 1 - exp(-9 * dt));
      this.#harness.copy(o).add(at);
      this.#down.copy(f.vel);
    }
    const open = falls ? 1 : f.open, late = falls ? 9 : f.after;
    F.set(1, 0, 0).applyQuaternion(this.#frame);
    U.set(0, 1, 0).applyQuaternion(this.#frame);
    R.set(0, 0, 1).applyQuaternion(this.#frame);
    const paid = soft(open, 0.02, 0.42), wide = max(0.05, soft(open, 0.34, 0.97) ** 1.25) * (1 + (open >= 1 ? 0.045 * exp(-2.6 * late) * cos(9 * late) : 0)), deep = lerp(0.4, 1, soft(open, 0.3, 0.85)), torn = 1 - soft(open, 0.55, 1);
    if (!falls && open < 1) {
      // First it streams out behind him; as it fills he swings down under it.
      stream.copy(f.vel).negate().normalize();
      U.lerp(stream, 1 - soft(open, 0.3, 0.95)).normalize();
      F.addScaledVector(U, -F.dot(U)).normalize();
      R.crossVectors(F, U).normalize();
    }
    let limp = 0, gather = 0;
    if (falls) {
      // It loses its air and goes over backwards, a little to one side, first slowly.
      limp = soft(t, 0, 0.9);
      const over = 1.5 * soft(t, 0.05, FALLS) ** 1.3;
      tip.setFromAxisAngle(A.copy(R).addScaledVector(F, 0.35 * this.#side).normalize(), over);
      U.applyQuaternion(tip);
      F.applyQuaternion(tip);
      gather = soft(t, 1.15, GONE - 0.1);
      p.copy(this.#harness).sub(at); // it comes down where he was when he stood, and goes with him as he takes it in
      p.lerp(o, soft(t, 0.3, 1.6));
    } else p.copy(o);
    const from = A.copy(p), L = spec.lines * paid * (1 - 0.18 * limp), arch = (spec.span / 2 / spec.lines) * wide, air = lerp(0.25, 1, soft(open, 0.45, 1)) * (1 - 0.85 * limp), time = this.#clock;
    const pull = f.hand.bank.v, free = 1 - max(torn, limp);
    const put = (index, u, c, h, low) => {
      const a = u * arch, j = u * cells * 0.5 + cells * 0.5, cell = abs(sin(PI * j));
      radial.copy(U).multiplyScalar(cos(a)).addScaledVector(R, sin(a));
      // The rear edge comes down where a toggle is pulled.
      const rear = max(0, (c - 0.68) / 0.32) ** 2, brake = rear * free * (0.85 * f.flare + 0.6 * clamp(pull * u * 1.4, 0, 1) + 0.03 * sin(time * 17 + 9 * u));
      let out = L + (h * spec.thick * chord + cell * (low ? 0.035 : 0.13) * (1 - c * 0.6)) * air - 0.55 * brake;
      out += (torn * 0.42 + limp * 0.16) * (sin(9 * u + 5 * c + time * 23 * torn) + 0.7 * sin(17 * u - 11 * c + 2 + time * 31 * torn)) * (0.35 + 0.65 * abs(u)); // while it fills, and lying down, it is a crumpled cloth
      out += air * free * 0.012 * sin(time * 26 + 6 * c + 21 * u) * c; // alive, always
      p.copy(from).addScaledVector(radial, out).addScaledVector(F, chord * deep * (0.34 - c) - 0.18 * brake);
      if (falls) this.#settle(at, ground, u, c, limp);
      if (gather) p.lerp(o, clamp(gather * 1.5 - 0.5 * abs(u), 0, 1));
      sheets.put(index, p.x, p.y, p.z);
    };
    const { starts } = sheets;
    for (let i = 0; i < TOP; i++) for (let j = 0, c = this.#chord(i, TOP); j < cols; j++) put(starts[0] + i * cols + j, (2 * j) / (cols - 1) - 1, c, FAT(c) * 1.35 + 0.05 * sin(PI * c), false);
    for (let i = 0; i < LOW; i++) for (let j = 0, c = i / (LOW - 1); j < cols; j++) put(starts[1] + i * cols + j, (2 * j) / (cols - 1) - 1, c, i ? -FAT(c) * 0.28 : 0, true);
    this.#small(world, at, from, { open, late, paid, limp, gather, L, stream: f.vel, falls }, time);
    this.#strings(world, at, from, { paid, open, gather, falls });
    sheets.light();
    if (first || !dt) sheets.was.set(sheets.position);
    this.#fresh = false;
  }
  #settle(at, ground, u, c, limp) {
    // On the snow: it lies as it fell, in soft folds.
    const y = (ground ? ground.height(p.x + at.x, p.z + at.z) : -1e9) - at.y + 0.05 + 0.1 * limp * (1 + sin(13 * u + 4 * c)) * (0.5 + 0.5 * sin(7 * c - 5 * u));
    p.y = p.y < y ? y : lerp(p.y, y, ground ? soft(this.time, 0.55, FALLS) : 0);
  }
  /** The little chute at its line, and the sheet between the lines. */
  #small(world, at, from, { open, late, paid, limp, gather, L, stream: vel, falls }, time) {
    const { sheets } = this, { starts } = sheets, [n, m] = CAP, far = lerp(0.6, 1, paid) * (open < 0.02 ? 0.3 : 1);
    // It pulls behind the middle of the wing, or, before there is one, behind him.
    stream.copy(vel).negate().normalize().lerp(UP, 0.12).normalize();
    p.copy(from).addScaledVector(U, L + 0.35 * soft(open, 0.4, 1)).addScaledVector(F, -this.spec.chord * 0.2 * soft(open, 0.4, 1));
    if (falls) this.#settle(at, null, 0, 0, limp);
    this.cap = (this.cap ??= v()).copy(p);
    this.end = (this.end ??= v()).copy(p).addScaledVector(stream, 1.7 * far * (1 - limp * 0.6));
    this.end.y += 0.08 * sin(time * 9);
    if (falls) this.end.y -= 0.9 * limp;
    if (gather) this.end.lerp(o, gather), this.cap.lerp(o, gather);
    A.crossVectors(stream, F).normalize(); // `from` is not needed any more
    radial.crossVectors(A, stream).normalize();
    const size = 0.36 * (1 - 0.5 * limp) * (1 - gather);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = (i / (n - 1)) * 1.75, b = (j / (m - 1)) * 2 * PI, r = size * sin(a) * (1 + 0.06 * sin(b * 4 + time * 31));
        p.copy(this.end).addScaledVector(stream, size * (cos(a) * 0.75 + 0.35)).addScaledVector(A, r * cos(b)).addScaledVector(radial, r * sin(b));
        sheets.put(starts[2] + i * m + j, p.x, p.y, p.z);
      }
    // The sheet holds the lines together while the wing blooms, then the air pushes it down to just over his head.
    const chest = world[CHEST], [sn, sm] = SLIDE, part = lerp(0.93, 0.13, soft(falls ? 9 : open * 0.85 + late, 0.6, 1.9)), wide = lerp(0.34, 0.42, part);
    p.set(-0.05, AT.neck.y - 0.05, 0).applyQuaternion(chest.q).add(chest.p).sub(at);
    from = this.mid = (this.mid ??= v()).copy(p).addScaledVector(U, max(0.75, L * part));
    for (let i = 0; i < sn; i++)
      for (let j = 0; j < sm; j++) {
        const x = i / (sn - 1) - 0.5, z = j / (sm - 1) - 0.5, up = 0.09 * (1 - 4 * z * z) + 0.02 * sin(time * 29 + 7 * z + 5 * x);
        p.copy(from).addScaledVector(U, up).addScaledVector(F, x * 0.42).addScaledVector(R, z * 2 * wide);
        if (falls) p.lerp(o, soft(this.time, 0, 0.55)); // without air it slides down to his collar at once, or it hangs before his back like a board
        sheets.put(starts[3] + i * sm + j, p.x, p.y, p.z);
      }
  }
  #strings(world, at, _, { paid, open, gather, falls }) {
    const { sheets, lines, cols, spec } = this, { starts, position: P } = sheets, chest = world[CHEST];
    let k = 0;
    const line = (a, x, y, z, wide) => {
      a.toArray(lines.from, 3 * k);
      lines.to[3 * k] = x;
      lines.to[3 * k + 1] = y;
      lines.to[3 * k + 2] = z;
      lines.wide[k++] = wide;
    }, thin = gather > 0.85 || paid < 0.05 ? 0 : 0.0022;
    for (let side = 0; side < 2; side++) {
      const s = 2 * side - 1;
      // The strap from his shoulder, then the lines from its end, each to its seam.
      p.set(-0.04, AT.shoulder[side].y + 0.06, s * 0.13).applyQuaternion(chest.q).add(chest.p).sub(at);
      const link = radial.copy(p).addScaledVector(U, 0.5 * paid).addScaledVector(R, s * 0.07);
      if (falls && gather) link.lerp(o, gather);
      line(p, link.x, link.y, link.z, gather > 0.85 ? 0 : 0.026);
      const half = (spec.cells + 1) / 2;
      for (let i = 0; i < half; i++)
        for (const c of ROWS) {
          const col = (side ? spec.cells - i : i) * EACH, row = c * (LOW - 1), r = Math.floor(row), w = row - r, a = 3 * (starts[1] + r * cols + col), b = a + 3 * cols;
          line(link, lerp(P[a], P[b], w), lerp(P[a + 1], P[b + 1], w), lerp(P[a + 2], P[b + 2], w), thin);
        }
      // The toggles in his hands, up through the ring at the strap to the rear edge.
      const hand = world[HAND + side];
      p.set(0, -0.08, 0).applyQuaternion(hand.q).add(hand.p).sub(at);
      const on = !falls && open > 0.6;
      if (on) {
        // The loop he holds, then the line it hangs on.
        A.copy(link).sub(p);
        A.multiplyScalar(min(0.11 / (A.length() || 1), 1)).add(p);
        line(p, A.x, A.y, A.z, 0.006);
        line(A, link.x, link.y, link.z, 0.0035);
      } else for (let n = 0; n < 2; n++) line(link, link.x, link.y, link.z, 0);
      const e = 3 * (starts[1] + (LOW - 1) * cols + (side ? spec.cells - 1 : 1) * EACH);
      line(link, P[e], P[e + 1], P[e + 2], thin);
    }
    line(this.cap, this.end.x, this.end.y, this.end.z, gather > 0.85 ? 0 : 0.006);
  }
}
