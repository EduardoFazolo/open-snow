// His clothes are sewn once at the start, when he is dressed. That is enough only if sewing leaves nothing behind from what was on the sheet before.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../tools/rider/headless.mjs';
import { jacket, OUTFITS, outfit, patternOf, glovesOf } from '../src/motion/wardrobe.js';
import { PIECES, SHEET, girth } from '../src/motion/cloth.js';
import { sew, seams, near, FAR, KINDS } from '../src/motion/sewn.js';
import { dress, fabricAt } from '../src/motion/shell.js';

const sheet = () => Buffer.from(seams.image.data);

test('loading the clothes sews nothing; dressing him does, and a second time changes no byte', () => {
  assert.equal(seams.version, 0);
  assert.ok(sheet().every(b => b === 0));
  const cloths = fabricAt(0, 0).node.array, numbers = () => cloths.flatMap(v => v.toArray());
  assert.ok(numbers().every(n => n === 0 || n === 1));
  dress('own');
  const once = sheet(), fabrics = numbers();
  assert.equal(seams.version, 1);
  assert.ok(once.some(b => b > 0) && fabrics.some(n => n !== 0 && n !== 1));
  dress('own');
  assert.equal(Buffer.compare(once, sheet()), 0);
  assert.deepEqual(numbers(), fabrics);
  // something with other seams in between, then his own again
  sew({ jacket: { cut: jacket({}), fabric: 'down', pattern: { coat: { lines: [{ kind: 'zip', at: [[0.1, 0.9], [0.4, 1.4]] }], patches: [] } } } });
  assert.notEqual(Buffer.compare(once, sheet()), 0);
  dress('own');
  assert.equal(Buffer.compare(once, sheet()), 0);
});

// The same sheet drawn the plain way: every dot asks every line. What the game does must not differ from it in one byte.
const { abs, min, max, sqrt, hypot, floor } = Math, FINE = 16, W = SHEET.width * FINE, H = SHEET.height * FINE, bytes = new Uint8Array(W * H * 4);
const SIDES = { back: 17, palm: 23.5 }, LARGE = 2, WRIST = 40, ROW = 0.0635, COLUMN = 0.055, WIDE = 3.2;
function plainly(outfit) {
  for (const p of PIECES) {
    const { lines, patches } = patternOf(outfit, p.name), dy = (p.y1 - p.y0) / (p.R - 1), parts = [];
    for (const l of lines) for (let i = 1; i < l.at.length; i++) parts.push([...l.at[i - 1], ...l.at[i], KINDS[l.kind ?? 'seam']]);
    for (const q of patches) {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [q.turn + (a * q.wide) / 2 / girth(p, q.y), q.y + (b * q.high) / 2 + (a * (q.slant ?? 0)) / 2]);
      c.forEach((a, i) => parts.push([...a, ...c[(i + 1) % 4], KINDS.stitch]));
    }
    for (let j = p.row * FINE; j < (p.row + p.R + 2) * FINE; j++) {
      const y = p.y0 + ((j + 0.5) / FINE - p.row - 1.5) * dy, g = girth(p, y), close = parts.filter(l => y > min(l[1], l[3]) - FAR && y < max(l[1], l[3]) + FAR);
      for (let i = 0; i < W; i++) {
        const turn = ((((i + 0.5) / FINE - 1.5) / p.U - 0.5 + (p.front === -1 ? 0.5 : 0)) % 1 + 1) % 1, o = 4 * (j * W + i);
        let best = FAR, up = 0, sum = 0, kind = 0, on = 0;
        for (const [t0, y0, t1, y1, k] of close) {
          let dt = t0 - turn;
          dt -= Math.round(dt);
          const ax = dt * g, ay = y0 - y, bx = (t1 - t0) * g, by = y1 - y0, l2 = bx * bx + by * by, s = min(1, max(0, -(ax * bx + ay * by) / (l2 || 1))), dx = ax + bx * s, dy = ay + by * s, d = hypot(dx, dy), d2 = dx * dx + dy * dy, w = d2 < FAR * FAR ? near(d2) : 0;
          (up += w * (abs(by) / sqrt(l2 || 1))), (sum += w);
          if (d < best) (best = d), (kind = k);
        }
        for (const q of patches) {
          let dt = turn - q.turn;
          dt -= Math.round(dt);
          const a = dt * girth(p, q.y), b = y - q.y - (a / q.wide) * (q.slant ?? 0), d = min(q.wide / 2 - abs(a), q.high / 2 - abs(b));
          on = max(on, min(1, max(0, 0.5 + d / 0.006)));
        }
        (bytes[o] = (255 * best) / FAR), (bytes[o + 1] = sum ? 255 * (up / sum) : 0), (bytes[o + 2] = 255 * kind), (bytes[o + 3] = 255 * on);
      }
    }
  }
  for (const [side, column] of Object.entries(SIDES)) gloveSheet(glovesOf(outfit)[side], column);
}
function gloveSheet({ lines, patches }, column) {
  const box = q => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => [q.x + (a * q.wide) / 2, q.y + (b * q.high) / 2]);
  const parts = [...lines, ...patches.map(q => ({ kind: 'stitch', at: box(q) }))].flatMap(l => l.at.slice(1).map((b, i) => [...l.at[i], ...b].map(v => v * LARGE).concat(KINDS[l.kind ?? 'seam'])));
  for (let j = (WRIST - 9) * FINE; j < (WRIST + 2) * FINE; j++)
    for (let i = floor((column - WIDE) * FINE); i < min(W, (column + WIDE) * FINE); i++) {
      const x = ((i + 0.5) / FINE - column) * COLUMN, y = ((j + 0.5) / FINE - WRIST) * ROW, o = 4 * (j * W + i);
      let best = FAR, up = 0, kind = 0, on = 0;
      for (const [x0, y0, x1, y1, k] of parts) {
        const bx = x1 - x0, by = y1 - y0, l2 = bx * bx + by * by || 1, s = min(1, max(0, ((x - x0) * bx + (y - y0) * by) / l2)), d = hypot(x0 + bx * s - x, y0 + by * s - y);
        if (d < best) (best = d), (up = abs(by) / sqrt(l2)), (kind = k);
      }
      for (const q of patches) on = max(on, min(1, max(0, 0.5 + min((q.wide * LARGE) / 2 - abs(x - q.x * LARGE), (q.high * LARGE) / 2 - abs(y - q.y * LARGE)) / 0.006)));
      (bytes[o] = (255 * best) / FAR), (bytes[o + 1] = 255 * up), (bytes[o + 2] = 255 * kind), (bytes[o + 3] = 255 * on);
    }
}

test('the quick way of sewing draws the very same sheet as the plain way', () => {
  let s = 5;
  const rnd = (a, b) => a + (b - a) * ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32), many = (n, f) => Array.from({ length: n }, f);
  const lines = (n, x, y) => many(n, (_, i) => ({ kind: ['seam', 'zip', 'stitch', undefined][i % 4], at: many(2 + (i % 3), () => [rnd(-x, x), rnd(...y)]) }));
  const odd = {
    jacket: { cut: jacket({}), pattern: {
      coat: { lines: [...lines(9, 1.3, [-0.2, 0.6]), { at: [[0.2, 0.1], [0.2, 0.1]] }, { at: [[-0.5, 0.3], [0.5, 0.3]] }], patches: [{ turn: 0.49, y: 0.2, wide: 0.2, high: 0.1, slant: 0.09 }, { turn: 0.45, y: 0.24, wide: 0.1, high: 0.1, slant: -0.05 }] },
      arm: { lines: lines(4, 0.6, [0, 0.6]), patches: [{ turn: -0.1, y: 0.62, wide: 0.05, high: 0.09 }] },
    } },
    trousers: { ...outfit('own').trousers, pattern: { leg: { lines: lines(7, 0.7, [-0.1, 1]), patches: [] } } },
    gloves: { fabric: 'leather', pattern: { back: { lines: [...lines(5, 0.06, [-0.18, 0]), { at: [[0, -0.1], [0, -0.1]] }], patches: [{ x: 0.01, y: -0.07, wide: 0.05, high: 0.03 }] } } },
  };
  bytes.set(seams.image.data); // both leave the empty columns alone
  for (const o of [outfit('own'), odd, ...Object.values(OUTFITS)]) {
    sew(o);
    plainly(o);
    assert.equal(Buffer.compare(Buffer.from(bytes), sheet()), 0);
  }
});
