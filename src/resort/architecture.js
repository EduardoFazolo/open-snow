import { shop } from './shops.js';
// The source has no reliable construction year. Use a stable inferred era
// and the surveyed envelope to choose a design for the entire footprint.
export function design(seed, area, height) {
  const era = Math.floor(seed * 3);
  if (area < 190 && height < 10) return era === 2 ? 1 : 0;
  if (height > 20 || area > 780) return [2, 3, 5][era];
  return [0, 4, 1, 3, 2, 5][Math.floor(seed * 6)];
}
// 6: timber hut or restaurant up on the mountain, 7: lift hall of glass and steel. The survey says which building is which.
export const TIMBER = 6,
  HALL = 7,
  HIGH = 1950; // metres above sea: from here on nobody lives in blocks of flats
export const spacing = [3.2, 4.1, 2.85, 3.55, 3.85, 4.55, 2.7, 1.9];
export const widths = [0.39, 0.61, 0.48, 0.72, 0.44, 0.77, 0.42, 0.72];
export const sills = [0.64, 0.15, 0.45, 0.18, 0.72, 0.12, 0.8, 1.0];
export const heads = [2.17, 2.31, 2.19, 2.24, 2.3, 2.39, 2.05, 2.1];
export function occupied(seed, bay, floor, trade) {
  if (trade && !floor) return shop(seed, bay).lit;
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
