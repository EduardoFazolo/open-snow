// How far he travels across the picture in turns, and how the eye follows. The real camera behind the real rider, without graphics.
//   node tools/feel/frame.mjs [turns|powder|...] [seconds]
//   SRC=folder RIDER=file CHASE=file GROUND=folder    the same with older parts, to find out which one changed the picture
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { THREE } from '../rider/headless.mjs';
import { RIDES } from './rides.mjs';
const src = resolve(process.env.SRC ?? 'src'),
  load = (k, f) => import(pathToFileURL(resolve(process.env[k] ?? join(src, f)))),
  { Rider } = await load('RIDER', 'rider.js'),
  { Chase } = await load('CHASE', 'chase.js'),
  { Ground } = await import('../../src/ground.js'),
  dir = resolve(process.env.GROUND ?? 'data/baked'),
  f32 = n => {
    const b = fs.readFileSync(join(dir, n));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  g = new Ground(
    JSON.parse(fs.readFileSync(join(dir, 'terrain.json'))),
    f32('height_2m.f32'),
    fs.readFileSync(join(dir, 'control_4m.rgba')),
  ),
  ride = RIDES[process.argv[2] ?? 'turns'],
  most = +(process.argv[3] ?? ride.s),
  LENS = 71,
  dt = 1 / 60,
  cam = new THREE.PerspectiveCamera(LENS, 16 / 9, 0.1, 1000),
  r = new Rider(g),
  bare = { trees: [], boxes: [], bg: new Map(), cellAt: () => null },
  chase = new Chase(bare, g),
  play = { cam, rider: r, at: new THREE.Vector3(), dir: new THREE.Vector3(), fresh: true, yaw: 0, pitch: 0, shake: 0, time: 0 },
  [x, z, a, v] = ride.at,
  n = g.normal(x, z, new THREE.Vector3()),
  rows = [],
  q = new THREE.Vector3();
r.danger ??= 0; // older riders do not know it
r.place(x, z, a === null ? Math.atan2(n.x, -n.z) : (a * Math.PI) / 180, v);
play.dir.copy(r.vel).normalize();
for (let t = 0; t < most; t += dt) {
  Object.assign(r.input, { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '' });
  for (const [f, to, inp] of ride.keys)
    if (t >= f && t < to)
      for (const k in inp) r.input[k] = typeof inp[k] === 'function' ? inp[k](t) : k === 'jump' ? !!inp[k] : inp[k];
  r.step(dt / 2);
  r.step(dt / 2);
  play.at.copy(r.pos);
  play.time = t;
  chase.update(play, dt, LENS);
  cam.updateMatrixWorld();
  q.copy(r.pos)
    .setY(r.pos.y + 0.9)
    .project(cam);
  rows.push({
    t,
    x: q.x,
    y: q.y,
    edge: r.edge,
    v: r.vel.length(),
    lift: chase.lift ?? 0,
    danger: r.danger,
    weave: r.weave ?? 0,
    over: play.channels.over?.value ?? 0,
    far: cam.position.distanceTo(r.pos),
    g: r.g ?? 1,
    up: r.grounded,
    crash: r.crash,
  });
}
const from = rows.filter(e => e.t > 2 && !e.crash),
  mean = k => from.reduce((s, e) => s + (typeof k === 'function' ? k(e) : e[k]), 0) / from.length,
  xs = from.map(e => e.x).sort((p, w) => p - w),
  at = p => xs[Math.min(Math.floor(p * xs.length), xs.length - 1)];
console.log(
  `across the picture: ${((at(0.97) - at(0.03)) * 50).toFixed(1)} % of its width, usual distance from the middle ${(mean(e => Math.abs(e.x)) * 50).toFixed(1)} %; lean ${mean(e => Math.abs(e.edge)).toFixed(2)}, ${(mean('v') * 3.6).toFixed()} km/h, camera ${mean('far').toFixed(2)} m away, raised for rock ${mean('lift').toFixed(2)} m, for danger ${mean('over').toFixed(2)}`,
);
if (process.env.LIST)
  for (const e of rows.filter((_, i) => i % 15 === 0))
    console.log(
      e.t.toFixed(2),
      (e.x * 50).toFixed(1).padStart(6),
      `lean ${e.edge.toFixed(2)} ${(e.v * 3.6).toFixed()} km/h lift ${e.lift.toFixed(2)} danger ${e.over.toFixed(2)} (felt ${e.danger.toFixed(2)}, weaving ${e.weave.toFixed(2)})${e.up ? '' : ' air'}${e.crash ? ' DOWN' : ''}`,
    );
