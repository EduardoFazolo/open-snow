import * as THREE from 'three/webgpu';
import { Fn, Discard, mrt, storage, instanceIndex, positionGeometry, normalGeometry, positionWorld, cameraPosition, varying, texture, textureLoad, uniformArray, vec2, vec3, vec4, ivec2, float, uint, fract, sin, cos, floor, mix, max, smoothstep, step, length, normalize, dot, cross } from 'three/tsl';
import { leaf, twigs } from './library.js';
import { above0 } from '../looks.js';
// What lies under a tree: tips of twigs that broke off and lumps of snow that fell out of the boughs, half sunk in. Every piece is worked out on the graphics
// chip from its number and its tree, so nothing is stored and it always lies in the same place.
const NEAR = 20, TIPS = 30, LUMPS = 16, REACH = 13; // trees that have litter, pieces for each, metres from the eye
export class Litter {
  // three rows a tree: x, height of the root, z, reach of the crown | how the ground leans (x, z), radius of the trunk, chance | first twig picture, snow, evergreen, how many pictures
  constructor(t) {
    this.t = t;
    const list = Object.values(twigs).flat(), rect = uniformArray(list.map(q => new THREE.Vector4(...q.uv))), size = uniformArray(list.map(q => new THREE.Vector4(q.w, q.L, 0, 0)));
    this.first = {};
    let n = 0;
    for (const s in twigs) { this.first[s] = n; n += twigs[s].length; }
    this.data = new THREE.StorageBufferAttribute(new Float32Array(NEAR * 12), 4);
    const row = (tree, k) => storage(this.data, 'vec4', NEAR * 3).toReadOnly().element(tree.mul(3).add(k));
    const place = each => {
      const tree = instanceIndex.div(uint(each)), i = float(instanceIndex.mod(uint(each))), A = row(tree, 0), B = row(tree, 1), C = row(tree, 2),
        h = k => fract(sin(i.mul(k).add(B.w.mul(91.7)).add(k)).mul(43758.5453)), turn = h(12.9898).mul(6.2832), out = h(78.233), r = B.z.add(out.sqrt().mul(A.w).mul(1.08)),
        x = A.x.add(cos(turn).mul(r)), z = A.z.add(sin(turn).mul(r)), q = vec2(x, z).sub(t.wellAt).div(64).add(0.5).mul(1024),
        dug = textureLoad(t.wells.texture, ivec2(q.clamp(1, 1022))).toVar(), well = dug.x.sub(4), gone = smoothstep(REACH, REACH - 4, length(vec3(x, A.y, z).sub(cameraPosition)));
      return { A, B, C, h, at: vec3(x, A.y.sub(x.sub(A.x).mul(B.x)).sub(z.sub(A.z).mul(B.y)).add(0.04).add(well), z), gone, n: normalize(vec3(B.x, 1, B.y)), out, shut: varying(smoothstep(0.62, 0.2, dug.w)) };
    };
    const lit = (albedo, n, wp, open, shut) => { // shut: how much sun still reaches down into the hollow
      const sun = varying(t.sunlit(wp.xz).mul(t.castFor(wp.add(t.sunDir.mul(0.1)), wp))).mul(shut);
      return t.haze(albedo.mul(t.sunColor.mul(sun).mul(max(dot(n, t.sunDir).add(0.15).div(1.15), 0)).add(t.skyLight(n).mul(open))), positionWorld);
    };
    const make = (geo, each, build) => {
      const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
      build(m, place(each));
      m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
      const o = new THREE.InstancedMesh(geo, m, NEAR * each);
      o.frustumCulled = false;
      o.count = 0;
      o.userData.noCast = true;
      return o;
    };
    // a tip of a twig: a small piece cut from the end of a twig picture, bent a little, lying on the snow
    this.tips = make(new THREE.PlaneGeometry(1, 1, 1, 2).rotateX(-Math.PI / 2).translate(0, 0, 0.5), TIPS, (m, p) => {
      const k = uint(p.C.x.add(floor(p.h(39.425).mul(p.C.w)))), R = rect.element(k), S = size.element(k), part = p.h(27.17).pow(2).mul(0.5).add(0.2), side = p.h(51.3).mul(0.5).add(0.5), yaw = p.h(93.989).mul(6.2832), g = positionGeometry,
        len = S.y.mul(part), wide = S.x.mul(2).mul(0.55), dir = vec3(sin(yaw), 0, cos(yaw)), flat = normalize(dir.sub(p.n.mul(dot(dir, p.n)))), across = cross(p.n, flat), curl = g.z.sub(0.5).mul(g.z.sub(0.5)).mul(len).mul(0.35), show = p.gone.mul(step(p.h(7.77), p.C.z.mul(0.75).add(0.25)));
      m.positionNode = p.at.add(across.mul(g.x.mul(wide).mul(side))).add(flat.mul(g.z.mul(len))).add(p.n.mul(curl.add(0.006))).add(vec3(0, show.sub(1).mul(9), 0));
      const uv = varying(vec2(mix(R.x, R.z, g.x.mul(0.55).add(0.5)), mix(R.w, mix(R.w, R.y, part), g.z.oneMinus()))), n = varying(p.n), dark = varying(p.h(3.3).mul(0.5).add(0.6));
      m.colorNode = Fn(() => {
        const c = texture(leaf, uv);
        Discard(above0(c.a.sub(0.4)).not());
        return lit(mix(c.rgb, c.rgb.mul(vec3(1.5, 0.95, 0.6)), 0.45).mul(dark).mul(2.1), n, positionWorld, float(0.9), p.shut);
      })();
    });
    // a lump of snow: a dented ball, two thirds sunk in
    const ball = new THREE.IcosahedronGeometry(1, 1);
    this.lumps = make(ball, LUMPS, (m, p) => {
      const g = positionGeometry, r = p.h(39.425).pow(3).mul(0.085).add(0.018), dent = t.noiseAt(g.mul(1.3).add(p.h(27.17).mul(40))).sub(0.5).mul(0.9).add(1), show = p.gone.mul(step(p.h(7.77), p.C.y.mul(1.3))), body = g.mul(vec3(1.15, 0.8, 1)).mul(dent).mul(r).mul(show);
      m.positionNode = p.at.add(body).add(vec3(0, show.sub(1).mul(9).sub(r.mul(0.22)), 0));
      const q = varying(g.mul(r).add(p.h(5.1).mul(9))), n0 = varying(normalize(normalGeometry.mul(vec3(0.87, 1.2, 1)))), low = varying(smoothstep(-0.3, 0.8, g.y));
      m.colorNode = Fn(() => {
        const e = t.slopeAt(q.mul(55)).mul(0.2), n = normalize(n0.sub(e));
        return lit(vec3(0.88, 0.905, 0.94), n, positionWorld, low.mul(0.45).add(0.55), p.shut);
      })();
    });
    this.meshes = [this.tips, this.lumps];
  }
  /** each(add): call add({ x, y, z, reach, nx, nz, r, chance, species, snow, evergreen }) for the trees near the eye, nearest first is not needed. */
  set(each) {
    const D = this.data.array;
    let n = 0;
    each(q => {
      if (n >= NEAR) return;
      D.set([q.x, q.y, q.z, q.reach, q.nx, q.nz, q.r, q.chance, this.first[q.species] ?? 0, q.snow, q.evergreen ? 1 : 0, twigs[q.species]?.length ?? 1], n * 12);
      n++;
    });
    this.data.needsUpdate = true;
    this.tips.count = n * TIPS;
    this.lumps.count = n * LUMPS;
  }
}
