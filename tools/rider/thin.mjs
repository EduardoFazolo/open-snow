// Bakes the lighter rider for the view from behind: the same corners, fewer triangles. node tools/rider/thin.mjs [error in mm]
// Run it again after every change of shell.bin or of the nets in cloth.js, not for a new garment: every cut uses the same corners. Writes public/rider/thin.bin:
// six counts (gear, body, head for riding, then the same for the shadow), then their corners.
import { readFileSync, writeFileSync } from 'node:fs';
import './headless.mjs';
import { BOARD, FOOT, HEAD, BIND } from '../../src/motion/skeleton.js';
const { geometry } = await import('../../src/figure.js');
const { MeshoptSimplifier: M } = await import('three/addons/libs/meshopt_simplifier.module.js');
const { MeshoptClusterizer: C } = await import('three/addons/libs/meshopt_clusterizer.module.js');
await Promise.all([M.ready, C.ready]);

// Keep triangles which share a corner close together in the draw. Otherwise
// the chip can have to skin the same corner and read the cloth there again.
// Keep the six ranges separate and expand each cluster in its original winding.
function nearby(index, xyz) {
  const groups = C.buildMeshlets(index, xyz, 3, 64, 96, 0);
  let write = 0;
  for (let i = 0; i < groups.meshletCount; i++) {
    const { vertices, triangles } = C.extractMeshlet(groups, i);
    for (const v of triangles) index[write++] = vertices[v];
  }
  if (write !== index.length) throw new Error('lost a triangle while grouping the rider');
}

// Sunlight projects one solid colour. Rigid corners separated only for
// paint or a hard normal can use the same skinned position. Keep every
// cloth corner and work within each draw range, as for the riding lists.
function shadow(index, rig) {
  const { position, skinIndex, skinWeight, net } = rig.attributes, seen = new Map();
  const rigid = new Set([BOARD, FOOT, FOOT + 1, BIND, BIND + 1, HEAD]);
  const bone = (a, v) => [a.getX(v), a.getY(v), a.getZ(v), a.getW(v)];
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (net.getZ(v) !== 0 || !rigid.has(skinIndex.getX(v))) continue;
    const key = [position.getX(v), position.getY(v), position.getZ(v), ...bone(skinIndex, v), ...bone(skinWeight, v)].join(',');
    const first = seen.get(key);
    if (first === undefined) seen.set(key, v);
    else index[i] = first;
  }
}

const file = readFileSync('public/rider/shell.bin'), bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length), fine = +(process.argv[2] ?? 3) / 1000;
const heads = [], all = [], name = 'own';
{
  const g = geometry(bytes, name), n = g.attributes.position.count, [, gearEnd, bodyEnd, headEnd] = g.userData.runs[0], index = Uint32Array.from(g.index.array.subarray(0, headEnd));
  const at = new Float32Array(3 * n), more = new Float32Array(5 * n), lock = new Uint8Array(n), { position: P, normal: N, uv, net } = g.attributes;
  const cloth = net.data.array, size = net.data.stride, xyz = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const c = cloth[size * i + 6], w = cloth[size * i + 9], part = Math.abs(cloth[size * i + 8]), y = P.getY(i);
    // The cloth will bend here, so it keeps corners every few centimetres: it is thinned out as if it lay in waves.
    const wave = part > 0.01 ? 0.0045 * (Math.sin((y * 2 * Math.PI) / 0.05) + Math.sin(((c - 1.5) * w * 2 * Math.PI) / 0.05)) : 0;
    xyz.set([P.getX(i), y, P.getZ(i)], 3 * i);
    at.set([P.getX(i) + N.getX(i) * wave, y + N.getY(i) * wave, P.getZ(i) + N.getZ(i) * wave], 3 * i);
    more.set([N.getX(i), N.getY(i), N.getZ(i), uv.getX(i), uv.getY(i)], 5 * i);
  }
  // Where a net closes to a ring its corners must stay on their own side: a triangle that lies across the first or last column keeps its corners.
  const across = t => t.every(k => Math.abs(cloth[size * k + 8]) > 0.01), col = k => cloth[size * k + 6];
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (!across(t)) continue;
    const c = t.map(col), low = Math.min(...c), high = Math.max(...c), row = cloth[size * t[0] + 7], end = row < 30 ? 13.5 : row < 56 || row > 70 ? 11.5 : 25.5;
    if ((low <= 1.52 && high >= 1.48) || (low <= end + 0.02 && high >= end - 0.02)) for (const k of t) lock[k] = 1;
  }
  const seams = l => { let n = 0; for (let i = 0; i < l.length; i += 3) { const t = [l[i], l[i + 1], l[i + 2]]; if (across(t)) { const c = t.map(col); if (Math.max(...c) - Math.min(...c) > 5) n++; } } return n; };
  const parts = [[0, gearEnd], [gearEnd, bodyEnd], [bodyEnd, index.length]], counts = [];
  // The boot tongue bends with the shin on the actual rider.
  const rig = geometry(bytes, name, null, true);
  for (const [error, weight] of [[fine, 0.006], [0.008, 0]])
    for (const [k, [a, b]] of parts.entries()) {
      const [out, off] = M.simplifyWithAttributes(index.slice(a, b), at, 3, more, 5, [weight, weight, weight, weight * 3, weight * 3], lock, 0, k === 2 && weight ? error / 3 : error, ['LockBorder', 'ErrorAbsolute', 'Prune']);
      nearby(out, xyz);
      if (!weight) shadow(out, rig);
      counts.push(out.length), all.push(out);
      console.log(name, 'error', error, a, b, (b - a) / 3, '->', out.length / 3, off.toFixed(4));
    }
  console.log(name, 'triangles across a seam', seams(index), '->', all.slice(-6).map(seams).join(' '), 'locked', lock.reduce((a, b) => a + b), 'of', n);
  heads.push(...counts);
}
const out = new Uint32Array(heads.length + all.reduce((a, l) => a + l.length, 0));
out.set(heads);
let o = heads.length;
for (const l of all) out.set(l, o), (o += l.length);
if (!process.argv.includes('try')) writeFileSync('public/rider/thin.bin', Buffer.from(out.buffer));
console.log((out.length * 4 / 1e6).toFixed(2), 'MB');
process.exit(0);
