// On a chairlift the eye hangs one fixed distance under the rope, and the rope is surveyed: so its height is known, not solved.
//   node tools/replay/hang.mjs <film id> "<lift>" <last second on the rope> <second of standing up> <second of the solved ride> [seat] [ramp] [bent a-b,c-d] [--write]
// seat: metres from the rope down to the eye. ramp: how high the unloading ramp stands over the snow. Between standing up and the solved ride the eye is 1.6 m over
// ramp or snow, 0.65 m while bent over the board. Only heights change. Prints how far they were off.
import fs from 'node:fs';
import { decodeRide, encodeRide } from '../../src/replay/format.js';
import { Ground } from '../../src/ground.js';
import { rig } from '../../src/resort/rope.js';
const write = process.argv.includes('--write'),
  [id, name, a, b, c, seat = 2.7, ramp = 0, bent = ''] = process.argv.slice(2).filter(v => v !== '--write');
const [off, up, on] = [a, b, c].map(Number),
  bends = bent ? bent.split(',').map(v => v.split('-').map(Number)) : [];
const read = n => {
  const b = fs.readFileSync('data/baked/' + n);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};
const ground = new Ground(JSON.parse(fs.readFileSync('data/baked/terrain.json')), new Float32Array(read('height_2m.f32')));
const lift = JSON.parse(fs.readFileSync('data/baked/resort.json')).lifts.find(l => l.name === name && l.heads),
  { paths, ends } = rig(lift, ground),
  file = `public/films/${id}.firn`,
  ride = decodeRide(new Uint8Array(fs.readFileSync(file))),
  T = ride.tracks,
  from = ride.source.from_ ?? 0;
/** Height of the nearer strand beside a place; past the last support the rail runs level. */
export function rope(x, z) {
  let best = 1e9,
    y = 0;
  for (const { p } of paths)
    for (let i = 1; i < p.length; i++) {
      const s = p[i - 1],
        e = p[i],
        dx = e.x - s.x,
        dz = e.z - s.z,
        u = Math.min(Math.max(((x - s.x) * dx + (z - s.z) * dz) / (dx * dx + dz * dz), 0), 1),
        d = Math.hypot(s.x + dx * u - x, s.z + dz * u - z);
      if (d < best) [best, y] = [d, s.y + (e.y - s.y) * u];
    }
  return y;
}
const smooth = (t, p, q) => {
  const u = Math.min(Math.max((t - p) / (q - p), 0), 1);
  return u * u * (3 - 2 * u);
};
const end = ends[1].center;
function eye(t, x, z) {
  const hang = rope(x, z) - seat;
  if (t <= up) return hang;
  let tall = 1.6;
  for (const [p, q] of bends) tall -= 0.95 * smooth(t, p - 1, p + 1) * (1 - smooth(t, q - 1, q + 1));
  const far = Math.hypot(x - end.x, z - end.z),
    stand = ground.height(x, z) + ramp * (1 - smooth(far, 9, 15)) + tall;
  return hang + (stand - hang) * smooth(t, up, up + 2.5);
}
const H = T.headPosition,
  P = T.position,
  h = H.values,
  was = [];
for (let i = 0; i * 3 < h.length; i++) {
  const t = from + i / H.hz;
  if (t >= on) break;
  const y = eye(t, h[i * 3], h[i * 3 + 2]) * (1 - smooth(t, on - 4, on)) + h[i * 3 + 1] * smooth(t, on - 4, on),
    d = y - h[i * 3 + 1];
  if (i % H.hz === 0) was.push([t, d]);
  h[i * 3 + 1] = y;
  const j = Math.round((i / H.hz) * P.hz);
  if (i % Math.round(H.hz / P.hz) === 0 && j * 3 + 2 < P.values.length) {
    const g = ground.height(P.values[j * 3], P.values[j * 3 + 2]);
    // the board hangs with the rider; on the snow it lies on it
    P.values[j * 3 + 1] =
      t <= up
        ? Math.max(P.values[j * 3 + 1] + d, g)
        : g + ramp * (1 - smooth(Math.hypot(P.values[j * 3] - end.x, P.values[j * 3 + 2] - end.z), 9, 15));
  }
}
const D = was.map(w => Math.abs(w[1])).sort((p, q) => p - q);
console.log(
  `eye heights moved by ${D[D.length >> 1].toFixed(2)} m in the middle, ${D.at(-1).toFixed(2)} at most; at the station`,
  was
    .filter(w => w[0] >= off - 3 && w[0] < off + 12)
    .map(w => `${w[0]}:${w[1].toFixed(1)}`)
    .join(' '),
);
if (write) {
  fs.writeFileSync(file, new Uint8Array(encodeRide(ride)));
  console.log('wrote', file);
}
