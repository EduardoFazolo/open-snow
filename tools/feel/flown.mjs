// Where the thrown snow is, without a browser: the ride of powder.mjs on the real mountain, and what becomes of every sheet of crumbs.
//   node tools/feel/flown.mjs [ribbon,bank,bank2]
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { float, uniform, vec3, vec4 } from 'three/tsl';
import { registerHooks } from 'node:module';
const three = import.meta.resolve('three');
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: three, shortCircuit: true } : next(s, c)) });
const { Ground } = await import('../../src/ground.js'),
  { Rider } = await import('../../src/rider.js'),
  { Powder } = await import('../../src/snow/powder.js');
const D = new URL('../../data/baked/', import.meta.url),
  h = fs.readFileSync(new URL('height_2m.f32', D)),
  ground = new Ground(
    JSON.parse(fs.readFileSync(new URL('terrain.json', D))),
    new Float32Array(h.buffer, h.byteOffset, h.length / 4),
    fs.readFileSync(new URL('control_4m.rgba', D)),
  ),
  one = () => float(1),
  terrain = {
    noiseAt: () => float(0.5),
    lumpAt: () => vec3(0.5),
    sunlit: one,
    castPlain: one,
    skyLight: () => vec3(1),
    velocity: () => vec4(0),
    passing: uniform(1),
    sunColor: uniform(new THREE.Color(1, 1, 1)),
    sunDir: uniform(new THREE.Vector3(0.4, 0.5, 0.75).normalize()),
  },
  when = { ribbon: 1.5, bank: 3.4, bank2: 6.4 };
for (const n of (process.argv[2] ?? 'ribbon,bank,bank2').split(',')) {
  const r = new Rider(ground),
    w = new Powder(terrain);
  r.place(-4231, 331, (350 * Math.PI) / 180, 13);
  const born = new Map(),
    done = [];
  for (let i = 0; i < when[n] * 60; i++) {
    const t = i / 60;
    r.input.tuck = 1;
    r.input.steer = t < 0.4 ? 0 : Math.sin(((t - 0.4) * 2 * Math.PI) / 3.4);
    r.step(1 / 120);
    r.step(1 / 120);
    const was = w.life.slice();
    w.update(r, 1 / 60, ground, false, terrain.sunDir.value, 0);
    for (let k = 0; k < was.length; k++) {
      if (w.q[k * 4 + 2] < 1) continue;
      if (w.life[k] > was[k]) born.set(k, { top: 0, t: 0, span: w.span[k] });
      const b = born.get(k);
      if (b && w.life[k] > 0) {
        b.top = Math.max(b.top, w.w[k * 4 + 3]);
        b.t += 1 / 60;
      } else if (b) {
        if (t > when[n] - 0.8) done.push(b);
        born.delete(k);
      }
    }
  }
  const mid = a => [0.1, 0.5, 0.9].map(q => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))]?.toFixed(2)).join(' / ');
  let up = [],
    wide = [],
    side = [],
    haze = 0;
  r.nose(terrain.sunDir.value.clone());
  for (let k = 0; k < w.life.length; k++) {
    if (w.life[k] <= 0) continue;
    if (w.q[k * 4 + 2] < 1) {
      haze++;
      continue;
    }
    up.push(w.w[k * 4 + 3]);
    wide.push(w.p[k * 4 + 3]);
    side.push(Math.hypot(w.p[k * 4] - r.pos.x, w.p[k * 4 + 2] - r.pos.z));
  }
  console.log(
    `${n}: lean ${Math.sin(r.edge).toFixed(2)} skid ${r.skid.toFixed(2)} ${(r.vel.length() * 3.6).toFixed()} km/h, slope ${(Math.acos(r.normal.y) * 57.3).toFixed()} deg
  in the air ${up.length} sheets, ${haze} haze (10 / 50 / 90 %)   above the snow ${mid(up)} m   wide ${mid(wide)}   from him ${mid(side)}
  ended ${done.length}: lived ${mid(done.map(d => d.t))} s of ${mid(done.map(d => d.span))}   highest ${mid(done.map(d => d.top))} m`,
  );
}
