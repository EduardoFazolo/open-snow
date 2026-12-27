// The people in the village: the bodies of tools/rider/people.mjs, walking and standing, out of the rider's own walk (src/motion/walk.js).
// Called by people.mjs, writes public/people/street.bin. Not the corners of every pose, as for the runs, but the corners once and the bones of every pose:
// some 200 KB, and src/people/crowd.js works the rest out while the game loads.
//
// Rows of one body: WALK poses round one pair of steps with skis or board, the same with empty hands, LOADED ways to stand with them, FREE ways without.
import { writeFileSync } from 'node:fs';
import { THREE, Figure, Walker } from './headless.mjs';
import { dome, mask, MID } from './people_head.mjs';
const { Vector3: V, Quaternion: Q } = THREE, { sin, cos, PI } = Math;
export const WALK = 12, LOADED = 2, FREE = 4;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), FRAMES = 96, SPEED = 1.28;
const spin = (axis, a) => new Q().setFromAxisAngle(axis, a), snow = { surface: (x, z, k) => +!k, height: () => 0, normal: (x, z, n) => n.set(0, 1, 0), sample: () => ({ y: 0, gx: 0, gz: 0 }) };
/** Which way he looks at yaw 0: from a body that looks along +X to one that goes along -Z. */
const facing = spin(Y, PI / 2), own = v => v.applyQuaternion(facing);

/** The rider on foot; arms(o, k) may change his wish: k is the picture within the pair of steps, or -1 when he stands. */
function walk(bonesOf, arms, moving, still) {
  const f = new Figure(), w = new Walker(snow), wish = f.walk.wish.bind(f.walk);
  let k = -1;
  f.walk.wish = (o, w, dt, ...more) => (wish(o, w, dt, ...more), arms(o, k, w), o);
  w.place(0, 0, 0);
  w.input.y = moving ? SPEED / 1.42 : 0;
  if (!moving) {
    for (let i = 0; i < 400; i++) w.step(1 / 60), f.updateWalk(w, 1 / 60, still);
    return { poses: [bonesOf(f)] };
  }
  for (let i = 0; i < 600; i++) w.step(1 / 120), f.updateWalk(w, 1 / 120, 0);
  const stride = 0.2 + 0.36 * w.speed, dt = (2 * stride) / w.speed / FRAMES, poses = [];
  while (w.side !== 1 || w.phase > (1.5 * 2) / FRAMES) w.step(dt), f.updateWalk(w, dt, 0);
  for (let lap = 0; lap < 4; lap++)
    for (k = 0; k < FRAMES; k++) {
      if (lap === 3 && k % (FRAMES / WALK) === 0) poses.push(bonesOf(f));
      w.step(dt), f.updateWalk(w, dt, 0);
    }
  return { poses, metres: 2 * stride };
}
/** Both arms swing: the right one does what the left one did half a pair of steps ago. */
function empty() {
  const past = [];
  return (o, k) => {
    const m = v => { const p = v.clone().applyQuaternion(facing.clone().conjugate()); return own(p.setZ(-p.z)); };
    o.wrist[0].add(own(new V(-0.075, 0, 0.055))); // arms that hang; the rider's stand off, he is used to a thicker coat and a board
    const l = { wrist: o.wrist[0].clone(), elbow: o.elbow[0].clone(), hand: o.hand[0].clone() }, r = k < 0 ? l : (past[(k + FRAMES / 2) % FRAMES] ?? l);
    if (k >= 0) past[k] = l;
    o.wrist[1].copy(m(r.wrist)), o.elbow[1].copy(m(r.elbow));
    o.hand[1].set(-r.hand.x, -r.hand.y, r.hand.z, r.hand.w);
    o.curl[0] = o.curl[1] = 0.45;
  };
}
/** Skis over the right shoulder, base to base, tips ahead and down; the hand holds them in front of it. Or, standing, upright in the snow beside him. */
const SHOULDER = { at: new V(-0.16, 1.53, 0.2), way: new V(cos(0.3), -sin(0.3), 0.05).normalize() }, PLANTED = { at: new V(0.02, 0.86, 0.42), way: new V(-0.06, 1, 0.03).normalize() };
const place = (i, on) => {
  const t = on.way, side = new V().crossVectors(t, Y).normalize();
  if (side.lengthSq() < 0.5) side.copy(Z);
  const out = side.clone().multiplyScalar(i ? 1 : -1), m = new THREE.Matrix4().makeBasis(t, out, new V().crossVectors(t, out));
  return { p: own(on.at.clone().addScaledVector(out, 0.043)), q: facing.clone().multiply(new Q().setFromRotationMatrix(m)), s: 1 };
};
const FORTH = own(new V(0.17, 0, 0));
const gaze = (o, side, down) => {
  const d = new V(cos(side) * cos(down), -sin(down), sin(side) * cos(down));
  o.head.copy(facing).multiply(spin(Y, -side)).multiply(spin(Z, -down));
  return d;
};
/** A hand at a place of his own frame: x ahead, y up, z to his right. */
const put = (o, i, x, y, z, ex, ey, ez, curl, turn) => (own(o.wrist[i].set(x, y, z)), own(o.elbow[i].set(ex, ey, ez)), (o.curl[i] = curl), turn && o.hand[i].copy(turn));

/** Without helmet and goggles: a woollen hat close to the head, and where the goggles were, a face (1). v: the place on the head, changed. */
export function bareHead(v, kind, KIND) {
  const set = p => v.set(p[0], p[1], p[2] + MID);
  if (kind === KIND.helmet) set(dome(v.toArray()));
  else if (kind === KIND.glass || (kind === KIND.steel && v.x > 0.055)) return set(mask(v.toArray())), 1;
  else if (kind === KIND.steel) v.multiplyScalar(0.5), v.z += MID; // the strap: inside the head
  else if (kind === KIND.mask) { // the scarf over the mouth: his cheeks and chin, below them the neck
    const k = Math.min(1, Math.sqrt(1 - Math.min(0.55, (v.y / 0.135) ** 2)) / (Math.hypot((v.x + 0.012) / 0.098, v.z / 0.074) || 1));
    v.set((v.x + 0.012) * k - 0.012, v.y, v.z * k + MID);
  }
  return 0;
}

export function street(bodies, { P, N, SI, SW, kindOf, own: made, bonesOf, KIND }) {
  const gone = { p: own(new V(0, 1, 0)), q: new Q(), s: 0 }, half = THREE.DataUtils.toHalfFloat;
  const loaded = kind => {
    const swing = empty(), hold = (o, k) => {
      if (kind === 'board') return;
      swing(o, k);
      const bob = o.hips.y - 0.9;
      put(o, 1, 0.17, 1.4 + bob, 0.21, 0.1, -1, 0.45, 0.9);
    };
    const go = walk(bonesOf, hold, true);
    const stand = [0.45, -0.5].map((side, i) => walk(bonesOf, (o, k) => {
      if (kind === 'ski') empty()(o, k), put(o, 1, 0.0, 1.2, 0.37, -0.4, -0.7, 0.6, 0.9), i && put(o, 0, -0.1, 0.93, -0.205, -1, -0.1, -0.35, 0.8);
      gaze(o, side, 0.05);
    }, false, 0.3 + 2 * i).poses[0]);
    return { go, stand };
  };
  const go = walk(bonesOf, empty(), true), free = [
    (o, k) => (empty()(o, k), gaze(o, 0.4, 0.02)),
    (o, k) => (empty()(o, k), put(o, 0, -0.1, 0.93, -0.205, -1, -0.1, -0.35, 0.8), put(o, 1, -0.1, 0.93, 0.205, -1, -0.1, 0.35, 0.8), gaze(o, -0.35, 0.06)),
    (o, k) => (empty()(o, k), put(o, 0, -0.1, 0.93, -0.205, -1, -0.1, -0.35, 0.8), put(o, 1, 0.14, 1.13, 0.2, -0.3, -0.9, 0.4, 0.2), gaze(o, 0.12, -0.04)),
    (o, k) => (empty()(o, k), put(o, 0, 0.05, 1.1, -0.07, -0.3, -0.8, -0.5, 0.6), put(o, 1, 0.09, 1.16, 0.03, -0.3, -0.8, 0.5, 0.6), gaze(o, -0.08, 0.42)),
  ].map((arms, i) => walk(bonesOf, arms, false, 0.2 + 1.7 * i).poses[0]);
  const parts = [], head = { walk: WALK, loaded: LOADED, free: FREE, metres: go.metres, bodies: [] };
  let bytes = 0;
  const keep = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = bytes; parts.push(b, Buffer.alloc((4 - (b.length % 4)) % 4)); bytes += Math.ceil(b.length / 4) * 4; return at; };
  for (const b of bodies) {
    const L = loaded(b.name), n = b.n, poses = [];
    // bones 0..30 the body; then the two poles (hidden), and the two skis, which let go of the boots
    const add = (pose, has, on) => {
      const o = pose.slice(0, 31);
      if (b.name === 'board') has || (o[0] = o[29] = o[30] = gone), o.push(gone, gone, gone, gone);
      else {
        o.push(gone, gone, ...(has ? [0, 1].map(i => place(i, on)) : [gone, gone]));
      }
      poses.push(o.map(b => (b.s === 0 ? b : { ...b, p: b.p.clone().add(FORTH) }))); // the hips over the place he stands at
    };
    for (const p of L.go.poses) add(p, true, SHOULDER);
    for (const p of go.poses) add(p, false);
    for (const p of L.stand) add(p, true, PLANTED);
    for (const p of free) add(p, false);
    const at = new Uint16Array(6 * n), dir = new Int8Array(4 * n), bone = new Uint8Array(4 * n), much = new Uint8Array(4 * n), face = new Uint8Array(n), v = new V();
    const set = (i, p, d, bones, w, kind) => {
      at.set([p.x, p.y, p.z].map(half), 6 * i);
      v.copy(p);
      face[i] = 0;
      if (bones[0] === 15) face[i] = bareHead(v, kind, KIND);
      at.set([v.x, v.y, v.z].map(half), 6 * i + 3);
      dir.set([d.x, d.y, d.z].map(a => Math.round(a * 127)), 4 * i), bone.set(bones, 4 * i), much.set(w.map(a => Math.round(a * 255)), 4 * i);
    };
    b.used.forEach((i, k) => set(k, new V().fromBufferAttribute(P, i), new V().fromBufferAttribute(N, i), [0, 1, 2, 3].map(j => SI.array[4 * i + j]), [0, 1, 2, 3].map(j => SW.array[4 * i + j]), kindOf(i)));
    if (b.extra) made.at.forEach((p, j) => { const o = made.bone[j]; set(b.used.length + j, p, made.n[j], [o < 3 ? 32 + o : o, 0, 0, 0], [1, 0, 0, 0], -1); });
    head.bodies.push({ name: b.name, corners: n, bones: 35, at: keep(at), dir: keep(dir), bone: keep(bone), much: keep(much), face: keep(face), poses: keep(Float32Array.from(poses.flatMap(p => p.flatMap(o => [o.p.x, o.p.y, o.p.z, o.q.x, o.q.y, o.q.z, o.q.w, o.s ?? 1])))) });
  }
  const text = JSON.stringify(head), room = Math.ceil(text.length / 4) * 4, size = Buffer.alloc(4);
  size.writeUInt32LE(room);
  writeFileSync('public/people/street.bin', Buffer.concat([size, Buffer.from(text.padEnd(room)), ...parts]));
  console.log('street', (bytes / 1e3).toFixed(0), 'KB, a pair of steps', go.metres.toFixed(3), 'm');
}

