// The menu in the headset: a small pause board, and beside it the map (map.js) where this mountain has one. Aiming is done in the room. The snow, the light and the day stay the game's.
import { Vector3, Quaternion } from 'three';
import { heading } from './seat.js';
import { Chart, mapped } from './map.js';
import { Sign, meet, squares } from './sign.js';
import { Beam, Steady } from './beam.js';
import { free, nearest } from '../wing/edges.js';

const up = new Vector3(0, 1, 0);
const ways = ['easy', 'novice', 'intermediate', 'advanced', 'expert'];
// What to do, one line at a time, each until he has done it or for so many seconds.
const tips = {
  ride: [['Lean forward to go'], ['Lean sideways to turn'], ['Lean back to brake'], ['B or Y: menu and map']],
  edge: [['Pull the trigger to leap', 60]],
  fly: [['Lean sideways to turn'], ['Lean forward to dive'], ['Lean back to climb'], ['Trigger: parachute', 40]],
  chute: [['Lean sideways to turn'], ['Lean back to land softly', 30]],
  down: [['A: back to the edge', 12]],
};
const held = (h, was) => h?.down.trigger > (was ? 0.25 : 0.55);
const menu = h => h?.down.b > 0.5;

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
  wide = 1.06; // metres
  told = { ride: { tip: 0, age: 0, done: [] } };
  steady = [new Steady(), new Steady()];
  looks = null; // the search for an edge to leap from, a little in every picture
  constructor(game) {
    this.game = game;
    if (!game.vr.over) return;
    this.sign = new Sign(game);
    this.beams = [new Beam(game), new Beam(game)];
    if (mapped) this.map = new Chart(game, top);
  }
  get tip() {
    return this.told.ride.tip;
  }
  #show() {
    const { vr, play } = this.game, { head } = vr, way = -heading(head.turn);
    this.choices ??= runs(play.resort.data.pistes);
    this.run = this.choices[this.index];
    const hang = (o, turn, far) => o.at.set(0, -0.1, -far).applyQuaternion(o.turn.setFromAxisAngle(up, way + turn)).add(head.at);
    // With a map both are before him at once, each turned towards him: the menu a little to the left, the map to the right.
    this.wide = this.map ? 0.8 : 1.06;
    hang(this, this.map ? 0.47 : 0, this.map ? 1.5 : 1.37);
    if (this.map) hang(this.map, -0.255, 1.6);
    this.open = this.told.ride.done[3] = true;
    this.hover = '';
    this.paused = play.paused;
    play.paused = true;
    play.input.clear();
    play.motors.stop();
    this.sign?.menu(this);
    this.map?.show();
  }
  #hide() {
    if (!this.open) return;
    const { play } = this.game;
    this.open = false;
    this.looks = null;
    this.sign?.hide();
    this.map?.hide();
    this.beams?.forEach(b => b.hide());
    play.paused = this.paused;
    play.input.clear();
    // Wait for the whole pull to end, including a slow release below the click threshold.
    // The other hand can brake immediately after choosing Go on.
    const { left, right } = this.game.vr.hands;
    this.release.left = left?.down.trigger > 0.06;
    this.release.right = right?.down.trigger > 0.06;
  }
  #go(place) {
    const { play } = this.game;
    play.leaveLift();
    if (play.flying || play.falling) play.restart(place); // out of the air, or out of the snow, first
    if (play.walking) play.wear(play.rider.craft.name);
    play.restart(place);
    this.#there();
  }
  /** In the suit, on his feet, at an edge to leap from. No edge far and wide: where he is. */
  #perch(place) {
    const { play } = this.game;
    play.leaveLift();
    if (!play.suited) {
      const { x, z } = play.walking ? play.walker.pos : play.rider.pos;
      if (!play.walking) play.restart(place ? { ...place, heading: place.yaw } : { x, z, heading: play.rider.heading });
      play.wear('suit');
    }
    if (place) (play.wing.from = place), play.again();
    this.told.edge = null;
    this.#there();
  }
  #there() {
    const { play, vr, ui } = this.game;
    vr.recentre();
    play.update(0);
    ui.onPlace?.();
    this.#hide();
  }
  #pick(id) {
    const { play, day, vr, setHour } = this.game;
    if (id === 'go') return this.#hide();
    if (id === 'leave') {
      this.#hide();
      return vr.end();
    }
    if (id === 'next' && this.run) {
      this.index = (this.index + 1) % this.choices.length;
      return this.#go(top(this.run, play.ground));
    }
    if (id === 'suit') return this.#edge(play.walking ? play.walker.pos : play.rider.pos);
    if (id === 'board' || id === 'skis') play.wear(id);
    if (id === 'earlier' || id === 'later') {
      setHour((day.hour + (id === 'earlier' ? 23 : 1)) % 24);
      if (this.map?.living) this.map.living.hour = day.hour;
    }
    this.sign?.menu(this);
  }
  #edge({ x, z }) {
    const { ground, wing } = this.game.play;
    this.looks = nearest(ground, { x, z }, { clear: free(wing) });
    this.sign?.menu(this);
  }
  #aim(hand, point) {
    if (!meet(hand, this.at, this.turn, this.wide, this.wide, point)) return '';
    const x = (point.x + 0.5) * 800, y = (0.5 - point.y) * 800;
    for (const [id, a, b, w, h] of squares) if (x >= a && x <= a + w && y >= b && y <= b + h) return id;
    return '';
  }
  /** Before Play reads any buttons. A trigger already down never selects a row on opening. */
  step(dt = 0) {
    const { left, right } = this.game.vr.hands, [one, two] = this.steady, b = menu(left) || menu(right), toggle = b && !this.down,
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
    if (this.looks) {
      for (let t = performance.now(), got; performance.now() - t < 3; ) if ((got = this.looks.next()).done) return (this.looks = null), this.#perch(got.value), true;
    }
    const hands = [one.step(dt, left), two.step(dt, right)], a = this.#aim(hands[0], this.l), c = this.#aim(hands[1], this.r), hover = pullL && a ? a : c || a;
    this.sign?.dots(this.l, this.r);
    if (this.hover !== hover) {
      this.hover = hover;
      this.sign?.menu(this);
      if (hover) this.#tick(hover === a ? left : right, 0.2, 10);
    }
    if ((pullL && a) || (pullR && c)) this.#tick(pullL && a ? left : right, 0.5, 24), this.#pick(pullL && a ? a : c);
    else {
      const place = this.map?.step(dt, hands, [pullL, pullR]);
      if (place) this.#tick(pullL ? left : right, 0.5, 24), place.fly ? this.#edge(place) : this.#go(place);
    }
    if (this.open) this.beams?.forEach((beam, i) => beam.show(hands[i], Math.max((i ? this.r : this.l).z, this.map?.hits[i].z ?? 0, 0)));
    return true;
  }
  /** The glove feels what the eye sees: a new choice, and the click. */
  #tick(hand, strength, ms) {
    if (this.game.play.motors.pad?.level > 0) hand?.buzz?.(strength, ms);
  }
  /** One suggestion at a time below the horizon, steady in the direction of travel. */
  hint(dt, body, seat, mode = 'ride') {
    if (this.open) return;
    const lines = tips[mode], told = mode && (this.told[mode] ??= { tip: 0, age: 0, done: [] });
    if (!told || told.tip === lines.length) return this.sign?.hide();
    const { done } = told, air = mode === 'fly' || mode === 'chute', long = () => lines[told.tip][1] ?? 3.8;
    told.age += dt;
    if (air) {
      const turned = Math.abs(body.bank) > 0.35, [forward, back] = mode === 'fly' ? [1, 2] : [9, 1];
      if (told.tip === 0 && told.age > 1) done[0] ||= turned;
      if (told.tip === forward && told.age > 1) done[forward] ||= body.dive > 0.35;
      if (told.tip === back && told.age > 1) done[back] ||= body.dive < -0.35;
    } else if (mode === 'ride') {
      done[0] ||= body.tuck > 0.24;
      done[1] ||= Math.abs(body.steer) > 0.28;
      done[2] ||= body.brake > 0.24;
    }
    if (told.age > long()) done[told.tip] = true;
    while (done[told.tip]) told.tip++, (told.age = 0);
    if (told.tip === lines.length) return this.sign?.hide();
    this.sign?.hint(lines[told.tip][0], seat, Math.min(1, told.age * 6, Math.max(0, long() - told.age) * 5));
  }
  end() {
    this.#hide();
    this.sign?.end();
    this.map?.end();
    this.beams?.forEach(b => b.close());
  }
}
