import { Quaternion, Vector3 } from 'three';
// A cork: a spin whose axis is not upright. Somebody who leaves the snow turning hard lies over into the turn, so in the middle of a long flight he hangs sideways, the
// board as high as his head, and he comes up level again before the snow. His head draws one round loop: it leaves upright, goes out to the inside of the turn and
// comes back upright, once a flight, however often he spins under it.
// Nobody presses anything for it: a turn held in a long jump is enough. Only a turn laid over board and body (`r.tilt`, in the world): the flight, where the board points and how he lands know nothing of it.
const Y = new Vector3(0, 1, 0),
  up = new Vector3(),
  { PI, abs, sin, cos, sign, max, min, exp } = Math;
export const MOST = 1.6, // radians he lies over in the longest flights
  SIDE = 1.75, // radians from his way to where the head goes: to the inside, and a little back
  LEVEL = 0.16; // seconds before the snow he is upright again
const ramp = (x, a, b) => {
  const t = min(max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
/** How long a flight has to be, and how fast the spin, before he lies over, and how far. */
export const lies = whole => MOST * ramp(whole, 0.85, 1.9);
/** The turn at one moment. gone: 0 leaving, 1 landing. far: radians. turn: 1 clockwise from above, -1 the other way. way: the compass direction he flies, radians. */
export function tilt(gone, far, turn, way, out) {
  const s = PI * ramp(gone, -0.06, 1.0),
    lean = far * sin(s),
    to = way + turn * (SIDE + s - PI / 2);
  if (lean < 1e-4) return out.identity();
  up.set(sin(to) * sin(lean), cos(lean), -cos(to) * sin(lean));
  return out.setFromUnitVectors(Y, up);
}
/** The same for a flight that is known from end to end, as in a film: it depends on nothing but the moment. air, left: seconds since the start and to the snow. */
export function corked(r, air, left) {
  const far = lies(air + left) * ramp(abs(r.spinRate), 1, 3.6) * ramp(air, 0.1, 0.6) * ramp(left, 0.03, 0.4) * (1 - ramp(abs(r.flip), 0.3, 1.2));
  return tilt((air - 0.15) / max(air + left - 0.15 - LEVEL, 0.1), far, sign(r.spinRate) || 1, Math.atan2(r.vel.x, -r.vel.z), r.tilt);
}
export class Cork {
  on = false;
  gone = 0;
  far = 0;
  clear() {
    this.on = false;
    this.gone = this.far = 0;
  }
  /** r: who flies (air, landing.time, spinRate, flipRate, trick, vel). Writes r.tilt. */
  step(r, dt) {
    const T = r.landing?.time ?? 0,
      fast = abs(r.spinRate);
    if (!this.on) {
      if (r.trick === false || r.crash || fast < 2.6 || T < 0.6 || abs(r.flip) > 0.3) return;
      this.on = true;
      this.gone = this.far = 0;
      this.turn = sign(r.spinRate);
      this.way = Math.atan2(r.vel.x, -r.vel.z);
      this.most = lies(r.air + T);
    }
    this.gone += (1 - this.gone) * min(dt / max(T - LEVEL, 1e-3), 1);
    // Who stops turning in time only wanted half a turn and comes up again.
    const want = this.most * ramp(r.spinRate * this.turn, 1, 3.6) * (1 - ramp(abs(r.flip), 0.3, 1.2));
    this.far += (want - this.far) * (1 - exp(-(want > this.far ? 6 : 2.2) * dt));
    tilt(this.gone, this.far * ramp(T, 0.03, 0.4), this.turn, this.way, r.tilt);
  }
}
