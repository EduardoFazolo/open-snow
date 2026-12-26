// The settings page: titles on the left, their rows beside them, the living mountain behind. It lies over the title or the pause and goes back there. It only draws what
// the owners put into pages.js, is built when it is opened and gone when it is closed. Mouse, keys, and for a pad the same four steps: move, change, press, back.
import { settings } from '../settings.js';
import { pages } from './pages.js';
const make = (tag, props = {}, ...kids) => {
    const { role, name, ...own } = props,
      e = Object.assign(document.createElement(tag), own);
    if (role) e.setAttribute('role', role);
    if (name) e.setAttribute('aria-label', name);
    e.append(...kids);
    return e;
  },
  CAN = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]',
  clamp = (v, a, b) => Math.min(Math.max(v, a), b),
  told = v => (typeof v === 'function' ? v() : v) ?? '';

/** On or off, as a button: read() looks again how it stands. */
export function onOff(name, get, set) {
  const word = make('span'),
    b = make('button', { type: 'button', role: 'switch', name, className: 'flip' }, word, make('i'));
  b.read = () => {
    b.setAttribute('aria-checked', !!get());
    word.textContent = get() ? 'On' : 'Off';
  };
  b.turn = on => !!get() !== on && (set(on), b.read());
  b.onclick = () => b.turn(!get());
  b.read();
  return b;
}
function slider(row, give) {
  const { from = 0, to = 1, step = 0.01, shown = v => `${Math.round(((v - from) / (to - from)) * 100)}` } = row,
    range = make('input', { type: 'range', name: row.label, min: from, max: to, step }),
    words = make('output');
  range.pace = Math.max(step, (to - from) / 20); // one press of a key
  range.oninput = () => give(+range.value);
  return {
    parts: [range, words],
    read() {
      const v = settings.get(row.name);
      if (+range.value !== v) range.value = v;
      words.textContent = shown(v);
      range.setAttribute('aria-valuetext', words.textContent);
      range.style.setProperty('--at', (v - from) / (to - from));
    },
  };
}
function choice(row, give) {
  const all = row.choices.map(([value, words]) => {
    const input = make('input', { type: 'radio' });
    input.name = 'of ' + row.name;
    input.onchange = () => input.checked && give(value);
    return { value, input, label: make('label', {}, input, make('span', { textContent: words })) };
  });
  return {
    parts: [make('div', { role: 'radiogroup', name: row.label, className: 'some' }, ...all.map(a => a.label))],
    read() {
      const v = settings.get(row.name);
      for (const a of all) a.input.checked = a.value === v;
    },
  };
}
const flip = (row, give) => {
  const b = onOff(row.label, () => settings.get(row.name), give);
  return { parts: [b], read: b.read };
};

export class SettingsPage {
  on = false;
  title = null; // the page he looked at last
  #let = []; // what to stop when the rows go
  constructor(ui) {
    this.ui = ui;
  }
  open() {
    if (this.on) return;
    this.on = true;
    const { ui } = this,
      list = pages();
    this.tabs = make('nav', { role: 'tablist', name: 'Settings' });
    this.rows = make('div', { className: 'rows', role: 'tabpanel' });
    this.leave = make('button', { type: 'button', className: 'back', textContent: 'Back', onclick: () => this.back() });
    this.el = make('div', { id: 'settings', role: 'dialog', name: 'Settings' }, make('div', { className: 'left' }, this.tabs, this.leave), this.rows);
    for (const p of list) {
      const b = make('button', { type: 'button', role: 'tab', textContent: p.title });
      b.onclick = () => (this.show(p.title), ui.voice?.play('choose', 0.6));
      b.onfocus = () => this.title !== p.title && !this.pressing && this.show(p.title);
      this.tabs.append(b);
    }
    this.el.addEventListener('pointerover', e => {
      const l = e.target.closest?.('.line,button');
      if (l && l !== this.over) ui.voice?.play('move');
      this.over = l;
    });
    this.el.addEventListener('pointerdown', () => ((this.pressing = true), setTimeout(() => (this.pressing = false))));
    ui.el.append(this.el);
    ui.el.dataset.page = 'settings';
    this.show(list.some(p => p.title === this.title) ? this.title : list[0]?.title);
    this.tab?.focus({ preventScroll: true });
  }
  get tab() {
    return this.tabs.querySelector('[aria-selected=true]');
  }
  show(title) {
    this.#clear();
    this.title = title;
    for (const b of this.tabs.children) {
      b.setAttribute('aria-selected', b.textContent === title);
      b.tabIndex = b.textContent === title ? 0 : -1;
    }
    this.tab?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const page = pages().find(p => p.title === title);
    if (!page) return;
    this.lines = page.rows.map((row, i) => this.#line(row, i));
    const names = [...new Set(page.rows.flatMap(r => [r.name, ...(r.names ?? [])]).filter(Boolean))];
    this.names = names;
    this.standard = make('button', {
      type: 'button',
      className: 'standard',
      textContent: 'Back to standard',
      onclick: () => {
        for (const n of names) settings.set(n, settings.standard(n));
        this.ui.voice?.play('choose');
      },
    });
    this.rows.replaceChildren(...this.lines.map(l => l.el), ...(names.length ? [this.standard] : []));
    this.rows.scrollTop = 0;
    for (const n of names) this.#let.push(settings.on(n, () => this.read(), false));
    this.read();
  }
  #line(row, i) {
    const ask = make('div', { className: 'ask' }),
      hint = make('small'),
      el = make('div', { className: `line ${row.kind}${row.label ? '' : ' wide'}` }, ...(row.label ? [make('div', { className: 'said' }, row.label, hint)] : []), ask);
    el.style.setProperty('--i', i);
    let read;
    if (row.kind === 'own') {
      const end = row.draw(ask);
      if (typeof end === 'function') this.#let.push(end);
    } else {
      const give = v => {
          settings.set(row.name, v);
          row.tried?.(v);
        },
        c = { slider, choice, switch: flip }[row.kind](row, give);
      ask.append(...c.parts);
      read = c.read;
    }
    return { el, row, hint, read };
  }
  /** How everything stands now. Also what there is to choose, for one choice may make another useless. */
  read() {
    for (const { el, row, hint, read } of this.lines) {
      const there = !row.when || !!row.when();
      if (el.hidden === there) el.hidden = !there;
      hint.textContent = told(row.hint);
      read?.();
    }
    this.standard.classList.toggle('done', this.names.every(n => JSON.stringify(settings.get(n)) === JSON.stringify(settings.standard(n))));
  }
  #clear() {
    for (const f of this.#let.splice(0)) f();
  }
  /** Back to where he came from. at once: another screen is already there. */
  back(atOnce) {
    if (!this.on) return;
    this.on = false;
    this.#clear();
    const { el, ui } = this;
    delete ui.el.dataset.page;
    if (atOnce) el.remove();
    else {
      el.classList.add('gone');
      setTimeout(() => el.remove(), 450);
    }
    this.el = this.tabs = this.rows = this.lines = this.standard = this.leave = this.over = null;
    ui.left(atOnce);
  }
  // ---- the four steps
  #all(where) {
    return [...where.querySelectorAll(CAN)].filter(e => e.offsetParent && !(e.type === 'radio' && !e.checked && e.closest('.some')?.querySelector(':checked')));
  }
  #to(e) {
    if (!e) return;
    e.focus({ preventScroll: true });
    (e.closest('.line') ?? e).scrollIntoView({ block: 'nearest' });
    this.ui.voice?.play('move');
  }
  /** Up or down: to whatever lies nearest there. */
  move(dir) {
    const at = document.activeElement,
      flat = getComputedStyle(this.tabs).flexDirection === 'row';
    if (!this.el.contains(at)) return this.#to(this.tab);
    if (!this.rows.contains(at)) {
      if (flat) return dir > 0 && this.#to(at === this.leave ? this.tab : this.#all(this.rows)[0]);
      const list = [...this.tabs.children, this.leave];
      return this.#to(list[list.indexOf(at) + dir]);
    }
    const r = at.getBoundingClientRect(),
      x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    let best = null,
      least = Infinity;
    for (const e of this.#all(this.rows)) {
      const q = e.getBoundingClientRect(),
        far = (q.y + q.height / 2 - y) * dir;
      if (e === at || far < 6) continue;
      const cost = Math.round(far / 8) * 1e4 + Math.abs(q.x + q.width / 2 - x);
      if (cost < least) (least = cost), (best = e);
    }
    this.#to(best ?? (dir < 0 ? this.tab : null));
  }
  /** Left or right: the value of a slider, a switch, a choice; elsewhere to the neighbour. */
  change(dir) {
    const at = document.activeElement;
    if (!this.el.contains(at)) return this.#to(this.tab);
    if (at.type === 'range') {
      const by = at.pace ?? Math.max(+at.step || 0, (at.max - at.min) / 20),
        v = clamp(Math.round(+at.value / by + dir) * by, +at.min, +at.max);
      at.value = v;
      return void at.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (at.type === 'radio') {
      const list = [...this.el.querySelectorAll('input[type=radio]')].filter(e => e.name === at.name),
        e = list[list.indexOf(at) + dir];
      if (e) e.focus({ preventScroll: true }), e.click(), this.ui.voice?.play('move');
      return;
    }
    if (at.tagName === 'SELECT') {
      at.selectedIndex = clamp(at.selectedIndex + dir, 0, at.length - 1);
      return void at.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (at.turn) return at.turn(dir > 0);
    if (!this.rows.contains(at)) {
      if (getComputedStyle(this.tabs).flexDirection === 'row') {
        const list = [...this.tabs.children, this.leave];
        return this.#to(list[list.indexOf(at) + dir]);
      }
      return dir > 0 && this.#to(this.#all(this.rows)[0]);
    }
    const list = this.#all(at.closest('.line') ?? this.rows),
      e = list[list.indexOf(at) + dir];
    this.#to(e ?? (dir < 0 ? this.tab : null));
  }
  /** The page before or after this one, from wherever he is (the shoulder buttons of a pad). */
  turn(dir) {
    const list = [...this.tabs.children];
    this.#to(list[(list.indexOf(this.tab) + dir + list.length) % list.length]);
  }
  press() {
    const at = document.activeElement;
    if (at?.getAttribute('role') === 'tab') this.#to(this.#all(this.rows)[0]);
    else if (this.el.contains(at) && at.type !== 'range') at.click();
  }
  /** Every key while the page is open. The game hears none of them. */
  key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') return void (e.repeat || this.back());
    if (/^(text|search)$/.test(e.target.type) || e.target.tagName === 'TEXTAREA') return;
    const does = { ArrowUp: () => this.move(-1), ArrowDown: () => this.move(1), ArrowLeft: () => this.change(-1), ArrowRight: () => this.change(1), Enter: () => e.repeat || this.press(), NumpadEnter: () => e.repeat || this.press(), Space: () => e.repeat || this.press() }[e.code];
    if (!does) return;
    e.preventDefault();
    does();
  }
}
