// A fall from the first slip to standing again. The ragdoll is the body; this is the will in it: reach for the snow, protect the head, go
// limp in a hard hit, slide, bring the board round below, sit or kneel, stand up. Then the carrier takes the body over exactly as it lies.
import { Vector3, Quaternion, MathUtils } from 'three';
import { Ragdoll } from './ragdoll.js';
import { AT, STANCE, BOARD, FOOT, SHIN, THIGH, FORE, ARM, HAND, PELVIS, CHEST, HEAD, BELLY, makeBody } from './skeleton.js';
import { basis, chestAt, clamp } from './carrier.js';
import { look } from './ride.js';

const { smoothstep: smooth, lerp } = MathUtils, { exp, max, min, abs, sin, PI } = Math;
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const pool = Array.from({ length: 16 }, () => new Quaternion());
let used = 0;
const turn = (axis, angle) => pool[(used = (used + 1) % 16)].setFromAxisAngle(axis, angle);
const edgeOn = new Vector3(), topple = new Vector3(), v = new Vector3(), u = new Vector3(), n = new Vector3(), down = new Vector3(), front = new Vector3(), q = new Quaternion(), relq = new Quaternion(), half = new Quaternion(), ONE = new Quaternion(), chestP = new Vector3(), place = new Vector3(), gaze = new Vector3(), tilted = new Quaternion();

/** How much he wants up, 0..1, from the seconds he has been down and what the player holds. Any riding key: at once. Without one he rests a
 *  little and then gets up by himself, never so late that it looks stuck. The game and the measurements (tools/rider/falls.mjs, tools/feel/falls.mjs) use this. */
export function urge(down, { steer = 0, tuck = 0, brake = 0, jump = false } = {}) {
  if (abs(steer) > 0.15 || tuck > 0.15 || brake > 0.15 || jump) return 1;
  return REST * smooth(down, 0.6, 1.8) + (1 - REST) * smooth(down, 3.2, 4.6);
}
const REST = 0.6, FOLD = 2.5;
export class Fall {
  active = false;
  phase = 'rest'; // fall, slide, rest, rise
  hurry = 0; // how much he wants up, set from outside (see urge)
  rush = 0; // the same as his body feels it: a key pressed in the middle of a movement takes hold within a tenth of a second, without a jerk
  center = new Vector3();
  velocity = new Vector3();
  heading = 0;
  slide = { speed: 0, area: 0, material: 'piste', point: new Vector3() };
  /** For recorded falls: { head: { p, q }, hips: { p, q }, board: { p, q }, strength }. Set it every frame, null to let go. */
  steer = null;
  onContact = null;
  #aim = makeBody();
  p = new Vector3(); // the frame to stand up in
  q = new Quaternion();
  goalQ = new Quaternion(); // how the board should lie
  wasQ = new Quaternion();
  roll = 0;
  arc = 0;
  first = 0;
  tempo = 1; // nobody gets up twice in the same time
  help = 0; // how much the hill lifts him: 0 on the flat, 1 where it is steep
  whip = 0;
  legs = new Vector3(); // from the hips to the board, a moment ago
  flat = 0; // seconds he has been lying on the snow without turning over
  hand = 1; // the one he pushes up from: 0 front, 1 rear
  hit = false; // he has been down on the snow
  tossed = false; // and the tumble threw him up again
  poise = 0; // how long he has been standing over his board, s
  caught = false; // came over his feet and rides on
  high = 0; // of the hips over the snow, a picture ago
  buckle = 0; // tumbling over his feet, knees and hips give way
  flatBack = 1; // 1 lying on his back, 0 on his side
  palms = [new Vector3(), new Vector3()]; // where the hands lay when he began to get up
  way = '';
  on = 0;
  fast = 0;
  pivot = new Vector3();

  begin(ground, world, past, dt, { vel, spin, contact, impulse } = {}) {
    if (this.body?.ground !== ground) {
      this.body = new Ragdoll(ground);
      this.body.ground ??= ground;
      this.body.onContact = e => {
        // A blow takes the breath and the strength for a moment.
        const hard = e.force / 420;
        if (e.part !== 'board' && e.part !== 'foot') this.shock = min(1, max(this.shock, hard));
        this.pain += hard * (e.part === 'head' ? 0.7 : e.part === 'board' ? 0.1 : 0.38);
        this.onContact?.(e);
      };
    }
    for (const g of GROUPS) g.at = null;
    this.ground = ground;
    this.body.obstacles = this.obstacles ?? null;
    this.body.grip = 1;
    Object.assign(this, { active: true, phase: 'fall', time: 0, still: 0, shock: 0.25, pain: 0, touch: 0, over: 0, lies: 0, sense: 0, swing: 0, got: 0, propped: 0, carried: 0, flat: 0, whip: 0, rush: 0, buckle: 0, poise: 0, hit: false, tossed: false, caught: false, up: null });
    this.body.start(world, past, dt, { strapped: true, vel, spin, impulse });
    if (contact?.force && contact.normal) {
      v.copy(contact.normal).multiplyScalar(contact.force);
      this.body.push(contact.segment ?? { board: BOARD, foot: BOARD, knee: SHIN, hip: PELVIS, back: CHEST, shoulder: ARM, hand: HAND, arm: FORE, head: HEAD }[contact.part] ?? CHEST, contact.point, v);
    }
    this.fell = this.body.velocity.length(); // who falls fast slides out longer
    this.#read();
  }
  #read() {
    this.center.copy(this.body.center);
    this.velocity.copy(this.body.velocity);
    front.set(0, 0, -1).applyQuaternion(this.body.out[BOARD].q);
    this.heading = Math.atan2(front.x, -front.z);
    Object.assign(this.slide, this.body.slide);
  }
  #feel(dt) {
    this.rush += (this.hurry - this.rush) * (1 - exp(-12 * dt));
  }
  /** One frame of falling and sliding. Returns true when the body is ready to be stood up by the carrier. */
  fly(dt) {
    this.#feel(dt);
    const b = this.body, out = b.out, hips = out[PELVIS], speed = b.velocity.length();
    this.time += dt;
    const s = this.ground.sample(hips.p.x, hips.p.z);
    n.set(-s.gx, 1, -s.gz).normalize();
    const height = (hips.p.y - s.y) * n.y, drag = clamp(b.slide.area * 8, 0, 1), low = height < (speed < 2 ? (this.up === 'kneel' ? 0.7 : 0.42) : 0.55) || (this.over > 0.2 && drag > 0.3);
    const climbs = dt > 0 ? (height - this.high) / dt : 0; // a bounce lifts him, m/s
    this.high = height;
    this.touch = low ? this.touch + dt : max(0, this.touch - 2 * dt);
    this.shock *= exp(-dt * 3.2);
    const lying = smooth(this.touch, 0.1, 0.5);
    if (this.phase === 'fall' && this.touch > 0.3) this.phase = 'slide';
    else if (this.phase === 'slide' && this.touch < 0.05 && height > 0.6) this.phase = 'fall';

    // A tumble may carry him over his feet. At speed nobody stands there: knees and hips give way, he pulls together and rolls on.
    const trunk = v.set(0, 1, 0).applyQuaternion(out[CHEST].q).dot(n);
    if (height < 0.25 || (trunk < 0.2 && height < 0.5)) ((this.hit = true), (this.tossed = false)); // really down
    else if (this.hit && height > 0.42) this.tossed = true; // and thrown up again
    const upright = this.hit ? smooth(trunk, -0.1, 0.3) * smooth(u.subVectors(hips.p, out[BOARD].p).dot(n), 0.12, 0.34) * smooth(speed, 2.5, 4.5) : 0;
    this.buckle += (upright - this.buckle) * (1 - exp(-(upright > this.buckle ? 30 : 5) * dt));

    // ---- what the muscles want
    this.#protect(n, speed, lying, height);
    const slow = 1 - smooth(speed, 1.2, 4.5);
    // Head down, nobody holds a plank: the body folds and rolls over.
    this.over = smooth(-v.set(0, 1, 0).applyQuaternion(out[CHEST].q).dot(n), 0.1, 0.7);
    const effort = (0.2 + 0.42 * (1 - lying) * (1 - this.over) + 0.25 * slow * lying) * (1 - 0.85 * this.shock) * (1 - 0.35 * this.over);
    // The arms come first: up before the face within a fifth of a second, whatever the rest of the body does.
    const guard = (1 - lying) * (1 - 0.5 * this.shock);
    ARMS[ARM] = ARMS[ARM + 2] = ARMS[FORE] = ARMS[FORE + 2] = lerp(1.7 + 1.8 * guard, 0.3, lying * slow);
    ARMS[HEAD] = 2.4 + 1.2 * guard + 1.2 * this.over;
    // Legs in a slide are heavy: board and boots drop onto the snow and drag. They only work again to bring the board round.
    // In the first moment they give way, or a deep crouch would throw the rider back into the air like a spring.
    const legs = smooth(this.time, 0.12, 0.7) * lerp(0.42, 0.13 + 0.63 * slow * smooth(this.got, 0.05, 0.5), lying); // limp until they are needed to bring the board round
    // How fast the trunk turns over: a quick roll pulls the knees in, a slow one lets them swing open.
    const spun = dt > 0 ? min(out[CHEST].q.angleTo(this.wasQ) / dt, 14) : 0;
    this.wasQ.copy(out[CHEST].q);
    this.roll += (spun - this.roll) * (1 - exp(-9 * dt));
    // and how fast the board whips round him, m/s
    v.subVectors(out[BOARD].p, hips.p);
    if (dt > 0) this.whip += (min(v.distanceTo(this.legs) / dt, 12) - this.whip) * (1 - exp(-14 * dt));
    this.legs.copy(v);
    ARMS[THIGH] = ARMS[THIGH + 2] = ARMS[SHIN] = ARMS[SHIN + 2] = lerp(legs, FOLD, this.buckle);
    b.setMuscle(this.#aim, effort, ARMS);
    // Heels, elbows and gloves dig in: nobody slides for ever. More when asked to hurry. Not more at speed: he would trip over his own brake and tumble on (measured: 11 s instead of 7).
    b.grip = 1 + max(lying, drag) * (0.7 * smooth(this.time, 0.8, 2.6) + 1.6 * smooth(this.time, 2.2, 6) + 4 * smooth(this.time, 6, 12) + 1.1 * this.rush);

    // ---- bring the board round below the body while the slide dies down
    // What a fall costs is decided by its blows: a slip is over in a moment, after a crash he lies there and collects himself, whatever the player wants.
    // The worst of it passes after a few seconds.
    const hurt = smooth(this.pain, 0.12, 1) * (1 - 0.8 * smooth(this.time, 2, 3.4));
    // Nobody has to wait until he lies still. Once the hard blows are over, a rider who wants on swings the board below him in the slide,
    // sets the edge and comes up out of it with the speed he has left. `on`: how much he does that.
    this.on = f0(this.steer) * smooth(this.rush, 0.4, 0.9) * smooth(this.time, 0.3 + 1.7 * hurt, 0.6 + 1.9 * hurt) * (1 - smooth(this.shock, 0.12, 0.35)) * (1 - smooth(abs(this.roll), 5, 9));
    const f = this.steer, gather = f ? 0 : lying * (1 - smooth(speed, 1.6 + 9 * this.on, 5.5 + 2 * this.rush + 9 * this.on));
    if (gather > 0.02) {
      // He may still roll over: then the plan changes with him, or he would lie on his back with the arms of a man on his knees.
      const side = this.#side(out);
      if (side !== this.up) ((this.up = side), (this.got = 0), (this.still = 0));
      this.got += dt * gather;
      this.#stand(hips.p, n);
      // The board swings round the hips in an arc over the snow, knees drawn in, a radian at a time; then the legs lay it down where he will stand.
      const left = this.#round(hips.p, out[BOARD].p), swing = smooth(abs(left), 0.25, 1), sit = this.up === 'sit', reach = sit ? 0.62 + 0.2 * smooth(speed, 1, 4) : 0.76, far = left - clamp(left, -1.1, 1.1);
      way.setFromAxisAngle(n, -far);
      v.copy(down).applyQuaternion(way).multiplyScalar(lerp(reach, 0.58, swing)).addScaledVector(n, min(0.05 + 0.1 * swing, 0.16 + 0.08 * swing - max(height, 0))).add(hips.p); // low over the snow, however high the hips are
      this.off = u.copy(down).multiplyScalar(reach).add(hips.p).distanceTo(out[BOARD].p);
      this.swing = swing;
      // Once it lies there only its turn is held: pulling on would drag him down the hill.
      b.guide(BOARD, this.off < 0.24 ? null : v, way.multiply(this.goalQ), lerp(0.16, 0.34, smooth(this.got, 0.3, 1.5)) * gather * smooth(this.got, 0, 0.35) * (1 - 0.7 * this.shock));
    } else ((this.swing = 0), b.guide(BOARD, null, null, 0));
    if (f) for (const [k, seg] of [['head', HEAD], ['hips', PELVIS], ['board', BOARD]]) b.guide(seg, f[k]?.p ?? null, f[k]?.q ?? null, f[k] ? (f.strength ?? 0.6) : 0);
    // Upside down on the shoulders is no place to stay: less brake there.
    b.grip *= 1 - 0.55 * this.over;
    // Swinging the board round, he pivots on his back or his side with it. Held fast by the brake he could only prop it up.
    b.grip = lerp(b.grip, min(b.grip, 1), 0.85 * this.swing * min(2 * gather, 1) * (1 - smooth(speed, 1, 2.6)));
    // Both feet are tied to one long board. When the trunk brakes on the snow, legs and board push from behind and the board can stand up
    // on its tip like a strut, for seconds. Nobody lets it: the legs press the end that is up back down, against the weight of the hips.
    this.lies = min(low || drag > 0.25 ? this.lies + dt : max(0, this.lies - 3 * dt), 1);
    const press = f ? 0 : (1 - 0.8 * this.swing * min(gather * 2, 1) * (1 - smooth(abs(v.set(0, 0, 1).applyQuaternion(out[BOARD].q).dot(n)), 0.12, 0.4))) * smooth(this.lies, 0.04, 0.22) * (1 - 0.35 * this.shock);
    // Face down with the knees bent he carries it over his legs, flat, deck to the snow. Pressed straight down it only leans on his shins: he stretches the legs out behind him.
    const under = -v.set(0, 1, 0).applyQuaternion(out[BOARD].q).dot(n), above = ((out[BOARD].p.y - this.ground.sample(out[BOARD].p.x, out[BOARD].p.z).y) * n.y) - max(height, 0);
    this.carried = clamp(this.carried + (low && under > 0.08 && above > 0.18 ? dt : -4 * dt), 0, 0.6);
    const stretch = f ? 0 : smooth(this.carried, 0.12, 0.4) * smooth(above, 0.1, 0.3);
    if (stretch > 0.01) {
      topple.subVectors(hips.p, out[HEAD].p).addScaledVector(n, -topple.dot(n)); // away from the head, along the snow
      if (topple.lengthSq() > 0.001) {
        u.copy(topple.normalize()).multiplyScalar(520 * stretch * dt);
        b.push(BOARD, out[BOARD].p, u);
        b.push(PELVIS, hips.p, u.multiplyScalar(-1));
      }
    }
    let most = 0; // how high the higher end is, and for how long already
    if (press > 0.01)
      for (let k = -1; k <= 1; k += 2) {
        v.set(0, 0, 0.6 * k).applyQuaternion(out[BOARD].q).add(out[BOARD].p);
        const g = this.ground.sample(v.x, v.z), up = (v.y - g.y) / Math.hypot(g.gx, 1, g.gz) - max(height, 0) - 0.08, force = 330 * press * (1 + 1.2 * this.propped) * smooth(up, 0, 0.45);
        most = max(most, up);
        if (force < 1) continue;
        // Standing straight up on its other tip it cannot be pressed down, only tipped over: away from the hips.
        const steep = smooth(abs(edgeOn.set(0, 0, k).applyQuaternion(out[BOARD].q).dot(n)), 0.6, 0.95);
        topple.copy(v).sub(hips.p).addScaledVector(n, -topple.dot(n));
        if (topple.lengthSq() < 0.01) topple.set(n.x, 0, n.z);
        u.copy(n).multiplyScalar(-1).addScaledVector(topple.normalize(), 1.3 * steep).multiplyScalar(force * dt);
        b.push(BOARD, v, u);
        b.push(PELVIS, hips.p, u.multiplyScalar(-1));
      }
    this.propped = clamp(this.propped + (most > 0.3 ? dt : -3 * dt) * 1.6, 0, 1);
    b.step(dt);
    this.#read();

    // Thrown onto his feet, the board flat on the snow below him and hardly turning any more: a player who wants on catches it and rides away.
    if (!f && this.tossed && this.rush > 0.5 && this.#overFeet(out, speed)) this.poise += dt;
    else this.poise = 0;
    if (this.poise > 0.05) return (this.caught = true);
    // ---- done? The board lies below and the body has come to rest
    const ready = gather > 0.02 && out[BOARD].q.angleTo(this.goalQ) < 0.8 + 0.3 * this.rush + 0.4 * this.still && this.off < 0.38 + 0.25 * this.still;
    // Nobody gets up out of a somersault. He lies on the snow and slides for a moment: only that counts as the end of the fall.
    const flat = v.set(0, 1, 0).applyQuaternion(out[CHEST].q).dot(n) > -0.55 && height < (this.up === 'kneel' ? 0.5 : 0.36) && abs(this.roll) < 6.5; // sliding on his seat counts as well, or he would lie down again only to get up
    this.flat = flat ? this.flat + dt : max(0, this.flat - dt);
    this.still = lying > 0.9 && this.flat > (lerp(0.55, 0.45, this.rush) + 0.28 * smooth(this.fell, 7, 12) + 0.3 * smooth(this.fell, 13, 20)) * (1 - 0.8 * smooth(this.time, 1.8, 3.8)) && speed < 1.1 + this.rush + 11 * this.on ? this.still + dt : 0;
    if (this.phase === 'slide' && speed < 0.5) this.phase = 'rest';
    const wait = lerp(0.2 + min(this.pain, 1) * 1.3, 0.04 + 0.5 * hurt, this.rush);
    if (climbs < -1.5 && this.time < 6) return false; // still dropping: the gloves would stop on the snow, the shoulders not, and the elbows fold in one blow
    // Not in the middle of a bounce, or half on his face: who sits up needs his seat on the snow.
    if (this.up === 'sit' && this.time < 6 && (height > 0.3 || climbs > 0.7 || v.set(1, 0, 0).applyQuaternion(out[CHEST].q).dot(n) < -0.25)) return false;
    if (!f && this.up !== null && lying > 0.7 && this.time > 4.6 && speed < 4 + 6 * (this.time - 4.6)) return ((this.on = max(this.on, smooth(speed, 1, 2.5))), true); // with the speed he has // whatever the snow does, nobody lies there for ever
    // In a hurry he does not wait for the board to lie right either: he spins on his seat and brings it round while he comes up (see rise).
    if (this.whip > 3 && this.time < 7) return false; // not while the board still whips round him
    return !f && this.up !== null && this.still > wait && (ready || this.still > lerp(4, 0.12 + 0.5 * hurt, smooth(this.rush, 0.4, 0.9)));
  }
  #overFeet(out, speed) {
    const board = out[BOARD], s = this.ground.sample(board.p.x, board.p.z);
    if (speed > 12 || abs(this.roll) > 6 || this.whip > 4 || this.shock > 0.35 || (board.p.y - s.y) / Math.hypot(s.gx, 1, s.gz) > 0.2) return false;
    if (abs(this.velocity.dot(n)) > 2 || v.set(0, 1, 0).applyQuaternion(board.q).dot(n) < 0.85 || v.set(0, 1, 0).applyQuaternion(out[CHEST].q).dot(n) < 0.65) return false;
    const up = u.subVectors(out[PELVIS].p, board.p).dot(n);
    return up > 0.3 && u.addScaledVector(n, -up).length() < 0.4;
  }
  /** Face up: sit and stand on the heel side, facing down the hill. Face down: up over the knees, facing the hill. */
  #side(out) {
    const face = v.set(1, 0, 0).applyQuaternion(out[CHEST].q).dot(n) + 0.5 * u.set(1, 0, 0).applyQuaternion(out[PELVIS].q).dot(n);
    return face > (this.up === 'sit' ? -0.55 : this.up ? 0.25 : -0.15) ? 'sit' : 'kneel';
  }
  /** The frame to get up in: board across the hill, the body on the uphill side of it. */
  #stand(hips, n) {
    down.set(0, -1, 0).addScaledVector(n, n.y);
    if (down.lengthSq() < 0.0016) down.set(1, 0, 0).applyQuaternion(this.body.out[PELVIS].q).multiplyScalar(this.up === 'sit' ? 1 : -1).addScaledVector(n, -down.dot(n));
    down.normalize();
    front.copy(down).multiplyScalar(this.up === 'sit' ? 1 : -1);
    basis(n, front, tilted);
    this.q.copy(tilted);
    this.goalQ.copy(tilted).multiply(turn(Z, this.up === 'sit' ? 0.45 : -1.35));
  }
  /** How far the board still has to go round the hips, over the snow, signed. Half a turn is the same both ways: stay with the way once taken. */
  #round(hips, board) {
    v.subVectors(board, hips).addScaledVector(n, -v.dot(n));
    if (v.lengthSq() < 0.01) return 0;
    const left = Math.atan2(relq2.crossVectors(v, down).dot(n), v.dot(down));
    if (abs(left) > 2.4 && this.sense) return this.sense * (left * this.sense > 0 ? abs(left) : 2 * PI - abs(left));
    this.sense = Math.sign(left) || 1;
    return left;
  }
  #protect(n, speed, lying, height) {
    const A = this.#aim, out = this.body.out, curl = 0.4 + 0.55 * (1 - lying) + 0.2 * this.shock + 0.5 * this.over * (1 - lying), t = this.time;
    A[PELVIS].q.identity();
    A[BELLY].q.setFromAxisAngle(Z, -0.3 * curl);
    A[CHEST].q.setFromAxisAngle(Z, -0.62 * curl);
    A[HEAD].q.copy(A[CHEST].q).multiply(turn(Z, lerp(-0.75 - 0.3 * this.over, this.up === 'kneel' ? 0.35 : -0.4, lying)));
    // Where would the hands meet the snow? Along the flight, down to the hill.
    u.copy(this.body.velocity).multiplyScalar(0.12).addScaledVector(n, -1).normalize().applyQuaternion(q.copy(out[CHEST].q).conjugate());
    const can = smooth(u.x + 0.35 * -u.y, -0.35, 0.3) * (1 - lying) * smooth(1.6 - height, 0, 0.6);
    const drag = lying * smooth(this.flat, 0.08, 0.35), open = this.up === 'kneel' ? 0 : drag; // the tumbling is over: arms and legs fall open and drag
    const calm = max(lying * (1 - smooth(speed, 1.5, 4)), drag);
    for (let i = 0; i < 2; i++) {
      const k = 2 * i - 1, arm = A[ARM + 2 * i].q, flail = (1 - lying) * (1 - can) * 0.5;
      // guard: elbows in front of the ribs, gloves by the face
      arm.copy(A[CHEST].q).multiply(turn(X, -k * (0.3 + 0.35 * flail + (0.12 + 0.14 * k) * lying))).multiply(turn(Z, 0.85 + 0.35 * flail * sin(t * 9 + i * 2) - 0.35 * lying));
      v.copy(u).multiplyScalar(-1);
      v.z -= k * 0.22;
      relq.copy(A[CHEST].q).multiply(basis(v, X, half));
      arm.slerp(relq, can);
      // The reflex before the snow: arms fly out and circle, for as long as there is still something to save.
      const panic = (1 - smooth(t, 0.3, 0.7)) * (1 - lying) * smooth(height, 0.35, 0.6);
      relq.copy(A[CHEST].q).multiply(turn(X, -k * (1.05 + 0.35 * sin(t * 13 + i * 2.2)))).multiply(turn(Z, 0.5 * sin(t * 13 + 1.6 + i * 2.2)));
      arm.slerp(relq, panic * 0.8);
      // and in the slide they keep working
      arm.multiply(turn(X, lying * 0.14 * sin(t * 5.1 + i * 2.7 + sin(t * 2.3)))).multiply(turn(Z, lying * 0.16 * sin(t * 4.3 + i * 1.9)));
      // Lying still the guard comes down: hands on the snow beside or behind the hips, or beside the head when face down.
      relq.copy(A[CHEST].q).multiply(turn(X, -k * (this.up === 'kneel' ? 0.6 : 0.42))).multiply(turn(Z, this.up === 'kneel' ? 1.5 : -0.65));
      arm.slerp(relq, calm);
      A[FORE + 2 * i].q.copy(arm).multiply(turn(Z, lerp(lerp(1.65 - 0.5 * lying, 0.4, can), this.up === 'kneel' ? 1.5 : 0.3, calm)));
      A[HAND + i].q.copy(A[FORE + 2 * i].q).multiply(turn(Z, 0.35 * can));
      // In the tumble no knee keeps its angle.
      const high = smooth(out[BOARD].p.y - out[PELVIS].p.y, -0.05, 0.3), tuck = 1.1 * (high - 0.35) * lying + 0.3 * lying * k * sin(t * 4.1) + (1 - lying) * clamp((this.roll - 4) / 5, -0.8, 0.9) + (1 - lying) * 0.3 * k * sin(t * 5.3 + 1) + 0.35 * this.shock * (1 - lying);
      const thigh = A[THIGH + 2 * i].q.setFromAxisAngle(X, -k * 0.22).multiply(turn(Z, lerp(lerp(1.0, lerp(this.up === 'kneel' ? 0.12 : 0.5, 0.95, this.swing * lying) - 0.35 * open, lying), 1.35, this.over) + 0.4 * tuck));
      A[SHIN + 2 * i].q.copy(thigh).multiply(turn(Z, -lerp(lerp(1.15, lerp(this.up === 'kneel' ? 0.3 : 0.75, 1.5, this.swing * lying) - 0.7 * open, lying), 1.6, this.over) - 0.75 * tuck));
      if (this.buckle > 0.01) {
        thigh.slerp(relq.setFromAxisAngle(X, -k * 0.22).multiply(turn(Z, 2)), this.buckle);
        A[SHIN + 2 * i].q.slerp(half.copy(relq).multiply(turn(Z, -2.3)), this.buckle);
      }
      A[FOOT + i].q.copy(A[SHIN + 2 * i].q);
    }
    A[BOARD].q.copy(A[FOOT].q);
  }

  /** The body ploughs: a soft valley behind trunk, head, hands and board, in the same snow the board writes in. */
  plough(tracks) {
    const m = this.body.marks;
    for (const g of GROUPS) (g.n = g.x = g.z = g.deep = g.wide = 0);
    for (let i = 0; i < m.count; i++) {
      const k = m[i], g = GROUPS[GROUP[k.segment]];
      g.n++;
      g.x += k.point.x;
      g.z += k.point.z;
      g.deep = max(g.deep, k.depth);
      g.wide = max(g.wide, k.radius);
    }
    const soft = 1 - this.ground.surface(this.center.x, this.center.z, 0), bare = this.ground.surface(this.center.x, this.center.z, 1) > 0.4;
    for (const g of GROUPS) {
      if (!g.n || bare) {
        g.at = null;
        continue;
      }
      const x = g.x / g.n, z = g.z / g.n, from = g.at, dx = from ? x - from.x : 9, dz = from ? z - from.z : 9, d = Math.hypot(dx, dz);
      if (d < 0.08) continue;
      if (d < 1.6) tracks.add((x + from.x) / 2, (z + from.z) / 2, Math.atan2(dx, -dz), d / 2 + 0.03, g.size + g.wide, (0.018 + 0.05 * soft + 0.38 * g.deep) * g.weight, 0.25);
      g.at = { x, z };
    }
  }
  /** The body lies still: choose the exact spot and start to rise. The board goes where it will stand, right below the hips. */
  rise() {
    if (this.caught) return this.#catch();
    const hips = this.body.out[PELVIS].p, s = this.ground.sample(hips.x, hips.z);
    n.set(-s.gx, 1, -s.gz).normalize();
    this.up = this.#side(this.body.out);
    this.#stand(hips, n);
    this.p.copy(hips).addScaledVector(down, this.up === 'sit' ? 0.52 : 0.66);
    this.p.y = this.ground.height(this.p.x, this.p.z);
    this.ground.sample(this.p.x, this.p.z);
    this.phase = 'rise';
    this.got = 0;
    // Facing down a steep hill he only has to lean forward; on the flat the arm has to lift him, and that takes longer.
    this.help = smooth(Math.hypot(s.gx, s.gz), 0.12, 0.5);
    this.tempo = 0.9 + 0.2 * dice(hips.x, hips.z);
    const hurt = smooth(this.pain, 0.12, 1);
    this.long = 3.7 - 0.4 * this.rush * (1 - hurt) + 0.8 * min(this.pain, 1) * (1 - 0.35 * this.rush);
    this.long *= this.tempo * (1.06 - 0.16 * this.help);
    // He gets up from how he is: someone who already sits does not lie down first.
    v.set(0, 1, 0).applyQuaternion(this.body.out[CHEST].q).applyQuaternion(relq.copy(this.q).conjugate());
    // How far he has sat up already is how steep his back is, whichever way he lies: on his side he lies as well.
    const steep = Math.asin(clamp(v.y, -1, 1));
    this.from = clamp(min(steep - PI / 2, Math.atan2(v.x, v.y)), -1.3, -0.25);
    if (this.up === 'sit') this.got = 0.2 * this.long * smooth(this.from, -1.2, -0.3);
    // The board may still lie on the wrong side when he has waited long enough: then he turns on his seat with it, never pulls it past his hips.
    v.subVectors(hips, this.p).applyQuaternion(relq.copy(this.q).conjugate());
    u.subVectors(this.body.out[BOARD].p, this.p).applyQuaternion(relq);
    this.pivot.copy(v).setY(0);
    const a0 = Math.atan2(-(u.z - v.z), u.x - v.x), a1 = Math.atan2(v.z, -v.x);
    this.arc = Math.atan2(Math.sin(a0 - a1), Math.cos(a0 - a1));
    if (abs(this.arc) < 0.35) this.arc = 0;
    this.long += (0.5 - 0.25 * this.rush * (1 - hurt)) * abs(this.arc);
    // He leans on the arm that is lower already. So he comes up over the rear hand or the front one.
    this.hand = this.body.out[HAND].p.y - this.ground.height(this.body.out[HAND].p.x, this.body.out[HAND].p.z) + 0.06 < this.body.out[HAND + 1].p.y - this.ground.height(this.body.out[HAND + 1].p.x, this.body.out[HAND + 1].p.z) ? 0 : 1;
    // On his back he can swing his legs up to help; on his side he cannot, there the hands push him up from where they lie.
    this.flatBack = smooth(u.set(1, 0, 0).applyQuaternion(this.body.out[CHEST].q).dot(n), 0.4, 0.85);
    for (let i = 0; i < 2; i++) this.palms[i].copy(this.body.out[HAND + i].p).sub(this.p).applyQuaternion(relq.copy(this.q).conjugate());
    this.body.stop();
    // What is left of the slide dies away while getting up.
    this.velocity.addScaledVector(n, -this.velocity.dot(n)).clampLength(0, max(2.5, 13 * smooth(this.on, 0, 0.15)));
    this.fast = smooth(this.velocity.length(), 2.2, 5);
    this.long *= 1 - 0.08 * this.fast; // the slide itself lifts him over the edge
    this.got *= 1 - 0.08 * this.fast;
    this.first = this.got / this.long; // where in the movement he begins
    this.way = this.up === 'kneel' ? 'over the knees' : this.fast > 0.5 ? 'out of the slide' : this.arc ? 'spin on the seat' : this.hand ? 'rear hand' : 'front hand';
  }
  /** On his feet already: the frame is the board as it runs. */
  #catch() {
    const board = this.body.out[BOARD], s = this.ground.sample(board.p.x, board.p.z);
    n.set(-s.gx, 1, -s.gz).normalize();
    this.p.set(board.p.x, s.y, board.p.z);
    basis(n, front.set(1, 0, 0).applyQuaternion(board.q), this.q);
    this.velocity.addScaledVector(n, -this.velocity.dot(n)).clampLength(0, 13);
    Object.assign(this, { phase: 'rise', up: 'feet', way: 'on his feet', got: 0, first: 0, long: 0.8, fast: 1, arc: 0 });
    this.body.stop();
  }
  /** Knees deep, arms out, the board comes round into the way he slides. Returns 0..1. */
  #regain(w, dt, stand) {
    this.got += dt;
    this.velocity.multiplyScalar(exp(-0.4 * dt));
    if (this.obstacles?.(this.p.x, this.p.y + 0.6, this.p.z, 0.35, HIT)) this.velocity.setScalar(0);
    this.p.addScaledVector(this.velocity, dt);
    const s = this.ground.sample(this.p.x, this.p.z), t = this.got / this.long;
    this.p.y = s.y;
    n.set(-s.gx, 1, -s.gz).normalize();
    this.velocity.addScaledVector(n, -this.velocity.dot(n));
    v.copy(this.velocity).applyQuaternion(relq.copy(this.q).conjugate());
    const off = Math.atan2(-v.x * (v.z > 0 ? -1 : 1), abs(v.z)); // nose or tail first, whichever is nearer
    way.setFromAxisAngle(n, off * (1 - exp(-4 * smooth(v.length(), 1, 4) * dt)));
    basis(n, front.set(1, 0, 0).applyQuaternion(this.q).applyQuaternion(way), this.q);
    stand(w);
    const deep = 1 - smooth(t, 0.1, 1);
    w.hips.y -= 0.14 * deep;
    w.ease = lerp(0.75, 1, smooth(t, 0, 0.6));
    return t;
  }
  /** Fill the wish of getting up; `stand` fills in the standing pose. Returns 0..1. */
  lift(w, dt, time, stand) {
    this.#feel(dt);
    if (this.caught) return this.#regain(w, dt, stand);
    this.got += dt * (1 + 0.6 * this.rush) * (1 - 0.4 * min(this.pain, 1) * (1 - this.rush));
    const t = this.got / this.long, tired = min(this.pain, 1);
    const drag = lerp(3.2, 0.55, this.fast) * (1 - smooth(this.got / this.long, 0.72, 0.95)); // the edge brakes until he stands over it, then he lets the board run
    this.velocity.multiplyScalar(exp(-drag * dt));
    if (this.fast && this.obstacles?.(this.p.x, this.p.y + 0.6, this.p.z, 0.35, HIT)) this.velocity.setScalar(0);
    this.p.addScaledVector(this.velocity, dt);
    this.p.y = this.ground.height(this.p.x, this.p.z);
    if (this.fast && dt > 0) {
      // On the move the hill turns under him.
      const s = this.ground.sample(this.p.x, this.p.z), was = wasQ.copy(this.q);
      n.set(-s.gx, 1, -s.gz).normalize();
      this.#stand(this.p, n);
      this.q.copy(was.slerp(this.q, 1 - exp(-7 * dt)));
      this.velocity.addScaledVector(n, -this.velocity.dot(n));
    }
    stand(w);
    // Without a slide to pull him up, sitting up is work: slower, over the elbow, with the shoulder low until the arm is straight.
    const sit = this.up === 'sit', sitting = sit, work = sit ? (1 - this.fast) * smooth(-this.from, 0.5, 1) : 0, a = smooth(t, this.from < -0.6 ? 0.07 : 0, 0.32 + 0.12 * work), swing = smooth(t, 0.24 + 0.1 * work, 0.56 + 0.02 * work), up = smooth(t, sitting ? 0.62 : 0.52, sitting ? 0.97 : 0.9), k = 1 - up;
    keep.copy(w.hips);
    // ---- the way of the hips. On the back: sit up, pull the heels close, lean over the knees, push. Face down: push up onto the
    // knees, bring the hips back over the board, stand.
    const lean = this.hand ? 1 : -1, tuck = sit && this.arc ? smooth(t, this.first, this.first + 0.08) * (1 - smooth(t, this.first + 0.14, this.first + 0.3)) : 0;
    if (sit) hipsAt.set(lerp(-0.68, -0.47, smooth(t, 0.26, 0.56)) + 0.16 * tuck, 0.125, 0.05 * lean * sin(PI * smooth(t, 0.05, 0.55)));
    else hipsAt.set(lerp(lerp(0.66, 0.52, a), 0.38, swing), lerp(lerp(0.18, 0.3, a), 0.36, swing), 0);
    // After a hard crash the first push fails: the elbow gives way, he drops back, and tries again.
    const fail = smooth(this.pain, 0.4, 0.9) * (1 - 0.5 * this.rush) * (1 - this.fast), slump = fail * (smooth(t, 0.3, 0.37) * (1 - smooth(t, 0.38, 0.44)) - 0.8 * smooth(t, 0.38, 0.44) * (1 - smooth(t, 0.46, 0.54)));
    hipsAt.y += 0.09 * slump;
    if (!sit) hipsAt.y -= 0.05 * fail * smooth(t, 0.4, 0.54) * (1 - smooth(t, 0.56, 0.68));
    w.knees = sit ? 0 : 1 - swing;
    // First forward, low, until the weight is over the feet; only then up.
    const over2 = smooth(t, sit ? 0.44 : 0.42, sit ? 0.76 : 0.8), stand2 = smooth(t, sit ? 0.5 : 0.56, 1);
    w.hips.set(lerp(hipsAt.x, keep.x, over2), lerp(hipsAt.y + (sit ? 0.16 : 0) * over2, keep.y, stand2), lerp(hipsAt.z, keep.z, over2));
    // The weight has to come over the feet before the legs can lift it. Facing down a slope the hill does a part of that.
    v.set(0, 1, 0).applyQuaternion(relq.copy(this.q).conjugate());
    if (sit) w.hips.x += (0.1 - 0.16 * clamp(v.x / v.y, 0, 0.6)) * smooth(t, 0.46, 0.76) * (1 - smooth(t, 0.78, 1));
    // Still sliding, the edge brakes him: he leans back against that, or he would go over the front.
    u.copy(this.velocity).applyQuaternion(relq);
    w.hips.x -= clamp((1.35 * drag * u.x * w.hips.y) / 9.81, -0.28, 0.28) * smooth(t, 0.42, 0.62);
    const bend = sit ? lerp(lerp(this.from, -0.25, a), 0.9, swing) + (0.42 - 0.2 * this.fast) * over2 + 0.25 * tuck : lerp(1.4, 1.5, swing), strain = 0.05 * tired * sin(time * 7.3) * k;
    q.setFromAxisAngle(Y, 0.1).multiply(turn(Z, -bend * 0.45 + strain));
    w.pelvis.slerpQuaternions(relq.copy(q), half.copy(w.pelvis), up);
    // The trunk turns towards the hand it leans on.
    // Nobody sits up straight from the back: over the rear side, on that hand, and the shoulder stays with it until the hips are up.
    // Then he sinks onto that arm, the elbow bends under the weight, and straightens to throw the hips over the feet.
    const load = smooth(t, 0.36, 0.48) * (1 - smooth(t, 0.5, 0.64)), over = sit ? (0.55 + 0.4 * work) * sin(PI * smooth(t, 0, 0.42 + 0.12 * work)) + 0.34 * swing + 0.3 * load : 0;
    q.setFromAxisAngle(Y, sit ? -0.75 * lean * smooth(t, 0.05, 0.3) * k * (1 - 0.6 * tuck) : 0.1).multiply(turn(Z, -bend)).multiply(turn(X, strain + lean * over * (1 - 0.25 * tuck) - 0.16 * min(slump, 0) * (sit ? lean : 0.6))).multiply(turn(Z, 0.22 * slump));
    w.chest.slerpQuaternions(relq.copy(q), half.copy(w.chest), smooth(t, sit ? 0.68 : 0.66, 1));
    // Shake the head clear, then look at the way ahead.
    const shake = 0.4 * tired * sin(t * 26) * smooth(t, 0.12, 0.2) * (1 - smooth(t, 0.34, 0.42));
    gaze.set(1, sit ? -0.35 + 0.3 * up + 0.2 * smooth(t, 0, 0.08) * (1 - smooth(t, 0.14, 0.3)) - 0.45 * smooth(t, 0.2, 0.34) * (1 - smooth(t, 0.5, 0.7)) : -0.7 + 0.7 * up, -0.3 - shake).normalize();
    look(q, gaze, Y);
    w.head.slerpQuaternions(q, half.copy(w.head), up);
    // ---- board on its uphill edge
    w.board.q.slerp(q.setFromAxisAngle(Z, sit ? 0.32 : -1.3 + 0.1 * swing), k * (sit ? 1 : 1 - 0.4 * smooth(t, 0.46, 0.6)));
    w.board.p.y += k * (sit ? 0.045 : 0.115);
    // Where the force comes from: lying on his back he swings his legs up, and as board and boots come down they pull the chest up.
    const swung = (t - this.first) / 0.3, rock = sit && this.from < -0.6 && swung < 1 ? sin(PI * smooth(swung, 0, 1)) * (1 - 0.5 * this.fast) * this.flatBack : 0;
    // The sole turns to the sky with them: a flat board that rises would lift the hips off the snow.
    w.board.p.y += 0.28 * rock;
    w.board.p.x -= 0.08 * rock;
    w.board.q.multiply(turn(Z, 0.85 * rock));
    // ---- hands on the snow, really on it, until the weight stands on the board: the rear hand beside the hip, or both under the shoulders
    relq.copy(w.pelvis).conjugate().multiply(w.chest);
    chestAt(w.hips, w.pelvis, half.slerpQuaternions(ONE, relq, 0.5), w.chest, chestP);
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1, early = sit && i !== this.hand, at = u2.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP);
      // On his knees he brings the hands back towards the board, one after the other, before he pushes himself up from them.
      const turnOf = i === this.hand ? 0.09 : 0, walk = sit ? 0 : smooth(t, 0.34 + turnOf, 0.46 + turnOf), step = sin(PI * walk);
      // The hand he leans on comes along with the hips, always a little behind them.
      if (sit) place.set(w.hips.x - lerp(0.1, 0.24, smooth(t, 0.5, 0.75)), 0, s * lerp(0.4, 0.34, over2));
      else place.set(0.92 - 0.3 * walk, 0, s * lerp(0.25, 0.3, walk));
      if (sit) place.lerp(this.palms[i], (1 - smooth(t - this.first, 0, 0.24)) * (1 - smooth(this.palms[i].x - this.pivot.x, -0.15, 0.05))); // a hand across the legs comes back at once
      place.y = this.#over(place) + 0.07 + 0.06 * step; // pressed into it, not laid on top
      // It lets go when the arm is straight and the weight has gone over the feet, not at a given time: nobody leans on a hand that does not reach the snow.
      const reach = 1 - smooth(at.distanceTo(place), 0.45, 0.57);
      const push = 1 - (early ? smooth(t, 0.24, 0.52) : smooth(t, 0.56, 0.92)), touch = push * smooth(t, 0.04, 0.2) * lerp(1, reach, smooth(t, 0.4, 0.5)) * (1 - min(2 * step, 1)) * (1 - smooth(this.palms[i].y, 0.1, 0.25) * (1 - smooth(t - this.first, 0.12, 0.24))) * (early ? 1 - smooth(t, 0.2, 0.3) : 1);
      // The free hand reaches forward over the knees for balance.
      v.set(0.42 + 0.1 * load, -0.26 + 0.1 * up + 0.12 * load + 0.08 * s * over2 * (1 - stand2), s * (0.24 + 0.12 * over2 * (1 - stand2))).applyQuaternion(q.setFromAxisAngle(Y, 0.1)).add(at);
      if (sit && early) {
        const low2 = smooth(t, 0.4, 0.54) * (1 - smooth(t, 0.58, 0.8));
        u.set(0.38, 0, s * 0.42); // beside the knee, not behind it
        u.y = this.#over(u) + 0.07;
        v.lerp(u, low2);
      }
      v.lerp(w.wrist[i], smooth(t, early ? 0.72 : 0.56, 1));
      w.wrist[i].copy(v).lerp(place, push);
      // On its way from behind the hip to the front the hand goes over the knee, not through it.
      const round = sin(PI * push);
      w.wrist[i].z += s * 0.1 * round;
      w.wrist[i].y += (early ? 0.3 : 0.06) * round;
      w.wrist[i].x += (early ? 0.1 : 0) * round;
      w.elbow[i].lerp(u.set(sit ? -0.5 : -0.35, 0.15, s * 0.9), max(push, round, early ? smooth(t, 0.34, 0.42) * (1 - smooth(t, 0.72, 0.92)) : 0)).normalize(); // reaching forward, the elbow stays outside the knee
      w.hand[i].slerp(q.setFromAxisAngle(Z, sit ? 0.5 : 1.1), push);
      w.curl[i] = lerp(w.curl[i], -0.1, push);
      w.knee[i].set(1, 0, s * (abs(STANCE[i]) + 0.25 * k) + (sit ? 0.22 * lean * sin(PI * smooth(t, 0.1, 0.6)) : 0));
      w.hold[i].firm = touch;
      w.hold[i].p.copy(w.wrist[i]); // what he holds on to goes with the hand: left on the snow it pulled the arm back as he let go
      w.hold[i].q.copy(sit ? PALM_BACK : PALM_FRONT);
    }
    w.hips.y = max(w.hips.y, 0.135 + this.#over(w.hips));
    // The board lay on the wrong side: he spins on his seat, all of him, until it points down the hill.
    const spun = max(0.34, this.first + 0.24);
    if (this.arc && t < spun) {
      const round = this.arc * (1 - smooth(t, this.first + 0.01, spun));
      spinQ.setFromAxisAngle(Y, round);
      for (const p of [w.hips, w.board.p, ...w.wrist, w.hold[0].p, w.hold[1].p]) {
        const snow = this.#over(p);
        p.sub(this.pivot).applyQuaternion(spinQ).add(this.pivot);
        p.y += this.#over(p) - snow; // the snow is higher or lower over there
      }
      for (const o of [w.pelvis, w.chest, w.head, w.board.q, w.hold[0].q, w.hold[1].q]) o.premultiply(spinQ);
      for (const d of [...w.knee, ...w.elbow]) d.applyQuaternion(spinQ);
    }
    // Nobody reaches with a locked elbow: near its full length the arm would have to snap straight and fold again.
    if (!this.arc || t >= spun)
      for (let i = 0; i < 2; i++) {
        const long = v.subVectors(w.wrist[i], u.copy(AT.shoulder[i]).applyQuaternion(w.chest).add(chestP)).length();
        if (long > 0.46) w.wrist[i].copy(u).addScaledVector(v, (0.46 + 0.075 * (1 - exp(-(long - 0.46) / 0.075))) / long);
      }
    for (const p of w.wrist) p.y = max(p.y, this.#over(p) + 0.06); // reaching forward with the chest still low, a hand slides over the snow, not into it
    w.ease = lerp((sit ? 0.36 : 0.45) - 0.08 * tired, 0.9, max(smooth(t, 0.55, 1), this.rush * 0.5 * smooth(t - this.first, 0, 0.35))) * lerp(sit ? 0.7 : 0.9, 1, a);
    return this.fast > 0.5 && t > 0.9 ? 1 : t; // on the move he does not stand up straight first, he rides
  }
  floor = at => this.#over(at);
  /** Snow above the flat plane of the frame at a place in it. */
  #over(at) {
    v2.copy(at).applyQuaternion(this.q).add(this.p);
    n.copy(Y).applyQuaternion(this.q);
    return clamp((this.ground.height(v2.x, v2.z) - v2.y) * n.y + at.y, -0.3, 0.3);
  }
}
// A flat hand on the snow, fingers away from the body.
const PALM_BACK = new Quaternion().setFromAxisAngle(Z, 0.9), PALM_FRONT = new Quaternion().setFromAxisAngle(Z, 1.25);
// Which furrow a segment belongs to: trunk, head, either arm, legs and board.
const GROUPS = [{ size: 0.3, weight: 1 }, { size: 0.08, weight: 0.7 }, { size: 0.05, weight: 0.8 }, { size: 0.05, weight: 0.8 }, { size: 0.26, weight: 0.8 }];
const GROUP = { [PELVIS]: 0, [BELLY]: 0, [CHEST]: 0, [HEAD]: 1, [HAND]: 2, [FORE]: 2, [ARM]: 2, [HAND + 1]: 3, [FORE + 2]: 3, [ARM + 2]: 3, [BOARD]: 4, [FOOT]: 4, [FOOT + 1]: 4, [SHIN]: 4, [SHIN + 2]: 4, [THIGH]: 0, [THIGH + 2]: 0 };
/** The same place always throws the same, so a film shows the fall it recorded. */
const dice = (x, z) => { const k = sin(x * 127.1 + z * 311.7) * 43758.5453; return k - Math.floor(k); };
const u2 = new Vector3(), f0 = steer => (steer ? 0 : 1), HIT = {}, wasQ = new Quaternion(), spinQ = new Quaternion();
const way = new Quaternion(), relq2 = new Vector3();
const ARMS = new Float64Array(29).fill(1), keep = new Vector3(), hipsAt = new Vector3(), v2 = new Vector3();
