// The game had another name at first, and so had everything the browser keeps of it: settings, rides, runs, shaped snow. What still lies under
// that name moves over here, once. Nothing is let go before its copy is written down. In a browser that never knew the old name none of this does anything.
const OLD = 'firnline-', now = name => name.replace(`${OLD}snow`, 'open-snow-shaped').replace(OLD, 'open-snow-');

/** Settings: at once, before anybody reads one. */
export function movedSettings(store) {
  try {
    for (const old of Object.keys(store).filter(k => k.startsWith(OLD))) {
      if (store.getItem(now(old)) === null) store.setItem(now(old), store.getItem(old));
      store.removeItem(old);
    }
  } catch {
    // nothing can be kept in this window, so nothing was
  }
}
const done = r => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }); // prettier-ignore
const written = t => new Promise((yes, no) => { t.oncomplete = yes; t.onerror = t.onabort = () => no(t.error); }); // prettier-ignore
async function carry(name, version, db) {
  const from = await done(db.open(name, version)), stores = [...from.objectStoreNames], make = db.open(now(name), version);
  make.onupgradeneeded = () => { for (const s of stores) make.result.createObjectStore(s, { keyPath: from.transaction(s).objectStore(s).keyPath }); }; // prettier-ignore
  const to = await done(make);
  for (const s of stores) {
    const key = from.transaction(s).objectStore(s).keyPath, there = new Set(await done(to.transaction(s).objectStore(s).getAllKeys()));
    for (const k of await done(from.transaction(s).objectStore(s).getAllKeys())) {
      if (there.has(k)) continue; // one at a time: a ride of hours is large
      const v = await done(from.transaction(s).objectStore(s).get(k)), t = to.transaction(s, 'readwrite');
      t.objectStore(s).put(v, ...(key === null ? [k] : []));
      await written(t);
    }
  }
  to.close();
  from.close();
  await new Promise(yes => { const r = db.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = yes; }); // prettier-ignore
}
let going;
/** Stores: whoever opens one waits for this first. The page and its workers take turns. */
export const carriedOver = (db = globalThis.indexedDB, turns = globalThis.navigator?.locks) =>
  (going ??= !db?.databases || !turns ? Promise.resolve() : turns.request('open-snow-moved', async () => {
    for (const { name, version } of await db.databases()) if (name?.startsWith(OLD)) await carry(name, version, db);
  }).catch(() => {})); // what could not be written stays where it is, for the next start
