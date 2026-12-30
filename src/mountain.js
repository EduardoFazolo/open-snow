// Which mountain this is. One folder in mountains/ is one mountain, and its mountain.json says all that is true only there (docs/MOUNTAINS.md names every number). ?mountain=<id> picks one,
// else the first of mountains/index.json. Everything in mountain.json may be missing: then a rule from here or from src/lay.js holds. Nothing else in src/ names a place, a lift or a coordinate
// (tests/mountain.test.js). Second cores cannot import this (they do not know the page's address): they are told what they need.
import index from '../mountains/index.json' with { type: 'json' };
import { stop } from './opening/opening.js';
import { HOME } from '../site/address.js';

export const id = /[?&]mountain=([\w-]+)/.exec(globalThis.location?.search ?? '')?.[1] ?? globalThis.process?.env?.MOUNTAIN ?? index[0]; // tools have no address: MOUNTAIN=<id> node tools/...
/** How this mountain is named in the page's own address: the first one goes without. */
export const address = id === index[0] ? '' : `mountain=${id}&`;
/** The folder as the page asks for it. */
export const folder = `/mountains/${id}/`;

const told = await import(`../mountains/${id}/mountain.json`, { with: { type: 'json' } }).then(
  m => m.default,
  e => {
    stop(`There is no mountain “${id}” here.`, [['All mountains', HOME]]);
    throw e;
  },
);

export const mountain = {
  name: id,
  latitude: 45,
  longitude: 0,
  treeline: Math.max(300, Math.min(4000, 2000 - 75 * (Math.abs(told.latitude ?? 45) - 45))), // metres: where the woods thin out. 2000 in the middle of the Alps, 75 less for every degree towards the pole
  places: [],
  lifts: {},
  own: [],
  ...told,
  // Where its maps lie, how high the wide and the far one begin and how much one step of their 16 bits is, and a height no summit reaches.
  // `base`: from where the heights of the near map are counted, for `pack` in src/ground.js has room for 4095 m.
  maps: { at: `${folder}maps/`, wide: [0, 0.075], far: [0, 0.075], base: 0, files: null, ...told.maps },
};
mountain.maps.top ??= Math.ceil(mountain.maps.wide[0] + 65535 * mountain.maps.wide[1]);

/** A height above the sea that belongs to a belt of the mountain (woods, wind, cold, cloud), as it is where the woods end at 2000 m: here it lies as much higher or lower as they do. */
export const belt = y => y + mountain.treeline - 2000;
/** A height that belongs to the air (valley mist, clouds): it goes by how low the mountain is ridden (`foot`: a twentieth of its runs lies lower, 1670 m on the first), for woods may end far above their valley. */
export const air = y => y + Math.min(mountain.treeline - 2000, (mountain.foot ?? Infinity) - 1670);
/** What the browser keeps of a ride lies on a shelf of its own for every mountain. */
export const shelf = name => name + (mountain.shelf ?? `@${id}`);
/** A number as WGSL writes it. */
export const wgsl = v => (Number.isInteger(v) ? v + '.0' : String(v));
