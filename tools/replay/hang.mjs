// On a chairlift the eye hangs one fixed distance under the rope, and the rope is surveyed: so its height is known, not solved.
// slip=t:m,t:m: metres the solved path runs behind along the rope at certain seconds, found on surveyed things; straight in between.
// steady=start:speed:until: a rope moves at one speed, so up to that second the eye is put on the straight line start + speed * t (metres along the rope).
// Fit that line through the seconds at which the film passes the surveyed masts. slip= then only speaks for the time after it.
//   node tools/replay/hang.mjs <film id> "<lift>" <last second on the rope> <second of standing up> <second of the solved ride> [seat] [ramp] [bent a-b,c-d] [--write]
// seat: metres from the rope down to the eye. ramp: how high the unloading ramp stands over the snow. Between standing up and the solved ride the eye is 1.6 m over
// ramp or snow, 0.65 m while bent over the board. Heights change, and the half metre he stood beside the rope. Prints how far they were off.
// The ride's stance follows: lift until he stands up, ride from there. --ground <folder>: the ground the path lies on, data/baked if none is named.
// It may run again, for instance with another second of standing up; feet.mjs belongs after it.
import fs from 'node:fs';
import { decodeRide, encodeRide, stances } from '../../src/replay/format.js';
import { rig } from '../../src/resort/rope.js';
import { readGround, remember, tilt } from './settle.mjs';
const g0 = process.argv.indexOf('--ground'),
  folder = g0 < 0 ? 'data/baked' : process.argv.splice(g0, 2)[1];
const write = process.argv.includes('--write'),
  [id, name, a, b, c, seat = 2.7, ramp = 0, bent = ''] = process.argv
    .slice(2)
    .filter(v => v !== '--write' && !/^(slip|steady)=/.test(v));
const slips = (process.argv.find(v => v.startsWith('slip=')) ?? 'slip=0:0')
  .slice(5)
  .split(',')
  .map(v => v.split(':').map(Number));
const slip = (t, slips) => {
  let i = 1;
  while (i < slips.length - 1 && slips[i][0] < t) i++;
  const [a, b] = [slips[i - 1], slips[i] ?? slips[i - 1]],
    f = Math.min(Math.max((t - a[0]) / Math.max(b[0] - a[0], 1e-6), 0), 1);
  return a[1] + (b[1] - a[1]) * f;
};
const [off, up, on] = [a, b, c].map(Number),
  bends = bent ? bent.split(',').map(v => v.split('-').map(Number)) : [];
const ground = readGround(folder);
const lift = JSON.parse(fs.readFileSync(`${folder}/resort.json`)).lifts.find(l => l.name === name && l.heads),
  { paths, ends, ride: climb } = rig(lift, ground),
  file = `public/films/own/${id}.firn`,
  ride = decodeRide(new Uint8Array(fs.readFileSync(file))),
  T = ride.tracks,
  from = ride.source.from_ ?? 0,
  again = !!ride.source.slip; // the half metre beside the rope was taken off by the first run
if (T.snow && ride.source.ground !== ground.name)
  throw Error(
    `${id} lies on ground ${ride.source.ground}, not ${ground.name}: run settle.mjs first, or name the folder with --ground`,
  );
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
const HANG = 4.25; // metres from the rope down to the board of somebody sitting, as on every chairlift (src/play.js)
const smooth = (t, p, q) => {
  const u = Math.min(Math.max((t - p) / (q - p), 0), 1);
  return u * u * (3 - 2 * u);
};
const done = ride.source.slip ?? [[0, 0]];
/** Which way the rope climbs near a place, on the map. */
function uphill(x, z) {
  const { p } = paths[0];
  let best = 1e9,
    v = [0, 0];
  for (let i = 1; i < p.length; i++) {
    const d = Math.hypot(p[i].x - x, p[i].z - z),
      L = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) || 1;
    if (d < best) [best, v] = [d, [(p[i].x - p[i - 1].x) / L, (p[i].z - p[i - 1].z) / L]];
  }
  return v;
}
/** Metres along the climbing rope. */
function along(x, z) {
  const { p, d } = climb;
  let best = 1e9,
    s = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      dx = p[i].x - a.x,
      dz = p[i].z - a.z,
      u = Math.min(Math.max(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0), 1),
      m = Math.hypot(a.x + dx * u - x, a.z + dz * u - z);
    if (m < best) [best, s] = [m, d[i - 1] + (d[i] - d[i - 1]) * u];
  }
  return s;
}
/** How far a place lies beside the climbing rope: the vector back to it, sideways only. */
function beside(x, z) {
  let best = 1e9,
    v = [0, 0];
  for (const { p } of paths)
    for (let i = 1; i < p.length; i++) {
      const s = p[i - 1],
        dx = p[i].x - s.x,
        dz = p[i].z - s.z,
        L = Math.hypot(dx, dz) || 1,
        u = ((x - s.x) * dx + (z - s.z) * dz) / L,
        q = Math.min(Math.max(u, 0), L),
        d = Math.hypot(s.x + (dx * q) / L - x, s.z + (dz * q) / L - z),
        o = ((x - s.x) * dz - (z - s.z) * dx) / L;
      if (d < best) [best, v] = [d, [(-o * dz) / L, (o * dx) / L]];
    }
  return best < 3 ? v : [0, 0];
}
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
const steady = process.argv
  .find(v => v.startsWith('steady='))
  ?.slice(7)
  .split(':')
  .map(Number);
if (steady) {
  const [start, speed, until] = steady,
    knots = [];
  for (let t = Math.ceil(from); t <= until; t++) {
    const i = Math.round((t - from) * H.hz) * 3;
    knots.push([t, +(start + speed * t - along(h[i], h[i + 2]) + slip(t, done)).toFixed(2)]);
  }
  slips.splice(0, slips.length, ...knots, ...slips.filter(k => k[0] > until));
}
ride.source.slip = slips;
for (let i = 0; i * 3 < h.length; i++) {
  const t = from + i / H.hz;
  if (t >= on) break;
  {
    const [vx, vz] = beside(h[i * 3], h[i * 3 + 2]),
      k = again ? 0 : 1 - smooth(t, off, up);
    // along the rope, uphill; what an earlier run already added is taken off first
    const m = slip(t, slips) - slip(t, done),
      [ux, uz] = uphill(h[i * 3], h[i * 3 + 2]);
    h[i * 3] += vx * k + ux * m;
    h[i * 3 + 2] += vz * k + uz * m;
    const j = Math.round((i / H.hz) * P.hz);
    if (i % Math.round(H.hz / P.hz) === 0 && j * 3 + 2 < P.values.length) {
      P.values[j * 3] += vx * k + ux * m;
      P.values[j * 3 + 2] += vz * k + uz * m;
    }
  }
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
        ? y - (HANG - seat) // also where that is under the ramp: he sits on this frame, and by then he holds the board up in front of him
        : g + ramp * (1 - smooth(Math.hypot(P.values[j * 3] - end.x, P.values[j * 3 + 2] - end.z), 9, 15));
  }
}
// He sits until he stands up, and rides from there to whatever came next.
const S = T.stance.values,
  LIFT = stances.indexOf('lift'),
  sits = Math.round((up - from) * T.stance.hz);
for (let i = Math.round((off - from) * T.stance.hz); i < sits; i++) S[i] = LIFT;
for (let i = sits; S[i] === LIFT; i++) S[i] = stances.indexOf('ride');
if (T.snow) {
  tilt(ride, ground);
  remember(ride, ground);
}
const steps = [];
for (let i = Math.round((up - 2 - from) * H.hz); i < (up + 4 - from) * H.hz; i++)
  steps.push(Math.hypot(...[0, 1, 2].map(c => h[i * 3 + 3 + c] - h[i * 3 + c])) * H.hz);
console.log(`eye round the moment of standing up: ${Math.max(...steps).toFixed(2)} m/s at most`);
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
