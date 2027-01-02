// The living map of the website (site/map/) on a large sheet beside the menu: he points at a run, pulls the trigger and stands on it.
// It has its own program on its own canvas and is drawn only while something on it moves and only as long as the menu is open: the ride pays nothing for it. It comes when the menu is opened for the first time.
// Trigger on a run: there. Trigger beside one, or the grip anywhere: the mountain is taken hold of and moved. Stick: closer, further, round.
import { Quaternion, Vector2, Vector3 } from 'three';
import ready from '../../site/ready.json' with { type: 'json' };
import { worn } from '../graphics.js';
import { id } from '../mountain.js';
import { uniform } from '../shared.js';
import { high, metres } from '../ui/units.js';
import { amber, box, hang, ink, meet, panel, paper, quiet, text } from './sign.js';

const W = 1440, H = 900, RATIO = 1.8, w = W / RATIO, h = H / RATIO, FOOT = 104, // dots of the sheet, and the points its names and lines are made for
  COLOUR = { green: '#3f9b57', blue: '#2f74c8', red: '#c8372f', black: '#1d1d1f', free: '#c98a1b' },
  { abs, exp, hypot, sign } = Math,
  dead = v => (abs(v) < 0.25 ? 0 : (v - sign(v) * 0.25) / 0.75);

/** Is there a fast map of this mountain? */
export const mapped = ready.some(m => m.id === id);

/** Where he stands when he points at this place of a run: on its line, looking down it, never so near its end that nothing is left to ride; near its beginning, at the top of it.
    begin(points): the top of a run clear of its lift. ground.height(x, z). */
export function start(run, spot, ground, begin) {
  let best = null;
  for (const part of run.parts ?? [run.pts]) {
    const pts = part.map(p => [p[0], p.at(-1)]);
    if (ground.height(...pts[0]) < ground.height(...pts.at(-1)) - 2) pts.reverse(); // some are written down from below
    const path = [], far = Infinity;
    let at = 0, near = far;
    for (let i = 1; i < pts.length; i++) {
      const [x, z] = pts[i - 1], dx = pts[i][0] - x, dz = pts[i][1] - z, n = Math.max(1, Math.round(hypot(dx, dz) / 5));
      for (let j = 0; j < n; j++) {
        path.push([x + (dx * j) / n, z + (dz * j) / n]);
        const d = hypot(path.at(-1)[0] - spot.x, path.at(-1)[1] - spot.z);
        if (d < near) (near = d), (at = path.length - 1);
      }
    }
    if (path.length && (!best || near < best.near)) best = { near, at, path, pts };
  }
  if (!best) return null;
  const { path, pts } = best, at = Math.min(best.at, Math.max(path.length - 31, 0)); // 150 m are left to ride
  if (at < Math.max(20, path.length * 0.08)) return begin({ pts }, ground);
  const [x, z] = path[at], [a, b] = path[Math.min(at + 6, path.length - 1)];
  return { x, z, heading: Math.atan2(a - x, z - b) };
}

export class Chart {
  at = new Vector3();
  turn = new Quaternion();
  wide = 1.5; // metres
  living = null;
  run = null; // the one that is lit
  place = null; // and where on it he would stand
  #canvas = null;
  #next = null; // what the map wants to do for its next picture
  #held = null; // the hand that has taken hold of the mountain
  #spot = [0, 0];
  hits = [new Vector3(0, 0, -1), new Vector3(0, 0, -1)]; // where the two hands point at it (`meet` in sign.js)
  constructor(game, begin) {
    this.game = game;
    this.begin = begin;
    this.points = [0, 1, 2].map(() => uniform(new Vector2(-1, -1)));
    this.mesh = panel(game, H, this.points, W, this.wide);
  }
  show() {
    const { game, living } = this, { play } = game;
    hang(this.mesh, game.vr, this.at, this.turn, this.wide);
    this.run = this.place = this.#held = null;
    const p = play.walking ? play.walker.pos : play.rider.pos;
    this.here = { x: p.x, z: p.z, r: 0 };
    if (!living) return this.#load(), this.#paint();
    living.here(this.here);
    living.hour = game.day.hour;
    living.wake();
    this.#paint();
  }
  hide() {
    this.#let();
    this.mesh.visible = false;
    for (const p of this.points) p.value.set(-1, -1);
    if (worn) this.#close(); // a headset by itself has no room for a second landscape while he rides
  }
  async #load() {
    if (this.#canvas) return;
    const canvas = (this.#canvas = document.createElement('canvas'));
    canvas.setPointerCapture = () => {}; // its hands are rays, no finger the page could follow
    this.line = 'The map is on its way';
    try {
      const { open } = await import('../../site/map/map.js'),
        map = await open(canvas, id, { hour: this.game.day.hour, room: () => ({ left: 0, right: 0, top: 0, bottom: FOOT / RATIO }), off: { w, h, ratio: RATIO, reach: 20, beat: f => ((this.#next = f), 1) } });
      if (this.#canvas !== canvas) return map.close();
      this.living = map;
      map.here(this.here);
      map.on('over', got => { this.run = got?.run ?? null; this.#paint(); }); // prettier-ignore
      map.on('lost', () => this.#close());
      this.line = null;
    } catch (e) {
      console.warn('no map in the headset', e);
      this.line = 'The map did not come. Close the menu and open it again.';
      this.#canvas = null;
    }
    if (this.mesh.visible) this.#paint();
  }
  #close() {
    const { living } = this;
    this.living = this.#canvas = this.#next = this.run = this.place = null;
    living?.close();
  }
  /** What the page would tell the map about a mouse. */
  #hand(what, [x, y]) {
    this.#canvas.dispatchEvent(new PointerEvent(what, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y }));
  }
  #let() {
    if (this.#held && this.living) this.#hand('pointerup', this.#spot);
    this.#held = null;
  }
  /** One picture of the headset. hands: [left, right], pulls: has each just pulled its trigger? Gives the place he has chosen. */
  step(dt, hands, pulls) {
    const { living, points } = this, spots = hands.map((hand, i) => (meet(hand, this.at, this.turn, this.wide, (this.wide * H) / W, this.hits[i]) ? [(this.hits[i].x + 0.5) * w, (0.5 - (this.hits[i].y * W) / H) * h] : null)),
      fly = this.game.play.suited;
    spots.forEach((s, i) => (s ? points[i].value.set(s[0] / w, 1 - s[1] / h) : points[i].value.set(-1, -1)));
    let gone = null;
    if (living) {
      const k = this.#held?.i ?? (spots[1] && (pulls[1] || !pulls[0]) ? 1 : spots[0] ? 0 : spots[1] ? 1 : -1), spot = spots[k], hand = hands[k];
      if (this.#held) {
        const { trigger, grip } = hand?.down ?? {};
        if (spot) this.#hand('pointermove', (this.#spot = spot));
        if (!(this.#held.grip ? grip > 0.3 : trigger > 0.25)) this.#let();
      } else if (spot) {
        if (hypot(spot[0] - this.#spot[0], spot[1] - this.#spot[1]) > 0.5) this.#hand('pointermove', (this.#spot = spot));
        const { eye } = living, near = dead(-hand.stick.y), round = dead(hand.stick.x);
        if (near) eye.zoom(exp(near * 1.7 * dt), eye.pick(...spot)), (eye.moved = true), living.wake();
        if (round) living.turn(round * 1.5 * dt);
        if (fly) {
          const p = eye.pick(...spot);
          this.place = p && { x: p.x, z: p.z, fly };
        } else this.place = this.run && start(this.run, eye.pick(...spot) ?? { x: this.run.pts[0][0], z: this.run.pts[0][2] }, this.game.play.ground, this.begin);
        if (pulls[k] && this.place) gone = this.place;
        else if (pulls[k] || hand.down.grip > 0.6) (this.#held = { i: k, grip: !pulls[k] }), this.#hand('pointerdown', spot);
      } else if (this.run) this.#hand('pointerleave', this.#spot);
      if (!spot) this.place = null;
      const next = this.#next;
      if (next) (this.#next = null), next(performance.now()), this.#paint();
      const o = [0, 0], { place } = this;
      if (place && living.eye.put(place.x, living.eye.height(place.x, place.z) + 3, place.z, o)) points[2].value.set(o[0] / w, 1 - o[1] / h);
      else points[2].value.set(-1, -1);
    }
    return gone;
  }
  #paint() {
    const { mesh, living, run } = this, { map } = mesh.material, c = map.image.getContext('2d');
    c.save();
    c.clearRect(0, 0, W, H);
    c.beginPath();
    c.roundRect(0, 0, W, H, 34);
    c.clip();
    c.fillStyle = ink;
    c.fillRect(0, 0, W, H);
    if (living) {
      c.drawImage(this.#canvas, 0, 0, W, H);
      c.drawImage(living.sheet, 0, 0, W, H);
    } else if (this.line) text(c, this.line, 46, W / 2, H / 2 - 30, paper, W - 120);
    c.globalAlpha = 0.9;
    c.fillStyle = ink;
    c.fillRect(0, H - FOOT, W, FOOT);
    c.globalAlpha = 1;
    const y = H - FOOT / 2;
    if (run && !this.game.play.suited) {
      box(c, paper, 36, y - 23, 46, 46, 23);
      box(c, COLOUR[run.level] ?? quiet, 42, y - 17, 34, 34, 17);
      text(c, run.name || 'Run without a name', 50, 104, y, amber, 800, 'left');
      text(c, `${metres(run.len)} long, ${high(run.drop)} down`, 40, W - 40, y, paper, 480, 'right');
    } else if (living) {
      text(c, this.game.play.suited ? 'Trigger: the nearest edge to fly from' : 'Point at a run and pull the trigger', 46, 40, y, paper, 900, 'left');
      text(c, 'Stick: closer and round', 34, W - 40, y, quiet, 420, 'right');
    }
    c.restore();
    map.needsUpdate = true;
  }
  end() {
    this.#close();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
