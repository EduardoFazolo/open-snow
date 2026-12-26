// The marks of earlier riders for a place he is about to see, worked out beside the game: a jump needs some 900 squares at once, half a second and
// more in which the picture stands still. The workers (snow-worker.js) run the very same code over a cut-out of the same maps, so the numbers are
// the same. Whatever is not ready in time, or no longer true, SnowPaths works out itself, as it always did.
import { CELL } from './snow-paths.js';
import { ROAM, cutOut } from './snow-piece.js';

const REACH = 350, // from the eye to the last square a jump asks for: half the wide map, its rim, a whole path, and a few metres to spare
  CREW = 3, // so many share the rows: one alone needs as long as the game itself
  WALL = 64; // a square of rock wall (src/walls.js) is no smaller

/** Is there rock wall in memory that a rider of this square could meet? A wall adds to the height, and minus nought plus anything is no longer minus nought. */
export function walled(touch, i, j) {
  if (!touch) return false;
  const s = { y: -0, gx: 0, gz: 0 },
    x0 = i * CELL - ROAM,
    z0 = j * CELL - ROAM,
    size = CELL + 2 * ROAM;
  for (let b = 0; b < size + WALL; b += WALL)
    for (let a = 0; a < size + WALL; a += WALL) {
      touch(x0 + Math.min(a, size), z0 + Math.min(b, size), s);
      if (!Object.is(s.y, -0)) return true;
    }
  return false;
}

export class SnowAhead {
  squares = new Map();
  asked = 0;
  idle = 60000; // ms after which the squares nobody asked for are thrown away and the workers go home
  constructor(ground, lanes, lifts, make = () => new Worker(new URL('./snow-worker.js', import.meta.url), { type: 'module' })) {
    Object.assign(this, { ground, lanes, make });
    this.lifts = lifts.map(({ pts, kind }) => ({ pts, kind }));
  }
  /** Get the squares round x z ready for this crowd (as SnowPaths.crowd) and these fences. Settles when they are, after most milliseconds at the latest; never fails. */
  prepare({ x, z, traffic = null, until = 1, things }, most = 1000) {
    const wish = [x, z, traffic, until, things];
    if (!this.wish?.every((v, k) => v === wish[k])) this.doing = this.#make((this.wish = wish), most);
    return this.doing;
  }
  async #make([x, z, traffic, until, things], most) {
    const id = ++this.asked;
    this.ready?.(); // whoever still waits for another place
    this.#rest();
    this.squares.clear();
    this.things = things;
    try {
      const [i0, i1, j0, j1] = [x - REACH, x + REACH, z - REACH, z + REACH].map(v => Math.floor(v / CELL)),
        piece = cutOut(this.ground, this.lanes, i0, i1, j0, j1);
      if (!piece || this.broken) return;
      const lifts = this.crew ? undefined : this.lifts; // a crew is told once
      this.crew ??= Array.from({ length: CREW }, () => this.#hire());
      const use = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) use.push(traffic ? until * traffic.at(i, j) : 1);
      const done = new Promise(ready => (this.ready = ready));
      this.busy = CREW;
      const fences = things && JSON.parse(JSON.stringify(things.filter(t => t.pts)));
      this.crew.forEach((worker, k) =>
        worker.postMessage({ id, piece, i0, i1, j0, j1, use, things: fences, lifts, first: j0 + k, step: CREW }),
      );
      const late = setTimeout(this.ready, most);
      await done;
      clearTimeout(late);
      if (id === this.asked) this.#rest();
    } catch (error) {
      this.#fail(error);
    }
  }
  #rest() {
    clearTimeout(this.old);
    this.old = setTimeout(() => {
      this.asked++; // nothing more from this crew
      this.squares.clear();
      this.wish = null;
      this.#dismiss();
    }, this.idle);
    this.old.unref?.(); // tests need not wait for it
  }
  #dismiss() {
    this.crew?.forEach(worker => worker.terminate());
    this.crew = null;
    this.ready?.();
  }
  #hire() {
    const worker = this.make();
    worker.onmessage = ({ data: { id, row, last } }) => {
      if (id !== this.asked) return;
      for (const square of row) this.squares.set(square.key, square);
      if (last && !--this.busy) this.ready();
    };
    worker.onerror = e => this.#fail(e);
    return worker;
  }
  #fail(error) {
    console.warn('Earlier riders: no help from the worker', error?.message ?? error);
    this.broken = true;
    this.#dismiss();
  }
  /** The strokes of one square, if they are here and still what the game itself would work out now. */
  take(key, i, j, until, things) {
    const square = this.squares.get(key);
    if (!square || square.until !== until || this.things !== things || walled(this.ground.touch, i, j)) return null;
    this.squares.delete(key);
    this.wish = null; // used up: the same place would have to be made again
    let from = 0;
    return Array.from(square.ends, end => square.data.subarray(from, (from = end)));
  }
}
