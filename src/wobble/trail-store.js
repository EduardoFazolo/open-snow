// The trail of yesterday is still there today: the knots of trail.js go into the browser's own store, a block at a time (14 KB, some 1 km of turns on the board), and come back behind the loading screen.
import { shelf } from '../mountain.js';
import { openStore } from '../handsnow/keep.js';
import { BLOCK, DENTS, SOME } from './trail.js';
const OFTEN = 12, // seconds between two savings while he rides
  NIGHT = 6; // hours away after which the groomers have been out: he closed the game in the evening and comes back in the morning
export class TrailStore {
  #store; #seen = 0; #dents = 0; #wiped = 0; #left = OFTEN; #busy = false; #ready = false;
  constructor(trail, store = openStore(shelf('open-snow-trail'))) { this.trail = trail; this.#store = store; }
  /** What was written down last time. Gives how many knots came back. now: the clock on the wall, milliseconds. */
  async load(now = Date.now()) {
    let have = 0;
    try {
      const note = await this.#store.get('note');
      if (note) {
        const from = Math.floor(note.first / BLOCK), keys = Array.from({ length: Math.max(0, Math.ceil(note.count / BLOCK) - from) }, (_, k) => from + k), blocks = new Map(await Promise.all(keys.map(async k => [k, await this.#store.get(k)])));
        if (note.dents) for (let i = 0; i < Math.min(DENTS / SOME, Math.ceil(note.dents / SOME)); i++) blocks.set(`dents ${i}`, await this.#store.get(`dents ${i}`)); // where his body went through the snow: a ring, so nothing has to be thrown away
        have = this.trail.restore(note, blocks);
        if (have && now - note.at > NIGHT * 36e5) this.trail.wiped = Math.max(this.trail.wiped, have);
      }
    } catch {} // a store that cannot be read only means that the snow is untouched
    this.#seen = this.trail.renewed ? 0 : have; this.#dents = have ? this.trail.pressed : 0; this.#ready = true;
    return have;
  }
  /** Once a picture. */
  step(dt) { if ((this.#left -= dt) <= 0) { this.#left = OFTEN; this.save(); } }
  /** Whatever is new since the last time: the block he is in, and what filled up before it. */
  async save(now = Date.now()) {
    const { trail } = this;
    if (!this.#ready || this.#busy || (trail.count === this.#seen && trail.wiped === this.#wiped)) return;
    this.#busy = true;
    const { note } = trail, from = Math.max(Math.floor(this.#seen / BLOCK), Math.floor(trail.first / BLOCK)), gone = trail.dropped;
    for (let k = from; k * BLOCK < note.count; k++) await this.#store.put(k, trail.saved(k));
    for (let k = Math.max(0, Math.floor((this.#dents - 32) / SOME), Math.ceil(note.dents / SOME) - DENTS / SOME); k * SOME < note.dents; k++) await this.#store.put(`dents ${k % (DENTS / SOME)}`, trail.savedDents(k)); // the last few still grew
    await this.#store.put('note', { ...note, at: now }); // last: without it the blocks say nothing
    if (gone !== undefined) await this.#store.delete(gone);
    this.#seen = note.count; this.#dents = note.dents; this.#wiped = note.wiped; this.#busy = false;
  }
  async clear() { await this.#store.clear(); this.#seen = this.#dents = 0; }
}
