// A small slide: what he shoves together on a steep hill runs on ahead of him while he brakes, in tongues, and lies about when he does. A few numbers say all of it (where, which way, how far, how thick, a seed), and everybody works it out from them:
// the pieces that fly and roll (throw.js), the broken snow it leaves in the maps (`pressing` in field.wgsl.js, push kind 7), and his trail when it is laid again (trail.js).
const { cos, hypot, max, min, sin, sqrt } = Math;
/** How fast it sets off: it was shoved, so it has his speed at once and more, and is ahead of the board from its first moment. Begun from rest it came seconds after he stood still. */
export const leaves = (reach, his = 0) => max(1.5 * his, 3.4 * sqrt(reach));
/** How long it runs, and how far it has come after t seconds: rubbing on the snow slows it evenly until it lies. */
export const lasts = (reach, fast = leaves(reach)) => (2 * reach) / fast;
export const front = (reach, t, fast = leaves(reach)) => { const u = min(1, max(0, t / lasts(reach, fast))); return reach * u * (2 - u); };
/** How far its tongues reach, x metres to the side of its middle. The same sum stands in field.wgsl.js. */
export const tongueAt = (s, x) => s.reach * (0.35 + 0.65 * (0.5 + 0.5 * sin(x * 4.2 + s.seed) * cos(x * 1.7 + s.seed * 2.3))) * max(0, 1 - (x / s.half) ** 2);
/** How far it would come from here: it needs a hill to go on, and what it has gathered carries it a little over the flat. height(x, z) in metres, dx, dz: down the hill. */
export function carries(height, x, z, dx, dz, most) {
  let push = 1, last = height(x, z), d = 0; for (; d < most; d++) { const h = height(x + dx * (d + 1), z + dz * (d + 1)); push = min(2, push + (last - h) - 0.28); last = h; if (push < 0) break; } return min(most, d);
}
/** What it lays down on its way from `from` to `to` metres, as a push for the maps. left: what weather has left of it. */
export function lays(s, from, to, left = 1) {
  const xs = [], zs = []; for (const y of [from - 0.7, to + 0.3]) for (const x of [-1.25, 1.25]) { const w = x * s.half; xs.push(s.x + s.dx * y - s.dz * w); zs.push(s.z + s.dz * y + s.dx * w); }
  const a = [s.x, 0, s.z]; return { kind: 7, slide: s, a, b: a, aT: [s.seed, s.half, 0], aS: [s.dx, 0, s.dz], much: s.thick * left, radius: s.reach, was: from, old: to, box: [min(...xs), min(...zs), max(...xs), max(...zs)] };
}
/** Does it reach into this box of the world? */
export const inBox = (s, [x0, z0, x1, z1]) => { const r = s.half * 1.3 + 0.7, x = s.x + s.dx * s.reach, z = s.z + s.dz * s.reach; return max(s.x, x) + r > x0 && min(s.x, x) - r < x1 && max(s.z, z) + r > z0 && min(s.z, z) - r < z1; };
/** Are these numbers of a slide at all? */
export const whole = s => [s.x, s.z, s.dx, s.dz, s.half, s.reach, s.thick, s.seed].every(Number.isFinite) && hypot(s.dx, s.dz) > 0.5 && s.reach < 40;
