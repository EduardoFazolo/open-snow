import { NearestFilter, NoColorSpace, RepeatWrapping, Texture, ImageBitmapLoader } from 'three/webgpu';
import { bringPicture } from '../bring.js';
import { letGo, maps, smaller } from '../graphics.js';
// Broken snow on a ridden run: lumps of every size with a true height (tools/bake_crumble.py lays each one down for itself). Where they lie and how thick is said in src/replay/snow-history.js.
// How much of it lies somewhere is told by sinking the whole field into the ground: where little lies only the highest lumps look out, each still whole and in its
// own shape. Fading them instead would turn them into flat stains.
export const lumpMap = Object.assign(letGo(new Texture(), true), {
  wrapS: RepeatWrapping,
  wrapT: RepeatWrapping,
  flipY: false,
  colorSpace: NoColorSpace,
  generateMipmaps: true,
  // read through the sampler of `grain`, a shader may hold only 16
  minFilter: NearestFilter,
  magFilter: NearestFilter,
});
if (typeof document !== 'undefined')
  bringPicture('/scan/crumble.webp', at => new ImageBitmapLoader().loadAsync(at)).then(image => smaller(image, maps === 2 ? 1 : 0.5)).then(image => Object.assign(lumpMap, { image, needsUpdate: true }));
