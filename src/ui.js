import { overview } from './lay.js';
import { mountain } from './mountain.js';
import { Vector3 } from 'three';
import { LEVEL } from './ui/level.js';
import { Sight } from './ui/sight.js';
import { Marks } from './ui/marks.js';
import { settings } from './settings.js';
import { SettingsPage } from './ui/settings.js';
import './ui/choices.js';
import { high, metres, pace, paced, short, up } from './ui/units.js';
import { Voice } from './ui/voice.js';
import { css } from './ui/style.js';
import { Focus, key } from './ui/focus.js';
import { hint, sign } from './ui/glyphs.js';
import { controls, shown } from './ui/controls.js';
import { Touch } from './ui/touch.js';
import { Peaks } from './ui/peaks.js';
import { GEAR, SPORTS, Wheel } from './ui/wheel.js';
import { KINDS } from './handsnow/trim.js';
import { say } from '../site/say.js';
import { HOME } from '../site/address.js';
import { SIGN } from '../site/show.js';
settings.define({ 'hints.map': false, 'hints.ride': false }); // has he seen what the keys do there?
// Title, the lines of the ride, the pause, and the mountain seen from above. No screen is a page of its own: the camera leaves the rider, shows him the mountain he
// is on and comes back to him (src/ui/sight.js). Everything written on it is the surveyed resort (src/ui/marks.js).
const TITLE = ['Snow Trip', 'Simulator'], // its two lines
 
  READ = 14, // seconds: so long the hints of the first ride stay
  PRESSED = ['weather', 'map', 'pause', 'hush', 'bare', 'keys', 'view', 'lift']; // what the screens do for him, on the keys as on a pad
export class UI {
  mode = 'title';
  held = true; // the loading screen still stands before everything (src/opening/)
  tick = 0;
  constructor({ ground, resort, play, day, onStart }) {
    Object.assign(this, { ground, resort, play, day, onStart });
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const el = (this.el = Object.assign(document.createElement('div'), { id: 'ui' }));
    el.innerHTML = `<div id="shade"></div><div id="where"><i style="background:#fff"></i></div><div id="hud"><span id="pace"><b id="kmh">0</b> <span id="unit"></span><i id="legs"></i></span><span><b id="alt">0</b> <span id="short"></span></span><span id="trip"></span></div><div id="trick" role="status"></div><div id="tip"></div>
      <div id="map" class="off"><canvas></canvas><div id="spot"></div><div id="keys"></div></div>
      <div id="head" class="off"><button id="name" title="${say.map.change}" aria-label="${mountain.name}, ${say.map.change}"><strong></strong><i>${SIGN.down}</i></button><span></span></div>
      <div id="low"><button id="myruns"></button><button id="ask" aria-label="${say.game.keys}" title="${say.game.keys}"></button></div>
      <div id="clock"><canvas id="dial" width="152" height="152"></canvas><b id="time"></b></div>
      <div id="title"><div id="mast" class="first"><h1></h1><p></p></div><button id="go">Ride</button><button id="openmap">${say.game.map}</button><button id="mountains">${say.game.mountains}</button><button id="choose">Settings</button><button id="weather"></button><button id="hush"></button><button id="leave">Title</button><i id="glide"></i></div>`;
    el.querySelector('#head strong').textContent = mountain.name;
    document.body.append(el);
    const $ = (this.$ = id => el.querySelector('#' + id));
    this.dial = $('dial').getContext('2d');
    this.sight = new Sight({ cam: play.cam, ground });
    this.sight.landed = () => this.#arrived();
    this.marks = new Marks($('map').querySelector('canvas'), { ground, resort, cam: play.cam });
    $('go').onclick = () => (this.mode === 'pause' ? this.#resume() : this.#ride());
    $('openmap').onclick = () => this.#rise();
    $('mountains').onclick = () => {
      this.voice?.play('choose');
      location.href = HOME; // what he rode and shaped is kept when the page goes
    };
    $('myruns').onclick = e => this.runs?.open(!e.detail);
    this.peaks = new Peaks(this);
    $('name').onclick = () => this.peaks.open();
    $('ask').onclick = e => {
      this.#do('keys');
      if (e.detail) e.currentTarget.blur(); // pressed with the mouse: the next Space must not press it again
    };
    $('weather').onclick = () => {
      this.voice?.play('weather');
      this.onWeather?.();
    };
    this.page = new SettingsPage(this); // built when it is opened
    $('choose').onclick = () => this.#choose();
    $('hush').onclick = () => this.#hush();
    $('leave').onclick = () => this.#leave();
    const { input } = play;
    controls(input);
    this.focus = new Focus(input, { moved: () => this.voice?.play('move') });
    input.onLost = () => this.#unplugged();
    this.touch = new Touch(this, act => this.#do(act));
    this.wheel = new Wheel(el, play, () => this.voice); // board on or off, and held: what he goes by
    for (const name of ['controls.keys', 'controls.pad', 'controls.signs']) settings.on(name, () => (this.heldWas = null), false);
    this.#menu();
    this.#hands();
    addEventListener('keydown', e => {
      if (this.page.on) {
        if (this.play.input.is('hush', e.code) && !e.repeat) this.#hush();
        else this.page.key(e);
        return;
      }
      if (e.repeat || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.code === 'Escape') {
        if (this.wheel.on) this.wheel.close();
        else if (this.beside) this.beside.close();
        else if (this.mode === 'map') this.#back();
        else if (this.mode === 'pause' && performance.now() - this.since > 300) this.#resume();
        else this.#do('pause');
      } else for (const act of PRESSED) if (this.play.input.is(act, e.code) || (act === 'keys' && e.key === '?')) this.#do(act); // on some keyboards the question mark lies elsewhere
      if (e.code === 'Enter' && (this.mode === 'title' || this.mode === 'pause') && document.activeElement?.tagName !== 'BUTTON') $('go').click();
      if (this.mode === 'ride' && this.sight.on) this.sight.hurry = 2.4; // whoever is in a hurry presses something
    });
    // The Escape key first takes the mouse back from the page, and the page is told nothing else. Losing the mouse while riding is a pause.
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) return void (this.locked = document.pointerLockElement);
      if (this.wheel.on) return this.wheel.close(); // that Escape was meant for the wheel
      if (this.mode === 'ride' && !this.sight.on && !this.play.replaying && !this.play.manual && !this.play.hands?.busy) this.pause();
    });
    this.#index();
    settings.on('sound.off', off => {
      this.hushed = off;
      $('hush').textContent = off ? 'Silent' : 'Sound on';
      this.onMute?.(off);
    });
    settings.on('ride.units', () => {
      $('unit').textContent = pace();
      $('short').textContent = short();
    });
    this.show('title');
  }
  #do(act) {
    if (this.headset && (act === 'map' || act === 'view' || act === 'gear')) return;
    const { play, mode } = this,
      riding = mode === 'ride' && !this.sight.on;
    if (act === 'weather' && !play.replaying && mode !== 'library') {
      this.voice?.play('weather');
      this.onWeather?.();
    }
    if (act === 'map') {
      if (mode === 'map') this.#back();
      else if (riding || mode === 'pause' || (mode === 'title' && !this.sight.on)) this.#rise();
    }
    if (act === 'hush') this.#hush();
    if (act === 'bare') this.el.classList.toggle('off');
    if (act === 'keys' && (riding || mode === 'map') && !this.beside) {
      this.asked = !this.#told;
      this.tick = 1; // at once
      this.voice?.play('move');
      this.#explain();
    }
    if (!riding) return;
    if (act === 'pause') this.pause();
    if (act === 'view') play.toggleView();
    if (act === 'gear') this.wheel.ask();
    if (act === 'lift') play.toggleLift();
  }
  /** The screen that stands beside the mountain seen from above: his old runs, or the other mountains. */
  get beside() {
    return this.runs?.on ? this.runs : this.peaks.on ? this.peaks : null;
  }
  /** Do the hints stand there? By themselves only the first time, on the mountain as in the ride; later when he asks for them, until he asks again. */
  get #told() {
    if (this.mode === 'map') return this.asked ?? (settings.get('ride.hints') && !settings.get('hints.map'));
    return this.asked ?? (settings.get('ride.hints') && !settings.get('hints.ride') && this.play.stats.age < READ);
  }
  /** The words of the mountain seen from above: its name, and what is needed quietly. */
  #explain() {
    if (this.mode !== 'map') return;
    this.$('keys').hidden = !this.#told;
    this.$('head').lastElementChild.hidden = !settings.get('ride.hints') || settings.get('hints.map');
    this.$('myruns').hidden = !this.runs?.any;
  }
  /** Where words stand on it: no name of the mountain may be written there. */
  #taken() {
    const { beside, touch } = this,
      out = [],
      add = (e, by) => {
        const r = e?.getBoundingClientRect();
        if (r?.width) out.push([r.left - by, r.top - by, r.right + by, r.bottom + by]);
      };
    if (beside) add(beside.el, -30);
    else for (const e of [...this.$('head').children, this.$('keys'), this.$('myruns'), this.$('ask')]) add(e, 8);
    add(this.$('clock'), 6);
    if (touch.on) add(touch.end, 6);
    return out;
  }
  /** The pad, once a picture, in whatever screen he is (called right after `input.poll`). While he rides it is the game's; else it moves through the menus. */
  fingers(dt) {
    const { play, mode, sight, focus } = this,
      { input } = play,
      flying = mode === 'ride' && sight.on,
      riding = mode === 'ride' && !flying,
      map = mode === 'map' && !this.beside; // what stands beside the mountain is a screen like the others
    this.#signs();
    this.touch.update(dt);
    this.wheel.step(dt, riding && !play.replaying);
    input.menu = !riding && !map;
    if (riding || flying || map) focus.leave();
    if (!input.pad) return;
    if (riding) {
      for (const act of PRESSED) if (input.hit(act, 'pad') && !(act === 'lift' && play.walking && !play.suited)) return this.#do(act); // on foot that button is a snowball
    } else if (flying) {
      if (input.pressed()) sight.hurry = 2.4;
    } else if (map) {
      if (input.by !== 'pad') return;
      this.mouse = MIDDLE;
      MIDDLE.x = innerWidth / 2;
      MIDDLE.y = innerHeight / 2;
      sight.pad(input, play.quick, dt);
      if (sight.flying) return;
      if (input.pressed('b0') && this.marks.spot) {
        input.menu = true; // this press sets him down, it is no jump
        this.drop(this.marks.spot.x, this.marks.spot.z);
      } else if (input.pressed('b1') || input.pressed('b9') || input.hit('map', 'pad')) this.#back();
      else if (input.pressed('b3')) this.runs?.open(true);
      else if (input.pressed('b2')) this.peaks.open(true);
      else for (const act of ['weather', 'hush', 'bare', 'keys']) if (input.hit(act, 'pad')) this.#do(act);
    } else {
      if (mode === 'title' && input.pressed()) this.onStart?.();
      const first = focus.open(this.$('go')); // nothing lies over the row of words
      if (first && input.pressed('b9')) mode === 'pause' ? key('Escape') : this.$('go').click();
      else if (first && (input.pressed('b8') || input.pressed('b17'))) this.#do('map');
      else if (this.beside && (input.pressed('b8') || input.pressed('b9') || input.pressed('b17'))) this.beside.close();
      else if (this.page.on && (input.pressed('b4') || input.pressed('b5'))) this.page.turn(input.pressed('b5') ? 1 : -1);
      else focus.update(dt);
    }
  }
  /** What he holds now, in the hints: keys, letters or the signs of a PlayStation pad. */
  #signs() {
    const { input } = this.play,
      held = input.by === 'pad' ? shown(input) : input.by;
    if (held === this.heldWas) return;
    this.heldWas = held;
    this.tipWas = null;
    this.tick = 1; // the hints of the ride at once, not at their next turn
    this.el.dataset.by = input.by;
    if (input.by !== 'pad' && this.mouse === MIDDLE) this.mouse = null;
    this.$('name').lastElementChild.innerHTML = input.by === 'pad' ? sign('b2', held) : SIGN.down;
    this.$('head').lastElementChild.textContent = say.game.drop[held] ?? say.game.drop.pad;
    this.$('myruns').innerHTML = say.game.runs + (input.by === 'pad' ? ' ' + sign('b3', held) : '');
    this.$('ask').innerHTML = (input.by === 'pad' && hint(['?'], 'ride', input, held)?.join('')) || '?';
    if (held === 'touch') return void this.$('keys').replaceChildren(); // nobody has a key there
    this.$('keys').replaceChildren(
      ...this.#lines(
        held === 'keys'
          ? '<kbd>Click</kbd> drop in <kbd>Scroll</kbd> closer <kbd>Drag</kbd> move <kbd>Right drag</kbd> turn <kbd>Q</kbd><kbd>E</kbd> turn the sky <kbd>C</kbd> weather <kbd>M</kbd> back'
          : '<kbd>b0</kbd> set him down <kbd>aL</kbd> move <kbd>aR</kbd> turn and tilt <kbd>b7</kbd><kbd>b6</kbd> closer, farther <kbd>Q</kbd><kbd>E</kbd> turn the sky <kbd>C</kbd> weather <kbd>b1</kbd> back',
        'ride',
      ),
    );
  }
  #lines(html, where) {
    return lines(html, keys => hint(keys, where, this.play.input, shown(this.play.input)));
  }
  /** The pad he played with is gone: everything waits for him. */
  #unplugged() {
    this.play.motors.stop();
    if (this.mode !== 'ride' || this.play.replaying || this.play.manual) return;
    this.lost = true;
    if (!this.sight.on) this.pause(); // on the way down: as soon as he is there
  }
  /** The sound engine is there: the screens get their own voice in it. */
  join(sound) {
    this.sound = sound;
    this.voice = new Voice(sound.audio);
    this.onMute?.(this.hushed);
    const wake = () => {
      if (this.mode !== 'title' && this.#home?.from !== 'title') return;
      this.onStart?.(); // a browser stays silent until somebody touches the page
    };
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
  }
  /** Straight to a screen, at once. The ways between them are below. */
  show(m, flying = false) {
    if (!flying) this.sight.stop();
    this.page.back(true);
    if (m !== 'map') {
      this.beside?.close(true);
      if (this.mode === 'map') settings.set('hints.map', true);
    }
    if (m !== this.mode) this.asked = undefined;
    this.mode = m;
    this.since = performance.now();
    const o = (id, on) => this.$(id).classList.toggle('off', !on);
    o('title', m === 'title' || m === 'pause');
    o('map', m === 'map');
    o('head', m === 'map');
    o('low', m === 'map');
    for (const i of ['hud', 'where', 'tip', 'trick']) o(i, m === 'ride');
    o('clock', m !== 'library' && m !== 'replay');
    this.el.dataset.mode = m;
    if (!flying) delete this.el.dataset.fly;
    this.play.paused = m === 'map' || m === 'pause';
    if (m !== 'ride') this.play.motors.stop();
    if (this.sound) this.sound.quiet = m === 'title';
    if (m === 'title' || m === 'pause') this.#mast(m);
    if (m === 'map') {
      document.exitPointerLock?.();
      if (!flying) this.sight.rise(this.#over(), 900);
      this.marks.start(this.play.at.x, this.play.at.z);
      this.#explain();
      this.peaks.ready();
    }
  }
  /** The big word: the loading screen has it in the same place. */
  get word() {
    return this.$('mast').querySelector('h1');
  }
  /** No flights for checks and for whoever does not like them. */
  get #plain() {
    return this.play.manual || new URLSearchParams(location.search).has('test') || matchMedia('(prefers-reduced-motion:reduce)').matches;
  }
  /** How far in front of the camera its subject is. */
  get #far() {
    if (this.mode === 'title') {
      const p = this.sight.pick(0, 0);
      return p ? Math.min(Math.max(this.play.cam.position.distanceTo(p), 300), 2500) : 900;
    }
    return Math.min(Math.max(this.play.cam.position.distanceTo(this.play.at), 3), 12);
  }
  /** The view of the mountain that opens over him, still looking the way he looks. From the title: all of the resort. */
  #over() {
    const { at, dir } = this.play;
    if (this.whole) return { ...(mountain.overview ?? overview(this.ground, this.resort.data)) };
    return { x: at.x + dir.x * 350, z: at.z + dir.z * 350, d: 2100, a: Math.atan2(dir.x, -dir.z) };
  }
  #home = null; // the ride's own view, to come back to
  #keep() {
    const c = this.play.cam;
    if (!this.sight.on) this.#home = { p: c.position.clone(), q: c.quaternion.clone(), from: this.mode };
  }
  /** He comes from another mountain, or by a link, to see this one from above (?map): behind it waits the title, as if he had pressed Map there. */
  above() {
    this.#rise();
  }
  #rise() {
    if (this.mode === 'title') this.onStart?.();
    const far = this.#far;
    this.whole = this.mode === 'title';
    if (this.whole) this.titleLens = this.play.cam.fov;
    this.#keep();
    this.voice?.play('open');
    if (this.#plain) return this.show('map');
    this.sight.rise(this.#over(), far);
    this.show('map', true);
    this.el.dataset.fly = 'up';
  }
  /** Down to the rider. place: he stands somewhere new, or has not been seen yet. */
  #dive(place, long) {
    const P = this.play,
      from = this.sight.on ? { ...this.sight.now } : this.sight.read(this.#far),
      plain = this.#plain;
    this.show('ride', !plain);
    P.input.clear();
    if (plain) return;
    const c = P.cam;
    if (place || !this.#home) {
      P.update(0);
      this.onPlace?.();
    } else {
      c.position.copy(this.#home.p);
      c.quaternion.copy(this.#home.q);
    }
    c.updateMatrixWorld();
    P.paused = true;
    this.el.dataset.fly = 'down';
    this.sight.land(from, this.#far, long);
  }
  #ride() {
    this.onStart?.();
    this.titleLens = this.play.cam.fov;
    this.see(true);
    this.voice?.play('drop');
    this.#dive(true);
  }
  #back() {
    this.voice?.play('close');
    if (this.#home?.from === 'title') return this.#toTitle();
    this.#dive(false);
  }
  pause() {
    if (this.headset) return this.headset.end();
    const far = this.#far,
      { play } = this;
    this.#keep();
    this.voice?.play('pause');
    this.sight.rest(far, play.walking ? !play.figure.outside : play.first);
    this.show('pause', true);
    document.exitPointerLock?.(); // in full screen Escape comes to the game first, and a pause from the pad gives the mouse back too
    this.lost = false;
  }
  #choose() {
    if (this.mode === 'title') this.onStart?.();
    this.voice?.play('choose');
    this.$('title').classList.add('off');
    this.page.open();
  }
  /** The settings page is gone. shown: another screen is already on its way. */
  left(shown) {
    this.tasting = 0;
    if (shown) return;
    this.voice?.play('back');
    this.since = performance.now(); // the same Escape must not end the pause too
    this.$('title').classList.remove('off');
    this.$('choose').focus({ preventScroll: true });
  }
  /** He moves the volume of a channel: something of it has to be heard. */
  taste(channel) {
    const { voice } = this;
    if (channel === 'menu') return void voice?.play('choose', 0.8);
    if (channel === 'music' || (channel === 'master' && this.piece)) {
      if (!voice?.plays) this.piece = null; // it rests, or it is not there: begin
      this.tasting = performance.now() + 7000;
    } else this.sound?.audio.example(channel === 'master' ? 'snow' : channel).catch(e => console.warn('Snow Trip Simulator', e.message));
  }
  /** From behind or through his own eyes, as he wants a ride to begin. In a pause the picture behind the page changes at once. */
  see(starting) {
    const { play, sight } = this,
      first = settings.get('ride.view') === 'first';
    if (play.first === first || play.walking || play.replaying || (this.mode === 'pause' && !this.#home)) return;
    if (this.mode !== 'pause') return void (starting && play.toggleView());
    const { cam } = play;
    sight.stop();
    cam.position.copy(this.#home.p);
    cam.quaternion.copy(this.#home.q);
    play.toggleView();
    play.paused = false;
    play.update(0);
    play.paused = true;
    this.#home = null;
    this.#keep();
    sight.rest(this.#far, play.first);
  }
  #resume() {
    this.voice?.play('resume');
    this.#dive(false, 0.9);
    try {
      this.locked?.requestPointerLock?.()?.catch?.(() => {}); // a browser may refuse it so soon after Escape: then a click does it
    } catch {}
  }
  #leave() {
    this.voice?.play('back');
    this.#toTitle();
  }
  #toTitle() {
    const from = this.sight.on ? { ...this.sight.now } : this.sight.read(this.#far);
    this.show('title', true);
    this.onIdle?.();
    this.sight.land(from, 900, undefined, this.titleLens);
    this.#home = null;
  }
  #arrived() {
    delete this.el.dataset.fly;
    if (this.mode === 'ride') {
      this.play.paused = false;
      this.play.stats.age = 0; // now he can read what the keys do
      if (this.lost) this.pause();
    }
  }
  /** Before the ride moves on: while the camera is still coming down he waits, for the last bit he is already on his way. */
  #release() {
    if (this.mode === 'ride' && this.sight.on && this.play.paused && this.sight.done > 0.8) this.play.paused = false;
  }
  /** The mountain goes on while the rider waits. Called instead of the ride. */
  aloft(dt) {
    const s = this.sight,
      pad = this.play.input;
    if (this.mode === 'map' && !this.beside) s.glide(pad.axis('sideLeft', 'sideRight'), pad.axis('behind', 'ahead'), dt);
    s.update(dt);
    this.#release();
  }
  #hush() {
    settings.set('sound.off', !this.hushed);
    this.voice?.play('choose');
  }
  #mast(m) {
    const paused = m === 'pause',
      t = this.play.trip,
      p = this.play.at,
      lines = paused ? [this.was || 'Off the runs'] : TITLE,
      word = lines.join(' ');
    this.$('title').classList.toggle('paused', paused);
    this.$('go').textContent = paused ? 'Resume' : 'Ride';
    const h = this.$('mast').querySelector('h1');
    if (h.getAttribute('aria-label') !== word || paused) {
      if (h.ariaLabel) this.$('mast').classList.remove('first'); // the very first time it stands there already
      h.setAttribute('aria-label', word);
      let i = 0;
      h.replaceChildren(...lines.map(line => {
        const b = document.createElement('b');
        b.append(...[...line].map(s => {
          const e = Object.assign(document.createElement('span'), { textContent: s === ' ' ? '\u00a0' : s });
          e.style.setProperty('--i', paused ? i++ * 0.4 - 4 : i++);
          return e;
        }));
        return b;
      }));
    }
    this.$('mast').querySelector('p').innerHTML = paused && this.lost
      ? '<b>The pad is gone.</b>Plug it in again, or go on with the keys.'
      : paused
      ? `<b>${high(p.y)}</b>${t.m > 30 ? `${metres(t.m)} ridden, ${high(t.drop)} down` : mountain.name}`
      : `<b>${mountain.name}</b>${mountain.about ?? ''} No score, no timer. Go where you like.`;
    requestAnimationFrame(() => this.#point(this.$('go')));
  }
  /** One line glides from word to word. */
  #menu() {
    const t = this.$('title'),
      all = () => [...t.querySelectorAll('button')].filter(b => b.offsetParent).sort((a, b) => a.offsetLeft - b.offsetLeft);
    t.addEventListener('pointerover', e => {
      const b = e.target.closest('button');
      if (b && b !== this.pointed) this.#point(b), this.voice?.play('move');
    });
    t.addEventListener('focusin', e => e.target.tagName === 'BUTTON' && this.#point(e.target));
    this.el.addEventListener('pointerover', e => {
      const b = e.target.closest?.('#library button');
      if (b && b !== this.rowed) this.voice?.play('move');
      this.rowed = b;
    });
    this.el.addEventListener('click', e => {
      const b = e.target.closest?.('button');
      if (b?.closest('#library,#transport') || b?.id === 'replays') this.voice?.play(b.id === 'back' || b.id === 'closeReplay' ? 'back' : b.textContent === 'Save' ? 'save' : 'choose');
    });
    addEventListener('keydown', e => {
      if (this.page.on || (this.mode !== 'title' && this.mode !== 'pause') || !/^Arrow(Left|Right)$/.test(e.code)) return;
      const list = all(),
        i = list.indexOf(this.pointed);
      list[(i + (e.code === 'ArrowRight' ? 1 : -1) + list.length) % list.length]?.focus();
      this.voice?.play('move');
    });
    addEventListener('resize', () => this.pointed && this.#point(this.pointed));
    // the words change their width: the line keeps up
    new MutationObserver(() => this.pointed && this.#point(this.pointed)).observe(t, { childList: true, characterData: true, subtree: true });
  }
  #point(b) {
    if (!b?.offsetWidth) return;
    this.pointed?.classList.remove('at');
    this.pointed = b;
    b.classList.add('at');
    const to = `translate(${b.offsetLeft}px,${b.offsetTop + b.offsetHeight - this.$('title').offsetHeight}px) scaleX(${b.offsetWidth})`;
    if (this.$('glide').style.transform !== to) this.$('glide').style.transform = to;
  }
  /** Mouse on the mountain: drag it, turn it, come closer, drop in. */
  #hands() {
    const box = this.$('map'),
      s = this.sight;
    let down = null;
    this.#fingers(box, s);
    box.addEventListener('contextmenu', e => e.preventDefault());
    box.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const flat = Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4;
        if (flat) s.turn(e.deltaX * 0.0022, 0); // two fingers sideways turn the view
        else s.zoom(Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0022)), this.hit);
      },
      { passive: false },
    );
    box.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: 0, turn: e.button === 2 || e.shiftKey };
      s.slide[0] = s.slide[1] = 0;
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      this.mouse = { x: e.clientX, y: e.clientY };
      if (!down) return;
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y,
        dt = (e.timeStamp - down.t) / 1000;
      down.moved += Math.abs(dx) + Math.abs(dy);
      if (down.moved > 5) {
        box.classList.add('turning');
        if (down.turn) s.turn(dx * 0.0042, dy * 0.0032);
        else s.drag(dx, dy, innerHeight, dt);
      }
      Object.assign(down, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    });
    const up = e => {
      if (e.pointerType === 'touch') return;
      box.classList.remove('turning');
      const still = down && down.moved <= 5 && e.type === 'pointerup' && !down.turn && !s.flying;
      if (still && this.beside) this.beside.close();
      else if (still && this.marks.spot) this.drop(this.marks.spot.x, this.marks.spot.z);
      else if (down && e.timeStamp - down.t > 80) s.slide[0] = s.slide[1] = 0; // held still before letting go
      down = null;
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('pointerleave', e => e.pointerType !== 'touch' && (this.mouse = null));
  }
  /** Fingers on the mountain: one pulls it along, two bring it closer and turn it. A tap drops him in; while a finger rests there the name of the run stands beside it. */
  #fingers(box, s) {
    const all = new Map();
    let moved = 0;
    const two = () => {
      const [a, b] = all.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.max(Math.hypot(b.x - a.x, b.y - a.y), 1), turn: Math.atan2(b.y - a.y, b.x - a.x) };
    };
    box.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      box.setPointerCapture(e.pointerId);
      if (!all.size) moved = 0;
      all.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
      s.slide[0] = s.slide[1] = 0;
      this.wish = false;
      this.mouse = all.size === 1 ? { x: e.clientX, y: e.clientY } : null;
      if (all.size > 1) moved = 99;
    });
    box.addEventListener('pointermove', e => {
      const f = all.get(e.pointerId);
      if (!f) return;
      const was = all.size === 2 && two(), dx = e.clientX - f.x, dy = e.clientY - f.y, dt = (e.timeStamp - f.t) / 1000;
      moved += Math.abs(dx) + Math.abs(dy);
      if (all.size === 1 && moved <= 14) return; // a thumb never lies quite still
      Object.assign(f, { x: e.clientX, y: e.clientY, t: e.timeStamp });
      this.mouse = null;
      if (all.size === 1) return s.drag(dx, dy, innerHeight, dt);
      if (!was) return;
      const now = two(), turned = now.turn - was.turn;
      s.drag(now.x - was.x, now.y - was.y, innerHeight, 0);
      s.zoom(now.far / was.far, s.pick((now.x / innerWidth) * 2 - 1, 1 - (now.y / innerHeight) * 2));
      s.turn(-Math.atan2(Math.sin(turned), Math.cos(turned)), 0); // the mountain turns with the fingers
    });
    const up = e => {
      const f = all.get(e.pointerId);
      if (!f) return;
      all.delete(e.pointerId);
      if (all.size) return;
      if (e.type === 'pointerup' && moved <= 14 && !s.flying) this.beside ? this.beside.close() : (this.wish = true); // the next picture knows what lies there
      else {
        this.mouse = null;
        if (e.timeStamp - f.t > 80) s.slide[0] = s.slide[1] = 0; // held still before letting go
      }
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  }
  #index() {
    this.pg = new Map();
    for (const p of this.resort.data.pistes) {
      if (!p.name || p.kind !== 'downhill') continue;
      for (let i = 1; i < p.pts.length; i++) {
        const [a, b] = [p.pts[i - 1], p.pts[i]],
          n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12);
        for (let k = 0; k <= n; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / n,
            z = a[1] + ((b[1] - a[1]) * k) / n,
            key = Math.floor(x / 40) * 4096 + Math.floor(z / 40);
          (this.pg.get(key) ?? this.pg.set(key, []).get(key)).push([x, z, p]);
        }
      }
    }
  }
  piste(x, z) {
    let best = 34,
      hit = null;
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (const [a, b, p] of this.pg.get((Math.floor(x / 40) + i) * 4096 + Math.floor(z / 40) + j) ?? []) {
          const d = Math.hypot(a - x, b - z);
          if (d < best) {
            best = d;
            hit = p;
          }
        }
    return hit;
  }
  /** What is written on the mountain, and what lies under the pointer. */
  #map(dt) {
    const s = this.sight,
      far = s.now?.d ?? 2000,
      on = this.mode === 'map' && s.on;
    this.shown = (this.shown ?? 0) + ((on && (!s.flying || s.done > 0.55) ? 1 : 0) - (this.shown ?? 0)) * (1 - Math.exp(-(on ? 4 : 9) * dt));
    if (!on && this.shown < 0.02) {
      if (this.drawn) this.marks.draw(dt, { show: 0 });
      return void (this.drawn = false);
    }
    this.drawn = true;
    const m = this.beside ? null : this.mouse;
    if ((this.look = (this.look ?? 0) - dt) < 0) (this.look = 0.2), (this.covered = this.#taken());
    this.hit = on && m && !s.flying ? s.pick((m.x / innerWidth) * 2 - 1, 1 - (m.y / innerHeight) * 2) : null;
    const words = this.hit ? [...this.covered, [m.x - 14, m.y - 30, m.x + 34 + (this.cardWide ?? 200), m.y + 32]] : this.covered;
    this.marks.draw(dt, { mouse: this.hit && m, hit: this.hit, show: this.shown, you: this.play.at, far, taken: words });
    const { spot } = this.marks,
      card = this.$('spot');
    if (this.wish) {
      this.wish = false;
      this.mouse = null;
      if (on && spot && !s.flying) return this.drop(spot.x, spot.z);
    }
    card.classList.toggle('on', !!spot);
    this.$('map').style.cursor = this.mouse && !spot && !s.flying ? 'default' : '';
    if (!spot) return;
    card.style.transform = `translate(${Math.min(m.x + 26, innerWidth - 270)}px,${Math.max(m.y - 20, 8)}px)`;
    const p = spot.piste,
      name = p ? p.name || 'Run without a name' : '';
    if (p && p !== this.spotted) this.voice?.play('place', 0.6);
    this.spotted = p;
    const text = `${p ? `<strong><i style="background:${LEVEL[p.level]}"></i>${name}</strong>` : ''}<small>${high(spot.y)}${p ? `, ${metres(this.#long(p))} long` : ''}</small>`;
    if (text !== this.spotText) (card.innerHTML = this.spotText = text), (this.cardWide = card.offsetWidth);
  }
  /** Length of a run along the snow, all its pieces in the same row of the survey. */
  #long(p) {
    const g = this.ground;
    return (p.long ??= p.pts.reduce((s, q, i) => {
      const o = p.pts[i - 1];
      return o ? s + Math.hypot(q[0] - o[0], q[1] - o[1], g.height(...q) - g.height(...o)) : 0;
    }, 0));
  }
  /** heading: which way he looks there; without it down the hill, already gliding. */
  drop(x, z, heading) {
    const g = this.ground;
    x = Math.min(Math.max(x, g.west + 300), g.west + g.w * 2 - 300);
    z = Math.min(Math.max(z, g.north + 300), g.north + g.h * 2 - 300);
    const n = g.normal(x, z, new Vector3());
    this.play.leaveLift();
    this.play.start(x, z, heading ?? Math.atan2(n.x, -n.z), heading === undefined ? 2 : 0);
    if (this.#home?.from === 'title') this.see(true);
    this.voice?.play('drop');
    this.#dive(true);
  }
  say(s) {
    const t = this.$('trick');
    t.textContent = s;
    t.classList.remove('now');
    void t.offsetWidth; // begin again
    t.classList.add('now');
    this.sayT = 2.6;
  }
  /** What the legs have left: one thin line under the speed, only there while something is missing. */
  #legs() {
    const s = this.play.rider.strain ?? 0,
      on = s > 0.04 && !this.play.walking && !this.play.ride;
    if (on || this.legsOn) {
      const l = this.$('legs').style;
      l.transform = `scaleX(${(1 - s).toFixed(3)})`;
      l.background = s > 0.7 ? '#ffb35c' : '#f4f1ea';
      if (on !== this.legsOn) l.opacity = on ? 0.9 : 0;
      this.legsOn = on;
    }
  }
  update(dt) {
    if (!this.held && !this.el.classList.contains('ready')) this.el.classList.add('ready'); // the first picture is there, and the loading screen lets go
    this.#legs();
    this.#map(dt);
    this.#air(dt);
    const r = this.play.rider,
      s = this.play.stats;
    if (this.sayT > 0 && (this.sayT -= dt) <= 0) this.$('trick').textContent = '';
    if ((this.tick += dt) < 0.1) return;
    this.tick = 0;
    if (this.mode === 'map') this.$('myruns').hidden = !this.runs?.any; // they come out of the store a moment after the start
    if (this.mode === 'ride' && !this.sight.on) this.marks.track(this.play.at);
    this.$('kmh').textContent = paced(r.vel.length());
    this.$('alt').textContent = up(r.pos.y);
    {
      const t = this.play.trip;
      this.$('trip').textContent =
        t.m > 30
          ? `${metres(t.m)}, ${high(t.drop)} down, ${Math.floor(t.t / 60)}:${String(Math.floor(t.t % 60)).padStart(2, '0')}${this.play.flying && this.play.wing.metres > 40 ? `, close by ${metres(this.play.wing.metres)}` : ''}`
          : '';
    }
    this.$('time').textContent = this.day.label;
    const p = this.piste(r.pos.x, r.pos.z),
      l = this.play.ride,
      name = l ? `${l.lift.name || 'Lift'}` : (p?.name ?? '');
    if (name !== this.was) {
      this.was = name;
      const w = this.$('where');
      w.textContent = name;
      w.classList.remove('new');
      void w.offsetWidth;
      w.classList.add('new');
      if (p && !l) w.prepend(Object.assign(document.createElement('i'), { style: `background:${LEVEL[p.level] ?? '#fff'}` }));
    }
    const suit = this.play.suited && !l,
      near = !l && !this.play.flying && !(this.play.walking && !suit && this.play.input.by === 'pad') && this.play.nearLift, // on foot that button is a snowball
      H = this.play.hands,
      where = l ? 'lift' : suit ? (this.play.flying ? 'fly' : 'suit') : !this.play.walking || near ? 'ride' : H.mode === 'free' && !H.held ? 'walk' : 'hands',
      told = this.#told,
      riding = this.mode === 'ride' && !this.sight.on,
      tip = !(settings.get('ride.hints') || this.asked) || this.touch.on ? '' : l
        ? `<kbd>Space</kbd> skip the ride, <kbd>F</kbd> to get off`
        : near && !this.asked
          ? `<kbd>F</kbd> Ride ${near.name || 'the lift'}`
          : suit
            ? suitTip(this.play, this.asked)
          : this.play.walking
            ? handTip(this.play.hands, s.age, this.asked, GEAR.find(g => g.gear === this.play.rider.craft.name)?.on)
            : told
              ? `${GEAR.find(g => g.gear === this.play.gear)?.tip ?? ''} <kbd>Q</kbd><kbd>E</kbd> turn the sky <kbd>V</kbd> first person <kbd>Tab</kbd> start again <kbd>X</kbd> walk, held: ${SPORTS} <kbd>C</kbd> change the weather <kbd>M</kbd> map <kbd>P</kbd> replays <kbd>${this.play.input.bound('look', 'pad')[0]}</kbd><kbd>aR</kbd> look round <kbd>b9</kbd> pause${this.#silent ? ' Press any key once for the sound' : ''}`
              : s.age >= 6 || !riding
                ? ''
                : this.#silent
                  ? 'Press any key once for the sound'
                  : `<kbd>?</kbd> ${say.game.keys}`;
    if (riding && !l && !this.play.walking && s.age >= READ && !settings.get('hints.ride') && settings.get('ride.hints')) settings.set('hints.ride', true); // he has had the time to read them
    if (tip !== this.tipWas) {
      this.tipWas = tip;
      this.$('tip').replaceChildren(...this.#lines(tip, where));
    }
    this.#sky();
  }
  /** A browser lets nothing be heard until a key or the mouse was touched; a pad does not count everywhere. */
  get #silent() {
    return this.play.input.by === 'pad' && this.sound?.audio?.ctx?.state === 'suspended';
  }
  /** The wind up there and the piece of the title. */
  #air(dt) {
    const v = this.voice,
      s = this.sight;
    if (!v) return;
    const was = (this.wasAt ??= new Vector3()),
      p = this.play.cam.position,
      up = this.mode === 'map' || this.mode === 'title' || s.on,
      far = Math.max(p.y - this.ground.height(p.x, p.z), 3),
      rush = Math.min(was.distanceTo(p) / Math.max(dt, 0.004) / (far * 2.2 + 30), 1);
    was.copy(p);
    this.rush = (this.rush ?? 0) + (rush - (this.rush ?? 0)) * (1 - Math.exp(-5 * dt));
    v.air(up && this.mode !== 'pause' ? (this.mode === 'title' && !s.on ? 0.45 : 1) : 0, Math.min(Math.log(far / 3) / 7, 1), this.rush, dt);
    const tasting = this.tasting > performance.now(),
      heard = !this.hushed && this.sound.audio.on('music'),
      music = !heard ? 0 : tasting ? 1 : !settings.get('ride.titleMusic') ? 0 : this.mode === 'title' ? 1 : this.mode === 'map' ? 0.45 : this.mode === 'library' && this.sound?.quiet ? 0.6 : 0;
    if (music !== this.piece || (music && !v.piece)) v.music((this.piece = music), tasting ? 0.15 : music ? 1.2 : 1.6, tasting ? 24 : 0);
  }
  /** The day as a ring: noon above, midnight below, the sun or the moon where it is. */
  #sky() {
    const c = this.dial,
      h = this.day.hour,
      a = t => (t / 24) * 2 * Math.PI + Math.PI / 2,
      arc = (from, to, w, s) => {
        c.beginPath();
        c.arc(76, 76, 64, a(from), a(to));
        c.lineWidth = w;
        c.strokeStyle = s;
        c.stroke();
      },
      light = h > 8.2 && h < 17,
      veil = h > 17.6 || h < 7.4 ? 0.5 : 1; // at night the picture is dark enough for white words
    if (veil !== this.veil) this.$('shade').style.setProperty('--veil', (this.veil = veil));
    c.clearRect(0, 0, 152, 152);
    c.lineCap = 'round';
    c.shadowColor = 'rgba(8,20,38,.5)';
    c.shadowBlur = 8;
    arc(17.6, 31.6, 2.5, 'rgba(255,255,255,.45)');
    arc(8.2, 17, 4.5, 'rgba(255,255,255,.95)');
    c.fillStyle = light ? '#ffc56e' : '#dbe6fa';
    c.strokeStyle = '#fff';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(76 + 64 * Math.cos(a(h)), 76 + 64 * Math.sin(a(h)), light ? 9.5 : 7.5, 0, 7);
    c.fill();
    c.stroke();
    c.shadowBlur = 0;
  }
}
const MIDDLE = { x: 0, y: 0 }; // where a pad points on the mountain from above
/** "<kbd>A</kbd><kbd>D</kbd> carve <kbd>W</kbd> let it run": one line for each thing the keys do, its words before its keys. "Hold <kbd>Q</kbd> to throw" is one too.
    signs: what stands on those keys now, as HTML (src/ui/glyphs.js); a line with nothing to press there falls away. */
function lines(html, signs) {
  const box = document.createElement('div'),
    rows = [{ words: [], keys: [] }];
  box.innerHTML = html;
  let was = '';
  for (const n of [...box.childNodes]) {
    const key = n.nodeType === 1,
      text = n.textContent.trim();
    if (!text) continue;
    if (text === '+') {
      rows.at(-1).keys.push(' + '); // two keys together
      was = 'key';
      continue;
    }
    if (key && was === 'words' && rows.at(-1).keys.length) rows.push({ words: [], keys: [] });
    key ? rows.at(-1).keys.push(n) : rows.at(-1).words.push(text);
    was = key ? 'key' : 'words';
  }
  return rows.flatMap(({ words, keys }) => {
    const e = document.createElement('span'),
      text = words.join(' ').replace(/,$/, ''),
      drawn = signs(keys.filter(k => k.nodeType).map(k => k.textContent));
    if (keys.length && !drawn?.length) return [];
    e.append(text && text[0].toUpperCase() + text.slice(1));
    if (keys.length) e.insertAdjacentHTML('beforeend', drawn.join(keys.includes(' + ') ? ' + ' : ''));
    return [e];
  }).map((e, i) => (e.style.setProperty('--i', i), e));
}
/** What the hands can do just now. It goes away once he has seen it a few times. */
const seen = {};
function handTip(h, age, asked, on) {
  const what = h.mode === 'kneel' ? 'kneel' : h.mode === 'roll' ? 'roll' : h.held ? 'held' : 'free', now = performance.now();
  const s = (seen[what] ??= { t: 0, last: now });
  s.t += Math.min(now - s.last, 200);
  s.last = now;
  if (h.trim?.kind) return `<kbd>Left</kbd> press ${KINDS[h.trim.kind].name} in <kbd>Right</kbd> take one out <kbd>Wheel</kbd> tilt it <kbd>T</kbd> something else <kbd>G</kbd> stand up`;
  if (what === 'kneel') return asked || s.t < 150000 ? `<kbd>Left</kbd> hold for more snow <kbd>Right</kbd> hold to pull <kbd>Space</kbd> pat <kbd>Shift</kbd><kbd>Left</kbd> dig <kbd>Wheel</kbd> finger or hand <kbd>A</kbd><kbd>D</kbd> go round <kbd>B</kbd> ball <kbd>T</kbd> stones, twigs, a carrot <kbd>G</kbd> stand up` : '';
  if (what === 'roll') return asked || s.t < 90000 ? `<kbd>W</kbd> roll it, it grows <kbd>A</kbd><kbd>D</kbd> steer <kbd>Right</kbd> leave it here to build on <kbd>B</kbd> lift it <kbd>Left</kbd> push it away <kbd>Space</kbd> press together` : '';
  if (what === 'held') return asked || s.t < 60000 ? (h.held.r > 0.1 ? `<kbd>Right</kbd> set it on top <kbd>B</kbd> roll it on <kbd>Left</kbd> toss it` : `<kbd>Left</kbd> hold, then throw <kbd>B</kbd> roll it, it grows <kbd>Right</kbd> stick it on <kbd>Space</kbd> press together`) : '';
  return asked || age < 14 || s.t < 30000 ? `<kbd>W</kbd> walk <kbd>Shift</kbd> run <kbd>V</kbd> from behind <kbd>G</kbd> kneel down and play with the snow <kbd>B</kbd> snowball <kbd>X</kbd> ${on}, held: ${SPORTS}` : '';
}
/** In the suit: on his feet, in the air, under the canopy. Each goes away once he has had the time to read it. */
function suitTip({ flying, wing, falling }, asked) {
  const what = falling ? 'fell' : !flying ? 'suit' : wing.stage === 'chute' ? 'chute' : 'fly', now = performance.now(), s = (seen[what] ??= { t: 0, last: now });
  s.t += Math.min(now - s.last, 200);
  s.last = now;
  if (!asked && s.t > { suit: 40000, fly: 45000, chute: 30000, fell: 15000 }[what]) return '';
  if (what === 'fell') return `<kbd>Tab</kbd> back to the edge`;
  if (what === 'chute') return `<kbd>A</kbd><kbd>D</kbd> steer <kbd>W</kbd> down faster <kbd>S</kbd> brake, just before the snow`;
  if (what === 'fly') return `<kbd>W</kbd> dive <kbd>S</kbd> pull up <kbd>A</kbd><kbd>D</kbd> turn <kbd>←</kbd><kbd>→</kbd> roll aside <kbd>Shift</kbd> slow down <kbd>Space</kbd> parachute <kbd>V</kbd> first person <kbd>Tab</kbd> back to the edge`;
  return `<kbd>Shift</kbd> run over a steep edge and he flies <kbd>Space</kbd> leap <kbd>X</kbd> back to the snow, held: ${SPORTS}${wing.from ? ' <kbd>Tab</kbd> back to the edge' : ''}`;
}
