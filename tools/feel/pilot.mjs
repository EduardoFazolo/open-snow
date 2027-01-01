// Somebody who can fly: looks four seconds ahead with the sums of the game itself (src/wing/flight.js) and says which keys to hold so that he stays close over the snow and does not hit it.
// It works in the page (clip.mjs, wings.mjs: PILOT=metres over the snow) and in node (edges.mjs looks for good lines with it).
import { Flight } from '../../src/wing/flight.js';
const TAPS = [-1, 0, 1], STEP = 1 / 24, LOOK = 4, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const LEAD = 1.2, SOFT = 10; // s he looks ahead, m that are worth a whole key
const far = d => Math.min(d, 5) + 0.4 * Math.max(d - 5, 0); // from high up too he wants to come down
export class Pilot {
  /** low: metres over the snow he wants to fly at. to: a heading he keeps to when all else is equal. */
  constructor(ground, { low = 3, to = null, solid = null } = {}) {
    Object.assign(this, { ground, low, to, solid, ghost: new Flight(ground), pitch: 0, bank: 0, wait: 0 });
  }
  #cost(f, first, then) {
    const g = this.ghost, { low, solid } = this;
    g.begin(f.pos, f.vel, f.heading, 1);
    Object.assign(g, { pitch: f.pitch, bank: f.bank, time: f.time });
    g.hand.pitch.set(f.hand.pitch.v);
    g.hand.bank.set(f.hand.bank.v);
    let cost = 0, high = f.air, sinks = 0;
    for (let t = 0, n = 0; t < LOOK; t += STEP, n++) {
      const [p, b] = t < 0.45 ? first : t < 1.2 ? then : [Math.max(-1, Math.min(1, (high - low - LEAD * sinks) / SOFT)), 0]; // later on he does what keeps him near the snow
      g.input.pitch = p;
      g.input.bank = b;
      g.step(STEP);
      const s = 1.1 * Math.cos(g.heading), c = 1.1 * Math.sin(g.heading), a = Math.min(g.air, g.pos.y - this.ground.height(g.pos.x + s, g.pos.z + c), g.pos.y - this.ground.height(g.pos.x - s, g.pos.z - c));
      sinks += ((high - a) / STEP - sinks) * 0.3;
      high = a;
      if (a < 0.9) return cost + 300 * (1 + LOOK - t);
      cost += STEP * (a < 0.6 * low ? 14 * (0.6 * low - a) : far(Math.abs(a - low) / low));
      if (solid && n % 2 === 0 && a < 45 && solid(g.pos.x, g.pos.y, g.pos.z, 1.1, {})) return cost + 280 * (1 + LOOK - t);
    }
    return cost + 0.3 * g.strain + (this.to === null ? 0 : 1.2 * Math.abs(wrap(g.heading - this.to)));
  }
  /** Under the canopy: where can one stand? He comes down in his mind in fourteen ways. Which way to turn now (-1, 0, 1), and whether to go down steeply. */
  land(f) {
    const g = this.ghost, n = f.pos.clone();
    let best = Infinity, out = { bank: 0, steep: true };
    for (const steep of [true, false]) for (const turn of [0, -1.2, 1.2, -2.8, 2.8, -5, 5]) {
      g.begin(f.pos, f.vel, f.heading, 1);
      for (const k of ['pitch', 'bank', 'chute', 'open', 'set', 'after', 'slip', 'flare', 'air']) g[k] = f[k];
      g.hand.pitch.set(f.hand.pitch.v);
      g.hand.bank.set(f.hand.bank.v);
      let t = 0;
      for (; t < 60 && g.air > 1.4; t += 1 / 12) {
        g.input.bank = t < Math.abs(turn) && g.air > 9 ? Math.sign(turn) : 0;
        g.input.pitch = g.air > 5 && (steep || t > 20) ? 1 : 0;
        g.step(1 / 12);
      }
      let into = 0, tilt = 0; // as hard and as steep as anywhere round there: a crest is flat only on its very top
      for (const [x, z] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) this.ground.normal(g.pos.x + x, g.pos.z + z, n), (into = Math.max(into, -g.vel.dot(n))), (tilt = Math.max(tilt, Math.hypot(n.x, n.z) / n.y));
      const cost = Math.max(into - 3, 0) / 4 + 8 * Math.max(tilt - 0.5, 0) + 0.04 * Math.abs(turn) + 0.03 * t;
      if (cost < best) (best = cost), (out = { bank: Math.sign(turn), steep });
    }
    return out;
  }
  /** What he holds from now on: { pitch, bank }, -1, 0 or 1. */
  hold(f, dt) {
    if ((this.wait -= dt) > 0) return this;
    this.wait = 0.12;
    let best = Infinity, p0 = 0, b0 = 0;
    for (const p of TAPS) for (const b of TAPS) for (const p1 of TAPS) for (const b1 of TAPS) {
      const cost = this.#cost(f, [p, b], [p1, b1]) + 0.12 * ((p !== this.pitch) + (b !== this.bank)) + 0.05 * Math.abs(b);
      if (cost < best) (best = cost), (p0 = p), (b0 = b);
    }
    this.pitch = p0;
    this.bank = b0;
    this.cost = best;
    return this;
  }
}
