import { Vector3, Euler, MathUtils } from 'three';
import { AT, CHEST } from '../motion/skeleton.js';
import { SWAY } from './pose.js';
// The lens that flies with him. From behind it goes where he goes, a moment later, and looks down his way; it leans a little with the turn, the horizon stays calm. It keeps off the snow, trunks and walls
// with the means of the camera that rides (src/chase.js). Through his own eyes it lies at the back of his head like a wide helmet camera, fixed to him: what he sees of himself are gloves, sleeves and a bit of cloth, low at both sides.
const { clamp, lerp, smoothstep: smooth } = MathUtils, { sin, cos, min, max, abs, atan2, asin, exp, PI } = Math;
const UP = new Vector3(0, 1, 0), ease = (r, dt) => 1 - exp(-r * dt);
const want = new Vector3(), d = new Vector3(), side = new Vector3(), goal = new Vector3(), over = new Vector3(), turned = new Euler(0, 0, 0, 'YXZ');
// back, high: metres from his hips. down: how much further down than his way it looks, rad. Suit, close over the snow, canopy.
const SEATS = { suit: { back: 3.35, high: 0.66, down: 0.06 }, close: { back: 2.85, high: 0.54, down: 0.02 }, chute: { back: 10.6, high: 1.5, down: -0.01 } }; // under the canopy so far back that all of it is in the picture, over him
const EYES = { fly: [0.22, -0.1], leap: [0.18, 0.12], chute: [0.12, 0.02] }; // m over and before the root of his neck, as he looks: a lens on his helmet. So however his body lies against his way, his shoulders are under it and never in the picture. On the air, off the edge, under the canopy
const LOWEST = 0.23; // rad: his hips lie no further than that under the middle of the picture, or his boots leave it
const DEEP = 0.8; // rad: however steep he goes down, it looks no further down than that, and keeps the edge of the world in the picture
export class Follow {
  dir = new Vector3(0, 0, -1);
  #off = new Vector3();
  #lift = 0;
  #step = 0;
  #above = 0;
  #roll = 0;
  #seat = { ...SEATS.suit };
  #t = 0;
  fresh = true;
  /** Where he goes, as the lens follows it. */
  #along(play, wing, dt, quick) {
    const f = wing.flight, v = f.speed;
    want.copy(f.vel);
    // Slow, the way swings about; then his nose says where to look.
    if (v < 9) want.lerp(goal.set(sin(f.heading), -0.35, -cos(f.heading)).multiplyScalar(max(v, 1)), 1 - v / 9);
    want.normalize();
    if (wing.stage === 'chute') want.y = lerp(want.y, -0.12 - 0.12 * wing.lands, smooth(f.open, 0.2, 1)), want.normalize();
    if (this.fresh) this.dir.copy(want);
    const h0 = atan2(this.dir.x, -this.dir.z), p0 = asin(clamp(this.dir.y, -1, 1)), h1 = atan2(want.x, -want.z), p1 = DEEP * Math.tanh(asin(clamp(want.y, -1, 1)) / DEEP);
    const h = h0 + atan2(sin(h1 - h0), cos(h1 - h0)) * ease(quick, dt), p = p0 + (p1 - p0) * ease(quick * 0.8, dt);
    this.dir.set(sin(h) * cos(p), sin(p), -cos(h) * cos(p));
    play.idle += dt;
    if (play.idle > 1.4) (play.yaw *= 1 - ease(1.6, dt)), (play.pitch *= 1 - ease(1.6, dt));
    play.dir.copy(this.dir);
    return v;
  }
  #wide(cam, lens, v, dt) {
    const fov = lens + 9 * smooth(v, 20, 62);
    if (abs(fov - cam.fov) < 0.01) return;
    cam.fov += (fov - cam.fov) * ease(1.8, dt);
    cam.updateProjectionMatrix();
  }
  #shake(play, wing, v, much) {
    // What the air does to a lens in it: nothing in a glide, a fine tremble when he is fast or close, more when the cloth lets go.
    const t = this.#t, k = much * (0.0009 * smooth(v, 38, 66) + 0.0011 * wing.skim * smooth(v, 20, 50) + 0.0035 * wing.flight.strain * (wing.stage === 'chute' ? 0 : 1));
    play.cam.rotateX(k * (sin(t * 47) + sin(t * 71 + 1.3)));
    play.cam.rotateZ(k * 0.7 * sin(t * 39 + sin(t * 13)));
  }
  behind(play, wing, dt, lens) {
    const { cam, chase, ground } = play, f = wing.flight, at = wing.at, much = play.swings ?? 1, v = this.#along(play, wing, dt, 7.2);
    this.#t += dt;
    wing.pose.own = max(0, wing.pose.own - 3 * dt);
    const s = this.#seat, chute = wing.stage === 'chute' ? smooth(f.open, 0.1, 0.7) : 0, lands = wing.lands;
    for (const k of ['back', 'high', 'down']) s[k] += (lerp(lerp(SEATS.suit[k], SEATS.close[k], wing.skim), SEATS.chute[k] * (k === 'back' ? 1 - 0.4 * lands : 1), chute) - s[k]) * (this.fresh ? 1 : ease(chute ? 3.6 : 1.6, dt));
    d.copy(this.dir).applyAxisAngle(UP, play.yaw);
    side.crossVectors(d, UP).normalize();
    d.applyAxisAngle(side, clamp(play.pitch, -0.9, 0.9));
    over.crossVectors(side, d);
    // Pulling, he lies steeper than his way: seen straight from behind that is the thin edge of his wings. The lens rises with him, so one always looks on his back and the cloth.
    this.#above += (clamp(f.pitch - asin(clamp(this.dir.y, -1, 1)) - 0.05, 0, 0.5) * 1.15 * (1 - chute) - this.#above) * (this.fresh ? 1 : ease(4.5, dt));
    // The upright man at the edge and under the canopy has his middle higher than one who lies.
    goal.copy(d).multiplyScalar(-s.back).addScaledVector(UP, s.high * 0.55).addScaledVector(over, s.high * 0.45 + s.back * this.#above);
    // Out of a turn he swings across the picture first, then the view comes round.
    goal.addScaledVector(side, 0.5 * f.hand.bank.v * (1 - chute));
    if (this.fresh) this.#off.copy(goal), (this.#lift = this.#step = 0);
    this.#off.lerp(goal, ease(9, dt));
    const c = cam.position.copy(at).add(this.#off);
    const steps = f.air < 40 ? chase.aside(at, c, side) : 0;
    this.#step += (steps - this.#step) * ease(12, dt);
    c.addScaledVector(side, this.#step);
    if (f.air < 40) chase.clear(c);
    // Never through the snow, and never behind an edge he has just flown over: what counts is the highest ground between him and a little behind the lens.
    let low = 0;
    for (const t of [0.35, 0.6, 0.8, 1, 1.25]) {
      const x = at.x + (c.x - at.x) * t, z = at.z + (c.z - at.z) * t, line = at.y + (c.y - at.y) * t;
      low = max(low, (ground.height(x, z) + 0.55 + 1.1 * min(ground.surface?.(x, z, 1) ?? 0, 1) * t - line) / max(t, 0.6));
    }
    this.#lift += (low - this.#lift) * (this.fresh ? 1 : ease(low > this.#lift ? 16 : 2.4, dt));
    c.y += this.#lift;
    c.y = max(c.y, ground.height(c.x, c.z) + 0.45);
    // It looks where he goes, not at him; raised over an edge or over his back it looks down as far as it takes to keep all of him in the picture.
    const looks = asin(clamp(d.y, -1, 1)) - s.down - 0.05 * this.#lift, his = goal.copy(at).sub(c).normalize().y, keeps = asin(clamp(his, -1, 1)) + LOWEST, tilt = clamp(looks - 0.03 * Math.log1p(exp((looks - keeps) / 0.03)) * (1 - chute), -1.5, 1.5);
    goal.set(d.x, 0, d.z).normalize().multiplyScalar(cos(tilt)).setY(sin(tilt));
    cam.up.copy(UP);
    cam.lookAt(goal.add(c));
    const bank = clamp(f.bank * 0.1 * (1 - 0.4 * chute) + 0.05 * sin(f.roll), -0.105, 0.105) * much;
    this.#roll += (bank - this.#roll) * ease(4, dt);
    chase.settle(dt);
    cam.rotateZ(-this.#roll + (chase.rolled ?? 0) * 0.12 * much);
    c.y += (chase.thrown ?? 0) * much;
    this.#shake(play, wing, v, much);
    this.#wide(cam, lens, v * (1 - chute), dt);
    this.fresh = false;
  }
  /** Through his own eyes, before he moves: where he looks. His hands go by it (pose.js). */
  looks(play, wing, dt) {
    const { cam } = play, f = wing.flight, { pose } = wing, much = play.swings ?? 1;
    this.#along(play, wing, dt, 11);
    const chute = wing.stage === 'chute' ? smooth(f.open, 0.3, 0.9) : 0;
    pose.own = this.fresh ? 1 : min(1, pose.own + 3 * dt);
    // The horizon leans with his shoulders, a third of it and slower; a dodge only sways it.
    const roll = (f.bank * lerp(0.42, 0.25, chute) + SWAY * sin(f.roll)) * much;
    this.#roll += (roll - this.#roll) * ease(6, dt);
    const { view } = pose, up = pose.up;
    turned.set(asin(clamp(this.dir.y, -1, 1)) * 0.86 - 0.04 + 0.05 * chute, -atan2(this.dir.x, -this.dir.z), -this.#roll);
    view.q.setFromEuler(turned);
    const place = k => lerp(EYES.fly[k], lerp(EYES.leap[k], EYES.chute[k], chute), up);
    view.at.set(0, place(0), -place(1));
    view.high = Math.tan((cam.fov * PI) / 360);
    view.wide = view.high * cam.aspect;
  }
  /** And after he has moved: the lens is fixed to him, so nothing of him slides through the picture in a quick pull. */
  eyes(play, wing, dt, lens) {
    const { cam, ground, figure } = play, f = wing.flight, much = play.swings ?? 1, chute = wing.stage === 'chute' ? smooth(f.open, 0.3, 0.9) : 0, chest = figure.world[CHEST];
    this.#t += dt;
    const { view } = wing.pose, c = cam.position.copy(AT.neck).applyQuaternion(chest.q).add(chest.p).add(goal.copy(view.at).applyQuaternion(view.q));
    c.y = max(c.y, ground.height(c.x, c.z) + 0.3);
    cam.rotation.set(clamp(turned.x + play.pitch, -1.5, 1.3) + (play.chase.thrown ?? 0) * 0.3 * much, turned.y + play.yaw, turned.z, 'YXZ');
    play.chase.settle(dt);
    this.#shake(play, wing, f.speed, much);
    this.#wide(cam, lens, f.speed * (1 - chute), dt);
    if (figure.ahead) (figure.ahead.value = 2), (figure.trunk = figure.thrown = false), figure.hide.fill(false), (figure.hide[2] = true);
    this.fresh = false;
  }
}
