// The runs in the browser's own store: one record a run, its numbers and its packed bytes together (some 15 KB for five minutes).
let database;
const open = () =>
  (database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('open-snow-runs', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('runs', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  }));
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
export const keep = run => go('readwrite', s => s.put(run));
export const drop = ids => ids.length && go('readwrite', s => void ids.forEach(id => s.delete(id)));
