// The large maps travel packed, without loss: every number is written as what its neighbours did not foretell, the bytes of a kind side by side, then gzip, in pieces of about 4 MB
// that stand on their own. Used by tools/pack.mjs (forth), by the second cores of the page (open) and by tests/packed.test.js. Knows nothing of files or of the game.
// rule: { e: bytes a number, ch: numbers a point, w: points a row, p: [a kind for each of ch] }   kinds: 0 as it is, 1 minus the left, 2 minus the one above, 3 left + above - corner, 4 the mean of left and above
const list = (e, ...a) => new (e === 4 ? Int32Array : e === 2 ? Uint16Array : Uint8Array)(...a);

/** What the neighbours do not foretell, as a list of bytes of the same length. src must begin on a multiple of e. */
export function forth(src, { e, ch, w, p }) {
  const v = list(e, src.buffer, src.byteOffset, src.length / e),
    n = v.length / ch,
    out = new Uint8Array(src.length),
    row = w * ch,
    up = 32 - 8 * e;
  for (let k = 0, at = 0; k < ch; k++, at += n * e)
    for (let i = 0, j = k, x = 0; i < n; i++, j += ch) {
      const left = x ? v[j - ch] : 0,
        above = i >= w ? v[j - row] : 0,
        corner = x && i >= w ? v[j - row - ch] : 0;
      let d = v[j] - told(p[k], left, above, corner, x === 0, i < w);
      if (e > 1) {
        d = (d << up) >> up;
        d = (d << 1) ^ (d >> 31); // small numbers of either sign: small bytes
      }
      for (let q = 0; q < e; q++) out[at + q * n + i] = d >>> (8 * q);
      if (++x === w) x = 0;
    }
  return out;
}
const told = (kind, left, above, corner, first, top) =>
  kind === 0 ? 0 : kind === 1 ? left : kind === 2 ? above : top ? left : first ? above : kind === 3 ? left + above - corner : (left + above) >> 1;

/** The numbers again, into out (an ArrayBuffer of at least src.length bytes). A loop of its own for each kind: one for all took three times as long. */
export function back(src, { e, ch, w, p }, out) {
  const v = list(e, out, 0, src.length / e),
    n = v.length / ch,
    row = w * ch,
    mask = e === 4 ? -1 : e === 2 ? 65535 : 255; // as the list keeps it
  if (e === 1 && ch === 1 && p[0] === 0) return v.set(src);
  if (ch === 1 && p[0] === 3 && e > 1) return plane(src, v, w, e);
  for (let k = 0, at = 0; k < ch; k++, at += n * e) {
    // first what was not foretold, where the number will stand
    if (e === 1) for (let i = at, j = k; i < at + n; i++, j += ch) v[j] = src[i];
    else
      for (let i = at, j = k, b1 = at + n, b2 = b1 + n, b3 = b2 + n; i < at + n; i++, j += ch) {
        let d = src[i] | (src[b1++] << 8);
        if (e === 4) d |= (src[b2++] << 16) | (src[b3++] << 24);
        v[j] = (d >>> 1) ^ -(d & 1);
      }
    // then what the neighbours say; in the first row that is the left one, in the first column the one above
    const kind = p[k],
      end = n * ch;
    if (kind === 0) continue;
    if (kind !== 2) for (let j = k + ch; j < Math.min(row, end); j += ch) v[j] += v[j - ch];
    if (kind === 1) for (let r = row + k; r < end; r += row) for (let j = r + ch; j < Math.min(r + row, end); j += ch) v[j] += v[j - ch];
    else if (kind === 2) for (let j = row + k; j < end; j += ch) v[j] += v[j - row];
    else
      for (let r = row + k; r < end; r += row) {
        const stop = Math.min(r + row, end);
        let above = v[r - row],
          left = (v[r] + above) & mask;
        v[r] = left; // kept beside the list: read back out of it, every number waited for the one before
        if (kind === 3)
          for (let j = r + ch; j < stop; j += ch) {
            const corner = above;
            above = v[j - row];
            left = (v[j] + left + above - corner) & mask;
            v[j] = left;
          }
        else
          for (let j = r + ch; j < stop; j += ch) {
            left = (v[j] + ((left + v[j - row]) >> 1)) & mask;
            v[j] = left;
          }
      }
  }
}
/** Kind 3 for the maps of heights, two and a half times as quick: the number minus the one above it is a running sum. */
function plane(s, v, w, e) {
  const n = v.length,
    n2 = 2 * n,
    n3 = 3 * n;
  for (let i = 0; i < n; ) {
    const end = Math.min(i + w, n),
      top = i === 0;
    let run = 0;
    for (; i < end; i++) {
      let d = s[i] | (s[n + i] << 8);
      if (e === 4) d |= (s[n2 + i] << 16) | (s[n3 + i] << 24);
      run = (run + ((d >>> 1) ^ -(d & 1))) | 0;
      v[i] = top ? run : run + v[i - w];
    }
  }
}

/** The rule for a piece of so many bytes: pieces are whole rows, only a list without rows ends anywhere. */
export const ruled = (rule, bytes) => ({ ...rule, w: Math.min(rule.w, bytes / rule.e / rule.ch) });

/** Unpack gzip into `into`: true when it filled it to the last byte. Every piece the browser hands over is given back at once: left lying they are as much again as the maps. */
export async function gunzip(packed, into) {
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return got === into.length;
    if (got + value.length > into.length) throw Error('longer than announced');
    into.set(value, got);
    got += value.length;
    if (value.length === value.buffer.byteLength) value.buffer.transfer?.(0);
  }
}

let desk = null; // kept from piece to piece, so that nothing piles up
/** One piece, unpacked into out. gzip carries a checksum of its own: a piece that was cut or changed on the way is an error, never rubbish. */
export async function open(packed, rule, bytes, out) {
  const mine = desk?.length >= bytes ? desk : new Uint8Array(bytes);
  desk = null; // taken: a second call while this one waits brings its own
  if (!(await gunzip(packed, mine.subarray(0, bytes)))) throw Error('a piece was cut');
  back(mine.subarray(0, bytes), ruled(rule, bytes), out);
  desk = mine;
}
