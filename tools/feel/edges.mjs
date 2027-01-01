// Where one can fly from, by rule and without a browser: node tools/feel/edges.mjs [folder with a mountain's maps] [metres round a lift] [how many] [metres over the snow]
// Round every top station: flat enough to run, then the ground falls away, and a flight begun there in numbers (src/wing/wing.js) with free hands stays in the air. The longest first.
// With the last number somebody who can fly (pilot.mjs) follows the snow from each of them for 45 s, that close: how many metres he stays within 7 m of it. The best places for a film stand first.
// Printed: x:z:heading (degrees), so that ?at=x,z,heading,walk puts him there.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { Ground } from '../../src/ground.js';
import { Flight } from '../../src/wing/flight.js';
import { Wing, HIPS } from '../../src/wing/wing.js';
import { Pilot } from './pilot.mjs';
const [from = 'data/baked', reach = 260, many = 24, low = 0] = process.argv.slice(2), D = pathToFileURL(fs.realpathSync(from) + '/'),
  buf = n => fs.readFileSync(new URL(n, D)), b = buf('height_2m.f32'),
  ground = new Ground(JSON.parse(buf('terrain.json')), new Float32Array(b.buffer, b.byteOffset, b.length / 4), buf('control_4m.rgba')),
  { lifts } = JSON.parse(buf('resort.json')), f = new Flight(ground), pos = new Vector3(), vel = new Vector3(), out = [], h = (x, z) => ground.height(x, z);
/** How far he comes with free hands before the hill is 2 m under him, and how deep that is. */
function fly(x, z, a) {
  const sx = Math.sin(a), sz = -Math.cos(a), y = h(x, z);
  f.begin(pos.set(x, y + HIPS, z), vel.set(sx * 7, 2.2, sz * 7), a, 0);
  let t = 0, near = 1e9;
  for (; t < 90; t += 1 / 30) {
    f.step(1 / 30);
    if (t > 0.8) near = Math.min(near, f.air);
    if (f.air < (t < 1.2 ? HIPS : 1.6)) break;
  }
  return { t, far: Math.hypot(f.pos.x - x, f.pos.z - z), deep: y - f.pos.y };
}
for (const l of lifts) {
  const [cx, , cz] = l.pts.at(-1), best = [];
  for (let dx = -reach; dx <= reach; dx += 8) for (let dz = -reach; dz <= reach; dz += 8) {
    if (dx * dx + dz * dz > reach * reach) continue;
    const x = cx + dx, z = cz + dz, y = h(x, z);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI, sx = Math.sin(a), sz = -Math.cos(a), down = r => y - h(x + sx * r, z + sz * r);
      if (down(3) < 1.4 || down(28) < 17 || Math.abs(down(-6)) > 2.2 || Math.abs(down(-3)) > 1.2) continue;
      const r = fly(x, z, a);
      if (r.t > 12) best.push({ x, z, a, ...r, lift: l.name ?? '' });
    }
  }
  best.sort((a, b) => b.t - a.t);
  for (const p of best) if (!out.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 120)) out.push(p);
}
out.sort((a, b) => b.t - a.t);
/** The same from there with hands that follow the snow. */
function skims(p, long = 45) {
  const w = new Wing({ ground }), pilot = new Pilot(ground, { low: +low });
  w.leap(pos.set(p.x, h(p.x, p.z), p.z), vel.set(Math.sin(p.a) * 5.2, 0, -Math.cos(p.a) * 5.2), p.a);
  let t = 0, end = null, top = 0;
  for (p.close = 0; t < long && !end; t += 1 / 60) {
    if (w.stage === 'fly') Object.assign(w.input, (({ pitch, bank }) => ({ pitch, bank }))(pilot.hold(w.flight, 1 / 60)));
    end = w.update(1 / 60);
    if (w.flight.air < 7 && t > 3) p.close += w.flight.speed / 60;
    top = Math.max(top, w.flight.speed);
  }
  p.skim = `, close over the snow ${p.close.toFixed(0)} m in ${t.toFixed(0)} s${end ? ` (${end.type})` : ''}, up to ${(top * 3.6).toFixed(0)} km/h`;
}
if (+low) for (const p of out.slice(0, many)) skims(p);
if (+low) out.sort((a, b) => (b.close ?? 0) - (a.close ?? 0));
for (const p of out.slice(0, many)) console.log(`${p.x.toFixed(0)}:${p.z.toFixed(0)}:${((p.a * 180) / Math.PI).toFixed(0)}`.padEnd(20), `${p.t.toFixed(0)} s, ${p.far.toFixed(0)} m far, ${p.deep.toFixed(0)} m down, from ${h(p.x, p.z).toFixed(0)} m, near ${p.lift}`, p.skim ?? '');
console.log(`${out.length} places`);
