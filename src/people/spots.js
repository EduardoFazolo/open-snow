const WIDE = 4, key = (i, j) => i * 65536 + j, kept = new WeakMap();
/** Does one of many places lie nearer to x, z than the root of r2 (at most 4 m)? list: they are looked up in squares of 4 m; at: [x, z] of one. Going through all pylons and snow guns of the mountain for every place where somebody might stand came to 200 000 looks a picture. */
export function anyNear(list, at, x, z, r2) {
  let all = kept.get(list);
  if (all?.many !== list.length) {
    kept.set(list, (all = { many: list.length, squares: new Map() }));
    for (const o of list) { const [a, b] = at(o), k = key(Math.floor(a / WIDE), Math.floor(b / WIDE)), s = all.squares.get(k); s ? s.push(a, b) : all.squares.set(k, [a, b]); }
  }
  const i = Math.floor(x / WIDE), j = Math.floor(z / WIDE);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const s = all.squares.get(key(a, b));
    if (s) for (let n = 0; n < s.length; n += 2) if ((s[n] - x) ** 2 + (s[n + 1] - z) ** 2 < r2) return true;
  }
  return false;
}
export const mast = m => [m.p[0], m.p[2]], gun = o => [o.x, o.z];
