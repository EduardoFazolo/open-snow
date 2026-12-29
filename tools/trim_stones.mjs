// Splinters: where a stone only just breaks the snow, thin loose-looking bits of it lie round the real thing. This finds for every loose stone the
// lowest height that must go under the snow so that each piece left is at least 30 cm across, 15 cm thick and 15 cm high.
//   node tools/trim_stones.mjs data/baked      last step after tools/bake_stones.py; writes one byte per stone (cm, 255 = leave the stone out)
import { readFileSync, writeFileSync } from 'node:fs';
import { Ground } from '../src/ground.js';
import { StoneField, StoneShapes } from '../src/stone-field.js';
const dir = process.argv[2],
  read = n => {
    const b = readFileSync(`${dir}/${n}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  };
/** Pieces above the level t: [across, thick, high] of each, in metres. */
export function pieces(D, X, Z, n, t) {
  const seen = new Uint8Array(D.length),
    out = [],
    stack = [];
  for (let s = 0; s < D.length; s++) {
    if (seen[s] || D[s] <= t) continue;
    let top = 0,
      area = 0,
      x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      u0 = 1e9,
      u1 = -1e9,
      w0 = 1e9,
      w1 = -1e9;
    stack.push(s);
    seen[s] = 1;
    while (stack.length) {
      const k = stack.pop(),
        i = k % n,
        j = (k - i) / n,
        x = X[k],
        z = Z[k];
      top = Math.max(top, D[k]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
      u0 = Math.min(u0, x + z);
      u1 = Math.max(u1, x + z);
      w0 = Math.min(w0, x - z);
      w1 = Math.max(w1, x - z);
      if (i < n - 1 && j < n - 1) area += Math.abs((X[k + 1] - x) * (Z[k + n] - z) - (Z[k + 1] - z) * (X[k + n] - x));
      for (const [a, b, m] of [
        [i > 0, k - 1, 0],
        [i < n - 1, k + 1, 0],
        [j > 0, k - n, 0],
        [j < n - 1, k + n, 0],
      ])
        if (a && !seen[b] && D[b] > t) {
          seen[b] = 1;
          stack.push(b);
        }
    }
    const across = Math.max(x1 - x0, z1 - z0, (u1 - u0) / Math.SQRT2, (w1 - w0) / Math.SQRT2);
    out.push([across, area / Math.max(across, 0.01), StoneField.cut(top, t)]);
  }
  return out;
}
/** Heights over the ground on the grid of a stone, and where its points stand. */
export function shape(field, ground, i, n) {
  const S = field.shapes,
    q = i * 4,
    [L, W, H, look] = field.form.subarray(q, q + 4),
    a = ((field.at[q + 3] % 256) / 128) * Math.PI,
    c = Math.cos(a),
    s = Math.sin(a),
    lean = (look >> 18) / 16,
    k = field.shapeOf(look),
    step = S.m / (n - 1),
    D = new Float32Array(n * n),
    X = new Float32Array(n * n),
    Z = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let e = 0; e < n; e++) {
      const p = S.point(k, e * step, j * step),
        u = p[0] * L,
        v = p[2] * W,
        o = j * n + e;
      X[o] = u * c - v * s;
      Z[o] = v * c + u * s;
      D[o] = field.at[q + 1] + p[1] * H - v * lean - ground.height(field.at[q] + X[o], field.at[q + 2] + Z[o]);
    }
  return [D, X, Z];
}
export const good = p => p[0] >= 0.3 && p[1] >= 0.15 && p[2] >= 0.15;
if (process.argv[1].endsWith('trim_stones.mjs')) {
  const file = read('stones.bin'),
    head = new Uint32Array(file, 0, 4),
    end = 16 + head[2] * 2 + head[1] * 16;
  head[3] = 0; // as if untrimmed
  const meta = JSON.parse(readFileSync(`${dir}/terrain.json`)),
    field = new StoneField(file, new StoneShapes(read('stone_shapes.bin')), meta, mountain.maps.stones),
    ground = new Ground(meta, new Float32Array(read('height_2m.f32')), new Uint8Array(read('control_4m.rgba')));
  field.carve(ground);
  field.settle(ground, null);
  const trim = new Uint8Array(field.n),
    gone = [0, 0, 0],
    all = [0, 0, 0];
  for (let i = 0; i < field.n; i++) {
    const kind = (field.form[i * 4 + 3] >> 8) & 3;
    all[kind]++;
    if (kind === 1) continue; // set into rock: no snow line there
    const n = kind ? 17 : 65,
      [D, X, Z] = shape(field, ground, i, n),
      out = Math.max(...D),
      size = Math.sqrt(field.form[i * 4] * field.form[i * 4 + 1]);
    let best = 255;
    for (let cm = Math.ceil(Math.min(10, 3 * size)); cm <= Math.min(40 * out, 100); cm += 2) {
      const P = pieces(D, X, Z, n, cm / 100);
      if (P.length && P.every(good)) {
        best = cm;
        break;
      }
    }
    trim[i] = best;
    if (best === 255) gone[kind]++;
  }
  head[3] = 1;
  writeFileSync(`${dir}/stones.bin`, Buffer.concat([Buffer.from(file, 0, end), Buffer.from(trim)]));
  const cm = [...trim].filter(v => v && v < 255).sort((a, b) => a - b);
  console.log(`left out: ${gone[0]} of ${all[0]} boulders, ${gone[2]} of ${all[2]} scree; pushed under: half of them ${cm[cm.length >> 1]} cm or less, 19 of 20 ${cm[Math.floor(cm.length * 0.95)]} cm or less`);
}
