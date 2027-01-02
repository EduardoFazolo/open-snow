// Head and hands in the room become the same actions as fingers on a pad or on the glass.
// Nothing here moves the rider. The board, the skis, the boots and the lifts belong to Play.
import { Vector3 } from 'three';
import { stick } from '../pads.js';
import { clamp, ease, ramp, wrap } from '../crafts/sums.js';
import { Seat, heading } from './seat.js';
import { stand, reach, relax } from './arms.js';
import { Knocks } from './knocks.js';
import { Board } from './board.js';

const { abs, max, min, sin, cos, hypot } = Math, forward = new Vector3(), HELD = { left: true, right: true };
const farther = (a, b) => abs(a) > abs(b) ? a : b;
const squeeze = v => clamp(((v || 0) - 0.06) / 0.9, 0, 1);

/** The middle of his stance, in the room. Positive side goes right and positive reach goes forward. */
export class Body {
  middle = new Vector3();
  still = new Vector3();
  stick = new Float32Array(4);
  ahead = 0;
  ready = false;
  recentre(head, faces = true) {
    this.middle.copy(head.at);
    this.still.copy(head.at);
    if (faces) this.ahead = heading(head.turn, this.ahead);
    this.scale = clamp((head.at.y || 1.6) / 1.6, 0.64, 1.18);
    this.side = this.reach = this.quiet = this.push = this.spring = this.depth = this.rise = 0;
    this.stroke = false;
    this.y = head.at.y;
    this.ready = true;
  }
  /** A dip alone is no jump. A quick rise out of it squeezes and releases the game's jump once. */
  #jump(dt, head) {
    const y = this.y, s = this.scale;
    this.y += (head.at.y - y) * ease(32, dt);
    const low = (this.middle.y - this.y) / s;
    this.spring = max(0, this.spring - dt);
    this.rise += dt;
    if (low > this.depth) this.depth = low, this.rise = 0;
    if (this.depth > 0.13 && this.depth - low > 0.055 && this.rise < 0.14 && this.y - y > 0.48 * s * dt) {
      this.spring = 0.13;
      this.depth = 0;
    }
    if (low < 0.04 || this.rise > 0.28) this.depth = 0;
    return this.spring > 0;
  }
  /** Both hands sweep back from in front of him, like a double pole push. Losing either hand breaks the stroke. */
  #arms(dt, head, left, right, c, s) {
    this.push = max(0, this.push - dt);
    this.wide = this.tilt = 0;
    if (!left?.seen || !right?.seen) return void (this.stroke = false);
    // A chair lowers the eyes much more than it shortens the arms. Take a stroke in the
    // room, where the hands stand still even when the eyes swing back over a shoulder.
    const a = left.at, b = right.at, p = head.at, m = this.middle, k = max(0.85, this.scale),
      out = min((p.x - a.x) * c + (p.z - a.z) * s, (b.x - p.x) * c + (b.z - p.z) * s),
      l = ((a.x - m.x) * s - (a.z - m.z) * c) / k,
      r = ((b.x - m.x) * s - (b.z - m.z) * c) / k;
    this.wide = ramp(out / k, 0.38, 0.59);
    // Arms held out are wings: the lower one is the inside of the bend.
    const apart = hypot(b.x - a.x, b.z - a.z), slant = Math.atan2(a.y - b.y, apart);
    this.tilt = Math.sign(slant) * ramp(abs(slant), 0.1, 0.62) * ramp(apart / k, 0.5, 0.8);
    if (!this.stroke || this.wide > 0) this.l = l, this.r = r, this.stroke = true;
    // A slow return to rest, or a new pair of controllers, is not a push.
    this.l = max(this.l - dt * 0.38, l);
    this.r = max(this.r - dt * 0.38, r);
    if (min(this.l - l, this.r - r) > 0.105 && min(this.l, this.r) > 0.14) {
      this.push = 0.62;
      this.stroke = false;
    }
  }
  step(dt, { head, hands }, release) {
    if (!this.ready) this.recentre(head);
    dt = clamp(dt, 0, 0.1);
    const { at, turn } = head, { left, right } = hands, c = cos(this.ahead), s = sin(this.ahead),
      dx = at.x - this.middle.x, dz = at.z - this.middle.z, k = this.scale,
      look = wrap(heading(turn, this.ahead) - this.ahead);
    // The eyes describe an arc as he glances over his shoulder. Remove only as much of that arc
    // as actually happened (some headsets give rotation alone). Never steer by the angle of the head.
    const a = sin(look), b = cos(look) - 1, x = dx * c + dz * s, f = dx * s - dz * c,
      neck = clamp((x * a + f * b) / max(a * a + b * b, 1e-5), 0, 0.145),
      side = (x - neck * a) / k, reach = (f - neck * b) / k;
    if (at.distanceToSquared(this.still) > 0.022 ** 2 || abs(look) > 0.48) {
      this.quiet = 0;
      this.still.copy(at);
    } else this.quiet += dt;
    // A step to another place, or a chair: wait until he has settled. Never take a sustained carve
    // or a tuck away from him just because he holds it for several seconds.
    const moved = hypot(side, reach) > 0.32, sat = abs(at.y - this.middle.y) > 0.23 * k;
    if ((moved && this.quiet > 0.45) || (sat && this.quiet > 1.05)) this.recentre(head, false);
    else {
      const free = 1 - ramp(abs(look), 0.62, 1.08), mix = ease(26, dt);
      this.side += ((moved ? 0 : side * free) - this.side) * mix;
      this.reach += ((moved ? 0 : reach * free) - this.reach) * mix;
    }
    this.#arms(dt, head, left, right, c, s);
    const jump = this.#jump(dt, head);
    const axis = left?.stick ?? right?.stick, pad = this.stick;
    stick(axis?.x || 0, axis?.y || 0, 0.12, pad, 0);
    const lean = Math.sign(this.side) * ramp(abs(this.side), 0.029, 0.205),
      go = max(release?.right ? 0 : squeeze(right?.down.trigger), pad[2], ramp(this.reach, 0.035, 0.16), ramp(this.push, 0, 0.25)),
      stop = max(release?.left ? 0 : squeeze(left?.down.trigger), pad[3], ramp(-this.reach, 0.035, 0.155), this.wide);
    this.steer = farther(lean, pad[1] - pad[0]);
    this.tuck = go * (1 - stop);
    this.brake = stop;
    this.jump = jump || right?.down.a > 0.4;
    // Flying: his weight, his arms or the stick. Who looks down to the valley brings his eyes forward too, and that is no dive.
    const nod = this.reach - 0.1 * forward.set(0, 0, 1).applyQuaternion(turn).y;
    this.bank = farther(farther(lean, this.tilt), pad[1] - pad[0]);
    this.dive = farther(Math.sign(nod) * ramp(abs(nod), 0.035, 0.17), pad[2] - pad[3]);
    return this;
  }
}

/** Is he away from the edge he leapt from, or in the snow? */
const far = ({ wing, walker, falling }) => wing.from && (falling || hypot(walker.pos.x - wing.from.x, walker.pos.z - wing.from.z) > 15);
/** Which words help him now (`tips` in board.js). */
function mode(play) {
  if (play.ride) return null;
  if (play.flying) return play.wing.stage === 'chute' ? 'chute' : 'fly';
  if (!play.suited) return play.walking || play.falling ? null : 'ride';
  return far(play) ? 'down' : play.falling ? null : 'edge';
}

export function ride(game) {
  const { vr, play } = game, { input, figure, update, first, behind } = play, body = new Body(), seat = new Seat();
  const { carrier } = figure, { carry } = carrier, { motors } = play, { by } = input, board = new Board(game);
  const { handy, trunk } = figure, hide = figure.hide.slice(), ahead = figure.ahead?.value,
    ownUpdate = Object.hasOwn(play, 'update'), ownCarry = Object.hasOwn(carrier, 'carry');
  let pressed = false, ended = false, placed = false, pulled = false, opens = false, back = false;
  const part = {
    body, seat, board,
    recentre() {
      body.recentre(vr.head);
      seat.fresh = true;
    },
    step(dt) {
      if (!vr.on || ended) return;
      const { left, right } = vr.hands;
      if (!body.ready) body.recentre(vr.head);
      if (seat.fresh) seat.place(0, play, vr, body);
      const action = left?.down.a > 0.4;
      if (board.step(dt)) {
        pressed = action;
        body.stroke = false;
        body.spring = body.depth = body.push = 0;
        body.y = vr.head.at.y;
        if (board.open) play.update(0); // the gloves still follow him, with the ride at rest
        return;
      }
      // In the suit the triggers are his leap and his parachute, on the snow they push and brake.
      const { flying, suited } = play, { release } = board, suit = suited && play.walking, air = suited && (suit || flying || play.falling),
        pull = (!release.left && left?.down.trigger > 0.55) || (!release.right && right?.down.trigger > 0.55), now = pull && !pulled;
      pulled = pull;
      body.step(dt, vr, air ? HELD : release);
      const chute = flying && play.wing.stage === 'chute', again = air && !flying && right?.down.a > 0.4;
      if (now && flying && !chute) opens = true; // this pull opens it. The next one brakes
      if (!pull) opens = false;
      if (again && !back && far(play)) play.again() && part.recentre();
      back = again;
      input.press('leap', +(suit && (now || body.spring > 0)));
      input.press('chute', +(now && flying && !chute));
      input.press('bankLeft', flying ? max(0, -body.bank) : 0);
      input.press('bankRight', flying ? max(0, body.bank) : 0);
      input.press('dive', flying ? max(0, body.dive) : 0);
      input.press('flatten', flying ? max(0, -body.dive, +(chute && pull && !opens)) : 0);
      input.press('airBrake', flying && !chute ? max(squeeze(left?.down.grip), squeeze(right?.down.grip)) : 0);
      input.press('dodgeLeft', +(flying && left && right?.stick.x < -0.73));
      input.press('dodgeRight', +(flying && left && right?.stick.x > 0.73));
      if (action && !pressed) {
        if (play.ride || play.nearLift) play.toggleLift();
        else play.wear(play.walking ? play.rider.craft.name : 'walk');
      }
      pressed = action;
      seat.snap(left && right ? right.stick.x : 0, play);
      const ride = !play.walking && !play.ride && !flying, walk = play.walking,
        x = body.steer, y = body.tuck - body.brake;
      input.press('left', ride ? max(0, -x) : 0);
      input.press('right', ride ? max(0, x) : 0);
      input.press('tuck', ride ? body.tuck : 0);
      input.press('brake', ride ? body.brake : 0);
      input.press('jump', +(ride && body.jump));
      input.press('sideLeft', walk ? max(0, -x) : 0);
      input.press('sideRight', walk ? max(0, x) : 0);
      input.press('ahead', walk ? max(0, y) : 0);
      input.press('behind', walk ? max(0, -y) : 0);
      input.press('hurry', +(!!play.ride && right?.down.a > 0.4));
    },
    end() {
      if (ended) return;
      ended = true;
      board.end();
      const i = vr.parts.indexOf(part);
      if (i >= 0) vr.parts.splice(i, 1);
      input.clear();
      if (by === 'touch' && input.by === 'keys') input.by = by;
      input.fine = false;
      if (ownUpdate) play.update = update;
      else delete play.update;
      if (ownCarry) carrier.carry = carry;
      else delete carrier.carry;
      play.motors = motors;
      figure.handy = handy;
      figure.trunk = trunk;
      for (let i = 0; i < hide.length; i++) figure.hide[i] = hide[i];
      if (ahead !== undefined) figure.ahead.value = ahead;
      relax(figure);
      play.first = first;
      play.behind = behind;
      figure.headless(first);
      play.fresh = true;
      play.neck.fresh();
    },
  };
  input.clear();
  input.fine = true;
  if (by === 'touch') input.by = 'keys'; // the discs on a phone otherwise set these same actions back to zero
  play.motors = new Knocks(play, vr);
  play.first = true;
  play.behind = false;
  figure.headless(true);
  // The room must travel with THIS picture's board, before sound, snow, shadows and the two eyes.
  // Install the extra step only for the session. The ordinary game never even loads this file.
  carrier.carry = (wish, p, q, dt) => {
    if (!body.ready || play.falling) return carry.call(carrier, wish, p, q, dt);
    if (!placed) seat.place(dt, play, vr, body), placed = true;
    stand(wish, seat, vr, play, p, q);
    carry.call(carrier, wish, p, q, dt);
    reach(figure, seat, vr, p);
  };
  play.update = dt => {
    placed = false;
    update.call(play, dt);
    if (!body.ready) return;
    if (play.falling) relax(figure);
    if (placed) seat.look(play, vr);
    else seat.place(dt, play, vr, body);
    // The ordinary helmet camera can pull forward to hide a shoulder. The headset cannot.
    if (figure.ahead) figure.ahead.value = play.falling ? 1 : 3;
    figure.trunk = !play.falling && !play.flying;
    figure.handy = 0.1;
    figure.hide[0] = !vr.hands.left?.seen;
    figure.hide[1] = !vr.hands.right?.seen;
    figure.hide[2] = play.falling || play.flying;
    board.hint(dt, body, seat, mode(play));
  };
  vr.parts.push(part);
  return part;
}
