/**
 * What he goes by: on foot, on the board, on skis, in the suit. A tap on the key does what it always did (bindings open or shut, src/play.js); held, a small wheel opens beside him, the world waits
 * for him, he points and lets go. Another sport is one more line in GEAR: `on` says how he gets on to it, `tip` what the keys do there (a sport of src/crafts/; the suit has its own words in src/ui.js).
 * Pointing: the mouse, the keys he walks with, the left stick, a finger. A direction he was holding as it opened does not count until it is pressed anew.
 */
const { atan2, sin, cos, abs, hypot, min, PI } = Math;
const mark = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
/** A sport that is not finished has a word as its `trial`: it shows everywhere but on the public site; there the address asks for it (`?word`). */
export const shown = (g, env = import.meta.env, asks = globalThis.location?.search ?? '') => !g.trial || !env?.VITE_SITE || new URLSearchParams(asks).has(g.trial);
export const GEAR = [
  { gear: 'walk', name: 'On foot', sign: mark('<circle cx="13.2" cy="4" r="1.7"/><path d="M12.6 8 10.8 13.4l3.2 2.7 1 4.7M10.8 13.4 9.9 17 7.4 20.4M12.6 8l2.3 3.1 3 .9M12.6 8 9 9.8 8 13"/>') },
  { gear: 'board', name: 'Board', sign: mark('<rect x="1.8" y="9.7" width="20.4" height="4.6" rx="2.3" transform="rotate(-38 12 12)"/><path d="M7.6 12.9l2.8 3.6M13.6 7.5l2.8 3.6"/>'), on: 'strap in',
    tip: '<kbd>A</kbd><kbd>D</kbd> carve <kbd>W</kbd> let it run <kbd>S</kbd> brake <kbd>←</kbd><kbd>→</kbd> slide, turn the board in the air <kbd>↓</kbd> slide to a stop <kbd>Space</kbd> jump, again to grab' },
  { gear: 'skis', name: 'Skis', sign: mark('<path d="M5.2 21.6 14.2 3.4c.4-.8 1.3-1.3 2.2-1.2M9.8 21.6l9-18.2c.3-.6.9-1 1.6-1.1M8.3 13.2l2.6 1.3M12.9 14.4l2.6 1.3"/>'), on: 'step into the skis',
    tip: '<kbd>A</kbd><kbd>D</kbd> turn <kbd>W</kbd> tuck and let it run, on the flat skate <kbd>S</kbd> stop, slow it is a plough <kbd>←</kbd><kbd>→</kbd> slide, turn the skis in the air <kbd>↓</kbd> slide to a stop <kbd>Space</kbd> jump, again to grab' },
  { gear: 'suit', name: 'Wingsuit', sign: mark('<circle cx="12" cy="4.2" r="1.6"/><path d="M12 7.2c-1.4 0-2.6.5-3.6 1.3L2.4 13l2.2 2.2 5-.9L7.8 20.8 12 19l4.2 1.8-1.8-6.5 5 .9 2.2-2.2-6-4.5c-1-.8-2.2-1.3-3.6-1.3Z"/>') },
].filter(g => shown(g));
/** All of them in one breath, for the line that says what the held key opens. */
export const SPORTS = GEAR.map(g => g.name.toLowerCase()).join(', ');
const HOLD = 0.18, // s: shorter is a tap
  FAR = 0.055, // rad of looking round: so far the mouse has to go to mean a direction
  KEEP = 0.12, // rad: so much nearer another one must be before it takes over
  turn = a => atan2(sin(a), cos(a));
/** Which of n lies that way? x to the right, y up. The one he points at now stays until another is clearly nearer. */
export function toward(x, y, n, now = -1) {
  const a = atan2(x, y), off = i => abs(turn(a - (i / n) * 2 * PI));
  let best = 0;
  for (let i = 1; i < n; i++) if (off(i) < off(best) - 1e-9) best = i;
  return now >= 0 && off(now) - off(best) < KEEP ? now : best;
}
/** What of a direction was pressed since the wheel opened: `was` is what lay on it then and is forgotten as soon as it is let go. */
export function anew(v, was, k) {
  if (abs(v) < 0.3) was[k] = 0;
  return abs(v - was[k]) < 0.3 ? 0 : v;
}
const SIZE = 100, IN = 41, OUT = 98;
const at = (r, a) => `${(r * sin(a)).toFixed(2)} ${(-r * cos(a)).toFixed(2)}`;
function piece(i, n) {
  const half = PI / n - 0.012, a = (i / n) * 2 * PI, big = half > PI / 2 ? 1 : 0;
  return `<path data-i="${i}" d="M${at(OUT, a - half)}A${OUT} ${OUT} 0 ${big} 1 ${at(OUT, a + half)}L${at(IN, a + half)}A${IN} ${IN} 0 ${big} 0 ${at(IN, a - half)}Z"/>`;
}
export const css = `
#wheel{position:absolute;left:69%;top:50%;width:min(43vh,46vw,340px);aspect-ratio:1;translate:-50% -50%;opacity:0;transform:scale(.9);transition:opacity .13s,transform .16s cubic-bezier(.2,.9,.3,1);pointer-events:none;text-shadow:none}
#wheel.on{opacity:1;transform:none}
#ui.off #wheel.on{opacity:1;visibility:visible}
#wheel>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 2px 18px rgba(8,20,38,.28))}
#wheel path[data-i]{fill:rgba(14,32,58,.46);stroke:rgba(255,255,255,.34);stroke-width:.7;transition:fill .09s}
#wheel path.now{fill:rgba(255,255,255,.94)}
#wheel.shut path[data-i]{fill:rgba(14,32,58,.3)}
#wheel i{position:absolute;width:23%;translate:-50% -50%;color:#fff;font-style:normal;transition:color .09s,scale .12s}
#wheel i svg{display:block;width:100%}
#wheel i.now{color:#13294a;scale:1.1}
#wheel.shut i{opacity:.45}
#wheel b{position:absolute;left:50%;top:50%;width:36%;translate:-50% -50%;text-align:center;font-weight:700;font-size:15px;line-height:1.2;color:#fff;text-shadow:0 1px 8px rgba(8,20,38,.6)}
#wheel u{position:absolute;inset:30.6%;border-radius:50%;background:rgba(10,24,45,.66)}
@media(max-aspect-ratio:1/1){#wheel{left:50%;top:44%;width:min(64vw,340px)}}`;
export class Wheel {
  on = false;
  #held = false;
  #t = 0;
  #now = -1;
  #was = { x: 0, y: 0 };
  #hand = { x: 0, y: 0 }; // where the mouse or the finger has gone since it opened
  #waits = false; // a finger let go without pointing: it stays and he may tap
  #finger = null;
  #shut = -1e4; // when it closed
  /** voice: () => the sounds of the screens. */
  constructor(root, play, voice = () => null, gear = GEAR) {
    Object.assign(this, { play, voice, gear });
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const n = gear.length, el = (this.el = Object.assign(document.createElement('div'), { id: 'wheel' }));
    el.innerHTML = `<svg viewBox="${-SIZE} ${-SIZE} ${2 * SIZE} ${2 * SIZE}">${gear.map((_, i) => piece(i, n)).join('')}</svg><u></u>${gear.map((g, i) => `<i style="left:${(50 + 34.8 * sin((i / n) * 2 * PI)).toFixed(2)}%;top:${(50 - 34.8 * cos((i / n) * 2 * PI)).toFixed(2)}%">${g.sign}</i>`).join('')}<b role="status"></b>`;
    root.append(el);
    this.parts = [...el.querySelectorAll('path[data-i]')].map((p, i) => [p, el.querySelectorAll('i')[i]]);
    this.word = el.querySelector('b');
    addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      if (this.#waits) {
        const [x, y, far] = this.#from(e);
        far < 1 && far > 0.38 ? (this.#point(x, y), this.#take()) : this.close();
        return void (e.preventDefault(), e.stopPropagation());
      }
      this.#finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, true);
    addEventListener('pointermove', e => {
      if (!this.on) return;
      if (e.pointerType === 'touch') {
        const f = this.#finger;
        if (f?.id !== e.pointerId) return;
        const k = 1.1 / min(innerWidth, innerHeight); // a twentieth of the glass is a direction
        (this.#hand.x = (e.clientX - f.x) * k), (this.#hand.y = (e.clientY - f.y) * k);
      } else if (!document.pointerLockElement) {
        const [x, y, far] = this.#from(e);
        if (far < 1.15 && far > 0.38) (this.#hand.x = x), (this.#hand.y = -y);
      }
    });
  }
  /** Where a finger or the mouse is, seen from the middle: x right, y up, and how far, 1 at the rim. */
  #from(e) {
    const r = this.el.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = r.y + r.height / 2 - e.clientY;
    return [x, y, hypot(x, y) / (r.width / 2)];
  }
  /** Once a picture, before the ride asks what is wanted. dt: s as they really pass. rides: he is on the mountain, no screen lies over it. */
  step(dt, rides) {
    const { play } = this, { input } = play, down = input.value('strap') > 0.3;
    // the world slows softly and is there again as he lets go
    play.ponders += ((this.on ? 1 : 0) - play.ponders) * (1 - Math.exp(-(this.on ? 16 : 11) * dt));
    if (play.ponders < 0.01 && !this.on) play.ponders = 0;
    if (!rides) return void ((this.#held = false), this.on && this.close());
    if (!this.on) {
      if (input.hit('strap')) (this.#held = true), (this.#t = 0);
      if (!this.#held) return;
      if (!down) (this.#held = false), play.strap();
      else if ((this.#t += dt) > HOLD) (this.#held = false), this.open();
      return;
    }
    const x = anew(input.axis('sideLeft', 'sideRight'), this.#was, 'x'), y = anew(input.axis('behind', 'ahead'), this.#was, 'y'), h = this.#hand;
    if (hypot(x, y) > 0.45) (h.x = h.y = 0), this.#point(x, y);
    else if (hypot(h.x, h.y) > FAR) this.#point(h.x, -h.y);
    this.#tell();
    if (down || this.#waits) return;
    if (this.#now < 0 && input.by === 'touch') this.#waits = true;
    else this.#take();
  }
  open() {
    const { play } = this, { input } = play;
    if (play.ride || play.falling || play.flying || play.strapping) return;
    this.on = true;
    this.#now = -1;
    this.#waits = false;
    this.#hand.x = this.#hand.y = 0;
    this.#was.x = input.axis('sideLeft', 'sideRight');
    this.#was.y = input.axis('behind', 'ahead');
    play.chooses = (dx, dy) => {
      const h = this.#hand, far = hypot((h.x += dx), (h.y += dy)), most = FAR * 2.6; // he can turn back at once, however far he went
      if (far > most) (h.x *= most / far), (h.y *= most / far);
    };
    this.el.classList.add('on');
    this.#show();
    this.voice()?.play('move');
  }
  /** Opened by a tap (src/ui/touch.js): it stays, and the next tap chooses. A tap on the same button again only shuts it. */
  ask() {
    if (performance.now() - this.#shut < 600) return;
    this.open();
    this.#waits = this.on;
  }
  close() {
    this.#shut = performance.now();
    this.on = this.#waits = false;
    this.play.chooses = null;
    this.el.classList.remove('on');
  }
  #point(x, y) {
    const i = toward(x, y, this.gear.length, this.#now);
    if (i === this.#now) return;
    this.#now = i;
    this.#show();
    this.voice()?.play('move');
  }
  #take() {
    const g = this.gear[this.#now];
    this.close();
    if (g && this.play.wear(g.gear)) this.voice()?.play('choose');
  }
  /** Can he change at all just now, and what does the middle say? */
  #tell() {
    const { play } = this, can = play.changes, now = this.gear[this.#now] ?? this.gear.find(g => g.gear === play.gear), words = can ? now.name : 'Slow down first';
    if (words !== this.said) this.word.textContent = this.said = words;
    if (can === this.shut) this.el.classList.toggle('shut', !(this.shut = !can));
  }
  #show() {
    this.shut ??= false;
    this.parts.forEach((p, i) => p.forEach(e => e.classList.toggle('now', i === this.#now)));
    this.#tell();
  }
}
