// What can press the snow while it glides: long narrow shapes, one row each, in metres. A craft (src/crafts/) says in `contacts` which of them he stands on, how many and how they lie; the stamp that cuts the snow
// (`pressing` in field.wgsl.js), his kept trail (trail.js) and what flies off an edge (throw.js) know them only by these numbers. A new sport is a new row at the END: the trail keeps the number of the row.
//   half    half its length
//   waist   half its width in the middle; flare: how much wider it is at its ends
//   round   how far from the end the rounding of its outline begins
//   rise    how high its tips stand; from: from which part of the half length on they rise
//   aside   so far beside it, at the most, it changes the snow: the wall, the lip and what flies farthest
//   lies    how much of its base is seen from straight above, at the least (1: it lies level, 0: it stands upright), see `laid`
const row = (half, waist, flare, round, rise, from, aside, lies) => ({ half, waist, flare, round, rise, from, aside, lies });
export const SHAPES = {
  board: row(0.78, 0.124, 0.024, 0.14, 0.075, 0.74, 0.5, 0.15),
  ski: row(0.88, 0.038, 0.02, 0.055, 0.09, 0.8, 0.5, 0.3),
};
export const ROWS = Object.values(SHAPES), ROW = Object.fromEntries(Object.keys(SHAPES).map((k, i) => [k, i]));
ROWS.forEach((s, i) => { s.row = i; s.wide = s.waist + s.flare + 0.002; });
/** The table as the chip reads it (`Shape` in field.wgsl.js). */
export const TABLE = new Float32Array(ROWS.flatMap(s => [s.half, s.waist, s.flare, s.round, s.rise, s.from, s.wide, 0]));
/** How far beside a ski the snow still answers: on a hard run a hand, in deep snow, where its wall runs out softly, as far as the board's. sunk: metres it lies in the snow. */
export const aside = (row, sunk) => (row ? Math.min(ROWS[row].aside, 0.16 + 1.7 * Math.max(sunk, 0)) : ROWS[0].aside);
/** Its right side S as the snow is cut by it. The snow is a map of heights and knows no overhang: on a steep face, laid over far into the hill, a base stands upright or past it. Seen from above it is a line then, along and across change places, and the stamp dug a pit as wide as it could reach. Such a one is laid back round its own length T, until so much of it is seen from above as its row says. */
export const laid = (row, T, S) => {
  const least = ROWS[row].lies, up = S[2] * T[0] - S[0] * T[2]; if (up >= least) return S; // up: how far what stands on its base points up
  const all = Math.hypot(up, S[1]); if (all <= least) return S; // it points straight up or down: no turning round its length helps
  const N = [S[1] * T[2] - S[2] * T[1], up, S[0] * T[1] - S[1] * T[0]], a = Math.atan2(S[1], up), by = a - Math.sign(a) * Math.acos(least / all), c = Math.cos(by), s = Math.sin(by);
  return S.map((v, k) => v * c - N[k] * s);
};
