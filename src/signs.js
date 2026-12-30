// The colour on the sign of a run. It goes by the land: a blue run in America is a red one in Europe, and Japan has no blue. One table for the game, for the maps
// (tools/map/about.py asks it through node) and for the list of all resorts (tools/world/index.mjs).
export const COLOURS = ['green', 'blue', 'red', 'black'];
export const SIGNS = {
  europe: { novice: 'green', easy: 'blue', intermediate: 'red', advanced: 'black', expert: 'black' },
  north_america: { novice: 'green', easy: 'green', intermediate: 'blue', advanced: 'black', expert: 'black' },
  japan: { novice: 'green', easy: 'green', intermediate: 'red', advanced: 'black', expert: 'black' },
};
const LANDS = { US: 'north_america', CA: 'north_america', AU: 'north_america', NZ: 'north_america', JP: 'japan' };
/** For a land ("US") or a way of colouring ("japan"): { novice: 'green', ... }. Runs nobody marks (freeride) have no colour here. */
export const signs = land => SIGNS[land] ?? SIGNS[LANDS[land] ?? 'europe'];
