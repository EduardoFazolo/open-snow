// Every kind of ground, one row each. Whatever goes over the mountain (board, skis, boots, a falling body, thrown snow, the ears) knows the ground only by these numbers,
// so a new kind is a new row here and a rule for where it lies (`shares` in surface.js), and a new sport needs neither. docs/SURFACES.md
//   glide   friction under a waxed base
//   hold    how much of his weight an edge can push sideways before it lets go (the part of the ground; how far he edges comes on top)
//   firm    0 loose, he goes through it .. 1 packed, he goes over it
//   hard    0..1 how it answers a blow, and how loud
//   rough, grain   metres high and metres long: what shakes him
//   flies   what an edge throws up: dust (cold loose snow), clods (pieces that hold together), shavings (scraped ice), water, grit (sand and splinters), earth, sparks. 0..1 each
//   mark    what stays: cut (a groove as deep as he goes), scratch (a line), none
//   sound   by what name the ears know it (src/sound/)
const row = (glide, hold, firm, hard, rough, grain, mark, sound, flies = {}) => ({ glide, hold, firm, hard, rough, grain, mark, sound, flies });
export const KINDS = {
  powder: row(0.05, 1.1, 0, 0.12, 0, 1, 'cut', 'powder', { dust: 1, clods: 0.3 }),
  settled: row(0.046, 1.12, 0.2, 0.25, 0, 1, 'cut', 'powder', { dust: 0.6, clods: 0.6 }),
  windpack: row(0.037, 1.14, 0.75, 0.7, 0.025, 0.9, 'cut', 'wind', { dust: 0.25, clods: 0.8, shavings: 0.15 }),
  crust: row(0.044, 0.9, 0.5, 0.6, 0.012, 0.35, 'cut', 'crust', { clods: 1, dust: 0.1 }),
  groomed: row(0.032, 1.32, 1, 0.6, 0, 1, 'cut', 'groomed', { dust: 0.5, clods: 0.4, shavings: 0.15 }),
  ridden: row(0.034, 1.22, 0.85, 0.5, 0.03, 1.7, 'cut', 'groomed', { dust: 0.4, clods: 0.9 }),
  ice: row(0.021, 0.62, 1, 1, 0.004, 0.16, 'scratch', 'ice', { shavings: 1, dust: 0.1 }),
  slush: row(0.044, 1.16, 0.75, 0.25, 0.015, 1.5, 'cut', 'slush', { water: 0.6, clods: 0.8 }),
  packed: row(0.032, 1.32, 1, 0.8, 0, 1, 'cut', 'groomed', { dust: 0.2, clods: 0.4, shavings: 0.3 }), // streets and paths under trodden snow
  blackice: row(0.016, 0.42, 1, 1, 0, 0.1, 'scratch', 'ice', { shavings: 0.4 }),
  tar: row(0.27, 0.9, 1, 1, 0.003, 0.03, 'none', 'tar', { grit: 0.4, sparks: 0.3 }),
  stone: row(0.36, 0.6, 1, 1, 0.05, 1, 'scratch', 'stone', { sparks: 1, grit: 0.4 }),
  scree: row(0.48, 0.62, 0.8, 0.95, 0.045, 0.5, 'none', 'scree', { grit: 1, sparks: 0.3 }),
  turf: row(0.26, 0.85, 0.85, 0.6, 0.02, 0.6, 'scratch', 'turf', { earth: 1 }),
  floor: row(0.3, 0.6, 1, 1, 0, 1, 'none', 'floor'),
};
export const NAMES = Object.keys(KINDS), FLIES = ['dust', 'clods', 'shavings', 'water', 'grit', 'earth', 'sparks'], NUMBERS = ['glide', 'hold', 'firm', 'hard', 'rough', 'grain'];
/** The number of a kind in every list of shares. */
export const K = Object.fromEntries(NAMES.map((n, i) => [n, i]));
/** The same table as one row of plain numbers after the other: it is asked a hundred times a picture. */
export const WIDE = NUMBERS.length + FLIES.length, TABLE = new Float64Array(NAMES.length * WIDE);
NAMES.forEach((n, i) => { NUMBERS.forEach((k, j) => (TABLE[i * WIDE + j] = KINDS[n][k])); FLIES.forEach((k, j) => (TABLE[i * WIDE + NUMBERS.length + j] = KINDS[n].flies[k] ?? 0)); });
