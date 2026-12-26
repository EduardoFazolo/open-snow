// Worked snow in the game's ground: hands change it (clay.js), a second core makes its surface (clay-work.js), and here it becomes part of the ground's own
// drawing. It is drawn in the ground's first step, as bare shape; the paint, light, air and shade are the ground's own, so there is no seam.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, instanceIndex, instancedArray, int, ivec2, mix, normalize, smoothstep, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import { Clay, Floor, FINE, SIDE, SQUARE, B } from './clay.js';
import { fold } from '../walls.js';

const WIDE = 5, POINTS = WIDE * 40 + 1, // squares measured in one go
  MAP = 1024, TEXEL = 0.016, SPAN = MAP * TEXEL, NEAR = 6.9, // the map of what the ground has to know: 16 m round him
  SLOT = 256;

export class WorkedSnow {
  origin = null; // middle of all numbers sent to the chip
  busy = false;
  did = 0; // touches so far
  work = [];
  squares = [];
  cols = new Map();
  parts = new Map();
  from = uniform(new THREE.Vector3()); // the origin counted from the camera
  there = uniform(0); // 1: there is worked snow round him
  grainAt = uniform(new THREE.Vector3()); // the camera, counted from the corner of the 8 m it stands in
  constructor(ground) {
    this.floor = new Floor((x, z) => ground.height(x, z));
    this.clay = new Clay(this.floor.height);
    this.bytes = new Uint8Array(MAP * MAP * 4);
    this.map = Object.assign(new THREE.DataTexture(this.bytes, MAP, MAP), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, needsUpdate: true });
    this.material = new THREE.MeshBasicNodeMaterial({ fog: false });
    const at = attribute('position', 'vec3').add(this.from), n = varying(attribute('tilt', 'vec4').xyz), l = varying(attribute('light', 'vec4'));
    this.material.vertexNode = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(at, 0)).xyz, 1));
    this.material.fragmentNode = vec4(fold({ n: normalize(n) }), l.x.add(3), l.y);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    Object.assign(this.mesh, { frustumCulled: false, renderOrder: -2, visible: false });
    this.#room(1024);
    this.worker = new Worker(new URL('./clay-work.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => { if (data.done) this.busy = false; this.#take(data); };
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
      out.element(instanceIndex).assign(terrain.snowDay.anchor(p, corner.add(1.6)).x);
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
    return true;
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
      if (!this.origin) {
        const y = h[(h.length / 2) | 0];
        this.origin = [x, y, z];
        this.clay.y0 = y;
        this.first = { origin: [x, z], y };
      }
      for (let k = 0; k < WIDE; k++) for (let i = 0; i < WIDE; i++) {
        if (this.floor.has(i0 + i, k0 + k) && this.#used(i0 + i, k0 + k)) continue; // what he has worked on stays; the rest may have changed under boots and knees
        const data = new Float32Array(SIDE * SIDE);
        for (let b = 0; b < SIDE; b++) for (let a = 0; a < SIDE; a++) data[a + SIDE * b] = h[i * 40 + a + POINTS * (k * 40 + b)];
        this.floor.put(i0 + i, k0 + k, data);
        this.squares.push({ i: i0 + i, k: k0 + k, data });
      }
    } finally { this.asking = false; }
  }
  /** Has a hand changed anything in this square, or right beside it? */
  #used(i, k) {
    const s = B * this.clay.cell;
    for (let z = k * SQUARE - s / 2; z < (k + 1) * SQUARE + s; z += s) for (let x = i * SQUARE - s / 2; x < (i + 1) * SQUARE + s; x += s) if (this.clay.own(x, z)) return true;
    return false;
  }
  /** One touch: here at once, on the other core with the next picture. */
  do(name, ...args) {
    while (this.slow) this.#on(1e9);
    this.work.push([name, args]);
    this.did++;
    const out = this.clay[name](...args);
    this.clay.dirty.clear();
    return out;
  }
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
    if (!this.origin) return;
    if (this.slow) this.#on(1.6);
    const O = this.origin, L = this.terrain.sunDir.value, far = Math.hypot(eye.x - O[0], eye.z - O[2]);
    this.from.value.set(O[0] - eye.x, O[1] - eye.y, O[2] - eye.z);
    this.grainAt.value.set(eye.x - Math.floor(eye.x / 8) * 8, eye.y - Math.floor(eye.y / 8) * 8, eye.z - Math.floor(eye.z / 8) * 8);
    this.there.value = this.cols.size && far < 400 ? 1 : 0;
    this.mesh.visible = this.showing > 0 && far < 400;
    this.terrain.holes(this.there.value > 0);
    if (this.cols.size && (this.mx == null || Math.hypot(x - this.mx, z - this.mz) > 1)) this.#move(x, z);
    if (this.busy) return;
    const s = this.clay.sun, turned = !this.told || L.x * s[0] + L.y * s[1] + L.z * s[2] < 0.99985;
    if (!this.work.length && !this.squares.length && !(turned && this.clay.blocks.size)) return;
    const say = { work: this.work, squares: this.squares, ...this.first };
    if (turned) (say.sun = this.clay.sun = [L.x, L.y, L.z]), (say.all = !!this.told), (this.told = true);
    this.first = null;
    this.work = [];
    this.squares = [];
    this.busy = true;
    this.worker.postMessage(say);
  }
  #room(slots) {
    const old = this.geo, g = (this.geo = new THREE.BufferGeometry()); // never "dynamic": three.js sends such lists whole with every picture
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * SLOT * slots), 3));
    g.setAttribute('tilt', new THREE.BufferAttribute(new Int8Array(4 * SLOT * slots), 4, true));
    g.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(4 * SLOT * slots), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(6 * SLOT * slots), 1));
    this.free = this.free ?? [];
    this.lists = this.lists ?? [];
    const n = old ? this.slots : 0;
    if (old) {
      for (const k of ['position', 'tilt', 'light']) g.attributes[k].array.set(old.attributes[k].array);
      g.index.array.set(old.index.array);
      old.dispose();
    }
    for (let i = slots - 1; i >= n; i--) this.free.push(i), this.lists.push(i);
    this.slots = slots;
    this.mesh.geometry = g;
    g.setDrawRange(0, old?.drawRange.count ?? 0);
  }
  #take({ skins, cols }) {
    for (const s of skins) {
      const was = this.parts.get(s.id), empty = !s.faces.length;
      for (const i of was?.at ?? []) this.free.push(i);
      for (const i of was?.in ?? []) this.lists.push(i);
      const at = [], list = [], need = empty ? 0 : Math.ceil(s.n / SLOT), lists = Math.ceil(s.faces.length / (6 * SLOT));
      while (this.free.length < need || this.lists.length < lists) this.#room(this.slots * 2);
      const { position, tilt, light } = this.geo.attributes, index = this.geo.index;
      for (let q = 0; q < need; q++) {
        const i = this.free.pop(), a = q * SLOT, b = Math.min(s.n, a + SLOT), o = i * SLOT;
        at.push(i);
        position.array.set(s.place.subarray(3 * a, 3 * b), 3 * o);
        tilt.array.set(s.tilt.subarray(4 * a, 4 * b), 4 * o);
        light.array.set(s.light.subarray(4 * a, 4 * b), 4 * o);
        position.addUpdateRange(3 * o, 3 * SLOT); tilt.addUpdateRange(4 * o, 4 * SLOT); light.addUpdateRange(4 * o, 4 * SLOT);
        position.needsUpdate = tilt.needsUpdate = light.needsUpdate = true;
      }
      for (let q = 0; q < lists; q++) {
        const i = this.lists.pop(), o = 6 * SLOT * i, a = 6 * SLOT * q;
        list.push(i);
        for (let k = 0; k < 6 * SLOT; k++) { const v = s.faces[a + k]; index.array[o + k] = v === undefined ? 0 : at[v >> 8] * SLOT + (v & 255); }
        index.addUpdateRange(o, 6 * SLOT);
      }
      // rooms given back hold no faces any more
      for (const i of was?.in ?? []) if (!list.includes(i)) { index.array.fill(0, 6 * SLOT * i, 6 * SLOT * (i + 1)); index.addUpdateRange(6 * SLOT * i, 6 * SLOT); }
      if (lists || was?.in.length) index.needsUpdate = true;
      empty ? this.parts.delete(s.id) : this.parts.set(s.id, { at, in: list });
    }
    if (skins.length) {
      let most = -1;
      for (const p of this.parts.values()) for (const i of p.in) if (i > most) most = i;
      this.showing = this.parts.size;
      this.geo.setDrawRange(0, (most + 1) * 6 * SLOT);
    }
    for (const c of cols) {
      this.cols.set(c.i * 1e6 + c.k, c);
      this.#lay(c);
    }
  }
  /** One square of the map, sent on its own. */
  #lay(c, send = true) {
    const w = B / 2, x = (c.i + 0.5) * B * this.clay.cell, z = (c.k + 0.5) * B * this.clay.cell;
    if (this.mx == null || Math.max(Math.abs(x - this.mx), Math.abs(z - this.mz)) > NEAR) return;
    const X = (c.i * w) & (MAP - 1), Z = (c.k * w) & (MAP - 1);
    for (let r = 0; r < w; r++) this.bytes.set(c.data.subarray(4 * w * r, 4 * w * (r + 1)), 4 * (X + MAP * (Z + r)));
    const there = send && this.renderer.backend.get(this.map).texture;
    if (there) this.renderer.backend.device.queue.writeTexture({ texture: there, origin: [X, Z] }, c.data, { bytesPerRow: 4 * w }, [w, w]);
    else if (send) this.map.needsUpdate = true;
  }
  #move(x, z) {
    this.mx = x;
    this.mz = z;
    this.bytes.fill(0);
    for (const c of this.cols.values()) this.#lay(c, false);
    this.map.needsUpdate = true;
  }
}
