// Which pieces of the land are there, which are wanted for this view, and which are drawn.
import { CELLS, CURVE, EXTRA, ROOT, WIDE, texture } from './gl.js';
const LEVELS = 16;
export class Tiles {
  news = 0; // counts every tile that comes in
  stood = 0; // and every one with trees or houses on it
  all = new Map();
  busy = 0;
  coming = new Map(); // file of several tiles: how many of them are awaited
  clock = 0;
  came = [];
  /** index: [level, x, y, lowest, highest, ...] of every tile. lots: where several lie in one file, how many in each, in the order of the index (lots.js); without it every tile has its own. most: how many may lie on the graphics chip. */
  constructor(gl, base, index, { most, many, stamp = '', lots = null }) {
    Object.assign(this, { gl, base, most, many, stamp });
    const lot = lots?.flatMap((n, file) => Array.from({ length: n }, (_, which) => ({ file, many: n, which })));
    for (let i = 0; i < index.length; i += 5) {
      const [l, x, y, low, top] = index.slice(i, i + 5), span = ROOT / 2 ** l; // prettier-ignore
      this.all.set(`${l}/${x}/${y}`, { key: `${l}/${x}/${y}`, l, x, y, low, top, span, x0: x * span - ROOT / 2, z0: y * span - ROOT / 2, state: 0, used: 0, born: 0, kids: null, up: null, lot: lot?.[i / 5] });
    }
    for (const t of this.all.values()) {
      t.up = this.all.get(`${t.l - 1}/${t.x >> 1}/${t.y >> 1}`) ?? null;
      if (t.up) (t.up.kids ??= [])[(t.x & 1) + (t.y & 1) * 2] = t;
    }
    this.root = this.all.get('0/0/0');
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => this.#got(data);
  }
  /** Bytes of a tile that came with the first parcel. */
  give(key, bytes) {
    const t = this.all.get(key);
    if (!t || t.state) return;
    t.state = 1;
    t.gift = true;
    this.worker.postMessage({ key, bytes }, [bytes]);
  }
  /** One tile less on its way. Tiles that lie in one file need one place on the line together (`busy` counts places): its bytes come anyway. */
  #came(t) {
    const left = t.lot ? this.coming.get(t.lot.file) - 1 : 0;
    if (left) return void this.coming.set(t.lot.file, left);
    if (t.lot) this.coming.delete(t.lot.file);
    this.busy--;
  }
  #got(o) {
    const t = this.all.get(o.key);
    if (!t.gift) this.#came(t);
    t.gift = false; // let go and asked for again later, it comes over the line like any other: once its place on the line was never given back, and after eight of those nothing came any more
    if (o.failed) return void ((t.state = 0), (t.wait = performance.now() + 2500), setTimeout(() => this.again?.(), 2550)); // the line is gone: once more in a moment, also when nobody moves
    this.came.push([t, o]);
    this.wake?.();
  }
  /** Hands a few tiles a picture to the graphics chip. */
  take(few) {
    const { gl } = this;
    for (; few > 0 && this.came.length; few--) {
      const [t, o] = this.came.shift();
      t.high = texture(gl);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, WIDE, WIDE, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, o.v);
      t.lean = texture(gl, { smooth: true, mips: true });
      o.lean.forEach((a, i) => gl.texImage2D(gl.TEXTURE_2D, i, gl.RG16F, CELLS >> i, CELLS >> i, 0, gl.RG, gl.HALF_FLOAT, a));
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      t.paint = this.#picture(o.picture);
      t.bare = o.bare && this.#picture(o.bare); // the ground without its woods (worker.js)
      if (o.near) this.near?.put(t, o.near), this.stood++;
      Object.assign(t, { v: o.v, lo: o.lo, by: o.by, state: 2, used: this.clock });
      this.news++;
    }
    return this.came.length;
  }
  #picture(from) {
    const { gl } = this, t = texture(gl, { smooth: true, mips: true }); // prettier-ignore
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, from);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (this.sharp) gl.texParameterf(gl.TEXTURE_2D, this.sharp[0], this.sharp[1]);
    from.close();
    return t;
  }
  #drop(t) {
    for (const k of ['high', 'lean', 'paint', 'bare']) this.gl.deleteTexture(t[k]), (t[k] = null);
    this.near?.drop(t);
    t.v = null;
    t.state = 0;
    t.born = 0;
    this.worker.postMessage({ drop: t.key });
  }
  /** eye: { x, y, z, planes: [nx, ny, nz, d, ...], dot: size of a point of the picture one metre away }. Gives what is to be drawn now, near ones first, and asks for what is missing. */
  choose(eye, now) {
    const { root } = this, list = [], wanted = [], P = eye.planes; // prettier-ignore
    this.clock++;
    // Which sides of the view a tile still has to be asked about, or -1 when it lies outside of it.
    const inside = (t, mask) => {
      const { x0, z0, span } = t, dx = Math.max(x0 - eye.x, 0, eye.x - x0 - span), dz = Math.max(z0 - eye.z, 0, eye.z - z0 - span), flat2 = dx * dx + dz * dz, top = t.top - flat2 / CURVE + 4, low = t.low - (Math.sqrt(flat2) + span * 1.5) ** 2 / CURVE - 4; // prettier-ignore
      for (let k = 0; k < P.length / 4; k++) {
        if (!(mask & (1 << k))) continue;
        const a = P[k * 4], b = P[k * 4 + 1], c = P[k * 4 + 2], d = P[k * 4 + 3]; // prettier-ignore
        if (a * (a > 0 ? x0 + span : x0) + b * (b > 0 ? top : low) + c * (c > 0 ? z0 + span : z0) + d < 0) return -1;
        if (a * (a > 0 ? x0 : x0 + span) + b * (b > 0 ? low : top) + c * (c > 0 ? z0 : z0 + span) + d > 0) mask &= ~(1 << k);
      }
      const dy = Math.max(low - eye.y, 0, eye.y - top);
      t.far = Math.max(Math.sqrt(flat2 + dy * dy), 1);
      return mask;
    };
    const visit = (t, mask, draw) => {
      const need = t.span / 512 / (t.far * eye.dot); // points of the picture for one of the tile
      t.need = need;
      if (t.state !== 2) wanted.push(t);
      else t.used = this.clock;
      const split = t.kids && need > eye.fine, masks = split && t.kids.map(k => inside(k, mask)); // prettier-ignore
      if (draw && t.state === 2 && !(split && t.kids.some((k, i) => k.state === 2 && masks[i] >= 0))) {
        // A finer tile grows out of the coarser one that stood here a picture ago; whatever comes into view, or takes the place of finer ones, is simply there.
        if (t.lent) t.born = this.still ? now - 1e4 : now;
        else if (t.last !== this.clock - 1) t.born = !this.still && [t.up, t.up?.up, t.up?.up?.up].some(u => u?.last === this.clock - 1) ? now : now - 1e4;
        t.lent = false;
        t.last = this.clock;
        list.push(t);
        draw = false;
      }
      if (split) t.kids.forEach((k, i) => {
        if (masks[i] < 0) return;
        // Some of its quarters are here and one is not: that one alone is lent the coarser picture. (Once the coarse tile took the place of all four, and sharp land went soft whenever its neighbour came into view.)
        const lent = draw && t.state === 2 && k.state !== 2;
        if (lent) (k.lent = true), (k.last = this.clock), list.push(k);
        visit(k, masks[i], draw && !lent);
      }); // prettier-ignore
    };
    visit(root, inside(root, (1 << (P.length / 4)) - 1), true);
    wanted.sort((a, b) => a.l - b.l < -1 ? -1 : a.l - b.l > 1 ? 1 : b.need / (1 + b.l * 0.2) - a.need / (1 + a.l * 0.2)); // prettier-ignore
    for (const t of wanted) {
      const along = t.lot && this.coming.get(t.lot.file); // its file is on the way already
      if (this.busy >= this.many && !along) { if (t.lot) continue; break; } // prettier-ignore
      if (t.state || (t.wait ?? 0) > now || (t.up && !t.up.state)) continue;
      t.state = 1;
      if (t.lot) this.coming.set(t.lot.file, (along ?? 0) + 1);
      if (!along) this.busy++;
      this.worker.postMessage({ key: t.key, url: new URL(`${this.base}t/${t.lot ? t.lot.file : `${t.l}/${t.x}_${t.y}`}.bin${this.stamp}`, location.href).href, lot: t.lot && [t.lot.many, t.lot.which] });
    }
    this.missing = wanted.length;
    if (this.clock % 30 === 0) this.#tidy();
    return list.sort((a, b) => a.far - b.far);
  }
  #tidy() {
    const have = [...this.all.values()].filter(t => t.state === 2);
    if (have.length <= this.most) return;
    // Whoever has children here stays: they are told by what it knows.
    const free = have.filter(t => t.l > 3 && t.used < this.clock - 60 && !t.kids?.some(k => k.state)).sort((a, b) => a.used - b.used);
    for (const t of free.slice(0, have.length - this.most)) this.#drop(t);
  }
  /** The tiles that have trees or houses on them. */
  standing() {
    return [...this.all.values()].filter(t => t.stand);
  }
  /** The tiles that tell the land of a square at cells this large, coarse ones first. */
  over(x, z, size, cell) {
    const out = [], visit = t => { // prettier-ignore
      if (t.state !== 2 || t.x0 >= x + size || t.z0 >= z + size || t.x0 + t.span <= x || t.z0 + t.span <= z) return;
      out.push(t);
      if (t.span / CELLS > cell * 1.01 && t.kids) t.kids.forEach(visit);
    };
    visit(this.root);
    return out.sort((a, b) => a.l - b.l);
  }
  /** How high the land stands here, as finely as it is known by now. */
  height(x, z) {
    const p = this.last;
    let t = p && x >= p.x0 && z >= p.z0 && x < p.x0 + p.span && z < p.z0 + p.span && p.state === 2 ? p : this.root;
    if (t.state !== 2) return 0;
    for (;;) {
      const k = t.kids?.[(x >= t.x0 + t.span / 2) + (z >= t.z0 + t.span / 2) * 2];
      if (!k || k.state !== 2) break;
      t = k;
    }
    this.last = t;
    const u = Math.min(Math.max(((x - t.x0) / t.span) * CELLS, -2), CELLS + 2) + EXTRA, w = Math.min(Math.max(((z - t.z0) / t.span) * CELLS, -2), CELLS + 2) + EXTRA, i = Math.floor(u), j = Math.floor(w), f = u - i, g = w - j, o = j * WIDE + i, { v } = t; // prettier-ignore
    return t.lo + t.by * ((v[o] * (1 - f) + v[o + 1] * f) * (1 - g) + (v[o + WIDE] * (1 - f) + v[o + WIDE + 1] * f) * g);
  }
  close() {
    this.worker.terminate();
    for (const t of this.all.values()) if (t.state === 2) for (const k of ['high', 'lean', 'paint', 'bare']) this.gl.deleteTexture(t[k]);
  }
}
