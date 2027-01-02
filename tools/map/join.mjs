// The squares of a fast map (public/maps/<id>/t/, some 900 to 1800 of them) put together into a few hundred files, for a server that only takes so many: tools/publish.mjs does it on the way out.
// Here on the disk and in the release they stay single, so nothing has to be baked or sent again. site/map/lots.js takes them apart.
// One file: how long each of its squares is (4 bytes each), then the squares one behind the other, as they were. The first parcels (tall.bin, wide.bin) say how many squares each file holds, `lots`, in the
// order of their `index`: some hundred bytes more, and no list to wait for.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

export const MOST = 285; // files of squares for one mountain

/** How far along a winding line over the land, that never jumps (Hilbert's), a square lies: whoever stands close together on it lies close together on the land, and four quarters of a square are never parted. */
export function along(x, z) {
  let d = 0;
  for (let s = 4096; s; s >>= 1) {
    const a = x & s ? 1 : 0, b = z & s ? 1 : 0; // prettier-ignore
    d += s * s * ((3 * a) ^ b);
    if (!b) [x, z] = a ? [8191 - z, 8191 - x] : [z, x];
  }
  return d;
}
/** What somebody asks for who looks round this mountain: lists of squares ("level/x/y"), one for each visit to a place. The page itself says it (eye.js, tiles.js), on a phone and on a computer by turns: from far
 *  over a run, a lift, a village or a summit, then nearer and nearer, a little to the side and turned. What the first parcel has brought is not asked for again, but by every third, who has been here so long that the
 *  page has let go of it (#tidy in tiles.js). `turn`: other visits of the same kind. */
export async function looks({ runs = [], lifts = [], places = [], peaks = [], view, tall }, index, brought, { many = 800, turn = 0 } = {}) {
  globalThis.Worker ??= class { postMessage() {} terminate() {} }; // prettier-ignore
  globalThis.location ??= { href: 'http://localhost/' };
  const [{ Eye }, { Tiles }] = await Promise.all([import('../../site/map/eye.js'), import('../../site/map/tiles.js')]),
    tiles = new Tiles({}, 'maps/', index, { most: 1e9, many: 0 }),
    eyes = [[390, 844, 1.35], [1440, 900, 1.45]].map(([w, h, fine]) => { const e = new Eye({ addEventListener() {}, style: {} }, () => e.ground ?? 0, [-1e6, -1e6, 1e6, 1e6]); e.size(w, h); return { e, dot: e.h * 2, fine }; }), // prettier-ignore
    spots = [[...runs, ...lifts].flatMap(r => (r.pts ?? []).filter((_, i, all) => i % Math.ceil(all.length / 4) === 0)), ...[peaks, places].map(l => l.map(p => [p.x, p.y, p.z]))].filter(l => l.length), // runs half of the time, summits and villages a quarter each
    home = [{ ...view, ...tall }, view], // where everybody begins
    way = [[6000, 0, 0], [2600, 0, 0], [1100, 0.1, 0.4], [1100, 0.5, 0.9], [500, 0.3, 0.9]], // how far, how far to the side, how far turned
    out = [],
    look = (e, dot, fine, had, got, late) => {
      tiles.choose({ x: e.x, y: e.y, z: e.z, planes: e.planes, dot: (2 * e.t) / dot, fine }, 0);
      for (const t of tiles.all.values()) if (t.used === tiles.clock && (!had.has(t.key) || (late && t.l > 3))) got.add(t.key);
    };
  for (const t of tiles.all.values()) t.state = 2;
  for (let i = 0; i < many && spots.length; i++) {
    const k = (i * 0.618034 + turn) % 1, // steps of the golden ratio reach everything evenly, and the same every time
      kind = spots[[0, 0, 1, 1, 0, 0, 2, 2][i % 8] % spots.length],
      [x, y, z] = kind[Math.floor(k * kind.length)],
      { e, dot, fine } = eyes[i % 2];
    e.ground = y;
    const got = new Set();
    for (const [d, aside, turned] of way) {
      const a = i * 2.4 + turn + turned, off = aside * d; // prettier-ignore
      e.set({ x: x + Math.cos(i) * off, z: z + Math.sin(i) * off, d: d * (1 + k / 3), a });
      e.update(0);
      look(e, dot, fine, brought[i % 2], got, i % 6 > 3);
    }
    if (i < many / 40 && home[i % 2]) {
      e.set({ ...home[i % 2], a: (home[i % 2].a ?? 0) + (k - 0.5) * 0.6 }); // and turns it a little
      e.update(0);
      look(e, dot, fine, brought[i % 2], got);
    }
    out.push([...got]);
  }
  return out;
}
/**
 * Which squares lie together in a file: those that the same views ask for. It begins with every square by itself and always joins the two neighbours that cost all views together the fewest bytes nobody wanted,
 * until `most` files are left. squares: [level, x, y, bytes]; views: lists of places in `squares`. Gives lists of places in `squares`.
 */
export function lots(squares, views, { most = MOST, large = 5e5 } = {}) {
  const words = Math.ceil(views.length / 32),
    at = new Map(squares.map(([l, x, y], i) => [`${l}/${x}/${y}`, i])),
    lot = squares.map((q, i) => ({ list: [i], size: q[3], seen: new Uint32Array(words), near: new Set() }));
  views.forEach((v, k) => v.forEach(i => (lot[i].seen[k >> 5] |= 1 << (k & 31))));
  squares.forEach(([l, x, y], i) => {
    for (const k of [`${l}/${x + 1}/${y}`, `${l}/${x}/${y + 1}`, `${l}/${x + 1}/${y + 1}`, `${l}/${x - 1}/${y + 1}`, `${l - 1}/${x >> 1}/${y >> 1}`]) {
      const j = at.get(k);
      if (j !== undefined) lot[i].near.add(j), lot[j].near.add(i);
    }
  });
  const ones = v => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; }, // prettier-ignore
    price = (a, b) => {
      let alone = 0, other = 0; // prettier-ignore
      for (let k = 0; k < words; k++) (alone += ones(a.seen[k] & ~b.seen[k])), (other += ones(b.seen[k] & ~a.seen[k]));
      return alone * b.size + other * a.size + a.size + b.size; // as if each were asked for once more by itself: nobody looks everywhere, and where nobody looks the small ones go together first
    },
    pairs = new Map(), // "i j": what it costs to join them
    weigh = (i, j) => { if (i > j) [i, j] = [j, i]; const a = lot[i], b = lot[j]; a.size + b.size > large ? pairs.delete(i * 65536 + j) : pairs.set(i * 65536 + j, price(a, b)); }; // prettier-ignore
  lot.forEach((a, i) => a.near.forEach(j => i < j && weigh(i, j)));
  for (let left = squares.length; left > most && pairs.size; left--) {
    let best = null, least = Infinity; // prettier-ignore
    for (const [k, p] of pairs) if (p < least) (least = p), (best = k);
    const i = best >> 16, j = best & 65535, a = lot[i], b = lot[j]; // prettier-ignore
    for (const n of b.near) pairs.delete(n < j ? n * 65536 + j : j * 65536 + n), lot[n].near.delete(j), n !== i && (a.near.add(n), lot[n].near.add(i));
    a.list.push(...b.list);
    a.size += b.size;
    for (let k = 0; k < words; k++) a.seen[k] |= b.seen[k];
    lot[j] = null;
    for (const n of a.near) weigh(i, n);
  }
  const line = i => squares[i][0] * 1e9 + along(squares[i][1], squares[i][2]),
    asked = squares.map(() => 0);
  for (const v of views) for (const i of v) asked[i]++;
  return lot.flatMap(a => (a ? [a.list.sort((a, b) => asked[b] - asked[a] || line(a) - line(b))] : [])).sort((a, b) => line(a[0]) - line(b[0])); // what is asked for most comes first over the line
}
const open = b => ({ head: JSON.parse(inflateRawSync(b.subarray(4, 4 + b.readUInt32LE(0)))), rest: b.subarray(4 + b.readUInt32LE(0)) });

/** The squares of the map in `from` as files in `to`/t/, and its first parcels, which say so. Gives how many files there are. */
export async function join(from, to, most = MOST) {
  const names = ['tall.bin', 'wide.bin'],
    parcels = names.map(n => open(readFileSync(path(from, n)))),
    brought = parcels.map(p => new Set(p.head.tiles.filter((_, i) => i % 2 === 0))),
    { index } = parcels[0].head,
    squares = [], bytes = [], place = new Map(); // prettier-ignore
  for (let i = 0; i < index.length; i += 5) {
    const [l, x, y] = index.slice(i, i + 3),
      b = readFileSync(path(from, `t/${l}/${x}_${y}.bin`));
    bytes.push(b);
    place.set(`${l}/${x}/${y}`, squares.push([l, x, y, b.length]) - 1);
  }
  const views = await looks(JSON.parse(readFileSync(path(from, 'map.json'), 'utf8')), index, brought),
    lot = lots(squares, views.map(v => v.map(k => place.get(k))), { most }), // prettier-ignore
    hash = createHash('sha1');
  mkdirSync(path(to, 't'), { recursive: true });
  for (const [k, list] of lot.entries()) {
    const sizes = Buffer.alloc(list.length * 4);
    list.forEach((i, n) => sizes.writeUInt32LE(bytes[i].length, n * 4));
    const all = Buffer.concat([sizes, ...list.map(i => bytes[i])]);
    hash.update(all);
    writeFileSync(path(to, `t/${k}.bin`), all);
  }
  const more = { stamp: hash.digest('hex').slice(0, 8), index: lot.flat().flatMap(i => index.slice(i * 5, i * 5 + 5)), lots: lot.map(l => l.length) };
  for (const [i, { head, rest }] of parcels.entries()) {
    const b = deflateRawSync(JSON.stringify({ ...head, ...more }), { level: 9 }),
      long = Buffer.alloc(4);
    long.writeUInt32LE(b.length);
    writeFileSync(path(to, names[i]), Buffer.concat([long, b, rest]));
  }
  return readdirSync(path(to, 't')).length;
}
