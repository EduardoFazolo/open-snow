// Stones, twigs and carrots that are pressed into shaped snow: a face, buttons, arms. Numbers only: where each one sticks, whether the snow still holds it, how it falls and where it
// lies then. It knows nothing of drawing (trim-look.js) and nothing of him (hands.js). Nothing moves: nothing is worked out.
import { openStore } from './keep.js';

const { abs, cos, hypot, max, min, sin } = Math, R = Math.random, clamp = (x, a, b) => min(max(x, a), b);
/** out: how far it stands out of the snow, deep: where the snow must hold it, lies: half its thickness. Metres. */
export const KINDS = {
  stone: { out: 0.011, deep: 0.007, lies: 0.006, name: 'a stone' },
  twig: { out: 0.38, deep: 0.035, lies: 0.004, name: 'a twig' },
  carrot: { out: 0.112, deep: 0.018, lies: 0.011, name: 'a carrot' },
};
export const ORDER = ['stone', 'twig', 'carrot'], MOST = 48; // of each kind; the oldest goes first
const DOWN = [0, 1, 0], HOLDS = 0.004; // so far outside of the snow and it falls

export class Trim {
  list = []; // { kind, x, y, z, d: [which way it stands out], turn, size, worked: in shaped snow, lies: it fell, v, spin, open: how much sun it gets }
  kind = null; // what he has in his hand
  turn = 0;
  did = 0; // one more with every change: draw again
  moving = false;
  /** clay: distances to the snow. ready(x, z): may one ask there? floor(x, z): height of everything that lies there. height(x, z): the survey. */
  constructor({ clay, ready, floor, height, store = openStore('open-snow-things'), older = null }) {
    Object.assign(this, { clay, ready, floor, height, store, older }); // older: where they lay in the snow of before, read until something is kept here
  }
  /** Another thing out of his pocket: stone, twig, carrot, nothing. */
  next() {
    this.kind = ORDER[ORDER.indexOf(this.kind) + 1] ?? null;
    this.turn = 0;
    return this.kind;
  }
  /** Which way it stands out where the snow looks along n: arms go up a little, a nose straight ahead. */
  way(kind, n, turn = 0) {
    const h = hypot(n.x, n.z);
    if (kind === 'stone' || h < 0.4) return kind === 'stone' || !turn ? [n.x, n.y, n.z] : lean(n, turn);
    const e = clamp((kind === 'twig' ? 0.5 : 0) + turn, -1.2, 1.3), k = cos(e) / h;
    return [n.x * k, sin(e), n.z * k];
  }
  put(kind, p, d, turn = 0) {
    const t = { kind, x: p.x, y: p.y, z: p.z, d, turn, size: 0.86 + 0.3 * R(), worked: this.clay.own(p.x, p.z), v: null, spin: 0, open: 1 };
    this.list.push(t);
    const same = this.list.filter(o => o.kind === kind);
    if (same.length > MOST) this.list.splice(this.list.indexOf(same[0]), 1);
    this.#changed();
    return t;
  }
  take(t) {
    this.list.splice(this.list.indexOf(t), 1);
    this.#changed();
  }
  /** The one a look from e along g meets, or null. */
  pick(e, g, far = 2.4) {
    let best = null, most = 0.03;
    for (const t of this.list) {
      if (t.v || hypot(t.x - e.x, t.y - e.y, t.z - e.z) > far) continue;
      for (let s = 0, l = KINDS[t.kind].out; s <= l; s += 0.02) {
        const x = t.x + t.d[0] * s - e.x, y = t.y + t.d[1] * s - e.y, z = t.z + t.d[2] * s - e.z, a = x * g.x + y * g.y + z * g.z, off = hypot(x - a * g.x, y - a * g.y, z - a * g.z);
        if (a > 0 && off < most) (most = off), (best = t);
      }
    }
    return best;
  }
  /** Is it drawn? What sticks in shaped snow is only there while that snow is. */
  shown(t) { return !t.worked || !!t.v || this.clay.own(t.x, t.z); }
  /** Hands pull the snow, and what sticks in it goes along. */
  drag(p, go, r) {
    for (const t of this.list) {
      const k = hypot(t.x - p.x, t.y - p.y, t.z - p.z) / r;
      if (t.v || k >= 1) continue;
      const w = (1 - k * k) ** 2;
      t.x += go.x * w; t.y += go.y * w; t.z += go.z * w;
      this.#changed();
    }
  }
  /** The snow round a place has changed: whatever it no longer holds comes loose. */
  check(x, z, r = 3) {
    for (const t of this.list) {
      if (t.v || hypot(t.x - x, t.z - z) > r || !this.ready(t.x, t.z)) continue;
      const k = KINDS[t.kind].deep, d = t.lies ? DOWN : t.d;
      if (this.clay.at(t.x - d[0] * k, t.y - d[1] * k, t.z - d[2] * k) > HOLDS + (t.worked && !t.lies ? 0 : 0.03)) this.#loose(t, 0, 0, 0);
    }
  }
  /** Somebody goes through: all of it flies. */
  burst(x, y, z, r, vx, vy, vz) {
    for (const t of this.list) if (!t.v && hypot(t.x - x, (t.y - y) * 0.5, t.z - z) < r) this.#loose(t, vx * (0.3 + 0.5 * R()) + (R() - 0.5) * 2, vy + 1 + 2 * R(), vz * (0.3 + 0.5 * R()) + (R() - 0.5) * 2);
  }
  #loose(t, vx, vy, vz) {
    t.v = [vx, vy, vz];
    t.spin = (R() - 0.5) * (3 + 3 * hypot(vx, vz));
    this.moving = true;
    this.#changed();
  }
  pass(dt) {
    if (this.late > 0 && (this.late -= dt) <= 0) this.#save();
    if (!this.moving) return;
    this.moving = false;
    this.did++;
    for (const t of this.list) {
      if (!t.v) continue;
      const K = KINDS[t.kind], v = t.v;
      v[1] -= 9.81 * dt;
      t.x += v[0] * dt; t.y += v[1] * dt; t.z += v[2] * dt;
      // the heavier end goes ahead, and it tumbles
      const s = sin(t.spin * dt), c = cos(t.spin * dt), [a, b, e] = t.d, l = hypot(a, e) || 1, h = l * c - b * s;
      t.d = [(a / l) * h, b * c + l * s, (e / l) * h];
      const low = this.floor(t.x, t.z) + K.lies * 0.4;
      if (t.y > low) { this.moving = true; continue; }
      // it lies where it fell, flat, a little in the snow
      const w = R() * 6.283, slope = o => this.floor(t.x + cos(w) * o, t.z + sin(w) * o);
      t.y = low;
      const rise = (slope(0.12) - slope(-0.12)) / 0.24, k = hypot(1, rise);
      t.d = K.out < 0.02 ? [0, 1, 0] : [cos(w) / k, rise / k, sin(w) / k];
      t.v = null;
      t.lies = true;
      t.worked = this.clay.own(t.x, t.z);
      this.#changed();
    }
  }
  /** Snow between a thing and the sun takes its light. */
  shine(L, x, z, r = 30) {
    for (const t of this.list) {
      if (hypot(t.x - x, t.z - z) > r) continue;
      const s = KINDS[t.kind].out * 0.6 + 0.012, was = t.open;
      t.open = this.clay.ray(t.x + t.d[0] * s, t.y + t.d[1] * s, t.z + t.d[2] * s, L.x, L.y, L.z, 1.6) < 0 ? 1 : 0;
      if (was !== t.open) this.did++;
    }
  }
  // ---- it is still there tomorrow
  #changed() { this.did++; this.late = 1; }
  #save() { return this.store.put(0, this.list.filter(t => !t.v).map(t => [t.kind, t.x, t.y - this.height(t.x, t.z), t.z, ...t.d, t.turn, t.size, t.worked, !!t.lies])).then(ok => { if (ok === false) this.unsaved?.(), this.late > 0 || (this.late = 60); }).catch(() => {}); } // no room: once more in a minute
  async load() {
    const old = (await this.store.get(0).catch(() => null)) ?? (await this.older?.get(0).catch(() => null)); // heights count from the snow, so they go up with it
    for (const [kind, x, y, z, a, b, c, turn, size, worked, lies] of old ?? []) if (KINDS[kind] && abs(x + y + z) < 1e6) this.list.push({ kind, x, y: y + this.height(x, z), z, d: [a, b, c], turn, size, worked, lies, v: null, spin: 0, open: 1 });
    this.did++;
  }
  forget() { this.list = []; this.did++; this.late = 0; this.older?.clear(); return this.store.clear(); }
}
/** On flat snow it leans, first away from him. */
function lean(n, turn) { const k = clamp(turn, -1.2, 1.2); return norm(n.x + sin(k) * 0.7, n.y * cos(k), n.z + sin(k) * 0.7); }
function norm(x, y, z) { const l = hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }
