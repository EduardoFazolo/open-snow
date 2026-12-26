// Split only the render mesh. Each recessed core stays between two intact
// corners of a surveyed wall. Preserve the continuous bay UV on both wings.
export function stairWells(v, indices) {
  const extra = [],
    faces = [],
    attributes = [];
  function inset(a, bay, j, depth, metadata) {
    const x = v[a],
      z = v[a + 2],
      c = v[a + 5],
      s = -v[a + 3],
      length = v[a + 16];
    const left = j * bay,
      right = left + bay;
    function quad(u, d, end, out, kind, first = false) {
      const width = Math.hypot(end - u, out - d);
      const nx = (-s * (end - u) - c * (out - d)) / width,
        nz = (c * (end - u) - s * (out - d)) / width;
      const b = (v.length + extra.length) / 10;
      if (!first) faces.push(b, b + 1, b + 2, b, b + 2, b + 3);
      for (let i = 0; i < 4; i++) {
        const far = i === 1 || i === 2;
        const t = far ? end : u,
          h = far ? out : d,
          k = a + i * 10;
        const vertex = [
          x + c * t - s * h,
          v[k + 1],
          z + s * t + c * h,
          nx,
          0,
          nz,
          kind === 8 ? (far ? width : 0) : t,
          v[k + 7],
          kind,
          v[a + 9],
        ];
        if (first) v.set(vertex, k);
        else {
          extra.push(...vertex);
          attributes.push(...metadata);
        }
      }
    }
    quad(left, 0, left, -depth, 8);
    quad(left, -depth, right, -depth, 7);
    quad(right, -depth, right, 0, 8);
    quad(right, 0, length, 0, 0);
    quad(0, 0, left, 0, 0, true);
  }
  /** Openings in a wall: [{ from, to, lo, hi }], metres along it and heights in the world. What is left of it stays exactly where it was. */
  function open(a, holes, metadata) {
    const was = v.slice(a, a + 40),
      L = was[16];
    let first = true;
    const at = (t, y, i) => {
        // the corner i of the wall, moved to t metres along it and to this height
        const f = Math.min(Math.max(t / L, 0), 1),
          q = Array.from(was.subarray(i * 10, i * 10 + 10)),
          low = was[1],
          high = was[21],
          h = (y - low) / (high - low);
        q[0] = was[0] + (was[10] - was[0]) * f;
        q[1] = y;
        q[2] = was[2] + (was[12] - was[2]) * f;
        q[6] = t;
        q[7] = was[7] + (was[27] - was[7]) * h;
        return q;
      },
      piece = (t0, t1, lo, hi) => {
        if (t1 - t0 < 0.02 || hi - lo < 0.02) return;
        const four = [at(t0, lo, 0), at(t1, lo, 1), at(t1, hi, 2), at(t0, hi, 3)];
        if (first) v.set(four.flat(), a);
        else {
          const b = (v.length + extra.length) / 10;
          faces.push(b, b + 1, b + 2, b, b + 2, b + 3);
          for (const q of four) {
            extra.push(...q);
            attributes.push(...metadata);
          }
        }
        first = false;
      },
      [low, high] = [was[1], was[21]];
    let t = 0;
    for (const o of holes.toSorted((p, q) => p.from - q.from)) {
      const from = Math.max(o.from, t),
        to = Math.min(o.to, L);
      piece(t, from, low, high);
      piece(from, to, low, Math.min(Math.max(o.lo, low), high));
      piece(from, to, Math.max(Math.min(o.hi, high), low), high);
      t = Math.max(t, to);
    }
    piece(t, L, low, high);
  }
  function finish(info) {
    function append(base, more) {
      const out = new base.constructor(base.length + more.length);
      out.set(base);
      out.set(more, base.length);
      return out;
    }
    return [append(v, extra), append(indices, faces), append(info, attributes)];
  }
  return { inset, open, finish };
}
