import * as THREE from 'three/webgpu';
import {
  Fn,
  wgslFn,
  storage,
  instancedArray,
  instanceIndex,
  If,
  int,
  vec2,
  ivec2,
  float,
  smoothstep,
} from 'three/tsl';
import { uniform, uniformArray } from './shared.js';
import { maps } from './graphics.js';
// Snow that remembers. A 41 m window of depth at 2 cm, kept on the GPU and wrapped around the player.
// Boards and boots press into it, and the surface mesh, its normals and its shading all read the same numbers.
export const N = maps ? 4096 : 2048,
  CELL = 40.96 / N,
  FAR_N = 2048,
  FAR_CELL = 0.125,
  FAR_STEP = 128,
  FAR_BOX = 72;
const BOX = 352,
  MAX = 24,
  FADE = 56, // cells over which an old track ends where the window has forgotten the rest
  REACH = 0.58, // from the middle of the board to where its nose opens the snow
  HALF = 0.1, // half its width
  STEP = 256; // 1 cm cells, a 41 m window that moves in steps of 2.56 m
const mark = wgslFn(`fn mark(p: vec2<f32>, old: f32, a: vec4<f32>, b: vec4<f32>) -> f32 {
  if (b.w < 0.0) { let turn = length(a.zw) - 2.0; let dir = normalize(a.zw); let e = p - a.xy; let v = dot(e, vec2<f32>(-dir.y, dir.x)); let u = dot(e, dir) - front(v, turn); let run = min(0.30 + b.y, 0.65); if (u < -b.x - run - 0.15) { return old; }
    return groove(p, old, v, u - b.x, b.y, b.z, smoothstep(-b.x - run, -b.x, u), (fract(abs(b.w)) - 0.25) * 4.0, floor(abs(b.w)) / 64.0); }
  if (b.w > 3.5) { let e = p - a.xy; let along = dot(e, a.zw); let ahead = dot(e, vec2<f32>(-a.w, a.z)) / b.y; let lumps = 0.35 + 1.15 * vn(p / 0.075 + 3.0) * (0.5 + vn(p / 0.031 + 8.0)); let hill = b.z * lumps * smoothstep(1.0, 0.15, abs(ahead)) * smoothstep(b.x, b.x * 0.72, abs(along) + (vn(p / 0.12) - 0.5) * 0.12); return max(old, select(old, hill, hill > 0.002)); }
  // A board or a body leaves a soft valley with a torn border: no rim, no floor, no straight edge. b.w 0..0.5 also says how far it leaned: that side falls steeper.
  if (b.w < 0.5) { let e = p - a.xy; let u = dot(e, a.zw); let v = dot(e, vec2<f32>(-a.w, a.z)); let run = 0.30 + b.y; if (u < -b.x - run - 0.15) { return old; } let r = length(vec2<f32>(max(u - b.x, 0.0), v)); let lean = (fract(abs(b.w)) - 0.25) * 4.0; let start = smoothstep(-b.x - run, -b.x, u + (vn(p / 0.16 + 9.0) - 0.5) * 0.3);
    let torn = 0.80 + 0.30 * vn(p / 0.46 + 11.0) + 0.24 * (vn(p / 0.13 + 4.0) - 0.5); let W = b.y * torn * (1.0 + 0.38 * lean * clamp(v / b.y, -1.0, 1.0)); let x = clamp(r / W, 0.0, 1.0); return min(old, -b.z * start * (1.0 - x * x * x * (x * (x * 6.0 - 15.0) + 10.0))); }
  // a: centre xz, direction. b: half length, half width, depth, kind (0 board, 1 left boot, 2 right boot)
  let d = p - a.xy; let u = dot(d, a.zw); let v = dot(d, vec2<f32>(-a.w, a.z)); let rough = select(vn(p / 0.085) * 0.58 + vn(p / 0.034 + 13.0) * 0.42, vn(p / 0.37) * 0.60 + vn(p / 0.10 + 13.0) * 0.40, b.w < 0.5); var out = 0.0; var floorY = b.z;
  if (b.w < 0.5) { let deepCut = b.z > 0.02; let x = select(abs(v), length(vec2<f32>(max(u - b.x, 0.0), v)), deepCut) - b.y; let wideCut = select(step(0.3, b.x), 0.0, deepCut); let torn = wideCut * ((vn(p / 0.31 + 5.0) - 0.5) * 0.30 + (vn(p / 0.09 + 2.0) - 0.5) * 0.10); if (abs(u) > b.x + select(0.05 + wideCut * 0.2, 1.0, deepCut)) { return old; } out = x; floorY *= 1.0 - smoothstep(b.x - 0.01 - 0.13 * wideCut, b.x + 0.05, abs(u) + torn); floorY *= mix(1.0, 0.70 + 0.6 * vn(p / 0.17 + 40.0), wideCut); }
  else if (b.w > 2.5) { let go = (u + b.x) / (2.0 * b.x); if (go < -0.15 || go > 1.15) { return old; } let sway = (vn(p / 0.19 + 7.0) - 0.5) * 0.050; out = abs(v + sway) - b.y * (1.15 - 0.6 * go); floorY = b.z * smoothstep(1.1, 0.45, go) * smoothstep(-0.12, 0.10, go) * (0.45 + 1.0 * vn(p / 0.11 + 17.0)); }
  else { let s = select(1.0, -1.0, b.w > 1.5); let ball = length(vec2<f32>(max(abs(u - 0.062) - 0.040, 0.0), v + s * 0.004)) - 0.053; let heel = length(vec2<f32>(max(abs(u + 0.098) - 0.018, 0.0), v)) - 0.040; let waist = length(vec2<f32>(max(abs(u + 0.02) - 0.06, 0.0), v)) - 0.034; out = min(min(ball, heel), waist);
    let lug = smoothstep(0.26, 0.40, abs(fract(u * 21.0 + abs(v) * 17.0) - 0.5) * 2.0) * smoothstep(0.004, 0.010, abs(v)) * smoothstep(0.0, -0.012, out); let own = vec2<f32>(hs(a.xy * 7.3), hs(a.yx * 5.1)) - 0.5; floorY = b.z * clamp(1.0 - 0.10 * smoothstep(-0.1, 0.12, u) + own.x * 2.4 * u + own.y * 4.5 * v, 0.6, 1.35) - 0.0035 * (1.0 - lug) * smoothstep(-0.004, -0.010, out); }
  // Walls lean back as snow gets deeper, crumbs fall in, and a broken rim is pushed up outside.
  let soft = select(0.0, smoothstep(0.012, 0.05, b.z), b.w < 0.5); let lean = 0.010 + min(b.z * 0.32, 0.040) * (0.72 + 0.56 * vn(p / 0.13 + 21.0)) + select(0.012 * smoothstep(0.03, 0.08, b.z), 0.026, b.w < 0.5) + soft * (0.05 + b.z * 0.42); let jag = (rough - 0.5) * (0.012 + b.z * 0.16); let w = 1.0 - smoothstep(0.0, lean, out + jag);
  var h = old;
  if (soft > 0.0) { // one smooth profile from floor to shoulder, so overlapping marks agree with each other exactly
    if (u < -b.x) { return old; } let base = b.z * w * (1.0 - 0.12 * soft * (vn(p / 0.21 + 40.0) - 0.5)); let q = (out - lean * 0.75) / (0.16 + b.z * 1.15); let swell = select(0.0, b.z * 0.34 * soft * pow(sin(3.14159 * pow(clamp(q, 0.0, 1.0), 0.72)), 2.0) * (0.70 + 0.60 * vn(p / 0.55 + 3.0)), q > 0.0 && q < 1.0);
    let prof = select(swell, 0.0, u > b.x) - base + (rough - 0.5) * b.z * 0.10 * w; if (u > b.x && prof >= 0.0) { return old; } if (prof > 0.0) { return select(old, max(old, prof), old > -0.004); } return min(old, prof); }
  if (w > 0.0) { h = min(h, -floorY * w + (rough - 0.5) * (0.0015 + b.z * 0.07) * w * w); }
  let r = (out - lean) / (0.045 + b.z * 0.35); if (r > 0.0 && r < 1.0 && old > -0.004) { let glide = b.w < 0.5; let lump = select(smoothstep(0.30, 0.75, vn(p / 0.060 + 9.0)) * 1.7 * (0.5 + vn(p / 0.028 + 3.0)), smoothstep(0.42, 0.80, vn(p / 0.23 + 9.0)) * 1.5 * (0.35 + vn(p / 0.052 + 3.0)), glide); if (glide && abs(u) > b.x) { return h; } h = max(h, b.z * 0.26 * lump * smoothstep(0.32, 0.55, vn(p / 0.13 + 31.0)) * (1.0 - r) * smoothstep(0.0, 0.25, r) * (1.0 - smoothstep(b.x, b.x + 0.12, abs(u)))); }
  return h;
}
// How far ahead of its middle the board reaches, "v" metres beside his way, when it lies turned by "turn" across that way: an oval, and past its
// ends the value runs on evenly. A front with corners leaves each of them behind as a scratch when the board swings round.
fn front(v: f32, turn: f32) -> f32 {
  let s = sin(turn); let c = cos(turn); let rr = ${REACH * REACH}; let hh = ${HALF * HALF}; let m = sqrt(rr * s * s + hh * c * c);
  let x = v / m; let w = 0.92 * x / sqrt(sqrt(1.0 + x * x * x * x)); // -0.92 to 0.92, softly
  return (rr - hh) * s * c * w / m + ${REACH * HALF} * sqrt(1.0 - w * w) / m;
}
// A piece of trail takes the place of the piece before it, so laying the same shape twice changes nothing. Pieces that each take a little off
// what lies there grind the shoulder into a sharp step, and that step is a drawn line in the light. "out" 0..1: how far outside the crest.
// An older, deeper trail that is crossed stays open.
fn settle(old: f32, h: f32, start: f32, out: f32) -> f32 {
  let keep = max(smoothstep(0.0, 1.0, out), smoothstep(0.06, 0.14, min(h, 0.0) - old));
  return mix(old, mix(h, old, keep), start);
}
// The board's own track in free riding: always ONE valley, one curve from the floor over the wall to a round shoulder. In deep snow a level floor
// and wide walls, the outer shoulder pushed up in a turn. On a groomed run flat a shallow scrape, on its edge a narrow cut under that edge with loose
// crumbs along its outer side. "firm" 0..1 moves the numbers of the one shape. Never mix two finished shapes: their lines lie beside each other
// like a tyre print. Nothing here may be finer than about 4 cm, or the 1 cm cells show as teeth.
fn groove(p: vec2<f32>, old: f32, v: f32, ahead: f32, wide: f32, deep: f32, start: f32, lean: f32, firm: f32) -> f32 {
  let nose = 0.12 + 0.6 * deep; if (ahead > nose) { return old; } let go = start * (1.0 - smoothstep(0.0, nose, ahead));
  let s = select(-v, v, lean >= 0.0); let tilt = abs(lean); let edge = smoothstep(0.08, 0.5, tilt); let slip = smoothstep(0.14, 0.32, wide); // slipping sideways it scrapes a band
  let W = wide * (0.95 + 0.10 * vn(p / 1.3 + 11.0)); let slope = 0.7 * W + 0.35 * (0.20 + 0.9 * deep);
  let mid = firm * edge * (1.0 - 0.8 * slip) * -(wide - 0.03);
  let floor0 = mix(0.3 * W, mix(wide - 0.05, mix(0.010, 0.55 * wide, slip), edge), firm);
  let inner = mix(slope - 0.16 * tilt * W, 0.035 + mix(0.5, 0.6, edge) * deep + 0.08 * slip * edge, firm);
  let outer = mix(slope + 0.16 * tilt * W, 0.035 + mix(0.5, 0.8, edge) * deep + 0.12 * slip * edge, firm);
  let away = s - mid; let far = max(abs(away) - floor0, 0.0); let wall = select(inner, outer, away > 0.0); let side = tilt * clamp(away / wide, 0.0, 1.0);
  let crest = deep * mix(0.07 + 0.34 * side, 0.10 * side, firm);
  if (far < wall) { let x = smoothstep(0.0, wall, far); let q = x * x * (3.0 - 2.0 * x) * 0.5 + x * 0.5; return settle(old, (deep + crest) * q - deep, go, 0.0); }
  let y = (far - wall) / (0.15 + 0.75 * deep); if (y >= 1.0) { return old; }
  let loose = select(0.0, firm * edge * (1.0 - slip), away > 0.0); let turned = vec2<f32>(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y);
  let lump = vn(p / 0.058 + 5.0) * vn(turned / 0.047 + 17.0) * (0.5 + 1.1 * vn(p / 0.24 + 2.0)); // round, each on its own, now more, now none
  let crumbs = 0.030 * loose * smoothstep(0.16, 0.95, lump) * smoothstep(0.0, 0.3, y) * (1.0 - y);
  return settle(old, crest * (1.0 - smoothstep(0.0, 1.0, y)) + crumbs, go, smoothstep(0.35, 1.0, y));
}
fn vn(p: vec2<f32>) -> f32 { let i = floor(p); let f0 = p - i; let f = f0 * f0 * (3.0 - 2.0 * f0); return mix(mix(hs(i), hs(i + vec2<f32>(1.0, 0.0)), f.x), mix(hs(i + vec2<f32>(0.0, 1.0)), hs(i + vec2<f32>(1.0, 1.0)), f.x), f.y); }
fn hs(p: vec2<f32>) -> f32 { var q = fract(vec3<f32>(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`);
// The same marks at 12.5 cm over a 256 m window, so a line drawn down a whole face is still there when you look back.
const markFar = wgslFn(`fn markFar(p: vec2<f32>, old: f32, a: vec4<f32>, b: vec4<f32>) -> f32 {
  let d = p - a.xy; let u = dot(d, a.zw); let v = dot(d, vec2<f32>(-a.w, a.z)); if (u < -b.x - 0.5) { return old; } let start = smoothstep(-b.x - 0.5, -b.x, u); let r = length(vec2<f32>(max(u - b.x, 0.0), v)); let W = b.y * (1.0 + 0.38 * b.w * clamp(v / b.y, -1.0, 1.0)); let x = clamp(r / W, 0.0, 1.0); return min(old, -b.z * start * (1.0 - x * x * x * (x * (x * 6.0 - 15.0) + 10.0)));
}`);
const f = new THREE.Vector3(),
  at = new THREE.Vector3();
/** The drawn board lowers the snow under and close round it (Tracks.plate). "t" is the trail there: depth and slope. */
export const underFn = wgslFn(`fn under(p: vec2<f32>, t: vec3<f32>, a: vec4<f32>, b: vec4<f32>) -> vec3<f32> {
  let e = p - a.xy; if (b.w < 0.5 || dot(e, e) > 1.44) { return t; }
  let h = lieH(e, t.x, a, b); if (h > t.x - 1e-4) { return t; }
  return vec3<f32>(h, (lieH(e + vec2<f32>(0.01, 0.0), t.x + 0.01 * t.y, a, b) - h) / 0.01, (lieH(e + vec2<f32>(0.0, 0.01), t.x + 0.01 * t.z, a, b) - h) / 0.01);
}
fn lieH(e: vec2<f32>, h: f32, a: vec4<f32>, b: vec4<f32>) -> f32 {
  let u = dot(e, a.zw); let v = dot(e, vec2<f32>(-a.w, a.z)); let l = min(abs(u), 0.78); let tip = max(l - 0.56, 0.0); let wide = 0.13 + 0.024 * l * l / 0.61;
  let round1 = vec2<f32>(max(abs(u) - 0.63, 0.0), max(abs(v) - (wide - 0.13), 0.0)); // the ends are half circles
  let out = max(length(round1) - 0.13, 0.0);
  let base = max(b.z + b.x * clamp(u, -0.78, 0.78) + b.y * clamp(v, -wide, wide) + 1.47 * tip * tip, -0.5) + 1.6 * out * out / (out + 0.04);
  let k = 0.012; let s = clamp(0.5 + 0.5 * (h - base) / k, 0.0, 1.0); return mix(h, base, s) - k * s * (1.0 - s);
}`);
/** 0 under the drawn board, 1 a hand's breadth beside it: how much of the bumps others left may stand there. */
export const clearFn = wgslFn(`fn clearOf(p: vec2<f32>, a: vec4<f32>, b: vec4<f32>) -> f32 {
  let e = p - a.xy; if (b.w < 0.5 || dot(e, e) > 1.44) { return 1.0; }
  let u = max(abs(dot(e, a.zw)) - 0.63, 0.0); let v = dot(e, vec2<f32>(-a.w, a.z)); return smoothstep(0.15, 0.42, length(vec2<f32>(u, v)));
}`);
/** Only the graphics chip reads and writes these maps. After the first pass over one it has its own copy, and ours is let go (as in terrain-view.js). */
const handOver = map => {
  if (map.value.array.length) map.value.array = new Float32Array(0);
};

export class Tracks {
  jobs = [];
  snow = null; // the snow of grains makes his trail itself in free riding (src/grain/game.js); in films and saved rides it is still drawn here
  close = null; // finer snow round somebody who walks (src/grain/close.js)
  last = null;
  ox = null;
  oz = null;
  lieAt = uniform(new THREE.Vector4(0, 0, 0, 1)); // the board in this picture: its middle, the way it points
  lie = uniform(new THREE.Vector4()); // how it leans along and across against the ground, how high its base is, and whether there is one
  farJobs = [];
  fx = null;
  fz = null;
  farAt = null;
  farCount = uniform(0, 'int');
  farCorner = uniform(new THREE.Vector2());
  farStrip = uniform(new THREE.Vector2());
  farWide = uniform(FAR_STEP, 'int');
  fa = uniformArray(Array.from({ length: 8 }, () => new THREE.Vector4()));
  fb = uniformArray(Array.from({ length: 8 }, () => new THREE.Vector4()));
  a = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4()));
  b = uniformArray(Array.from({ length: MAX }, () => new THREE.Vector4()));
  count = uniform(0, 'int');
  corner = uniform(new THREE.Vector2());
  origin = uniform(new THREE.Vector2());
  prior = uniform(new THREE.Vector2(1e6, 1e6));
  /** drawn: false where another snow keeps the tracks (src/wobble/): then there are no maps (84 MB) and nothing is laid. */
  constructor(drawn = true) {
    this.drawn = drawn;
    if (!drawn) return;
    this.depth = instancedArray(N * N, 'float');
    this.read = storage(this.depth.value, 'float', N * N).toReadOnly();
    this.far = instancedArray(FAR_N * FAR_N, 'float');
    this.farRead = storage(this.far.value, 'float', FAR_N * FAR_N).toReadOnly();
    const at = c => c.x.bitAnd(N - 1).add(c.y.bitAnd(N - 1).mul(N));
    const atF = c => c.x.bitAnd(FAR_N - 1).add(c.y.bitAnd(FAR_N - 1).mul(FAR_N));
    this.farPass = Fn(() => {
      const c = ivec2(int(instanceIndex.mod(FAR_BOX)), int(instanceIndex.div(FAR_BOX)))
          .add(ivec2(this.farCorner))
          .toVar(),
        i = atF(c).toVar(),
        h = this.far.element(i).toVar(),
        p = vec2(c).add(0.5).mul(FAR_CELL).toVar();
      for (let k = 0; k < 8; k++)
        If(int(k).lessThan(this.farCount), () => {
          h.assign(markFar({ p, old: h, a: this.fa.element(k), b: this.fb.element(k) }));
        });
      this.far.element(i).assign(h);
    })().compute(FAR_BOX * FAR_BOX);
    this.farStripPass = Fn(() => {
      const c = ivec2(this.farStrip).add(ivec2(int(instanceIndex).mod(this.farWide), int(instanceIndex).div(this.farWide)));
      this.far.element(atF(c)).assign(float(0));
    })().compute(FAR_STEP * FAR_N);
    this.farWipe = Fn(() => {
      this.far.element(instanceIndex).assign(float(0));
    })().compute(FAR_N * FAR_N);
    this.pressPass = Fn(() => {
      const c = ivec2(int(instanceIndex.mod(BOX)), int(instanceIndex.div(BOX)))
          .add(ivec2(this.corner))
          .toVar(),
        i = at(c).toVar(),
        h = this.depth.element(i).toVar(),
        p = vec2(c).add(0.5).mul(CELL).toVar();
      for (let k = 0; k < MAX; k++)
        If(int(k).lessThan(this.count), () => {
          h.assign(mark({ p, old: h, a: this.a.element(k), b: this.b.element(k) }));
        });
      this.depth.element(i).assign(h);
    })().compute(BOX * BOX);
    this.stripPass = Fn(() => {
      const o = ivec2(int(instanceIndex).mod(this.wide), int(instanceIndex).div(this.wide)),
        e = this.depth.element(at(ivec2(this.strip).add(o))),
        n = this.across.greaterThan(0.5).select(o.x, o.y), // how far across the strip, and from which side the old ground lies
        into = this.behind.greaterThan(0.5).select(int(FADE - 1).sub(n), n.sub(int(STEP)));
      e.assign(e.mul(smoothstep(0, FADE, float(into))));
    })().compute((STEP + FADE) * N);
    // Cells that have just wrapped round to new ground start clean.
    this.wipePass = Fn(() => {
      const m = ivec2(int(instanceIndex.mod(N)), int(instanceIndex.div(N))),
        o = ivec2(this.origin),
        c = o.add(m.sub(o).bitAnd(N - 1)),
        q = c.sub(ivec2(this.prior));
      If(q.x.lessThan(0).or(q.y.lessThan(0)).or(q.x.greaterThanEqual(N)).or(q.y.greaterThanEqual(N)), () => {
        this.depth.element(at(c)).assign(float(0));
      }).Else(() => {
        const e = this.depth.element(at(c)),
          rim = q.x
            .min(q.y)
            .min(int(N - 1).sub(q.x))
            .min(int(N - 1).sub(q.y));
        If(rim.lessThan(FADE), () => {
          e.assign(e.mul(smoothstep(0, FADE, float(rim))));
        });
      });
    })().compute(N * N);
  }
  strip = uniform(new THREE.Vector2());
  wide = uniform(STEP, 'int');
  across = uniform(1);
  behind = uniform(1);
  /** One mark in the snow. heading is a compass heading; turned: how far the board lies across it (only for its own groove, kind < 0). */
  add(x, z, heading, hl, hw, depth, kind = 0, turned = 0) {
    if (kind >= 0 && kind < 0.5) hw = Math.max(hw, 0.24 + depth * 2.6); // loose snow never stands as a wall: the deeper, the wider
    const k = kind < 0 ? 2 + turned : 1; // the shader reads the turn from the length of the direction
    if (this.jobs.length < MAX) this.jobs.push([x, z, k * Math.sin(heading), -k * Math.cos(heading), hl, hw, depth, kind]);
  }
  /** The line of a glove dragged through the snow: a body's soft valley, only as narrow as a hand. */
  line(x, z, heading, hl, hw, depth) {
    if (this.jobs.length < MAX) this.jobs.push([x, z, Math.sin(heading), -Math.cos(heading), hl, hw, depth, 0.25]);
  }
  boot(e) {
    this.add(e.x, e.z, e.heading, 0.15, 0.055, e.depth, e.side < 0 ? 1 : 2);
  }
  lift() {
    this.last = null;
    this.lie.value.w = 0;
    this.farAt = null;
  }
  width = 0.05;
  /** Where the board is drawn in this picture. The ground gives way under it there and then (underFn): snow never lies over the deck, whichever way it
      leans or turns. Nothing of it stays: the trail behind is the groove alone. Pressed into the map, a board leaves ribs like a tyre. */
  plate({ p, q }, ground) {
    if (this.snow) return;
    f.set(0, 1, 0).applyQuaternion(q); // up out of the deck
    at.copy(p).addScaledVector(f, -0.016); // the lower side of the board, and a little air
    const g = ground.sample(at.x, at.z),
      sx = -f.x / Math.max(f.y, 0.3) - g.gx,
      sz = -f.z / Math.max(f.y, 0.3) - g.gz;
    f.set(0, 0, -1).applyQuaternion(q);
    const l = Math.hypot(f.x, f.z) || 1,
      x = f.x / l,
      z = f.z / l;
    this.lieAt.value.set(at.x, at.z, x, z);
    this.lie.value.set(sx * x + sz * z, sz * x - sx * z, at.y - g.y, 1);
  }
  /** The board's own groove: it follows the middle of the board, is as wide as the board lies across the way, and ends along its front edge (front above).
      Every piece starts exactly where the last one ended. Even a groomed run carries a hand's depth of soft snow. */
  board(r) {
    if (!r.grounded) {
      this.last = this.farAt = null;
      return;
    }
    const g = r.ground.surface(r.pos.x, r.pos.z, 0),
      rock = Math.max(0, 1 - r.ground.surface(r.pos.x, r.pos.z, 1) * 2.6),
      L = THREE.MathUtils.lerp,
      powder = (1 - g) * rock,
      speed = r.vel.length();
    r.nose(f);
    const own = this.snow && r.sink != null,
      x = r.pos.x,
      z = r.pos.z,
      from = this.last;
    if (!from) {
      this.last = { x, z };
      this.farAt = { x, z };
      return;
    }
    const dx = x - from.x,
      dz = z - from.z,
      d = Math.hypot(dx, dz);
    if (d < 0.1) {
      // Standing still he goes on sinking, straight down.
      if (r.sink > 0.05 && r.sink > (this.trailD ?? 0) + 0.015) {
        this.trailD = r.sink;
        if (!own) this.add(x - f.x * REACH, z - f.z * REACH, Math.atan2(f.x, -f.z), 0.62, this.trailW ?? 0.6, r.sink, -0.25);
      }
      return;
    }
    if (d > 3) {
      this.last = { x, z };
      this.farAt = { x, z };
      return;
    }
    const lean = Math.abs(Math.sin(r.edge)),
      across = Math.abs(Math.sin(r.slip)),
      plane = 1 - 0.3 * Math.min(speed / 18, 1),
      way = Math.atan2(dx, -dz),
      turned = Math.atan(Math.tan(Math.atan2(f.x, -f.z) - way)), // how far the board lies across his way; nose or tail first is the same
      yaw = Math.abs(Math.sin(turned)),
      k = 1 - Math.exp(-d / 0.9);
    /* never the same twice: depth and width wander slowly along the way */ const far = (this.along = (this.along ?? 0) + d),
      wander = 0.5 * Math.sin(far * 1.9) + 0.32 * Math.sin(far * 0.83 + 2) + 0.18 * Math.sin(far * 4.7 + 5),
      wide = (L(0.42, 0.66, powder) + 0.1 * lean) * (1 + 0.13 * Math.sin(far * 1.13 + 1) + 0.07 * wander),
      deep =
        L(0.07 + 0.04 * lean, 0.16 * (0.8 + 0.4 * lean), powder) *
        plane *
        (1 + 0.16 * wander) *
        (1 - 0.35 * across) *
        Math.max(rock, 0.1),
      live = r.sink != null, // free riding: one clean trench, in deep snow as deep as the board rides, on a hard run the same shape but shallow
      loose = Math.min(Math.max((powder - 0.35) / 0.65, 0), 1),
      firm = live ? Math.min(Math.max((g * rock - 0.35) / 0.4, 0), 1) : 0, // 0 deep snow, 1 a groomed run
      cut = live ? (0.92 * r.sink + 0.036 - 0.008 * firm) * (1 + 0.05 * wander) * Math.max(rock, 0.1) : deep, // exactly as deep as the board's base hangs (seat in src/motion/ride.js)
      broad = live ? L(0.13, 0.19, loose) + (1 - firm) * (1.25 * cut + L(-0.03, 0.05, loose) * lean) : wide; // on a run no wider than the board
    this.trailW = (this.trailW ?? broad) + (broad - (this.trailW ?? broad)) * k;
    this.firm = (this.firm ?? firm) + (firm - (this.firm ?? firm)) * k;
    this.trailD = (this.trailD ?? cut) + (cut - (this.trailD ?? cut)) * k;
    const bend =
      from.way === undefined
        ? 0
        : Math.abs(
            Math.atan2(Math.sin(way - from.way), Math.cos(way - from.way)),
          ); /* in a turn the outer rim needs a little more, or it opens in gaps */
    this.tip = (this.tip ?? 0) + (-Math.sin(r.edge) - (this.tip ?? 0)) * k;
    this.yaw = (this.yaw ?? yaw) + (yaw - (this.yaw ?? yaw)) * (1 - Math.exp(-d / 0.3)); // soon, but never as a corner
    const width = Math.min(this.trailW + this.yaw * (live ? 0.6 : 0.4), 0.8), // wider, and a piece no longer fits the square it is laid in (BOX): its cut end stays as a scratch
      ahead = live ? 0 : (REACH * Math.cos(turned)) / d; // the soft trail of the films has a round end, laid from the nose
    if (!own) this.add(
      (x + from.x) / 2 + dx * ahead,
      (z + from.z) / 2 + dz * ahead,
      way,
      d / 2 + 0.01 + Math.min(bend, 0.3) * width * 0.8,
      width,
      this.trailD,
      live ? -Math.round(this.firm * 64) - 0.25 - 0.24 * this.tip : 0.25 + 0.24 * this.tip,
      turned,
    );
    this.last = { x, z, way };
    {
      const q = this.farAt,
        mx = x - q.x,
        mz = z - q.z,
        m = Math.hypot(mx, mz);
      if (m > 0.55) {
        if (m < 6)
          this.farJobs.push([
            (x + q.x) / 2,
            (z + q.z) / 2,
            mx / m,
            mz / m,
            m / 2 + 0.06,
            Math.max(width, 0.2),
            this.trailD * Math.min(width / 0.2, 1),
            this.tip ?? 0,
          ]);
        this.farAt = { x, z };
      }
    }
  }
  #flushFar(renderer, x, z) {
    const snap = v => Math.round(v / FAR_CELL / FAR_STEP) * FAR_STEP - FAR_N / 2,
      ox = snap(x),
      oz = snap(z),
      dx = ox - this.fx,
      dz = oz - this.fz;
    if (this.fx !== null && Math.abs(dx) <= FAR_STEP && Math.abs(dz) <= FAR_STEP) {
      if (dx) {
        this.farStrip.value.set(dx > 0 ? ox + FAR_N - FAR_STEP : ox, oz);
        this.farWide.value = FAR_STEP;
        renderer.compute(this.farStripPass);
      }
      if (dz) {
        this.farStrip.value.set(ox, dz > 0 ? oz + FAR_N - FAR_STEP : oz);
        this.farWide.value = FAR_N;
        renderer.compute(this.farStripPass);
      }
    } else {
      renderer.compute(this.farWipe);
      handOver(this.far);
    }
    this.fx = ox;
    this.fz = oz;
    while (this.farJobs.length) {
      const j = this.farJobs.splice(0, Math.min(this.farJobs.length, 4)),
        c = j[j.length >> 1];
      j.forEach((m, k) => {
        this.fa.array[k].set(m[0], m[1], m[2], m[3]);
        this.fb.array[k].set(m[4], m[5], m[6], m[7] ?? 0);
      });
      this.farCount.value = j.length;
      this.farCorner.value.set(Math.floor(c[0] / FAR_CELL) - FAR_BOX / 2, Math.floor(c[1] / FAR_CELL) - FAR_BOX / 2);
      renderer.compute(this.farPass);
    }
  }
  /** Send this frame's marks to the GPU. Costs nothing when nothing moved. */
  flush(renderer, x, z) {
    if (!this.drawn) return void (this.jobs.length = this.farJobs.length = 0);
    this.#flushFar(renderer, x, z);
    const snap = v => Math.round(v / CELL / STEP) * STEP - N / 2,
      ox = snap(x),
      oz = snap(z),
      dx = ox - this.ox,
      dz = oz - this.oz;
    // Moving on clears only the strip of new ground; a jump clears everything.
    if (this.ox !== null && Math.abs(dx) <= STEP && Math.abs(dz) <= STEP) {
      if (dx) {
        this.strip.value.set(dx > 0 ? ox + N - STEP - FADE : ox, oz);
        this.wide.value = STEP + FADE;
        this.across.value = 1;
        this.behind.value = dx > 0 ? 1 : 0;
        renderer.compute(this.stripPass);
      }
      if (dz) {
        this.strip.value.set(ox, dz > 0 ? oz + N - STEP - FADE : oz);
        this.wide.value = N;
        this.across.value = 0;
        this.behind.value = dz > 0 ? 1 : 0;
        renderer.compute(this.stripPass);
      }
      this.ox = ox;
      this.oz = oz;
    } else if (ox !== this.ox || oz !== this.oz) {
      this.prior.value.set(this.ox ?? 1e6, this.oz ?? 1e6);
      this.origin.value.set(ox, oz);
      this.ox = ox;
      this.oz = oz;
      renderer.compute(this.wipePass);
      handOver(this.depth);
    }
    while (this.jobs.length) {
      let k = 0,
        x0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        z1 = -1e9;
      while (k < this.jobs.length) {
        const j = this.jobs[k],
          side = j[7] < 0 ? Math.max(j[5] * 2.3 + 0.1, j[5] + 0.32) : 0,
          R =
            j[7] >= 0.5 && j[7] < 3
                ? 0.3 + j[4]
                : j[7] < 0
                  ? Math.min(Math.hypot(Math.min(side, 1.5), 0.2 + REACH * Math.cos(Math.hypot(j[2], j[3]) - 2)) + j[4], 1.74)
                  : (j[7] < 0.5 ? Math.max(j[5] * 1.7 + 0.34, j[5] + 0.46) : 0.32) + j[4],
          a = Math.min(x0, j[0] - R),
          b = Math.min(z0, j[1] - R),
          c = Math.max(x1, j[0] + R),
          d = Math.max(z1, j[1] + R);
        if (k && Math.max(c - a, d - b) > BOX * CELL) break;
        x0 = a;
        z0 = b;
        x1 = c;
        z1 = d;
        this.a.array[k].set(j[0], j[1], j[2], j[3]);
        this.b.array[k].set(j[4], j[5], j[6], j[7]);
        k++;
      }
      this.jobs.splice(0, k);
      this.count.value = k;
      this.corner.value.set(Math.floor((x0 + x1) / 2 / CELL) - BOX / 2, Math.floor((z0 + z1) / 2 / CELL) - BOX / 2);
      renderer.compute(this.pressPass);
    }
  }
}
