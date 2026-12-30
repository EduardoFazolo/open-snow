// The walls of all villages are one list of 170,000 triangles, and 70 to 99 % of them lie beside the picture or behind a mountain. Here they stand in blocks of 128 m, one after
// the other, and only the stretches of the list that hold a block somebody may see are drawn. When in doubt a block is drawn: a missing house is worse than a slow one.
// Beside the picture: asked in every picture with the very eye it is drawn from, so a turn on the spot finds everything there.
// Behind the mountain: true only if the LOWEST ground (`ground.low`) of a whole patch stands over every line from the eye to the block. It is worked out for all eyes in a box round the
// place he is at, so it stays true while he rides on; whoever leaves the box before it was asked again sees the block drawn.
export const BLOCK = 128,
  ROOM = 32, // half the width of that box, metres
  UP = 12; // and how far the eye may climb in it
const CURVE = 14800000, // the ground sinks away with the bend of the earth, the houses do not (src/terrain-view.js)
  SPARE = 3, // metres the drawn ground may lie lower than its map: tracks, coarser triangles
  ASKED = 6, // blocks asked in one picture
  MOST = 12, // stretches in one picture
  GAP = 1500; // so few triangles between two stretches are drawn along: cheaper than one more call

/** Does the mountain hide the whole box a..b (x, y, z each) from every eye within ROOM of `eye` and at most UP above it? slack: how far off the drawn crest may be, metres per metre.
    Gives where on the way (0 to 1) the ground stands in between, 0 if it is not certain. first: where it stood last time. */
export function behind(low, west, north, eye, a, b, slack, first = 0) {
  const x = (a[0] + b[0]) / 2 - eye.x,
    z = (a[2] + b[2]) / 2 - eye.z,
    hx = (b[0] - a[0]) / 2,
    hz = (b[2] - a[2]) / 2,
    d = Math.hypot(x, z),
    most = d + Math.hypot(hx + ROOM, hz + ROOM),
    y = eye.y + UP,
    rise = b[1] - y,
    end = 1 - (Math.hypot(hx, hz) + ROOM) / d,
    { data, w, h } = low;
  // All lines from the box round the eye to the block pass, at the share f of the way, through this patch, none higher than `y + rise * f`.
  const closed = f => {
    const far = f * most + ROOM,
      line = y + rise * f + SPARE + slack * far + (far * far) / CURVE,
      px = (eye.x + x * f - west) / 8,
      pz = (eye.z + z * f - north) / 8,
      i = Math.floor(px),
      j = Math.floor(pz);
    if (!(i >= 0 && j >= 0 && i < w && j < h) || !(data[j * w + i] > line)) return false; // the middle alone nearly always says no
    const rx = ((1 - f) * ROOM + f * hx) / 8,
      rz = ((1 - f) * ROOM + f * hz) / 8,
      i0 = Math.floor(px - rx),
      i1 = Math.floor(px + rx),
      j0 = Math.floor(pz - rz),
      j1 = Math.floor(pz + rz);
    if (i0 < 0 || j0 < 0 || i1 >= w || j1 >= h) return false;
    for (let q = j0; q <= j1; q++) for (let p = i0; p <= i1; p++) if (!(data[q * w + p] > line)) return false;
    return true;
  };
  if (first > 0 && first < end && closed(first)) return first;
  for (let s = ROOM + 8; s < end * d; s += Math.max(20, s * 0.02)) if (closed(s / d)) return s / d;
  return 0;
}

/** Where a block comes in the list: along a curve that never jumps, so that what stands together lies together. */
const along = (x, z) => {
  let d = 0;
  for (let s = 128; s > 0; s >>= 1) {
    const rx = x & s ? 1 : 0,
      rz = z & s ? 1 : 0;
    d += s * s * ((3 * rx) ^ rz);
    if (!rz) {
      if (rx) (x = 255 - x), (z = 255 - z);
      [x, z] = [z, x];
    }
  }
  return d;
};

export class Unseen {
  off = false; // everything is drawn, to compare
  drawn = 0; // pictures since the rehearsal
  slack = 0;
  extra = []; // the stretches after the first: start and count in turns
  /** Puts the first `count` numbers of the list into blocks. Inside a block the old order stays: of two walls in the very same place the later one is seen. */
  constructor(geometry, ground, vertices, index, count) {
    Object.assign(this, { geometry, ground, end: count, fixed: count });
    const of = new Uint16Array(count / 3),
      ids = new Map(),
      made = [];
    let key, id;
    for (let i = 0; i < count; i += 3) {
      const o = index[i] * 10,
        x = Math.floor(vertices[o] / BLOCK),
        z = Math.floor(vertices[o + 2] / BLOCK),
        k = x * 4096 + z;
      if (k !== key) {
        key = k;
        id = ids.get(k);
        if (id === undefined) {
          ids.set(k, (id = made.length));
          made.push({ id, at: along((x + 128) & 255, (z + 128) & 255), a: [Infinity, Infinity, Infinity], b: [-Infinity, -Infinity, -Infinity], n: 0 });
        }
      }
      const { a, b } = made[id];
      of[i / 3] = id;
      made[id].n += 3;
      for (let j = 0; j < 3; j++)
        for (let v = index[i + j] * 10, c = 0; c < 3; c++) {
          const q = vertices[v + c];
          if (q < a[c]) a[c] = q;
          if (q > b[c]) b[c] = q;
        }
    }
    this.blocks = made.sort((p, q) => p.at - q.at);
    const next = new Uint32Array(made.length),
      was = index.slice(0, count);
    const many = made.length;
    this.box = new Float32Array(many * 6); // all of them in one piece: 705 small objects, asked once a picture, cost the page six times as long
    this.asked = new Float32Array(many * 4).fill(NaN); // from where each was asked last, and where on the way the mountain stood in between (0: nowhere)
    let start = 0;
    this.blocks.forEach((q, i) => {
      q.start = next[q.id] = start;
      start += q.n;
      this.box.set([...q.a, ...q.b], i * 6);
      q.a = this.box.subarray(i * 6, i * 6 + 3);
      q.b = this.box.subarray(i * 6 + 3, i * 6 + 6);
    });
    for (let i = 0; i < count; i += 3) {
      const o = next[of[i / 3]];
      next[of[i / 3]] += 3;
      index[o] = was[i];
      index[o + 1] = was[i + 1];
      index[o + 2] = was[i + 2];
    }
  }
  /** Behind the blocks follow the balconies near him, always drawn: up to here. */
  near(end) {
    this.end = end;
    this.whole();
  }
  /** All of it: for the sun, which sees what the eye does not, and while a start is rehearsed. */
  whole() {
    this.extra.length = 0;
    this.geometry.setDrawRange(0, this.end);
  }
  /** Right before a picture: cam as it will be drawn. pixel: how far off the drawn ground may be, metres per metre. */
  choose(cam, pixel, rehearsed) {
    this.drawn = rehearsed ? 0 : this.drawn + 1;
    if (this.off || this.drawn < 4) return this.whole(); // the chip has to have had all of it in its hands once
    const eye = cam.position,
      under = !(eye.y > this.ground.height(eye.x, eye.z)), // inside the mountain nothing is certain
      slack = Math.max(0.004, pixel * 1.5 + 0.002),
      { blocks, ground, box, asked } = this,
      P = this.#sides(cam);
    if (slack > this.slack) asked.fill(NaN);
    this.slack = Math.max(slack, this.slack);
    const seen = (this.seen ??= []);
    seen.length = 0;
    const last = this.last ?? 0,
      many = blocks.length;
    let now = 0;
    look: for (let k = 0; k < many; k++) {
      const i = k + last < many ? k + last : k + last - many, // whoever had to wait is asked first next time
        o = i * 6,
        u = i * 4;
      for (let p = 0; p < 20; p += 4) if (P[p] * box[P[p] > 0 ? o + 3 : o] + P[p + 1] * box[P[p + 1] > 0 ? o + 4 : o + 1] + P[p + 2] * box[P[p + 2] > 0 ? o + 5 : o + 2] + P[p + 3] < 0) continue look;
      if (!under) {
        const dx = Math.abs(eye.x - asked[u]),
          dy = eye.y - asked[u + 1],
          dz = Math.abs(eye.z - asked[u + 2]),
          near = asked[u + 3] ? 0.4 : 1; // whoever shows is drawn anyway, and may wait longer
        if (!(dx < ROOM * near && dz < ROOM * near && Math.abs(dy) < UP * near) && now < ASKED) {
          if (++now === ASKED) this.last = i + 1;
          asked[u + 3] = behind(ground.low, ground.west, ground.north, eye, blocks[i].a, blocks[i].b, this.slack, asked[u + 3]);
          asked[u] = eye.x;
          asked[u + 1] = eye.y;
          asked[u + 2] = eye.z;
          if (asked[u + 3]) continue;
        } else if (dx <= ROOM && dz <= ROOM && dy <= UP && asked[u + 3]) continue;
      }
      seen.push(i);
    }
    if (last) seen.sort((a, b) => a - b);
    this.#stretches(seen);
  }
  #stretches(seen) {
    const { blocks, extra, fixed, end } = this;
    for (let gap = GAP * 3; ; gap *= 2) {
      extra.length = 0;
      for (const i of seen) {
        const { start, n } = blocks[i],
          l = extra.length;
        if (l && start - extra[l - 2] - extra[l - 1] <= gap) extra[l - 1] = start + n - extra[l - 2];
        else extra.push(start, n);
      }
      if (end > fixed) {
        const l = extra.length;
        if (l && fixed - extra[l - 2] - extra[l - 1] <= gap) extra[l - 1] = end - extra[l - 2];
        else extra.push(fixed, end - fixed);
      }
      if (extra.length <= MOST * 2) break;
    }
    const [start = 0, n = 0] = extra.splice(0, 2);
    this.geometry.setDrawRange(start, n);
  }
  /** three.js draws one stretch of a thing. The others follow right behind it: everything they need is still set (called from `onAfterRender`). */
  rest(renderer) {
    const { extra } = this;
    if (!extra.length) return;
    const pass = renderer.backend.get(renderer._currentRenderContext).currentPass;
    for (let i = 0; i < extra.length; i += 2) pass.drawIndexed(extra[i + 1], 1, extra[i], 0, 0);
  }
  /** The four sides of the picture and the eye's own plane, a little wider: the smoothing shifts each picture by part of a point. */
  #sides(cam) {
    const P = cam.projectionMatrix.elements,
      V = cam.matrixWorldInverse.elements,
      out = (this.planes ??= new Float64Array(20)),
      row = (r, c) => P[r] * V[c * 4] + P[r + 4] * V[c * 4 + 1] + P[r + 8] * V[c * 4 + 2] + P[r + 12] * V[c * 4 + 3];
    for (let k = 0; k < 5; k++) {
      let long = 0;
      for (let c = 0; c < 4; c++) out[k * 4 + c] = row(3, c) * (k < 4 ? 1.01 : 1) + (k < 4 ? row(k >> 1, c) * (k & 1 ? -1 : 1) : 0);
      long = Math.hypot(out[k * 4], out[k * 4 + 1], out[k * 4 + 2]);
      for (let c = 0; c < 4; c++) out[k * 4 + c] /= long;
      out[k * 4 + 3] += 2; // metres
    }
    return out;
  }
}
