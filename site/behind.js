// The mountain behind the front page: the fast map (site/map/) itself, seen through the page three times on one day. At sunrise under the name, by day as the map it is, at dusk behind the last line.
// Only one runs, and only while it can be seen: snow lies over it between those places, and there it goes, unseen, to where it stands next. Its still picture (tools/site/front.mjs) is there from the first byte; whoever saves data, wants no motion or has no WebGL 2 keeps that.
import front from './front.json';
import { day } from './hour.js';
const { atan, exp, max, min, PI, sin, tan } = Math,
  mix = (a, b, t) => a + (b - a) * t,
  wait = ms => new Promise(r => setTimeout(r, ms)),
  LONG = 52, // seconds the first morning takes; then the picture rests
  SWAY = 0.14; // and so far it turns meanwhile, there and back
/** How far something has come after so many seconds, 0..1: it sets off within a second and a half, not with a push. */
const way = s => min((s - 1.5 * (1 - exp(-s / 1.5))) / LONG, 1);
export class Behind {
  map = null; // the living one that is seen
  id = null; // whose
  scene = null; // front, map, end
  step = null; // of the map: quick, sun, runs
  seen = false; // is there a piece of it on the screen
  gone = 0; // how much of the first morning is over, seconds
  hour = 15;
  off = false; // no living map here
  calm = matchMedia('(prefers-reduced-motion:reduce)').matches || !!navigator.connection?.saveData;
  room = { left: 0, top: 0, right: 0, bottom: 0 };
  heard = {};
  constructor(ready) {
    this.ready = ready;
    this.want = front.id;
    this.at = document.querySelector('#living');
    this.name = document.querySelector('h1');
    const again = () => { this.#shape(); this.sign = null; this.#stand(true); }; // prettier-ignore
    let due = 0;
    addEventListener('resize', () => (clearTimeout(due), (due = setTimeout(again, 120))));
    document.addEventListener('visibilitychange', () => this.#run());
    addEventListener('finding', () => this.#run());
    this.#shape();
  }
  on(what, f) {
    this.heard[what] = f;
    return this;
  }
  /** Which of the two first views fits this screen, and the opening that shows exactly what the still picture shows. */
  #shape() {
    const a = this.at.clientWidth / this.at.clientHeight, tall = a <= 0.62, v = tall ? front.tall : front.wide; // prettier-ignore
    this.view = { x: v.x, z: v.z, d: v.d, a: v.a, p: v.p };
    this.lens = (2 * atan(tan((v.lens * PI) / 360) / max(a / (tall ? 0.62 : 2.6), 1)) * 180) / PI;
  }
  get about() {
    return this.ready.find(m => m.id === this.id);
  }
  /** Another place of the page is looked at, or comes next. */
  go(scene, step = null) {
    if (scene === this.scene && step === this.step) return;
    const was = this.scene;
    [this.scene, this.step] = [scene, step];
    document.body.classList.toggle('by-day', scene === 'map');
    document.body.classList.toggle('at-sun', scene === 'map' && step === 'sun');
    this.#stand(was !== scene);
  }
  see(on) {
    if (on !== this.seen) (this.seen = on), this.#run();
  }
  /** Another mountain by day. Gives the seconds until nothing is missing in it. */
  async show(id) {
    const t = performance.now();
    this.want = id;
    await this.#stand(true);
    return this.id === id && this.map ? (performance.now() - t) / 1000 : null;
  }
  /** jump: nobody sees how it gets there. */
  async #stand(jump) {
    const { scene } = this, id = scene === 'map' ? this.want : front.id; // prettier-ignore
    if (this.off || !scene || (scene !== 'map' && this.calm)) return this.off || this.#leave();
    if (this.id !== id) return this.#take(id);
    const m = this.map;
    if (!m) return;
    if (scene === 'map') {
      if (jump) m.sign(null), (m.lens = 0), (m.eye.least = 0.2);
      m.beside();
      const to = this.#seat(m); // prettier-ignore
      jump || this.calm ? m.set(to) : m.fly(to, 2.2);
      if (jump) this.hour = 15;
      const [rise, set] = this.light; // prettier-ignore
      m.hour = this.step === 'sun' ? this.hour : min(max(this.hour, rise + 1.2), set - 1.6); // whoever left the sun low sees the runs by day all the same
      m.start();
    } else {
      m.hush();
      m.eye.least = 0;
      m.lens = this.lens;
      m.beside();
      m.set(this.view);
      m.hour = scene === 'end' ? front.dusk : mix(...front.hour, this.#morning());
      this.#write(m);
    }
    this.heard.stands?.(m);
    this.#run();
  }
  /** From where each step looks, by the mountain's own first view and its runs. */
  #seat(m) {
    const whole = m.whole();
    if (this.step === 'sun') return { ...whole, a: whole.a + 0.5, p: m.eye.aspect < 0.45 ? 0.64 : 0.52, d: whole.d * 0.7 }; // on a very tall screen steeper, or the land ends before the picture does
    if (this.step !== 'runs' || !m.about.runs) return whole;
    const run = this.best(m), p = run.pts, a = p[0], b = p.at(-1); // prettier-ignore
    return { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, d: max(whole.d * 0.42, Math.hypot(a[0] - b[0], a[2] - b[2]) * 1.5), a: Math.atan2(a[0] - b[0], b[2] - a[2]), p: 0.62 };
  }
  /** The run that says most about a mountain: the one that falls furthest and has a name and a colour. */
  best = m => m.about.runs.filter(r => r.name && r.level !== 'free' && r.pts).reduce((a, b) => (b.drop > a.drop ? b : a));
  /** A living map of its own sheet, laid over what stands there as soon as nothing is missing in it. A phone may take the chip away before that: then it begins again, `more` times. */
  async #take(id, more = 3) {
    const turn = (this.turn = {}), plain = () => this.scene !== 'map', box = Object.assign(document.createElement('div'), { innerHTML: '<canvas></canvas>' }); // prettier-ignore
    this.at.append(box);
    let m;
    try {
      const { open } = await (this.code ??= import('./map/map.js'));
      if (turn !== this.turn) return void box.remove();
      const first = plain();
      m = await open(box.firstChild, id, { room: () => (plain() ? { left: 0, top: 0, right: 0, bottom: 0 } : this.room), veiled: true, hour: first ? mix(...front.hour, this.#morning()) : (this.hour = 15), ...(first && { view: this.view, lens: this.lens, least: 0, coarse: 2 }) }); // prettier-ignore
      if (turn !== this.turn) return m.close(), box.remove();
      const old = [this.map, this.box];
      m.on('about', () => this.map === m && this.scene === 'map' && this.#stand());
      m.on('lost', () => this.map === m && this.#leave(true));
      const lost = new Promise((_, no) => m.on('lost', no));
      lost.catch(() => {});
      if (first) await Promise.race([this.#write(m), lost]);
      await Promise.race([new Promise(r => m.on('ready', r)), lost]);
      if (turn !== this.turn) return m.close(), box.remove();
      [this.map, this.id, this.box] = [m, id, box];
      window.living = m; // for the checks
      if (this.scene === 'front') this.heard.stands?.(m), this.#run();
      else await this.#stand(true);
      box.classList.add('on');
      if (old[0]) await wait(1200), old[0].close(), old[1].remove();
    } catch (e) {
      if (m && this.map !== m) m.close();
      box.remove();
      if (e.reason === 'lost' && more) {
        if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
        await wait(300);
        return turn === this.turn ? this.#take(id, more - 1) : undefined;
      }
      if (e.reason !== 'graphics') return console.warn('the mountain behind stays a picture', e);
      this.off = true;
      this.heard.off?.();
    }
  }
  #leave(again) {
    this.turn = null;
    this.map?.close();
    this.box?.remove();
    this.map = this.id = this.box = null;
    if (again) document.hidden ? document.addEventListener('visibilitychange', () => this.#stand(true), { once: true }) : this.#stand(true); // a phone took the chip away
  }
  /** How far the first morning has come, 0..1: quick at first, then it slows down and rests. */
  #morning = () => 1 - (1 - way(this.gone)) ** 2;
  /** The name of the page on the sky of the map, letter by letter where the page has it, so that the mountain goes on standing before it. */
  async #write(m) {
    if (!this.sign) {
      await document.fonts?.ready;
      await Promise.all(this.name.getAnimations({ subtree: true }).map(a => a.finished.catch(() => {})));
      const k = min(devicePixelRatio || 1, 2), w = innerWidth, base = this.name.getBoundingClientRect(), font = getComputedStyle(this.name), size = parseFloat(font.fontSize), h = size * 2.4, up = size * 0.6, picture = Object.assign(document.createElement('canvas'), { width: w * k, height: h * k }), c = picture.getContext('2d'); // prettier-ignore
      c.scale(k, k);
      c.font = `${font.fontWeight} ${size}px ${font.fontFamily}`;
      c.fillStyle = font.color;
      const { fontBoundingBoxAscent: over, fontBoundingBoxDescent: under } = c.measureText('O');
      for (const l of this.name.querySelectorAll('i')) {
        const r = l.getBoundingClientRect();
        c.fillText(l.textContent, r.left - base.left, r.top - base.top + up + r.height / 2 + (over - under) / 2);
      }
      this.sign = { picture, x: 0, w, h, top: this.name.offsetTop - up }; // prettier-ignore
    }
    if (this.scene !== 'map') m.sign({ picture: this.sign.picture, x: 0, y: this.sign.top + this.sunk, w: this.sign.w, h: this.sign.h });
  }
  sunk = 0;
  /** The name sinks behind the mountain as one goes on. */
  sink(y) {
    this.sunk = y;
    this.name.style.transform = `translateY(${y}px)`;
    if (this.map && this.sign && this.scene !== 'map') this.map.sign({ y: this.sign.top + y });
  }
  /** The first morning: the sun comes up over a minute while the mountain turns a little, then it rests. A chip that cannot keep up rests at once. */
  #run() {
    const goes = () => this.map && this.scene === 'front' && this.seen && !this.calm && !document.hidden && !document.body.classList.contains('finding') && way(this.gone) < 1 && !this.slow;
    if (this.going || !goes()) return;
    this.going = true;
    let then = 0, late = 0, shown = -1; // prettier-ignore
    const tick = now => {
      if (!goes()) return void (this.going = false);
      const dt = min(now - (then || now), 100);
      then = now;
      late = mix(late, dt, 0.04);
      if (late > 45 && this.gone > 3) this.slow = true;
      this.gone += dt / 1000;
      this.map.eye.goal.a = this.view.a + SWAY * sin(PI * way(this.gone));
      const h = mix(...front.hour, this.#morning());
      if (Math.abs(h - shown) > 0.003) this.map.hour = shown = h;
      else this.map.wake();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  /** Sunrise and sunset of the mountain one looks at. */
  get light() {
    return day(this.about ?? this.ready[0]);
  }
}
