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
  // The three directions share one row of numbers: cell, next cell, the soft step between them and its slope.
  const out = new Uint8Array(S ** 3 * 4),
    I = new Int32Array(S),
    J = new Int32Array(S),
    U = new Float64Array(S),
    D = new Float64Array(S);
  for (let x = 0; x < S; x++) {
    const p = (x + 0.5) * (CELLS / S),
      i = Math.floor(p),
      t = p - i;
    I[x] = i % CELLS;
    J[x] = (i + 1) % CELLS;
    U[x] = t * t * t * (t * (t * 6 - 15) + 10);
    D[x] = 30 * t * t * (t * (t - 2) + 1);
  }
  const mx = (a, b, t) => a + (b - a) * t;
  for (let z = 0, o = 0; z < S; z++)
    for (let y = 0; y < S; y++) {
      const a = (I[z] * CELLS + I[y]) * CELLS,
        b = (I[z] * CELLS + J[y]) * CELLS,
        c = (J[z] * CELLS + I[y]) * CELLS,
        d = (J[z] * CELLS + J[y]) * CELLS,
        uy = U[y],
        uz = U[z];
      for (let x = 0; x < S; x++, o += 4) {
        const i = I[x],
          j = J[x],
          ux = U[x],
          c0 = lat[a + i],
          c1 = lat[a + j],
          c2 = lat[b + i],
          c3 = lat[b + j],
          c4 = lat[c + i],
          c5 = lat[c + j],
          c6 = lat[d + i],
          c7 = lat[d + j],
          y0 = mx(mx(c0, c1, ux), mx(c2, c3, ux), uy),
          y1 = mx(mx(c4, c5, ux), mx(c6, c7, ux), uy),
          gx = D[x] * mx(mx(c1 - c0, c3 - c2, uy), mx(c5 - c4, c7 - c6, uy), uz),
          gy = D[y] * mx(mx(c2 - c0, c3 - c1, ux), mx(c6 - c4, c7 - c5, ux), uz),
          gz = D[z] * (y1 - y0);
        out[o] = mx(y0, y1, uz) * 255;
        out[o + 1] = 127.5 + gx * 63;
        out[o + 2] = 127.5 + gy * 63;
        out[o + 3] = 127.5 + gz * 63;
      }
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
