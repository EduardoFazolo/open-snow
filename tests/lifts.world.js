// The lifts of the real map as the game builds them, for tests that need no graphics chip.
import { existsSync, readFileSync } from 'node:fs';
import { Ground } from '../src/ground.js';
import { digOut, moveIn, plan } from '../src/resort/halls.js';
import { floors, wallBoxes } from '../src/resort/hallwork.js';
import { rig } from '../src/resort/rope.js';
import { wheels } from '../src/resort/own.js';
import { entrances, openStation, standable, stations } from '../src/resort/gates.js';

// the game's own modules ask for their pictures at once
globalThis.fetch = async u => new Response(readFileSync(new URL((u.startsWith('/mountains/') ? '..' : '../public') + u, import.meta.url)));
globalThis.createImageBitmap = async () => ({ width: 8, height: 8 });
globalThis.OffscreenCanvas = class {
  getContext = () => ({ drawImage() {}, getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
};
const at = n => new URL('../data/baked/' + n, import.meta.url);
export const skip = !existsSync(at('height_2m.f32')) && 'no map data here';
let made;
export async function world() {
  if (made) return made;
  const { Resort, lineOf, placeAt, shuttled } = await import('../src/resort.js');
  const read = n => { const b = readFileSync(at(n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, // prettier-ignore
    ground = new Ground(JSON.parse(Buffer.from(read('terrain.json'))), new Float32Array(read('height_2m.f32')), new Uint8Array(read('control_4m.rgba'))),
    data = JSON.parse(Buffer.from(read('resort.json'))), v = new Float32Array(read('buildings.v.f32')), { halls } = plan(data.lifts, v, ground, data.gone); // prettier-ignore
  digOut(halls, ground), moveIn(halls); // prettier-ignore
  const boxes = wallBoxes(new Float32Array(read('buildings.box.f32')), halls), bg = new Map(); // prettier-ignore
  openStation(boxes);
  for (let i = 0; i < boxes.length; i += 6) {
    if (boxes[i] > 1e6) continue;
    const r = Math.hypot(boxes[i + 3], boxes[i + 4]) + 16;
    for (let x = Math.floor((boxes[i] - r) / 40); x <= (boxes[i] + r) / 40; x++) for (let z = Math.floor((boxes[i + 1] - r) / 40); z <= (boxes[i + 1] + r) / 40; z++) { const k = x * 4096 + z; bg.has(k) ? bg.get(k).push(i) : bg.set(k, [i]); } // prettier-ignore
  }
  for (const { lift, end, wheel: at } of wheels) {
    const l = data.lifts.find(l => l.name === lift);
    if (l?.heads) [l.pts[end], l.heads[end]] = [[at[0], l.pts[end][1], at[2]], at];
  }
  const resort = Object.assign(Object.create(Resort.prototype), { ground, data, boxes, bg, halls, trees: new Float32Array(read('trees.f32')), cells: new Uint32Array(read('trees.cells.u32')), masts: [], lines: [] }); // prettier-ignore
  const inside = standable(resort), housed = new Set();
  for (const l of data.lifts) {
    const r = rig(l, ground);
    if (!r.paths || !r.heavy) continue;
    l.gauge = r.gauge;
    resort.masts.push(...r.masts);
    for (const e of r.ends) if (!inside(e.p[0], e.p[2], 0)) housed.add(e.p[0] + ' ' + e.p[2]);
    resort.lines.push(lineOf(l, r, halls, housed));
  }
  ground.floors = floors(halls);
  const { list, none } = entrances(resort, stations(data.lifts, v), { placeAt, shuttled });
  return (made = { resort, ground, halls, gates: list, none, free: inside });
}
