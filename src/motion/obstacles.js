// What a limb can hit besides snow: trunks and walls, from the same lists the rider collides with. Only the few near the body are kept.
export function obstacles(resort) {
  const trees = [], walls = [], c = { x: 1e9, z: 1e9 };
  function gather(x, z) {
    c.x = x;
    c.z = z;
    trees.length = walls.length = 0;
    const T = resort.trees, b = resort.boxes, seen = new Set();
    for (const [i, j] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      const cell = resort.cellAt(x + i, z + j);
      if (!cell || seen.has(cell[0])) continue;
      seen.add(cell[0]);
      for (let k = cell[0]; k < cell[1]; k++) {
        const o = k * 4, dx = T[o] - x, dz = T[o + 2] - z;
        if (dx * dx + dz * dz < 196) trees.push(T[o], T[o + 1], T[o + 2], T[o + 3]);
      }
    }
    for (const i of resort.bg.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)) ?? []) walls.push(b[i], b[i + 1], Math.cos(b[i + 2]), Math.sin(b[i + 2]), b[i + 3], b[i + 4], b[i + 5]);
    for (const q of resort.solids?.near(x, z) ?? []) walls.push(q.x, q.z, q.c, q.s, q.half, q.deep, q.y + q.high);
    for (const q of resort.props?.fences.near(x, z) ?? []) {
      const L = Math.hypot(q.bx - q.ax, q.bz - q.az) || 1;
      walls.push((q.ax + q.bx) / 2, (q.az + q.bz) / 2, (q.bx - q.ax) / L, (q.bz - q.az) / L, L / 2, 0.06, q.top);
    }
  }
  return (x, y, z, radius, out) => {
    if (Math.hypot(x - c.x, z - c.z) > 5) gather(x, z);
    let deep = 0;
    for (let k = 0; k < trees.length; k += 4) {
      const h = trees[k + 3], up = y - trees[k + 1];
      if (up > h * 0.85) continue;
      const R = (0.1 + h * 0.012) * (1 - 0.8 * Math.max(up / h, 0)) + radius, dx = x - trees[k], dz = z - trees[k + 2], d = Math.hypot(dx, dz) || 1e-3;
      if (R - d > deep) (deep = R - d, (out.nx = dx / d), (out.ny = 0), (out.nz = dz / d), (out.material = 'wood'));
    }
    for (let k = 0; k < walls.length; k += 7) {
      const top = walls[k + 6] - y + radius;
      if (top < 0) continue;
      const cs = walls[k + 2], sn = walls[k + 3], dx = x - walls[k], dz = z - walls[k + 1], u = dx * cs + dz * sn, w = dz * cs - dx * sn, eu = walls[k + 4] + radius - Math.abs(u), ew = walls[k + 5] + radius - Math.abs(w), e = Math.min(eu, ew, top);
      if (e <= deep) continue;
      deep = e;
      out.material = 'wall';
      if (e === top) ((out.nx = 0), (out.ny = 1), (out.nz = 0));
      else if (eu < ew) ((out.nx = cs * Math.sign(u)), (out.ny = 0), (out.nz = sn * Math.sign(u)));
      else ((out.nx = -sn * Math.sign(w)), (out.ny = 0), (out.nz = cs * Math.sign(w)));
    }
    out.depth = deep;
    return deep > 0;
  };
}
