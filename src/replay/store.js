import { encodeRide, decodeRide } from './format.js';

/** What the browser says about a full disk has no words in it at all. */
const plain = error =>
  error?.name === 'QuotaExceededError' ? Error('No room left to save this ride. Make some room on the disk, then try again.') : error?.message ? error : Error('The saved rides cannot be reached.');
let database;
function open() {
  return (database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('open-snow-rides', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('index', { keyPath: 'id' });
      req.result.createObjectStore('rides');
    };
    req.onerror = () => {
      database = null; // the next one tries again
      reject(plain(req.error));
    };
    req.onsuccess = () => resolve(req.result);
  }));
}
async function transaction(write, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['index', 'rides'], write ? 'readwrite' : 'readonly');
    const result = action(tx.objectStore('index'), tx.objectStore('rides'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(plain(tx.error));
  });
}
export async function saveRide(ride) {
  if (!ride.tracks.position) throw Error('This ride has no board path.');
  const id = crypto.randomUUID();
  const { name = 'Untitled', date = new Date().toISOString(), duration, run = '', film = !!ride.tracks.headPosition } = ride;
  const bytes = encodeRide({ ...ride, name, date, run, film });
  await transaction(true, (index, rides) => {
    index.put({ id, name, date, duration, run, film });
    rides.put(bytes, id);
  });
  return id;
}
export async function listRides() {
  const rows = await transaction(false, index => index.getAll());
  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
export async function loadRide(id) {
  const bytes = await transaction(false, (_, rides) => rides.get(id));
  if (!bytes) throw Error('Ride missing.');
  return decodeRide(bytes);
}
export async function importRide(file) {
  const ride = decodeRide(await file.arrayBuffer());
  ride.name ||= file.name.replace(/\.firn$/i, '');
  return saveRide(ride);
}
export function exportRide(ride) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([encodeRide(ride)], { type: 'application/octet-stream' }));
  link.download = (ride.name || 'Ride') + '.firn';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
