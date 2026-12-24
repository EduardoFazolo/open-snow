import * as THREE from 'three/webgpu';
// Tiling 3D noise baked once: value plus its gradient. One texture fetch replaces eight hashes, and 3D
// lookups never stretch on cliffs the way a top-down projection does.
const S = 96,
  CELLS = 24;
export const NOISE_PERIOD = CELLS;
export function noiseTexture() {
  const lat = new Float32Array(CELLS ** 3);
  let s = 1234567;
  for (let i = 0; i < lat.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    lat[i] = (s >>> 8) / 16777216;
  }
  const at = (x, y, z) => lat[((z % CELLS) * CELLS + (y % CELLS)) * CELLS + (x % CELLS)],
    out = new Uint8Array(S ** 3 * 4),
    k = CELLS / S;
  for (let z = 0, o = 0; z < S; z++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++, o += 4) {
        const p = [x, y, z].map(v => (v + 0.5) * k),
          i = p.map(Math.floor),
          f = p.map((v, q) => v - i[q]),
          u = f.map(t => t * t * t * (t * (t * 6 - 15) + 10)),
          d = f.map(t => 30 * t * t * (t * (t - 2) + 1));
        const c = [];
        for (let n = 0; n < 8; n++) c.push(at(i[0] + (n & 1), i[1] + ((n >> 1) & 1), i[2] + (n >> 2)));
        const mx = (a, b, t) => a + (b - a) * t,
          y0 = mx(mx(c[0], c[1], u[0]), mx(c[2], c[3], u[0]), u[1]),
          y1 = mx(mx(c[4], c[5], u[0]), mx(c[6], c[7], u[0]), u[1]);
        const gx = d[0] * mx(mx(c[1] - c[0], c[3] - c[2], u[1]), mx(c[5] - c[4], c[7] - c[6], u[1]), u[2]),
          gy = d[1] * mx(mx(c[2] - c[0], c[3] - c[1], u[0]), mx(c[6] - c[4], c[7] - c[5], u[0]), u[2]),
          gz = d[2] * (y1 - y0);
        out[o] = mx(y0, y1, u[2]) * 255;
        out[o + 1] = 127.5 + gx * 63;
        out[o + 2] = 127.5 + gy * 63;
        out[o + 3] = 127.5 + gz * 63;
      }
  const t = new THREE.Data3DTexture(out, S, S, S);
  Object.assign(t, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    wrapR: THREE.RepeatWrapping,
    unpackAlignment: 1,
  });
  t.needsUpdate = true;
  return t;
}
