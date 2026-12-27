// What the village is made of, for the people who walk in it (street.js): where nothing stands in the way, the doors, and where one stands about.
import { bring } from '../bring.js';
import { roads } from './street.js';
import { mixed } from './build.js';
import { spread } from '../resort/thingfile.js';
import { bringLamps } from '../resort/lampfile.js';
import { read } from '../resort/bankfile.js';

const { cos, sin, abs, floor, hypot, atan2 } = Math;
/** Half length and half width of what stands at the roads (public/resort/street.f32, src/resort/street.js), and how far its middle lies before its place. */
const THINGS = [[0.98, 0.98, 0], [2.12, 0.93, 0], [0.88, 0.3, 0], [0.12, 0.12, 0], [1.05, 0.22, 0], [1, 0.62, 0.5], null, [2.12, 0.93, 0]], BODY = 0.3, CELL = 8;

/** What the streets need besides the resort, or null if a part of it is missing. map: the road map, two bytes a cell; it can be let go afterwards. */
export async function villageMaps(map, { cw: w, ch: h, west, north }) {
  const [bodies, lamps, things, drive, banks] = await Promise.all([bring('/people/street.bin', { optional: true }), bringLamps(), ...['/resort/street.f32', '/resort/drive.bin', '/resort/banks.bin'].map(f => bring(f, { optional: true }))]);
  if (!bodies || !lamps || !map) return null;
  const at = lamps.points;
  return { bodies, drive, lamps: at, things: things && new Float32Array(things), banks: banks && read(banks), roads: roads({ data: map, w, h, west, north }, at) };
}

/** The cars that stand beside the streets, for cars.js: where, which way, which one. */
export function parked(things, height, kinds) {
  const list = [];
  for (let i = 0; i < (things?.length ?? 0); i += 9) {
    if (things[i] !== 1 && things[i] !== 7) continue;
    const x = things[i + 1], z = things[i + 3], fx = things[i + 4], fz = things[i + 5], look = mixed(i), kind = [0, 1, 0, 1, 0, 2, 1][look % 7], { half, base } = kinds[kind], H = (u, w) => height(x + fx * u - fz * w, z + fz * u + fx * w), h = base / 2, a = H(h, 0.75), b = H(h, -0.75), c = H(-h, 0.75), d = H(-h, -0.75);
    list.push({ x, y: (a + b + c + d) / 4, z, yaw: atan2(fx, -fz), nose: (a + b - c - d) / (4 * h), roll: (a + c - b - d) / 3, half, kind, look: look >>> 3, still: true, vx: 0, vz: 0 });
  }
  return list;
}

export class Town {
  /** things: [kind, x, y, z, cos, sin, wide, high, deep, ...]; lamps: [x, y, z, ...]; banks: as in bankfile.js */
  constructor(resort, ground, { things, lamps, banks }) {
    const { data } = resort;
    this.height = (x, z) => ground.height(x, z);
    this.paved = ground.paved;
    this.trod = ground.trod;
    this.doors = [];
    this.spots = [];
    this.gates = [];
    this.panes = resort.panes ?? [];
    // Everything small that one could walk into, in squares of CELL metres: six numbers each.
    const list = [], cells = new Map(), put = (x, z, c, s, a, b) => {
      const r = hypot(a, b) + BODY, i = list.push(x, z, c, s, a + BODY, b + BODY) - 6;
      for (let u = floor((x - r) / CELL); u <= floor((x + r) / CELL); u++) for (let v = floor((z - r) / CELL); v <= floor((z + r) / CELL); v++) { const k = u * 8192 + v; cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); }
    };
    for (let i = 0; i < (things?.length ?? 0); i += 9) {
      const [kind, x, , z, c, s, w, , d] = things.subarray(i, i + 9), size = THINGS[kind];
      if (!size || (!kind && resort.t?.bareness?.(x, z) > -5)) continue; // these heaps are not there (src/resort/street.js)
      put(x - s * size[2], z + c * size[2], c, s, size[0] * w, size[1] * d);
      if (kind === 5) this.doors.push({ x, z, dx: -s, dz: c }), this.spots.push(...[-1, 1].map(k => ({ x: x - s * 2 + c * k * 2.3, z: z + c * 2 + s * k * 2.3, r: 0.5, yaw: atan2(-s, -c) })));
      if (kind === 1 || kind === 7) this.spots.push(...[-1, 1].map(k => ({ x: x + c * k * 3.1, z: z + s * k * 3.1, r: 0.3 })));
    }
    for (let i = 0; i < lamps.length; i += 3) put(lamps[i], lamps[i + 2], 1, 0, 0.2, 0.2);
    for (let i = 0; i < (banks?.length ?? 0); i += 5) if (banks[i + 4] > 0.16) put(banks[i], banks[i + 1], sin(banks[i + 2]), -cos(banks[i + 2]), 0.8, banks[i + 3] * 0.62 - BODY / 2); // nobody wades through what the plough left
    for (const o of resort.things ?? []) { const [a, b] = spread(o); put(o.x, o.z, -cos(o.a), -sin(o.a), a, b); }
    for (const { p, saddles } of resort.masts) put(p[0], p[2], 1, 0, saddles ? 1.4 : 0.9, saddles ? 1.4 : 0.9);
    for (const l of data.lifts) for (const [x, , z] of [l.pts[0], l.pts.at(-1)]) {
      this.gates.push([x, z]);
      for (let k = 0; k < 6; k++) this.spots.push({ x: x + 9 * cos(k * 1.047), z: z + 9 * sin(k * 1.047), r: 5 });
    }
    const flat = Float32Array.from(list), house = (x, z, r) => {
      const { boxes } = resort;
      return (resort.bg.get(floor(x / 40) * 4096 + floor(z / 40)) ?? []).some(i => {
        const c = cos(boxes[i + 2]), s = sin(boxes[i + 2]), dx = x - boxes[i], dz = z - boxes[i + 1];
        return abs(dx * c + dz * s) < boxes[i + 3] + r && abs(dz * c - dx * s) < boxes[i + 4] + r;
      });
    };
    // Some doors stand in a corner of the house, where two side by side have no room to step out.
    this.doors = this.doors.filter(({ x, z, dx, dz }) => [0.7, 1.1, 1.5].every(a => [-0.4, 0, 0.4].every(b => !house(x + a * dx - b * dz, z + a * dz + b * dx, 0.2))));
    const files = (resort.gates?.list ?? []).filter(g => !g.hall).map(g => ({ x: g.x, z: g.z, at: Array.from({ length: g.files * (g.rows + 2) }, (_, i) => g.slot(Math.floor(i / g.files), i % g.files)) }));
    this.free = (x, z) => {
      for (const f of files) if (abs(f.x - x) < 16 && abs(f.z - z) < 16 && f.at.some(p => (p[0] - x) ** 2 + (p[1] - z) ** 2 < 1.7)) return false;
      if (ground.floors?.(x, z)) return false; // in a hall one waits in the queue (queue.js) and does not stand about where the cabins go
      for (const i of cells.get(floor(x / CELL) * 8192 + floor(z / CELL)) ?? []) {
        const dx = x - flat[i], dz = z - flat[i + 1], c = flat[i + 2], s = flat[i + 3];
        if (abs(dx * c + dz * s) < flat[i + 4] && abs(dz * c - dx * s) < flat[i + 5]) return false;
      }
      if (house(x, z, 0.5)) return false;
      const { trees } = resort, c = resort.cellAt(x, z);
      if (c) for (let k = c[0]; k < c[1]; k++) if (abs(trees[4 * k] - x) < 0.75 && abs(trees[4 * k + 2] - z) < 0.75) return false;
      const { gx, gz } = ground.sample(x, z);
      return gx * gx + gz * gz < 0.12;
    };
  }
}
