// A small cut-out of the maps, enough for the earlier riders of some squares. The helpers of snow-ahead.js get one, as a worker cannot see the page's memory.
import { Ground, weights, slopes } from '../ground.js';
import { CELL, RANGE } from './snow-paths.js';

export const ROAM = RANGE + 20; // from a square to the last spot one of its riders can touch
const EDGE = 24; // how much further they look about them: lanes and the edges of the run

function cut(from, width, per, i0, i1, j0, j1) {
  const w = (i1 - i0 + 1) * per,
    out = new from.constructor(w * (j1 - j0 + 1));
  for (let j = j0; j <= j1; j++) out.set(from.subarray((j * width + i0) * per, (j * width + i0) * per + w), (j - j0) * w);
  return out;
}

/** Everything riders who start in the squares i0..i1, j0..j1 can touch, or null where the map ends. */
export function cutOut(g, lanes, i0, i1, j0, j1) {
  const far = ROAM + EDGE,
    range = (from, to, zero, size, last) => {
      const a = Math.floor((from * CELL - far - zero) / size),
        b = Math.floor(((to + 1) * CELL + far - zero) / size);
      return a > 0 && b < last ? [a, b] : null;
    },
    both = (size, w, h) => [range(i0, i1, g.west, size, w), range(j0, j1, g.north, size, h)],
    tile = both(64 * g.step, (g.w >> 6) - 1, (g.h >> 6) - 1),
    cell = both(2 * g.step, g.cw - 1, g.ch - 1),
    lane = both(8, (g.w >> 2) - 1, (g.h >> 2) - 1);
  if (!g.tiles || [...tile, ...cell, ...lane].includes(null)) return null;
  const [[a0, a1], [b0, b1]] = tile;
  return {
    meta: { width: g.w, height: g.h, step: g.step, west: g.west, north: g.north },
    tiles: cut(g.tiles, g.tw, 1, a0 * 68, a1 * 68 + 67, b0 * 68, b1 * 68 + 67),
    control: cut(g.control, g.cw, 4, ...cell[0], ...cell[1]),
    lanes: cut(lanes, g.w >> 2, 2, ...lane[0], ...lane[1]),
    from: { a: a0, b: b0, ci: cell[0][0], cj: cell[1][0], li: lane[0][0], lj: lane[1][0] },
    tw: (a1 - a0 + 1) * 68,
    base: g.base,
    row: cell[0][1] - cell[0][0] + 1,
    across: lane[0][1] - lane[0][0] + 1,
  };
}

/** The cut-out answers like the whole ground, to the last bit: places are still counted from the corner of the whole map. Without rock walls. */
export class Piece extends Ground {
  constructor(p) {
    super(p.meta, null, p.control);
    Object.assign(this, p, { skip: (p.from.lj * p.across + p.from.li) * 2 });
  }
  sample(x, z) {
    const { w, h, step, wx, wz, dx, dz, s, tiles, tw, from: f } = this,
      u = Math.min(Math.max((x - this.west) / step - 0.5, 1), w - 3),
      v = Math.min(Math.max((z - this.north) / step - 0.5, 1), h - 3),
      i = Math.floor(u),
      j = Math.floor(v),
      tile = ((j >> 6) - f.b) * 68 * tw + ((i >> 6) - f.a) * 68,
      first = tile + (j & 63) * tw + (i & 63),
      unit = tiles[tile + tw + 67] / 1048560;
    weights(u - i, wx);
    weights(v - j, wz);
    slopes(u - i, dx);
    slopes(v - j, dz);
    let y = 0,
      gx = 0,
      gz = 0;
    for (let r = 0; r < 4; r++) {
      const o = first + r * tw,
        a = tiles[o],
        b = tiles[o + 1],
        c = tiles[o + 2],
        d = tiles[o + 3],
        row = a * wx[0] + b * wx[1] + c * wx[2] + d * wx[3];
      y += row * wz[r];
      gz += row * dz[r];
      gx += (a * dx[0] + b * dx[1] + c * dx[2] + d * dx[3]) * wz[r];
    }
    s.y = this.base + tiles[tile + 67] / 16 + y * unit;
    s.gx = (gx * unit) / step;
    s.gz = (gz * unit) / step;
    return s;
  }
  surface(x, z, k) {
    const i = Math.floor((x - this.west) / (2 * this.step)) - this.from.ci,
      j = Math.floor((z - this.north) / (2 * this.step)) - this.from.cj;
    return this.control[(j * this.row + i) * 4 + k] / 255;
  }
}
