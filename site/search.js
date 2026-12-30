// The search of the front page: every resort of the world, in any spelling. The mountains that are ready are found at once; the list of all others (173 KB packed) comes behind the page, and whoever is quicker than the line still finds the ready ones.
// The line one types on glides from wherever it stood to the top of the screen, the results come under it, the rest of the page steps back. With keys: any letter or / begins, arrows and Enter choose, Escape goes back.
import ready from './ready.json';
import { Finder, nearest } from './find.js';
import { say } from './say.js';
import { MAP } from './address.js';
import { bar, count, far, high, land, make } from './show.js';
const $ = q => document.querySelector(q),
  words = say.home,
  body = document.body,
  [input, list, form, shut, seek] = ['#q', '#list', '#find form', '#shut', '#seek'].map($),
  others = [...document.querySelectorAll('#bar,#hero .say,main>section:not(#hero),footer')],
  still = matchMedia('(prefers-reduced-motion:reduce)'),
  way = m => `${MAP}?m=${m.id}`,
  wait = ms => new Promise(r => setTimeout(r, ms));

// ---- the list of all mountains
let finder = new Finder({ lands: {}, regions: [], resorts: [] }, ready),
  state = 'coming';
async function fetchAll() {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch('/world/index.json');
      if (!r.ok) throw new Error(r.status);
      finder = new Finder(await r.json(), ready);
      state = 'here';
      return show();
    } catch {
      state = 'offline';
      show();
      await Promise.race([wait(Math.min(1500 * 2 ** k, 20000)), new Promise(r => addEventListener('online', r, { once: true }))]);
    }
  }
}
let asked = false;
/** Fetches it: when the search opens, or when the first screen has all it needs (home.js). */
export const ask = () => asked || ((asked = true), fetchAll());

// ---- searching
let on = false,
  rows = [], // { el, go, resort }
  at = -1,
  opened = null;
const pressed = e => e.metaKey || e.ctrlKey || e.altKey;
/** Where the line stands on the page, or the small one above when that has gone. */
const place = () => { const r = form.getBoundingClientRect(); return r.bottom > 0 || on ? r : seek.getBoundingClientRect(); }, // prettier-ignore
  glide = from => {
    const to = place();
    if (!still.matches) form.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.16,1,.3,1)' });
  };
/** The line glides up from where it stood, the results come under it. */
function open(push = true) {
  if (on) return;
  ask();
  const from = place();
  on = true;
  body.classList.add('finding');
  for (const o of others) o.inert = true;
  dispatchEvent(new Event('finding'));
  input.ariaExpanded = 'true';
  glide(from);
  if (push) history.pushState({ finding: true }, ''); // the way back of a phone closes it
  show();
}
function close(told) {
  if (!on) return;
  if (!told && history.state?.finding) return history.back();
  const from = place();
  on = false;
  input.value = '';
  opened = null;
  input.blur();
  body.classList.remove('finding');
  for (const o of others) o.inert = false;
  dispatchEvent(new Event('finding'));
  input.ariaExpanded = 'false';
  if (scrollY < innerHeight) glide(from);
}
addEventListener('popstate', () => close(true));
const where = r => [r.lands.length > 2 ? '' : r.region, r.lands.map(land).join(', ')].filter(Boolean).join(', ');
function row({ resort: r, why }, i) {
  const m = r.ready,
    n = m ?? r, // the map's own numbers where there is one: the card says the same
    said = [m ? land(m.land) : where(r), why && why !== r.name ? why : ''].filter(Boolean).join(' · '),
    num = make('span', { className: 'num' }, make('b', { textContent: n.long ? far(n.long) : '' }), high(n.top)),
    what = make('span', {}, make('b', { textContent: r.name }), make('small', { textContent: said })),
    el = m
      ? make('a', { className: 'row has', href: way(m) }, make('img', { src: `/maps/${m.id}/card.webp`, alt: '', loading: 'lazy' }), what, num)
      : make('button', { type: 'button', className: 'row' }, what, num);
  el.id = 'o' + i;
  el.setAttribute('role', 'option');
  el.style.setProperty('--i', Math.min(i, 12));
  el.tabIndex = -1;
  return { el, resort: r, go: () => (m ? (location.href = way(m)) : unfold(r)) };
}
/** What is known of a mountain without a map. */
function facts(r) {
  const F = say.facts, next = nearest(r, ready)[0]; // prettier-ignore
  return make('div', { className: 'facts' },
    make('div', { className: 'four' }, [[F.top, high(r.top)], [F.base, high(r.base)], [F.lifts, count(r.lifts)], [F.runs, far(r.long)]].map(([k, v]) => make('div', {}, make('b', { textContent: v }), k))),
    r.km.some(k => k) && bar(r.km),
    r.up && make('p', {}, `${words.part} `, make('button', { type: 'button', textContent: r.up.name, onclick: () => ((input.value = r.up.name), (opened = r.up), show()) })),
    next && next.far < 1500 && make('p', {}, `${words.nearest} `, make('a', { href: way(next), textContent: next.name }), `, ${words.away(count(Math.max(1, next.far)))}`)); // prettier-ignore
}
function unfold(r) {
  opened = opened === r ? null : r;
  for (const x of rows) {
    const mine = x.resort === opened;
    x.el.classList.toggle('open', mine);
    x.el.ariaExpanded = x.resort.ready ? null : String(mine);
    if (x.facts) x.facts.remove(), (x.facts = null);
    if (mine) x.el.after((x.facts = facts(r))), requestAnimationFrame(() => x.facts?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
}
function point(i, follow) {
  if (rows[at]) rows[at].el.classList.remove('at'), (rows[at].el.ariaSelected = 'false');
  at = rows.length ? (i + rows.length) % rows.length : -1;
  const r = rows[at];
  if (!r) return input.removeAttribute('aria-activedescendant');
  r.el.classList.add('at');
  r.el.ariaSelected = 'true';
  input.setAttribute('aria-activedescendant', r.el.id);
  if (follow) r.el.scrollIntoView({ block: 'nearest' });
}
function show() {
  if (!on) return;
  const text = input.value.trim(),
    hits = text ? finder.find(text, 30) : finder.known(ready.length + 9),
    open = hits.filter(h => h.resort.ready), rest = hits.filter(h => !h.resort.ready), out = []; // prettier-ignore
  shut.ariaLabel = text ? words.clear : words.close;
  rows = [];
  const part = (title, some) => {
    if (!some.length) return;
    out.push(make('h2', { textContent: title }));
    for (const h of some) rows.push(row(h, rows.length)), out.push(rows.at(-1).el);
  };
  part(words.open, open);
  part(text ? words.none : words.known, rest);
  const told = state === 'offline' ? words.offline : state === 'coming' ? words.coming : text && !hits.length ? words.nothing(text) : '';
  if (told) out.push(make('p', { id: 'told', role: 'status', textContent: told }));
  list.replaceChildren(...out);
  list.scrollTop = 0;
  point(0);
  if (opened && rows.some(x => x.resort === opened)) {
    const r = opened;
    opened = null;
    unfold(r);
  } else opened = null;
  history.replaceState(history.state, '', text ? `?q=${encodeURIComponent(text)}` : location.pathname);
}
input.addEventListener('focus', () => open());
form.addEventListener('click', e => e.target.closest('#shut') || input.focus());
seek.addEventListener('click', () => (open(), input.focus({ preventScroll: true })));
input.addEventListener('input', () => (open(), (opened = null), show()));
form.addEventListener('submit', e => {
  e.preventDefault();
  if (!rows[at]) return;
  input.blur(); // the keys of a phone make room
  rows[at].go();
});
shut.addEventListener('click', () => {
  if (!input.value) return close();
  input.value = '';
  input.focus();
  show();
});
list.addEventListener('click', e => {
  const r = rows.find(x => x.el === e.target.closest('.row'));
  if (r && !r.resort.ready) r.go();
});
list.addEventListener('pointermove', e => {
  const i = e.pointerType === 'mouse' ? rows.findIndex(x => x.el === e.target.closest('.row')) : -1;
  if (i >= 0 && i !== at) point(i);
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && on) e.preventDefault(), input.value ? ((input.value = ''), show()) : close();
  else if (on && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) e.preventDefault(), point(at + (e.key === 'ArrowDown' ? 1 : -1), true);
  else if (!on && !pressed(e) && !e.target.closest?.('input,textarea') && (e.key === '/' || /^[\p{L}\p{N}]$/u.test(e.key))) {
    if (e.key === '/') e.preventDefault();
    input.focus({ preventScroll: true }); // whoever simply begins to type is searching
  }
});
// The keys of a phone lie over the page: the list ends above them.
visualViewport?.addEventListener('resize', () => list.style.setProperty('--keys', `${Math.max(0, innerHeight - visualViewport.height)}px`));
const q = new URLSearchParams(location.search).get('q');
if (q) {
  input.value = q;
  open(false);
}
