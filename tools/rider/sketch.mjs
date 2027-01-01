// Draws bodies without a browser or graphics chip, so nobody has to wait for a turn: the rider's own shape (no cloth moving), flat light, his shadow straight below.
// For poses and timing. sheet(falls entry of risefilm.mjs, view, every) gives a PNG.
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { THREE, Figure } from './headless.mjs';
import { geometry, shoulderAhead, deckSeen } from '../../src/figure.js';
const file = readFileSync(new URL('../../public/rider/shell.bin', import.meta.url)), g = geometry(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), 'own', null, true);
const P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight, F = g.index.array, N = P.count, at = new Float32Array(3 * N), px = new Float32Array(3 * N);
const COLOR = b => (b === 0 ? [70, 120, 130] : b < 3 ? [95, 95, 100] : b === 3 || b === 5 ? [120, 122, 130] : b === 4 || b === 6 || b === 13 ? [75, 88, 110] : b === 15 ? [225, 222, 212] : b === 11 || b === 12 || (b >= 18 && b < 26) ? [35, 35, 40] : b === 7 || b === 8 ? [225, 120, 60] : [205, 85, 40]);
let w = 390;
const h = 330, V = () => new THREE.Vector3();
export function png(rgb, wide, high) {
  const raw = Buffer.alloc((wide * 3 + 1) * high);
  for (let y = 0; y < high; y++) rgb.copy(raw, y * (wide * 3 + 1) + 1, y * wide * 3, (y + 1) * wide * 3);
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]); let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); const out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length); b.copy(out, 4); out.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(wide, 0); head.writeUInt32BE(high, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 4 })), chunk('IEND', Buffer.alloc(0))]);
}
export function sheet(fall, view, every) {
  w = fall.only ? 586 : 390; // first person as wide as a screen
  const cols = fall.only ? 4 : 6, count = Math.ceil((fall.rows.length - fall.from) / every), rows = Math.ceil(count / cols), out = Buffer.alloc(cols * w * rows * h * 3, 200), { n, step, x: gx, z: gz, y: gy } = fall.ground;
  const hill = (x, z) => { const u = Math.max(0, Math.min(n - 1.001, (x - gx) / step)), v = Math.max(0, Math.min(n - 1.001, (z - gz) / step)), i = u | 0, j = v | 0, a = u - i, b = v - j; return (gy[j * n + i] * (1 - a) + gy[j * n + i + 1] * a) * (1 - b) + (gy[(j + 1) * n + i] * (1 - a) + gy[(j + 1) * n + i + 1] * a) * b; };
  const fig = new Figure(), look = V(), c = V(), dir = V().fromArray(fall.dir), side = V().set(-dir.z, 0, dir.x), cam = new THREE.PerspectiveCamera(40, w / h, 0.05, 80), m = new THREE.Matrix4(), M = [], sun = V().set(0.45, 0.8, -0.35).normalize();
  fig.dress.cloth.update = fig.dress.snow.update = () => {};
  fig.ground = { height: hill, surface: () => 1, sample: (a, b) => ({ y: hill(a, b), gx: 0, gz: 0 }), normal: (a, b, o) => o.set(0, 1, 0) };
  for (let k = 0; k < fall.rows.length; k++) {
    if (fall.curls) ((fig.curls = fall.curls[k]), (fig.grip = fall.grips[k]));
    fig.show(fall.rows[k], 0, fall.dt, k * fall.dt);
    c.copy(fig.world[13].p).lerp(fig.world[0].p, 0.35);
    k ? look.lerp(c, 0.2) : look.copy(c);
    if (k < fall.from || (k - fall.from) % every) continue;
    cam.position.copy(look);
    if (typeof view === 'function') view(cam, look, fig, k); else if (view === 'side') cam.position.addScaledVector(side, 3).addScaledVector(dir, 0.4); else cam.position.addScaledVector(dir, -3).addScaledVector(side, 0.8);
    if (typeof view !== 'function') cam.position.y = Math.max(look.y + 0.5, hill(cam.position.x, cam.position.z) + 0.45), cam.lookAt(look.x, look.y + 0.18, look.z);
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    fig.root.updateMatrixWorld(true);
    fig.bones.forEach((b, i) => { M[i] = b.matrixWorld.elements; });
    const gone = fall.only ? [0, 1].map(i => shoulderAhead(cam, fig.world[14], i) > 0.06) : [], deck = fall.only && deckSeen(cam, fig.world[0]) > 0.5;
    const depth = new Float32Array(w * h).fill(1e9), color = Buffer.alloc(w * h * 3), e = m.elements;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) color.set([160 + y / 12, 184 + y / 14, 208], 3 * (y * w + x));
    const put = (x, y, z, i) => { const q = e[3] * x + e[7] * y + e[11] * z + e[15]; px[i] = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / q * 0.5 + 0.5) * w; px[i + 1] = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / q * 0.5) * h; px[i + 2] = q; };
    const triangle = (p, a, b, c, r, gr, bl, bias = 0) => {
      if (p[a + 2] < 0.1 || p[b + 2] < 0.1 || p[c + 2] < 0.1) return;
      const x0 = p[a], y0 = p[a + 1], x1 = p[b], y1 = p[b + 1], x2 = p[c], y2 = p[c + 1], d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(d) < 1e-6) return;
      const lx = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), hx = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2))), ly = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), hy = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
      for (let y = ly; y <= hy; y++) for (let x = lx; x <= hx; x++) {
        const u = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / d, v = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = p[a + 2] * (1 - u - v) + p[b + 2] * u + p[c + 2] * v - bias, i = y * w + x;
        if (z < depth[i]) ((depth[i] = z), (color[3 * i] = r), (color[3 * i + 1] = gr), (color[3 * i + 2] = bl));
      }
    };
    for (let i = 0; i < N; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      let X = 0, Y = 0, Z = 0;
      for (let k = 0; k < 4; k++) { const s = W.getComponent(i, k); if (!s) continue; const o = M[I.getComponent(i, k)]; X += s * (o[0] * x + o[4] * y + o[8] * z + o[12]); Y += s * (o[1] * x + o[5] * y + o[9] * z + o[13]); Z += s * (o[2] * x + o[6] * y + o[10] * z + o[14]); }
      at.set([X, Y, Z], 3 * i);
    }
    // his shadow, as if the sun stood straight above: it shows what touches and what floats
    const patch = 200, fine = 0.02, dark = new Uint8Array(patch * patch), ox = look.x - 2, oz = look.z - 2;
    for (let i = 0; i < N; i++) { const a = ((at[3 * i] - ox) / fine) | 0, b = ((at[3 * i + 2] - oz) / fine) | 0; if (a > 0 && b > 0 && a < patch - 1 && b < patch - 1) for (let s = -1; s < 2; s++) for (let t = -1; t < 2; t++) dark[(b + s) * patch + a + t] = 1; }
    const snow = new Float32Array(12), full = Float32Array.from(px);
    const quads = (from, to, size, tone) => { for (let z = from[1]; z < to[1]; z += size) for (let x = from[0]; x < to[0]; x += size) { const t = tone(x, z); if (!t) continue; [[x, z], [x + size, z], [x, z + size], [x + size, z + size]].forEach(([a, b], i) => { const y = hill(a, b), q = e[3] * a + e[7] * y + e[11] * b + e[15]; snow[3 * i] = ((e[0] * a + e[4] * y + e[8] * b + e[12]) / q * 0.5 + 0.5) * w; snow[3 * i + 1] = (0.5 - (e[1] * a + e[5] * y + e[9] * b + e[13]) / q * 0.5) * h; snow[3 * i + 2] = q; }); triangle(snow, 0, 3, 6, ...t); triangle(snow, 3, 9, 6, ...t); } };
    quads([look.x - 7, look.z - 7], [look.x + 7, look.z + 7], 0.25, (x, z) => { const s = (Math.floor(x * 2 + 1e-6) + Math.floor(z * 2 + 1e-6)) & 1 ? 0 : 5; return [226 + s, 231 + s, 240 + s]; });
    quads([look.x - 2, look.z - 2], [look.x + 1.98, look.z + 1.98], fine, (x, z) => (dark[Math.round((z - oz) / fine) * patch + Math.round((x - ox) / fine)] ? [165, 180, 208, 0.004] : null));
    for (let i = 0; i < N; i++) put(at[3 * i], at[3 * i + 1], at[3 * i + 2], 3 * i);
    for (let t = 0; t < F.length; t += 3) {
      const a = 3 * F[t], b = 3 * F[t + 1], d = 3 * F[t + 2], ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], vx = at[d] - at[a], vy = at[d + 1] - at[a + 1], vz = at[d + 2] - at[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, s = 0.55 + 0.35 * Math.max(0, (nx * sun.x + ny * sun.y + nz * sun.z) / l) + (0.12 * ny) / l, o = COLOR(I.getX(F[t]));
      const bone = I.getX(F[t]), arm = (bone > 6 && bone < 13) || (bone > 17 && bone < 26);
      if (fall.bare && (bone === 0 || bone > 28)) continue; // he flies, without a board
      if (fall.only && !(arm || (deck && (bone < 3 || bone > 28)))) continue;
      if (fall.only && arm && gone[+(bone === 9 || bone === 10 || bone === 12 || bone > 21)]) continue; // first person: what the interior material of src/figure.js leaves
      if (fall.only && nx * (at[a] - cam.position.x) + ny * (at[a + 1] - cam.position.y) + nz * (at[a + 2] - cam.position.z) > 0) continue; // only front sides
      triangle(px, a, b, d, Math.min(255, o[0] * s * 1.25), Math.min(255, o[1] * s * 1.25), Math.min(255, o[2] * s * 1.25));
    }
    // how far he is, as a bar along the top: red while he gets up, green once he rides
    const note = fall.notes[k]?.split(' s ')[1], part = note === 'rides' ? 1 : +note || 0;
    for (let x = 0; x < w * part; x++) for (let y = 0; y < 5; y++) color.set(note === 'rides' ? [40, 160, 70] : [200, 40, 30], 3 * (y * w + x));
    const j = (k - fall.from) / every, cx = (j % cols) * w, cy = Math.floor(j / cols) * h;
    for (let y = 0; y < h; y++) color.copy(out, 3 * ((cy + y) * cols * w + cx), 3 * y * w, 3 * (y + 1) * w - 3);
  }
  return png(out, cols * w, rows * h);
}
