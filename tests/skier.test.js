// The skier's body: whatever keys come, his boots stand on his skis, the skis lie on the snow, no joint goes past its limit and nothing jumps. In a fall the
// skis come off, stay on the snow and are on his feet again when he stands; a film of it shows the same; on foot he has them on his shoulder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE, Figure, Rider, hills, orient } from '../tools/rider/headless.mjs';
import { random } from '../tools/rider/falls.mjs';
import { game } from '../tools/rider/skisheet.mjs';
import { CRAFTS } from '../src/crafts/index.js';
import { IN, OUT } from '../src/motion/bindings.js';
import { Cloth } from '../src/motion/cloth.js';
import { shoulderAhead } from '../src/figure.js';
import { SKI, POLE, SHIN, THIGH, HAND, PELVIS, HEAD, SEGMENTS } from '../src/motion/skeleton.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), a = V(), b = V(), DT = 1 / 60;
const naked = fig => ((fig.dress.cloth.update = fig.dress.snow.update = () => {}), fig);
const most = () => { const top = {}; return { note: (k, v, where) => { if (!(v <= (top[k]?.v ?? -Infinity))) top[k] = { v, where }; }, under: (k, limit) => assert.ok(top[k].v < limit, `${k}: ${top[k].v.toFixed(3)}, not under ${limit} (${top[k].where})`), top }; };
/** Where a drawn bone is in the world. */
const bone = (fig, k, out) => (fig.root.updateMatrixWorld(true), out.setFromMatrixPosition(fig.bones[k].matrixWorld));
const knee = (w, k) => a.set(0, 1, 0).applyQuaternion(w[SHIN + 2 * k].q).angleTo(b.set(0, 1, 0).applyQuaternion(w[THIGH + 2 * k].q));

test('any keys in any order: boots on the skis, skis on the snow, knees bend as knees do, nothing jumps', () => {
  const top = most();
  for (let seed = 0; seed < 6; seed++) {
    const rnd = random(seed * 7919 + 3), g = hills(0.04 + 0.4 * rnd(), rnd(), rnd()), r = new Rider(g), fig = naked(new Figure()), q = Q(), was = [HAND, HAND + 1, HEAD].map(() => V()), turned = SEGMENTS.map(() => Q());
    r.mount(CRAFTS.skis);
    r.place(0, 0, 6.28 * rnd(), 14 * rnd());
    let next = 0, lies = 0;
    for (let t = 0; t < 18; t += DT) {
      if (t >= next) {
        next = t + 0.15 + 1.2 * rnd();
        const k = rnd();
        Object.assign(r.input, { steer: k < 0.5 ? (rnd() < 0.5 ? -1 : 1) * (rnd() < 0.7 ? 1 : rnd()) : 0, tuck: rnd() < 0.35 ? 1 : 0, brake: rnd() < 0.22 ? 1 : 0, jump: rnd() < 0.25, pitch: rnd() < 0.15 ? 2 * rnd() - 1 : 0, grab: rnd() < 0.3 ? ['indy', 'mute', 'tail'][Math.floor(3 * rnd())] : '' });
      }
      r.step(DT / 2), r.step(DT / 2);
      r.crash = 0;
      fig.update(r, r.pos, orient(r, q), DT, t);
      const w = fig.world, where = `seed ${seed}, ${t.toFixed(2)} s, ${r.grounded ? 'snow' : 'air'}, ${JSON.stringify(r.input)}`;
      lies = r.grounded ? lies + DT : 0;
      for (const k of [0, 1]) {
        assert.ok(bone(fig, SKI + 3 * k, a).distanceTo(w[1 + k].p) < 1e-3, 'a ski is where its boot is');
        if (lies > 0.4) { // he stands as deep in as he sinks, and the leg that has pushed swings over the snow
          const o = r.skis[k];
          a.sub(o.at).addScaledVector(r.normal, r.sink);
          if (!(o.up > 0.005)) top.note('ski off the snow', Math.abs(a.dot(r.normal)), where);
          top.note('ski beside its track', Math.abs(a.dot(b.crossVectors(o.along, r.normal).normalize())), where);
          top.note('ski turned from its track', b.set(1, 0, 0).applyQuaternion(w[1 + k].q).angleTo(o.along), where);
        }
        top.note('knee', knee(w, k), where);
        const tip = bone(fig, POLE + k, a), P = b.set(0, -1.14, 0).applyMatrix4(fig.bones[POLE + k].matrixWorld);
        if (tip.y > g.height(tip.x, tip.z)) top.note('pole in the snow', g.height(P.x, P.z) - P.y, where);
      }
      SEGMENTS.forEach((k, i) => (t > 3 * DT && top.note('turning, rad/s', w[k].q.angleTo(turned[i]) / DT, where), turned[i].copy(w[k].q)));
      [HAND, HAND + 1, HEAD].forEach((k, i) => (a.subVectors(w[k].p, w[PELVIS].p), t > 3 * DT && top.note('hands and head, m/s', a.distanceTo(was[i]) / DT, where), was[i].copy(a)));
    }
  }
  if (process.env.SAY) console.log(top.top);
  top.under('ski off the snow', 0.09);
  top.under('ski beside its track', 0.12);
  top.under('ski turned from its track', 0.45); // from pushing with one leg to pushing with both poles he takes a tenth of a second
  top.under('knee', 2.5);
  top.under('pole in the snow', 0.12);
  top.under('turning, rad/s', 32); // on the board it is 40
  top.under('hands and head, m/s', 13);
});

/** A fall on skis from the slip until he rides again. each(fig, r, seconds since it began, ground) */
function fall(speed, cause, each) {
  const g = hills(0.22, 0.4, 1), r = new Rider(g), fig = naked(new Figure()), q = Q();
  r.mount(CRAFTS.skis);
  r.place(0, 0, 0.3, speed);
  let began = 0, up = 0, t = 0;
  for (; t < 30; t += DT) {
    if (!fig.ragdoll.active) {
      if (began && !up) (up = t), r.place(fig.ragdoll.center.x, fig.ragdoll.center.z, fig.ragdoll.heading, 0);
      if (up && t > up + 0.5) return t - began;
      r.step(DT / 2), r.step(DT / 2);
      r.crash = 0;
      if (!began && t > 1) (began = t), fig.fall({ cause, vel: r.vel, spin: V().set(1, 0.5, 2) });
    }
    fig.update(r, r.pos, orient(r, q), DT, t);
    each(fig, r, began ? t - began : -1, g, up);
  }
  assert.fail('he never stood up');
}
for (const [speed, cause] of [[6, 'edge'], [14, 'edge'], [19, 'speed']])
  test(`a fall at ${speed} m/s: the skis come off, stay on the snow, and he stands in them again; the film shows the same`, () => {
    const top = most(), was = [V(), V()], rows = [], real = [];
    let off = 0, n = 0;
    const watch = (what, fig, t, g) => {
      for (const k of [0, 1]) {
        bone(fig, SKI + 3 * k, a);
        if (t > DT) top.note(`${what}: a ski, m/s`, a.distanceTo(was[k]) / DT, `${t.toFixed(2)} s`);
        if (fig.loose.ski[k].off) top.note(`${what}: under the snow`, g.height(a.x, a.z) - a.y, `${t.toFixed(2)} s`);
        was[k].copy(a);
      }
    };
    let ground;
    fall(speed, cause, (fig, r, t, g, up) => {
      ground = g;
      if (t < 0) return;
      watch('ride', fig, t, g);
      if (fig.loose.off) off++;
      if (!up || !rows.done) rows.push(fig.save(new Float64Array(Figure.size))), real.push([0, 1].map(k => bone(fig, SKI + 3 * k, V())));
      if (up) rows.done = true;
      if (up) assert.ok(!fig.loose.off, 'he rides on with a ski off');
    });
    assert.ok(off > 60, 'the skis never came off');
    top.under('ride: a ski, m/s', speed + 20);
    top.under('ride: under the snow', 0.06);
    // The film knows only the body.
    const film = naked(new Figure()), last = rows.length - 1;
    film.ground = ground;
    let away = 0;
    for (n = 0; n <= last; n++) {
      film.show(rows[n], 0, DT, n * DT, { since: n * DT, left: (last - n) * DT, row: rows[last] });
      watch('film', film, n * DT, ground);
      if (film.loose.off) away++;
    }
    for (const k of [0, 1]) top.note('film: beside the real one at the end', bone(film, SKI + 3 * k, a).distanceTo(real[last][k]), '');
    if (process.env.SAY) console.log(top.top, off, away);
    assert.ok(away > 60, 'in the film the skis never came off');
    top.under('film: a ski, m/s', speed + 20);
    top.under('film: under the snow', 0.06);
    top.under('film: beside the real one at the end', 0.05);
  });

test('out of the skis, a walk with them on the shoulder, and in again', async () => {
  const { play, hill } = await game({ deg: 6, heading: 1.45 }), fig = naked(play.figure), top = most(), was = [0, 1].map(() => V());
  const go = (seconds, each) => { for (let t = 0; t < seconds; t += DT) { play.update(DT); play.input.tapped.clear(); [0, 1].forEach(k => { bone(fig, SKI + 3 * k, a); if (was[k].x) top.note('a ski, m/s', a.distanceTo(was[k]) / DT, `${t.toFixed(2)} s`); was[k].copy(a); top.note('under the snow', hill.height(a.x, a.z) - a.y, `${t.toFixed(2)} s`); }); each?.(t); } };
  let clicks = 0;
  fig.onClick = () => clicks++;
  go(1);
  play.strap();
  go(OUT + 1.2);
  assert.ok(play.walking, 'he stands beside them');
  assert.equal(clicks, 2, 'both bindings opened');
  play.input.keys = new Set(['KeyW']);
  go(3);
  play.input.keys = new Set();
  for (const k of [0, 1]) assert.ok(bone(fig, SKI + 3 * k, a).y > fig.world[PELVIS].p.y + 0.2, 'the skis are on his shoulder');
  assert.ok(bone(fig, SKI, V()).distanceTo(bone(fig, SKI + 3, V())) < 0.1, 'both together');
  go(1);
  play.strap();
  go(IN + 0.6);
  assert.ok(!play.walking && play.rider.craft === CRAFTS.skis, 'he rides on skis');
  assert.equal(clicks, 4, 'both bindings closed');
  for (const k of [0, 1]) assert.ok(bone(fig, SKI + 3 * k, a).distanceTo(fig.world[1 + k].p) < 0.01, 'and stands in them');
  if (process.env.SAY) console.log(top.top);
  top.under('a ski, m/s', 9);
  top.under('under the snow', 0.08);
});

test('still on a hill, whichever way his skis point, he stands plumb over his boots, and the skis hold on their upper edges', async () => {
  for (const [deg, heading] of [[0, 0], [12, 1.57], [20, 1.57], [20, -1.57], [28, 1.3], [28, -1.8], [15, 0]]) {
    const { play } = await game({ deg, heading }), fig = naked(play.figure), r = play.rider;
    play.manual = true; r.input.brake = 1;
    for (let i = 0; i < 150; i++) play.update(DT);
    const w = fig.world, H = r.heading + r.slip + r.about, feet = b.addVectors(w[1].p, w[2].p).multiplyScalar(0.5), over = a.copy(w[PELVIS].p).multiplyScalar(0.5).addScaledVector(w[14].p, 0.35).addScaledVector(w[15].p, 0.15).sub(feet);
    const fore = over.x * Math.sin(H) - over.z * Math.cos(H), beside = over.x * Math.cos(H) + over.z * Math.sin(H), says = `${deg} degrees, skis to ${heading}`;
    assert.ok(Math.abs(fore) < 0.28 && Math.abs(beside) < 0.16, `${says}: his weight ${fore.toFixed(2)} m before and ${beside.toFixed(2)} m beside his boots`);
    if (deg > 11 && Math.abs(heading) > 1) { const edge = (fig.ski.ski[0].edge + fig.ski.ski[1].edge) / 2; assert.ok(edge * Math.sign(heading) > 0.15, `${says}: the skis are tipped ${edge.toFixed(2)}`); } // together: in a plough each stands on its inner edge
  }
});
test('asked for it while he still glides, he brakes first, and his body stays over his skis; the glove has the pair whenever it leaves the snow', async () => {
  for (const [deg, v, heading] of [[0, 3.6, 0], [6, 3.6, 0], [20, 3, 0], [12, 3.9, 1.4]]) {
    const { play } = await game({ deg, v, heading }), fig = naked(play.figure), top = most(), was = V(), ends = [], where = `on ${deg} degrees`;
    for (let i = 0; i < 6; i++) play.update(DT);
    play.strap();
    for (let i = 0; i < 480; i++) {
      play.update(DT);
      const w = fig.world, t = `${where}, ${(i * DT).toFixed(2)} s`;
      for (const k of [0, 1]) top.note('a leg, m', w[1 + k].p.distanceTo(w[PELVIS].p), t);
      if (was.x && play.rider.vel.length() < 0.5) top.note('his hips, m/s', was.distanceTo(w[PELVIS].p) / DT, t);
      was.copy(w[PELVIS].p);
      if (!play.walking && play.strapping?.t > 0.2) for (const k of [0, 1]) { // both ends of each ski, bent or flat: when the binding opens they lie where they were pressed
        const o = fig.loose.ski[k], lies = [-0.7, 0.7].map(x => (bone(fig, SKI + 3 * k, a), a.add(b.set(x, (0.7 ** 2 / 2) * o.bend, 0).applyQuaternion(fig.bones[SKI + 3 * k].getWorldQuaternion(Q()))).y));
        if (ends[k]) lies.forEach((y, j) => top.note('an end drops into the snow, m', ends[k][j] - y, t)); else if (play.strapping.t > 0.25) ends[k] = lies;
      }
      const pair = bone(fig, SKI + 3, a), q = fig.bones[SKI + 3].getWorldQuaternion(Q()), h = b.set(0, -0.08, 0).applyQuaternion(w[HAND + 1].q).add(w[HAND + 1].p).sub(pair).applyQuaternion(q.conjugate());
      if (play.walking && pair.y > play.ground.height(pair.x, pair.z) + 0.25) top.note('glove from the pair, m', Math.hypot(Math.max(Math.abs(h.x) - 0.9, 0), h.y, h.z), t);
    }
    assert.ok(play.walking, `${where} he stands beside them`);
    if (process.env.SAY) console.log(top.top);
    top.under('a leg, m', 1.06); // from the middle of the hips, the feet apart
    top.under('his hips, m/s', 4.5);
    top.under('glove from the pair, m', 0.14);
    top.under('an end drops into the snow, m', 0.004);
  }
});

test('skis lie on the snow one sees, on a drift as in a dent, laid down as well as lost', async () => {
  const drift = (x, z) => 0.12 + 0.1 * Math.sin(x * 1.7) * Math.cos(z * 1.3), over = hill => (x, z) => hill.height(x, z) + drift(x, z);
  const { play, hill } = await game({ deg: 8, afoot: true, heading: 1.2 }), fig = naked(play.figure), top = over(hill), lies = Object.assign(Object.create(hill), { top, height: top });
  fig.lies = lies;
  const high = () => [0, 1].flatMap(k => [-0.6, 0, 0.7].map(x => { const o = fig.loose.ski[k]; a.set(x, 0, 0).applyQuaternion(o.q).add(o.p); return a.y - top(a.x, a.z); }));
  for (let i = 0; i < 60; i++) play.update(DT);
  play.strap();
  for (let i = 0; i < 52; i++) play.update(DT);
  for (const h of high()) assert.ok(h > -0.05 && h < 0.12, `laid down ${h.toFixed(3)} m over the snow`);
  const other = await game({ deg: 18, v: 12 }), f = naked(other.play.figure);
  f.lies = Object.assign(Object.create(other.hill), { top: over(other.hill), height: over(other.hill) });
  let least = 9;
  const r = other.play.rider;
  for (let i = 0; i < 300; i++) {
    if (i === 30) r.fall('edge', 12);
    other.play.update(DT);
    for (const o of f.loose.ski) if (o.off && o.since > 0.8) least = Math.min(least, o.p.y - over(other.hill)(o.p.x, o.p.z));
  }
  assert.ok(least < 9, 'the skis came off');
  assert.ok(least > -0.03, `a lost ski lies ${least.toFixed(3)} m over the snow`);
});

test('through his own eyes on skis: he looks out between his two hands, and in a tuck over them, not at his sleeves', async () => {
  const { play } = await game({ deg: 8, v: 12 }), fig = naked(play.figure), { cam } = play, seen = [V(), V()];
  play.behind = false;
  play.toggleView();
  play.manual = true;
  const ride = (keys, seconds) => { for (let t = 0; t < seconds; t += DT) Object.assign(play.rider.input, { steer: 0, tuck: 0, brake: 0, ...keys }), play.update(DT); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); seen.forEach((s, i) => s.copy(fig.world[HAND + i].p).project(cam)); };
  ride({}, 2);
  assert.ok(play.first, 'first person');
  assert.ok(Math.abs(seen[0].x + seen[1].x) < 0.14, `both hands as far from the middle, ${seen.map(s => s.x.toFixed(2))}`);
  ride({ tuck: 1 }, 3);
  assert.ok(Math.abs(seen[0].x + seen[1].x) < 0.1, `in a tuck too, ${seen.map(s => s.x.toFixed(2))}`);
  for (const s of seen) assert.ok(s.y < -0.45 && s.y > -1, `the fists stand in the lower quarter of the picture, ${s.y.toFixed(2)}`);
  assert.ok(cam.position.distanceTo(fig.world[HAND].p) > 0.35, 'and not right before the lens');
});

test('trousers close round the ski boot, and on the board they are cut as ever', () => {
  const ring = (c, row, U = c.pieces[0].U) => { let sum = 0; for (let e = 0; e < c.a.length; e++) { const i = c.a[e] / 3, j = c.b[e] / 3; if (c.pull[e] === 0.9 && i < U * (row + 1) && i >= U * row && j < U * (row + 1)) sum += c.rest[e]; } return sum / (2 * Math.PI); };
  const c = new Cloth('film'), board = ['rest', 'tall', 'broad', 'hold', 'free'].map(k => c[k]), wide = ring(c, 0), knee = ring(c, 7);
  c.boots(true);
  assert.ok(ring(c, 0) < 0.1 && ring(c, 0) > 0.085, `${ring(c, 0).toFixed(3)} m from the middle of the leg, the boot itself 0.08`);
  assert.equal(ring(c, 7), knee, 'over the knee it is the same cloth');
  c.wear('own');
  assert.ok(ring(c, 0) < 0.1, 'other clothes, still on skis');
  c.wear('film');
  c.boots(false);
  assert.equal(ring(c, 0), wide);
  ['rest', 'tall', 'broad', 'hold', 'free'].forEach((k, i) => assert.deepEqual(c[k], board[i], k));
});

test('a pole hangs beside his leg and never through it, and he sees it himself: the shaft beside his sleeve, not behind it', async () => {
  const apart = [], near = [], shaft = V(), sleeve = V(), P = V(), hip = V(), bent = V();
  for (const [deg, v, beat, tuck] of [[16, 11, 2.8, 0], [24, 8, 1.4, 0], [20, 12, 3.4, 1]]) {
    const { play } = await game({ deg, v }), fig = naked(play.figure), { cam } = play;
    play.behind = false;
    play.toggleView();
    play.manual = true;
    for (let t = 0; t < 7; t += DT) {
      Object.assign(play.rider.input, { steer: 0.8 * Math.sin((2 * Math.PI * t) / beat), tuck, brake: 0 });
      play.update(DT);
      if (t < 1) continue;
      cam.updateMatrixWorld();
      for (const k of [0, 1]) {
        const { p, dir } = fig.poles.at[k], w = fig.world, leg = [hip.set(0, 0.86, 0).applyQuaternion(w[THIGH + 2 * k].q).add(w[THIGH + 2 * k].p), bent.set(0, 0.42, 0).applyQuaternion(w[SHIN + 2 * k].q).add(w[SHIN + 2 * k].p), w[SHIN + 2 * k].p];
        let least = 9;
        for (let i = 2; i < 32; i++) for (let j = 0; j <= 16; j++) least = Math.min(least, a.copy(p).addScaledVector(dir, (1.138 * i) / 32).distanceTo(b.lerpVectors(leg[j >> 3 && 1], leg[(j >> 3 && 1) + 1], (j % 8) / 8)));
        near.push(least);
        // from his eye: which way the shaft runs away from the fist, and which way the forearm
        P.copy(p).applyMatrix4(cam.matrixWorldInverse);
        const flat = (out, x) => (out.copy(x).applyMatrix4(cam.matrixWorldInverse), out.set(out.x / -out.z - P.x / -P.z, out.y / -out.z - P.y / -P.z, 0));
        flat(shaft, a.copy(p).addScaledVector(dir, 0.15)), flat(sleeve, a.copy(w[HAND + k].p).lerp(b.set(0, 0.27, 0).applyQuaternion(w[7 + 2 * k].q).add(w[7 + 2 * k].p), 0.4));
        if (P.z < -0.2 && Math.abs(P.y / P.z) < 0.7) apart.push(shaft.angleTo(sleeve));
      }
    }
  }
  const share = (list, ok) => list.filter(ok).length / list.length;
  if (process.env.SAY) console.log('near', Math.min(...near), share(near, x => x < 0.05), 'apart', share(apart, x => x > 0.35), apart.length);
  assert.ok(Math.min(...near) > 0.02, `${Math.min(...near).toFixed(3)} m from the middle of his leg`);
  assert.ok(share(near, x => x < 0.05) < 0.06, 'in his trousers for a moment at most');
  assert.ok(share(apart, x => x > 0.35) > 0.6, 'the shaft runs another way than the sleeve');
});

test('turned in the air, the skis go round under him: his chest stays with his way, and no shoulder swings before his lens', async () => {
  const wrap = x => Math.atan2(Math.sin(x), Math.cos(x));
  let most = -9, turned = 0, chest = 0;
  for (const high of [0, 5]) {
    const { play } = await game({ deg: 18, v: 15 }), fig = naked(play.figure), { cam, rider: r } = play;
    play.behind = false;
    play.toggleView();
    play.manual = true;
    let up = 0;
    for (let t = 0; t < 4.5; t += DT) {
      Object.assign(r.input, { steer: t > 1.2 && !r.grounded ? 1 : 0, tuck: high ? 0 : 1, brake: 0, jump: t > 0.6 && t < 1.2 });
      if (!r.grounded && t > 1 && !up++) r.vel.y += high;
      play.update(DT);
      if (r.grounded || t < 1) continue;
      cam.updateMatrixWorld();
      const way = Math.atan2(r.vel.x, -r.vel.z), off = Math.abs(wrap(r.heading - way));
      for (const k of [0, 1]) most = Math.max(most, shoulderAhead(cam, fig.world[14], k));
      a.set(0, 0, 1).applyQuaternion(fig.world[14].q);
      if (off > 0.7 && off < 1.1 && !turned) (turned = off), (chest = Math.abs(wrap(Math.atan2(a.x, -a.z) - Math.PI / 2 - way)));
    }
  }
  if (process.env.SAY) console.log('shoulder', most, 'skis', turned, 'chest', chest);
  assert.ok(turned, 'he turned');
  assert.ok(chest < turned - 0.05, `skis ${turned.toFixed(2)}, chest ${chest.toFixed(2)} rad off his way`);
  assert.ok(most < 0.09, `a shoulder stands ${most.toFixed(2)} m before the edge of the picture`);
});
