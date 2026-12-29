// A picture in between two: the last finished picture as it looks from where the camera stands now. Costs a tenth of a real one.
//
// Every second picture is drawn in full; the one between shows what the last one saw, each point moved on: whatever belongs to the mountain by the way of
// the camera (exactly, from its distance), whatever moves by itself (he, other people, cars) by that and half of its own last step. The edge of his shadow goes with him.
// Two steps on the graphics chip: every point of the last picture is thrown to where it stands now, the nearest one wins (so a branch that rushes past close by
// goes along as well); then each place looks up what arrived there and where exactly it came from. Where something uncovers what no picture has seen yet, what lies
// round about and furthest off is drawn on: a few points wide, for a hundredth of a second.
import * as THREE from 'three/webgpu';
import { Fn, If, ivec2, max, texture, uniform, vec2, vec4 } from 'three/tsl';
import { ARM, BOARD, CHEST, FORE, HAND, HEAD, PELVIS, SHIN, THIGH } from './motion/skeleton.js';
import { compute } from './wobble/glints.js';
import { numbers } from './wobble/job.js';

// Of him: whatever is stiff and near the eye, the middle of it (up along its own bone) and how far round that something may belong to it, in metres: a piece of his coat
// that went as fast as his hand for one moment was thrown after it, as red crumbs over the snow. Without head and legs his helmet and his boots stayed behind when he moves far from one picture to the next.
const LIMBS = [[BOARD, 0, 1], [PELVIS, 0, 0.36], [CHEST, 0.3, 0.42], [HEAD, 0, 0.26], ...[0, 1].flatMap(i => [[HAND + i, -0.07, 0.19], [FORE + 2 * i, 0.12, 0.27], [ARM + 2 * i, 0.42, 0.3], [THIGH + 2 * i, 0.64, 0.34], [SHIN + 2 * i, 0.18, 0.36]])],
  PARTS = LIMBS.map(l => l[0]);
const GO = `const PARTS = ${PARTS.length}; const BOARDS = 0; struct Go { fwd: mat4x4<f32>, bwd: mat4x4<f32>, world: mat4x4<f32>, lens: mat4x4<f32>, shade: mat4x4<f32>, before: mat4x4<f32>, was: mat4x4<f32>, went: vec4<f32>, size: vec4<f32>, was2: array<mat4x4<f32>, PARTS>, now2: array<mat4x4<f32>, PARTS>, at2: array<vec4<f32>, PARTS>, deck: vec4<f32> } // from the last picture into this one, into the one before, into the world; from the world into this one, into his shadow, into the last one, into the one before; how far he went, w: how much of its own last step each thing makes meanwhile; what sits on one of his parts: from the world into the picture before the last one, and into this one; which way is up on his board
@group(0) @binding(0) var<uniform> G: Go; @group(0) @binding(1) var depth: texture_depth_2d; @group(0) @binding(2) var moved: texture_2d<f32>; @group(0) @binding(3) var shade: texture_2d<f32>;
fn put(v: vec4<f32>) -> vec2<f32> { return v.xy / max(v.w, 1e-6); }
fn still(m: vec2<f32>) -> f32 { return 0.0006 + 0.001 * length(m); } // its way is kept in half numbers: the further it went, the coarser, and snow close by that rests seemed to move, one point in three
fn how(z: f32) -> u32 { return 1u + u32((log2(max(z, 6e-8)) + 24.0) / 24.0 * 4094.0); } // how near, in 12 bits
/** Where what stood at s (in points) in the last picture stands now; z: how near it is, w: 1 when it moves by itself. */
fn goes(s: vec2<f32>) -> vec4<f32> {
  let i = clamp(vec2<i32>(floor(s)), vec2<i32>(0), vec2<i32>(G.size.xy) - 1); let z = textureLoad(depth, i, 0); let m = textureLoad(moved, i, 0).xy;
  let n = (s / G.size.xy * 2.0 - 1.0) * vec2<f32>(1.0, -1.0); let v = vec4<f32>(n, z, 1.0); let own = m - (n - put(G.bwd * v)); var to = put(G.fwd * v); let alive = length(own) > still(m);
  if (alive) { // it moves by itself: with his board, a hand, his chest (whatever explains its last step best: where those are now is known), or over the mountain on its own
    let w = G.world * v; let p = vec4<f32>(w.xyz / w.w, 1.0); var rest = own; to += own * G.went.w;
    for (var k = 0; k < PARTS; k++) { if (distance(p.xyz, G.at2[k].xyz) > G.at2[k].w) { continue; } let his = m - (n - put(G.was2[k] * p)); let on = k == BOARDS && abs(dot(p.xyz - G.at2[k].xyz, G.deck.xyz)) < 0.09 && length(his) < 3.0 * still(m); if (on || length(his) < length(rest)) { rest = his; to = put(G.now2[k] * p) + his * G.went.w; } if (on) { break; } }
  }
  return vec4<f32>((to * vec2<f32>(0.5, -0.5) + 0.5) * G.size.xy, z, select(0.0, 1.0, alive));
}
/** Right beside something nearer that goes another way the smoothing has mixed both: that would be a thin line of him left behind in the snow. A twig before the sky is such an edge itself: it goes. */
fn rim(i: vec2<i32>, g: vec4<f32>) -> bool {
  let n = vec2<i32>(G.size.xy); var edge = false; var thin = false;
  for (var j = 0; j < 12; j++) { let d = j & 3; // round him the rim is three points wide
    let b = clamp(i + vec2<i32>((d & 1) * (d - 2), (1 - (d & 1)) * (d - 1)) * (1 + j / 4), vec2<i32>(0), n - 1); let z = textureLoad(depth, b, 0); let closer = z > g.z * 1.1 + 1e-6; let hand = g.w < 0.5 && z > g.z * 1.02; // his glove hangs close over the snow
    if (closer || hand || z * 1.1 + 1e-6 < g.z) { let h = goes(vec2<f32>(b) + 0.5); if (length((h.xy - vec2<f32>(b)) - (g.xy - vec2<f32>(i))) > 0.75) { if (closer || hand) { edge = edge || (closer && j < 4) || h.w > 0.5; } else { thin = thin || j < 4; } } } }
  return edge && !thin;
}
/** How much of his shadow lies at a place in the world. */
fn dark(p: vec3<f32>) -> f32 {
  let c = (G.shade * vec4<f32>(p, 1.0)).xy; if (any(abs(c - 0.5) > vec2<f32>(0.48))) { return 0.0; }
  let n = vec2<f32>(textureDimensions(shade)); let i = vec2<i32>(vec2<f32>(c.x, 1.0 - c.y) * n); return (textureLoad(shade, i, 0).r + textureLoad(shade, i + vec2<i32>(3, 1), 0).r + textureLoad(shade, i + vec2<i32>(-1, 3), 0).r + textureLoad(shade, i + vec2<i32>(-3, -1), 0).r + textureLoad(shade, i + vec2<i32>(1, -3), 0).r) * 0.2;
}
fn far(m: vec2<f32>, eye: vec2<f32>) -> bool { return length(m - eye) > still(m); }
/** His shadow goes with him over ground that rests: where its edge has come to or gone from, the snow is taken from where the edge was. */
fn shaded(q: vec2<f32>) -> vec3<f32> { // z: 1 where the snow it should be taken from is not to be seen
  let i = clamp(vec2<i32>(floor(q)), vec2<i32>(0), vec2<i32>(G.size.xy) - 1); let z = textureLoad(depth, i, 0); let v = vec4<f32>((q / G.size.xy * 2.0 - 1.0) * vec2<f32>(1.0, -1.0), z, 1.0);
  if (z < 1e-4 || far(textureLoad(moved, i, 0).xy, v.xy - put(G.bwd * v))) { return vec3<f32>(q, 0.0); }
  let w = G.world * v; let p = w.xyz / w.w; if (abs(dark(p) - dark(p - G.went.xyz)) < 0.05) { return vec3<f32>(q, 0.0); }
  let c = G.before * vec4<f32>(p - G.went.xyz, 1.0); let s = (c.xy / c.w * vec2<f32>(0.5, -0.5) + 0.5) * G.size.xy; if (c.w <= 0.0 || any(s < vec2<f32>(0.0)) || any(s >= G.size.xy)) { return vec3<f32>(q, 1.0); }
  let there = textureLoad(depth, vec2<i32>(s), 0); if (abs(there / (c.z / c.w) - 1.0) >= 0.05 || rim(vec2<i32>(s), goes(s))) { return vec3<f32>(q, 1.0); } return vec3<f32>(s, 0.0); // only where one sees that ground, and none of him mixed into it
}`;
const throwAll = `${GO}
@group(0) @binding(4) var<storage, read_write> spots: array<atomic<u32>>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = vec2<i32>(G.size.xy); let i = vec2<i32>(id.xy); if (any(i >= n)) { return; }
  let g = goes(vec2<f32>(i) + 0.5);
  if (rim(i, g)) { return; }
  if (any(abs(g.xy) > vec2<f32>(1e5))) { return; } let t = vec2<i32>(floor(g.xy)); let o = i - t; if (any(t < vec2<i32>(0)) || any(t >= n) || any(abs(o) > vec2<i32>(511))) { return; }
  atomicMax(&spots[t.y * n.x + t.x], (how(g.z) << 20u) | (u32(o.x + 512) << 10u) | u32(o.y + 512));
  for (var a = 0; a < 2; a++) { // a crest close by that he comes up to grows from one row to several: whatever lies between two neighbours of one piece belongs to the further one, or the valley behind shines through in streaks
    let b = i + vec2<i32>(a, 1 - a); if (any(b >= n)) { continue; } let h = goes(vec2<f32>(b) + 0.5); let d = vec2<i32>(floor(h.xy)) - t; let m = max(abs(d.x), abs(d.y));
    if (m < 2 || m > 12 || abs(i32(how(h.z)) - i32(how(g.z))) > 120 || h.w != g.w || rim(b, h)) { continue; }
    for (var k = 1; k < m; k++) { let c = t + vec2<i32>(round(vec2<f32>(d) * f32(k) / f32(m))); let e = select(i, b, h.z < g.z) - c; if (any(c < vec2<i32>(0)) || any(c >= n) || any(abs(e) > vec2<i32>(511))) { continue; }
      atomicMax(&spots[c.y * n.x + c.x], (how(min(g.z, h.z)) << 20u) | (u32(e.x + 512) << 10u) | u32(e.y + 512)); } }
}`;
const find = `${GO}
@group(0) @binding(4) var<storage, read> spots: array<u32>; @group(0) @binding(5) var out1: texture_storage_2d<rgba16float, write>;
fn spot(p: vec2<i32>) -> u32 { let n = vec2<i32>(G.size.xy); if (any(p < vec2<i32>(0)) || any(p >= n)) { return 0u; } return spots[p.y * n.x + p.x]; }
fn off(k: u32) -> vec2<f32> { return vec2<f32>(f32((k >> 10u) & 1023u), f32(k & 1023u)) - 512.0; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = vec2<i32>(G.size.xy); let i = vec2<i32>(id.xy); if (any(i >= n)) { return; }
  let p = vec2<f32>(i) + 0.5; var near = 0u; var far = 0xffffffffu; let mine = spot(i);
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { let k = spot(i + vec2<i32>(x, y)); if (k > 0u) { near = max(near, k); far = min(far, k); } } }
  var q = p; var with1 = false; var done = false; var tries = array<u32, 3>(near, mine, far);
  if (near > 0u) { for (var t = 0; t < 3 && !done; t++) { let k = tries[t]; if (k == 0u) { continue; }
    var s = p + off(k); for (var j = 0; j < 2; j++) { s = p - (goes(s).xy - s); }
    let g = goes(s); if (length(g.xy - p) < 1.0 && !rim(vec2<i32>(floor(s)), g)) { q = s; done = true; } } }
  if (near > 0u) { for (var t = 0; t < 3 && !done; t++) { let k = tries[t]; if (k == 0u || (t > 0 && k == tries[t - 1])) { continue; } // when he goes far from one picture to the next, snow close by grows so much that the short way above never settles: here by how fast it grows
    var s = p + off(k); var step = vec2<f32>(9.0); for (var j = 0; j < 4; j++) { let c = goes(s).xy; let a = goes(s + vec2<f32>(1.5, 0.0)).xy - c; let b = goes(s + vec2<f32>(0.0, 1.5)).xy - c; let det = a.x * b.y - a.y * b.x; let e = p - c;
      step = clamp(select(e * 0.5, 1.5 * vec2<f32>(e.x * b.y - e.y * b.x, a.x * e.y - a.y * e.x) / det, abs(det) > 0.3), vec2<f32>(-12.0), vec2<f32>(12.0)); s += step; }
    let g = goes(s); if (length(step) < 1.0 && length(g.xy - p) < 9.0 && // a point of then covers several of now: it is near enough in the picture of then
       !rim(vec2<i32>(floor(s)), g)) { q = s; done = true; } } }
  for (var a = 0; a < 2; a++) { // drawn larger than it was, a thin twig that rushes past tears: a hole with it on both sides is closed
    let d = vec2<i32>(1 - a, a); let k = spot(i + d); let l = spot(i - d); let m = min(k >> 20u, l >> 20u); if (m > (mine >> 20u) + 20u && length(off(k)) > 8.0) { let kept = select(goes(q).z, 0.0, !done); if (m > how(kept) + 20u) { q = vec2<f32>(i + d) + 0.5 + off(k); done = true; } } }
  var by = 0; for (var j = 0; j < 9; j++) { by += select(0, 1, spot(i + vec2<i32>(j % 3 - 1, j / 3 - 1)) > 0u); }
  if (!done && mine > 0u && by > 4) { q = p + off(mine); done = true; }
  if (!done) { // nothing came here, or a single crumb: what lies round about and furthest off goes on
    let lone = mine > 0u; var r = 2.0; var top = 0u; var crown = p; var least = 0xffffffffu; for (var ring = 0; ring < 6 && !done; ring++) { least = 0xffffffffu; var some = 0; var way = vec2<i32>(0);
      for (var j = 0; j < 8; j++) { let a = (f32(j) + 0.5 * f32(ring & 1)) * 0.7854; let d = vec2<i32>(round(vec2<f32>(cos(a), sin(a)) * r)); let k = spot(i + d); if (k > 0u) { some++; if (k > top) { top = k; crown = vec2<f32>(i + d) + 0.5 + off(k); } if (k < least) { least = k; way = d; } } }
      if (some > 2) { q = p + vec2<f32>(way) + off(least); done = true; // the snow behind him from beside him, as in a mirror; if something nearer lies there, only its edge
        let m = i + 2 * way; let k = spot(m); if (k > 0u && (k >> 20u) <= (least >> 20u) + 40u) { q = vec2<f32>(m) + 0.5 + off(k); } } r *= 2.0; }
    done = top == 0u; let him = goes(p); if (!done && him.w > 0.5 && (least >> 20u) < 2300u) { // before a mountain far off, which hardly moves in the picture: straight away from him to what is seen there, and that as in a mirror. Each point by itself put crumbs of snow on the rock
      var away = vec2<f32>(0.0); let r1 = max(r * 0.5, 4.0); let behind = (least >> 20u) + 40u; var lo = vec2<f32>(1e5); var hi = vec2<f32>(-1e5);
      for (var j = 0; j < 16; j++) { let a = f32(j) * 0.3927; let d = vec2<f32>(cos(a), sin(a)); let k = spot(i + vec2<i32>(round(d * r1))); if (k > 0u && (k >> 20u) <= behind) { away += d; lo = min(lo, off(k)); hi = max(hi, off(k)); } }
      if (length(away) > 1.0 && all(hi - lo < vec2<f32>(3.0))) { away = normalize(away); for (var j = 1; j < 16 && !done; j++) { let d = away * f32(j) * 1.5; let k = spot(i + vec2<i32>(round(d))); if (k == 0u || (k >> 20u) > behind) { continue; }
        let m = vec2<i32>(round(d * 2.0)); let l = spot(i + m); q = p + select(round(d) + off(k), vec2<f32>(m) + off(l), l > 0u && (l >> 20u) <= behind); done = true; with1 = true; } } } // he keeps his place in the picture and the snow rushes past behind him: what lay at this very place a moment ago looked just the same, and it is one piece. Put together from many sides the snow he uncovers was a heap of confetti
    if (!done && him.w < 0.5) { let z = i32(how(him.z)); let a = i32(least >> 20u); let b = i32(top >> 20u); // as near as what lies round here; behind a trunk, which stands still itself, only if it is not the trunk
      if (z > a - 40 && z < b + 40 && (b - a < 110 || goes(crown).w > 0.5) && !rim(i, him)) { q = p; done = true; with1 = true; } }
    if (!done && lone) { q = p + off(mine); done = true; }
    // a crack between his arm and his chest, with him on both sides, is still him
    if (him.w > 0.5) { for (var j = 0; j < 12 && !done; j++) { let a = j & 3; let d = vec2<i32>(select(1, 0, a == 1), select(select(1, -1, a == 3), 0, a == 0)) * (3 + 3 * (j / 4)); let k = spot(i + d); let l = spot(i - d);
      if (k > 0u && l > 0u && abs(i32(min(k, l) >> 20u) - i32(how(him.z))) < 14) { q = p + off(k); done = true; } } }
    for (var j = 0; j < 17 && !done; j++) { // he keeps his place in the picture and the snow rushes past behind him: beside him it looked just the same a moment ago
      let c = clamp(i + select(vec2<i32>(0), vec2<i32>((j & 1) * (((j - 1) & 3) - 1), ((j + 1) & 1) * (((j - 1) & 3) - 2)) * (4 << u32((j - 1) / 4)), j > 0), vec2<i32>(0), n - 1); let h = goes(vec2<f32>(c) + 0.5);
      if (h.w < 0.5 && how(h.z) + 10u < (top >> 20u) && !rim(c, h)) { q = vec2<f32>(c) + 0.5; done = true; with1 = true; } } }
  if (!with1) { // what is taken from beside him has his shadow where it belongs already
    let c = shaded(q); if (c.z > 0.5) { let h = goes(p); if (h.w < 0.5 && abs(i32(how(h.z)) - i32(how(goes(q).z))) < 40 && !rim(i, h)) { q = p; } } else { q = c.xy; } }
  textureStore(out1, i, vec4<f32>(p - q, 0.0, 0.0));
}`;
const TU = globalThis.GPUTextureUsage, BU = globalThis.GPUBufferUsage;

export class Between {
  on = false;
  ready = false; // is there a finished picture to go on from
  #to = new THREE.Matrix4(); // eye and lens of the last real picture, and of the one before
  #was = new THREE.Matrix4();
  #now = new THREE.Matrix4();
  #back = new THREE.Matrix4();
  #m = new THREE.Matrix4();
  #from = new THREE.Matrix4();
  #off = new THREE.Matrix4();
  #he = new THREE.Vector3();
  #at = new THREE.Vector3();
  #n = new Float32Array(124 + 36 * PARTS.length);
  #last = PARTS.map(() => new THREE.Matrix4()); // where his parts were in the last real picture, and in the one before
  #before = PARTS.map(() => new THREE.Matrix4());
  /** aa: the smoothing (its last result is what is shown on), view: the scene, flying: () => the picture of what flies, figure: his body, shade: his shadow as seen from the sun, shadeOf: from the world into it. */
  constructor({ renderer, aa, view, shade, shadeOf, flying, figure }) {
    Object.assign(this, { renderer, aa, view, flying, shade, shadeOf, figure });
    this.picture = texture(aa._resolveRenderTarget.texture);
    this.moved = texture(view.getTexture('velocity'));
    this.air = texture(flying());
    this.shift = texture(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType)); // how far what is seen at each place has come, in points of the scene
    this.shift.value.needsUpdate = true;
    this.size = uniform(new THREE.Vector2(1, 1)); // of the scene
    this.world = uniform(new THREE.Matrix4());
    this.lens = uniform(new THREE.Matrix4());
    this.went = uniform(new THREE.Vector3()); // how far he has gone since
    this.far = uniform(0.02); // how deep in the picture he stands
    /** Which place of the last picture (0..1) belongs to place p of this one. */
    this.from = Fn(([p]) => p.sub(this.shift.load(ivec2(p.clamp(0, 0.99999).mul(this.size))).xy.div(this.size)));
    /** Where two things meet (his sleeve before the snow) the points round it came from different places: what each of them brings is mixed, softly over three by three points, or the edge stands there in little steps in every second picture. own: what was found without it. */
    this.mixed = (p, own) => {
      const at = p.clamp(0, 0.99999).mul(this.size).toVar(), i = at.floor().toVar(), f = at.sub(i).toVar(), end = this.size.sub(1), came = (x, y) => this.shift.load(ivec2(i.add(vec2(x, y)).clamp(vec2(0), end))).xy.toVar(), rows = [-1, 0, 1], all = rows.map(y => rows.map(x => came(x, y))), here = all[1][1];
      If(rows.flatMap(y => rows.map(x => all[y + 1][x + 1].sub(here).abs())).reduce((a, b) => max(a, b)).dot(vec2(1)).greaterThan(1), () => {
        const way = [f.oneMinus().mul(f.oneMinus()).mul(0.5), f.mul(f.oneMinus()).add(0.5), f.mul(f).mul(0.5)].map(w => w.toVar()); // of the three points beside each other, in x and in y
        own.assign(all.flatMap((row, y) => row.map((s, x) => this.picture.sample(p.sub(s.div(this.size))).rgb.mul(way[x].x).mul(way[y].y))).reduce((a, b) => a.add(b)));
      });
    };
    /** The same for what flies round him: thrown snow goes half as fast as he does. */
    this.fly = Fn(([p]) => {
      const w = this.world.mul(vec4(p.mul(vec2(2, -2)).add(vec2(-1, 1)), this.far, 1)).toVar(), c = this.lens.mul(vec4(w.xyz.div(w.w).add(this.went.mul(0.5)), 1)).toVar();
      return p.sub(c.xy.div(max(c.w, 1e-6)).mul(vec2(0.5, -0.5)).add(0.5).sub(p));
    });
  }
  /** Right after a real picture: from here the next one goes on. he: where he is. */
  took(cam, he, seconds, shutter) {
    this.seconds = seconds; // since the real picture before
    this.shutter = shutter;
    this.#was.copy(this.#to);
    this.#to.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!this.ready) this.#was.copy(this.#to);
    const { root, bones } = this.figure();
    root.updateMatrixWorld(true);
    PARTS.forEach((k, i) => {
      this.#before[i].copy(this.ready ? this.#last[i] : bones[k].matrixWorld);
      this.#last[i].copy(bones[k].matrixWorld);
    });
    this.#he.copy(he);
    this.ready = true;
  }
  /** The picture between, as things are now. seconds: since the last real one. */
  draw(cam, he, seconds, shutter) {
    this.#aim(cam, he, Math.min(seconds / Math.max(this.seconds, 1e-3), 1));
    const own = shutter.value;
    shutter.value = this.shutter;
    this.pipeline.render();
    shutter.value = own;
  }
  #aim(cam, he, part) {
    cam.updateMatrixWorld();
    const { aa, view, renderer } = this, { width: w, height: h } = view.renderTarget, { device } = renderer.backend, has = t => renderer.backend.get(t).texture, back = this.#back.copy(this.#to).invert(), n = this.#n, went = this.went.value.subVectors(he, this.#he), { root, bones } = this.figure();
    root.updateMatrixWorld(true);
    this.#now.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (went.length() > 3) went.set(0, 0, 0);
    // The world is counted from where he stands: from the corner of the map the chip's numbers are half a millimetre coarse, and what lies right before the eye would tremble.
    const from = this.#from.makeTranslation(he.x, he.y, he.z);
    this.world.value.makeTranslation(-he.x, -he.y, -he.z).multiply(back);
    this.lens.value.multiplyMatrices(this.#now, from);
    this.far.value = Math.max(this.#at.copy(this.#he).applyMatrix4(this.#to).z, 1e-5);
    this.picture.value = aa._resolveRenderTarget.texture;
    this.moved.value = view.getTexture('velocity');
    this.air.value = this.flying();
    this.size.value.set(w, h);
    this.jobs ??= [compute(device, 'between throw', throwAll), compute(device, 'between find', find)];
    this.N ??= numbers(device, n.byteLength);
    if (this.name !== w + 'x' + h) {
      this.name = w + 'x' + h;
      const old = [this.spots, this.came];
      this.spots = device.createBuffer({ label: 'between spots', size: w * h * 4, usage: BU.STORAGE | BU.COPY_DST });
      this.came = device.createTexture({ label: 'between came', size: [w, h], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
      this.shift.value = Object.assign(new THREE.ExternalTexture(this.came), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      device.queue.onSubmittedWorkDone().then(() => old.forEach(o => o?.destroy()));
    }
    n.set(this.#m.multiplyMatrices(this.#now, back).elements, 0);
    n.set(this.#m.multiplyMatrices(this.#was, back).elements, 16);
    n.set(this.world.value.elements, 32);
    n.set(this.lens.value.elements, 48);
    [this.shadeOf.value, this.#to, this.#was].forEach((own, i) => n.set(this.#m.multiplyMatrices(own, from).elements, 64 + 16 * i));
    n.set([went.x, went.y, went.z, part, w, h, 0, 0], 112);
    PARTS.forEach((k, i) => {
      const off = this.#off.copy(this.#last[i]).invert().multiply(from); // from the world, counted from him, onto this part as it lay in the last picture
      n.set(this.#m.multiplyMatrices(this.#was, this.#before[i]).multiply(off).elements, 120 + 16 * i);
      n.set(this.#m.multiplyMatrices(this.#now, bones[k].matrixWorld).multiply(off).elements, 120 + 16 * (PARTS.length + i));
      const at = this.#at.set(0, LIMBS[i][1], 0).applyMatrix4(this.#last[i]).sub(he);
      n.set([at.x, at.y, at.z, LIMBS[i][2]], 120 + 32 * PARTS.length + 4 * i);
    });
    const up = this.#at.setFromMatrixColumn(this.#last[0], 1).normalize(); // of his board, the first of his parts
    n.set([up.x, up.y, up.z, 0], 120 + 36 * PARTS.length);
    device.queue.writeBuffer(this.N, 0, n);
    const e = device.createCommandEncoder(), read = [this.N, has(view.deep ?? view.renderTarget.depthTexture), has(this.moved.value), has(this.shade), this.spots];
    e.clearBuffer(this.spots);
    const pass = e.beginComputePass({ label: 'between' });
    for (const [job, things] of [[this.jobs[0], read.with(3, null)], [this.jobs[1], [...read, this.came]]]) {
      pass.setPipeline(job.pipe);
      pass.setBindGroup(0, job.group(device, things));
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
    }
    pass.end();
    device.queue.submit([e.finish()]);
  }
}
