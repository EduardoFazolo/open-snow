// Worked snow in the game's ground: hands change it (clay.js), a second core makes its surface (clay-work.js), and here it becomes part of the ground's own
// drawing. It is drawn in the ground's first step, as bare shape; the paint, light, air and shade are the ground's own, so there is no seam.
import { shelf } from '../mountain.js';
import * as THREE from 'three/webgpu';
import { Fn, float, attribute, cameraProjectionMatrix, cameraViewMatrix, instanceIndex, instancedArray, int, ivec2, mix, normalize, smoothstep, texture, varying, vec2, vec4 } from 'three/tsl';
import { uniform } from '../shared.js';
import { Clay, Floor, FINE, REACH, SIDE, SQUARE, B, tileOf } from './clay.js';
import { Keep, STEP, WIDE as PLACE, install, used } from './keep.js';
import { fold } from '../walls.js';

const WIDE = 5, POINTS = WIDE * 40 + 1, // squares measured in one go
  MAP = 1024, TEXEL = 0.016, SPAN = MAP * TEXEL, NEAR = 6.9, // the map of what the ground has to know: 16 m round him
  SLOT = 256, ROOMS = 256, // corners to a room, rooms to a sheet
  EACH = 8, SQUARES = 48; // surfaces and squares of the map that may arrive with one picture, when no hand is waiting for them

export class WorkedSnow {
  origin = null; // middle of all numbers sent to the chip
  busy = false;
  did = 0; // touches so far
  work = []; // all that the other core has to do, in order
  cols = new Map();
  laid = new Map(); // squares that are in the map now
  lay = new Set(); // squares that have to go there
  parts = new Map();
  sheets = []; // the surface: as many meshes as it needs
  wait = new Map(); // surfaces that came back from the store, not yet drawn
  leave = new Set(); // surfaces of places that were let go
  back = new Set(); // places that came back and nobody has touched yet
  era = 0; // one more each time the numbers begin afresh
  from = uniform(new THREE.Vector3()); // the origin counted from the camera
  there = uniform(0); // 1: there is worked snow round him
  grainAt = uniform(new THREE.Vector3()); // the camera, counted from the corner of the 8 m it stands in
  /** own: added to the names under which the browser keeps it. wild(x, z): how much the wind has made of the snow there (src/wobble/drift.js). */
  constructor(ground, own = '', wild) {
    this.store = own;
    this.floor = new Floor((x, z) => ground.height(x, z));
    this.clay = new Clay(this.floor.height);
    this.bytes = new Uint8Array(MAP * MAP * 4);
    this.map = Object.assign(new THREE.DataTexture(this.bytes, MAP, MAP), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, needsUpdate: true });
    this.material = new THREE.MeshBasicNodeMaterial({ fog: false });
    const at = attribute('position', 'vec3').add(this.from), n = varying(attribute('tilt', 'vec4').xyz), l = varying(attribute('light', 'vec4'));
    this.material.vertexNode = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(at, 0)).xyz, 1));
    this.material.fragmentNode = vec4(fold({ n: normalize(n) }), l.x.add(3), l.y);
    this.mesh = this.#sheet().mesh;
    this.worker = new Worker(new URL('./clay-work.js', import.meta.url), { type: 'module', name: shelf('open-snow-shaped' + own) });
    this.worker.onmessage = ({ data }) => { if (data.done) this.busy = false; this.#hear(data); };
    this.keep = new Keep({
      clay: this.clay,
      height: (x, z) => ground.height(x, z),
      wild,
      send: (name, ...args) => { if (name === 'load') this.#middle(args[0]); this.work.push([name, args]); },
      settle: ids => { this.clay.settle(ids); this.work.push(['settle', [ids]]); },
      gone: t => this.#gone(t),
      unsaved: () => this.unsaved?.(),
    });
    this.work.push(['open', []]);
    globalThis.document?.addEventListener('visibilitychange', () => { if (!document.hidden) return; while (this.slow) this.#on(1e9); this.keep.hurry(); this.#send(); });
  }
  /** Forgets everything that was ever shaped, also what is stored. */
  forget() {
    this.slow = null;
    for (const t of [...this.clay.tiles.keys()]) this.clay.remove(t), this.#gone(t);
    this.floor.squares.clear();
    this.floor.last = null;
    this.keep.forget();
    this.forgot?.();
    this.wait.clear();
    this.work = this.work.filter(([n]) => n === 'middle' || n === 'sun' || n === 'open');
    this.work.push(['forget', [++this.era]]);
  }
  /** What the ground knows about a place: x dug away (above 0.5), y shade, z less sky. */
  seen(p) {
    const u = p.div(TEXEL).sub(0.5).toVar(), f = u.fract(), i = ivec2(u.floor()), one = (x, y) => texture(this.map).load(ivec2(i.x.add(x).bitAnd(MAP - 1), i.y.add(y).bitAnd(MAP - 1)));
    return mix(mix(one(0, 0), one(1, 0), f.x), mix(one(0, 1), one(1, 1), f.x), f.y).xyz;
  }
  /** Lumps of a finger's width in broken snow: xyz tilt, w paler or darker. near3: a place counted from the camera. */
  lumps(near3, px) {
    const q = near3.add(this.grainAt), t = this.terrain, one = (k, o) => t.slopeAt(q.mul(k).add(o));
    return vec4(
      one(48, 0).mul(0.13).mul(smoothstep(0.02, 0.006, px)).add(one(144, 3.7).mul(0.16).mul(smoothstep(0.007, 0.0022, px))).add(one(456, 9.1).mul(0.12).mul(smoothstep(0.0022, 0.0007, px))),
      t.noiseAt(q.mul(144).add(3.7)).sub(0.5).mul(0.05).mul(smoothstep(0.007, 0.0022, px)),
    );
  }
  join(terrain, renderer) {
    Object.assign(this, { terrain, renderer });
    terrain.group.add(this.mesh);
    const out = (this.heights = instancedArray(POINTS * POINTS, 'float')), corner = (this.corner = uniform(new THREE.Vector2()));
    this.measure = Fn(() => {
      const i = int(instanceIndex), p = vec2(i.mod(POINTS), i.div(POINTS)).mul(FINE).add(corner);
      out.element(instanceIndex).assign(terrain.snowDay.anchor(p, corner.add(1.6)).x.add(terrain.wobble ? terrain.wobble.look.rise(p, float(FINE), terrain.noise3) : 0));
    })().compute(POINTS * POINTS);
  }
  /** Behind the loading screen, once the ground has been drawn: the measuring runs once, and the two noises are made. */
  async prepare() {
    this.renderer.compute(this.measure);
    await this.renderer.getArrayBufferAsync(this.heights.value);
    const c = new Clay(() => 0); // a rehearsal on snow that nobody sees
    for (let i = 0; i < 12; i++) c.add(0, 0.02 * i, 0, 0.07, { seed: i }), c.take(0.1, 0, 0, 0.05), c.pat(0, 0.1, 0, 0.12), c.rub(0.1, 0, 0, 0.1), c.drag(0, 0.1, 0, 0, 0.01, 0, 0.08);
  }
  /** Is the ground known round a place, wide enough to work there? */
  ready(x, z, r = 0.6) {
    if (this.slow) return false; // first what is being set down
    const a = v => Math.floor((v - r) / SQUARE), b = v => Math.floor((v + r) / SQUARE);
    for (let k = a(z); k <= b(z); k++) for (let i = a(x); i <= b(x); i++) if (!this.floor.has(i, k)) return false;
    return this.keep.ready(x, z, r + 0.4);
  }
  /** Reads the height of the drawn ground back, 3 m round a place. */
  async know(x, z) {
    if (this.asking || !this.renderer) return;
    this.asking = true;
    try {
      const i0 = Math.round(x / SQUARE - WIDE / 2), k0 = Math.round(z / SQUARE - WIDE / 2);
      this.corner.value.set(i0 * SQUARE, k0 * SQUARE);
      this.renderer.compute(this.measure);
      const h = new Float32Array(await this.renderer.getArrayBufferAsync(this.heights.value));
      this.#around(x, h[(h.length / 2) | 0], z);
      const squares = [];
      for (let k = 0; k < WIDE; k++) for (let i = 0; i < WIDE; i++) {
        if (this.floor.has(i0 + i, k0 + k) && used(this.clay, i0 + i, k0 + k)) continue; // what he has worked on stays; the rest may have changed under boots and knees
        const data = new Float32Array(SIDE * SIDE);
        for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) data[a + SIDE * b] = h[i * 40 + a + POINTS * (k * 40 + b)];
        this.floor.put(i0 + i, k0 + k, data);
        squares.push({ i: i0 + i, k: k0 + k, data });
      }
      if (squares.length) this.work.push(['squares', [squares]]);
    } finally { this.asking = false; }
  }
  /** The middle of all numbers lies near him, or they are too coarse for the graphics chip. */
  #around(x, y, z) {
    const O = this.origin, far = O ? Math.hypot(x - O[0], z - O[2]) : 1e9;
    if (far < 300 || (far < 900 && this.clay.blocks.size)) return;
    if (!this.clay.blocks.size && !this.keep.coming) { // heights can only move while nothing lies there
      for (const id of [...this.parts.keys()]) this.#hide(id);
      this.clay.y0 = Math.round(y / STEP) * STEP;
    }
    this.origin = [x, this.clay.y0, z];
    for (const s of this.sheets) if (s.showing) {
      const p = s.geo.attributes.position, a = p.array;
      for (let i = 0; i < a.length; i += 3) (a[i] += O[0] - x), (a[i + 2] += O[2] - z);
      p.clearUpdateRanges();
      p.needsUpdate = true;
    }
    this.work.push(['middle', [[x, z], this.clay.y0, this.era]]);
  }
  #middle(t) {
    const x = (Math.floor(t / 8192) - 4096 + 0.5) * PLACE, z = ((t % 8192) - 4096 + 0.5) * PLACE;
    this.#around(x, this.keep.height(x, z), z);
  }
  /** One touch: here at once, on the other core with the next picture. */
  do(name, ...args) {
    while (this.slow) this.#on(1e9);
    this.work.push([name, args]);
    this.did++;
    const out = this.clay[name](...args);
    for (const b of this.clay.dirty) this.keep.touch(b);
    this.clay.dirty.clear();
    return out;
  }
  /** Somebody bursts through (`blow` in clay.js). What is gone is not drawn from this picture on, whatever the other core is still busy with. */
  blow(...how) { for (const id of this.do('blow', ...how)) this.wait.delete(id), this.#hide(id); }
  /** A large touch: the other core does it at once, here it goes on a little with every picture. */
  slowly(name, bits, ...args) {
    while (this.slow) this.#on(1e9);
    this.work.push([name, args]);
    this.did++;
    this.slow = this.clay[bits](...args);
  }
  #on(ms) {
    const end = performance.now() + ms;
    do if (this.slow.next().done) this.slow = null; while (this.slow && performance.now() < end);
    for (const b of this.clay.dirty) this.keep.touch(b);
    this.clay.dirty.clear();
  }
  /** Top of the snow at a place, or null where the ground is as it was. */
  top(x, z) { return this.clay.top(x, z) ?? (this.floor.has(Math.floor(x / SQUARE), Math.floor(z / SQUARE)) ? this.floor.height(x, z) : null); }
  /** Does a ball touch shaped snow here? */
  meets(p, r) {
    if (!this.origin || !this.clay.blocks.size) return false;
    for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = p.x + x * r * 0.7, Y = p.y + y * r * 0.7, Z = p.z + z * r * 0.7;
      if (this.clay.own(X, Z) && this.clay.at(X, Y, Z) < 0 && Y > this.floor.height(X, Z) + 0.01) return true;
    }
    return false;
  }
  /** Every frame, before the ground is drawn. */
  pass(eye, x, z) {
    const now = performance.now(), L = this.terrain.sunDir.value;
    if (this.slow) this.#on(1.6);
    else this.keep.step(Math.min((now - (this.then ?? now)) / 1000, 0.1), x, z); // never in the middle of a touch: both cores do the same things in the same order
    this.then = now;
    if (this.origin) {
      const O = this.origin;
      this.from.value.set(O[0] - eye.x, O[1] - eye.y, O[2] - eye.z);
      this.grainAt.value.set(eye.x - Math.floor(eye.x / 8) * 8, eye.y - Math.floor(eye.y / 8) * 8, eye.z - Math.floor(eye.z / 8) * 8);
      if (this.wait.size || this.leave.size) this.#arrive(x, z);
      else this.#tidy(now);
      if ((this.cols.size || this.laid.size) && (this.mx == null || Math.hypot(x - this.mx, z - this.mz) > 1)) this.#move(x, z);
      if (this.lay.size) this.#fill(SQUARES);
      const there = this.laid.size > 0;
      this.there.value = there ? 1 : 0;
      this.terrain.holes(there);
      for (const s of this.sheets) s.mesh.visible = s.showing > 0;
      for (const t of this.back) { if (this.keep.far(t, x, z) > 9) continue; if (this.clay.prepare(t, 0.4)) this.back.delete(t); break; } // before he can lay a hand on it
      if (!(now < this.swept)) (this.swept = now + 1000), this.#sweep(x, z);
    }
    if (this.busy) return;
    const s = this.clay.sun, turned = !this.told || L.x * s[0] + L.y * s[1] + L.z * s[2] < 0.99985;
    if (turned && (this.work.length || this.clay.blocks.size)) (this.clay.sun = [L.x, L.y, L.z]), this.work.unshift(['sun', [this.clay.sun, !!this.told]]), (this.told = true);
    if (this.work.length) this.#send();
    else if (this.clay.blocks.size && !this.asking && !this.slow && !(now < this.dim)) (this.dim = now + 250), this.#reach(x, z);
  }
  /** The ground is measured round his hands only. A low sun throws the shadow of what stands there much further: that ground is measured too, or the shadow ends in a straight cut. */
  #reach(x, z) {
    const L = this.clay.sun, flat = Math.hypot(L[0], L[2]) || 1, size = B * this.clay.cell, now = `${this.did} ${this.clay.blocks.size} ${Math.round(x / 4)} ${Math.round(z / 4)} ${L}`;
    if (this.reached === now) return;
    for (const [t, list] of this.clay.tiles) if (this.keep.far(t, x, z) < SPAN / 2 + REACH) for (const b of list) {
      const X = (b.i + 0.5) * size, Z = (b.k + 0.5) * size;
      const far = Math.min(REACH, ((b.j + 1) * size + this.clay.y0 - this.floor.height(X, Z)) * (flat / Math.max(L[1], 0.05)));
      for (let s = SQUARE / 2; s < far; s += SQUARE / 2) {
        const i = Math.floor((X - (L[0] / flat) * s) / SQUARE), k = Math.floor((Z - (L[2] / flat) * s) / SQUARE);
        if (!this.floor.has(i, k)) return void this.know((i + 0.5 - L[0] / flat) * SQUARE, (k + 0.5 - L[2] / flat) * SQUARE); // some of it now, the rest a moment later
      }
    }
    this.reached = now;
  }
  #send() {
    if (!this.work.length) return;
    this.busy = true;
    this.worker.postMessage(this.work);
    this.work = [];
  }
  /** Measured ground far from him and from everything shaped is let go. */
  #sweep(x, z) {
    const gone = [];
    for (const { i, k } of this.floor.squares.values()) {
      const X = (i + 0.5) * SQUARE, Z = (k + 0.5) * SQUARE;
      if (Math.hypot(X - x, Z - z) < 40) continue;
      let by = false;
      for (const t of this.clay.tiles.keys()) if (this.keep.far(t, X, Z) < 8) { by = true; break; }
      if (!by) gone.push([i, k]);
    }
    for (const [i, k] of gone) this.floor.delete(i, k);
    if (gone.length) this.work.push(['leave', [gone]]);
  }
  /** One more mesh with room for some 130 blocks. Never "dynamic": three.js sends such lists whole with every picture. */
  #sheet() {
    const geo = new THREE.BufferGeometry(), up = n => Array.from({ length: n }, (_, i) => n - 1 - i);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * SLOT * ROOMS), 3));
    geo.setAttribute('tilt', new THREE.BufferAttribute(new Int8Array(4 * SLOT * ROOMS), 4, true));
    geo.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(4 * SLOT * ROOMS), 4, true));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(6 * SLOT * ROOMS), 1));
    geo.setDrawRange(0, 0);
    const s = { geo, mesh: Object.assign(new THREE.Mesh(geo, this.material), { frustumCulled: false, renderOrder: -2, visible: false }), free: up(ROOMS), lists: up(ROOMS), used: new Uint8Array(ROOMS), showing: 0 };
    this.sheets.push(s);
    if (this.terrain) this.terrain.group.add(s.mesh);
    return s;
  }
  /** Sheets nobody needs any more. */
  #tidy(now) {
    if (this.sheets.length < 2) return;
    const s = this.sheets.find((s, i) => i && !s.showing);
    if (!s) return void (this.bare = now);
    if (now - (this.bare ?? now) < 3000) return;
    this.sheets.splice(this.sheets.indexOf(s), 1);
    this.terrain.group.remove(s.mesh);
    s.geo.dispose();
  }
  #hear(m) {
    if (m.skins) {
      if (m.era !== this.era) return;
      const dx = m.origin ? m.origin[0] - this.origin[0] : 0, dz = m.origin ? m.origin[1] - this.origin[2] : 0;
      for (const s of m.skins) {
        if (dx || dz) for (let i = 0; i < s.place.length; i += 3) (s.place[i] += dx), (s.place[i + 2] += dz);
        if (m.done) this.wait.delete(s.id), this.#show(s);
        else this.wait.set(s.id, s);
      }
      for (const c of m.cols) this.#know(c);
      if (m.done && this.lay.size) this.#fill(1e9);
      return;
    }
    if (m.at && this.keep.tiles.has(m.here)) install(this.clay, this.floor, m), this.clay.dirty.clear(), this.back.add(m.here);
    this.keep.hear(m);
  }
  /** Surfaces that hands do not wait for come and go a few at a time. */
  #arrive(x, z) {
    let n = this.near(x, z, 25) ? 3 * EACH : EACH; // right beside him they are missed
    for (const id of this.leave) {
      this.leave.delete(id);
      if (!this.clay.blocks.has(id)) this.#hide(id), n--;
      if (n <= 0) return;
    }
    for (const [id, s] of this.wait) {
      if (this.clay.blocks.has(id) && s.faces.length && !this.sheets.some(q => this.#fits(q, s))) return void this.#sheet(); // enough for one picture
      this.wait.delete(id);
      if (this.clay.blocks.has(id)) this.#show(s);
      if (--n <= 0) return;
    }
  }
  near(x, z, r) { for (const t of this.clay.tiles.keys()) if (this.keep.far(t, x, z) < r) return true; return false; }
  #gone(t) {
    this.back.delete(t);
    for (const id of this.parts.keys()) if (!this.clay.blocks.has(id)) this.leave.add(id);
    for (const [n, c] of this.cols) if (tileOf(c.i, c.k) === t) this.cols.delete(n), this.laid.has(n) && this.lay.add(n);
  }
  #fits(q, s) { return q.free.length >= Math.ceil(s.n / SLOT) && q.lists.length >= Math.ceil(s.faces.length / (6 * SLOT)); }
  /** The rooms of a block are given back. */
  #hide(id) {
    const was = this.parts.get(id);
    if (!was) return;
    const { sheet: q, at, in: lists } = was, index = q.geo.index;
    for (const i of at) q.free.push(i);
    for (const i of lists) {
      q.lists.push(i);
      q.used[i] = 0;
      index.array.fill(0, 6 * SLOT * i, 6 * SLOT * (i + 1));
      index.addUpdateRange(6 * SLOT * i, 6 * SLOT);
      index.needsUpdate = true;
    }
    q.showing--;
    this.parts.delete(id);
    this.#range(q);
  }
  #range(q) { q.geo.setDrawRange(0, (q.used.lastIndexOf(1) + 1) * 6 * SLOT); }
  #show(s) {
    this.#hide(s.id);
    if (!s.faces.length) return;
    const q = this.sheets.find(q => this.#fits(q, s)) ?? this.#sheet(), at = [], list = [], { position, tilt, light } = q.geo.attributes, index = q.geo.index;
    for (let a = 0; a < s.n; a += SLOT) {
      const i = q.free.pop(), b = Math.min(s.n, a + SLOT), o = i * SLOT;
      at.push(i);
      position.array.set(s.place.subarray(3 * a, 3 * b), 3 * o);
      tilt.array.set(s.tilt.subarray(4 * a, 4 * b), 4 * o);
      light.array.set(s.light.subarray(4 * a, 4 * b), 4 * o);
      position.addUpdateRange(3 * o, 3 * SLOT); tilt.addUpdateRange(4 * o, 4 * SLOT); light.addUpdateRange(4 * o, 4 * SLOT);
      position.needsUpdate = tilt.needsUpdate = light.needsUpdate = true;
    }
    for (let a = 0; a < s.faces.length; a += 6 * SLOT) {
      const i = q.lists.pop(), o = 6 * SLOT * i;
      list.push(i);
      q.used[i] = 1;
      for (let k = 0; k < 6 * SLOT; k++) { const v = s.faces[a + k]; index.array[o + k] = v === undefined ? 0 : at[v >> 8] * SLOT + (v & 255); }
      index.addUpdateRange(o, 6 * SLOT);
    }
    index.needsUpdate = true;
    q.showing++;
    this.parts.set(s.id, { sheet: q, at, in: list });
    this.#range(q);
  }
  // ---- the map of what the ground has to know
  #by(c) { return this.mx != null && Math.max(Math.abs((c.i + 0.5) * STEP - this.mx), Math.abs((c.k + 0.5) * STEP - this.mz)) <= NEAR; }
  #know(c) {
    const n = c.i * 1e6 + c.k;
    c.data.some(v => v) ? this.cols.set(n, c) : this.cols.delete(n);
    if (this.#by(c) || this.laid.has(n)) this.lay.add(n);
  }
  #move(x, z) {
    this.mx = x;
    this.mz = z;
    for (const [n, c] of this.laid) if (!this.#by(c)) this.#write(c, NONE), this.laid.delete(n);
    for (const [n, c] of this.cols) if (!this.laid.has(n) && this.#by(c)) this.lay.add(n);
  }
  #fill(many) {
    for (const n of this.lay) {
      const c = this.cols.get(n), was = this.laid.get(n);
      this.lay.delete(n);
      if (c && this.#by(c)) this.#write(c, c.data), this.laid.set(n, c);
      else if (was) this.#write(was, NONE), this.laid.delete(n);
      else continue;
      if (--many <= 0) return;
    }
  }
  /** One square of the map, sent on its own. */
  #write(c, data) {
    const w = B / 2, X = (c.i * w) & (MAP - 1), Z = (c.k * w) & (MAP - 1), there = this.renderer.backend.get(this.map).texture;
    for (let r = 0; r < w; r++) this.bytes.set(data.subarray(4 * w * r, 4 * w * (r + 1)), 4 * (X + MAP * (Z + r)));
    if (there) this.renderer.backend.device.queue.writeTexture({ texture: there, origin: [X, Z] }, data, { bytesPerRow: 4 * w }, [w, w]);
    else this.map.needsUpdate = true;
  }
}
const NONE = new Uint8Array(4 * (B / 2) ** 2);
