// Riding, braking, popping, flying, grabbing, landing: where a snowboarder would like the body to be. Only wishes; the carrier does the moving.
// Written for a rider going nose first. Riding switch is the same body seen in a mirror.
import { Vector3, Quaternion, MathUtils, Matrix4 } from 'three';
import { AT, SIZE, STANCE } from './skeleton.js';
import { basis, chestAt, clamp } from './carrier.js';
import { spring, balance } from '../body.js';

const { smoothstep: smooth, lerp } = MathUtils, { sin, cos, abs, max, min, sqrt, sign, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const pool = Array.from({ length: 24 }, () => new Quaternion());
let used = 0;
const turn = (axis, angle) => pool[(used = (used + 1) % 24)].setFromAxisAngle(axis, angle);
const put = (out, p, q, x, y, z) => out.set(x, y, z).applyQuaternion(q).add(p);
const v = new Vector3(), u = new Vector3(), pivot = new Vector3(), mid = new Vector3(), trunk = new Vector3(), gaze = new Vector3(), up = new Vector3(), chestP = new Vector3(), elbow = new Vector3();
const trunkTo = new Vector3(), sky = new Vector3();
const lean = new Quaternion(), half = new Quaternion(), relq = new Quaternion(), tip = new Quaternion(), back = new Quaternion(), own = new Quaternion(), ONE = new Quaternion(), ease = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Where a hand takes the board: hand (0 front, 1 rear), place on the deck, how the board is shown, how the body folds.
 *  `style` is what it becomes while he holds on, all in the frame he flies in (+x toes, +y up, +z tail): roll, yaw and nose of the board, hips over the ankles,
 *  where the trunk points, how far the chest turns to the nose (+), and where the free arm goes from its shoulder. */
export const GRABS = {
  indy: { hand: 1, at: [0.15, 0.075], yaw: -0.4, nose: 0.2, bend: 0.12, style: { roll: 0.42, yaw: -0.12, nose: -0.12, hips: [-0.16, 0.34, 0.02], trunk: [0.72, 0.68, 0.02], twist: 0.12, arm: [-0.16, 0.12, -0.4] } },
  mute: { hand: 0, at: [0.15, -0.075], yaw: 0.35, nose: 0.05, bend: 0.16, style: { roll: 0.3, yaw: 0.35, nose: 0.1, hips: [-0.12, 0.34, 0.02], trunk: [0.7, 0.7, 0.05], twist: -0.3, arm: [-0.2, 0.1, 0.38] } },
  melon: { hand: 0, at: [-0.15, -0.06], yaw: -0.45, nose: 0.16, bend: 0.02, style: { roll: -1.05, yaw: -0.1, nose: 0.1, hips: [0.3, 0.16, 0.04], trunk: [-0.05, 0.97, -0.12], twist: 0.1, arm: [-0.06, 0.04, 0.4] } },
  stale: { hand: 1, at: [-0.15, 0.09], yaw: 0.4, nose: 0.02, bend: 0.06, style: { roll: -0.6, yaw: 0.2, nose: 0, hips: [0.2, 0.24, -0.02], trunk: [0.25, 0.9, 0.25], twist: 0.25, arm: [0.1, 0.03, -0.4] } },
  nose: { hand: 0, at: [0.05, -0.74], yaw: 0, nose: 0.34, bend: 0.2, style: { roll: 0, yaw: 0.1, nose: 0.3, hips: [-0.02, 0.4, -0.12], trunk: [0.42, 0.78, -0.42], twist: -0.1, arm: [-0.16, 0.1, 0.39] } },
  tail: { hand: 1, at: [0.05, 0.74], yaw: 0, nose: -0.2, bend: 0.1, style: { roll: 0, yaw: -0.1, nose: -0.36, hips: [-0.02, 0.42, 0.14], trunk: [0.35, 0.8, 0.42], twist: 0.1, arm: [-0.08, 0.1, -0.41] } },
};
GRABS.stalefish = GRABS.stale;

/** Turns a part of the body until its own up points along `to`, by a share of the way. */
const upright = (q, to, share) => q.premultiply(own.setFromUnitVectors(up.copy(Y).applyQuaternion(q), gaze.copy(to).normalize()).slerp(ONE, 1 - share));

/** name, how far, seconds between changes, how fast it moves over */
const HABITS = [
  { name: 'knees', size: 0.2, from: 3, to: 11, pull: 1.6 },
  { name: 'weight', size: 0.075, from: 2.5, to: 9, pull: 1.5 },
  { name: 'back', size: 0.15, from: 4, to: 13, pull: 1.3 },
  { name: 'twist', size: 0.2, from: 3, to: 10, pull: 1.5 },
  { name: 'arm0', size: 0.12, from: 2, to: 8, pull: 2.2 },
  { name: 'arm1', size: 0.12, from: 2.4, to: 9, pull: 2.1 },
];
/** The same dice for everybody, never in a round. */
const chance = n => {
  const x = sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export class Ride {
  /** The work of staying upright. Legs (a) and balance (b) are two weights on springs, a little underdamped as a body is. Nothing moves them but
   *  the ride: the small unevenness of this very spot of snow, met as fast as he goes, the changing load, and the sideways push of the edge. */
  work(r, s, speed, dt) {
    const { x, z } = r.pos, L = this.life, rough = s.air ? 0 : min(speed / 13, 1.15) * (0.5 + 0.35 * s.firm + 0.6 * (r.skid || 0));
    const legs = 0.55 * sin(0.61 * x + 0.43 * z + 1.3 * sin(0.17 * z)) + 0.3 * sin(1.27 * z - 0.94 * x + 1.1) + 0.2 * sin(2.6 * x + 2.1 * z),
      side = 0.55 * sin(0.37 * z - 0.52 * x + 1.1 * sin(0.13 * x)) + 0.35 * sin(0.98 * x + 0.77 * z + 2);
    const load = r.g ?? r.load, push = clamp((this.force ?? 0) / 9.81, -1.5, 1.5);
    this.load = lerp(this.load ?? load, load, ease(2.2, dt));
    this.pushed = lerp(this.pushed ?? push, push, ease(2.2, dt));
    const goA = clamp(0.75 * rough * legs + (s.air ? 0 : 1.1 * (load - this.load)), -1.3, 1.3), goB = clamp(0.75 * rough * side + (s.air ? 0 : 1.3 * (push - this.pushed)), -1.3, 1.3);
    const n = max(1, Math.ceil(dt * 90)), h = dt / n;
    for (let i = 0; i < n; i++) {
      L.va += ((goA - L.a) * 64 - 2 * 0.42 * 8 * L.va) * h;
      L.vb += ((goB - L.b) * 27 - 2 * 0.36 * 5.2 * L.vb) * h;
      L.a = clamp(L.a + L.va * h, -1.6, 1.6);
      L.b = clamp(L.b + L.vb * h, -1.6, 1.6);
    }
    return L;
  }
  /** What nobody decides: a little more or less knee, the weight on one foot, an arm that hangs differently, a look at the valley. Each of them
   *  changes when it likes, seconds apart, and moves over slowly. Between turns he lets go: shoulders drop, legs get longer. */
  habits(r, s, speed, dt) {
    const H = this.habit, near = abs(this.edge), quiet = s.air || near > 0.35 || (r.g ?? 1) > 1.45 || r.charge > 0.05 || r.input.brake > 0.1 ? 0 : 1;
    H.ease += (quiet * smooth(speed, 2, 7) - H.ease) * ease(quiet ? 1.1 : 6, dt);
    for (const k of HABITS) {
      const o = H[k.name];
      if ((o.next -= dt) < 0) {
        o.next = k.from + (k.to - k.from) * chance(++H.count) ** 1.6;
        // Often he goes back to about the middle, sometimes far out.
        o.goal = (chance(++H.count) - 0.5) * 2 * k.size * (chance(++H.count) < 0.35 ? 0.25 : 1);
      }
      o.v += ((o.goal - o.x) * k.pull * k.pull - 2 * k.pull * o.v) * min(dt, 0.05);
      o.x += o.v * min(dt, 0.05);
    }
    // A look aside takes a second, only when the snow leaves him time for it.
    if ((H.wait -= dt * (0.35 + 0.65 * H.ease)) < 0) {
      H.wait = 2.5 + 7.5 * chance(++H.count);
      H.long = 0.7 + 1.3 * chance(++H.count);
      H.to = (chance(++H.count) < 0.68 ? 1 : -1) * (0.3 + 0.45 * chance(++H.count)); // mostly out over his toes, where the valley is
    }
    H.long -= dt;
    const look = H.long > 0 ? H.to * H.ease : 0;
    H.lookV += ((look - H.look) * 30 - 11 * H.lookV) * min(dt, 0.04);
    H.look += H.lookV * min(dt, 0.04);
    return H;
  }
  /** One blow goes through the body as a wave: the legs give at once, the chest folds over them a moment later, the hands sweep down last.
   *  Two weights on soft springs, each hanging on the one before it. */
  follow(give, dt) {
    const F = this.wave, n = max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      F.cv += ((give - F.c) * 150 - 11 * F.cv) * h;
      F.c += F.cv * h;
      F.hv += ((F.c - F.h) * 90 - 7.5 * F.hv) * h;
      F.h += F.hv * h;
    }
    return F;
  }
  /** Arms are weights that hang from the shoulders: a bump and the body tipping over reach the hands a moment later, swing through a little and die
   *  away, each arm at its own pace. Nothing moves them but the ride, so it never repeats. `up` with the load, `to` with the lean. */
  swing(life, bank, dt) {
    const rate = clamp((bank - (this.leaned ?? bank)) / max(dt, 1e-3), -4, 4), n = max(1, Math.ceil(dt * 90)), h = dt / n;
    this.leaned = bank;
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], f = i ? 6.1 : 7.4, up = i ? life.a - 0.5 * life.b : 0.7 * life.a + 0.6 * life.b, to = clamp(0.3 * rate, -0.7, 0.7) + (i ? 0.8 : -0.7) * life.b;
      for (let j = 0; j < n; j++) {
        A.uv += ((up - A.u) * f * f - 2 * 0.38 * f * A.uv) * h;
        A.tv += ((to - A.t) * 0.6 * f * f - 2 * 0.34 * f * A.tv) * h;
        A.u = clamp(A.u + A.uv * h, -1.4, 1.4);
        A.t = clamp(A.t + A.tv * h, -1.4, 1.4);
      }
    }
    return this.arms;
  }
  arms = [0, 1].map(() => ({ u: 0, uv: 0, t: 0, tv: 0 }));
  wave = { c: 0, cv: 0, h: 0, hv: 0 };
  habit = { count: 7, ease: 0, wait: 5, long: 0, to: 0, look: 0, lookV: 0, ...Object.fromEntries(HABITS.map(k => [k.name, { x: 0, v: 0, goal: 0, next: 1.5 }])) };
  life = { a: 0, b: 0, va: 0, vb: 0 };
  soft = 0;
  level = 1;
  edge = 0;
  press = 0;
  rolling = 0;
  shift = 0;
  swingBy = 0;
  fore = 0;
  wait = 0;
  /** Fill the wish. s: rider seen in the frame, prepared by the figure (see Figure.update). */
  wish(w, r, s, dt, time) {
    const { side, speed, air } = s, m = this;
    const wind = min(speed / 23, 1), steer = spring(m, 'steer', r.input.steer, 16, dt) * side, // a key is pressed at once, a body answers within a tenth of a second
      slip = (r.slip || 0) * side;
    if (!s.held) m.edge = lerp(m.edge, r.edge * side * min(speed / 9, 1), ease(14, dt));
    const { edge, pressure, brake, bank, lead, transfer, correction } = balance(m, r, s, dt, time, speed, steer, slip);
    const e = abs(edge), heel = max(0, -bank), toe = max(0, bank), onToes = max(smooth(bank, 0.03, 0.5), 0.9 * max(0, edge)) * (1 - brake), onHeels = max(smooth(-bank, 0.03, 0.5), 0.9 * max(0, -edge)) * (1 - brake), felt = r.g ?? r.load, load = clamp(felt - 1, -0.7, 1.6);
    const stumble = max(r.stumble || 0, s.shaken), throwSide = (r.stumbleSide ?? s.shakenSide) * side, tired = r.strain || 0;
    const chill = smooth(speed, 1.5, 9);
    // Seen with his own eyes he opens to the way he goes, and his hands come up into the lower edge of the picture. From behind: nothing.
    const eyes = s.first || m.eyes ? (m.eyes = abs((s.first ? 1 : 0) - (m.eyes ?? 0)) < 1e-3 ? +!!s.first : lerp(m.eyes ?? 0, s.first ? 1 : 0, ease(4, dt))) : 0;
    // The arms of a flight come and go like everything else on him: up from the edge within a quarter of a second, down with the knees after it.
    m.aloft = lerp(m.aloft ?? 0, air ? 1 : 0, ease(air ? 11 : 7, dt));
    // The second stick. shift: board and hips turned under the shoulders in the air. slide: how far the board lies across because he wants it so. push: nose (1) or tail (-1) out.
    const by = (r.drift || 0) * side, shift = (m.shift = by || m.shift ? lerp(m.shift, air ? by : 0, ease(16, dt)) : 0), slide = air ? 0 : sin(min(abs(by), PI / 2)), push = r.tweak || 0;
    // The arms swing against the board, a moment after it: that is where the turn comes from.
    const swingBy = by || m.swingBy ? (m.swingBy = lerp(m.swingBy, by, ease(7, dt))) : 0, against = clamp(by - swingBy, -0.9, 0.9);

    // ---- in the air: 0 on the snow, 1 flying; `reach` stretches the legs for the snow
    const closing = -r.vel.dot(r.normal), height = s.height, fall = 9.81 * max(r.normal.y, 0.3), soon = r.landing ? r.landing.time : air ? (sqrt(max(0, closing * closing + 2 * fall * height)) - closing) / fall : 9; // the arc of the flight tells when the snow comes
    const reach = air ? 1 - smooth(soon, 0.08, 0.36) : 0, up1 = air ? smooth(r.air, 0.03, 0.2) : 0;
    const kind = GRABS[r.grabKind] ?? GRABS.indy, wants = r.grab !== undefined ? r.grab : air ? smooth(r.air, 0.3, 0.5) : 0;
    const grab = air ? wants * smooth(soon, 0.24, 0.5) * smooth(r.air, 0.12, 0.3) : 0;
    // Held on, a grab becomes a style of its own: the longer the flight, the further he takes it. Before the snow comes he lets go of it all.
    const st = kind.style, poke = spring(m, 'poke', grab > 0.5 ? smooth(soon, 0.34, 0.62) : 0, grab > 0.5 ? 6.5 : 9, dt);
    const spinning = air ? clamp(r.spinRate * side * 0.22, -1, 1) : 0, flipping = air ? clamp(abs(r.flipRate) / 5, 0, 1) : 0;
    const pop = air ? (m.coil || 0) * (1 - smooth(r.air, 0.09, 0.31)) : 0, gone = !air && r.push && m.coil > 0.01 ? clamp(1 - r.charge / m.coil, 0, 1) : 0, shove = gone * (2 - gone); // the push-off: fast at the start
    if (!air) m.coil = r.push ? max(m.coil || 0, r.charge) : r.charge;

    const after = this.follow(air ? 0 : clamp(-s.give, -0.08, 0.36), dt), hit = clamp(after.c, -0.1, 0.4), sweep = clamp(after.h, -0.1, 0.4);
    // Only the blow of a landing folds the chest over the knees. In a hard turn over a dip the legs take it, and the chest stays where it is.
    const landed = hit * (1 - smooth(s.since ?? 9, 0.35, 0.8));
    m.level = lerp(m.level, air ? 0 : smooth(s.since ?? 9, 0.5, 1.2), ease(9, dt));
    // Where he is in the flight, 0 leaving, 1 landing. In the air nothing holds a pose: the knees come up to the top of the arc and open again.
    const flown = air ? r.air / max(r.air + min(soon, 3), 0.05) : 0, arc = air ? sin(PI * clamp(flown, 0, 1)) : 0, long3 = air ? smooth(r.air + soon, 0.25, 0.8) : 0;
    // Through a held turn the legs sink deeper towards its middle and push out of it again.
    const held = abs(m.edge) > 0.4 && !air ? (m.held ?? 0) + dt : 0;
    m.held = held;
    m.press = lerp(m.press, held ? 0.15 * sin(min(held * 1.9, PI * 1.25)) : 0, ease(7, dt));
    // From edge to edge: the board rolls under a body that stays low. `cross` is 1 in the light moment in the middle.
    const rolls = air ? 0 : smooth(abs(r.roll || 0) * min(speed / 9, 1), 0.8, 3.2) * (1 - brake);
    m.rolling = lerp(m.rolling, rolls, ease(rolls > m.rolling ? 16 : 3, dt));
    // Off the toes it begins the moment the board leaves its edge, not only when it lies flat: later he would stand up first and then sink.
    m.leaving = lerp(m.leaving ?? 0, bank > 0 && (r.roll || 0) * side < 0 ? rolls : 0, ease(6, dt));
    const cross = m.rolling * (1 - smooth(abs(bank), lerp(0.1, 0.4, m.leaving), lerp(0.45, 1, m.leaving)));
    // A turn that throws him hard outwards is laid down: he drops deep into it, and out of it he rises tall, before he falls into the next one.
    const lie = air ? 0 : smooth(abs(bank), 0.3, 0.62) * smooth(speed, 6, 12) * (1 - brake) * (1 - min(1, 2 * r.charge)) * (1 - slide) * (1 - min(1, stumble));
    const laid = spring(m, 'laid', lie, lie > (m.channels.laid?.value ?? 0) ? 9 : 7, dt), tl = laid * smooth(bank, 0.05, 0.4), hl = laid * smooth(-bank, 0.05, 0.4);
    m.deep = max(laid, (m.deep ?? 0) - 1.1 * dt);
    // So far down that the snow is within his reach he gives in to it: the chest leans on into the turn, and his hand goes down and drags through it.
    const dip = spring(m, 'dip', laid * smooth(abs(bank), 0.4, 0.62) * (1 - smooth(m.over ?? 9, 0.8, 1.1)), 7, dt);
    // In every firm turn on his heels, slow ones too, the arms open: from behind, hands before the belly hide behind the elbows. Across a steep bank he leans with the hill: there only the edge tells.
    const spread = air ? 0 : max(hl, 0.85 * max(smooth(-bank, 0.18, 0.5), smooth(-edge, 0.05, 0.5)) * smooth(speed, 2, 6) * (1 - brake) * (1 - slide) * (1 - min(1, stumble)) * (1 - min(1, 2 * r.charge)));
    const off = bank * (r.roll || 0) * side < 0 ? rolls : 0, low = spring(m, 'low', lerp(0.18, bank > 0 ? 0.98 : 1.02, smooth(abs(bank), 0.25, 0.6) * (1 - off)), 8.5, dt); // he begins to rise as the board leaves its edge
    // Weight on the front foot to start a turn, on the rear one to finish it.
    const into = !air && held ? smooth(held, 0.45, 1.5) : 0;
    m.fore = lerp(m.fore, air || brake > 0.3 ? 0 : min(speed / 9, 1) * (held || m.rolling > 0.2 ? lerp(1, -0.55, into) : 0.2), ease(5, dt));

    m.wait = !air && r.charge > 0.5 ? m.wait + dt : 0;
    // ---- how low. The snow's own bumps and the landing come in through `give`: the body keeps moving while the board is stopped.
    const alive = this.work(r, s, speed, dt), pulse = alive.a + 0.5 * alive.b, mine = this.habits(r, s, speed, dt), rest = mine.ease * (1 - (r.low ?? 0)), loose = chill * (air ? 0.3 : 1) * (1 - 0.5 * pressure);
    const unload = max(smooth(abs(transfer), 0.5, 1.2) * (1 - brake), 0) * smooth(speed, 1, 5) * (air ? 0 : 1);
    let c = air
      ? lerp(lerp(0.06, 0.42 + 0.56 * arc * long3 + 0.05 * flipping + 0.42 * grab + 0.04 * sin(time * 3.7), smooth(r.air, 0.12, 0.34)), 0.24, reach)
      : 0.2 + 0.18 * chill + 0.09 * wind + 0.12 * r.input.tuck * chill + 0.4 * r.charge + 0.2 * pressure + 0.12 * brake + 0.2 * (r.compress ?? max(load, 0) * 0.6) -
        0.3 * unload * (1 - min(speed / 7, 1)) + m.press * (1 - 0.6 * onToes) + 0.1 * tired + 0.42 * stumble + (0.012 + 0.02 * pressure) * pulse * chill;
    // On the toes knees and hips are pushed into the turn over the edge.
    if (!air) c = lerp(c, 0.35 * max(c - 0.6, 0) + 0.2 + 0.16 * clamp(felt - 1, 0, 0.9) + 0.06 * r.charge, 0.95 * onToes);
    // On the heels the shins lie in the turn with the board, knees soft: sitting down deeper there only pushes the seat out.
    if (!air) c = lerp(c, 0.32 + 0.35 * max(c - 0.5, -0.2), 0.9 * onHeels * (1 - 0.7 * r.charge));
    // From edge to edge he stays low: the legs fold and let the board through under him, then they push it out to the other side.
    if (!air) c = lerp(c, max(c, 0.7), cross * (1 - r.charge));
    if (!air) c = lerp(c, low, smooth(m.deep, 0, 0.7) * (1 - r.charge) * (1 - brake));
    // Waiting low for the jump he keeps sinking and bouncing a little, ready to go.
    if (!air) c += r.charge * (0.07 * sin(time * 6.1 + sin(time * 2.3)) + 0.1 * smooth(m.wait, 0.1, 0.9)) * (1 - shove) * (1 - 0.8 * onToes);
    // A held turn is never a pose: he sinks into it, rides it out and rises again, whichever edge he is on.
    if (!air) c += 0.95 * m.press * max(onToes, onHeels) * (1 - r.charge);
    // Sliding he sits down over the edge and lets the board work under him.
    if (slide) c += 0.13 * slide * slide * chill * (1 - r.charge);
    if (shift || push) c += (0.1 * abs(shift) + 0.12 * abs(push) * (1 - grab)) * up1 * (1 - reach);
    c = lerp(c, 0.02, 0.9 * shove);
    // Coming down, the long legs of the flight are where the bend begins; how far it goes is what the hips still fall.
    if (air) m.flown = c;
    else if ((s.since ?? 9) < 0.3) c = lerp(min(m.flown ?? c, c), c, smooth(s.since, 0, 0.3));
    c = clamp(c - s.give * lerp(lerp(2.35, 1.5, onHeels), 1.25, s.soft ?? 0) * (1 - shove) * (1 - 0.75 * reach), 0.02, 1.25); // reaching for the snow the knees stay soft
    // Nobody rides like a statue: the legs never stop working, and standing still is shifting weight and looking around.
    const calm = 1 - chill;
    if (!air) c = clamp(c + chill * (1 - 0.5 * onToes) * (0.1 * alive.a + 0.04 * alive.b * (0.5 + pressure)) + calm * (0.08 * sin(time * 0.83 + sin(time * 0.31)) + 0.025 * sin(time * 2.1)), 0.02, 1.25);
    // The bend he rests in: longer legs when nothing presses, lower where it is steep and hard, and never quite the same for long.
    if (!air) c = clamp(c + loose * (mine.knees.x * (1 - 0.6 * onToes) - 0.09 * rest + 0.1 * s.firm * smooth(1 - r.normal.y, 0.03, 0.14)) * (1 - r.charge), 0.02, 1.25);
    // Just up from the snow he rides away low and only then grows tall.
    c = clamp(c + 0.5 * (s.crouch ?? 0) * (air ? 0 : 1), 0.02, 1.25);
    // Out of breath after a fall: deep breaths, hands low, bent over the knees for a while.
    const puff = s.puff * calm;
    c = clamp(c + 0.14 * puff + (0.17 + 0.05 * puff * sin(time * 4.4)) * calm * (air ? 0 : 1), 0.02, 1.25); // soft knees, also when nothing happens
    const breath = sin(time * 1.85) * (0.007 - 0.003 * wind) + 0.022 * s.puff * sin(time * 4.4);
    const legsLate = air ? clamp(c - spring(m, 'legs', c, 9, dt), -0.5, 0.5) : (spring(m, 'legs', c, 9, dt), 0); // drawn-up legs take the arms along, a few pictures later
    // Arms and shoulders arrive a moment after the body has changed sides.
    const late = clamp(bank - spring(m, 'late', bank, 6, dt), -0.7, 0.7), lateSpin = clamp(spinning - spring(m, 'lateSpin', spinning, 6, dt), -0.8, 0.8);

    // ---- the board: rolled by the feet, seated in its own groove, in the air drawn up under a body that keeps its flight
    const roll = clamp(bank * 0.68 + edge * (edge > 0 ? 0.22 : 0.16) + 0.12 * brake * sign(edge), -0.86 - 0.14 * laid, 0.84 + 0.16 * laid);
    const chatter = chill * (air ? 0 : 1) * (0.006 * sin(time * 57) + 0.004 * sin(time * 83 + sin(time * 11))) * (0.4 + s.firm);
    const left = air ? smooth(r.air, 0, 0.12) : 0; // leaving the snow the board comes off its edge and out of its groove, not in one blink
    const tilt = -roll * (1 - 0.6 * left) + chatter - 0.1 * throwSide * stumble * sin(time * 9) + 0.02 * stumble * pulse;
    m.soft = lerp(m.soft, s.powder, ease(6, dt));
    const seat = (1 - left) * (0.012 * cos(tilt) + 0.013 + (s.sink == null ? m.soft * (0.02 + 0.085 * smooth(speed, 1, 6) + 0.05 * e - 0.035 * wind) : 0.92 * s.sink)); // standing still the deck shows
    const bend = 0.34 + 1.42 * c, legs = sqrt(max(0.1, SIZE.thigh ** 2 + SIZE.shin ** 2 + 2 * SIZE.thigh * SIZE.shin * cos(bend)));
    const fly = up1 * (1 - reach), draw = fly * clamp(0.79 - legs, 0, 0.5) * 0.85;
    w.board.p.set(0.05 * abs(push) * fly, 0.145 * abs(sin(tilt)) - seat + draw, -(0.15 + 0.05 * grab) * push * fly);
    const nose = spring(m, 'nose', air ? 0.16 * cos(PI * flown) * long3 * (1 - grab) : 0, 15, dt); // the nose comes up first; over the top the board tips to the landing
    w.board.q
      .setFromAxisAngle(Y, fly * (kind.yaw * grab * 0.9 * (1 + 0.5 * abs(push)) + spinning * 0.16 + 0.22 * push) + st.yaw * poke)
      .multiply(turn(X, (air ? 0 : m.soft * (0.085 + 0.05 * wind) * chill) + fly * (0.05 + kind.nose * grab) + 0.16 * pop * smooth(r.air, 0, 0.09) + nose - 0.4 * push * fly + st.nose * poke))
      .multiply(turn(Z, tilt + st.roll * poke));

    // ---- shoulders lead the turn, hips follow, board last. Chest and pelvis share the bend, so the waist never folds like a hinge.
    // At speed he faces down the line and folds along the board, not over his toes: only so the hips can stay above it on both edges.
    const facing = chill * (air ? 0.35 : 1) * (1 - brake);
    const open = 0.3 + (0.24 + 0.2 * onHeels) * facing + 0.1 * wind + 0.5 * slip * (1 - 0.3 * brake) + 0.14 * edge * (1 - brake) + spinning * 0.18 - 0.16 * shift + 0.65 * eyes * (1 - tl);
    const yaw = open + clamp(0.16 + 0.34 * facing + 0.14 * onHeels - 0.12 * onToes - 0.7 * r.charge * steer + 1.5 * lead + 0.3 * slip + 0.028 * pulse * chill + 0.05 * alive.b * chill + mine.twist.x * loose - 1.1 * m.press * clamp(m.edge * 2.5, -1, 1) + 0.09 * calm * sin(time * 0.37) + spinning * 0.52 - 0.3 * grab * (kind.hand ? 1 : -0.4), -0.5, 0.64) - 0.42 * tl - 0.4 * hl + 0.25 * onHeels * facing * m.level + 0.32 * shift - 0.25 * against + 0.2 * eyes;
    const fold = 0.2 + 0.52 * (c - onHeels * facing * max(c - 0.35, 0) * m.level) + 0.08 * heel * (1 - brake) - (0.3 + 0.1 * facing) * onToes * (1 - 1.9 * r.charge) + 0.66 * hl + (0.02 - 0.55 * facing) * onHeels * (1 - clamp(4 * landed, 0, 1)) - 0.05 * cross + 0.25 * (1 - onHeels) * hit + 0.95 * onHeels * landed + (0.9 - 0.5 * facing) * m.press * max(onToes, onHeels) - 0.1 * brake + (0.3 + 0.07 * sin(time * 4.4)) * puff + 0.22 * (s.crouch ?? 0) + 0.14 * r.charge * smooth(m.wait, 0, 0.8) + 0.035 * calm * sin(time * 1.13 + sin(time * 0.37)) + (mine.back.x - 0.07 * rest) * loose + (0.42 + kind.bend) * grab + 0.24 * flipping * sign(r.flipRate || 1) * 0.5 + 0.1 * stumble * pulse;
    const bent = lerp(fold, 0.42 + 0.25 * hit, tl); // on his toes he folds flat over the snow, no further: the rest of it is the lean
    lean.setFromAxisAngle(Z, -bank);
    const angle = bank * (bank > 0 ? 0.3 - 0.15 * tl - 0.4 * dip : (0.3 + 0.3 * facing) * (1 - 0.8 * dip)) * (1 - 0.4 * brake); // the chest stays taller than the legs: that holds the edge
    w.pelvis.copy(lean).multiply(turn(Z, angle * 0.45)).multiply(turn(Y, open)).multiply(turn(Z, -0.46 * bent)).multiply(turn(X, 0.05 * pulse * 0.3 * chill - 0.06 * grab));
    // The legs belong to the snow, the chest to the world: where the hill tilts, eyes and shoulders stay nearer to level and the waist takes up a part of it.
    // Not in the flight, and not while a landing folds him over his knees.
    trunk.copy(Y).applyQuaternion(s.calm);
    const world = m.level * facing * (1 - onToes) * (1 - shove);
    tip.setFromUnitVectors(trunk, u.copy(trunk).lerp(s.up, 0.4 * world).setX(lerp(trunk.x, s.up.x, 0.4 * world * (1 - 0.8 * onHeels))).setZ(lerp(trunk.z, s.up.z, 0.6 * world)).normalize());
    // Flying upright he keeps half of his own balance, however the board points; going over he goes over whole.
    if (poke > 0.001) trunkTo.set(...st.trunk).add(sky.copy(s.up).sub(Y).multiplyScalar(0.6 * smooth(s.up.y, 0.3, 0.8)));
    if (poke > 0.001) upright(w.pelvis.multiply(turn(Y, 0.4 * st.twist * poke)), trunkTo, 0.7 * poke);
    w.pelvis.premultiply(half.copy(ONE).slerp(tip, 0.45));
    // Hips cross the board first, the chest follows a moment later: the waist carries the turn.
    w.chest
      .copy(s.calm)
      .premultiply(tip)
      .multiply(turn(Z, -(bank - 0.75 * late)))
      .multiply(turn(Z, angle))
      .multiply(turn(X, -0.16 * onHeels * facing)) // on the heels the chest comes over the front knee
      .multiply(turn(Y, yaw))
      .multiply(turn(Z, -bent + breath * 1.6))
      .multiply(turn(X, correction + 0.05 * calm * sin(time * 0.71 + 1) + 0.2 * edge * (1 - brake) * (1 - 0.8 * onHeels * facing) - 0.3 * tl + 0.25 * late + (kind.hand ? 0.42 : -0.42) * grab + 0.5 * throwSide * stumble));
    if (poke > 0.001) upright(w.chest.multiply(turn(Y, st.twist * poke)), trunkTo, poke);

    // ---- hips: placed so that body weight stands over the edge along the force it feels, at the height the knees ask for
    const rail = clamp(-tilt * 3, -1, 1) * 0.126;
    put(pivot, w.board.p, w.board.q, rail, 0.012, 0);
    put(mid, w.board.p, w.board.q, AT.ankle.x + 0.012, AT.ankle.y, 0).sub(pivot).applyQuaternion(back.copy(lean).conjugate());
    halfway(w.pelvis, w.chest);
    chestAt(v.set(0, 0, 0), w.pelvis, half, w.chest, trunk);
    trunk.add(u.set(0.012, 0.36, 0).applyQuaternion(w.chest)).applyQuaternion(back); // weight of belly, chest, head and arms, from the hips
    const knees = 0.2 * sin(bend / 2) * 1.1, over = (0.2 * onHeels + 0.04 * onToes) * facing + clamp(-(36 * trunk.x + 22 * (0.45 * mid.x + knees)) / (45 + 22 * 0.55), -0.36, 0.2);
    const along = -0.02 - 0.12 * onHeels * facing + 0.03 * wind + 0.1 * r.charge + 0.05 * shove - lerp(0.1, 0.42, facing) * trunk.z - 0.1 * m.fore + 0.06 * m.soft * chill + 0.01 * pulse * chill - clamp(s.push, -0.5, 0.5) * 0.12 + 0.12 * throwSide * stumble * sin(time * 5.1) + 0.014 * alive.a * chill + mine.weight.x * loose + 0.3 * m.press * chill + calm * (0.075 * sin(time * 0.61 + 0.8 * sin(time * 0.23)) + 0.012 * sin(time * 1.9));
    const dx = over - mid.x, tall = mid.y + sqrt(max(0.06, legs * legs - 0.175 ** 2 - dx * dx - along * along));
    w.hips.set(over + 0.2 * correction, tall + breath, along).applyQuaternion(lean).add(pivot);
    // In the air the body keeps its flight, and the board is what moves: behind him, up to his hand, out to one side.
    if (poke > 0.001) {
      u.copy(w.hips);
      v.set(...st.hips).applyQuaternion(lean).add(pivot).add(gaze.copy(mid).applyQuaternion(lean));
      w.board.p.add(u.lerp(v, poke).sub(w.hips).negate());
    }
    // Taking off, the body flies on from where it is and the board stays on the snow as long as there is leg left to stretch. Then it is pulled up after him.
    if (!air) m.room = undefined;
    else m.room ??= m.coil > 0.05 ? clamp(w.hips.y - s.hips, 0, 0.42) : 0;
    if (m.room > 0.001) {
      const still = 1 - smooth(r.air, 0.05, 0.24);
      w.hips.y -= m.room * still;
      w.board.p.y -= m.room * (1 - Math.exp(-height / m.room)) * still;
    }

    // ---- head: level with the world, looks down the line and into the turn
    const far = PI / 2 - 0.1 + slip * 1.0 - 0.36 * steer * (1 - brake) + spinning * 1.25 * (1 - 0.5 * reach) - 0.42 * transfer * chill * (air ? 0 : 1) + 0.05 * alive.b * chill - mine.look - calm * (0.3 * smooth(sin(time * 0.29 + 1), 0.2, 0.9) - 0.25 * smooth(sin(time * 0.23), 0.3, 0.95));
    gaze.set(cos(far), 0, -sin(far));
    up.copy(s.up).lerp(Y, 0.3).applyAxisAngle(gaze, bank * 0.16).normalize();
    gaze.y = -0.1 - 0.05 * c - (air ? 0.22 * smooth(1 - soon, 0, 0.8) + 0.12 : 0) - 0.25 * grab * 0.4 - s.down;
    look(w.head, gaze.normalize(), up);

    // ---- arms: loose, low and wide enough to correct with; they answer the body, never lead it
    chestAt(w.hips, w.pelvis, half, w.chest, chestP);
    back.copy(w.chest).slerp(level(yaw), 0.45); // half with the chest, half with the hill
    const swung = this.swing(alive, bank, dt), sway = chill * (air ? 0.5 : 1) * (1 - 0.6 * grab);
    const swingLate = clamp(spring(m, 'swing', shove, 26, dt), 0, 1); // the rear arm comes a few pictures after the front one
    const wave = stumble * 1.0 + 0.4 * unload * (1 - 0.8 * facing) + (air ? 0.3 * reach * (1 - grab) : 0) + (0.5 - 0.35 * facing) * abs(late), wide = 1 - 0.6 * facing; // riding, the hands stay low beside the hips and only correct
    for (let i = 0; i < 2; i++) {
      const k = i * 2 - 1, own = sin(time * 2.7 + k * 1.7) * (0.009 + 0.01 * wind) + 0.008 * sin(time * 5.3 + k * 1.1) * chill + calm * (air ? 0 : 1) * (0.03 * sin(time * 0.9 + k * 1.3 + sin(time * 0.47)) + 0.02 * s.puff * sin(time * 4.4 + 0.5 * k)), hang = mine[i ? 'arm1' : 'arm0'].x * loose, other = mine[i ? 'arm0' : 'arm1'].x * loose, free = 1 - grab * (i === kind.hand ? 1 : 0);
      const wind2 = stumble * sin(time * 11 + i * 2.4);
      const out = 0.07 + 0.2 * clamp(landed, 0, 1) + 0.07 * chill + 0.13 * calm * (air ? 0 : 1) + 0.03 * alive[i ? 'a' : 'b'] * chill + 0.06 * c + 0.15 * pressure * (0.5 + 0.5 * min(felt, 1.6)) + 0.17 * wave + 0.12 * brake + (i ? 0.1 * heel : 0.04 + 0.34 * heel) * wide - (i ? 0.13 : 0.02) * facing + (i ? 0.08 * swingLate : 0.1 * shove) + 0.07 * slide + 0.16 * abs(shift) * (1 - grab) + 0.1 * abs(against) + own + hang + 0.05 * abs(alive.b) * chill - 0.03 * rest * loose + onHeels * facing * (i ? -0.13 : -0.16) + sway * (0.05 * swung[i].u + 0.04 * k * swung[i].t);
      const ahead = 0.15 + onHeels * facing * (i ? 0.07 : 0.2) - (i ? 0.07 : 0.08) * onToes * facing - sway * 0.1 * swung[i].t + 0.05 * calm - 0.4 * late * wide + (i ? 0.1 : 0.14) * facing + k * 0.3 * lateSpin + 0.035 * alive[i ? 'b' : 'a'] * chill + 0.05 * c + (i ? 0.04 * toe - 0.42 * heel * wide : 0.03 - 0.16 * heel * wide) + 0.07 * brake + 0.03 * k * transfer + spinning * k * 0.18 + k * (0.13 * shift - 0.3 * against) * (1 - grab) - 0.26 * r.charge * (1 - shove) + (i ? 0.02 * swingLate : 0.16 * shove) + 0.2 * wind2 + own + 0.9 * other * k + 0.4 * hang + 0.45 * sweep;
      const lift = -0.46 + 0.1 * max(hit, 0) + 0.1 * clamp(landed, 0, 1) + facing * (0.06 + (i ? 0.03 * onHeels : 0.05 * onHeels + 0.05 * onToes)) - sway * 0.09 * swung[i].u + 0.055 * calm + 0.05 * chill + 0.03 * alive[i ? 'a' : 'b'] * chill + 0.16 * abs(late) * wide + 0.07 * c + 0.05 * pressure + 0.2 * wave + (i ? 0.06 : 0.1) * pop + (i ? 0.08 * swingLate : 0.12 * shove) + 0.12 * wind2 - 0.3 * sweep + 0.22 * legsLate * (i ? 0.6 : 1) + 0.05 * k * transfer + own + 0.8 * hang - 0.06 * rest * loose - (i ? 0.16 : 0) * heel - 0.7 * m.press * (i ? 0.5 : 1) + 0.03 * k * edge + (0.09 * abs(shift) + 0.12 * abs(against)) * (1 - grab) + 0.1 * slide * (i ? 0.6 : 1) - 0.05 * puff;
      w.wrist[i].copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
      v.set(ahead + 0.03, lift - 0.02, k * out * (0.62 + 0.38 * calm));
      if (m.aloft > 0.001) {
        // Flying: elbows bent, hands before the body between hip and chest. Turning fast he draws them in, before the snow he opens them again and that stops the turn.
        const fast = max(abs(spinning), 0.8 * flipping) * (1 - 0.65 * reach), open = (i ? 0.15 : 0.13) * (1 - fast) + 0.07 * reach + 0.04 * arc;
        u.set((i ? 0.22 : 0.27) + 0.05 * fast - k * 0.06 * spinning + 0.5 * hang, -0.27 + 0.05 * arc - 0.05 * reach + (i ? 0.03 : -0.02) * (2 * flown - 1) + 0.03 * fast + 0.16 * legsLate + own + 0.5 * hang, k * (open - 0.05 * fast + 0.12 * abs(shift)));
        v.lerp(u, m.aloft * (1 - 0.6 * stumble));
      }
      const long = v.length(); // an elbow never folds up all the way, and never locks: the further a hand wants to go, the less it follows
      if (long < 0.36) v.multiplyScalar(lerp(0.3, 0.36, max(long, 0.1) / 0.36) / max(long, 0.1));
      else v.multiplyScalar((0.36 + 0.18 * (1 - Math.exp((0.36 - long) / 0.18))) / long);
      w.wrist[i].add(v.applyQuaternion(back));
      if (laid > 0.001 || spread > 0.001) {
        // Laid down on his toes the front hand goes to the snow and the rear arm stretches back over the tail; on his heels the front hand reaches down beside him for the snow and the rear arm lies out over the tail. Folded up before his belly, from behind he looked like a man without forearms.
        v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
        w.wrist[i].lerp(u.set(i ? -0.16 : 0.2, i ? -0.16 : -0.38, i ? 0.28 : -0.24).add(v), 0.9 * tl * (1 - 0.6 * off));
        w.wrist[i].lerp(u.set(i ? 0.3 : -0.4, i ? -0.04 : -0.18, i ? 0.4 : -0.14).addScaledVector(s.up, i ? -0.09 : -0.12).add(v), 0.95 * spread * (1 - 0.6 * off)); // the front one far enough out that from behind one sees its forearm beside the elbow: right under it the arm looked cut off
        // On its way from one side to the other an arm swings round outside, never folded up in front of the chest.
        const near = w.wrist[i].distanceTo(v), short = max(0, 0.37 - near) * smooth(m.deep, 0.1, 0.6);
        w.wrist[i].add(u.set(0.15, -0.35, k).multiplyScalar(1.15 * short));
      }
      w.elbow[i].copy(elbow.set(-0.75, -0.75, k * (0.42 + 0.2 * pressure))).applyQuaternion(back);
      if (laid > 0.001 || spread > 0.001) {
        if (tl >= spread) u.set(i ? -0.35 : -0.5, i ? 0.1 : -0.35, i ? 0.6 : -0.6);
        else u.set(i ? -0.35 : -0.75, i ? 0.1 : 0.25, i ? 0.9 : 0.55); // the rear elbow stays clear of his back: pressed into it the sleeve tore open
        w.elbow[i].lerp(u, 0.8 * max(laid, spread));
      }
      if (poke > 0.001 && i !== kind.hand) {
        v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
        const quick = min(1, 2.5 * abs(spinning)); // turning, he draws it in and down: out wide it would come up beside his face
        w.wrist[i].lerp(u.set(st.arm[0] + 0.1 * quick, st.arm[1] - 0.34 * quick, st.arm[2] * (1 - 0.15 * quick)).addScaledVector(sky, 0.1 * (1 - quick)).add(v), 0.96 * poke);
        w.elbow[i].lerp(u.set(-0.5, -0.7, 0.5 * k), poke);
      }
      w.hand[i].setFromAxisAngle(Y, k * 0.45 + own * 3).multiply(turn(Z, -0.14 + 0.1 * wave)).multiply(turn(X, k * (0.14 + 0.08 * wave)));
      w.curl[i] = 0.18 + 0.15 * pressure + 0.12 * brake - 0.05 * wave + 0.05 * sin(time * 1.3 + i);
      w.hold[i].firm = free < 1 ? 1 - free : 0;
      // ---- knees point where the boots point, a little apart when low
      w.knee[i].set(1, 0, k * (abs(STANCE[i]) * 0.9 + 0.1 * c - 0.1 * grab) + 0.05 * transfer).applyAxisAngle(Z, 0.8 * st.roll * poke).applyQuaternion(lean);
      w.foot[i].free = false;
      w.foot[i].p.copy(AT.binding[i]);
      w.foot[i].q.setFromAxisAngle(Y, STANCE[i]);
    }
    if (eyes) {
      // Counted from his eye and along his way, level with the world: that is how a picture is composed. The slower swing of the arms goes on in it.
      const eye = trunk.copy(AT.neck).applyQuaternion(w.chest).add(chestP).add(v.copy(OWN).applyQuaternion(w.head));
      up.copy(s.up).lerp(Y, 0.35).normalize();
      gaze.set(-sin(slip), 0, -cos(slip));
      gaze.addScaledVector(up, -up.dot(gaze)).normalize();
      pivot.crossVectors(gaze, up);
      // The front hand leads. The rear one hangs beside his hip, mostly under the picture, and comes up when there is something to hold in balance: on his heels, braking, in the air, landing.
      const busy = max(0.75 * onHeels, brake, m.aloft, clamp(landed, 0, 1), stumble);
      for (let i = 0; i < 2; i++) {
        const k = i * 2 - 1, held = i === kind.hand ? grab : 0;
        u.copy(eye).addScaledVector(gaze, FORE[i] + (i ? 0.2 * busy : 0) + 0.05 * swung[i].t - 0.1 * r.charge).addScaledVector(pivot, k * (0.31 + 0.05 * pressure + 0.08 * m.aloft * (1 - abs(spinning))) + 0.05 * late)
          .addScaledVector(up, DOWN[i] + (i ? 0.17 * busy : 0) + 0.04 * swung[i].u - 0.1 * sweep + 0.05 * pressure - 0.09 * k * clamp(bank, -0.8, 0.8) + 0.06 * m.aloft + 0.13 * clamp(landed, 0, 1) + 0.3 * mine[i ? 'arm1' : 'arm0'].x * loose);
        // Nobody rides with straight arms: what lies further off than a bent elbow reaches is pulled in, and the elbow hangs under the hand instead of right before the lens.
        v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
        const far = u.distanceTo(v);
        if (far > SOFT) u.sub(v).multiplyScalar((SOFT + 0.08 * (1 - Math.exp((SOFT - far) / 0.08))) / far).add(v);
        const here = eyes * (1 - held) * (i ? 1 : 1 - max(tl, 0.85 * onHeels * (1 - m.aloft))); // on his toes the front hand goes to the snow, on his heels it hangs low beside him: held up before a lens that looks elsewhere, his shadow waved
        w.wrist[i].lerp(u, here * (1 - 0.35 * stumble));
        w.elbow[i].lerp(v.copy(up).multiplyScalar(-0.8).addScaledVector(pivot, 0.75 * k).addScaledVector(gaze, -0.3), here);
      }
    }
    // A shoulder that comes close to the snow puts its hand on it: in the deepest turns, and to save a bad landing.
    w.touch[0] = w.touch[1] = 0;
    m.over = 9; // how far the nearer shoulder is from the snow under it
    if (!air && speed > 3)
      for (let i = 0; i < 2; i++) {
        const k = i * 2 - 1;
        v.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
        let x = v.x + 0.08 * sign(bank || 1), z = v.z + 0.1 * k + 0.14, snow = s.snow ? s.snow(x, z) : 0; // the real ground there: a bump comes up to the hand, a hollow falls away from it
        const high = v.y - snow; m.over = min(m.over, high); const over = max(smooth(abs(bank), 0.15, 0.4), i ? smooth(stumble, 0.6, 0.85) : 0), // crouched deep after a straight landing both shoulders are low as well: there nobody reaches for the snow
          near = over * max(smooth(0.76 - high, 0, 0.16) * (i ? 1 - tl : 1), i ? 0 : tl * smooth(0.84 - high, 0, 0.14));
        if (near < 0.01) continue;
        if (!i && spread > 0.01) {
          // On his heels beside him, as far out as the arm is long: on a steep slope the snow is close to his shoulder, and right under it the arm would fold up.
          const far = Math.sqrt(max(0.23 - (high - 0.066) ** 2, 0.02)) * spread;
          (x -= 0.9 * far), (z -= 0.24 * spread + 0.3 * far);
          if (s.snow) snow = s.snow(x, z);
        } else if (!i) {
          // On his toes ahead of him, towards the nose: straight under the shoulder the forearm hid behind the elbow, and from behind the arm looked cut off there.
          const far = Math.sqrt(max(0.23 - (high - 0.066) ** 2, 0.02)) * tl;
          (x += 0.45 * far), (z -= 0.14 * tl + 0.55 * far);
          if (s.snow) snow = s.snow(x, z);
        }
        v.set(x, snow + 0.056 - 0.066 * m.soft + 0.01 * sin(time * 17 + i), z); // on a run the fingers scratch over it, in soft snow half the glove is in it
        w.touch[i] = near;
        w.wrist[i].lerp(v, near);
        w.hold[i].p.copy(v);
        w.hold[i].q.copy(DRAG[i][bank < 0 ? 1 : 0]).slerp(DIG[i][bank < 0 ? 1 : 0], m.soft);
        w.hold[i].firm = near;
        w.curl[i] = lerp(w.curl[i], 0, near);
      }
    const h = w.hold[kind.hand];
    if (grab > 0.001) {
      put(h.p, w.board.p, w.board.q, kind.at[0], 0.12, kind.at[1]);
      // An arm is only so long: what is missing, the legs pull the board up to it.
      v.copy(AT.shoulder[kind.hand]).applyQuaternion(w.chest).add(chestP).sub(h.p);
      const far = v.length() - 0.49;
      if (far > 0) (w.board.p.add(v.setLength(far * poke)), h.p.add(v));
      h.q.copy(w.board.q).multiply(turn(Y, (PI / 2) * (kind.at[0] > 0 ? 1 : -1)));
      w.wrist[kind.hand].lerp(h.p, grab);
    }
    w.exact = 0;
    w.ease = 1 - 0.25 * tired;
    if (side < 0) mirror(w);
    // Boots stay as they are screwed on, whichever way the rider goes.
    for (let i = 0; i < 2; i++) w.foot[i].q.setFromAxisAngle(Y, STANCE[i]);
    return w;
  }
}
/** First person while riding: how far the lens sits along his way and above his eye (metres), and how much lower than his way it looks (radians). Read by #goggles in src/play.js. */
export const EYE = { back: -0.25, up: 0.18, down: 0.17 };
/** His own eyes: where the eye lies from the joint of the neck, seen from the head, and how far before and below it each hand rides, metres. */
const OWN = new Vector3(0.18, 0.198, 0), FORE = [0.33, 0.02], DOWN = [-0.37, -0.53];
/** From shoulder to wrist as far as an arm reaches with a soft elbow, metres (stretched out: 0.57). */
const SOFT = 0.43;
/** A hand laid on the snow, front and rear, in a toe turn and on the heels: palm down, the fingers trail behind and a little outward; in soft snow they dig in (DIG). */
const [DRAG, DIG] = [0.36, 0.72].map(down => [1, -1].map(palm => [1, -1].map(out => {
  const y = new Vector3(-0.5 * out, down, -0.75).normalize(), z = new Vector3(0, -palm, 0).addScaledVector(y, y.y * palm).normalize(); // y points up the hand to the wrist, z out of the palm
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z));
})));
const flat = new Quaternion();
const level = yaw => flat.setFromAxisAngle(Y, yaw);
/** half: belly against pelvis when the back bends evenly */
function halfway(pelvis, chest) {
  relq.copy(pelvis).conjugate().multiply(chest);
  return half.slerpQuaternions(ONE, relq, 0.5);
}
/** Turn a head so it faces `dir` with `up` as level as that allows. */
export function look(out, dir, upwards) {
  v.copy(upwards).addScaledVector(dir, -upwards.dot(dir));
  return basis(v, dir, out);
}
const flipV = o => (o.z = -o.z), flipQ = o => o.set(-o.x, -o.y, o.z, o.w), swap = l => ([l[0], l[1]] = [l[1], l[0]]);
/** Nose and tail change places: left does what right did. */
export function mirror(w) {
  flipV(w.hips);
  flipV(w.board.p);
  for (const o of [w.pelvis, w.chest, w.head, w.board.q]) flipQ(o);
  for (let i = 0; i < 2; i++) (flipV(w.wrist[i]), flipV(w.elbow[i]), flipV(w.knee[i]), flipV(w.hold[i].p), flipQ(w.hold[i].q), flipQ(w.hand[i]));
  for (const l of [w.wrist, w.elbow, w.knee, w.hold, w.hand, w.curl, w.touch]) swap(l);
}
