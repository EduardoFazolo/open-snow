import { Vector3 } from 'three';
// Flying: a body of so many kilos in the air, and what the air does to a wing of cloth. Nothing here knows of keys, pictures or a mountain by name; the ground is asked for its height alone.
//
// How it holds together: he keeps his body at an angle to the horizon (`pitch`), his way through the air has an angle of its own, and the difference is what the air meets (`attack`). From that
// come lift, which only ever turns his way and never makes him faster, and drag, which only ever makes him slower. So a dive gives speed, speed gives height back, and never more than was there.
// A turn is lift that leans: without a bank he flies straight on, whatever is pressed. The same sums carry him under the open canopy, with the numbers of another wing.
export const G = 9.81;
const { min, max, sin, cos, tan, exp, abs, atan2, hypot, PI } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  soft = (v, a, b) => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v)),
  near = (rate, dt) => 1 - exp(-rate * dt);

/** A wing in numbers. k: half the weight of the air times its area over his mass, 1/m. slope: lift for each radian of attack. drag: what the air takes at no lift, bent: what lift costs (times lift squared).
 *  full: the attack where the air begins to let go, gone: where it has let go. level: how he holds his body with free hands. dive, flat: how far forward and back the stick takes it. */
export const SUIT = {
  k: 0.0095, slope: 2.9, drag: 0.135, bent: 0.285, full: 0.37, gone: 0.72,
  level: -0.135, dive: 0.92, flat: 0.5, bank: 1,
  roll: 6.2, nod: 6.5, // how fast body follows stick, 1/s
  slowest: 21, // m/s: below this the cloth begins to hang
  brake: 0.42, // drag of knees drawn in and arms let down
};
export const CANOPY = {
  k: 0.115, slope: 3.1, drag: 0.2, bent: 0.17, full: 0.62, gone: 1.1,
  level: -0.055, dive: 0.5, flat: 0.46, bank: 0.72,
  roll: 2.6, nod: 4.5,
  slowest: 3.2,
  brake: 0,
  slips: { lift: 0.7, drag: 0.05 }, // both front lines pulled down: it carries less and holds back more, so he comes down steeper than any run falls away under him
};
export const OPENS = 0.85; // s until the canopy is full
const FILLS = 2.2; // how much better the suit carries in the first seconds after a leap, while the air he falls through fills it: lift only, so it gives him no speed he has not fallen for
const PULLS = 0.6; // how much more the cloth carries when he pulls with all he has at speed
const JERK = 34; // m/s2: a canopy fills as slowly as it must so that it never pulls harder than this
const DODGE = { long: 0.85, far: 3.1, rest: 0.3 }; // s, metres to the side, s until the next

/** Lift and drag of a wing at this attack. */
export function polar(w, attack, out = {}) {
  const off = soft(abs(attack), w.full, w.gone),
    held = w.slope * attack, plate = 1.05 * sin(2 * attack) * 0.62, s = sin(attack);
  out.lift = held * (1 - off) + plate * off;
  out.drag = w.drag + w.bent * held * held * (1 - off) + 1.25 * s * s * off;
  return out;
}

/** The hands: a key is all or nothing, a wing is not. What is pressed grows in from nothing and arrives after a third of a second, so that a tap is a touch and holding is a hard pull. A stick is finer already and comes quicker. */
export class Eased {
  v = 0;
  #d = 0;
  constructor(quick = 13) {
    this.quick = quick;
  }
  step(want, dt, quick = this.quick) {
    // A weight on a spring that never swings over: exact for a step of any length.
    const o = this.v - want, b = this.#d + quick * o, e = exp(-quick * dt);
    this.v = want + (o + b * dt) * e;
    this.#d = (this.#d - quick * b * dt) * e;
    return this.v;
  }
  set(v = 0) {
    this.v = v;
    this.#d = 0;
  }
}

const up = new Vector3(), across = new Vector3(), was = new Vector3(), p = {};
export class Flight {
  pos = new Vector3();
  vel = new Vector3();
  heading = 0; // 0 north, clockwise, as the rider counts
  pitch = 0; // his body against the horizon, up positive
  bank = 0; // right wing down positive
  attack = 0;
  load = 0; // how many times his weight the wing carries
  spread = 1; // 0 arms at his sides, 1 all cloth is open
  strain = 0; // 0..1 the cloth shakes: the air is about to let go
  stall = 0; // 0..1 it has let go
  open = 0; // 0..1 the canopy
  chute = false;
  set = 0; // 0..1 the canopy flies instead of only holding him back
  flare = 0; // brakes of the canopy, 0..1
  slip = 0; // 0..1 how far its front lines are pulled down
  after = 0; // s since the canopy was full
  time = 0;
  air = 99; // metres of air under him
  close = 99; // metres to the nearest snow around his way
  turnRate = 0;
  roll = 0; // the roll of a dodge, radians, a whole turn from beginning to end
  dodging = 0; // -1, 0, 1
  input = { pitch: 0, bank: 0, brake: 0, fine: false }; // pitch: 1 dives, -1 flattens. bank: 1 right. fine: a stick, not a key
  hand = { pitch: new Eased(), bank: new Eased(), brake: new Eased(10) };
  #dodge = 0;
  #above = 0; // metres of air under him a step ago
  #rest = 0;
  #held = 0; // s he has pulled with all he has
  constructor(ground) {
    this.ground = ground;
  }
  /** Into the air at this place with this speed. spread 0: his arms are still at his sides. */
  begin(pos, vel, heading, spread = 0) {
    this.pos.copy(pos);
    this.vel.copy(vel);
    this.heading = hypot(vel.x, vel.z) > 1 ? atan2(vel.x, -vel.z) : heading;
    this.pitch = atan2(vel.y, max(hypot(vel.x, vel.z), 1)) * 0.5;
    this.bank = this.attack = this.strain = this.stall = this.open = this.set = this.flare = this.slip = this.time = this.roll = this.dodging = this.turnRate = 0;
    this.#dodge = this.#rest = this.#held = 0;
    this.load = 0;
    this.spread = spread;
    this.chute = false;
    for (const h of Object.values(this.hand)) h.set();
    this.#feel();
    this.#above = this.air;
    return this;
  }
  get speed() {
    return this.vel.length();
  }
  /** Metres forward for each metre down. */
  get glide() {
    return hypot(this.vel.x, this.vel.z) / max(-this.vel.y, 1e-3);
  }
  /** All he has, in metres of height: where he is, and what his speed would lift him. */
  get energy() {
    return this.pos.y + this.vel.lengthSq() / (2 * G);
  }
  /** A quick roll to one side (-1, 1): three metres over, and on in the same direction. */
  dodge(side) {
    if (this.dodging || this.#rest > 0 || this.chute || this.spread < 0.6) return false;
    this.dodging = side;
    this.#dodge = 0;
    return true;
  }
  /** Throws the little chute that pulls out the canopy. */
  pull() {
    if (this.chute) return false;
    this.chute = true;
    this.open = this.set = 0;
    return true;
  }
  #feel() {
    this.air = this.ground ? this.pos.y - this.ground.height(this.pos.x, this.pos.z) : 99;
  }
  step(dt) {
    const { vel, pos, input, hand, chute } = this, w = chute ? CANOPY : SUIT, v = max(vel.length(), 0.5), quick = input.fine ? 24 : undefined;
    this.time += dt;
    this.spread = min(1, this.spread + dt / 0.55);
    this.#rest = max(0, this.#rest - dt);
    const nod = hand.pitch.step(input.pitch, dt, quick), lean = hand.bank.step(input.bank, dt, quick), brake = hand.brake.step(input.brake, dt), spread = soft(this.spread, 0, 1);
    // His body: where the hands want it, against the horizon.
    const level = hypot(vel.x, vel.z), way = atan2(vel.y, level);
    // Slow, there is little to lean on: the same key gives a smaller bank, or the first seconds after a leap would be a slip into the hill.
    this.bank += (lean * w.bank * (chute ? 1 : 0.45 + 0.55 * soft(v, 15, 34)) - this.bank) * near(w.roll, dt);
    let want = w.level - (nod > 0 ? nod * w.dive : nod * w.flat);
    if (chute) {
      this.flare = max(0, -nod);
      this.after = this.open < 1 ? 0 : this.after + dt;
      this.open = min(1, this.open + dt / OPENS);
    }
    // In a bank a part of the lift goes to the side: he lifts his chest for most of it, the rest is height that a hard turn costs.
    const even = (G * cos(way)) / (w.k * v * v * w.slope);
    want += min(even, 0.3) * (1 / cos(this.bank) ** 0.8 - 1);
    this.pitch += (want - this.pitch) * near(w.nod, dt);
    // A gentle hand: he does not lift his chest further against the air than cloth can carry, however hard one pulls. Only who pulls on and on while he is slow feels it let go, softly, and has it back at once.
    const slow = 1 - soft(v, w.slowest * 0.8, w.slowest * 1.3);
    this.#held = chute ? 0 : clamp(this.#held + (nod < -0.85 && v < w.slowest * 1.55 ? dt : -3 * dt), 0, 3);
    const mush = soft(this.#held, 1.1, 2.6), most = w.full * (0.97 + 0.75 * mush);
    const attack = (this.attack = clamp(this.pitch - way, chute ? 0.06 : -0.1, most));
    // The body is where the air lets it be.
    this.pitch = way + attack + (this.pitch - way - attack) * exp(-3 * dt);
    this.strain = chute ? 0 : max(mush, slow * soft(attack, 0.2, w.full) * soft(this.time, 2, 5));
    this.stall += ((chute ? 0 : max(mush, 0.8 * slow)) - this.stall) * near(5, dt);
    polar(w, attack, p);
    let { k } = w, { lift, drag } = p;
    if (chute) {
      // While it fills it only holds him back; it begins to fly once he hangs under it and is slow enough for it.
      this.set += (soft(v, 17, 10) * soft(this.open, 0.6, 1) - this.set) * near(this.set > 0.95 ? 0 : 4, dt);
      const size = this.open ** 2;
      drag = (1 - this.set) * 1.05 + this.set * drag;
      lift *= 0.12 + 0.88 * this.set;
      // Just before the snow it takes hold again by itself, or whoever keeps the key down breaks his legs.
      const sinks = (this.#above - this.air) / dt, left = sinks > 0.2 ? (this.air - 1) / sinks : 9, slip = this.set * max(0, nod) * soft(left, 0.5, 1.7);
      this.slip += (slip - this.slip) * near(5, dt);
      lift *= 1 - w.slips.lift * this.slip;
      drag += w.slips.drag * this.slip;
      const whole = hypot(lift, drag) * k * v * v * size;
      k = SUIT.k * (1 - size) * 0.6 + k * size * min(1, JERK / max(whole, 1e-3));
    } else {
      // The first seconds after the leap the suit fills with the air he falls through, and carries well before he is fast.
      const fills = 1 - soft(this.time, 1.2, 3.6);
      lift *= spread * (1 - 0.45 * soft(w.slowest - v, 0, 9) * (1 - fills)) * (1 + FILLS * fills);
      drag = (0.3 + 0.7 * spread) * drag * (1 - 0.45 * fills) + w.brake * brake;
      lift *= 1 - 0.3 * brake;
      // Fast, arms and legs pressed down with all he has: the cloth bellies and carries more, two to three times his weight. Lift gives him no speed, it only turns his way, so a dive comes round in two seconds instead of five.
      lift *= 1 + PULLS * soft(v, 25, 42) * soft(-nod, 0.35, 1);
      // Close over the snow the air under him has nowhere to go: a little more lift, and a little less that it costs.
      const cushion = this.ground ? exp(-max(this.air - 0.3, 0) / 1.1) : 0;
      lift *= 1 + 0.2 * cushion;
      drag -= 0.3 * w.bent * lift * lift * cushion;
    }
    const q = k * v * v;
    this.load = (q * lift) / G;
    // Lift stands across his way and leans with him; with his weight it bends the way. Along the way only drag and weight are left.
    across.set(cos(this.heading), 0, sin(this.heading));
    was.copy(vel).divideScalar(vel.length() || 1);
    if (!(vel.length() > 1e-6)) was.set(sin(this.heading), 0, -cos(this.heading));
    up.crossVectors(across, was).normalize();
    let side = q * lift * sin(this.bank);
    if (this.dodging) side += this.#roll(dt);
    const rise = q * lift * cos(this.bank) - G * up.y, along = -q * drag - G * was.y;
    const next = max(v + along * dt, 0.5);
    vel.copy(was).addScaledVector(up, (rise * dt) / v).addScaledVector(across, (side * dt) / v).normalize().multiplyScalar(next);
    pos.addScaledVector(was, (v * dt) / 2).addScaledVector(vel, dt / 2);
    const before = this.heading;
    this.#above = this.air;
    if (hypot(vel.x, vel.z) > 0.8) this.heading += wrap(atan2(vel.x, -vel.z) - this.heading);
    this.turnRate += ((this.heading - before) / dt - this.turnRate) * near(12, dt);
    this.#feel();
  }
  /** Push and catch: what the first half gives to the side the second takes back, so he comes out flying where he flew, three metres over. */
  #roll(dt) {
    const t = (this.#dodge += dt / DODGE.long), s = this.dodging;
    if (t >= 1) {
      this.roll = this.dodging = 0;
      this.#rest = DODGE.rest;
      return 0;
    }
    this.roll = s * 2 * PI * soft(t, 0.02, 0.98);
    return (s * DODGE.far * 2 * PI * sin(2 * PI * t)) / DODGE.long ** 2;
  }
}
export const wrap = a => atan2(sin(a), cos(a));
/** What a steady bank gives: radians a second. For whoever wants to look ahead round a bend. */
export const turning = (speed, bank) => (G * tan(bank)) / max(speed, 1);
