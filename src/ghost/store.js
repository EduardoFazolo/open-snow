// The runs in the browser's own store: one record a run, its numbers and its packed bytes together (some 15 KB for five minutes).
import { carriedOver } from '../moved.js';
import { shelf } from '../mountain.js';
let database;
const open = () =>
  (database ??= carriedOver().then(() => new Promise((resolve, reject) => {
    const req = indexedDB.open(shelf('open-snow-runs'), 1);
    req.onupgradeneeded = () => req.result.createObjectStore('runs', { keyPath: 'id' });
    req.onerror = () => {
      database = null; // the next one tries again
      reject(req.error);
    };
    req.onsuccess = () => resolve(req.result);
  })));
/** Without a store (a private window) the runs live until the page closes. */
async function go(mode, action, otherwise) {
  try {
    const tx = (await open()).transaction('runs', mode),
      req = action(tx.objectStore('runs'));
    return await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(req?.result ?? otherwise);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } catch {
    return otherwise;
  }
}
export const all = () => go('readonly', s => s.getAll(), []);
/** True: it is written down and will be there tomorrow. */
export const keep = async run => (await go('readwrite', s => s.put(run))) !== undefined;
export const drop = ids => ids.length && go('readwrite', s => void ids.forEach(id => s.delete(id)));
