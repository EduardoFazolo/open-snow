// The names of the real shops, restaurants and hotels over their doors: resort.json, signs: [name, x, z, height, tx, tz, wide], written by tools/resort/houses.py
// from the open map. All of them are one mesh and one picture of letters (one byte a point), so one call however many there are.
import * as THREE from 'three/webgpu';
import { mix, normalGeometry, normalize, positionWorld, texture, uv, varying, vec3 } from 'three/tsl';
import { free } from '../load.js';

const COLS = 4, WIDE = 512, HIGH = 64, TALL = 0.52; // prettier-ignore

export function signs(resort, basic) {
  const list = resort.data.signs ?? [];
  if (!list.length) return;
  const rows = Math.ceil(list.length / COLS), c = Object.assign(document.createElement('canvas'), { width: COLS * WIDE, height: rows * HIGH }), k = c.getContext('2d', { willReadFrequently: true }); // prettier-ignore
  Object.assign(k, { fillStyle: '#fff', textAlign: 'center', textBaseline: 'middle' });
  const p = [], n = [], q = [], idx = []; // prettier-ignore
  list.forEach(([name, x, z, y, tx, tz, wide], i) => {
    const X = (i % COLS) * WIDE, Y = Math.floor(i / COLS) * HIGH, w = Math.min(WIDE - 8, (wide / TALL) * HIGH); // prettier-ignore
    k.font = `600 40px ${['Georgia, serif', 'Helvetica, Arial, sans-serif', '"Trebuchet MS", Verdana, sans-serif'][(name.length * 7 + i) % 3]}`;
    k.fillText(name, X + WIDE / 2, Y + HIGH / 2 + 2, w * 0.92);
    const b = p.length / 3;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { // prettier-ignore
      p.push(x + (tx * s * wide) / 2, y + (t - 0.5) * TALL, z + (tz * s * wide) / 2);
      n.push(-tz, 0, tx);
      q.push((X + WIDE / 2 + (s * w) / 2) / c.width, (Y + (1 - t) * HIGH) / c.height);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const all = k.getImageData(0, 0, c.width, c.height).data, inks = new Uint8Array(c.width * c.height), map = new THREE.DataTexture(inks, c.width, c.height, THREE.RedFormat); // prettier-ignore
  for (let i = 0; i < inks.length; i++) inks[i] = all[i * 4 + 3];
  free(all.buffer); // 25 MB, and the canvas as much again
  c.width = c.height = 1;
  Object.assign(map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true, onUpdate: () => (free(inks.buffer), (map.onUpdate = map.image.data = null)) }); // once the graphics chip has it, ours (7 MB) is let go
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(q, 2));
  g.setIndex(idx);
  const t = resort.t, ink = texture(map, uv()).r, m = basic(t, t.shade(mix(vec3(0.05, 0.034, 0.024), vec3(0.74, 0.69, 0.58), ink), normalize(varying(normalGeometry)), positionWorld, vec3(1, 0.72, 0.42).mul(t.lamps).mul(ink.mul(0.5).add(0.02)))); // prettier-ignore
  m.side = THREE.DoubleSide;
  m.forceSinglePass = true;
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.userData.noCast = true;
  resort.group.add(o);
}
