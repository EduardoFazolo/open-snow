import * as THREE from 'three/webgpu';
import { bring } from '../bring.js';
import { maps } from '../graphics.js';
import { table } from './needles.js';
// Everything the forest is made of, as grown by tools/trees/build.py: boughs, their snow, trunks and the plan of each kind of tree.
const at = '/trees/',
  raw = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
  half = (w, h) => (maps ? raw : { ...raw, resizeWidth: w / 2, resizeHeight: h / 2, resizeQuality: 'high' }), // weak machines keep the pictures at half their size
  blob = async n => new Blob([await bring(at + n)], { type: 'image/webp' });
const [plan, shoots, bin, leafB, formB, barkB] = await Promise.all([
  bring(at + 'forest.json').then(b => JSON.parse(new TextDecoder().decode(b))),
  bring(at + 'shoots.json').then(b => JSON.parse(new TextDecoder().decode(b))),
  bring(at + 'forest.bin'),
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
  createImageBitmap(leafB, half(4096, 2048)),
  createImageBitmap(formB, half(4096, 2048)),
  createImageBitmap(barkB, 0, 0, 1024, 1024, half(1024, 1024)),
  createImageBitmap(barkB, 0, 1024, 1024, 1024, half(1024, 1024)),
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
  size = plan.size,
  twigs = plan.twigs; // per species: where each twig lies in the picture, half its width and its length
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

/** Where the wood of every bough runs: KNOTS points along its length (x, y at z), measured on the corners of its bark. */
export const KNOTS = 12;
export const spines = boughs.flatMap(b => {
  const P = attributes.position.array, X = attributes.what.array, I = index.array, u = size / 32767, [first, count, corner = 0] = b.lod[0].solid, sum = Array.from({ length: KNOTS }, () => [0, 0, 0]);
  for (let i = first; i < first + count; i++) {
    const v = (I[i] + corner) * 4;
    if (X[v] === 1) continue; // snow
    const at = Math.min(Math.max(((P[v + 2] * u) / b.L) * (KNOTS - 1), 0), KNOTS - 1), j = Math.min(Math.floor(at), KNOTS - 2), w = at - j;
    for (const [q, m] of [[j, 1 - w], [j + 1, w]]) { sum[q][0] += P[v] * u * m; sum[q][1] += P[v + 1] * u * m; sum[q][2] += m; }
  }
  let last = [0, 0];
  return sum.map(([x, y, n]) => { if (n > 0.05) last = [x / n, y / n]; return new THREE.Vector4(...last, 0, 0); });
});

/** Real needles for the nearest boughs: the numbers for them, and the colours of each species that has them (dark and light needles, wood). */
export const thorns = {
  ...table(shoots, boughs, { P: attributes.position.array, UV: attributes.uv.array, what: attributes.what.array, size }),
  names: Object.keys(shoots),
  colours: Object.values(shoots).flatMap(s => [s.leaf.dark, s.leaf.light, s.bark].map(c => new THREE.Vector4(...c, 0))),
};
