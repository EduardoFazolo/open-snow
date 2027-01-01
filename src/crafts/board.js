// A snowboard: a point on the real surface and a board that only slides freely along its length. Turning comes from the edge, never from a steering speed laid on directly.
// A craft (docs/SPORTS.md) says in `steer` what its edges do to him: it adds to `a` (m/s2; the pull of the slope is in it already), turns `r.heading` and gives back how fast it turns him, in rad/s. Jumping, flying, landing and the ground
// itself are the rider's own (src/rider.js) and the same for every craft.
import { Vector3 } from 'three';
import { G, clamp, ease, mix, ramp, wrap } from './sums.js';
const SIDECUT = 7.5,
  FLOW = 0.88,
  MAX_EDGE = 1.08,
  ACROSS = 1.31, // 75 degrees: as far as the second stick swings the board on snow
  STOP = 1.4, // ... pulled down, to brake
  SHIFTY = 1.57; // the furthest it ever points off his way
const f = new Vector3(), right = new Vector3();
const DRAWN = [{ shape: 'board', drawn: true, press: 1 }];
export const board = {
  name: 'board',
  /** What of it cuts the snow (src/wobble/shapes.js). A board lies in its trail as it is drawn. */
  contacts: () => DRAWN,
  catches: 0.93, // landing further across than this at speed, its edge catches
  /** dt: seconds. a: what speeds him up, added to. */
  steer(r, dt, a) {
    // What lies under him, in numbers (src/surface/): how it glides, what an edge finds to hold on to, how packed it is. New snow makes a run soft, ice lets the edge go sooner, stone grinds.
    const { under: lies, vel, normal, input } = r, ice = (r.icy = lies.ice), groomed = lies.firm,
      ctl = r.crash > 0 ? 0 : 1,
      sure = 1 - 0.45 * r.stumble;
    r.forward(f);
    right.crossVectors(f, normal);
    const speed = vel.length(),
      slide = clamp(input.slide || 0, -1, 1) * ctl,
      stop = Math.min(input.slideBrake || 0, 1) * ctl,
      chosen = Math.max(Math.abs(slide), stop), // how much he slides because he wants to
      press0 = Math.max(input.brake * ctl, stop * (1 - ramp(speed, 1.5, 5))); // the last metres are an ordinary stop, or the board would turn downhill again
    // Tilted snow and the way to the bottom of it: needed for the edge he brakes on, and below.
    const tilt = Math.hypot(normal.x, normal.z),
      off = wrap(Math.atan2(normal.x, -normal.z) - r.heading),
      hill = ramp(tilt, 0.03, 0.14);
    if (stop < 0.05) r.driftSide = 0;
    else if (!r.driftSide)
      // As he slides already, else as he leans, else with the nose uphill: the edge that bites is then the upper one.
      r.driftSide =
        Math.sign(
          Math.abs(slide) > 0.2 ? slide : Math.abs(r.drift) > 0.1 ? r.drift : Math.abs(r.edge) > 0.08 ? r.edge : Math.abs(off) > 0.1 ? -off * hill : 0,
        ) || r.slipSide;
    r.swing(mix(slide * ACROSS, r.driftSide * STOP, stop) * Math.min(speed / 1.5, 1), 8.5, 0.66, dt);
    const drift = r.drift,
      across = Math.abs(Math.sin(drift)),
      plough = across * across * across; // a few degrees cost nothing, 45 a third, 75 nearly all of it
    // Nothing slows him but the hill, the air and himself: with no key held he stands up in the wind and lets it run.
    r.bites = mix(r.bites, press0, ease(press0 > r.bites ? 5 : 9, dt));
    // Going straight he folds up small against the wind, a turn opens him again.
    r.low = mix(r.low, input.tuck * ctl * (1 - 0.85 * Math.abs(input.steer)) * (input.jump ? 0.6 : 1), ease(2.2, dt));
    const brake = r.bites * ctl,
      along = vel.dot(f),
      side = vel.dot(right);
    // Rolling from edge to edge takes time, and a body at speed has weight: it answers at once and arrives half a second later.
    // Coming out of a pressed turn, the board throws him back up and across.
    {
      const goal = input.steer * MAX_EDGE * ctl * sure,
        x = r.edge - goal,
        back = x * r.edge > 0 ? clamp(r.g - 1, 0, 1.4) * 0.16 : 0,
        w = mix(10.5, 6.4, ramp(speed, 3, 15)) * (1 + back + 0.08 * r.flow),
        v = r.roll + w * x,
        k = Math.exp(-w * dt);
      r.edge = goal + (x + v * dt) * k;
      r.roll = (r.roll - w * v * dt) * k;
    }
    // A held turn ends in a traverse, never in a climb that kills the ride. Letting go lets the nose fall back downhill.
    const climb = input.steer * off < 0 ? 1 - 0.94 * hill * ramp(Math.abs(off), 1.0, 1.62) : 1;
    // A tilted sidecut bends into an arc; grip caps how tight that arc can be.
    const press = Math.max(G * normal.y, 0.5) * Math.min(r.load, 3);
    const grip = press * lies.hold * (0.62 + 0.85 * Math.abs(Math.sin(r.edge)));
    // Nose into the turn: tighter, and sliding. Nose out of it: the board pushes against the turn and holds a wide line.
    const into0 = Math.sin(drift) * Math.sign(r.edge) * ramp(Math.abs(r.edge), 0, 0.25),
      bent = 1 + (into0 > 0 ? 0.75 : 0.85) * into0;
    const limit = (grip * (1 + 0.3 * Math.max(into0, 0))) / Math.max(Math.abs(along), 2);
    const wants = (along * Math.sin(r.edge)) / (SIDECUT * Math.max(Math.cos(r.edge), 0.35)),
      slick = clamp((1.1 - lies.hold) / 0.5, 0, 1); // ice, stone, tar: what asks for too much there slides out, tail first, and scrapes
    r.wash = mix(r.wash, slick * ctl * ramp(Math.abs(wants) / limit, 0.95, 1.7), ease(8, dt));
    const carve = clamp(wants, -limit * (1 + 0.35 * r.wash), limit * (1 + 0.35 * r.wash)) * bent;
    const pivot = input.steer * ctl * 1.5 * Math.exp(-Math.abs(along) / 5); // shuffle round when slow
    const fall = // sliding he keeps the way he has
      off * 0.62 * Math.min(tilt / 0.35, 1) * hill * (1 - Math.min(Math.abs(input.steer) * 3, 1)) * ctl * Math.min(speed / 5, 1) * (1 - ramp(Math.max(chosen, across), 0, 0.25));
    r.heading +=
      ((carve + pivot) * climb + fall + press0 * (r.edge < -0.05 ? -1 : 1) * 0.6 * Math.exp(-Math.abs(along) / 9)) * dt;

    const hold = grip * (1 - 0.35 * brake) * (1 + 0.3 * Math.max(into0, 0));
    const bite = clamp(side / Math.max(dt, 0.065), -hold, hold);
    a.addScaledVector(right, -bite); // the edge scrubs sideways slip, biting over a few hundredths of a second
    // A clean turn bends the path without eating the speed: most of what the edge takes sideways comes back along the board.
    if (ctl)
      a.addScaledVector(
        f,
        ((mix(FLOW, 0.97, r.flow) * (1 - brake) * (1 - 0.5 * across * across) * Math.abs(bite * side)) / Math.max(Math.abs(along), 1.5)) *
          (along < 0 ? -1 : 1),
      );
    if (speed > 0.02) {
      const steep = Math.sqrt(1 - normal.y * normal.y) / normal.y,
        // A hard stop takes some 4 m/s2 off him on any slope he can stand on, about what a good rider manages: 50 m from 72 km/h (chosen by feel and by what edges can hold, there are no films of it). A little more in deep snow, less on ice, and the heap before the board helps.
        holds = (Math.min(steep, 1.05) + mix(0.38, 0.25, groomed) + 0.6 * Math.min(r.heap, 0.2)) * (1 - 0.3 * ice),
        mu = ctl
          ? lies.glide +
            (0.012 + 0.03 * ramp(speed, 12, 30)) * Math.abs(Math.sin(r.edge)) * (1 - 0.7 * r.flow) +
            holds * brake
          : 0.55, // a sideways edge bites as hard as the slope asks
        // The same edge, turned by hand: hard snow lets it run on, deep snow takes hold of it.
        slid = plough * holds * (1 - brake);
      const drag =
        (mu + slid + 0.03 * r.wash) * press +
        // Air, for 80 kg: standing in the wind or folded into it. Deep snow has to be pushed aside as well. Nothing else holds him back.
        (mix(0.0042, 0.0023, r.low) + 0.0012 * (1 - groomed)) * speed * speed +
        (1 - groomed) * 0.01 * speed +
        // A board across the way ploughs. The faster, the more snow it has to throw.
        Math.max(brake, plough) * mix(0.0035, 0.0012, groomed) * speed * speed;
      a.addScaledVector(vel, -Math.min(drag, speed / dt) / speed);
    }
    if (input.tuck > 0.05 && ctl && speed < 2.6) a.addScaledVector(f, 1.9 * (1 - speed / 2.6) + clamp(G * f.y, 0, 1.2) + 0.6);
    // What he scrapes off he shoves before him, until it runs over the top and round both ends of the board. Once the board points along again it stays where it lies.
    {
      const lies = Math.abs(Math.sin(r.slip)) * ctl, across = ramp(lies, 0.45, 0.9), full = mix(0.17, 0.085, groomed) * (1 - 0.7 * ice);
      r.heap += (across * full - r.heap) * (1 - Math.exp(-(across * full > r.heap ? (speed * dt) / mix(2.2, 3.4, groomed) : 7 * dt * (1 - across))));
    }
    r.skid = mix(r.skid, clamp(Math.abs(side) / 4 + Math.max(brake, across * Math.sqrt(across)) * Math.min(speed / 6, 1) + 0.5 * r.wash, 0, 1), ease(12, dt));
    if (brake < 0.05 && Math.abs(r.edge) > 0.08) r.slipSide = Math.sign(r.edge);
    if (across > 0.15) r.slipSide = Math.sign(drift);
    r.skew = mix(r.skew, brake * Math.min(speed / 3, 1) * 1.22 * r.slipSide * (1 - ramp(across, 0, 0.9)), ease(9, dt));
    r.slip = clamp(r.skew + drift, -SHIFTY, SHIFTY);
    // Right across the way at high speed every lump takes hold of the edge: it wears him and makes him wobble, it does not throw him.
    if (across > 0.8) {
      const caught = ramp(across, 0.8, 0.96) * ramp(speed, 15, 27) * clamp(Math.abs(r.load - 1) * 1.6 - 0.25 + 0.5 * (1 - groomed), 0, 1);
      if (caught > 0.02) {
        if (!r.stumble) r.stumbleSide = Math.sign(drift);
        r.stumble = Math.min(Math.max(r.stumble, Math.min(r.stumble + 2.2 * caught * dt, 0.7)), 0.96);
        r.strain = Math.max(r.strain, Math.min(r.strain + 0.12 * caught * dt, 0.6));
      }
    }
    return carve;
  },
};
