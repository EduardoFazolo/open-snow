// The rider without a browser or pictures: only the bones. For tests and numbers.
globalThis.self ??= globalThis;
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const real = globalThis.fetch;
globalThis.fetch = (u, ...a) => (String(u).startsWith('/rider/') ? new Promise(() => {}) : real(u, ...a));
export const THREE = await import('three/webgpu');
export const { Figure } = await import('../../src/figure.js');
export const { Rider } = await import('../../src/rider.js');
export const { Walker } = await import('../../src/walker.js');
/** Rolling snow with a mean slope: enough bumps to jump from, all derivatives exact. */
export function hills(slope = 0.25, size = 1, groomed = 1) {
  const s = { y: 0, gx: 0, gz: 0 };
  const g = {
    sample(x, z) {
      s.y = slope * z + size * (1.1 * Math.sin(x * 0.09) + 0.9 * Math.sin(z * 0.13 + x * 0.05) + 0.12 * Math.sin(z * 0.9) * Math.sin(x * 0.7));
      s.gx = size * (0.099 * Math.cos(x * 0.09) + 0.045 * Math.cos(z * 0.13 + x * 0.05) + 0.084 * Math.sin(z * 0.9) * Math.cos(x * 0.7));
      s.gz = slope + size * (0.117 * Math.cos(z * 0.13 + x * 0.05) + 0.108 * Math.cos(z * 0.9) * Math.sin(x * 0.7));
      return s;
    },
    height: (x, z) => g.sample(x, z).y,
    normal: (x, z, out) => (g.sample(x, z), out.set(-s.gx, 1, -s.gz).normalize()),
    surface: (x, z, k) => (k ? 0 : groomed),
  };
  return g;
}
const X = new THREE.Vector3(1, 0, 0), f = new THREE.Vector3(), side = new THREE.Vector3(), m = new THREE.Matrix4();
/** The same orientation Play gives the figure. */
export function orient(r, out) {
  r.nose(f);
  side.crossVectors(f, r.normal);
  out.setFromRotationMatrix(m.makeBasis(side, r.normal, f.negate()));
  if (r.flip) out.multiply(new THREE.Quaternion().setFromAxisAngle(X, -r.flip));
  if (r.tilt) out.premultiply(r.tilt);
  return out;
}
