// The land as lines of equal height, as on a paper map: heights on a square grid in, one small SVG out (tools/site/front.mjs). No page and no file in it: tests/lines.test.js.
/** heights: n x n metres, row by row. step: metres from line to line; bold: every so many metres a stronger one. The picture is 2000 x 2000. */
export function lines(heights, n, { step = 50, bold = 250 } = {}) {
  const soft = blur(heights, n),
    at = (i, j) => soft[j * n + i],
    k = 2000 / (n - 1),
    [low, top] = heights.reduce(([a, b], h) => [Math.min(a, h), Math.max(b, h)], [Infinity, -Infinity]),
    thin = [],
    thick = [];
  for (let h = Math.ceil(low / step) * step; h < top; h += step) {
    const d = trace(at, n, h + 0.013).map(p => write(slim(p, 0.7 / k).map(([x, y]) => [x * k, y * k]))).join(''); // prettier-ignore
    if (d) (h % bold ? thin : thick).push(d);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000" fill="none" stroke="#4b86bd" stroke-linejoin="round"><path stroke-width="1.3" d="${thin.join('')}"/><path stroke-width="2.8" d="${thick.join('')}"/></svg>`;
}
/** The corners of the grid are no corners of the land. */
function blur(h, n) {
  const at = (i, j) => h[Math.min(Math.max(j, 0), n - 1) * n + Math.min(Math.max(i, 0), n - 1)], K = [1, 2, 1]; // prettier-ignore
  return h.map((_, q) => { const i = q % n, j = Math.floor(q / n); let s = 0; for (const u of [0, 1, 2]) for (const v of [0, 1, 2]) s += (K[u] * K[v] * at(i + u - 1, j + v - 1)) / 16; return s; }); // prettier-ignore
}
/** Every line at this height, as a row of points: each cell is crossed from edge to edge, and pieces that meet are joined. */
export function trace(at, n, h) {
  const next = new Map(), // from an edge of the grid to the next one, the higher land always on the same side
    cut = (a, b) => (h - a) / (b - a),
    spot = e => { const i = e >> 1, x = i % n, y = Math.floor(i / n); return e & 1 ? [x, y + cut(at(x, y), at(x, y + 1))] : [x + cut(at(x, y), at(x + 1, y)), y]; }; // prettier-ignore
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const c = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)].map(v => v > h),
        e = [(j * n + i) * 2, (j * n + i + 1) * 2 + 1, ((j + 1) * n + i) * 2, (j * n + i) * 2 + 1], // top, right, bottom, left
        from = [0, 1, 2, 3].filter(q => c[q] && !c[(q + 1) % 4]), to = [0, 1, 2, 3].filter(q => !c[q] && c[(q + 1) % 4]); // prettier-ignore
      // Two corners across that are both high: the lines run round each of them.
      for (const q of from) next.set(e[q], e[to.length > 1 ? (q + 3) % 4 : to[0]]);
    }
  const out = [], ends = new Set(next.values()), starts = [...next.keys()].filter(e => !ends.has(e)); // prettier-ignore
  for (const start of [...starts, ...next.keys()]) {
    if (!next.has(start)) continue;
    const row = [spot(start)];
    for (let e = start, to; (to = next.get(e)) !== undefined; e = to) next.delete(e), row.push(spot(to));
    if (row.length > 6) out.push(row);
  }
  return out;
}
/** Fewer points, none of them further off than `off`. */
export function slim(row, off) {
  const keep = new Set([0, row.length - 1]), todo = [[0, row.length - 1]]; // prettier-ignore
  while (todo.length) {
    const [a, b] = todo.pop(), [x, y] = row[a], u = row[b][0] - x, v = row[b][1] - y, L = Math.hypot(u, v); // prettier-ignore
    let far = off, at = -1; // prettier-ignore
    for (let i = a + 1; i < b; i++) {
      const p = row[i][0] - x, q = row[i][1] - y, d = L > 1e-6 ? Math.abs(p * v - q * u) / L : Math.hypot(p, q); // prettier-ignore
      if (d > far) (far = d), (at = i);
    }
    if (at > 0) keep.add(at), todo.push([a, at], [at, b]);
  }
  return row.filter((_, i) => keep.has(i));
}
function write(row) {
  let [x, y] = row[0].map(Math.round), out = `M${x} ${y}l`; // prettier-ignore
  row.slice(1).forEach(([a, b], i) => {
    const u = Math.round(a) - x, v = Math.round(b) - y; // prettier-ignore
    if (!u && !v) return;
    out += `${i && u >= 0 ? ' ' : ''}${u}${v < 0 ? '' : ' '}${v}`;
    x += u;
    y += v;
  });
  return out;
}
