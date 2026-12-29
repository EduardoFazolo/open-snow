// Sample the plough mask once offline. Only store transforms next to buildings.
import fs from 'node:fs';
import { Ground } from '../../src/ground.js';
import { baked, inTown } from '../mountain/here.mjs';
const read = n => fs.readFileSync(baked(n));
const floats = n => new Float32Array(new Uint8Array(read(n + '.f32')).buffer); // never .buffer alone: node keeps small files inside a shared one
const g = new Ground(JSON.parse(read('terrain.json')), floats('height_2m'));
const mask = read('roads_4m.rg8'),
  lamps = floats('lamps'),
  boxes = floats('buildings.box'),
  v = floats('buildings.v');
function road(x, z) {
  const u = (x - g.west) / 4 - 0.5,
    w = (z - g.north) / 4 - 0.5,
    i = Math.floor(u),
    j = Math.floor(w);
  const t = u - i,
    r = w - j,
    k = (i + j * g.cw) * 2;
  const row = a => mask[a] * (1 - t) + mask[a + 2] * t;
  return (row(k) * (1 - r) + row(k + 2 * g.cw) * r) / 255;
}
function clearance(x, z) {
  let min = 80;
  for (let i = 0; i < boxes.length; i += 6) {
    const dx = x - boxes[i],
      dz = z - boxes[i + 1];
    if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue;
    const c = Math.cos(boxes[i + 2]),
      s = Math.sin(boxes[i + 2]);
    min = Math.min(min, Math.max(Math.abs(dx * c + dz * s) - boxes[i + 3], Math.abs(dz * c - dx * s) - boxes[i + 4]));
  }
  return min;
}
const list = [],
  occupied = [],
  doors = new Map();
function add(type, x, z, c, s, w = 1, h = 1, d = 1, y = g.height(x, z)) {
  list.push(type, x, y, z, c, s, w, h, d);
}
for (let i = 0; i < v.length; i += 10) {
  if (v[i + 8] !== 0 || v[i + 6] !== 0 || v[i + 7] >= 0 || v[i + 16] < 5 || v[i + 27] < 3 || v[i + 1] > 2100) continue;
  const c = v[i + 5],
    s = -v[i + 3],
    L = v[i + 16],
    seed = v[i + 9],
    n = Math.round(L / (3.04 + seed * 0.82));
  const u = ((Math.floor(n * 0.5) + 0.5) * L) / n,
    x = v[i] + c * u,
    z = v[i + 2] + s * u;
  if (Math.abs(g.height(x, z) - (v[i + 1] - v[i + 7])) > 0.45) continue;
  for (let d = 2; d < 20; d += 0.5)
    if (road(x - s * d, z + c * d) > 0.41) {
      if (d > 3 && d < (doors.get(seed)?.d ?? Infinity) && clearance(x - s * 2, z + c * 2) > 0.9)
        doors.set(seed, { x, z, c, s, d });
      break;
    }
}
for (const { x, z, c, s, d } of doors.values()) {
  add(5, x, z, c, s);
  for (let j = 0.42; j < d; j += 0.82) {
    const bend = 0.096 * Math.sin(j * 3.43 + x);
    const u = x - s * j + c * bend,
      v = z + c * j + s * bend;
    add(6, u, v, c, s, 1 + 0.09 * Math.sin(j * 27), 1, 1);
    occupied.push([u, v]);
  }
}
for (let i = 0; i < lamps.length; i += 3) {
  const x = lamps[i],
    z = lamps[i + 2];
  const dx = road(x - 2, z) - road(x + 2, z),
    dz = road(x, z - 2) - road(x, z + 2),
    len = Math.hypot(dx, dz);
  if (len < 0.21) continue;
  const c = dz / len,
    s = -dx / len;
  for (let j = -12; j <= 12; j += 2) {
    let a = x + c * j,
      b = z + s * j;
    let offset = -3;
    while (offset < 4 && road(a - s * offset, b + c * offset) > 0.27) offset += 0.5;
    if (offset === -3 || offset >= 4) continue;
    a -= offset * s;
    b += offset * c;
    if (occupied.some(([u, v]) => (a - u) ** 2 + (b - v) ** 2 < 1.9)) continue;
    const dist = clearance(a, b);
    if (dist < 1.2 || dist > 32) continue;
    add(0, a, b, c, s, 1.44, 0.32 + 0.25 * Math.sin(i + j) ** 2, 0.7 + 0.24 * Math.cos(j));
    if (j !== 6 && j !== -6) continue;
    const A = a - s * 1.95,
      B = b + c * 1.95;
    if (clearance(A, B) < 3 || road(A, B) > 0.17 || occupied.some(([u, v]) => (A - u) ** 2 + (B - v) ** 2 < 10)) continue;
    const { gx, gz } = g.sample(A, B);
    if (Math.hypot(gx, gz) > 0.095) continue;
    const type = [1, 2, 3, 4, 1, 7, 7][(i + 12 + j) % 7];
    add(type, A, B, -c, -s, 0.96 + 0.07 * Math.cos(i), 1, 1);
    occupied.push([A, B]);
  }
}
fs.writeFileSync(inTown('street.f32'), new Float32Array(list));
console.log(doors.size, list.length / 9);
