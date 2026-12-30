// The surface of the mountain on the CPU. The terrain shader evaluates the same cubic
// B-spline over the same numbers, so what you see is what you ride.
export class Ground {
  constructor(meta, heights, control) {
    Object.assign(this, { w: meta.width, h: meta.height, step: meta.step, west: meta.west, north: meta.north, base: 0 });
    this.data = heights;
    this.control = control; // control: RGBA bytes at half the height resolution
    this.cw = this.w >> 1;
    this.ch = this.h >> 1;
    this.wx = new Float64Array(4);
    this.wz = new Float64Array(4);
    this.dx = new Float64Array(4);
    this.dz = new Float64Array(4);
    this.s = { y: 0, gx: 0, gz: 0 };
  }
  /** Half the memory: two bytes a height, in tiles of 64 that each know their own lowest point and how much they rise. On a gentle slope that is good
      to a millimetre, on a cliff of 500 m to four. Every tile repeats the edge of its neighbours, so one look at a place never needs two tiles.
      A tile is 68 wide: 67 heights and in the last column its lowest point and its rise, in sixteenths of a metre
      over `base`: two bytes of them end 4096 m higher up. The chip gets the very same numbers. */
  pack(base = 0) {
    this.base = base;
    this.low = this.#lowest();
    const { w, h, data } = this,
      across = Math.ceil(w / 64),
      down = Math.ceil(h / 64),
      W = across * 68,
      tiles = new Uint16Array(W * down * 68),
      line = new Float32Array(across * 64 + 3), // one row of heights, the edge repeated: straight through it goes a third quicker than tile by tile
      lows = new Float32Array(across),
      highs = new Float32Array(across),
      floors = new Float64Array(across),
      steps = new Float64Array(across);
    const row = j => {
      const o = Math.min(Math.max(j, 0), h - 1) * w;
      line[0] = data[o];
      line.set(data.subarray(o, o + w), 1);
      line.fill(data[o + w - 1], w + 1);
    };
    for (let b = 0; b < down; b++) {
      const at = b * 68 * W;
      lows.fill(Infinity);
      highs.fill(-Infinity);
      for (let j = 0; j < 67; j++) {
        row(b * 64 - 1 + j);
        for (let a = 0; a < across; a++) {
          let low = lows[a],
            high = highs[a];
          for (let i = a * 64, end = i + 67; i < end; i++) {
            const v = line[i];
            if (v < low) low = v;
            if (v > high) high = v;
          }
          lows[a] = low;
          highs[a] = high;
        }
      }
      for (let a = 0; a < across; a++) {
        const l = Math.max(Math.floor((lows[a] - base) * 16), 0),
          rise = Math.max(Math.ceil((highs[a] - base) * 16) - l, 1);
        floors[a] = l / 16 + base;
        steps[a] = 65535 / (rise / 16);
        tiles[at + a * 68 + 67] = l;
        tiles[at + W + a * 68 + 67] = rise;
      }
      for (let j = 0; j < 67; j++) {
        row(b * 64 - 1 + j);
        for (let a = 0, t = at + j * W; a < across; a++, t++) {
          const floor = floors[a],
            k = steps[a];
          for (let i = a * 64, end = i + 67; i < end; i++) tiles[t++] = (line[i] - floor) * k + 0.5;
        }
      }
    }
    Object.assign(this, { tiles, tw: W, th: down * 68, data: null });
    return this;
  }
  /** The lowest ground of every 8 m: what surely stands in the way of a look across the valley. */
  #lowest() {
    const { w, h, data } = this,
      W = w >> 2,
      H = h >> 2,
      low = new Float32Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const o = j * 4 * w + i * 4,
          u = o + 3 * w;
        low[j * W + i] = Math.min(data[o], data[o + 3], data[u], data[u + 3]); // on any slope the lowest of 16 lies in a corner
      }
    return { data: low, w: W, h: H };
  }
  /** Does the mountain hide a ball at x y z, r metres wide each way, from this eye? Only a clear yes counts: over its top and both its shoulders. */
  hides(eye, x, y, z, r) {
    const { low } = this,
      vx = x - eye.x,
      vz = z - eye.z,
      d = Math.hypot(vx, vz),
      sx = (-vz / d) * r,
      sz = (vx / d) * r,
      rise = y + r - eye.y,
      end = 1 - (r + 8) / d;
    for (let side = -1; side < 2; side++) {
      let hit = false;
      for (let f = 6 / d; f < end && !hit; f += Math.max(6 / d, 0.03)) {
        const i = Math.floor((eye.x + (vx + sx * side) * f - this.west) / 8),
          j = Math.floor((eye.z + (vz + sz * side) * f - this.north) / 8);
        hit = i >= 0 && j >= 0 && i < low.w && j < low.h && low.data[j * low.w + i] > eye.y + rise * f + 0.5;
      }
      if (!hit) return false;
    }
    return true;
  }
  /** One number of the map: column i, row j. */
  at(i, j) {
    if (!this.tiles) return this.data[j * this.w + i];
    const { tiles, tw } = this,
      o = (j >> 6) * 68 * tw + (i >> 6) * 68;
    return this.base + tiles[o + 67] / 16 + (tiles[o + ((j & 63) + 1) * tw + (i & 63) + 1] * tiles[o + tw + 67]) / 1048560;
  }
  ways = null; // what lies underfoot in a village at x, z: 0 snow as anywhere, 1 snow pressed firm by cars and boots, 2 a road without any (src/snow/ways.js)
  snow = null; // what kind of snow lies where, now (src/snow/state.js); nobody asks it in a film
  jumps = null; // the jumps of the snowpark, and whether a place lies on one of their lips (1) or landings (2) (src/resort/park.js)
  jump = null;
  floors = null; // the halls of the lifts, whose floors lie over the snow (src/resort/hallwork.js)
  touch = null; // what lies on it and is ridden like it: the rock walls (src/walls.js)
  sample(x, z) {
    // height and slope; returns a shared object
    const { w, h, step, wx, wz, dx, dz, s, tiles, tw } = this,
      data = tiles ?? this.data;
    const u = Math.min(Math.max((x - this.west) / step - 0.5, 1), w - 3),
      v = Math.min(Math.max((z - this.north) / step - 0.5, 1), h - 3);
    const i = Math.floor(u),
      j = Math.floor(v);
    weights(u - i, wx);
    weights(v - j, wz);
    slopes(u - i, dx);
    slopes(v - j, dz);
    let y = 0,
      gx = 0,
      gz = 0,
      from = (j - 1) * w + i - 1,
      row1 = w,
      low = 0,
      unit = 1;
    if (tiles) {
      const o = (j >> 6) * 68 * tw + (i >> 6) * 68;
      from = o + (j & 63) * tw + (i & 63);
      row1 = tw;
      low = this.base + tiles[o + 67] / 16;
      unit = tiles[o + tw + 67] / 1048560; // sixteenths of a metre, over 65535 steps
    }
    for (let r = 0; r < 4; r++) {
      const o = from + r * row1,
        a = data[o],
        b = data[o + 1],
        c = data[o + 2],
        d = data[o + 3];
      const row = a * wx[0] + b * wx[1] + c * wx[2] + d * wx[3];
      y += row * wz[r];
      gz += row * dz[r];
      gx += (a * dx[0] + b * dx[1] + c * dx[2] + d * dx[3]) * wz[r];
    }
    s.y = low + y * unit;
    s.gx = (gx * unit) / step;
    s.gz = (gz * unit) / step;
    this.touch?.(x, z, s);
    this.floors?.(x, z, s);
    return s;
  }
  height(x, z) {
    return this.sample(x, z).y;
  }
  over = Infinity; // above every summit
  beyond = null; // the land outside this map, a number every 80 m, 40 km each way: only for `sunny`
  /** peak: the wide map, 4000 by 4000, a height every 10 m. Half a megabyte is kept of it: between the middle and the top of each piece.
      wide, top: how high its numbers begin and how much one step is, and a height no summit reaches (src/mountain.js, maps). */
  around(peak, { wide, top: over }) {
    Object.assign(this, { wide, over });
    const n = 500,
      out = new Uint16Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let sum = 0,
          top = 0;
        for (let b = 0; b < 8; b++)
          for (let a = 0, o = (j * 8 + b) * 4000 + i * 8; a < 8; a++) {
            const v = peak[o + a];
            sum += v;
            if (v > top) top = v;
          }
        out[j * n + i] = (sum / 64 + top) / 2;
      }
    this.beyond = out;
    return this;
  }
  /** How much of the sun this point sees, 0..1: a mountain in the way covers its disc bit by bit, by the same rule as the shade on the ground (`shadowFn` in terrain-view.js). Also mountains beyond the edge of this map: near its southern end they are the ones that do. */
  sunny(x, y, z, sun, from = 8) {
    const flat = Math.hypot(sun.x, sun.z) || 1e-4,
      dx = sun.x / flat,
      dz = sun.z / flat,
      rise = sun.y / flat,
      east = this.west + this.w * this.step - 8,
      south = this.north + this.h * this.step - 8;
    let open = 1;
    for (let t = from; t < 12000 && open > 0; t *= 1.033) {
      const h = y + rise * t,
        px = x + dx * t,
        pz = z + dz * t;
      if (h > this.over) break;
      let ridge;
      if (px > this.west + 8 && pz > this.north + 8 && px < east && pz < south) ridge = this.height(px, pz);
      else if (!this.beyond || Math.max(Math.abs(px), Math.abs(pz)) >= 20000) break;
      else ridge = this.beyond[Math.floor((pz + 20000) / 80) * 500 + Math.floor((px + 20000) / 80)] * this.wide[1] + this.wide[0] - (t * t) / 14.8e6;
      open = Math.min(open, 0.5 + (h - ridge) / (0.6 + 0.012 * t));
    }
    open = Math.max(open, 0);
    return open * open * (3 - 2 * open);
  }
  normal(x, z, out) {
    const s = this.sample(x, z);
    return out.set(-s.gx, 1, -s.gz).normalize();
  }
  surface(x, z, k) {
    // k: 0 groomed, 1 rock, 2 trees, 3 glacier -> 0..1
    if (this.floors?.(x, z)) return k ? 0 : 1;
    const i = Math.min(Math.max(Math.floor((x - this.west) / (2 * this.step)), 0), this.cw - 1);
    const j = Math.min(Math.max(Math.floor((z - this.north) / (2 * this.step)), 0), this.ch - 1);
    return this.control[(j * this.cw + i) * 4 + k] / 255;
  }
}
export function weights(t, o) {
  const s = 1 - t;
  o[0] = (s * s * s) / 6;
  o[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  o[2] = (3 * s * s * s - 6 * s * s + 4) / 6;
  o[3] = (t * t * t) / 6;
}
export function slopes(t, o) {
  const s = 1 - t;
  o[0] = (-s * s) / 2;
  o[1] = (3 * t * t - 4 * t) / 2;
  o[2] = (-3 * s * s + 4 * s) / 2;
  o[3] = (t * t) / 2;
}
