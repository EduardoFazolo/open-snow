// How a skier holds himself. Only wishes, as everywhere: the carrier (src/motion/carrier.js) brings each joint there with the strength of muscles.
// The frame: +x where his chest looks when he stands straight on his skis, +y out of the slope, +z his right. The craft (src/crafts/skis.js) says where each ski is, how he leans, brakes, pushes and plants;
// here a body follows from it by what every ski teacher draws on the snow: the load runs from the outer ski through his middle, the legs lean more than the trunk, and the trunk looks into the valley.
//   - Each leg is worked out from its boot up: how far the shin leans on the tongue (`shin`), how far the knee bends (`knee`). So the hips come from the legs, never the other way round.
//   - The trunk bends forward just as far as keeps his weight over the middle of the boot; braked, it stands up again, because the snow pushes him from the front.
//   - The hands ride before him. Which one swings its pole forward, plants it or pushes with it, the craft says; how the pole hangs and swings from the fist is worked out after the arm has moved (`Poles`).
import { Vector3, Quaternion, MathUtils } from 'three';
import { AT, SIZE, BOARD, HAND, CHEST, SHIN, THIGH } from './skeleton.js';
import { basis, chestAt, clamp, middle } from './carrier.js';
import { Ride, look } from './ride.js';
import { spring } from '../body.js';

const { smoothstep: smooth, lerp } = MathUtils, { sin, cos, abs, max, min, sqrt, sign, atan, atan2, asin, tan, PI, exp, hypot } = Math;
const Y = new Vector3(0, 1, 0), ONE = new Quaternion(), ease = (rate, dt) => 1 - exp(-rate * dt), wrap = a => a - 2 * PI * Math.round(a / (2 * PI)), slow = x => x * x * (3 - 2 * x);
const V = () => new Vector3(), Q = () => new Quaternion();
const f = V(), right = V(), d = V(), a = V(), b = V(), u = V(), v = V(), xs = V(), zs = V(), hips = V(), up = V(), front = V(), chestP = V(), shoulder = V(), elbow = V(), wrist = V(), ax = V(), ay = V(), az = V(), out = V(), down = V(), joint = V(), bend = V();
const rel = Q(), belly = Q(), low = Q(), q = Q(), inv = Q();
/** The deck of the board, which nobody stands on now, points the way his skis do: camera and falls still ask it. */
const ALONG = Q().setFromAxisAngle(Y, -PI / 2), ALONG_BACK = ALONG.clone().conjugate();
export const LONG = 1.138; // m: from the fist down to the point of the pole
/** First person on skis: as EYE in src/motion/ride.js, upright and bent right down. The lens behind his helmet, he saw nothing but his own sleeves in a tuck: the lower his chest, the nearer it comes to his eye. */
const TALL = { back: -0.4, up: 0.2, down: 0.36 }, BENT = { back: -0.16, up: 0.25, down: 0.23 }, EYE = { ...TALL };
/** 0..1: how far the chest (its turn in the world) lies down over the snow with this normal. */
export const bent = (chest, normal) => 1 - smooth(up.set(0, 1, 0).applyQuaternion(chest).dot(normal), 0.3, 0.5);
export function lens(low) {
  for (const k in EYE) EYE[k] = lerp(TALL[k], BENT[k], low);
  return EYE;
}
const HALF = 0.041; // m: from the middle of a ski to its edge under the boot

/** From the knee's bend and the shin's lean: how far the hip stands before the ankle and over it, along the leg. */
const leg = (knee, shin, out) => ((out.x = SIZE.shin * sin(shin) + SIZE.thigh * sin(shin - knee)), (out.y = SIZE.shin * cos(shin) + SIZE.thigh * cos(shin - knee)), out);
const L = { x: 0, y: 0 };
/** Grabs on skis: which hand (0 left, 1 right) goes to which ski, where on it, and how the skis are shown: tipped, crossed, nose up. */
export const HOLDS = {
  indy: { hand: 1, ski: 1, at: [-0.12, 0.07], roll: 0.5, cross: 0, nose: 0.1, yaw: 0.25 }, // safety
  mute: { hand: 0, ski: 1, at: [0.42, 0.0], roll: 0.2, cross: 0.38, nose: 0.12, yaw: -0.2 },
  melon: { hand: 0, ski: 0, at: [-0.1, -0.07], roll: -0.5, cross: 0, nose: 0.1, yaw: -0.25 },
  stale: { hand: 1, ski: 0, at: [-0.3, 0.0], roll: -0.35, cross: 0.1, nose: 0.1, yaw: 0.35 }, // japan
  nose: { hand: 1, ski: 1, at: [0.8, 0.0], roll: 0, cross: 0, nose: 0.75, yaw: 0 },
  tail: { hand: 1, ski: 1, at: [-0.72, 0.03], roll: 0.1, cross: 0.1, nose: -0.7, yaw: 0.2 },
};
HOLDS.stalefish = HOLDS.stale;

export class Ski extends Ride {
  /** Where the skis are drawn, in the frame: filled by `feet`, read by the figure. */
  ski = [0, 1].map(() => ({ p: V(), q: Q(), yaw: 0, edge: 0, pitch: 0, bend: 0 }));
  /** What each pole is asked to do: from the fist to its point (`dir`, in the frame), or a place on the snow (`at`, world) and how firmly it stands there. */
  asks = [0, 1].map(() => ({ dir: V().set(-0.6, -0.8, 0), at: V(), firm: 0, stuck: false }));
  /** Skis as the craft placed them, brought into the frame. Where the snow has said how high each lies in its track and how far its nose is up (`lies`, `tips`: docs/SPORTS.md), it is drawn there. turned: how far they point off it (rad, right +). digs: how much further they are tipped, so that he does not slip where he stands. */
  feet(r, s, turned, dt, digs = 0) {
    const { normal: n, pos } = r, H = r.heading + r.slip + r.about, facing = clamp(3 * cos(r.about), -1, 1), c = cos(turned), k0 = sin(turned);
    f.set(sin(H), 0, -cos(H)).addScaledVector(n, -(n.x * sin(H) - n.z * cos(H))).normalize();
    right.crossVectors(f, n);
    for (let i = 0; i < 2; i++) {
      const k = r.skis[i], o = this.ski[i];
      d.subVectors(k.at, pos);
      const x = d.dot(f), z = d.dot(right), y = s.air ? 0 : clamp(d.dot(n), -0.4, 0.4), open = atan2(k.along.dot(right), k.along.dot(f)), e = k.edge * facing + digs;
      o.edge = e;
      o.lies = !s.air && k.lies !== undefined;
      o.yaw = turned + open;
      o.bend = k.bend;
      // The ground under tip and tail: over a hump a ski rides up with its tip first.
      let pitch = 0;
      if (o.lies) pitch = asin(clamp(a.copy(k.along).multiplyScalar(cos(k.tips)).addScaledVector(b.crossVectors(k.across, k.along), sin(k.tips)).applyQuaternion(q.copy(s.q).conjugate()).y, -0.5, 0.5));
      else if (!s.air && r.ground?.height) {
        const g = r.ground, hx = k.along.x * 0.6, hz = k.along.z * 0.6, rise = g.height(k.at.x + hx, k.at.z + hz) - g.height(k.at.x - hx, k.at.z - hz);
        pitch = clamp(atan((rise - 1.2 * k.along.y) / 1.2), -0.3, 0.3) * n.y;
      }
      o.pitch = s.air ? 0 : pitch;
      o.p.set(c * x - k0 * z, y + (s.air ? 0 : k.up) + HALF * sin(abs(e)), k0 * x + c * z);
      if (o.lies) { a.set(k.at.x - pos.x + s.place.x, 0, k.at.z - pos.z + s.place.z); a.y = r.ground.height(a.x, a.z) + k.lies; o.p.y = s.inFrame(a, b).y; }
    }
  }
  /** Fill the wish. s: as for the board, and `way`: how far the way he goes lies off the frame, `turned`: how far his skis do (rad, right +). */
  wish(w, r, s, dt, time) {
    const { speed, air, way, turned } = s, m = this, n = r.normal;
    const wind = min(speed / 25, 1), chill = smooth(speed, 0.6, 5), still = 1 - smooth(speed, 0.25, 1.1);
    const stumble = max(r.stumble || 0, s.shaken), throwSide = r.stumbleSide ?? s.shakenSide, tired = r.strain || 0, stroke = r.stroke, tuck = spring(m, 'tuck', (r.low ?? 0) * (air ? 0.35 : (1 - r.bites) * (1 - min(1, 3 * stroke.much))), 7, dt);
    const eyes = s.first || m.eyes ? (m.eyes = abs((s.first ? 1 : 0) - (m.eyes ?? 0)) < 1e-3 ? +!!s.first : lerp(m.eyes ?? 0, s.first ? 1 : 0, ease(4, dt))) : 0;
    m.aloft = lerp(m.aloft ?? 0, air ? 1 : 0, ease(air ? 11 : 7, dt));
    // ---- what pushes him: the lean the craft rides with, and what the snow takes from his way
    const h = s.heading, tilt = hypot(n.x, n.z), hill = smooth(tilt, 0.03, 0.2), off = tilt > 0.01 ? wrap(atan2(n.x, -n.z) - h) : 0, valley = clamp(off, -2.4, 2.4) * hill; // where the valley lies, seen from the frame
    const along = 9.81 * (tilt * cos(off - way)), drag = air ? 0 : clamp((along - s.gains) / 9.81 - 0.0003 * speed * speed, -0.1, 1);
    // Slow or still his weight is plumb over his boots, but for what he gains: gliding off he is square to the slope at once. Across the hill the skis stand on their upper edges then.
    const stands = air ? 0 : 1 - smooth(speed, 0.3, 2), st = sin(turned), ct = cos(turned), gives = s.gains / 9.81, rises = max(s.up.y, 0.4);
    const plumbX = spring(m, 'plumbX', stands && (s.up.x + gives * cos(way)) / rises, 7, dt), plumbZ = spring(m, 'plumbZ', stands && (s.up.z + gives * sin(way)) / rises, 7, dt);
    this.feet(r, s, turned, dt, stands * (atan(plumbZ * ct - plumbX * st) - r.edge * clamp(3 * cos(r.about), -1, 1)));
    const braked = spring(m, 'braked', drag * smooth(speed, 0.3, 2), 11, dt), phi = clamp(r.incline, -1.3, 1.3), T = tan(clamp(phi, -1.25, 1.25)), out = [cos(way), sin(way)];
    const Lx = lerp(-braked * out[0] - T * out[1], plumbX, stands), Lz = lerp(-braked * out[1] + T * out[0], plumbZ, stands); // over the feet, for each metre up: forward and to his right
    const lx = Lx * ct + Lz * st, lz = -Lx * st + Lz * ct; // the same along and across the skis
    const bank = atan(lz), climbs = stands * max(0, lx), side = sign(bank) || 1, leans = abs(bank), outer = bank > 0 ? 0 : 1;
    this.edge = r.edge;
    const alive = this.work(r, s, speed, dt), pulse = alive.a + 0.5 * alive.b, mine = this.habits(r, s, speed, dt), loose = chill * (air ? 0.3 : 1) * (1 - 0.6 * smooth(leans, 0.1, 0.6)) * (1 - tuck), swung = this.swing(alive, bank, dt);
    const after = this.follow(air ? 0 : clamp(-s.give, -0.08, 0.36), dt), hit = clamp(after.c, -0.1, 0.4), sweep = clamp(after.h, -0.1, 0.4), load = clamp((r.g ?? 1) - 1, -0.6, 1.6);

    // ---- in the air
    const closing = -r.vel.dot(n), fall = 9.81 * max(n.y, 0.3), soon = r.landing ? r.landing.time : air ? (sqrt(max(0, closing * closing + 2 * fall * s.height)) - closing) / fall : 9;
    const reach = air ? 1 - smooth(soon, 0.08, 0.36) : 0, flown = air ? r.air / max(r.air + min(soon, 3), 0.05) : 0, arc = air ? sin(PI * clamp(flown, 0, 1)) : 0, far = air ? smooth(r.air + soon, 0.3, 0.9) : 0;
    const spins = air ? clamp(r.spinRate * 0.22, -1, 1) : 0, flips = air ? clamp(abs(r.flipRate) / 5, 0, 1) : 0;
    const kind = HOLDS[r.grabKind] ?? HOLDS.indy, grab = spring(m, 'grab', air ? (r.grab || 0) * smooth(soon, 0.26, 0.5) * smooth(r.air, 0.12, 0.3) : 0, 9, dt);
    const gone = !air && r.push && m.coil > 0.01 ? clamp(1 - r.charge / m.coil, 0, 1) : 0, shove = gone * (2 - gone);
    const pop = air ? (m.coil || 0) * (1 - smooth(r.air, 0.09, 0.31)) : 0;
    if (!air) m.coil = r.push ? max(m.coil || 0, r.charge) : r.charge;

    // ---- pushing along: both poles, or from ski to ski
    const poles = stroke.kind === 'pole' ? stroke.much : 0, skates = stroke.kind === 'skate' ? stroke.much : 0, t = stroke.phase;
    // Slow and skating, the poles go in with every second push of the legs (src/crafts/skis.js): round: how far the arms are in that.
    const g = stroke.side > 0 ? 1 : 0, aids = skates * (stroke.arms ?? 0), both = poles + aids, round = skates ? (g ? t : 1 + t) / 2 : t;
    const [pull, past, home, end] = skates ? [0.1, 0.42, 0.47, 0.98] : [0.12, 0.6, 0.62, 1], stab = clamp(slow(clamp((round - pull) / (past - pull), 0, 1)) - slow(clamp((round - home) / (end - home), 0, 1)), 0, 1); // 0: the hands are up before him, 1: they have pushed past his hips
    const gs = g ? 1 : -1, over = spring(m, 'over', skates * gs, 9, dt), pushOff = skates * slow(clamp((t - 0.45) / 0.55, 0, 1));
    const rest = spring(m, 'rest', still * (1 - poles) * (1 - skates) * (air ? 0 : 1) * (1 - min(1, 2 * r.charge)), 4.5, dt); // he stands and leans on his poles

    // ---- how low. Straight and slow he stands tall, fast and steep he sits deeper. In a turn the outer leg grows long against the pull, the inner one folds; between two turns he rises, or, fast, lets the skis through under him.
    const held = leans > 0.35 && !air ? (m.held ?? 0) + dt : 0, light = air ? 0 : spring(m, 'light', r.light, 16, dt), quick = smooth(speed, 8, 16);
    m.held = held;
    let knee = air
      ? lerp(lerp(0.45, 0.75 + 0.75 * arc * far + 0.35 * flips + 0.5 * grab + 0.04 * sin(time * 3.7), smooth(r.air, 0.1, 0.36)), 0.5, reach)
      : lerp(0.36, 0.72, chill) + 0.16 * wind + 0.1 * smooth(tilt, 0.15, 0.5) * chill + 0.1 * tired;
    if (!air) {
      knee = lerp(knee, 0.62 + 0.1 * smooth(held, 0.3, 1.2) * (1 - 0.6 * smooth(leans, 0.7, 1.1)), smooth(leans, 0.18, 0.75));
      knee += light * lerp(-0.34, 0.5, quick) + 0.1 * clamp(load, 0, 1.2) * (1 - 0.6 * smooth(leans, 0.4, 0.9));
      knee = lerp(knee, 0.98, r.bites) + 0.1 * r.plough;
      knee = lerp(knee, 1.62, tuck);
      knee += 0.85 * r.charge * (1 - shove) + 0.12 * both * stab + skates * (0.22 - 0.3 * pushOff) + 0.42 * stumble + 0.35 * (s.crouch ?? 0) + 0.14 * s.puff * (1 - chill);
      knee = lerp(knee, 0.1, 0.92 * shove);
      knee += chill * (0.075 * alive.a + 0.03 * alive.b) * (1 - 0.5 * tuck) + loose * 0.9 * mine.knees.x + still * (0.05 * sin(time * 0.83 + sin(time * 0.31)) + 0.018 * sin(time * 1.85));
    } else knee = lerp(knee, 0.12, 0.8 * pop);
    knee = clamp(knee - 0.6 * climbs - s.give / 0.33 * (1 - shove) * (1 - 0.6 * reach), 0.1, 2.2);
    // The boots let the shin lean on their tongue, more the lower he goes, and hardly at all back.
    const shin = clamp(0.13 + 0.19 * smooth(knee, 0.3, 1.2) + 0.07 * smooth(knee, 1.3, 2) + 0.05 * braked * 0 - 0.1 * clamp(braked, 0, 1) * abs(ct) + 0.03 * hit - 0.06 * m.aloft + 0.012 * pulse * chill + 0.5 * climbs, 0.05, 0.45);

    // ---- legs across the skis: they lean with the edge, the trunk stands up against them until he is in balance again
    const tipped = lerp(this.ski[outer].edge, (this.ski[0].edge + this.ski[1].edge) / 2, clamp(r.plough, 0, 1)), more = clamp(tipped - bank, -0.55, 0.55) * (air ? 0 : 1), angle = clamp(0.26 * more, -0.13, 0.13), legs = clamp(bank + angle, -1.22, 1.22);
    const upright = clamp(bank - 2.3 * angle - 0.16 * bank * smooth(leans, 0.2, 0.9), -1, 1);
    const chestLean = spring(m, 'chestLean', upright + 0.05 * alive.b * chill - 0.16 * throwSide * stumble - 0.05 * over + 0.6 * mine.weight.x * loose, 12, dt), pelvisLean = lerp(legs, chestLean, 0.5);
    // ---- which way he looks with hips and chest: into the valley while the skis swing under him, in a stop straight on
    const counter = clamp(0.4 * valley, -0.55, 0.55) * chill * (1 - r.bites) * (air ? 0 : 1) - 0.17 * side * smooth(leans, 0.25, 0.9) * (1 - 0.6 * smooth(speed, 14, 24)), behind = clamp(way, -PI, PI) * smooth(abs(way), 0.9, 2);
    const twists = air ? 0.45 * spins : 0;
    // Turned in the air, the skis go round under him first: eyes and chest stay with his way as far as a back can twist, and from there on he goes round whole. So they are home before the skis after a full turn, too.
    const flies = air ? wrap(atan2(r.vel.x, -r.vel.z) - h) * smooth(hypot(r.vel.x, r.vel.z), 1, 3) : 0, quiet = clamp(flies, -0.7, 0.7) * (1 - smooth(abs(flies), 1, 1.8));
    const facing = spring(m, 'facing', (0.24 * turned + counter + 0.17 * behind) * (1 - 0.8 * tuck) + quiet + twists * (1 - abs(quiet) / 0.7) + 0.16 * over * skates + 0.6 * mine.twist.x * loose + 0.09 * still * sin(time * 0.37) + grab * kind.yaw, 11, dt);
    const hipYaw = clamp(0.62 * turned + 0.42 * counter + 0.05 * behind + 0.12 * over * skates + 0.3 * twists, turned - 0.6, turned + 0.6);

    // ---- from the boots up
    m.soft = lerp(m.soft, s.powder, ease(6, dt));
    const left = air ? smooth(r.air, 0, 0.12) : 0, seat = (1 - left) * (0.004 + (s.sink == null ? 0.05 * m.soft : 0.92 * s.sink)), fly = (1 - reach) * smooth(r.air || 0, 0.05, 0.3) * m.aloft, draw = air ? fly * clamp(0.8 - leg(knee, shin, L).y, 0, 0.45) * 0.85 : 0;
    w.board.p.set(0, 0, 0);
    w.board.q.copy(ALONG);
    leg(knee, shin, L);
    // His weight over the middle of the boot: what hips and arms put behind it, the trunk brings forward again.
    const wants = 0.062 + 0.8 * lx * (1 - 0.5 * r.bites) + 0.03 * wind + 0.03 * tuck + (air ? 0.05 : 0) + 0.05 * both * (1 - stab);
    let bent = (wants - 0.052 - 0.78 * L.x) / 0.2, back = 0;
    if (bent < 0.16) (back = (bent - 0.16) * 0.2 / 0.78), (bent = 0.16);
    let pitch = asin(clamp(bent, 0.05, 0.985));
    pitch = spring(m, 'pitch', clamp(pitch + 0.5 * hit + (0.55 * poles + 0.36 * aids) * stab + 0.1 * light * (1 - quick) * -1 + 0.2 * r.charge * (1 - shove) - 0.35 * shove + 0.3 * (s.crouch ?? 0) + 0.22 * s.puff * (1 - chill) + 0.8 * mine.back.x * loose + 0.32 * grab * (kind.nose < -0.4 ? -0.6 : 1) + 0.2 * flips * sign(r.flipRate || 1) - 0.25 * pop, 0.03, lerp(1.42, 1.12, tuck)), 15, dt); // in a tuck no flatter than his neck can still look ahead from
    xs.set(ct, 0, st); zs.set(-st, 0, ct);
    u.set(0, cos(legs), 0).addScaledVector(zs, sin(legs));
    const press = air ? 0.5 : 0.5 + (0.5 - 0.28 * clamp(r.plough, 0, 1)) * smooth(leans, 0.04, 0.4), weight = m.weight = lerp(outer === 0 ? 1 - press : press, g, abs(over)); // 0: all of it on the left leg
    tiltTo(w.pelvis, hipYaw, 0.58 * pitch, pelvisLean);
    hips.set(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const o = this.ski[i], k = i ? 1 : -1, carries = i ? weight : 1 - weight, foot = w.foot[i];
      let pit = o.pitch, yaw = o.yaw, e = o.edge, x = 0, y = 0, z = 0;
      if (air) { // drawn up under him, tips a little up, and shown as the grab wants them
        pit += fly * (0.1 + 0.05 * sin(time * 2.1 + i)) + 0.16 * pop * smooth(r.air, 0, 0.09) - 0.05 * reach + grab * kind.nose;
        yaw += grab * kind.cross * -k + 0.06 * spins + 0.03 * k * fly;
        e += grab * kind.roll;
        x = -0.03 * arc * fly * k;
        y = draw + (i === kind.ski ? 0.06 : 0) * grab;
        z = k * 0.02 * fly;
      }
      if (skates && i !== g) { // the leg that has pushed swings in behind him, its tip hangs
        const swings = skates * sin(PI * min(t * 1.4, 1));
        x -= 0.2 * swings; y += 0.05 * swings; pit -= 0.12 * swings; e -= k * 0.12 * swings;
      }
      front.set(cos(yaw) * cos(pit), sin(pit), sin(yaw) * cos(pit));
      up.set(-sin(yaw) * sin(e), cos(e), cos(yaw) * sin(e));
      foot.free = false;
      basis(up, front, foot.q);
      foot.p.set(o.p.x + ct * x - st * z, o.p.y - (o.lies ? 0 : seat) + y, o.p.z + st * x + ct * z);
      a.copy(AT.ankle).applyQuaternion(foot.q).add(foot.p);
      b.copy(AT.hip[i]).applyQuaternion(w.pelvis);
      hips.addScaledVector(a.addScaledVector(xs, L.x + back).addScaledVector(u, L.y).sub(b), carries);
      // the knee goes where the ski points, and into the turn as far as the edge asks for more than the leg leans
      const inward = air ? 0 : clamp(e - legs, -0.5, 0.5);
      w.knee[i].copy(front).addScaledVector(zs, 0.75 * inward + (air ? 0.12 * k : 0.05 * k * smooth(knee, 0.8, 1.6)) - 0.22 * k * r.plough);
      foot.q.premultiply(ALONG_BACK);
      foot.p.applyQuaternion(ALONG_BACK);
    }
    // Shifting his weight, and the small work of balance; standing he sways.
    hips.addScaledVector(zs, 0.012 * alive.b * chill + 0.35 * mine.weight.x * loose + still * 0.016 * sin(time * 0.52) - 0.06 * throwSide * stumble * sin(time * 6)).addScaledVector(xs, 0.01 * alive.a * chill);
    w.hips.copy(hips);
    tiltTo(w.chest, facing, 1.08 * pitch + 0.04, chestLean);
    halfway(w.pelvis, w.chest);
    chestAt(w.hips, w.pelvis, belly, w.chest, chestP);
    // ---- the head: level with the world, on the way ahead, a little into the turn; riding backwards over his shoulder
    const seen = spring(m, 'seen', clamp(way + flies * (1 - smooth(abs(flies), 1.6, 2.6)), -2.1, 2.1) + (0.22 * clamp(bank, -0.8, 0.8) + 0.12 * valley * (1 - r.bites)) * chill * (air ? 0 : 1) + 0.5 * twists + mine.look * 0.8 * (1 - tuck), 10, dt), down = air ? 0.12 + 0.25 * reach : lerp(0.2, 0.08, wind) + 0.12 * still;
    v.copy(s.up).lerp(u.set(0, 1, 0).applyQuaternion(w.chest), 0.12).normalize();
    d.set(cos(seen), 0, sin(seen)).addScaledVector(s.up, -(cos(seen) * s.up.x + sin(seen) * s.up.z) * 0.35 - down).normalize();
    look(w.head, d, v);

    this.#arms(w, r, s, dt, time, { chill, wind, still: rest, tuck, poles: both, skates: skates - aids, stab, t, round, gs, over, light, bank, legs, facing, chestLean, pitch, hit, sweep, alive, mine, loose, swung, spins, flips, reach, arc, flown, grab, kind, stumble, throwSide, shove, pop, eyes, turned, way });
    w.touch[0] = w.touch[1] = 0;
    w.exact = 0;
    w.knees = 0;
    w.ease = 1 - 0.25 * tired;
    return w;
  }
  #arms(w, r, s, dt, time, o) {
    const m = this, { chill, tuck, poles, skates, stab, still, bank, alive, eyes, grab, kind } = o, { air, speed } = s, tight = tuck * (1 - grab);
    // The hands live in a space of their own: level with the chest from side to side, but not bent forward with it.
    const yaw = lerp(0.75, 1, m.aloft) * o.facing, roll = 0.8 * o.chestLean;
    ax.set(cos(yaw), 0, sin(yaw));
    ay.set(0, cos(roll), 0).addScaledVector(zs, sin(roll));
    ax.addScaledVector(ay, -ax.dot(ay)).normalize();
    az.crossVectors(ax, ay);
    const place = (out, x, y, z) => out.set(0, 0, 0).addScaledVector(ax, x).addScaledVector(ay, y).addScaledVector(az, z);
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1, p = r.poles[i], ask = this.asks[i], own = 0.02 * sin(time * (0.7 + 0.23 * i) + i * 2.4) + 0.45 * o.mine[i ? 'arm1' : 'arm0'].x * o.loose, W = o.swung[i];
      // The pole of the next turn begins to swing before he changes sides: as soon as he lets go of the old lean.
      const comes = air ? 0 : smooth(k * (r.inclineV || 0), 0.5, 2) * smooth(-k * bank, -0.06, 0.25) * chill * (1 - 0.4 * tuck) * (1 - r.bites) * smooth(speed, 1.5, 4), planted = p.plant > 0 ? 1 : 0;
      const swings = spring(m, 'swings' + i, max(comes, planted * 0.7), 13, dt), stabs = spring(m, 'stabs' + i, planted ? smooth(p.plant, 0.05, 0.5) : 0, 24, dt);
      shoulder.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
      let x = 0.32 + 0.05 * chill + 0.13 * swings - 0.04 * stabs - 0.04 * W.t * chill + 0.04 * r.bites + 0.05 * o.hit - 0.1 * r.charge + 0.12 * o.shove,
        y = -0.31 + 0.05 * swings + 0.035 * W.u * chill + own - 0.22 * o.sweep + 0.12 * o.shove + 0.12 * o.pop - 0.13 * r.bites + 0.08 * o.stumble,
        z = k * (0.13 + 0.06 * chill + 0.03 * o.wind + 0.05 * abs(o.hit) + 0.12 * o.stumble - 0.04 * swings + 0.05 * r.plough) - 0.05 * k * smooth(k * bank, 0.2, 0.9);
      // deep in a turn the inner hand stays up and before him, off the snow; the outer one hangs a little lower
      const into = smooth(k * bank, 0.25, 1) * (1 - 0.8 * r.bites);
      x += 0.05 * into; y += 0.09 * into - 0.05 * smooth(-k * bank, 0.25, 1);
      // both poles: up before him, down and back past the hips
      if (poles > 0.001) {
        const A = lerp(0.12, 2.35, stab), l = lerp(0.5, 0.52, stab) - 0.12 * sin(PI * stab);
        x = lerp(x, l * cos(A), poles); y = lerp(y, -l * sin(A) * 0.98, poles); z = lerp(z, k * (0.1 + 0.06 * stab), poles);
      }
      // skating: arms swing against the legs
      if (skates > 0.001) { const beat = cos(2 * PI * (o.t * 0.5 + (o.gs * k > 0 ? 0.5 : 0))); x += skates * (0.2 * beat - 0.1); y += skates * (0.06 * abs(beat) - 0.03); }
      place(v, x, y, z);
      // tucked: fists together before the face, elbows before the knees
      if (tight > 0.001) v.lerp(place(b, 0.44, -0.07, -k * 0.125), tight);
      // standing at ease: hands on the grips, the poles upright beside him
      if (still > 0.001) { const g = this.ski[i].p; b.set(0.27, min(g.y + LONG * 0.982 - 0.02, shoulder.y - 0.24), k * 0.33).sub(shoulder); v.lerp(b, still); }
      if (m.aloft > 0.001) {
        const fast = max(abs(o.spins), 0.8 * o.flips) * (1 - 0.65 * o.reach);
        place(b, 0.3 + 0.04 * fast - 0.07 * k * o.spins, -0.24 + 0.05 * o.arc - 0.04 * o.reach + 0.03 * (2 * o.flown - 1) * k + own, k * (0.2 * (1 - fast) + 0.09 * o.reach + 0.05 * o.arc));
        v.lerp(b, m.aloft * (1 - 0.6 * o.stumble) * (1 - 0.7 * tuck));
        if (grab > 0.001 && i !== kind.hand) v.lerp(place(b, -0.05, 0.16, k * 0.46), grab);
      }
      const long = v.length();
      if (long > 0.42) v.multiplyScalar((0.42 + 0.12 * (1 - exp((0.42 - long) / 0.12))) / long);
      w.wrist[i].copy(shoulder).add(v);
      w.elbow[i].copy(place(b, -0.45, -0.75, k * (0.5 + 0.4 * chill))).lerp(place(d, 0.1, -0.95, -k * 0.05), tight).lerp(place(d, -0.7, 0.35, k * 0.45), 0.8 * poles * stab);
      w.hold[i].firm = 0;
      if (grab > 0.001 && i === kind.hand) {
        const F = w.foot[kind.ski], h = w.hold[i];
        a.set(kind.at[0], 0.06, kind.at[1]).applyQuaternion(F.q).add(F.p).applyQuaternion(w.board.q).add(w.board.p);
        h.p.copy(a); h.firm = grab;
        w.wrist[i].lerp(a, grab);
      }
      // ---- the pole: it hangs from the fist steeper than the forearm, which comes from the side, elbow out: so he sees the shaft beside his sleeve and not behind it; swung forward its point runs ahead; in a tuck it lies under the arm
      const trail = 0.72 - 0.3 * chill + 0.23 * o.wind - 0.95 * swings + 0.25 * m.aloft - 0.55 * poles * (1 - stab) + 0.55 * poles * stab - 0.1 * r.bites + 0.1 * W.t;
      ask.dir.copy(place(b, -sin(trail), -cos(trail), k * (0.1 - 0.06 * chill + 0.05 * m.aloft + 0.12 * o.stumble + 0.1 * smooth(k * bank, 0.3, 1))));
      if (tight > 0.001) ask.dir.lerp(b.set(-0.985, -0.03, k * 0.2), tight);
      if (still > 0.001) ask.dir.lerp(b.set(-0.12, -0.99, k * 0.09), still);
      ask.dir.normalize();
      if (planted && !ask.was) ask.at.copy(p.at), (ask.push = poles > 0.3);
      ask.was = planted;
      if (ask.push && (poles < 0.05 || stab > 0.97 || o.round < 0.1)) ask.push = false;
      ask.firm = max(stabs, spring(m, 'push' + i, ask.push ? 1 : 0, 26, dt));
      ask.still = still;
      // ---- the fist round the grip: the grip runs across the palm, and the wrist gives what it can
      middle(shoulder, w.wrist[i], w.elbow[i], SIZE.arm, SIZE.fore, elbow);
      up.subVectors(elbow, w.wrist[i]).normalize(); // up the forearm
      d.copy(w.elbow[i]).negate();
      basis(up, d, low);
      a.copy(ask.dir).negate(); // the thumb looks to the top of the grip
      if (ask.firm > 0.01) a.lerp(b.copy(w.wrist[i]).sub(s.inFrame(ask.at, u)).normalize(), ask.firm).normalize();
      wrist.copy(up).addScaledVector(a, -up.dot(a));
      if (wrist.lengthSq() < 0.05) wrist.addScaledVector(ay, 0.3);
      // y up the hand, x to the thumb: square to each other, the pole gives way by a third
      wrist.normalize();
      b.copy(up).lerp(wrist, 0.62).normalize();
      basis(b, a, q);
      w.hand[i].copy(low).conjugate().multiply(q);
      w.curl[i] = 1.02 + 0.03 * sin(time * 1.1 + i) - 0.1 * swings;
    }
  }
}
/** Turn a part so that its front looks to `yaw`, bent forward by `pitch` and leaning by `lean` to the right of his skis (`zs`). */
function tiltTo(out, yaw, pitch, lean) {
  up.set(0, cos(lean), 0).addScaledVector(zs, sin(lean));
  front.set(cos(yaw), 0, sin(yaw));
  front.addScaledVector(up, -front.dot(up)).normalize();
  b.copy(up).multiplyScalar(cos(pitch)).addScaledVector(front, sin(pitch));
  front.multiplyScalar(cos(pitch)).addScaledVector(up, -sin(pitch));
  return basis(b, front, out);
}
function halfway(pelvis, chest) {
  rel.copy(pelvis).conjugate().multiply(chest);
  return belly.slerpQuaternions(ONE, rel, 0.5);
}

/** How far from the middle of hip, knee and ankle a pole passes, m: trousers, cloth and boot. */
const WIDE = [0.115, 0.09, 0.075];
const GRIP = [new Vector3(0.004, -0.088, 0.024), new Vector3(0.004, -0.088, -0.024)]; // the middle of the closed fist, in the hand
/** The two poles as bodies of their own: they swing from the fist, stand in the snow while they are planted, and never go through it. In the world. */
export class Poles {
  at = [0, 1].map(() => ({ p: V(), q: Q(), dir: V().set(0, -1, 0), speed: V(), hand: V().set(NaN, 0, 0), handV: V() }));
  /** asks: from Ski. world: the body in the world, face: the frame, floor(x, z): how high the snow lies. limp 0..1: they only hang from his wrists by their straps. */
  move(asks, world, face, floor, dt, limp = 0) {
    for (let i = 0; i < 2; i++) {
      const o = this.at[i], ask = asks[i], hand = world[HAND + i];
      o.p.copy(GRIP[i]).applyQuaternion(hand.q).add(hand.p);
      a.copy(ask.dir).applyQuaternion(face);
      if (ask.firm > 0.001) { b.subVectors(ask.at, o.p); if (b.y < -0.2) a.lerp(b.normalize(), ask.firm).normalize(); }
      const fresh = !(o.hand.distanceToSquared(o.p) < 4) || dt <= 0;
      if (fresh) (o.dir.copy(a), o.speed.set(0, 0, 0), o.handV.set(0, 0, 0));
      else {
        // The hand drags the grip along, the point comes after: a rod on a joint, held by a loose fist.
        v.subVectors(o.p, o.hand).divideScalar(dt);
        d.subVectors(v, o.handV).divideScalar(dt).clampLength(0, 25);
        o.handV.copy(v);
        const firm = max(ask.firm, ask.still ?? 0), w = lerp(15, 40, firm), damp = lerp(0.62, 1, firm), n = max(1, Math.ceil(dt * 120)), h = dt / n, pull = 0.5 * (1 - firm), hold = 1 - limp;
        for (let j = 0; j < n; j++) {
          u.subVectors(a, o.dir).multiplyScalar(w * w * hold * hold).addScaledVector(o.speed, -2 * damp * w * hold - 2.2 * limp).addScaledVector(d, -pull);
          if (limp) u.y -= 12 * limp;
          o.speed.addScaledVector(u, h);
          o.dir.addScaledVector(o.speed, h);
          o.dir.normalize();
          o.speed.addScaledVector(o.dir, -o.speed.dot(o.dir)).clampLength(0, 14);
        }
      }
      o.hand.copy(o.p);
      // A fist lets a pole swing only so far out of the palm.
      u.set(-1, 0, 0).applyQuaternion(hand.q);
      const angle = Math.acos(clamp(u.dot(o.dir), -1, 1)), most = lerp(0.95, PI, limp);
      if (angle > most) o.dir.lerp(u, 1 - most / angle).normalize();
      this.#beside(o, world, face, i, (1 - ask.firm) * (1 - limp));
      // Its point stays on the snow: it slides along, it never goes in, but for the few centimetres down to the basket where it is planted.
      for (let j = 0; j < 2; j++) {
        const y = o.p.y + o.dir.y * LONG, over = y - (floor(o.p.x + o.dir.x * LONG, o.p.z + o.dir.z * LONG) - 0.05 * max(ask.firm, ask.still ?? 0) + 0.004);
        if (over >= 0) break;
        const want = clamp((y - over - o.p.y) / LONG, -0.999, 0.6), flat = hypot(o.dir.x, o.dir.z) || 1, k = sqrt(max(1 - want * want, 0)) / flat;
        o.dir.set(o.dir.x * k, want, o.dir.z * k);
      }
      up.copy(o.dir).negate();
      basis(up, front.set(0, 0, i ? -1 : 1).applyQuaternion(hand.q), o.q);
    }
  }
  /** It never goes through his own leg: where it crosses the line from hip to ankle, seen from the side, it lies outside. much 0..1. */
  #beside(o, world, face, i, much) {
    const shin = world[SHIN + 2 * i], thigh = world[THIGH + 2 * i], foot = shin.p, hip = joint.set(0, SIZE.leg, 0).applyQuaternion(thigh.q).add(thigh.p), knee = bend.set(0, SIZE.shin, 0).applyQuaternion(shin.q).add(foot);
    down.subVectors(foot, hip).normalize();
    out.set(0, 0, i ? 1 : -1).applyQuaternion(face);
    out.addScaledVector(down, -out.dot(down)).normalize();
    front.crossVectors(down, out);
    const px = front.dot(d.subVectors(o.p, hip)), py = down.dot(d), pz = out.dot(d), qx = front.dot(o.dir) * LONG, qy = down.dot(o.dir) * LONG, qz = out.dot(o.dir) * LONG;
    let push = 0;
    for (let j = 0; j < 2; j++) {
      // thigh, then shin; over the hip the line runs on a little, for the poles under his arms in a tuck, and below the ankle through the boot
      const A = j ? knee : hip, x = front.dot(d.subVectors(A, hip)), y = down.dot(d), z = out.dot(d), B = j ? foot : knee, ex = front.dot(d.subVectors(B, A)), ey = down.dot(d), ez = out.dot(d), det = ex * qy - ey * qx;
      if (abs(det) < 0.02) continue;
      const along = (ex * (y - py) - ey * (x - px)) / det, t = (qx * (y - py) - qy * (x - px)) / det;
      if (!(along > 0.1 && along < 1.1) || t > 1.5 || t < (j ? 0 : -0.4) || (!j && t > 1)) continue;
      const ends = smooth(along, 0.1, 0.2) * (1 - smooth(along, 1, 1.1)) * (j ? 1 - smooth(t, 1.3, 1.5) : smooth(t, -0.4, -0.15));
      push = max(push, (ends * (z + ez * t + lerp(WIDE[j], WIDE[j + 1], clamp(t, 0, 1)) - pz - qz * along)) / along);
    }
    if (!(push > 0)) return;
    o.dir.addScaledVector(out, (min(push, 0.5) * much) / LONG).normalize();
    o.speed.addScaledVector(out, max(-o.speed.dot(out), 0) * much);
  }
}
