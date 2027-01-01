// Skis off the feet: a binding opens in a fall, the ski flies, slides on beside him and comes to rest where he will stand up. Two stiff rods on snow, only numbers. How he steps in again: bindings.js.
import { Vector3, Quaternion, MathUtils } from 'three';
import { basis, clamp } from './carrier.js';

const { smoothstep: smooth, lerp } = MathUtils, { exp, max, atan2, abs, PI } = Math;
const V = () => new Vector3(), Q = () => new Quaternion();
const a = V(), b = V(), n = V(), along = V(), way = V(), want = V(), q = Q(), flat = Q(), turn = Q();
const TIP = 0.9, TAIL = -0.8; // m, from the boot
/** Half the way between his skis when he stands in them, m; and how far below the place he gets up from they wait for him. */
export const HALF_WAY = 0.105, BELOW = 0.5;
const wrap = x => x - 2 * PI * Math.round(x / (2 * PI));

/** How far the middle of a ski comes up when it springs flat, m for each 1/m it was bent: it lies on its ends then, 0.7 m before and behind the boot. */
export const SPRINGS = 0.7 ** 2 / 2;

export class Loose {
  ski = [0, 1].map(() => ({ off: false, on: 1, since: 0, lies: 0, bend: 0, p: V(), q: Q(), v: V(), w: V() }));
  /** Any of them off? */
  get off() { return this.ski[0].off || this.ski[1].off; }
  /** All bindings shut at once, or, with a number, that one: the ski then goes with its boot, the last centimetres softly. */
  close(i) {
    if (i === undefined) for (const o of this.ski) (o.off = false), (o.on = 1);
    else if (this.ski[i].off) (this.ski[i].off = false), (this.ski[i].on = 0);
  }
  /** The binding of ski i lets go. foot: his boot in the world now, `vel` its speed; the spring throws the ski away from the boot. */
  open(i, foot, vel) {
    const o = this.ski[i];
    if (o.off) return;
    o.off = true;
    o.since = o.lies = o.on = o.sense = 0;
    o.p.copy(foot.p);
    o.q.copy(foot.q).normalize();
    a.set(0, -0.9, (i ? 1 : -1) * 0.7).applyQuaternion(o.q);
    o.v.copy(vel).add(a);
    o.w.set((i ? 1 : -1) * 2.2, (i ? -1 : 1) * 1.6, -1.4).applyQuaternion(o.q);
  }
  /** Lay ski i down exactly there. */
  lay(i, p, q) {
    const o = this.ski[i];
    Object.assign(o, { off: true, on: 0, since: 9, lies: 1 });
    o.p.copy(p); o.q.copy(q); o.v.set(0, 0, 0); o.w.set(0, 0, 0);
  }
  /** goal(i, p, q): where ski i shall come to rest, in the world, `gone` the speed it moves with; pull 0..1: how much it goes there. */
  move(dt, ground, goal, gone, pull = 1) {
    if (!(dt > 0)) return;
    const N = max(1, Math.ceil(dt * 120)), h = dt / N;
    for (let i = 0; i < 2; i++) {
      const o = this.ski[i];
      if (!o.off) continue;
      goal(i, want, flat);
      along.set(1, 0, 0).applyQuaternion(flat);
      const aim = atan2(along.z, along.x);
      for (let k = 0; k < N; k++) {
        o.since += h;
        o.v.y -= 9.81 * h;
        o.p.addScaledVector(o.v, h);
        const spin = o.w.length();
        if (spin > 1e-4) o.q.premultiply(turn.setFromAxisAngle(a.copy(o.w).divideScalar(spin), spin * h)).normalize();
        // How deep is he in, at tip, boot and tail?
        along.set(1, 0, 0).applyQuaternion(o.q);
        let deep = -9, lean = 0;
        for (const x of [TIP, 0, TAIL]) { const y = ground.height(o.p.x + along.x * x, o.p.z + along.z * x) - o.p.y; deep = max(deep, y - along.y * x); lean += y * Math.sign(x); }
        o.lies = clamp(o.lies + (deep > -0.03 ? 7 : -3) * h, 0, 1);
        if (deep <= -0.03) continue;
        if (deep > 0) o.p.y += deep;
        const g = ground.sample(o.p.x, o.p.z);
        const flatly = max(along.x * along.x + along.z * along.z, 0.2), more = clamp(lean / (TIP - TAIL) - g.gx * along.x - g.gz * along.z, -0.5, 0.5) / flatly; // it lies along a drift, from tip to tail
        n.set(-g.gx - more * along.x, 1, -g.gz - more * along.z).normalize();
        const into = o.v.dot(n);
        if (into < 0) o.v.addScaledVector(n, -1.12 * into);
        // It falls onto its base, the brakes dig in, and the snow takes the spin out of it.
        o.w.multiplyScalar(exp(-9 * h));
        const near = smooth(o.since, 0.5, 1.6) * pull, was = atan2(along.z, along.x), gap = wrap(aim - was);
        // Lying the wrong way round it swings through half a turn while it still slides, always on by the way it began.
        if (abs(gap) < 2.2 || !o.sense) o.sense = gap < 0 ? -1 : 1;
        const by = clamp((abs(gap) < 2.2 ? gap : o.sense * abs(gap)) * 4, -4.5, 4.5) * near * h, yaw = was + by;
        o.q.premultiply(turn.setFromAxisAngle(n, -by));
        basis(n, way.set(Math.cos(yaw), 0, Math.sin(yaw)), q);
        o.q.slerp(q, 1 - exp(-(5 + 9 * o.lies) * h));
        const speed = o.v.length();
        if (speed > 1e-4) o.v.multiplyScalar(max(0, 1 - (lerp(3.4, 0.7, near) * h) / speed));
        // It goes down the hill with him, a little behind, and is there when he is.
        a.subVectors(want, o.p).addScaledVector(n, -b.subVectors(want, o.p).dot(n));
        b.copy(gone).addScaledVector(n, -gone.dot(n)).sub(o.v);
        const w = 2.7 * near;
        a.multiplyScalar(w * w).addScaledVector(b, 2 * w).clampLength(0, 16);
        a.addScaledVector(b.set(0, 9.81, 0).addScaledVector(n, -9.81 * n.y), near); // and lies still there, on a steep hill too
        o.v.addScaledVector(a, h);
        if (near > 0.9 && a.lengthSq() < 0.01 && o.v.distanceToSquared(gone) < 0.01) o.v.copy(gone);
      }
    }
  }
}
