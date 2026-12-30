// The heights of the near map on their way in. They come as 4 bytes each, 288 MB of them, and are packed row by row into what the game and the graphics chip keep of them (see `Ground.pack`): never
// are more than some seventy rows of the raw map in memory. Needs nothing of the game (tests/pack.test.js).
/** One tile: 67 by 67 heights and in the last column its lowest point and its rise. row(j): the j-th of its rows, a list; from: where in it the tile begins. */
function tile(out, at, W, row, from, base) {
  let low = Infinity,
    high = -Infinity;
  for (let j = 0; j < 67; j++) {
    const line = row(j);
    for (let i = from, end = from + 67; i < end; i++) {
      const v = line[i];
      if (v < low) low = v;
      if (v > high) high = v;
    }
  }
  const l = Math.max(Math.floor((low - base) * 16), 0),
    rise = Math.max(Math.ceil((high - base) * 16) - l, 1),
    floor = l / 16 + base,
    k = 65535 / (rise / 16);
  out[at + 67] = l;
  out[at + W + 67] = rise;
  for (let j = 0; j < 67; j++) {
    const line = row(j);
    for (let t = at + j * W, i = from, end = from + 67; i < end; i++) out[t++] = (line[i] - floor) * k + 0.5;
  }
}

export class Heights {
  /** meta: terrain.json. base: a height below the whole mountain, see `Ground.pack`. */
  constructor({ width: w, height: h }, base = 0) {
    const across = Math.ceil(w / 64), down = Math.ceil(h / 64); // prettier-ignore
    Object.assign(this, { w, h, base, across, down, size: 4 * w * h, tw: across * 68, th: down * 68 });
    this.tiles = new Uint16Array(this.tw * this.th);
    this.low = { data: new Float32Array((w >> 2) * (h >> 2)), w: w >> 2, h: h >> 2 }; // the lowest ground of every 8 m: what surely stands in the way of a look across the valley
    this.last = Array.from({ length: 67 }, () => new Float32Array(across * 64 + 3)); // the last rows, the edge repeated: straight through one goes a third quicker than tile by tile
    this.line = new Float32Array(w); // the row that is coming in
    this.begin();
  }
  /** All over again. */
  begin() {
    this.got = this.rows = this.bands = 0;
    this.early = new Map(); // what came before its turn: several cores unpack side by side
  }
  /** Bytes of the raw file from place `at` on; they are only good until this returns. What is here already is passed over. */
  put(at, bytes) {
    if (at > this.got) return void this.early.set(at, bytes.slice());
    this.#take(at, bytes);
    for (let any = this.early.size > 0; any; ) {
      any = false;
      for (const [a, b] of this.early) if (a <= this.got) (any = this.early.delete(a)), this.#take(a, b);
    }
  }
  #take(at, bytes) {
    const { w, line } = this, own = new Uint8Array(line.buffer), long = 4 * w; // prettier-ignore
    for (let o = this.got - at; o < bytes.length; ) {
      const have = this.got % long,
        n = Math.min(bytes.length - o, long - have);
      own.set(bytes.subarray(o, o + n), have);
      o += n;
      this.got += n;
      if (have + n === long) this.add(line);
    }
  }
  /** The next row. */
  add(line) {
    const { w, h, last, low } = this, j = this.rows++, row = last[j % 67], c = j >> 2; // prettier-ignore
    row[0] = line[0];
    row.set(line, 1);
    row.fill(line[w - 1], w + 1);
    // on any slope the lowest of 16 lies in a corner
    if (c < low.h && (j & 3) % 3 === 0)
      for (let i = 0, o = c * low.w; i < low.w; i++, o++) {
        const v = Math.min(line[4 * i], line[4 * i + 3]);
        if (!(j & 3) || v < low.data[o]) low.data[o] = v;
      }
    for (; this.bands < this.down && (j === h - 1 || j === this.bands * 64 + 65); this.bands++) {
      const top = this.bands * 64 - 1;
      for (let a = 0; a < this.across; a++) tile(this.tiles, (this.bands * this.tw + a) * 68, this.tw, k => last[Math.min(Math.max(top + k, 0), h - 1) % 67], a * 64, this.base);
    }
    if (j === h - 1) this.last = this.line = null;
  }
  /** The raw map again, for whoever has to make what a mountain lacks (src/lacking.js). */
  raw() {
    const { w, h, tiles, tw, base } = this,
      out = new Float32Array(w * h);
    for (let j = 0, o = 0; j < h; j++)
      for (let i = 0; i < w; i++, o++) {
        const t = (j >> 6) * 68 * tw + (i >> 6) * 68;
        out[o] = base + tiles[t + 67] / 16 + (tiles[t + ((j & 63) + 1) * tw + (i & 63) + 1] * tiles[t + tw + 67]) / 1048560;
      }
    return out;
  }
  get whole() {
    return this.rows === this.h;
  }
}

/** Heights that were changed after the packing: `changed` maps their number in the raw map to the new height. at(i, j): what stands anywhere now, the changed ones included. */
export function relaid({ w, h, tiles, tw, base, low }, changed, at) {
  const hit = new Set(),
    lows = new Set(),
    rows = Array.from({ length: 67 }, () => new Float32Array(67)),
    of = v => ((v & 63) < 2 ? [v >> 6, (v >> 6) - 1] : (v & 63) === 63 ? [v >> 6, (v >> 6) + 1] : [v >> 6]); // every tile repeats the edge of its neighbours
  for (const o of changed.keys()) {
    const i = o % w,
      j = (o - i) / w;
    for (const b of of(j)) for (const a of of(i)) if (a >= 0 && b >= 0 && a * 64 < w && b * 64 < h) hit.add(b * 65536 + a);
    if (i >> 2 < low.w && j >> 2 < low.h) lows.add((j >> 2) * low.w + (i >> 2));
  }
  for (const t of hit) {
    const a = t % 65536,
      b = (t - a) / 65536;
    for (let j = 0; j < 67; j++) for (let i = 0; i < 67; i++) rows[j][i] = at(Math.min(Math.max(a * 64 - 1 + i, 0), w - 1), Math.min(Math.max(b * 64 - 1 + j, 0), h - 1));
    tile(tiles, (b * tw + a) * 68, tw, j => rows[j], 0, base);
  }
  for (const o of lows) {
    const i = 4 * (o % low.w),
      j = 4 * Math.floor(o / low.w);
    low.data[o] = Math.min(at(i, j), at(i + 3, j), at(i, j + 3), at(i + 3, j + 3));
  }
}
