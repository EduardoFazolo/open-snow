import * as THREE from 'three/webgpu';
// Everything the forest is made of, as grown by tools/trees/build.py: boughs, their snow, trunks, the plan of each kind of tree, and the
// official map of what really grows where.
const at = '/trees/',
  raw = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
  blob = n => fetch(at + n).then(r => r.blob());
const [plan, bin, leafB, formB, barkB, mapB] = await Promise.all([
  fetch(at + 'forest.json').then(r => r.json()),
  fetch(at + 'forest.bin').then(r => r.arrayBuffer()),
  blob('leaf.webp'),
  blob('form.webp'),
  blob('bark.webp'),
  blob('species.png'),
]);
const picture = (image, colour, repeat) =>
  Object.assign(new THREE.Texture(image), {
    colorSpace: colour ? THREE.SRGBColorSpace : THREE.NoColorSpace,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    flipY: false,
    anisotropy: repeat ? 8 : 4,
    wrapS: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
    wrapT: repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
    needsUpdate: true,
  });
const [leafI, formI, firI, pineI, mapI] = await Promise.all([
  createImageBitmap(leafB, raw),
  createImageBitmap(formB, raw),
  createImageBitmap(barkB, 0, 0, 1024, 1024, raw),
  createImageBitmap(barkB, 0, 1024, 1024, 1024, raw),
  createImageBitmap(mapB, raw),
]);
export const leaf = picture(leafI, true),
  form = picture(formI, false),
  barks = [picture(firI, true, true), picture(pineI, true, true)];
const part = (n, A) => {
  const [o, c] = plan.parts[n];
  return new A(bin, o, c);
};
export const kinds = plan.kinds,
  boughs = plan.boughs,
  records = part('rec', Float32Array),
  size = plan.size;
const attributes = {
  position: new THREE.BufferAttribute(part('pos', Int16Array), 4, true), // times `size`, metres
  normal: new THREE.BufferAttribute(part('nrm', Int8Array), 4, true),
  along: new THREE.BufferAttribute(part('tan', Int8Array), 4, true),
  uv: new THREE.BufferAttribute(part('uv', Uint16Array), 2, true), // bark repeats: stored as (uv + 8) / 64
  what: new THREE.BufferAttribute(part('mix', Uint8Array), 4, true),
};
const index = new THREE.BufferAttribute(part('idx', Uint32Array), 1);
/** All shapes share one store on the graphics chip. */
export const shapes = () => {
  const g = new THREE.BufferGeometry();
  for (const n in attributes) g.setAttribute(n, attributes[n]);
  g.setIndex(index);
  return g;
};
const W = mapI.width,
  H = mapI.height,
  ctx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
ctx.drawImage(mapI, 0, 0);
const map = ctx.getImageData(0, 0, W, H).data,
  no = Object.fromEntries(kinds.map((k, i) => [k.name, i]));
// Shares of spruce, larch, pine, broad-leaved. A "pure" stand on the official map means three quarters or more of that tree.
const SHARE = {
  1: [0.05, 0.03, 0, 0.92],
  2: [0.14, 0.8, 0.05, 0.01],
  3: [0.86, 0.07, 0.03, 0.04],
  4: [0.07, 0.15, 0.78, 0],
  5: [0.46, 0.34, 0.18, 0.02],
  6: [0.24, 0.12, 0.02, 0.62],
  7: [0.52, 0.18, 0.04, 0.26],
  8: [0.08, 0.06, 0.02, 0.84],
  9: [0.3, 0.22, 0.08, 0.4],
  10: [0.34, 0.36, 0.28, 0.02],
};
/** The kind of tree for a place, a height above the sea and a height of its own. u, v: two random numbers of that tree. crowd: neighbours of its size. */
export function kindAt(x, z, y, h, u, v, crowd = 0) {
  const i = Math.min(Math.max(Math.floor((x + 9000) / 8), 0), W - 1),
    j = Math.min(Math.max(Math.floor((z + 8000) / 8), 0), H - 1);
  let s = SHARE[map[(j * W + i) * 4] >> 4];
  if (!s) {
    // open ground: single trees follow the height above the sea
    const up = Math.min(Math.max((y - 1350) / 500, 0), 1);
    s = [0.36 - 0.1 * up, 0.16 + 0.3 * up, 0.04 + 0.22 * up, 0.44 * (1 - up)];
  }
  s = [...s];
  if (y > 1850) s[3] *= Math.max(0, 1 - (y - 1850) / 200);
  let t = u * (s[0] + s[1] + s[2] + s[3]),
    k = 0;
  while (k < 3 && (t -= s[k]) > 0) k++;
  if (k === 1) return no[h > 15.5 ? 'larch_tall' : h > 7.5 ? (v < 0.5 ? 'larch_mid' : 'larch_b') : 'larch_young'];
  if (k === 2) return no[h > 5.8 ? 'pine_mid' : 'pine_low'];
  if (k === 3) return no[h > 9 ? (v < 0.5 ? 'broad_tall' : 'broad_b') : h > 6 ? 'broad_mid' : 'broad_bush'];
  if (h < 5) return no.spruce_young;
  if (h < 17 && crowd < 0.5 && v > 0.12) return no.spruce_open; // alone in the light it keeps its boughs down to the snow and grows broad
  if (h < 7.4) return no.spruce_young;
  if (v < 0.09) return no.spruce_storm;
  const high = Math.min(Math.max((y - 1350) / 450, 0), 1); // the higher, the narrower and the more loaded
  if (h > 12 && crowd > 3) return no.spruce_stand;
  if (h > 14.5) return no[v < 0.2 + 0.5 * high ? 'spruce_slim' : 'spruce_tall'];
  return no[v < 0.36 - 0.2 * high ? 'spruce_green' : v < 0.68 ? 'spruce_b' : 'spruce_mid'];
}
