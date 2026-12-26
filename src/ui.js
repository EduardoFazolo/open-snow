import { Vector3 } from 'three';
// Title, heads-up line and the mountain map. Everything on the map is the surveyed resort.
const LEVEL = {
  novice: '#3f9b57',
  easy: '#2f74c8',
  intermediate: '#c8372f',
  advanced: '#1d1d1f',
  expert: '#1d1d1f',
  freeride: '#c98a1b',
};
const css = `
#ui{position:fixed;inset:0;pointer-events:none;color:#f4f1ea;font:400 14px/1.45 "Avenir Next",Avenir,system-ui,sans-serif;text-shadow:0 1px 10px rgba(10,20,40,.38)}
#ui>*{transition:opacity .7s ease}.off{opacity:0!important;pointer-events:none!important}
#title{position:absolute;left:6vw;bottom:9vh;max-width:30rem}#title h1{font:500 clamp(52px,8vw,112px)/.92 "Avenir Next",Avenir,sans-serif;letter-spacing:-.045em;margin:0 0 .22em}#title p{margin:0 0 1.5em;font-size:17px;max-width:26em}
button{pointer-events:auto;font:inherit;font-weight:500;color:#13233a;background:#f4f1ea;border:0;border-radius:3px;padding:.72em 1.25em;margin-right:.5em;cursor:pointer;text-shadow:none}button.ghost{background:rgba(16,28,48,.42);color:#f4f1ea}button:focus-visible{outline:2px solid #ffb35c;outline-offset:3px}button:hover{background:#fff}button.ghost:hover{background:rgba(16,28,48,.62)}
#hud{position:absolute;left:28px;bottom:24px;display:flex;gap:26px;align-items:baseline;font-variant-numeric:tabular-nums}#hud b{font-weight:500;font-size:25px;letter-spacing:-.02em}#where{position:absolute;left:28px;top:24px;font-size:19px;font-weight:500}#where i{display:inline-block;width:.62em;height:.62em;border-radius:50%;margin-right:.5em}
#pace{position:relative}#legs{position:absolute;left:0;bottom:-7px;width:100%;height:2px;border-radius:1px;background:#f4f1ea;transform-origin:0 50%;opacity:0;transition:opacity .6s ease,background .3s linear}
#clock{position:absolute;right:28px;bottom:24px;text-align:right;font-variant-numeric:tabular-nums}#clock b{font-weight:500;font-size:25px}#dial{width:210px;height:44px;display:block;margin-left:auto}
#tip{position:absolute;left:50%;bottom:15vh;transform:translateX(-50%);font-size:17px;white-space:nowrap}kbd{font:500 .84em "Avenir Next",system-ui;border:1px solid rgba(244,241,234,.75);border-radius:3px;padding:.06em .48em;margin:0 .2em}
#map{position:absolute;inset:0;background:#e6ebf0;pointer-events:auto;cursor:crosshair;overflow:hidden;color:#18243a;text-shadow:none}#map canvas{position:absolute;transform-origin:0 0}#map header{position:absolute;left:24px;top:20px;background:#f7f5f0;padding:.7em 1em;border-radius:3px}#map header strong{font-weight:500;font-size:19px;display:block}
#pad{position:absolute;left:6vw;top:8vh;columns:2;gap:3em;font-size:14px;line-height:2}`;
export class UI {
  mode = 'title';
  tick = 0;
  constructor({ ground, resort, play, day, onStart }) {
    Object.assign(this, { ground, resort, play, day });
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const el = (this.el = Object.assign(document.createElement('div'), { id: 'ui' }));
    el.innerHTML = `<div id="where"></div><div id="hud"><span id="pace"><b id="kmh">0</b> km/h<i id="legs"></i></span><span><b id="alt">0</b> m</span><span id="trip"></span><span id="trick"></span></div><div id="clock"><canvas id="dial" width="420" height="88"></canvas><b id="time"></b></div><div id="tip"></div>
      <div id="title"><h1>Open Snow</h1><p>Les 2 Alpes, from the Dôme de la Lauze to the village. No score, no timer. Go where you like.</p><button id="go">Ride</button><button id="openmap" class="ghost">Choose a spot</button><button id="weather" class="ghost"></button></div>
      <div id="map" class="off"><canvas></canvas><header><strong>Click anywhere to drop in</strong>Scroll to zoom, drag to move, <kbd style="border-color:#18243a">M</kbd> to close</header><div id="bar" style="position:absolute;left:28px;bottom:26px;border:2px solid #18243a;border-top:0;height:7px;color:#18243a;text-align:center"><span style="position:relative;top:-20px;font-weight:600;white-space:nowrap"></span></div></div>`;
    document.body.append(el);
    const $ = (this.$ = id => el.querySelector('#' + id));
    this.dial = $('dial').getContext('2d');
    $('go').onclick = () => {
      onStart?.();
      this.show('ride');
    };
    $('openmap').onclick = () => {
      onStart?.();
      this.show('map');
    };
    $('weather').onclick = () => this.onWeather?.();
    addEventListener('keydown', e => {
      if (e.repeat) return;
      if (e.code === 'KeyC' && this.mode !== 'map' && !this.play.replaying) this.onWeather?.();
      if (e.code === 'KeyM' && this.mode !== 'title') this.show(this.mode === 'map' ? 'ride' : 'map');
      if (e.code === 'Escape' && this.mode === 'map') this.show('ride');
      if (e.code === 'KeyN') {
        this.muted = !this.muted;
        this.onMute?.(this.muted);
      }
      if (e.code === 'KeyH') el.classList.toggle('off');
      if (e.code === 'KeyV' && this.mode === 'ride') this.play.toggleView();
      if (e.code === 'KeyX' && this.mode === 'ride') this.play.strap();
      if (e.code === 'KeyF' && this.mode === 'ride') this.play.toggleLift();
      if (e.code === 'Enter' && this.mode === 'title') $('go').click();
    });
    this.#index();
    this.drawing = this.#map();
    this.show('title');
  }
  show(m) {
    this.mode = m;
    const o = (id, on) => this.$(id).classList.toggle('off', !on);
    o('title', m === 'title');
    o('map', m === 'map');
    for (const i of ['hud', 'where', 'clock', 'tip']) o(i, m === 'ride');
    if (m === 'title') o('clock', true);
    this.play.paused = m === 'map';
    if (m === 'map') {
      document.exitPointerLock?.();
      this.#sketch();
      this.#draw();
    }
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
  /** Goes on drawing the map: a little at a time while the computer has nothing else to do, or all that is left when somebody opens it. */
  #sketch(idle) {
    while (this.drawing) {
      if (this.drawing.next().done) this.drawing = null;
      else if (idle && idle.timeRemaining() < 1.5) return requestIdleCallback(i => this.#sketch(i));
    }
  }
  /** Draws the map, resting after every row of the shaded ground. Lines and names (7 ms) stay in one piece: cut up, the canvas smooths a few edges differently. */
  *#map() {
    const g = this.ground,
      S = (this.S = 6),
      W = (this.W = g.w / S),
      H = (this.H = g.h / S),
      c = (this.canvas = this.$('map').querySelector('canvas'));
    c.width = W * 2;
    c.height = H * 2;
    const t = document.createElement('canvas');
    t.width = W;
    t.height = H;
    const x = t.getContext('2d'),
      im = x.createImageData(W, H);
    for (let j = 1; j < H - 1; j++, yield)
      for (let i = 1; i < W - 1; i++) {
        const u = i * S,
          v0 = j * S,
          gx = (g.at(u + 3, v0) - g.at(u - 3, v0)) / 12,
          gz = (g.at(u, v0 + 3) - g.at(u, v0 - 3)) / 12,
          n = Math.hypot(gx, gz, 1),
          l = Math.max(0, (0.5 * gx + 0.45 * gz + 0.74) / n),
          q = (Math.floor((j * S) / 2) * g.cw + Math.floor((i * S) / 2)) * 4,
          rock = g.control[q + 1] / 255,
          tree = Math.min(1, g.control[q + 2] / 90),
          v = 0.62 + 0.4 * l,
          k = (j * W + i) * 4;
        im.data[k] = 255 * v * (1 - 0.32 * rock) * (1 - 0.42 * tree);
        im.data[k + 1] = 255 * v * (1 - 0.31 * rock) * (1 - 0.3 * tree);
        im.data[k + 2] = 258 * v * (1 - 0.28 * rock) * (1 - 0.36 * tree);
        im.data[k + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    const y = c.getContext('2d');
    y.imageSmoothingQuality = 'high';
    y.drawImage(t, 0, 0, W * 2, H * 2);
    const P = (a, b) => [((a - g.west) / (g.step * S)) * 2, ((b - g.north) / (g.step * S)) * 2],
      line = (pts, k = 1) => {
        y.beginPath();
        pts.forEach((p, i) => {
          const q = P(p[0], p[k]);
          i ? y.lineTo(...q) : y.moveTo(...q);
        });
      };
    y.lineJoin = y.lineCap = 'round';
    for (const p of this.resort.data.pistes) {
      if (!LEVEL[p.level]) continue;
      line(p.pts);
      y.strokeStyle = LEVEL[p.level];
      y.lineWidth = 2.2;
      y.setLineDash(p.level === 'freeride' ? [5, 5] : []);
      if (p.area) {
        y.globalAlpha = 0.18;
        y.fillStyle = LEVEL[p.level];
        y.fill();
        y.globalAlpha = 1;
      } else y.stroke();
    }
    y.setLineDash([]);
    for (const l of this.resort.data.lifts) {
      line(l.pts, 2);
      y.strokeStyle = '#2b3346';
      y.lineWidth = 1.1;
      y.stroke();
    }
    y.textAlign = 'center';
    y.lineWidth = 3;
    y.strokeStyle = 'rgba(247,245,240,.85)';
    y.fillStyle = '#18243a';
    const taken = [],
      label = (s, a, b, f) => {
        y.font = f;
        const q = P(a, b),
          w = y.measureText(s).width / 2 + 5;
        if (taken.some(t => Math.abs(t[0] - q[0]) < t[2] + w && Math.abs(t[1] - q[1]) < 13)) return;
        taken.push([...q, w]);
        y.strokeText(s, ...q);
        y.fillText(s, ...q);
      };
    label('Les 2 Alpes', -5950, 0, '500 17px "Avenir Next"');
    for (const p of [...this.resort.data.peaks].sort((a, b) => (b.ele ?? 0) - (a.ele ?? 0)))
      label(`${p.name}${p.ele ? ' ' + p.ele : ''}`, p.x, p.z, '500 10px "Avenir Next"');
    const seen = new Set();
    for (const p of this.resort.data.pistes)
      if (p.name && !seen.has(p.name) && p.pts.length > 5) {
        seen.add(p.name);
        const m = p.pts[p.pts.length >> 1],
          long = p.pts.reduce(
            (s, q, i) =>
              i ? s + Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1], g.height(...q) - g.height(...p.pts[i - 1])) : 0,
            0,
          );
        label(
          p.kind === 'downhill' && long > 300 ? `${p.name}  ${(long / 1000).toFixed(1)} km` : p.name,
          m[0],
          m[1],
          '400 10px "Avenir Next"',
        );
      }
    const box = this.$('map');
    this.zoom = Math.max(innerWidth / c.width, innerHeight / c.height) * 1.9;
    const a = P(-1500, 300);
    this.mx = innerWidth / 2 - a[0] * this.zoom;
    this.my = innerHeight / 2 - a[1] * this.zoom;
    let down = null,
      moved = 0;
    box.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const k = Math.exp(-e.deltaY * 0.0016),
          z = Math.min(Math.max(this.zoom * k, 0.35), 7),
          r = z / this.zoom;
        this.mx = e.clientX - (e.clientX - this.mx) * r;
        this.my = e.clientY - (e.clientY - this.my) * r;
        this.zoom = z;
        this.#draw();
      },
      { passive: false },
    );
    box.addEventListener('pointerdown', e => {
      down = [e.clientX, e.clientY];
      moved = 0;
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - down[0],
        dy = e.clientY - down[1];
      moved += Math.abs(dx) + Math.abs(dy);
      this.mx += dx;
      this.my += dy;
      down = [e.clientX, e.clientY];
      this.#draw();
    });
    box.addEventListener('pointerup', e => {
      if (down && moved < 6) {
        const x = ((e.clientX - this.mx) / this.zoom / 2) * g.step * S + g.west,
          z = ((e.clientY - this.my) / this.zoom / 2) * g.step * S + g.north;
        this.drop(x, z);
      }
      down = null;
    });
  }
  #draw() {
    const px = (this.zoom * 2) / (this.ground.step * this.S),
      m = [50, 100, 200, 500, 1000, 2000, 5000].filter(v => v * px < 230).pop() ?? 50,
      bar = this.$('bar');
    bar.style.width = `${m * px}px`;
    bar.firstChild.textContent = m < 1000 ? `${m} m` : `${m / 1000} km`;
    this.canvas.style.transform = `translate(${this.mx}px,${this.my}px) scale(${this.zoom})`;
  }
  drop(x, z) {
    const g = this.ground;
    x = Math.min(Math.max(x, g.west + 300), g.west + g.w * 2 - 300);
    z = Math.min(Math.max(z, g.north + 300), g.north + g.h * 2 - 300);
    const n = g.normal(x, z, new Vector3());
    this.play.leaveLift();
    this.play.start(x, z, Math.atan2(n.x, -n.z), 2);
    this.show('ride');
  }
  say(s) {
    this.$('trick').textContent = s;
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
    if (this.drawing && !this.begun) {
      this.begun = true;
      globalThis.requestIdleCallback?.(i => this.#sketch(i));
    }
    this.#legs();
    const r = this.play.rider,
      s = this.play.stats;
    if (this.sayT > 0 && (this.sayT -= dt) <= 0) this.$('trick').textContent = '';
    if ((this.tick += dt) < 0.1) return;
    this.tick = 0;
    this.$('kmh').textContent = Math.round(r.vel.length() * 3.6);
    this.$('alt').textContent = Math.round(r.pos.y);
    {
      const t = this.play.trip;
      this.$('trip').textContent =
        t.m > 30
          ? `${t.m < 1000 ? Math.round(t.m / 10) * 10 + ' m' : (t.m / 1000).toFixed(1) + ' km'}, ${Math.round(t.drop)} m down, ${Math.floor(t.t / 60)}:${String(Math.floor(t.t % 60)).padStart(2, '0')}`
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
      if (p && !l) w.prepend(Object.assign(document.createElement('i'), { style: `background:${LEVEL[p.level] ?? '#fff'}` }));
    }
    const near = !l && this.play.nearLift,
      tip = l
        ? `<kbd>Space</kbd> skip the ride, <kbd>F</kbd> to get off`
        : near
          ? `<kbd>F</kbd> Ride ${near.name || 'the lift'}`
          : this.play.walking
            ? handTip(this.play.hands, s.age)
            : s.age < 14
              ? `<kbd>A</kbd><kbd>D</kbd> carve <kbd>W</kbd> let it run <kbd>S</kbd> brake <kbd>Space</kbd> jump, again to grab <kbd>Q</kbd><kbd>E</kbd> turn the sky <kbd>V</kbd> first person <kbd>X</kbd> walk <kbd>C</kbd> misty or clear <kbd>M</kbd> map <kbd>P</kbd> replays`
              : '';
    if (tip !== this.tipWas) {
      this.tipWas = tip;
      this.$('tip').innerHTML = tip;
    }
    const c = this.dial,
      h = this.day.hour,
      w = 420;
    c.clearRect(0, 0, w, 88);
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(244,241,234,.5)';
    c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = (i / 60) * 24,
        y = 46 + Math.cos((t / 24) * 6.283) * 30;
      i ? c.lineTo(10 + (i / 60) * 400, y) : c.moveTo(10, y);
    }
    c.stroke();
    c.fillStyle = h > 8.2 && h < 17 ? '#ffd08a' : '#cfdcf2';
    c.beginPath();
    c.arc(10 + (h / 24) * 400, 46 + Math.cos((h / 24) * 6.283) * 30, 10, 0, 7);
    c.fill();
  }
}
/** What the hands can do just now. It goes away once he has seen it a few times. */
const seen = {};
function handTip(h, age) {
  const what = h.mode === 'kneel' ? 'kneel' : h.held ? 'held' : 'free', now = performance.now();
  const s = (seen[what] ??= { t: 0, last: now });
  s.t += Math.min(now - s.last, 200);
  s.last = now;
  if (what === 'kneel') return s.t < 150000 ? `Hold <kbd>Left button</kbd> more snow <kbd>Right button</kbd> grab and pull <kbd>Space</kbd> pat smooth <kbd>Shift</kbd> + <kbd>Left</kbd> dig <kbd>Wheel</kbd> finger or whole hand <kbd>A</kbd><kbd>D</kbd> go round <kbd>B</kbd> snowball <kbd>G</kbd> stand up` : '';
  if (what === 'held') return s.t < 45000 ? `Hold <kbd>Left button</kbd> to throw <kbd>Right button</kbd> stick it on <kbd>Space</kbd> press together` : '';
  return age < 14 || s.t < 30000 ? `<kbd>W</kbd> walk <kbd>Shift</kbd> run <kbd>G</kbd> kneel down and play with the snow <kbd>B</kbd> snowball <kbd>X</kbd> strap in` : '';
}
