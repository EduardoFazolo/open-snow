import { maps } from '../graphics.js';
import * as THREE from 'three/webgpu';
import { Fn, wgslFn, storage, instancedArray, instanceIndex, uniform, uniformArray, int, ivec2, vec2, vec3, float, sampler } from 'three/tsl';
import { N as WIDE_N, CELL as WIDE } from '../tracks.js';
// Snow seen from standing height. The map of the tracks has 1 cm cells, which on this screen are ten dots wide right under your eyes. So the 6 m round
// somebody who walks have cells of 3 mm, with every boot print pressed into both maps by one and the same shape. New ground is copied from the coarse map.
// Places near the eye are counted from the camera: a whole coordinate (4231.5971) is only good to half a millimetre on the graphics chip, and grain turns to blocks.
export const N = maps ? 2048 : 1024,
  CELL = 6.144 / N; // 3 mm
const part = (v, n) => v - Math.floor(v / n) * n,
  SPAN = N * CELL,
  STEP = N / 32,
  BOX = 0.140625 * N,
  WIDE_BOX = 104,
  MOST = 4;
const read = (name, n, cell, out) => /* wgsl */ `
  let i = vec2<i32>(floor(u)); let f = u - floor(u); let za = ((i.y - 1) & ${n - 1}) * ${n}; let zb = ((i.y + 2) & ${n - 1}) * ${n}; let ca = (i.x - 1) & ${n - 1}; let cb = (i.x + 2) & ${n - 1};
  if (buf[za + ca] == 0.0 && buf[za + cb] == 0.0 && buf[zb + ca] == 0.0 && buf[zb + cb] == 0.0) { return vec3<f32>(0.0); }
  let wx = ${name}w(f.x); var wz = ${name}w(f.y); let dx = ${name}s(f.x); var dz = ${name}s(f.y); var o = vec3<f32>(0.0);
  for (var r = 0; r < 4; r++) { var h = vec4<f32>(0.0); let y = ((i.y + r - 1) & ${n - 1}) * ${n}; for (var c = 0; c < 4; c++) { h[c] = buf[y + ((i.x + c - 1) & ${n - 1})]; } let row = dot(h, wx); o += vec3<f32>(row * wz[r], dot(h, dx) * wz[r], row * dz[r]); }
  return ${out}vec3<f32>(o.x, o.yz / ${cell});
}
fn ${name}w(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; } // the soft curve: a sharper one shows the cells as teeth
fn ${name}s(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(-s*s, 3.0*t*t - 4.0*t, -3.0*s*s + 4.0*s, t*t) * 0.5; }`;
// q: place counted from the corner of cell 0 of this round of the map, in metres
const closeFn = wgslFn(`fn closeCut(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> vec3<f32> { let u = q / ${CELL} - 0.5; ${read('cl', N, CELL, '')}`);
const wideFn = wgslFn(`fn wideCut(q: vec2<f32>, buf: ptr<storage, array<f32>, read>) -> vec3<f32> { let u = q / ${WIDE} - 0.5; ${read('wd', WIDE_N, WIDE, '')}`);
// Helpers for whatever presses into the snow. They travel with the function that uses them, one function to a program.
const helps = /* wgsl */ `fn bsmin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
// a broken lump: half sunk, with flat sides, never a ball
fn bcrumb(q: vec2<f32>, size: f32, many: f32, cell: f32) -> f32 {
  if (many < 0.02 || size < cell * 2.0) { return 0.0; } let g = q / size; let c0 = floor(g); var top = 0.0;
  for (var j = -1; j < 2; j++) { for (var i = -1; i < 2; i++) { let c = c0 + vec2<f32>(f32(i), f32(j)); let r = vec3<f32>(bh(c + 0.5), bh(c + 31.7), bh(c + 77.1)); if (r.z > many) { continue; }
    let d = g - c - 0.25 - 0.5 * r.xy; let a = r.x * 6.283; let k = vec2<f32>(cos(a), sin(a)); let m = vec2<f32>(dot(d, k), dot(d, vec2<f32>(-k.y, k.x)) * (1.0 + 0.7 * r.y)); let R = 0.20 + 0.26 * r.y * (0.4 + r.x);
    let l = mix(length(m), max(abs(m.x), abs(m.y)) , 0.45) / R; top = max(top, (1.0 - smoothstep(0.35, 1.0, l)) * R * (0.75 + 0.5 * dot(m, k) / R)); } }
  return top * size * 0.9; }
fn bn(p: vec2<f32>) -> f32 { let i = floor(p); let g = p - i; let f = g * g * (3.0 - 2.0 * g); return mix(mix(bh(i), bh(i + vec2<f32>(1.0, 0.0)), f.x), mix(bh(i + vec2<f32>(0.0, 1.0)), bh(i + vec2<f32>(1.0, 1.0)), f.x), f.y); }
fn bh(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;
// One boot. p: place in the print's own metres, x to the toes, y to the outside. All noise hangs on the print and its number, so no two are alike.
// firm 1: a groomed run. The edge stays sharp, the tread is printed. firm 0: deep snow. Walls lean back and break, lumps fall in, the tread is lost.
const boot = wgslFn(`fn boot(p: vec2<f32>, old: f32, depth: f32, firm: f32, seed: f32, toe: f32, cell: f32) -> f32 {
  let q = p + seed * vec2<f32>(3.7, 1.9); let fine = 1.0 - smoothstep(0.0032, 0.008, cell);
  let ball = length(vec2<f32>(max(abs(p.x - 0.058) - 0.042, 0.0), p.y - 0.004 + 0.10 * (p.x - 0.05) * (p.x - 0.05) * 4.0)) - 0.051; let heel = length(vec2<f32>(max(abs(p.x + 0.092) - 0.020, 0.0), p.y)) - 0.041; let arch = length(vec2<f32>(max(abs(p.x + 0.02) - 0.05, 0.0), p.y - 0.004)) - 0.037;
  var out = bsmin(bsmin(ball, arch, 0.03), heel, 0.03); let loose = 1.0 - firm;
  let rag = (bn(q / 0.047) - 0.5) * mix(0.030, 0.006, firm) + (bn(q / 0.016 + 7.0) - 0.5) * mix(0.012, 0.005, firm) + (bn(q / 0.006 + 3.0) - 0.5) * 0.0022 * fine;
  let e = out + rag; let wall = max(mix(0.014 + 0.30 * depth, 0.005 + 0.1 * depth, firm), cell * 1.4); let w = 1.0 - smoothstep(0.0, 1.0, e / wall);
  // the sole: heel and ball pressed, the arch a little higher, ribs of snow left in its grooves, here and there broken off
  let bar = abs(fract((p.x + 0.50 * abs(p.y)) / 0.024 + 0.3) - 0.5) * 0.024; let mid = abs(p.y - 0.002);
  let rib = max(1.0 - smoothstep(0.0022, 0.0046, bar), 1.0 - smoothstep(0.0020, 0.0042, mid)) * smoothstep(-0.004, -0.009, out) * smoothstep(0.30, 0.62, 0.6 * bn(q / 0.026 + 11.0) + 0.4 * bn(q / 0.009 + 15.0) + 0.10 * firm);
  let hollow = smoothstep(0.045, 0.02, abs(p.x + 0.033)); let press = 1.0 + (bn(vec2<f32>(seed * 7.1, 0.5)) - 0.5) * 2.2 * p.x + 5.5 * toe * p.x + (bn(vec2<f32>(seed * 5.3, 9.5)) - 0.5) * 3.0 * p.y;
  let grain = (bn(q / 0.021 + 5.0) - 0.5) * mix(0.012, 0.0024, firm) + (bn(q / 0.0075 + 2.0) - 0.5) * 0.0018 * fine;
  let floorY = -depth * press + rib * 0.0036 * fine * (0.35 + 0.65 * firm) * (0.6 + 0.8 * bn(q / 0.05 + 33.0)) + hollow * min(0.10 * depth + 0.0015, 0.008) + grain * step(e, wall);
  var h = select(old, mix(old, min(floorY, old), w), w > 0.0);
  // what gave way to the boot: a low broken shoulder in some places, and crumbs, most of them right at the edge and before the toes
  let side = smoothstep(0.35, 0.75, bn(q / 0.06 + 21.0)); let swell = (e - wall) / (0.016 + 0.22 * depth); if (swell > 0.0 && swell < 1.0) { h += (0.0022 + 0.09 * depth) * side * sin(3.1416 * sqrt(swell)) * (0.6 + 0.8 * bn(q / 0.012 + 4.0)); }
  let ahead = smoothstep(0.02, 0.16, p.x); let away = max(out, 0.0); let many = mix(0.50, 0.95, loose) * exp(-away / (0.012 + 0.022 * ahead + 0.12 * depth)) * select(1.0, 0.45, out < -0.01);
  h += bcrumb(q, 0.011, many * 0.55, cell) + bcrumb(q + 5.3, 0.019, many * 0.33, cell) + bcrumb(q + 9.1, 0.034, many * mix(0.32, 0.10, firm), cell);
  return h;
}
${helps}`);

// Hands in the snow. p: place counted from where the stroke begins, q: the same counted from a fixed corner of the world, so one stroke goes on where the last one ended.
// s: the way of the stroke and its radius, m: how deep, how high what is laid on, how many crumbs, how firm. Below 0 depth is counted from the untouched snow.
const hand = wgslFn(`fn hand(p: vec2<f32>, q: vec2<f32>, old: f32, s: vec4<f32>, m: vec4<f32>, cell: f32) -> f32 {
  let fine = 1.0 - smoothstep(0.0032, 0.008, cell); let R = s.z; let len = length(s.xy); let way = select(vec2<f32>(1.0, 0.0), s.xy / max(len, 1e-5), len > 0.004);
  let along = clamp(dot(p, way), 0.0, len); let d = length(p - way * along);
  let rag = (bn(q / 0.061) - 0.5) * 0.62 * R + (bn(q / 0.023 + 7.0) - 0.5) * 0.24 * R + (bn(q / 0.009 + 3.0) - 0.5) * 0.004;
  let t = max((d + rag) / R, 0.0); var h = old;
  if (m.x > 0.0) {
    // broken out, not cut out: steep torn sides, a lumpy floor, and the lines the fingers draw along the stroke
    let c = dot(p, vec2<f32>(-way.y, way.x)) / 0.023 + 0.3 * bn(q / 0.05); let lines = abs(fract(c) - 0.5) * 0.013 * smoothstep(0.02, 0.09, len);
    let bed = -m.x * (1.0 - smoothstep(0.45, 1.0, t)) * (0.86 + 0.28 * bn(q / 0.045 + 5.0)) + ((bn(q / 0.019 + 2.0) - 0.5) * 0.013 + (bn(q / 0.0085 + 9.0) - 0.5) * 0.006 * fine + lines) * (1.0 - smoothstep(0.8, 1.0, t)) * min(m.x / 0.04, 1.0);
    if (t < 1.0) { h = bsmin(old, bed, 0.006); }
  }
  // laid on: broken snow in a heap, higher in the middle
  if (m.y > 0.0) { let heap = (1.0 - smoothstep(0.0, 1.35, t)) * (0.55 + 0.9 * bn(q / 0.028 + 41.0)) + 0.35 * (bn(q / 0.011 + 44.0) - 0.4) * (1.0 - smoothstep(0.9, 1.7, t)); h += m.y * max(heap, 0.0); }
  if (m.z > 0.0) {
    let out = max(d - R, 0.0); let many = m.z * exp(-out / (0.45 * R + 0.02)) * select(1.0, 0.4, t < 0.8); let k = vec2<f32>(m.x + m.z, len) * 37.0;
    h += bcrumb(q + k, 0.012, many * 0.55, cell) + bcrumb(q + k + 5.3, 0.021, many * 0.36, cell) + bcrumb(q + k + 9.1, 0.036, many * 0.22 * (1.2 - m.w), cell);
  }
  return h;
}
${helps}`);
// Sun and sky that reach a point of the fine map: x the sun, y the sky.
const lightFn = wgslFn(`fn closeLight(q: vec2<f32>, h0: f32, slope: vec2<f32>, sun: vec3<f32>, buf: ptr<storage, array<f32>, read>, turn: f32) -> vec2<f32> {
  var sky = 0.0; var any = abs(h0); let a0 = turn * 6.283;
  for (var k = 0; k < 10; k++) { let a = a0 + f32(k) * 2.39996; let r = 0.006 + 0.0052 * f32(k); let c = vec2<i32>(floor((q + r * vec2<f32>(cos(a), sin(a))) / ${CELL})); let h = buf[(c.y & ${N - 1}) * ${N} + (c.x & ${N - 1})]; any += abs(h); sky += clamp((h - h0) / r - 0.12, 0.0, 1.6); }
  if (any < 0.0004) { return vec2<f32>(1.0); }
  let flat1 = max(length(sun.xz), 1e-4); let dir = sun.xz / flat1; let rise = sun.y / flat1 - dot(slope, dir); var open = 1.0;
  for (var k = 0; k < 12; k++) { let t = 0.005 + (f32(k) + turn) * (0.0045 + f32(k) * 0.0022); let u = (q + dir * t) / ${CELL} - 0.5; let c = vec2<i32>(floor(u)); let f = u - floor(u); let r0 = (c.y & ${N - 1}) * ${N}; let r1 = ((c.y + 1) & ${N - 1}) * ${N}; let x0 = c.x & ${N - 1}; let x1 = (c.x + 1) & ${N - 1}; let h = mix(mix(buf[r0 + x0], buf[r0 + x1], f.x), mix(buf[r1 + x0], buf[r1 + x1], f.x), f.y); open = min(open, 1.0 - smoothstep(0.0008, 0.0025 + t * 0.10, h - h0 - rise * t)); } // read smoothly, or the 3 mm cells show as teeth
  return vec2<f32>(open, 1.0 / (1.0 + sky * 0.16)); }`);
// Grain of untouched snow close to the eye: clusters of a few millimetres. xy tilt, z shade.
const grainFn = wgslFn(`fn closeGrain(a: vec2<f32>, b: vec2<f32>, dxa: vec2<f32>, dya: vec2<f32>, t: texture_2d<f32>, s: sampler) -> vec3<f32> {
  let one = textureSampleGrad(t, s, a, dxa / 1.63, dya / 1.63).xyz; let two = textureSampleGrad(t, s, b, dxa / 0.71, dya / 0.71).xyz;
  return vec3<f32>((one.xy - 0.502) * 8.0 + (two.xy - 0.502) * 5.0, (one.z * 2.0 - 1.0) + 0.6 * (two.z * 2.0 - 1.0)); }`);

export class CloseSnow {
  map = instancedArray(N * N, 'float');
  read = storage(this.map.value, 'float', N * N).toReadOnly();
  from = uniform(new THREE.Vector2()); // the camera, counted from the corner of the map's round it stands in
  grainAt = uniform(new THREE.Vector4()); // the same for the two layers of grain
  mid = uniform(new THREE.Vector3()); // middle of the map counted from the camera, and how much of all this is there
  grain = uniform(0.09);
  jobs = [];
  number = 0;
  constructor(tracks) {
    this.tracks = tracks;
    tracks.boot = e => this.boot(e);
    const at = (c, n) => c.x.bitAnd(n - 1).add(c.y.bitAnd(n - 1).mul(n)),
      corner = (this.corner = uniform(new THREE.Vector2())),
      wide = (this.wide = uniform(STEP, 'int')),
      base = (this.base = uniform(new THREE.Vector2())); // the corner again, in metres from the coarse map's own round
    const fill = n => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(wide), i.div(wide)).toVar();
      this.map.element(at(o.add(ivec2(corner)), N)).assign(wideFn({ q: vec2(o).add(0.5).mul(CELL).add(base), buf: tracks.read }).x);
    })().compute(n);
    this.strip = fill(STEP * N);
    this.whole = fill(N * N);
    const a = (this.a = uniformArray(Array.from({ length: MOST }, () => new THREE.Vector4()))), // toe direction, side, number
      b = (this.b = uniformArray(Array.from({ length: MOST }, () => new THREE.Vector4()))); // where it lies from the corner of the box, depth, how firm
    const press = (map, n, cell, box, k) => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(box), i.div(box)).toVar(), c = o.add(ivec2(corner)), e = map.element(at(c, n)),
        p = vec2(o).add(0.5).mul(cell).sub(b.element(k).xy).toVar(), d = a.element(k);
      e.assign(boot({ p: vec2(p.dot(d.xy), p.dot(vec2(d.y.negate(), d.x)).mul(d.z)), old: e, depth: b.element(k).z, firm: b.element(k).w, seed: d.w.floor(), toe: d.w.fract(), cell: float(cell) }));
    })().compute(box * box);
    this.near = press(this.map, N, CELL, BOX, 0);
    this.far = press(tracks.depth, WIDE_N, WIDE, WIDE_BOX, 0);
    const work = (map, n, cell, box) => Fn(() => {
      const i = int(instanceIndex), o = ivec2(i.mod(box), i.div(box)).toVar(), e = map.element(at(o.add(ivec2(corner)), n)), g = vec2(o).add(0.5).mul(cell).toVar(), A = a.element(0), B = b.element(0);
      e.assign(hand({ p: g.sub(A.xy), q: g.add(A.zw), old: e, s: B, m: a.element(1), cell: float(cell) }));
    })().compute(box * box);
    this.nearHand = work(this.map, N, CELL, BOX);
    this.farHand = work(tracks.depth, WIDE_N, WIDE, WIDE_BOX);
  }
  /** Hands take, push or lay down snow: from (x, z) along (ax, az), r wide. depth: how far below the untouched snow, pile: how much is laid on, crumbs 0..1. All in metres. */
  hand(x, z, { ax = 0, az = 0, r = 0.09, depth = 0, pile = 0, crumbs = 0, firm = 0 }) { this.jobs.push({ hand: true, x, z, ax, az, r, depth, pile, crumbs, firm }); }
  boot(e) { this.jobs.push({ x: e.x, z: e.z, heading: e.heading, side: e.side < 0 ? -1 : 1, depth: e.depth, firm: e.groomed, number: (this.number = (this.number + 1) % 61) + 0.9 * (e.run ?? 0) }); } // the fraction: he runs, the toe goes in deeper
  /** Before the ground is drawn: moves the fine map along, presses the new prints. */
  flush(renderer, eye, x, z, on) {
    const { value } = this.map;
    if (value.array.length && renderer.backend.get(value).buffer) value.array = new Float32Array(0); // the graphics chip has its own now
    const { corner, wide } = this, lay = (pass, cx, cz, w) => { corner.value.set(cx, cz); if (w) { wide.value = w; this.base.value.set(part(cx * CELL, WIDE_N * WIDE), part(cz * CELL, WIDE_N * WIDE)); } renderer.compute(pass); };
    for (const j of this.jobs) {
      if (j.hand) {
        const put = (pass, cell, box) => {
          const cx = Math.round((j.x + j.ax / 2) / cell) - box / 2, cz = Math.round((j.z + j.az / 2) / cell) - box / 2, X = cx * cell, Z = cz * cell;
          this.a.array[0].set(j.x - X, j.z - Z, X - Math.floor(j.x / 64) * 64, Z - Math.floor(j.z / 64) * 64);
          this.a.array[1].set(j.depth, j.pile, j.crumbs, j.firm);
          this.b.array[0].set(j.ax, j.az, j.r, 0);
          lay(pass, cx, cz);
        };
        if (Math.hypot(j.x - x, j.z - z) < 17) put(this.farHand, WIDE, WIDE_BOX);
        if (this.ox != null && on && Math.hypot(j.x - x, j.z - z) < 2.4) put(this.nearHand, CELL, BOX);
        continue;
      }
      const [f, g] = [Math.sin(j.heading), -Math.cos(j.heading)];
      this.a.array[0].set(f, g, j.side, j.number);
      const put = (pass, cell, box) => { const cx = Math.floor(j.x / cell) - box / 2, cz = Math.floor(j.z / cell) - box / 2; this.b.array[0].set(j.x - cx * cell, j.z - cz * cell, j.depth, j.firm); lay(pass, cx, cz); };
      put(this.far, WIDE, WIDE_BOX);
      if (this.ox != null && on) put(this.near, CELL, BOX);
    }
    this.jobs.length = 0;
    const r = [0.7986 * eye.x + 0.6018 * eye.z, -0.6018 * eye.x + 0.7986 * eye.z];
    this.from.value.set(part(eye.x, SPAN), part(eye.z, SPAN));
    this.grainAt.value.set(part(eye.x / 1.63, 1), part(eye.z / 1.63, 1), part(r[0] / 0.71, 1), part(r[1] / 0.71, 1));
    if (!on) { this.ox = null; this.mid.value.z = 0; return; }
    const snap = v => Math.round(v / CELL / STEP) * STEP - N / 2, ox = snap(x), oz = snap(z), dx = ox - this.ox, dz = oz - this.oz;
    if (this.ox == null || Math.abs(dx) > STEP || Math.abs(dz) > STEP) lay(this.whole, ox, oz, N);
    else {
      if (dx) lay(this.strip, dx > 0 ? ox + N - STEP : ox, oz, STEP);
      if (dz) lay(this.strip, ox, dz > 0 ? oz + N - STEP : oz, N);
    }
    this.ox = ox; this.oz = oz;
    this.mid.value.set(x - eye.x, z - eye.z, 1);
  }
  // ---- for the game's ground (src/terrain-view.js). off: the place counted from the camera, x and z
  weight(off) { const e = off.sub(this.mid.xy).abs(); return e.x.max(e.y).smoothstep(2.2, 2.9).oneMinus().mul(this.mid.z); }
  cut(off) { return closeFn({ q: off.add(this.from).add(SPAN), buf: this.read }); }
  light(off, h, slope, sun, turn) { return lightFn({ q: off.add(this.from).add(SPAN), h0: h, slope, sun, buf: this.read, turn }); }
  grit(off, dx, dy, by) {
    const r = vec2(off.dot(vec2(0.7986, 0.6018)), off.dot(vec2(-0.6018, 0.7986)));
    const g = grainFn({ a: off.div(1.63).add(this.grainAt.xy), b: r.div(0.71).add(this.grainAt.zw), dxa: dx, dya: dy, t: by, s: sampler(by) });
    return vec3(g.xy.mul(this.grain), g.z);
  }
}
