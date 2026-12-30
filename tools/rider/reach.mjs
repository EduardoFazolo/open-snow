// Does he touch the snow in his turns? How near shoulders, hands, hip and knee come to it, and for how much of the turn a hand lies in it, on slopes of several steepness, both ways round. No browser, seconds.
// node tools/rider/reach.mjs [1 soft snow | 0 a hard run] [first: through his own eyes]
import { Figure, Rider, THREE, orient } from './headless.mjs';
import { plane } from '../feel/plane.mjs';
import { AT } from '../../src/motion/skeleton.js';
const wild = process.argv[2] !== '0', V = () => new THREE.Vector3(), OFF = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0, slideBrake: 0, tweak: 0 };
const all = { on: 0, n: 0 };
for (const [deg, v, half, keys] of [[12, 9, 1.6, 1], [18, 13, 1.3, 1], [20, 17, 1.7, 1], [25, 15, 1.5, 1], [28, 19, 1.9, 1], [32, 15, 1.4, 1], [18, 13, 1.7, 0.5]]) for (const back of [false, true]) {
  const ground = plane(deg, wild ? 0 : 1), r = new Rider(ground), fig = new Figure(), q = new THREE.Quaternion(), a = V(), n = V(); if (process.argv[3]) fig.first = true;
  r.place(0, 0, 0, v); r.onCrash = (_, why) => console.log('  FALL', why);
  let turn = null; const turns = [];
  for (let i = 0; i < 60 * (0.4 + 6 * half); i++) {
    const t = i / 60, u = t - 0.4; Object.assign(r.input, OFF, { tuck: 1, steer: u < 0 ? 0 : keys * ((u / half) % 2 < 1 ? 1 : -1) });
    r.step(1 / 120); r.step(1 / 120);
    if (i === 5 && back) { fig.side = -1; fig.frameQ.multiply(new THREE.Quaternion(0, 1, 0, 0)); }
    fig.update(r, r.pos, orient(r, q), 1 / 60, t);
    const w = fig.world, over = p => 100 * (p.y - ground.height(p.x, p.z)) * ground.normal(p.x, p.z, n).y, sh = k => over(a.copy(AT.shoulder[k]).applyQuaternion(w[14].q).add(w[14].p)), tip = k => over(a.set(0, -0.1, 0).applyQuaternion(w[11 + k].q).add(w[11 + k].p)), bank = fig.ride.leaned ?? 0;
    const side = bank > 0.12 ? 'toes ' : bank < -0.12 ? 'heels' : null;
    if (side && (!turn || turn.side !== side)) turns.push((turn = { side, bank: 0, s: [999, 999], h: [999, 999], on: 0, n: 0, hip: 999, knee: 999 }));
    if (!side) { turn = null; continue; }
    turn.n++; turn.bank = Math.max(turn.bank, Math.abs(bank)); for (const k of [0, 1]) { turn.s[k] = Math.min(turn.s[k], sh(k)); turn.h[k] = Math.min(turn.h[k], tip(k)); } turn.hip = Math.min(turn.hip, over(w[13].p)); turn.knee = Math.min(turn.knee, over(a.set(0, 0.42, 0).applyQuaternion(w[3].q).add(w[3].p)), over(a.set(0, 0.42, 0).applyQuaternion(w[5].q).add(w[5].p)));
    if (Math.max(fig.touch[0].on, fig.touch[1].on) > 0.3) turn.on++;
  }
  const f = x => String(Math.round(x)).padStart(4);
  for (const t of turns.slice(2, 6)) console.log(`${deg}° ${Math.round(r.vel.length() * 3.6)} km/h ${back ? 'switch' : 'normal'} ${t.side} bank ${t.bank.toFixed(2)} shoulders ${f(t.s[0])}${f(t.s[1])}  hands ${f(t.h[0])}${f(t.h[1])}  hip ${f(t.hip)} knee ${f(t.knee)}  touching ${t.on} of ${t.n}`);
}
process.exit(0);
