// Fetches the large maps packed (283 MB in place of 736) and unpacks them on second cores while they are still coming in. What comes out is bit for bit the raw file.
// The packed maps lie in the folder `packed` beside the raw ones (data/packed/ beside data/baked/, mountains/<id>/packed/ beside mountains/<id>/maps/). tools/data.mjs makes it on each machine and it lies in no repository. Its index names for each map the packed file and the mark (size and time) of the raw file
// it was made from. The server is asked first whether the raw file still carries that mark: a new bake, a missing index or a missing packed file, and the raw file is taken as before.
// Put online (tools/publish.mjs) only the packed ones lie there: the index then says `alone`, nobody is asked for a raw file, and a file too large for that server lies in `cuts`, one after another, each ending where a piece ends.
// Needs nothing from the game (tests/packed.test.js).
import { part, pause, pieces, SAME } from './../load.js';
import { shelf } from '../kept.js';

export const VERSION = 1, // of codec.js: raise it when the bytes change, then everything is packed anew
  MAPS = '/data/baked/',
  beside = maps => maps.replace(/[^/]+\/$/, 'packed/');
/** Over a line packed, on the machine itself raw: the disk is quicker than any unpacking (all maps there after 1.4 s in place of 1.8). ?packed=1 and ?packed=0 say otherwise, to compare. */
export const worth = ({ hostname = 'localhost', search = '' } = {}) => {
  const said = /[?&]packed=([01])\b/.exec(search)?.[1];
  return said ? said === '1' : !/^(.+\.)?localhost$|^127\.|^\[::1\]$/.test(hostname);
};
const HANDS = 4, // cores at most
  WAITING = 8, // pieces in the queue; more, and the download rests: they would only fill the memory
  STARTS = 8, // for a second core, some 20 s
  TRIES = 3; // for a piece that does not unpack

/** The files a packed map lies in: [{ file, first (its first piece), parts }]. `cuts`: how many pieces each holds. */
export const lying = f => {
  let first = 0;
  return f.cuts ? f.cuts.map((n, k) => ({ file: `${f.file}.${k}`, first: (first += n) - n, parts: f.parts.slice(first - n, first) })) : [{ file: f.file, first, parts: f.parts }];
};

/** Who unpacks: a few second cores, there only while something is open. run(job) -> the ArrayBuffer with the piece; give it back through spare. */
export function crew(make = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), hands = Math.max(1, Math.min(HANDS, (navigator.hardwareConcurrency ?? 4) - 1)), wait = ms => new Promise(r => setTimeout(r, ms))) {
  const all = [],
    idle = [],
    jobs = [],
    spare = [],
    rest = [];
  let users = 0,
    awake = null,
    broken = null;
  const fail = e => {
    broken = Error(`the second core failed: ${e.message ?? 'no word'}`);
    for (const w of all) w.job?.no(broken);
    for (const j of jobs.splice(0)) j.no(broken);
    wake();
  };
  const wake = () => {
    while (rest.length && (broken || jobs.length < WAITING)) rest.shift()();
  };
  const next = () => {
    while (idle.length && jobs.length) {
      const w = idle.pop(),
        job = (w.job = jobs.shift()),
        i = spare.findIndex(b => b.byteLength >= job.bytes),
        out = i < 0 ? new ArrayBuffer(Math.max(job.bytes, 1 << 22)) : spare.splice(i, 1)[0];
      w.postMessage({ packed: job.packed, rule: job.rule, bytes: job.bytes, out }, [job.packed, out]);
    }
    wake();
  };
  /** One more core. Its script comes over the same line as everything else, so it too is asked for again. */
  const hire = async () => {
    for (let failed = 1; ; failed++) {
      const w = make(),
        there = await new Promise(r => {
          w.onmessage = () => r(true); // its first word: it is awake
          w.onerror = () => r(false);
        });
      if (!there || !users) w.terminate();
      if (!users) return;
      if (there) {
        w.onmessage = ({ data }) => heard(w, data);
        w.onerror = fail;
        all.push(w);
        idle.push(w);
        return next();
      }
      if (failed >= STARTS) return fail({ message: 'it does not start' });
      await wait(pause(failed));
    }
  };
  const heard = (w, { good, out, why }) => {
    const job = w.job;
    w.job = null;
    idle.push(w);
    if (!job) return;
    if (good) job.yes(out);
    else job.no(Error(why));
    spare.push(out); // yes() copies it at once
    next();
  };
  return {
    /** Resolves when they are awake, or cannot be woken (broken). No large download may begin before: the browser has six connections to a server, and downloads
        that rest until somebody unpacks would hold the very ones the scripts of these cores need. */
    begin() {
      if (!users++ && !broken) awake = Promise.all(Array.from({ length: hands }, hire));
      return awake;
    },
    end() {
      if (--users) return;
      for (const w of all.splice(0)) w.terminate();
      idle.length = spare.length = 0;
    },
    /** use(ArrayBuffer) is called once with the numbers, which are only good until it returns. */
    run: (packed, rule, bytes, use) =>
      new Promise((yes, no) => {
        if (broken) return no(broken);
        jobs.push({ packed, rule, bytes, no, yes: out => (use(out), yes()) });
        next();
      }),
    broken: () => broken,
    /** Resolves when there is room for more, null when there is. */
    room: () => (broken || jobs.length < WAITING ? null : new Promise(r => rest.push(r))),
  };
}

/** Returns bring(url, options) -> ArrayBuffer like load, for the maps in the folder `at`; `into` as there, only that its pieces come out of turn, and some of them twice. load: from loader() in load.js. keep: what came once stays in the browser, packed (src/kept.js); the name of
    a packed file holds the checksum of its map, so another version is another file, and what the index no longer names is thrown away. came: as in loader. */
export function packed({ load, at = MAPS, keep = shelf(), came = () => {}, hands = crew(), wait = ms => new Promise(r => setTimeout(r, ms)), piece = url => part(url, (u, o) => fetch(u, { ...o, cache: 'reload' })) }) {
  const dir = beside(at);
  let index = null,
    alone = false;
  const read = async () => {
    try {
      const b = await load(dir + 'index.json', { optional: true }),
        i = b && JSON.parse(new TextDecoder().decode(b));
      if (i?.version !== VERSION) return {};
      alone = !!i.alone;
      keep.tidy(Object.values(i.files).flatMap(lying).map(f => dir + f.file)); // first the old ones go, then there is room
      return i.files;
    } catch {
      return {}; // half written or not ours: raw files
    }
  };
  /** The raw file out of its packed one, or null when that is not there or cannot be read. */
  async function unpack(f, into) {
    const out = into ? null : new Uint8Array(f.bytes),
      put = into ? (at, bytes) => into.put(at, bytes) : (at, bytes) => out.set(bytes, at);
    if (into && into.size !== f.bytes) throw Error(`${f.file} is not that long`);
    for (const one of lying(f)) if (!(await fill(f, one, put))) return null;
    return into ? true : out.buffer;
  }
  /** One of the files it lies in, unpacked: put(place in the raw file, bytes). True when all of it is there. */
  async function fill(f, { file, first, parts }, put) {
    const url = dir + file,
      size = parts.reduce((a, b) => a + b, 0),
      open = [];
    let i = 0, // the piece that is coming in
      from = 0, // where it begins
      cup = null;
    const long = k => Math.min(f.piece, f.bytes - k * f.piece),
      unpackPiece = (k, b) => hands.run(b, f.rule, long(first + k), o => put((first + k) * f.piece, new Uint8Array(o, 0, long(first + k))));
    const good = async (k, at, b) => {
      for (let bad = 0, silent = 0; ; ) {
        if (b)
          try {
            return await unpackPiece(k, b);
          } catch (e) {
            console.warn(`${file}, piece ${k}: ${e.message}`);
            if (e === hands.broken() || ++bad >= TRIES) throw e; // without second cores asking again is no use
          }
        // this one piece again, past whatever the browser has kept
        b = await piece(url)(at, at + parts[k]).catch(() => null);
        if (!b && ++silent >= 8) throw Error(`${file}, piece ${k} does not come`);
        if (!b) await wait(pause(silent));
      }
    };
    const into = {
      size,
      put(at, bytes) {
        if (at === 0) i = from = 0; // the first time, or all over again
        for (let o = 0; o < bytes.length; ) {
          const have = at + o - from;
          if (!have) cup = new Uint8Array(parts[i]);
          const n = Math.min(bytes.length - o, cup.length - have);
          cup.set(bytes.subarray(o, o + n), have);
          o += n;
          if (have + n < parts[i]) continue;
          const begun = open[i] ?? good(i, from, cup.buffer);
          begun.catch(() => {}); // it is looked at below, when the whole file is here
          open[i] = begun;
          from += parts[i++]; // not cup.length: the other core has it already
          cup = null;
        }
        return hands.room();
      },
    };
    const here = await keep.get(url, size);
    if (here) {
      try {
        const next = pieces(here);
        let at = 0;
        came(0, size);
        for (let p; !(p = await next()).done; at += p.value.length) came(p.value.length), await into.put(at, p.value);
        if (at === size) return await Promise.all(open), true;
      } catch (e) {
        console.warn(`${file}: ${e.message}`);
      }
      open.length = 0; // kept badly: fetched again, and written over
    }
    const room = await keep.room(url, size),
      both = room && { size, put: (at, bytes) => { const a = room.put(at, bytes), b = into.put(at, bytes); return a || b ? Promise.all([a, b]) : null; } }; // prettier-ignore
    const there = await load(url, { optional: true, into: both ?? into, fresh: !!room });
    const whole = there && (await Promise.all(open).then(() => true, e => (room?.end(false), Promise.reject(e)))); // prettier-ignore
    room?.end(whole); // nobody waits for the disk
    return !!whole;
  }
  return async function bring(url, options = {}) {
    const f = (await (index ??= read()))[url.slice(at.length)];
    if (!f) return load(url, options);
    const awake = hands.begin();
    if (alone)
      try {
        for (let failed = 1; ; failed++) {
          await awake;
          const b = hands.broken() ? null : await unpack(f, options.into).catch(e => (console.warn(e.message), null));
          if (b) return b;
          if (failed >= TRIES) throw Error(`${f.file} cannot be read`);
          await wait(pause(failed));
        }
      } finally {
        hands.end();
      }
    try {
      const raw = await load(url, { ...options, known: f.mark });
      if (raw !== SAME) return raw; // baked anew since it was packed
      await awake;
      const b = hands.broken() ? null : await unpack(f, options.into);
      if (b) return b;
    } catch (e) {
      console.warn(`${e.message}: taking the raw map`);
    } finally {
      hands.end();
    }
    return load(url, options);
  };
}
