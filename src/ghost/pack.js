// Whole numbers in little room: of each column only how it changes from one row to the next, sixteen changes at a time in as many bits as the largest of them needs.
// What moves evenly costs nothing (order 2 keeps the change of the change). Used for the runs (run.js) and for the last hours of riding (src/replay/recorder.js).
const BLOCK = 16,
  block = new Uint32Array(BLOCK);
/** The most bytes n rows of a column can take. */
export const most = n => 5 + Math.ceil(n / BLOCK) + 4 * (n + BLOCK);
/** n values of `from`, the first at `o`, `stride` apart, into `out` at `at`. Gives back where it ended. Allocates nothing. */
export function put(from, o, stride, n, order, out, at) {
  if (!n) return at;
  let last = from[o],
    delta = 0,
    u = ((last << 1) ^ (last >> 31)) >>> 0;
  for (; u > 127; u >>>= 7) out[at++] = (u & 127) | 128;
  out[at++] = u;
  for (let i = 1; i < n; ) {
    let all = 0,
      m = 0;
    for (; m < BLOCK && i < n; m++, i++) {
      const x = from[o + i * stride],
        d = (x - last) | 0,
        e = (d - delta) | 0;
      last = x;
      if (order === 2) delta = d;
      all |= block[m] = (e << 1) ^ (e >> 31);
    }
    const bits = 32 - Math.clz32(all);
    out[at++] = bits;
    let hold = 0,
      held = 0;
    if (bits)
      for (let j = 0; j < m; j++) {
        let v = block[j],
          left = bits;
        while (left) {
          const take = Math.min(8 - held, left);
          hold |= (v & ((1 << take) - 1)) << held;
          v >>>= take;
          left -= take;
          if ((held += take) === 8) (out[at++] = hold), (hold = held = 0);
        }
      }
    if (held) out[at++] = hold;
  }
  return at;
}
/** The other way round. */
export function take(bytes, at, n, order, to, o, stride) {
  if (!n) return at;
  let u = 0,
    s = 0,
    b;
  do (b = bytes[at++]), (u |= (b & 127) << s), (s += 7);
  while (b > 127);
  let last = (u >>> 1) ^ -(u & 1),
    delta = 0;
  to[o] = last;
  for (let i = 1; i < n; ) {
    const bits = bytes[at++],
      end = Math.min(i + BLOCK, n);
    if (!(bits <= 32)) throw Error('These bytes are no run.');
    let here = 0;
    for (; i < end; i++) {
      let v = 0,
        got = 0;
      while (got < bits) {
        const k = Math.min(8 - here, bits - got);
        v |= ((bytes[at] >>> here) & ((1 << k) - 1)) << got;
        got += k;
        if ((here += k) === 8) (here = 0), at++;
      }
      const e = (v >>> 1) ^ -(v & 1);
      delta = order === 2 ? (delta + e) | 0 : e;
      last = (last + delta) | 0;
      to[o + i * stride] = last;
    }
    if (here) at++;
  }
  return at;
}
