// The one way in for every file the start needs: it tries again (load.js), and the loading screen says so when nothing comes through for a while.
import { loader } from './load.js';
import { packed, worth } from './packed/packed.js';
import { shelf } from './kept.js';
import { came, over, stuck } from './opening/opening.js';
import { folder, mountain, shelf as own } from './mountain.js';

const { at } = mountain.maps,
  load = loader({ tell: stuck, came, get: (url, o) => (over.aborted ? new Promise(() => {}) : fetch(url, { ...o, signal: AbortSignal.any([o.signal, over]) })) }),
  maps = globalThis.Worker && globalThis.DecompressionStream && worth(globalThis.location) ? packed({ load, came, at, keep: shelf({ name: own('open-snow.maps'), limit: 1.2e9 }) }) : load;

/** bring(url, { optional }) -> ArrayBuffer, see loader in load.js. The large maps come packed where that is possible. */
export const bring = (url, options) => (url.startsWith(at) ? maps : load)(url, options);

/** A file of the mountain's own folder (its species, what lies in its town/), or null: only what mountain.json names under `own` is there. */
export const bringOwn = async name => (mountain.own.includes(name) ? bring(folder + name, { optional: true }) : null);

/** The same for a picture. load(address) unpacks it as before, only from the bytes that are here already. */
export async function bringPicture(url, load) {
  const at = URL.createObjectURL(new Blob([await bring(url)], { type: `image/${url.split('.').pop()}` }));
  try {
    return await load(at);
  } finally {
    URL.revokeObjectURL(at);
  }
}
