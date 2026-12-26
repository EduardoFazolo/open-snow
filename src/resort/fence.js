// Nets and fences that stand in the way: thin, so what counts is on which side somebody was a moment ago, not how deep he is in. Plain numbers only.
const CELL = 8,
  ROOM = 0.3; // half as wide as he is
const key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
export class Fences {
  pieces = []; // { ax, az, bx, bz, y, top, soft }
  #cells = new Map();
  /** list: { pts, high, soft } each; height(x, z): the snow. A soft one (a net) gives, boards do not. */
  plant(list, height) {
    this.pieces = [];
    this.#cells.clear();
    for (const { pts, high, soft } of list)
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]],
          n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
        for (let k = 0; k < n; k++) {
          const at = f => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
            [ax, az] = at(k / n),
            [bx, bz] = at((k + 1) / n),
            y = height((ax + bx) / 2, (az + bz) / 2),
            q = { ax, az, bx, bz, y, top: y + high, soft: !!soft };
          this.pieces.push(q);
          for (const c of new Set([key(ax, az), key(bx, bz)])) (this.#cells.get(c) ?? this.#cells.set(c, []).get(c)).push(q);
        }
      }
  }
  /** Pieces near a place, each once. */
  near(x, z, far = CELL) {
    const out = new Set();
    if (this.pieces.length)
      for (let i = -far; i <= far; i += CELL) for (let j = -far; j <= far; j += CELL) for (const q of this.#cells.get(key(x + i, z + j)) ?? []) out.add(q);
    return out;
  }
  /** Somebody at p moving with v for dt: keeps him on the side he came from. back(nx, nz, depth, soft) for each piece he touches. */
  hold(p, v, dt, back) {
    for (const q of this.near(p.x, p.z)) {
      if (p.y > q.top - 0.3 || p.y < q.y - 2) continue; // over it, or far below on another slope
      const ex = q.bx - q.ax,
        ez = q.bz - q.az,
        L = Math.hypot(ex, ez) || 1,
        nx = -ez / L,
        nz = ex / L,
        now = (p.x - q.ax) * nx + (p.z - q.az) * nz,
        was = now - (v.x * nx + v.z * nz) * dt,
        side = was < 0 ? -1 : 1,
        depth = ROOM - now * side;
      if (depth <= 0 || depth > ROOM + 1.2) continue;
      const along = ((p.x - q.ax) * ex + (p.z - q.az) * ez) / L;
      if (along < -0.1 || along > L + 0.1) continue; // round the end of it
      back(nx * side, nz * side, depth, q.soft);
    }
  }
}
