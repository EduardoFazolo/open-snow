// The same impacts and loads as the pad (Play.rumble and #tremble), in two separate hands.
// Short knocks only. A long, steady turn dies away, a change of edge or surface speaks again.
import { clamp, ease } from '../crafts/sums.js';
export class Knocks {
  wait = 0;
  recent = 0;
  constructor(play, vr) {
    this.play = play;
    this.vr = vr;
    this.pad = play.motors;
    this.pad.stop();
  }
  get on() {
    return this.vr.on && this.pad.level > 0 && !this.play.paused && !globalThis.document?.hidden;
  }
  #send(strength, ms) {
    if (!this.on) return;
    const { left, right } = this.vr.hands, lean = clamp(this.play.rider.edge, -1, 1), level = strength * this.pad.level;
    if (level < 0.035) return;
    if (left?.seen) left.buzz?.(clamp(level * (1 - 0.3 * lean), 0, 1), ms);
    if (right?.seen) right.buzz?.(clamp(level * (1 + 0.3 * lean), 0, 1), ms);
  }
  hit(heavy, light, ms) {
    this.#send(Math.max(heavy, light * 0.6), Math.min(ms, 90));
    this.wait = 0.105;
  }
  feel(dt, heavy, light, brake = 0) {
    const { rider: r } = this.play, ice = r.grounded ? r.icy : 0,
      force = heavy * 0.75 + light * (0.55 + 0.48 * ice) + brake * 0.3;
    this.recent += (force - this.recent) * ease(2.6, dt);
    if ((this.wait -= dt) > 0 || !this.on) return;
    const strength = force - 0.8 * this.recent;
    if (strength < 0.055) return;
    this.#send(strength, 32 - 12 * ice);
    this.wait = 0.15 - 0.05 * ice;
  }
  stop() {
    this.wait = this.recent = 0;
  }
}
