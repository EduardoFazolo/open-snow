import { shop } from './shops.js';
// Which look a house has stands in resort.json (houses: seed, look), written by tools/resort/houses.py from what survey, laser and map know of it.
// 0: plaster below, wood above; 1: wood; 2, 3, 5: blocks in concrete with bands of wood, posts of wood, dark panels; 4: plaster with a wooden top storey;
// 8: block in white render; 9: old house in stone with small windows
// 6: timber hut or restaurant up on the mountain, 7: lift hall of glass and steel. The survey says which building is which.
export const TIMBER = 6,
  HALL = 7,
  WHITE = 8,
  STONE = 9;
export const spacing = [3.2, 4.1, 2.85, 3.55, 3.85, 4.55, 2.7, 1.9, 3.4, 3.1];
export const widths = [0.39, 0.61, 0.48, 0.72, 0.44, 0.77, 0.42, 0.72, 0.62, 0.31];
export const sills = [0.64, 0.15, 0.45, 0.18, 0.72, 0.12, 0.8, 1.0, 0.2, 0.85];
export const heads = [2.17, 2.31, 2.19, 2.24, 2.3, 2.39, 2.05, 2.1, 2.3, 2.12];
export function occupied(seed, bay, floor, trade, wing) {
  if (trade && !floor) return shop(seed, bay, trade, wing).lit;
  return (
    ((Math.round(seed * 65535) + bay * 193 + floor * 569 + bay * floor * 71) % 1009) ** 2 % 1009 <
    132 + (Math.round(seed * 65535) % 207)
  );
}

// Break up repeated rooms where a stepped footprint has many short walls.
export function wingOffset(x, z) {
  return (Math.round(x * 13 + z * 29) & 127) + 1;
}

// Surveyed avenue centreline, simplified in local terrain coordinates.
const avenue = [
  [-6088, -1652],
  [-5940, -1367],
  [-5901, -1236],
  [-5903, -1186],
  [-5950, -961],
  [-5934, -876],
  [-5897, -741],
  [-5907, -603],
  [-5916, -555],
  [-6061, -243],
  [-6120, -33],
  [-6102, 38],
  [-6060, 126],
  [-6063, 199],
];
/** What is sold behind the ground floor of a wall. 0: no shop. Else 1 + a digit to the base of 5 for each shop from the left (src/resort/shops.js): 0 nobody knows, 1 skis, 2 clothes, 3 food and presents, 4 restaurant.
 *  says: what tools/resort/houses.py wrote there. 1: the map knows a shop here (what it sells: from 64 on), 32: the survey calls the house commercial, then its side to the avenue is taken for shops. */
export function trade(says, L, H, x, z, nx) {
  if (says >= 8 && says & 1) return 1 + (says >> 6);
  return +((says < 8 || (says & 34) === 32) && L > 5 && H > 4 && street(x, z, nx));
}
/** Does a wall here look out on the avenue? There shops lie behind it. nx: which way it looks. */
export function street(x, z, nx) {
  for (let i = 1; i < avenue.length; i++) {
    const [a, b] = avenue[i - 1],
      [c, d] = avenue[i];
    if (z < b || z > d) continue;
    const dx = a + ((c - a) * (z - b)) / (d - b) - x;
    return Math.abs(dx) < 43 && nx * dx > 1;
  }
  return false;
}
