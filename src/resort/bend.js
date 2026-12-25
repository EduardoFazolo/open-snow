// Thin flexible poles: whoever rides into one pushes it over, it slips out under him and swings back up. Nobody falls over them.
// Plain numbers only: a lean is an angle at the tip, split in x and z.
export const TALL = 1.9; // of a pole above the snow
const CELL = 8,
  HIGH = 0.9, // where a body meets it
  ROOM = 0.38, // half as wide as he is
  FAR = 1.55, // pushed over so far it slips out under him
  SWING = 2 * Math.PI * 1.7, // turns a second, and how soon it is calm again
  CALM = 0.27;
const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
export class Bending {
  live = new Map(); // number of the pole -> how it leans
  #cells = new Map();
  #was = null;
  /** at: x y z and one spare number for every pole. */
  plant(at, count) {
    this.at = at;
    this.live.clear();
    this.#cells.clear();
    for (let i = 0; i < count; i++) {
      const k = key(at[i * 4], at[i * 4 + 2]);
      (this.#cells.get(k) ?? this.#cells.set(k, []).get(k)).push(i);
    }
  }
  /** He is at p now. Returns the pole he has just run into, { x, y, z, nx, nz, speed }, or null. */
  push(p, dt) {
    const w = (this.#was ??= { x: p.x, y: p.y, z: p.z }),
      far = Math.hypot(p.x - w.x, p.z - w.z);
    let hit = null;
    if (dt > 0) {
      const { at, live } = this,
        jumped = far > 3 + 60 * dt; // set down somewhere else
      if (!jumped)
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const n of this.#cells.get(key(p.x + i * CELL, p.z + j * CELL)) ?? [])
              if (!live.has(n) && Math.hypot(at[n * 4] - p.x, at[n * 4 + 2] - p.z) < 1 + far)
                live.set(n, { x: 0, z: 0, vx: 0, vz: 0, met: false, free: false });
      const steps = Math.ceil(Math.max(dt * 240, far / 0.1)),
        h = dt / steps;
      for (const [n, b] of live) {
        const X = at[n * 4],
          Y = at[n * 4 + 1],
          Z = at[n * 4 + 2];
        for (let s = 1; s <= steps; s++) {
          b.vx -= (SWING * SWING * b.x + 2 * CALM * SWING * b.vx) * h;
          b.vz -= (SWING * SWING * b.z + 2 * CALM * SWING * b.vz) * h;
          b.x += b.vx * h;
          b.z += b.vz * h;
          if (jumped || b.free) continue;
          const f = s / steps,
            x = w.x + (p.x - w.x) * f,
            y = w.y + (p.y - w.y) * f - Y,
            z = w.z + (p.z - w.z) * f;
          if (y > TALL - 0.2 || y < -1.2) continue;
          const lean = Math.hypot(b.x, b.z),
            out = lean > 1e-6 ? (HIGH * Math.tan(Math.min(0.75 * lean, 1.2))) / lean : 0;
          let dx = X + b.x * out - x,
            dz = Z + b.z * out - z,
            d = Math.hypot(dx, dz);
          if (d >= ROOM) continue;
          if (d < 1e-4) [dx, dz, d] = [p.x - w.x || 1e-4, p.z - w.z, far || 1e-4];
          const nx = dx / d,
            nz = dz / d;
          if (!b.met) {
            b.met = true;
            const speed = ((p.x - w.x) * nx + (p.z - w.z) * nz) / dt;
            if (speed > (hit?.speed ?? 0)) hit = { x: X, y: Y + HIGH, z: Z, nx: -nx, nz: -nz, speed };
          }
          const ox = x + nx * ROOM - X,
            oz = z + nz * ROOM - Z,
            o = Math.hypot(ox, oz);
          if (o > FAR) {
            b.free = true;
            continue;
          }
          const k = Math.atan(o / HIGH) / 0.75 / (o || 1),
            fast = Math.hypot(ox * k - b.x, oz * k - b.z) / h,
            keep = Math.min(1, 9 / (fast || 1)) / h; // it is thrown, but not without end
          b.vx = (ox * k - b.x) * keep;
          b.vz = (oz * k - b.z) * keep;
          b.x = ox * k;
          b.z = oz * k;
        }
        if (Math.hypot(X - p.x, Z - p.z) > 1 + far && Math.hypot(b.x, b.z) < 0.004 && Math.hypot(b.vx, b.vz) < 0.05)
          live.delete(n);
      }
    }
    Object.assign(w, { x: p.x, y: p.y, z: p.z });
    return hit;
  }
}
