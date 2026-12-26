// public/resort/banks.bin, the lumps the plough left beside the roads, twelve bytes each (made by tools/resort/ways.mjs). Numbers only.
const BYTES = 12;
/** As numbers, five each: x, z, heading, half breadth, height. The heading holds whole turns more: its own number, 0 to 7. The road lies on its left. */
export function read(bytes) {
  const v = new DataView(bytes), out = new Float32Array((bytes.byteLength / BYTES) * 5);
  for (let i = 0, o = 0; o < out.length; i += BYTES, o += 5) out.set([v.getFloat32(i, true), v.getFloat32(i + 4, true), ((v.getUint8(i + 8) + 256 * (v.getUint8(i + 11) >> 5)) / 256) * 2 * Math.PI, v.getUint8(i + 9) / 50, v.getUint8(i + 10) / 50], o);
  return out;
}
