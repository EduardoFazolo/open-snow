// The map files the start needs. index.html runs this before the game's own code, which is some 280 files and a second of sums: the maps come in meanwhile.
import { bring, bringOwn } from './bring.js';
import { Heights } from './heights.js';
import { mountain } from './mountain.js';
import { worth } from './packed/packed.js';

const { at, files: there } = mountain.maps; // there: the maps this mountain has, if not all; what is not there is made (lacking.js)
export const bin = (n, o) => (there && !there.includes(n) ? Promise.resolve(null) : bring(at + n, o)),
  json = async (n, o) => {
    const b = await bin(n, o);
    return b && JSON.parse(new TextDecoder().decode(b));
  };
// Over a line the three largest begin at once, two thirds of it all. The others wait until the game's own code is here, or it would share the line with them and come last: the chip could not
// begin with its programs meanwhile (src/programs.js).
let go;
const code = worth(globalThis.location) ? new Promise(done => (go = done)) : null,
  then = f => (code ? code.then(f) : f());
const terrain = json('terrain.json');
let files = Promise.all([
  terrain,
  terrain.then(async (meta, h = new Heights(meta, mountain.maps.base)) => (await bin('height_2m.f32', { into: h })) && h), // packed while it comes in: 288 MB that never lie in memory
  bin('control_4m.rgba'),
  then(() => bin('far_25m.u16')),
  then(() => bin('peak_10m.u16')),
  then(() => bin('cover_20m.rgba')),
  then(() => bin('tiles.bin')),
  then(() => bin('rock_10m.r8')),
  then(() => bin('stone_20m.rgba')),
  bin('crags.r8'),
  then(() => bin('crags.idx')),
  then(() => bin('buildings.v.f32')),
  then(() => bin('buildings.i.u32')),
  then(() => bin('buildings.box.f32')),
  then(() => bin('trees.f32')),
  then(() => bin('trees.cells.u32')),
  then(() => bin('lanes_8m.f32')),
  then(() => bin('roads_4m.rg8')),
  then(() => bin('stones.bin', { optional: true })),
  then(() => bin('stone_shapes.bin', { optional: true })),
  then(() => json('resort.json')),
  then(() => bringOwn('town/ways.bin')),
  then(() => bringOwn('town/things.bin')),
]);
/** All of them, once: whoever takes them lets go of what he no longer needs. */
export function mapFiles() {
  go?.();
  const all = files;
  files = null;
  return there ? all.then(async got => (await import('./lacking.js')).fill(got)) : all;
}
