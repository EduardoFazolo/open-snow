// Fetches tiles and unpacks them beside the page. A tile tells only what its parent did not know (tools/map/bake.py), so the parent is unpacked first; the bytes of both may come at the same time.
import { CELLS as H, WIDE as W, ROOT } from './gl.js';
import { opener } from './lots.js';
import { finer, leans } from './slopes.js';
const piece = opener();
const told = new Map(); // key: a promise of the heights as they were told
const unpack = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
/** What stands on a tile (tools/map/near.py): its trees, four bytes each, one quarter of the tile after the other; and the corners and triangles of its houses. */
async function standing(bytes) {
  const b = await unpack(bytes), d = new DataView(b.buffer, b.byteOffset), [n0, n1, n2, n3, nv, ni] = Array.from({ length: 6 }, (_, i) => d.getUint32(i * 4, true)), n = n0 + n1 + n2 + n3; // prettier-ignore
  let at = 32;
  const trees = new Uint8Array(n * 4), corners = new Uint16Array(nv * 4), sides = new Uint16Array(ni); // prettier-ignore
  for (let c = 0; c < 4; c++) for (let i = 0; i < n; i++) trees[i * 4 + c] = b[at++];
  const sums = (out, step, first, many) => {
    for (let i = 0, v = 0; i < many; i++) out[first + i * step] = v = (v + b[at + i] + b[at + many + i] * 256) & 65535;
    at += many * 2;
  };
  for (let c = 0; c < 3; c++) sums(corners, 4, c, nv);
  for (let i = 0; i < nv; i++) corners[i * 4 + 3] = b[at + i] | (b[at + nv + i] << 8);
  at += nv * 2;
  sums(sides, 1, 0, ni);
  return { trees, quarters: [n0, n1, n2, n3], corners, sides };
}
async function open(key, bytes, parent) {
  const [l, x, y] = key.split('/').map(Number), d = new DataView(bytes), long = d.getUint32(0, true), many = d.getUint32(4, true), q = d.getFloat32(8, true); // prettier-ignore
  const size = 8 + d.getUint32(20 + long, true); // a picture says itself how long it is
  // Then, where woods stand and nothing finer comes: the same ground without them, a second picture. Then what stands on the land.
  let after = 16 + long + size, bare = null; // prettier-ignore
  const image = (at, size) => createImageBitmap(new Blob([new Uint8Array(bytes, at, size)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (after + 8 < bytes.byteLength && d.getUint32(after, true) === 0x46464952) (bare = image(after, 8 + d.getUint32(after + 4, true))), (after += 8 + d.getUint32(after + 4, true)); // RIFF
  const near = after < bytes.byteLength ? standing(new Uint8Array(bytes, after)) : null;
  const picture = image(16 + long, size);
  const got = await unpack(new Uint8Array(bytes, 16, long)), n = W * W, small = new Int8Array(got.buffer, got.byteOffset, n), large = new DataView(got.buffer, got.byteOffset + n, many * 2); // prettier-ignore
  const h = parent ? finer(await parent, x & 1, y & 1) : new Float32Array(n);
  let lo = Infinity, hi = -Infinity; // prettier-ignore
  for (let i = 0, k = 0; i < n; i++) {
    const r = small[i];
    h[i] += q * (r === -128 ? large.getInt16(k++ * 2, true) : r);
    if (h[i] < lo) lo = h[i];
    if (h[i] > hi) hi = h[i];
  }
  const by = Math.max(hi - lo, 1) / 65535, v = new Uint16Array(n); // prettier-ignore
  for (let i = 0; i < n; i++) v[i] = (h[i] - lo) / by + 0.5;
  return { out: { v, lo, by }, lean: leans(h, ROOT / 2 ** l / H), picture: await picture, bare: await bare, near: await near };
}
onmessage = ({ data: { key, url, lot, bytes, drop } }) => {
  if (drop) return void told.delete(drop);
  const up = key === '0/0/0' ? null : key.split('/').map((v, i) => (i ? v >> 1 : v - 1)).join('/'),
    all = (async () => (bytes ??= lot ? await piece(url, ...lot) : await (await fetch(url, { priority: 'high' }).then(r => (r.ok ? r : Promise.reject(new Error(r.status))))).arrayBuffer()))().then(b => open(key, b, up && told.get(up)));
  told.set(key, all.then(a => a.out)); // stands here before its children ask
  all.then(
    ({ out, lean, picture, bare, near }) => {
      const v = out.v.slice();
      postMessage({ key, v, lo: out.lo, by: out.by, lean, picture, bare, near }, [v.buffer, picture, ...(bare ? [bare] : []), ...lean.map(a => a.buffer), ...(near ? [near.trees.buffer, near.corners.buffer, near.sides.buffer] : [])]);
    },
    e => {
      told.delete(key);
      postMessage({ key, failed: String(e) });
    },
  );
  told.get(key).catch(() => {});
};
