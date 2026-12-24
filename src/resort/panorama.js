import * as THREE from 'three/webgpu';

// Cylindrical terrain probe from the village. Store normal and snow cover
// instead of radiance so the slopes can be relit at the current sun angle.
export function panorama(g) {
  const W = 1536,
    H = 384,
    pixels = new Uint8Array(W * H * 4);
  for (let i = 0; i < W; i++) {
    const a = ((i + 0.5) / W - 0.5) * 2 * Math.PI,
      dx = Math.sin(a),
      dz = -Math.cos(a);
    let row = 0;
    for (let d = 42; d < 13600; d += 2 + d * 0.006) {
      const x = -5910 + d * dx,
        z = -462 + d * dz;
      const u = Math.floor((x - g.west) / g.step),
        v = Math.floor((z - g.north) / g.step);
      if (u < 1 || u >= g.w - 1 || v < 1 || v >= g.h - 1) break;
      const j = u + v * g.w,
        h = g.data[j],
        limit = Math.min(H, Math.round(H * (0.42 + (h - 1675) / d)));
      if (limit <= row) continue;
      const nx = g.data[j - 1] - g.data[j + 1],
        nz = g.data[j - g.w] - g.data[j + g.w],
        ny = g.step * 2;
      const s = 127 / Math.hypot(nx, ny, nz);
      const cover = 245 - 175 * g.surface(x, z, 1) - 119 * g.surface(x, z, 2);
      while (row < limit) {
        const k = (row++ * W + i) * 4;
        pixels[k] = 128 + nx * s;
        pixels[k + 1] = 128 + ny * s;
        pixels[k + 2] = 128 + nz * s;
        pixels[k + 3] = Math.max(35, cover);
      }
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
