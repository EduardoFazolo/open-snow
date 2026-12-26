// Lines of the road map made soft, for tools/resort/ways.mjs and drive.mjs.
const { hypot, max, min, abs, round } = Math;
/** Even steps along a line, its corners rounded off, then no more points than the bends need (12 cm). */
export function smooth(q, step, times) {
  let L = 0; for (let i = 1; i < q.length; i++) L += hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  const n = max(2, round(L / step) + 1); let o = [], i = 1, done = 0;
  for (let k = 0; k < n; k++) { const at = (L * k) / (n - 1); let d; while ((d = hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])) + done < at && i < q.length - 1) done += d, i++; const t = d ? min(1, (at - done) / d) : 0; o.push([q[i - 1][0] + t * (q[i][0] - q[i - 1][0]), q[i - 1][1] + t * (q[i][1] - q[i - 1][1])]); }
  for (let k = 0; k < times; k++) o = o.map((p, i) => (i && i < o.length - 1 ? [0, 1].map(a => 0.25 * o[i - 1][a] + 0.5 * p[a] + 0.25 * o[i + 1][a]) : p));
  return o;
}
export function thin(q, off = 0.12) {
  if (q.length < 3) return q;
  const [a, b] = [q[0], q.at(-1)], dx = b[0] - a[0], dz = b[1] - a[1], L = hypot(dx, dz) || 1e-9; let most = 0, at = 0;
  for (let i = 1; i < q.length - 1; i++) { const d = L < 1e-6 ? hypot(q[i][0] - a[0], q[i][1] - a[1]) : abs((q[i][0] - a[0]) * dz - (q[i][1] - a[1]) * dx) / L; if (d > most) (most = d), (at = i); }
  return most < off ? [a, b] : [...thin(q.slice(0, at + 1), off).slice(0, -1), ...thin(q.slice(at), off)];
}

/** How a road is in winter. bare: the plough and salt keep it black. The map's widths come in steps and are narrow: the avenue it calls 5.5 m measures 7 to 8 in the reference walk (docs/VILLAGE.md). */
export const winter = p => ({ bare: +p.importance <= 4 ? 1 : 0, wide: +(p.largeur_de_chaussee || 4.5) + (+p.importance <= 3 && p.urbain ? 1.5 : +p.importance <= 4 ? 0.5 : 0) });
