// Edges to leap from, by rule: flat enough to stand on, then the ground falls away, and a flight begun there with free hands stays in the air.
// Numbers only. tools/feel/edges.mjs looks for the best of a mountain with it, the headset (src/vr/board.js) for the nearest one.
import { Vector3 } from 'three';
import { Flight } from './flight.js';
import { HIPS } from './wing.js';
const { sin, cos, hypot, abs, max, min, PI } = Math,
  pos = new Vector3(), vel = new Vector3(), low = new Vector3(), HIT = {}, ROPE = {};

/** Does the ground fall away from here in this direction, with a few level steps behind him? */
export function falls(ground, x, z, a, y = ground.height(x, z)) {
  const sx = sin(a), sz = -cos(a), down = r => y - ground.height(x + sx * r, z + sz * r);
  return down(28) >= 17 && down(3) >= 1.4 && abs(down(-6)) <= 2.2 && abs(down(-3)) <= 1.2;
}
/** How far he comes with free hands before the hill is 2 m under him, and how deep that is. run: m/s he leaps with. clear(p): is nothing in the way there? */
export function glide(f, ground, x, z, a, { long = 90, run = 7, clear = null } = {}) {
  const sx = sin(a), sz = -cos(a), y = ground.height(x, z);
  f.begin(pos.set(x, y + HIPS, z), vel.set(sx * run, 2.2, sz * run), a, 0);
  let t = 0;
  for (let i = 1; t < long; t += 1 / 30, i++) {
    f.step(1 / 30);
    if (f.air < (t < 1.2 ? HIPS : 1.6) || (clear && i % 4 === 0 && t < 14 && !clear(f.pos))) break;
  }
  return { t, far: hypot(f.pos.x - x, f.pos.z - z), deep: y - f.pos.y };
}
/** Nothing of the resort stands or hangs in that air. */
export const free = wing => p =>
  !(wing.solid?.(p.x, p.y, p.z, 1.2, HIT) || wing.forest()?.touch?.(low.set(p.x, p.y - 0.9, p.z), 1) || wing.ropes()?.near(p, 5, ROPE));

/** The nearest good edge, looked for in rings that grow. A little work at each `next()`, so that no picture waits for it; at the end { x, z, yaw } or null. */
export function* nearest(ground, from, { reach = 4000, step = 8, clear = null } = {}) {
  const f = new Flight(ground), tried = [];
  let best = null, stop = reach, n = 0;
  for (let ring = 0; ring * step <= stop; ring++)
    for (let i = -ring; i <= ring; i++)
      for (let j = -ring; j <= ring; j += abs(i) === ring ? 1 : 2 * ring || 1) {
        if (++n % 60 === 0) yield null;
        const x = from.x + i * step, z = from.z + j * step, y = ground.height(x, z), far = hypot(i, j) * step;
        if (far > stop) continue;
        for (let k = 0; k < 12; k++) {
          const yaw = (k / 12) * 2 * PI;
          if (!falls(ground, x, z, yaw, y) || tried.some(t => hypot(t.x - x, t.z - z) < 24 && abs(sin((t.yaw - yaw) / 2)) < 0.3)) continue;
          tried.push({ x, z, yaw });
          const { t } = glide(f, ground, x, z, yaw, { long: 40, run: 4, clear });
          yield null;
          // A long flight is worth a way; once there is one, only what lies little further off can still be better.
          const worth = min(t, 30) - far / 60;
          if (t > 12 && (!best || worth > best.worth)) (best = { x, z, yaw, worth }), (stop = min(stop, far + 300));
        }
      }
  return best && { x: best.x, z: best.z, yaw: best.yaw };
}
