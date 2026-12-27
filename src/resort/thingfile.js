// What stands along the streets of the villages besides posts, cars and benches (docs/VILLAGE.md): public/resort/things.bin, twelve bytes each, laid by tools/resort/things.mjs. Numbers only, no three.js.
// x, z as floats, then which way its front looks (256 to the turn), what it is, its size (50 to the metre) and a number of its own.
const BYTES = 12, CELL = 8, { floor, hypot, sin, cos, abs, min, max, sign, PI } = Math;
/** half: half its length across the front, deep: half its depth, high: metres; round: half is its radius; thin: too slight to stop a rider. For a boulder the size is its breadth, for a wall its length. */
export const KINDS = [
  { name: 'box', half: 1.2, deep: 0.75, high: 2 }, // rubbish, behind boards
  { name: 'basket', half: 0.75, high: 1.1, round: true },
  { name: 'bin', half: 0.26, high: 1, round: true },
  { name: 'hydrant', half: 0.17, high: 0.85, round: true },
  { name: 'meter', half: 0.14, high: 1.55, round: true },
  { name: 'ways', half: 0.07, high: 3.2, round: true }, // white direction signs, one over the other
  { name: 'give', half: 0.05, high: 2.6, round: true }, // give way
  { name: 'park', half: 0.05, high: 2.6, round: true }, // no parking
  { name: 'boulder', half: 0.5, high: 0.55, round: true },
  { name: 'wall', half: 0.5, deep: 0.04, high: 1.1 }, // boards round a terrace
  { name: 'parasol', half: 0.16, high: 2.7, round: true }, // closed
  { name: 'fir', half: 0.2, high: 9, round: true }, // no thing of its own: the tree that stands there is a fir, wound with lamps from top to bottom (src/resort/avenue.js)
];
export const NAMES = Object.fromEntries(KINDS.map((k, i) => [k.name, i]));
export const FIR = NAMES.fir;
export function pack(list) {
  const v = new DataView(new ArrayBuffer(BYTES * list.length)), byte = x => min(max(Math.round(x), 0), 255);
  list.forEach((o, i) => { v.setFloat32(BYTES * i, o.x, true), v.setFloat32(BYTES * i + 4, o.z, true), v.setUint8(BYTES * i + 8, (Math.round((o.a / (2 * PI)) * 256) % 256 + 256) % 256), v.setUint8(BYTES * i + 9, o.kind), v.setUint8(BYTES * i + 10, byte((o.size ?? 0) * 50)), v.setUint8(BYTES * i + 11, byte((o.own ?? 0) * 255)); });
  return new Uint8Array(v.buffer);
}
/** { x, z, a, kind, size, own } each. a: it looks along sin a, -cos a. */
export function read(bytes) {
  const v = new DataView(bytes), out = [];
  for (let i = 0; i + BYTES <= bytes.byteLength; i += BYTES) out.push({ x: v.getFloat32(i, true), z: v.getFloat32(i + 4, true), a: (v.getUint8(i + 8) / 256) * 2 * PI, kind: v.getUint8(i + 9), size: v.getUint8(i + 10) / 50, own: v.getUint8(i + 11) / 255 });
  return out;
}
/** Half its length and half its depth on the ground, metres. */
export const spread = ({ kind, size }) => { const k = KINDS[kind], half = size && k.half === 0.5 ? size / 2 : k.half; return [half, k.round ? half : k.deep]; };
export const tall = ({ kind, size }) => KINDS[kind].high * (kind === NAMES.boulder ? size : 1);

/** What of it one bumps into: { x, z, a, half, deep, high, round } in squares of the ground. The heights are asked once, when somebody first comes near. */
export class Solids {
  cells = new Map();
  constructor(list, height) {
    this.height = height;
    for (const o of list) {
      if (o.kind === FIR) continue; // the tree itself is solid
      const [half, deep] = spread(o);
      this.add({ x: o.x, z: o.z, c: -cos(o.a), s: -sin(o.a), half, deep, high: tall(o), round: !!KINDS[o.kind].round, y: null });
    }
  }
  /** Something round and upright besides, a lamp post. */
  post = (x, z, half, high) => this.add({ x, z, c: 1, s: 0, half, deep: half, high, round: true, y: null });
  add(o) {
    const r = hypot(o.half, o.deep) + 0.6;
    for (let i = floor((o.x - r) / CELL); i <= floor((o.x + r) / CELL); i++) for (let j = floor((o.z - r) / CELL); j <= floor((o.z + r) / CELL); j++) { const k = i * 65536 + j; this.cells.has(k) ? this.cells.get(k).push(o) : this.cells.set(k, [o]); }
  }
  /** Those in the square x, z lies in, with the height of the ground under them. */
  near(x, z) {
    const list = this.cells.get(floor(x / CELL) * 65536 + floor(z / CELL)) ?? [];
    for (const o of list) o.y ??= this.height(o.x, o.z);
    return list;
  }
  /** Somebody r wide stands in one: push(nx, nz, depth) puts him out again. Whoever is above it goes over it. */
  meet(p, push, r = 0.3) {
    for (const o of this.near(p.x, p.z)) {
      if (p.y > o.y + o.high - 0.1) continue;
      const dx = p.x - o.x, dz = p.z - o.z;
      if (o.round) {
        const d = hypot(dx, dz), deep = o.half + r - d;
        if (deep > 0) d > 1e-3 ? push(dx / d, dz / d, deep) : push(1, 0, deep);
        continue;
      }
      const u = dx * o.c + dz * o.s, w = dz * o.c - dx * o.s, U = o.half + r - abs(u), W = o.deep + r - abs(w);
      if (U <= 0 || W <= 0) continue;
      if (U < W) push(o.c * (sign(u) || 1), o.s * (sign(u) || 1), U);
      else push(-o.s * (sign(w) || 1), o.c * (sign(w) || 1), W);
    }
  }
}
