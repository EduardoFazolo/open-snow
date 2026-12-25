// How long real falls last on real slopes, from the slip until he stands, and how far he slides.  node tools/feel/falls.mjs [key]     with the game's own urge to get up (src/motion/fall.js); key: the player holds one
import fs from 'node:fs';
import { THREE, Figure, Rider, orient } from '../rider/headless.mjs';
import { Ground } from '../../src/ground.js';
import { urge } from '../../src/motion/fall.js';
const D = new URL('../../data/baked/', import.meta.url),
  f32 = n => {
    const b = fs.readFileSync(new URL(n, D));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  g = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    f32('height_2m.f32'),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  ),
  held = process.argv[2] === 'key' ? { tuck: 1 } : {},
  dt = 1 / 60,
  all = [];
for (const [name, x, z] of [
  ['glacier', 2440, 40],
  ['glacier low', 2250, -40],
  ['Petites Crêtes', -4231, 331],
  ['above the village', -5200, 420],
  ['forest', -7400, 2000],
  ['Vallée Blanche', 1500, 520],
])
  for (const v of [8, 17]) {
    const r = new Rider(g),
      fig = new Figure(),
      q = new THREE.Quaternion(),
      n = g.normal(x, z, new THREE.Vector3());
    r.place(x, z, Math.atan2(n.x, -n.z), v);
    let t = 0,
      fell = 0,
      way = 0;
    for (; t < 30; t += dt) {
      if (!fell) {
        r.input.tuck = 1;
        r.step(dt / 2);
        r.step(dt / 2);
        r.crash = 0;
        if (t > 0.5 && r.grounded) {
          fell = t;
          fig.fall({ vel: r.vel.clone().add(new THREE.Vector3(0, 1.5, 0)), spin: new THREE.Vector3(3, 1, 2) });
        }
      } else {
        const d = fig.ragdoll;
        if (!d.active) break;
        d.hurry = urge(t - fell, held);
        way += d.velocity.length() * dt;
      }
      fig.update(r, r.pos, orient(r, q), dt, t);
    }
    all.push(t - fell);
    if (process.env.LIST)
      console.log(`${name.padEnd(18)} ${(v * 3.6).toFixed()} km/h: ${(t - fell).toFixed(1)} s, ${way.toFixed()} m`);
  }
all.sort((a, b) => a - b);
console.log(
  `${held.tuck ? 'key held' : 'no key'}: middle ${all[all.length >> 1].toFixed(1)} s, shortest ${all[0].toFixed(1)}, longest ${all.at(-1).toFixed(1)}`,
);
