/** Somebody chose a ride and it takes a moment to get ready. Only the newest choice starts, and only if the list it was chosen from still stands there. */
export class Choice {
  waiting = null;
  constructor(open, start) {
    Object.assign(this, { open, start });
  }
  /** `what` was clicked, `get` brings its ride. A second click on the same thing changes nothing. */
  async pick(what, get) {
    if (this.waiting?.what === what) return;
    const mine = (this.waiting = { what }),
      wanted = () => this.waiting === mine && this.open();
    try {
      const ride = await get();
      if (wanted()) this.start(ride);
    } catch (error) {
      if (wanted()) throw error; // nobody wants to read about a ride he turned away from
    } finally {
      if (this.waiting === mine) this.waiting = null;
    }
  }
  /** He left the list, or came back to it. */
  drop() {
    this.waiting = null;
  }
}
