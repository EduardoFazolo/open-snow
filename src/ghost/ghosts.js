// His own runs, joined to the game: where one begins and ends, Tab back to its beginning, and an old run that rides along: as a line on the snow (line.js), as himself in
// breath (body.js), or both. How a run is written is in run.js, which one is shown in pick.js, where they are kept in store.js, the list on the mountain in list.js.
import { Vector3 } from 'three';
import { Writer, Way } from './run.js';
import { NEAR, LEAST, pick, lines, spare } from './pick.js';
import { all, keep, drop } from './store.js';
import { Line } from './line.js';
import { Body } from './body.js';
import { List } from './list.js';
import { settings } from '../settings.js';
import { page } from '../ui/pages.js';
settings.define({ 'ghost.show': 'none', 'ghost.which': 'last', 'ghost.lines': 1, 'ghost.run': '', 'ghost.met': false });
const some = () => settings.get('ghost.show') !== 'none';
page('Ride', 2, [
  { name: 'ghost.show', label: 'Your old runs', kind: 'choice', choices: [['none', 'Hidden'], ['line', 'Line'], ['ghost', 'Ghost'], ['both', 'Line and ghost']], hint: 'As a line on the snow, as somebody who rides with you, or both' },
  { name: 'ghost.which', label: 'Which run', kind: 'choice', choices: [['last', 'Last'], ['best', 'Best'], ['chosen', 'Chosen']], hint: 'Chosen: in the list on the mountain from above', when: some },
  { name: 'ghost.lines', label: 'How many lines', kind: 'slider', from: 1, to: 5, step: 1, shown: v => String(v), when: () => /line|both/.test(settings.get('ghost.show')) },
]);
const REST = 20, // seconds he stands before the run is over
  MINUTE = 60,
  UNSAVED = 'No room left on the disk. New runs and shaped snow stay only while the game is open; it keeps trying to save them.',
  FAR = 700, // metres: nobody sees a ghost from further away
  { min, max, hypot, exp } = Math,
  soft = (a, b, x) => ((x = min(max((x - a) / (b - a), 0), 1)), x * x * (3 - 2 * x)),
  apart = (a, b) => hypot(a.x - b.x, a.z - b.z);
export class Ghosts {
  runs = []; // all that are kept, without the one he is on
  state = 'off'; // 'off' (on foot, in a lift), 'wait' (he stands at the beginning), 'on'
  writer = new Writer();
  #ways = new Map(); // id: the run laid out, for those that are shown
  #was = new Vector3(); // where he was in the last picture
  #out = {};
  #names = new Map();
  #lost = new Set(); // runs that found no room in the store
  #told = 0; // 1: he must hear of it, 2: he has
  constructor({ terrain, ground, resort, play, day, ui, cam, scene, setHour }) {
    Object.assign(this, { terrain, ground, play, day, ui, cam, setHour });
    this.line = new Line(terrain);
    scene.add(this.line.mesh);
    const near = resort.people?.crowd.near;
    if (near) {
      this.body = new Body(terrain, near, ground, play.afoot);
      scene.add(this.body.mesh);
    }
    this.meshes = [this.line.mesh, ...(this.body ? [this.body.mesh] : [])];
    this.list = new List(this);
    // The dip of the picture when he is set back, and one quiet line of words.
    const box = (id, css) => ui.el.appendChild(Object.assign(document.createElement('div'), { id, style: css }));
    this.dip = box('dip', 'position:absolute;inset:0;background:#dfe9f5;opacity:0;pointer-events:none;transition:none');
    ui.el.prepend(this.dip);
    this.hint = box('hint', 'position:absolute;left:0;right:0;bottom:12vh;max-width:34em;margin:0 auto;text-align:center;font-weight:600;font-size:15px;opacity:0;pointer-events:none;transition:none');
    this.hint.setAttribute('role', 'status');
    addEventListener('keydown', e => {
      if (e.code !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      if (ui.mode === 'ride' && !play.replaying) e.preventDefault(); // the page's own buttons stay where they are
    });
    addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => document.hidden && this.save());
    for (const k of ['ghost.show', 'ghost.which', 'ghost.run', 'ghost.lines']) settings.on(k, () => (this.stale = true), false);
    this.ready = all().then(runs => {
      const got = new Set(this.runs.map(r => r.id));
      this.runs.push(...runs.filter(r => !got.has(r.id) && r.bytes?.length));
      this.#tidy();
    });
  }
  get #riding() {
    return this.ui.mode === 'ride' && !this.ui.sight.on;
  }
  /** Before the ride moves on: what he pressed. */
  before() {
    if (!this.#riding) return;
    const { input } = this.play;
    if (input.hit('restart')) this.restart();
  }
  restart() {
    const { play } = this,
      to = play.begun;
    if (!to || play.walking || play.suited || play.ride) return false;
    const hour = this.hour;
    this.end();
    play.restart(to);
    this.terrain.snowDay.back(to);
    if (hour !== undefined && Math.abs(this.day.hour - hour) > 0.1) this.setHour(hour); // the light of that run
    this.dip.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
    if (!settings.get('ghost.met')) this.#meet();
    return true;
  }
  /** The first time: both, of the last run, and one line that says what it is. */
  #meet() {
    settings.set('ghost.met', true);
    if (some()) return; // he has chosen already
    settings.set('ghost.show', 'both');
    this.say('Your last run rides with you. What you see of it: Settings, Ride.', 6500);
  }
  say(words, long, always) {
    if (!always && !settings.get('ride.hints')) return;
    this.hint.textContent = words;
    this.hint.animate([{ opacity: 0 }, { opacity: 0.95, offset: 0.08 }, { opacity: 0.95, offset: 0.85 }, { opacity: 0 }], { duration: long });
  }
  /** Something of his could not be saved: said once, when he is there to see it. */
  unsaved() {
    this.#told ||= 1;
  }
  async #keep(run) {
    if (await keep(run)) return this.#lost.delete(run.id);
    if (!this.#lost.size) this.again = MINUTE;
    this.#lost.add(run.id);
    this.unsaved();
    return false;
  }
  /** What found no room before, one after another until one finds none again. Nothing is ever deleted to make room. */
  async #retry() {
    this.again = MINUTE;
    for (const id of [...this.#lost]) {
      const run = this.runs.find(r => r.id === id);
      if (!run) this.#lost.delete(id); // forgotten meanwhile, or the one he is on, which is saved again by itself
      else if (!(await this.#keep(run))) return;
    }
  }
  /** After the ride has moved on. */
  after(dt) {
    if (this.#told === 1) this.#told = 2, this.say(UNSAVED, 9000, true);
    if (this.#lost.size && (this.again -= dt) <= 0) this.#retry();
    const { play } = this,
      { rider: r, at } = play;
    if (play.walking || play.suited || play.ride) {
      if (this.state !== 'off') this.end(), (this.state = 'off');
      this.from = null;
    } else {
      if (play.begun !== this.from) {
        this.end();
        this.from = play.begun;
        this.state = 'wait';
        this.stale = true;
        this.hour = this.day.hour;
        this.time = null;
      }
      if (this.state === 'wait' && !play.ready && !play.strapping && this.from && (r.vel.length() > 0.6 || play.falling)) this.#begin();
      else if (this.state === 'on' && r.craft.name !== this.writer.start.craft) this.#anew(); // from the board on to skis: another run
      else if (this.state === 'on') this.#write(dt);
    }
    const { history } = this.terrain.snowDay;
    if (history) history.paths.home = this.from; // the marks of earlier riders there stay ready for Tab
    if (this.stale) this.#choose();
    this.#ride(dt);
    this.#was.copy(at);
  }
  #begin() {
    const now = Date.now();
    this.state = 'on';
    this.id = now.toString(36) + Math.floor(Math.random() * 1296).toString(36);
    this.date = now;
    this.still = 0;
    this.saved = this.named = 0;
    this.#names.clear();
    this.writer.begin({ ...this.from, hour: this.day.hour, craft: this.play.rider.craft.name });
    this.writer.add(this.play.rider, this.play.at, this.ground, this.play.falling, 0);
    this.time = this.way && apart(this.way.run, this.from) <= NEAR ? 0 : null; // side by side from the first metre, or else he waits
    this.body?.begin();
  }
  /** What he rode up to here is one run, and where he stands now the next one begins. */
  #anew() {
    const { play } = this, { at, rider: r } = play;
    this.end();
    this.from = play.begun = { x: at.x, z: at.z, heading: r.heading };
    this.state = 'wait';
    this.hour = this.day.hour;
    this.stale = true;
  }
  #write(dt) {
    const { play, writer: w } = this,
      { rider: r, at } = play;
    // Standing is not written: it goes in as one pause when he sets off again, and is no part of the run when he does not.
    if (!play.falling && r.grounded && r.vel.length() < 0.4) {
      if ((this.still += dt) > 1) {
        if (this.still > REST) this.#anew();
        return;
      }
      w.add(r, at, this.ground, false, dt);
      return;
    }
    w.add(r, at, this.ground, play.falling, dt + max(this.still - 1, 0));
    this.still = 0;
    if (w.t - this.named > 1) {
      this.named = w.t;
      const p = this.ui.piste(at.x, at.z);
      if (p?.name) this.#names.set(p.name, (this.#names.get(p.name) ?? 0) + 1);
    }
    if (w.t - this.saved > MINUTE) {
      this.saved = w.t;
      (window.requestIdleCallback ?? setTimeout)(() => this.save());
    }
  }
  /** The run up to now as it goes into the store, or null when it is too short to remember. */
  #run() {
    const { writer: w } = this;
    if (this.state !== 'on' || w.long < LEAST) return null;
    let name = '',
      most = 0;
    for (const [n, k] of this.#names) if (k > most) (name = n), (most = k);
    return { id: this.id, date: this.date, name, ...w.facts, bytes: w.bytes() };
  }
  save() {
    const run = this.#run();
    if (run) this.#keep(run);
  }
  end() {
    const run = this.#run();
    if (this.state === 'on') this.state = 'wait';
    if (!run) return;
    this.runs.push(run);
    this.#keep(run);
    this.#tidy();
  }
  #tidy() {
    const gone = spare(this.runs, settings.get('ghost.run'));
    if (gone.length) {
      this.runs = this.runs.filter(r => !gone.includes(r.id));
      drop(gone);
    }
    this.stale = true;
    this.list.stale = true;
  }
  forget(id) {
    this.runs = this.runs.filter(r => r.id !== id);
    drop([id]);
    if (settings.get('ghost.run') === id) settings.set('ghost.run', '');
    this.#tidy();
  }
  /** Which one rides along, and which lines lie on the snow. */
  #choose() {
    this.stale = false;
    const show = settings.get('ghost.show'),
      looked = this.looked && this.runs.find(r => r.id === this.looked), // the one he looks at from above
      first = show === 'none' ? null : pick(this.runs, settings.get('ghost.which'), { from: this.from, id: settings.get('ghost.run') }),
      drawn = looked ? [looked] : show === 'line' || show === 'both' ? lines(this.runs, first, settings.get('ghost.lines')) : [],
      shown = new Set([...drawn, first].filter(Boolean).map(r => r.id));
    for (const id of [...this.#ways.keys()]) if (!shown.has(id)) this.#ways.delete(id);
    const way = first && this.#way(first);
    if (way !== this.way) {
      this.way = way;
      this.time = null;
      this.body?.begin();
    }
    const key = drawn.map(r => r.id).join();
    if (key !== this.key) {
      this.key = key;
      this.line.set(drawn.map((r, i) => ({ way: this.#way(r), strength: 1 / (1 + 0.55 * i) })).filter(l => l.way));
    }
  }
  #way(run) {
    let w = this.#ways.get(run.id);
    if (w === undefined) {
      try {
        w = Object.assign(new Way(run.bytes, this.ground), { run });
      } catch {
        w = null; // written by another version of the game
      }
      this.#ways.set(run.id, w);
    }
    return w;
  }
  #ride(dt) {
    const { body, way, play } = this,
      show = settings.get('ghost.show');
    this.line.me.value.copy(play.at);
    this.line.bold.value = 1;
    this.line.mesh.visible = this.line.points > 1;
    if (!body) return;
    body.mesh.visible = false;
    if (!way || this.state !== 'on' || (show !== 'ghost' && show !== 'both')) return;
    if (this.time === null) {
      // He began somewhere else: the ghost comes along where he first crosses its line.
      const w = this.#was;
      if (apart(w, play.at) < 8) this.time = way.meets(w.x, w.z, play.at.x, play.at.z);
      if (this.time === null) return;
      body.begin();
    } else this.time += dt;
    if (this.time > way.duration) return;
    const o = way.at(this.time, this.#out),
      eye = this.cam.position,
      d = hypot(o.x - play.at.x, o.y - play.at.y, o.z - play.at.z),
      e = hypot(o.x - eye.x, o.y + 0.9 - eye.y, o.z - eye.z);
    if (e > FAR) return void (this.seen = false);
    if (!this.seen) body.begin(), (this.seen = true), (this.down = 0);
    this.down += ((o.fallen ? 1 : 0) - this.down) * (1 - exp(-6 * dt)); // a fall is not acted again: he blows away, and is there when he rides on
    body.fade.value = soft(1.2, 3.4, d) * soft(1, 3, e) * (1 - this.down) * soft(0, 0.8, way.duration - this.time);
    body.pose(way, this.time, dt);
    body.mesh.visible = body.fade.value > 0.01;
  }
  /** The rider waits, seen from the mountain above or in a pause. */
  aloft() {
    if (this.stale) this.#choose();
    const { mode } = this.ui;
    this.line.mesh.visible = mode !== 'title' && this.line.points > 1;
    this.line.bold.value = mode === 'map' ? 1.6 : 1;
    if (!this.body) return;
    if (mode === 'title' || mode === 'map') this.body.mesh.visible = false;
    else this.body.still();
    this.list.update();
  }
  /** Films, saved rides and the title show none of it. */
  hide() {
    for (const m of this.meshes) m.visible = false;
  }
  /** From the list on the mountain: look at one, take one along, start where it began. */
  look(id, room) {
    this.looked = id;
    this.stale = true;
    const run = this.runs.find(r => r.id === id),
      way = run && this.#way(run);
    this.ui.marks.run = null;
    if (way) {
      const pts = (this.ui.marks.run = []);
      let x, z;
      for (let i = 0; i < way.n; i++) {
        if (way.cut(i)) pts.push(null);
        else if (i && i < way.n - 1 && hypot(way.x[i] - x, way.z[i] - z) < 12) continue;
        pts.push([(x = way.x[i]), way.y[i] + 1.5, (z = way.z[i])]);
      }
      this.ui.sight.frame(pts.filter(Boolean), room ?? undefined);
    }
  }
  take(id) {
    settings.set('ghost.met', true);
    settings.set('ghost.run', id);
    settings.set('ghost.which', 'chosen');
    if (!/ghost|both/.test(settings.get('ghost.show'))) settings.set('ghost.show', 'both');
  }
  go(run) {
    this.ui.drop(run.x, run.z, run.heading);
    this.play.ready = true;
  }
}
