import * as THREE from 'three/webgpu';
// Everything the forest is made of, as grown by tools/trees/build.py: boughs, their snow, trunks and the plan of each kind of tree.
const at = '/trees/',
  raw = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
  blob = n => fetch(at + n).then(r => r.blob());
const [plan, bin, leafB, formB, barkB] = await Promise.all([
  fetch(at + 'forest.json').then(r => r.json()),
  fetch(at + 'forest.bin').then(r => r.arrayBuffer()),
  blob('leaf.webp'),
  blob('form.webp'),
  blob('bark.webp'),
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
const [leafI, formI, firI, pineI] = await Promise.all([
  createImageBitmap(leafB, raw),
  createImageBitmap(formB, raw),
  createImageBitmap(barkB, 0, 0, 1024, 1024, raw),
  createImageBitmap(barkB, 0, 1024, 1024, 1024, raw),
]);
export const leaf = picture(leafI, true),
  form = picture(formI, false),
  barks = [picture(firI, true, true), picture(pineI, true, true)];
const part = (n, A) => {
  const [o, c] = plan.parts[n];
  return new A(bin, o, c);
};
// evergreen; dense: how much sun a metre of crown takes; far: colour of needles and twigs seen from afar; tone: how single trees differ (0 greens, 1 autumn browns, 2 bare wood)
export const kinds = plan.kinds.map(k => ({ ...plan.species[k.species], ...k })),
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
const index = new THREE.BufferAttribute(part('idx', Uint16Array), 1);
let ball = null; // round all shapes: the same for every copy, so it is measured once
/** All shapes share one store on the graphics chip. */
export const shapes = () => {
  const g = new THREE.BufferGeometry();
  for (const n in attributes) g.setAttribute(n, attributes[n]);
  g.setIndex(index);
  if (!ball) g.computeBoundingSphere();
  g.boundingSphere = ball ??= g.boundingSphere;
  return g;
};
