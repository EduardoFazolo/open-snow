// The tiles of a wall that are left out can really show nothing: checked against the rule of the chip's own program (`wallCorner` in src/walls.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tilesOf } from '../src/walls.js';

const n = 96, half = 6.8;
/** A corner as the program places it: from the middle of its cube, and 0 empty, 1 rock, 2 lip. */
function corner(pic, A, l, m, gx, gy) {
  const cell = 2 ** l, at = (x, y) => { const a = pic[Math.min(95, Math.max(0, y)) * n + Math.min(95, Math.max(0, x))], s = a >> 13; return [a & 8191, s === 7 ? 9 : s / 6]; }, mix = (a, b, t) => a + (b - a) * t,
    x = gx - (gx % (2 * cell)) * m, y = gy - (gy % (2 * cell)) * m, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, [a, b, c, e] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
  const snow = mix(mix(a[1], b[1], f), mix(c[1], e[1], f), g), lip = Math.max(mix(a[1], b[1], f), mix(c[1], e[1], f)) > 1.5 && snow > 4 ? 2 : 1;
  let v = mix(mix(a[0], b[0], f), mix(c[0], e[0], f), g), there = Math.min(a[0], b[0], c[0], e[0]) > 0.5;
  if (!there && cell > 1.5) for (let k = 0; k < 16 && !there; k++) { const w = (k % 8) * 0.785398, r = cell * (k < 8 ? 1 : 0.5), q = at(Math.round(x + Math.cos(w) * r), Math.round(y + Math.sin(w) * r)); if (q[0] > 0.5) { v = q[0]; there = true; } }
  const s = Math.hypot(A[0], A[2]), U = [A[2] / s, 0, -A[0] / s], V = [A[1] * U[2], A[2] * U[0] - A[0] * U[2], -A[1] * U[0]], ox = (x - 47.5) * 0.25, oy = (y - 47.5) * 0.25, out = (v - 4096) * 0.003 - (lip > 1 ? 0.2 : 0);
  return [...[0, 1, 2].map(k => U[k] * ox + V[k] * oy + A[k] * out), there ? lip : 0];
}
/** Counts the squares left out; throws where one of them could be seen. */
function check(pic, A, say) {
  const lists = tilesOf(pic, n, [0, 0, 0], A, half), kept = [];
  lists.forEach((rows, l) => {
    const step = 2 ** l, span = 8 * step, across = Math.ceil(95 / span), have = new Map();
    for (let i = 0; i < rows.length; i += 7) have.set(rows[i], rows.subarray(i, i + 7));
    kept.push(have.size / across ** 2);
    for (const m of [0, 0.37, 1]) for (let ty = 0; ty < across; ty++) for (let tx = 0; tx < across; tx++) {
      const row = have.get(ty * 16 + tx), P = [];
      for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) P.push(corner(pic, A, l, m, Math.min(95, tx * span + i * step), Math.min(95, ty * span + j * step)));
      if (row) { // whatever shows lies in the box the planes of the view are held against
        const s = Math.hypot(A[0], A[2]), U = [A[2] / s, 0, -A[0] / s], V = [A[1] * U[2], A[2] * U[0] - A[0] * U[2], -A[1] * U[0]];
        for (const p of P) if (p[3]) [U, V, A].forEach((w, k) => assert.ok(Math.abs((p[0] - row[1]) * w[0] + (p[1] - row[2]) * w[1] + (p[2] - row[3]) * w[2]) <= row[4 + k] + 1e-4, `${say} fineness ${l}: a corner outside its box`));
        continue;
      }
      assert.ok(!P.some(p => p[3] === 2), `${say} fineness ${l}: a lip left out`);
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const a = j * 9 + i;
        for (const t of [[a, a + 1, a + 9], [a + 1, a + 10, a + 9], [a, a + 10, a + 9], [a, a + 1, a + 10]]) {
          const q = t.map(k => P[k]);
          if (q.every(p => p[3])) assert.ok([0, 1, 2].some(e => q.every(p => p[e] > half) || q.every(p => p[e] < -half)), `${say} fineness ${l}: rock left out`);
        }
      }
    }
  });
  return kept;
}
test('tiles of a wall that are left out show nothing', () => {
  let seed = 5;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let k = 0; k < 12; k++) {
    const pic = new Uint16Array(n * n), up = random() * 1.2 - 0.3, turn = random() * 6.28, A = [Math.cos(turn) * Math.cos(up), Math.sin(up), Math.sin(turn) * Math.cos(up)], [ax, ay, tall] = [random() * 4 - 2, random() * 4 - 2, random() * 900];
    // rock in a few round patches of any size, single spots among them, here and there the fold of a lip
    const spots = Array.from({ length: 1 + Math.floor(random() * 5) }, () => [random() * 96, random() * 96, random() ** 2 * 45]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!(spots.some(([x, y, r]) => Math.hypot(i - x, j - y) < r) || random() < 0.001)) continue;
      const h = Math.round(4096 + (i - 48) * ax * 20 + (j - 48) * ay * 20 + tall * Math.sin(i / 9) * Math.cos(j / 7));
      pic[j * n + i] = Math.min(8191, Math.max(1, h)) | ((random() < 0.002 ? 7 : Math.floor(random() * 7)) << 13);
    }
    check(pic, A, `wall ${k}`);
  }
});
test('an empty wall has no tiles, a full one all that reach into its cube', () => {
  assert.deepEqual(tilesOf(new Uint16Array(n * n), n, [0, 0, 0], [1, 0, 0], half).map(r => r.length), [0, 0, 0]);
  const full = tilesOf(new Uint16Array(n * n).fill(4096), n, [0, 0, 0], [1, 0, 0], half).map(r => r.length / 7);
  assert.ok(full[0] >= 49 && full[0] <= 64 && full[2] === 9, String(full));
});
