// Groomers cannot drive close to a pylon, and under the rope near a station the ground is fenced off. Such places stay islands of untouched snow with
// wind drifts in the middle of the runs. The ground map (tools/bake_terrain.py) knows only where runs are, so the islands are cut out of it at load.
const DRAG = /drag|t-bar|j-bar|platter|rope_tow|magic_carpet|funicular/; // riders are pulled along the ground there: it is groomed
const gap = (x, z, ax, az, bx, bz) => {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
/** Every island as a line with a width: [ax, az, bx, bz, reach]. */
export function islands(lifts = []) {
  const out = [];
  for (const { kind, pts } of lifts) {
    if (DRAG.test(kind) || !(pts?.length > 2)) continue;
    const wide = 9.5; // in the reference film the untouched strip is some 20 m wide
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, , z] = pts[i],
        [px, , pz] = pts[i - 1],
        [nx, , nz] = pts[i + 1],
        d = Math.hypot(nx - px, nz - pz) || 1,
        ux = (nx - px) / d,
        uz = (nz - pz) / d;
      out.push([x - ux * 7, z - uz * 7, x + ux * 7, z + uz * 7, wide]);
      // the last pylons before a station stand close together, with nothing but fenced snow between them
      if (i > 1 && Math.hypot(x - px, z - pz) < 46) out.push([px, pz, x, z, wide + 1]);
    }
  }
  return out;
}
/** Take the grooming (first byte of each cell) away on every island, except where the middle of a run leads through. */
export function leaveIslands({ control, cw, ch, west, north, step }, { lifts, pistes }) {
  const cell = step * 2,
    near = new Map(),
    key = (x, z) => Math.floor(x / 64) * 4096 + Math.floor(z / 64);
  for (const { pts } of pistes ?? [])
    for (let k = 1; k < pts.length; k++) {
      const [ax, az, bx, bz] = [pts[k - 1][0], pts[k - 1].at(-1), pts[k][0], pts[k].at(-1)],
        n = Math.ceil(Math.hypot(bx - ax, bz - az) / 32) || 1,
        seen = new Set();
      for (let t = 0; t <= n; t++)
        for (const [ox, oz] of [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]]) seen.add(key(ax + ((bx - ax) * t) / n + ox, az + ((bz - az) * t) / n + oz));
      for (const s of seen) near.has(s) ? near.get(s).push([ax, az, bx, bz]) : near.set(s, [[ax, az, bx, bz]]);
    }
  // The fourth byte held the glaciers, which nothing in the game reads. From here on it says how much of an island a place is.
  for (let o = 3; o < control.length; o += 4) control[o] = 0;
  let cut = 0;
  for (const [ax, az, bx, bz, r] of islands(lifts)) {
    const long = Math.hypot(bx - ax, bz - az) || 1,
      ux = (bx - ax) / long,
      uz = (bz - az) / long;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - 4 - west) / cell)),
      i1 = Math.min(cw - 1, Math.ceil((Math.max(ax, bx) + r + 4 - west) / cell)),
      j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - 4 - north) / cell)),
      j1 = Math.min(ch - 1, Math.ceil((Math.max(az, bz) + r + 4 - north) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = west + (i + 0.5) * cell,
          z = north + (j + 0.5) * cell,
          o = (j * cw + i) * 4,
          keep = Math.min(1, Math.max(0, (gap(x, z, ax, az, bx, bz) - r + 2) / 4));
        if (!control[o] || keep >= 1) continue;
        let run = 1e9;
        for (const s of near.get(key(x, z)) ?? []) {
          // A run beside the lift goes round its pylons; only one that crosses under the rope, or lies right on its line, leads through.
          const a = (s[0] - ax) * uz - (s[1] - az) * ux,
            b = (s[2] - ax) * uz - (s[3] - az) * ux;
          if (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > 5) continue;
          run = Math.min(run, gap(x, z, ...s));
        }
        const through = Math.min(1, Math.max(0, (9 - run) / 4)); // skiers pass here
        control[o] *= Math.max(keep, through);
        control[o + 3] = Math.max(control[o + 3], 255 * (1 - Math.max(keep, through)));
        cut++;
      }
  }
  return cut;
}
