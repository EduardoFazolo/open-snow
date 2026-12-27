// How he carves: sheets of the body alone, filmed low from behind and from the inside of the turn, and the numbers that make a turn look like somebody's. No browser, seconds.
// Views `front` and `rear` show one hand from close by; `eyes` (alone) is first person.
//   node tools/rider/style.mjs <prefix> [turns,quick,long,back,easy,fast,land,free,indy,melon,mute,stale,nose,tail,spin,flip] [chase,inside,toes,heels] [every ms]
// Writes shots/style/<prefix>_<case>_<view>.png and prints, for every picture: hips over the snow (cm), bend of the knees, how far the trunk leans (degrees), both hands over the snow (cm), bank.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Figure, Rider, THREE, orient } from './headless.mjs';
import { sheet } from './sketch.mjs';
import { plane } from '../feel/plane.mjs';
import { GRABS, EYE } from '../../src/motion/ride.js';
import { AT } from '../../src/motion/skeleton.js';
const [, , pre = 'style', list = 'turns', views = 'chase,inside', ms = '133'] = process.argv;
mkdirSync('shots/style', { recursive: true });
const swing = (t, half, gap = 0.12) => (t % half < gap ? 0 : (t / half) % 2 < 1 ? 1 : -1);
const lip = d => (d < 12 ? 0 : d < 20 ? 0.012 * (d - 12) ** 2 : -Math.min((d - 20) * 0.5, 7) + 0.77);
const air = (hold, more = {}) => ({ v: 15, deg: 16, from: 0.9, to: 4.2, shape: lip, keys: t => ({ tuck: 1, jump: t >= 0.75 && t < 1.2, ...(t >= 1.36 && t < 2.3 ? { ...hold, tuck: 0 } : {}), ...(t >= 1.3 && t < 1.9 ? more : {}) }) });
const high = (hold, more) => ({ v: 16, deg: 16, from: 1, to: 3.9, shape: d => (d < 12 ? 0 : d < 22 ? 0.012 * (d - 12) ** 2 : 1.2 - (d - 22) * 0.1), keys: t => ({ tuck: 1, jump: t >= 0.7 && t < 1.2, ...(t >= 1.36 && t < 2.7 ? { ...hold, tuck: 0 } : {}), ...(t >= 1.2 && t < 2.75 ? more : {}) }) });
export const CASES = {
  turns: { v: 15, deg: 18, from: 1.6, to: 5.4, keys: t => ({ tuck: 1, steer: t < 0.4 ? 0 : swing(t - 0.4, 1.3) }) },
  quick: { v: 14, deg: 18, from: 1.2, to: 4, keys: t => ({ tuck: 1, steer: t < 0.4 ? 0 : swing(t - 0.4, 0.75) }) },
  long: { v: 18, deg: 20, from: 1.2, to: 6, keys: t => ({ tuck: 1, steer: t < 0.6 ? 0 : swing(t - 0.6, 2.3) }) },
  back: { switched: true, v: 15, deg: 18, from: 1.6, to: 5.4, keys: t => ({ tuck: 1, steer: t < 0.4 ? 0 : swing(t - 0.4, 1.3) }) },
  easy: { v: 8, deg: 12, from: 1.2, to: 5.2, keys: t => ({ steer: 0.5 * Math.sin(((t - 0.4) * Math.PI) / 1.6) }) },
  fast: { v: 25, deg: 24, from: 1.2, to: 6, keys: t => ({ tuck: 1, steer: t < 0.6 ? 0 : swing(t - 0.6, 2) }) },
  land: { v: 14, deg: 16, jump: 0.7, from: 0.6, to: 3.4, shape: d => -Math.min(Math.max(d - 19, 0) * 0.35, 3), keys: t => ({ tuck: 1, jump: t >= 0.7 && t < 0.95 }) },
  // Flights of about 1.4 s off an edge into a steeper slope, with a grab; `spin` turns once, `flip` goes over backwards.
  ...Object.fromEntries(['indy', 'melon', 'mute', 'stale', 'nose', 'tail'].map(g => [g, air({ jump: 1, grab: g })])),
  free: air({}),
  spin: air({ jump: 1, grab: 'indy' }, { steer: 1 }),
  flip: air({ jump: 1, grab: 'melon' }, { pitch: -1 }),
  // Two seconds in the air: one and a half turns, free and with a grab; `rodeo` goes over as well.
  cork: high({}, { steer: 1 }),
  corkgrab: high({ jump: 1, grab: 'mute' }, { steer: -1 }),
  rodeo: high({}, { steer: 1, pitch: -1 }),
};
const OFF = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0, slideBrake: 0, tweak: 0 }, V = () => new THREE.Vector3(), DEG = 180 / Math.PI;
/** How far the wrist of the grabbing hand is from where it should hold the board (cm), or nothing. */
const grip = (r, w) => {
  const kind = r.grab > 0.6 && GRABS[r.grabKind];
  return kind ? 100 * w[11 + kind.hand].p.distanceTo(V().set(kind.at[0], 0.12, kind.at[1]).applyQuaternion(w[0].q).add(w[0].p)) : undefined;
};
export function ride(c, first = false) {
  const ground = plane(c.deg, 1, c.shape), r = new Rider(ground), fig = new Figure(), q = new THREE.Quaternion(), rows = [], curls = [], grips = [], said = [], ways = [], a = V(), b = V(), n = V();
  fig.first = first;
  r.place(0, 0, 0, c.v);
  r.onCrash = (_, why) => console.log('  FALL', why);
  for (let i = 0; i < 60 * c.to; i++) {
    const t = i / 60;
    Object.assign(r.input, OFF, c.keys(t));
    (r.step(1 / 120), r.step(1 / 120));
    if (i === 5 && c.switched) ((fig.side = -1), fig.frameQ.multiply(new THREE.Quaternion(0, 1, 0, 0))); // he rides tail first
    fig.update(r, r.pos, orient(r, q), 1 / 60, t);
    rows.push(fig.save(new Array(Figure.size).fill(0)));
    curls.push([...fig.curls]), grips.push([...fig.grip]);
    ways.push(r.vel.clone());
    const w = fig.world, over = p => { a.copy(p); return (a.y - ground.height(a.x, a.z)) * ground.normal(a.x, a.z, n).y; }, knee = k => DEG * w[3 + 2 * k].q.angleTo(w[4 + 2 * k].q);
    const bend = k => DEG * w[7 + 2 * k].q.angleTo(w[8 + 2 * k].q), high = k => 100 * a.copy(AT.shoulder[k]).applyQuaternion(w[14].q).add(w[14].p).sub(w[11 + k].p).dot(b.set(0, -1, 0).applyQuaternion(w[14].q));
    said.push({ elbow: [bend(0), bend(1)], high: [high(0), high(1)], air: !r.grounded, spin: r.spinRate, apart: 100 * w[11].p.distanceTo(w[12].p), touch: fig.touch.map(o => o.on), t, hips: over(w[13].p), knee: (knee(0) + knee(1)) / 2, trunk: DEG * b.set(0, 1, 0).applyQuaternion(w[14].q).angleTo(n), hand: [over(w[11].p), over(w[12].p)], head: over(w[15].p), bank: DEG * fig.ride.channels.inclination, g: r.g ?? r.load, v: r.vel.length(), steer: r.input.steer, grip: grip(r, w), free: 100 * w[12 - (GRABS[r.grabKind]?.hand ?? 0)].p.distanceTo(w[15].p) });
  }
  return { ground, rows, ways, said, curls, grips };
}
/** Behind him on his way, or low on the side he leans to. */
const camera = (view, ways) => {
  const way = V(), side = V();
  let last = -1;
  const look = V();
  const gaze = V();
  return (cam, _, fig, k) => {
    if (view === 'eyes') {
      // the same look as #goggles in src/play.js, without its shaking
      for (; last < k; last++) { const v = V().copy(ways[last + 1]).normalize(); v.y = v.y * 0.62 - 0.1; gaze.lerp(v.normalize(), last < 0 ? 1 : 0.07).normalize(); }
      const flat = V().set(gaze.x, 0, gaze.z).normalize();
      fig.eye(cam.position).addScaledVector(flat, EYE.back).y += EYE.up;
      cam.fov = 71;
      const p = Math.asin(gaze.y) - EYE.down;
      cam.lookAt(V().copy(cam.position).addScaledVector(flat, Math.cos(p)).setY(cam.position.y + Math.sin(p)));
      return;
    }
    if (view === 'front' || view === 'rear') {
      // one hand, close, from outside and a little ahead
      const h = fig.world[view === 'front' ? 11 : 12], c = V().set(0, -0.07, 0).applyQuaternion(h.q).add(h.p);
      cam.position.copy(c).sub(fig.world[14].p).setY(0).normalize().multiplyScalar(0.62).add(c).y += 0.22;
      cam.fov = 38;
      return cam.lookAt(c);
    }
    look.copy(fig.world[13].p);
    for (; last < k; last++) way.lerp(V().copy(ways[last + 1]).setY(0).normalize(), last < 0 ? 1 : 0.06);
    way.normalize();
    side.set(-way.z, 0, way.x);
    if (view === 'chase') cam.position.copy(look).addScaledVector(way, -3.1).addScaledVector(side, 0.35);
    else if (view === 'toes' || view === 'heels') cam.position.copy(look).addScaledVector(way, 0.7).addScaledVector(side, view === 'toes' ? 2.9 : -2.9);
    else cam.position.copy(look).addScaledVector(way, 2.1).addScaledVector(side, 2.2);
    cam.position.y = Math.max(look.y + (view === 'chase' ? 0.55 : 0.1), fig.ground.height(cam.position.x, cam.position.z) + 0.35);
    cam.fov = 38;
    cam.lookAt(look.x, look.y + 0.1, look.z);
  };
};
if (process.argv[1]?.endsWith('style.mjs')) for (const name of list.split(',')) {
  const c = CASES[name], { ground, rows, ways, said, curls, grips } = ride(c, views === 'eyes'), from = Math.round(60 * c.from), e = Math.max(1, Math.round((+ms / 1000) * 60)), n = 280, step = 0.5, at = rows[from], y = [];
  const x0 = at[0] - 70, z0 = at[2] - 110;
  for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) y.push(ground.height(x0 + k * step, z0 + j * step));
  for (const view of views.split(',')) {
    writeFileSync(`shots/style/${pre}_${name}_${view}.png`, sheet({ rows, curls, grips, notes: [], only: view === 'eyes', from, dt: 1 / 60, dir: [0, 0, -1], ground: { n, step, x: x0, z: z0, y } }, camera(view, ways), e));
    console.log(`shots/style/${pre}_${name}_${view}.png`);
  }
  for (let i = from; i < rows.length; i += e) { const s = said[i]; console.log(`${s.t.toFixed(2)} s steer ${String(s.steer.toFixed(1)).padStart(4)} bank ${s.bank.toFixed(0).padStart(4)}  g ${s.g.toFixed(1)}  hips ${(100 * s.hips).toFixed(0).padStart(3)}  knee ${s.knee.toFixed(0).padStart(3)}  trunk ${s.trunk.toFixed(0).padStart(3)}  hands ${s.hand.map(h => (100 * h).toFixed(0).padStart(4)).join('')}  elbows ${s.elbow.map(h => h.toFixed(0).padStart(4)).join('')}  over shoulder ${s.high.map(h => h.toFixed(0).padStart(4)).join('')}  apart ${s.apart.toFixed(0)}  head ${(100 * s.head).toFixed(0)}  ${(3.6 * s.v).toFixed(0)} km/h${s.grip === undefined ? '' : `  hand from its place ${s.grip.toFixed(0)}`}`); }
}
