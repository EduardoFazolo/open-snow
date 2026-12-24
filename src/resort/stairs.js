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
  function finish(info) {
    function append(base, more) {
      const out = new base.constructor(base.length + more.length);
      out.set(base);
      out.set(more, base.length);
      return out;
    }
    return [append(v, extra), append(indices, faces), append(info, attributes)];
  }
  return { inset, finish };
}
