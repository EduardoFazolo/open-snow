/**
 * Playing with two thumbs on a sheet of glass. The left one is a stick that begins wherever it lands: sideways carves, up lets the board run, down brakes, and in the air up
 * and down turn him over. The right one looks round and presses the discs at the lower right, which change with what he does: riding, in a lift, on foot, hands in the snow.
 * It only tells the input what is wanted (`Input.press`), in the same words as keys and pads, so the ride knows nothing of it. On screen only while the glass is what he plays with.
 */
import { handheld } from '../graphics.js';
import { GEAR } from './wheel.js';
const clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  line = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`,
  STICK = ['left', 'right', 'tuck', 'brake', 'front', 'back', 'ahead', 'behind', 'sideLeft', 'sideRight', 'run', 'dive', 'flatten', 'bankLeft', 'bankRight'],
  // what stands on the discs: [words, what it does]. The first is the large one. 'hold' lasts as long as the thumb lies on it, 'tap' is one press, 'do' belongs to the screens (src/ui.js)
  DISCS = {
    ride: [['Jump', 'hold', 'jump'], ['Rewind', 'tap', 'rewind'], ['View', 'do', 'view']],
    slow: [['Jump', 'hold', 'jump'], ['Rewind', 'tap', 'rewind'], ['View', 'do', 'view'], ['Walk', 'hold', 'strap']],
    lift: [['Faster', 'hold', 'hurry'], ['Get off', 'do', 'lift'], ['View', 'do', 'view']],
    walk: [['Snowball', 'tap', 'ball'], ['Kneel', 'tap', 'kneel'], ['View', 'do', 'view'], ['Ride', 'hold', 'strap']], // held longer: the wheel (src/ui/wheel.js)
    suit: [['Leap', 'tap', 'leap'], ['Back to the edge', 'tap', 'again'], ['View', 'do', 'view'], ['Ride', 'hold', 'strap']],
    fly: [['Chute', 'tap', 'chute'], ['Roll left', 'tap', 'dodgeLeft'], ['View', 'do', 'view'], ['Roll right', 'tap', 'dodgeRight']],
    hang: [['Land', 'hold', 'flatten'], ['View', 'do', 'view']], // under the canopy: held, it brakes him
    held: [['Throw', 'hold', 'take'], ['Stick on', 'hold', 'pull'], ['Press', 'hold', 'pat'], ['Roll', 'tap', 'ball']],
    roll: [['Push', 'hold', 'take'], ['Leave', 'hold', 'pull'], ['Press', 'hold', 'pat'], ['Lift', 'tap', 'ball']],
    kneel: [['Add', 'hold', 'take'], ['Pull', 'hold', 'pull'], ['Pat', 'hold', 'pat'], ['Stand up', 'tap', 'kneel']],
  };
export const css = `
html{touch-action:none;overscroll-behavior:none}
#ui{--l:max(18px,env(safe-area-inset-left));--r:max(18px,env(safe-area-inset-right));--t:max(12px,env(safe-area-inset-top));--b:max(18px,env(safe-area-inset-bottom))}
#ui #settings .rows,#ui #library section{touch-action:pan-y}
#glass,#over{display:none}
#ui[data-by=touch][data-mode=ride]:not([data-fly]) #glass{display:block;position:absolute;inset:0;pointer-events:auto;touch-action:none}
#ui[data-by=touch][data-mode=ride]:not([data-fly]) #over,#ui[data-by=touch][data-mode=map] #over{display:flex;position:absolute;right:var(--r);top:var(--t);gap:10px}
#glass button,#over button{position:absolute;box-sizing:border-box;padding:0 6px;display:grid;place-content:center;width:54px;height:54px;border-radius:50%;font-weight:700;font-size:11.5px;line-height:1.1;letter-spacing:.01em;text-align:center;background:rgba(10,26,48,.34);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.6);touch-action:none;transition:background .15s,transform .25s var(--out)}
#over button{position:static;width:44px;height:44px;pointer-events:auto}#over [data-act=gear] svg{width:25px;height:25px}#over .off{visibility:hidden}
#glass button.on,#over button:active{background:rgba(255,255,255,.42);transform:scale(.94)}
#glass .s0{width:88px;height:88px;right:var(--r);bottom:var(--b);font-size:15px}
#glass .s1{right:calc(var(--r) + 100px);bottom:var(--b)}
#glass .s2{right:calc(var(--r) + 84px);bottom:calc(var(--b) + 66px)}
#glass .s3{right:calc(var(--r) + 17px);bottom:calc(var(--b) + 100px)}
#glass #up{position:absolute;left:50%;right:auto;bottom:var(--b);width:auto;height:42px;border-radius:21px;padding:0 20px;font-size:14px;white-space:nowrap;translate:-50% 0}
#glass #up[hidden]{display:none}
#ring{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;transition:opacity .3s}
#ring:before,#ring i{content:"";position:absolute;border-radius:50%}
#ring:before{inset:calc(var(--reach)*-1);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.6),0 1px 14px rgba(8,20,38,.25);background:rgba(10,26,48,.16)}
#ring i{inset:-23px;background:rgba(255,255,255,.62);box-shadow:0 2px 12px rgba(8,20,38,.35)}
#ring span{position:absolute;left:0;white-space:nowrap;translate:-50% -50%;font-weight:700;font-size:12px;transition:opacity .4s}
#ring span:nth-of-type(1){top:calc(var(--reach)*-1 - 13px)}#ring span:nth-of-type(2){top:calc(var(--reach) + 13px)}
#ring.known span{opacity:0}
#ring.known:not(.on){opacity:.4}
/* the rest of the screen makes room for the thumbs: what is told stands above, what is pressed below */
#ui[data-by=touch] #tip,#ui[data-by=touch] #keys,#ui[data-by=touch] #ask{display:none}
#ui[data-by=touch] #low{left:var(--l);right:var(--r);bottom:calc(var(--b) - 8px)}#ui[data-by=touch] #myruns{padding:14px 14px 14px 0;font-size:15px}
#ui[data-by=touch] #clock{right:calc(var(--r) + 166px);top:calc(var(--t) - 6px);width:56px;height:56px;pointer-events:auto;touch-action:none}
#ui[data-by=touch][data-mode=title] #clock,#ui[data-by=touch][data-mode=pause] #clock{right:var(--r)}
#ui[data-by=touch][data-mode=map] #clock{right:calc(var(--r) + 58px)}
#ui[data-by=touch] #dial{width:56px;height:56px}
#ui[data-by=touch] #time{font-size:12px}
#ui[data-by=touch] #where,#ui[data-by=touch] #head{left:var(--l);top:var(--t);font-size:15px}
#ui[data-by=touch] #where{max-width:calc(100vw - var(--l) - var(--r) - 244px)}
#ui[data-by=touch] #name{font-size:15px;padding:12px 16px 12px 0;margin:-12px 0}#ui[data-by=touch] #head strong{font-size:15px}
#ui[data-by=touch] #hud{left:var(--l);bottom:auto;top:calc(var(--t) + 27px);column-gap:14px}
#ui[data-by=touch] #kmh{font-size:32px}#ui[data-by=touch] #alt{font-size:15px}#ui[data-by=touch] #pace{font-size:12px}
#ui[data-by=touch] #trip{display:none}
#ui[data-by=touch] #fps{left:var(--l);top:calc(var(--t) + 70px);font-size:17px}
#ui[data-by=touch] #fps span,#ui[data-by=touch] #fps small{font-size:12px}
#ui[data-by=touch] #title{left:max(5.2vw,var(--l));right:max(5.2vw,var(--r))}
#ui[data-by=touch] #title button{padding:1em 0 1.05em}
@media(max-aspect-ratio:1/1){
#ui[data-by=touch][data-mode=ride] #clock{right:var(--r);top:calc(var(--t) + 52px)}
#ui[data-by=touch] #where{max-width:calc(100vw - var(--l) - var(--r) - 164px)}
#ui[data-by=touch] #title #weather{margin-left:0}
#ui[data-by=touch] #glass #up{bottom:calc(var(--b) + 190px)}
}`;

/** The stick in numbers: how far it is pushed (x to the right, y up, -1 to 1) and what that means there. where: 'snow', 'air', 'foot' or 'wing'. carry: in the air it was already up or down
    when he took off, so he meant the brake or the speed and not a flip. */
export function steer(x, y, where, carry = false) {
  const soft = (v, from, to) => clamp((v - from) / (to - from), 0, 1),
    side = Math.sign(x) * soft(Math.abs(x), 0.08, 0.95) ** 1.25,
    up = soft(y, 0.38, 0.85), down = soft(-y, 0.38, 0.85),
    w = {};
  for (const k of STICK) w[k] = 0;
  if (where === 'foot') {
    const go = Math.hypot(x, y) < 0.14 ? 0 : 1;
    Object.assign(w, { sideLeft: go * soft(-x, 0.08, 0.8), sideRight: go * soft(x, 0.08, 0.8), ahead: go * soft(y, 0.08, 0.8), behind: go * soft(-y, 0.08, 0.8), run: y > 0.55 && Math.hypot(x, y) > 0.97 ? 1 : 0 });
    return w;
  }
  if (where === 'wing') return Object.assign(w, { bankLeft: Math.max(-side, 0), bankRight: Math.max(side, 0), dive: soft(y, 0.12, 0.95), flatten: soft(-y, 0.12, 0.95) });
  w.left = Math.max(-side, 0);
  w.right = Math.max(side, 0);
  if (where === 'snow') (w.tuck = up), (w.brake = down);
  else if (!carry) (w.front = up), (w.back = down);
  return w;
}

export class Touch {
  #pressed = ''; // the disc under a thumb
  #stick = null; // { id, x0, y0, x, y } while a thumb lies there
  #eye = null; // the finger that looks round
  #state = '';
  #carry = false;
  #slow = 0;
  /** ui: the screens. act(name): what they do themselves (view, lift, strap, map, pause). */
  constructor(ui, act) {
    Object.assign(this, { ui, act, input: ui.play.input });
    if (handheld) this.input.by = 'touch'; // before he has touched anything
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    const glass = (this.glass = Object.assign(document.createElement('div'), { id: 'glass' })),
      over = Object.assign(document.createElement('div'), { id: 'over' });
    glass.innerHTML = '<div id="ring"><i></i><span>Let it run</span><span>Brake</span></div><button id="up" hidden></button><div id="discs"></div>';
    over.innerHTML = `<button data-act="gear" aria-label="What you go by"></button><button data-act="map" aria-label="The mountain from above">${line('M3 19 9.5 7l4 7 2.5-4L21 19Z')}</button><button data-act="pause" aria-label="Pause">${line('M9 6v12M15 6v12')}</button>`;
    ui.$('where').before(glass);
    ui.el.append(over);
    [this.ring, this.up, this.discs] = ['ring', 'up', 'discs'].map(id => glass.querySelector('#' + id));
    [this.wears, this.top, this.end] = over.children;
    this.#thumbs();
    this.#buttons(over);
    this.#sky(ui.$('clock'));
    const place = () => this.#place();
    addEventListener('resize', place);
    place();
    addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && ui.mode === 'ride' && ui.sight.on) ui.sight.hurry = 2.4; // on the way down: whoever is in a hurry touches something
    });
    // A phone that is put away, or a call: he waits. And the screen stays lit while he only watches, or while the mountain loads.
    document.addEventListener('visibilitychange', () => (document.hidden ? this.on && ui.mode === 'ride' && act('pause') : this.#awake()));
    if (handheld) this.#awake();
    ui.el.addEventListener('click', e => {
      if (this.on && /^(go|openmap|map)$/.test(e.target.closest?.('button,#map')?.id ?? '')) this.#whole(); // #map: a tap that sets him down
    }, true);
  }
  get on() {
    return this.input.by === 'touch';
  }
  #awake() {
    navigator.wakeLock?.request('screen').catch(() => {});
  }
  /** The whole screen, lying on its side. Not every phone allows it, and then it goes on as it is. */
  async #whole() {
    if (document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch {}
  }
  #place() {
    this.reach = clamp(Math.min(innerWidth, innerHeight) * 0.17, 46, 74);
    this.glass.style.setProperty('--reach', this.reach + 'px');
    this.rest = { x: Math.max(this.reach + 44, innerWidth * 0.13), y: innerHeight - this.reach - 46 };
    this.#draw();
  }
  #draw() {
    const s = this.#stick, at = s ?? { x0: this.rest.x, y0: this.rest.y, x: this.rest.x, y: this.rest.y };
    this.ring.classList.toggle('on', !!s);
    this.ring.style.transform = `translate(${at.x0}px,${at.y0}px)`;
    this.ring.firstChild.style.transform = `translate(${at.x - at.x0}px,${at.y - at.y0}px)`;
  }
  #thumbs() {
    const g = this.glass;
    g.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (e.target.closest('button')) return;
      g.setPointerCapture(e.pointerId);
      if (!this.#stick && e.clientX < innerWidth * 0.45) {
        this.#stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        this.#draw();
      } else this.#eye ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    g.addEventListener('pointermove', e => {
      const s = this.#stick, l = this.#eye;
      if (s?.id === e.pointerId) {
        let dx = e.clientX - s.x0, dy = e.clientY - s.y0;
        const far = Math.hypot(dx, dy), r = this.reach;
        // a thumb that goes farther than the ring pulls the ring along: turning back answers at once
        if (far > r * 1.15) (s.x0 += dx * (1 - (r * 1.15) / far)), (s.y0 += dy * (1 - (r * 1.15) / far)), (dx = e.clientX - s.x0), (dy = e.clientY - s.y0);
        const k = Math.min(r / Math.max(Math.hypot(dx, dy), 1e-3), 1);
        s.x = s.x0 + dx * k;
        s.y = s.y0 + dy * k;
        if (far > r * 0.5) this.used = true;
        this.#draw();
      } else if (l?.id === e.pointerId) {
        const k = (2.6 / Math.max(innerWidth, innerHeight)) * this.ui.play.quick.mouse; // once across the screen: well over a quarter turn
        this.ui.play.look((e.clientX - l.x) * k, (e.clientY - l.y) * k * 0.9);
        l.x = e.clientX;
        l.y = e.clientY;
      }
    });
    const gone = e => {
      if (this.#stick?.id === e.pointerId) {
        this.#stick = null;
        this.#draw();
        if (this.used) this.ring.classList.add('known');
      }
      if (this.#eye?.id === e.pointerId) this.#eye = null;
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) g.addEventListener(n, gone);
    g.addEventListener('contextmenu', e => e.preventDefault());
  }
  /** Discs answer the moment they are touched, not when the finger leaves. */
  #buttons(over) {
    const { input } = this,
      press = (b, on) => {
        const { kind, act } = b.dataset;
        b.classList.toggle('on', on);
        if (kind === 'hold') (this.#pressed = on ? act : ''), input.press(act, on ? 1 : 0);
        else if (on && kind === 'tap') input.press(act, 1), input.press(act, 0);
        else if (on) this.act(act);
      };
    this.glass.addEventListener('pointerdown', e => {
      const b = e.target.closest('button');
      if (!b) return;
      b.setPointerCapture(e.pointerId);
      press(b, true);
      const done = () => (b.removeEventListener('pointerup', done), b.removeEventListener('pointercancel', done), press(b, false));
      b.addEventListener('pointerup', done);
      b.addEventListener('pointercancel', done);
    });
    over.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) this.act(b.dataset.act);
    });
  }
  /** The ring of the day: hold its left half and the sky turns back, its right half and it goes on. */
  #sky(clock) {
    const { input } = this;
    let now = null;
    clock.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault();
      const r = clock.getBoundingClientRect();
      clock.setPointerCapture(e.pointerId);
      input.press((now = e.clientX < r.x + r.width / 2 ? 'earlier' : 'later'), 1);
    });
    for (const n of ['pointerup', 'pointercancel']) clock.addEventListener(n, () => now && input.press(now, 0));
  }
  /** What he is doing: a row of DISCS. */
  get doing() {
    const { play } = this.ui, h = play.hands;
    if (play.ride) return 'lift';
    if (play.flying) return play.wing.stage === 'chute' ? 'hang' : 'fly';
    if (play.suited && play.walking) return 'suit';
    if (!play.walking) return this.#slow > 0.4 ? 'slow' : 'ride';
    return h.mode === 'kneel' ? 'kneel' : h.mode === 'roll' ? 'roll' : h.held ? 'held' : 'walk';
  }
  /** Once a picture, before the ride asks what is wanted. */
  update(dt) {
    const { ui, input } = this, { play } = ui, r = play.rider, map = ui.mode === 'map';
    if (!this.on) return this.#state && this.#leave();
    if (map !== this.over) {
      this.over = map;
      for (const b of [this.wears, this.top]) (b.hidden = map), (b.style.display = map ? 'none' : '');
      this.end.dataset.act = map ? 'map' : 'pause';
      this.end.innerHTML = map ? line('M6 6l12 12M18 6 6 18') : line('M9 6v12M15 6v12');
    }
    if (ui.mode !== 'ride' || ui.sight.on || play.replaying) return this.#state && this.#leave();
    if (play.gear !== this.worn) this.wears.innerHTML = GEAR.find(g => g.gear === (this.worn = play.gear))?.sign ?? ''; // what he goes by; a tap changes it
    this.wears.classList.toggle('off', !!(play.ride || play.flying));
    this.#slow = !play.walking && r.grounded && r.vel.length() < 3.5 ? this.#slow + dt : 0; // only then can he take the board off
    const doing = this.doing;
    if (doing !== this.#state) {
      this.#letGo();
      this.#state = doing;
      this.discs.replaceChildren(...DISCS[doing].map(([words, kind, act], i) => {
        const b = Object.assign(document.createElement('button'), { className: 's' + i, textContent: words });
        Object.assign(b.dataset, { kind, act });
        return b;
      }));
      this.ring.style.visibility = play.ride ? 'hidden' : '';
      const [a, b] = this.ring.querySelectorAll('span');
      a.textContent = doing === 'hang' ? 'Faster down' : play.flying ? 'Dive' : play.walking ? 'Walk, farther: run' : 'Let it run';
      b.textContent = doing === 'hang' ? 'Brake' : play.flying ? 'Pull up' : play.walking ? 'Back' : 'Brake';
    }
    const near = !play.ride && !play.flying && (!play.walking || doing === 'walk' || doing === 'suit') && play.nearLift, words = near ? `Ride ${near.name || 'the lift'}` : '';
    if (words !== this.words) {
      this.words = words;
      this.up.hidden = !words;
      this.up.textContent = words;
      Object.assign(this.up.dataset, { kind: 'do', act: 'lift' });
    }
    const s = this.#stick, x = s ? (s.x - s.x0) / this.reach : 0, y = s ? (s.y0 - s.y) / this.reach : 0,
      air = !play.walking && !r.grounded;
    if (!air) this.#carry = Math.abs(y) > 0.38;
    else if (Math.abs(y) < 0.3) this.#carry = false;
    const w = steer(play.ride ? 0 : x, play.ride ? 0 : y, play.flying ? 'wing' : play.walking ? 'foot' : air ? 'air' : 'snow', this.#carry);
    for (const k of STICK) input.press(k, k === this.#pressed ? 1 : w[k]); // a disc and the stick may mean the same
  }
  #letGo() {
    this.#pressed = '';
    for (const [, kind, act] of DISCS[this.#state] ?? []) if (kind === 'hold') this.input.press(act, 0);
  }
  #leave() {
    this.#letGo();
    this.#state = '';
    for (const k of STICK) this.input.press(k, 0);
    this.#stick = this.#eye = null;
    this.#draw();
  }
}
