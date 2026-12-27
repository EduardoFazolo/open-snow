// The street lamps of the villages and their two real kinds (docs/VILLAGE.md, "Light"): public/resort/lamps.bin, twelve bytes each like things.bin, laid by tools/resort/things.mjs. First all of the survey (data/baked/lamps.f32) in
// its order, then the low ones it puts between the high ones of the avenue. Whatever has to do with lamps asks here: posts, their light on snow and on the wet road, stars, walkers. Numbers only.
import { bring } from '../bring.js';
import { pack, read } from './thingfile.js';
export { pack, read };
export const HIGH = 0, LOW = 1;
/** hang: metres from the ground to the light, out: how far it hangs out over the road, high: the post, half: half the breadth of the concrete block it stands in. power, soft: how bright the snow gets and how broad the bright place at the foot is, tint: its colour there,
 *  beam: the hood gathers its light downwards, this share of it as the sixteenth power of the cosine; a globe shines evenly.
 *  streak: how strongly it stands in the wet road, hue: its colour in it, seen: how strong a point it is from far away (farlamps.js). */
export const LAMPS = [
  { hang: 7.6, out: 1.5, high: 8, half: 0.21, power: 145, soft: 12, beam: 0.76, tint: [1.12, 0.28, 0.02], streak: 34, hue: [1, 0.45, 0.11], seen: 2600 },
  { hang: 3.45, out: 0, high: 3.4, half: 0.21, power: 2.8, soft: 8, beam: 0, tint: [0.74, 0.97, 0.86], streak: 16, hue: [0.86, 1, 0.9], seen: 300 },
];
export const REACH = 28; // so far a lamp lights the snow
/** Its light on level snow at the distance r, as `oneLamp` in src/snow/lamps.js works it out. */
export function level(kind, r) {
  const { hang: h, power, soft, beam } = LAMPS[kind], d2 = r * r + h * h, end = Math.max(1 - (r / REACH) ** 2, 0);
  return ((h / Math.sqrt(d2) + 0.06) / 1.06 + 0.05) * end * end * power * (1 - beam + beam * (h * h / d2) ** 8) / (d2 + soft);
}
/** Where its light hangs: [x, y, z, kind]. */
export const head = ({ x, z, a, kind }, height) => [x + LAMPS[kind].out * Math.sin(a), height(x, z) + LAMPS[kind].hang, z - LAMPS[kind].out * Math.cos(a), kind];
let once;
/** { list: [{ x, z, a, kind }], points: [x, 0, z, ...] } or null; asked for once, whoever comes first. a: the arm looks along sin a, -cos a. */
export const bringLamps = () => (once ??= bring('/resort/lamps.bin', { optional: true }).then(b => { const list = b && read(b); return list && { list, points: points(list) }; }));
export const points = list => Float32Array.from(list.flatMap(l => [l.x, 0, l.z]));
