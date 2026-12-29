// The mountain a tool works on: MOUNTAIN=<id> node tools/..., else the first of mountains/index.json. Its numbers, its maps and its own folder on the disk (here.py: the same for the bakes).
import { existsSync, readFileSync } from 'node:fs';
import { folder, mountain } from '../../src/mountain.js';
const root = new URL('../../', import.meta.url);
export { mountain };
export const maps = new URL('.' + mountain.maps.at, root), // where its maps lie
  own = new URL('.' + folder, root), // mountains/<id>/
  baked = name => new URL(name, maps),
  inTown = name => new URL('town/' + name, own),
  json = name => JSON.parse(readFileSync(baked(name))),
  bytes = (name, from = maps) => { const b = readFileSync(new URL(name, from)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, // prettier-ignore
  byHand = (name, none) => { const f = new URL('survey/' + name, own); return existsSync(f) ? JSON.parse(readFileSync(f)) : none; }; // prettier-ignore
/** From the survey's grid, east and north, to x and z of the game. */
export const place = ([e, n]) => [e - mountain.survey.origin[0], mountain.survey.origin[1] - n];
