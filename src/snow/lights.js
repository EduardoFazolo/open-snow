/** Which lights shine in the road before somebody at x, z who looks along dx, dz: the near ones, and those ahead before those behind. Each fades in and out, none jumps.
 *  lamps: [x, y, z, ...]. Gives [index, strength] of at most `most`. more(i, a, b): metres to add for one that lies at a, b from him. */
export function chosen(lamps, x, z, dx, dz, most, more) {
  const list = [];
  for (let i = 0; i < lamps.length; i += 3) {
    const a = lamps[i] - x, b = lamps[i + 2] - z, d = Math.hypot(a, b);
    if (d < 150) list.push([i / 3, d * (1.35 - 0.65 * ((a * dx + b * dz) / (d || 1))) + (more?.(i / 3, a, b) ?? 0)]);
  }
  list.sort((a, b) => a[1] - b[1]);
  const end = Math.min(list[most]?.[1] ?? 1e9, 105); // whoever comes next is dark, so the last one fades before it has to go
  return list.slice(0, most).map(([i, far]) => [i, Math.min(1, Math.max(0, (end - far) / 22))]).filter(l => l[1] > 0);
}
/** The same for lit shop windows, all: { at: [x, y, z, ...], out: the way each looks, an angle: sin, cos }. Whoever steps behind such a wall sees nothing of it any more: until then it has faded. */
export const chosenPanes = (all, x, z, dx, dz, most) =>
  chosen(all.at, x, z, dx, dz, most, (i, a, b) => { const before = -(a * Math.sin(all.out[i]) + b * Math.cos(all.out[i])); return 110 * Math.min(2, Math.max(0, 1 - before / 12)); });
