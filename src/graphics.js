// How much the picture may cost: the levels from "low" to "ultra", the single choices they are made of, and the automatic. "ultra" is the full picture and the measure for all others.
// Nothing in here knows the game. Whoever draws something asks `graphics.get('trees')` or listens with `graphics.on('trees', fn)`; what has to be known while the files
// are loading (how large maps are kept) is `maps`, a plain number that never changes afterwards.
import { settings } from './settings.js';
import { page } from './ui/pages.js';
import { slim } from './slim.js';

export const ORDER = ['low', 'medium', 'high', 'ultra'];
/** What each level is made of. Every value is one of the steps in `ROWS` below. */
export const LEVELS = {
  low: { sharp: 'low', limit: 0, shadows: 'low', trees: 'low', ground: 'low', clouds: 'low', powder: 'low', people: 'low', maps: 'low' },
  medium: { sharp: 'medium', limit: 0, shadows: 'medium', trees: 'medium', ground: 'medium', clouds: 'medium', powder: 'medium', people: 'medium', maps: 'medium' },
  high: { sharp: 'high', limit: 0, shadows: 'ultra', trees: 'high', ground: 'high', clouds: 'medium', powder: 'ultra', people: 'ultra', maps: 'ultra' },
  ultra: { sharp: 'ultra', limit: 0, shadows: 'ultra', trees: 'ultra', ground: 'ultra', clouds: 'ultra', powder: 'ultra', people: 'ultra', maps: 'ultra' },
};
/** Sharpness. canvas: dots of the finished picture to one of the page's points, at most; smooth: of the smoothing before it; most: dots it may have in all, whatever the screen;
    steps: shares of it the scene itself is drawn at (more than 0.6 shows nothing more, and the smoothing takes longer: see `kinds` in src/smooth.js), he begins with number `first`, and the frame rate moves him from one to the next. Never exactly a half where it can be helped: then every point stands on the
    same corner of its two by two dots, row after row, and what the smoothing cannot settle shows as a mesh. */
export const SHARP = {
  low: { canvas: 1, smooth: 1, most: 1.7e6, steps: [0.5, 0.56, 0.6], first: 1 },
  medium: { canvas: 1.5, smooth: 1.2, most: 3.7e6, steps: [0.5, 0.56, 0.6], first: 1 },
  high: { canvas: 2, smooth: 1.6, most: 8.3e6, steps: [0.53, 0.56, 0.6], first: 1 },
  ultra: { canvas: 2, smooth: 2, most: Infinity, steps: [0.53, 0.56, 0.6], first: 1 },
};
const q = new URLSearchParams(globalThis.location?.search ?? ''),
  asked = q.get('level') === 'least'; // ?level=least: on a computer too, for the checks
/** The browser inside a headset (a Quest says "X11; Linux" and that it is no phone, and has the chip of one). */
export const worn = !!globalThis.document && /OculusBrowser|\bQuest\b|PicoBrowser|\bPico\b|Wolvic/.test(navigator.userAgent);
/** A phone, a tablet or a headset by itself: little memory, a small chip. */
export const handheld = !!globalThis.document && (worn || (navigator.userAgentData?.mobile ?? (/Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1))));
// Three dots of its screen lie in one point of the page: with a single one of ours in their place he would be made of small squares.
if (handheld) Object.assign(SHARP.low, { canvas: 2, smooth: 2 }), Object.assign(SHARP.medium, { canvas: 2, smooth: 2 });
if (worn) SHARP.low.most = 0.75e6; // of one eye, and there are two of them
// A headset by itself has the chip and the page of a phone, and two eyes: one level more, below Low. Nobody else has it.
if (worn || asked) {
  LEVELS.least = { sharp: 'least', limit: 0, shadows: 'low', trees: 'least', ground: 'least', clouds: 'low', powder: 'low', people: 'least', maps: 'low' };
  SHARP.least = { ...SHARP.low, most: worn ? 0.6e6 : 1.8e6, steps: [0.53, 0.56], first: 0 }; // on a computer the same way of painting has room for three times the dots
}
/** What only that level asks for (src/vr/light.js). every: a landscape lasts for so many pictures, and is moved to where his eyes are; far: but no longer than they have gone so many metres; close: nor so many past trees and walls, which hide what nobody has painted. wider: so much more of it is painted for that,
    to the sides and up and down, as the tangent of an angle. */
export const LEAST = { every: 4, far: 0.7, close: worn ? 0.4 : 0.6, wider: [0.08, 0.05] };
const KEYS = Object.keys(LEVELS.ultra),
  WORDS = { least: 'Lowest', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' },
  NUMBER = { low: 0, medium: 1, ultra: 2 },
  steps = (...names) => names.map(n => [n, WORDS[n]]),
  under = LEVELS.least ? ['least'] : [];

/** Which level fits this machine. ms: how long the quickest picture of the title took at full quality, on the screen he has, page and chip one after the other: riding, where both
    work at once, takes about two thirds of it (a GTX 1070 at 1920 x 1080: 22 here, 14 to 16 riding; an M3 Pro in Low Power Mode at 3024 x 1720: 19 to 22). */
export const fitting = ms => (ms < 30 ? 'ultra' : ms < 37 ? 'high' : ms < 50 ? 'medium' : 'low');

export class Graphics {
  #hear = new Map();
  #last = {};
  #busy = false;
  /** own: the settings. fixed: a level nobody may change (the checks), then nothing is kept. guess: what the automatic takes while it knows nothing yet. sure: what it takes always, without measuring. */
  constructor(own, { fixed = null, guess = 'ultra', sure = null } = {}) {
    Object.assign(this, { own, fixed, guess, sure });
    own.define({ 'graphics.level': 'auto', 'graphics.found': '', ...Object.fromEntries(KEYS.map(k => ['graphics.' + k, LEVELS.ultra[k]])) });
    this.#last = this.all();
    this.maps = NUMBER[this.get('maps')] ?? 2;
    for (const n of ['graphics.level', 'graphics.found', ...KEYS.map(k => 'graphics.' + k)]) own.on(n, () => this.#changed(), false);
    this.#mirror();
  }
  /** auto, low, medium, high, ultra or own. */
  get chosen() {
    return this.fixed ?? this.own.get('graphics.level');
  }
  /** The level that counts now; 'own' when he put it together himself. */
  get level() {
    const c = this.chosen;
    if (c === 'own' || LEVELS[c]) return c;
    const f = this.sure ?? this.own.get('graphics.found');
    return LEVELS[f] ? f : this.guess;
  }
  get(k) {
    const set = LEVELS[this.level],
      v = set ? set[k] : this.own.get('graphics.' + k);
    return !set || k !== 'limit' || this.fixed ? v : this.own.get('graphics.limit'); // a limit is a matter of taste and stays whatever the level
  }
  all() {
    return Object.fromEntries(KEYS.map(k => [k, this.get(k)]));
  }
  /** fn(value) now and whenever it changes. */
  on(k, fn) {
    if (!this.#hear.has(k)) this.#hear.set(k, new Set());
    this.#hear.get(k).add(fn);
    fn(this.get(k));
    return () => this.#hear.get(k).delete(fn);
  }
  /** Nobody has measured this computer yet, and he leaves it to us. */
  get unknown() {
    return this.chosen === 'auto' && !this.sure && !LEVELS[this.own.get('graphics.found')];
  }
  /** What the measurement behind the loading screen said. It stays: the picture never changes its level by itself again. */
  found(ms) {
    this.took = ms;
    this.own.set('graphics.found', fitting(ms));
  }
  /** The maps in memory are not those he asked for: only a new start brings them. */
  get stale() {
    return (NUMBER[this.get('maps')] ?? 2) !== this.maps;
  }
  /** For checks: this level now, kept nowhere. */
  try(level) {
    this.fixed = level;
    this.#changed();
  }
  #changed() {
    if (this.#busy) return;
    const now = this.all(),
      was = this.#last;
    this.#last = now;
    for (const k of KEYS) if (now[k] !== was[k]) for (const fn of this.#hear.get(k) ?? []) fn(now[k]);
    if (!this.waiting) (this.waiting = true), queueMicrotask(() => ((this.waiting = false), this.#mirror()));
  }
  /** The rows of the page show what the level means, so that whoever changes one starts from there. */
  #mirror() {
    const set = LEVELS[this.level];
    if (!set || this.fixed) return;
    this.#busy = true;
    for (const k of KEYS) if (k !== 'limit') this.own.set('graphics.' + k, set[k]);
    this.#busy = false;
  }
}
const chosen = q.get('level');
export const graphics = new Graphics(settings, {
  // The checks compare with yesterday's pictures: always the full one, unless they name a level.
  fixed: LEVELS[chosen] ? chosen : q.has('test') ? 'ultra' : null,
  // Before the first measurement: on Apple's chips the full maps, elsewhere the smaller ones, which fit everywhere.
  guess: worn ? 'least' : handheld ? 'low' : !globalThis.document || /Mac/.test(navigator.platform) ? 'ultra' : 'medium',
  sure: worn ? 'least' : null, // what an older version measured there on the flat page says nothing about two eyes
});
/** How fine the large maps are kept: 2 full, 1 and 0 smaller. Fixed for as long as the page is open. */
export const maps = graphics.maps;
/** The same map at half the size, four neighbours into one. w, h: its size now, n: numbers a point. */
export const halved = (d, w, h, n) => {
  const W = w >> 1,
    H = h >> 1,
    out = new d.constructor(W * H * n);
  for (let j = 0, o = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const a = (2 * j * w + 2 * i) * n,
        b = a + w * n;
      for (let k = 0; k < n; k++, o++) out[o] = (d[a + k] + d[a + n + k] + d[b + k] + d[b + n + k]) / 4;
    }
  return out;
};
/** A picture that comes at a share of its size. */
export const smaller = async (image, by) => {
  if (by === 1) return image;
  const small = await createImageBitmap(image, { resizeWidth: Math.round(image.width * by), resizeHeight: Math.round(image.height * by), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  image.close?.();
  return small;
};
/** For an unpacked picture only the graphics chip reads: once the chip has it, the page lets go of its own copy. One picture for each map, never shared by two.
    three.js calls `onUpdate` right after it has really sent it, in the rehearsal too (unlike onAfterRender). In its place stay its size, from which three.js
    counts how often it can be halved, and `complete: false`: asked to send it once more, three.js warns and leaves alone what the chip has, never an empty picture.
    exact: it holds heights or places, not only a look. All others the chip may keep packed (src/slim.js). */
export const letGo = (map, exact) => {
  map.onUpdate = () => {
    const { image } = map;
    if (!image.close) return;
    map.image = { width: image.width, height: image.height, complete: false };
    image.close();
    slim.pack(map);
  };
  return exact ? map : slim.take(map);
};

const own = () => settings.set('graphics.level', 'own'),
  row = (k, label, choices, hint) => ({ name: 'graphics.' + k, label, kind: 'choice', choices, hint, tried: k === 'limit' ? undefined : own }),
  again = () => (graphics.stale ? 'Waits for the next start: load the page again' : 'Takes effect when the game is loaded again');
page('Graphics', 3, [
  {
    name: 'graphics.level',
    label: 'Quality',
    kind: 'choice',
    choices: [['auto', 'Automatic'], ...steps(...under, ...ORDER), ['own', 'Own']],
    hint: () => (graphics.chosen === 'auto' ? `Measured for this computer: ${WORDS[graphics.level]}` : '') + (graphics.stale ? `${graphics.chosen === 'auto' ? '. ' : ''}The maps follow when the game is loaded again` : ''),
  },
  row('sharp', 'Sharpness', steps(...under, ...ORDER), 'How finely the picture is drawn. Costs the most'),
  row('limit', 'Frames a second', [[0, 'No limit'], [60, '60'], [100, '100'], [120, '120']]),
  row('shadows', 'Shadows', steps('low', 'medium', 'ultra')),
  row('trees', 'Trees', steps(...under, ...ORDER), 'How far away they are drawn bough by bough'),
  row('ground', 'Snow and rock', steps(...under, ...ORDER)),
  row('clouds', 'Clouds', [['off', 'Off'], ...steps('low', 'medium', 'ultra')]),
  row('powder', 'Thrown snow', steps('low', 'medium', 'ultra')),
  row('people', 'People', steps(...under, 'low', 'medium', 'ultra'), 'How far away they are drawn finely'),
  row('maps', 'Maps in memory', [['low', 'Small'], ['medium', 'Medium'], ['ultra', 'Full']], again),
]);
