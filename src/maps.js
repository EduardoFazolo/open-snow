// The map files the start needs. index.html runs this before the game's own code, which is some 280 files and a second of sums: the maps come in meanwhile.
import { bring } from './bring.js';

export const bin = (n, o) => bring(`/data/baked/${n}`, o),
  json = async (n, o) => {
    const b = await bin(n, o);
    return b && JSON.parse(new TextDecoder().decode(b));
  };
let files = Promise.all([
  json('terrain.json'),
  bin('height_2m.f32'),
  bin('control_4m.rgba'),
  bin('far_25m.u16'),
  bin('peak_10m.u16'),
  bin('cover_20m.rgba'),
  bin('tiles.bin'),
  bin('rock_10m.r8'),
  bin('stone_20m.rgba'),
  bin('crags.r8'),
  bin('crags.idx'),
  bin('buildings.v.f32'),
  bin('buildings.i.u32'),
  bin('buildings.box.f32'),
  bin('trees.f32'),
  bin('trees.cells.u32'),
  bin('lanes_8m.f32'),
  bin('roads_4m.rg8'),
  bin('stones.bin', { optional: true }),
  bin('stone_shapes.bin', { optional: true }),
  json('resort.json'),
  bring('/resort/ways.bin', { optional: true }),
  bring('/resort/things.bin', { optional: true }),
]);
/** All of them, once: whoever takes them lets go of what he no longer needs. */
export function mapFiles() {
  const all = files;
  files = null;
  return all;
}
