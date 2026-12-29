import { carriedOver } from '../moved.js';
import { shelf } from '../mountain.js';
import { jobs, filed } from './long-work.js';
import { long } from './long.js';

/** What the browser says about a full disk has no words in it at all. */
const plain = error =>
  error?.name === 'QuotaExceededError' ? Error('No room left to save this ride. Make some room on the disk, then try again.') : error?.message ? error : Error('The saved rides cannot be reached.');
let database;
function open() {
  return (database ??= carriedOver().then(() => new Promise((resolve, reject) => {
    const req = indexedDB.open(shelf('open-snow-rides'), 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('index', { keyPath: 'id' });
      req.result.createObjectStore('rides');
    };
    req.onerror = () => {
      database = null; // the next one tries again
      reject(plain(req.error));
    };
    req.onsuccess = () => resolve(req.result);
  })));
}
async function transaction(write, action, now) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['index', 'rides'], write ? 'readwrite' : 'readonly');
    const result = action(tx.objectStore('index'), tx.objectStore('rides'));
    if (now) tx.commit?.(); // the page is closing: nobody will be there to end it, and what is not ended is thrown away
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(plain(tx.error));
  });
}
/** Writes a filed ride down (long-work.js). */
async function put({ row, bytes }, id = crypto.randomUUID(), now = false) {
  await transaction(true, (index, rides) => {
    index.put({ id, ...row });
    rides.put(bytes, id);
  }, now);
  return id;
}
export const saveRide = async ride => put(filed(ride));
/** What the recorder holds at this moment, laid out to be watched. */
export async function ridden(recorder, meta = {}) {
  if (!recorder.frames) recorder.snapshot(); // says why not
  return long('laid', recorder.state(), { date: new Date().toISOString(), ...meta });
}
/** The same, saved. If he closes the page before the worker is ready the ride is packed and written here and now, and the browser asks him whether to go: the store needs that moment to take over some megabytes. */
export async function saveRidden(recorder, meta) {
  if (!recorder.frames) recorder.snapshot(); // says why not
  const state = recorder.state(),
    id = crypto.randomUUID(), // the same both times: it can only ever be there once
    all = [state, { date: new Date().toISOString(), ...meta }],
    leave = e => {
      if (e.type === 'beforeunload') e.preventDefault();
      if (!left) left = put(jobs.file(...all), id, true).catch(() => {});
    };
  let left;
  globalThis.addEventListener?.('pagehide', leave);
  globalThis.addEventListener?.('beforeunload', leave);
  try {
    return await put(await long('file', ...all), id);
  } finally {
    globalThis.removeEventListener?.('pagehide', leave);
    globalThis.removeEventListener?.('beforeunload', leave);
  }
}
export async function listRides() {
  const rows = await transaction(false, index => index.getAll());
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
async function bytesOf(id) {
  const bytes = await transaction(false, (_, rides) => rides.get(id));
  if (!bytes) throw Error('Ride missing.');
  return bytes;
}
export const loadRide = async id => long('read', await bytesOf(id));
export const importRide = async file => put(await long('bring', await file.arrayBuffer(), file.name.replace(/\.firn$/i, '')));
/** bytes: of a file, or the id of a saved ride. */
export async function exportRide(what) {
  const { name, bytes } = await long('give', typeof what === 'string' ? await bytesOf(what) : what),
    link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  link.download = (name || 'Ride') + '.firn';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
