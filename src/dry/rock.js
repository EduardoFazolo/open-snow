// What the picture shows of the mountain itself where no snow covers it, in numbers: `ground.dry(x, z)`. The same rule, the same maps and the same noise as the paint of the ground (`surfaceFn` and its
// helpers in src/terrain-view.js), for an eye some three metres away: change both together. What is left out is the scanned surface of the stone, which frays the edge of the snow by a hand's width.
// tools/check/dry.mjs holds it against the picture itself. Everything counted from the origin is rounded as the chip rounds it (`f32`), or its blocks would lie elsewhere.
import { soilAt, straw } from './soil.js';
const f32 = Math.fround, S = 96,
  SIZES = 7, PM = 0.01, // metres of rock a pixel of the picture covers
  step = (a, b, x) => { const t = (x - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); },
  clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t,
  fract = x => x - Math.floor(x),
  hash = (x, y) => { let a = fract(f32(x * f32(0.1031))), b = fract(f32(y * f32(0.1031))), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); return fract((a + d + b + d) * (c + d)); };
/** The blocks of each size: how they are turned, stretched and set (`joints`), and how much they count. */
const LAYERS = Array.from({ length: SIZES }, (_, i) => {
  const a = i * 2.17 + 0.4, l = 61 * 0.37 ** i;
  return { l, am: 0.8 ** i, c: Math.cos(a), s: Math.sin(a), lean: 0.32 * Math.sin(i * 1.7 + 1), kx: 1.15 + 0.45 * Math.sin(a * 3.1), ky: 2.05 + 0.45 * Math.sin(a * 1.9), kz: 1.5 + 0.45 * Math.sin(a * 2.3), set: i * 1.9,
    straight: i < 4 ? step(0.012, 0.05, PM / l) : 1, wide: clamp((PM / l) * 2.2, 0.03, 0.2), chip: PM < l * 0.1 ? 0.22 * (1 - step(0.05, 0.1, PM / l)) : 0, plain: step(0.004, 0.05, PM / l) }; // prettier-ignore
});

/** Pages of the rock's shape (crags.r8, tools/bake_crags.py): 64 m wide with a rim, 1 m a number; with the smallest maps 2 m. In a test they come out of the whole map. In the game the page has given that back,
    and only the chip still has it: there the few pages round him are read back, a picture or two after he comes near. */
export class Pages {
  #have = new Map();
  #from = [1e9, 1e9];
  /** index: two bytes for every 64 m; across: how many of those in a row; whole: all pages in one picture of 16320 numbers a row, while it is there; half: the chip has every second number only. */
  constructor({ index, across, west, north, whole, half }) {
    Object.assign(this, { index: index.slice(), across, west, north, whole, side: half ? 34 : 68, half });
  }
  number(i, j) {
    if (i < 0 || j < 0 || i >= this.across) return 0;
    const o = (j * this.across + i) * 2;
    return o + 1 < this.index.length ? this.index[o] + 256 * this.index[o + 1] : 0;
  }
  get(n) {
    const got = this.#have.get(n);
    if (got !== undefined || !this.whole?.length) return got;
    const { side, half } = this, out = new Uint8Array(side * side), o = Math.floor((n - 1) / 240) * 68 * 16320 + ((n - 1) % 240) * 68, k = half ? 2 : 1;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) out[j * side + i] = this.whole[o + j * k * 16320 + i * k];
    this.#have.set(n, out);
    return out;
  }
  /** Brings the pages round x, z from the chip. map: its picture of all of them. */
  follow(device, map, x, z) {
    if (Math.hypot(x - this.#from[0], z - this.#from[1]) < 24) return;
    this.#from = [x, z];
    const i = Math.floor((x - this.west) / 64), j = Math.floor((z - this.north) / 64), { side } = this, near = new Set(), want = [];
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const n = this.number(i + a, j + b); if (n) near.add(n); }
    for (const n of near) if (!this.#have.has(n)) (this.#have.set(n, null), want.push(n));
    for (const n of this.#have.keys()) if (!near.has(n)) this.#have.delete(n);
    if (!want.length) return;
    const row = 256, buffer = device.createBuffer({ label: 'rock round him', size: want.length * side * row, usage: 1 | 8 }), go = device.createCommandEncoder(); // read by the page, written by the chip
    want.forEach((n, k) => go.copyTextureToBuffer({ texture: map, origin: [((n - 1) % 240) * side, Math.floor((n - 1) / 240) * side] }, { buffer, offset: k * side * row, bytesPerRow: row }, [side, side]));
    device.queue.submit([go.finish()]);
    buffer.mapAsync(1).then(() => {
      const all = new Uint8Array(buffer.getMappedRange());
      want.forEach((n, k) => {
        if (this.#have.get(n) !== null) return; // he is past it already
        const out = new Uint8Array(side * side);
        for (let j = 0; j < side; j++) out.set(all.subarray((k * side + j) * row, (k * side + j) * row + side), j * side);
        this.#have.set(n, out);
      });
      buffer.destroy();
    }, () => { for (const n of want) this.#have.delete(n); this.#from = [1e9, 1e9]; });
  }
}

export class Dry {
  stones = null; // the loose stones (src/stone-field.js)
  #out = { stone: 0, scree: 0, turf: 0 };
  #n = new Float64Array(4); // the noise: value, and which way it rises
  #crag = new Float64Array(4);
  #lay = new Float64Array(4);
  #soil = [0, 0]; // how much of what is bare at the place last asked for is grass, and loose stones
  #first = (x, y, z) => this.#nz(x, y, z)[0];
  /** ground: its heights and its map of rock. noise: the bytes of noiseTexture(). stone: how the rock is layered, 2000 x 2000 cells of 20 m (tools/bake_stone.py). pages: see above. half: the chip has every second number of the map of rock only. */
  constructor({ ground, walls, noise, stone, pages, half }) {
    Object.assign(this, { ground, walls, noise, pages, half });
    // Of the layers only what lies on this map is kept.
    const a = Math.max(Math.floor((ground.west + 20000) / 20) - 1, 0), b = Math.max(Math.floor((ground.north + 20000) / 20) - 1, 0), w = Math.min(Math.ceil((ground.w * ground.step) / 20) + 4, 2000 - a), h = Math.min(Math.ceil((ground.h * ground.step) / 20) + 4, 2000 - b);
    this.beds = { a, b, w, h, data: new Uint8Array(w * h * 4) };
    if (stone.length >= 16e6) for (let j = 0; j < h; j++) this.beds.data.set(stone.subarray(((b + j) * 2000 + a) * 4, ((b + j) * 2000 + a + w) * 4), j * w * 4);
    this.wide = new Int16Array(Math.ceil(ground.cw / 8) * Math.ceil(ground.ch / 8)).fill(-1); // how much rock in squares of 32 m, worked out when first asked for
  }
  #nz(x, y, z) {
    const d = this.noise, o = this.#n, u = f32(x * 4) - 0.5, v = f32(y * 4) - 0.5, w = f32(z * 4) - 0.5, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w), f = u - i, g = v - j, h = w - k,
      i0 = (((i % S) + S) % S) * 4, i1 = i0 === (S - 1) * 4 ? 0 : i0 + 4, j0 = (((j % S) + S) % S) * S * 4, j1 = j0 === (S - 1) * S * 4 ? 0 : j0 + S * 4, k0 = (((k % S) + S) % S) * S * S * 4, k1 = k0 === (S - 1) * S * S * 4 ? 0 : k0 + S * S * 4,
      a = (1 - f) * (1 - g), b = f * (1 - g), c = (1 - f) * g, e = f * g, p = k0 + j0, q = k0 + j1, r = k1 + j0, s = k1 + j1;
    for (let m = 0; m < 4; m++) {
      const t = ((d[p + i0 + m] * a + d[p + i1 + m] * b + d[q + i0 + m] * c + d[q + i1 + m] * e) * (1 - h) + (d[r + i0 + m] * a + d[r + i1 + m] * b + d[s + i0 + m] * c + d[s + i1 + m] * e) * h) / 255;
      o[m] = m ? (t - 0.5) * 4.05 : t;
    }
    return o;
  }
  /** One cell of the map of rock at a fineness: 0 is 4 m, every step twice as wide. 0..255 */
  #mean(level, i, j) {
    const { control: c, cw, ch } = this.ground, n = 1 << level, w = Math.max(cw >> level, 1), h = Math.max(ch >> level, 1);
    i = clamp(i, 0, w - 1), j = clamp(j, 0, h - 1);
    if (level < 3) {
      let sum = 0;
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) sum += c.of ? c.of(i * n + a, j * n + b, 1) : c[((j * n + b) * cw + i * n + a) * 4 + 1];
      return sum / (n * n);
    }
    if (level > 3) return (this.#mean(level - 1, i * 2, j * 2) + this.#mean(level - 1, i * 2 + 1, j * 2) + this.#mean(level - 1, i * 2, j * 2 + 1) + this.#mean(level - 1, i * 2 + 1, j * 2 + 1)) / 4;
    const o = j * Math.ceil(cw / 8) + i;
    if (this.wide[o] < 0) {
      let sum = 0;
      for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) sum += c.of ? c.of(i * 8 + a, j * 8 + b, 1) : c[((j * 8 + b) * cw + i * 8 + a) * 4 + 1];
      this.wide[o] = Math.round(sum / 64);
    }
    return this.wide[o];
  }
  #one(level, x, z) {
    const g = this.ground, n = 4 << level, u = (x - g.west) / n - 0.5, v = (z - g.north) / n - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j;
    return ((this.#mean(level, i, j) * (1 - f) + this.#mean(level, i + 1, j) * f) * (1 - h) + (this.#mean(level, i, j + 1) * (1 - f) + this.#mean(level, i + 1, j + 1) * f) * h) / 255;
  }
  /** The map of rock as the chip reads it: smooth, at any fineness. */
  #rock(level, x, z) {
    level += this.half ? 1 : 0;
    const a = Math.floor(level), t = level - a;
    return t > 0.01 ? this.#one(a, x, z) * (1 - t) + this.#one(a + 1, x, z) * t : this.#one(a, x, z);
  }
  /** Another number of that map (0 how groomed, 3 untouched islands), smooth. */
  #ctl(k, x, z) {
    const g = this.ground, c = g.control, u = clamp((x - g.west) / 4 - 0.5, 0, g.cw - 1.001), v = clamp((z - g.north) / 4 - 0.5, 0, g.ch - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j,
      at = (a, b) => (c.of ? c.of(a, b, k) : c[(b * g.cw + a) * 4 + k]);
    return ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - h) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * h) / 255;
  }
  /** How the rock is layered at a place, 0..1 each, smooth. */
  #bed(x, z, k) {
    const { a, b, w, h, data } = this.beds, u = clamp((x + 20000) / 20 - 0.5 - a, 0, w - 1.001), v = clamp((z + 20000) / 20 - 0.5 - b, 0, h - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = (j * w + i) * 4 + k, r = w * 4;
    return ((data[o] * (1 - f) + data[o + 4] * f) * (1 - g) + (data[o + r] * (1 - f) + data[o + r + 4] * f) * g) / 255;
  }
  /** `heldAt`: the frame of the layers before it is rounded, three numbers. */
  #frame(x, z, out) {
    const { sin } = Math, a = sin(x * 0.31 + 1.7 * sin(z * 0.17)) + 0.6 * sin(z * 0.83 - 1.3 * sin(x * 0.47)) + 0.35 * sin(x * 2.1 + 2 * sin(z * 1.7)), b = sin(z * 0.27 + 1.9 * sin(x * 0.21)) + 0.6 * sin(x * 0.71 - 1.3 * sin(z * 0.53)) + 0.35 * sin(z * 2.3 + 2 * sin(x * 1.9));
    out[0] = this.#bed(x, z, 0) * 3 + a * 0.08, out[1] = this.#bed(x, z, 2) * 8 + b * 0.08, out[2] = this.#bed(x, z, 3) * 8 + (a - b) * 0.08;
    return out;
  }
  /** `heldSeam`: where the frame of the blocks jumps snow lies over the seam. */
  #seam(x, z, much, up) {
    if (much < 0.02 || up < 0.62) return much;
    const v = this.#frame(x, z, F0), a = this.#frame(x + 0.5, z, F1), b = this.#frame(x, z + 0.5, F2);
    let near = 1e9;
    for (let k = 0; k < 3; k++) { const f = fract(v[k] + 0.5); near = Math.min(near, Math.min(f, 1 - f) / Math.max(Math.hypot((a[k] - v[k]) * 2, (b[k] - v[k]) * 2), 1e-4)); }
    // Here the chip reads the noise by its own measure: one cell of it is 1, not 24.
    const t = this.#nz((x / 3.7) * 24, (z / 3.7) * 24, 7.2)[0] + 0.6 * this.#nz((x / 1.3) * 24, (z / 1.3) * 24, 16.8)[0] + 0.4 * this.#nz((x / 0.41) * 24, (z / 0.41) * 24, 2.4)[0] - 1;
    return much * mix(1, step(0.75, 1, near + t * 2.6), step(0.62, 0.76, up));
  }
  /** `cragAt`: how far the rock stands over the winter surface, its slope east and south, and whether it is known here. */
  #shape(x, z) {
    const o = this.#crag.fill(0), { pages, ground: g } = this, u = x - g.west, v = z - g.north;
    if (u < 2 || v < 2 || u > g.w * g.step - 2 || v > g.h * g.step - 2) return o;
    const m = pages.half ? 0.5 : 1, cx = Math.floor(u * m), cz = Math.floor(v * m), fx = u * m - cx - 0.5, fz = v * m - cz - 0.5, i = cx / m, j = cz / m, pi = Math.floor(i / 64), pj = Math.floor(j / 64), n = pages.number(pi, pj), page = n && pages.get(n);
    if (!page) return o;
    const { side } = pages, ai = 2 * m + (i - pi * 64) * m, aj = 2 * m + (j - pj * 64) * m;
    for (let r = 0; r < 3; r++) {
      const q = (aj + r - 1) * side + ai, a = page[q - 1], b = page[q], c = page[q + 1], wz = r === 0 ? 0.5 * (0.5 - fz) ** 2 : r === 1 ? 0.75 - fz * fz : 0.5 * (0.5 + fz) ** 2, ez = r === 0 ? fz - 0.5 : r === 1 ? -2 * fz : fz + 0.5,
        row = a * 0.5 * (0.5 - fx) ** 2 + b * (0.75 - fx * fx) + c * 0.5 * (0.5 + fx) ** 2;
      o[0] += row * wz, o[1] += (a * (fx - 0.5) - b * 2 * fx + c * (fx + 0.5)) * wz, o[2] += row * ez;
    }
    const qx = u - pi * 64, qz = v - pj * 64, gx = Math.min(qx, 64 - qx), gz = Math.min(qz, 64 - qz);
    let keep = 1;
    if (gx < 6 && !pages.number(pi + (qx < 32 ? -1 : 1), pj)) keep *= step(0, 6, gx);
    if (gz < 6 && !pages.number(pi, pj + (qz < 32 ? -1 : 1))) keep *= step(0, 6, gz);
    o[0] = (o[0] - 128) * 0.05 * keep, o[1] *= 0.05 * m * keep, o[2] *= 0.05 * m * keep, o[3] = keep;
    return o;
  }
  /** What shows at x, z: { stone, scree, turf }, each 0..1, all 0 where snow covers it. One shared object: read it before you ask again. */
  at = (x, z) => {
    const out = this.#out, s = this.ground.sample(x, z), { y, gx, gz } = s;
    out.stone = out.scree = out.turf = 0;
    const loose = this.stones?.over(x, z, y) ?? -1;
    if (loose >= 0) return (out[loose === 2 ? 'scree' : 'stone'] = 1), out;
    const bare = this.#bare(x, z, y, gx, gz), [grass, stones] = this.#soil;
    if (bare) (out.turf = bare * grass), (out.scree = bare * stones), (out.stone = bare * Math.max(1 - grass - stones, 0));
    return out;
  };
  /** How far the drawn rock stands over the ground at x, z, without its small blocks: metres, 0 on snow. */
  rise(x, z) {
    const on = step(0.16, 0.5, this.#rock(0, x, z)) * (1 - (this.walls ? Math.min(this.walls.share(x, z), 1) : 0)), o = on ? this.#shape(x, z) : null;
    return on ? clamp(o[0], -1.2, 5) * o[3] * on : 0;
  }
  /** How much bare rock the paint shows: the sums of `surfaceFn`, one after the other. */
  #bare(x, z, y, gx, gz) {
    const long = 1 / Math.hypot(gx, 1, gz), up0 = long, zone = this.walls ? this.walls.share(x, z) : 0, shape = Math.min(zone, 1),
      lift = Math.max(Math.log2(Math.max(PM / 4, 0.7 / Math.max(up0, 0.12))), 0), run = this.#ctl(0, x, z);
    const known = Math.max(this.#rock(lift, x, z), step(0.1, 0.55, this.#rock(lift + 3, x, z)) * 0.085 * (1 - run)), whole = Math.max(known, shape * 0.55);
    if (whole < 0.02) return 0;
    const much = mix(this.#seam(x, z, whole, up0), whole, shape);
    if (much < 0.02) return 0;
    const crag = this.#shape(x, z), own = crag[3], sx1 = -gx - crag[1] * (1 - shape), sz1 = -gz - crag[2] * (1 - shape), lr = 1 / Math.hypot(sx1, 1, sz1), nx = sx1 * lr, ny = lr, nz = sz1 * lr;
    // The mesh stands on the laser's own shape (`relief`): the noise is asked at that height.
    const mapped = step(0.16, 0.5, this.#rock(0, x, z)), on = Math.max(mapped, shape);
    let wy = y + clamp(crag[0], -1.2, 5) * crag[3] * mapped * (1 - shape);
    const a2 = this.#nz(x / 13 + 5, wy / 13 + 5, z / 13 + 5)[0], groomed = mix(run, step(0.4, 0.66, run + (a2 - 0.5) * 0.3), step(0, 0.1, this.#ctl(3, x, z))), C0 = clamp(much, 0, 0.995) * (1 - groomed);
    if (C0 <= 0.02) return 0;
    const lay = this.#frame(x, z, this.#lay), layered = Math.floor(lay[0] + 0.5) / 3, lbx = ((Math.floor(lay[1] + 0.5) / 8) * 255 - 128) / 127, lbz = ((Math.floor(lay[2] + 0.5) / 8) * 255 - 128) / 127, lby = Math.sqrt(Math.max(1 - lbx * lbx - lbz * lbz, 0.03)), lb = 1 / Math.hypot(lbx, lby, lbz),
      bx = lbx * lb, by = lby * lb, bz = lbz * lb, al = 1 / Math.hypot(bz + 1e-3, bx), ax = (bz + 1e-3) * al, az = -bx * al, dx = by * az, dy = bz * ax - bx * az, dz = -by * ax, sx = mix(1.4, 3.4, layered);
    if (on > 0.004) wy += this.#blocks((x * ax + z * az) / sx, x * bx + wy * by + z * bz, (x * dx + wy * dy + z * dz) / 1.5, crag[3] * (1 - shape), 0.8 * shape) * on * mix(0.25 + 0.75 * step(0.9, 0.6, ny), step(0.76, 0.5, ny), shape) * ny;
    const soil = this.#soil;
    soil[0] = soil[1] = 0;
    let t9 = 0.5;
    if (shape < 1) {
      const t3 = this.#nz(x / 2.9 + 41, wy / 2.9 + 41, z / 2.9 + 41)[0]; t9 = this.#nz(x / 0.83 + 43, wy / 0.83 + 43, z / 0.83 + 43)[0]; const o = soilAt(wy, ny, nz, crag[0] * own, t3 * 0.65 + t9 * 0.35, a2 * 0.5 + t3 * 0.2 + t9 * 0.3);
      soil[0] = o[0] * (1 - shape), soil[1] = o[1] * (1 - shape);
    }
    const qx = f32((x * ax + z * az) / sx), qy = f32(x * bx + wy * by + z * bz), qz = f32((x * dx + wy * dy + z * dz) / 1.5);
    let F = 0, Fb = 0, gap = 0, rx = 0, ry = 0, rz = 0;
    for (let i = 0; i < SIZES; i++) {
      if (i > 3 && soil[0] + soil[1] >= 0.99) break; // hidden under grass and loose stones
      const L = LAYERS[i], l = L.l, n = this.#nz(qx / l + i * 3.7, qy / l + i * 3.7, qz / l + i * 3.7), t0 = n[0], made = i < 4 ? 1 - 0.88 * shape : 1;
      let v = t0 - 0.5, u1 = (n[1] / sx) * 0.13, u2 = n[2] * 0.13, u3 = (n[3] / 1.5) * 0.13;
      if (i > 0 && i < 6) {
        const b = this.#block(L, qx / l, qy / l, qz / l, n, qx, qy, qz, i);
        v = v * mix(1.45, 0.85, L.straight) + ((b[3] - 0.5) * 0.14 + (b[4] * b[0] + b[5] * b[1] + b[6] * b[2]) * 0.8) * mix(0.12, 1, L.straight);
        u1 += b[0] * 0.62, u2 += b[1] * 0.62, u3 += b[2] * 0.62;
        gap = Math.max(gap, (1 - step(L.wide * 0.4, L.wide * 1.5, 0.5 - Math.max(Math.abs(b[4]), Math.abs(b[5]), Math.abs(b[6])))) * (0.03 / L.wide) * step(0.35, 0.65, b[3] + t0 - 0.5));
      }
      F += v * L.am * mix(1, made, 0.6);
      if (i === 3) Fb = F;
      const k = made * mix(i > 3 ? 0.3 + 0.25 * shape : 0.3, 1, L.plain);
      rx += (ax * u1 + bx * u2 + dx * u3) * k, ry += (by * u2 + dy * u3) * k, rz += (az * u1 + bz * u2 + dz * u3) * k;
    }
    F = mix(F, Fb + (t9 - 0.5) * 0.5, soil[0] + soil[1]), gap *= 1 - soil[0] - soil[1];
    const beds = layered * (1 - soil[0] - soil[1]);
    if (beds > 0.01) {
      const warp = this.#nz(x / 27 + 4, wy / 27 + 4, z / 27 + 4)[0], deep = x * bx + wy * by + z * bz;
      for (let i = 0, bl = 13; i < 2; i++, bl = 2.1) {
        const m = bl * 0.55, sb = deep / bl + warp * 1.6 + (this.#nz(x / m + 2, wy / m + 2, z / m + 2)[0] - 0.5) * 0.42, fb = fract(sb), hb = hash(Math.floor(sb), i + 3), tread = step(0.62, 0.8, fb) * step(1, 0.94, fb), k = (0.35 - tread * 1.1) * beds * (0.25 + 0.5 * hb);
        F -= tread * beds * 0.3 * (0.4 + 1.2 * hb);
        rx += bx * k, ry += by * k, rz += bz * k;
      }
    }
    const down = rx * nx + ry * ny + rz * nz, hx = nx - (rx - nx * down), hy = ny - (ry - ny * down), hz = nz - (rz - nz * down), up = hy / Math.hypot(hx, hy, hz) - ny,
      c1 = Math.max(C0, 1 - C0), far1 = 5.5556 * (1 - ((1 - c1) / c1) ** 0.1186) * (C0 > 0.5 ? 1 : -1), real = clamp(crag[0] * 0.95 + 0.05, -0.75, 0.75) + (step(0.8, 0.42, ny) - 0.5) * 1.1;
    let E = mix(far1 * 0.3 + F - gap * 0.35, far1 * 0.12 + F * 0.42 + real * 0.62 - gap * 0.1, own) - up * mix(0.6, 0.42, own) * (1 - 0.7 * (soil[0] + soil[1]));
    E += 1.6 * step(0.46, 0.27, up0) * (1 - shape) + shape * (1.5 * step(0.74, 0.46, ny + clamp(up, -0.4, 0.4) * 0.45 * step(0.42, 0.6, ny)) - 0.12);
    if (soil[0] > 0) E += soil[0] * (straw(x, wy, z, this.#first) - 0.5) * 0.4;
    E += soil[1] * 0.03; // the tops of loose stones stand out of thin snow first: their mean, not every single one
    return step(-SOFT, SOFT, E - 1.7 * (1 - step(0.02, 0.06, C0)));
  }
  /** `joints`, `shifted` and `block`: its four numbers, and where in the block the place lies. */
  #block(L, px, py, pz, t, qx, qy, qz, i) {
    const ax = L.c * px + L.s * pz, ay = py + L.lean * px, az = L.c * pz - L.s * px, t0 = t[0];
    let x = ax * L.kx + t[1] * 0.16 + t0 * 0.9 + L.set, y = ay * L.ky + t[2] * 0.16 + t0 * 1.3 + L.set, z = az * L.kz + t[3] * 0.16 + t0 * 0.7 + L.set;
    if (L.chip && qx !== undefined) { const m = L.l * 0.21, k = this.#nz(qx / m + 13 + i, qy / m + 13 + i, qz / m + 13 + i); x += k[1] * L.chip, y += k[2] * L.chip, z += k[3] * L.chip; }
    const o = BLOCK, row = Math.floor(y); x += hash(row, 1.7), z += hash(row, 5.3);
    const cx = Math.floor(x), cz = Math.floor(z);
    const a = fract(f32(cx * f32(0.1031))), b = fract(f32(row * f32(0.103))), c = fract(f32(cz * f32(0.0973))), d = fract(f32(cx * f32(0.1099))), e = a * (d + 33.33) + b * (c + 33.33) + c * (a + 33.33) + d * (b + 33.33), A = a + e, B = b + e, C = c + e, D = d + e;
    o[0] = fract((A + B) * C) - 0.5, o[1] = fract((A + C) * B) - 0.5, o[2] = fract((B + C) * D) - 0.5, o[3] = fract((C + D) * A), o[4] = x - cx - 0.5, o[5] = y - row - 0.5, o[6] = z - cz - 0.5;
    return o;
  }
  /** `relief`: how far the blocks of 3 m to 40 cm push the surface out. known: where the laser gave the rock's shape; small: where it is known down to 25 cm, and only the small ones are added. */
  #blocks(qx, qy, qz, known, small) {
    let out = 0;
    for (let i = known > 0 ? 3 : 4; i < 6 && (known > 0 || small > 0); i++) {
      const L = LAYERS[i], l = L.l, n = this.#nz(qx / l + i * 3.7, qy / l + i * 3.7, qz / l + i * 3.7), t0 = n[0], b = this.#block(L, qx / l, qy / l, qz / l, n);
      out += ((t0 - 0.5) * 0.24 + (b[3] - 0.5) * 0.12 + (b[4] * b[0] + b[5] * b[1] + b[6] * b[2]) * 0.24) * l * Math.max(known, i > 3 ? small : 0);
    }
    return out;
  }
}
const SOFT = 0.018, F0 = new Float64Array(3), F1 = new Float64Array(3), F2 = new Float64Array(3), BLOCK = new Float64Array(7);
