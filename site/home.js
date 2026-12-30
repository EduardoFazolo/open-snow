// What moves on the front page. All of it stands there without this (site/page.js): here the mountain behind it comes alive, the map can be tried, films and a map on somebody's page run while they are in sight.
import ready from './ready.json';
import { ask as list } from './search.js';
import { Behind } from './behind.js';
import { say } from './say.js';
import { MAP } from './address.js';
import { clock } from './hour.js';
import { high, long, make } from './show.js';
const $ = q => document.querySelector(q),
  $$ = q => [...document.querySelectorAll(q)],
  body = document.body,
  words = say.front,
  still = matchMedia('(prefers-reduced-motion:reduce)').matches,
  saves = !!navigator.connection?.saveData,
  wait = ms => new Promise(r => setTimeout(r, ms));

// ---- which piece of the page is looked at, and what the mountain behind it does there
const behind = new Behind(ready),
  steps = $$('.step'),
  PLACES = [['front', $('#hero')], ['map', $('#map')], ['end', $('#end')]], // prettier-ignore
  hero = $('#hero'),
  paper = $$('#ready,#free,#yours');
let asked = 0, was = 0, began = false; // prettier-ignore
function look() {
  asked = 0;
  const h = innerHeight, y = scrollY, on = r => r.top < h && r.bottom > 0, down = y >= was, // prettier-ignore
    places = PLACES.map(([name, el]) => [name, el.getBoundingClientRect()]),
    here = places.find(([, r]) => on(r)),
    next = here ?? (down ? places.find(([, r]) => r.top >= h) : places.findLast(([, r]) => r.bottom <= 0)) ?? places.at(-1);
  was = y;
  const line = 58, top = hero.getBoundingClientRect(); // prettier-ignore
  body.classList.toggle('past', top.bottom < h * 0.3);
  body.classList.toggle('at-end', places.at(-1)[1].top < h * 0.4); // there the name stands large again
  body.classList.toggle('on-paper', paper.some(p => { const r = p.getBoundingClientRect(); return r.top < line / 2 && r.bottom > line; })); // prettier-ignore
  if (y < h) behind.sink(Math.max(y, 0) * 0.42);
  else if (next[0] === 'end' && behind.sunk) behind.sink(0);
  if (!began) return;
  let step = null;
  if (next[0] === 'map') {
    const mid = steps.map(s => { const r = s.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - h * 0.55); }); // prettier-ignore
    step = steps[mid.indexOf(Math.min(...mid))].id;
    beside(step);
  }
  behind.go(next[0], step);
  behind.see(!!here);
}
const ask = () => (asked ||= requestAnimationFrame(look));
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', ask);
/** The mountain stands beside the words of its step. */
function beside(step) {
  const r = $(`#${step} .say`).getBoundingClientRect(), below = step === 'sun' || innerWidth <= 760 || innerWidth < innerHeight; // prettier-ignore
  behind.room = below ? { left: 0, right: 0, top: 60, bottom: Math.min($('#' + step).getBoundingClientRect().bottom - r.top + 16, innerHeight * 0.66) } : { left: r.right, right: 0, top: 40, bottom: 40 };
}
look();

// ---- opens in a second: another mountain on the spot, and how long that really took
$('#quick').addEventListener('click', async e => {
  const a = e.target.closest('a[data-id]');
  if (!a || behind.off || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (a.ariaCurrent) return;
  const now = $('#quick [aria-current]');
  now?.removeAttribute('aria-current');
  now?.querySelector('em')?.remove();
  a.ariaCurrent = 'true';
  a.classList.add('waits');
  const s = await behind.show(a.dataset.id);
  a.classList.remove('waits');
  if (!s) return;
  if (a.ariaCurrent) a.append(make('em', { textContent: `${s.toFixed(1)}\u00a0s` }));
});
const onwards = $('#runs .onward');
let map = null, shown = null; // prettier-ignore
behind.on('stands', m => {
  rest();
  onwards.href = `${MAP}?m=${behind.id}`;
  onwards.querySelector('span').textContent = behind.about?.name ?? '';
  if (m !== map) {
    map = m;
    shown = null;
    const [rise, set] = behind.light; // prettier-ignore
    Object.assign(hour, { min: Math.floor(rise * 2 - 1) / 2, max: Math.ceil(set * 2 + 1) / 2, step: 0.05 });
    const at = h => `${((h - hour.min) / (hour.max - hour.min)) * 100}%`;
    hour.style.setProperty('--rise', at(rise));
    hour.style.setProperty('--set', at(set));
    levels.forEach((b, i) => (b.hidden = !behind.about.km[i]));
    if (levels.some(b => b.ariaPressed === 'true')) only();
  }
  if (behind.scene !== 'map') return;
  if (behind.step === 'runs') m.about.runs && (shown ? m.light(shown) : tell(behind.best(m)));
  else m.light(null);
  if (behind.step === 'sun') sweep();
  else tellHour(behind.hour);
});
behind.on('off', () => body.classList.add('flat'));

// ---- sun and shade: the hour under the thumb. Once, when one comes there, the sun goes its way by itself, until somebody takes it
const hour = $('#hour'),
  clockAt = $('.day output');
let held = false, swept = false; // prettier-ignore
function tellHour(h) {
  hour.value = h;
  hour.setAttribute('aria-valuetext', (clockAt.textContent = clock(h)));
  const [rise, set] = behind.light;
  hour.classList.toggle('dark', h < rise || h > set);
}
function setHour(h) {
  behind.hour = h;
  tellHour(h);
  if (behind.map && behind.scene === 'map') behind.map.hour = h;
}
hour.addEventListener('input', () => ((held = true), setHour(+hour.value)));
hour.addEventListener('pointerdown', () => (held = true));
async function sweep() {
  if (swept || held || still) return tellHour(behind.hour);
  swept = true;
  const [rise, set] = behind.light, from = rise + 0.35, to = set - 0.35, LONG = 11000; // prettier-ignore
  setHour(from);
  await wait(900);
  let t = 0, then = performance.now(); // prettier-ignore
  while (!held && behind.scene === 'map' && behind.step === 'sun' && t < 1) {
    const now = await new Promise(requestAnimationFrame);
    t = Math.min(t + Math.min(now - then, 60) / LONG, 1);
    then = now;
    if (!behind.seen || held) continue;
    setHour(from + (to - from) * t * t * (3 - 2 * t));
  }
}
tellHour(15);

// ---- every run: a tap on the mountain says which one it is, the colours leave the others back
const card = $('#runs .run'),
  runs = $('#runs'),
  levels = $$('.levels button');
let hand = null; // the run under the pointer
function tell(r) {
  shown = r;
  map?.light(r); // the others keep their colours: it is about every run
  if (!r) return card.replaceChildren();
  const F = say.facts;
  card.replaceChildren(make('b', {}, make('i', { className: `dot ${r.level}`, title: say.colour[r.level] }), r.name || say.map.unnamed), make('div', {}, [[F.length, long(r.len)], [F.drop, high(r.drop)]].map(([k, v]) => make('span', {}, make('b', { textContent: v }), k)))); // prettier-ignore
}
runs.addEventListener('click', e => {
  if (e.target.closest('button,a') || !map || behind.scene !== 'map') return;
  const got = map.find(e.clientX, e.clientY);
  if (got) tell(got);
});
runs.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !map || behind.scene !== 'map') return;
  const got = e.target.closest('button,a') ? null : map.find(e.clientX, e.clientY);
  runs.style.setProperty('--hand', got ? 'pointer' : 'auto');
  if (got !== hand) map.light((hand = got) ?? shown);
});
function only() {
  const on = levels.filter(b => b.ariaPressed === 'true').map(b => b.dataset.level);
  $('.levels').classList.toggle('some', !!on.length);
  map?.only(on.length ? on : null);
}
for (const b of levels) b.addEventListener('click', () => ((b.ariaPressed = String(b.ariaPressed !== 'true')), only()));

// ---- films: only fetched when they are near, only running while they are seen. Without a film, or where nothing shall move, the picture stays
// Fetched whole: some browsers play a film only from a server that sends pieces of files, and where the page is put online (tools/publish.mjs) it does not.
async function bringFilm(v, name) {
  for (const k of ['webm', 'mp4']) {
    const r = v.canPlayType(`video/${k}`) && (await fetch(`/site/film/${name}.${k}`).catch(() => null));
    if (!r?.ok) continue;
    v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: `video/${k}` }));
    const good = new Promise(yes => ((v.onloadedmetadata = () => yes(true)), (v.onerror = () => yes(false))));
    if (v.near) v.play().catch(() => {});
    if (await good) return true;
    URL.revokeObjectURL(v.src);
  }
  return false;
}
const films = new IntersectionObserver(
  list => {
    for (const { target: f, isIntersecting: near } of list) {
      let v = f.querySelector('video');
      if (near && !v) {
        v = make('video', { muted: true, loop: true, playsInline: true, preload: 'auto', ariaHidden: 'true', tabIndex: -1 });
        v.addEventListener('playing', () => v.classList.add('on'), { once: true });
        f.append(v);
        bringFilm(v, f.dataset.film).then(there => there || (films.unobserve(f), v.remove())); // there is none yet
      }
      if (v) v.near = near;
      near ? v.play().catch(() => {}) : v?.pause();
    }
  },
  { rootMargin: '25% 0px' },
);
if (!still && !saves) $$('.film').forEach(f => films.observe(f));

// ---- lines to copy
for (const c of $$('.copy')) {
  const b = c.querySelector('button');
  b.addEventListener('click', async () => {
    const text = c.querySelector('code').textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return getSelection().selectAllChildren(c.querySelector('code')); // not allowed here: it is marked, one key copies it
    }
    b.textContent = words.copied;
    await wait(1600);
    b.textContent = words.copy;
  });
}

// ---- the map on somebody's page: a picture of it until it is seen, then the real one, as anybody would put it there (docs/MAP.md)
const site = $('.site'),
  place = site.querySelector('.place'),
  id = site.dataset.id,
  small = matchMedia('(pointer:coarse)').matches;
$('#yours .copy code').textContent = `<iframe src="${location.origin}${MAP}?m=${id}&embed" width="100%" height="560" style="border:0" allow="geolocation"></iframe>`;
function real(on) {
  const f = place.querySelector('iframe');
  if (!on) return void f?.remove();
  if (f) return;
  const frame = make('iframe', { src: `${MAP}?m=${id}&embed`, title: say.aboutOne(ready.find(m => m.id === id).name), onload: () => setTimeout(() => frame.classList.add('on'), 250) }); // prettier-ignore
  place.append(frame);
}
if (small || saves) {
  const b = make('button', { type: 'button', ariaLabel: say.map.map, onclick: () => (b.remove(), real(true)) });
  place.append(b);
} else new IntersectionObserver(l => real(l.at(-1).isIntersecting), { rootMargin: '-15% 0px' }).observe(place);

// ---- the picture one chose grows into the map's page
addEventListener('click', e => {
  const img = e.target.closest?.('.card,.row.has')?.querySelector('img');
  if (img) img.style.viewTransitionName = 'mountain';
});
addEventListener('pageshow', () => $$('.card img,.row img').forEach(i => (i.style.viewTransitionName = '')));

// ---- the first screen has the line for itself: the pictures below it and the list of all mountains come as soon as somebody moves, or the mountain lives
const HANDS = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'],
  rest = () => {
    for (const e of HANDS) removeEventListener(e, rest);
    document.documentElement.classList.remove('fresh');
    list();
  };
for (const e of HANDS) addEventListener(e, rest, { passive: true });
if (scrollY > 0) rest();

// ---- the living mountain begins when the page stands and the line is free
const begin = () => {
  (globalThis.requestIdleCallback ?? setTimeout)(() => ((began = true), look()), { timeout: 900 });
  setTimeout(rest, behind.calm ? 0 : 6000); // where none comes alive
};
document.readyState === 'complete' ? begin() : addEventListener('load', begin);
