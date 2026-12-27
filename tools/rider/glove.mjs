// One glove from close by, without a browser, in a second: how it is shaped and which bone holds what.
//   node tools/rider/glove.mjs <out.png> [curl 0,0.3,1] [side 0|1] [bones] [&from]      five views a line, one line for each curl; `bones` colours every corner by the bone that holds it
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { THREE } from './headless.mjs';
import { geometry } from '../../src/figure.js';
import { finger } from '../../src/motion/dress.js';
import { HAND, TIP } from '../../src/motion/skeleton.js';
const [, , out = 'shots/glove.png', curls = '0,0.3,1', s = '1', how = ''] = process.argv, side = +s, sign = 2 * side - 1, X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const file = readFileSync(new URL('../../public/rider/shell.bin', import.meta.url)), g = geometry(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 'own', null, true);
const P = g.attributes.position, L = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, F = g.index.array, mine = b => b === HAND + side || (b >= 18 + 4 * side && b < 22 + 4 * side) || b === 7 + 2 * side + 1;
const size = 420, views = [[1, 0.1, 0], [0, 0.1, 1], [-1, 0.1, 0], [0, 0.1, -1], [0.5, -0.9, 0.3]], list = curls.split(',').map(Number), wide = size * views.length, high = size * list.length, rgb = Buffer.alloc(wide * high * 3, 215);
const SIDEWAYS = [-0.075, -0.03, 0.03, 0.085], HUE = b => new THREE.Color().setHSL(((b * 0.381) % 1), 0.7, 0.5);
list.forEach((curl, line) => {
  const bones = Array.from({ length: 48 }, () => new THREE.Matrix4()), about = (q, y) => { const p = new THREE.Vector3(0, y, -sign * 0.003); return new THREE.Matrix4().makeTranslation(p).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(p.clone().negate())); };
  for (let f = 0; f < 4; f++) {
    const [a, b] = finger(curl, 0, f), q = new THREE.Quaternion().setFromAxisAngle(X, sign * a).multiply(new THREE.Quaternion().setFromAxisAngle(Z, SIDEWAYS[f]));
    bones[18 + side * 4 + f] = about(q, -0.095);
    bones[TIP + side * 4 + f] = bones[18 + side * 4 + f].clone().multiply(about(new THREE.Quaternion().setFromAxisAngle(X, sign * b), -0.13));
  }
  const at = [], nn = [], v = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    if (!mine(I.getX(i))) continue;
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k), m = bones[I.getComponent(i, k)]; if (!w) continue; p.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(m), w); n.addScaledVector(o.fromBufferAttribute(L, i).transformDirection(m), w); }
    (at[i] = p), (nn[i] = n.normalize());
  }
  views.forEach((d, column) => {
    const cam = new THREE.PerspectiveCamera(16, 1, 0.05, 5), mid = new THREE.Vector3(0, -0.07, 0), light = new THREE.Vector3();
    cam.position.set(...d).normalize().multiplyScalar(0.85).add(mid); cam.lookAt(mid); cam.updateMatrixWorld();
    light.set(-0.5, 0.7, 0.6).applyQuaternion(cam.quaternion).normalize();
    const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), depth = new Float32Array(size * size).fill(9), q = at.map(p => p && v.copy(p).applyMatrix4(m).clone());
    for (let t = 0; t < F.length; t += 3) {
      const [a, b, c] = [F[t], F[t + 1], F[t + 2]]; if (!at[a] || !at[b] || !at[c]) continue;
      const S = [a, b, c].map(i => [(q[i].x * 0.5 + 0.5) * size, (0.5 - q[i].y * 0.5) * size, q[i].z]), area = (S[1][0] - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (S[1][1] - S[0][1]);
      if (Math.abs(area) < 1e-9) continue;
      const xs = S.map(p => p[0]), ys = S.map(p => p[1]);
      for (let y = Math.max(0, Math.ceil(Math.min(...ys))); y <= Math.min(size - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.ceil(Math.min(...xs))); x <= Math.min(size - 1, Math.max(...xs)); x++) {
        const u = ((x - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (y - S[0][1])) / area, w = ((S[1][0] - S[0][0]) * (y - S[0][1]) - (x - S[0][0]) * (S[1][1] - S[0][1])) / area;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const z = S[0][2] * (1 - u - w) + S[1][2] * u + S[2][2] * w, k = y * size + x; if (z >= depth[k]) continue; depth[k] = z;
        const shine = 0.35 + 0.65 * Math.max(0, n3(nn, a, b, c, u, w).dot(light)), back = area > 0, col = how ? HUE(I.getX(a)) : { r: 0.62, g: 0.62, b: 0.66 }; // seen from inside: red
        const e = 3 * ((line * size + y) * wide + column * size + x); rgb[e] = 255 * (back ? 0.8 : col.r * shine); rgb[e + 1] = 255 * (back ? 0.2 : col.g * shine); rgb[e + 2] = 255 * (back ? 0.2 : col.b * shine);
      }
    }
  });
});
function n3(nn, a, b, c, u, w) { return new THREE.Vector3().addScaledVector(nn[a], 1 - u - w).addScaledVector(nn[b], u).addScaledVector(nn[c], w).normalize(); }
const raw = Buffer.alloc((wide * 3 + 1) * high); for (let y = 0; y < high; y++) rgb.copy(raw, y * (wide * 3 + 1) + 1, y * wide * 3, (y + 1) * wide * 3);
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; }, head = Buffer.alloc(13);
head.writeUInt32BE(wide, 0); head.writeUInt32BE(high, 4); head[8] = 8; head[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
