// Getting up after a fall, in numbers, on the real mountain: steep and flat, groomed and deep, 20 to 90 km/h.   node tools/rider/getup.mjs [falls] [--list] [--one=12]
// Measured on the skin he is drawn with, not on his bones: how far seat, hands, knees and board are in the snow or float above it while they carry him,
// how fast his joints turn, how hard anything jerks, where nothing moves although he is not up yet, and whether his weight has something under it.
import { readFileSync } from 'node:fs';
import { fork } from 'node:child_process';
import { THREE, Figure, Rider, orient } from './headless.mjs';
import { geometry } from '../../src/figure.js';
import { urge } from '../../src/motion/fall.js';
import { random, realGround } from './falls.mjs';
import { BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, MASS, SEGMENTS } from '../../src/motion/skeleton.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), n = V(), a = V(), b = V(), q = Q(), { max, min, abs } = Math;
/** For every bone the corners of the skin that can touch the snow first: the outermost in 90 directions. */
const skin = (() => {
  const file = readFileSync(new URL('../../public/rider/shell.bin', import.meta.url)), g = geometry(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, by = {};
  for (let i = 0; i < P.count; i++) { const k = [0, 1, 2, 3].reduce((m, j) => (W.getComponent(i, j) > W.getComponent(i, m) ? j : m), 0); (by[I.getComponent(i, k)] ??= []).push([P.getX(i), P.getY(i), P.getZ(i)]); }
  const out = {};
  for (const [bone, l] of Object.entries(by)) {
    const pick = new Set();
    for (let k = 0; k < 90; k++) {
      const y = 1 - (2 * k + 1) / 90, r = Math.sqrt(1 - y * y), t = k * 2.39996, d = [r * Math.cos(t), y, r * Math.sin(t)];
      let best = -1e9, at;
      for (const p of l) { const s = p[0] * d[0] + p[1] * d[1] + p[2] * d[2]; if (s > best) ((best = s), (at = p)); }
      pick.add(at);
    }
    out[bone] = [...pick];
  }
  return out;
})();
const PARTS = { seat: [PELVIS], 'hand 0': [HAND], 'hand 1': [HAND + 1], 'knee 0': [SHIN], 'knee 1': [SHIN + 2], thighs: [THIGH, THIGH + 2], board: [BOARD], head: [HEAD], back: [CHEST] };
/** Height of the lowest corner of a part over the snow, square to the hill, m. */
export function gap(fig, bones, ground, where) {
  let low = 9;
  for (const k of bones) {
    const o = fig.world[k];
    for (const p of skin[k] ?? []) {
      a.set(...p).applyQuaternion(o.q).add(o.p);
      const s = ground.sample(a.x, a.z), h = (a.y - s.y) / Math.hypot(s.gx, 1, s.gz);
      if (h < low) ((low = h), where?.copy(a));
      if (where && h < 0.035) (where.all ??= []).push([a.x, a.y, a.z]);
    }
  }
  return low;
}
const JOINTS = { back: [PELVIS, CHEST], neck: [CHEST, HEAD], shoulder0: [CHEST, ARM], shoulder1: [CHEST, ARM + 2], elbow0: [ARM, FORE], elbow1: [ARM + 2, FORE + 2], hip0: [PELVIS, THIGH], hip1: [PELVIS, THIGH + 2], knee0: [THIGH, SHIN], knee1: [THIGH + 2, SHIN + 2], trunk: [null, PELVIS] };
/** Four kinds of snow, places found on the map itself. */
export async function places() {
  const g = await realGround(), out = [], rnd = random(77), want = [['flat groomed', 0.03, 0.12, 1], ['flat deep', 0.03, 0.12, 0], ['slope groomed', 0.2, 0.32, 1], ['slope deep', 0.2, 0.32, 0], ['steep groomed', 0.42, 0.6, 1], ['steep deep', 0.5, 0.7, 0]];
  const have = want.map(() => []);
  for (let i = 0; i < 400000 && have.some(l => l.length < 8); i++) {
    const x = -7000 + 11000 * rnd(), z = -1500 + 3500 * rnd(), s = g.sample(x, z), slope = Math.hypot(s.gx, s.gz), gx = s.gx / slope, gz = s.gz / slope;
    const k = want.findIndex(([, lo, hi, soft], j) => have[j].length < 8 && slope > lo && slope < hi && (soft ? g.surface(x, z, 0) > 0.9 : g.surface(x, z, 0) < 0.05));
    if (k < 0 || g.surface(x, z, 1) > 0.02) continue;
    // the same kind of ground for 40 m down the hill, no cliff, no wall
    let even = true;
    for (let d = 10; d <= 40 && even; d += 5) { const t = g.sample(x - gx * d, z - gz * d), l = Math.hypot(t.gx, t.gz); even = l > want[k][1] * 0.5 && l < want[k][2] * 1.3 && g.surface(x - gx * d, z - gz * d, 1) < 0.05 && abs(g.surface(x - gx * d, z - gz * d, 0) - want[k][3]) < 0.3; }
    if (even) have[k].push([x, z]);
  }
  want.forEach(([name], k) => out.push({ name, at: have[k] }));
  return out;
}
const PROCS = 4, SPEEDS = [20, 35, 50, 65, 80, 90];
/** One fall. each(fig, dt, t, ground) sees every picture of it and of the second after. */
export async function getUp(i, each, tune) {
  const ground = await realGround(), all = (await (places.done ??= places())), kind = all[i % all.length], kmh = SPEEDS[(i + Math.floor(i / 6)) % 6], [x, z] = kind.at[Math.floor(i / 6) % kind.at.length], rnd = random(i * 7919 + 3), dt = 1 / 60;
  const r = new Rider(ground), fig = new Figure(), turn = Q(), key = i % 4 < 2;
  fig.dress.cloth.update = fig.dress.snow.update = () => {};
  tune?.(fig);
  ground.normal(x, z, n);
  r.place(x, z, Math.atan2(n.x, -n.z) + 1.4 * rnd() - 0.7, kmh / 3.6);
  for (let k = 0; k < 24; k++) (Object.assign(r.input, { steer: rnd() > 0.5 ? 0.6 : -0.6 }), r.step(dt / 2), r.step(dt / 2), (r.crash = 0), fig.update(r, r.pos, orient(r, turn), dt, k * dt));
  const vel = r.vel.clone();
  if (i % 5 === 4) vel.y -= 5; // out of a bad landing
  fig.fall({ vel, spin: V().set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar((0.35 * kmh) / 3.6) });
  let t = 0, after = 0;
  for (; t < 30 && after < 1; t += dt) {
    const f = fig.ragdoll;
    if (f.active) f.hurry = urge(t, key ? { tuck: 1 } : {});
    else {
      if (!after) {
        r.place(f.center.x, f.center.z, f.heading, 0);
        r.vel.copy(f.velocity);
      }
      after += dt;
      Object.assign(r.input, { steer: 0, tuck: 1, jump: false });
      r.step(dt / 2), r.step(dt / 2);
      r.crash = 0;
    }
    fig.update(r, r.pos, orient(r, turn), dt, 1 + t);
    each(fig, dt, t, ground, after);
  }
  return { i, kmh, kind: kind.name, key, x, z };
}
/** Everything that is asked of getting up, for one fall. */
export async function judge(i, tune, tell) {
  const o = { deep: {}, float: {}, spin: {}, still: 0, lying: 0, rise: 0, stall: 0, jerk: 0, jerkAt: '', pop: 0, off: 0, offFor: 0 }, was = {}, wasV = {}, com = V(), comWas = V(), comV = V(), comA = V(), vWas = V();
  let quiet = 0, seen = 0, phase = '', wasQ = {}, lies = 0, idle = [];
  const worst = (l, k, v, t) => { if (v > (l[k]?.[0] ?? 0)) l[k] = [v, t]; };
  const info = await getUp(i, (fig, dt, t, ground, after) => {
    const f = fig.ragdoll, w = fig.world, rising = f.phase === 'rise' && f.active, part = f.got / f.long;
    if (after) o.sink = max(o.sink ?? 0, -gap(fig, [BOARD], ground));
    if (!f.active && !after) return;
    // seconds he lies there: slow, and nothing happens yet
    if (f.active && !rising) { if (f.velocity.length() < 1) lies += dt; }
    if (rising && phase !== 'rise') { o.lying = lies; o.began = t; o.up = f.up; o.way = f.way; o.pain = f.pain; o.moving = f.velocity.length(); o.slid = f.fast; o.hand = f.hand; }
    if (!rising && phase === 'rise') o.rise = t - o.began;
    const handover = rising && phase !== 'rise' ? 0 : seen;
    // ---- speeds and jerks, seen from the frame he gets up in (it slides with him)
    const drift = f.active ? f.velocity : null;
    com.set(0, 0, 0);
    let mass = 0, move = 0;
    for (const k of SEGMENTS) {
      a.copy(w[k].p);
      if (k === PELVIS || k === CHEST) a.add(b.set(0, k === CHEST ? 0.33 : 0, 0).applyQuaternion(w[k].q));
      if (k === THIGH || k === THIGH + 2) a.add(b.set(0, 0.62, 0).applyQuaternion(w[k].q));
      if (k === HAND || k === HAND + 1) a.add(b.set(0, -0.1, 0).applyQuaternion(w[k].q));
      com.addScaledVector(a, MASS[k]); mass += MASS[k];
      const p = (was[k] ??= a.clone()), v = b.subVectors(a, p).divideScalar(dt);
      if (drift && rising) v.sub(drift);
      if (!rising && f.active) v.sub(f.velocity);
      if (phase === 'rise' || rising) {
        move = max(move, v.length());
        // the change of speed from one picture to the next, m/s: a pop is a large one
        if (wasV[k] && phase === 'rise') { const j = v.distanceTo(wasV[k]); if (t - o.began < 0.045) { if (j * dt > o.pop) ((o.pop = j * dt), (o.popAt = `${k} in picture ${Math.round((t - o.began) / dt) + 1}`)); } else if (after === 0 && part > 0 && j > o.jerk) ((o.jerk = j), (o.jerkAt = `${k} at ${part.toFixed(2)}`)); }
      }
      (wasV[k] ??= V()).copy(v);
      p.copy(w[k].p).add(k === PELVIS || k === CHEST ? b.set(0, k === CHEST ? 0.33 : 0, 0).applyQuaternion(w[k].q) : k === THIGH || k === THIGH + 2 ? b.set(0, 0.62, 0).applyQuaternion(w[k].q) : k === HAND || k === HAND + 1 ? b.set(0, -0.1, 0).applyQuaternion(w[k].q) : b.set(0, 0, 0));
    }
    com.divideScalar(mass);
    for (const [name, [from, to]] of Object.entries(JOINTS)) {
      const now = from === null ? w[to].q.clone() : w[from].q.clone().conjugate().multiply(w[to].q);
      // two pictures into it: before that it is still the tumble's own speed
      if (wasQ[name] && (phase === 'rise' && rising ? t - o.began > 0.1 : after > 0)) worst(o.spin, name, now.angleTo(wasQ[name]) / dt, after ? 1 + after : part);
      wasQ[name] = now;
    }
    // ---- nothing moves, although he is not up yet
    if (rising) {
      quiet = move < 0.16 ? quiet + dt : 0;
      if (quiet > o.stall) ((o.stall = quiet), (o.stallAt = part));
    }
    // ---- snow
    const sat = f.up === 'sit';
    if (rising && f.up !== 'feet') {
      const low = {};
      for (const [name, bones] of Object.entries(PARTS)) low[name] = gap(fig, bones, ground);
      if (t - o.began > 0.25) for (const name in low) worst(o.deep, name, -low[name], part);
      const s = t - o.began;
      if (s > 0.35) {
        if (sat && part < 0.48) worst(o.float, 'seat', min(low.seat, low.thighs), part);
        if (!sat && part < 0.5) worst(o.float, 'knees', min(low['knee 0'], low['knee 1']), part);
        for (let k = 0; k < 2; k++) if (fig.carrier.firm[k].value.x > 0.85) worst(o.float, `hand ${k}`, low[`hand ${k}`], part);
        if (part > 0.6) worst(o.float, 'board', low.board, part);
      }
      // ---- is there something under his weight? The push of the ground goes through the middle of the body; where it meets the snow a part of him must be.
      if (phase === 'rise') {
        comV.subVectors(com, comWas).divideScalar(dt);
        if (vWas.on) comA.lerp(a.subVectors(comV, vWas).divideScalar(dt), 1 - Math.exp(-14 * dt));
        vWas.copy(comV); vWas.on = true;
        const y = ground.height(com.x, com.z), tall = com.y - y;
        a.copy(comA); a.y += 9.81;
        a.multiplyScalar(tall / max(a.y, 3));
        const zx = com.x - a.x, zz = com.z - a.z, pts = [];
        const at = V(); at.all = [];
        gap(fig, [PELVIS, 17, THIGH, THIGH + 2, HAND, HAND + 1, SHIN, SHIN + 2, BOARD, CHEST, ARM, ARM + 2, FORE, FORE + 2, FOOT, FOOT + 1, HEAD, 16], ground, at);
        const d = outside(at.all, zx, zz);
        o.trail = d;
        if (part > 0.05 && t - o.began > 0.3) { if (d > o.off) ((o.off = d), (o.offAt = part)); if (d > 0.12) o.offFor += dt; }
        tell?.({ t: t - o.began, part, com: tall, x: b.copy(com).sub(f.p).applyQuaternion(q.copy(f.q).conjugate()).x, zx: b.set(zx, y, zz).sub(f.p).applyQuaternion(q).x, d, low, move, f, fig });
      }
    }
    comWas.copy(com);
    phase = f.active ? f.phase : 'ride';
    seen++;
  }, tune);
  // In deep snow board, boots and knees sink as they do when he rides there: only what is deeper than that is wrong.
  for (const k of ['board', 'knee 0', 'knee 1']) if (o.deep[k]) o.deep[k][0] = max(0, o.deep[k][0] - max(0, o.sink - 0.03));
  return Object.assign(o, info, { time: o.lying + o.rise });
}
/** How far a point lies outside the outline of others, seen from above, m. */
function outside(l, x, z) {
  if (l.length < 1) return 1;
  const p = l.map(k => [k[0], k[2]]).sort((u, v) => u[0] - v[0] || u[1] - v[1]), half = l => { const h = []; for (const k of l) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (k[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (k[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(k); } return h.slice(0, -1); };
  const h = [...half(p), ...half(p.slice().reverse())];
  if (h.length < 1) return Math.hypot(p[0][0] - x, p[0][1] - z);
  let inside = h.length > 2, near = 9;
  for (let i = 0; i < h.length; i++) {
    const [ax, az] = h[i], [bx, bz] = h[(i + 1) % h.length], dx = bx - ax, dz = bz - az, u = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (dx * (z - az) - dz * (x - ax) < 0) inside = false;
    near = min(near, Math.hypot(x - ax - u * dx, z - az - u * dz));
  }
  return inside ? 0 : near;
}
if (process.argv[1]?.endsWith('getup.mjs')) {
  const one = process.argv.find(k => k.startsWith('--one='));
  if (one) {
    let k = 0;
    const o = await judge(+one.slice(6), null, s => {
      if (k++ % 4) return;
      const c = v => (100 * v).toFixed(0).padStart(4), w = s.fig.world;
      console.log(`${s.t.toFixed(2)} s ${s.part.toFixed(2)}  height ${c(s.com)} at ${c(s.x)} push at ${c(s.zx)} outside ${c(s.d)}  moves ${s.move.toFixed(1)}  ` + Object.entries(s.low).map(([k, v]) => k + c(v)).join(' ') + '  firm ' + s.fig.carrier.firm.map(o => o.value.x.toFixed(1)).join(' '));
    });
    console.log(o);
    process.exit(0);
  }
  const count = +(process.argv[2] ?? 48), all = [];
  const part = process.argv.find(k => k.startsWith('--part='));
  if (part) {
    for (let i = +part.slice(7); i < count; i += PROCS) process.send(await judge(i));
    process.exit(0);
  }
  await Promise.all(Array.from({ length: PROCS }, (_, k) => new Promise((done, bad) => fork(process.argv[1], [String(count), `--part=${k}`]).on('message', o => (all[o.i] = o)).on('exit', code => (code ? bad(Error(`part ${k} failed`)) : done())))));
  const cm = v => (100 * v).toFixed(1).padStart(5), by = (l, p) => l.slice().sort((x, y) => x - y)[Math.round((l.length - 1) * p)], line = (name, l, f = cm) => console.log(name.padEnd(34), 'middle', f(by(l, 0.5)), ' 9 in 10 under', f(by(l, 0.9)), ' worst', f(by(l, 1)), ' fall', all[l.indexOf(max(...l))]?.i);
  if (process.argv.includes('--list')) for (const o of all) console.log(`${String(o.i).padStart(2)} ${String(o.kmh)} km/h ${o.kind.padEnd(13)} ${o.key ? 'key' : '   '} pain ${o.pain?.toFixed(1)} lies ${o.lying.toFixed(1)} + up ${o.rise.toFixed(1)} s, ${o.way}; stall ${o.stall.toFixed(2)}@${o.stallAt?.toFixed(2)} pop ${cm(o.pop)} jerk ${o.jerk.toFixed(1)} (${o.jerkAt}) off ${cm(o.off)}@${o.offAt?.toFixed(2)} for ${o.offFor.toFixed(2)} s | in ` + Object.entries(o.deep).filter(e => e[1][0] > 0.03).map(([k, v]) => `${k} ${cm(v[0])}@${v[1].toFixed(2)}`).join(' ') + ' | over ' + Object.entries(o.float).filter(e => e[1][0] > 0.03).map(([k, v]) => `${k} ${cm(v[0])}@${v[1].toFixed(2)}`).join(' '));
  if (process.argv.includes('--list')) {
    for (const k of Object.keys(JOINTS)) console.log(k.padEnd(10), 'fastest', all.filter(o => o.spin[k]).sort((x, y) => y.spin[k][0] - x.spin[k][0]).slice(0, 8).map(o => `${o.i}: ${o.spin[k][0].toFixed(0)}@${o.spin[k][1].toFixed(2)}`).join('  '));
    console.log('jump      ', all.slice().sort((x, y) => y.pop - x.pop).slice(0, 12).map(o => `${o.i}: ${cm(o.pop)} ${o.popAt}`).join('  '));
    console.log('jerk      ', all.slice().sort((x, y) => y.jerk - x.jerk).slice(0, 12).map(o => `${o.i}: ${o.jerk.toFixed(1)} ${o.jerkAt}`).join('  '));
  }
  const sec = v => v.toFixed(2).padStart(5);
  for (const key of [true, false]) for (const hard of [false, true]) { const l = all.filter(o => o.key === key && o.pain > 0.45 === hard).map(o => o.time); if (l.length) console.log(`still to riding, ${hard ? 'hard fall' : 'slip     '}, ${key ? 'key held' : 'no key  '} (${l.length})`, sec(by(l, 0)), sec(by(l, 0.5)), sec(by(l, 1)), 's'); }
  line('getting up itself, s', all.map(o => o.rise), sec);
  line('nothing moves for, s', all.map(o => o.stall), sec);
  line('jump as he begins, cm', all.map(o => o.pop));
  line('jerk, m/s in one picture', all.map(o => o.jerk), sec);
  line('weight beside every support, cm', all.map(o => o.off));
  line('  for longer than 12 cm, s', all.map(o => o.offFor), sec);
  for (const k of Object.keys(PARTS)) line(`${k} in the snow, cm`, all.map(o => o.deep[k]?.[0] ?? 0));
  for (const k of ['seat', 'knees', 'hand 0', 'hand 1', 'board']) line(`${k} floats, cm`, all.map(o => o.float[k]?.[0] ?? 0));
  for (const k of Object.keys(JOINTS)) line(`${k} turns, rad/s`, all.map(o => o.spin[k]?.[0] ?? 0), sec);
  const ways = {};
  for (const o of all) ways[o.way] = (ways[o.way] ?? 0) + 1;
  console.log('up by', JSON.stringify(ways));
}
