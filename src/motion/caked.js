// Snow that sticks to him. Clothes, boots, gloves, helmet, hood and deck are laid out in small fields; each knows how thick the snow on it is, and how damp.
// It lies where it really landed: where a field was pressed into the snow, where thrown snow hit it, where flakes could settle.
// It leaves in pieces when he is shaken, wears off in the wind of the ride, and melts slowly into dark damp cloth.
// Like the cloth it knows no chance and no clock: the same ride leaves the same snow.
import { SHEET } from './cloth.js';
import { HELMET, fabricOf } from './wardrobe.js';

const { sin, cos, sqrt, abs, min, max, exp, PI, floor, hypot, atan2 } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x, a, b) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
const at = (rows, y, k) => {
  for (let i = 1; i < rows.length; i++)
    if (y <= rows[i][0] || i === rows.length - 1) {
      const t = clamp((y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]), 0, 1);
      return rows[i - 1][k] + (rows[i][k] - rows[i - 1][k]) * t;
    }
};
// The hard parts: U fields around the upright axis, R rows from y0 to y1; cut: [height, half width along the toes, along the board, middle]. The deck lies flat.
const BOOT = [[0.03, 0.15, 0.078, 0], [0.11, 0.145, 0.078, 0], [0.17, 0.1, 0.078, -0.03], [0.3, 0.09, 0.075, -0.03]];
const PARTS = [
  { name: 'deck', bone: 0, U: 26, R: 7, flat: true },
  ...[1, 2].map(bone => ({ name: 'boot' + bone, bone, U: 14, R: 6, y0: 0.03, y1: 0.3, cut: BOOT, dome: 0.4 })),
  { name: 'head', bone: 15, U: 16, R: 8, z: HELMET.z, y0: -0.18, y1: HELMET.top, cut: [[-0.18, 0.068, 0.064, -0.024], [-0.1, 0.092, 0.071, 0], [-0.03, 0.14, 0.107, -0.002], [0.03, 0.142, 0.115, 0], [0.096, 0.114, 0.092, 0.002], [HELMET.top, 0.017, 0.014, 0.003]], dome: 1 },
  ...[11, 12].map(bone => ({ name: 'glove' + bone, bone, U: 10, R: 6, y0: -0.17, y1: 0.015, cut: [[-0.17, 0.05, 0.024, 0], [-0.08, 0.055, 0.032, 0.005], [0.015, 0.05, 0.045, 0]], dome: 0.5 })),
  { name: 'seat', bone: 13, U: 14, R: 3, y0: -0.105, y1: 0.08, cut: [[-0.105, 0.08, 0.14, -0.012], [-0.05, 0.12, 0.17, -0.012], [0.08, 0.115, 0.165, -0.012]], dome: -0.5 },
];
const W = SHEET.width;
let row = SHEET.height, total = 0;
for (const p of PARTS) (p.row = row), (row += p.R + 2), (p.base = total), (total += p.U * p.R);
/** One field after the other in one picture; the first rows are those of the cloth. */
export const FIELD = { width: W, height: row };
const partOf = b => (b === 0 ? 0 : b === 1 || b === 2 ? b : b === 15 ? 3 : b === 11 || (b >= 18 && b < 22) ? 4 : b === 12 || (b >= 22 && b < 26) ? 5 : b === 13 ? 6 : -1);
/** Where a corner of a hard part lies in that picture. */
export function lie(bone, x, y, z, out) {
  const p = PARTS[partOf(bone)];
  if (!p) return false;
  if (p.flat) {
    out[0] = 1.5 + clamp((z + 0.78) / 1.56, 0, 1) * (p.U - 1);
    out[1] = p.row + 1.5 + clamp((x + 0.148) / 0.296, 0, 1) * (p.R - 1);
  } else {
    out[0] = 1.5 + ((atan2(z - (p.z ?? 0), x - at(p.cut, y, 3)) + PI) / (2 * PI)) * p.U;
    out[1] = p.row + 1.5 + clamp((y - p.y0) / (p.y1 - p.y0), 0, 1) * (p.R - 1);
  }
  return true;
}
/** How many fields go round at this height of the picture. 0: it does not go round. */
export const around = y => { const p = PARTS.findLast(p => p.row <= y); return !p || p.flat ? 0 : p.U; };

const DEEP = 0.0095; // metres that hold on to a part at most
const hash = (i, n) => { let h = Math.imul(i + 1, 374761393) + Math.imul(n + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32; };

export class Caked {
  /** metres of snow, damp 0..1 for each field */
  sheet = new Float32Array(FIELD.width * FIELD.height * 2);
  /** What comes off him: ({ point, velocity, normal, size, count, wet }); the object is used again. */
  onShed = null;
  snowfall = 0; // 0..1: flakes in the air
  shaking = 0; // 0..1: he shakes it off; fades by itself
  #tick = 0;
  #known = false;
  constructor(cloth) {
    this.cloth = cloth;
    const n = (this.n = cloth.count + total);
    this.thick = new Float32Array(n);
    this.damp = new Float32Array(n);
    this.p = new Float64Array(3 * n); // where each field is in the world
    this.now = new Float64Array(3 * n);
    this.v = new Float64Array(3 * n); // and how it moves
    this.normal = new Float32Array(3 * n);
    this.spot = new Int32Array(n);
    this.part = new Uint8Array(n);
    this.rest = new Float64Array(6 * total);
    this.parts = [...cloth.pieces, ...PARTS];
    this.names = this.parts.map(p => p.name);
    this.clean = new Float32Array(n).fill(1); // 0: nothing lies here (under the boots)
    cloth.pieces.forEach((p, k) => {
      for (let i = 0; i < p.U * p.R; i++) (this.spot[p.base + i] = 2 * ((p.row + 1 + floor(i / p.U)) * W + 1 + (i % p.U))), (this.part[p.base + i] = k);
    });
    PARTS.forEach((p, k) => {
      for (let r = 0; r < p.R; r++)
        for (let c = 0; c < p.U; c++) {
          const i = p.base + r * p.U + c, o = 6 * i, m = cloth.count + i;
          this.spot[m] = 2 * ((p.row + 1 + r) * W + 1 + c);
          this.part[m] = cloth.pieces.length + k;
          if (p.flat) {
            const z = -0.78 + (1.56 * c) / (p.U - 1);
            this.rest.set([-0.148 + (0.296 * r) / (p.R - 1), 0.03, z, 0, 1, 0], o);
            this.clean[m] = smooth(abs(abs(z) - 0.288), 0.07, 0.12);
          } else {
            const y = p.y0 + ((p.y1 - p.y0) * r) / (p.R - 1), a = -PI + (2 * PI * c) / p.U, A = at(p.cut, y, 1), B = at(p.cut, y, 2), up = p.dome * ((2 * r) / (p.R - 1) - 1);
            const nx = cos(a) / A, nz = sin(a) / B, l = hypot(nx, nz) / sqrt(max(0.02, 1 - up * up * 0.98));
            this.rest.set([at(p.cut, y, 3) + A * cos(a), y, (p.z ?? 0) + B * sin(a), nx / l, up, nz / l], o);
          }
        }
    });
    this.#takes();
  }
  /** How readily each field takes snow: whole patches stay almost bare, others hold a lot. */
  #takes() {
    const own = (this.own = new Float32Array(this.n));
    let start = 0;
    this.parts.forEach((p, k) => {
      for (let i = 0; i < p.U * p.R; i++) own[start + i] = min(1.45, (0.12 + 1.25 * hash(floor((i % p.U) / 3) + 9 * floor(i / p.U / 3), 40 + k) ** 1.6) * (0.35 + hash(start + i, 3)));
      start += p.U * p.R;
    });
    // Riding, the snow reaches boots and shins, thins out above the knee and leaves the rest of him alone.
    const reach = (this.reach = new Float32Array(this.n)), legs = this.cloth.pieces;
    for (let i = 0; i < this.n; i++) {
      const k = this.part[i], p = legs[k], y = p ? p.y0 + ((p.y1 - p.y0) * floor((i - p.base) / p.U)) / (p.R - 1) : 0;
      reach[i] = k < 2 ? 0.38 - 0.32 * smooth(y, 0.08, 0.45) : k === legs.length ? 0.9 : k > legs.length && k < legs.length + 3 ? 0.42 : 0.06;
    }
  }
  /** Rough cloth holds more snow than a smooth shell. */
  wear(o) {
    const bare = (this.bare ??= this.own.slice()), jacket = fabricOf(o, 'jacket').snow, trousers = fabricOf(o, 'trousers').snow, gloves = fabricOf(o, 'gloves').snow;
    const much = this.names.map(n => (/^(leg|seat)/.test(n) ? trousers : /^(arm|coat|hood)/.test(n) ? jacket : /^glove/.test(n) ? gloves : 1));
    for (let i = 0; i < this.n; i++) this.own[i] = bare[i] * much[this.part[i]];
  }
  /** A little from the ride before: boots, shins and deck. */
  start(much = 0.004) {
    for (let i = 0; i < this.n; i++) {
      const k = this.part[i] - this.cloth.pieces.length;
      const low = k === 0 || k === 1 || k === 2 ? 1 : this.part[i] < 2 ? 1 - smooth((i - this.cloth.pieces[this.part[i]].base) / this.cloth.pieces[0].U, 2, 6) : 0;
      this.thick[i] = low * much * (0.5 + hash(i, 7)) * this.clean[i];
    }
    this.#known = false;
    this.#write();
  }
  /** Thrown snow hits him. point, velocity: in the world, amount: litres, radius: metres. */
  pelt(point, velocity, amount, radius) {
    const V = hypot(velocity.x, velocity.y, velocity.z) || 1, dx = velocity.x / V, dy = velocity.y / V, dz = velocity.z / V, lay = (0.001 * amount) / (PI * radius * radius);
    for (let i = 0; i < this.n; i++) {
      const o = 3 * i, x = this.p[o] - point.x, y = this.p[o + 1] - point.y, z = this.p[o + 2] - point.z, d2 = x * x + y * y + z * z;
      if (d2 > radius * radius) continue;
      const face = -(this.normal[o] * dx + this.normal[o + 1] * dy + this.normal[o + 2] * dz);
      if (face > 0) this.#add(i, lay * face * 2 * (1 - d2 / (radius * radius)) * min(1, V / 6), DEEP);
    }
  }
  #add(i, much, most) {
    if (this.thick[i] < most) this.thick[i] = min(most, this.thick[i] + much * this.clean[i]);
  }

  /** bones: seen from the figure, root: where that is, under: the snow above the ground he rides on, metres; spray: powder thrown up by the ride, metres high. */
  update(b, root, dt, ground, { sink = 0, spray = 0, vel = null, riding = false } = {}) {
    if (!(dt > 0)) return this.#write();
    const { cloth, now, p, v, normal, thick, damp, parts } = this, N = cloth.count, still = !this.#known || dt > 0.25, tick = ++this.#tick;
    // where everything is now
    const { x: qx, y: qy, z: qz, w: qw } = root.quaternion, P = root.position;
    for (let k = 0; k < PARTS.length; k++) {
      const s = PARTS[k], { position: t, quaternion: r } = b[s.bone];
      const tx = 2 * (qy * t.z - qz * t.y), ty = 2 * (qz * t.x - qx * t.z), tz = 2 * (qx * t.y - qy * t.x);
      const X = t.x + qw * tx + qy * tz - qz * ty + P.x, Y = t.y + qw * ty + qz * tx - qx * tz + P.y, Z = t.z + qw * tz + qx * ty - qy * tx + P.z;
      const a = qw * r.x + qx * r.w + qy * r.z - qz * r.y, c = qw * r.y - qx * r.z + qy * r.w + qz * r.x, d = qw * r.z + qx * r.y - qy * r.x + qz * r.w, w = qw * r.w - qx * r.x - qy * r.y - qz * r.z;
      const m0 = 1 - 2 * (c * c + d * d), m1 = 2 * (a * c + d * w), m2 = 2 * (a * d - c * w), m3 = 2 * (a * c - d * w), m4 = 1 - 2 * (a * a + d * d), m5 = 2 * (c * d + a * w), m6 = 2 * (a * d + c * w), m7 = 2 * (c * d - a * w), m8 = 1 - 2 * (a * a + c * c);
      for (let i = s.base, e = s.base + s.U * s.R; i < e; i++) {
        const o = 6 * i, g = 3 * (N + i), x = this.rest[o], y = this.rest[o + 1], z = this.rest[o + 2], nx = this.rest[o + 3], ny = this.rest[o + 4], nz = this.rest[o + 5];
        now[g] = m0 * x + m3 * y + m6 * z + X, now[g + 1] = m1 * x + m4 * y + m7 * z + Y, now[g + 2] = m2 * x + m5 * y + m8 * z + Z;
        normal[g] = m0 * nx + m3 * ny + m6 * nz, normal[g + 1] = m1 * nx + m4 * ny + m7 * nz, normal[g + 2] = m2 * nx + m5 * ny + m8 * nz;
      }
    }
    now.set(cloth.seen, 0);
    normal.set(cloth.normals, 0);
    if (still) {
      p.set(now), v.fill(0), (this.#known = true);
      return this.#write();
    }
    // the snow under each part: a plane, asked for only when it is near
    const speed = spray > 0.02 && vel ? vel.length() || 1 : 0;
    const dry = 1 - dt / 260, wet = min(1, dt / 45), melt = exp(-dt * (1 / 190));
    let start = 0;
    for (let k = 0; k < parts.length; k++) {
      const end = start + parts[k].U * parts[k].R;
      const mid = 3 * ((start + end) >> 1), mx = now[mid], my = now[mid + 1], mz = now[mid + 2];
      let h = -1e9, gx = 0, gz = 0, soft = 0;
      if (ground?.height) {
        h = ground.height(mx, mz);
        if (my - h > 1 + sink + spray) h = -1e9;
        else (gx = (ground.height(mx + 0.25, mz) - h) * 4), (gz = (ground.height(mx, mz + 0.25) - h) * 4), (soft = 1 - (ground.surface?.(mx, mz, 0) ?? 1));
      }
      const deck = k === cloth.pieces.length, sticks = deck ? 0.7 : k >= cloth.pieces.length + 3 && k < cloth.pieces.length + 4 ? 0.6 : 1, most = (0.0022 + (DEEP - 0.0022) * soft) * sticks;
      for (let i = start; i < end; i++) {
        const o = 3 * i, x = now[o], y = now[o + 1], z = now[o + 2];
        const vx = (x - p[o]) / dt, vy = (y - p[o + 1]) / dt, vz = (z - p[o + 2]) / dt, V2 = vx * vx + vy * vy + vz * vz;
        const jx = vx - v[o], jy = vy - v[o + 1], jz = vz - v[o + 2];
        (p[o] = x), (p[o + 1] = y), (p[o + 2] = z), (v[o] = vx), (v[o + 1] = vy), (v[o + 2] = vz);
        const nx = normal[o], ny = normal[o + 1], nz = normal[o + 2], own = this.own[i] * (riding ? this.reach[i] : 1), V = sqrt(V2);
        if (h > -1e8) {
          const top = h + gx * (x - mx) + gz * (z - mz), deep = top + sink - y;
          // Pressed into the snow it packs on, most where the side looks down into it or into the way he goes.
          if (deep > -0.012) {
            const into = V > 0.3 ? (nx * vx + ny * vy + nz * vz) / V : 0, side = max(smooth(-ny, -0.1, 0.7), into, 0.22 * smooth(deep, 0.03, 0.12));
            if (!deck || deep > 0.012) this.#add(i, dt * (0.3 + min(V, 6)) * side * 0.009 * (0.3 + 0.7 * soft) * own, most * own * (0.12 + 0.88 * side));
          } else if (speed && deep > -spray) {
            const face = max(0, (nx * vel.x + ny * vel.y + nz * vel.z) / speed) + 0.35, high = 1 + deep / spray;
            this.#add(i, dt * 0.004 * face * high * own, 0.009 * high * own * sticks);
          }
        }
        if (this.snowfall > 0 && ny > 0.15) this.#add(i, (dt * this.snowfall * ny * own * 0.0001) / (1 + V2 / 9), 0.012 * own);
        const t = thick[i];
        if (t < 1e-5) {
          damp[i] *= dry;
          continue;
        }
        // Dry snow lets go in pieces when the part under it is jerked away.
        // Getting up he beats it off: thick lumps go first.
        // What a fall left on jacket and thighs breaks up within a few seconds of riding; thin crusts too, for they look as white as thick ones.
        const loose = this.shaking * (0.08 + 42 * t) + (riding ? (1 - this.reach[i]) * (0.35 + 170 * t) * min(1, V / 3) : 0), shaken = loose > 0 && t > 0.0008 && hash(i, tick) < dt * loose;
        // Neither a jolt nor the wind can lift a crust up to 2 mm thick.
        let loosePiece = shaken;
        if (!shaken && t > 0.002) {
          const jolt = sqrt(jx * jx + jy * jy + jz * jz);
          const hold = (3 + 9 * hash(i, tick >> 7)) * (1 - 0.7 * this.shaking) * (1 + 40 * max(0, 0.005 - t) / 0.005);
          loosePiece = jolt > hold && jolt < 40; // faster than any blow: he was put somewhere else
        }
        if (loosePiece) {
          const off = t * (0.55 + 0.42 * hash(i, tick + 5));
          thick[i] = t - off;
          if (this.onShed && off > 0.0025) this.#shed(o, off, damp[i]);
        }
        // Wind wears away what is thick; a packed skin stays for minutes and melts into the cloth.
        if (V2 > 30 && t > 0.002) {
          const blown = (V2 / 225) * (0.4 + max(0, (nx * vx + ny * vy + nz * vz) / V)) * smooth(t, 0.002, 0.012) / 22;
          thick[i] *= exp(-dt * (blown + 1 / 190));
        } else thick[i] *= melt;
        damp[i] += (min(1, t * 160) - damp[i]) * wet;
      }
      start = end;
    }
    this.shaking = max(0, this.shaking - dt / 2.5);
    this.#write();
  }
  #shed(o, much, wet) {
    const { p, v, normal } = this, e = piece;
    e.point.x = p[o] + normal[o] * 0.02, e.point.y = p[o + 1] + normal[o + 1] * 0.02, e.point.z = p[o + 2] + normal[o + 2] * 0.02;
    e.velocity.x = v[o] * 0.8 + normal[o] * 0.5, e.velocity.y = v[o + 1] * 0.8 + normal[o + 1] * 0.5, e.velocity.z = v[o + 2] * 0.8 + normal[o + 2] * 0.5;
    e.normal.x = normal[o], e.normal.y = normal[o + 1], e.normal.z = normal[o + 2];
    (e.size = 0.01 + much), (e.count = 1 + floor(much * 250)), (e.wet = wet);
    this.onShed(e);
  }
  #write() {
    const { sheet, spot, thick, damp, n } = this;
    for (let i = 0; i < n; i++) (sheet[spot[i]] = thick[i]), (sheet[spot[i] + 1] = damp[i]);
    for (const p of this.parts) {
      const flat = p.flat;
      for (let r = 1; r <= p.R; r++) {
        const o = 2 * (p.row + r) * W;
        for (let e = 0; e < 2; e++) {
          sheet[o + e] = sheet[o + 2 * (flat ? 1 : p.U) + e];
          if (p.U + 1 < W) sheet[o + 2 * (p.U + 1) + e] = sheet[o + 2 * (flat ? p.U : 1) + e];
          if (p.U + 2 < W) sheet[o + 2 * (p.U + 2) + e] = sheet[o + 2 * (flat ? p.U : 2) + e];
        }
      }
      const a = 2 * p.row * W, z = 2 * (p.row + p.R + 1) * W;
      sheet.copyWithin(a, a + 2 * W, a + 4 * W);
      sheet.copyWithin(z, z - 2 * W, z);
    }
  }
}
const piece = { point: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, size: 0, count: 0, wet: 0 };
