// What the body does in many different falls, in numbers. node tools/rider/falls.mjs [falls] [--list]
// "up": the board stands higher over the snow than the hips by more than 25 cm while the trunk lies on the snow.
import { THREE, Figure, Rider, hills, orient } from './headless.mjs';
import { urge } from '../../src/motion/fall.js';
import { BOARD, PELVIS, CHEST, HEAD, HAND } from '../../src/motion/skeleton.js';
/** Only bones are judged here, and nothing of what he wears moves them: his clothes and the snow on them stand still, which saves four fifths of the time. The clothes in a fall are judged in motion.test.js. */
const body = () => { const fig = new Figure(); fig.dress.cloth.update = fig.dress.snow.update = () => {}; return fig; };

const V = () => new THREE.Vector3(), n = V(), a = V();
export function random(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 2 ** 32);
}
/** One fall of a rider at some speed on some hill. each(fig, dt, time since the slip) is called for every picture. */
export function fallOnce(run, each, tune) {
  const rnd = random(run * 104729 + 5), slope = 0.1 + 0.4 * rnd(), ground = hills(slope, rnd(), rnd() > 0.4 ? 1 : rnd()), r = new Rider(ground), fig = body(), q = new THREE.Quaternion(), dt = 1 / 60;
  r.place(0, 0, 2 * Math.PI * rnd(), 2 + 20 * rnd());
  const when = 0.6 + 2.5 * rnd(), kick = rnd() < 0.3 ? V().set(0, -4 - 8 * rnd(), 0) : null, spin = rnd() < 0.3 ? V().set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(12) : undefined;
  let time = 0, began = 0;
  tune?.(fig);
  for (let i = 0; i < 60 * 30; i++) {
    time += dt;
    if (!fig.ragdoll.active) {
      if (began) break;
      Object.assign(r.input, { steer: Math.sin(time * 3 + run), jump: time % 1.4 > 0.7 });
      r.step(1 / 120), r.step(1 / 120);
      r.crash = 0;
      if (time > when) {
        began = time;
        fig.fall({ vel: kick ? r.vel.clone().add(kick) : r.vel, spin });
      }
    }
    fig.update(r, r.pos, orient(r, q), dt, time);
    if (began) each(fig, dt, time - began, ground);
  }
  return { time: time - began, slope };
}
/** Height of a segment over the snow, square to the hill. */
export function over(fig, k, ground) {
  const p = fig.world[k].p, s = ground.sample(p.x, p.z);
  return (p.y - s.y) / Math.hypot(s.gx, 1, s.gz);
}
/** How long the board stays up in the air while the trunk is on the snow: longest stretch, sum, and time on the snow. */
export function boardUp(run, tune) {
  let now = 0, longest = 0, sum = 0, lying = 0, legs = 0;
  const end = fallOnce(run, (fig, dt, t, ground) => {
    const f = fig.ragdoll;
    if (f.phase === 'rise') return;
    const trunk = Math.min(over(fig, CHEST, ground), over(fig, PELVIS, ground), over(fig, HEAD, ground)) < 0.3;
    if (!trunk) return void (now = Math.max(0, now - dt));
    lying += dt;
    const up = over(fig, BOARD, ground) - Math.max(over(fig, PELVIS, ground), 0) > 0.25;
    now = up ? now + dt : 0;
    if (up) sum += dt;
    longest = Math.max(longest, now);
  }, tune);
  return { run, longest, sum, lying, time: end.time, slope: end.slope };
}
/** Sitting up from the back: how high the seat gets off the snow before the weight comes over the board. Null when he gets up another way.
 *  key: the player wants on from the first moment, so he gets up out of the slide. */
export function seatUp(run, key = false) {
  let most = null;
  fallOnce(run, (fig, dt, t, ground) => {
    const f = fig.ragdoll, part = f.got / f.long;
    if (key) f.hurry = 1;
    if (f.phase === 'rise' && f.up === 'sit' && f.from < -0.6 && part > 0.1 && part < 0.45) most = Math.max(most ?? 0, over(fig, PELVIS, ground));
  });
  return most;
}
/** Seconds in which a forearm or glove goes through a leg while he gets up. */
export function armThroughLeg(run) {
  const ends = (w, k, y0, y1) => [y0, y1].map(y => V().set(0, y, 0).applyQuaternion(w[k].q).add(w[k].p)), leg = new THREE.Line3(), p = V(), c = V();
  let bad = 0;
  fallOnce(run, (fig, dt) => {
    if (fig.ragdoll.phase !== 'rise') return;
    const w = fig.world;
    for (const arm of [7, 9])
      for (const [k, y0, y1] of [[4, 0.44, 0.84], [6, 0.44, 0.84], [3, 0.05, 0.42], [5, 0.05, 0.42]]) {
        const [a, b] = ends(w, arm, -0.08, 0.27);
        leg.set(...ends(w, k, y0, y1));
        for (let i = 0; i <= 12; i++) if (leg.closestPointToPoint(p.copy(a).lerp(b, i / 12), true, c).distanceTo(p) < 0.075) { bad += dt; break; }
      }
  });
  return bad;
}
/** The test: nobody lies on the snow with a heavy board standing in the air. A somersault at speed throws the legs over once, so a single fall
 *  may take a little longer; what counts is that it stays rare and short. */
export function checkBoards(assert, from, to) {
  const all = Array.from({ length: to - from }, (_, i) => boardUp(from + i)), long = all.filter(o => o.longest > 0.4), worst = all.reduce((a, b) => (b.longest > a.longest ? b : a)), sum = k => all.reduce((s, o) => s + o[k], 0);
  assert.ok(worst.longest < 0.9, `fall ${worst.run}: board up for ${worst.longest.toFixed(2)} s`);
  assert.ok(long.length <= 0.04 * all.length, `${long.length} of ${all.length} falls with the board up for over 0.4 s`);
  assert.ok(sum('sum') < 0.02 * sum('lying'), `board up ${((100 * sum('sum')) / sum('lying')).toFixed(1)}% of the time on the snow`);
  assert.ok(all.every(o => o.time < 20), 'someone never gets up');
}
let mountain;
export async function realGround() {
  if (mountain) return mountain;
  const { readFileSync } = await import('node:fs'), { Ground } = await import('../../src/ground.js');
  const dir = new URL('../../data/baked/', import.meta.url), f32 = n => { const b = readFileSync(new URL(n, dir)); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
  return (mountain = new Ground(JSON.parse(readFileSync(new URL('terrain.json', dir))), f32('height_2m.f32'), readFileSync(new URL('control_4m.rgba', dir))));
}
/** A jump with a somersault that does not come round, straight down the hill at 60 km/h, from `count` places a hand apart: a long tumble that often
 *  comes over his feet. stood: the longest he stands upright on his board in the middle of the fall, s. caught: he rode on from there, with `speed`. */
export async function tumbles(from, count, each) {
  const ground = await realGround(), all = [], dt = 1 / 60;
  for (let k = from; k < from + count; k++) {
    const x = 2440 + (k % 5) * 0.1 + Math.floor(k / 20) * 0.013, z = 40 + (k >> 2) * 0.1, r = new Rider(ground), fig = body(), q = new THREE.Quaternion();
    ground.normal(x, z, n);
    r.place(x, z, Math.atan2(n.x, -n.z), 17);
    let fell = 0, down = false, now = 0, stood = 0, t = 0;
    r.onFall = e => (fell || ((fell = t), fig.fall({ cause: e.cause, vel: e.vel.clone() })), true);
    for (; t < 20; t += dt) {
      Object.assign(r.input, { tuck: 1, steer: 0, brake: 0, jump: t >= 1.2 && t < 1.42, pitch: t >= 1.5 && t < 3 ? 1 : 0, grab: '' });
      const f = fig.ragdoll;
      if (!fell) r.step(dt / 2);
      if (!fell) r.step(dt / 2);
      else if (((f.hurry = 1), !f.active)) break;
      fig.update(r, r.pos, orient(r, q), dt, t);
      if (fell) each?.(fig, dt, k);
      if (!fell || !f.active) continue;
      const w = fig.world, s = ground.sample(w[PELVIS].p.x, w[PELVIS].p.z);
      n.set(-s.gx, 1, -s.gz).normalize();
      const trunk = a.set(0, 1, 0).applyQuaternion(w[CHEST].q).dot(n), legs = a.subVectors(w[PELVIS].p, w[BOARD].p).dot(n);
      down ||= trunk < 0.2 || over(fig, PELVIS, ground) < 0.35;
      now = down && f.phase !== 'rise' && trunk > 0.5 && legs > 0.35 && over(fig, BOARD, ground) < 0.35 ? now + dt : 0;
      stood = Math.max(stood, now);
    }
    if (fell) all.push({ k, stood, time: t - fell, caught: fig.ragdoll.caught, speed: fig.ragdoll.velocity.length() });
  }
  return all;
}
/** Falls on real slopes from a slow slip to a crash at full speed. key: the player wants on, as in the game. */
export async function bySpeed(speeds = [3, 6, 10, 15, 20, 25], each = 16, key = true) {
  const ground = await realGround();
  const places = [[2440, 40], [-4231, 331], [-5200, 420], [2250, -40]], dt = 1 / 60;
  return speeds.map(speed => {
    const falls = [];
    for (let i = 0; i < each; i++) {
      const [x, z] = places[i % 4], r = new Rider(ground), fig = body(), q = new THREE.Quaternion(), rnd = random(i * 7919 + 3);
      const px = x + 30 * rnd() - 15, pz = z + 30 * rnd() - 15;
      ground.normal(px, pz, n);
      r.place(px, pz, Math.atan2(n.x, -n.z) + 1.4 * rnd() - 0.7, speed);
      for (let k = 0; k < 12; k++) (r.step(dt / 2), r.step(dt / 2), (r.crash = 0), fig.update(r, r.pos, orient(r, q), dt, k * dt));
      fig.fall({ vel: r.vel, spin: V().set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.3 * speed) });
      let t = 0, way = '', lay = 0;
      for (; fig.ragdoll.active && t < 25; t += dt) {
        const f = fig.ragdoll;
        f.hurry = urge(t, key ? { tuck: 1 } : {});
        fig.update(r, r.pos, orient(r, q), dt, 1 + t);
        if (f.phase === 'rise') lay ||= t;
        if (f.phase === 'rise') way = f.way ?? (f.up === 'sit' ? (f.arc ? 'spin' : 'heel') : 'toe');
      }
      falls.push({ t, lay, pain: fig.ragdoll.pain, way });
    }
    return { speed, falls };
  });
}
if (process.argv[1]?.endsWith('falls.mjs')) {
  if (process.argv.includes('--speed'))
    for (const key of [true, false]) {
      console.log(key ? 'key held' : 'no key');
      for (const { speed, falls } of await bySpeed(undefined, 16, key)) {
        const t = falls.map(f => f.t).sort((a, b) => a - b), p = falls.map(f => f.pain).sort((a, b) => a - b), ways = {};
        for (const f of falls) ways[f.way] = (ways[f.way] ?? 0) + 1;
        console.log(`  ${(speed * 3.6).toFixed().padStart(3)} km/h: down ${t[8].toFixed(1)} s (${t[1].toFixed(1)} to ${t[14].toFixed(1)}), never over ${t[15].toFixed(1)}, lies ${falls.map(f => f.lay).sort((a, b) => a - b)[8].toFixed(1)} s of it, pain ${p[8].toFixed(2)}, up by`, JSON.stringify(ways));
      }
    }
  if (process.argv.includes('--speed')) process.exit(0);
  const all = Array.from({ length: +(process.argv[2] ?? 200) }, (_, i) => boardUp(i)), by = k => all.map(o => o[k]).sort((x, y) => x - y), at = (l, p) => l[Math.floor((l.length - 1) * p)].toFixed(2);
  const L = by('longest'), sum = k => all.reduce((s, o) => s + o[k], 0);
  console.log(`board up while lying: ${((100 * sum('sum')) / sum('lying')).toFixed(1)}% of the time; longest stretch middle ${at(L, 0.5)} s, 9 in 10 under ${at(L, 0.9)}, worst ${at(L, 1)}; over 0.5 s in ${L.filter(x => x > 0.5).length} of ${L.length}`);
  console.log(`to standing: middle ${at(by('time'), 0.5)} s, 9 in 10 under ${at(by('time'), 0.9)}`);
  if (process.argv.includes('--list')) for (const o of all.sort((x, y) => y.longest - x.longest).slice(0, 12)) console.log(o.run, 'longest', o.longest.toFixed(2), 'lying', o.lying.toFixed(1), 'slope', o.slope.toFixed(2));
}
