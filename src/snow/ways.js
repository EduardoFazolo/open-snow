// The lines along which snow is driven and trodden down (public/resort/ways.bin, made by tools/resort/ways.mjs), sorted into squares so that the ground only
// asks for the few near it. Numbers only, no three.js. In the file: how many pieces lie in each square, one byte a square, then the pieces, six bytes each.
// They get no map of their own, the ground reads as many as it may already: they lie in extra rows below the lanes of the runs (lanes_8m.f32), see `under`.
export const CELL = 64, // metres a square
  ROOM = 8, // so far beyond its square a piece is kept: wider than half a road and its edge
  FINE = 2047 / (CELL + 2 * ROOM), // steps a metre
  // What a piece can be: how many pairs of wheel ways (0: people walk) and how wide the road is. The ground works both out of the number (street.js): a table there is slow.
  KINDS = [[0, 2], ...[2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6].map(w => [1, w]), ...[5, 5.5, 6, 6.5, 7].map(w => [2, w])];
const size = m => [Math.ceil((m.width * m.step) / CELL), Math.ceil((m.height * m.step) / CELL)];

/** segments: [x, z, x, z, pairs, width in metres] */
export function pack(segments, meta) {
  const [w, h] = size(meta), cells = Array.from({ length: w * h }, () => []);
  for (const [ax, az, bx, bz, pairs, wide] of segments) {
    let kind = 0;
    KINDS.forEach(([p, m], i) => { if (p === pairs && (KINDS[kind][0] !== p || Math.abs(m - wide) < Math.abs(KINDS[kind][1] - wide))) kind = i; });
    const a = [ax - meta.west, az - meta.north], d = [bx - ax, bz - az], cell = (pick, k) => [0, 1].map(i => Math.floor((pick(a[i], a[i] + d[i]) + k) / CELL)), [i0, j0] = cell(Math.min, -ROOM), [i1, j1] = cell(Math.max, ROOM);
    for (let j = Math.max(j0, 0); j <= Math.min(j1, h - 1); j++) for (let i = Math.max(i0, 0); i <= Math.min(i1, w - 1); i++) {
      // Cut to the square and its room.
      const o = [i * CELL - ROOM, j * CELL - ROOM];
      let t0 = 0, t1 = 1;
      for (const k of [0, 1]) {
        const p = a[k] - o[k], q = CELL + 2 * ROOM, s = -p / d[k], e = (q - p) / d[k];
        if (Math.abs(d[k]) > 1e-9) (t0 = Math.max(t0, Math.min(s, e))), (t1 = Math.min(t1, Math.max(s, e)));
        else if (p < 0 || p > q) t1 = -1;
      }
      if (t1 - t0 < 1e-6) continue;
      const at = (t, k) => Math.min(Math.max(Math.round((a[k] + t * d[k] - o[k]) * FINE), 0), 2047);
      cells[j * w + i].push([at(t0, 0) + 2048 * at(t0, 1) + 4194304 * (kind & 3), at(t1, 0) + 2048 * at(t1, 1) + 4194304 * (kind >> 2)]);
    }
  }
  const all = cells.flat(2), out = new Uint8Array(w * h + 3 * all.length);
  cells.forEach((c, i) => { if (c.length > 255) throw Error('too many ways in one square'); out[i] = c.length; });
  all.forEach((v, i) => { for (let k = 0; k < 3; k++) out[w * h + 3 * i + k] = v >> (8 * k); });
  return out;
}
/** Do any ways run through the square x, z lies in, or within ROOM metres of it? map: what `under` made. */
export function crossed(map, meta, x, z) {
  const [w, h] = size(meta), i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL);
  return i >= 0 && j >= 0 && i < w && j < h && map[2 * (meta.width >> 2) * (meta.height >> 2) + j * w + i] % 256 > 0;
}
/** lanes: the bytes of lanes_8m.f32, given away. Comes back with the ways in extra rows below: the squares, two a point (256 times which piece is their first, and
 *  how many), then the pieces. All are whole numbers below 2^24, which these floats hold exactly. Without a file only empty squares. */
export function under(lanes, bytes, meta) {
  const [w, h] = size(meta), n = w * h, row = meta.width >> 2, top = row * (meta.height >> 2), first = Math.ceil(n / 2), from = new Uint8Array(bytes ?? n), many = (from.length - n) / 6,
    rows = Math.ceil((first + many) / row), long = 8 * (top + rows * row), out = new Float32Array(lanes.transfer?.(long) ?? long);
  if (!lanes.transfer) out.set(new Float32Array(lanes));
  let at = 0;
  for (let i = 0; i < n; i++) (out[2 * top + i] = at * 256 + from[i]), (at += from[i]);
  if (at !== many) throw Error('the ways do not fit this map');
  for (let i = 0; i < 2 * many; i++) { const o = n + 3 * i; out[2 * (top + first) + i] = from[o] | (from[o + 1] << 8) | (from[o + 2] << 16); }
  return out;
}
