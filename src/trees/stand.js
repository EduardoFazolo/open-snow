import { kinds } from './library.js';
/** From a plain list of trees to what Forest wants. trees: [{ x, z, kind, height, y = 0, width = 1, snow = 0.6, chance, closed = 0 }], kind is a name out of species.json.
    normal(x, z, out): which way the ground faces; flat if left out. */
export function standOf(trees, normal = (x, z, out) => out.set(0, 1, 0), size = 200) {
  const no = Object.fromEntries(kinds.map((k, i) => [k.name, i])),
    low = key => trees.reduce((m, t) => Math.min(m, t[key]), Infinity),
    west = low('x'), north = low('z'),
    key = t => Math.floor((t.z - north) / size) * 65536 + Math.floor((t.x - west) / size),
    list = [...trees].sort((a, b) => key(a) - key(b)), // the forest skips far blocks of 64 neighbours at once
    T = new Float32Array(list.length * 4),
    info = new Float32Array(list.length * 4),
    squares = new Map();
  list.forEach((t, i) => {
    if (!(t.kind in no)) throw new Error(`no tree is called ${t.kind}. There are: ${kinds.map(k => k.name).join(', ')}`);
    T.set([t.x, t.y ?? 0, t.z, t.height ?? kinds[no[t.kind]].H], i * 4);
    info.set([no[t.kind] + 0.9 * (t.closed ?? 0), t.width ?? 1, t.chance ?? Math.random(), t.snow ?? 0.6], i * 4);
    const s = squares.get(key(t));
    s ? (s[1] = i + 1) : squares.set(key(t), [i, i + 1]);
  });
  return { trees: T, info, cells: { west, north, size, at: (x, z) => (x < west || z < north ? null : squares.get(key({ x, z })) ?? null) }, normal };
}
