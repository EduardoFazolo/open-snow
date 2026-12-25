// Everyday snow: how ridden the ground is when nobody plays a film. The groomers finish before the lifts open; from then on every hour leaves more
// tracks, most of them on the runs everybody takes and hardly any on the steep and far ones.
const CELL = 24;
const ease = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The four numbers of the ground (see SnowDay) at an hour of the day. */
export function everyday(hour) {
  const day = 0.1 + 0.3 * ease(hour, 8.6, 11.5) + 0.27 * ease(hour, 11, 15.8), // clear tracks with clean snow between, never a weave (blind round 94: a dense one looks scratched)
    night = ease(hour, 19.5, 20.5); // the groomers are out again
  const tracked = hour < 5 ? 0.1 : day + (0.1 - day) * night;
  return { tracked, lumps: 0.3 + 0.55 * tracked, scraped: 0.4 * tracked, fresh: 0 };
}
const LOVED = { novice: 0.85, easy: 0.92, intermediate: 0.8, advanced: 0.5, expert: 0.25, freeride: 0.2 };
/** How much of the day's traffic each 24 m square of the resort sees, 0..1. */
export class Traffic {
  cells = new Map();
  constructor({ pistes = [], lifts = [] }) {
    const near = (x, z, reach, put) => {
      const u = x / CELL - 0.5,
        v = z / CELL - 0.5;
      for (let j = Math.ceil(v - reach); j <= v + reach; j++)
        for (let i = Math.ceil(u - reach); i <= u + reach; i++) put(j * 65536 + i, Math.hypot(i - u, j - v));
    };
    for (const { pts, kind, level } of pistes) {
      if (kind !== 'downhill') continue;
      const much = LOVED[level] ?? 0.7,
        own = new Set();
      for (let k = 1; k < pts.length; k++) {
        const [x, z] = pts[k - 1],
          dx = pts[k][0] - x,
          dz = pts[k][1] - z,
          n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / CELL));
        for (let t = 0; t < n; t++) near(x + (dx * t) / n, z + (dz * t) / n, 2.2, key => own.add(key));
      }
      // Where two runs come together, both crowds do.
      for (const key of own) {
        const was = this.cells.get(key) ?? 0;
        this.cells.set(key, Math.max(was, much) + 0.2 * Math.min(was, much));
      }
    }
    // Everybody passes the stations.
    for (const { pts, kind } of lifts) {
      if (kind === 'funicular' || !pts?.length) continue;
      for (const [x, , z] of [pts[0], pts.at(-1)])
        near(x, z, 4, (key, d) => this.cells.set(key, Math.max(this.cells.get(key) ?? 0, 1.05 - 0.12 * d)));
    }
  }
  at(i, j) {
    return Math.min(1, this.cells.get(j * 65536 + i) ?? 0.4);
  }
}
