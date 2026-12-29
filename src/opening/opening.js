// The loading screen: the sun rises over the slope (worker.js, beside the main thread, so it never stands still) while the parts of the start go by. This file is the first thing the
// page runs and needs nothing of the game. On the test pages (?test) there is no picture, only the word.
const note = globalThis.document?.getElementById?.('load') ?? null, // not there in tests and on the test pages
  PARTS = { maps: [0, 0.38, 1700], world: [0.38, 0.6, 1500], snow: [0.6, 0.93, 2600], calm: [0.93, 0.99, 500] }, // from, to, and how long it takes the first time, in ms
  KEY = 'open-snow.opening';
let worker = null, part = null, since = 0, took = {}, got = 0, full = 0, told = 0;
try {
  took = JSON.parse(localStorage.getItem(KEY)) ?? {};
} catch {} // a private window

/** The start has come this far: 'maps', 'world', 'snow', 'calm'. */
export function step(name) {
  const now = performance.now();
  if (part) took[part] = Math.round(now - since);
  (part = name), (since = now);
  const [from, to, first] = PARTS[name];
  worker?.postMessage({ part: [from, to, took[name] ?? first] });
}

/** Bytes of the maps came in; all: how long a file is that has just begun. */
export function came(bytes, all = 0) {
  (got += bytes), (full += all);
  const now = performance.now();
  if (!worker || now - told < 120) return;
  told = now;
  worker.postMessage({ share: PARTS.maps[1] * 0.96 * Math.min(got / Math.max(full, took.bytes ?? 3e8), 1) });
}

/** Nothing comes through any more, or it does again. */
export const stuck = yes => ((down = yes), say());
let down = false, usual = 'An Open Source snow resort experience';
const say = () => note && (note.querySelector('i').textContent = down ? 'Waiting for the connection. Still trying.' : usual);

/** Nothing more comes: the picture stands still, and this is why. */
export function stop(why) {
  if (!note) return;
  const p = Object.assign(document.createElement('p'), { textContent: why }), box = document.createElement('div');
  box.append(p);
  worker?.postMessage({ stop: true });
  note.classList.remove('over');
  note.replaceChildren(box);
  Object.assign(note.style, { opacity: 1, pointerEvents: '' });
}

/** The graphics chip was taken away: nothing is drawn any more, and only a new page gets it back. Once by itself, then he is told. */
export function lost(store = globalThis.sessionStorage) {
  try {
    const last = +store.getItem(KEY + '.lost');
    store.setItem(KEY + '.lost', Date.now());
    if (!(Date.now() - last < 600000)) return location.reload();
  } catch {}
  stop('The graphics chip stopped. Reload to try again.');
}

/** The word stands where the title will have it. */
export function fit(title) {
  const h = note?.querySelector('h1'), b = title.getBoundingClientRect();
  if (!h || !b.height) return;
  const box = h.parentNode.getBoundingClientRect(); // offsets: where it stands without having been moved
  h.style.transform = `translate(${b.left - box.left - h.offsetLeft}px,${b.top - box.top - h.offsetTop}px)`;
}

/** The mountain is there: the sun comes out, and the picture lets go. */
export function end() {
  if (!note) return;
  if (part) took[part] = Math.round(performance.now() - since);
  took.bytes = got;
  try {
    localStorage.setItem(KEY, JSON.stringify(took));
  } catch {}
  part = null;
  worker?.postMessage({ over: true });
  note.classList.add('over');
  Object.assign(note.style, { opacity: 0, pointerEvents: 'none' });
  setTimeout(() => (worker?.postMessage({ stop: true }), (worker = null), note.replaceChildren()), 2600);
}

if (note && !new URLSearchParams(location.search).has('test') && globalThis.Worker && HTMLCanvasElement.prototype.transferControlToOffscreen) {
  const [picture, words] = note.querySelectorAll('canvas'),
    measure = () => {
      const r = words.getBoundingClientRect(), scale = Math.min(devicePixelRatio, 2), k = Math.min(scale, 2560 / innerWidth);
      worker?.postMessage({ size: { w: Math.round(innerWidth * k), h: Math.round(innerHeight * k), wide: r.width, high: r.height, scale } });
    };
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = () => note.classList.add('seen');
  worker.onerror = e => console.warn('No opening picture:', e.message);
  const a = picture.transferControlToOffscreen(), b = words.transferControlToOffscreen();
  worker.postMessage({ canvas: a, words: b, base: new URL('/opening/', location.href).href }, [a, b]);
  measure();
  addEventListener('resize', measure);
  addEventListener('pointermove', e => worker?.postMessage({ mouse: [e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5] }), { passive: true });
  step('maps');
  if (!took.bytes) setTimeout(() => part && ((usual = 'First visit takes longer.'), say()), 6000); // whoever has been here before knows how long it takes
}
