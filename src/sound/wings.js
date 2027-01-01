// What flying sounds like, all of it as data: streams that never stop while he is in the air, and what is heard once. Made of the recordings there are; a better one gets its name in here and nothing else changes.
// s.wing (src/sound.js): { speed m/s, load, attack, strain, open 0..1 the suit, chute 0..1 the canopy, skim 0..1 how close he passes, beside -1..1 on which side, walls [left, right] 0..1 how near rock and snow stand up there, bank rad, beat Hz of the cloth }
const { min, max, sin } = Math, sat = x => min(1, max(0, x));
/** Streams: [group, recordings from slow to fast, where they go]. 'side': to the side of what is close, 'left' and 'right': there, 'flap': beaten by the cloth. */
export const STREAMS = {
  wing_air: ['air', ['rush_slow', 'rush_mid', 'rush_fast'], 'lean'],
  wing_roar: ['air', ['bed_wind']],
  wing_cloth: ['air', ['spray_fall'], 'flap'],
  wing_near: ['air', ['glide_powder_mid', 'glide_powder_fast'], 'side'],
  wing_left: ['air', ['bed_wind'], 'left'],
  wing_right: ['air', ['bed_wind'], 'right'],
};
/** How loud, how fast (0..1 along its recordings) and at which rate, for this moment. t: seconds, for the unevenness of all wind. */
export function streams(w, t) {
  const v = w.speed, fast = sat(v / 62), quiet = 1 - 0.72 * w.chute, gusty = 0.5 * sin(t * 2.3 + 2 * sin(t * 0.7)) + 0.3 * sin(t * 5.9 + 3 * sin(t * 1.3)), pull = sat((w.load - 1) / 1.6), nose = max(-0.25, min(0.4, w.attack));
  return {
    // The air past his ears: higher and brighter the faster, a little duller with the chest up against it.
    wing_air: [quiet * (0.1 + 0.9 * fast ** 1.15) * (1 + 0.1 * gusty) * (1 + 0.25 * w.skim), sat((v - 6) / 50), 0.84 + 0.3 * fast - 0.16 * nose],
    // What carries him is heard low down: it swells when he pulls out of a dive.
    wing_roar: [quiet * fast ** 1.6 * (0.42 + 0.75 * pull) * (1 + 0.14 * gusty), 0, 0.62 + 0.3 * fast + 0.1 * pull],
    wing_cloth: [w.open * (0.1 + 0.34 * fast ** 1.4 + 0.2 * pull + 0.8 * w.strain) + 0.1 * w.chute, 0, 0.7 + 0.35 * fast],
    // Snow and rock throw the wind back at him: the nearer, the brighter.
    wing_near: [0.95 * w.skim ** 1.5 * fast ** 0.7, sat(0.2 + fast), 0.9 + 0.35 * fast],
    // A wall beside him gives his own wind back on that side: it comes and goes with the rock itself, as quick as he passes it.
    wing_left: wall(w.walls[0], fast, 0.94),
    wing_right: wall(w.walls[1], fast, 1),
  };
}
const wall = (near, fast, rate) => [near ** 1.3 * (0.3 + 0.7 * fast), 0, rate * (0.95 + 0.35 * fast)];
/** How deep the cloth beats its stream, 0..1. */
export const flap = w => 0.35 + 0.35 * sat(w.strain * 1.5) + 0.15 * w.chute;

// Heard once: [recording, { level, rate, cut: nothing above, thin: nothing below, Hz, from, long, rise, wait: s, grows: how much of the level comes from the strength of the moment }].
export const MOMENTS = {
  wear: [['jacket', { level: 2, rate: 0.85, cut: 5200 }], ['jacket', { level: 1.7, rate: 1.1, cut: 6500, wait: 0.16 }], ['binding_in', { level: 0.16, rate: 1.7, thin: 900, wait: 0.3 }]],
  change: [['jacket', { level: 2, rate: 0.85, cut: 5200 }], ['jacket', { level: 1.7, rate: 1.1, cut: 6500, wait: 0.16 }]], // into or out of something with a noise of its own (GEAR in ground.js)
  leap: [['jacket', { level: 1.9, rate: 0.9, cut: 5000 }], ['breath_ride', { level: 0.9, wait: 0.05 }], ['flag_flap', { level: 0.9, rate: 1.15, long: 0.85, rise: 0.06, wait: 0.24, cut: 5200 }], ['weight_powder', { level: 0.5, rate: 1.75, cut: 620, wait: 0.42, long: 0.3 }]], // the last two: the cloth fills
  dodge: [['jacket', { level: 2, rate: 0.95, cut: 6000 }], ['flag_flap', { level: 1, rate: 1.4, long: 0.6, rise: 0.05, wait: 0.06, cut: 6000 }], ['tree_whoosh', { level: 1.1, rate: 0.72, wait: 0.12 }], ['tree_whoosh', { level: 0.9, rate: 0.86, wait: 0.5 }]],
  open: [['jacket', { level: 1.6, rate: 1.1 }], ['flag_flap', { level: 2.2, rate: 1.35, long: 0.95, rise: 0.12, wait: 0.12 }], ['tree_whoosh', { level: 1.2, rate: 0.55, wait: 0.3 }], ['weight_powder', { level: 1.3, rate: 1.1, cut: 900, wait: 0.55 }], ['weight_piste', { level: 0.55, rate: 0.9, cut: 1700, wait: 0.57 }]],
  full: [['breath_hit', { level: 1.1 }], ['chair_creak', { level: 0.6, rate: 1.25, long: 0.7, cut: 2600, wait: 0.2 }], ['flag_flap', { level: 1.1, rate: 0.9, long: 1.6, rise: 0.05, cut: 3800 }], ['breath_relief', { level: 0.3, wait: 0.45, cut: 5000 }]],
  pass: [['tree_whoosh', { level: 2.6, rate: 0.95, grows: 0.85 }], ['tree_whoosh', { level: 1.2, rate: 0.6, cut: 900, grows: 1, wait: 0.03 }]],
  graze: [['powder_spill', { level: 1.6, rate: 1.1, grows: 0.7, rise: 0.02 }], ['powder_burst', { level: 1.1, rate: 1.05, grows: 0.8, thin: 200 }]],
  bough: [['branch_brush', { level: 1.6, grows: 0.7 }]],
  down: [['flag_flap', { level: 1.3, rate: 0.8, long: 1.7, rise: 0.1, wait: 0.25, cut: 3000 }], ['jacket', { level: 1.6, rate: 0.7, wait: 1.5, cut: 3500 }], ['jacket', { level: 1.5, rate: 0.8, wait: 2.1, cut: 4000 }]], // the canopy lies down behind him and he takes it in
  back: [],
};
/** Seconds until the same is heard again. */
export const REST = { graze: 0.16, bough: 0.22, pass: 0.12 };
