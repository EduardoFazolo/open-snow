import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, cos, dot, float, floor, fract, instancedBufferAttribute, length, max, mix, normalize, positionLocal, positionWorld, pow, sin, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { bringOwn } from '../bring.js';
import { above0 } from '../looks.js';
import { read } from './bankfile.js';
// The banks of old snow the plough leaves beside the roads of the villages (docs/VILLAGE.md): lumps two or three metres long that lean into one another, cut steep towards the road and running out softly
// behind, set with broken clods. Where they lie: town/banks.bin, from tools/resort/ways.mjs (nothing before doors, crossings and parked cars). Each gets its form from the noise at its own place in the
// world, so no two are the same. Two calls: fine near the eye, plain further off, none beyond REACH.
// Everybody steps on them: boot prints a hand apart, some over one another. One print to a square of STEP metres, two such nets turned against each other; a print stays inside its square, so one look each is enough.
const STEP = 0.42, DEEP = 0.06;
const print = (p, seed) => {
  const q = p.div(STEP), c = floor(q), a = fract(sin(dot(c, vec2(127.1, 311.7)).add(seed)).mul(43758.55)), b = fract(a.mul(57.31)), g = fract(a.mul(913.7)), w = a.mul(6.283), d = q.sub(c).sub(0.5).sub(vec2(b, g).sub(0.5).mul(0.24)).mul(STEP);
  const x = dot(d, vec2(cos(w), sin(w))), y = dot(d, vec2(sin(w).negate(), cos(w))), r = length(vec2(x.div(0.145), y.div(0.062))); // 29 cm long, 12 wide
  return smoothstep(1.3, 0.25, r).mul(g.mul(0.7).add(0.3)); // old prints: their edges have crumbled in
};
const trodden = p => print(p, 1).add(print(vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8))), 47)).mul(-DEEP);
const CLOSE = 13, FINE = 46, REACH = 135, TILE = 24, LONG = 1.7;
/** A net over -1..1 along and -1..1 across (the road at -1), closest where the bank is steepest. */
function net(along, across) {
  const at = [], index = [];
  for (let j = 0; j <= across; j++) for (let i = 0; i <= along; i++) {
    const v = (2 * j) / across - 1;
    at.push((2 * i) / along - 1, 0, v - 0.12 * Math.sin(Math.PI * (v + 1)));
    if (i < along && j < across) { const a = j * (along + 1) + i, b = a + along + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
}
/** heaps: more of them, five numbers each like those of town/banks.bin, or a promise of them: along the streets where snow lies (src/resort/street.js). */
export async function banks(resort, basic, heaps) {
  const [bytes, more = []] = await Promise.all([bringOwn('town/banks.bin'), heaps]), { t, ground } = resort, tiles = new Map();
  for (const list of [bytes ? read(bytes) : [], more]) for (let o = 0; o < list.length; o += 5) {
    const i = Math.floor(list[o] / TILE), j = Math.floor(list[o + 1] / TILE), k = i * 4096 + j;
    let tile = tiles.get(k);
    if (!tile) tiles.set(k, (tile = { rows: [], x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, y: null, span: TILE }));
    for (let e = 0; e < 5; e++) tile.rows.push(list[o + e]);
  }
  if (!tiles.size) return;
  const make = (g, room, clods = false) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4);
    const place = instancedBufferAttribute(a), form = instancedBufferAttribute(b), own = floor(place.w.div(2 * Math.PI)).div(7), al = vec2(sin(place.w), cos(place.w).negate()), ac = vec2(al.y.negate(), al.x), long = own.mul(0.5).add(LONG - 0.25);
    const far = smoothstep(REACH, REACH - 25, length(place.xz.sub(t.near.xz)));
    // How high it is at u along and v across, both in metres.
    const high = (u, v) => {
      const w = place.xz.add(al.mul(u)).add(ac.mul(v)), n = t.noiseAt(vec3(w.x, 0, w.y).div(0.95).add(7)), m = t.noiseAt(vec3(w.x, 0, w.y).div(0.27).add(31)), k = clods ? t.noiseAt(vec3(w.x, 0, w.y).div(0.115).add(63)).sub(0.5).mul(0.09) : 0; // clods as big as a head, as big as a fist
      const e = u.div(long), s = v.div(form.x).add(n.sub(0.5).mul(0.5)), along = float(1).sub(pow(e.abs().min(1), 2.6)), front = smoothstep(-1.02, -0.34, s), back = smoothstep(1.05, -0.3, s);
      const body = pow(along.mul(front).mul(back), 0.66); // it ends blunt, a hand high, never like a sheet of paper
      return body.mul(form.y).mul(n.mul(0.9).add(0.55)).add(m.sub(0.5).mul(0.26).add(k).mul(smoothstep(0.01, 0.2, body))).mul(far);
    };
    const u = positionLocal.x.mul(long), v = positionLocal.z.mul(form.x).mul(1.08), h = high(u, v).toVar(), e = clods ? 0.03 : 0.05, du = high(u.add(e), v).sub(h).div(e), dv = high(u, v.add(e)).sub(h).div(e);
    const on = al.mul(u).add(ac.mul(v)), pos = vec3(place.x.add(on.x), place.y.add(dot(on, form.zw)).add(h).sub(0.035), place.z.add(on.y));
    const lean = varying(form.zw.add(al.mul(du)).add(ac.mul(dv))), side = varying(v.div(form.x)), top = varying(h);
    // Boot prints, clods and crumbs in it, as far as a pixel is fine enough.
    const px = length(positionWorld.sub(cameraPosition)).mul(length(t.pixR)), big = t.lumpAt(positionWorld.div(0.23).add(3)), small = t.lumpAt(positionWorld.div(0.075).add(17));
    const near = smoothstep(0.12, 0.03, px), close = smoothstep(0.04, 0.008, px), body = smoothstep(0.0, 0.10, top);
    const at = positionWorld.xz.add(small.yw.mul(0.022)).add(big.yw.mul(0.02)), d = 0.015, here = trodden(at), tread = vec2(trodden(at.add(vec2(d, 0))).sub(here), trodden(at.add(vec2(0, d))).sub(here)).div(d).mul(smoothstep(0.03, 0.01, px)).mul(smoothstep(0.0, 0.045, top)).mul(smoothstep(0.95, 0.35, length(lean))); // nobody stands on a steep side
    const over = t.crumbs.sample(positionWorld.xz.div(1.6)).xyz.sub(0.502), beside = t.crumbs.sample(vec2(dot(positionWorld.xz, al), positionWorld.y).div(1.6).add(0.37)).xyz.sub(0.502).toVar(); // broken snow, close by: crumbs and clods from 2 to 20 cm
    const torn = mix(over, vec3(al.mul(beside.x).add(ac.mul(beside.y)), beside.z), smoothstep(0.7, 1.2, length(lean))).toVar(); // on steep sides seen from the side, or it is drawn out into streaks
    const slope = lean.add(torn.xy.mul(2.1).mul(smoothstep(0.06, 0.02, px))).add(big.yw.mul(0.5).mul(near).add(small.yw.mul(0.3).mul(close)).mul(body)).add(tread), n = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
    // Deep between the clods less sky arrives; at the foot towards the road hangs what the wheels threw there.
    const splash = smoothstep(-0.30, -0.95, side).mul(smoothstep(0.30, 0.75, t.noiseAt(positionWorld.div(0.6).add(50)).mul(0.6).add(big.x.mul(0.4)))).mul(body);
    const tone = mix(vec3(1), vec3(0.62, 0.595, 0.56), splash.mul(0.55)).mul(mix(1, big.x.mul(0.18).add(0.92), near.mul(body))).mul(torn.z.min(0).mul(1.1).mul(near).add(1));
    // Where it ends there is no line: crumbs stand alone there, and between them it is gone.
    const mat = basic(t, t.snowShade(n, positionWorld, tone), pos);
    mat.maskNode = Fn(() => above0(far.lessThan(0.999).select(1, top.sub(over.z.mul(-0.16).add(big.x.sub(0.5).mul(0.06)).mul(near).add(0.045)))))();
    const mesh = Object.assign(new THREE.Mesh(g, mat), { isInstancedMesh: true, instanceMatrix: { usage: THREE.StaticDrawUsage, version: 0 }, instanceColor: null, morphTexture: null }); // as in src/people/crowd.js
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.userData.spots = [];
    resort.group.add(mesh);
    resort.seldom.push(mesh);
    return { mesh, a, b, room, n: 0 };
  };
  const nearest = make(net(56, 26), 90, true), fine = make(net(24, 14), 600), plain = make(net(7, 5), 1900);
  const fill = p => {
    for (const l of [nearest, fine, plain]) (l.n = 0), (l.mesh.userData.spots.length = 0);
    const r = Math.ceil(REACH / TILE), i0 = Math.floor(p.x / TILE), j0 = Math.floor(p.z / TILE);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const tile = tiles.get((i0 + i) * 4096 + j0 + j);
      if (!tile || Math.hypot(tile.x - p.x, tile.z - p.z) > REACH + 17) continue;
      if (!tile.lie) {
        // Once: where the snow under each lies, and how steep.
        const all = (tile.rows = Float32Array.from(tile.rows));
        tile.lie = new Float32Array((all.length / 5) * 3);
        let low = 1e9, top = -1e9;
        for (let o = 0, k = 0; o < all.length; o += 5, k += 3) { const s = ground.sample(all[o], all[o + 1]); tile.lie[k] = s.y; tile.lie[k + 1] = s.gx; tile.lie[k + 2] = s.gz; low = Math.min(low, s.y); top = Math.max(top, s.y); }
        tile.y = (low + top) / 2;
        tile.span = 20 + (top - low) / 2;
      }
      const all = tile.rows;
      for (let o = 0, k = 0; o < all.length; o += 5, k += 3) {
        const d = Math.hypot(all[o] - p.x, all[o + 1] - p.z), l = d < CLOSE + 9 && nearest.n < nearest.room ? nearest : d < FINE + 14 ? fine : plain, q = l.n * 4;
        if (l.n >= l.room) continue;
        l.n++;
        l.a.array[q] = all[o]; l.a.array[q + 1] = tile.lie[k]; l.a.array[q + 2] = all[o + 1]; l.a.array[q + 3] = all[o + 2];
        l.b.array[q] = all[o + 3]; l.b.array[q + 1] = all[o + 4]; l.b.array[q + 2] = tile.lie[k + 1]; l.b.array[q + 3] = tile.lie[k + 2];
        if (l.mesh.userData.spots.at(-1) !== tile) l.mesh.userData.spots.push(tile);
      }
    }
    for (const l of [nearest, fine, plain]) {
      l.mesh.count = l.n;
      for (const a of [l.a, l.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * 4); a.needsUpdate = true; }
    }
  };
  resort.batches.push(fill);
  fill({ x: resort.at.x, z: resort.at.y });
}
