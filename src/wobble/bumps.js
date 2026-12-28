// The bumps he feels, taken from the snow he really rides over. What lifts the board (`carries` in game.js) lifts his feet; his legs take most of it up by themselves (`#sag` in src/figure.js). From here eyes, ears and hands get their part:
// `over`: how far the board stands above the line his body glides along, so the lens behind him can glide too and one sees him work. A blow: where the board runs up against the next mound, or through the broken snow an earlier track has left.
// And a heave: a rounded rise (the slope's own, or a large mound of the run) presses his legs together, once and softly. Only the rise does that, never a turn (`load` of src/rider.js knows nothing of turns).
// Calm on purpose: a blow comes where the snow is, never on a beat, never two within a fifth of a second. A slow ride rolls over the mounds without any.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), { exp, floor, imul } = Math;
const dice = (i, k) => { let x = imul(i, 0x1f123bb5) ^ imul(k, 0x5f356495); x = imul(x ^ (x >>> 15), 0x2c1b3c6d); return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };
const CELL = 0.9; // metres: a place has one piece of broken snow that is worth feeling, or none
export class Bumps {
  over = 0;
  knock = 0; // the blow of this very picture, 0 to 1
  heave = 0; // the rise of this very picture, 0 to 1
  #press = 1; #lift = 0; #top = 1; #ready = false; #calm = 0; #heaved = 0;
  #mean = 0; #was = 0; #rises = 0; #peak = 0; #since = 9; #cell = 0; #heard = 0;
  /** high: metres the snow lifts the board now. free: he flies, or was set down somewhere else. used: how ridden the runs are at this hour (0 to 1). */
  step(dt, high, free, r, ground, used) {
    this.knock = this.heave = 0;
    if (!(dt > 0)) return;
    this.#mean += (high - this.#mean) * (1 - exp(-3 * dt)); this.#since += dt;
    if (Math.abs(high - this.#mean) > 0.4) this.#mean = high; // set down somewhere else
    this.over = high - this.#mean;
    const rises = (high - this.#was) / dt, push = (rises - this.#rises) / dt; this.#was = high; this.#rises = rises;
    this.#calm += dt;
    if (free) { this.#rises = 0; this.#peak = 0; this.#press = this.#top = 1; this.#lift = 0; this.#ready = false; return; }
    this.#lift += (clamp(push / 9.81, -0.8, 0.8) - this.#lift) * (1 - exp(-6 * dt)); this.#press += ((r.load ?? 1) + this.#lift + 3 * Math.max(0, this.over) - this.#press) * (1 - exp(-12 * dt));
    if (this.#ready && this.#press > 1.11) {
      this.#top = Math.max(this.#top, this.#press);
      if (this.#press < 0.985 * this.#top) { this.heave = clamp((this.#top - 1.04) / 1.0, 0.12); this.#heaved = Math.max(this.#heaved, this.heave); this.#ready = false; this.#calm = 0; }
    } else if (this.#press < 1.06 && this.#calm > 0.8) { this.#ready = true; this.#top = 1; }
    const { x, z } = r.pos, v = r.vel.length(), firm = clamp(ground.surface(x, z, 0) * (1 - ground.surface(x, z, 1)));
    let blow = 0;
    // The board is pushed up hardest at the foot of a mound: there it hits, once.
    if (push > this.#peak) this.#peak = push;
    else if (this.#peak > 0 && push < 0.6 * this.#peak) { blow = clamp((this.#peak - 2.5 - 0.12 * v) / (12 + 0.4 * v)) * (0.45 + 0.55 * firm); this.#peak = 0; }
    const i = floor(x / CELL), k = floor(z / CELL), cell = i * 7919 + k;
    if (cell !== this.#cell) { this.#cell = cell; const h = dice(i, k), much = 0.06 + 0.12 * used; if (h < much) blow = Math.max(blow, firm * clamp((v - 2) / 10) * (0.25 + 0.4 * dice(k, i) + 0.2 * r.skid) * (0.5 + 0.5 * used)); }
    if (blow < 0.08 || this.#since < 0.2) return;
    this.#since = 0; this.knock = blow; this.#heard = Math.max(this.#heard, blow);
  }
  /** The hardest blow since the last question: for the ears, which listen at their own pace. */
  heard() { const h = this.#heard; this.#heard = 0; return h; }
  /** The same for the last rise. */
  rose() { const h = this.#heaved; this.#heaved = 0; return h; }
}
