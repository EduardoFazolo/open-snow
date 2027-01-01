// The lines along which snow is driven and trodden down (town/ways.bin, made by tools/resort/ways.mjs), sorted into squares so that the ground only
// asks for the few near it. Numbers only, no three.js. In the file: how many pieces lie in each square, one byte a square, then the pieces, six bytes each.
// On the chip they get no map of their own, the ground reads as many as it may already: they lie in the same as the lanes of the runs (lanes_8m.f32), see `boxed`.
export const CELL = 64, // metres a square
  ROOM = 8, // so far beyond its square a piece is kept: wider than half a road and its edge
  FINE = 2047 / (CELL + 2 * ROOM), // steps a metre
  TILE = 16, // metres a tile of the short lists the graphics chip reads, see `tiled`
  REACH = 3.3, // metres beside a piece that it still changes: its bank and the snow thrown there (street.js)
  // What a piece can be: how many pairs of wheel ways (0: people walk), how wide the road is, and what keeps it: 0 snow lies on it, 1 plough and salt keep it bare. The ground works all of it out of the number
  // (street.js): a table there is slow. Bare roads with two pairs have a white line in the middle. The second kind is a pavement of stone setts, swept clear; where it crosses a bare road it is a zebra crossing.
  // YARD: bare asphalt beside the lanes, with square ends (parking bays, a bus stop, a forecourt); PAINT: one white line on it; TARRED: a swept path of old asphalt. They come from tools/resort/measured.mjs.
  YARD = 3, PAINT = 5, TARRED = 8,
  KINDS = [[0, 2, 0], [0, 2.5, 1], [1, 3, 0], [0, 5.5, 2], [1, 4, 0], [0, 0.12, 4], [2, 5, 0], [2, 6, 0], [0, 2.5, 3], ...[4, 5.5, 7].map(w => [1, w, 1]), ...[5.5, 6.5, 7.5, 8.5].map(w => [2, w, 1])];
const size = m => [Math.ceil((m.width * m.step) / CELL), Math.ceil((m.height * m.step) / CELL)];

const kindOf = (pairs, wide, bare) => KINDS.reduce((best, [p, m, b], i) => (p !== pairs || b !== bare ? best : best < 0 || Math.abs(m - wide) - (bare ? 0 : 1e-6) < Math.abs(KINDS[best][1] - wide) ? i : best), -1); // half way: the wider one on snow
/** segments: [x, z, x, z, pairs, width in metres, what keeps it: the third number in KINDS] */
export function pack(segments, meta) {
  const [w, h] = size(meta), cells = Array.from({ length: w * h }, () => []);
  for (const [ax, az, bx, bz, pairs, wide, bare = 0] of segments) {
    const kind = kindOf(pairs, wide, bare);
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
      if (bare === 1 && !pairs) { const L = Math.hypot(...d); (t0 = Math.ceil(t0 * L - 1e-6) / L), t1 < 1 && (t1 = Math.floor(t1 * L) / L); } // the stripes of a crossing are counted from its beginning: cut at whole metres they go on in the next square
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
  return i >= 0 && j >= 0 && i < w && j < h && map.ways[j * w + i] % 256 > 0;
}
const deep = { bare: -99, way: -99, stone: -99, path: -99 };
/** How deep x, z lies inside a road or yard that is kept bare (`bare`), inside a pavement or swept path (`stone`), inside a trodden path (`path`) and inside anything driven or walked (`way`): metres from the edge, below 0 beside it (no more than ROOM away; else -99). A shared object. */
export function inside(map, meta, x, z) {
  deep.bare = deep.way = deep.stone = deep.path = -99;
  const [w, h] = size(meta), i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL);
  if (i < 0 || j < 0 || i >= w || j >= h) return deep;
  const { ways } = map, head = ways[j * w + i], many = head % 256, first = 2 * Math.ceil((w * h) / 2) + 2 * Math.floor(head / 256);
  const px = x - meta.west - i * CELL + ROOM, pz = z - meta.north - j * CELL + ROOM;
  for (let k = 0; k < many; k++) {
    const a = ways[first + 2 * k], b = ways[first + 2 * k + 1], kind = (a >> 22) | ((b >> 22) << 2);
    const ax = (a & 2047) / FINE, az = ((a >> 11) & 2047) / FINE, dx = (b & 2047) / FINE - ax, dz = ((b >> 11) & 2047) / FINE - az, l = dx * dx + dz * dz;
    if (l < 4e-4 || kind === PAINT) continue;
    const t = Math.min(Math.max(((px - ax) * dx + (pz - az) * dz) / l, 0), 1);
    let d = KINDS[kind][1] / 2 - Math.hypot(px - ax - t * dx, pz - az - t * dz);
    if (kind === YARD) { const L = Math.sqrt(l), v = ((px - ax) * dx + (pz - az) * dz) / L; d = Math.min(KINDS[kind][1] / 2 - Math.abs((px - ax) * dz - (pz - az) * dx) / L, v, L - v); } // square ends
    if (d > deep.way) deep.way = d;
    if (kind === 0) deep.path = Math.max(deep.path, d);
    else if (kind === 1 || kind === TARRED) deep.stone = Math.max(deep.stone, d);
    else if (KINDS[kind][2] && d > deep.bare) deep.bare = d;
  }
  return deep;
}
/** Does the plough leave a heap here? Beside a street it keeps for wheels, its foot at most half a metre in; never where people walk, never out in snow nobody clears. A bare road has its banks instead (src/resort/banks.js). */
export function heaps(map, meta, x, z) {
  const { bare, way, stone, path } = inside(map, meta, x, z);
  return bare < -5 && way > Math.max(path, stone) && way < 0.5 && way > -2.6 && Math.max(path, stone) < -0.8;
}
/** How much of a place is street, 0..1: 1 on bare asphalt and swept stone, 0.75 on snow pressed firm, fading out over three metres beside it. No drift of the wind lies there (src/wobble/). The same in both languages. */
export function firm(map, meta, x, z) {
  const { way, bare, stone } = inside(map, meta, x, z), s = d => { const t = Math.min(Math.max((d + 3) / 3.3, 0), 1); return t * t * (3 - 2 * t); };
  return Math.max(0.75 * s(way), s(bare), s(stone));
}
/** The same for the ground, which asks at every point near the eye: 191 pieces lie in the fullest square, and to go through all of them cost a village 3 pictures a second. So it reads the short lists of `boxed`, two pieces a tile.
 *  tiles: where these begin. */
/** Where a point finds its short list: after it `o` is the place, `first` the first piece and `many` how many there are. none: what to do in a square without ways. */
export const shortList = none => `let c = floor(q / ${CELL}.0); let k = u32(c.y) * across + u32(c.x); let ka = tiles + k / 2u; let begin = u32(textureLoad(lanes, vec2<u32>(ka % row, ka / row), 0)[k & 1u]); if (begin == 0u) { ${none} }
  let t = min(vec2<u32>((q - c * ${CELL}.0) / ${TILE}.0), vec2<u32>(${CELL / TILE - 1}u)); let n = t.y * ${CELL / TILE}u + t.x; let na = begin + n / 2u; let head = u32(textureLoad(lanes, vec2<u32>(na % row, na / row), 0)[n & 1u]); let many = head & 255u;
  let o = q - c * ${CELL}.0 + ${ROOM}.0; let first = begin + ${(CELL / TILE) ** 2 / 2}u + (head >> 8u);`;
export const firmCode = `fn wayFirm(p: vec2<f32>, area: vec4<f32>, lanes: texture_2d<f32>, tiles: u32) -> f32 {
  let q = p - area.xy; if (q.x < 0.0 || q.y < 0.0 || q.x >= area.z || q.y >= area.w) { return 0.0; } let across = u32(ceil(area.z / ${CELL}.0)); let row = textureDimensions(lanes).x;
  ${shortList('return 0.0;')} var out = 0.0;
  for (var i = 0u; i < many; i++) {
    let e = vec2<u32>(textureLoad(lanes, vec2<u32>((first + i) % row, (first + i) / row), 0).xy); let at = vec4<f32>(vec4<u32>(e.x, e.x >> 11u, e.y, e.y >> 11u) & vec4<u32>(2047u)) / ${FINE}; let kind = (e.x >> 22u) | ((e.y >> 22u) << 2u); if (kind == ${PAINT}u) { continue; }
    let ab = at.zw - at.xy; let l = dot(ab, ab); let d = o - at.xy;
    let deep = 0.5 * wayWide(kind) - length(d - ab * clamp(dot(d, ab) / l, 0.0, 1.0)); out = max(out, smoothstep(-3.0, 0.3, deep) * select(0.75, 1.0, kind == 1u || kind == 3u || kind > 7u)); }
  return out;
}
fn wayWide(kind: u32) -> f32 { var w = array<f32, ${KINDS.length}>(${KINDS.map(k => k[1].toFixed(2))}); return w[min(kind, ${KINDS.length - 1}u)]; }`;
/** The short lists the chip reads: for every tile of TILE metres only the pieces that reach into it with their own width and the REACH metres beside it, for beyond them they count for nothing. In the order they had.
 *  (Tiles of 8 m: one piece in place of two, 1.4 MB more, not faster.)
 *  Texels of two numbers: for every square where its lists begin (0: no ways; `base`: where all of this will lie), then square by square its tiles (256 times which piece is their first, and how many) and after them the pieces, as in `under`. */
export function tiled({ ways }, meta, base) {
  const [w, h] = size(meta), pieces = 2 * Math.ceil((w * h) / 2), PER = CELL / TILE, half = TILE / 2, ALL = PER * PER, many = new Uint32Array(ALL), next = new Uint32Array(ALL), hits = new Uint32Array(255 * ALL), tile = v => Math.min(Math.max(Math.floor(v / TILE), 0), PER - 1);
  let out = new Float32Array(1 << 19), end = 2 * Math.ceil((w * h) / 2);
  const room = n => { if (n > out.length) { const more = new Float32Array(2 * n); more.set(out), (out = more); } };
  room(end);
  for (let cell = 0; cell < w * h; cell++) {
    const count = ways[cell] % 256, begin = pieces + 2 * Math.floor(ways[cell] / 256);
    if (!count) continue;
    let n = 0;
    many.fill(0);
    for (let k = 0; k < count; k++) {
      const a = ways[begin + 2 * k], b = ways[begin + 2 * k + 1], kind = (a >> 22) | ((b >> 22) << 2), ax = (a & 2047) / FINE - ROOM, az = ((a >> 11) & 2047) / FINE - ROOM, dx = (b & 2047) / FINE - ROOM - ax, dz = ((b >> 11) & 2047) / FINE - ROOM - az, l = dx * dx + dz * dz;
      if (l < 4e-4) continue;
      // Which tiles does it reach? Those whose middle lies no further from its line, and beyond its ends, than it counts and the tile is wide that way. Two centimetres more: the chip rounds otherwise.
      const far = KINDS[kind][1] / 2 + REACH + 0.02, L = Math.sqrt(l), ux = dx / L, uz = dz / L, most = far + half * (Math.abs(ux) + Math.abs(uz)), i0 = tile(Math.min(ax, ax + dx) - far), i1 = tile(Math.max(ax, ax + dx) + far), j1 = tile(Math.max(az, az + dz) + far);
      for (let j = tile(Math.min(az, az + dz) - far); j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * TILE - ax, z = (j + 0.5) * TILE - az, on = x * ux + z * uz;
        if (Math.abs(x * uz - z * ux) <= most && on >= -most && on <= L + most) (hits[n++] = k * ALL + j * PER + i), many[j * PER + i]++;
      }
    }
    room(end + ALL + 2 * n);
    out[cell] = base + end / 2;
    for (let t = 0, first = 0; t < ALL; t++) (out[end + t] = first * 256 + many[t]), (next[t] = end + ALL + 2 * first), (first += many[t]);
    for (let q = 0; q < n; q++) { const t = hits[q] % ALL, from = begin + 2 * ((hits[q] - t) / ALL); (out[next[t]++] = ways[from]), (out[next[t]++] = ways[from + 1]); }
    end += ALL + 2 * n;
  }
  return out.subarray(0, end);
}
/** lanes: the bytes of lanes_8m.f32, bytes: those of town/ways.bin. Gives { lanes, ways }. lanes: for every 8 m the way to the middle of the lane and along it; ways: the squares (256 times which piece is
 *  their first, and how many), then from an even place on the pieces. All are whole numbers below 2^24, which these floats hold exactly. Without a file only empty squares. */
export function under(lanes, bytes, meta) {
  const [w, h] = size(meta), n = w * h, first = 2 * Math.ceil(n / 2), from = new Uint8Array(bytes ?? n), many = (from.length - n) / 6, row = 2 * (meta.width >> 2);
  if (many % 1) throw Error('the ways do not fit this map');
  const ways = new Float32Array(Math.ceil((first + 2 * many) / row) * row);
  let at = 0;
  for (let i = 0; i < n; i++) (ways[i] = at * 256 + from[i]), (at += from[i]);
  if (at !== many) throw Error('the ways do not fit this map');
  for (let i = 0; i < 2 * many; i++) { const o = n + 3 * i; ways[first + i] = from[o] | (from[o + 1] << 8) | (from[o + 2] << 16); }
  return { lanes: new Float32Array(lanes), ways };
}
/** The same for the graphics chip: the ways first, below them only the box of the map that holds runs, with a border of nothing round it: half the memory, every number the same.
 *  A cell i, j of the map lies at i - x, j - z + rows. Under the ways lie their short lists (`tiled`), from number `tiles` on, two numbers each. */
export function boxed(map, meta) {
  const { lanes, ways } = map, w = meta.width >> 2, h = meta.height >> 2, any = i => lanes[2 * i] !== 999 || lanes[2 * i + 1] !== 0;
  let x0 = w, x1 = 0, z0 = h, z1 = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (any(j * w + i)) (x0 = Math.min(x0, i)), (x1 = Math.max(x1, i)), (z0 = Math.min(z0, j)), (z1 = j);
  if (x1 < x0) (x0 = x1 = z0 = z1 = 0);
  (x0 = Math.max(x0 - 1, 0)), (z0 = Math.max(z0 - 1, 0)), (x1 = Math.min(x1 + 1, w - 1)), (z1 = Math.min(z1 + 1, h - 1));
  const width = x1 - x0 + 1, tiles = ways.length / 2, short = tiled(map, meta, tiles), rows = Math.ceil((tiles + short.length / 2) / width), height = rows + z1 - z0 + 1, data = new Float32Array(2 * width * height);
  data.set(ways), data.set(short, ways.length);
  for (let j = z0; j <= z1; j++) data.set(lanes.subarray(2 * (j * w + x0), 2 * (j * w + x1 + 1)), 2 * (rows + j - z0) * width);
  return { data, width, height, x: x0, z: z0, rows, tiles };
}
/** Is any pavement in the square x, z lies in, or within ROOM metres of it? A function that has looked once. */
export function pavements({ ways }, meta) {
  const [w, h] = size(meta), first = 2 * Math.ceil((w * h) / 2), has = new Set();
  for (let i = 0; i < w * h; i++) for (let head = ways[i], k = head % 256, at = first + 2 * Math.floor(head / 256); k--; at += 2) { const kind = (ways[at] >> 22) | ((ways[at + 1] >> 22) << 2); if (kind === 1 || kind === TARRED) { has.add(i); break; } }
  return (x, z) => { const i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL); return i >= 0 && j >= 0 && i < w && j < h && has.has(j * w + i); };
}
const behind = (bare, path) => (bare < -7 ? -99 : bare > -0.2 ? Math.min(path, -1) : path);
/** How deep a place lies in the path people trod behind the bank of a bare road, in metres, below 0 beside it; -99 far from any such road. */
export function trodden(map, meta, x, z) {
  const { bare, path } = inside(map, meta, x, z);
  return behind(bare, path);
}
/** What the ground is asked about pavements (`paved`: the `stone` of `inside`, -99 far from any) and trodden paths (`trod`: `trodden`), for whoever asks a million times at the start (src/people/street.js).
 *  The same numbers to the last digit: a square is unpacked when somebody comes into it, and for every tile of 8 m only the pieces are kept that could be the deepest somewhere in it, one or two instead of all. */
export function walks({ ways }, meta) {
  const [w, h] = size(meta), SIDE = 8, ROW = CELL / SIDE, REACH = SIDE * Math.SQRT1_2 + 1e-3, squares = new Map(), MOST = 24, N = 7, nothing = new Float64Array(0);
  let px = 0, pz = 0;
  /** The deepest of these pieces at x, z: seven numbers each; as in `inside`, but the slow exact length is only taken where the piece can still win. */
  const deepest = (s, x, z, from = 0, to = s.length) => {
    let best = -99;
    for (let k = from; k < to; k += N) {
      const u = x - s[k], v = z - s[k + 1], dx = s[k + 2], dz = s[k + 3], l = s[k + 4], half = s[k + 5];
      let d;
      if (s[k + 6]) { const L = Math.sqrt(l), on = (u * dx + v * dz) / L; d = Math.min(half - Math.abs(u * dz - v * dx) / L, on, L - on); }
      else {
        const t = Math.min(Math.max((u * dx + v * dz) / l, 0), 1), a = u - t * dx, b = v - t * dz, r = half - best + 1e-6;
        if (r <= 0 || a * a + b * b > r * r) continue;
        d = half - Math.hypot(a, b);
      }
      if (d > best) best = d;
    }
    return best;
  };
  const unpack = cell => {
    const head = ways[cell], first = 2 * Math.ceil((w * h) / 2) + 2 * Math.floor(head / 256), stone = [], path = [], bare = [];
    for (let k = 0; k < head % 256; k++) {
      const a = ways[first + 2 * k], b = ways[first + 2 * k + 1], kind = (a >> 22) | ((b >> 22) << 2), ax = (a & 2047) / FINE, az = ((a >> 11) & 2047) / FINE, dx = (b & 2047) / FINE - ax, dz = ((b >> 11) & 2047) / FINE - az, l = dx * dx + dz * dz;
      if (l < 4e-4 || kind === PAINT) continue;
      (kind === 0 ? path : kind === 1 || kind === TARRED ? stone : KINDS[kind][2] ? bare : null)?.push(ax, az, dx, dz, l, KINDS[kind][1] / 2, +(kind === YARD));
    }
    return { all: [stone, path, bare], tiles: [] };
  };
  const few = (s, x, z) => { // one step further on no depth changes by more than that step
    if (!s.length) return nothing;
    const least = deepest(s, x, z) - 2 * REACH, out = [];
    for (let k = 0; k < s.length; k += N) if (deepest(s, x, z, k, k + N) >= least) for (let q = k; q < k + N; q++) out.push(s[q]);
    return Float64Array.from(out);
  };
  /** The pieces of one kind round x, z: 0 pavements, 1 paths, 2 bare roads. px, pz: where that lies in its square. */
  const at = (kind, x, z) => {
    const i = Math.floor((x - meta.west) / CELL), j = Math.floor((z - meta.north) / CELL);
    if (i < 0 || j < 0 || i >= w || j >= h) return null;
    (px = x - meta.west - i * CELL + ROOM), (pz = z - meta.north - j * CELL + ROOM);
    const cell = j * w + i;
    let s = squares.get(cell);
    if (!s) { if (squares.size >= MOST) squares.clear(); squares.set(cell, (s = unpack(cell))); } // who asks goes along a street: a few squares are enough, all of them would keep 17 MB for good
    const u = Math.min(Math.floor((px - ROOM) / SIDE), ROW - 1), v = Math.min(Math.floor((pz - ROOM) / SIDE), ROW - 1);
    return (s.tiles[3 * (v * ROW + u) + kind] ??= few(s.all[kind], ROOM + (u + 0.5) * SIDE, ROOM + (v + 0.5) * SIDE));
  };
  return {
    paved: (x, z) => { const t = at(0, x, z); return t ? deepest(t, px, pz) : -99; },
    trod: (x, z) => { const t = at(2, x, z), bare = t ? deepest(t, px, pz) : -99; return bare < -7 ? -99 : behind(bare, deepest(at(1, x, z), px, pz)); },
  };
}
