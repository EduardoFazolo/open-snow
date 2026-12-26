// The same snow a second time, on another core: it repeats every touch and makes the surface, the light in it and the shade on the ground round it.
import { Clay, Floor } from './clay.js';

const floor = new Floor(), clay = new Clay(floor.height), later = new Set(), columns = new Set(), old = new Set();
let origin = null, tick = null;
const col = (i, k) => (i + 65536) * 131072 + k + 65536;
/** What stands or lies down-sun of a changed block takes other light now. */
function behind(b) {
  const L = clay.sun, flat = Math.hypot(L[0], L[2]) || 1, size = 16 * clay.cell, high = (b.j + 1) * size + clay.y0 - floor.height((b.i + 0.5) * size, (b.k + 0.5) * size);
  const far = Math.min(6, Math.max(Math.min(high, 3), 0) * (flat / Math.max(L[1], 0.05)) + 0.2);
  for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) columns.add(col(b.i + i, b.k + k));
  for (let t = 0; t < far; t += size * 0.7) {
    const x = b.i - (L[0] / flat) * (t / size), z = b.k - (L[2] / flat) * (t / size), y = b.j - ((L[1] / flat) * t) / size, i = Math.round(x), k = Math.round(z);
    for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      columns.add(col(i + p, k + q));
      if (t < 0.8) for (const j of [Math.floor(y), Math.ceil(y)]) { const o = clay.near[((i + p) & 31) | ((j & 31) << 5) | (((k + q) & 31) << 10)]; if (o && o.i === i + p && o.j === j && o.k === k + q) later.add(o); }
    }
  }
}
function skin(b, out, move) {
  const s = clay.skin(b, origin[0], origin[1]), n = s.corners, place = new Float32Array(3 * n), tilt = new Int8Array(4 * n), light = new Uint8Array(4 * n), faces = s.faces.slice(0, s.count);
  place.set(s.place.subarray(0, 3 * n));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) tilt[4 * i + a] = Math.round(s.tilt[3 * i + a] * 127);
    light[4 * i] = s.light[3 * i] * 255;
    light[4 * i + 1] = s.light[3 * i + 1] * 255;
    light[4 * i + 2] = Math.min(Math.max((s.light[3 * i + 2] + 0.02) * 10, 0), 1) * 255;
  }
  out.push({ id: b.id, n, place, tilt, light, faces });
  move.push(place.buffer, tilt.buffer, light.buffer, faces.buffer);
}
function ground(list, cols, move) {
  for (const id of list) {
    const k = (id % 131072) - 65536, i = Math.floor(id / 131072) - 65536, data = clay.column(i, k);
    if (data || old.has(id)) { data ? old.add(id) : old.delete(id); const d = data ?? new Uint8Array(256); cols.push({ i, k, data: d }); move.push(d.buffer); }
    columns.delete(id);
  }
}
/** The rest, a little at a time, as long as no hand is waiting. */
function rest() {
  tick = null;
  const skins = [], cols = [], move = [], end = performance.now() + 5;
  for (const b of later) { later.delete(b); skin(b, skins, move); if (performance.now() > end) break; }
  for (const id of columns) { if (performance.now() > end) break; ground([id], cols, move); }
  if (skins.length || cols.length) postMessage({ skins, cols }, move);
  if (later.size || columns.size) tick = setTimeout(rest, 4);
}
onmessage = ({ data }) => {
  if (data.origin) { origin = data.origin; clay.y0 = data.y; }
  for (const s of data.squares ?? []) floor.put(s.i, s.k, s.data);
  if (data.squares?.length) for (const b of clay.blocks.values()) behind(b);
  if (data.sun) {
    clay.sun = data.sun;
    if (data.all) for (const b of clay.blocks.values()) { later.add(b); behind(b); }
  }
  const skins = [], cols = [], move = [], now = new Set();
  for (const [name, args] of data.work ?? []) clay[name](...args);
  for (const b of clay.dirty) { later.delete(b); skin(b, skins, move); now.add(col(b.i, b.k)); behind(b); }
  clay.dirty.clear();
  ground(now, cols, move);
  postMessage({ skins, cols, done: true }, move);
  if (tick === null && (later.size || columns.size)) tick = setTimeout(rest, 4);
};
