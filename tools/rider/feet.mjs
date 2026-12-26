// Do his feet stand still? Walks, runs, turns, looks round and stops on 0, 15 and 30 degrees, no browser, seconds.  node tools/rider/feet.mjs [part of a name] [--trace]
// A sheet of pictures of one of them, also no browser (his body without moving clothes):  node tools/rider/feet.mjs draw <prefix> <name> [degrees] [side|behind] [from s] [to s] [every n-th picture]
// slide: how far a standing boot moves from where it came down, heel or toe, whichever stands (also up and down). Under 1 cm, or it swims.
// beside: how far from its print it came down. Under 2 cm.
import { THREE, Figure, Walker } from './headless.mjs';
import { Watch } from './watch.mjs';
import { FOOT, SHIN, THIGH, PELVIS, HEAD } from '../../src/motion/skeleton.js';

const V = () => new THREE.Vector3(), X = V().set(1, 0, 0), Y = V().set(0, 1, 0), toRad = Math.PI / 180;
/** Even snow, tipped by so many degrees. groomed 1: a firm run, 0: deep. */
export const plane = (deg, groomed = 1) => {
  const s = Math.tan(deg * toRad), k = Math.hypot(s, 1);
  return { height: (x, z) => s * z, normal: (x, z, o) => o.set(0, 1 / k, -s / k), surface: (x, z, i) => (i ? 0 : groomed) }; // north is down
};
const hold = (x, y, run) => w => Object.assign(w.input, { x, y, run: !!run });
/** name, seconds, what he does at t. Down the hill is yaw 0. */
export const MOVES = {
  walk: [5, (w, t) => hold(0, t > 0.5 && t < 4)(w)],
  up: [5, (w, t) => ((w.yaw = Math.PI), hold(0, +(t > 0.5 && t < 4))(w)), 'uphill'],
  across: [5, (w, t) => ((w.yaw = Math.PI / 2), hold(0, +(t > 0.5 && t < 4))(w)), 'across'],
  run: [5, (w, t) => hold(0, +(t > 0.5 && t < 3.6), true)(w)],
  'run up': [5, (w, t) => ((w.yaw = Math.PI), hold(0, +(t > 0.5 && t < 3.6), true)(w)), 'uphill'],
  sideways: [5, (w, t) => hold(+(t > 0.5 && t < 4), 0)(w)],
  aslant: [5, (w, t) => hold(-1, 1)(w)],
  backwards: [5, (w, t) => hold(0, t > 0.5 && t < 4 ? -1 : 0)(w)],
  stick: [6, (w, t) => hold(0, 0.5 - 0.5 * Math.cos(t))(w)],
  'walk run walk': [7, (w, t) => hold(0, +(t > 0.3 && t < 6), t > 2 && t < 4)(w)],
  turn: [6, (w, t, dt) => (hold(0, 0)(w), t > 0.5 && t < 3.5 && (w.yaw += 2 * dt))],
  'about face': [3, (w, t, dt) => (hold(0, 0)(w), t > 0.5 && t < 0.75 && (w.yaw -= (Math.PI / 0.25) * dt))],
  'look round': [5, (w, t) => (hold(0, 0)(w), (w.yaw = 0.95 * Math.sin(1.5 * t)))],
  'look back walking': [6, (w, t) => ((w.yaw = t > 1.5 && t < 4 ? Math.min((t - 1.5) * 8, 2.4) : t >= 4 ? Math.max(2.4 - (t - 4) * 8, 0) : 0), hold(-Math.sin(w.yaw), Math.cos(w.yaw))(w))],
  'corner running': [5, (w, t) => ((w.yaw = t > 2 ? Math.min((t - 2) * 6, 2.6) : 0), hold(0, 1, true)(w))],
};
const toe = V(), heel = V(), a = V(), b = V(), q = new THREE.Quaternion(), hip = V(), knee = V();
export function go(name, deg, rate = 60, groomed = 1, each) {
  const [long, act] = MOVES[name], ground = plane(deg, groomed), w = new Walker(ground), fig = new Figure(), dt = 1 / rate, watch = new Watch();
  fig.ground = ground;
  w.place(0, 0, 0);
  const out = { beside: 0, slide: 0, slideAt: 0, under: 0, knee: 9, stretch: 0, top: 0, quarter: 0, stop: 0, steps: 0, stepsStanding: 0, turned: 0, still: 0, air: 0, eye: 0, watch };
  let time = 0, ended = 0, endAt = V(), eyeV = null, eyeWas = V(), eyeWasV = V(), began = null;
  act(w, 0, 0);
  w.body = w.yaw;
  w.stand();
  for (let i = 0; i < long * rate; i++) {
    time += dt;
    act(w, time, dt);
    const n = Math.ceil(dt * 120 - 1e-6);
    for (let k = 0; k < n; k++) w.step(dt / n);
    out.steps += w.events.filter(e => e.type === 'step').length;
    w.events.length = 0;
    fig.updateWalk(w, dt, time);
    watch.see(fig, dt, `${name} ${deg}° at ${time.toFixed(2)} s`, w.pos);
    const wants = Math.hypot(w.input.x, w.input.y) > 0;
    if (wants && began === null) began = time;
    if (began !== null && time - began < 0.25) out.quarter = w.speed;
    if (!wants && ended === 0 && w.speed > 0.5) (ended = time), endAt.copy(w.pos);
    if (ended && w.speed > 0.02) out.stop = w.pos.distanceTo(endAt);
    if (wants && time - began > 1) out.top = Math.max(out.top, w.speed);
    if (w.feet[1].off != null && w.feet[-1].off != null) out.air += dt;
    // his eyes, beyond what his way does
    if (i > 2) {
      a.copy(w.eye).sub(eyeWas).divideScalar(dt);
      if (i > 3) out.eye = Math.max(out.eye, Math.abs(a.y - eyeWasV.y) / dt);
      eyeWasV.copy(a);
    }
    eyeWas.copy(w.eye);
    for (let j = 0; j < 2; j++) {
      const s = j * 2 - 1, f = w.feet[s], F = fig.world[FOOT + j];
      ground.normal(f.x, f.z, b);
      q.setFromUnitVectors(Y, b).multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2 - f.heading));
      toe.set(0.137, 0.05, 0).applyQuaternion(F.q).add(F.p);
      heel.set(-0.137, 0.05, 0).applyQuaternion(F.q).add(F.p);
      if (f.off == null) {
        const off = fig.walk.beside[j], at = (x, p) => a.set(x, 0, 0).applyQuaternion(q).add(b.set(f.x, f.y - f.depth, f.z)).add(off).distanceTo(p), d = Math.min(at(0.137, toe), at(-0.137, heel));
        out.beside = Math.max(out.beside, off.length());
        if (d > out.slide) (out.slide = d), (out.slideAt = `${time.toFixed(2)} ${s} ${w.cycle(s).toFixed(2)}`);
      }
      for (const p of [toe, heel]) out.under = Math.max(out.under, ground.height(p.x, p.z) - w.depthAt(p.x, p.z) * 1.12 - p.y);
      // the knee lies before the line from hip to ankle, never behind it
      hip.set(0, 0, s * 0.113).applyQuaternion(fig.world[PELVIS].q).add(fig.world[PELVIS].p);
      const S = fig.world[SHIN + 2 * j];
      knee.set(0, 0.42 * fig.carrier.reach[j], 0).applyQuaternion(S.q).add(S.p);
      a.subVectors(hip, S.p).normalize();
      b.subVectors(knee, S.p);
      b.addScaledVector(a, -b.dot(a));
      a.copy(X).applyQuaternion(fig.world[PELVIS].q);
      out.knee = Math.min(out.knee, b.dot(a));
      const more = Math.abs(fig.carrier.reach[j] - 1);
      if (more > out.stretch) (out.stretch = more), (out.stretchAt = `${time.toFixed(2)} ${f.off == null ? 'stands' : 'flies'} ${w.cycle(s).toFixed(2)}`);
    }
    each?.(fig, w, time);
  }
  out.apart = Math.max(...[-1, 1].map(s => Math.abs(Math.atan2(Math.sin(w.feet[s].heading - w.body), Math.cos(w.feet[s].heading - w.body)))));
  return out;
}
if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/rider/feet.mjs')) {
  if (process.argv[2] === 'draw') {
    const [, , , prefix, name, deg = 0, view = 'side', from = 1.5, to = 3, every = 4] = process.argv, rows = [], notes = [], n = 160, y = [], { sheet } = await import('./sketch.mjs'), { mkdirSync, writeFileSync } = await import('node:fs');
    let dir = null;
    go(name, +deg, 60, 1, (f, w, t) => t >= +from && t <= +to && (rows.push(f.save(new Array(Figure.size).fill(0))), notes.push(`${t.toFixed(2)} s`), (dir ??= [Math.sin(w.body), 0, -Math.cos(w.body)])));
    const [x0, , z0] = rows[0], x = x0 - 16, z = z0 - 16, step = 32 / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) y.push(Math.tan(deg * toRad) * (z + j * step));
    mkdirSync('shots', { recursive: true });
    const file = `shots/${prefix}_${name.replaceAll(' ', '-')}_${deg}_${view}.png`;
    writeFileSync(file, sheet({ rows, notes, dt: 1 / 60, from: 0, dir, ground: { n, step, x, z, y } }, view, +every));
    console.log(file);
    process.exit(0);
  }
  const only = process.argv[2]?.startsWith('--') ? null : process.argv[2], all = new Watch();
  console.log('                    grad  slide cm  beside cm  under cm  knee cm  leg %  m/s  after .25  stop m  steps  air s  eye m/s²');
  for (const name in MOVES) if (!only || name.includes(only)) for (const deg of [0, 15, 30]) {
    const o = go(name, deg, 60, 1, process.argv.includes('--trace') && deg === 0 ? (f, w, t) => console.log(t.toFixed(3), 'v', w.speed.toFixed(2), 'phase', w.phase.toFixed(2), w.side, 'body', w.body.toFixed(2), 'off', w.feet[-1].off?.toFixed(2), w.feet[1].off?.toFixed(2), 'hips', f.carrier.body[PELVIS].p.y.toFixed(3), 'eye', (w.eye.y - w.pos.y).toFixed(3)) : null);
    console.log(name.padEnd(20), String(deg).padStart(3), (o.slide * 100).toFixed(2).padStart(9), (o.beside * 100).toFixed(1).padStart(9), (o.under * 100).toFixed(1).padStart(9), (o.knee * 100).toFixed(1).padStart(8), (o.stretch * 100).toFixed(1).padStart(6), o.top.toFixed(2).padStart(5), o.quarter.toFixed(2).padStart(9), o.stop.toFixed(2).padStart(8), String(o.steps).padStart(6), o.air.toFixed(2).padStart(6), o.eye.toFixed(1).padStart(8), ' ', o.stretchAt);
    for (const [k, v] of Object.entries(o.watch.worst)) all.note(k, v.value, v.limit, v.where);
  }
  try { all.judge(true); } catch (e) { console.log('TOO MUCH\n' + e.actual); }
  process.exit(0);
}
