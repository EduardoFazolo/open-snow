// The snowpark of the winter. Its mounds are real and stand in the survey of the ground (ramps of 10 to 16 m,
// landings of 25 to 32 degrees, some 75 m apart); a survey from the air only rounds off what a park is ridden for: the lips.
// So nothing is invented here but the last metres: each line is walked down, every mound that has a landing behind it is found from the
// ground itself, and its ramp gets the even curve and the clean edge that the machines give it every evening. (The park on the glacier is
// ridden in summer: its tables lie under the snow of the winter as the survey has them.)
// Numbers only: tests/park.test.js, tools/check/park.mjs.
import { mountain } from '../mountain.js';

/** Lines of the park as they are ridden, down the hill: { name, wide, pts: [[x, z], ...] }. */
export const LINES = mountain.park ?? [];
const DEG = Math.PI / 180,
  LEAST = 16 * DEG, // a lip flatter than this only makes him light
  MOST = 27 * DEG,
  EDGE = 1.1; // the lip stands this high over the table behind it

/** Every jump of a line: { x, z (middle of the lip), dx, dz (the way he rides), run (length of the ramp), base, fall (height and slope where it begins), angle, lift (lip over its foot), wide, table, name }. */
export function kickers(ground, line) {
  const out = [];
  for (let k = 0; k + 1 < line.pts.length; k++) {
    const [ax, az] = line.pts[k],
      [bx, bz] = line.pts[k + 1],
      n = Math.floor(Math.hypot(bx - ax, bz - az)),
      dx = (bx - ax) / Math.hypot(bx - ax, bz - az),
      dz = (bz - az) / Math.hypot(bx - ax, bz - az),
      y = Array.from({ length: n + 1 }, (_, i) => ground.height(ax + dx * i, az + dz * i));
    for (let i = 4; i < n - 40; i++) {
      if (!(y[i] <= y[i - 1] && y[i] < y[i + 1])) continue; // the hollow before a mound
      let top = i + 1;
      while (top < n - 1 && top - i < 24 && y[top + 1] - y[top] > -0.02) top++;
      let steep = 0;
      for (let q = i; q < top; q++) steep = Math.max(steep, y[q + 1] - y[q]);
      while (y[top] - y[top - 1] < steep / 2) top--; // where the ramp ends and the table begins
      if (y[top] - y[i] < 0.6 || top - i < 5) continue;
      let land = top;
      while (land < Math.min(n - 1, top + 45) && y[land + 1] - y[land] > -0.3) land++;
      if (land >= Math.min(n - 1, top + 45)) continue; // no landing: a wave, not a jump
      const lip = top;
      // The ramp begins as far before the hollow as it takes for its curve to lie on the ground, not in it.
      let foot = i - 2,
        angle = 0,
        fall = 0;
      for (; foot > Math.max(i - 9, 1); foot--) {
        fall = (y[foot + 1] - y[foot - 1]) / 2;
        const L = lip - foot;
        angle = Math.min(Math.max(Math.atan((2 * (y[top] + EDGE - y[foot])) / L - fall), LEAST), MOST);
        const bend = (Math.tan(angle) - fall) / L;
        let deep = 0;
        for (let q = foot; q <= lip; q++) deep = Math.max(deep, y[q] - (y[foot] + fall * (q - foot) + (bend * (q - foot) ** 2) / 2));
        if (deep < 0.35) break;
      }
      const run = lip - foot;
      out.push({ name: line.name, x: ax + dx * lip, z: az + dz * lip, dx, dz, run, base: y[foot], fall, angle, lift: fall * run + ((Math.tan(angle) - fall) * run) / 2, wide: line.wide, table: land - lip });
      i = land;
    }
  }
  return out;
}
/** Height of the ramp's middle, `u` metres before (below 0) the lip. */
export const rampAt = (k, u) => {
  const t = u + k.run;
  return k.base + k.fall * t + (((Math.tan(k.angle) - k.fall) / k.run) * t * t) / 2;
};
const smooth = (a, b, v) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** Lays the ramps into the ground, before the chip has its copy. */
export function build(ground, list) {
  const { step, west, north } = ground;
  for (const k of list) {
    const R = k.run + k.wide,
      [cx, cz] = [k.x, k.z],
      set = [];
    for (let j = Math.floor((cz - R - north) / step); j <= (cz + R - north) / step; j++)
      for (let i = Math.floor((cx - R - west) / step); i <= (cx + R - west) / step; i++) {
        const x = west + (i + 0.5) * step - cx,
          z = north + (j + 0.5) * step - cz,
          u = x * k.dx + z * k.dz,
          v = Math.abs(-x * k.dz + z * k.dx);
        if (u < -k.run || u > 0.6 || v > k.wide / 2 + 2.4) continue;
        const mid = ground.height(cx + k.dx * u, cz + k.dz * u),
          was = ground.at(i, j),
          own = was - mid, // how the mound leans across: the machines take most of that out
          much = 1 - smooth(k.wide / 2 - 0.4, k.wide / 2 + 2.4, v);
        set.push([i, j, was + (rampAt(k, Math.min(u, 0)) + own * 0.35 - was) * much]);
      }
    for (const cell of set) ground.lay(...cell); // only now: the middle is read from the untouched ground
    ground.settle(); // the next one may stand beside it
  }
  return list;
}
/** All of it, once at load: the ground knows its jumps from then on. */
export function park(ground) {
  const list = (ground.jumps = build(ground, LINES.flatMap(l => kickers(ground, l))));
  ground.jump = (x, z) => {
    for (const k of list) {
      const dx = x - k.x,
        dz = z - k.z,
        u = dx * k.dx + dz * k.dz,
        v = Math.abs(dz * k.dx - dx * k.dz);
      if (u > -2 && u < 3 && v < k.wide / 2 + 0.5) return 1;
      if (u > k.table && u < k.table + 32 && v < k.wide / 2 + 4) return 2;
    }
    return 0;
  };
  return list;
}
