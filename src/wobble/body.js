import { Vector3 } from 'three';
import { BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY } from '../motion/skeleton.js';
// A body that falls or lies presses into the snow as any other thing does: every part of him is a bar with round ends, as thick as it is with its clothes on.
const PARTS = [[PELVIS, [-0.02, 0.01, -0.09], [-0.02, 0.01, 0.09], 0.135], [BELLY, [-0.01, 0.17, -0.07], [-0.01, 0.17, 0.07], 0.13], [CHEST, [0, 0.33, -0.09], [0, 0.33, 0.09], 0.14], [CHEST, [0, 0.44, -0.16], [0, 0.44, 0.16], 0.1], [HEAD, [0, 0, 0], [0.01, 0.01, 0], 0.14]];
for (const i of [0, 1]) PARTS.push([THIGH + 2 * i, [0, 0.46, 0], [0, 0.8, 0], 0.105], [SHIN + 2 * i, [0, 0.12, 0], [0, 0.42, 0], 0.085], [FOOT + i, [-0.08, 0.065, 0], [0.14, 0.055, 0], 0.07], [ARM + 2 * i, [0, 0.28, 0], [0, 0.52, 0], 0.07], [FORE + 2 * i, [0, 0.02, 0], [0, 0.26, 0], 0.062], [HAND + i, [0, -0.04, 0], [0, -0.13, 0], 0.05]);
const RIM = [[-0.12, 0, -0.62], [-0.12, 0, 0.62], [0.12, 0, -0.62], [0.12, 0, 0.62], [0, 0.03, -0.76], [0, 0.03, 0.76]], LEAST = 0.004, HARD = 0.55, v = new Vector3();
export class Body {
  was = null; rim = null; // both ends of every part, and the board's rim, a picture ago
  rest() { this.was = this.rim = null; }
  /** What presses now: a list for Field.step. world: his segments (makeBody), high(x, z): the snow, most: no more than this. Each goes from where it was a picture ago to where it is. The heaviest come first, so that nothing large is lost when there are too many.
   *  rides(x, z): he stands on his board, and so hard is the snow (0..1). The board and the boots on it press by its own shape (game.js); here only what leans out over its edge is asked: a knee, a hip, a hand. On a groomed run they go half as deep. board: has he one on his feet. */
  presses(world, high, most, rides = null, board = true) {
    const now = [], out = [], was = this.was;
    const end = (seg, at) => { const { p, q } = world[seg]; v.set(...at).applyQuaternion(q).add(p); return [v.x, v.y, v.z]; };
    const held = (p, r) => { if (rides) p[1] += Math.max(0, high(p[0], p[2]) - p[1] + r) * HARD * rides(p[0], p[2]); return p; };
    PARTS.forEach(([seg, a, b, r], i) => { now.push(rides && (seg === FOOT || seg === FOOT + 1) ? null : [held(end(seg, a), r), held(end(seg, b), r), r, was?.[i]]); });
    let rim = null;
    if (!rides && board) { // The board: standing on its edge it cuts like a blade, lying it is pressed in by its own shape (game.js).
      rim = RIM.map(p => end(BOARD, p)); const up = rim.map(p => p[1] - high(p[0], p[2])), [i, j] = [0, 1, 2, 3, 4, 5].sort((a, b) => up[a] - up[b]);
      now.push([rim[i], rim[j], 0.035, this.rim && [this.rim[i], this.rim[j]]]);
    }
    this.was = now.map(n => n && [n[0], n[1]]); this.rim = rim;
    for (let part = 0; part < now.length; part++) {
      if (!now[part]) continue; const [a, b, r, before] = now[part];
      if (![...a, ...b].every(Number.isFinite)) { this.rest(); return []; }
      const deep = p => high(p[0], p[2]) - p[1] + r, far = before ? Math.max(...before.map((p, i) => Math.hypot(...p.map((c, k) => c - [a, b][i][k])))) : 9, from = far < 2.5 ? before : [a, b], most1 = Math.max(deep(a), deep(b), deep(from[0]), deep(from[1]));
      if (most1 > LEAST) out.push({ kind: 5, a: from[0], aT: from[1], b: a, bT: b, radius: r, much: r < 0.05 ? 0.5 : 1, small: r < 0.1, part, deep: most1 });
    }
    return out.sort((a, b) => b.radius - a.radius).slice(0, most);
  }
}
