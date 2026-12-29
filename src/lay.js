// How the land lies: what follows from the runs, the lifts and the ground of any mountain, where its mountain.json says nothing of its own. Plain numbers, no drawing.
const points = ({ pistes = [], lifts = [] }) => [...pistes.flatMap(p => p.pts), ...lifts.flatMap(l => l.pts.map(p => [p[0], p.at(-1)]))];
/** The square all runs and lifts lie in: its middle and half its longer side. Without any, the near map itself. */
export function middle(ground, data) {
  let P = points(data);
  if (!P.length) P = [[ground.west, ground.north], [ground.west + ground.w * ground.step, ground.north + ground.h * ground.step]]; // prettier-ignore
  const [a, b] = [0, 1].map(k => [Math.min(...P.map(p => p[k])), Math.max(...P.map(p => p[k]))]);
  return { x: (a[0] + a[1]) / 2, z: (b[0] + b[1]) / 2, half: Math.max(a[1] - a[0], b[1] - b[0], 400) / 2 };
}
/** Where he begins: the highest point of all runs, or of the lifts. */
export function summit(ground, data) {
  const P = points({ pistes: data.pistes }), all = P.length ? P : points(data);
  return all.reduce((a, p) => (ground.height(...p) > ground.height(...a) ? p : a), all[0] ?? [middle(ground, data).x, middle(ground, data).z]);
}
/** The whole of it from the south, for the map: a point looked at, how far away, which way. */
export const overview = (ground, data) => (({ x, z, half }) => ({ x, z, d: Math.max(half * 2.4, 600), a: 0 }))(middle(ground, data));
/** The picture behind the title: from beside the mountain and a little above its top down to its middle; the eye drifts to and fro by `sway`. */
export function title(ground, data) {
  const { x, z, half } = middle(ground, data), y = ground.height(...summit(ground, data));
  return { from: [x - 1.1 * half, y + 0.12 * half, z + 0.8 * half], to: [x, ground.height(x, z), z], sway: [0.08 * half, 0.02 * half, 0.1 * half], turn: 0.05 * half };
}
/** The middle of all houses (six numbers each: x, z, ...), on the ground: what one sees out of their windows is seen from there. */
export function houses(ground, boxes) {
  let x = 0, z = 0;
  const n = boxes.length / 6;
  for (let i = 0; i < boxes.length; i += 6) (x += boxes[i] / n), (z += boxes[i + 1] / n);
  return [x, ground.height(x, z) + 2, z];
}
