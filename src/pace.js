// How sharp the scene is drawn follows the frame rate, in a few firm steps, so it never flickers between two.
// Judged by the middle of many pictures, never by single ones: a screen of 120 Hz shows 95 pictures a second as some of 8 ms and some of 17, and counting the long ones took the
// sharpness away from a game that ran well. And up again as soon as there is room: what slowed it is mostly another program, and gone after a few seconds.
const SLOW = 12.5, // ms: slower than 80 pictures a second it goes down
  FAST = 9, // sharper than it began only where some 110 stay
  AT_ONCE = 600, // quick pictures before it tries the next step up, some six seconds
  AT_MOST = 9600, // it waits twice as long each time a try did not hold
  HELD = 3000; // a step that held for so many pictures was right
export class Pace {
  best = 20;
  /** steps: shares of the full sharpness; it begins with number `first`. */
  constructor(how) { this.renew(how); }
  renew({ steps, first }) {
    Object.assign(this, { steps, first, level: first, patience: AT_ONCE, since: NaN });
    this.#again(3);
  }
  get share() { return this.steps[this.level]; }
  /** One picture that took ms. period: how long one has to take at least, when he set a limit; other: something else can be given up first.
      Answers 'other', 'down', 'up', 'spare' (nothing left to raise here, and still room) or nothing. */
  took(ms, { period = 0, other = false } = {}) {
    if (ms > 250 || ms < 2) return;
    this.best = Math.min(this.best * 1.0004, Math.max(ms, 6));
    if ((this.wait -= ms / 1000) > 0) return;
    this.mean = this.mean ? this.mean + (Math.min(ms, 40) - this.mean) / 30 : ms;
    this.since++;
    const goal = Math.max(SLOW, this.best * 1.2, period * 1.2), // a screen of 60 Hz never shows more
      room = this.level < this.first ? goal * 0.96 : Math.max(this.best > 14 ? this.best * 1.05 : FAST, period * 1.05);
    this.slow = this.mean > goal ? this.slow + 1 : Math.max(this.slow - 1, 0);
    this.quick = this.mean < room ? this.quick + 1 : Math.max(this.quick - 2, 0);
    if (this.since > HELD) this.patience = AT_ONCE;
    if (this.slow > 90 && (other || this.level > 0)) {
      if (this.since < HELD) this.patience = Math.min(this.patience * 2, AT_MOST);
      this.since = NaN; // it did not go up to here, it fell
      this.#again(1.5);
      return other ? 'other' : (this.level--, 'down');
    }
    if (this.quick > this.patience && this.level < this.steps.length - 1) {
      this.level++;
      this.since = 0;
      this.#again(1.5);
      return 'up';
    }
    if (this.quick > AT_ONCE && this.level >= this.steps.length - 2) return 'spare';
  }
  /** Right after a change everything is new: `wait` seconds do not count. */
  #again(wait) { Object.assign(this, { slow: 0, quick: 0, mean: 0, wait }); }
}
