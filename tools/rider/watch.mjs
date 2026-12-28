// The body never glitches: thousands of random changes at random moments, watched joint by joint. Used by tests/motion.test.js and tests/rides1 to rides4.
import assert from 'node:assert/strict';
import { THREE, Figure, Rider, Walker, hills, orient } from './headless.mjs';
import { BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, AT, SIZE, SEGMENTS } from '../../src/motion/skeleton.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
export function random(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32);
}
// joint, parent, child, highest speed (rad/s) and push (rad/s2): just above what a hard landing or a kick free of the snow really does
const JOINTS = [
  ['back', PELVIS, BELLY, 12, 560], ['back high', BELLY, CHEST, 12, 560], ['neck', CHEST, HEAD, 20, 900],
  ...[0, 1].flatMap(i => [
    ['shoulder', CHEST, ARM + 2 * i, 30, 1500], ['elbow', ARM + 2 * i, FORE + 2 * i, 28, 2200], ['wrist', FORE + 2 * i, HAND + i, 24, 1500],
    ['hip', PELVIS, THIGH + 2 * i, 42, 4000], ['knee', THIGH + 2 * i, SHIN + 2 * i, 45, 4200],
  ]),
];
const qi = Q(), a = V(), b = V();
const rel = (w, p, c) => qi.copy(w[p].q).conjugate().multiply(w[c].q).clone();
const step = (from, to) => { const d = to.clone().multiply(from.clone().conjugate()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const s = Math.hypot(d.x, d.y, d.z), k = s < 1e-9 ? 2 : (2 * Math.atan2(s, d.w)) / s; return V().set(d.x * k, d.y * k, d.z * k); };
const angle = (w, p, c) => a.set(0, 1, 0).applyQuaternion(w[p].q).angleTo(b.set(0, 1, 0).applyQuaternion(w[c].q));

export class Watch {
  worst = {};
  note(key, value, limit, where) {
    const o = (this.worst[key] ??= { value: 0, limit, where: '' });
    if (value / limit > o.value / o.limit || !Number.isFinite(value)) Object.assign(o, { value, limit, where });
  }
  see(fig, dt, where, root) {
    const w = fig.world, was = this.was;
    for (const i of SEGMENTS) if (!Number.isFinite(w[i].p.x + w[i].q.w)) this.note('number', NaN, 1, where);
    const now = { r: JOINTS.map(([, p, c]) => rel(w, p, c)), hips: w[PELVIS].p.clone().sub(root), v: null, hv: null, dt };
    if (was) {
      now.v = JOINTS.map((_, i) => step(was.r[i], now.r[i]).divideScalar(dt));
      now.hv = now.hips.clone().sub(was.hips).divideScalar(dt);
      JOINTS.forEach(([n, , , fast, push], i) => {
        this.note(n + ' speed', now.v[i].length(), fast, where);
        if (was.v) this.note(n + ' push', now.v[i].distanceTo(was.v[i]) / ((dt + was.dt) / 2), push, where);
      });
    }
    this.was = now;
    for (let i = 0; i < 2; i++) {
      const knee = angle(w, SHIN + 2 * i, THIGH + 2 * i), elbow = angle(w, FORE + 2 * i, ARM + 2 * i);
      this.note('knee bend', knee, 2.62, where);
      this.note('elbow bend', elbow, 2.62, where);
      // chain closed: thigh top on the hip, shin foot on the ankle, hand on the wrist
      a.copy(AT.hip[i]).applyQuaternion(w[PELVIS].q).add(w[PELVIS].p);
      const reach = fig.carrier.reach[i];
      b.set(0, SIZE.shin * reach + SIZE.thigh * reach, 0).applyQuaternion(w[THIGH + 2 * i].q).add(w[THIGH + 2 * i].p);
      this.note('hip gap', a.distanceTo(b), 0.012, where);
      a.copy(AT.ankle).applyQuaternion(w[FOOT + i].q).add(w[FOOT + i].p);
      this.note('ankle gap', a.distanceTo(w[SHIN + 2 * i].p), 0.002, where);
    }
    this.note('back bend', a.set(0, 1, 0).applyQuaternion(w[PELVIS].q).angleTo(b.set(0, 1, 0).applyQuaternion(w[CHEST].q)), 1.1, where);
    this.note('neck turn', rel(w, CHEST, HEAD).angleTo(new THREE.Quaternion()), 1.75, where);
  }
  /** The clothes: never inside him for long, never torn, never a jump. */
  clothes(fig, dt, where) {
    const c = fig.dress.cloth, { deep, long, far, what } = c.check(), was = (this.sheet ??= new Float64Array(c.drawn.length));
    this.inside = deep > 0.02 ? (this.inside ?? 0) + dt : 0;
    this.note('cloth inside, s', this.inside, 0.7, `${where} ${what.deep}`); // the worst of 60 rides: 0.67 (run 36: a landing, half a second at 2.1 cm, then a chair in the next moment)
    this.note('cloth stretch', long, 3.5, `${where} ${what.long}`);
    this.note('cloth reach', far, 0.3, where);
    // seen from the body, but in the directions of the world: his own frame may turn round at once
    let jump = 0;
    for (let k = 0; k < was.length; k++) {
      jump = Math.max(jump, Math.abs(c.drawn[k] - was[k]));
      was[k] = c.drawn[k];
    }
    if (this.wore === c) this.note('cloth jump', jump * Math.min(1, 1 / 60 / dt), 0.15, where);
    this.wore = c;
  }
  cut() {
    this.was = this.wore = null;
  }
  judge(print) {
    const bad = Object.entries(this.worst).filter(([, o]) => !(o.value <= o.limit));
    if (print) for (const [k, o] of Object.entries(this.worst)) console.log(k.padEnd(16), o.value.toFixed(3).padStart(10), 'of', o.limit, ' ', o.where);
    assert.equal(bad.map(([k, o]) => `${k} ${o.value.toFixed(2)} > ${o.limit} (${o.where})`).join('\n'), '');
  }
}
export function trace(fig, time) {
  const c = fig.carrier, f = v => v.toArray().map(x => x.toFixed(3)).join(' ');
  for (const i of [0, 1]) {
    a.copy(AT.hip[i]).applyQuaternion(c.body[PELVIS].q).add(c.body[PELVIS].p).sub(c.body[SHIN + 2 * i].p);
    console.log(time.toFixed(3), i, 'leg', f(a), a.length().toFixed(4), 'reach', c.reach[i].toFixed(3), 'swivel', c.knee[i].value.x.toFixed(2), c.knee[i].goal.x.toFixed(2), 'firm', c.firm[i].value.x.toFixed(2), 'hips', f(c.hips.value), 'knee', angle(c.body, SHIN + 2 * i, THIGH + 2 * i).toFixed(2), 'dir', f(a.clone().applyQuaternion(c.body[PELVIS].q.clone().conjugate()).normalize()), 'exact', c.exact.value.x.toFixed(2), 'moved', c.body[PELVIS].p.distanceTo(c.hips.value).toFixed(3), 'foot', c.foot[i].free, f(c.foot[i].p.speed));
  }
}
// PART=2/6 takes a sixth of the runs: a long test split over several processes. RUNS: how many there are.
export const [PART, PARTS] = (process.env.PART ?? '0/1').split('/').map(Number);
export const PRINT = !!process.env.PRINT, RUNS = +(process.env.RUNS ?? 60);

/** Random keys, jumps, stops, walking and lifts, at any frame rate. Every fourth group of four runs, so that each part has all four frame rates. */
export function rides(part, parts = 4) {
  const watch = new Watch();
  let changes = 0;
  for (let run = +(process.env.FROM ?? 0); run < RUNS; run++) {
    const rnd = random(run * 7919 + 1), own = random(run * 3571 + 9), ground = hills(0.12 + 0.3 * rnd(), 0.4 + rnd(), rnd() > 0.4 ? 1 : rnd()), r = new Rider(ground), w = new Walker(ground), fig = new Figure(), q = Q();
    const rate = [30, 60, 100, 120][run % 4];
    r.place(0, 0, Math.PI * rnd(), 3 + 12 * rnd());
    let left = 0, mode = 'ride', time = 0, acc = 0, what = '', walked = 0, planted = null;
    watch.cut();
    if ((process.env.ONLY && run !== +process.env.ONLY) || (run >> 2) % parts !== part || (run >> 4) % PARTS !== PART) continue;
    for (let i = 0; i < rate * 20; i++) {
      const dt = (1 / rate) * (rnd() < 0.05 ? 1.7 : 1);
      if ((left -= dt) < 0) {
        left = 0.05 + rnd() ** 2 * 1.4;
        changes++;
        walked = 0;
        const u = rnd();
        if (mode === 'ride' && u < 0.05 && r.grounded) { mode = 'walk'; w.place(r.pos.x, r.pos.z, Math.PI * 2 * rnd()); w.vel.copy(r.vel).multiplyScalar(0.2); }
        else if (mode === 'walk' && u < 0.2) { mode = 'ride'; r.place(w.pos.x, w.pos.z, w.yaw, 1.5); }
        else if (mode === 'ride' && u < 0.07 && r.grounded) { mode = 'lift'; fig.seat = 'chair_lift'; r.vel.set(0, 0, 0); r.normal.set(0, 1, 0); r.grounded = true; r.flip = 0; }
        else if (mode === 'lift' && u < 0.3) { mode = 'ride'; fig.seat = null; r.place(r.pos.x, r.pos.z, r.heading, 2); }
        const k = () => [-1, 0, 1][Math.floor(rnd() * 3)];
        Object.assign(r.input, { steer: rnd() < 0.8 ? k() : 2 * rnd() - 1, tuck: +(rnd() < 0.4), brake: +(rnd() < 0.2), jump: rnd() < 0.4, pitch: rnd() < 0.15 ? k() : 0 });
        const o = () => (own() < 0.55 ? 0 : own() < 0.7 ? Math.sign(own() - 0.5) : 2 * own() - 1);
        Object.assign(r.input, { slide: o(), slideBrake: +(own() < 0.15), tweak: own() < 0.3 ? 1 : 0 });
        Object.assign(w.input, { x: k(), y: k(), run: rnd() < 0.3 });
        if (rnd() < 0.3) w.yaw += 2 * rnd() - 1;
        r.grab = rnd() < 0.5 ? 1 : 0;
        r.grabKind = ['indy', 'mute', 'melon', 'stale', 'nose', 'tail'][Math.floor(rnd() * 6)];
        r.stumble = rnd() < 0.1 ? rnd() : 0;
        r.stumbleSide = 2 * rnd() - 1;
      }
      time += dt;
      what = `run ${run} ${rate} fps at ${time.toFixed(2)} s, ${mode} ${r.grounded ? '' : 'air'} flip ${r.flip.toFixed(1)}`;
      acc += dt;
      if (mode === 'walk') {
        for (; acc >= 1 / 120; acc -= 1 / 120) w.step(1 / 120);
        w.events.length = 0;
        fig.updateWalk(w, dt, time);
        walked += dt;
        // A boot that carries the walker stands still in its print.
        // Whatever he does and at any speed: heel or toe, whichever stands, does not move. The first picture in a new place comes out of the binding.
        for (const i of [0, 1]) {
          const f = w.feet[i * 2 - 1], F = fig.world[FOOT + i], on = (planted ??= [null, null])[i];
          const now = f.off == null && walked > 0.6 ? [0.137, -0.137].map(x => V().set(x, 0.05, 0).applyQuaternion(F.q).add(F.p)) : null;
          if (now && on && f.x === on.x && f.z === on.z) watch.note('boot slip', Math.min(...now.map((p, k) => p.distanceTo(on.at[k]))) / dt, 0.22, `run ${run} at ${time.toFixed(2)} s`);
          planted[i] = now && { x: f.x, z: f.z, at: now };
        }
        if (process.env.AT && Math.abs(time - process.env.AT) < 0.05) trace(fig, time);
        watch.see(fig, dt, what, w.pos);
        watch.clothes(fig, dt, what);
      } else {
        const was = r.pos.clone(), wasQ = orient(r, Q()), prev = was.clone(), prevQ = wasQ.clone();
        if (mode === 'ride') for (; acc >= 1 / 120; acc -= 1 / 120) { prev.copy(r.pos); orient(r, prevQ); r.step(1 / 120); if (r.crash) (fig.reset(), watch.cut(), prev.copy(r.pos), orient(r, prevQ)); /* there the ragdoll takes over, tested above */ r.crash = 0; r.input.jump &&= r.charge < 1; }
        else acc = 0;
        // as Play does: between the last two steps
        const now = orient(r, Q()), t = Math.min(acc * 120, 1);
        const at = mode === 'ride' ? prev.lerp(r.pos, t) : r.pos;
        if (process.env.AT && Math.abs(time - process.env.AT) < 0.05) trace(fig, time);
        fig.update(r, at, mode === 'ride' ? prevQ.slerp(now, t) : now, dt, time);
        watch.see(fig, dt, what, at);
        watch.clothes(fig, dt, what);
      }
    }
  }
  if (PRINT) console.log(changes, 'changes');
  watch.judge(PRINT);
}
