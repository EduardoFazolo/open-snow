/**
 * Menus without a mouse. Whatever screen is open: the focus goes to the nearest thing in the direction he pushes, A chooses it, B is the Escape key.
 * Knows no screen by name. A screen works by itself if it is made of real elements: button, input, select, a link, or [tabindex]; and if it closes on Escape.
 * Sliders and choices take left and right for themselves. Something with a role of its own (slider, radiogroup, listbox ...) is sent the arrow key first.
 */
const FOUND = 'button,input:not([type=hidden]):not([type=file]),select,textarea,a[href],[tabindex]:not([tabindex="-1"])',
  OWN = /^(slider|spinbutton|listbox|radiogroup|radio|tab|tablist)$/,
  ARROWS = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' },
  FIRST = 0.36, // seconds until a held direction repeats, and then between two steps
  NEXT = 0.1;
/** The nearest of rects in a direction from one, or -1. Rects: { left, right, top, bottom }. What lies in the same row or column wins over what is merely close. */
export function nearest(from, rects, way) {
  const flat = way === 'left' || way === 'right',
    back = way === 'left' || way === 'up',
    [a, b, c, d] = flat ? ['left', 'right', 'top', 'bottom'] : ['top', 'bottom', 'left', 'right'],
    mid = (from[a] + from[b]) / 2;
  let best = Infinity, hit = -1;
  rects.forEach((r, i) => {
    const ahead = ((r[a] + r[b]) / 2 - mid) * (back ? -1 : 1);
    if (ahead < 2) return;
    const gap = Math.max(back ? from[a] - r[b] : r[a] - from[b], 0),
      beside = Math.max(from[c] - r[d], r[c] - from[d], 0), // 0 while they share a row (or a column)
      askew = Math.abs((r[c] + r[d]) / 2 - (from[c] + from[d]) / 2);
    if (flat && beside > 0 && beside > gap) return; // sideways never means another row
    const far = gap + 3 * beside + 0.15 * askew + 0.05 * ahead;
    if (far < best) (best = far), (hit = i);
  });
  return hit;
}
const send = (el, type, init = {}) => el.dispatchEvent(new Event(type, { bubbles: true, ...init }));
/** A key press that comes from the pad. Returns true if somebody took it. */
export function key(code, el = document.activeElement ?? document.body) {
  const e = new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true });
  e.fromPad = true;
  return !el.dispatchEvent(e);
}
/** Left or right on something that has a value. Returns true if it was meant for it. held: how many steps it has been held. */
export function slide(el, way, held = 0) {
  const by = way === 'right' ? 1 : way === 'left' ? -1 : 0;
  if (OWN.test(el.getAttribute('role') ?? '') && key(ARROWS[way], el)) return true;
  if (!by) return false;
  if (el.type === 'radio') {
    const all = [...document.querySelectorAll('input[type=radio]')].filter(e => e.name === el.name), to = all[all.indexOf(el) + by];
    return !!to && (to.focus({ preventScroll: true, focusVisible: true }), to.click(), true); // beyond the last one the focus goes on
  }
  if (el.getAttribute('role') === 'switch' && (el.getAttribute('aria-checked') === 'true') !== by > 0) return el.click(), true;
  if (el.tagName === 'SELECT') {
    const to = Math.min(Math.max(el.selectedIndex + by, 0), el.options.length - 1);
    if (to !== el.selectedIndex) (el.selectedIndex = to), send(el, 'input'), send(el, 'change');
    return true;
  }
  if (el.type === 'range' || el.type === 'number') {
    const lo = +(el.min || 0), hi = +(el.max || 100), step = el.step === 'any' ? 0 : +(el.step || 1), was = el.value;
    el.value = Math.min(Math.max(+el.value + by * Math.max(step, (hi - lo) / 40) * (held > 8 ? 2 : 1), lo), hi);
    if (el.value !== was) send(el, 'input'), send(el, 'change');
    return true;
  }
  return false;
}
export class Focus {
  way = '';
  wait = 0;
  held = 0;
  look = 0;
  been = []; // where the focus was, the latest first: coming back to a screen it lies there again
  constructor(input, { moved, chosen } = {}) {
    Object.assign(this, { input, moved, chosen });
  }
  /** Can he see and reach it now? */
  open(el) {
    if (!el.isConnected || el.disabled || el.closest('.off,[hidden],[inert],[aria-hidden=true]')) return false;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility !== 'visible') return false;
    // Is another screen drawn over it? What only scrolled out of its own list still counts.
    const box = this.scroller(el)?.getBoundingClientRect(),
      left = Math.max(box?.left ?? 0, 0), right = Math.min(box?.right ?? innerWidth, innerWidth), top = Math.max(box?.top ?? 0, 0), bottom = Math.min(box?.bottom ?? innerHeight, innerHeight),
      x = Math.min(Math.max((r.left + r.right) / 2, left + 1), right - 1), y = Math.min(Math.max((r.top + r.bottom) / 2, top + 1), bottom - 1),
      over = document.elementFromPoint(x, y);
    if (!over || over.tagName === 'CANVAS' || over.contains(el) || el.contains(over)) return true;
    return !!box && this.scroller(el).contains(over);
  }
  scroller(el) {
    for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
    return null;
  }
  list() {
    const top = [...document.querySelectorAll('dialog[open],[aria-modal=true]')].filter(d => d.getClientRects().length).at(-1) ?? document;
    const all = [...top.querySelectorAll(FOUND)],
      chosen = new Set(all.filter(e => e.type === 'radio' && e.checked).map(e => e.name)); // a row of choices is one thing: up and down lead to the chosen one
    return all.filter(el => !(el.type === 'radio' && !el.checked && chosen.has(el.name)) && this.open(el));
  }
  to(el) {
    el.focus({ preventScroll: true, focusVisible: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.been = [el, ...this.been.filter(e => e !== el && e.isConnected)].slice(0, 12);
  }
  /** Nothing in this screen has the focus yet: the last one that had it, or the first that is not a line to write in. */
  #settle(list = this.list()) {
    const el = this.been.find(e => list.includes(e)) ?? list.find(e => e.autofocus) ?? list.find(e => e.type !== 'text') ?? list[0];
    if (el) this.to(el);
    return el;
  }
  #step(way) {
    const now = document.activeElement, list = this.list();
    if (!list.includes(now)) return void this.#settle(list);
    if (slide(now, way, this.held)) return;
    const others = list.filter(e => e !== now && !e.contains(now)),
      i = nearest(now.getBoundingClientRect(), others.map(e => e.getBoundingClientRect()), way);
    if (i < 0) return;
    this.to(others[i]);
    this.moved?.();
  }
  /** The screen is left: a hidden button must not keep the focus, or Space would press it. */
  leave() {
    if (this.on) document.activeElement?.blur?.();
    this.on = false;
    this.look = 0; // the next screen is asked at once
  }
  update(dt) {
    const I = this.input, at = p => I.at(p), up = this.way ? 0.3 : 0.55;
    if (I.by !== 'pad') return;
    this.on = true;
    if ((this.look -= dt) < 0) {
      this.look = 0.25;
      const now = document.activeElement;
      if (!now || now === document.body || !this.open(now)) this.#settle();
    }
    const x = at('a0+') - at('a0-') + at('b15') - at('b14'), y = at('a1+') - at('a1-') + at('b13') - at('b12'),
      way = Math.max(Math.abs(x), Math.abs(y)) < up ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
    if (way !== this.way) (this.way = way), (this.wait = 0), (this.held = 0);
    if (way && (this.wait -= dt) <= 0) {
      this.wait = this.held++ ? NEXT : FIRST;
      this.#step(way);
    }
    const turn = at('a3+') - at('a3-');
    if (turn) this.scroller(document.activeElement ?? document.body)?.scrollBy(0, turn * 1100 * dt);
    if (I.pressed('b0')) this.press();
    else if (I.pressed('b1')) key('Escape');
    if (I.pressed() || way) dispatchEvent(new Event('padmove'));
  }
  press() {
    let el = document.activeElement;
    if (!el || el === document.body || !this.open(el)) el = this.#settle(); // the screen has only just opened
    if (!el) return;
    if (el.tagName === 'SELECT') {
      el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
      return void (send(el, 'input'), send(el, 'change'));
    }
    if (/^(range|text|number)$/.test(el.type)) return;
    this.chosen?.(el);
    el.click();
    this.look = 0; // perhaps another screen is open now
  }
}
