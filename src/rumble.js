/**
 * What the hands feel of the ride, through the motors of the pad. Two kinds: a blow (`hit`), and what lasts (`feel`, every picture).
 * What lasts is felt when it changes: a pressure that stays the same fades to less than half within two seconds, so nothing ever buzzes on and on.
 * Sent to the pad only when it really differs from what it does already. The player's own strength, 0 to 1, is `controls.rumble`.
 */
import { settings } from './settings.js';
const LASTS = 450, // ms one message holds; a new one comes before it runs out
  LEAST = 0.035,
  clamp = v => Math.min(Math.max(v, 0), 1);
export class Rumble {
  #want = [0, 0, 0, 0]; // heavy motor, light motor, left trigger, right trigger
  #mean = [0, 0, 0, 0];
  #sent = [0, 0, 0, 0];
  #age = 0;
  #blow = 0; // seconds a blow still has the motors to itself
  #busy = false;
  constructor(input) {
    this.input = input;
    settings.on('controls.rumble', v => ((this.level = v), v || this.stop()));
    globalThis.document?.addEventListener?.('visibilitychange', () => document.hidden && this.stop());
  }
  get #motor() {
    const p = this.input.pad;
    return p?.vibrationActuator ?? p?.hapticActuators?.[0] ?? null;
  }
  /** Is there anybody to feel it? */
  get on() {
    return this.level > 0 && this.input.by === 'pad' && !!this.#motor && !globalThis.document?.hidden;
  }
  #send(s, w, l, r, ms) {
    const m = this.#motor, k = this.level;
    this.#busy = true;
    if (m.playEffect) {
      const triggers = (l || r) && m.effects?.includes?.('trigger-rumble');
      m.playEffect(triggers ? 'trigger-rumble' : 'dual-rumble', {
        startDelay: 0,
        duration: ms,
        strongMagnitude: clamp(s * k),
        weakMagnitude: clamp((triggers ? w : Math.max(w, l * 0.7, r * 0.7)) * k),
        ...(triggers ? { leftTrigger: clamp(l * k), rightTrigger: clamp(r * k) } : {}),
      })?.catch?.(() => {});
    } else m.pulse?.(clamp(Math.max(s, w * 0.6) * k), ms)?.catch?.(() => {}); // an older Firefox: one motor
  }
  #buzzed = 0;
  /** A phone knows only on and off: a blow is a short tick, and small ones stay away. */
  #buzz(strong) {
    const now = globalThis.performance?.now() ?? 0;
    if (!(this.level > 0) || strong < 0.25 || now - this.#buzzed < 140 || !globalThis.navigator?.userActivation?.hasBeenActive) return;
    this.#buzzed = now;
    navigator.vibrate?.(Math.round(6 + 26 * clamp(strong * this.level)));
  }
  /** A blow. */
  hit(strong, weak, ms) {
    if (this.input.by === 'touch') return this.#buzz(strong);
    if (!this.on || Math.max(strong, weak) < LEAST) return;
    const S = this.#sent;
    this.#send(Math.max(strong, S[0]), Math.max(weak, S[1]), S[2], S[3], ms);
    this.#blow = ms / 1000;
    this.#age = 9; // what lasts comes back right after it
  }
  /** What lasts. Call it every picture while he rides. */
  feel(dt, strong, weak, left = 0, right = 0) {
    if (!this.on) return;
    const W = this.#want, S = this.#sent, M = this.#mean, ease = 1 - Math.exp(-0.9 * dt);
    W[0] = strong;
    W[1] = weak;
    W[2] = left;
    W[3] = right;
    let most = 0, off = 0;
    for (let i = 0; i < 4; i++) {
      M[i] += (W[i] - M[i]) * ease;
      W[i] = Math.max(W[i] - 0.6 * M[i], 0);
      most = Math.max(most, W[i]);
      off = Math.max(off, Math.abs(W[i] - S[i]));
    }
    this.#age += dt;
    if ((this.#blow -= dt) > 0) return;
    if (most < LEAST) {
      if (S[0] || S[1] || S[2] || S[3]) this.stop();
      return;
    }
    if (off < 0.05 && this.#age * 1000 < LASTS - 100) return;
    for (let i = 0; i < 4; i++) S[i] = W[i];
    this.#age = 0;
    this.#send(W[0], W[1], W[2], W[3], LASTS);
  }
  /** Quiet, at once. */
  stop() {
    this.#sent.fill(0);
    this.#blow = 0;
    if (!this.#busy) return;
    this.#busy = false;
    this.#motor?.reset?.()?.catch?.(() => {});
  }
}
/** What working in the snow feels like: heavy, light, ms. */
export const TOUCH = {
  pat: [0.22, 0.2, 50],
  squeeze: [0.15, 0.35, 90],
  scoop: [0.08, 0.3, 80],
  dig: [0.2, 0.25, 80],
  lay: [0, 0.16, 50],
  set: [0.3, 0.2, 90],
  kneel: [0.2, 0, 100],
  poke: [0, 0.3, 40],
  grip: [0, 0.2, 50],
  rolled: [0, 0.12, 70],
  crumble: [0, 0.1, 40],
  drag: [0, 0.12, 60],
};
