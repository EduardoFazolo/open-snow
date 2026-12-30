// How the land lies: what follows from the runs, the lifts and the ground of any mountain, where its mountain.json says nothing of its own. Plain numbers, no drawing.
const downhill = p => !p.kind || p.kind === 'downhill',
  points = ({ pistes = [], lifts = [] }) => [...(pistes.some(downhill) ? pistes.filter(downhill) : pistes).flatMap(p => p.pts), ...lifts.flatMap(l => l.pts.map(p => [p[0], p.at(-1)]))];
/** The square all runs and lifts lie in: its middle and half its longer side. Tracks for walking and for cross-country skis do not count: at one mountain one lies 18 km away. Without any, the near map itself. */
export function middle(ground, data) {
  let P = points(data);
  if (!P.length) P = [[ground.west, ground.north], [ground.west + ground.w * ground.step, ground.north + ground.h * ground.step]]; // prettier-ignore
  // One after another: a large resort has 170 000 points, too many to hand to Math.min at once.
  const [a, b] = [0, 1].map(k => P.reduce((m, p) => [Math.min(m[0], p[k]), Math.max(m[1], p[k])], [Infinity, -Infinity]));
  return { x: (a[0] + a[1]) / 2, z: (b[0] + b[1]) / 2, half: Math.max(a[1] - a[0], b[1] - b[0], 400) / 2 };
}
/** Where he begins: the highest point of all runs, or of the lifts. */
export function summit(ground, data) {
  const P = points({ pistes: data.pistes }), all = P.length ? P : points(data);
  return all.reduce((a, p) => (ground.height(...p) > ground.height(...a) ? p : a), all[0] ?? [middle(ground, data).x, middle(ground, data).z]);
}
/** Where he begins: the highest place on a run from which it really goes down, 20 m in every 100 over the next 300 m and no flat piece in it; where no run does, its highest point. x, z and the way the run goes.
 *  A marked run comes first; lines through open country (freeride) only where no marked one goes down like that. */
export function start(ground, data) {
  const runs = (data.pistes ?? []).filter(p => !p.area && downhill(p)),
    best = steep(ground, runs.filter(p => p.level !== 'freeride')) ?? steep(ground, runs); // prettier-ignore
  if (best) return best;
  const [x, z] = summit(ground, data);
  return { x, z, yaw: null };
}
function steep(ground, runs) {
  let best = null;
  for (const p of runs) {
    // every 20 m along it, from top to bottom
    const Q = [];
    for (let i = 1, rest = 0; i < p.pts.length; i++) {
      const [a, b] = [p.pts[i - 1], p.pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); // prettier-ignore
      for (; rest < L; rest += 20) Q.push([a[0] + ((b[0] - a[0]) * rest) / L, a[1] + ((b[1] - a[1]) * rest) / L]);
      rest -= L;
    }
    const y = Q.map(q => ground.height(...q));
    for (let i = 0; i + 15 < Q.length; i++) {
      if (best && y[i] <= best.y) break;
      let goes = y[i] - y[i + 15] >= 60;
      for (let k = i; goes && k < i + 15; k += 3) goes = y[k] - y[k + 3] >= 8;
      if (goes) best = { x: Q[i][0], z: Q[i][1], y: y[i], yaw: Math.atan2(Q[i + 2][0] - Q[i][0], Q[i][1] - Q[i + 2][1]) };
    }
  }
  return best;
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
