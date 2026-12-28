// The one way in for every file the start needs: it tries again (load.js), and the loading screen says so when nothing comes through for a while.
import { loader } from './load.js';
import { MAPS, packed, worth } from './packed/packed.js';

const note = globalThis.document?.getElementById?.('load'), // not there in tests and on the test pages
  calm = note?.textContent;

const load = loader({
    tell: stuck => note && (note.textContent = stuck ? 'The mountain is not coming through. Still trying, please check your connection.' : calm),
  }),
  maps = globalThis.Worker && globalThis.DecompressionStream && worth(globalThis.location) ? packed({ load }) : load;

/** bring(url, { optional }) -> ArrayBuffer, see loader in load.js. The large maps come packed where that is possible. */
export const bring = (url, options) => (url.startsWith(MAPS) ? maps : load)(url, options);

/** The same for a picture. load(address) unpacks it as before, only from the bytes that are here already. */
export async function bringPicture(url, load) {
  const at = URL.createObjectURL(new Blob([await bring(url)], { type: `image/${url.split('.').pop()}` }));
  try {
    return await load(at);
  } finally {
    URL.revokeObjectURL(at);
  }
}
