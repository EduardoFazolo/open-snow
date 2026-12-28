// Kinds of light, from world/lights.mjs of wobble-fx (MIT, see LICENSE). `bright` is sunlight before it meets any air, `dust` how hazy the day is, `gray` how overcast,
// `dim` how dark the sky is next to the sun, `night` how many stars show, `exposure` what a photographer would choose.
export const usual = { bright: [20, 19.4, 18.8], dust: 1, gray: 0, dim: 1, night: 0, wind: 0.6, snowfall: 0.5 };
export const lights = {
  golden: { ...usual, lift: 5.6, dust: 1.7, exposure: 1.02 },
  noon: { ...usual, lift: 33, exposure: 0.5, snowfall: 0.25 },
  sunset: { ...usual, lift: 1.9, dust: 2.4, exposure: 1.62, snowfall: 0.3 },
  moon: { ...usual, lift: 21, bright: [2.7, 3.35, 4.5], dust: 0.5, dim: 0.42, night: 1, exposure: 1.12, snowfall: 0.25 },
  whiteout: { ...usual, lift: 16, gray: 1, exposure: 0.95, wind: 9, snowfall: 1 },
};
// The evening after his last light, by the height of the sun in degrees. cool: what green and blue gain on red: three colours alone make dusk purple, because the ozone takes most out of an orange that lies between his red and his green. shine: how much light the whole sky then throws on flat snow, at his daylight.
const COOL = [[4, 1, 1], [2, 1.12, 1.18], [0, 1.32, 1.5], [-2, 1.9, 1.9], [-4, 2, 1.6], [-6, 2.5, 2.2], [-9, 3.2, 2.8], [-12, 3.3, 3]], SHINE = [[1.9, 0.079], [0, 0.0617], [-2, 0.0279], [-4, 0.0067], [-5, 0.0027], [-6, 9.2e-4], [-7, 3.8e-4], [-8, 1.65e-4], [-9, 4.9e-5], [-10, 2.1e-5], [-11, 1e-5], [-12, 4.6e-6]];
const along = (list, el, how = v => v, back = v => v) => {
  const i = Math.max(1, list.findIndex(l => el >= l[0])), [a, b] = el < list.at(-1)[0] ? [list.at(-1), list.at(-1)] : [list[i - 1], list[i]], t = a === b ? 0 : Math.min(1, Math.max(0, (a[0] - el) / (a[0] - b[0])));
  return a.slice(1).map((v, k) => back(how(v) + (how(b[k + 1]) - how(v)) * t));
};
export const cool = el => [1, ...along(COOL, el)];
export const shine = el => along(SHINE, el, Math.log, Math.exp)[0];
// How bright the camera draws open snow round sunset (light after the exposure), and how far it is held to that: nothing by day and at night.
const DUSK = [[5, 0.25, 0], [3, 0.21, 1], [0.8, 0.19, 1], [-1, 0.185, 1], [-1.9, 0.165, 1], [-2.8, 0.088, 1], [-3.7, 0.075, 1], [-4.6, 0.069, 1], [-5.6, 0.06, 1], [-6.5, 0.052, 1], [-8.4, 0.033, 0]];
export const dusk = el => along(DUSK, el);
export function between(a, b, t) {
  const mix = (x, y) => x + (y - x) * t;
  return Object.fromEntries(Object.keys(b).map(key => [key, Array.isArray(b[key]) ? b[key].map((v, i) => mix(a[key][i], v)) : mix(a[key], b[key])]));
}
/** Daylight with the sun anywhere: the three daytime lights, blended by how high it stands (degrees). */
export function daylight(lift) {
  const { sunset, golden, noon } = lights, low = lift < golden.lift, [a, b] = low ? [sunset, golden] : [golden, noon], t = Math.min(1, Math.max(0, (lift - a.lift) / (b.lift - a.lift)));
  return { ...between(a, b, low ? t : t ** 0.6), lift };
}
