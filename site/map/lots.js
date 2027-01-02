// On the web several tiles lie in one file, because the server takes only so many files (tools/map/join.mjs). One of them is asked for, its neighbours are wanted a moment later: the file is fetched once,
// every tile is handed over as soon as its own bytes are here, and the last files stay, packed as they came.
/** keep: so many files stay. get: for tests. Gives a function: (address of a file, how many tiles lie in it, which one) => a promise of its bytes. */
export function opener({ keep = 24, get = url => fetch(url, { priority: 'high' }) } = {}) {
  const files = new Map();
  async function read(url, many, yes) {
    const r = await get(url);
    if (!r.ok) throw new Error(r.status);
    const from = r.body.getReader();
    let chunks = [], have = 0; // prettier-ignore
    const next = async n => {
      while (have < n) {
        const { done, value } = await from.read();
        if (done) throw new Error('cut off');
        chunks.push(value);
        have += value.length;
      }
      const out = new Uint8Array(n);
      for (let at = 0; at < n; ) {
        const c = chunks[0], k = Math.min(c.length, n - at); // prettier-ignore
        out.set(c.subarray(0, k), at);
        at += k;
        if (k < c.length) chunks[0] = c.subarray(k);
        else chunks.shift();
      }
      have -= n;
      return out.buffer;
    };
    const sizes = new DataView(await next(many * 4));
    for (let i = 0; i < many; i++) yes[i](await next(sizes.getUint32(i * 4, true)));
  }
  return (url, many, which) => {
    let file = files.get(url);
    files.delete(url);
    if (!file) {
      const yes = [], no = []; // prettier-ignore
      file = Array.from({ length: many }, (_, i) => new Promise((y, n) => ((yes[i] = y), (no[i] = n))));
      for (const p of file) p.catch(() => {});
      read(url, many, yes).catch(e => {
        if (files.get(url) === file) files.delete(url); // the next one who asks tries again
        for (const n of no) n(e);
      });
    }
    files.set(url, file); // used last, goes last
    if (files.size > keep) files.delete(files.keys().next().value);
    return file[which];
  };
}
