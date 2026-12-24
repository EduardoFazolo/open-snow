// The rock step on the glacier (x 2334, z -11), which cannot be seen from above: when does he feel it, does the brake save him, what if he goes?
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { Rider } from '../../src/rider.js';
const D = new URL('../../data/baked/', import.meta.url),
  f32 = n => {
    const b = fs.readFileSync(new URL(n, D));
    return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  },
  g = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    f32('height_2m.f32'),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  );
for (const v of [12, 18, 24])
  for (const wait of [0.4, 0.8, 99]) {
    const r = new Rider(g);
    r.place(2420, 38, Math.atan2(2334 - 2420, -(-11 - 38)), v);
    let felt = 0,
      out = 'rode on',
      t = 0,
      far = 0;
    r.onLand = e =>
      e.air > 0.8 &&
      (out = `landed ${e.air.toFixed(1)} s of air, into ${e.impact.toFixed(1)} m/s, ${e.g.toFixed(1)} g, slope and snow ${e.soft.toFixed(1)}, legs left ${((1 - r.strain) * 100).toFixed()} %`);
    r.onCrash = (_, why) => (out = `FALL ${why}`);
    for (; t < 14 && !/FALL/.test(out); t += 1 / 120) {
      if (r.danger > 0.4 && !felt) {
        felt = t;
        far = Math.hypot(r.pos.x - 2334, r.pos.z + 11);
      }
      const stop = felt && t > felt + wait;
      r.input.tuck = stop ? 0 : 1;
      r.input.brake = stop ? 1 : 0;
      r.step(1 / 120);
      if (stop && r.vel.length() < 1.5) {
        out = `stopped ${Math.hypot(r.pos.x - 2334, r.pos.z + 11).toFixed()} m from the step`;
        break;
      }
    }
    console.log(
      `start ${(v * 3.6).toFixed()} km/h, ${wait > 9 ? 'never brakes   ' : `brakes after ${wait} s`}: felt ${far.toFixed()} m before, ${out}`,
    );
  }
