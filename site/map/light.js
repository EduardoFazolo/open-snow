// The light of the game at any hour, read from the book tools/map/light.mjs has written: sun, sky, air and camera for some two dozen heights of the sun. Only two neighbours are mixed here.
import { texture } from './gl.js';
const R = Math.PI / 180,
  clamp = (v, a, b) => Math.min(Math.max(v, a), b);
/** Where the sun stands over the mountain by local clock time, in degrees; as src/daytime.js has it. */
export function sunAt(hour, { lat, lon, hours = Math.round(lon / 15), grid }, date = new Date(2026, 11, 24)) {
  const n = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5),
    b = (2 * Math.PI * (n - 81)) / 364,
    late = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b),
    dec = -23.44 * R * Math.cos((2 * Math.PI * (n + 10)) / 365.25),
    H = (hour - hours + lon / 15 + late / 60 - 12) * 15 * R,
    L = lat * R,
    turned = grid ? Math.sin(grid.parallel * R) * (lon - grid.meridian) : 0,
    y = Math.sin(L) * Math.sin(dec) + Math.cos(L) * Math.cos(dec) * Math.cos(H);
  return { up: Math.asin(y) / R, round: (Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(L) - Math.cos(dec) * Math.sin(L) * Math.cos(H)) / R - turned + 720) % 360 };
}
const way = (up, round) => [Math.cos(up * R) * Math.sin(round * R), Math.sin(up * R), -Math.cos(up * R) * Math.cos(round * R)];
export class Light {
  now = null;
  constructor(gl, bytes, place) {
    Object.assign(this, { gl, place });
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), long = d.getUint32(0, true), { SKY, FALL, at } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))), low = bytes.subarray(4 + long), n = low.length / 2; // prettier-ignore
    Object.assign(this, { SKY, FALL, at });
    let i = 0;
    for (const o of at) {
      const read = (size, most) => {
        const out = new Float32Array(size * size * 3), q = new Int32Array(size * size); // prettier-ignore
        for (let c = 0; c < 3; c++)
          for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++, i++) {
              const z = low[i] | (low[i + n] << 8), k = y * size + x; // prettier-ignore
              q[k] = ((z >> 1) ^ -(z & 1)) + (x && y ? q[k - 1] + q[k - size] - q[k - size - 1] : x ? q[k - 1] : y ? q[k - size] : 0);
              out[k * 3 + c] = (q[k] / 2047) ** 4 * most[c];
            }
        return out;
      };
      o.dome = read(SKY, o.most[0]);
      o.fall = read(FALL, o.most[1]);
    }
    this.dome = texture(gl, { smooth: true });
    this.fall = texture(gl, { smooth: true });
  }
  set(hour) {
    const { gl, at, place } = this,
      sun = sunAt(hour, place),
      moon = sunAt((hour + 11.2) % 24, place),
      el = clamp(sun.up, at[0].el, at.at(-1).el);
    let i = 0;
    while (i < at.length - 2 && at[i + 1].el < el) i++;
    let a = at[i], b = at[i + 1], k = (el - a.el) / (b.el - a.el); // prettier-ignore
    if (a.moon !== b.moon) (a = b = k < 0.5 ? a : b), (k = 0);
    const mix = (p, q) => (Array.isArray(p) ? p.map((v, j) => v + (q[j] - v) * k) : p + (q - p) * k),
      o = (this.now = { moon: a.moon, up: sun.up, sunTo: a.moon ? way(Math.max(moon.up + 42, 14), moon.round) : way(sun.up, sun.round) });
    for (const name of Object.keys(a)) if (!(name in o) && name !== 'most' && name !== 'dome' && name !== 'fall') o[name] = mix(a[name], b[name]);
    for (const [name, n] of [['dome', this.SKY], ['fall', this.FALL]]) {
      const p = a[name], q = b[name], v = (this[`${name}0`] ??= new Float32Array(p.length)); // prettier-ignore
      for (let j = 0; j < v.length; j++) v[j] = p[j] + (q[j] - p[j]) * k;
      gl.bindTexture(gl.TEXTURE_2D, this[name]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, n, n, 0, gl.RGB, gl.FLOAT, v);
    }
    return o;
  }
}
