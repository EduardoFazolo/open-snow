// What stands in calm snow, and the few who walked or rode there days ago. Nothing is strewn: a line of footprints leads from the run to a pylon, a snow gun or a hut, because somebody had to look after it; an old ski
// track cuts through where one run lies below another. Round whatever stands in the wind a bowl is blown free, and behind it lies a soft drift. All follows from where runs, lifts, poles and houses are; it is worked out for
// a square when the marks of earlier riders are (src/replay/snow-paths.js), and drawn under them as strokes of the same list (src/replay/snow-history.js).
import { WIND } from '../wobble/noise.js';
const CELL = 24, STEP = 2, STRIDE = 16, { floor, hypot, atan2, sin, cos, sqrt, min, max, ceil, PI } = Math;
/** What a stroke is, told by its seed: below -200 footprints, below -300 an old ski track, below -400 a hollow, below -500 his own trail (`HIS` in src/wobble/trail.js). */
export const PRINTS = 200, TRACK = 300, HOLLOW = 400;
const dice = (x, z, k) => { let h = Math.imul(floor(x * 8) ^ (k * 7919), 0x5bd1e995) ^ Math.imul(floor(z * 8), 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
// thing: half its breadth on the ground, how deep the bowl
const KINDS = { mast: [0.55, 0.30], pole: [0.04, 0.13], lance: [0.12, 0.17], gun: [0.55, 0.22], disc: [0.05, 0.12] };

export class Traces {
  cells = new Map(); // square: what stands there
  constructor(ground, { masts = [], poles = [], things = [], boxes = [] }) {
    this.ground = ground;
    const put = (x, z, kind, size = 0) => { const key = floor(z / CELL) * 65536 + floor(x / CELL), o = [x, z, kind, size]; this.cells.has(key) ? this.cells.get(key).push(o) : this.cells.set(key, [o]); };
    for (const m of masts) put(m.p[0], m.p[2], 'mast');
    for (const p of poles) put(p[0], p[2], 'pole');
    for (const t of things) if (KINDS[t.type]) put(t.x, t.z, t.type);
    for (let i = 0; i < boxes.length; i += 6) put(boxes[i], boxes[i + 1], 'house', max(boxes[i + 3], boxes[i + 4]));
  }
  /** Snow nobody grooms, clears or drives on, and no rock. */
  open(x, z) { const g = this.ground; return g.surface(x, z, 0) < 0.35 && g.surface(x, z, 1) < 0.25 && g.surface(x, z, 2) < 0.2 && !((g.firm?.(x, z) ?? 0) > 0.05); }
  /** The strokes that begin in this square. */
  at(i, j) {
    const out = [];
    let house = false;
    for (const [x, z, kind, size] of this.cells.get(j * 65536 + i) ?? []) {
      const chance = dice(x, z, 1);
      if (KINDS[kind]) this.#hollow(out, x, z, KINDS[kind]);
      if (kind === 'mast' ? chance < 0.4 : kind === 'gun' || kind === 'lance' ? chance < 0.16 : kind === 'house' && !house && chance < 0.3) { this.#walk(out, x, z, kind === 'house' ? size + 0.6 : 0.9); house ||= kind === 'house'; }
    }
    if (dice(i, j, 5) < 0.07) this.#shortcut(out, (i + dice(i, j, 6)) * CELL, (j + dice(i, j, 7)) * CELL, dice(i, j, 8));
    return out;
  }
  #hollow(out, x, z, [r, deep]) {
    const { ground } = this, wild = 1 - min(1, max(0, (ground.surface(x, z, 0) - 0.55) / 0.3));
    if (wild < 0.1 || ground.surface(x, z, 1) > 0.4 || (ground.firm?.(x, z) ?? 0) > 0.3) return; // the machine drives there, or there is no snow to blow away
    const own = 0.75 + 0.5 * dice(x, z, 2), way = atan2(WIND[1], WIND[0]) + 0.5 * (dice(x, z, 3) - 0.5), n = r > 0.3 ? 3 : 2, before = r > 0.3 ? 1.7 : 1, seed = -HOLLOW - 60 * dice(x, z, 4), wide = r > 0.3 ? 1.1 : 0.55, c = cos(way), s = sin(way), data = new Float32Array(n * STRIDE);
    for (let k = 0; k < n; k++) { const a = k * STEP - before, b = a + STEP; data.set([x + c * a, z + s * a, way, wide, x + c * b, z + s * b, way, wide, r, r, deep * own * wild, deep * own * wild, 0, seed, before, k], k * STRIDE); }
    out.push(data);
  }
  /** From something that stands in calm snow to the nearest run, the way anybody would go. */
  #walk(out, x, z, off) {
    if (!this.open(x, z)) return;
    const { ground } = this;
    let best = 48, way;
    for (let k = 0; k < 20; k++) {
      const a = (k + dice(x, z, 9)) * PI / 10, c = cos(a), s = sin(a);
      for (let d = off + 3; d < best; d += 1.5) {
        const u = x + c * d, v = z + s * d;
        if (ground.surface(u, v, 0) > 0.6) { best = d; way = a; break; }
        if (!this.open(u, v) && ground.surface(u, v, 0) < 0.35) break;
      }
    }
    if (way === undefined || best < off + 5) return;
    const lines = dice(x, z, 10) < 0.45 ? 2 : 1; // there and back, or back in the same steps
    for (let k = 0; k < lines; k++) {
      const bend = (dice(x, z, 11 + k) - 0.5) * 0.5, from = way + 0.5 * (k ? 0.5 : -0.2) + 0.3 * bend, phase = 6 * dice(x, z, 13 + k), n = floor((best - off + 1.5) / STEP);
      this.#line(out, x + cos(from) * off, z + sin(from) * off, n, -PRINTS - 60 * dice(x, z, 15 + k), 0.11, (s, u, v) => { const ex = x + cos(way + 0.07 * k) * (best + 1.5) - u, ez = z + sin(way + 0.07 * k) * (best + 1.5) - v; return atan2(ez, ex) + (0.16 + 0.2 * Math.abs(bend)) * sin(s * 0.55 + phase) * min(1, (n - s) / 4); });
    }
  }
  /** Somebody left the run above and came out on the one below. */
  #shortcut(out, x, z, chance) {
    const { ground } = this;
    // to the edge of the run, if there is one in this square
    if (ground.surface(x, z, 0) < 0.5) return;
    let g = ground.sample(x, z), n = 0;
    for (; n < 12 && ground.surface(x, z, 0) > 0.4; n++) { const l = hypot(g.gx, g.gz) || 1; x -= (g.gx / l) * STEP; z -= (g.gz / l) * STEP; g = ground.sample(x, z); }
    if (n === 12 || !n) return;
    const pts = [[x, z]];
    let u = x, v = z, a = atan2(-g.gz, -g.gx) + 0.7 * (chance - 0.5), home = false;
    for (let k = 0; k < 30; k++) {
      const q = ground.sample(u, v), pitch = hypot(q.gx, q.gz);
      if (pitch < 0.1 || pitch > 0.62) return;
      const goal = atan2(-q.gz, -q.gx) + 0.45 * sin(k * 0.33 + 6 * chance), turn = atan2(sin(goal - a), cos(goal - a));
      a += max(-0.16, min(0.16, turn));
      u += cos(a) * STEP; v += sin(a) * STEP;
      pts.push([u, v]);
      if (ground.surface(u, v, 0) > 0.6) { home = true; break; }
      if (!this.open(u, v) && ground.surface(u, v, 0) < 0.35) return;
    }
    if (!home || pts.length < 7) return;
    for (let k = 0; k < (chance < 0.35 ? 2 : 1); k++) this.#line(out, pts[0][0] + 0.9 * k, pts[0][1] + 0.6 * k, pts.length - 1, -TRACK - 60 * dice(x, z, 20 + k), 0.24, s => { const p = pts[s], q = pts[s + 1] ?? p; return atan2(q[1] - p[1], q[0] - p[0]) + 0.09 * k * sin(s * 0.4 + 9 * chance); });
  }
  #line(out, x, z, n, seed, wide, way) {
    if (n < 2) return;
    const data = new Float32Array(n * STRIDE);
    let a = way(0, x, z);
    for (let s = 0; s < n; s++) {
      const u = x + cos(a) * STEP, v = z + sin(a) * STEP, b = s < n - 1 ? way(s + 1, u, v) : a, on = k => min(1, (k + 0.5) / 1.5, (n - k + 0.4) / 1.5);
      data.set([x, z, a, wide, u, v, b, wide, on(s), on(s + 1), 0, 0, 0, seed, 0, s], s * STRIDE);
      x = u; z = v; a = b;
    }
    out.push(data);
  }
}

/** How they are drawn: a stroke of `ribbon`. Wants the noise of wobble-fx in the same shader. Depth goes past what the coarse maps can hold; there it is cut off, the finest map keeps all of it. */
export const traces = /* wgsl */ `
fn sunk(cover:f32,deep:f32,up:f32)->vec4f{ return vec4f(cover*max(0.0,0.36-10.0*deep),cover*(0.5-max(0.0,deep-0.036)/0.21),up/0.095,cover); }
fn trace(v:V)->vec4f{
  let x=v.profile.x; let along=v.path.w; let seed=-v.path.y; let p=strip.origin+(v.clip.xy-1.0)*strip.pixel; let far=1.0-smoothstep(0.12,0.40,strip.pixel);
  if(seed>=${HOLLOW}.0){
    // Wind digs before and beside a thing and lays down behind it what it carries. y: along the wind, 0 where the thing stands.
    let y=along-v.path.z; let r0=v.profile.z; let deep=v.profile.w; let size=0.17+0.42*sqrt(r0); let bend=wbWave(p*1.7+seed); let d=length(vec2f(x*(1.0+0.12*bend),y-0.10*size)); let r=max(0.0,d-r0)/(size*(1.0+0.22*bend));
    let ahead=0.5-0.5*y/max(d,0.02); let bowl=exp(-r*r)*mix(0.12,1.0,smoothstep(0.08,0.62,ahead)); let long=1.0+2.4*sqrt(r0); let w=0.13+0.85*r0+0.10*y; let t=max(0.0,y-r0*0.8)/long;
    let tail=smoothstep(0.0,0.30,t)*(1.0-smoothstep(0.35,1.25,t))*exp(-x*x/(w*w)*0.9)*(1.0+0.25*bend); let lip=exp(-(r-1.75)*(r-1.75)*3.0)*smoothstep(0.45,0.9,ahead)*0.12;
    let ends=smoothstep(0.0,0.25,along); return sunk(bowl*ends*far,deep,(tail*0.46+lip)*deep*ends*far);
  }
  if(seed>=${TRACK}.0){
    // Sun and wind have laid the walls down: a shallow valley, here and there drifted shut.
    let e=(x+0.05*wbWave(vec2f(along*0.35,seed)))/(0.15+0.04*wbWave(vec2f(along*0.23,seed+9.0))); let left=smoothstep(-0.45,0.15,wbWave(vec2f(along*0.11,seed+31.0))); let s=exp(-e*e)*v.profile.z*left;
    return sunk(s,0.05,0.008*exp(-(abs(e)-1.7)*(abs(e)-1.7)*4.0)*v.profile.z*left);
  }
  // Footprints a few days old: soft bowls, wider than a boot, each trodden and blown in its own way.
  let pace=along/0.64; let first=i32(floor(pace)); var s=0.0; var deep=0.0; var up=0.0;
  for(var j=-1;j<=1;j++){ let k=first+j; var dice=wbSeed(vec2i(k,i32(seed*64.0))); let a=wbRandom(&dice); let b=wbRandom(&dice); let c=wbRandom(&dice); let foot=select(-1.0,1.0,(k&1)==0);
    let q=vec2f((x-foot*(0.085+0.05*a))/(0.105+0.025*b),(along-(f32(k)+0.5+0.22*(b-0.5))*0.64)/(0.145+0.04*c)); let e=length(q)*(1.0+0.10*wbWave(p*7.0+seed)); let left=mix(0.35,1.0,smoothstep(0.05,0.35,a));
    let bowl=1.0-smoothstep(0.30,1.30,e); if(bowl>s){ s=bowl; deep=(0.12+0.12*c)*left; } up=max(up,0.012*exp(-(e-1.45)*(e-1.45)*9.0)*left*(0.5+c)); }
  let fine=1.0-smoothstep(0.05,0.18,strip.pixel); let row=0.35*exp(-x*x/0.05); // from afar only a faint line of them is left
  return sunk(mix(row,s,fine)*v.profile.z,mix(0.05,deep,fine),up*fine*v.profile.z);
}`;
