// "Your runs", on the left while the mountain is seen from above: where, when, how far. A click shows the line on the mountain, and what can be done with it.
import { high, metres, pace, paced } from '../ui/units.js';
import { settings } from '../settings.js';
const css = `
#runs{position:absolute;left:32px;top:104px;width:300px;max-height:calc(100vh - 190px);display:flex;flex-direction:column;pointer-events:none}
#ui:not([data-mode=map]) #runs,#ui[data-fly] #runs{opacity:0;visibility:hidden;transform:translateX(-18px)}
#runs h2{margin:0 0 6px;font-size:15px;font-weight:700;letter-spacing:.02em}
#runs ol{list-style:none;margin:0;padding:0 8px 0 0;overflow-y:auto;pointer-events:auto;scrollbar-width:none;mask-image:linear-gradient(#000 calc(100% - 26px),transparent);padding-bottom:22px}
#runs li>button{display:block;width:100%;text-align:left;padding:7px 0;opacity:.82;transition:opacity .3s,transform .5s var(--out)}
#runs li>button:hover,#runs li.on>button{opacity:1;transform:translateX(6px)}
#runs b{display:block;font-weight:700;font-size:15px}
#runs small{display:block;font-size:12.5px;font-variant-numeric:tabular-nums}
#runs li.with b:after{content:'rides with you';font-weight:500;font-size:12px;margin-left:.7em;color:var(--sun)}
#runs p{margin:0 0 8px 6px;display:flex;gap:16px;font-weight:700;font-size:13px}
#runs p button{padding:5px 0;border-bottom:2px solid rgba(255,255,255,.55)}
#runs p button:hover{border-color:#fff}
@media(max-height:560px),(max-width:760px){#runs{width:230px}}
`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
  make = (tag, more, ...inside) => {
    const e = Object.assign(document.createElement(tag), more);
    e.append(...inside);
    return e;
  };
/** "Today 14:05", "Yesterday 9:30", "24 December 16:10" */
export function when(date, now = Date.now()) {
  const d = new Date(date),
    days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 864e5),
    day = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${day} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export class List {
  stale = true;
  constructor(ghosts) {
    this.ghosts = ghosts;
    document.head.append(make('style', { textContent: css }));
    this.el = make('div', { id: 'runs' });
    ghosts.ui.el.append(this.el);
    settings.on('ghost.run', () => (this.stale = true));
    settings.on('ghost.which', () => (this.stale = true));
    settings.on('ride.units', () => (this.stale = true));
  }
  /** Asked with every picture of the mountain from above; does something only when something changed. */
  update() {
    const { ghosts } = this,
      open = ghosts.ui.mode === 'map';
    if (open !== this.open) {
      this.open = open;
      if (!open) this.#pick(null);
      this.stale = true;
    }
    if (!open || !this.stale) return;
    this.stale = false;
    const runs = [...ghosts.runs].sort((a, b) => b.date - a.date),
      chosen = settings.get('ghost.which') === 'chosen' && settings.get('ghost.run'),
      top = this.el.querySelector('ol')?.scrollTop ?? 0;
    this.el.replaceChildren(...(runs.length ? [make('h2', { textContent: 'Your runs' }), make('ol', {}, ...runs.map(r => this.#row(r, chosen)))] : []));
    if (runs.length) this.el.querySelector('ol').scrollTop = top;
  }
  #row(r, chosen) {
    const { ghosts } = this,
      on = this.on === r.id,
      act = (words, fn) =>
        make('button', {
          textContent: words,
          onclick: () => {
            ghosts.ui.voice?.play('choose');
            fn();
            this.stale = true;
          },
        });
    return make(
      'li',
      { className: `${on ? 'on' : ''} ${chosen === r.id ? 'with' : ''}` },
      make('button', { onclick: () => (ghosts.ui.voice?.play('choose'), this.#pick(on ? null : r.id)) }, make('b', { textContent: r.name || 'Off the runs' }), make('small', { textContent: when(r.date) }), make('small', { textContent: `${metres(r.long)}, ${high(r.drop)} down, ${clock(r.time)}, ${paced(r.top)} ${pace()}` })),
      ...(on ? [make('p', {}, act('Ride with it', () => ghosts.take(r.id)), act('Start there', () => ghosts.go(r)), act('Delete', () => (this.#pick(null), ghosts.forget(r.id))))] : []),
    );
  }
  #pick(id) {
    if (this.on === id) return;
    this.on = id;
    this.stale = true;
    this.ghosts.look(id);
  }
}
