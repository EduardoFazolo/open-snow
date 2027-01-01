// The stones of the real mountain as plain numbers: where they stand, what shape they have, what you hit. No drawing here.
const CELL = 32,
  WIDEST = 9, // no stone reaches further than this from its middle
  FLAT = [0.45, 0.95, 0.75], // how much of its slope a stone of each kind takes on
  ROUND = Array.from({ length: 8 }, (_, e) => [Math.cos(e * 0.7854), Math.sin(e * 0.7854)]).flat(); // eight places along its foot

/** Octahedral map: every direction folded onto a square, up in its middle. */
export function unfold(x, y, z, out) {
  const s = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1),
    a = x * s,
    b = z * s;
  if (y >= 0) {
    out[0] = a;
    out[1] = b;
  } else {
    out[0] = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1);
    out[1] = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1);
  }
  return out;
}
export function fold(u, v) {
  const y = 1 - Math.abs(u) - Math.abs(v),
    t = Math.max(-y, 0),
    x = u - Math.sign(u) * t,
    z = v - Math.sign(v) * t,
    l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

/** The broken blocks from tools/bake_stone_shapes.py: how far the surface is from the middle in every direction, and a map of it. */
export class StoneShapes {
  constructor(buffer) {
    const head = new Uint32Array(buffer.byteLength > 16 ? buffer.slice(0, 16) : 16),
      ok = head[0] === 0x53485053;
    this.n = ok ? head[1] : 0;
    this.size = head[2];
    this.m = head[3];
    const k = (this.m + 1) ** 2;
    this.box = ok ? new Float32Array(buffer, 16, this.n * 8).slice() : [];
    this.radius = ok ? new Float32Array(buffer, 16 + this.n * 32, this.n * k).slice() : [];
    this.map = ok ? new Uint8Array(buffer, 16 + this.n * 32 + this.n * k * 4, this.n * this.size ** 2 * 4) : null;
    this.uv = new Float64Array(2);
    // To bump into: the same surface without its chips and cracks, or a ball gets caught in every notch.
    this.soft = Float32Array.from(this.radius);
    const w = this.m + 1,
      line = new Float32Array(w);
    for (let s = 0; s < this.n; s++)
      for (let pass = 0; pass < 4; pass++)
        for (let a = 0; a < w; a++) {
          const o = s * k + (pass % 2 ? a : a * w),
            d = pass % 2 ? w : 1;
          for (let i = 0; i < w; i++) line[i] = this.soft[o + i * d];
          for (let i = 0; i < w; i++) {
            let sum = 0;
            for (let j = -6; j <= 6; j++) sum += line[Math.min(Math.max(i + j, 0), w - 1)];
            this.soft[o + i * d] = sum / 13;
          }
        }
  }
  /** Below zero inside the shape k. x, z from -0.5 to 0.5, y from -1 to 0. */
  outside(k, x, y, z) {
    const B = this.box,
      o = k * 8,
      m = this.m,
      a = (x - B[o + 3]) * B[o],
      b = (y - B[o + 4]) * B[o + 1],
      c = (z - B[o + 5]) * B[o + 2],
      uv = unfold(a, b, c, this.uv),
      u = (uv[0] + 1) * 0.5 * m,
      v = (uv[1] + 1) * 0.5 * m,
      i = Math.min(Math.floor(u), m - 1),
      j = Math.min(Math.floor(v), m - 1),
      s = u - i,
      t = v - j,
      R = this.soft,
      q = k * (m + 1) ** 2 + j * (m + 1) + i;
    return Math.sqrt(a * a + b * b + c * c) - (R[q] * (1 - s) + R[q + 1] * s) * (1 - t) - (R[q + m + 1] * (1 - s) + R[q + m + 2] * s) * t;
  }
  /** Point of the surface in a direction of the map, in the unit box. */
  point(k, i, j) {
    const m = this.m,
      B = this.box,
      o = k * 8,
      d = fold((i / m) * 2 - 1, (j / m) * 2 - 1),
      r = this.radius[k * (m + 1) ** 2 + j * (m + 1) + i];
    return [(d[0] * r) / B[o] + B[o + 3], (d[1] * r) / B[o + 1] + B[o + 4], (d[2] * r) / B[o + 2] + B[o + 5]];
  }
}

/** The stones as arrays. at: x, top, z, turn (256 steps) + 256 * open sky (0 to 255) + 65536 * trim (cm, see trimOf). form: length, width, height from top to buried bottom,
    look (tone + 32 warmth + 256 kind + 1024 seed + 262144 lean). kind: 0 boulder, 1 block of a broken cliff, 2 scree. */
export class StoneField {
  /** meta: terrain.json, whose corner the cells are counted from. low: the height the stones are counted from (`stones` under maps in mountain.json). */
  constructor(buffer, shapes, meta, low = 0) {
    Object.assign(this, { west: meta.west, north: meta.north, across: Math.ceil((meta.width * meta.step) / CELL) }); // cells in a row
    // Without the files in data/baked the mountain simply has no loose stones.
    this.shapes = shapes instanceof StoneShapes ? shapes : new StoneShapes(shapes ?? new ArrayBuffer(0));
    const head = new Uint32Array(buffer.byteLength > 16 ? buffer.slice(0, 16) : 16),
      ok = head[0] === 0x53544f4e && this.shapes.n > 0;
    this.n = ok ? head[1] : 0;
    this.cells = ok ? head[2] : 0;
    const { west, north, across } = this,
      count = ok ? new Uint16Array(buffer, 16, this.cells) : [],
      u = ok ? new Uint16Array(buffer, 16 + this.cells * 2, this.n * 8) : [];
    this.at = new Float32Array(Math.max(this.n, 1) * 4);
    this.form = new Float32Array(Math.max(this.n, 1) * 4);
    this.dig = new Uint8Array(this.n);
    const tail = 16 + this.cells * 2 + this.n * 16;
    this.trim = ok && head[3] ? new Uint8Array(buffer, tail, this.n) : new Uint8Array(this.n); // from tools/trim_stones.mjs
    this.start = new Uint32Array(this.cells + 1);
    for (let c = 0, i = 0; c < this.cells; c++) {
      this.start[c + 1] = this.start[c] + count[c];
      for (; i < this.start[c + 1]; i++) {
        const o = i * 8,
          q = i * 4;
        this.at[q] = west + (c % across) * CELL + u[o] / 2047;
        this.at[q + 1] = low + u[o + 2] * 0.05;
        this.at[q + 2] = north + Math.floor(c / across) * CELL + u[o + 1] / 2047;
        this.at[q + 3] = (u[o + 6] & 255) + 255 * 256;
        this.form[q] = u[o + 4] / 100;
        this.form[q + 1] = u[o + 5] / 100;
        this.form[q + 2] = u[o + 3] / 100;
        this.form[q + 3] = (u[o + 7] & 1023) + 1024 * (u[o + 6] >> 8);
        this.dig[i] = u[o + 7] >> 10;
      }
    }
    this.found = { stone: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 }, depth: 0, speed: 0 };
  }
  /** Which shapes lie within r metres (or a little further), one bit each. */
  around(x, z, r) {
    if (!this.has) {
      this.has = new Uint32Array(this.cells); // the same for every cell
      for (let c = 0; c < this.cells; c++) for (let i = this.start[c]; i < this.start[c + 1]; i++) this.has[c] |= 1 << ((Math.floor(this.form[4 * i + 3] / 1024) % 256) % this.shapes.n);
    }
    const { west, north, across } = this,
      cell = (v, n) => Math.min(Math.max(Math.floor(v / CELL), 0), n - 1),
      rows = this.cells / across,
      i1 = cell(x + r - west, across),
      j1 = cell(z + r - north, rows);
    let any = 0;
    for (let j = cell(z - r - north, rows); j <= j1; j++) for (let i = cell(x - r - west, across); i <= i1; i++) any |= this.has[j * across + i];
    return any;
  }
  /** What stands less than this above the snow is pushed under it, so no thin splinters lie round a stone. d: height over the ground, t: trim, metres.
      Higher up nothing changes. The graphics chip does the same (stones.js). */
  static cut(d, t) {
    if (!t) return d;
    const k = Math.min(Math.max((d - t) / (1.5 * t), 0), 1);
    return d - t * (1 - k * k * (3 - 2 * k));
  }
  shapeOf(look) {
    return ((look >> 10) & 255) % this.shapes.n;
  }
  /** Once the ground is final: every stone leans with the slope it lies on, sits deep in the snow, and stands in as much sky as the ground
      round it. cover: the game's cover map, 20 m a cell, green = open sky. */
  settle(ground, cover) {
    const { at, form, shapes: S } = this,
      kinds = S.n / 2,
      foot = shape => S.box[(shape % S.n) * 8 + 6];
    for (let i = 0; i < this.n; i++) {
      const q = i * 4,
        { y, gx, gz } = ground.sample(at[q], at[q + 2]);
      // Turn it by quarters until its width points downhill, then shear it: the top follows the ground, the sides stay upright.
      let turn = at[q + 3] % 256;
      const a = (turn / 128) * Math.PI,
        d0 = Math.sin(a) * gx - Math.cos(a) * gz,
        d1 = Math.cos(a) * gx + Math.sin(a) * gz,
        fall = Math.max(d0, d1, -d0, -d1),
        k = d0 === fall ? 0 : d1 === fall ? 1 : -d0 === fall ? 2 : 3;
      turn = (turn + k * 64) % 256;
      if (k % 2) {
        const l = form[q];
        form[q] = form[q + 1];
        form[q + 1] = l;
      }
      const steep = Math.max(fall, 0),
        kind = (form[q + 3] >> 8) & 3,
        // A piece of a cliff is part of the wall and leans as it does. A loose stone lies flatter than its slope.
        lean = Math.min(Math.round(steep * FLAT[kind] * 16), 24);
      form[q + 3] = (form[q + 3] % 262144) + 262144 * lean;
      const seed = (form[q + 3] >> 10) & 255,
        loose = kind !== 1,
        first = Math.floor(seed / S.n) * S.n + (seed % kinds),
        low = first > 255 ? first - S.n : first, // the shape for a stone that lies, and for one that stands
        high = first + kinds > 255 ? first + kinds - S.n : first + kinds;
      let size = Math.sqrt(form[q] * form[q + 1]),
        out = at[q + 1] - y,
        tall = false;
      // A boulder stands as high as the laser says, whatever that is. Only scattered scree, which nobody measured, is kept low.
      if (kind === 2) at[q + 1] = y + (out = Math.min(out, (0.6 - 0.32 * Math.min(steep, 1)) * size));
      if (loose) {
        // Down to its foot a shape has no underside. The foot must be under the snow all round, also where the ground falls away below. Or it floats.
        const co = Math.cos((turn / 128) * Math.PI),
          si = Math.sin((turn / 128) * Math.PI),
          x = at[q],
          z = at[q + 2],
          top = y + out;
        const deepest = (l, b) => {
          let need = out;
          for (let e = 0; e < 16; e += 2) {
            const u = 0.47 * l * ROUND[e],
              v = 0.47 * b * ROUND[e + 1];
            need = Math.max(need, top - (lean / 16) * v - ground.height(x + u * co - v * si, z + v * co + u * si));
          }
          return need;
        };
        let need = deepest(form[q], form[q + 1]);
        tall = need / foot(low) > 0.72 * size;
        if (tall) {
          // The laser gave its width half way up. Below that a high stone is broader.
          form[q] *= 1.1;
          form[q + 1] *= 1.1;
          size *= 1.1;
          need = deepest(form[q], form[q + 1]);
        }
        form[q + 2] = Math.max((need + 0.05) / foot(tall ? high : low), 0.5 * size);
      } else tall = form[q + 2] > 0.85 * size;
      form[q + 3] += ((tall ? high : low) - seed) * 1024;
      if (this.trim[i] === 255) at[q + 1] -= 60; // so little of it would show that only splinters would lie on the snow
      let open = 255;
      if (cover) {
        const x = Math.min(Math.max((at[q] + 20000) / 20 - 0.5, 0), 1998),
          z = Math.min(Math.max((at[q + 2] + 20000) / 20 - 0.5, 0), 1998),
          c = Math.floor(x),
          r = Math.floor(z),
          o = (r * 2000 + c) * 4 + 1,
          u = x - c,
          v = z - r;
        open = Math.round((cover[o] * (1 - u) + cover[o + 4] * u) * (1 - v) + (cover[o + 8000] * (1 - u) + cover[o + 8004] * u) * v);
      }
      at[q + 3] = turn + 256 * open + 65536 * Math.min(this.trim[i], 100);
    }
  }
  /** The cliffs of the game come from the same laser, so they hold the boulders too, as smeared mounds. Where a boulder stands as a stone the
      ground is plain snow. crags, pages: crags.r8 and crags.idx. Call it before the ground goes to the graphics chip. */
  claim(ground, crags, pages) {
    const { control, cw, ch, west, north, w } = ground,
      row = Math.ceil(w / 32),
      each = (i, step, more, set) => {
        const q = i * 4,
          x = this.at[q] - west,
          z = this.at[q + 2] - north,
          l = this.form[q] / 2 + more,
          b = this.form[q + 1] / 2 + more,
          turn = ((this.at[q + 3] % 256) / 128) * Math.PI,
          c = Math.cos(turn),
          s = Math.sin(turn),
          r = Math.max(l, b);
        for (let j = Math.floor((z - r) / step); j <= (z + r) / step; j++)
          for (let k = Math.floor((x - r) / step); k <= (x + r) / step; k++) {
            const dx = (k + 0.5) * step - x,
              dz = (j + 0.5) * step - z,
              d = Math.hypot((dx * c + dz * s) / l, (dz * c - dx * s) / b);
            if (d < 1) set(k, j, Math.min((1 - d) * 3, 1));
          }
      };
    for (let i = 0; i < this.n; i++) {
      if (((this.form[i * 4 + 3] >> 8) & 3) !== 0 || this.trim[i] === 255) continue;
      each(i, 4, 6, (k, j, much) => {
        const o = (j * cw + k) * 4 + 1;
        if (k >= 0 && j >= 0 && k < cw && j < ch) control[o] *= 1 - much;
      });
      if (crags)
        each(i, 1, 3.5, (k, j, much) => {
          // A page is 64 m wide with a rim of two that repeats its neighbours.
          for (const pj of new Set([(j - 2) >> 6, (j + 2) >> 6]))
            for (const pk of new Set([(k - 2) >> 6, (k + 2) >> 6])) {
              const e = (pj * row + pk) * 2,
                n = pk < 0 || pj < 0 ? 0 : pages[e] + 256 * pages[e + 1];
              if (!n) continue;
              const o = (Math.floor((n - 1) / 240) * 68 + 2 + j - pj * 64) * 16320 + ((n - 1) % 240) * 68 + 2 + k - pk * 64;
              crags[o] = Math.min(crags[o], 128 + (crags[o] - 128) * (1 - much) - 30 * much);
            }
        });
    }
  }
  /** Winter ground was laid over the boulders like a cloth. Take those mounds away and leave the hollow that wind and sun melt round a stone.
      tools/bake_stones.py carves the same bowl. Call it before anything reads the ground. */
  carve(ground) {
    const { w, h, step, west, north } = ground,
      was = new Map();
    for (let i = 0; i < this.n; i++) {
      const d = this.dig[i] * 0.08;
      if (!d) continue;
      const q = i * 4,
        x = (this.at[q] - west) / step - 0.5,
        z = (this.at[q + 2] - north) / step - 0.5,
        l = this.form[q] / 2 + 1.6,
        b = this.form[q + 1] / 2 + 1.6,
        turn = ((this.at[q + 3] % 256) / 128) * Math.PI,
        c = Math.cos(turn),
        s = Math.sin(turn),
        r = l / step;
      for (let j = Math.max(Math.ceil(z - r), 0); j <= Math.min(z + r, h - 1); j++)
        for (let k = Math.max(Math.ceil(x - r), 0); k <= Math.min(x + r, w - 1); k++) {
          const dx = (k - x) * step,
            dz = (j - z) * step,
            t = Math.min(Math.max((Math.hypot((dx * c + dz * s) / l, (dz * c - dx * s) / b) - 0.45) / 0.55, 0), 1),
            down = d * (1 - t * t * (3 - 2 * t)),
            o = j * w + k;
          if (down < 1e-3) continue;
          let first = was.get(o); // two stones side by side share one hollow, the deeper one counts
          if (first === undefined) was.set(o, (first = ground.at(k, j)));
          if (first - down < ground.at(k, j)) ground.lay(k, j, first - down);
        }
    }
    ground.settle();
  }
  /** The kind of the stone (0 boulder, 1 block of a cliff, 2 scree) that covers this spot of the ground, whose height there is y; -1: none. */
  over(x, z, y) {
    if (!this.n) return -1;
    const { across, at: A, form: F, shapes: S } = this, u = x - this.west, v = z - this.north, i0 = Math.max(Math.floor((u - WIDEST) / CELL), 0), i1 = Math.min(Math.floor((u + WIDEST) / CELL), across - 1), j0 = Math.max(Math.floor((v - WIDEST) / CELL), 0), j1 = Math.min(Math.floor((v + WIDEST) / CELL), this.cells / across - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = this.start[j * across + i], e = this.start[j * across + i + 1]; k < e; k++) {
      const q = k * 4, dx = x - A[q], dz = z - A[q + 2], L = F[q], W = F[q + 1], far = 0.55 * (L + W);
      if (dx > far || dx < -far || dz > far || dz < -far) continue;
      const turn = ((A[q + 3] % 256) / 128) * Math.PI, co = Math.cos(turn), si = Math.sin(turn), a = dx * co + dz * si, b = dz * co - dx * si;
      if (Math.abs(a) > 0.5 * L || Math.abs(b) > 0.5 * W) continue;
      const h = y + 0.02 + (this.trim[k] === 255 ? 0 : Math.min(this.trim[k], 100) / 100) - A[q + 1] + (F[q + 3] >> 18) * 0.0625 * b; // what stands out less than its trim is pushed under the snow (see `cut`)
      if (h < 0 && h > -F[q + 2] && S.outside(this.shapeOf(F[q + 3]), a / L, h / F[q + 2], b / W) < 0) return (F[q + 3] >> 8) & 3;
    }
    return -1;
  }
  /** Does a ball at p with radius r touch a stone? Returns null, or the deepest touch: { stone, point, normal, depth, speed }.
      depth: how far to push the ball along normal. speed: how fast v runs into the stone, m/s, never negative.
      The answer is one shared object: read it before the next call. Nothing is allocated. */
  hit(p, v, r) {
    if (!this.n) return null;
    const { across } = this,
      x = p.x - this.west,
      z = p.z - this.north,
      reach = WIDEST + r,
      i0 = Math.max(Math.floor((x - reach) / CELL), 0),
      i1 = Math.min(Math.floor((x + reach) / CELL), across - 1),
      j0 = Math.max(Math.floor((z - reach) / CELL), 0),
      j1 = Math.min(Math.floor((z + reach) / CELL), this.cells / across - 1),
      A = this.at,
      F = this.form,
      S = this.shapes;
    let best = 0,
      hit = null;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = j * across + i;
        for (let k = this.start[c], e = this.start[c + 1]; k < e; k++) {
          const q = k * 4,
            dx = p.x - A[q],
            dz = p.z - A[q + 2],
            L = F[q],
            W = F[q + 1],
            far = 0.55 * (L + W) + r;
          if (dx > far || dx < -far || dz > far || dz < -far) continue;
          const lean = (F[q + 3] >> 18) * 0.0625,
            H = F[q + 2],
            dy = p.y - A[q + 1],
            more = r + 0.5 * W * lean;
          if (dy > more || dy < -H - more) continue;
          const turn = ((A[q + 3] % 256) / 128) * Math.PI,
            co = Math.cos(turn),
            si = Math.sin(turn),
            a = dx * co + dz * si,
            b = dz * co - dx * si;
          if (Math.abs(a) > 0.5 * L + r || Math.abs(b) > 0.5 * W + r) continue;
          const s = this.shapeOf(F[q + 3]),
            y = dy + lean * b,
            h = 0.03 + 0.02 * W, // over this length the slope of the surface is taken
            f = S.outside(s, a / L, y / H, b / W),
            ga = (S.outside(s, (a + h) / L, y / H, b / W) - S.outside(s, (a - h) / L, y / H, b / W)) / (2 * h),
            gy = (S.outside(s, a / L, (y + h) / H, b / W) - S.outside(s, a / L, (y - h) / H, b / W)) / (2 * h),
            gb = (S.outside(s, a / L, y / H, (b + h) / W) - S.outside(s, a / L, y / H, (b - h) / W)) / (2 * h) + gy * lean,
            g = Math.sqrt(ga * ga + gy * gy + gb * gb) || 1e-6,
            deep = r - f / g;
          if (deep > best) {
            best = deep;
            hit = this.found;
            hit.stone = k;
            hit.normal.x = (ga * co - gb * si) / g;
            hit.normal.y = gy / g;
            hit.normal.z = (gb * co + ga * si) / g;
            hit.depth = deep;
          }
        }
      }
    if (hit) {
      const n = hit.normal,
        d = r - best;
      hit.point.x = p.x - n.x * d;
      hit.point.y = p.y - n.y * d;
      hit.point.z = p.z - n.z * d;
      hit.speed = Math.max(0, -(v.x * n.x + v.y * n.y + v.z * n.z));
    }
    return hit;
  }
}
