// A spring that comes to rest at 0: `o[at]` is where it is, `o[by]` how fast it moves, `push` a blow of this moment. Worked out in one go it swings up without end when the
// pictures are slow (130 and 15: from 0.095 s a picture on), and the camera flew out of the world. So a long picture is taken in short pieces; a normal one is the plain sum.
const LONG = 1 / 30;
export function recoil(o, at, by, stiff, damp, dt, push = 0) {
  const n = Math.max(1, Math.ceil(dt / LONG - 1e-9)), h = dt / n;
  for (let i = 0; i < n; i++, push = 0) {
    o[by] += push - (o[at] * stiff + o[by] * damp) * h;
    o[at] += o[by] * h;
  }
}

// A head has weight: its way through the air may bend, never break. The body is worked out anew for every picture, and where it touches down or lets go of the snow the eyes
// were somewhere else from one picture to the next: 10 cm at once. What is more than a head can take (MOST, about 4 g) stays in `off` and is let out softly. In all else the lens is where the eyes are, without any delay.
const MOST = 40, OUT = 12, FAR = 0.16; // m/s², 1/s, metres
export class Neck {
  #off = [0, 0, 0]; #by = [0, 0, 0]; #was = null; #had = null;
  /** From here on nothing of before counts: another view, another place. */
  fresh() { this.#was = this.#had = null; this.#off.fill(0); this.#by.fill(0); }
  /** eyes: moved to where the lens goes. at: where he stands; sideways only what the body does counts, or a wall that stops him would be smoothed away. free: he falls or sits, only what is left is let out. */
  hold(eyes, at, dt, free = false) {
    const now = [eyes.x - at.x, eyes.y, eyes.z - at.z], off = this.#off, by = this.#by;
    if (dt > 0) {
      if (this.#was && Math.hypot(...now.map((e, i) => e - this.#was[i])) > 1.5) this.fresh();
      const v = this.#was && now.map((e, i) => (e - this.#was[i]) / dt), d = v && this.#had ? v.map((e, i) => e - this.#had[i]) : [0, 0, 0];
      this.#was = now; this.#had = v;
      const over = free ? 0 : Math.max(0, 1 - (MOST * dt) / (Math.hypot(...d) || 1)), n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
      for (let i = 0; i < 3; i++) {
        by[i] -= d[i] * over;
        for (let k = 0; k < n; k++) { by[i] -= (off[i] * OUT * OUT + by[i] * 2 * OUT) * h; off[i] += by[i] * h; }
      }
      const far = Math.hypot(...off);
      if (far > FAR) for (let i = 0; i < 3; i++) { off[i] *= FAR / far; by[i] *= FAR / far; }
    }
    eyes.x += off[0]; eyes.y += off[1]; eyes.z += off[2];
  }
}
