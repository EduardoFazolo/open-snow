import { DataUtils } from 'three/webgpu';
/** Numbers in two bytes each, as `DataUtils.toHalfFloat` of three.js makes them, only all in one loop over their bits: 4.5 million of them took 0.4 s of every start one by one. */
export const halves = a => {
  const bits = new Int32Array(a.buffer, a.byteOffset, a.length),
    out = new Uint16Array(a.length);
  for (let i = 0; i < out.length; i++) {
    const x = bits[i],
      e = ((x >> 23) & 255) - 112;
    out[i] = e > 0 && e < 31 ? ((x >> 16) & 0x8000) | (e << 10) | ((x >> 13) & 1023) : DataUtils.toHalfFloat(a[i]); // nothing at all, next to nothing, and more than fits: rare
  }
  return out;
};
