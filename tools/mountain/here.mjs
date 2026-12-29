// The mountain a tool works on: MOUNTAIN=<id> node tools/..., else the first of mountains/index.json. Its numbers, its maps and its own folder on the disk.
import { readFileSync } from 'node:fs';
import { folder, mountain } from '../../src/mountain.js';
const root = new URL('../../', import.meta.url);
export { mountain };
export const maps = new URL('.' + mountain.maps.at, root), // where its maps lie
  own = new URL('.' + folder, root), // mountains/<id>/
  json = name => JSON.parse(readFileSync(new URL(name, maps))),
  bytes = (name, from = maps) => { const b = readFileSync(new URL(name, from)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }; // prettier-ignore
