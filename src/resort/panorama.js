import * as THREE from 'three/webgpu';

// Cylindrical terrain probe from the middle of the village, x y z. Store normal and snow cover
// instead of radiance so the slopes can be relit at the current sun angle.
export function panorama(g, [X, Y, Z]) {
  const W = 1536,
    H = 384,
    pixels = new Uint8Array(W * H * 4),
    // between the points of the survey, or every one of them is a step on the skyline in a window
    at = (u, v) => {
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      return (g.at(i, j) * (1 - a) + g.at(i + 1, j) * a) * (1 - b) + (g.at(i, j + 1) * (1 - a) + g.at(i + 1, j + 1) * a) * b;
    };
  for (let i = 0; i < W; i++) {
    const a = ((i + 0.5) / W - 0.5) * 2 * Math.PI,
      dx = Math.sin(a),
      dz = -Math.cos(a);
    let top = 0, last = null;
    for (let d = 42; d < 13600; d += 2 + d * 0.006) {
      const x = X + d * dx,
        z = Z + d * dz,
        u = (x - g.west) / g.step,
        v = (z - g.north) / g.step;
      if (u < 2 || u >= g.w - 3 || v < 2 || v >= g.h - 3) break;
      const reach = Math.min(H, H * (0.42 + (at(u, v) - Y) / d));
      if (reach <= top) {
        last = null; // something stands in front: what comes up behind it is another slope
        continue;
      }
      const nx = at(u - 1, v) - at(u + 1, v),
        nz = at(u, v - 1) - at(u, v + 1),
        ny = g.step * 2;
      const s = 127 / Math.hypot(nx, ny, nz),
        now = [128 + nx * s, 128 + ny * s, 128 + nz * s, Math.max(35, 245 - 175 * g.surface(x, z, 1) - 119 * g.surface(x, z, 2))],
        from = last ?? now;
      for (let row = Math.floor(top); row < reach; row++) {
        const k = (row * W + i) * 4,
          t = Math.min(1, Math.max(0, (row + 0.5 - top) / (reach - top)));
        for (let c = 0; c < 4; c++) pixels[k + c] = from[c] + (now[c] - from[c]) * t;
        if (row + 1 > reach) pixels[k + 3] *= reach - row; // the skyline ends within a dot
      }
      top = reach;
      last = now;
    }
  }
  // Blur the nearest, most widely spaced samples as through double glazing.
  const filtered = pixels.slice();
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const k = (y * W + x) * 4;
      if (!pixels[k + 3]) continue;
      for (let j = k; j < k + 4; j++)
        filtered[j] = (4 * pixels[j] + pixels[j - 4] + pixels[j + 4] + pixels[j - W * 4] + pixels[j + W * 4]) / 8;
    }
  const map = new THREE.DataTexture(filtered, W, H);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
