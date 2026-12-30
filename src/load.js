// Brings the map files in and does not give up: a refused, broken or silent connection is tried again after a growing pause, and a file that was cut goes on from
// the bytes already here. Each file is written straight into its final place, so there is never a second copy of it. Needs nothing from the game (tests/load.test.js).
import { gunzip } from './packed/codec.js';

const PAUSE = [500, 1000, 2000, 4000, 5000], // ms after the first failure in a row, the second, ...
  SILENCE = 20000, // ms without one byte of any file: that connection is dead, even if nobody says so. Files wait in a queue, so one quiet file alone means nothing
  WORRY = 3, // failures in a row before the player is told
  ENOUGH = 8; // failures in a row before a file the game can do without is left out (about 20 s)

/** What load gives back when the server says that the file still is the known one. */
export const SAME = Symbol('same');

/** Gives the memory of these ArrayBuffers back at once. Left to the browser that happens some time later, and until then a start holds every map twice. */
export const free = (...all) => {
  for (const b of all) if (b?.byteLength) b.transfer?.(0);
};

/** What nobody holds any more goes now: up to 330 MB lie about at the end of the start, and the browser only clears up when it sees fit, a phone or no phone.
    A page cannot ask for that. But Chrome clears up all it can before it refuses an array it has no place for, so it is asked for one of 31 GB (or the largest its
    kind of machine may name). Nothing is taken. It stops everything for 0.1 s on a Mac, three times that on a phone: only behind the loading screen. */
export const tidy = () => {
  if (globalThis.navigator?.userAgentData) // Chrome and its kin
    for (const gb of [31, 15, 7, 3])
      try {
        return void new ArrayBuffer(gb * 2 ** 30).transfer(0);
      } catch (e) {
        if (/allocation/.test(e.message)) return; // refused for want of room, not because the number is too large
      }
};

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
    into: { size, put(at, bytes), begin() } takes the bytes as they come in place of one ArrayBuffer; begin, if it has one, is called whenever they come from the first on; put may return a promise: the download rests until then.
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
        if (!got) into?.begin?.();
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

/**
 * The rock walls as they lie on a plain server (`tools/publish.mjs`): some hundred files, and in each of them neighbours, every square packed by itself.
 * squares: [x, z, cubes, where it begins]; lie: for each of them [file, where it begins there, how many bytes]. What came stays packed (`most` files of a megabyte),
 * and only the square asked for is unpacked: whole files of 4 MB each took 300 MB where he sets out, more than a phone has left.
 */
export const strewn = (squares, lie, url, { get = (...a) => fetch(...a), most = 12 } = {}) => {
  const here = new Map(), // the one asked for last stands last. { come: a promise of its bytes, at: how many squares are just being unpacked from it }
    place = new Map(squares.map((q, i) => [q[3], lie[i]]));
  const whole = k => {
    const f = here.get(k) ?? { at: 0 };
    here.delete(k);
    here.set(k, f);
    f.come ??= (async () => {
      const r = await get(url(k));
      if (!r.ok || page(r)) throw Error(`${url(k)} ${r.status}`);
      return r.arrayBuffer();
    })();
    if (here.size > most) {
      const [[old, o]] = here;
      here.delete(old);
      if (!o.at) o.come.then(free, () => {}); // else whoever is last to unpack from it does
    }
    return f;
  };
  return async (from, to) => {
    const [k, o, n] = place.get(from),
      b = new Uint8Array(to - from);
    const f = whole(k);
    f.at++;
    try {
      if (!(await gunzip(new Uint8Array(await f.come, o, n), b))) throw Error(`${url(k)} was cut`);
      return b.buffer;
    } catch (e) {
      if (here.get(k) === f) here.delete(k); // asked for again next time
      throw e;
    } finally {
      f.at--;
      if (!f.at && here.get(k) !== f) f.come.then(free, () => {});
    }
  };
};
