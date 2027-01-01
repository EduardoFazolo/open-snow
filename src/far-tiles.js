// Which tiles of the far ground to draw, and how fine. Every tile knows how far its flat triangles miss the real surface
// (tools/bake_tiles.py), so a needle gets small triangles and a smooth slope gets large ones, and nothing is ever off by more than about a pixel.
export const HALF = 49152,
  QUADS = 32,
  STEPS = [512, 256, 128, 64, 32, 16, 8, 4],
  MOST = 4096;
const CURVE = 14800000,
  RAYS = 720,
  RINGS = 110,
  NEAR = 40,
  GROW = 1.066,
  LONG = 10, // metres
  AT_ONCE = 90;
/** How far out each ring lies, and how much the earth has bent away there, with 6 m to spare. */
const FAR = Float64Array.from({ length: RINGS }, (_, k) => NEAR * GROW ** k),
  LOW = FAR.map(d => 6 + (d * d) / CURVE),
  OPEN = -1e6; // no ground stands in the way: lower than anything can be seen at, also right below an eye 90 km up

export class FarTiles {
  /** Four numbers per tile to draw: corner x, corner z, step, how far its skirt hangs down. */
  list = new Float32Array(MOST * 4);
  count = 0;
  /** seen: the faults in the buffer are counted by the area one sees, walls and all (`"tiles": "seen"` in terrain.json). */
  constructor(buffer, seen = false) {
    this.seen = seen;
    this.size = STEPS.map(s => (2 * HALF) / (QUADS * s));
    let o = 0;
    this.level = this.size.map(n => {
      const a = { n, fault: new Uint16Array(buffer, o, n * n * 3), low: new Int16Array(buffer, o, n * n * 3) };
      o += n * n * 6;
      return a;
    });
    this.peak = this.level[0].low.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v / 2) : m), 0) + 50; // nothing stands higher, with today's snow on it
  }
  /** The skyline all round as seen from the eye, a few directions per frame: for each direction, how high the ground rises up to every
      distance. A tile below the skyline in front of it is hidden, and in mountains most of them are.
      What a direction showed holds for LONG metres of the eye's way. After that it hides nothing until it has been looked at again: more is drawn, and nothing can be missing.
      (Once only a jump of 40 m from one picture to the next made it forget: on a flight up over the mountain, and past a crest at speed, a third of the ground was gone for a few pictures.) */
  horizon(height, x, y, z) {
    const first = !this.rise;
    if (first) {
      this.rise = new Float32Array(RAYS * RINGS).fill(OPEN);
      this.when = new Float64Array(RAYS); // how far the eye had come when it looked there
      this.went = this.turn = this.known = 0;
    }
    const step = first ? 0 : Math.hypot(x - this.wasX, y - this.wasY, z - this.wasZ);
    this.went += step;
    this.wasX = x;
    this.wasY = y;
    this.wasZ = z;
    for (let r; this.known && this.went - this.when[(r = (this.turn + 1 + RAYS - this.known) % RAYS)] > LONG; this.known--) this.rise.fill(OPEN, r * RINGS, (r + 1) * RINGS);
    // So many that the round is done within 8 m of that way, if that can be: all of them at one go would stop the picture for 10 ms or more. In fast flight there is no use in looking.
    let rays = first ? RAYS : step > LONG / 4 ? 0 : Math.min(AT_ONCE, Math.max(this.known < RAYS ? AT_ONCE : 0, Math.ceil((step * 1.25 * RAYS) / LONG)));
    for (; rays > 0; rays--) {
      const r = (this.turn = (this.turn + 1) % RAYS),
        a = (r / RAYS) * 2 * Math.PI,
        sx = Math.sin(a),
        sz = -Math.cos(a),
        o = r * RINGS;
      let top = OPEN,
        k = 0;
      for (; k < RINGS; k++) {
        const d = FAR[k];
        if (top * d > this.peak - y && top > 0) break; // behind this even the highest mountain is hidden: no need to look how high it is
        top = Math.max(top, (height(x + sx * d, z + sz * d) - LOW[k] - y) / d);
        this.rise[o + k] = top;
      }
      this.rise.fill(top, o + k, o + RINGS);
      this.when[r] = this.went;
      if (this.known < RAYS) this.known++;
    }
  }
  #hidden(x0, z0, w, top, near) {
    if (!this.rise || near < NEAR * 2) return false;
    const k = Math.min(RINGS - 1, Math.floor(Math.log(near / NEAR) / Math.log(GROW)) - 1);
    if (k < 0) return false;
    const mid = Math.atan2(x0 + w / 2 - this.x, -(z0 + w / 2 - this.z)),
      dx = x0 + w / 2 - this.x,
      dz = z0 + w / 2 - this.z,
      half = Math.atan2(w * 0.7072, Math.sqrt(dx * dx + dz * dz)),
      a = Math.floor(((mid - half) / (2 * Math.PI)) * RAYS),
      b = Math.ceil(((mid + half) / (2 * Math.PI)) * RAYS),
      e = (top - this.y) / near; // the steepest it could be seen at when it stands above the eye
    const up = top > this.y ? e : (top - this.y) / (near + w * 1.42);
    for (let r = a; r <= b; r++) if (this.rise[(((r % RAYS) + RAYS) % RAYS) * RINGS + k] < up + 0.004) return false;
    return true;
  }
  /** eye: x, y, z. planes: 5 x (nx, ny, nz, d), inside is positive. hole: half width of the square round (hx, hz) the near ground already covers.
      pixel: size of a pixel one metre away. wrong: how many pixels a crest may be off. least: triangles smaller than this many pixels cost far more
      paint than they show, so nothing is split below it. */
  choose(x, y, z, planes, hx, hz, hole, pixel, wrong = 1, least = 3) {
    this.count = 0;
    Object.assign(this, { x, y, z, hx, hz, hole, sharp: pixel * wrong, least: pixel * least });
    this.p = planes;
    for (let j = 0; j < this.size[0]; j++) for (let i = 0; i < this.size[0]; i++) this.#visit(0, i, j, 31);
    return this.count;
  }
  #visit(l, i, j, mask) {
    const L = this.level[l],
      s = STEPS[l],
      w = QUADS * s,
      x0 = i * w - HALF,
      z0 = j * w - HALF,
      o = (j * L.n + i) * 3;
    // wholly under the near ground
    if (x0 > this.hx - this.hole && x0 + w < this.hx + this.hole && z0 > this.hz - this.hole && z0 + w < this.hz + this.hole)
      return;
    const dx = Math.max(x0 - this.x, 0, this.x - x0 - w),
      dz = Math.max(z0 - this.z, 0, this.z - z0 - w),
      far2 = (Math.abs(x0 + w / 2 - this.x) + w / 2) ** 2 + (Math.abs(z0 + w / 2 - this.z) + w / 2) ** 2,
      top = L.low[o + 2] / 2 - (dx * dx + dz * dz) / CURVE,
      low = L.low[o + 1] / 2 - far2 / CURVE,
      P = this.p;
    for (let k = 0; k < 5; k++) {
      if (!(mask & (1 << k))) continue;
      const a = P[k * 4],
        b = P[k * 4 + 1],
        c = P[k * 4 + 2],
        d = P[k * 4 + 3];
      if (a * (a > 0 ? x0 + w : x0) + b * (b > 0 ? top : low) + c * (c > 0 ? z0 + w : z0) + d < 0) return;
      if (a * (a > 0 ? x0 : x0 + w) + b * (b > 0 ? low : top) + c * (c > 0 ? z0 : z0 + w) + d > 0) mask &= ~(1 << k); // wholly inside: its children need not ask
    }
    const flat = Math.sqrt(dx * dx + dz * dz);
    if (this.#hidden(x0, z0, w, top, flat)) return;
    const dy = Math.max(low - this.y, 0, this.y - top),
      dist = Math.sqrt(dx * dx + dz * dz + dy * dy),
      fault = L.fault[o] / 100,
      allowed = this.sharp * dist,
      // On a wall a step of 16 m is 60 m tall, and what lies on the ridge above hung down it as a smooth curtain: far off the truth, a triangle may measure a third.
      least = this.seen ? this.least * Math.min(1, Math.max(1 / 3, (2.5 * allowed) / fault)) : this.least;
    if (fault > allowed && l < STEPS.length - 1 && s / 2 > least * dist) {
      for (let k = 0; k < 4; k++) this.#visit(l + 1, i * 2 + (k & 1), j * 2 + (k >> 1), mask);
      return;
    }
    if (this.count >= MOST) return;
    const q = this.count++ * 4;
    this.list[q] = x0;
    this.list[q + 1] = z0;
    this.list[q + 2] = s;
    this.list[q + 3] = fault * 1.5 + allowed * 2 + 0.5; // enough to close any gap to a coarser neighbour
  }
}
