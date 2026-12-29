import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, uint, abs, cross, dot, exp, length, max, min, mix, mrt, normalize, sign, smoothstep, select, storage, instanceIndex, positionGeometry, cameraPosition, luminance, varyingProperty } from 'three/tsl';
import { uniform } from '../shared.js';
// His trail from across the valley, from the lift and from the air: beyond the pictures that travel with him (they fade out from 132 to 247 m) the same knots (trail.js) are drawn as lines on the mountain. A line darkens the snow by as much as its
// shaded side covers, and never gets narrower than one can see: then it gets fainter. So a wide skid stays in sight for a kilometre and a thin cut is lost much sooner, as out there.
const { hypot, abs: abs1, max: max1, min: min1 } = Math;
export const MOST = 16384; // points: 100 km and more. When they are used up all of it is laid once more in longer pieces
const EACH = 8, // numbers a point: x, y, z, half its width; depth, how the ground leans across it, the snow that had come down then, 1: nothing leads to it
  A_TIME = 250; // knots a picture: a trail of a hundred kilometres that comes back from the store is there after a few seconds

/** The knots of a trail as few points: a point only where the line through its neighbours is more than `slack` metres off. put(x, z, half, deep, due, first) */
export class Points {
  constructor(trail, put) { Object.assign(this, { trail, put }); this.begin(); }
  begin() { this.next = this.trail.first; this.last = null; this.held = []; this.wiped = this.trail.wiped; }
  get old() { return this.trail.count < this.next || this.trail.wiped !== this.wiped || this.trail.first > this.next; }
  step(slack, most = A_TIME) {
    const { trail, held } = this, end = min1(trail.count, this.next + most);
    for (; this.next < end; this.next++) {
      const i = this.next, some = trail.places(i);
      if (some.first) { this.#flush(); this.last = null; }
      for (const s of some) {
        if (!this.last) { this.last = s; this.put(s, true); continue; }
        if (held.length && !this.#straight(s, slack)) { this.last = held.at(-1); held.length = 0; this.put(this.last, false); }
        held.push(s);
      }
    }
    if (this.next === trail.count) return true;
  }
  #flush() { const s = this.held.at(-1); if (s) this.put(s, false); this.held.length = 0; }
  #straight(b, slack) {
    const a = this.last, dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; if (l2 > 900) return false;
    for (const s of this.held) { const t = l2 ? min1(1, max1(0, ((s.x - a.x) * dx + (s.z - a.z) * dz) / l2)) : 0; if (hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) > slack || abs1(a.y + (b.y - a.y) * t - s.y) > 1.5 * slack || abs1(a.half + (b.half - a.half) * t - s.half) > 0.6 * slack) return false; }
    return true;
  }
}

export class FarTrail {
  count = 0; slack = 0.2; #from = Infinity;
  due = uniform(0); mid = uniform(new THREE.Vector2()); // what has come down by now; where his nearer pictures have their middle
  constructor(terrain, trail, renderer) {
    this.renderer = renderer; this.data = new THREE.StorageBufferAttribute(new Float32Array(MOST * EACH), 4);
    const height = trail.height;
    this.points = new Points(trail, (s, first) => {
      if (this.count === MOST) return void (this.full = true);
      const c = Math.cos(s.way), e = Math.sin(s.way), lean = height(s.x + c, s.z + e) - height(s.x - c, s.z - e);
      this.data.array.set([s.x, s.y, s.z, s.half, s.deep, lean / 2, s.due, +first], this.count * EACH); this.#from = min1(this.#from, this.count++);
    });
    const g = new THREE.InstancedBufferGeometry(); g.instanceCount = 0; g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    this.mesh = Object.assign(new THREE.Mesh(g, this.#material(terrain)), { frustumCulled: false, renderOrder: 0.6, name: 'his trail from afar' });
  }
  /** Once a picture. at: the middle of the near map. */
  step(at, due) {
    const p = this.points; this.due.value = due; this.mid.value.set(at.x, at.y);
    if (p.old || this.full) { if (this.full) this.slack *= 1.6; this.full = false; this.count = 0; this.#from = Infinity; p.begin(); }
    p.step(this.slack);
    const { device } = this.renderer.backend, there = this.renderer.backend.get(this.data).buffer; // written straight to the chip: only what is new, and three.js does not have to be asked (src/lean.js passes it by)
    if (there && this.#from < this.count) { device.queue.writeBuffer(there, this.#from * EACH * 4, this.data.array, this.#from * EACH, (this.count - this.#from) * EACH); this.#from = Infinity; }
    this.mesh.geometry.instanceCount = this.#from < this.count ? 0 : max1(0, this.count - 1);
  }
  #material(t) {
    const all = storage(this.data, 'vec4', MOST * 2).toReadOnly(), place = k => all.element(k.mul(2)), more = k => all.element(k.mul(2).add(1));
    const m = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    m.transparent = true;
    const dark = varyingProperty('vec3', 'vHisDark'), across = varyingProperty('float', 'vHisAcross'), sides = varyingProperty('float', 'vHisSides');
    m.positionNode = Fn(() => {
      const i = uint(instanceIndex).toVar(), end = positionGeometry.x, a = place(i).toVar(), b = place(i.add(1)).toVar(), a1 = more(i).toVar(), b1 = more(i.add(1)).toVar();
      // both pieces that meet in a point are cut off along the same line, so they neither gape nor lie over each other
      const before = select(a1.w.greaterThan(0.5), a, place(select(i.greaterThan(0), i.sub(1), i))).toVar(), after = select(more(i.add(2)).w.greaterThan(0.5).or(place(i.add(2)).w.equal(0)), b, place(i.add(2))).toVar();
      const here = mix(a, b, end).toVar(), way = mix(b.xyz.sub(before.xyz), after.xyz.sub(a.xyz), end).toVar(), flat = max(length(way.xz), 0.01), along = way.div(flat).toVar(), lean = mix(a1.y, b1.y, end), side = normalize(vec3(along.z.negate(), lean, along.x)).toVar(), dir = normalize(along), up = normalize(cross(dir, side)).toVar();
      up.mulAssign(sign(up.y));
      const r = here.xz.sub(t.focus), wp = vec3(here.x, here.y.add(0.05).sub(dot(r, r).div(14800000)), here.z).toVar(), to = wp.sub(cameraPosition).toVar(), far = max(length(to), 1).toVar(), eye = to.div(far).toVar(), n = normalize(cross(dir, eye).add(vec3(0, 1e-4, 0))).toVar();
      const wide = here.w.mul(2), seen = abs(dot(side, n)).mul(wide).toVar(), least = far.mul(length(t.pixR)).mul(1.5), drawn = max(seen, least).toVar(), off = max(abs(here.x.sub(this.mid.x)), abs(here.z.sub(this.mid.y)));
      const left = exp(max(this.due.sub(mix(a1.z, b1.z, end)), 0).mul(-0.55)), there = smoothstep(132, 247, off).mul(b1.w.oneMinus()).mul(seen.div(drawn)).mul(left).mul(exp(far.div(-7000))).toVar();
      // how much of it lies in the shade of its own wall, and whether he who looks sees that side or the sunny one
      const deep = mix(a1.x, b1.x, end), sun = t.sunDir, high = dot(sun, up), over = dot(sun, side), shade = deep.mul(1.7).mul(abs(over)).div(max(high, 0.06)).div(wide).clamp(0, 1).mul(smoothstep(0, 0.05, high)), v = dot(eye, side).negate(), turned = v.mul(sign(over)).div(abs(v).add(abs(dot(eye, up))).add(0.01));
      const lum = luminance(t.sunColor).mul(max(high, 0)).mul(t.sunlit(here.xz)), share = lum.div(lum.add(luminance(t.skyLight(vec3(0, 1, 0)))).add(1e-5));
      dark.assign(vec3(1.06, 1, 0.86).mul(shade.mul(share).mul(turned.mul(-0.34).add(0.46))).add(vec3(1.05, 1, 0.9).mul(min(deep.div(wide), 0.5).mul(0.22))).mul(there)); across.assign(positionGeometry.y);
      sides.assign(shade.mul(share).mul(there).mul(sign(over)).mul(sign(dot(side, n))).mul(0.55)); // one wall in the shade, the other in the sun, as long as there is room to tell them apart
      // pulled towards the eye: the far ground is built of steps many metres wide, and its hollows and humps would swallow the line
      return select(there.greaterThan(0.002), wp.sub(eye.mul(far.mul(0.006))).add(n.mul(positionGeometry.y.mul(drawn).mul(0.75))), vec3(0));
    })();
    m.outputNode = vec4(dark.mul(smoothstep(1, 0.33, abs(across))).add(vec3(1.06, 1, 0.86).mul(sides).mul(across).mul(across.mul(across).oneMinus())).negate(), 1); // it multiplies what is there; outputNode, because a colour may not be less than nothing
    m.mrtNode = mrt({ velocity: vec4(0) });
    return m;
  }
  get bytes() { return this.data.array.byteLength; }
}
