import { bringOwn } from '../bring.js';
import { free } from '../load.js';
import { belt, mountain } from '../mountain.js';
import { kinds } from '../trees/library.js';
// What really grows where: a map of the forest if the mountain has one (species.png in its folder, 8 m a point from the corner of the near map), and which of our trees stands for it at a given
// height and in a given crowd. Without a map the height above the sea alone decides, between the shares of the valley and those of the last woods (`woods` in mountain.json, else those of the Alps).
const { low, high } = mountain.woods ?? { low: [0.36, 0.16, 0.04, 0.44], high: [0.26, 0.46, 0.26, 0] };
const mapI = await bringOwn('species.png').then(b => b && createImageBitmap(new Blob([b], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
const W = mapI?.width ?? 1,
  H = mapI?.height ?? 1,
  map = new Uint8Array(W * H), // one number a point: the picture is grey, and four times as much would stay here for ever
  no = Object.fromEntries(kinds.map((k, i) => [k.name, i]));
if (mapI) {
  const canvas = new OffscreenCanvas(W, H),
    ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(mapI, 0, 0);
  mapI.close?.();
  const { data } = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < map.length; i++) map[i] = data[i * 4];
  free(data.buffer);
  canvas.width = canvas.height = 1; // its room goes now, not when the browser next cleans up
}
// Shares of spruce, larch, pine, broad-leaved. A "pure" stand on the official map means three quarters or more of that tree.
const SHARE = {
  1: [0.05, 0.03, 0, 0.92],
  2: [0.14, 0.8, 0.05, 0.01],
  3: [0.86, 0.07, 0.03, 0.04],
  4: [0.07, 0.15, 0.78, 0],
  5: [0.6, 0.12, 0.26, 0.02], // the reference film shows such stands without any orange
  6: [0.24, 0.12, 0.02, 0.62],
  7: [0.52, 0.18, 0.04, 0.26],
  8: [0.08, 0.06, 0.02, 0.84],
  9: [0.3, 0.22, 0.08, 0.4],
  10: [0.34, 0.36, 0.28, 0.02],
};
/** The kind of tree for a place (x and z counted from the corner of the near map), a height above the sea and a height of its own. u, v: two random numbers of that tree. crowd: neighbours of its size. */
export function kindAt(x, z, y, h, u, v, crowd = 0) {
  const i = Math.min(Math.max(Math.floor(x / 8), 0), W - 1),
    j = Math.min(Math.max(Math.floor(z / 8), 0), H - 1);
  let s = SHARE[map[j * W + i] >> 4];
  if (!s) {
    // open ground: single trees follow the height above the sea
    const up = Math.min(Math.max((y - belt(1350)) / 500, 0), 1);
    s = low.map((v, k) => v + (high[k] - v) * up);
  }
  s = [...s];
  if (y > belt(1850) && !high[3]) s[3] *= Math.max(0, 1 - (y - belt(1850)) / 200);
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
  const above = Math.min(Math.max((y - belt(1350)) / 450, 0), 1); // the higher, the narrower and the more loaded
  if (h > 12 && crowd > 3) return no.spruce_stand;
  if (h > 14.5) return no[v < 0.2 + 0.5 * above ? 'spruce_slim' : 'spruce_tall'];
  return no[v < 0.36 - 0.2 * above ? 'spruce_green' : v < 0.68 ? 'spruce_b' : 'spruce_mid'];
}
