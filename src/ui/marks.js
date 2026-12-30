// What is written on the mountain while it is seen from above: the runs in their own colours, the lifts, the names of the peaks, where he is and the way he came.
// Drawn flat over the picture, but every point asks the ground whether it can be seen from here, so a line goes behind a ridge as a real one would.
import { mountain } from '../mountain.js';
import { Matrix4 } from 'three';
import { LEVEL } from './level.js';
import { settings } from '../settings.js';
import { high } from './units.js';
import { alone } from '../../site/summits.js';
const { abs, exp, hypot, max, min, round, sin, cos, PI } = Math,
  clamp = (v, a, b) => min(max(v, a), b),
  soft = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x)),
  FONT = '"Avenir Next",Avenir,system-ui,sans-serif',
  STEP = 36, // metres between two points of a line
  SLICES = 8; // a point asks again after so many pictures
/** Points along a line of [x, z] at an even distance, with their height over the ground. */
function even(pts, ground, up) {
  const out = [];
  let left = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1],
      [bx, bz] = pts[i],
      L = hypot(bx - ax, bz - az);
    for (; left < L; left += STEP) {
      const x = ax + ((bx - ax) * left) / L,
        z = az + ((bz - az) * left) / L;
      out.push(x, ground.height(x, z) + up, z);
    }
    left -= L;
  }
  const [x, z] = pts.at(-1);
  out.push(x, ground.height(x, z) + up, z);
  return out;
}
export class Marks {
  run = null; // one of his old runs, looked at from the list (src/ghost/): x, y, z, and null for a gap
  way = []; // the way he came: x, y, z, and a gap where he was set down somewhere else
  age = 0;
  slice = 0;
  spot = null; // what lies under the pointer
  constructor(canvas, { ground, resort, cam }) {
    Object.assign(this, { canvas, ground, cam, c: canvas.getContext('2d'), data: resort.data });
  }
  /** Laid out when the mountain is opened for the first time (about 20 ms). */
  #lay() {
    const { ground, data } = this,
      P = [],
      lines = (this.lines = []);
    for (const p of data.pistes) {
      if (!LEVEL[p.level] || p.area || p.pts.length < 2) continue;
      const at = P.length / 3;
      P.push(...even(p.pts, ground, 2));
      const off = p.level === 'freeride' || p.kind === 'skitour'; // a tour on skins is no run, however it is graded
      lines.push({ at, n: P.length / 3 - at, color: LEVEL[off ? 'freeride' : p.level], dash: off, piste: p });
    }
    for (const l of data.lifts) {
      const at = P.length / 3;
      for (const [x, y, z] of l.pts) P.push(x, y + 6, z);
      lines.push({ at, n: P.length / 3 - at, lift: l });
    }
    this.points = new Float32Array(P);
    const n = P.length / 3;
    this.seen = new Float32Array(n); // 0..1, moves softly
    this.open = new Uint8Array(n);
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    // The same run lies on the map in several pieces. Its name stands once, on the longest.
    const names = new Map();
    for (const l of lines) if (l.piste?.name && l.n > (names.get(l.piste.name)?.n ?? 5)) names.set(l.piste.name, l);
    const far = alone(data.peaks ?? []);
    this.names = [
      ...mountain.places.map(([name, x, z], i) => ({ name, x, z, y: ground.height(x, z) + 20, kind: 'village', rank: 1e5 - i })),
      ...(ground.jumps ?? []).slice(0, 1).map(j => ({ name: 'Snowpark', x: j.x, z: j.z, y: ground.height(j.x, j.z) + 4, kind: 'park', rank: 9e4 })),
      ...(data.peaks ?? []).map((p, i) => ({ name: p.name, ele: +(p.ele ?? 0), x: p.x, z: p.z, y: ground.height(p.x, p.z) + 4, kind: 'peak', rank: far[i] })),
      ...[...names.values()].map(l => {
        const o = (l.at + (l.n >> 1)) * 3;
        return { name: l.piste.name, x: P[o], y: P[o + 1], z: P[o + 2], kind: 'run', rank: l.n / 1000, color: l.color };
      }),
    ].sort((a, b) => b.rank - a.rank);
    for (const m of this.names) m.a = m.open = 0;
    settings.on('ride.units', () => {
      for (const m of this.names) if (m.ele) m.sub = high(m.ele);
    });
  }
  start(x, z) {
    if (!this.points) this.#lay();
    this.age = 0;
    this.from = [x, z];
    this.reach = this.points.reduce((d, v, i, P) => (i % 3 ? d : max(d, hypot(v - x, P[i + 2] - z))), 14000 - STEP) + STEP; // as far as the farthest run: a large resort is 20 km long
    this.seen.fill(0);
    for (const m of this.names) m.a = 0;
  }
  /** Can this point be seen from the camera? Walks towards it and asks the ground on the way. */
  #sees(x, y, z) {
    const { ground } = this,
      p = this.cam.position,
      dx = p.x - x,
      dy = p.y - y,
      dz = p.z - z,
      L = hypot(dx, dy, dz);
    for (let s = 40; s < L; s = s * 1.32 + 10) {
      const k = s / L,
        h = y + dy * k;
      if (h > mountain.maps.top) return true;
      if (ground.height(x + dx * k, z + dz * k) > h + 8) return false;
    }
    return true;
  }
  /** Notes where he is; a jump of more than 60 m starts a new piece. */
  track(p) {
    const w = this.way,
      l = w.at(-1);
    if (l) {
      const d = hypot(p.x - l[0], p.z - l[2]);
      if (d < 9) return;
      if (d > 60) w.push(null);
    }
    w.push([p.x, p.y + 1.5, p.z]);
    if (w.length > 3000) w.splice(0, 300);
  }
  /** mouse: { x, y } in the page or null. ground: the point under it. show 0..1 fades all of it. taken: where words of the screens stand, [left, top, right, bottom] each:
      no name is written there. */
  draw(dt, { mouse, hit, show, you, far, taken = [] }) {
    const { c, canvas, points: P, cam } = this;
    if (!P) return;
    const ratio = min(devicePixelRatio, 2),
      W = innerWidth,
      H = innerHeight;
    if (canvas.width !== round(W * ratio) || canvas.height !== round(H * ratio)) {
      canvas.width = round(W * ratio);
      canvas.height = round(H * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, W, H);
    this.spot = null;
    if (show < 0.01) return;
    this.age += dt;
    const m = (this.m ??= new Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements,
      put = (x, y, z, o) => {
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w < 1) return false;
        o[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W;
        o[1] = (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * H;
        return true;
      },
      o = [0, 0],
      { seen, open, sx, sy } = this,
      n = seen.length,
      quick = 1 - exp(-9 * dt),
      wave = this.reach * soft(0.1, 2.6, this.age) ** 1.4, // the lines run out from where he is
      [fx, fz] = this.from,
      slice = (this.slice = (this.slice + 1) % SLICES);
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const x = P[k],
        y = P[k + 1],
        z = P[k + 2];
      if (!put(x, y, z, o) || o[0] < -80 || o[1] < -80 || o[0] > W + 80 || o[1] > H + 80) {
        sx[i] = NaN;
        continue;
      }
      sx[i] = o[0];
      sy[i] = o[1];
      if (i % SLICES === slice) open[i] = hypot(x - fx, z - fz) < wave && this.#sees(x, y, z) ? 1 : 0;
      seen[i] += (open[i] - seen[i]) * quick;
    }
    c.lineJoin = c.lineCap = 'round';
    const wide = clamp(3.2 - far / 3200, 1.5, 3);
    // The run nearest to the pointer.
    let best = 15,
      over = null;
    if (mouse)
      for (const l of this.lines) {
        if (!l.piste) continue;
        for (let i = l.at; i < l.at + l.n; i++) {
          const d = hypot(sx[i] - mouse.x, sy[i] - mouse.y);
          if (d < best && seen[i] > 0.5) (best = d), (over = [l, i]);
        }
      }
    const name = over && (over[0].piste.name || over[0]);
    // Lines of one colour and one strength in one stroke. Four strengths are enough for the eye.
    const bins = new Map();
    for (const l of this.lines) {
      const lit = name && l.piste && (l.piste.name || l) === name;
      let was = 0;
      for (let i = l.at + 1; i < l.at + l.n; i++) {
        const a = round(min(seen[i - 1], seen[i]) * 4);
        if (!a || !(sx[i - 1] === sx[i - 1]) || sx[i] !== sx[i]) {
          was = 0;
          continue;
        }
        const key = `${l.color ?? ''}|${a}|${+!!l.dash}|${+!!lit}`,
          b = bins.get(key) ?? bins.set(key, { l, a, lit, path: new Path2D() }).get(key);
        if (was !== a) b.path.moveTo(sx[i - 1], sy[i - 1]);
        b.path.lineTo(sx[i], sy[i]);
        was = a;
      }
    }
    const all = [...bins.values()].sort((a, b) => !!a.lit - !!b.lit),
      calm = this.run ? 0.5 : 1; // he looks at one of his own: the others step back
    for (const b of all) {
      const lift = !b.l.color;
      c.globalAlpha = show * calm * (b.a / 4) * (lift ? 0.55 : b.lit ? 1 : 0.62) * (name && !b.lit ? 0.75 : 1);
      c.strokeStyle = '#fff';
      c.setLineDash(b.l.dash ? [5, 6] : []);
      c.lineWidth = lift ? 1 : wide + (b.lit ? 4.5 : 1.8);
      c.stroke(b.path);
      if (lift) continue;
      c.globalAlpha = show * calm * (b.a / 4) * (name && !b.lit ? 0.75 : 1);
      c.strokeStyle = b.l.color;
      c.lineWidth = wide + (b.lit ? 1.4 : 0);
      c.stroke(b.path);
    }
    // The way he came, as footprints on a map: white dashes that come out of him.
    c.globalAlpha = show;
    c.strokeStyle = '#fff';
    c.shadowColor = 'rgba(8,20,38,.7)';
    c.shadowBlur = 5;
    c.lineWidth = 2.6;
    c.lineCap = 'butt';
    c.setLineDash([9, 7]);
    c.beginPath();
    const count = this.way.length,
      upTo = count - round(count * soft(0.5, 2.8, this.age));
    let pen = false;
    for (let i = count - 1; i >= upTo; i--) {
      const p = this.way[i];
      if (!p || !put(...p, o)) pen = false;
      else pen ? c.lineTo(...o) : c.moveTo(...o), (pen = true);
    }
    c.stroke();
    c.setLineDash([]);
    if (this.run) {
      c.lineCap = 'round';
      c.beginPath();
      let on = false;
      for (const p of this.run)
        if (!p || !put(...p, o)) on = false;
        else on ? c.lineTo(...o) : c.moveTo(...o), (on = true);
      for (const [color, w] of [['#fff', wide + 4.5], ['#ff9a2e', wide + 1.5]]) {
        c.strokeStyle = color;
        c.lineWidth = w;
        c.stroke();
      }
    }
    const here = you && put(you.x, you.y + 1, you.z, o) && [o[0] - 13, o[1] - 13, o[0] + 13, o[1] + 13];
    this.#words(dt, show, put, far, over && over[0].piste.name, here ? [...taken, here] : taken);
    if (you && put(you.x, you.y + 1, you.z, o)) {
      const t = (this.age * 0.55) % 1;
      c.globalAlpha = show * (1 - t) * 0.8;
      c.lineWidth = 1.6;
      c.strokeStyle = '#ffb35c';
      c.beginPath();
      c.arc(o[0], o[1], 7 + 24 * (1 - (1 - t) ** 3), 0, 7);
      c.stroke();
      c.globalAlpha = show;
      c.fillStyle = '#ffb35c';
      c.strokeStyle = '#fff';
      c.lineWidth = 2.4;
      c.beginPath();
      c.arc(o[0], o[1], 6, 0, 7);
      c.fill();
      c.stroke();
    }
    if (hit) this.#ring(over ? { x: P[over[1] * 3], y: P[over[1] * 3 + 1], z: P[over[1] * 3 + 2] } : hit, dt, put, far, show, !!over);
    else this.ring = null;
    c.globalAlpha = 1;
    c.shadowBlur = 0;
    if (over) this.spot = { x: P[over[1] * 3], y: P[over[1] * 3 + 1], z: P[over[1] * 3 + 2], piste: over[0].piste };
    else if (hit) this.spot = { x: hit.x, y: hit.y, z: hit.z };
  }
  /** A ring that lies on the snow where he would be set down. It glides after the pointer and is drawn to a run. */
  #ring(to, dt, put, far, show, on) {
    const { c, ground } = this,
      r = (this.ring ??= { ...to, k: 0 }),
      e = 1 - exp(-22 * dt),
      o = [0, 0];
    r.x += (to.x - r.x) * e;
    r.z += (to.z - r.z) * e;
    r.k += ((on ? 1 : 0) - r.k) * (1 - exp(-12 * dt));
    const size = far * (0.017 - 0.005 * r.k);
    for (const [k, w, a] of [[1, 2.4, 1], [0.12, 4, 1]]) {
      c.beginPath();
      for (let i = 0; i <= 28; i++) {
        const t = (i / 28) * 2 * PI,
          x = r.x + sin(t) * size * k,
          z = r.z + cos(t) * size * k;
        if (put(x, ground.height(x, z) + 2, z, o)) i ? c.lineTo(...o) : c.moveTo(...o);
      }
      c.globalAlpha = show * a;
      c.strokeStyle = '#fff';
      c.lineWidth = w;
      c.stroke();
    }
  }
  #words(dt, show, put, far, lit, rooms) {
    const { c } = this,
      W = innerWidth,
      H = innerHeight,
      taken = [],
      poles = [],
      o = [0, 0],
      e = 1 - exp(-7 * dt),
      runs = soft(4200, 2600, far),
      slice = (this.turn = ((this.turn ?? 0) + 1) % 6);
    c.textAlign = 'center';
    this.names.forEach((n, i) => {
      if (n.kind === 'run' && runs <= 0) return void (n.a = 0);
      if (!put(n.x, n.y, n.z, o)) return void (n.a = 0);
      const run = n.kind === 'run',
        big = n.kind === 'village' ? 17 : run ? 11.5 : 13,
        up = run ? 0 : n.kind === 'village' ? 34 : 26 + min(far / 400, 12),
        [x, y] = o;
      if (x < -100 || y < -20 || x > innerWidth + 100 || y > innerHeight + 60) return void (n.a = 0);
      if (i % 6 === slice || !n.a) n.open = this.#sees(n.x, n.y + 12, n.z);
      c.font = `${run ? 600 : 700} ${big}px ${FONT}`;
      c.letterSpacing = run ? '.02em' : '.09em';
      const text = run ? n.name : n.name.toUpperCase(),
        w = c.measureText(text).width / 2 + 9,
        top = y - up - big - (n.sub ? 14 : 0),
        low = y - up + (run ? 8 : 5),
        crossed = poles.some(p => abs(p[0] - x) < w - 4 && p[2] > top && p[1] < low) || (!run && taken.some(t => abs(t[0] - x) < t[2] - 4 && y + 4 > t[4] && low < t[5])), // no name on the pole of another
        clash = crossed || taken.some(t => abs(t[0] - x) < t[2] + w && abs(t[1] - y + up) < (run && t[3] ? 17 : 44)),
        cut = x - w < -4 || x + w > W + 4 || top < 2 || low > H - 2, // half a name at the edge of the picture says nothing
        covered = rooms.some(r => x + w > r[0] && x - w < r[2] && low > r[1] && top < r[3]);
      const want = !cut && !covered && n.open && !clash && !(run && n.name === lit) && this.age > 0.9 ? 1 : 0;
      if (want) taken.push([x, y - up, w, run, top, low]), run || poles.push([x, low, y + 4]);
      n.a += (want - n.a) * e;
      if (n.a < 0.02) return;
      c.globalAlpha = show * n.a * (run ? runs : 1);
      c.shadowColor = 'rgba(8,20,38,.75)';
      c.shadowBlur = 9;
      c.fillStyle = '#fff';
      const rise = (1 - n.a) * 8;
      if (!run) {
        c.fillRect(x - 0.75, y - up + 5 + rise, 1.5, max(up - 5 - rise, 0)); // the pole it stands on
        c.beginPath();
        c.arc(x, y, 2.6, 0, 7);
        c.fill();
      }
      c.fillText(text, x, y - up - (n.sub ? 14 : 0) + rise + (run ? 4 : 0));
      if (n.sub) {
        c.font = `500 11px ${FONT}`;
        c.letterSpacing = '.04em';
        c.fillText(n.sub, x, y - up + rise);
      }
      c.shadowBlur = 0;
    });
    c.letterSpacing = '0em';
  }
}
