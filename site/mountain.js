// The page round the map of one mountain: its name, a few true numbers, its runs by colour and by name, what one of them is like, the hour of the day, and the way into the game.
// On a computer it is a column at the left that can be put away; on a phone a sheet that is pulled up from below. Both are one and the same: a page that scrolls, with a free place before it (#free).
import ready from './ready.json';
import { plain, words as cut } from './words.js';
import { say } from './say.js';
import { GAME, HOME, MAP } from './address.js';
import { bar, count, far, high, LEVELS, long, make, SIGN } from './show.js';
import { open as still } from './still.js';
import { DayRing } from './hour.js';
const $ = q => document.querySelector(q),
  words = say.map,
  F = say.facts,
  body = document.body,
  q = new URLSearchParams(location.search),
  id = q.get('m') ?? ready[0]?.id,
  card = ready.find(m => m.id === id),
  inside = q.has('embed'), // on somebody else's page (docs/MAP.md): no way back, the words put away, and the wheel and one finger go on moving their page until the map is touched
  sheet = $('#sheet'),
  side = $('#side'),
  low = matchMedia('(max-width:760px),(max-aspect-ratio:1/1)'), // a sheet from below, else a column
  wait = ms => new Promise(r => setTimeout(r, ms)),
  { hypot, atan2, PI, round, max } = Math;
document.title = card ? `${card.name} · ${say.name}` : say.name;
if (card) $('meta[name=description]').content = say.aboutOne(card.name);
$('#back').append(make('span', { innerHTML: SIGN.back }), make('b', { textContent: words.back }));
$('#back').ariaLabel = words.back;
$('#back').href = HOME;
$('#put').textContent = words.hide;
$('#bring').append(make('strong', { textContent: card?.name ?? '' }), make('span', { textContent: words.show }));

// ---- the sheet: first what is known at once, then the runs
const four = rows => make('div', { className: 'four' }, rows.filter(([, v]) => v).map(([k, v]) => make('div', {}, make('b', { textContent: v }), k))),
  hour = () => (sky?.touched ? `&hour=${sky.hour}` : ''),
  ride = make('a', { className: 'go', textContent: words.ride }),
  input = make('input', { id: 'q', type: 'search', enterKeyHint: 'search', placeholder: words.find, ariaLabel: words.find, autocapitalize: 'off', autocomplete: 'off' }),
  clear = make('button', { type: 'button', id: 'clear', innerHTML: SIGN.shut, ariaLabel: say.home.clear }),
  toMap = make('button', { type: 'button', id: 'tomap', textContent: words.map }),
  list = make('div', { id: 'list' }),
  colours = make('div', { id: 'colours' }),
  all = make('section', { id: 'all' }),
  one = make('section', { id: 'one', hidden: true }),
  others = make('section', { id: 'others', hidden: true });
input.spellcheck = false;
let sky = null,
  map = null,
  about = null,
  only = [], // the colours chosen; none: all
  chosen = null,
  rows = [];
ride.addEventListener('pointerdown', () => (ride.href = `${GAME}?mountain=${id}${hour()}`));
if (card) {
  ride.href = `${GAME}?mountain=${id}`;
  all.append(
    make('header', {}, make('h1', {}, name()), card.play && ride, four([[F.top, high(card.top)], [F.base, high(card.base)], [F.lifts, count(card.lifts)], [F.runs, far(card.long)]])), // prettier-ignore
    make('div', { id: 'pick' }, bar(card.km), colours),
    make('form', { role: 'search' }, make('span', { innerHTML: SIGN.find }), input, clear, toMap),
    list,
    make('footer', {}, words.credit),
  );
  colours.append(...LEVELS.map((level, i) => card.km[i] > 0 && make('button', { type: 'button', ariaPressed: 'false', ariaLabel: `${say.colour[level]}, ${far(card.km[i])}`, onclick: e => paint(level, e.currentTarget) }, make('i', { className: `dot ${level}` }), far(card.km[i]))).filter(Boolean)); // prettier-ignore
  sheet.append(make('i', { id: 'grip' }), all, one, others);
  if (navigator.geolocation && matchMedia('(pointer:coarse)').matches) sheet.append(make('button', { type: 'button', id: 'me', innerHTML: SIGN.me, ariaLabel: words.me, onclick: me }));
} else {
  body.classList.add('none');
  sheet.append(make('section', { id: 'all' }, make('h1', { textContent: words.missing }), make('a', { className: 'go', href: HOME, textContent: words.back })));
}

// ---- the runs
function row(t) {
  const lift = !t.level;
  const b = make('button', { type: 'button', className: 'run' }, make('i', { className: lift ? 'dot lift' : `dot ${t.level}`, title: lift ? '' : say.colour[t.level] }), make('b', { textContent: t.name || words.unnamed }), make('span', { textContent: long(t.len) }), make('small', { textContent: `${lift ? '↑' : '↓'}\u202f${high(lift ? t.rise : t.drop)}` })); // prettier-ignore
  b.addEventListener('click', () => choose(t));
  b.addEventListener('pointerenter', e => e.pointerType === 'mouse' && map?.light?.(t));
  b.addEventListener('pointerleave', () => map?.light?.(null));
  return b;
}
/** Every word typed begins a word of the name; what is written the same way stands before what only holds it. */
function hits(things, text) {
  const asked = cut(text), whole = plain(text); // prettier-ignore
  return things
    .map(t => {
      const own = cut(t.name), at = asked.map(w => own.findIndex(o => o.startsWith(w))); // prettier-ignore
      return { t, s: at.every(i => i >= 0) ? at[0] : plain(t.name).includes(whole) ? 9 : -1 };
    })
    .filter(h => h.s >= 0)
    .sort((a, b) => a.s - b.s || b.t.len - a.t.len)
    .map(h => h.t);
}
function show() {
  const text = input.value.trim();
  form.classList.toggle('typed', !!text);
  if (!about) return;
  const named = about.runs.filter(r => r.name && (only.length ? only.includes(r.level) : text || r.level !== 'free')).sort((a, b) => b.len - a.len),
    runs = text ? hits(named, text) : named,
    lifts = text && !only.length ? hits(about.lifts.filter(l => l.name), text) : []; // prettier-ignore
  rows = [...runs, ...lifts].map(row);
  const out = rows.slice(0, runs.length);
  if (lifts.length) out.push(make('h2', { textContent: F.lifts }), ...rows.slice(runs.length));
  if (!rows.length) out.push(make('p', { id: 'told', role: 'status', textContent: words.nothing }));
  list.replaceChildren(...out);
}
function paint(level, button) {
  only = only.includes(level) ? only.filter(l => l !== level) : [...only, level];
  button.ariaPressed = String(only.includes(level));
  colours.classList.toggle('some', !!only.length);
  map?.only?.(only.length ? only : null);
  show();
}
const form = all.querySelector('form') ?? make('form');
form.addEventListener('submit', e => (e.preventDefault(), input.blur(), input.value.trim() && rows[0]?.click()));
input.addEventListener('input', show);
input.addEventListener('focus', () => low.matches && up(form));
clear.addEventListener('click', () => ((input.value = ''), input.focus(), show()));
toMap.addEventListener('click', () => down());
all.addEventListener('keydown', e => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; // prettier-ignore
  if (!step || !rows.length) return;
  const i = rows.indexOf(document.activeElement);
  if (i < 0 && document.activeElement !== input) return;
  e.preventDefault();
  i + step < 0 ? input.focus() : rows[Math.min(i + step, rows.length - 1)].focus();
});

// ---- one run
const near = (a, b) => hypot(a[0] - b[0], a[2] - b[2]),
  top = l => (l.pts[0][1] > l.pts.at(-1)[1] ? l.pts[0] : l.pts.at(-1));
/** How steep: all the way, and over the steepest hundred metres, in degrees. */
function steep(pts) {
  if (!(pts[0].length > 2)) return null;
  const go = [0];
  for (let i = 1; i < pts.length; i++) go.push(go.at(-1) + near(pts[i - 1], pts[i]));
  const deg = (h, w) => round((atan2(h, max(w, 1)) * 180) / PI);
  let most = 0;
  for (let i = 0, k = 0; i < pts.length; i++) {
    while (k < pts.length - 1 && go[k] - go[i] < 100) k++;
    if (go[k] - go[i] >= 80) most = max(most, deg(pts[i][1] - pts[k][1], go[k] - go[i]));
  }
  return { all: deg(pts[0][1] - pts.at(-1)[1], go.at(-1)), most, go };
}
/** The run from the side: how it falls, true to its own scale from left to right, its height raised a little. */
function side2(t, s) {
  const [a, b] = [max(...t.pts.map(p => p[1])), Math.min(...t.pts.map(p => p[1]))], L = s.go.at(-1) || 1, tall = 84, // prettier-ignore
    at = t.pts.map((p, i) => `${((s.go[i] / L) * 320).toFixed(1)} ${(4 + ((a - p[1]) / max(a - b, L * 0.12)) * (tall - 8)).toFixed(1)}`);
  return make('div', { className: 'fall' }, make('div', { innerHTML: `<svg viewBox="0 0 320 ${tall}" preserveAspectRatio="none" aria-hidden="true"><path class="under" d="M0 ${tall}L${at.join('L')}L320 ${tall}Z"/><path class="over" d="M${at.join('L')}"/></svg>` }), make('span', { textContent: high(t.pts[0][1]) }), make('span', { textContent: high(t.pts.at(-1)[1]) })); // prettier-ignore
}
/** Where the game sets him down: where the run begins to fall, looking down it. */
function start({ pts }) {
  let i = pts[0].length > 2 ? pts.findIndex((p, k) => pts[k + 1] && (p[1] - pts[k + 1][1]) / max(near(p, pts[k + 1]), 1) > 0.06) : 0;
  if (i < 0 || i > pts.length / 3) i = 0;
  const [a, b] = [pts[i], pts[Math.min(i + 1, pts.length - 1)]], z = a.length - 1; // prettier-ignore
  return `${round(a[0])},${round(a[z])},${round((atan2(b[0] - a[0], -(b[z] - a[z])) * 180) / PI)}`;
}
function tell(t) {
  const lift = !t.level, s = !lift && steep(t.pts), // prettier-ignore
    to = !lift && about.lifts.map(l => ({ l, far: near(top(l), t.pts[0]) })).sort((a, b) => a.far - b.far)[0],
    go = !lift && card.play && make('a', { className: 'go', href: `${GAME}?mountain=${id}&at=${start(t)}`, textContent: words.rideHere });
  if (go) go.addEventListener('pointerdown', () => (go.href = `${GAME}?mountain=${id}&at=${start(t)}${hour()}`));
  one.replaceChildren(
    make('button', { type: 'button', id: 'up', onclick: () => choose(null) }, make('span', { innerHTML: SIGN.back }), words.all),
    make('h2', { textContent: t.name || words.unnamed }),
    make('p', { className: 'kind' }, make('i', { className: lift ? 'dot lift' : `dot ${t.level}` }), lift ? (say.lifts[t.kind] ?? '') : say.colour[t.level]),
    four(lift ? [[F.length, long(t.len)], [F.rise, high(t.rise)], [F.seats, t.seats ? count(t.seats) : '']] : [[F.length, long(t.len)], [F.drop, high(t.drop)], [F.slope, s && `${s.all}°`], [F.steepest, s?.most > 0 && `${s.most}°`]]), // prettier-ignore
    ...[s && t.drop > 0 && side2(t, s), to && to.far < 400 && to.l.name && make('p', { className: 'to' }, `${words.lift} `, make('button', { type: 'button', textContent: to.l.name, onclick: () => choose(to.l) })), go].filter(Boolean),
  );
}
function choose(t, told) {
  if (t === chosen) return;
  if (!told) {
    if (!t && history.state?.run) return history.back();
    const u = new URL(location.href);
    t ? u.searchParams.set('run', t.name || `${t.level ? '' : 'lift '}${t.n}`) : u.searchParams.delete('run');
    history[t && !chosen ? 'pushState' : 'replaceState']({ run: !!t && (!chosen || history.state?.run) }, '', u);
  }
  if (t && !chosen) choose.at = side.scrollTop;
  chosen = t;
  if (t) tell(t);
  all.hidden = !!t;
  one.hidden = !t;
  measure();
  side.scrollTop = t ? 0 : low.matches ? 0 : (choose.at ?? 0);
  map?.light?.(null);
  map?.show(t);
  if (t && body.classList.contains('there')) reveal();
}
addEventListener('popstate', () => (other(!!history.state?.others, true), about && choose(asked(), true)));
const asked = () => { const r = new URLSearchParams(location.search).get('run'); return r === null ? null : (about.runs.find(t => t.name === r) ?? about.lifts.find(t => t.name === r) ?? about[r.startsWith('lift ') ? 'lifts' : 'runs'].find(t => String(t.n) === r.replace('lift ', '')) ?? null); }; // prettier-ignore

// ---- another mountain: its name is the way to it, the map stays where it is until one is chosen
function name() {
  const parts = card.name.split(' '), last = parts.pop(); // the sign never stands alone in a line of its own
  return make('button', { type: 'button', id: 'name', title: words.change, ariaLabel: `${card.name}, ${words.change}`, onclick: () => other(true) }, parts.map(w => w + ' ').join(''), make('span', {}, last, make('i', { innerHTML: SIGN.down })));
}
let picking = null;
/** told: the way back of the browser has said so already. */
async function other(on, told) {
  if (!card || on === !others.hidden) return;
  if (!on && !told) return history.back();
  if (on) {
    const { Picker } = await (picking ??= import('./pick.js')).catch(() => ((picking = null), {}));
    if (!Picker) return (location.href = HOME);
    if (!others.hidden) return;
    other.list ??= new Picker({ here: id, name: card.name, way: m => `${MAP}?m=${m.id}${hour()}`, back: () => other(false), go: leave });
    others.replaceChildren(other.list.el);
    if (!told) history.pushState({ others: true }, '');
  }
  others.hidden = !on;
  all.hidden = on || !!chosen;
  body.classList.toggle('picking', on); // one way back is enough
  measure();
  side.scrollTop = 0;
  if (on) other.list.open();
  else $('#name')?.focus({ preventScroll: true });
}
/** The picture that was chosen grows into the next map (home.js does the same). The new mountain takes the place this list had in the browser's memory, so one step back leads to this one. */
function leave(href, img) {
  poster.remove();
  img.style.viewTransitionName = 'mountain';
  history.state?.others ? location.replace(href) : (location.href = href);
}
addEventListener('pageshow', e => {
  if (e.persisted) other(false, true);
  else if (history.state?.others) history.replaceState(null, '');
});

// ---- the sheet and the free place before it
function measure() {
  const h = (!others.hidden ? others : !one.hidden ? one : (all.querySelector('header') ?? all)).getBoundingClientRect().height;
  body.style.setProperty('--low', `${Math.ceil(Math.min(h, innerHeight * 0.62))}px`);
}
new ResizeObserver(measure).observe(sheet);
const smooth = () => (matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth');
function up(to) {
  side.scrollTo({ top: side.scrollTop + to.getBoundingClientRect().top - 8, behavior: smooth() });
}
function down() {
  input.blur();
  side.scrollTo({ top: 0, behavior: smooth() });
}
side.addEventListener('scroll', () => body.classList.toggle('up', side.scrollTop > innerHeight * 0.3), { passive: true });
$('#grip')?.addEventListener('click', () => (side.scrollTop > 40 ? down() : up(all.hidden ? sheet : all.querySelector('#pick'))));
others.addEventListener('focusin', e => e.target.type === 'search' && low.matches && matchMedia('(pointer:coarse)').matches && up(others)); // the keys of a phone lie over the lower half
const room = () => (inside && body.classList.contains('away') ? { left: 0, right: 0, top: 84, bottom: 40 } : low.matches ? { left: 0, right: 0, top: 70, bottom: innerHeight - Math.max(sheet.getBoundingClientRect().top, innerHeight * 0.35) } : { left: body.classList.contains('away') ? 0 : sheet.getBoundingClientRect().right, right: 0, top: 40, bottom: 40 });
function away(on) {
  body.classList.toggle('away', on);
  side.inert = on;
  map?.beside?.();
}
$('#put').addEventListener('click', () => (away(true), $('#bring').focus({ preventScroll: true })));
$('#bring').addEventListener('click', () => away(false));
low.addEventListener('change', () => away(inside));
if (inside && card) {
  away(true);
  body.append(make('a', { id: 'by', href: HOME, textContent: say.name }));
  const hold = on => body.classList.toggle('held', on); // a map nobody has touched yet is a picture: their page scrolls over it
  addEventListener('pointerup', e => e.target.closest('a') || hold(true));
  addEventListener('blur', () => hold(false));
  document.addEventListener('pointerleave', e => e.pointerType === 'mouse' && hold(false));
}
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') input.value && document.activeElement === input ? clear.click() : chosen ? choose(null) : others.hidden ? document.activeElement?.blur() : other(false);
  else if (e.key === '/' && document.activeElement !== input && !chosen && others.hidden) e.preventDefault(), away(false), input.focus();
});

// ---- where the visitor stands (phones): asked for only when they want to know, and forgotten with the page
let watch = 0,
  quiet = 0,
  go = false;
/** From longitude and latitude to metres on this map (globe in tools/map/about.py). */
const place = ({ longitude, latitude }) => {
  const { at, x, z } = about.globe, u = longitude - at[0], v = latitude - at[1]; // prettier-ignore
  return [x, z].map(c => c[0] + c[1] * u + c[2] * v + c[3] * u * u + c[4] * u * v + c[5] * v * v);
};
function tellMe(text) {
  $('#note').textContent = text;
  clearTimeout(quiet);
  quiet = setTimeout(() => lost || ($('#note').textContent = ''), 3500);
}
function me() {
  if (!about?.globe || !map?.here) return;
  go = true;
  reveal();
  if (watch) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(
    ({ coords }) => {
      const [x, z] = place(coords), [a, b, c, d] = about.box, off = hypot(max(a - x, 0, x - c), max(b - z, 0, z - d)); // prettier-ignore
      if (off) {
        // Far from the mountain that sum is worth nothing: along the globe then.
        const [u, v] = [coords.longitude - about.globe.at[0], coords.latitude - about.globe.at[1]].map(w => (w * PI) / 180), l = (about.globe.at[1] * PI) / 180, k = Math.sin(v / 2) ** 2 + Math.cos(l) * Math.cos(l + v) * Math.sin(u / 2) ** 2; // prettier-ignore
        navigator.geolocation.clearWatch(watch);
        watch = 0;
        map.here(null);
        return tellMe(words.far(count(max(round(12742 * Math.asin(Math.sqrt(k))), 1))));
      }
      map.here({ x, z, r: coords.accuracy });
      if (go) map.fly({ x, z, d: 2600 });
      go = false;
    },
    () => tellMe(words.lost),
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
  );
}
// Nobody looks: the phone need not look for its place either.
document.addEventListener('visibilitychange', () => {
  if (!watch) return;
  if (document.hidden) navigator.geolocation.clearWatch(watch);
  else me(), (go = false);
});

// ---- the map: a small picture at once (map.html), the living one in its place as soon as nothing is missing in it; a large picture where that one cannot run
const poster = $('#poster'),
  early = window.early ?? {}; // what map.html has asked for before any program was there
function reveal() {
  if (body.classList.contains('living')) return;
  body.classList.add('living');
  map?.start?.();
  setTimeout(() => (poster.remove(), (picking ??= import('./pick.js').catch(() => (picking = null)))), 1000);
}
function hear(m) {
  m.on('pick', t => (t || chosen) && choose(t));
  if (only.length) m.only?.(only);
  window.living = map = m; // for the checks
  if (chosen) m.show(chosen);
}
/** A clean sheet after a phone took the graphics chip away. A page that lies behind another one waits until somebody looks at it. */
async function cleanSheet() {
  $('#map').replaceWith($('#map').cloneNode());
  if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
}
async function alive(view, more = 5) {
  const { open } = await import('./map/map.js'),
    m = await open($('#map'), id, { hour: sky.hour, about: told, first: view ? null : early.first, room, view, veiled: true }).catch(async e => {
      if (e.reason !== 'lost' || !more) throw e;
      early.first = null;
      await cleanSheet();
      await alive(view, more - 1);
    });
  if (!m) return;
  early.first = null;
  hear(m);
  // Whoever takes hold of the mountain, or asks for a run, gets the living one as far as it has come: it grows sharper under the hand.
  m.on('seen', () => {
    body.classList.add('there');
    for (const e of ['pointerdown', 'wheel']) $('#map').addEventListener(e, reveal, { once: true, passive: true });
    if (chosen) reveal();
  });
  m.on('ready', reveal);
  // A phone may take the graphics chip away from a page that lies behind another one: then the map is made anew, where it was.
  m.on('lost', async () => {
    const at = { ...m.eye.goal };
    m.close();
    await cleanSheet();
    alive(at).catch(flat);
  });
}
/** The mountain as one large picture. */
async function flat() {
  const paper = async () => { const m = await still($('#still'), id, { about: await told, room }); map?.close(); hear(m); }; // prettier-ignore
  await paper().catch(() => {});
  body.classList.add('flat');
  poster.remove();
  matchMedia('(orientation:portrait)').addEventListener('change', () => paper().catch(() => {}));
}
let known, lost = 0; // prettier-ignore
const told = new Promise(r => (known = r)),
  offline = async k => {
    lost++;
    $('#note').textContent = words.offline;
    await Promise.race([wait(Math.min(1500 * 2 ** k, 20000)), new Promise(r => addEventListener('online', r, { once: true }))]);
    lost--;
    setTimeout(() => lost || ($('#note').textContent = ''), 600); // two ask at once: the words stay until nobody waits any more, or they blink
  };
async function open() {
  sky = new DayRing($('#sky'), { about: card, hour: +(q.get('hour') ?? card?.hour ?? 15), set: h => { if (map) map.hour = h; } }); // prettier-ignore
  measure();
  const map3d = (async () => {
    if (q.has('still')) return flat();
    for (let k = 0; ; k++) {
      try {
        return await alive();
      } catch (e) {
        if (e.reason === 'graphics' || e.reason === 'lost' || k > 4) return console.warn('the living map does not run here, a picture stands for it', e), flat();
        early.first = null;
        await offline(k);
      }
    }
  })();
  for (let k = 0; !about; k++) {
    try {
      const r = await (early.about ?? fetch(`/maps/${id}/map.json`));
      if (!r.ok) throw new Error(r.status);
      about = await r.json();
    } catch {
      early.about = null;
      await offline(k);
    }
  }
  known(about);
  show();
  const first = asked();
  if (first) choose(first, true);
  await map3d;
}
if (card) open();
