// A large map of numbers the page only looks into now and then, folded small: in squares of 8 by 8 cells, every number of a cell for itself. Most squares hold one and the same number all over (no run, no
// lane, no glacier) and keep nothing but that. What is read is the very number that was there. Of the 69 MB of the control map 28 are left, of the 34 MB of the lanes 2. Needs nothing (tests/folded.test.js).
const SHIFT = 3,
  SIDE = 1 << SHIFT,
  LAST = SIDE - 1;

export class Folded {
  /** list: a typed array, `per` numbers a cell, `width` cells a row. It is only read here and can be let go. */
  constructor(list, width, per) {
    const length = list.length,
      height = Math.ceil(length / per / width),
      across = Math.ceil(width / SIDE),
      down = Math.ceil(height / SIDE),
      start = new Int32Array(across * down * per), // where a square begins in `data`; below 0: which of `same` it is all over
      known = new Map();
    let many = 0;
    for (let b = 0, s = 0; b < down; b++)
      for (let a = 0; a < across; a++) {
        const first = (b * width + a) * SIDE * per,
          wide = Math.min(SIDE, width - a * SIDE) * per,
          high = Math.min(SIDE, height - b * SIDE);
        for (let c = 0; c < per; c++, s++) {
          const v = list[first + c];
          let even = true;
          for (let j = 0, o = first + c; j < high && even; j++, o += width * per) for (let i = 0; i < wide; i += per) if (list[o + i] !== v) (even = false), (i = wide); // prettier-ignore
          if (!even) (start[s] = many), (many += SIDE * SIDE);
          else {
            if (!known.has(v)) known.set(v, known.size);
            start[s] = ~known.get(v);
          }
        }
      }
    const data = new list.constructor(many);
    for (let b = 0, s = 0; b < down; b++)
      for (let a = 0; a < across; a++) {
        const first = (b * width + a) * SIDE * per,
          wide = Math.min(SIDE, width - a * SIDE),
          high = Math.min(SIDE, height - b * SIDE);
        for (let c = 0; c < per; c++, s++) {
          if (start[s] < 0) continue;
          for (let j = 0; j < high; j++) for (let i = 0, o = first + c + j * width * per, t = start[s] + j * SIDE; i < wide; i++, o += per) data[t + i] = list[o];
        }
      }
    Object.assign(this, { length, width, height, per, across, start, data, same: list.constructor.from(known.keys()) });
  }
  get byteLength() {
    return this.data.byteLength + this.start.byteLength + this.same.byteLength;
  }
  /** The number that stood at place o of the list; undefined outside, as there. */
  at(o) {
    if (!(o >= 0 && o < this.length)) return undefined;
    const { per, width } = this,
      c = o % per,
      cell = (o - c) / per,
      i = cell % width,
      j = (cell - i) / width,
      s = this.start[((j >> SHIFT) * this.across + (i >> SHIFT)) * per + c];
    return s < 0 ? this.same[~s] : this.data[s + ((j & LAST) << SHIFT) + (i & LAST)];
  }
  /** Number c of the cell in column i, row j, which must be there: a quarter of the time of `at`. */
  of(i, j, c) {
    const s = this.start[((j >> SHIFT) * this.across + (i >> SHIFT)) * this.per + c];
    return s < 0 ? this.same[~s] : this.data[s + ((j & LAST) << SHIFT) + (i & LAST)];
  }
  /** The cells i0..i1 of the rows j0..j1, as a list of the old kind. */
  cut(i0, i1, j0, j1) {
    const { per, across, start, data, same } = this,
      w = (i1 - i0 + 1) * per,
      out = new data.constructor(w * (j1 - j0 + 1));
    for (let b = j0 >> SHIFT; b <= j1 >> SHIFT; b++)
      for (let a = i0 >> SHIFT; a <= i1 >> SHIFT; a++) {
        const l = Math.max(i0, a * SIDE), r = Math.min(i1, a * SIDE + LAST), t = Math.max(j0, b * SIDE), u = Math.min(j1, b * SIDE + LAST); // prettier-ignore
        for (let c = 0; c < per; c++) {
          const s = start[(b * across + a) * per + c],
            v = same[~s];
          for (let j = t; j <= u; j++)
            for (let i = l, to = (j - j0) * w + (l - i0) * per + c, from = s + ((j & LAST) << SHIFT) + (l & LAST); i <= r; i++, to += per, from++) out[to] = s < 0 ? v : data[from];
        }
      }
    return out;
  }
}
/** The number at place o of such a map, folded or not. (`at` of a plain list takes 25 times as long as this.) */
export const read = (list, o) => (list.cut ? list.at(o) : list[o]);
/** A piece of such a map, folded or not: cells i0..i1 of the rows j0..j1. */
export function cut(from, width, per, i0, i1, j0, j1) {
  if (from.cut) return from.cut(i0, i1, j0, j1);
  const w = (i1 - i0 + 1) * per,
    out = new from.constructor(w * (j1 - j0 + 1));
  for (let j = j0; j <= j1; j++) out.set(from.subarray((j * width + i0) * per, (j * width + i0) * per + w), (j - j0) * w);
  return out;
}
