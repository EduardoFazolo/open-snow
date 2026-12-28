import * as THREE from 'three/webgpu';
import { bring } from '../bring.js';
import { letGo, maps } from '../graphics.js';
import { table } from './needles.js';
import { fingers, DEEP } from './fingers.js';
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
  Object.assign(letGo(new THREE.Texture(image)), {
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

/** In place of round cushions, every tree carries rolls of snow along its bough and twigs (fingers.js). Called before the first shapes(), by whoever wants them.
    The fourth number of a corner says how high the bough lies under it; 0 everywhere else, so forest.js knows them by it. */
let laid = false;
export function layFingers() {
  if (laid) return;
  laid = true;
  const A = attributes, P0 = A.position.array, I0 = index.array, u = size / 32767, more = { position: [], normal: [], along: [], uv: [], what: [] }, idx = [], had = P0.length / 4, whole = (v, m) => Math.round(Math.min(Math.max(v, -1), 1) * m);
  boughs.forEach((b, no) => {
    const leaf = b.lod[2].leaf, cards = leaf[1] / 24;
    if (no === boughs.length - 1 || cards % 1) return; // dead wood keeps its thin rolls
    const at = v => [0, 1, 2].map(a => P0[v * 4 + a] * u), twigs = Array.from({ length: cards }, (_, c) => [1, 4, 7].map(i => at(leaf[2] + c * 9 + i))),
      axis = Array.from({ length: 25 }, (_, i) => { const ring = Array.from({ length: 9 }, (_, c) => at(b.lod[0].solid[2] + i * 10 + c)); return [0, 1, 2].map(a => ring.reduce((sum, p) => sum + p[a] / 9, 0)); }); // the bark is 25 rings of 10 corners, the first one twice
    for (const [name, heavy] of [['snow0', true], ['snow1', false]]) fingers({ species: b.species, L: b.L, axis, twigs, heavy, seed: no * 2 + +heavy + 11 }).forEach((m, l) => {
      if (!m.I.length) return;
      const corner = had + more.position.length / 4, first = I0.length + idx.length;
      m.P.forEach((p, i) => {
        more.position.push(...p.map(v => whole(v / size, 32767)), whole(m.bare[i] / size, 32767) || 1);
        more.normal.push(...m.N[i].map(v => whole(v, 127)), 0); more.along.push(127, 0, 0, 0); more.uv.push(0, 0);
        more.what.push(1, Math.round(Math.min(m.deep[i] / DEEP, 1) * 255), Math.round(Math.min(Math.max(p[2] / b.L, 0), 1) * 255), Math.round(Math.min(Math.max(0.62 + 0.38 * m.N[i][1], 0.2), 1) * 255));
      });
      for (const v of m.I) idx.push(v);
      b.lod[l][name] = [first, m.I.length, corner];
    });
  });
  const grown = (a, list) => { const out = new a.constructor(a.length + list.length); out.set(a); out.set(list, a.length); return out; };
  for (const n in more) A[n].array = grown(A[n].array, more[n]), A[n].count = A[n].array.length / A[n].itemSize;
  index.array = grown(I0, idx); index.count = index.array.length;
  return { corners: more.position.length / 4, triangles: idx.length / 3 };
}
