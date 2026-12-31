// The heights on a chip with little room. The 2 m map is the largest thing there, 155 MB of it. From some 3 km on a dot of the picture is wider than the 4 m between the points of a map
// half as fine, so only round the eye does the chip need all of it. One picture holds both, in the tiles of src/heights.js: on top the whole mountain at 4 m, below it the 2 m tiles round the
// eye. Each has a place that follows from its number, so nobody has to look up where it lies, and riding on brings a row of new ones now and then.
import { Heights } from './heights.js';
import { free } from './load.js';

export const SIDE = 48, // tiles of 128 m each way
  REACH = (SIDE / 2 - 0.5) * 128 - 58, // metres to the end of the 2 m map, whichever way he stands in his tile
  FEW = 48, // tiles sent with one picture while he rides: what comes into reach lies 3 km off, nobody waits for it
  NEVER = 600; // metres: closer than that the 4 m map is never seen; after a jump all tiles come at once
const LESS = 5 / 32; // what the wider points smooth away of a crest is given back to them: the curve through them is then as wide as the one through the fine points

/** The mountain with a point every 4 m, made from its packed 2 m map. */
export function half({ w, h, tiles, tw, base }) {
  const W = w >> 1, H = h >> 1, out = new Heights({ width: W, height: H }, base), rows = [0, 1, 2].map(() => new Float32Array(W)), line = new Float32Array(W), raw = new Float32Array(W); // prettier-ignore
  const mean = (j, to) => {
    const y = ((2 * j) & 63) + 1;
    for (let i = 0; i < W; i += 32) {
      const t = (j >> 5) * 68 * tw + (i >> 5) * 68, low = base + tiles[t + 67] / 16, unit = tiles[t + tw + 67] / 1048560 / 4; // prettier-ignore
      for (let k = 0, o = t + y * tw + 1, end = Math.min(32, W - i); k < end; k++, o += 2) raw[i + k] = low + (tiles[o] + tiles[o + 1] + tiles[o + tw] + tiles[o + tw + 1]) * unit;
    }
    for (let i = 0; i < W; i++) to[i] = raw[i] * (1 + 2 * LESS) - (raw[i ? i - 1 : 0] + raw[i < W - 1 ? i + 1 : i]) * LESS;
  };
  mean(0, rows[0]);
  rows[2].set(rows[0]); // the row before the first
  for (let j = 0; j < H; j++) {
    const [a, b, c] = [rows[(j + 2) % 3], rows[j % 3], rows[(j + 1) % 3]];
    if (j < H - 1) mean(j + 1, c);
    else c.set(b);
    for (let i = 0; i < W; i++) line[i] = b[i] * (1 + 2 * LESS) - (a[i] + c[i]) * LESS;
    out.add(line);
  }
  return out;
}

/** Height and slope at p as the chip reads them there: the same curve as over the whole 2 m map. eye: its place, how far the 2 m tiles reach, and how many rows of tiles the 4 m map has.
    base: the end of a sum, from where the heights are counted. */
export const nearby = (name, base) => /* wgsl */ `
fn ${name}(tex: texture_2d<f32>, sm: sampler, p: vec2<f32>, area: vec4<f32>, eye: vec4<f32>) -> vec3<f32> {
  let far = smoothstep(eye.z * 0.8, eye.z, distance(p, eye.xy)); let wide = i32(textureDimensions(tex).x) / 68; let size = vec2<f32>(f32(wide), eye.w) * 64.0; var o = vec3<f32>(0.0);
  if (far < 1.0) { let q = clamp((p - area.xy) / 2.0 - 0.5, vec2<f32>(1.0), size * 2.0 - 3.0); let i = vec2<i32>(floor(q)); let t = (i >> vec2<u32>(6u)) % ${SIDE}; let n = t.y * ${SIDE} + t.x;
    o = ${name}In(tex, sm, vec2<i32>(n % wide, i32(eye.w) + n / wide) * 68, i & vec2<i32>(63), q - floor(q), 2.0) * (1.0 - far); }
  if (far > 0.0) { let q = clamp((p - area.xy) / 4.0 - 0.5, vec2<f32>(1.0), size - 3.0); let i = vec2<i32>(floor(q));
    o += ${name}In(tex, sm, (i >> vec2<u32>(6u)) * 68, i & vec2<i32>(63), q - floor(q), 4.0) * far; }
  return o;
}
fn ${name}In(tex: texture_2d<f32>, sm: sampler, tile: vec2<i32>, own: vec2<i32>, f: vec2<f32>, cell: f32) -> vec3<f32> {
  let low = ${name}Two(tex, tile + vec2<i32>(67, 0)) / 16.0${base}; let unit = ${name}Two(tex, tile + vec2<i32>(67, 1)) / 1048560.0; let s = 1.0 - f;
  let wa = s * s * s / 6.0; let wb = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0; let wc = (3.0 * s * s * s - 6.0 * s * s + 4.0) / 6.0; let wd = f * f * f / 6.0;
  let da = -0.5 * s * s; let db = 1.5 * f * f - 2.0 * f; let dc = -1.5 * s * s + 2.0 * s; let dd = 0.5 * f * f;
  let wx = vec4<f32>(wa.x, wb.x, wc.x, wd.x); let dx = vec4<f32>(da.x, db.x, dc.x, dd.x); var wz = vec4<f32>(wa.y, wb.y, wc.y, wd.y); var dz = vec4<f32>(da.y, db.y, dc.y, dd.y);
  let one = 1.0 / vec2<f32>(textureDimensions(tex)); let at = vec2<f32>(tile + own) + 1.0; var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r += 2) { let a = ${name}Four(tex, sm, (at + vec2<f32>(0.0, f32(r))) * one); let b = ${name}Four(tex, sm, (at + vec2<f32>(2.0, f32(r))) * one);
    let g = vec4<f32>(a.wz, b.wz); let h = vec4<f32>(a.xy, b.xy); let rows = vec2<f32>(dot(g, wx), dot(h, wx)); let z = vec2<f32>(wz[r], wz[r + 1]);
    o += vec3<f32>(dot(rows, z), dot(vec2<f32>(dot(g, dx), dot(h, dx)), z), dot(rows, vec2<f32>(dz[r], dz[r + 1]))); }
  return vec3<f32>(low + o.x * unit, o.yz * unit / cell);
}
fn ${name}Four(tex: texture_2d<f32>, sm: sampler, uv: vec2<f32>) -> vec4<f32> { return textureGather(0, tex, sm, uv) * 255.0 + textureGather(1, tex, sm, uv) * 65280.0; }
fn ${name}Two(tex: texture_2d<f32>, q: vec2<i32>) -> f32 { let v = textureLoad(tex, q, 0); return v.r * 255.0 + v.g * 65280.0; }
`;

export class Nearby {
  missing = []; // tiles within the square that are not there yet, the nearest first
  has = new Int32Array(SIDE * SIDE).fill(-1); // which tile lies in each place
  one = new Uint16Array(68 * 68);
  /** eye: the four numbers `nearby` reads, kept up to date here. The heights may still change until `begin`. */
  constructor(device, ground, eye) {
    Object.assign(this, { device, ground, eye });
    this.across = Math.ceil((ground.w >> 1) / 64);
    this.down = Math.ceil((ground.h >> 1) / 64);
    const lines = Math.ceil((SIDE * SIDE) / this.across);
    this.map = device.createTexture({ label: 'heights', size: [this.across * 68, (this.down + lines) * 68], format: 'rg8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    eye.w = this.down;
  }
  /** The whole mountain at 4 m: a tenth of a second. */
  begin() {
    if (this.begun) return;
    const { tiles, tw, th } = half(this.ground);
    this.device.queue.writeTexture({ texture: this.map }, tiles, { bytesPerRow: tw * 2 }, [tw, th]);
    free(tiles.buffer);
    this.begun = true;
  }
  /** He looks from x, z now. */
  follow(x, z) {
    this.begin();
    const { ground: g, eye, has } = this;
    const a = Math.round((x - g.west) / 128), b = Math.round((z - g.north) / 128); // prettier-ignore
    if (a !== this.a || b !== this.b) {
      (this.a = a), (this.b = b), (this.missing = []);
      const wide = g.tw / 68, deep = g.th / 68, n = SIDE / 2; // prettier-ignore
      for (let j = Math.max(b - n, 0); j < Math.min(b + n, deep); j++)
        for (let i = Math.max(a - n, 0); i < Math.min(a + n, wide); i++) {
          const at = (j % SIDE) * SIDE + (i % SIDE);
          if (has[at] !== j * wide + i) this.missing.push({ i, j, at, far: (i + 0.5 - a) ** 2 + (j + 0.5 - b) ** 2 });
        }
      this.missing.sort((p, q) => p.far - q.far);
    }
    if (this.missing.length) {
      const all = this.#reach(x, z) < NEVER;
      for (const t of this.missing.splice(0, all ? Infinity : FEW)) this.#send(t);
    }
    (eye.x = x), (eye.y = z), (eye.z = Math.min(this.#reach(x, z), REACH));
  }
  /** Metres to the nearest tile that is not there. */
  #reach(x, z) {
    let least = Infinity;
    for (const { i, j } of this.missing) {
      const dx = Math.max(this.ground.west + i * 128 - x, x - this.ground.west - (i + 1) * 128, 0), dz = Math.max(this.ground.north + j * 128 - z, z - this.ground.north - (j + 1) * 128, 0); // prettier-ignore
      least = Math.min(least, Math.hypot(dx, dz));
    }
    return least;
  }
  #send({ i, j, at }) {
    const { ground: g, one, across } = this, from = j * 68 * g.tw + i * 68; // prettier-ignore
    for (let r = 0; r < 68; r++) one.set(g.tiles.subarray(from + r * g.tw, from + r * g.tw + 68), r * 68);
    this.device.queue.writeTexture({ texture: this.map, origin: [(at % across) * 68, (this.down + Math.floor(at / across)) * 68] }, one, { bytesPerRow: 136 }, [68, 68]);
    this.has[at] = j * (g.tw / 68) + i;
  }
}
