// The marks of earlier riders for a place he is about to see, worked out beside the game: a jump needs some 900 squares at once, half a second and
// more in which the picture stands still. The workers (snow-worker.js) run the very same code over a cut-out of the same maps, so the numbers are
// the same. Whatever is not ready in time, or no longer true, SnowPaths works out itself, as it always did.
import { CELL } from './snow-paths.js';
import { ROAM, cutOut } from './snow-piece.js';

// Riding on, new squares come into reach row by row. They are worked out here too (roll), or the picture would wait for the busy ones.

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

const fencesOf = things => things && JSON.parse(JSON.stringify(things.filter(t => t.pts)));

export class SnowAhead {
  squares = new Map();
  asked = 0;
  rolls = 0;
  due = new Set(); // squares asked for while he rides, not here yet
  idle = 60000; // ms after which the squares nobody asked for are thrown away and the workers go home
  /** stay: so many workers wait for the next jump. Each is 10 MB, on a phone too much for something to come. */
  constructor(ground, lanes, lifts, make = () => new Worker(new URL('./snow-worker.js', import.meta.url), { type: 'module' }), stay = CREW) {
    Object.assign(this, { ground, lanes, make, stay });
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
    this.due.clear();
    this.rolls++;
    this.made = performance.now();
    this.things = things;
    try {
      const [i0, i1, j0, j1] = [x - REACH, x + REACH, z - REACH, z + REACH].map(v => Math.floor(v / CELL)),
        piece = cutOut(this.ground, this.lanes, i0, i1, j0, j1);
      if (!piece || this.broken) return;
      this.#staff(CREW);
      const use = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) use.push(traffic ? until * traffic.at(i, j) : 1);
      const done = new Promise(ready => (this.ready = ready));
      this.busy = CREW;
      this.crew.forEach((worker, k) =>
        this.#tell(worker, { id, piece, i0, i1, j0, j1, use, things: fencesOf(things), first: j0 + k, step: CREW }),
      );
      const late = setTimeout(this.ready, most);
      await done;
      clearTimeout(late);
      if (id === this.asked) this.#rest();
    } catch (error) {
      this.#fail(error);
    }
  }
  /** He rides on: these squares (keys as in SnowPaths) come into reach next. What is still here and not among them is no longer wanted. */
  roll(keys, traffic, until, things) {
    if (this.broken || this.busy > 0) return;
    if (this.things !== things) this.squares.clear();
    this.things = things;
    const wanted = new Set(keys);
    for (const key of this.squares.keys()) if (!wanted.has(key)) this.squares.delete(key);
    const list = keys.filter(key => !this.squares.has(key));
    this.due = new Set(list);
    const id = 'roll ' + ++this.rolls; // an answer to the last question is still taken, it only stops being waited for
    if (!list.length) return;
    try {
      const at = list.map(key => [key - Math.round(key / 65536) * 65536, Math.round(key / 65536)]),
        [i0, i1, j0, j1] = [0, 0, 1, 1].map((n, k) => Math[k & 1 ? 'max' : 'min'](...at.map(a => a[n]))),
        piece = cutOut(this.ground, this.lanes, i0, i1, j0, j1);
      if (!piece) return this.due.clear();
      const use = new Float64Array((i1 - i0 + 1) * (j1 - j0 + 1)).fill(NaN);
      for (const [i, j] of at) use[(j - j0) * (i1 - i0 + 1) + i - i0] = traffic ? until * traffic.at(i, j) : 1;
      if (this.crew?.length > 1 && performance.now() - (this.made ?? 0) > this.idle) for (const worker of this.crew.splice(1)) worker.terminate(); // one is enough for this
      this.#staff(1);
      this.#rest();
      this.#tell(this.crew[0], { id, piece, i0, i1, j0, j1, use, things: fencesOf(things), first: j0, step: 1 }, [piece.tiles.buffer, piece.control.buffer, piece.lanes.buffer]);
    } catch (error) {
      this.#fail(error);
    }
  }
  /** Will this square be here in a moment? */
  coming(key) {
    return this.due.has(key);
  }
  #staff(n) {
    this.crew ??= [];
    while (this.crew.length < n) this.crew.push(this.#hire());
  }
  #tell(worker, message, give = []) {
    worker.postMessage(worker.told ? message : { ...message, lifts: this.lifts }, give); // each is told about the lifts once
    worker.told = true;
  }
  #rest() {
    clearTimeout(this.old);
    this.old = setTimeout(() => {
      this.asked++; // nothing more from this crew
      this.rolls++;
      this.squares.clear();
      this.wish = null;
      this.#dismiss();
    }, this.idle);
    this.old.unref?.(); // tests need not wait for it
  }
  #dismiss() {
    this.crew?.forEach(worker => worker.terminate());
    this.crew = null;
    this.busy = 0;
    this.due.clear();
    this.ready?.();
  }
  #hire() {
    const worker = this.make();
    worker.onmessage = ({ data: { id, row, last } }) => {
      const rolled = typeof id === 'string';
      if (rolled) {
        for (const square of row) if (this.due.delete(square.key)) this.squares.set(square.key, square);
        return void (last && id === 'roll ' + this.rolls && this.due.clear());
      }
      if (id !== this.asked) return;
      for (const square of row) this.squares.set(square.key, square);
      if (!last || --this.busy) return;
      for (const spare of this.crew.splice(this.stay)) spare.terminate();
      this.ready();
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
    this.due.delete(key); // too late now
    if (!square || square.until !== until || this.things !== things || walled(this.ground.touch, i, j)) return null;
    this.squares.delete(key);
    this.wish = null; // used up: the same place would have to be made again
    let from = 0;
    return Array.from(square.ends, end => square.data.subarray(from, (from = end)));
  }
}
