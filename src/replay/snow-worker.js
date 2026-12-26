// Works out the marks of earlier riders for snow-ahead.js, one row of squares at a time and every so many rows.
import { Piece } from './snow-piece.js';
import { SnowPaths } from './snow-paths.js';

let access;
export function work({ id, piece, i0, i1, j0, j1, use, things, lifts, first, step }, post) {
  const paths = new SnowPaths(new Piece(piece), piece.lanes, lifts);
  access = paths.access = lifts ? paths.access : access;
  paths.setFences(things);
  for (let j = first; j <= j1; j += step) {
    const row = [];
    for (let i = i0; i <= i1; i++) {
      const until = use[(j - j0) * (i1 - i0 + 1) + i - i0],
        strokes = until !== until ? null : paths.strokes(i, j, until),
        ends = strokes && new Uint32Array(strokes.length);
      if (!strokes) continue; // nobody asked for this one
      let size = 0;
      strokes.forEach((s, k) => (ends[k] = size += s.length));
      const data = new Float32Array(size);
      strokes.forEach((s, k) => data.set(s, ends[k] - s.length));
      row.push({ key: j * 65536 + i, until, ends, data });
    }
    post(
      { id, row, last: j + step > j1 },
      row.flatMap(s => [s.data.buffer, s.ends.buffer]),
    );
  }
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = ({ data }) => work(data, postMessage);
