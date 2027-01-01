// A small pause board. Aiming is done in the room. The snow, the light and the day stay the game's.
import { Vector3, Quaternion } from 'three';
import { heading } from './seat.js';
import { Sign, squares } from './sign.js';

const up = new Vector3(0, 1, 0), origin = new Vector3(), ray = new Vector3(), back = new Quaternion();
const ways = ['easy', 'novice', 'intermediate', 'advanced', 'expert'];
const tips = ['Lean forward to go', 'Lean sideways to turn', 'Lean back to brake'];
const held = (h, was) => h?.down.trigger > (was ? 0.25 : 0.55);
const menu = h => h?.down.b > 0.5;
const W = 1.06; // width in metres

/** Clear of the lift station, along the first part that drops (the same test as ?run). */
function top({ pts }, ground) {
  const path = [];
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1], dx = pts[i][0] - x, dz = pts[i][1] - z, n = Math.max(1, Math.round(Math.hypot(dx, dz) / 5));
    for (let j = 0; j < n; j++) {
      path.push([x + dx * j / n, z + dz * j / n]);
      const k = path.length - 9;
      if (k > 8 && ground.height(...path[k]) - ground.height(...path[k + 8]) > 2.5) return along(path[k], path[k + 5]);
    }
  }
  path.push(pts.at(-1));
  return along(path[0], path[Math.min(5, path.length - 1)]);
}
function along([x, z], [a, b]) {
  return { x, z, heading: Math.atan2(a - x, z - b) };
}
function runs(pistes) {
  const named = new Map();
  for (const p of pistes ?? []) {
    if (p.area || (p.kind && p.kind !== 'downhill') || p.pts.length < 2) continue;
    const name = p.name || p.ref || p;
    if ((named.get(name)?.pts.length ?? 0) < p.pts.length) named.set(name, p);
  }
  const grade = p => (ways.indexOf(p.level) + 1 || 6);
  return [...named.values()].sort((a, b) => grade(a) - grade(b) || b.pts.length - a.pts.length);
}

export class Board {
  at = new Vector3();
  turn = new Quaternion();
  l = new Vector3();
  r = new Vector3();
  open = false;
  release = { left: false, right: false };
  index = 0;
  done = [false, false, false];
  tip = 0;
  age = 0;
  constructor(game) {
    this.game = game;
    if (game.THREE && game.play.figure.root.parent) this.sign = new Sign(game);
  }
  #show() {
    const { vr, play } = this.game, { head } = vr;
    this.choices ??= runs(play.resort.data.pistes);
    this.run = this.choices[this.index];
    this.turn.setFromAxisAngle(up, -heading(head.turn));
    this.at.set(0, -0.1, -1.37).applyQuaternion(this.turn).add(head.at);
    this.open = true;
    this.hover = '';
    this.paused = play.paused;
    play.paused = true;
    play.input.clear();
    play.motors.stop();
    this.sign?.menu(this);
  }
  #hide() {
    if (!this.open) return;
    const { play } = this.game;
    this.open = false;
    this.sign?.hide();
    play.paused = this.paused;
    play.input.clear();
    // Wait for the whole pull to end, including a slow release below the click threshold.
    // The other hand can brake immediately after choosing Go on.
    const { left, right } = this.game.vr.hands;
    this.release.left = left?.down.trigger > 0.06;
    this.release.right = right?.down.trigger > 0.06;
  }
  #pick(id) {
    const { play, day, vr, setHour, ui } = this.game;
    if (id === 'go') return this.#hide();
    if (id === 'leave') {
      this.#hide();
      return vr.end();
    }
    if (id === 'next' && this.run) {
      play.leaveLift();
      if (play.walking) play.wear(play.rider.craft.name);
      play.restart(top(this.run, play.ground));
      this.index = (this.index + 1) % this.choices.length;
      vr.recentre();
      play.update(0);
      ui.onPlace?.();
      this.#hide();
      return;
    }
    if (id === 'board' || id === 'skis') play.wear(id);
    if (id === 'earlier' || id === 'later') setHour((day.hour + (id === 'earlier' ? 23 : 1)) % 24);
    this.sign?.menu(this);
  }
  #aim(hand, point) {
    point.z = -1;
    if (!hand?.seen || !hand.aim) return '';
    const { aim } = hand;
    origin.subVectors(aim.at, this.at).applyQuaternion(back);
    ray.set(0, 0, -1).applyQuaternion(aim.turn).applyQuaternion(back);
    if (ray.z > -0.001 || origin.z <= 0) return '';
    point.copy(origin).addScaledVector(ray, -origin.z / ray.z).divideScalar(W);
    if (Math.max(Math.abs(point.x), Math.abs(point.y)) > 0.5) return point.z = -1, '';
    point.z = 0.005;
    const x = (point.x + 0.5) * 800, y = (0.5 - point.y) * 800;
    for (const [id, a, b, w, h] of squares) if (x >= a && x <= a + w && y >= b && y <= b + h) return id;
    return '';
  }
  /** Before Play reads any buttons. A trigger already down never selects a row on opening. */
  step() {
    const { left, right } = this.game.vr.hands, b = menu(left) || menu(right), toggle = b && !this.down,
      l = held(left, this.left), r = held(right, this.right), pullL = l && !this.left, pullR = r && !this.right;
    this.down = b;
    this.left = l;
    this.right = r;
    this.release.left &&= left?.down.trigger > 0.06;
    this.release.right &&= right?.down.trigger > 0.06;
    if (toggle) {
      if (this.open) this.#hide();
      else this.#show();
      return true;
    }
    if (!this.open) return false;
    back.copy(this.turn).conjugate();
    const a = this.#aim(left, this.l), c = this.#aim(right, this.r), hover = pullL && a ? a : c || a;
    this.sign?.dots(this.l, this.r);
    if (this.hover !== hover) {
      this.hover = hover;
      this.sign?.menu(this);
    }
    if ((pullL && a) || (pullR && c)) this.#pick(pullL && a ? a : c);
    return true;
  }
  /** One suggestion at a time below the horizon, steady in the direction of travel. */
  hint(dt, body, seat) {
    if (this.tip === tips.length || this.open) return;
    this.age += dt;
    this.done[0] ||= body.tuck > 0.24;
    this.done[1] ||= Math.abs(body.steer) > 0.28;
    this.done[2] ||= body.brake > 0.24;
    if (this.age > 3.8) this.done[this.tip] = true;
    while (this.done[this.tip]) this.tip++, this.age = 0;
    if (this.tip === tips.length) return this.sign?.hide();
    this.sign?.hint(tips[this.tip], seat, Math.min(1, this.age * 6, Math.max(0, 3.8 - this.age) * 5));
  }
  end() {
    this.#hide();
    this.sign?.end();
  }
}
