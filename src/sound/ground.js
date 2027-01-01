// What every kind of ground sounds like under whatever goes over it: tables and sums, no player (that is contacts.js). docs/AUDIO.md, "What lies under him"
// A ground knows its voice by the name in the row `sound` of src/surface/kinds.js. A craft is a list of contacts (`contacts` in src/crafts/), each with its edge, weight, slip and height over the snow:
// one voice, two voices, five, by numbers alone. A place that is half ice and half snow has half of each voice, so nothing switches where one goes over into the other.
import { KINDS, NAMES } from '../surface/kinds.js';
const { abs, min, max, sin, sqrt } = Math, sat = x => (x < 0 ? 0 : x > 1 ? 1 : x), ramp = (x, a, b) => ((x = sat((x - a) / (b - a))), x * x * (3 - 2 * x));

// The streams of a voice: name (its level in dB stands in mix.json) and
//   of      its recordings from slow to fast
//   glide, edge, slip   how much of it each of the three things a contact does brings: running along, pressed on its edge, going sideways
//   rate    how fast the recording runs, slow and fast
//   lag     seconds it swells
//   narrow  only heard as far as the contact is a narrow one: for a whole board the wide stream of `#board` in engine.js says it already
// `snow`: how much of that wide stream of soft snow is left on this ground. `shake`: how much the unevenness of the ground chatters in it (`beat`).
// Single sounds: `plant` a pole goes in, `blow` something hard is met or he lands, `set` a ski is put down. [recording, { level, rate, cut: nothing above, thin: nothing below, Hz, long: s, force }]
const V = (snow, shake, streams, plant, blow = [], set = []) => ({ snow, shake, streams, plant, blow, set });
const TICK = [['pole_snow', { level: 1 }]], SET = [['step_fresh', { level: 0.5, rate: 1.5, cut: 3200, thin: 260, long: 0.16, force: 0.2 }]];
export const VOICES = {
  powder: V(1, 0, {
    powder_ski: { of: ['glide_powder_slow', 'glide_powder_mid'], glide: 0.8, rate: [0.94, 1.14], lag: 0.2, narrow: 1 },
    powder_edge: { of: ['carve_powder_soft', 'carve_powder_hard'], edge: 1, slip: 0.7, rate: [0.95, 1.1], lag: 0.22, narrow: 1 },
  }, [['step_fresh', { level: 0.55, rate: 1.6, cut: 3600, thin: 300, long: 0.15, force: 0.1 }]], [], SET),
  groomed: V(1, 0, {
    groomed_ski: { of: ['carve_calm', 'glide_piste_mid'], glide: 0.55, rate: [1, 1.16], lag: 0.2, narrow: 1 },
    groomed_edge: { of: ['carve_calm', 'carve_piste_soft', 'carve_piste_hard'], edge: 1, slip: 0.25, rate: [1.02, 1.16], lag: 0.2, narrow: 1 },
    groomed_slip: { of: ['skid_piste_soft', 'skid_piste_hard'], slip: 1, rate: [0.95, 1.1], lag: 0.09, narrow: 1 },
  }, TICK, [], SET),
  wind: V(0.8, 0.6, {
    wind_glide: { of: ['glide_hard_mid', 'glide_hard_fast'], glide: 0.7, edge: 0.6, rate: [0.95, 1.12], lag: 0.14 },
    wind_slip: { of: ['slide_scrape'], slip: 1, rate: [1.05, 1.2], lag: 0.08 },
  }, TICK, [['land_piste_light', { level: 0.5, rate: 1.25, thin: 700 }]], SET),
  crust: V(0.6, 0.5, {
    crust_plates: { of: ['crust'], glide: 0.75, edge: 0.6, slip: 0.9, rate: [0.8, 1.16], lag: 0.07 },
  }, [['crust_break', { level: 0.5, force: 0.1, rate: 1.2 }]], [['crust_break', { level: 1.2, force: 0.9, rate: 0.85 }], ['crust_break', { level: 0.8, force: 0.6, wait: 0.07 }]], [['crust_break', { level: 0.5, force: 0.3 }]]),
  ice: V(0.16, 0.5, {
    ice_run: { of: ['ice_glide'], glide: 1, rate: [0.92, 1.12], lag: 0.12 },
    ice_edge: { of: ['ice_hiss'], edge: 1, slip: 0.2, rate: [0.86, 1.04], lag: 0.1 },
    ice_slip: { of: ['ice_scrape'], slip: 1, rate: [0.86, 1.06], lag: 0.05 },
  }, [['pole_ice', { level: 0.8 }]], [['land_piste_heavy', { level: 0.6, rate: 1.3, thin: 900 }]], [['pole_ice', { level: 0.4, rate: 0.6, cut: 4200 }]]),
  slush: V(0.5, 0.3, {
    slush_run: { of: ['slush'], glide: 0.7, edge: 0.7, slip: 0.9, rate: [0.68, 0.86], lag: 0.1 },
  }, [['wet_clod', { level: 0.5, rate: 1.3, force: 0.1 }]], [['wet_clod', { level: 1.3, rate: 0.8, force: 0.9 }], ['wet_clod', { level: 0.8, wait: 0.11, force: 0.5 }]], [['wet_clod', { level: 0.5, force: 0.3 }]]),
  tar: V(0, 0.7, {
    tar_rasp: { of: ['tar'], glide: 0.8, edge: 0.3, slip: 0.8, rate: [0.78, 0.98], lag: 0.06 },
  }, [['pole_stone', { level: 0.9 }]], [['body_rock', { level: 0.45, rate: 1.3, thin: 260 }]], [['pole_stone', { level: 0.5, rate: 0.55, cut: 3000 }]]),
  stone: V(0, 0.55, {
    stone_grind: { of: ['stone'], glide: 0.9, edge: 0.3, slip: 0.7, rate: [0.8, 1.02], lag: 0.05 },
  }, [['pole_stone', { level: 1 }]], [['body_rock', { level: 1, rate: 1.05 }]], [['pole_stone', { level: 0.6, rate: 0.5, cut: 3000 }]]),
  scree: V(0, 0.8, {
    scree_roll: { of: ['scree'], glide: 1, edge: 0.3, slip: 0.6, rate: [0.76, 1.06], lag: 0.06 },
  }, [['pole_stone', { level: 0.8, rate: 0.8 }]], [['body_rock', { level: 0.7, rate: 1.35, thin: 200 }]], [['pole_stone', { level: 0.5, rate: 0.6, cut: 3400 }]]),
  turf: V(0, 0.6, {
    turf_brush: { of: ['turf'], glide: 0.9, edge: 0.3, slip: 0.7, rate: [0.76, 0.96], lag: 0.09 },
  }, [['weight_powder', { level: 0.3, rate: 1.9, cut: 900, long: 0.12, force: 0.1 }]], [['weight_powder', { level: 0.8, rate: 1.3, cut: 700 }]], [['weight_powder', { level: 0.25, rate: 1.7, cut: 700, long: 0.15 }]]),
  floor: V(0, 0.4, {
    floor_rub: { of: ['tar'], glide: 0.6, slip: 0.6, rate: [0.62, 0.74], lag: 0.08 },
  }, [['pole_stone', { level: 0.6, rate: 0.7, cut: 4500 }]], [['body_wood', { level: 0.5 }]], [['body_wood', { level: 0.2, rate: 1.6, force: 0.1 }]]),
};
export const SOUNDS = Object.keys(VOICES);
/** Every stream there is, once: { name, voice, ... }. */
export const STREAMS = SOUNDS.flatMap(voice => Object.entries(VOICES[voice].streams).map(([name, s]) => ({ glide: 0, edge: 0, slip: 0, narrow: 0, ...s, name, voice })));

// What rubs. wide: how much of the whole board's wide stream it makes; thin: nothing below, Hz; bright: dB more above 2.6 kHz; clack: what two of them sound like when they touch.
// Another sport is another row; without one its contacts are heard as skis are.
export const SHAPES = {
  board: { wide: 1, thin: 60, bright: 0 },
  ski: { wide: 0.45, thin: 300, bright: 0.5, clack: 'ski_clack' },
};
export const shape = name => SHAPES[name] ?? SHAPES.ski;
// What is put on with a noise of its own; everything else is a jacket and straps (`wear` in wings.js, `strap` in engine.js).
export const GEAR = {
  skis: {
    on: [['ski_clack', { level: 0.7, force: 0.3 }], ['boot_in', { level: 0.8, wait: 0.18 }], ['boot_in', { level: 0.9, wait: 0.62 }]],
    off: [['boot_out', { level: 0.8 }], ['boot_out', { level: 0.9, wait: 0.42 }], ['ski_clack', { level: 0.6, wait: 0.85, force: 0.5 }]],
  },
};

const OF = NAMES.map(n => KINDS[n].sound);
/** The shares of a place (`shares` of src/surface/surface.js) as shares of voices, together 1. */
export function voices(shares, out = {}) {
  for (const v of SOUNDS) out[v] = 0;
  for (let i = 0; i < OF.length; i++) out[OF[i]] += shares[i];
  return out;
}
/** How much of the wide stream of soft snow is left, 0..1. On snow alone exactly 1. */
export function snowy(heard) {
  if (!heard) return 1;
  let lost = 0;
  for (const v in heard) lost += heard[v] * (1 - VOICES[v].snow ** 2);
  return sqrt(max(1 - lost, 0));
}
/** What a contact does, each 0..1 and a little more: `glide` runs along, `edge` is pressed on its edge, `slip` goes sideways. c: { edge rad, press times his weight, slip rad off his way, up m }, v m/s, wash 0..1 the ground has let go. */
export function does(c, v, wash = 0, out = { glide: 0, edge: 0, slip: 0 }) {
  const on = 1 - sat((c.up ?? 0) / 0.03), press = sqrt(sat(c.press / 2.4) * 2.4) * on, cut = abs(sin(c.edge)), aside = abs(sin(c.slip)) * sat(v / 0.8), slides = min(max((aside * v) / 7, 0.9 * wash * sat(v / 5)), 1.1);
  out.glide = press * sqrt(sat((v - 0.15) / 16)) * (1 - 0.55 * cut) * (1 - 0.6 * sat(slides));
  out.edge = press * sqrt(sat(c.press)) * cut ** 1.3 * sat((v - 0.5) / 4) * sqrt(sat(v / 18)) * (1 - 0.75 * sat(slides));
  out.slip = press * slides ** 0.8;
  return out;
}
/** How the ground shakes him, as the ear gets it: how many unevennesses a second go by under him, and how deep they cut into the stream. The same numbers as `#shake` in src/rider.js.
 *  Slower than some seven a second it would be a chugging engine: those are single blows, felt and heard each for itself (`struck`). */
export const beat = (v, grain) => min(v / max(2 * grain, 0.08), 90);
export const deep = (hz, rattle, rough, hard) => ramp(hz, 5, 12) * (1 - 0.6 * ramp(hz, 40, 90)) * sat(2.2 * rattle + 9 * rough * hard);
