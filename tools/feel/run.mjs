// One long ride on the real mountain, every landing and fall in a line. node tools/feel/run.mjs [x z] [seconds] [tuck 0..1] [old rider file]
import fs from 'node:fs';
import { Vector3 } from 'three';
import { Ground } from '../../src/ground.js';
const { Rider } = await import('../../src/rider.js');
const D = new URL('../../data/baked/', import.meta.url),
  DT = 1 / 120,
  f32 = n => {
    const b = fs.readFileSync(new URL(n, D));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  g = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    f32('height_2m.f32'),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  );
const [X = 2440, Z = 40, S = 120, tuck = 1] = process.argv.slice(2).map(Number),
  n = g.normal(X, Z, new Vector3()),
  r = new Rider(g);
r.place(X, Z, Math.atan2(n.x, -n.z), 8);
let t = 0;
const deg = v => ((Math.atan(Math.hypot(v.gx, v.gz)) * 180) / Math.PI).toFixed(),
  say = (what, more) =>
    console.log(
      `${t.toFixed(1).padStart(6)} s  ${what.padEnd(6)} ${more}  slope ${deg(g.sample(r.pos.x, r.pos.z))}, ${(r.vel.length() * 3.6).toFixed()} km/h, legs ${((1 - r.strain) * 100).toFixed()} %`,
    );
r.onLand = e =>
  e.air > 0.4 &&
  say(
    'land',
    `air ${e.air.toFixed(1)}, into ${e.impact.toFixed(1)} m/s, ${e.g.toFixed(1)} g, across ${e.off.toFixed(2)}, cost ${(e.cost * 100).toFixed()} %`,
  );
r.onCrash = (v, why) => say('FALL', why);
let mg = 0;
for (; t < S; t += DT) {
  r.input.tuck = tuck;
  r.input.steer = 0.8 * Math.sin(t * 1.5);
  r.step(DT);
  if (r.grounded) mg = Math.max(mg, r.g);
}
console.log('most g on the snow', mg.toFixed(1));
