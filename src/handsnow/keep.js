// Shaped snow stays. It is kept in places of 4 m (tileOf in clay.js): what is far from him is packed (pack.js), written into the browser's own store and let go everywhere, and it comes
// back long before he does. `Keep` decides on the game's own core and never does any work there; `Shelf` packs, reads and writes on the second core, a few milliseconds at a time.
import { B, FINE, SIDE, SQUARE, tileAt, tileOf } from './clay.js';
import { VERSION, pack, unpack } from './pack.js';
import { carriedOver } from '../moved.js';
import { VALUE, level, levels, values } from './steps.js';

const { abs, ceil, floor, hypot, max, min, round } = Math;
const BB = B * B, MARKS = 8, NETS = 33;
export const WIDE = 4.096, // a place
  STEP = 0.128, // height of a block: the middle of all numbers lies on a multiple of it, so blocks fit wherever it is
  NEAR = 60, // always there, whatever it costs
  COME = 150, GO = 170, // there as long as there is room for it: standing snow must not appear before his eyes
  ROOM = 900, FULL = 1400, // blocks. A snowman has some 400
  AGAIN = 60, // seconds until what found no room in the store is tried again
  REST = 1, OFTEN = 15; // seconds: saved once his hands have been still that long, and now and then while they work

// ---- the store
/** The browser's own store, or main memory where there is none (a private window, no room left): then it lasts until the game is closed. */
export function openStore(name = 'open-snow-shaped') {
  const memory = new Map();
  let db = null, opening = null;
  const open = () => (opening ??= carriedOver().then(() => new Promise(done => {
    const none = () => { clearTimeout(late); done(null); }, late = setTimeout(none, 4000);
    try {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('places');
      r.onerror = none;
      r.onsuccess = () => {
        clearTimeout(late);
        db = r.result;
        db.onversionchange = db.onclose = () => { db?.close(); db = opening = null; };
        done(db);
      };
    } catch { none(); }
  })));
  const ask = async (mode, how) => {
    const d = await open();
    if (!d) throw Error('no store');
    return new Promise((yes, no) => {
      const t = d.transaction('places', mode), r = how(t.objectStore('places'));
      t.oncomplete = () => yes(r.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  };
  return {
    async keys() { const k = await ask('readonly', s => s.getAllKeys()).catch(() => []); return [...new Set([...k, ...memory.keys()])]; },
    async get(k) { return memory.get(k) ?? (await ask('readonly', s => s.get(k))); },
    /** True: it is written down and will be there tomorrow. */
    async put(k, bytes) { try { await ask('readwrite', s => s.put(bytes, k)); memory.delete(k); return true; } catch { memory.set(k, bytes); return false; } },
    /** What found no room before, one after another until one finds none again. Returns those that are still only in main memory. */
    async again() {
      for (const [k, bytes] of memory) try { await ask('readwrite', s => s.put(bytes, k)); memory.delete(k); } catch { break; }
      return [...memory.keys()];
    },
    async delete(k) { memory.delete(k); await ask('readwrite', s => s.delete(k)).catch(() => {}); },
    async clear() { memory.clear(); await ask('readwrite', s => s.clear()).catch(() => {}); },
  };
}

// ---- the ground may have been measured anew since
/** Heights of the survey under a place. */
export function marksOf(t, height) {
  const [i, k] = tileAt(t), m = new Float32Array(MARKS * MARKS), s = WIDE / MARKS;
  for (let b = 0; b < MARKS; b++) for (let a = 0; a < MARKS; a++) m[a + MARKS * b] = height(i * WIDE + (a + 0.5) * s, k * WIDE + (b + 0.5) * s);
  return m;
}
/** How many cells a place has to go up to lie on the ground of today, or null if the ground under it has another shape now. */
export function moved(was, now, blocks) {
  let lo = 1e9, hi = -1e9;
  for (const b of blocks) {
    const o = ((b.i & 31) >> 2) + MARKS * ((b.k & 31) >> 2), d = now[o] - was[o];
    if (!(abs(d) < 1e5)) return null;
    lo = min(lo, d); hi = max(hi, d);
  }
  return hi - lo > 0.06 ? null : max(-lo, hi) < 0.012 ? 0 : round((lo + hi) / 2 / (STEP / B));
}
/** The same place n cells higher, ground and all. */
export function lift(place, n, cell = STEP / B) {
  const at = new Map(place.blocks.map(b => [`${b.i},${b.j},${b.k}`, b])), to = new Map(), lowest = new Map(), up = floor(n / B), rest = n - up * B;
  for (const b of place.blocks) {
    for (const j of rest ? [b.j + up, b.j + up + 1] : [b.j + up]) to.set(`${b.i},${j},${b.k}`, { i: b.i, j, k: b.k });
    lowest.set(`${b.i},${b.k}`, min(lowest.get(`${b.i},${b.k}`) ?? 1e9, b.j));
  }
  const blocks = [...to.values()].map(d => {
    const l = new Uint8Array(BB * B), low = lowest.get(`${d.i},${d.k}`);
    for (let J = 0; J < B; J++) {
      const y = d.j * B + J - n, j = floor(y / B), s = at.get(`${d.i},${j},${d.k}`), v = j < low ? 0 : VALUE.length - 1; // below everything lies snow, above it air
      for (let K = 0; K < B; K++) for (let I = 0; I < B; I++) l[I + B * J + BB * K] = s ? s.l[I + B * (y - j * B) + BB * K] : v;
    }
    return { ...d, l };
  });
  const higher = s => ({ ...s, data: s.data.map(h => h + n * cell) });
  return { blocks, fine: place.fine.map(higher), rough: place.rough.map(higher), marks: place.marks };
}

// ---- shaped on the same mountain while its snow had another look: there the ground lay lower or higher by what the wind makes of it (src/wobble/drift.js)
/** How wild the snow is all over a place (0..1), as a net of numbers for the second core, which does not know the mountain. */
export function netOf(t, wild) {
  const [i, k] = tileAt(t), m = new Float32Array(NETS * NETS), s = WIDE / (NETS - 1);
  for (let b = 0; b < NETS; b++) for (let a = 0; a < NETS; a++) m[a + NETS * b] = wild(i * WIDE + a * s, k * WIDE + b * s);
  return m;
}
/** Reads the net at any place; outside it goes on as at its edge. */
export function inNet(t, m) {
  const [i, k] = tileAt(t), s = (NETS - 1) / WIDE, on = v => min(max(v, 0), NETS - 1.0001);
  return (x, z) => {
    const u = on((x - i * WIDE) * s), v = on((z - k * WIDE) * s), a = floor(u), b = floor(v), f = u - a, g = v - b, o = a + NETS * b;
    return (m[o] * (1 - f) + m[o + 1] * f) * (1 - g) + (m[o + NETS] * (1 - f) + m[o + NETS + 1] * f) * g;
  };
}
/** The same place on ground that lies by(x, z) metres higher. Every column goes up by as much as the ground right under it, so nothing is buried, nothing floats and no edge gapes; a drift is so wide that what
    stands on it only leans by a hair. Step by step. */
export function* risen(place, by, cell = STEP / B) {
  const at = new Map(place.blocks.map(b => [`${b.i},${b.j},${b.k}`, b])), piles = new Map(), blocks = [], up = new Float32Array(BB), last = VALUE.length - 1;
  for (const { i, j, k } of place.blocks) { const n = `${i},${k}`, p = piles.get(n); p ? ((p.lo = min(p.lo, j)), (p.hi = max(p.hi, j))) : piles.set(n, { i, k, lo: j, hi: j }); }
  for (const { i, k, lo, hi } of piles.values()) {
    let least = 1e9, most = -1e9;
    for (let K = 0; K < B; K++) for (let I = 0; I < B; I++) { const v = (up[I + B * K] = by((i * B + I) * cell, (k * B + K) * cell) / cell); least = min(least, v); most = max(most, v); }
    const pile = Array.from({ length: hi - lo + 1 }, (_, n) => at.get(`${i},${lo + n},${k}`)?.l), one = (I, y, K) => { const j = floor(y / B) - lo; return VALUE[j < 0 ? 0 : (pile[j]?.[I + B * (y - (j + lo) * B) + BB * K] ?? last)]; }; // below everything lies snow, above it air
    for (let j = floor(lo + least / B); j <= floor(hi + (B - 1 + most) / B); j++) {
      const l = new Uint8Array(BB * B);
      for (let K = 0; K < B; K++) for (let I = 0; I < B; I++) for (let J = 0, u = up[I + B * K]; J < B; J++) { const y = j * B + J - u, Y = floor(y), f = y - Y; l[I + B * J + BB * K] = level(one(I, Y, K) * (1 - f) + one(I, Y + 1, K) * f); }
      blocks.push({ i, j, k, l });
    }
    yield;
  }
  const higher = [];
  for (const s of [...place.fine, ...place.rough]) { higher.push({ ...s, data: s.data.map((h, o) => h + by(s.i * SQUARE + (o % SIDE) * FINE, s.k * SQUARE + floor(o / SIDE) * FINE)) }); yield; }
  return { blocks, fine: higher.slice(0, place.fine.length), rough: higher.slice(place.fine.length), marks: place.marks };
}

// ---- what both cores do in the same way
/** Is there worked snow in a square of measured ground, or right beside it? */
export function used(clay, i, k) {
  for (let z = k * SQUARE - STEP / 2; z < (k + 1) * SQUARE + STEP; z += STEP) for (let x = i * SQUARE - STEP / 2; x < (i + 1) * SQUARE + STEP; x += STEP) if (clay.own(x, z)) return true;
  return false;
}
/** A place comes back: { at: [i, j, k, ...], cells, fine, rough }. */
export function install(clay, ground, { at, cells, fine, rough }) {
  for (const s of fine) if (!ground.has(s.i, s.k) || !used(clay, s.i, s.k)) ground.put(s.i, s.k, s.data);
  for (const s of rough) if (!ground.has(s.i, s.k)) ground.put(s.i, s.k, s.data);
  const list = [];
  for (let n = 0; n < at.length / 3; n++) list.push({ i: at[3 * n], j: at[3 * n + 1], k: at[3 * n + 2], f: cells.subarray(n * BB * B, (n + 1) * BB * B) });
  clay.install(list);
}
/** Which measured squares a place needs: exact under its blocks and beside them, roughly where its shade falls. */
export function squaresOf(blocks, ground, clay) {
  const fine = new Map(), rough = new Map(), one = B * clay.cell, name = (i, k) => i * 1e6 + k;
  let high = 0;
  for (const b of blocks) {
    const x = b.i * one, z = b.k * one;
    high = max(high, (b.j + 1) * one + clay.y0 - ground.height(x + one / 2, z + one / 2));
    for (let k = floor((z - 0.16) / SQUARE); k <= floor((z + one + 0.16) / SQUARE); k++) for (let i = floor((x - 0.16) / SQUARE); i <= floor((x + one + 0.16) / SQUARE); i++) {
      const data = !fine.has(name(i, k)) && ground.get(i, k);
      if (data) fine.set(name(i, k), { i, k, data });
    }
  }
  const far = ceil(min(max(4 * (high - one), 0.3), 3.2) / SQUARE);
  for (const s of fine.values()) for (let k = s.k - far; k <= s.k + far; k++) for (let i = s.i - far; i <= s.i + far; i++) {
    const data = !fine.has(name(i, k)) && !rough.has(name(i, k)) && ground.get(i, k);
    if (data) rough.set(name(i, k), { i, k, data });
  }
  return { fine: [...fine.values()], rough: [...rough.values()] };
}

// ---- on the second core
export const later = (() => { // as soon as possible, but after whatever has come in meanwhile
  if (typeof MessageChannel === 'undefined') return () => new Promise(r => setTimeout(r));
  const c = new MessageChannel(), wait = [];
  c.port1.onmessage = () => wait.shift()();
  c.port1.unref?.();
  return () => new Promise(r => { wait.push(r); c.port2.postMessage(0); });
})();
export class Shelf {
  jobs = [];
  epoch = 0; // one more each time everything is forgotten
  /** say(message, buffers): to the game. came(blocks), went(place): the surface must follow. older: what was shaped under the look of the snow before, only read; there the ground lay rise(x, z, wild) lower. */
  constructor(clay, ground, { store = openStore(), older = null, rise = () => 0, say, came = () => {}, went = () => {} }) { Object.assign(this, { clay, ground, store, older, rise, say, came, went }); }
  get base() { return round(this.clay.y0 / STEP); }
  open() {
    this.#job(async () => {
      const own = await this.store.keys(), has = new Set(own), older = this.older ? (await this.older.keys()).filter(n => !has.has(n)) : [];
      this.say({ places: [...own, ...older], older });
    });
  }
  /** Copies a place as it is now, and packs and writes it in between other work. */
  save(t, marks) {
    const { clay } = this, base = this.base, list = [...(this.clay.tiles.get(t) ?? [])];
    if (!list.length) return this.say({ kept: t, bytes: 0, safe: true });
    const place = { ...squaresOf(list, this.ground, clay), marks, blocks: list.map(b => ({ i: b.i, j: b.j + base, k: b.k, l: levels(b.f, clay.cell) })) };
    this.#job(async () => { const bytes = await this.#slowly(pack(place, clay)); if (!bytes) return; this.say({ kept: t, bytes: bytes.length, safe: await this.store.put(t, bytes) }); });
  }
  /** Tries once more to write down what found no room. */
  again() { this.#job(async () => this.say({ unsafe: await this.store.again() })); }
  /** Brings a place back; marks: the survey under it today. net: it comes from the look before (`netOf`); the next `save` writes it into the store of this one. */
  load(t, marks, net) {
    const { epoch } = this;
    this.#job(async () => {
      const { clay } = this;
      if (epoch !== this.epoch) return;
      const bytes = await (net ? this.older : this.store).get(t).catch(() => null), version = bytes?.length > 4 ? new DataView(bytes.buffer, bytes.byteOffset).getInt32(0, true) : 0;
      let place = null, n = 0;
      if (!bytes || version > VERSION) return this.say({ here: t, at: null }); // cannot be read now, or belongs to a newer game: left alone
      try { place = await this.#slowly(unpack(bytes, clay)); } catch {} // damaged: as if it had never been
      if (place === undefined) return;
      if (place && !place.blocks.every(b => tileOf(b.i, b.k) === t)) place = null;
      if (place) n = moved(place.marks, marks, place.blocks);
      if (epoch !== this.epoch) return;
      if (!place || n === null) { if (!net) await this.store.delete(t); return this.say({ here: t, at: null }); }
      if (n) place = lift(place, n);
      if (net) {
        const wild = inNet(t, net);
        place = await this.#slowly(risen(place, (x, z) => this.rise(x, z, wild(x, z))));
        if (!place) return;
      }
      const { blocks, fine, rough } = place, at = new Int32Array(3 * blocks.length), cells = new Float32Array(BB * B * blocks.length);
      for (const [q, b] of blocks.entries()) { at.set([b.i, b.j - this.base, b.k], 3 * q); values(b.l, clay.cell, cells.subarray(q * BB * B, (q + 1) * BB * B)); }
      const both = { at, cells, fine, rough };
      const copy = { here: t, moved: n || !!net, ...both, cells: cells.slice() };
      install(clay, this.ground, both);
      this.say(copy, [copy.cells.buffer]);
      this.came(clay.tiles.get(t));
    });
  }
  drop(t) { this.went(t); this.clay.remove(t); }
  /** Everything ever shaped is forgotten. */
  forget() {
    this.epoch++;
    for (const t of [...this.clay.tiles.keys()]) this.drop(t);
    this.#job(async () => { await this.store.clear(); await this.older?.clear(); });
  }
  async #job(f) {
    this.jobs.push(f);
    if (this.at) return;
    this.at = true;
    while (this.jobs.length) await this.jobs.shift()().catch(e => console.warn('shaped snow:', e));
    this.at = false;
    this.idle?.();
  }
  /** Step by step; undefined if everything was forgotten meanwhile. */
  async #slowly(steps) {
    const { epoch } = this;
    for (let end = performance.now() + 4; ; ) {
      const s = steps.next();
      if (s.done) return s.value;
      if (performance.now() < end) continue;
      await later();
      if (epoch !== this.epoch) return;
      end = performance.now() + 4;
    }
  }
}

// ---- in the game
export class Keep {
  tiles = new Map(); // place -> { state: 'away' | 'coming' | 'here', touched: blocks not yet saved, since, last, saving }
  listed = false; // is it known what there is?
  now = 0;
  retry = Infinity;
  /** send(name, ...args): to the Shelf, in order with all other work. settle(ids): on both cores. unsaved(): a place found no room in the store. wild(x, z): 0 on a groomed run to 1 where only the wind has been. */
  holds = null; // holds(x, z): the first snow is shaped at a place, and the ground under it has to stay as it is (`hold` in src/snow/state.js); without a place: all of it is forgotten
  constructor({ clay, height, wild = () => 0, send, settle, gone, unsaved = () => {} }) { Object.assign(this, { clay, height, wild, send, settle, gone, unsaved }); }
  /** Everything is there that a hand can reach from here. */
  ready(x, z, r) {
    if (!this.listed) return false;
    const a = v => floor((v - r) / STEP);
    for (const i of new Set([a(x) >> 5, a(x + 2 * r) >> 5])) for (const k of new Set([a(z) >> 5, a(z + 2 * r) >> 5])) { const t = this.tiles.get(tileOf(i * 32, k * 32)); if (t && t.state !== 'here') return false; }
    return true;
  }
  /** A block has changed. */
  touch(b) {
    const n = tileOf(b.i, b.k);
    let t = this.tiles.get(n);
    if (!t) { this.tiles.set(n, (t = { n, state: 'here', touched: new Set(), bytes: 0 })); const [i, k] = tileAt(n); this.holds?.((i + 0.5) * WIDE, (k + 0.5) * WIDE); }
    if (!t.touched.size) t.since = this.now;
    t.touched.add(b.id);
    t.last = this.now;
    t.dirty = true;
  }
  far(n, x, z) { const [i, k] = tileAt(n); return hypot((i + 0.5) * WIDE - x, (k + 0.5) * WIDE - z); }
  get coming() { for (const t of this.tiles.values()) if (t.state === 'coming') return true; return false; }
  /** Every frame. */
  step(dt, x, z) {
    this.now += dt;
    if (this.now > this.retry) (this.retry = Infinity), this.send('again');
    for (const t of this.tiles.values()) if (t.dirty && !t.saving && t.state === 'here' && (t.left || this.now - t.last > REST || this.now - t.since > OFTEN)) { this.#rest(t, 0.4); break; }
    if (!this.listed || (this.now < (this.next ?? 0) && hypot(x - this.x, z - this.z) < 4)) return;
    this.next = this.now + 0.5; this.x = x; this.z = z;
    let best = null, near = COME, last = null, most = NEAR + 15, coming = 0;
    for (const [n, t] of this.tiles) {
      const d = this.far(n, x, z);
      if (t.state === 'coming') coming++;
      else if (t.state === 'away') { if (d < near && (d < NEAR || this.clay.blocks.size < ROOM)) (near = d), (best = t); }
      else if (!t.dirty && !t.saving && d > (this.clay.blocks.size > FULL ? most : GO)) (last = t), (most = max(d, most));
    }
    if (last) { last.state = 'away'; this.send('drop', last.n); this.clay.remove(last.n); this.gone(last.n); this.next = 0; }
    if (best && !coming) { this.send('load', best.n, marksOf(best.n, this.height), best.older ? netOf(best.n, this.wild) : null); best.state = 'coming'; best.older = false; }
  }
  /** Comes to rest on both cores, a little each frame (ms), and is saved once all of it has. What hands change meanwhile waits for the next time. */
  #rest(t, ms) {
    if (!t.left) (t.left = [...t.touched]), t.touched.clear();
    for (const end = performance.now() + ms; t.left.length && performance.now() < end; ) this.settle(t.left.splice(-2));
    if (t.left.length) return;
    t.left = null;
    t.dirty = t.touched.size > 0;
    t.saving = true;
    this.send('save', t.n, marksOf(t.n, this.height));
  }
  /** The window goes out of sight, perhaps for good: whatever is not saved yet, now. */
  hurry() { for (const t of this.tiles.values()) if (t.dirty && t.state === 'here') { t.left = [...(t.left ?? []), ...t.touched]; t.touched.clear(); this.#rest(t, 1e9); } }
  /** News from the Shelf. True: a place has come back. */
  hear(m) {
    if (m.places) { for (const n of m.places) if (!this.tiles.has(n)) this.tiles.set(n, { n, state: 'away', touched: new Set(), bytes: 0 }); else this.tiles.get(n).state = 'away'; for (const n of m.older ?? []) this.tiles.get(n).older = true; this.listed = true; }
    if (m.kept !== undefined) { const t = this.tiles.get(m.kept); if (t) (t.saving = false), (t.bytes = m.bytes), (t.safe = m.safe); if (m.safe === false) (this.retry = min(this.retry, this.now + AGAIN)), this.unsaved(); }
    if (m.unsafe) { for (const t of this.tiles.values()) if (t.safe === false) t.safe = !m.unsafe.includes(t.n); if (m.unsafe.length) this.retry = this.now + AGAIN; }
    if (m.here === undefined) return false;
    const t = this.tiles.get(m.here);
    if (!t) return false;
    this.next = 0;
    if (!m.at) { if (this.clay.tiles.has(m.here)) t.state = 'here'; else this.tiles.delete(m.here); return false; }
    t.state = 'here';
    if (m.moved) (t.dirty = true), (t.since = t.last = this.now);
    return true;
  }
  forget() { this.holds?.(); this.tiles.clear(); this.next = 0; this.retry = Infinity; }
}
