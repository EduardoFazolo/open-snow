import { Traces } from './snow/traces.js';
import { SnowHistory, snowMap } from './replay/snow-history.js';
import { everyday } from './snow/everyday.js';
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { uniform } from './shared.js';
import { lumpMap } from './snow/chop.js';

// What the day has done to the snow: how many have been down, how much of it is broken and scraped, and the maps of the tracks they left. How it looks is said in src/wobble/.

const calm = { tracked: 0, lumps: 0, scraped: 0, fresh: 0 };
// Films without a recorded surface get a simple estimate from opening time.
// A clock or weather system can override each part with terrain.snowDay.set().
export function filmSnow(hour, much = 1) {
  const ridden = much * THREE.MathUtils.smoothstep(hour, 8.5, 14);
  return { tracked: ridden, lumps: ridden, scraped: 0.8 * ridden, fresh: 0 };
}

// A brush of crushed clods, sampled in each rider’s own coordinates.
// The large and small fragments leave the blade together.
function clods() {
  const n = 1024,
    h = new Float32Array(n * n);
  let seed = 312937;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296;
  const at = (x, y) => (y & (n - 1)) * n + (x & (n - 1));
  // A 4 m square. Scatter children about each parent, leaving gaps between
  // groups. Keep the top envelope rather than adding overlapping heights.
  for (let i = 0; i < 1750; i++) {
    const cx = rand() * n,
      cy = rand() * n;
    const size = 2.6 + 19 * rand() ** 2.59;
    const count = 4 + size * 1.8;
    for (let child = 0; child < count; child++) {
      const reach = child ? size * 3.6 * rand() : 0;
      const a = rand() * 6.283;
      const x = cx + Math.cos(a) * reach,
        y = cy + Math.sin(a) * reach;
      const r = child ? 1.25 + size * 0.66 * rand() ** 3 : size;
      const k = 1 + rand() * 1.2;
      const c = Math.cos(a) / r,
        s = Math.sin(a) / r;
      const peak = r * (0.022 + 0.03 * rand());
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        for (let l = Math.floor(x - r); l <= x + r; l++) {
          const u = (l - x) * c + (j - y) * s,
            v = ((j - y) * c - (l - x) * s) * k;
          // A flatter, fractured face with a steeper broken side.
          const q = 1 - Math.max(u * u + v * v, (u * 0.87 + v * 0.69) ** 2, 0.74 * v - 0.88 * u);
          if (q > 0) h[at(l, j)] = Math.max(h[at(l, j)], peak * q * (1.85 - 0.85 * q));
        }
      }
    }
  }
  // Independent smooth fields for blade chatter and bank thickness. Both
  // travel with the stroke, so every window paints the same broken edge.
  const data = new Uint8ClampedArray(h.length * 4);
  for (let i = 0; i < h.length; i++) data[4 * i] = h[i] * 255;
  for (const [channel, cell] of [
    [1, 8],
    [2, 32],
    [3, 128],
  ]) {
    const w = n / cell;
    const grid = Float32Array.from({ length: w * w }, () => rand() * 255);
    const value = (x, y) => grid[(y % w) * w + (x % w)],
      soft = t => t * t * t * (t * (6 * t - 15) + 10); // joined by straight lines, a lip of snow 5 m wide breaks into flat squares with hard creases
    for (let j = 0; j < n; j++) {
      const y = Math.floor(j / cell),
        v = soft(j / cell - y);
      for (let i = 0; i < n; i++) {
        const x = Math.floor(i / cell),
          u = soft(i / cell - x);
        data[4 * (j * n + i) + channel] =
          (1 - v) * ((1 - u) * value(x, y) + u * value(x + 1, y)) + v * ((1 - u) * value(x, y + 1) + u * value(x + 1, y + 1));
      }
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), n, n);
  return Object.assign(t, {
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    needsUpdate: true,
  });
}

export class SnowDay {
  state = { ...calm };
  painted = []; // the state its maps were last laid down with
  life = uniform(0); // relief on the slopes beside the runs (src/snow/slopes.js); the films keep theirs as it was measured
  used = uniform(0); // how many have been down today, 0..1: groomers' ribs are fresh and clean, or gone
  filmed = uniform(0); // 1 while any film runs, from outside too: it keeps its own sky and air
  film = uniform(0); // 1 while a film is seen through its own camera, half a metre to two above the snow: that is how its snow was measured. Everybody else sees soft tracks
  bed = texture(new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1));
  constructor(terrain) {
    this.terrain = terrain;
    this.bed.value.needsUpdate = true;
  }
  /** Free riding: the snow of this hour. New tracks may only appear when nobody sees it happen, after a jump in place or in time. */
  live(p) {
    const hour = this.clock.hour,
      last = (this.shown ??= { hour: 99, x: 1e9, z: 1e9 }),
      cut = Math.hypot(p.x - last.x, p.z - last.z) > 80,
      off = Math.abs(hour - last.hour);
    last.x = p.x;
    last.z = p.z;
    this.calm = this.lastHour === hour || Math.abs(this.lastHour - hour) < 0.001 ? (this.calm ?? 0) + 1 : 0;
    this.lastHour = hour;
    const snow = this.ground?.snow;
    if (!(off > 0.5 && this.calm > 12) && !(cut && off > 0.02) && last.hour !== 99) {
      if (snow && snow.laid === null) snow.lay(last.hour); // the first tracks lie before anybody knows the kinds of snow: without this the runs went by the running clock, and all maps were laid anew in every picture
      return;
    }
    last.hour = hour;
    snow?.lay(hour); // the mounds of the runs are as old as the tracks on them
    this.set(everyday(hour));
  }
  /** Tab: he goes back to a place he has just left. The tracks there are the ones he saw, nothing is laid anew (that took 0.3 s). */
  back({ x, z }) {
    if (this.shown) Object.assign(this.shown, { x, z });
  }
  follow(p, gently) {
    if (this.clock && !this.player) this.live(p);
    this.outside();
    const first = !this.history, { wobble } = this.terrain; // these are also the pictures of his own trail, and he may be the first today
    this.history ??= new SnowHistory(
      this.renderer,
      this.ground,
      this.lanes,
      this.bed.value,
      this.near.value,
      this.middle.value,
      this.far.value,
      this.lifts,
      { ...wobble.old, lumps: lumpMap },
    );
    if (first && this.resort) this.history.paths.traces = new Traces(this.ground, { masts: this.resort.masts, boxes: this.resort.boxes, ...this.resort.props?.rule });
    if (first) wobble.ridden(this.history, ...[this.near, this.middle, this.far].map(t => this.renderer.backend.get(t.value).texture));
    const fences = this.history.paths.setFences(this.player?.ride.props?.things),
      crowd = this.history.paths.crowd(this.player?.ride.film ? null : this.traffic, this.state.tracked);
    const quiet = this.player?.ride.film ? 0 : 1;
    if (fences || crowd || quiet !== this.history.calm) {
      this.history.calm = quiet;
      this.history.again();
    }
    this.whose();
    if (this.history.own?.fresh()) this.history.again(); // the picture of the lumps has come in
    this.history.follow(p, this.state, gently);
  }
  /** How far new snow has filled the tracks of earlier riders, in steps of a tenth: each step lays them down anew. */
  bury(state) {
    const x = state ? 1 - Math.exp(-Math.max(state.onSlopes - 0.002, 0) / 0.034) : 0, step = Math.round(x * x * 10) / 10;
    if (!this.history || step === (this.history.buried ?? 0)) return;
    this.history.buried = step;
    this.history.again();
  }
  /** Does he ride himself, or is it a film? */
  whose() {
    this.filmed.value = this.player?.ride.film ? 1 : 0;
    this.film.value = this.player?.ride.film && this.player.game.play.first ? 1 : 0;
    this.life.value = this.filmed.value && !this.film.value ? 1 : 0; // only a film seen through its own helmet camera keeps the hard, busy snow that lens drew
  }
  /** A film is as cut up as its helmet camera drew it. Seen from outside, from higher up and with softer eyes, the same tracks would be a weave: half of them stay. */
  outside() {
    const film = this.player?.ride.film ? this.player : null,
      out = !!film && !this.player.game.play.first;
    if (this.seen?.film === film && this.seen.out === out) return;
    const own = this.seen?.film === film ? this.seen.own : { ...this.state };
    this.seen = { film, out, own };
    if (film) this.set(out ? { ...own, tracked: own.tracked * 0.5, lumps: own.lumps * 0.6 } : own);
  }
  set(values) {
    const next = { ...this.state };
    const parts = Object.keys(calm).map(key => {
      if (Number.isFinite(values[key])) next[key] = THREE.MathUtils.clamp(values[key], 0, 1);
      return next[key];
    });
    if (parts.every((v, i) => v === Object.values(this.state)[i])) return;
    this.state = next;
    this.used.value = next.tracked;
    const ridden = next.fresh < 1 && next.tracked > 0;
    if (ridden) this.#maps();
    if (ridden && this.history && parts.slice(0, 3).some((v, i) => v !== this.painted[i])) {
      this.history.levels.forEach(level => (level.x = null));
      if (this.history.own) this.history.own.stale = true;
    }
    if (ridden) this.painted = parts;
  }
  /** The maps of a ridden day, made once, when something first asks for them. */
  #maps() {
    if (this.near) return this;
    this.bed.value = clods();
    this.near = texture(snowMap());
    this.middle = texture(snowMap());
    this.far = texture(snowMap());
    return this;
  }
  /** Their pictures of the tracks, for the snow that is made on top of them (src/wobble/look.js). */
  get old() { const { near, middle, far } = this.#maps(); return { o1: near, o2: middle, o3: far }; }
}
