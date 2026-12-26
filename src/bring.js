// The one way in for every file the start needs: it tries again (load.js), and the loading screen says so when nothing comes through for a while.
import { loader } from './load.js';

const note = globalThis.document?.getElementById?.('load'), // not there in tests and on the test pages
  calm = note?.textContent;

/** bring(url, { optional }) -> ArrayBuffer, see loader in load.js */
export const bring = loader({
  tell: stuck => note && (note.textContent = stuck ? 'The mountain is not coming through. Still trying, please check your connection.' : calm),
});

/** The same for a picture. load(address) unpacks it as before, only from the bytes that are here already. */
export async function bringPicture(url, load) {
  const at = URL.createObjectURL(new Blob([await bring(url)], { type: `image/${url.split('.').pop()}` }));
  try {
    return await load(at);
  } finally {
    URL.revokeObjectURL(at);
  }
}
