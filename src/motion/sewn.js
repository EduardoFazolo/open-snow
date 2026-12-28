// What makes cloth look like cloth and not like clay: sharp broken creases instead of soft waves, and the lines it is sewn along.
// Both are made here once, from numbers. shell.js draws with them.
import * as THREE from 'three/webgpu';
import { SHEET, PIECES, girth } from './cloth.js';
import * as numbers from './folds.js';
import { patternOf, glovesOf } from './wardrobe.js';

const { ROUND } = numbers;
const { sin, cos, abs, min, max, exp, sqrt, hypot, PI, floor } = Math;
function finish(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return t;
}
/** The numbers of a map (folds.js), worked out on a second core: a third of a second in which the page can do other things. `ready`: they are there. Without second cores at once, here. */
const waiting = [];
const from = (what, t) => {
  if (globalThis.Worker && globalThis.document)
    waiting.push(
      new Promise((yes, no) => {
        const w = new Worker(new URL('./folds-work.js', import.meta.url), { type: 'module' });
        w.onmessage = ({ data }) => (w.terminate(), yes(data));
        w.onerror = no;
        w.postMessage(what);
      })
        .catch(() => numbers[what]())
        .then(data => ((t.image.data = data), (t.needsUpdate = true))),
    );
  else (t.image.data = numbers[what]()), (t.needsUpdate = true);
  return finish(t);
};
export const ready = () => Promise.all(waiting);
export { ROUND };
export const folds = () => {
  const t = new THREE.DataArrayTexture(null, 512, 512, ROUND + 1);
  t.format = THREE.RGBAFormat;
  t.onUpdate = () => (t.onUpdate = t.image.data = null); // the graphics chip has it now
  return from('folds', t);
};
export const crumple = () => from('crumple', new THREE.DataTexture(null, 512, 512, THREE.RGBAFormat, THREE.UnsignedByteType));

// The sewing lines, drawn on the nets: how far the next one is, which way it runs, what it is, and what lies doubled.
const FINE = 16, W = SHEET.width * FINE, H = SHEET.height * FINE;
export const FAR = 0.04; // metres
export const KINDS = { seam: 0.5, stitch: 0.25, zip: 1 };
const SURE = 1 + 1e-9; // more than any rounding
const bytes = new Uint8Array(W * H * 4);
const [best, up, sum, kind, on] = Array.from({ length: 5 }, () => new Float64Array(W)); // of one row: how far the next line is, which way the lines near by run and how much they weigh together, what it is, what lies doubled
/** How much a line so far away (squared) has to say about which way the seams run here: nearly all of it is the nearest one's, only halfway between two do both speak. */
export const near = d2 => { const d = sqrt(d2) + 0.002, q = d * d; return 1 / (q * q * d); };
const dot = (o, best, up, kind, on) => { (bytes[o] = (255 * best) / FAR), (bytes[o + 1] = 255 * up), (bytes[o + 2] = 255 * kind), (bytes[o + 3] = 255 * on); };
export const seams = new THREE.DataTexture(bytes, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
seams.minFilter = seams.magFilter = THREE.LinearFilter;
/** Draws the patterns of what he wears. A line: { kind, at: [[turn, height], ...] }, turn 0 in front, 0.25 to his left, ±0.5 behind. A patch: { turn, y, wide, high, slant }. */
export function sew(outfit) {
  for (const p of PIECES) {
    const { lines, patches } = patternOf(outfit, p.name), dy = (p.y1 - p.y0) / (p.R - 1), parts = [];
    for (const l of lines) for (let i = 1; i < l.at.length; i++) parts.push([...l.at[i - 1], ...l.at[i], KINDS[l.kind ?? 'seam']]);
    for (const q of patches) {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [q.turn + (a * q.wide) / 2 / girth(p, q.y), q.y + (b * q.high) / 2 + (a * (q.slant ?? 0)) / 2]);
      c.forEach((a, i) => parts.push([...a, ...c[(i + 1) % 4], KINDS.stitch]));
    }
    // Half a million dots, but each line reaches only a few columns of them: those are found once, and a row then asks only the lines at its height.
    const rows = Array.from({ length: (p.R + 2) * FINE }, (_, j) => p.y0 + ((j + 0.5) / FINE - 1.5) * dy), least = min(...rows.map(y => girth(p, y)));
    const turns = Array.from({ length: W }, (_, i) => ((((i + 0.5) / FINE - 1.5) / p.U - 0.5 + (p.front === -1 ? 0.5 : 0)) % 1 + 1) % 1);
    const past = turn => turns.map(t => ((t = turn - t), t - Math.round(t))), those = (dt, test) => [...dt.keys()].filter(i => test(dt[i]));
    const sewn = parts.map(([t0, y0, t1, y1, kind]) => {
      const dt = past(t0), wide = t1 - t0, reach = (FAR / least) * SURE;
      return { dt, wide, y0, by: y1 - y0, low: min(y0, y1) - FAR, high: max(y0, y1) + FAR, kind, columns: those(dt, d => d < reach - min(wide, 0) && d > -reach - max(wide, 0)) };
    });
    const flaps = patches.map(q => {
      const across = turns.map(t => ((t -= q.turn), (t - Math.round(t)) * girth(p, q.y)));
      return { ...q, slant: q.slant ?? 0, across, columns: those(across, a => abs(a) < q.wide / 2 + 0.004) };
    });
    rows.forEach((y, row) => {
      const g = girth(p, y);
      best.fill(FAR), up.fill(0), sum.fill(0), kind.fill(0), on.fill(0);
      for (const l of sewn) {
        if (!(y > l.low && y < l.high)) continue;
        const { dt, columns, by } = l, ay = l.y0 - y, bx = l.wide * g, l2 = bx * bx + by * by || 1, steep = abs(by) / sqrt(l2);
        for (const i of columns) {
          const ax = dt[i] * g, s = min(1, max(0, -(ax * bx + ay * by) / l2)), dx = ax + bx * s, dy = ay + by * s;
          const d2 = dx * dx + dy * dy;
          if (d2 >= FAR * FAR) continue;
          const w = near(d2);
          (up[i] += w * steep), (sum[i] += w);
          if (d2 > best[i] * best[i] * SURE) continue; // surely further: spares the slow hypot
          const d = hypot(dx, dy);
          if (d < best[i]) (best[i] = d), (kind[i] = l.kind);
        }
      }
      for (const q of flaps)
        for (const i of q.columns) {
          const a = q.across[i], b = y - q.y - (a / q.wide) * q.slant, d = min(q.wide / 2 - abs(a), q.high / 2 - abs(b));
          on[i] = max(on[i], min(1, max(0, 0.5 + d / 0.006)));
        }
      for (let i = 0; i < W; i++) dot(4 * ((p.row * FINE + row) * W + i), best[i], sum[i] ? up[i] / sum[i] : 0, kind[i], on[i]);
    });
  }
  for (const [side, column] of Object.entries(SIDES)) gloveSheet(glovesOf(outfit)[side], column);
  seams.needsUpdate = true;
}
// Gloves hang on no net. They lie flat, back and palm, in the empty columns beside the sleeves, twice as large as they are: everything on a glove is finer.
const SIDES = { back: 17, palm: 23.5 }, LARGE = 2, WRIST = 40, ROW = 0.0635, COLUMN = 0.055, WIDE = 3.2, REPEAT = 0.55, JOINTS = [-0.094, -0.126, -0.15];
/** Where a corner of a glove looks for its folds and seams, packed into two numbers for shell.js: across; along + 10 times the depth of its folds in tenths of a millimetre. */
export function onGlove(x, y, palm, out) {
  const bend = JOINTS.reduce((m, j) => max(m, exp(-(((y - j) / 0.009) ** 2))), 0), deep = 0.0014 + (palm ? 0.0028 : 0.0022) * bend;
  out[0] = (SIDES[palm ? 'palm' : 'back'] - 1.5) / 10 + (x * LARGE) / REPEAT;
  out[1] = ((WRIST * ROW + y * LARGE) / REPEAT) + 10 * Math.round(deep * 1e4);
  return out;
}
function gloveSheet({ lines, patches }, column) {
  const box = q => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => [q.x + (a * q.wide) / 2, q.y + (b * q.high) / 2]);
  const parts = [...lines, ...patches.map(q => ({ kind: 'stitch', at: box(q) }))].flatMap(l => l.at.slice(1).map((b, i) => {
    const [x0, y0, x1, y1] = [...l.at[i], ...b].map(v => v * LARGE), bx = x1 - x0, by = y1 - y0, l2 = bx * bx + by * by || 1;
    return { x0, y0, bx, by, l2, up: abs(by) / sqrt(l2), kind: KINDS[l.kind ?? 'seam'] };
  }));
  for (let j = (WRIST - 9) * FINE; j < (WRIST + 2) * FINE; j++)
    for (let i = floor((column - WIDE) * FINE); i < min(W, (column + WIDE) * FINE); i++) {
      const x = ((i + 0.5) / FINE - column) * COLUMN, y = ((j + 0.5) / FINE - WRIST) * ROW;
      let best = FAR, up = 0, kind = 0, on = 0;
      for (const l of parts) {
        const s = min(1, max(0, ((x - l.x0) * l.bx + (y - l.y0) * l.by) / l.l2)), dx = l.x0 + l.bx * s - x, dy = l.y0 + l.by * s - y;
        if (dx * dx + dy * dy > best * best * SURE) continue;
        const d = hypot(dx, dy);
        if (d < best) (best = d), (up = l.up), (kind = l.kind);
      }
      for (const q of patches) on = max(on, min(1, max(0, 0.5 + min((q.wide * LARGE) / 2 - abs(x - q.x * LARGE), (q.high * LARGE) / 2 - abs(y - q.y * LARGE)) / 0.006)));
      dot(4 * (j * W + i), best, up, kind, on);
    }
}
