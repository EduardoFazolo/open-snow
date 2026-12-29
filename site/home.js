// The front page. The mountains that are ready stand in the page at once; the list of all others (173 KB packed) comes behind them, and whoever is quicker than the line still finds the ready ones.
import ready from './ready.json';
import { Finder, nearest } from './find.js';
import { say } from './say.js';
import { bar, count, far, high, land, make, SIGN } from './show.js';
const $ = q => document.querySelector(q),
  words = say.home,
  body = document.body,
  [input, list, form, shut] = ['#q', '#list', 'form', '#shut'].map($),
  still = matchMedia('(prefers-reduced-motion:reduce)'),
  way = m => `/map.html?m=${m.id}`,
  wait = ms => new Promise(r => setTimeout(r, ms));

// ---- the page as it stands
input.placeholder = input.ariaLabel = words.find;
shut.innerHTML = SIGN.shut;
shut.ariaLabel = words.close;
$('#ready ul').append(
  ...ready.map((m, i) =>
    make('li', { style: `--i:${i}` }, make('a', { className: 'card', href: way(m) },
      make('img', { src: `/maps/${m.id}/card.webp`, alt: '', width: 960, height: 640, loading: i > 2 ? 'lazy' : 'eager', decoding: 'async' }),
      make('div', {}, make('b', { textContent: m.name }), make('small', { textContent: `${land(m.land)}, ${high(m.top)}, ${far(m.long)}` }))))), // prettier-ignore
);
$('footer').append(make('span', { textContent: words.credit }), make('a', { href: 'https://github.com/EduardoFazolo/open-snow', textContent: words.code }));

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
const ask = () => asked || ((asked = true), fetchAll());
addEventListener('load', () => (globalThis.requestIdleCallback ?? setTimeout)(ask, { timeout: 1200 }));

// ---- searching
let on = false,
  rows = [], // { el, go, resort }
  at = -1,
  opened = null;
const pressed = e => e.metaKey || e.ctrlKey || e.altKey;
/** The line glides up from where it stood, the results come under it. */
function open(push = true) {
  if (on) return;
  ask();
  const from = form.getBoundingClientRect();
  on = true;
  body.classList.add('finding');
  input.ariaExpanded = 'true';
  const to = form.getBoundingClientRect();
  if (!still.matches) form.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.16,1,.3,1)' });
  if (push) history.pushState({ finding: true }, ''); // the way back of a phone closes it
  show();
}
function close(told) {
  if (!on) return;
  if (!told && history.state?.finding) return history.back();
  const from = form.getBoundingClientRect();
  on = false;
  input.value = '';
  opened = null;
  input.blur();
  body.classList.remove('finding');
  input.ariaExpanded = 'false';
  const to = form.getBoundingClientRect();
  if (!still.matches) form.animate([{ transform: `translate(${from.left - to.left}px,${from.top - to.top}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.16,1,.3,1)' });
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
  else if (!on && !pressed(e) && document.activeElement !== input && (e.key === '/' || /^[\p{L}\p{N}]$/u.test(e.key))) {
    if (e.key === '/') e.preventDefault();
    input.focus(); // whoever simply begins to type is searching
  }
});
// The keys of a phone lie over the page: the list ends above them.
visualViewport?.addEventListener('resize', () => list.style.setProperty('--keys', `${Math.max(0, innerHeight - visualViewport.height)}px`));

// ---- the picture behind: one ready mountain after the other, each fetched only when its turn comes
const back = $('#back');
async function next(i) {
  await wait(11000);
  if (ready.length < 2 || still.matches || navigator.connection?.saveData) return;
  if (on || document.hidden || scrollY > innerHeight / 2) return next(i);
  const m = ready[i % ready.length],
    old = back.querySelector('picture'),
    pic = make('picture', {}, make('source', { srcset: `/maps/${m.id}/tall.webp`, media: '(max-aspect-ratio:1/1)' }), make('img', { src: `/maps/${m.id}/wide.webp`, alt: '' })),
    img = pic.querySelector('img');
  back.append(pic);
  try {
    await img.decode();
    img.classList.add('on');
    await wait(1700);
    old.remove();
  } catch {
    pic.remove(); // not here, or no line: the old one stays
  }
  next(i + 1);
}
next(1);

// ---- the card one chose grows into the map's page
addEventListener('click', e => {
  const img = e.target.closest?.('.card,.row.has')?.querySelector('img');
  if (img) img.style.viewTransitionName = 'mountain';
});
addEventListener('pageshow', () => document.querySelectorAll('.card img,.row img').forEach(i => (i.style.viewTransitionName = '')));

const q = new URLSearchParams(location.search).get('q');
if (q) {
  input.value = q;
  open(false);
}
