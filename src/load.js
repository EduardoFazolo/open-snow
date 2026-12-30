// Brings the map files in and does not give up: a refused, broken or silent connection is tried again after a growing pause, and a file that was cut goes on from
// the bytes already here. Each file is written straight into its final place, so there is never a second copy of it. Needs nothing from the game (tests/load.test.js).
const PAUSE = [500, 1000, 2000, 4000, 5000], // ms after the first failure in a row, the second, ...
  SILENCE = 20000, // ms without one byte of any file: that connection is dead, even if nobody says so. Files wait in a queue, so one quiet file alone means nothing
  WORRY = 3, // failures in a row before the player is told
  ENOUGH = 8; // failures in a row before a file the game can do without is left out (about 20 s)

/** What load gives back when the server says that the file still is the known one. */
export const SAME = Symbol('same');

/** Growing pause after the nth failure in a row, in ms. */
export const pause = n => PAUSE[Math.min(n, PAUSE.length) - 1];

const page = r => /text\/html/.test(r.headers.get('content-type') ?? ''), // an error page, or a server that answers everything with its front page
  stamp = r => r.headers.get('etag') ?? r.headers.get('last-modified'); // changes when the file does

/** Reads a body piece by piece, always into the same quarter of a megabyte: loose pieces would pile up in memory until the browser cleans up.
    A piece is only good until the next one is asked for. */
export function pieces(body) {
  let reader,
    cup = new ArrayBuffer(1 << 18);
  try {
    reader = body.getReader({ mode: 'byob' });
  } catch {
    reader = body.getReader(); // a browser that cannot
    return () => reader.read();
  }
  return async () => {
    const piece = await reader.read(new Uint8Array(cup));
    cup = piece.value?.buffer;
    return piece;
  };
}

const pass = ms => new Promise(r => setTimeout(r, ms).unref?.()); // in the tests, where no file ever comes, it must not keep node awake

/** Returns load(url, { optional }) -> ArrayBuffer. optional: null if the server does not have it, or does not manage to send it.
    known: the server's mark of a file (etag). Still the same: SAME and not one byte of it; otherwise the file, as always.
    into: { size, put(at, bytes) } takes the bytes as they come in place of one ArrayBuffer, beginning again at 0 if need be; put may return a promise: the download rests until then.
    fresh: the browser need not keep it as well.
    With into load gives true, or null if the file is not there, is not that long or put throws, and never gives up on a bad line.
    tell(true) when a file has failed several times in a row, tell(false) once everything moves again. came(bytes, all): bytes that came in; all: how long a file is that has just begun. */
export function loader({ get = (...a) => fetch(...a), wait = pass, tell = () => {}, came = () => {}, silence = SILENCE } = {}) {
  const stuck = new Set();
  let heard = 0; // when the last bytes of any file came
  const mark = (url, bad) => {
    const was = stuck.size > 0;
    if (bad) stuck.add(url);
    else stuck.delete(url);
    if (stuck.size > 0 !== was) tell(!was);
  };
  return async function load(url, { optional = false, known = null, into = null, fresh = false } = {}) {
    let whole = null, // the file, filled from the front
      got = 0, // bytes of it that are here
      most = 0, // and the most there ever were: only going beyond that is progress
      resting = false, // into has its hands full: silence means nothing
      begun1 = false, // its length has been told
      version = null; // which file they belong to; null: unknown, so never go on from them
    const full = () => into?.size ?? whole.byteLength;
    for (let failed = 0; ; ) {
      const stop = new AbortController(),
        begun = performance.now(),
        watch = setInterval(() => !resting && performance.now() - Math.max(heard, begun) > silence * (failed + 1) && stop.abort(), silence / 20);
      watch.unref?.(); // in the tests it must not keep node awake
      try {
        const headers = {};
        if (got && version) {
          headers.Range = `bytes=${got}-`;
          if (!version.startsWith('W/') && version.includes('"')) headers['If-Range'] = version; // not allowed with a weak mark: then only the check below counts
        } else {
          got = 0;
          if (known) headers['If-None-Match'] = known;
        }
        const r = await get(url, { headers, signal: stop.signal, ...(fresh && { cache: 'no-store' }) });
        if (optional && (r.status === 404 || r.status === 410 || (r.ok && page(r)))) {
          stop.abort();
          mark(url, false);
          return null;
        }
        if (known && r.status === 304) {
          mark(url, false);
          return SAME;
        }
        if (r.status === 416) got = 0; // shorter than what is here: another file
        if (!r.ok || page(r)) throw Error(`${url} ${r.status}`);
        let parts = null; // only when the server does not say how long the file is
        if (r.status === 206) {
          if (r.headers.get('content-range') !== `bytes ${got}-${full() - 1}/${full()}` || stamp(r) !== version) {
            got = 0;
            throw Error(`${url} has changed`);
          }
        } else {
          got = 0; // the first time, a changed file, or a server that cannot send a part
          const size = r.headers.has('content-encoding') ? null : r.headers.get('content-length'); // packed: the length is not that of the file
          version = size === null ? null : stamp(r);
          if (into && size !== null && +size !== into.size) {
            stop.abort();
            mark(url, false);
            return null;
          }
          if (into);
          else if (size === null) parts = [];
          else if (whole?.byteLength !== +size) {
            whole = null; // let go of the old one first
            whole = new ArrayBuffer(+size);
          }
        }
        if (!begun1 && !parts) (begun1 = true), came(0, full());
        const next = pieces(r.body);
        for (;;) {
          const { done, value } = await next();
          if (done) break;
          if (parts) parts.push(value.slice());
          else {
            if (got + value.length > full()) {
              got = 0;
              throw Error(`${url} is longer than announced`);
            }
            if (into) {
              let room;
              try {
                room = into.put(got, value);
              } catch (e) {
                console.warn(`${url}: ${e.message}`); // a fault of ours: asking for the file again would go on for ever
                stop.abort();
                mark(url, false);
                return null;
              }
              if (room) {
                resting = true;
                await room;
                resting = false;
              }
            } else new Uint8Array(whole, got).set(value);
          }
          got += value.length;
          came(value.length);
          heard = performance.now();
          if (failed && got > most) {
            failed = 0;
            mark(url, false);
          }
        }
        if (parts) return await new Blob(parts).arrayBuffer();
        if (got < full()) throw Error(`${url} was cut`);
        mark(url, false);
        return into ? true : whole;
      } catch (e) {
        stop.abort(); // whatever is still coming
        most = Math.max(most, got);
        failed++;
        if (optional && !into && failed >= ENOUGH) {
          mark(url, false);
          return null;
        }
        if (failed === WORRY) mark(url, true);
        console.warn(`${e.message}: trying again`);
      } finally {
        clearInterval(watch);
      }
      await wait(pause(failed));
    }
  };
}

/** Returns read(from, to): a stretch of a file. Anything but exactly these bytes is an error. */
export const part = (url, get = (...a) => fetch(...a)) => async (from, to) => {
  const r = await get(url, { headers: { Range: `bytes=${from}-${to - 1}` } });
  if (!r.ok || page(r)) throw Error(`${url} ${r.status}`);
  const all = await r.arrayBuffer(),
    b = r.status === 206 ? all : all.slice(from, to); // a server that cannot send a part sends all
  if (b.byteLength !== to - from) throw Error(`${url} was cut`);
  return b;
};

/** The same for a file that lies in many small ones, each packed by itself, on a server that only sends whole files (tools/publish.mjs). starts: where each begins, counted in all of it; url(k): the address
    of the kth. No stretch lies in two of them. The last few stay here: who asks for one piece of the mountain asks for its neighbour next. */
export const strewn = (starts, url, { get = (...a) => fetch(...a), most = 6 } = {}) => {
  const here = new Map();
  const whole = k => {
    const known = here.get(k);
    here.delete(k);
    const b =
      known ??
      (async () => {
        const r = await get(url(k));
        if (!r.ok || page(r)) throw Error(`${url(k)} ${r.status}`);
        return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      })();
    here.set(k, b);
    if (!known) b.catch(() => here.get(k) === b && here.delete(k)); // asked for again next time
    if (here.size > most) here.delete(here.keys().next().value);
    return b;
  };
  return async (from, to) => {
    const k = starts.findLastIndex(s => s <= from),
      b = (await whole(k)).slice(from - starts[k], to - starts[k]);
    if (b.byteLength !== to - from) throw Error(`${url(k)} was cut`);
    return b;
  };
};
