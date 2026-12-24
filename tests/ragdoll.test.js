import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { Ragdoll, sinkLimit } from '../src/motion/ragdoll.js';
import { AT, STANCE, SEGMENTS, LIMIT, makeBody, copyBody } from '../src/motion/skeleton.js';

const v = (x, y, z) => new Vector3(x, y, z),
  X = v(1, 0, 0),
  Y = v(0, 1, 0),
  Z = v(0, 0, 1),
  turn = (axis, a) => new Quaternion().setFromAxisAngle(axis, a);
const on = (s, l) => v(l.x, l.y, l.z).applyQuaternion(s.q).add(s.p);
/** A slope falling towards +X (or any way), as smooth as wanted. groomed, rock 0..1. */
export const slope = (deg = 0, groomed = 1, rock = 0, dir = 0) => {
  const t = Math.tan((deg * Math.PI) / 180),
    gx = -t * Math.cos(dir),
    gz = -t * Math.sin(dir),
    s = { y: 0, gx, gz };
  return { sample: (x, z) => ((s.y = gx * x + gz * z), s), surface: (x, z, k) => (k === 0 ? groomed : k === 1 ? rock : 0) };
};
const limb = (s, low, high, front) => {
  // origin at the lower joint, +Y to the upper one, +X towards the front
  const y = high.clone().sub(low).normalize(),
    z = front.clone().cross(y).normalize();
  s.p.copy(low);
  s.q.setFromRotationMatrix(new Matrix4().makeBasis(y.clone().cross(z), y, z));
};
/** A rider standing on the board: hips `high` over the ankles, chest bent forward, arms a little out. */
export function stand({ high = 0.72, bend = 0.5, arms = 0.5 } = {}) {
  const b = makeBody();
  b[13].p.set(-0.12, 0.137 + high, 0);
  b[28].q.copy(turn(Z, -bend / 2));
  b[28].p.copy(on(b[13], AT.lumbar)).sub(v().copy(AT.lumbar).applyQuaternion(b[28].q));
  b[14].q.copy(turn(Z, -bend));
  b[14].p.copy(on(b[28], AT.thoracic)).sub(v().copy(AT.thoracic).applyQuaternion(b[14].q));
  b[15].q.copy(turn(Z, -bend / 2)).multiply(turn(Y, 0.9));
  b[15].p.copy(on(b[14], AT.neck)).sub(v().copy(AT.skull).applyQuaternion(b[15].q));
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      foot = b[1 + i];
    foot.p.copy(AT.binding[i]);
    foot.q.copy(turn(Y, STANCE[i]));
    const ankle = on(foot, AT.ankle),
      hip = on(b[13], AT.hip[i]),
      line = hip.clone().sub(ankle),
      d = line.length(),
      front = v(1, 0, 0).applyQuaternion(turn(Y, STANCE[i])),
      a = (0.42 ** 2 - 0.44 ** 2 + d * d) / (2 * d),
      out = Math.sqrt(0.42 ** 2 - a * a);
    line.normalize();
    front.addScaledVector(line, -front.dot(line)).normalize();
    const knee = ankle.clone().addScaledVector(line, a).addScaledVector(front, out);
    limb(b[3 + 2 * i], ankle, knee, front);
    limb(b[4 + 2 * i], knee, hip, front);
    b[4 + 2 * i].p.sub(v(0, 0.42, 0).applyQuaternion(b[4 + 2 * i].q));
    const arm = b[8 + 2 * i],
      fore = b[7 + 2 * i],
      hand = b[11 + i];
    arm.q.copy(turn(X, -s * arms));
    arm.p.copy(on(b[14], AT.shoulder[i])).sub(v(0, 0.57, 0).applyQuaternion(arm.q));
    fore.q.copy(arm.q).multiply(turn(Z, 0.7));
    fore.p.copy(on(arm, v(0, 0.27, 0))).sub(v(0, 0.27, 0).applyQuaternion(fore.q));
    hand.q.copy(fore.q);
    hand.p.copy(fore.p);
  }
  return b;
}
/** The whole pose turned about the board and moved. */
export function place(b, q, p) {
  for (const s of b) (s.p.applyQuaternion(q).add(p), s.q.premultiply(q));
  return b;
}
export const JOINT = [
  [13, 28, AT.lumbar, AT.lumbar], [28, 14, AT.thoracic, AT.thoracic], [14, 15, AT.neck, AT.skull],
  ...[0, 1].flatMap(i => [
    [14, 8 + 2 * i, AT.shoulder[i], v(0, 0.57, 0)], [8 + 2 * i, 7 + 2 * i, v(0, 0.27, 0), v(0, 0.27, 0)], [7 + 2 * i, 11 + i, v(0, 0, 0), v(0, 0, 0)],
    [13, 4 + 2 * i, AT.hip[i], v(0, 0.86, 0)], [4 + 2 * i, 3 + 2 * i, v(0, 0.42, 0), v(0, 0.42, 0)], [3 + 2 * i, 1 + i, v(0, 0, 0), AT.ankle],
  ]),
];
export const gap = b => Math.max(...JOINT.map(([a, c, la, lc]) => on(b[a], la).distanceTo(on(b[c], lc))));

/** How far a pose is past its limits, radians (0 = inside). */
export function past(b) {
  const rel = (a, c) => b[a].q.clone().invert().multiply(b[c].q);
  const about = (q, k) => {
    // turn about one axis, and the rest as a tilt vector
    const w = q.w,
      t = q[k],
      twist = new Quaternion(k === 'x' ? t : 0, k === 'y' ? t : 0, k === 'z' ? t : 0, w).normalize();
    if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
    const s = q.clone().multiply(twist.clone().invert());
    if (s.w < 0) s.set(-s.x, -s.y, -s.z, -s.w);
    const l = Math.hypot(s.x, s.y, s.z) || 1,
      a = (2 * Math.atan2(l, s.w)) / l;
    return { twist: 2 * Math.atan2(twist[k], twist.w), x: s.x * a, y: s.y * a, z: s.z * a };
  };
  const list = {};
  const cone = (name, a, c, z0, z1, x0, x1, tw) => {
    const r = about(rel(a, c), 'y');
    list[name] = Math.max(z0 - r.z, r.z - z1, x0 - r.x, r.x - x1, Math.abs(r.twist) - tw);
  };
  const S = LIMIT.spine,
    N = LIMIT.neck,
    H = LIMIT.hip;
  cone('lumbar', 13, 28, -S.bend / 2, S.back / 2, -S.side / 2, S.side / 2, S.twist / 2);
  cone('thoracic', 28, 14, -S.bend / 2, S.back / 2, -S.side / 2, S.side / 2, S.twist / 2);
  cone('neck', 14, 15, -N.bend, N.back, -N.side, N.side, N.twist);
  for (let i = 0; i < 2; i++) {
    cone('hip' + i, 13, 4 + 2 * i, -H.back, H.bend, -H.side, H.side, H.twist);
    const k = about(rel(4 + 2 * i, 3 + 2 * i), 'z'),
      e = about(rel(8 + 2 * i, 7 + 2 * i), 'z');
    list['knee' + i] = Math.max(LIMIT.knee[0] + k.twist, -k.twist - LIMIT.knee[1], Math.hypot(k.x, k.y) - 0.262);
    list['elbow' + i] = Math.max(LIMIT.elbow[0] - e.twist, e.twist - LIMIT.elbow[1], Math.hypot(e.x, e.y) - 0.262);
  }
  const worst = Object.entries(list).sort((a, c) => c[1] - a[1])[0];
  return { name: worst[0], by: Math.max(worst[1], 0) };
}
const down = (deg, v0) => v(Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180), 0).multiplyScalar(v0);
const tilt = deg => turn(Z, (-deg * Math.PI) / 180);
/** Move a pose up or down until its lowest segment is `high` over the ground. */
const lift = (b, g, high) => {
  const low = Math.min(...SEGMENTS.map(s => b[s].p.y - g.sample(b[s].p.x, b[s].p.z).y)) - 0.15;
  for (const s of b) s.p.y += high - low;
  return b;
};
/** Repeatable chance. */
const dice = (s = 1) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const go = (r, s, dt = 1 / 60, each) => {
  for (let i = 0; i < Math.round(s / dt); i++) (r.step(dt), each?.(i * dt));
};
const finite = r => SEGMENTS.every(s => r.slot[s] < 0 || Number.isFinite(r.out[s].p.lengthSq() + r.out[s].q.lengthSq() + r.velocities[s].v.lengthSq()));

test('takes over the motion exactly', () => {
  const now = place(stand(), turn(Y, 0.4), v(8000, 5, -6000)),
    was = place(copyBody(now, makeBody()), turn(X, 0), v(-10 / 60, 0.05, 2 / 60)),
    r = new Ragdoll(slope(0)).start(now, was, 1 / 60);
  for (const s of SEGMENTS) assert.ok(r.out[s].p.distanceTo(now[s].p) < 1e-6 && r.out[s].q.angleTo(now[s].q) < 1e-5, `segment ${s} moved`);
  assert.ok(r.velocity.distanceTo(v(10, -3, -2)) < 1e-3);
  r.step(1 / 60);
  assert.ok(r.out[13].p.distanceTo(now[13].p.clone().add(v(10 / 60, -0.05, -2 / 60))) < 0.012);
});

// 200 violent starts in four independent parts (run them side by side with --test-name-pattern)
for (let part = 0; part < 4; part++) test(`violent starts ${part + 1} of 4: tight joints, human limits, never too deep, no energy from nothing`, t => {
  const rnd = dice(7 + 100 * part),
    span = (a, b) => a + (b - a) * rnd();
  let gaps = 0,
    bent = { by: 0 },
    deep = 0,
    gain = 0,
    top = 0,
    bad = 0,
    seen = 0;
  for (let n = part; n < 200; n += 4) {
    const groomed = n % 3 ? 1 : 0,
      deg = span(0, 40),
      rock = rnd() > 0.9 ? 1 : 0,
      g = slope(deg, groomed, rock, span(0, 6.28)),
      q = new Quaternion(span(-1, 1), span(-1, 1), span(-1, 1), span(-1, 1)).normalize(),
      b = lift(place(stand({ high: span(0.45, 0.8), bend: span(0, 1), arms: span(0, 1.4) }), q, v(0, 0, 0)), g, span(-0.1, 1.5)),
      r = new Ragdoll(g).start(b, b, 1 / 60, {
        strapped: rnd() > 0.25,
        vel: v(span(-1, 1), span(-1, 0.2), span(-1, 1)).setLength(span(5, 35)),
        spin: v(span(-1, 1), span(-1, 1), span(-1, 1)).setLength(span(0, 25)),
      });
    let low = Infinity;
    go(r, 2.5, 1 / 60, s => {
      if (!finite(r)) bad++;
      top = Math.max(top, r.velocity.length());
      const e = r.energy + 9.81 * r.center.y;
      if (s > 0.05) gain = Math.max(gain, e - low);
      low = Math.min(low, e);
      if (r.strapped) gaps = Math.max(gaps, gap(r.out));
      if (s > 0.25) for (const m of r.marks.slice(0, r.marks.count)) deep = Math.max(deep, m.depth - sinkLimit(groomed, rock));
      if (s > 0.8) {
        const p = past(r.out);
        seen++;
        if (p.by > bent.by) bent = p;
      }
    });
  }
  t.diagnostic(`gap ${(gaps * 1000).toFixed(2)} mm, past a limit ${((bent.by * 180) / Math.PI).toFixed(1)} deg (${bent.name}), ` +
    `${(deep * 1000).toFixed(1)} mm deeper than allowed, energy gained ${gain.toFixed(2)} J/kg, top speed ${top.toFixed(0)} m/s`);
  assert.equal(bad, 0);
  assert.ok(gaps < 0.003, 'gap');
  assert.ok(bent.by < (5 * Math.PI) / 180, `${bent.name} ${bent.by}`);
  assert.ok(deep < 0.03, `depth ${deep}`);
  assert.ok(gain < 2.5, `energy ${gain}`);
  assert.ok(top < 60);
});

test('comes to rest on the flat and lies still; a steeper slope carries further', t => {
  const far = [0, 8, 14].map(deg => {
    const b = place(stand({ high: 0.7, bend: 0.6 }), tilt(deg + 14), v(0, 0.1, 0)),
      r = new Ragdoll(slope(deg)).start(b, b, 1 / 60, { vel: down(deg, 10) });
    let s = 0;
    while (r.energy > 0.002 && s < 40) (r.step(1 / 60), (s += 1 / 60));
    if (!deg) {
      assert.ok(s < 8, `rest after ${s}`);
      go(r, 1.5);
      const vs = SEGMENTS.map(k => r.velocities[k]),
        a = Math.max(...vs.map(k => k.v.length())),
        w = Math.max(...vs.map(k => k.w.length()));
      t.diagnostic(`flat: still after ${s.toFixed(1)} s, then ${(a * 1000).toFixed(2)} mm/s and ${w.toFixed(4)} rad/s`);
      assert.ok(a < 0.002 && w < 0.05, `jitter ${a} ${w}`);
    }
    return r.center.x;
  });
  t.diagnostic(`slides ${far.map(x => x.toFixed(1)).join(', ')} m on 0, 8, 14 degrees`);
  assert.ok(far[0] > 5 && far[0] < 40 && far[1] > far[0] * 1.15 && far[2] > far[1] * 1.15);
});

test('the frame rate does not change the fall', t => {
  const run = hz => {
    const b = place(stand(), tilt(34), v(0, 0.12, 0)),
      r = new Ragdoll(slope(20)).start(b, b, 1 / 60, { vel: down(20, 10) });
    go(r, 0.6, 1 / hz);
    return SEGMENTS.map(s => r.out[s].p.clone());
  };
  const a = run(60);
  for (const hz of [15, 30, 120, 240, 900]) {
    const worst = Math.max(...run(hz).map((p, i) => p.distanceTo(a[i])));
    t.diagnostic(`${hz} Hz: ${(worst * 1000).toFixed(3)} mm from 60 Hz`);
    assert.ok(worst < 0.03);
  }
});

test('slow motion glides: tiny steps, no stair', () => {
  const b = place(stand(), tilt(0), v(0, 1, 0)),
    r = new Ragdoll(slope(0)).start(b, b, 1 / 60, { vel: v(10, 0, 0) });
  let x = r.out[13].p.x,
    lo = 1,
    hi = 0;
  for (let i = 0; i < 400; i++) {
    r.step(1 / 6000);
    const d = r.out[13].p.x - x;
    x = r.out[13].p.x;
    if (i > 8) (lo = Math.min(lo, d)), (hi = Math.max(hi, d));
  }
  assert.ok(lo > 0.0014 && hi < 0.0019, `${lo} ${hi}`);
});

test('a drop from 1.25 m tells its speed and force', t => {
  // flat on the back, straight; a first try finds how high its lowest point hangs
  const b = place(stand({ high: 0.855, bend: 0.05, arms: 0.2 }), turn(Z, Math.PI / 2), v(0, 0, 0)),
    r = new Ragdoll(slope(0));
  for (const s of b) s.p.y += 2;
  r.start(b, b, 1 / 60);
  while (!r.marks.count) r.step(1 / 960);
  const fell = 4.905 * (r.tick / 960) ** 2;
  for (const s of b) s.p.y += 1.25 - fell;
  const hits = [];
  r.onContact = c => hits.push({ part: c.part, speed: c.speed, force: c.force, at: r.tick / 960, material: c.material, up: c.normal.y });
  r.start(b, b, 1 / 60);
  go(r, 1.2);
  const first = hits.filter(h => h.at < hits[0].at + 0.3),
    force = first.reduce((s, h) => s + h.force, 0),
    speed = Math.max(...first.slice(0, 3).map(h => h.speed));
  t.diagnostic(`${first.map(h => `${h.part} ${h.speed.toFixed(1)} m/s ${h.force.toFixed(0)} N s`).join(', ')}; together ${force.toFixed(0)}`);
  assert.ok(speed > 4.3 && speed < 6.5, `speed ${speed}`);
  assert.ok(force > 300 && force < 520, `force ${force}`);
  assert.ok(hits.every(h => h.material === 'piste' && h.up > 0.99));
  // lying still is not a hit
  hits.length = 0;
  go(r, 2);
  go(r, 3);
  assert.ok(hits.filter(h => h.speed > 0.5).length < 4, `${hits.length} hits at rest`);
});

test('muscles hold a pose, a guide carries the body along a recording', t => {
  const pose = stand({ high: 0.6, bend: 0.9 }),
    b = place(stand({ high: 0.8, bend: 0.1 }), tilt(0), v(0, 6, 0)),
    r = new Ragdoll(slope(0)).start(b, b, 1 / 60);
  r.setMuscle(pose, 1);
  go(r, 0.8);
  const knee = c => c[4].q.clone().invert().multiply(c[3].q);
  const off = knee(r.out).angleTo(knee(pose));
  t.diagnostic(`knee ${((off * 180) / Math.PI).toFixed(1)} deg from the wanted pose after 0.8 s`);
  assert.ok(off < 0.15);

  const film = s => place(stand({ high: 0.65 + 0.1 * Math.sin(5 * s), bend: 0.5 }), turn(X, 2 * s), v(8 * s, 3 + 2 * s - 4 * s * s, 0)),
    k = new Ragdoll(slope(0)).start(film(0), film(-1 / 60), 1 / 60);
  let worst = 0;
  for (let i = 1; i < 40; i++) {
    const f = film(i / 60);
    for (const s of SEGMENTS) k.guide(s, f[s].p, f[s].q, 1);
    k.step(1 / 60);
    for (const s of SEGMENTS) worst = Math.max(worst, k.out[s].p.distanceTo(f[s].p));
  }
  t.diagnostic(`guide at 1: ${(worst * 1000).toFixed(2)} mm from the recording`);
  assert.ok(worst < 0.005);
  for (const s of SEGMENTS) k.guide(s, null, null, 0);
  go(k, 0.1);
  assert.ok(Math.abs(k.velocity.x - 8) < 0.5, 'keeps flying when let go');
});

test('a body at rest wakes when pushed; an impulse on the whole moves the whole', () => {
  const b = place(stand({ high: 0.7, bend: 0.6 }), tilt(20), v(0, 0.1, 0)),
    r = new Ragdoll(slope(0)).start(b, b, 1 / 60, { impulse: v(79, 0, 0) });
  assert.ok(Math.abs(r.velocity.x - 1) < 0.02);
  go(r, 8);
  assert.ok(r.energy < 1e-6);
  const x = r.center.x;
  r.push(14, r.out[14].p, v(200, 40, 0));
  go(r, 0.5);
  assert.ok(r.center.x - x > 0.05, `${r.center.x - x}`);
});

test('a tree stops the body', t => {
  const b = place(stand(), turn(Y, 0.3), v(0, 0.1, 0)),
    r = new Ragdoll(slope(0));
  r.obstacles = (x, y, z, radius, o) => {
    const dx = x - 3,
      d = Math.hypot(dx, z),
      deep = radius + 0.2 - d;
    if (deep <= 0) return false;
    return Object.assign(o, { nx: dx / d, ny: 0, nz: z / d, depth: deep, material: 'tree' }), true;
  };
  let hit = 0,
    force = 0;
  r.onContact = c => c.material === 'tree' && (hit++, (force += c.force));
  r.start(b, b, 1 / 60, { vel: v(12, 0, 0) });
  let inside = 0;
  go(r, 1.5, 1 / 60, () => {
    for (const s of [13, 15, 4, 6]) inside = Math.max(inside, 0.2 - Math.hypot(r.out[s].p.x - 3, r.out[s].p.z));
  });
  t.diagnostic(`${hit} hits, ${force.toFixed(0)} N s, now at ${r.center.x.toFixed(1)} m, ${r.velocity.length().toFixed(1)} m/s`);
  assert.ok(hit > 0 && force > 200 && inside < 0.01 && r.velocity.length() < 9, `${hit} ${force} ${inside}`);
});

test('fast enough', t => {
  const b = place(stand(), tilt(34), v(0, 0.12, 0)),
    r = new Ragdoll(slope(20));
  // the middle of many short samples: other programs on the machine make single ones useless
  const all = [];
  for (let n = 0; n < 24; n++) {
    r.start(b, b, 1 / 60, { vel: down(20, 10), spin: v(1, 2, -3) });
    r.setMuscle(b, 0.3);
    for (let k = 0; k < 12; k++) {
      const t0 = performance.now();
      go(r, 1 / 6);
      if (n > 3) all.push((performance.now() - t0) / 10);
    }
  }
  all.sort((a, c) => a - c);
  const ms = all[all.length >> 1];
  t.diagnostic(`${ms.toFixed(3)} ms per 1/60 s (best ${all[0].toFixed(3)}, worst tenth ${all[Math.floor(all.length * 0.9)].toFixed(3)})`);
  assert.ok(ms < 1.5);
});
