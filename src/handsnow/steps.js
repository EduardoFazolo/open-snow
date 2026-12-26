// The steps that the cells of shaped snow snap to once a hand has let go: a fifth of a millimetre at the surface, wider away from it. A saved cell is the number of its step, so what comes
// back is exactly what was there. Air stays air, snow stays snow, and what counts as firmly joined (0.45 cells deep, `loose` in clay.js) stays so.
const { floor } = Math, PER = 1280, FAR = 3.5, EDGE = 3200, EDGES = [];
for (let e = 0; e < EDGE; e += e < 576 ? 36 : e < 1344 ? 96 : 192) EDGES.push(e);
EDGES.push(EDGE); // beyond 2.5 cells there is no detail that anybody could see: the same as far away
const HALF = EDGES.length, WHICH = new Uint8Array(2 * FAR * PER + 1);
/** What each step stands for, in cells. */
export const VALUE = new Float64Array(2 * HALF);
for (let i = 0; i < HALF; i++) {
  const v = i === HALF - 1 ? FAR : (EDGES[i] + EDGES[i + 1]) / 2 / PER;
  VALUE[HALF + i] = v;
  VALUE[HALF - 1 - i] = -v;
}
for (let e = -FAR * PER; e <= FAR * PER; e++) {
  const a = e >= 0 ? e : -1 - e;
  let i = HALF - 1;
  while (EDGES[i] > a) i--;
  WHICH[e + FAR * PER] = e >= 0 ? HALF + i : HALF - 1 - i;
}
/** The step of a distance, counted in cells. */
export const level = t => WHICH[t <= -FAR ? 0 : t >= FAR ? 2 * FAR * PER : floor(t * PER) + FAR * PER];
/** Snaps cells in place. A second time changes nothing. */
export function snap(f, cell) { for (let o = 0, k = 1 / cell; o < f.length; o++) f[o] = VALUE[level(f[o] * k)] * cell; }
export function levels(f, cell) { const l = new Uint8Array(f.length); for (let o = 0, k = 1 / cell; o < f.length; o++) l[o] = level(f[o] * k); return l; }
export function values(l, cell, f = new Float32Array(l.length)) { for (let o = 0; o < l.length; o++) f[o] = VALUE[l[o]] * cell; return f; }
