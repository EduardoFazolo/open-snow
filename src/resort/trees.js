// A wall-facing plane trims only branches on the occupied side. The closest
// point on the oriented box also handles diagonal approaches to a corner.
export function pruning(resort) {
  const b = resort.boxes,
    T = resort.trees,
    planes = new Float32Array((T.length / 4) * 3);
  for (let i = 0; i < T.length; i += 4) {
    const x = T[i],
      z = T[i + 2];
    const list = resort.bg.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40));
    if (!list) continue;
    let closest = T[i + 3] * 0.38 + 1.5;
    for (const j of list) {
      const c = Math.cos(b[j + 2]),
        s = Math.sin(b[j + 2]),
        dx = x - b[j],
        dz = z - b[j + 1];
      const excess = (v, w) => v - Math.min(w, Math.max(-w, v));
      const u = excess(dx * c + dz * s, b[j + 3]),
        v = excess(dz * c - dx * s, b[j + 4]),
        d = Math.hypot(u, v);
      if (d >= closest || d < 0.001) continue;
      closest = d;
      planes.set([(s * v - c * u) / d, (-s * u - c * v) / d, Math.max(0.11, d - 1.46)], (i / 4) * 3);
    }
  }
  return planes;
}
