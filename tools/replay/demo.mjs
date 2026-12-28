// The film every copy of the game brings along: a rider steered by a few rules goes down Petites Crêtes with a camera on the helmet.
// No recording of a person is in it. Replays, their snow, their sky and their lens are checked with it (tools/check/smoke.mjs).
//   node tools/replay/demo.mjs [seconds]      writes public/films/demo.firn (needs the map data, takes some seconds)
import fs from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { Ground } from '../../src/ground.js';
import { Rider } from '../../src/rider.js';
import { encodeRide, stances } from '../../src/replay/format.js';
const D = new URL('../../data/baked/', import.meta.url), LONG = +(process.argv[2] ?? 100), DT = 1 / 120, HOUR = 13.5, DAY = 15;
const read = n => fs.readFileSync(new URL(n, D)), { sin, cos, atan2, hypot, min, max, PI, abs } = Math;
const f32 = n => { const b = read(n); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const ground = new Ground(JSON.parse(read('terrain.json')), f32('height_2m.f32'), read('control_4m.rgba'));
// ---- the way down: the middle of the run, a point a metre
const [run] = JSON.parse(read('resort.json')).pistes.filter(p => p.name === 'Petites Crêtes' && p.level === 'easy').sort((a, b) => b.pts.length - a.pts.length), way = [];
const pts = ground.height(...run.pts[0]) > ground.height(...run.pts.at(-1)) ? run.pts : [...run.pts].reverse();
for (let i = 1; i < pts.length; i++) {
  const [a, b] = [pts[i - 1], pts[i]], n = Math.ceil(hypot(b[0] - a[0], b[1] - a[1]));
  for (let j = 0; j < n; j++) way.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
}
const wrap = a => a - 2 * PI * Math.round(a / (2 * PI)), START = 40;
let at = START;
const towards = (i, j) => atan2(way[j][0] - way[i][0], -(way[j][1] - way[i][1])), r = new Rider(ground);
r.place(...way[at], towards(at, at + 12), 5);
r.input.tuck = 1;
// ---- he aims at a point ahead of him that swings from side to side: linked turns, longer the faster he is
const out = { position: [], heading: [], normal: [], speed: [], edge: [], skid: [], load: [], crash: [], stance: [], head: [], look: [] };
let phase = 0;
const STEPS = LONG / DT;
for (let i = 0; i <= STEPS; i++) {
  if (i % 4 === 0) {
    out.position.push(...r.pos.toArray()); out.heading.push(r.heading); out.normal.push(...r.normal.toArray()); out.speed.push(r.vel.length()); // prettier-ignore
    out.edge.push(r.edge); out.skid.push(r.skid ?? 0); out.load.push(r.load ?? 1); out.crash.push(r.crash ?? 0); out.stance.push(stances.indexOf(r.stance ?? 'ride')); // prettier-ignore
  }
  if (i % 2 === 0) out.head.push([r.pos.x, r.pos.y, r.pos.z, r.edge, atan2(r.vel.x, -r.vel.z), atan2(r.vel.y, hypot(r.vel.x, r.vel.z))]);
  let best = Infinity;
  for (let j = at; j < min(way.length, at + 30); j++) { const d = hypot(way[j][0] - r.pos.x, way[j][1] - r.pos.z); if (d < best) (best = d), (at = j); } // prettier-ignore
  const v = r.vel.length(), ahead = min(way.length - 1, at + Math.round(9 + v)), dir = towards(max(0, ahead - 3), ahead);
  phase += (DT * 2 * PI) / (3.6 + 0.06 * v);
  const side = 7 * sin(phase), x = way[ahead][0] + cos(dir) * side, z = way[ahead][1] + sin(dir) * side;
  const off = wrap(atan2(x - r.pos.x, -(z - r.pos.z)) - atan2(r.vel.x, -r.vel.z));
  r.input.steer = max(-1, min(1, 1.5 * off));
  r.input.brake = v > 12 ? min(1, (v - 12) / 3) : 0;
  r.step(DT);
}
// ---- the head: over the board, calmer than the board, and it looks where he is going
const blur = (a, s) => { // a bell some s samples wide
  const n = Math.ceil(2.5 * s), w = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-(((i - n) / s) ** 2) / 2));
  return a.map((_, i) => { let q = 0, t = 0; for (let k = -n; k <= n; k++) { const v = a[i + k]; if (v !== undefined) (q += w[k + n] * v), (t += w[k + n]); } return q / t; }); // prettier-ignore
};
const col = k => out.head.map(h => h[k]), course = col(4).map((v, i, a) => (i ? (a[i] = a[i - 1] + wrap(v - a[i - 1])) : v));
const yaw = blur(course, 34), tilt = blur(col(5), 40), edge = blur(col(3), 8), X = blur(col(0), 4), Y = blur(col(1), 5), Z = blur(col(2), 4), eye = [], look = [], q = new Quaternion(), was = new Quaternion(), m = new Matrix4(), up = new Vector3(0, 1, 0), nil = new Vector3(), to = new Vector3(); // prettier-ignore
for (let i = 0; i < X.length; i++) {
  const lean = 0.55 * edge[i], c = course[i], tall = 1.62 - 0.32 * abs(edge[i]);
  eye.push(X[i] + cos(c) * sin(lean) * tall, Y[i] + cos(lean) * tall, Z[i] + sin(c) * sin(lean) * tall);
  const down = tilt[i] - 0.2, t = i / 60, a = yaw[i] + 0.05 * sin(t * 0.7) + 0.03 * sin(t * 1.9);
  to.set(sin(a) * cos(down), sin(down), -cos(a) * cos(down));
  q.setFromRotationMatrix(m.lookAt(nil, to, up)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.16 * edge[i]));
  if (i && q.dot(was) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  look.push(...was.copy(q).toArray());
}
// ---- how it sounds, from how he rides; and a light veil of cloud in the south
const rate = (hz, f) => ({ hz, values: Array.from({ length: Math.floor(LONG * hz) + 1 }, (_, i) => f(min(out.speed.length - 1, Math.round((i / hz) * 30)))).flat() }), loud = i => 20 * Math.log10(max(0.1, out.speed[i] / 10)), cut = i => abs(out.edge[i]);
const heights = [3, 5, 7.5, 10, 13, 17, 22, 28, 40, 60], round = Array.from({ length: 24 }, (_, i) => (i * PI) / 12), cloud = (h, a) => +max(0, min(1, 0.55 - 0.4 * cos(a) + 0.18 * sin(3 * a + h / 6) - h / 160)).toFixed(3); // prettier-ignore
const ride = {
  name: 'A run with the camera on the helmet', run: run.name, date: '2026-01-15T13:30:00', film: true, duration: LONG, lens: { F: 530, k1: -0.18, k2: 0.04, cx: 640, cy: 360 },
  tracks: {
    position: { hz: 30, values: out.position }, heading: { hz: 30, values: out.heading }, normal: { hz: 30, values: out.normal }, speed: { hz: 30, values: out.speed }, edge: { hz: 30, values: out.edge },
    skid: { hz: 30, values: out.skid }, load: { hz: 30, values: out.load }, crash: { hz: 30, values: out.crash }, stance: { hz: 30, values: out.stance }, grounded: { hz: 1, values: [1] },
    headPosition: { hz: 60, values: eye }, headOrientation: { hz: 60, values: look }, hour: { hz: 1, values: Array.from({ length: LONG + 2 }, (_, i) => HOUR + i / 3600) }, day: { hz: 1, values: [DAY] },
    stops: { hz: 1, values: [0] }, shutter: { hz: 1, values: [1 / 1000] },
    snowBands: rate(4, i => [8 + loud(i) + 6 * cut(i), 11 + loud(i) + 5 * cut(i), 22 + loud(i) + 4 * cut(i)]), edgeBands: rate(10, i => [-9 + loud(i) + 16 * cut(i), 0 + loud(i) + 12 * cut(i), 17 + loud(i) + 6 * cut(i)]),
    windBands: rate(4, i => [-28 + 1.6 * loud(i), -36 + 1.6 * loud(i), -34 + 1.6 * loud(i)]),
  },
  events: Array.from({ length: Math.floor(LONG / 9) }, (_, i) => ({ time: 4 + 9 * i, force: 0.25, ...(i % 3 ? { type: 'rustle', part: 'jacket' } : { type: 'knock' }) })),
  weather: [{ name: 'thin cloud in the south', snowLine: 1560, snowSoft: 260, snowSide: 400, air: 0.1, mist: 0.15, sun: 0.9, fill: 1, blue: 1, high: 0.3, dark: 1.25, glow: 1.15, back: 0.27, lens: [1, 0.25], grade: { gain: 0.95, contrast: 0.5, colour: 1.18, tint: [1, 1.006, 0.976] }, clouds: { gain: 1.7, heights, cover: heights.map(h => round.map(a => cloud(h, a))), light: heights.map(h => round.map(a => +(0.42 - 0.12 * cos(a) - h / 300).toFixed(3))) } }],
}; // prettier-ignore
// ---- what stands along it, and somebody who skis down beside him
const turn = i => (towards(i, i + 6) * 180) / PI, beside = (i, d) => { const a = towards(i, i + 6); return { x: +(way[i][0] + cos(a) * d).toFixed(1), z: +(way[i][1] + sin(a) * d).toFixed(1) }; }; // prettier-ignore
const things = [
  { type: 'signpost', turn: +turn(140).toFixed(0), ...beside(140, 13) }, { type: 'gun', turn: +turn(260).toFixed(0), ...beside(260, -14) }, { type: 'flag', rgb: [0.8, 0.42, 0.01], ...beside(330, 12) },
  { type: 'net', rgb: [0.75, 0.25, 0.4], high: 1, posts: 0, pts: [430, 438, 446].map(i => Object.values(beside(i, -13))) }, { type: 'person', pose: 'wait', turn: +(turn(520) + 90).toFixed(0), rgb: [0.6, 0.66, 0.7], legs: [0.012, 0.012, 0.014], ...beside(520, 12) },
  { type: 'person', pose: 'ride', skis: true, way: Array.from({ length: 40 }, (_, k) => [2 * k, ...Object.values(beside(90 + 18 * k, 4 + 5 * sin(k)))]) },
]; // prettier-ignore
const all = things.flatMap(o => o.pts ?? o.way?.map(w => w.slice(1)) ?? [[o.x, o.z]]), side = (f, k, d) => Math.round(f(...all.map(p => p[k])) + d);
ride.props = { clear: [side(min, 0, -20), side(min, 1, -20), side(max, 0, 20), side(max, 1, 20)], things };
const bytes = new Uint8Array(encodeRide(ride)), dir = new URL('../../public/films/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(new URL('demo.firn', dir), bytes);
fs.writeFileSync(new URL('index.json', dir), JSON.stringify([{ id: 'demo', name: ride.name, run: ride.run, date: ride.date, duration: LONG }], null, 1) + '\n');
let far = 0;
for (let i = 3; i < out.position.length; i += 3) far += hypot(out.position[i] - out.position[i - 3], out.position[i + 2] - out.position[i - 1]);
console.log(`${far.toFixed(0)} m, ${(3.6 * max(...out.speed)).toFixed(0)} km/h at most, ${(3.6 * (far / LONG)).toFixed(0)} on average, falls ${out.crash.some(c => c > 0) ? 'yes' : 'no'}, ${(bytes.length / 1e3).toFixed(0)} KB`);
