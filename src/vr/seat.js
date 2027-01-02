// The room stands on the craft. Only its floor moves with the mountain and only its compass turns.
// The headset's own movement, including looking back, goes through in metres, without any filter.
import { Quaternion, Vector3 } from 'three';
import { clamp, ease, wrap } from '../crafts/sums.js';

const up = new Vector3(0, 1, 0), forward = new Vector3(), STEP = Math.PI / 6;
/** Clockwise, like Rider.heading. At the poles the previous way is better than a random one. */
export function heading(turn, was = 0) {
  forward.set(0, 0, -1).applyQuaternion(turn);
  return Math.hypot(forward.x, forward.z) > 0.15 ? Math.atan2(forward.x, -forward.z) : was;
}

export class Seat {
  feet = new Vector3();
  origin = new Vector3();
  turn = new Quaternion();
  fresh = true;
  held = false;
  way = 0;
  up = 1; // in the air: 1 he is upright, 0 he lies on it
  rise = Math.PI / 2; // and how far his head then stands over the horizon
  /** One step per push. With the board moving, the stick must come back before the next stop. */
  snap(stick, play) {
    if (Math.abs(stick) < 0.32) this.held = false;
    if (this.held || Math.abs(stick) < 0.73) return;
    this.held = true;
    if (play.falling || play.ride || (!play.walking && (!play.rider.grounded || play.rider.vel.lengthSq() > 0.64))) return;
    this.way += Math.sign(stick) * STEP;
    if (play.walking) play.walker.yaw = this.way;
  }
  /** Called after the steps of this very picture. Following the helmet bone instead would throw him about in a carve or a fall. */
  /** His eyes in the suit: over his boots at the leap, before his chest when he lies on the air, over him again under the canopy. The world never leans, however he banks. */
  #fly(dt, { wing, at }, { middle }) {
    const { pose, flight } = wing, fresh = this.fresh || Math.hypot(this.feet.x - at.x, this.feet.z - at.z) > 5 + flight.speed * dt, k = fresh ? 1 : ease(6, dt);
    this.up += (pose.up - this.up) * k;
    this.rise += (pose.rise - this.rise) * k;
    if (fresh) this.way = flight.heading, this.origin.copy(middle);
    this.way += clamp(wrap(flight.heading - this.way) * ease(5, dt), -1.45 * dt, 1.45 * dt);
    this.origin.lerp(middle, ease(4, dt));
    this.fresh = false;
    this.slow = 0;
    const over = 0.18 - 0.22 * this.up, s = Math.sin(this.rise), c = Math.cos(this.rise), out = 0.63 * c - over * s;
    this.feet.set(at.x + out * Math.sin(this.way), at.y + 0.63 * s + over * c, at.z - out * Math.cos(this.way));
  }
  place(dt, play, vr, stance) {
    const { seat } = vr, { rider: r, walking, walker, falling, ride, cam } = play, at = walking ? walker.pos : play.at,
      v = r.vel, speed = Math.hypot(v.x, v.z),
      down = falling || r.crash > 0,
      follows = !down && !walking && !ride && speed > 1.35,
      toward = walking ? walker.yaw : follows ? Math.atan2(v.x, -v.z) : r.heading,
      // The ragdoll's centre rolls over the snow. Follow the ground beneath it, not the tumbling hips.
      y = walking ? walker.level - walker.sink : falling ? r.pos.y : at.y - (ride ? 0 : play.tracks.wobble?.bumps.over ?? 0),
      eye = down ? 1.04 : ride ? (ride.room ? (ride.room.stand ? 1.6 : 1.25) : 1.45) : 1.58,
      newPlace = this.fresh || Math.hypot(this.feet.x - at.x, this.feet.z - at.z) > 5 + speed * dt;
    if (play.flying) this.#fly(dt, play, stance);
    else if (newPlace) {
      this.fresh = false;
      this.feet.set(at.x, y + eye, at.z);
      this.origin.copy(stance.middle);
      this.way = toward;
      this.slow = 0;
    } else {
      // Rotation has no part of his spin, edge or slip. Keep the last direction as he comes to rest.
      if (walking) this.way = walker.yaw;
      else if (follows || ride) this.way += clamp(wrap(toward - this.way) * ease(ride ? 3 : 6, dt), -1.45 * dt, 1.45 * dt);
      this.slow = down ? 1 : Math.max(0, this.slow - 3 * dt);
      const k = 1 - this.slow * Math.exp(-8 * dt);
      this.feet.x += (at.x - this.feet.x) * k;
      this.feet.z += (at.z - this.feet.z) * k;
      // Travel with the slope, leaving short bumps to the knees. No extra dip at a landing.
      if (!ride && !walking && !down) this.feet.y += v.y * dt;
      this.feet.y += (y + eye - this.feet.y) * ease(16 - 11 * this.slow, dt);
      this.origin.lerp(stance.middle, ease(4, dt));
    }
    seat.yaw = stance.ahead - this.way; // THREE's positive Y turn goes to the left
    this.turn.setFromAxisAngle(up, seat.yaw);
    seat.at.copy(this.origin).applyQuaternion(this.turn).negate().add(this.feet);
    this.look(play, vr);
    // Keep both eyes clear of a bank even when he bends right down. A cabin has its own floor.
    const p = cam.position, floor = ride ? y : play.ground.height(p.x, p.z);
    if (p.y < floor + 0.22) seat.at.y += floor + 0.22 - p.y, p.y = floor + 0.22;
  }
  look({ cam, dir }, { head, seat }) {
    cam.position.copy(head.at).applyQuaternion(this.turn).add(seat.at);
    cam.quaternion.multiplyQuaternions(this.turn, head.turn);
    dir.set(Math.sin(this.way), 0, -Math.cos(this.way));
  }
}
