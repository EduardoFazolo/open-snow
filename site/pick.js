// Another mountain, chosen on the map itself: those that have a map at once, with their pictures, every other one as soon as somebody types. The page round the fast map (mountain.js) and the mountain
// seen from above in the game (src/ui/peaks.js) show the same thing; each says where a choice leads.
import ready from './ready.json';
import { Finder } from './find.js';
import { say } from './say.js';
import { far, high, land, make, SIGN } from './show.js';
import './pick.css';
const words = say.home,
  keyboard = matchMedia('(hover:hover) and (pointer:fine)'); // there one types at once; on glass the keys would only cover the mountain
let index = null; // the list of all mountains: fetched once, when somebody types
const everything = () => (index ??= fetch('/world/index.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))).catch(e => ((index = null), Promise.reject(e))));

export class Picker {
  finder = new Finder({ lands: {}, regions: [], resorts: [] }, ready);
  state = 'coming'; // of the long list
  /** here: the mountain one is on, id and name. way(m): the address of another. go(address, picture): one was chosen. back(): none was. */
  constructor({ here, name, way, go, back }) {
    Object.assign(this, { here, way, go, back });
    this.input = make('input', { type: 'search', enterKeyHint: 'search', placeholder: words.find, ariaLabel: words.find, autocapitalize: 'off', autocomplete: 'off', oninput: () => this.#show() });
    this.input.spellcheck = false;
    this.clear = make('button', { type: 'button', className: 'clear', innerHTML: SIGN.shut, ariaLabel: words.clear, onclick: () => ((this.input.value = ''), this.input.focus(), this.#show()) });
    this.list = make('div', { className: 'found' });
    this.form = make('form', { role: 'search', onsubmit: e => (e.preventDefault(), this.input.blur(), this.input.value.trim() && this.#links[0]?.click()) }, make('span', { innerHTML: SIGN.find }), this.input, this.clear);
    this.el = make('div', { className: 'pick' }, make('button', { type: 'button', className: 'home', onclick: () => back() }, make('span', { innerHTML: SIGN.back }), name), this.form, this.list);
    this.input.addEventListener('focus', () => this.#ask());
    this.el.addEventListener('keydown', e => this.#keys(e));
  }
  /** Shown anew. pad: he holds one, and it begins at the first mountain. */
  open(pad) {
    this.input.value = '';
    this.#show();
    if (pad) this.#links[0]?.focus({ preventScroll: true });
    else if (keyboard.matches) this.input.focus({ preventScroll: true });
  }
  get #links() {
    return [...this.list.querySelectorAll('a')];
  }
  async #ask() {
    if (this.state === 'here' || this.asking) return;
    this.asking = true;
    try {
      this.finder = new Finder(await everything(), ready);
      this.state = 'here';
    } catch {
      this.state = 'offline';
      setTimeout(() => this.input.value && this.#ask(), 3000);
    }
    this.asking = false;
    if (this.input.value) this.#show();
  }
  #show() {
    const text = this.input.value.trim();
    this.form.classList.toggle('typed', !!text);
    if (text) this.#ask();
    const hits = text ? this.finder.find(text, 12) : ready.filter(m => m.id !== this.here).map(m => ({ resort: { ...m, ready: m } })),
      some = hits.filter(h => h.resort.ready), none = hits.filter(h => !h.resort.ready), // prettier-ignore
      told = !text ? '' : this.state === 'offline' ? words.offline : this.state === 'coming' ? words.coming : hits.length ? '' : words.nothing(text);
    this.list.replaceChildren(
      ...some.map(h => this.#row(h)),
      ...(none.length ? [make('h2', { textContent: words.none }), ...none.map(h => this.#row(h))] : []),
      ...(told ? [make('p', { role: 'status', textContent: told })] : []),
    );
  }
  #row({ resort: r, why }) {
    const m = r.ready,
      where = m ? land(m.land) : [r.lands.length > 2 ? '' : r.region, r.lands.map(land).join(', ')].filter(Boolean).join(', '),
      what = make('span', {}, make('b', { textContent: r.name }), make('small', { textContent: [where, why && why !== r.name ? why : ''].filter(Boolean).join(' · ') }));
    if (!m) return make('div', { className: 'none' }, what);
    const img = make('img', { src: `/maps/${m.id}/card.webp`, alt: '', width: 960, height: 640, decoding: 'async' }),
      a = make('a', { href: this.way(m) }, img, what, make('span', { className: 'num' }, make('b', { textContent: far(m.long) }), high(m.top)));
    a.addEventListener('pointerdown', () => (a.href = this.way(m))); // the hour may have changed since
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // he wants it beside this one
      e.preventDefault();
      m.id === this.here ? this.back() : this.go(this.way(m), img);
    });
    return a;
  }
  /** Up, down and away. What is typed here is meant for nobody else: in the game the same keys turn the sky and ride. */
  #keys(e) {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') return e.preventDefault(), this.input.value ? this.clear.click() : this.back();
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], all = [this.input, ...this.#links]; // prettier-ignore
    if (!step) return;
    e.preventDefault();
    const to = all[Math.min(Math.max(all.indexOf(document.activeElement) + step, 0), all.length - 1)];
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: 'nearest' });
  }
}
