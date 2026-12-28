import { Quaternion, Vector3 } from 'three';
import { Cork } from './motion/cork.js';
// Snowboard physics: a point mass on the real surface plus a board that only slides freely
// along its length. Turning comes from the edge, never from steering velocity directly.
export const G = 9.81;
const SIDECUT = 7.5,
  FLOW = 0.88,
  MAX_EDGE = 1.08,
  ABSORB = 3.0,
  LEGS = 0.5, // metres of travel in the knees and hips, to take up a landing
  PUSH = 0.1, // seconds between letting go and leaving the snow
  ACROSS = 1.31, // 75 degrees: as far as the second stick swings the board on snow
  STOP = 1.4, // ... pulled down, to brake
  SHIFTY = 1.57, // ... and in the air
  LEAN = 1.2, // m/s2, the most he bends his flight by leaning
  THROWN = 14; // g that no legs hold
const clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  mix = (a, b, t) => a + (b - a) * t,
  ease = (r, dt) => 1 - Math.exp(-r * dt);
const ramp = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const f = new Vector3(),
  right = new Vector3(),
  a = new Vector3(),
  n = new Vector3(),
  next = new Vector3(),
  was = new Vector3();
/** How far snow gives way under a landing, in metres. The harder the blow, the deeper he sinks, and on a steep face the snow
    shears off downhill and takes the blow with it. Piste and rock give nothing. slope: radians, soft: 0..1 */
const give = (into, slope, soft) => soft * (0.28 + 0.013 * into) * (1 + 1.7 * ramp(slope, 0.38, 0.72));
/** What a shock of so many g takes out of the legs, 0..1. Ordinary bumps take nothing. */
const cost = g => Math.max(0.086 * (g - 1) * ramp(g, 1.9, 3.2), 0);

export class Rider {
  pos = new Vector3();
  vel = new Vector3();
  normal = new Vector3(0, 1, 0);
  heading = 0;
  edge = 0;
  roll = 0;
  grounded = true;
  crash = 0;
  charge = 0;
  air = 0;
  spin = 0;
  flip = 0;
  spinRate = 0;
  flipRate = 0;
  tilt = new Quaternion(); // how a long spin lies over (src/motion/cork.js): board and body, never the ride
  cork = new Cork();
  skid = 0;
  load = 1;
  slip = 0; // how far the board really points off his heading, clockwise: `skew` and `drift` together
  slipSide = 1;
  skew = 0; // the part that comes from braking and checking speed
  drift = 0; // the part he chooses with the second stick, on snow a slide, in the air a shifty
  driftV = 0;
  driftTo = 0;
  driftFor = 0; // seconds the stick has been held
  driftSide = 0; // the edge he brakes on with the second stick, while it is pulled
  tweak = 0; // in the air: nose (1) or tail (-1) pushed out
  lean = 0; // m/s2 to the right, bending the flight
  bites = 0; // how far the edge he brakes on has taken hold, 0..1: a board needs a third of a second to come round and set
  heap = 0; // square metres: the snow he shoves before a board that lies across his way, cut through from the side
  // What the body feels. One shock warns, the next one throws; calm riding pays it back.
  g = 1; // the load in the legs, 1 = standing still
  sinking = 0; // how fast that changes
  icy = 0; // how much ice he rides on, 0..1
  sink = null; // metres the board rides below untouched snow; null where nobody works it out (the films)
  strain = 0; // 0 fresh legs .. 1 nothing left
  stumble = 0; // a bad landing being saved, 1 = nearly down
  stumbleSide = 1;
  compress = 0; // how deep the rider is pressed down
  rest = 0; // seconds until the legs begin to recover
  low = 0; // how small the rider makes himself against the wind
  flow = 0; // turns linked in a rhythm
  grab = 0;
  grabKind = '';
  landing = null; // in the air: { time, impact, off, slope, g }
  trick = false; // a jump that was meant, not a bump
  hold = 0;
  push = 0;
  late = 0;
  spent = false;
  since = 0;
  deepest = 0;
  // slide, slideBrake, tweak: the second stick (right is 1; down is slideBrake on snow, and -1 of tweak in the air)
  input = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0, grab: '', slide: 0, slideBrake: 0, tweak: 0 };
  onLand = null;
  onCrash = null;
  onFall = null; // ({ cause, vel, spin, contact }) => true when a body takes over from here
  onPop = null;
  #spot = { time: 9, impact: 0, off: 0, slope: 0, g: 1, x: 0, y: 0, z: 0 };
  #look = 0;
  danger = 0; // 0..1: riding on like this ends in a fall, felt before the edge is reached
  edge0 = 0;
  weave = 0; // 1 while he links turns: straight ahead is not where he is going
  constructor(ground) {
    this.ground = ground;
  }

  place(x, z, heading, speed = 0) {
    this.pos.set(x, this.ground.height(x, z), z);
    this.ground.normal(x, z, this.normal);
    Object.assign(this, {
      heading,
      edge: 0,
      roll: 0,
      grounded: true,
      crash: 0,
      charge: 0,
      flip: 0,
      spin: 0,
      spinRate: 0,
      flipRate: 0,
      skid: 0,
      slip: 0,
      skew: 0,
      drift: 0,
      driftV: 0,
      driftTo: 0,
      driftSide: 0,
      tweak: 0,
      lean: 0,
      load: 1,
      bites: 0,
      heap: 0,
      g: 1,
      strain: 0,
      stumble: 0,
      compress: 0,
      rest: 0,
      low: 0,
      flow: 0,
      grab: 0,
      landing: null,
      trick: false,
      hold: 0,
      push: 0,
      late: 0,
      deepest: 0,
    });
    this.tilt.identity();
    this.cork.clear();
    this.forward(this.vel).multiplyScalar(speed);
  }
  /** Ran into something that does not give way. speed: how fast into it. A light brush only costs balance. */
  hit(speed, contact) {
    if (speed < 1.2 || this.crash > 0) return;
    const g = 1 + (speed * speed) / (2 * G * 0.14);
    if (speed > 4.5 || (speed > 2.5 && this.strain > 0.72))
      this.fall({ wood: 'tree', rock: 'rock' }[contact?.material] ?? 'wall', speed, contact);
    else
      this.shock(
        g * 0.6,
        Math.sign(contact ? contact.normal.x * Math.cos(this.heading) + contact.normal.z * Math.sin(this.heading) : 1) || 1,
      );
  }
  /** A blow the legs take: it wears them down and throws the rider off balance. */
  shock(g, side) {
    const c = cost(g);
    if (c < 0.02) return c;
    this.strain = Math.min(this.strain + c, 0.97);
    this.rest = Math.max(this.rest, 0.7 + 1.1 * Math.min(c, 1));
    const s = ramp(c, 0.2, 0.8);
    if (s > this.stumble) this.stumbleSide = side || this.stumbleSide;
    this.stumble = Math.min(Math.max(this.stumble, s), 0.96);
    return c;
  }
  fall(cause, speed, contact) {
    if (this.crash > 0) return;
    const taken = this.onFall?.({ cause, vel: was, spin: this.spinRate, contact }); // the speed he had before the blow
    this.crash = 1.6;
    if (!taken) this.vel.multiplyScalar(0.58);
    this.charge = this.hold = this.push = this.flow = this.grab = 0;
    this.strain = 0.35;
    this.stumble = 0;
    this.landing = null;
    this.onCrash?.(speed, cause);
  }
  forward(out) {
    // heading 0 = north (-z), clockwise from above
    out.set(Math.sin(this.heading), 0, -Math.cos(this.heading));
    return out.addScaledVector(this.normal, -out.dot(this.normal)).normalize();
  }
  /** Where the nose really points, for the model, the marks and the spray. */
  nose(out) {
    const h = this.heading;
    this.heading = h + this.slip;
    this.forward(out);
    this.heading = h;
    return out;
  }
  step(dt) {
    this.crash = Math.max(this.crash - dt, 0);
    if (!this.input.jump) this.spent = false;
    this.since = this.input.jump ? this.since + dt : 0;
    was.copy(this.vel);
    const up = this.grounded;
    up ? this.#ride(dt) : this.#fly(dt);
    this.#feel(dt, up);
    this.#settle(dt, up);
    if (this.grounded && !this.crash) this.#scout(dt);
    else if (this.landing) this.danger = ramp(this.landing.g, 8, 14);
  }

  /** Deep snow carries like water: slow he sinks in, speed floats him up, a pressed turn pushes him down and he rises again as he lets go.
      Trail, body, spray and camera all read this one number. */
  #settle(dt, up) {
    if (this.sink === null) this.sink = this.sinking = 0;
    if (!this.grounded) {
      this.sinking = 0;
      this.sink *= 1 - ease(9, dt); // the board leaves its trench
      return;
    }
    const v = this.vel.length(),
      soft = this.#soft(this.pos.x, this.pos.z),
      rest = mix(mix(0.13, 0.25, ramp(v, 0.3, 2.5)), 0.12, ramp(v, 3, 15)),
      // On a groomed run the edge cuts a few centimetres in: board, body and groove agree, or he hovers over his own trail.
      firm = this.ground.surface(this.pos.x, this.pos.z, 0) * (1 - ramp(this.ground.surface(this.pos.x, this.pos.z, 1), 0.3, 0.7)),
      cuts = firm * (1 - 0.7 * this.icy) * mix(0.004, 0.006 + 0.012 * Math.abs(Math.sin(this.edge)), ramp(v, 0.5, 4)),
      want = (soft * rest + cuts) * clamp(0.62 + 0.38 * this.g + 0.3 * this.skid, 0.6, 1.9);
    if (!up) this.sinking += 0.5 * soft * clamp(this.g - 1, 0, 3); // he drops into it, and it lets him up again
    const w = mix(14, 8.5, Math.min(soft, 1));
    this.sinking += ((want - this.sink) * w * w - this.sinking * 1.25 * w) * dt;
    this.sink = clamp(this.sink + this.sinking * dt, 0, 0.42);
  }
  /** The board swings under him towards an angle and comes back, with weight: his heading knows nothing of it. A tap is over before it gets far. */
  #swing(goal, w, damp, dt) {
    if (!goal && !this.drift && !this.driftV) return void (this.driftTo = this.driftFor = 0);
    this.driftFor = goal ? Math.min(this.driftFor + dt, 1) : 0;
    this.driftTo = mix(this.driftTo, goal, ease(goal ? w * mix(0.25, 2.2, ramp(this.driftFor, 0, 0.26)) : w * 1.3, dt));
    this.driftV += ((this.driftTo - this.drift) * w * w - 2 * damp * w * this.driftV) * dt;
    this.drift = clamp(this.drift + this.driftV * dt, -SHIFTY, SHIFTY);
    if (!goal && Math.abs(this.drift) < 2e-4 && Math.abs(this.driftV) < 2e-3) this.drift = this.driftV = this.driftTo = 0;
  }
  /** Legs, balance and rhythm. */
  #feel(dt, up) {
    const { input } = this,
      v = this.vel.length();
    if (up && this.grounded) {
      // Everything the snow pushes with: from below, and sideways in a carve or a hard stop.
      const push = Math.hypot(
        this.load,
        a.copy(this.vel).sub(was).addScaledVector(this.normal, -a.dot(this.normal)).length() / dt / G,
      );
      this.g = mix(this.g, Math.min(push, 6), ease(9, dt));
      // A long hollow or a brutal turn wears the legs too, but never to the end.
      if (this.g > 2.6 && this.strain < 0.6) {
        this.strain += (this.g - 2.6) * 0.16 * dt;
        this.rest = Math.max(this.rest, 0.25);
      }
    } else if (!this.grounded) this.g = mix(this.g, 0.05, ease(7, dt));
    this.rest = Math.max(this.rest - dt * (input.brake > 0.05 ? 1.8 : 1), 0);
    if (!this.rest) {
      const calm = this.grounded
        ? mix(1.7, 0.65, ramp(v, 6, 28)) * (1 - 0.85 * ramp(this.g, 1.35, 2.2)) + 0.9 * Math.min(input.brake, 1)
        : 1.2;
      this.strain = Math.max(this.strain - 0.1 * calm * dt, 0);
    }
    // The second after a hard blow is his to save. Standing up again: quicker when the player leaves the board alone or steers against the lean.
    const against = -input.steer * this.stumbleSide;
    this.stumble = Math.max(this.stumble - dt * (0.5 + 0.5 * Math.max(against, 0) + 0.3 * (1 - Math.abs(input.steer))), 0);
    const deep = this.grounded ? clamp((this.g - 1) / 2.4, 0, 1) : 0;
    this.compress = mix(this.compress, Math.max(deep, 0.8 * this.stumble), ease(deep > this.compress ? 16 : 5, dt));
    // Turn after turn, each let go in time: the board begins to run by itself.
    const lean = Math.abs(this.edge);
    if (this.grounded && this.skid < 0.6) {
      this.beat = (this.beat ?? 0) + dt;
      if (Math.sign(this.edge) !== this.sideWas && lean > 0.12) {
        if (this.deepest > 0.5 && this.beat > 0.5 && this.beat < 5) this.flow = Math.min(this.flow + 0.28, 1);
        this.sideWas = Math.sign(this.edge);
        this.beat = this.deepest = 0;
      }
      this.deepest = Math.max(this.deepest, lean);
    }
    this.flow = Math.max(this.flow - dt * (0.07 + 0.5 * this.skid + 0.6 * this.stumble), 0);
  }

  #ride(dt) {
    const { pos, vel, normal, input, ground } = this;
    // What the snow is like today; without it (films, tests of the ride) every run is the one of an ordinary morning. New snow makes a run soft, ice lets the edge go sooner.
    const today = ground.snow?.at(pos.x, pos.z),
      ice = (this.icy = today ? today.ice : 0),
      slush = today && !today.bare ? today.wet : 0,
      kind = ground.ways?.(pos.x, pos.z) ?? 0,
      way = today && kind ? (today.bare > 0.5 ? 2 : 1) : kind,
      groomed = (way ? 1 : ground.surface(pos.x, pos.z, 0)) * (today ? 1 - today.fresh : 1),
      ctl = this.crash > 0 ? 0 : 1,
      sure = 1 - 0.45 * this.stumble;
    this.forward(f);
    right.crossVectors(f, normal);
    const speed = vel.length(),
      slide = clamp(input.slide || 0, -1, 1) * ctl,
      stop = Math.min(input.slideBrake || 0, 1) * ctl,
      chosen = Math.max(Math.abs(slide), stop), // how much he slides because he wants to
      press0 = Math.max(input.brake * ctl, stop * (1 - ramp(speed, 1.5, 5))); // the last metres are an ordinary stop, or the board would turn downhill again
    // Tilted snow and the way to the bottom of it: needed for the edge he brakes on, and below.
    const tilt = Math.hypot(normal.x, normal.z),
      off = wrap(Math.atan2(normal.x, -normal.z) - this.heading),
      hill = ramp(tilt, 0.03, 0.14);
    if (stop < 0.05) this.driftSide = 0;
    else if (!this.driftSide)
      // As he slides already, else as he leans, else with the nose uphill: the edge that bites is then the upper one.
      this.driftSide =
        Math.sign(
          Math.abs(slide) > 0.2 ? slide : Math.abs(this.drift) > 0.1 ? this.drift : Math.abs(this.edge) > 0.08 ? this.edge : Math.abs(off) > 0.1 ? -off * hill : 0,
        ) || this.slipSide;
    this.#swing(mix(slide * ACROSS, this.driftSide * STOP, stop) * Math.min(speed / 1.5, 1), 8.5, 0.66, dt);
    const drift = this.drift,
      across = Math.abs(Math.sin(drift)),
      plough = across * across * across; // a few degrees cost nothing, 45 a third, 75 nearly all of it
    // Nothing slows him but the hill, the air and himself: with no key held he stands up in the wind and lets it run.
    this.bites = mix(this.bites, press0, ease(press0 > this.bites ? 5 : 9, dt));
    // Going straight he folds up small against the wind, a turn opens him again.
    this.low = mix(this.low, input.tuck * ctl * (1 - 0.85 * Math.abs(input.steer)) * (input.jump ? 0.6 : 1), ease(2.2, dt));
    const brake = this.bites * ctl,
      along = vel.dot(f),
      side = vel.dot(right);
    // Rolling from edge to edge takes time, and a body at speed has weight: it answers at once and arrives half a second later.
    // Coming out of a pressed turn, the board throws him back up and across.
    {
      const goal = input.steer * MAX_EDGE * ctl * sure,
        x = this.edge - goal,
        back = x * this.edge > 0 ? clamp(this.g - 1, 0, 1.4) * 0.16 : 0,
        w = mix(10.5, 6.4, ramp(speed, 3, 15)) * (1 + back + 0.08 * this.flow),
        v = this.roll + w * x,
        k = Math.exp(-w * dt);
      this.edge = goal + (x + v * dt) * k;
      this.roll = (this.roll - w * v * dt) * k;
    }
    // A held turn ends in a traverse, never in a climb that kills the ride. Letting go lets the nose fall back downhill.
    const climb = input.steer * off < 0 ? 1 - 0.94 * hill * ramp(Math.abs(off), 1.0, 1.62) : 1;
    // A tilted sidecut bends into an arc; grip caps how tight that arc can be.
    const press = Math.max(G * normal.y, 0.5) * Math.min(this.load, 3);
    const grip = press * mix(1.1, 1.32, groomed) * (0.62 + 0.85 * Math.abs(Math.sin(this.edge))) * (1 - 0.34 * ice);
    // Nose into the turn: tighter, and sliding. Nose out of it: the board pushes against the turn and holds a wide line.
    const into0 = Math.sin(drift) * Math.sign(this.edge) * ramp(Math.abs(this.edge), 0, 0.25),
      bent = 1 + (into0 > 0 ? 0.75 : 0.85) * into0;
    const limit = (grip * (1 + 0.3 * Math.max(into0, 0))) / Math.max(Math.abs(along), 2);
    const carve = clamp((along * Math.sin(this.edge)) / (SIDECUT * Math.max(Math.cos(this.edge), 0.35)), -limit, limit) * bent;
    const pivot = input.steer * ctl * 1.5 * Math.exp(-Math.abs(along) / 5); // shuffle round when slow
    const fall = // sliding he keeps the way he has
      off * 0.62 * Math.min(tilt / 0.35, 1) * hill * (1 - Math.min(Math.abs(input.steer) * 3, 1)) * ctl * Math.min(speed / 5, 1) * (1 - ramp(Math.max(chosen, across), 0, 0.25));
    this.heading +=
      ((carve + pivot) * climb + fall + press0 * (this.edge < -0.05 ? -1 : 1) * 0.6 * Math.exp(-Math.abs(along) / 9)) * dt;

    a.set(0, -G, 0);
    a.addScaledVector(normal, -a.dot(normal));
    const hold = grip * (1 - 0.35 * brake) * (1 + 0.3 * Math.max(into0, 0));
    const bite = clamp(side / Math.max(dt, 0.065), -hold, hold);
    a.addScaledVector(right, -bite); // the edge scrubs sideways slip, biting over a few hundredths of a second
    // A clean turn bends the path without eating the speed: most of what the edge takes sideways comes back along the board.
    if (ctl)
      a.addScaledVector(
        f,
        ((mix(FLOW, 0.97, this.flow) * (1 - brake) * (1 - 0.5 * across * across) * Math.abs(bite * side)) / Math.max(Math.abs(along), 1.5)) *
          (along < 0 ? -1 : 1),
      );
    if (speed > 0.02) {
      const steep = Math.sqrt(1 - normal.y * normal.y) / normal.y,
        // A hard stop takes some 4 m/s2 off him on any slope he can stand on, about what a good rider manages: 50 m from 72 km/h (chosen by feel and by what edges can hold, there are no films of it). A little more in deep snow, less on ice, and the heap before the board helps.
        holds = (Math.min(steep, 1.05) + mix(0.38, 0.25, groomed) + 0.6 * Math.min(this.heap, 0.2)) * (1 - 0.3 * ice),
        mu = ctl
          ? mix(0.05, 0.032, groomed) * (1 - 0.3 * ice) * (1 + 0.35 * slush) +
            (0.012 + 0.03 * ramp(speed, 12, 30)) * Math.abs(Math.sin(this.edge)) * (1 - 0.7 * this.flow) +
            holds * brake
          : 0.55, // a sideways edge bites as hard as the slope asks
        // The same edge, turned by hand: hard snow lets it run on, deep snow takes hold of it.
        slid = plough * holds * (1 - brake),
        grind = way === 2 ? 0.24 : 0; // a base on wet tar
      const drag =
        (mu + slid + grind) * press +
        // Air, for 80 kg: standing in the wind or folded into it. Deep snow has to be pushed aside as well. Nothing else holds him back.
        (mix(0.0042, 0.0023, this.low) + 0.0012 * (1 - groomed)) * speed * speed +
        (1 - groomed) * 0.01 * speed +
        // A board across the way ploughs. The faster, the more snow it has to throw.
        Math.max(brake, plough) * mix(0.0035, 0.0012, groomed) * speed * speed;
      a.addScaledVector(vel, -Math.min(drag, speed / dt) / speed);
    }
    if (input.tuck > 0.05 && ctl && speed < 2.6) a.addScaledVector(f, 1.9 * (1 - speed / 2.6) + clamp(G * f.y, 0, 1.2) + 0.6);
    // What he scrapes off he shoves before him, until it runs over the top and round both ends of the board. Once the board points along again it stays where it lies.
    {
      const lies = Math.abs(Math.sin(this.slip)) * ctl, across = ramp(lies, 0.45, 0.9), full = mix(0.17, 0.085, groomed) * (1 - 0.7 * ice);
      this.heap += (across * full - this.heap) * (1 - Math.exp(-(across * full > this.heap ? (speed * dt) / mix(2.2, 3.4, groomed) : 7 * dt * (1 - across))));
    }
    this.skid = mix(this.skid, clamp(Math.abs(side) / 4 + Math.max(brake, across * Math.sqrt(across)) * Math.min(speed / 6, 1), 0, 1), ease(12, dt));
    if (brake < 0.05 && Math.abs(this.edge) > 0.08) this.slipSide = Math.sign(this.edge);
    if (across > 0.15) this.slipSide = Math.sign(drift);
    this.skew = mix(this.skew, brake * Math.min(speed / 3, 1) * 1.22 * this.slipSide * (1 - ramp(across, 0, 0.9)), ease(9, dt));
    this.slip = clamp(this.skew + drift, -SHIFTY, SHIFTY);
    // Right across the way at high speed every lump takes hold of the edge: it wears him and makes him wobble, it does not throw him.
    if (across > 0.8) {
      const caught = ramp(across, 0.8, 0.96) * ramp(speed, 15, 27) * clamp(Math.abs(this.load - 1) * 1.6 - 0.25 + 0.5 * (1 - groomed), 0, 1);
      if (caught > 0.02) {
        if (!this.stumble) this.stumbleSide = Math.sign(drift);
        this.stumble = Math.min(Math.max(this.stumble, Math.min(this.stumble + 2.2 * caught * dt, 0.7)), 0.96);
        this.strain = Math.max(this.strain, Math.min(this.strain + 0.12 * caught * dt, 0.6));
      }
    }
    if (this.tweak) this.tweak = Math.abs(this.tweak) < 1e-3 ? 0 : mix(this.tweak, 0, ease(12, dt));
    this.lean = 0;
    vel.addScaledVector(a, dt);
    // A jump is a quick squeeze: a fifth of a second is most of it, and it waits for as long as it is held.
    let popped = false;
    if (input.jump && ctl && !this.spent) {
      this.hold += dt;
      this.charge = 1 - Math.exp(-this.hold / 0.13);
    } else if (this.charge > 0) {
      // The legs need a moment to push. It shows, and the snow feels it.
      if (!this.push) {
        this.power = this.charge;
        this.onPop?.(this.power); // heard and felt in the picture the key is let go
      }
      this.push += dt;
      this.charge = Math.max(this.power * (1 - this.push / PUSH), 0.001);
      if (this.push >= PUSH) {
        this.charge = this.power;
        this.#pop(ctl);
        popped = ctl > 0;
      }
    }
    next.copy(pos).addScaledVector(vel, dt);
    const s = ground.sample(next.x, next.z),
      y = s.y;
    n.set(-s.gx, 1, -s.gz).normalize();
    // Snow can only push. If it curves away faster than gravity plus soft legs can follow, you fly. Folded up small, the legs swallow more.
    const gap = (next.y - y) * n.y,
      legs = ground.jump?.(next.x, next.z) === 1 ? 0 : ABSORB; // over the lip of a jump in the snowpark nobody folds his legs away
    if (this.push && !popped && gap > (G * n.y + legs) * dt * dt) {
      this.charge = this.power;
      this.#pop(ctl); // the lip came first: everything into it now
      popped = ctl > 0;
    }
    if (popped || gap > (G * n.y + legs * (1 + this.low)) * dt * dt) {
      this.grounded = false;
      this.air = this.spin = this.flip = this.flipRate = this.skid = this.load = 0;
      this.tilt.identity();
      this.cork.clear();
      this.spinRate = popped && this.trick ? input.steer * 1.6 + carve * 0.4 : carve * 0.6;
      if (!popped) this.trick = false;
      this.late = popped ? 9 : 0;
      this.#look = 0;
      pos.copy(next);
      return;
    }
    const s2 = vel.length(),
      into = vel.dot(n);
    pos.set(next.x, y, next.z);
    normal.copy(n);
    vel.addScaledVector(n, -into);
    this.load = mix(this.load, clamp(1 - into / dt / G, 0.15, 5), ease(10, dt));
    const s3 = vel.length();
    if (s3 > 0.1 && s3 < s2) vel.multiplyScalar(mix(1, s2 / s3, 0.9)); // terrain bends the path, it does not eat speed
  }
  #pop(ctl) {
    const p = mix(1.4, 4.7, this.charge) * (1 + 0.12 * clamp(this.load - 1, 0, 1)),
      power = this.charge;
    this.charge = this.hold = this.push = 0;
    if (!ctl) return;
    this.vel.addScaledVector(this.normal, 0.75 * p);
    this.vel.y += 0.25 * p;
    this.trick = power > 0.3;
  }

  /** Untracked snow, 0..1. Bare rock is never soft. */
  #soft(x, z) {
    const today = this.ground.snow?.at(x, z);
    if (today) return today.soft;
    if (this.ground.ways?.(x, z)) return 0;
    return (1 - this.ground.surface(x, z, 0)) * (1 - ramp(this.ground.surface(x, z, 1), 0.3, 0.7));
  }
  /** What a landing falls into: like `#soft`, but the landings of the snowpark are raked up loose every morning. */
  #bed(x, z) {
    return Math.max(this.#soft(x, z), this.ground.jump?.(x, z) === 2 ? 0.75 : 0);
  }
  /** What lies behind the next edge. A few times a second the way ahead is ridden in thought, straight on, for three seconds.
      Nobody can see over a rounded lip, but a rider knows his mountain. */
  #scout(dt) {
    const lean = ramp(Math.abs(this.edge), 0.15, 0.45);
    this.weave = mix(this.weave, lean, ease(lean > this.weave ? 6 : 0.8, dt));
    if ((this.edge0 -= dt) > 0) return;
    this.edge0 = 0.12;
    const { pos, vel, ground } = this;
    const v0 = vel.length();
    let worst = 0,
      near = 0; // the same, but only right in front of him and at the speed he really has
    // at this speed, and at the speed the hill will soon have given him
    if (v0 > 7)
      for (const faster of [1, 1 + 7 / v0]) {
        const h = 0.06;
        let { x, y, z } = pos,
          vx = vel.x * faster,
          vy = vel.y * faster,
          vz = vel.z * faster,
          air = 0,
          left = 0;
        for (let t = 0; t < 7; t += h) {
          if (t > 4.2 && !air) break; // too far to matter, unless he is already in the air by then
          vy -= G * h;
          x += vx * h;
          y += vy * h;
          z += vz * h;
          const s = ground.sample(x, z);
          if (y > s.y + 0.15) {
            if (!air) left = t;
            air += h;
            continue;
          }
          y = s.y;
          const m = Math.hypot(s.gx, 1, s.gz),
            into = (vx * s.gx - vy + vz * s.gz) / m;
          if (into > 0) {
            vx -= (into * s.gx) / m;
            vy += into / m;
            vz -= (into * s.gz) / m;
            if (air > 0.35) {
              const hit = 1 + (into * into) / (2 * G * (LEGS + give(into, Math.atan(Math.hypot(s.gx, s.gz)), this.#bed(x, z))));
              if (faster === 1) near = Math.max(near, ramp(hit, 8, 12) * (1 - ramp(left, 0.9, 1.8)));
              worst = Math.max(worst, hit);
            }
          }
          air = 0;
        }
      }
    // Turning past a drop is no danger. It has to stay ahead for a moment before it counts, and goes at once when he looks elsewhere.
    // While he links turns only a drop right in front of him counts.
    const seen = Math.max(ramp(worst, 8, 12) * (1 - this.weave), near);
    this.stays = seen > 0.3 ? (this.stays ?? 0) + 0.12 : Math.max((this.stays ?? 0) - 0.24, 0);
    this.danger = seen * ramp(this.stays, 0.3, 0.75);
  }

  /** Where and how this flight will end, a few dozen times a second. */
  #ahead(dt) {
    if ((this.#look -= dt) > 0) {
      this.#spot.time = Math.max(this.#spot.time - dt, 0);
      return;
    }
    this.#look = 1 / 40;
    const { pos, vel, ground } = this,
      o = this.#spot;
    let { x, y, z } = pos,
      vy = vel.y,
      t = 0;
    const h = 0.05,
      k = 1 - vel.length() * 0.0036 * h;
    let vx = vel.x,
      vz = vel.z,
      s;
    const l = this.lean ? (this.lean * h) / (Math.hypot(vx, vz) || 1) : 0,
      lx = -vz * l,
      lz = vx * l;
    for (; t < 3.5; t += h) {
      vx += lx;
      vz += lz;
      vy = (vy - G * h) * k;
      vx *= k;
      vz *= k;
      x += vx * h;
      y += vy * h;
      z += vz * h;
      s = ground.sample(x, z);
      if (y <= s.y) break;
    }
    const m = Math.hypot(s.gx, 1, s.gz),
      into = Math.max((vx * s.gx - vy + vz * s.gz) / m, 0),
      over = y < s.y ? Math.min((s.y - y) / m / Math.max(into, 0.5), h) : 0;
    o.time = Math.max(t + h - over, 0);
    o.x = x;
    o.y = y;
    o.z = z;
    o.impact = into;
    o.slope = Math.atan(Math.hypot(s.gx, s.gz));
    o.off = Math.abs(Math.sin(wrap(Math.atan2(vx, -vz) - this.heading - this.drift)));
    o.g = 1 + (into * into) / (2 * G * (LEGS + give(into, o.slope, this.#bed(x, z))));
    this.landing = o;
  }

  #fly(dt) {
    const { pos, vel, normal, input, ground } = this,
      ctl = this.crash > 0 ? 0 : 1;
    this.skew = mix(this.skew, 0, ease(3, dt));
    // Shifty: board and hips turn under shoulders that stay as they are. The way he flies knows nothing of it, only leaning bends it a little.
    const shift = clamp(input.slide || 0, -1, 1) * ctl,
      push = clamp((input.tweak || 0) - (input.slideBrake || 0), -1, 1) * ctl;
    this.#swing(shift * (this.trick ? SHIFTY : ACROSS), 9.5, 0.78, dt);
    this.slip = clamp(this.skew + this.drift, -SHIFTY, SHIFTY);
    if (push || this.tweak) this.tweak = Math.abs((this.tweak = mix(this.tweak, push, ease(7, dt)))) < 1e-3 && !push ? 0 : this.tweak;
    if (shift || this.lean) {
      this.lean = Math.abs((this.lean = mix(this.lean, shift * LEAN, ease(2.6, dt)))) < 1e-3 && !shift ? 0 : this.lean;
      const k = (this.lean * dt) / (Math.hypot(vel.x, vel.z) || 1),
        x = vel.x;
      vel.x -= vel.z * k;
      vel.z += x * k;
    }
    this.air += dt;
    this.low = mix(this.low, 0, ease(3, dt));
    vel.y -= G * dt;
    vel.multiplyScalar(1 - vel.length() * 0.0036 * dt);
    // Let go a moment too late, already over the lip: the legs still find the snow.
    if (this.charge > 0) {
      this.late += dt;
      if (!input.jump && this.late < 0.2) {
        this.charge *= 0.85;
        this.onPop?.(this.charge);
        this.#pop(ctl);
      } else if (this.late >= 0.2) {
        this.charge = this.hold = this.push = 0;
        this.spent = true;
      }
    }
    this.#ahead(dt);
    const T = this.landing.time;
    // Held in the air the same key reaches for the board. Hands come back in time by themselves.
    {
      const want = input.jump && !this.charge && this.air > 0.12 && T > 0.22 && ctl;
      if (want && !this.grabKind) this.grabKind = input.grab || 'indy';
      if (want) this.trick = true;
      this.grab = mix(this.grab, want ? 1 : 0, ease(want ? 9 : 12, dt));
      if (this.grab < 0.03 && !want) {
        this.grab = 0;
        this.grabKind = '';
      }
    }
    // A bump is not a trick: without a jump, turning only trims the board. Held, a turn spins. Let go, and the body finishes the turn
    // it is in, so that the board meets the snow straight if there is time enough left for it.
    const quick = this.trick ? ramp(this.air, -0.1, 0.16) : 0.22 * ramp(this.air, 0.2, 0.6),
      settle = Math.max(T - 0.07, 0.05);
    if (Math.abs(input.steer) > 0.12 && T > (this.trick ? 0.1 : 0.4))
      this.spinRate = mix(this.spinRate, input.steer * (5.9 + 0.7 * this.grab) * quick * ctl, ease(4.5, dt));
    else if (ctl) {
      const miss = wrap(Math.atan2(vel.x, -vel.z) - this.heading),
        roll = this.spinRate * Math.min(settle, 0.55) * 0.6,
        left = miss + Math.PI * Math.round((roll - miss) / Math.PI);
      this.spinRate = mix(
        this.spinRate,
        clamp((left * 2.1) / Math.max(settle, 0.12), -6.8, 6.8) * ramp(1.3 - settle, 0, 0.6),
        ease(T < 0.5 ? 11 : 4, dt),
      );
    }
    if (this.trick && Math.abs(input.pitch) > 0.12 && T > 0.12)
      this.flipRate = mix(this.flipRate, input.pitch * (5.4 + 0.5 * this.grab) * ctl * ramp(this.air, 0.05, 0.3), ease(4, dt));
    else if (ctl) {
      const at = wrap(this.flip),
        roll = this.flipRate * Math.min(settle, 0.8) * 0.8,
        left = -at + 2 * Math.PI * Math.round((roll + at) / (2 * Math.PI));
      this.flipRate = mix(
        this.flipRate,
        clamp((left * 2.1) / Math.max(settle, 0.12), -6.6, 6.6) * (Math.abs(left) > 0.02 ? 1 : 0),
        ease(8, dt),
      );
    }
    this.spin += this.spinRate * dt;
    this.heading += this.spinRate * dt;
    this.flip += this.flipRate * dt;
    this.cork.step(this, dt);
    this.edge = mix(this.edge, 0, ease(4, dt));
    this.roll = 0;
    pos.addScaledVector(vel, dt);
    const s = ground.sample(pos.x, pos.z),
      y = s.y;
    n.set(-s.gx, 1, -s.gz).normalize();
    if (pos.y > y) {
      if (Math.abs(input.pitch) < 0.1 || !this.trick) normal.lerp(n, ease(T < 0.5 ? 6 : 2, dt)).normalize();
      return;
    }
    this.#land(y);
  }
  /** The end of a flight: what counts is the speed into the slope, how soft it is, and whether the board points along the way. */
  #land(y) {
    const { pos, vel, normal, ground } = this;
    pos.y = y;
    normal.copy(n);
    const soft = this.#bed(pos.x, pos.z),
      impact = Math.max(-vel.dot(n), 0),
      fast = vel.length(),
      speed = vel.addScaledVector(n, impact).length();
    this.grounded = true;
    this.landing = null;
    this.charge = this.hold = this.push = 0;
    this.spent = this.since > 0.25; // a grab held to the snow is not the next jump
    // What counts is where the board points, not how he got it there: a shifty can undo what is missing of a spin. As much of the rest as he holds
    // across by hand is a slide he rides on in.
    if (Math.abs(this.drift) > 0.02) {
      const way = Math.atan2(vel.x, -vel.z);
      let board = wrap(2 * (this.heading + this.drift - way)) / 2; // nose or tail first is the same
      if (Math.abs(board) > 1.4 && board * this.drift < 0) board += Math.PI * Math.sign(this.drift); // right across there are two ways to say it
      const held = clamp(this.drift, Math.min(board, 0), Math.max(board, 0)),
        round = this.heading + this.drift;
      this.heading = way + board - held;
      this.heading += 2 * Math.PI * Math.round((round - this.heading) / (2 * Math.PI)); // the same turn round the compass as before
      if (held !== this.drift) this.driftV = 0;
      this.drift = this.driftTo = held;
      this.slip = clamp(this.skew + held, -SHIFTY, SHIFTY);
    }
    if (vel.dot(this.forward(f)) < 0) {
      this.heading += Math.PI;
      this.forward(f);
    } // landing switch is fine
    const across = speed > 3 ? vel.dot(right.crossVectors(f, n)) / speed : 0,
      off = Math.abs(across),
      tip = Math.abs(wrap(this.flip)),
      g = 1 + (impact * impact) / (2 * G * (LEGS + give(impact, Math.acos(Math.min(n.y, 1)), soft))),
      felt = g + off * off * Math.min(speed, 25) * 0.16 + ramp(tip, 0.3, 1) * 3,
      c = cost(felt),
      gone = this.strain,
      side = Math.sign(across) || Math.sign(this.spinRate) || 1,
      done = {
        impact,
        g,
        off,
        soft,
        speed,
        air: this.air,
        spin: this.spin,
        flips: Math.round(this.flip / (2 * Math.PI)),
        cost: c,
      };
    this.load = 1 + Math.min(impact / 6, 2);
    this.g = Math.max(this.g, Math.min(felt, 8) * 0.8);
    this.flip = this.flipRate = this.grab = 0;
    this.tilt.identity();
    this.cork.clear();
    this.grabKind = '';
    this.trick = false;
    const cause =
      tip > 1.15
        ? 'flip'
        : g > THROWN || (gone > 0.72 && c > 0.2 && gone + c > 1)
          ? 'landing'
          : off > 0.93 && speed > 12
            ? 'edge'
            : '';
    if (cause) {
      this.fall(cause, Math.max(speed, fast * 0.6), {
        point: pos,
        normal: n,
        force: 80 * impact,
        speed: impact,
        part: cause === 'flip' ? 'back' : 'board',
        material: soft > 0.5 ? 'powder' : 'piste',
      });
      return;
    }
    this.shock(felt, side);
    vel.multiplyScalar(1 - 0.25 * off);
    const slid = Math.sin(this.drift) ** 2;
    if (slid > 1e-3) {
      vel.multiplyScalar(1 - 0.12 * slid);
      const sloppy = ramp(Math.abs(this.drift), 1.0, 1.4) * ramp(speed, 9, 20);
      if (0.6 * sloppy > this.stumble) {
        this.stumble = 0.6 * sloppy;
        this.stumbleSide = Math.sign(this.drift);
      }
    }
    done.saved = this.stumble > 0.35;
    this.onLand?.(done);
  }
}
