// What this browser keeps of a start for the next one (Cache Storage: a file is there whole or not at all, also with two tabs at once). Everything in here may be gone, refused or full at any
// time: then the answer is null and the game does what it did before. Needs nothing of the game (tests/packed.test.js, tests/programs.test.js).
const NAME = 'open-snow',
  OPEN = 'open-snow.began', // there while a start is under way
  at = name => `/kept/${name}`; // no real address, only a name

/** What was kept under this name, or null. */
export async function kept(name, caches = globalThis.caches) {
  try {
    return (await (await (await caches.open(NAME)).match(at(name)))?.json()) ?? null;
  } catch {
    return null;
  }
}
/** Keeps it in place of what was there; null: only lets go of that. False when it could not. */
export async function keep(name, what, caches = globalThis.caches) {
  try {
    const box = await caches.open(NAME);
    if (what === null) await box.delete(at(name));
    else await box.put(at(name), new Response(JSON.stringify(what)));
    return true;
  } catch {
    return false;
  }
}

/** Those of a first visit: public/programs.bin, made by tools/programs.mjs. */
const given = async maps => {
  const r = await fetch('/programs.bin'), { codes, sizes } = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
  return sizes[maps] ? { codes, ...sizes[maps] } : null;
};

/** The programs of the last start (src/programs.js), on a first visit those that came with the game. maps: how large the maps are kept (src/graphics.js), the longest
    programs differ by that. Only when it came to its end: a program that hangs the chip must not be asked for again and again by every start after it. */
export async function begin(maps, store = globalThis.localStorage, caches = globalThis.caches, first = given) {
  try {
    const cut = store.getItem(OPEN);
    store.setItem(OPEN, '1');
    if (cut) return null;
    const last = await kept('programs', caches);
    return last?.maps === maps ? last : await first(maps);
  } catch {
    return null; // a private window, or no such file
  }
}
/** The start is through. what: from `end` in programs.js; null: nothing new. */
export async function done(what, maps, store = globalThis.localStorage, caches = globalThis.caches) {
  try {
    store.removeItem(OPEN);
  } catch {}
  if (what) await keep('programs', { ...what, maps }, caches);
}

/** Large files whose name changes with every version (src/packed/packed.js), kept as they came: whole or not at all. */
export function shelf({ caches = globalThis.caches, storage = globalThis.navigator?.storage, name = 'open-snow.maps', limit = 5e8 } = {}) {
  let box = null; // null: nobody asked yet
  const open = () => (box ??= Promise.resolve().then(() => caches.open(name)).catch(() => false)); // refused: a private window, no secure address
  return {
    open,
    /** The file as a stream of so many bytes, or null. */
    async get(url, size) {
      try {
        const r = await (await open()).match(url);
        return r && +r.headers.get('content-length') === size ? r.body : null;
      } catch {
        return null;
      }
    },
    /** A place for a file that is just coming in, or null. put(at, bytes) in one go from the front, may return a promise; end(whole): only a whole one is kept. */
    async room(url, size) {
      try {
        const b = await open(), { quota, usage } = await storage.estimate();
        if (!b || usage + size > Math.min(limit, 0.8 * quota)) return null;
        const { readable, writable } = new TransformStream(), w = writable.getWriter(), headers = { 'content-length': size };
        let good = true, got = 0; // prettier-ignore
        const kept = b.put(url, new Response(readable, { headers })).catch(() => (good = false));
        w.closed.catch(() => {});
        const drop = () => ((good = false), w.abort().catch(() => {}));
        return {
          put(at, bytes) {
            if (good && at !== got) drop(); // it began anew: next time
            if (!good) return null;
            got += bytes.length;
            return Promise.race([w.write(bytes.slice()), kept]).catch(drop); // the disk is full: go on without
          },
          async end(whole) {
            if (!whole || got !== size) drop();
            else await w.close().catch(drop);
            await kept;
            return good;
          },
        };
      } catch {
        return null;
      }
    },
    /** Everything but these goes. */
    async tidy(urls) {
      try {
        const b = await open(), own = new Set(urls.map(u => new URL(u, 'http://x').pathname));
        for (const r of await b.keys()) if (!own.has(new URL(r.url).pathname)) await b.delete(r);
      } catch {}
    },
  };
}
