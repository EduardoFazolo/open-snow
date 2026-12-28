// Which of the runs is shown, and which are kept. Numbers only (tests/ghost.test.js). A run in the list: { id, date, x, z, time, long, drop, top, ... }, `date` in milliseconds.
export const NEAR = 25, // metres: two runs that begin so close together began at the same place
  LEAST = 150, // metres: anything shorter is forgotten
  KEPT = 40;
const WIDE = 32, // metres: a square a little wider than NEAR, so whatever is near lies in the same square or one beside it (a power of two divides without rounding)
  { floor } = Math;
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) <= NEAR,
  newer = (a, b) => b.date - a.date;
/** The best run from a place: of those that came nearly as far down as the longest one (nine tenths of its drop), the quickest. */
export function best(runs, from) {
  const here = from ? runs.filter(r => near(r, from)) : runs,
    far = Math.max(...here.map(r => r.drop));
  return here.filter(r => r.drop >= 0.9 * far).sort((a, b) => a.time - b.time || newer(a, b))[0] ?? null;
}
/** which: 'last', 'best' (from where he began, or else of the last run's beginning) or 'chosen' (this id; if it is gone, the last). */
export function pick(runs, which, { from, id } = {}) {
  const last = [...runs].sort(newer)[0] ?? null;
  if (which === 'chosen') return runs.find(r => r.id === id) ?? last;
  if (which === 'best') return (from && best(runs, from)) ?? (last && best(runs, last));
  return last;
}
/** The one that rides along and, behind it, the latest others: `count` lines in all. */
export function lines(runs, first, count) {
  if (!first) return [];
  return [first, ...runs.filter(r => r.id !== first.id).sort(newer).slice(0, Math.max(count - 1, 0))];
}
/** The ids that go: all but the last 40, the best of every beginning, and the chosen one. */
export function spare(runs, chosen) {
  const list = [...runs].sort(newer),
    stay = new Set([...list.slice(0, KEPT).map(r => r.id), chosen]),
    places = [],
    square = r => [floor(r.x / WIDE), floor(r.z / WIDE)],
    name = (i, k) => i * 4194304 + k, // two squares under one name do no harm: `near` has the last word
    round = (grid, r) => {
      const [i, k] = square(r),
        names = new Set();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) names.add(name(i + a, k + b));
      return [...names].flatMap(n => grid.get(n) ?? []);
    },
    lay = (grid, r, what) => {
      const n = name(...square(r));
      grid.has(n) ? grid.get(n).push(what) : grid.set(n, [what]);
    },
    begun = new Map(), // the places found so far
    all = new Map(); // where in `list` the runs of a square are
  list.forEach((r, i) => {
    lay(all, r, i);
    if (round(begun, r).some(p => near(p, r))) return;
    places.push(r);
    lay(begun, r, r);
  });
  // In the order of `list`, so that `best` sees the same runs in the same order as if it were given all of them.
  for (const p of places) stay.add(best(round(all, p).sort((a, b) => a - b).map(i => list[i]), p)?.id);
  return list.filter(r => !stay.has(r.id)).map(r => r.id);
}
