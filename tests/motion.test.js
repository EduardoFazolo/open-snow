// The body never glitches: falls, walking, the chair, a measured head and knocks. The long rides are in rides1 to rides4.
import test from 'node:test';
import { OUT, IN, edge } from '../src/motion/strap.js';
import { urge } from '../src/motion/fall.js';
import assert from 'node:assert/strict';
import { THREE, Figure, Rider, Walker, hills, orient } from '../tools/rider/headless.mjs';
import { HAND, PELVIS, CHEST, HEAD, AT, SEGMENTS } from '../src/motion/skeleton.js';
import { Watch, random, trace, PART, PARTS, PRINT } from '../tools/rider/watch.mjs';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), a = V(), b = V();

test('falls: from any movement into the snow and up again, without a cut', () => {
  const watch = new Watch(), rise = new Watch(), parts = {}, ends = [];
  for (let run = 0; run < (process.env.RUNS ?? 60) / 2; run++) {
    const rnd = random(run * 104729 + 5), ground = hills(0.1 + 0.35 * rnd(), rnd(), rnd() > 0.4 ? 1 : rnd()), r = new Rider(ground), fig = new Figure(), q = Q(), rate = [30, 60, 100, 120][run % 4], dt = 1 / rate;
    fig.onContact = e => (parts[e.part] = (parts[e.part] ?? 0) + 1);
    r.place(0, 0, Math.PI * (0.5 + rnd()), 2 + 20 * rnd());
    let time = 0, began = 0, was = 'ride', pressed = false;
    if ((process.env.ONLY && run !== +process.env.ONLY) || run % PARTS !== PART) continue;
    const when = 0.6 + 2.5 * rnd(), kick = rnd() < 0.3 ? V().set(0, -4 - 8 * rnd(), 0) : null;
    watch.was = rise.was = null;
    for (let i = 0; i < rate * 30; i++) {
      time += dt;
      const f = fig.ragdoll, before = f.active;
      if (!before) {
        if (began) break;
        Object.assign(r.input, { steer: Math.sin(time * 3 + run), jump: time % 1.4 > 0.7 });
        for (let k = 0; k < 120 / rate; k++) r.step(1 / 120);
        r.crash = 0;
        if (time > when) {
          began = time;
          fig.fall({ vel: kick ? r.vel.clone().add(kick) : r.vel, spin: rnd() < 0.3 ? V().set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(12) : undefined });
        }
      }
      // As in the game: some hold a key from the start, some press and let go at any moment, some let him rest.
      if (began && run % 3 === 2 && rnd() < dt * 1.5) pressed = !pressed;
      f.hurry = began ? urge(time - began, run % 3 === 1 || pressed ? { tuck: 1 } : {}) : 0;
      fig.update(r, r.pos, orient(r, q), dt, time);
      if (process.env.AT && Math.abs(time - process.env.AT) < 0.05) trace(fig, time);
      const what = `run ${run} ${rate} fps at ${time.toFixed(2)} s, ${f.phase}, ${(time - began).toFixed(2)} after the slip`;
      // Every segment moves on from where it was: no jump when the ragdoll takes the body, none when it gives it back.
      const jump = Math.max(...SEGMENTS.map(k => fig.world[k].p.distanceTo(fig.past[k].p))) / dt;
      if (began) watch.note('segment speed', jump, 60, what);
      watch.clothes(fig, dt, what);
      if (f.phase === 'rise' && f.active) {
        if (was !== 'rise') rise.cut();
        rise.see(fig, dt, what, f.p);
        const low = Math.min(...[PELVIS, CHEST, HEAD, HAND, HAND + 1].map(k => fig.world[k].p.y - ground.height(fig.world[k].p.x, fig.world[k].p.z)));
        rise.note('below the snow', -low, 0.3, what);
      }
      was = f.phase;
    }
    ends.push(time - began);
    watch.note('time to stand', time - began, 14, `run ${run}`);
  }
  ends.sort((a, b) => a - b);
  if (PRINT) console.log('to standing', ends[0].toFixed(1), ends[ends.length >> 1].toFixed(1), ends.at(-1).toFixed(1), parts);
  if (PRINT) { try { watch.judge(true); } finally { rise.judge(true); } }
  watch.judge();
  rise.judge();
});

test('off the board, a walk with it under the arm, and on again: no jerk, hands at the straps, boots stand still', () => {
  const watch = new Watch(), strapAt = V(), near = [9, 9, 9, 9];
  for (let run = 0; run < 24; run++) {
    const rnd = random(run * 6113 + 3), ground = hills(0.02 + 0.3 * rnd(), 0.4 * rnd(), 1), r = new Rider(ground), w = new Walker(ground), fig = new Figure(), q = Q(), rate = [30, 60, 100, 120][run % 4], dt = 1 / rate, best = [9, 9, 9, 9];
    r.place(0, 0, Math.PI * 2 * rnd(), 2 * rnd());
    let time = 0;
    const ride = () => { r.input.brake = 1; for (let k = 0; k < 120 / rate; k++) r.step(1 / 120); r.crash = 0; fig.update(r, r.pos, orient(r, q), dt, time); };
    const go = (what, long, each) => { for (let t = 0; t < long; t += dt) { time += dt; each(t); watch.see(fig, dt, `run ${run} ${rate} fps ${what} at ${t.toFixed(2)} s`, fig.root.position); } };
    const hands = first => { for (let i = 0; i < 2; i++) { strapAt.set(0.05, 0.2, i ? 0.288 : -0.288).applyQuaternion(fig.world[0].q).add(fig.world[0].p); for (const h of [HAND, HAND + 1]) best[first + i] = Math.min(best[first + i], fig.world[h].p.distanceTo(strapAt)); } };
    watch.cut();
    go('riding', 0.7, ride);
    go('off', OUT, t => { fig.buckled = { out: true, t }; ride(); hands(0); });
    w.place(r.pos.x, r.pos.z, r.heading + 2 * rnd() - 1);
    watch.cut();
    go('walking', 3, t => { w.input.y = t > 0.8 ? 1 : 0; for (let k = 0; k < 120 / rate; k++) w.step(1 / 120); w.events.length = 0; fig.updateWalk(w, dt, time); if (t > 1.2) watch.note('hand off the board', edge(fig.world[0].p, fig.world[0].q, strapAt).distanceTo(fig.world[HAND + 1].p), 0.09, `run ${run}`); });
    r.place(w.pos.x, w.pos.z, w.yaw - 1.45, 0);
    watch.cut();
    const s = { out: false, t: 0 };
    go('on', IN, t => { s.t = t; fig.buckled = s; fig.update(r, r.pos, orient(r, q), dt, time); if (t > 0.9) hands(2); });
    fig.buckled = null;
    go('riding again', 0.7, ride);
    best.forEach((d, i) => watch.note(['front strap opened', 'rear strap opened', 'front strap closed', 'rear strap closed'][i], d, 0.17, `run ${run}`));
  }
  watch.judge(PRINT);
});

test('on the chair: he takes the safety bar while it moves, lets go at chest height, and never jerks', () => {
  const watch = new Watch(), ground = hills(0), r = new Rider(ground), fig = new Figure(), q = Q().setFromAxisAngle(V().set(0, 1, 0), 0.7), at = V().set(3, 40, -8), dt = 1 / 60;
  r.place(3, -8, 0, 0);
  fig.seat = 'chair_lift';
  const frame = q.clone().multiply(Q().setFromAxisAngle(V().set(0, 1, 0), Math.PI / 2)), bar = { left: V(), right: V(), axis: V().set(0, 0, 1).applyQuaternion(frame), up: 0 };
  let near = 0, apart = 9;
  for (let i = 0; i < 60 * 14; i++) {
    const t = i / 60;
    // down from overhead, a rest in the lap, up again
    bar.up = t < 4 ? 1 : t < 6.1 ? 1 - (t - 4) / 2.1 : t < 10 ? 0 : Math.min((t - 10) / 2.1, 1);
    const a = 0.1 + 2.2 * bar.up; // it turns about a hinge behind his head
    for (const [k, z] of [['left', -0.2], ['right', 0.2]]) bar[k].set(-0.25 + 0.72 * Math.cos(a - 0.35), 1.12 + 0.72 * Math.sin(a - 0.35), z).applyQuaternion(frame).add(at);
    fig.bar = bar;
    fig.update(r, at, q, dt, t);
    if (t > 0.5) watch.see(fig, dt, `at ${t.toFixed(2)} s`, at);
    if (t > 10.45 && t < 10.75) for (let k = 0; k < 2; k++) near = Math.max(near, V().set(0, -0.085, 0).applyQuaternion(fig.world[HAND + k].q).add(fig.world[HAND + k].p).distanceTo(k ? bar.right : bar.left));
    if (t > 8 && t < 10) apart = Math.min(apart, fig.world[HAND].p.distanceTo(bar.left));
  }
  if (PRINT) console.log('glove from the tube', near.toFixed(3), 'resting', apart.toFixed(2));
  assert.ok(near < 0.09, `glove ${near.toFixed(3)} m from the tube`);
  watch.judge();
});

test('a fall can be written down as numbers and shown again exactly', () => {
  const ground = hills(0.3, 0.6), r = new Rider(ground), fig = new Figure(), copy = new Figure(), q = Q();
  r.place(0, 0, Math.PI, 11);
  let worst = 0;
  for (let i = 0; i < 260; i++) {
    if (!fig.ragdoll.active) (r.step(1 / 120), r.step(1 / 120));
    if (i === 60) fig.fall({ vel: r.vel });
    fig.update(r, r.pos, orient(r, q), 1 / 60, i / 60);
    if (i < 62 || fig.ragdoll.phase === 'rise') continue;
    copy.show(fig.save(new Float64Array(Figure.size)), 0, 1 / 60, i / 60);
    for (const k of SEGMENTS) worst = Math.max(worst, fig.world[k].p.distanceTo(copy.world[k].p));
  }
  assert.ok(worst < 0.004, `${worst} m apart`);
});

test('a measured head is met by the whole body: standing, riding, sitting', () => {
  const fig = new Figure(), eye = V(), board = { p: V().set(4, 100, -7), q: Q() }, cam = Q(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  fig.ground = hills(0);
  const parts = {};
  let worst = 0, turnOff = 0, state = '';
  for (let i = 0; i < 900; i++) {
    const t = i / 60;
    state = t < 5 ? 'still' : t < 10 ? 'ride' : 'sit';
    board.p.x += state === 'ride' ? 4 / 60 : 0;
    cam.setFromAxisAngle(Y, -1.35 + 0.3 * Math.sin(t)).multiply(Q().setFromAxisAngle(X, -0.3 + 0.2 * Math.sin(t * 1.7)));
    const p = state === 'sit' ? V().set(-0.42, 0.8, 0.02 * Math.sin(t)) : V().set(0.05 + 0.06 * Math.sin(t * 1.1), 1.52 + 0.05 * Math.sin(t * 2.3), -0.05 + 0.04 * Math.sin(t * 0.8));
    fig.pose({ board, head: { p: p.add(board.p), q: cam }, state, t }, 1 / 60);
    if (t % 5 < 1.6) continue;
    parts[state] = Math.max(parts[state] ?? 0, fig.eye(eye).distanceTo(p));
    worst = Math.max(worst, parts[state]);
    turnOff = Math.max(turnOff, Q().copy(cam).multiply(Q().setFromAxisAngle(Y, Math.PI / 2)).angleTo(fig.world[HEAD].q));
  }
  if (PRINT) console.log('eye off by', parts, 'm, turned off by', turnOff.toFixed(3));
  assert.ok(worst < 0.03, `eye ${worst} m away`);
  assert.ok(turnOff < 0.05, `head ${turnOff} rad off`);
});

test('a knock moves the body and it catches itself', () => {
  const ground = hills(0.2, 0.2), r = new Rider(ground), fig = new Figure(), calm = new Figure(), q = Q(), watch = new Watch();
  r.place(0, 0, Math.PI, 8);
  let most = 0, left = 0;
  for (let i = 0; i < 300; i++) {
    r.step(1 / 120), r.step(1 / 120);
    if (i === 90) fig.knock({ part: 'shoulder', impulse: V().set(140, 0, 0), point: fig.world[8].p.clone() });
    for (const f of [fig, calm]) f.update(r, r.pos, orient(r, q), 1 / 60, i / 60);
    watch.see(fig, 1 / 60, 'knock', r.pos);
    const off = fig.world[HEAD].p.distanceTo(calm.world[HEAD].p);
    most = Math.max(most, off);
    left = off;
  }
  if (PRINT) console.log('head thrown', most.toFixed(3), 'm, after', left.toFixed(3));
  assert.ok(most > 0.08 && most < 0.7, `thrown ${most}`);
  assert.ok(left < 0.03, `still ${left} off`);
  watch.judge();
});
