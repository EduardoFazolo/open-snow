// The source has no reliable construction year. Use a stable inferred era
// and the surveyed envelope to choose a design for the entire footprint.
export function design(seed, area, height) {
  const era = Math.floor(seed * 3);
  if (area < 190 && height < 10) return era === 2 ? 1 : 0;
  if (height > 20 || area > 780) return [2, 3, 5][era];
  return [0, 4, 1, 3, 2, 5][Math.floor(seed * 6)];
}
export const spacing = [3.2, 4.1, 2.85, 3.55, 3.85, 4.55];
export const widths = [0.39, 0.61, 0.48, 0.72, 0.44, 0.77];
export const sills = [0.64, 0.15, 0.45, 0.18, 0.72, 0.12];
export const heads = [2.17, 2.31, 2.19, 2.24, 2.3, 2.39];
export function occupied(seed, bay, floor) {
  return (
    ((Math.round(seed * 65535) + bay * 193 + floor * 569 + bay * floor * 71) % 1009) ** 2 % 1009 <
    132 + (Math.round(seed * 65535) % 207)
  );
}

// Break up repeated rooms where a stepped footprint has many short walls.
export function wingOffset(x, z) {
  return (Math.round(x * 13 + z * 29) & 127) + 1;
}
