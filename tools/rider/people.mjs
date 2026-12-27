// Bakes the other people on the mountain out of the rider himself: his own body and his own way to ride, thinned out and written down as a few poses.
// node tools/rider/people.mjs [triangles near, 4200]   writes public/people/people.bin (see src/people/crowd.js for how it is read)
// and public/people/street.bin: the same bodies walking and standing in the village (tools/rider/street.mjs). Always both, they share their corners.
//
// Two bodies: a snowboarder and a skier. Each has TURN poses round one pair of turns, one gliding straight, and a few at rest. A pose is a place and a
// direction for every corner; the picture blends between them. Frame: origin on the snow under him, y up out of the snow, -z the way he goes, x to his right.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { THREE, Figure, Rider, orient } from './headless.mjs';
import { AT, SEGMENTS, STANCE, BONES, BIND, SIZE as LONG } from '../../src/motion/skeleton.js';
import { Wish, Carrier, basis } from '../../src/motion/carrier.js';
import { look } from '../../src/motion/ride.js';
import { sit } from '../../src/motion/sit.js';
import { tailor } from './people_head.mjs';
const { geometry } = await import('../../src/figure.js');
const { MeshoptSimplifier: M } = await import('three/addons/libs/meshopt_simplifier.module.js');
await M.ready;
const { Vector3: V, Quaternion: Q } = THREE, { sin, cos, PI, abs, max, min, hypot } = Math;
export const TURN = 16;
const NEAR = +(process.argv[2] ?? 4200), MID = 1100;

// ---- the body as it is modelled
const file = readFileSync('public/rider/shell.bin'), g = geometry(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 'own'), { position: P, normal: N, uv: T, skinIndex: SI, skinWeight: SW, weave: WV, color: SH, net: NET } = g.attributes;
const coat = tailor(g.attributes); // a coat that fits, for near and far
for (let i = 0; i < P.count; i++) if (NET.getZ(i) < -0.001) SH.setX(i, SH.getX(i) * 0.25); // inside a coat it is dark: from behind one sees it between the legs of a skier
const count = P.count, [, gearEnd, bodyEnd, headEnd] = g.userData.runs[0], shell = g.index.array.slice(0, headEnd);

// ---- poses: 31 bones each, in the frame the body rides in
const Y = new V(0, 1, 0), X = new V(1, 0, 0), Z = new V(0, 0, 1);
const bonesOf = f => f.bones.slice(0, BONES).map(b => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.y }));
/** The real rider in linked turns on an even slope, sampled over one pair of turns. */
function rideTurns() {
  const tilt = 0.27, ground = { surface: (x, z, k) => +!k, height: (x, z) => tilt * z, normal: (x, z, n) => n.set(0, 1, -tilt).normalize(), sample: (x, z) => ({ y: tilt * z, gx: 0, gz: tilt }) };
  const f = new Figure(), r = new Rider(ground), q = new Q(), dt = 1 / 120, period = 3, STEER = 0.62;
  const zero = Object.fromEntries(['knees', 'weight', 'back', 'twist', 'arm0', 'arm1'].map(k => [k, { x: 0, v: 0, goal: 0, next: 9 }]));
  f.ride.habits = () => ({ ...zero, ease: 0, look: 0 }); // nothing by chance, or the round would not close
  f.ride.work = () => ((f.ride.load = r.g ?? 1), f.ride.life);
  r.place(0, 0, 0, 10);
  const all = [];
  for (let i = 0, t = 0; t < 6 * period + 0.01; i++, t = i * dt) {
    const w = sin((2 * PI * t) / period);
    r.input.steer = Math.sign(w) * min(1, 1.3 * abs(w)) * STEER;
    r.input.tuck = 1;
    r.step(dt);
    f.update(r, r.pos, orient(r, q), dt, 0);
    r.nose(way);
    all.push({ t, turn: Math.atan2(way.x, -way.z), v: r.vel.length(), bones: bonesOf(f) });
  }
  // One round: from the moment he points furthest to his right to the next. y = A sin(phase), so the way he points goes with cos(phase).
  const from = all.findIndex((a, i) => a.t > 4 * period && a.turn > all[i - 1].turn && a.turn >= all[i + 1].turn), n = Math.round(period / dt);
  console.log('turns: furthest', all[from].turn.toFixed(2), 'rad, speed', all[from].v.toFixed(1), 'closes', (all[from + n]?.turn - all[from].turn).toFixed(3));
  return Array.from({ length: TURN }, (_, k) => all[from + Math.round((k * n) / TURN)].bones);
}
const way = new V();
function rideStill(speed, brake = 0, seconds = 5) {
  const flat = { surface: (x, z, k) => +!k, height: () => 0, normal: (x, z, n) => n.set(0, 1, 0), sample: () => ({ y: 0, gx: 0, gz: 0 }) };
  const f = new Figure(), r = new Rider(flat), q = new Q();
  f.ride.habits = rest;
  r.place(0, 0, 0, speed);
  for (let i = 0; i < seconds * 60; i++) {
    r.vel.set(0, 0, -speed);
    r.input.brake = brake;
    f.update(r, r.pos, orient(r, q), 1 / 60, i / 60);
  }
  return bonesOf(f);
}
const rest = () => ({ ...Object.fromEntries(['knees', 'weight', 'back', 'twist', 'arm0', 'arm1'].map(k => [k, { x: 0, v: 0, goal: 0, next: 9 }])), ease: 0, look: 0 });

/** A skier. Bodies face +x at home, so here he goes along +x and is turned afterwards. lean: over to his right; fore: angle of the skis to his way. */
function ski({ lean = 0, bend = 0.4, turn = 0, wide = 0.13, still = 0, sway = 0, look: aside = 0, arms = 0 }) {
  const w = new Wish(), c = new Carrier(), angle = lean * 0.62; // the hips go in further than the shoulders
  const inside = Math.sign(lean) || 1;
  // The skis stand on their edges; the inner one is a little ahead and the inner leg shorter.
  const edge = new Q().setFromAxisAngle(X, lean * 0.95);
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1, F = w.foot[i];
    F.free = true;
    F.p.set(s * inside > 0 ? 0.07 * min(1, abs(lean) * 2) : 0, 0.045 + 0.0 * s, s * wide).applyAxisAngle(X, 0);
    F.p.y += max(0, 0.02 * abs(lean));
    F.q.copy(edge).premultiply(new Q().setFromAxisAngle(Y, still ? -s * 0.12 : 0));
    w.knee[i].set(1, 0, s * 0.05 + 0.55 * sin(lean));
  }
  const face = new Q().setFromAxisAngle(Y, turn);
  w.pelvis.copy(face).multiply(new Q().setFromAxisAngle(X, angle * 0.75)).multiply(new Q().setFromAxisAngle(Z, -0.18 - 0.35 * bend + 0.12 * still));
  // Shins against the boots, thighs back from the knees: that says where the hips are over his feet and how long the outer leg is. He stands on that one, so it
  // says too how far over the snow the hips are when he lies into a turn; the inner leg folds as it must.
  const shin = 0.22 + 0.2 * bend, thigh = 0.3 + 0.8 * bend, back = LONG.shin * sin(shin) - LONG.thigh * sin(thigh), long = hypot(back, LONG.shin * cos(shin) + LONG.thigh * cos(thigh));
  const outer = inside > 0 ? 0 : 1, ankle = AT.ankle.clone().applyQuaternion(w.foot[outer].q).add(w.foot[outer].p), joint = AT.hip[outer].clone().applyQuaternion(w.pelvis);
  let [a, b] = [0.4, 1.3];
  for (let i = 0; i < 30; i++) {
    const up = (a + b) / 2;
    w.hips.set(AT.ankle.x + back, up * cos(lean), up * sin(lean) + sway);
    if (w.hips.clone().add(joint).distanceTo(ankle) < long) a = up;
    else b = up;
  }
  w.chest.copy(face).multiply(new Q().setFromAxisAngle(Y, turn * 0.6)).multiply(new Q().setFromAxisAngle(X, angle * 0.32)).multiply(new Q().setFromAxisAngle(Z, -0.34 - 0.42 * bend + 0.28 * still));
  const at = new V(0, 0.45, 0).applyQuaternion(w.chest).add(w.hips);
  look(w.head, new V(cos(aside), -0.12, sin(aside)).normalize(), Y);
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1, out = new V(0.36 - 0.12 * still + arms * s * 0.09, -0.3 - 0.1 * still - arms * s * 0.05, s * (0.36 - 0.08 * still)).applyQuaternion(face);
    w.wrist[i].copy(at).add(out);
    w.elbow[i].set(-0.7, -0.35, s * 0.62);
    w.hand[i].setFromAxisAngle(Y, -s * 0.5);
    w.curl[i] = 0.95;
  }
  w.exact = 0;
  c.carry(w, new V(), new Q(), 1 / 60);
  // Boots and gloves are bones of their own; the rest follows as in the figure.
  const f = new Figure();
  for (const i of SEGMENTS) f.bones[i].position.copy(c.body[i].p), f.bones[i].quaternion.copy(c.body[i].q);
  const pose = fingers(bonesOf(f), 0.95), hem = pose[16].q, up = Y.clone().applyQuaternion(hem); // the coat hangs down from the hips; bent forward with them it stood off behind him like a bell
  hem.premultiply(new Q().slerp(new Q().setFromUnitVectors(up, new V(0, up.y, up.z * 0.85).normalize()), 0.75));
  return pose;
}
/** On the chair of a lift: the origin 0.66 m under the seat, the hips at 0.8. A skier's skis hang from his boots, his poles lie over his knees. */
function seated(skis) {
  const w = sit(new Wish(), 2.1, null, null), c = new Carrier();
  if (skis)
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1, F = w.foot[i];
      F.free = true;
      F.p.set(0.47 + 0.03 * s, 0.24, s * 0.12), F.q.setFromAxisAngle(Z, 0.1 + 0.04 * s);
      w.wrist[i].set(0.34, 0.98, s * 0.15), (w.curl[i] = 0.95);
    }
  c.carry(w, new V(), new Q(), 1 / 60);
  const f = new Figure();
  for (const i of SEGMENTS) f.bones[i].position.copy(c.body[i].p), f.bones[i].quaternion.copy(c.body[i].q);
  // the bindings are screwed to the board
  for (let i = 0; i < 2; i++) f.bones[BIND + i].position.copy(AT.binding[i]).applyQuaternion(f.bones[0].quaternion).add(f.bones[0].position), f.bones[BIND + i].quaternion.copy(f.bones[0].quaternion).multiply(new Q().setFromAxisAngle(Y, STANCE[i]));
  return fingers(bonesOf(f), skis ? 0.95 : 0.4);
}
/** Fingers closed round something, without the cloth and the rest of the figure. */
function fingers(b) {
  const f = new Figure();
  for (let i = 0; i < BONES; i++) f.bones[i].position.copy(b[i].p), f.bones[i].quaternion.copy(b[i].q);
  f.root.position.set(0, 0, 0), f.root.quaternion.identity();
  f.dress.update(f.bones, 1 / 60, 0, 0, [0.95, 0.95], [1, 1], f.root, { height: () => -9, normal: (x, z, n) => n.set(0, 1, 0), surface: () => 1, sample: () => ({ y: -9, gx: 0, gz: 0 }) });
  return bonesOf(f);
}
/** Turned so that what looked along +x looks along -z. */
const quarter = new Q().setFromAxisAngle(Y, PI / 2), aim = b => b.map(o => ({ p: o.p.clone().applyQuaternion(quarter), q: quarter.clone().multiply(o.q), s: o.s }));

const boarder = [...rideTurns(), rideStill(9), rideStill(0), rideStill(0, 0, 7.3), aim(seated(false))];
const skier = [
  ...Array.from({ length: TURN }, (_, k) => {
    // y = A sin(phase), to the right. In the first half he is on the right of his line and turns left: he leans to his left.
    const a = (2 * PI * k) / TURN, s = sin(a), hard = Math.sign(s) * abs(s) ** 0.8;
    return aim(ski({ lean: -0.62 * hard, bend: 0.32 + 0.2 * abs(hard), turn: 0.3 * cos(a), arms: cos(a) }));
  }),
  aim(ski({ bend: 0.45 })), aim(ski({ still: 1, bend: 0.05, look: 0.5, sway: 0.012 })), aim(ski({ still: 1, bend: 0.09, look: -0.35, sway: -0.015 })), aim(seated(true)),
];

// ---- what is worn and carried: skis and poles, modelled here, hung on the boots and the hands
const own = { at: [], n: [], bone: [], kind: [], shade: [], index: [] };
const KIND = { jacket: 0, trim: 1, trousers: 2, gloves: 3, boots: 4, helmet: 5, glass: 6, mask: 7, deck: 8, steel: 9, skin: 10, hair: 11, scarf: 12, hood: 13 };
function solid(rows, bone, kind, low = kind) {
  // rows of four corners each, joined to a bar; every face has its own corners, or it would look like soap
  const push = (a, b, c, d, k) => {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), at = own.at.length;
    for (const p of [a, b, c, d]) own.at.push(p), own.n.push(n), own.bone.push(bone), own.kind.push(k), own.shade.push(1);
    own.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  for (let i = 1; i < rows.length; i++) for (let k = 0; k < 4; k++) push(rows[i - 1][k], rows[i - 1][(k + 1) % 4], rows[i][(k + 1) % 4], rows[i][k], k === 0 ? kind : low);
  const [a, b] = [rows[0], rows.at(-1)];
  push(a[3], a[2], a[1], a[0], low), push(b[0], b[1], b[2], b[3], low);
}
for (const foot of [1, 2]) {
  // 1.68 m long, narrow in the middle, its tip bent up. In the boot's own space: x to the toes, the sole at y 0.
  const rows = [-0.78, -0.7, -0.35, 0, 0.35, 0.68, 0.78, 0.86, 0.9].map(x => {
    const wide = x > 0.84 ? 0.026 : 0.034 + 0.017 * (abs(x) / 0.78) ** 2, y = -0.035 + (x > 0.62 ? 1.25 * (x - 0.62) ** 2 * 1.4 : x < -0.7 ? 0.01 : 0), thick = 0.007 + 0.01 * max(0, 1 - abs(x) / 0.7);
    return [new V(x, y + thick, wide), new V(x, y + thick, -wide), new V(x, y - 0.006, -wide), new V(x, y - 0.006, wide)];
  });
  solid(rows, foot, KIND.deck, KIND.steel);
  // the binding: two low blocks at toe and heel
  for (const [x0, x1, h] of [[0.12, 0.21, 0.04], [-0.24, -0.12, 0.055]]) solid([x0, x1].map(x => [new V(x, h - 0.02, 0.03), new V(x, h - 0.02, -0.03), new V(x, -0.03, -0.03), new V(x, -0.03, 0.03)]), foot, KIND.steel);
}
for (const hand of [11, 12]) {
  // A pole through the fist: it hangs down and back from the hand. Its direction is set per pose below, so it has bones of its own: 31 and 32.
  const b = hand + 20, r = 0.0095;
  solid([0.1, -0.06, -0.98, -1.1].map((y, i) => { const w = i < 2 ? 0.014 : i === 3 ? 0.004 : r; return [new V(w, y, w), new V(w, y, -w), new V(-w, y, -w), new V(-w, y, w)]; }), b, KIND.steel);
  solid([-0.99, -1.0].map(y => [new V(0.04, y, 0.04), new V(0.04, y, -0.04), new V(-0.04, y, -0.04), new V(-0.04, y, 0.04)]), b, KIND.steel);
}
for (const [k, pose] of skier.entries()) {
  const moving = k <= TURN, sits = k === TURN + 3;
  for (let i = 0; i < 2; i++) {
    const h = pose[11 + i], p = new V(0, -0.075, 0).applyQuaternion(h.q).add(h.p), s = i * 2 - 1; // the middle of the fist
    // riding they trail behind him, standing they are planted in the snow beside his boots
    const tip = sits ? p.clone().add(new V(s * 0.05, -0.12, -1)) : moving ? p.clone().add(new V(s * 0.16, -0.62, 0.78)) : new V(p.x + s * 0.1, 0, p.z - 0.06);
    const up = p.clone().sub(tip).normalize();
    pose.push({ p, q: new Q().setFromUnitVectors(Y, up), s: moving || sits ? 1 : p.distanceTo(tip) / 1.08 });
  }
}

// ---- which corners there are, and what each is
const kindOf = i => {
  const bone = SI.getX(i), tile = Math.floor(T.getX(i) * 4) + 4 * Math.floor(T.getY(i) * 4), part = Math.floor(WV.getZ(i) + 0.01);
  if (part === 0) return tile >= 12 && T.getX(i) < 0.25 && N.getY(i) > 0.5 ? KIND.deck : KIND.steel;
  if (tile === 7 || tile === 6) return tile === 7 ? KIND.glass : KIND.steel;
  // The inside of a coat is dark; at its hem it takes the colour of the trousers: what shows there between two legs then reads as their seat in the shade.
  if (part === 1 && NET.getZ(i) < -0.001) return bone === 16 ? KIND.trousers : KIND.trim;
  if (part === 1) return [3, 4].includes(tile) ? KIND.jacket : KIND.trim;
  if (part === 2) return KIND.trousers;
  if (part === 3) return KIND.gloves;
  if (part === 4) return KIND.boots;
  return tile === 5 ? KIND.helmet : tile === 1 ? KIND.mask : KIND.steel;
};
const m4 = (o, out = new THREE.Matrix4()) => out.compose(o.p, o.q, new V(1, o.s ?? 1, 1));
/** All corners of the shell in a pose. */
function posed(pose, list, extra, from) {
  const mats = pose.map(o => m4(o)), at = [], v = new V(), sum = new V();
  for (const i of list) {
    sum.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = SW.array[4 * i + k]; if (w) sum.addScaledVector((from ? v.fromArray(from, 3 * i) : v.set(P.getX(i), P.getY(i), P.getZ(i))).applyMatrix4(mats[SI.array[4 * i + k]]), w); }
    at.push(sum.x, sum.y, sum.z);
  }
  if (extra) for (const [j, p] of own.at.entries()) v.copy(p).applyMatrix4(mats[own.bone[j]]), at.push(v.x, v.y, v.z);
  return new Float32Array(at);
}
/** Which triangles anybody can see from outside, in any of these poses. The model has linings, plugs and a neck nobody ever looks at. */
function outside(index, poses) {
  const S = 420, seen = new Uint8Array(index.length / 3), all = Array.from({ length: count }, (_, i) => i);
  for (const pose of poses) {
    const at = posed(pose, all, false);
    for (let d = 0; d < 22; d++) {
      const y = 1 - (2 * (d + 0.5)) / 22, a = d * 2.39996, eye = new V(cos(a) * Math.sqrt(1 - y * y), y, sin(a) * Math.sqrt(1 - y * y)), q = new Q().setFromUnitVectors(eye, Z);
      const depth = new Float32Array(S * S).fill(-1e9), who = new Int32Array(S * S).fill(-1), s = new Float32Array(3 * count), v = new V();
      for (let i = 0; i < count; i++) v.fromArray(at, 3 * i).setY(at[3 * i + 1] - 0.8).applyQuaternion(q), s.set([(v.x / 2.3 + 0.5) * S, (v.y / 2.3 + 0.5) * S, v.z], 3 * i);
      for (let t = 0; t < index.length; t += 3) {
        const [A, B, C] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]], x0 = s[A], y0 = s[A + 1], x1 = s[B], y1 = s[B + 1], x2 = s[C], y2 = s[C + 1], area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (abs(area) < 1e-9) continue;
        for (let py = max(0, Math.ceil(min(y0, y1, y2) - 0.5)); py + 0.5 <= max(y0, y1, y2) && py < S; py++)
          for (let px = max(0, Math.ceil(min(x0, x1, x2) - 0.5)); px + 0.5 <= max(x0, x1, x2) && px < S; px++) {
            const X = px + 0.5, Y = py + 0.5, u = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) / area, w = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) / area;
            if (u < 0 || w < 0 || u + w > 1) continue;
            const z = u * s[A + 2] + w * s[B + 2] + (1 - u - w) * s[C + 2], o = py * S + px;
            if (z > depth[o]) (depth[o] = z), (who[o] = t / 3);
          }
      }
      for (const t of who) if (t >= 0) seen[t] = 1;
    }
  }
  const out = [];
  for (let t = 0; t < seen.length; t++) if (seen[t]) out.push(index[3 * t], index[3 * t + 1], index[3 * t + 2]);
  return Uint32Array.from(out);
}
const oct = (x, y, z) => { const l = abs(x) + abs(y) + abs(z) || 1; let u = x / l, v = y / l; if (z < 0) [u, v] = [(1 - abs(v)) * (u < 0 ? -1 : 1), (1 - abs(u)) * (v < 0 ? -1 : 1)]; return [u, v]; };

function bake(name, poses, shellIndex, extra) {
  // 1. only what can be seen, 2. thinned out in the pose where arms and legs are clear of each other
  let index = outside(shellIndex, [poses[0], poses[4], poses[12], poses[TURN + 1], poses[TURN + 3]]);
  if (!extra) {
    // In the village they carry the board, and what the bindings covered of the boots is seen too.
    const boots = outside(shellIndex.slice(gearEnd), [poses[0]]).reduce((l, i, k, a) => (k % 3 || ![0, 1, 2].every(j => [1, 2].includes(SI.getX(a[k + j]))) || l.push(a[k], a[k + 1], a[k + 2]), l), []), has = new Set();
    for (let t = 0; t < index.length; t += 3) has.add(index.subarray(t, t + 3).join());
    index = Uint32Array.from([...index, ...boots.flatMap((v, k) => (k % 3 || has.has(boots.slice(k, k + 3).join()) ? [] : boots.slice(k, k + 3)))]);
  }
  const all = Array.from({ length: count }, (_, i) => i), at = posed(poses[TURN], all, false);
  const kinds = all.map(kindOf), more = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) more.set([N.getX(i), N.getY(i), N.getZ(i), kinds[i] * 0.7, SH.getX(i), SI.getX(i) * 0.05], 6 * i);
  // Corners of the same place with the same cloth are one corner, or every seam of the painting would hold on to its line.
  const same = new Map(), one = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const key = [0, 1, 2].map(k => Math.round(at[3 * i + k] * 2500)).join() + '|' + kinds[i] + '|' + [N.getX(i), N.getY(i), N.getZ(i)].map(v => Math.round(v * 2)).join();
    one[i] = same.get(key) ?? (same.set(key, i), i);
  }
  const joined = index.map(i => one[i]), thin = (list, target, error) => {
    const [out, off] = M.simplifyWithAttributes(list, at, 3, more, 6, [0.25, 0.25, 0.25, 1, 0.25, 0.4], null, target * 3, error, ['ErrorAbsolute', 'Prune', 'Permissive']);
    return [out, off];
  };
  const spare = extra ? own.index.length / 3 : 0;
  const [near, e1] = thin(joined, NEAR + (extra ? 0 : 130) - spare, 0.03), [mid, e2] = thin(near, MID - spare, 0.09);
  // 3. the corners that are left, and all poses of them
  const used = [...new Set(near)], no = new Map(used.map((i, k) => [i, k])), n = used.length + (extra ? own.at.length : 0);
  const add = l => [...l].map(i => no.get(i)).concat(extra ? own.index.map(i => i + used.length) : []);
  const lists = [add(near), add(mid)], places = [], turns = [];
  for (const pose of poses) {
    const q = posed(pose, used, extra), normals = new Float32Array(3 * n), a = new V(), b = new V(), c = new V();
    // Smooth over the fine model, turned with the bones; for what was modelled here its own faces.
    const mats = pose.map(o => m4(o));
    used.forEach((i, k) => { a.set(0, 0, 0); for (let j = 0; j < 4; j++) { const w = SW.array[4 * i + j]; if (w) a.addScaledVector(b.set(N.getX(i), N.getY(i), N.getZ(i)).transformDirection(mats[SI.array[4 * i + j]]), w); } a.normalize().toArray(normals, 3 * k); });
    if (extra) own.n.forEach((v, j) => c.copy(v).transformDirection(mats[own.bone[j]]).toArray(normals, 3 * (used.length + j)));
    places.push(q), turns.push(normals);
  }
  const low = Math.min(...places[TURN].filter((_, i) => i % 3 === 1));
  console.log(name, 'corners', n, 'triangles', lists.map(l => l.length / 3).join(' '), 'seen of', shellIndex.length / 3, index.length / 3, 'off', e1.toFixed(4), e2.toFixed(4), 'lowest', low.toFixed(3));
  const look = new Uint8Array(4 * n);
  used.forEach((i, k) => look.set([kinds[i], Math.round(255 * min(1, SH.getX(i))), 0, 0], 4 * k));
  if (extra) own.kind.forEach((k, j) => look.set([k, 255, 0, 0], 4 * (used.length + j)));
  return { name, n, poses: poses.length, lists, places, turns, look, low, used, extra };
}
const bodies = [bake('board', boarder, shell, false), bake('ski', skier, shell.slice(gearEnd), true)];

// ---- one file: how many bytes the head has, the head as text, then for each body places (half floats, with the shade of the corner), directions, looks, triangles
const half = new Float32Array(1), bits = new Uint32Array(half.buffer), toHalf = THREE.DataUtils.toHalfFloat;
const parts = [], head = { turn: TURN, bodies: [] };
let bytes = 0;
const put = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = bytes; parts.push(b); bytes += b.length; const over = (4 - (bytes % 4)) % 4; if (over) parts.push(Buffer.alloc(over)), (bytes += over); return at; };
for (const b of bodies) {
  const p = new Uint16Array(4 * b.n * b.poses), d = new Int8Array(4 * b.n * b.poses);
  b.places.forEach((q, k) => { for (let i = 0; i < b.n; i++) { const o = 4 * (k * b.n + i); p.set([toHalf(q[3 * i]), toHalf(q[3 * i + 1] - b.low), toHalf(q[3 * i + 2]), toHalf(b.look[4 * i + 1] / 255)], o); const [u, v] = oct(...b.turns[k].subarray(3 * i, 3 * i + 3)); d.set([Math.round(u * 127), Math.round(v * 127), 0, 0], o); } });
  head.bodies.push({ name: b.name, corners: b.n, poses: b.poses, places: put(p), turns: put(d), looks: put(b.look), lists: b.lists.map(l => ({ at: put(Uint16Array.from(l)), n: l.length })) });
}
// the finer one for the nearest few
const { near, REACH, SHIFT } = await import('./people_near.mjs');
{
  const o = near({ M, g, coat, count, shell, gearEnd, outside, posed, kindOf, KIND, boarder, skier, TURN, low: bodies.map(b => b.low) });
  head.near = { corners: o.total, reach: REACH, shift: SHIFT, places: put(o.a), turns: put(o.b), looks: put(o.c), index: { at: put(o.index), n: o.index.length }, poses: { board: put(o.poses[0]), ski: put(o.poses[1]) } };
}
const text = Buffer.from(JSON.stringify(head).padEnd(Math.ceil(JSON.stringify(head).length / 4) * 4)), size = Buffer.alloc(4);
size.writeUInt32LE(text.length);
mkdirSync('public/people', { recursive: true });
writeFileSync('public/people/people.bin', Buffer.concat([size, text, ...parts]));
console.log((bytes / 1e6).toFixed(2), 'MB');
const { street } = await import('./street.mjs');
street(bodies, { P, N, SI, SW, kindOf, own, bonesOf, KIND });
process.exit(0);
