// "Your runs", a screen of its own over the mountain seen from above: where, when, how far, day by day. A click shows the line on the mountain beside it, and what can
// be done with it. A quiet word on the map opens it (src/ui.js); Back, Escape or a click on the mountain closes it.
import { high, metres, pace, paced } from '../ui/units.js';
import { settings } from '../settings.js';
import { LEVEL } from '../ui/level.js';
import { say } from '../../site/say.js';
const css = `
#runs{position:absolute;left:0;top:0;bottom:0;width:min(620px,100vw);box-sizing:border-box;display:flex;flex-direction:column;padding:12vh 110px 7vh 5.2vw;background:linear-gradient(to right,rgba(10,26,48,.9),rgba(10,26,48,.78) 50%,rgba(10,26,48,.4) 78%,rgba(10,26,48,0));pointer-events:auto}
#runs[hidden]{display:none}
#ui:not([data-mode=map]) #runs,#ui[data-fly] #runs{opacity:0;visibility:hidden;transform:translateX(-46px)}
#ui[data-runs] #runs{animation:panel .8s var(--out)}
#runs h2{margin:0 0 .5em;font-weight:800;font-size:30px;line-height:1.1;letter-spacing:-.01em;text-transform:uppercase}
#runs h3{margin:1.5em 0 .35em;font-weight:600;font-size:13px;letter-spacing:.03em;opacity:.7}
#runs section:first-child h3{margin-top:.6em}
#runs .all{flex:1;max-width:348px;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none;margin:0 -12px;padding:0 12px 34px;-webkit-mask-image:linear-gradient(transparent,#000 12px,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(transparent,#000 12px,#000 calc(100% - 40px),transparent)}
#runs ol{list-style:none;margin:0;padding:0}
#runs li>button{display:grid;grid-template-columns:auto 1fr auto;align-items:baseline;column-gap:.75em;box-sizing:border-box;width:calc(100% + 20px);margin:0 -10px;text-align:left;padding:8px 10px;opacity:.86;transition:opacity .3s,transform .5s var(--out)}
#ui #runs li>button:focus-visible{outline-offset:-1px;border-radius:7px}
#runs li>button:hover,#runs li.on>button{opacity:1;transform:translateX(8px)}
#runs li i{width:9px;height:9px;border-radius:50%;box-shadow:0 0 0 2px rgba(255,255,255,.85);background:rgba(255,255,255,.2)}
#runs b{font-weight:700;font-size:16px}
#runs time{font-size:13px;font-weight:500;opacity:.8;font-variant-numeric:tabular-nums}
#runs small{grid-column:2/-1;font-size:13px;font-weight:500;opacity:.85;font-variant-numeric:tabular-nums}
#runs li.with b:after{content:attr(data-with);font-weight:500;font-size:12.5px;margin-left:.7em;color:#ffc56e}
#runs p{margin:2px 0 10px 29px;display:flex;flex-wrap:wrap;gap:4px 20px;font-weight:600;font-size:14px;animation:come .6s var(--out)}
#runs p button{padding:7px 0 5px;border-bottom:2px solid rgba(255,255,255,.55)}
#runs p button:hover{border-color:#fff}
#runs .back{align-self:flex-start;margin-top:14px;padding:6px 0;font-size:16px;font-weight:600;letter-spacing:.03em;opacity:.8;transition:opacity .3s}
#runs .back:hover{opacity:1}
/* a phone on its side: narrower, and as much of the list as there is room for */
@media(max-height:560px){#runs{width:min(400px,56vw);padding:max(16px,env(safe-area-inset-top)) 60px max(10px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left))}#runs h2{font-size:21px}#runs .back{margin-top:4px}}
/* held upright: from below, the mountain stays above it */
@media(max-width:760px) and (max-aspect-ratio:1/1){#runs{top:auto;width:100vw;height:58vh;padding:56px max(20px,5.2vw) max(18px,env(safe-area-inset-bottom));background:linear-gradient(rgba(10,26,48,0),rgba(10,26,48,.74) 60px,rgba(10,26,48,.9))}#runs h2{font-size:25px}#ui[data-runs] #runs{animation-name:sheet}}
@keyframes sheet{from{opacity:0;transform:translateY(46px)}}
`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
  make = (tag, more, ...inside) => {
    const { data, ...own } = more,
      e = Object.assign(document.createElement(tag), own);
    Object.assign(e.dataset, data);
    e.append(...inside);
    return e;
  };
/** The day in words: "Today", "Yesterday", "24 December". */
export function day(date, now = Date.now()) {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? say.game.today : days === 1 ? say.game.yesterday : new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}
const hour = date => `${new Date(date).getHours()}:${String(new Date(date).getMinutes()).padStart(2, '0')}`;
export class List {
  on = false; // is the screen there?
  stale = true;
  constructor(ghosts) {
    this.ghosts = ghosts;
    document.head.append(make('style', { textContent: css }));
    this.el = make('div', { id: 'runs', hidden: true });
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', say.game.runs);
    const { ui } = ghosts;
    ui.runs = this;
    ui.el.append(this.el);
    for (const name of ['ghost.run', 'ghost.which', 'ghost.show', 'ride.units']) settings.on(name, () => (this.stale = true));
    addEventListener('keydown', e => {
      if (this.on && /^Arrow(Up|Down)$/.test(e.code)) e.preventDefault(), this.#step(e.code === 'ArrowUp' ? -1 : 1);
    });
  }
  /** Is there anything to show? The word on the map asks. */
  get any() {
    return this.ghosts.runs.length > 0;
  }
  /** How many pixels of the picture it covers, so that a run is shown beside it. */
  get room() {
    const r = this.el.getBoundingClientRect();
    return r.width > innerWidth * 0.8 ? { bottom: innerHeight - r.top - 40 } : { left: r.right - 60 };
  }
  /** keys: he came with keys or a pad, and goes on with them. */
  open(keys) {
    const { ui } = this.ghosts;
    if (this.on || !this.any || ui.mode !== 'map' || ui.sight.flying) return;
    this.on = true;
    ui.voice?.play('choose');
    ui.el.dataset.runs = '';
    this.el.hidden = false;
    this.#draw();
    if (keys) this.el.querySelector('li>button')?.focus({ preventScroll: true });
  }
  /** quiet: the map itself is going, and says so. */
  close(quiet) {
    if (!this.on) return;
    this.on = false;
    const { ui } = this.ghosts;
    if (!quiet) ui.voice?.play('back');
    if (this.el.contains(document.activeElement)) document.activeElement.blur(); // or Space would press what nobody sees
    delete ui.el.dataset.runs;
    this.el.hidden = true;
    this.#pick(null);
  }
  /** Asked with every picture of the mountain from above; does something only when something changed. */
  update() {
    if (this.on && this.ghosts.ui.mode !== 'map') this.close(true);
    if (this.on && this.stale) this.any ? this.#draw() : this.close();
  }
  #draw() {
    this.stale = false;
    const { ghosts, el } = this,
      runs = [...ghosts.runs].sort((a, b) => b.date - a.date),
      chosen = settings.get('ghost.show') !== 'none' && settings.get('ghost.which') === 'chosen' && settings.get('ghost.run'),
      top = el.querySelector('.all')?.scrollTop ?? 0,
      at = [...el.querySelectorAll('button')].indexOf(document.activeElement),
      days = new Map();
    for (const r of runs) days.get(day(r.date))?.push(r) ?? days.set(day(r.date), [r]);
    this.level ??= new Map(ghosts.ui.resort.data.pistes.map(p => [p.name, p.level]));
    el.replaceChildren(
      make('h2', { textContent: say.game.runs }),
      make('div', { className: 'all' }, ...[...days].map(([name, list]) => make('section', {}, make('h3', { textContent: name }), make('ol', {}, ...list.map(r => this.#row(r, chosen)))))),
      make('button', { className: 'back', textContent: say.game.back, onclick: () => this.close() }),
    );
    el.querySelector('.all').scrollTop = top;
    if (at >= 0) [...el.querySelectorAll('button')][at]?.focus({ preventScroll: true });
  }
  #row(r, chosen) {
    const { ghosts } = this,
      on = this.picked === r.id,
      color = r.name && LEVEL[this.level.get(r.name)],
      act = (words, fn) =>
        make('button', {
          textContent: words,
          onclick: () => {
            ghosts.ui.voice?.play('choose');
            fn();
            this.stale = true;
          },
        }),
      dot = make('i', {});
    if (color) dot.style.background = color;
    return make(
      'li',
      { className: `${on ? 'on' : ''} ${chosen === r.id ? 'with' : ''}` },
      make(
        'button',
        { onclick: () => (ghosts.ui.voice?.play('choose'), this.#pick(on ? null : r.id)) },
        dot,
        make('b', { textContent: r.name || say.game.off, data: { with: say.game.with } }),
        make('time', { textContent: hour(r.date) }),
        make('small', { textContent: `${metres(r.long)}, ${high(r.drop)} down, ${clock(r.time)}, ${paced(r.top)} ${pace()}` }),
      ),
      ...(on ? [make('p', {}, act(say.game.take, () => ghosts.take(r.id)), act(say.game.start, () => ghosts.go(r)), act(say.game.forget, () => (this.#pick(null), ghosts.forget(r.id))))] : []),
    );
  }
  /** Up and down with the arrow keys. */
  #step(by) {
    const all = [...this.el.querySelectorAll('button')],
      at = all.indexOf(document.activeElement),
      to = all[at < 0 ? 0 : Math.min(Math.max(at + by, 0), all.length - 1)];
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: 'nearest' });
    this.ghosts.ui.voice?.play('move');
  }
  #pick(id) {
    if ((this.picked ?? null) === id) return;
    this.picked = id;
    this.stale = true;
    this.ghosts.look(id, id ? this.room : null);
  }
}
