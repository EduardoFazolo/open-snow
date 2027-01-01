import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  atan,
  asin,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  instancedBufferAttribute,
  length,
  max,
  min,
  mix,
  mrt,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  screenCoordinate,
  screenUV,
  sin,
  smoothstep,
  sqrt,
  texture,
  varying,
  Break,
  vec2,
  vec3,
  vec4,
  Loop,
  cross,
  wgslFn,
  sampler,
} from 'three/tsl';
import { uniform } from './shared.js';
import { belt, mountain, wgsl } from './mountain.js';
import { number } from './sixteen.js';
// The weather of one day, as plain numbers anybody can set: how far down the snow lies, how clear the air is, where clouds stand and how bright they
// are, how much sun comes through, and banks of cloud in the valleys. Films bring their own, measured from the picture.
const PUFFS = 24,
  NA = 24,
  NE = 16;
export const misty = {
  snowLine: 0, // metres above sea on level ground; 0: snow everywhere
  snowSoft: 260, // height over which it goes from half to full cover
  snowSide: 450, // how much higher the line lies on a slope facing south
  air: 1, // haze, 1 is the everyday amount
  mist: 1, // cold mist in the valleys
  sea: 0, // cloud lying in the valleys like a sea, with a bright billowing top (src/terrain-view.js says how high)
  pure: 0, // 1: only air molecules scatter light, no dust and no made-up glow: deep sky, and haze as thin and blue as physics allows
  back: 0, // films: how strongly the air glows in front of far mountains that stand towards the sun
  high: 1, // thin high cloud and its shadows
  colour: 0.8, // how much colour is left in blue things: 0.8 keeps shade on snow quiet
  beyond: [1, 1, 1], // light left on the land more than 14 km away, when clouds stand over it
  warmth: [1, 1, 1], // colour of sunlight on snow
  skylight: [1, 1, 1], // colour of the light from the sky, on top of what the air makes: the film's shade is a clean blue, never violet
  white: 1, // exposure: how bright sunlit snow lands on the picture
  rim: 0.62, // light left in the corners of the picture
  glow: 0, // thin cloud lit from behind: how much brighter and warmer it gets round the sun, out to 25 degrees
  fleece: 0, // 1: the high cloud is broken into small soft tufts instead of drawn-out veils; a closed layer turns woolly where it is bright
  fair: 0, // 1: broken cloud gathers in a few big groups with wide open sky between, soft on one side and crisp on the other, small and flat low down
  dark: 0, // 1: open sky darkens towards the zenith as the reference camera shows it
  lens: 0, // films: light of the sun scattered in the camera's own lens while the sun is in the picture. Dark parts never get black then
  sheet: 0, // 1: one closed, soft grey layer without fans or streaks, the sun only a pale patch behind it
  ridden: 1, // films: how cut up the runs are, against a usual afternoon
  blue: 0, // for film skies with clouds. 1: dry winter air without dust, the open sky stays deep down to the ridges
  sun: 1, // share of the sun that gets through the veil
  fill: 1, // light from the sky
  thin: 0, // early winter: grass and stones stand out of steep ungroomed ground. 1 is the first days of December
  trees: 0.62, // snow on the trees: 0 bare, 1 the morning after a storm. 0.62 is the reference film: a fifth of a spruce is white
  clouds: null, // { heights: [degrees], cover: [[24 by compass]], light: [[24]] }
  puffs: [], // { x, y, z, w, h, thick }
  real: null, // real clouds one can fly through, under the painted high ones: { sky: a name in src/clouds/clouds.js, and whatever shall be different }
  snowing: 0, // how hard it snows, 0 to 1 (src/wobble/flakes.js). The sky is one bright closed cloud then, the same light as the air in front of far slopes, and no sun shows
  overcast: 0, // share of the sky that is cloud, for the light in the shade. Painted clouds count themselves
  grade: null, // { gain, contrast, colour, warm }: how the camera that filmed it draws a picture
};
// Snowy slopes light each other: shade on snow is two or three times darker than snow in the sun (reference film: 126 against 187 of 255), not six
// times, and sunlit snow stays well below white, or no drift can show in it.
// Sunlight and shade beside the rider's own shadow at 13 moments of the reference film (450 to 1030 s), all alike: lit snow neutral white (blue over red 1.01), shade 102 116 128,
// sun and sky together 2.55 times the sky alone. The misty day keeps its soft air and stays a little below that.
const soft = { fill: 1.9, glow: 1, sea: 1, back: 0.1, warmth: [1.08, 1.01, 0.89], skylight: [1.05, 1.05, 0.88], grade: { gain: 1, contrast: -0.18, colour: 1 } };
// Deep winter air with thin high cloud, and real clouds under it.
const open = {
  ...misty,
  ...soft,
  ...{ sea: 0, back: 0.12, air: 0.6, mist: 0.2, pure: 1, high: 0.8, colour: 0.8, white: 1.07, rim: 0.85, blue: 1, dark: 0.7, sun: 0.95 },
  ...{ glow: 1, fill: 2.2, skylight: [1.12, 1.03, 0.8], overcast: 0.25, grade: { gain: 1, contrast: -0.08, colour: 1 } },
};
// Snowfall: the light comes from everywhere, a trace of sun direction keeps the forms, and one sees about a kilometre.
const SNOWING = {
  ...misty,
  ...{ snowing: 1, sun: 0.05, fill: 2.6, air: 42, mist: 0.3, high: 0, colour: 0.45, white: 1.8, rim: 0.94, trees: 0.8, overcast: 1, skylight: [1.06, 1.02, 0.94], grade: { gain: 1, contrast: -0.12, colour: 1 } },
};
/** The days a player can choose from. Misty is the look it began with. */
export const days = {
  misty: { ...misty, ...soft, white: 1.18, fill: 2.1 },
  clear: { ...misty, ...soft, sea: 0.4, back: 0.06, air: 1.15, mist: 0.12, pure: 1, high: 0.25, colour: 0.92, white: 1.06, rim: 0.85, blue: 1, fill: 1.9, skylight: [1.12, 1.03, 0.8], grade: { gain: 1, contrast: -0.14, colour: 1 } },
  bright: { ...open, high: 0.18, real: { sky: 'heaps' } },
  sea: { ...open, high: 0.2, overcast: 0.1, real: { sky: 'deck' } },
  snowing: SNOWING,
};
/** A day between two others, for the change to and from falling snow. The air goes in steps of its own size: from 1 to 40 evenly, all of it would close at once. */
export function between(a, b, f) {
  const mix = (p, q, key) => {
      if (typeof p === 'number') return key === 'air' ? p ** (1 - f) * q ** f : p + (q - p) * f;
      return Array.isArray(p) ? p.map((v, i) => mix(v, q[i])) : p;
    },
    o = {};
  for (const key in b) o[key] = Array.isArray(b[key]) && !b[key].length ? b[key] : typeof b[key] === 'number' || Array.isArray(b[key]) ? mix(a[key], b[key], key) : b[key];
  const plain = { gain: 1, contrast: 0, colour: 1 },
    [p, q] = [a.grade ?? plain, b.grade ?? plain];
  o.grade = { gain: mix(p.gain, q.gain), contrast: mix(p.contrast, q.contrast), colour: mix(p.colour, q.colour) };
  return o;
}
/** How thick the air is for an eye so many metres over the ground. */
export const seeThrough = (w, up) => w.air / (1 + (w.snowing * Math.max(up - 30, 0)) / 90);
const CHANGE = 5; // seconds from one light to the other
/** The day the game starts with. This is the only place that says so. */
export const EVERYDAY = 'misty';
export const dayNames = { misty: 'Misty day', clear: 'Clear day', bright: 'Bright clouds', sea: 'Sea of clouds', snowing: 'Snowfall' };
// How far a place lies below the ground round it, 24 and 75 m away, per metre of that distance. Read straight from the 10 m map: no sampler, no shared helpers.
const hollowFn = wgslFn(`fn hollowAt(p: vec2<f32>, peak: texture_2d<f32>) -> vec2<f32> {
  var o = vec2<f32>(0.0); let mid = peakTap(p, peak);
  for (var k = 0; k < 2; k++) { let d = select(24.0, 75.0, k == 1); let s = peakTap(p + vec2<f32>(d, 0.0), peak) + peakTap(p - vec2<f32>(d, 0.0), peak) + peakTap(p + vec2<f32>(0.0, d), peak) + peakTap(p - vec2<f32>(0.0, d), peak); o[k] = (s * 0.25 - mid) / d; }
  return o;
}
fn peakTap(p: vec2<f32>, t: texture_2d<f32>) -> f32 {
  let u = clamp((p + 20000.0) / 10.0 - 0.5, vec2<f32>(0.0), vec2<f32>(3998.0)); let i = vec2<i32>(floor(u)); let f = u - floor(u); var h = vec4<f32>(0.0);
  for (var k = 0; k < 4; k++) { let c = textureLoad(t, i + vec2<i32>(k & 1, k >> 1), 0); h[k] = ${number('c')} * ${wgsl(mountain.maps.wide[1])}; }
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}`);
// Where early snow is thin, tufts of grass and stones stand out of steep ground nobody grooms. One small thing per square of the ground at most, sizes
// from a fist to an arm's length, longer across the slope than down it. Returns how much of the pixel is bare, and which colour it has.
const tuftFn = wgslFn(`fn tufts(p: vec2<f32>, down: vec2<f32>, px: f32, thin: f32, nt: texture_3d<f32>, ns: sampler) -> vec2<f32> {
  var hide = 0.0; var tone = 0.0; let thick = textureSampleLevel(nt, ns, vec3<f32>(p.x / 290.0, 0.37, p.y / 290.0), 0.0).x; let much = thin * (0.3 + 0.7 * smoothstep(0.42, 0.62, thick));
  if (much > 0.01) { for (var k = 0; k < 3; k++) {
    let size = array<f32, 3>(0.42, 1.3, 4.6)[k]; let cell = floor(p / size); var q = fract(vec3<f32>(cell.xyx + f32(k) * 17.0) * vec3<f32>(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); let r = fract((q.xxyz.xyzw + q.yzzx) * q.zyxy.xyzw);
    if (r.w > much * array<f32, 3>(1.0, 0.6, 0.35 * smoothstep(0.75, 0.95, thin))[k]) { continue; }
    let arm = size * (0.045 + 0.075 * r.z * r.z); var d = (fract(p / size) - 0.3 - 0.4 * r.xy) * size; d = vec2<f32>(dot(d, vec2<f32>(-down.y, down.x)) * (0.45 + 0.4 * r.x), dot(d, down));
    let ragged = textureSampleLevel(nt, ns, vec3<f32>(p.x / (arm * 17.0), r.x * 9.0, p.y / (arm * 17.0)), 0.0).x - 0.5 + (textureSampleLevel(nt, ns, vec3<f32>(p.x * 0.62, r.y * 7.0, p.y * 0.62), 0.0).x - 0.5) * 0.9; let edge = max(px * 0.7, arm * 0.18); let far = min(1.0, arm / max(px, 1e-4));
    let on = (1.0 - smoothstep(arm - edge, arm + edge, length(d) + ragged * arm * 1.9)) * min(1.0, far * 1.3); if (on > hide) { hide = on; tone = r.y * 0.6 + 0.8 * textureSampleLevel(nt, ns, vec3<f32>(p.x * 1.4, 0.7, p.y * 1.4), 0.0).x - 0.1; }
  } }
  return vec2<f32>(hide, tone);
}`);
export class Weather {
  now = { ...misty };
  day = EVERYDAY;
  constructor(terrain, sky) {
    this.terrain = terrain;
    this.sky = sky;
    this.line = uniform(0);
    this.thin = uniform(0);
    this.trees = Object.assign(terrain.treeSnow, { value: misty.trees });
    this.soft = uniform(260);
    this.side = uniform(450);
    this.on = uniform(0);
    this.sheet = uniform(0);
    this.tone = uniform(new THREE.Vector4(1, 0, 1, 0)); // gain, contrast, colour, on
    this.tint = uniform(new THREE.Color(1, 1, 1));
    this.veil = uniform(0);
    this.flare = uniform(new THREE.Vector4(0.5, 0.5, 0, 16 / 9)); // the sun on the screen, how much of it reaches the lens, shape of the picture
    this.blue = uniform(0);
    this.dark = uniform(0);
    this.glow = uniform(0);
    this.fleece = uniform(0);
    this.fair = uniform(0);
    this.snowing = terrain.snowing;
    this.lum = uniform(1);
    this.high = uniform(1);
    this.colour = uniform(0.8);
    this.rim = uniform(0.62);
    this.map = new THREE.DataTexture(new Float32Array(NA * NE * 4).fill(1), NA, NE, THREE.RGBAFormat, THREE.FloatType);
    Object.assign(this.map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
    this.map.needsUpdate = true;
    this.#puffs();
  }
  /** The player's own choice, remembered. Films put theirs over it and `rest` brings it back. slowly: falling snow comes and goes over some seconds. */
  choose(name, slowly) {
    const was = this.now;
    this.day = days[name] ? name : EVERYDAY;
    this.rest();
    if (!slowly || was.snowing === this.now.snowing) return;
    this.change = { a: was, b: this.now, t: 0 };
    this.pace(0);
  }
  /** Time goes by. up: how high the eye is over the ground: whoever looks down on the mountain sees through the snowfall, or there would be no map. */
  pace(dt, up = this.up ?? 0) {
    this.up = up;
    const c = this.change;
    if (c) {
      c.t = Math.min(c.t + dt / CHANGE, 1);
      this.#light(c.t < 1 ? between(c.a, c.b, c.t * c.t * (3 - 2 * c.t)) : c.b);
      if (c.t >= 1) this.change = null;
    }
    this.terrain.airToday = seeThrough(this.now, up);
  }
  rest() {
    this.set(days[this.day]);
  }
  /** Take on a day. Anything not named stays as on a misty day. */
  set(day) {
    this.passed = this.drifted = this.change = null;
    this.from = day;
    const w = { ...misty, ...day };
    this.#light(w);
    this.#clouds(w.clouds);
    this.veil.value = 0;
    this.flare.value.z = 0;
    this.place(w.puffs);
    this.clouds?.choose(w.real?.sky, w.real ?? undefined);
  }
  #light(w) {
    const t = this.terrain;
    this.now = w;
    this.line.value = w.snowLine;
    this.trees.value = w.trees;
    this.thin.value = w.thin;
    this.soft.value = w.snowSoft;
    this.side.value = w.snowSide;
    this.sky.veil = w.sun;
    this.sky.fill = w.fill;
    this.sky.pure = w.pure;
    this.sky.passing = 1;
    t.beyond.value.setRGB(...w.beyond);
    this.sky.warmth = w.warmth;
    this.sky.skylight = w.skylight;
    this.high.value = t.cloudToday.value = w.high;
    t.pure.value = w.pure;
    t.back.value = w.back;
    this.colour.value = w.colour;
    this.rim.value = w.rim;
    this.sky.white = w.white;
    this.snowing.value = w.snowing;
    this.sky.grey = w.overcast;
    t.airToday = seeThrough(w, this.up ?? 0);
    t.mistToday = w.mist;
    t.sea.value = w.sea;
    this.blue.value = w.blue;
    this.sheet.value = w.sheet;
    this.dark.value = w.dark;
    this.glow.value = w.glow;
    this.fleece.value = w.fleece;
    this.fair.value = w.fair;
    const g = w.grade;
    this.tone.value.set(g?.gain ?? 1, g?.contrast ?? 0, g?.colour ?? 1, +!!g);
    this.tint.value.setRGB(...(g?.tint ?? [1, 1, 1]));
  }
  /** Where clouds stand and how bright they are. */
  #clouds(clouds) {
    const w = { clouds };
    this.on.value = +!!clouds;
    this.lum.value = clouds?.gain ?? 1;
    // Cloud lights the shade whiter and stronger than open sky does. Its share of the sky, higher parts counting more:
    this.sky.grey = this.now.overcast;
    if (w.clouds) {
      let sum = 0,
        all = 0;
      w.clouds.heights.forEach((h, j, H) => {
        const k = Math.sin((h * Math.PI) / 180) * Math.cos((h * Math.PI) / 180) * ((H[j + 1] ?? 90) - (H[j - 1] ?? 0));
        for (const c of w.clouds.cover[j]) {
          sum += c * k;
          all += k;
        }
      });
      this.sky.grey = sum / all;
    }
    if (w.clouds) {
      const { heights: H, cover, light } = w.clouds,
        d = this.map.image.data;
      for (let j = 0; j < NE; j++) {
        const el = ((j + 0.5) / NE) ** 2 * 90;
        let k = H.findIndex(h => h > el);
        if (k < 0) k = H.length;
        const a = Math.max(k - 1, 0),
          b = Math.min(k, H.length - 1),
          f = a === b ? 0 : (el - H[a]) / (H[b] - H[a]);
        for (let i = 0; i < NA; i++) {
          d[(j * NA + i) * 4] = cover[a][i] + (cover[b][i] - cover[a][i]) * f;
          d[(j * NA + i) * 4 + 1] = light[a][i] + (light[b][i] - light[a][i]) * f;
        }
      }
      this.map.needsUpdate = true;
    }
  }
  /** Low clouds wander: `drift` holds the same clouds, in the same order, at several seconds. */
  #drift(days, time) {
    const list = days[0]?.drift;
    if (!list || this.from !== days[0]) return;
    const k = list.findIndex(d => d.at > time),
      b = list.at(k),
      a = list[k < 0 ? list.length - 1 : Math.max(k - 1, 0)],
      f = a === b ? 0 : Math.round(((time - a.at) / (b.at - a.at)) * 400) / 400,
      now = `${a.at} ${f}`;
    if (this.drifted === now) return;
    this.drifted = now;
    const mix = (p, q, key, d) => (p[key] ?? d) + ((q[key] ?? d) - (p[key] ?? d)) * f;
    this.place(
      a.puffs.map((p, i) => {
        const o = { thick: mix(p, b.puffs[i], 'thick', 1), seed: (i * 0.37) % 1 };
        for (const key of ['x', 'y', 'z', 'w', 'h']) o[key] = mix(p, b.puffs[i], key, 0);
        return o;
      }),
    );
  }
  /** Thicker or thinner cloud over the whole valley: `daylight` lists [second, how bright], round the day's own 1. `passing` the same for one cloud's
   * shade: only what stands within a kilometre or two darkens, the sky and the far mountains stay. */
  daylight(day, time) {
    if (this.from !== day) return;
    const at = list => {
      const k = list.findIndex(d => d[0] > time),
        b = list.at(k),
        a = list[k < 0 ? list.length - 1 : Math.max(k - 1, 0)];
      return a[1] + (a === b ? 0 : ((b[1] - a[1]) * (time - a[0])) / (b[0] - a[0]));
    };
    if (day.daylight) this.sky.white = this.now.white * at(day.daylight);
    if (day.passing) this.sky.passing = at(day.passing);
  }
  /** The sky moves on: `days` is a film's list, first its day, then the same sky at other times as { at: seconds, clouds }. */
  pass(days, time) {
    this.#drift(days, time);
    this.daylight(days[0], time);
    const list = days.filter(d => d.clouds && d.at !== undefined).sort((a, b) => a.at - b.at);
    if (list.length < 2 || this.from !== days[0]) return; // somebody tries another day
    let k = list.findIndex(d => d.at > time);
    if (k < 0) k = list.length;
    const a = list[Math.max(k - 1, 0)],
      b = list[Math.min(k, list.length - 1)],
      f = a === b ? 0 : Math.round(((time - a.at) / (b.at - a.at)) * 200) / 200,
      now = `${a.at} ${b.at} ${f}`;
    if (this.passed === now) return;
    this.passed = now;
    const mix = key => a.clouds[key].map((row, j) => row.map((v, i) => v + (b.clouds[key][j][i] - v) * f)),
      gain = [a, b].map(d => d.clouds.gain ?? 1);
    this.#clouds({
      heights: a.clouds.heights,
      cover: mix('cover'),
      light: mix('light'),
      gain: gain[0] + (gain[1] - gain[0]) * f,
    });
  }
  /** Sky with today's clouds. d: direction, base: open sky, tex: the cloud patterns, old: the everyday sky. */
  /** Cameras draw open sky bluer than the air alone makes it. */
  deep(base, d) {
    return base
      .mul(mix(vec3(1), vec3(0.27, 0.62, 0.9), this.blue))
      .mul(mix(vec3(1), vec3(0.72, 0.75, 0.52), smoothstep(0.06, 0.42, d.y).mul(this.dark)));
  }
  heaven(d, base, tex, old) {
    const { on, map, sky, terrain, lum, sheet, glow, fleece, fair } = this;
    // Patterns today's sky does not show are not worked out at all: each costs two to four reads of the noise.
    const whenNeeded = (on, make) => {
      const v = float(0).toVar();
      If(on, () => {
        v.assign(make());
      });
      return v;
    };
    return Fn(() => {
      const out = old.toVar();
      If(on.greaterThan(0.5), () => {
        const el = asin(d.y.clamp(-1, 1)).max(0).toVar(),
          here = texture(map, vec2(atan(d.x, d.z.negate()).div(2 * Math.PI), sqrt(el.div(Math.PI / 2))))
            .level(0)
            .toVar(),
          q = d.xz.div(d.y.max(0).add(mix(0.1, 0.055, fair))).toVar(),
          // where groups of cloud stand, and where their edges are crisp or drawn out
          group = Fn(() => {
            const o = vec2(0).toVar();
            If(fair.greaterThan(0), () => {
              const far = terrain.noiseAt(vec3(q.x.mul(0.62), q.y.mul(0.62), 75)).mul(0.62).add(terrain.noiseAt(vec3(q.x.mul(1.7), q.y.mul(1.7), 81)).mul(0.38));
              o.assign(vec2(far.sub(0.55).mul(3).clamp(-0.55, 0.4), smoothstep(0.36, 0.64, terrain.noiseAt(vec3(q.x.mul(1.1), q.y.mul(1.1), 87)))).mul(fair));
            });
            return o;
          })().toVar(),
          a = texture(tex, q.div(17).add(0.5)).level(0).toVar(),
          b = texture(tex, q.div(6.1).add(0.31)).level(0).toVar(),
          fan = a.a.mul(0.62).add(b.a.mul(0.38)).sub(0.5).mul(1.5).toVar(),
          // low down the deck is seen edge on: long level bands instead of fans. Laid round a circle: a compass angle jumps in the south and leaves a seam
          ring = normalize(d.xz.add(vec2(1e-5, 0))).toVar(),
          band = whenNeeded(d.y.lessThan(0.35), () => terrain
            .noiseAt(vec3(ring.x.mul(2.1), el.mul(34), ring.y.mul(2.1).add(3)))
            .mul(0.6)
            .add(terrain.noiseAt(vec3(ring.x.mul(6.3), el.mul(88), ring.y.mul(6.3).add(9))).mul(0.4))
            .sub(0.5)
            .mul(1.5)),
          // a closed layer has only broad soft bellies
          belly = whenNeeded(sheet.greaterThan(0), () => terrain
            .noiseAt(vec3(q.x.mul(1.3), q.y.mul(1.3), 5))
            .mul(0.62)
            .add(terrain.noiseAt(vec3(q.x.mul(3.7), q.y.mul(3.7), 11)).mul(0.38))
            .sub(0.5)
            .mul(0.42)),
          // tufts: three sizes, pushed about by the veil's own pattern so no grid shows
          w = q.add(vec2(a.a, b.a).sub(0.5).mul(0.07)).toVar(),
          // seen against the light the tufts stand out; away from the sun the same cloud is a soft veil
          torn = fleece.mul(sheet.oneMinus()).mul(smoothstep(-0.1, 0.8, dot(d, sky.uSun)).mul(0.8).add(0.2)).toVar(),
          tuft = whenNeeded(torn.greaterThan(0).and(d.y.greaterThan(0.09)), () => terrain
            .noiseAt(vec3(w.x.mul(7), w.y.mul(7), 21))
            .mul(0.3)
            .add(terrain.noiseAt(vec3(w.x.mul(2.3), w.y.mul(2.3), 15)).mul(0.3))
            .add(terrain.noiseAt(vec3(w.x.mul(18), w.y.mul(15), 27)).mul(0.24))
            .add(terrain.noiseAt(vec3(w.x.mul(45), w.y.mul(39), 33)).mul(0.16))
            .sub(0.5)
            .mul(2.5)
            .add(fan.mul(0.3))),
          high = mix(fan, tuft, torn),
          // a closed layer is woolly where light comes through it and smooth where it is thick and dark
          wool = whenNeeded(sheet.greaterThan(0), () => {
            const field = smoothstep(0.4, 0.62, terrain.noiseAt(vec3(q.x.mul(1.7).add(4), q.y.mul(1.7), 41)).mul(0.7).add(terrain.noiseAt(vec3(q.x.mul(4.1), q.y.mul(4.1), 47)).mul(0.3))),
          puffs = terrain
            .noiseAt(vec3(w.x.mul(5.2), w.y.mul(5.2), 51))
            .mul(0.4)
            .add(terrain.noiseAt(vec3(w.x.mul(12), w.y.mul(12), 57)).mul(0.32))
            .add(terrain.noiseAt(vec3(w.x.mul(27), w.y.mul(27), 63)).mul(0.17))
            .add(terrain.noiseAt(vec3(w.x.mul(61), w.y.mul(61), 69)).mul(0.11));
            return smoothstep(0.31, 0.7, puffs)
            .sub(0.5)
            .mul(fleece)
            .mul(field.mul(0.85).add(0.15))
            .mul(smoothstep(0.1, 0.42, here.g).mul(0.22).add(0.04).add(pow(dot(d, sky.uSun).max(0), 9).mul(0.3)))
            .mul(smoothstep(0.04, 0.24, d.y));
          }),
          // flat dark shreds hang under it, seen in front of the bright side
          shred = fleece.mul(smoothstep(0.05, 0.4, band)).mul(smoothstep(0.34, 0.16, d.y)).mul(smoothstep(0.12, 0.4, here.g).mul(0.2).add(0.04)),
          p = mix(
            mix(band, high, smoothstep(0.1, 0.32, d.y)),
            belly.mul(smoothstep(0.02, 0.3, d.y)),
            sheet,
          )
            .add(0.5)
            .clamp(0, 1)
            .toVar(),
          c = here.r.add(group.x).clamp(0, 1).toVar(),
          open = c.mul(c.oneMinus()).mul(4),
          veil = c
            .pow(0.62)
            .add(p.sub(0.5).mul(1.15).mul(open.mul(0.85).add(0.15)))
            .clamp(0, 1),
          // tufts leave true gaps: where a fifth of the sky is cloud, four fifths are clear
          gaps = smoothstep(c.oneMinus().sub(mix(0.34, group.y.mul(0.45).add(0.17), fair)), c.oneMinus().add(mix(0.44, group.y.mul(0.65).add(0.2), fair)), p),
          much = mix(veil, gaps, torn.mul(0.9).mul(smoothstep(0.1, 0.3, d.y))),
          thick = mix(much, smoothstep(0, 1, much), 0.5).mul(mix(0.97, 1, sheet)), // a closed layer lets no blue through
          s = max(dot(d, sky.uSun), 0),
          grey = dot(terrain.ambient, vec3(0.3, 0.55, 0.15)),
          tone = mix(
            mix(vec3(0.98, 1.0, 1.05), vec3(1.06, 1.0, 0.9), smoothstep(0.25, 0.7, here.g)),
            vec3(0.96, 1.0, 1.125), // one even grey, whatever its brightness
            sheet,
          ),
          // cloud droplets throw light forwards; low down it has come through more air and lost its blue
          round = pow(s, 12).toVar(),
          warm = mix(vec3(1), mix(vec3(1.2, 1, 0.7), vec3(1.03, 1, 0.98), smoothstep(0.15, 0.6, d.y)), round.mul(glow).mul(1.4).clamp(0, 1)),
          body = tone
            .mul(grey)
            .mul(here.g.mul(5.2).add(0.12))
            .mul(lum)
            .mul(round.mul(glow).add(1))
            .mul(warm)
            .add(sky.uSunColor.mul(pow(s, 420).mul(glow).mul(2)))
            .mul(p.sub(0.5).mul(torn.mul(0.6).add(0.75)).add(1).max(0.2))
            .mul(wool.sub(shred).mul(sheet).add(1))
            .add(
              sky.uSunColor.mul(
                mix(pow(s, 90).mul(0.5).add(pow(s, 900).mul(5)), pow(s, 40).mul(0.12).add(pow(s, mix(2600, 9000, fleece)).mul(2.2).mul(p)).mul(shred.mul(-2.2).add(1)), sheet),
              ),
            );
        out.assign(mix(base.add(sky.uSunColor.mul(pow(s, 60).mul(0.05).add(pow(s, 700).mul(0.5)))), body, thick));
      });
      // Snowfall: low down exactly the light of the air in front of far slopes, so that a ridge goes out in it without an edge; higher up broad soft bellies.
      If(this.snowing.greaterThan(0), () => {
        const q = d.xz.div(d.y.max(0).add(0.3)).toVar(),
          belly = terrain.noiseAt(vec3(q.x.mul(2.2), terrain.time.mul(0.01), q.y.mul(2.2))).sub(0.5).mul(0.2).mul(smoothstep(0.08, 0.5, d.y)).add(1);
        out.assign(mix(out, terrain.cloudLight.mul(belly), this.snowing));
      });
      return out;
    })();
  }
  /** Ground below the snow line: how much of it lies bare. n: smooth ground normal. Returns 0..1. */
  bare(wp, n, px) {
    const { terrain: t, line, soft, side, on } = this;
    return Fn(() => {
      const out = float(0).toVar();
      If(line.greaterThan(1), () => {
        // Three things decide, as seen in the films: height and side of the mountain; steepness, for snow slides off steep faces far above the line;
        // and terraces, where thin level lines of snow stay on brown ground. Gullies keep a little more than ribs.
        const wide = t.noiseAt(wp.div(310)).sub(0.5),
          patch = t.noiseAt(wp.div(74).add(5)).sub(0.5),
          terrace = t.noiseAt(vec3(wp.x.div(64), wp.y.div(4.6), wp.z.div(64))).sub(0.5),
          crumb = t.noiseAt(wp.div(11).add(2)).sub(0.5),
          near = smoothstep(26, 7, px), // detail smaller than a pixel turns into a mixed tone instead of false stripes
          high = line.add(n.z.mul(side)).sub(wp.y).div(soft).toVar(),
          steep = smoothstep(0.84, 0.66, n.y)
            .mul(smoothstep(4.2, 1.2, high.negate()))
            .toVar(),
          hollow = vec2(0).toVar();
        If(high.greaterThan(-4.2).and(high.lessThan(3)), () => {
          hollow.assign(hollowFn({ p: wp.xz, peak: texture(t.peakTex) }));
        });
        const much = high
          .add(steep.mul(2.3))
          .add(wide.mul(1.1))
          .add(patch.mul(1.0))
          .sub(hollow.x.mul(5).add(hollow.y.mul(4)).clamp(-0.5, 0.5))
          .add(terrace.mul(2.3).add(crumb.mul(1.1)).mul(near.mul(0.75).add(0.25)));
        out.assign(smoothstep(mix(float(-0.75), float(-0.3), near), mix(float(0.75), float(0.3), near), much));
      });
      return out;
    })();
  }
  /** Grass and stones through thin snow: x how much, y which colour. n: smooth ground normal, groomed 0..1. */
  tufts(p, n, px, groomed) {
    const t = this.terrain;
    return tuftFn({
      p,
      down: normalize(n.xz.add(1e-4)),
      px,
      thin: this.thin.mul(smoothstep(0.975, 0.9, n.y)).mul(smoothstep(0.7, 0.15, groomed)),
      nt: t.noise3,
      ns: sampler(t.noise3),
    });
  }
  /** Dry winter grass, scrub and stones. */
  soil(wp) {
    const t = this.terrain,
      a = t.noiseAt(wp.div(180).add(7)),
      b = t.noiseAt(wp.div(24).add(1));
    return mix(vec3(0.036, 0.027, 0.019), vec3(0.085, 0.065, 0.047), a.mul(0.6).add(b.mul(0.4)));
  }
  /** The filming camera's way of drawing: gain, contrast round middle grey, colour, tint. Display values in and out. */
  film(c) {
    const { tone, tint } = this;
    return Fn(() => {
      const o = c.toVar();
      If(tone.w.greaterThan(0.5), () => {
        // whatever is too bright for the camera, the sun and its glare, ends in plain white
        const over = smoothstep(0.93, 1, dot(o, vec3(0.2126, 0.7152, 0.0722))),
          v = o.mul(tint).mul(mix(tone.x, tone.x.max(1), over)).clamp(0, 1).toVar(),
          l = dot(v, vec3(0.2126, 0.7152, 0.0722)).toVar(),
          s = v.mul(v).mul(v.mul(-2).add(3));
        v.assign(mix(v, s, tone.y));
        l.assign(dot(v, vec3(0.2126, 0.7152, 0.0722)));
        o.assign(mix(vec3(l), v, tone.z).clamp(0, 1));
        // Measured in the reference film at its first second: open sky away from the sun 34 79 119 of 255, without this veil 2 39 82.
        o.addAssign(o.oneMinus().mul(vec3(0.125, 0.165, 0.195)).mul(this.veil));
        // Round the sun the lens itself lights up, also over dark things in front of it: the film's darkest spots are 208 of 255 at a twentieth of
        // the picture's height from the sun, 92 at a tenth, 69 at a sixth and 26 at a quarter. Without this 149, 70, 33 and 18.
        const away = screenUV.sub(this.flare.xy).mul(vec2(this.flare.w, 1)).length();
        o.addAssign(
          o
            .oneMinus()
            .mul(vec3(1, 0.98, 0.94).mul(exp(away.div(0.052).pow(2).negate()).mul(0.7)).add(vec3(0.19, 0.24, 0.27).mul(exp(away.div(0.19).pow(2).negate()))))
            .mul(this.flare.z),
        );
      });
      return o;
    })();
  }
  // Banks of cloud below and beside the summits: soft bodies of real size, lit through their own depth.
  #puffs() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pa = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    this.pb = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
    const t = this.terrain,
      A = instancedBufferAttribute(this.pa),
      B = instancedBufferAttribute(this.pb),
      m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true }),
      // Each cloud is drawn on a card through its middle that faces the eye, wide enough for its outline seen from here. A card lying flat
      // to the picture instead cuts straight edges into clouds near the rim. A slope in front hides it, a slope behind does not.
      away = A.xyz.sub(cameraPosition),
      D0 = normalize(away),
      right = normalize(cross(D0, vec3(0, 1, 0))),
      top = cross(right, D0),
      R = max(A.w, B.x),
      wide = R.div(
        sqrt(
          float(1)
            .sub(R.div(length(away)).pow(2))
            .max(0.05),
        ),
      ).mul(1.03);
    m.positionNode = A.xyz.add(right.mul(positionGeometry.x).add(top.mul(positionGeometry.y)).mul(wide));
    const mid = varying(A.xyz),
      size = varying(vec3(A.w, B.x, A.w)),
      dense = varying(B.y),
      seed = varying(B.z);
    // Torn and drifting: the body is pulled about by slow noise before the finer billows are cut into it.
    const at = p => {
      const o = p.add(vec3(seed.mul(9170), 0, seed.mul(3110))),
        k = size.x,
        w1 = t.noiseAt(o.div(k.mul(0.55)).add(41)).sub(0.5),
        w2 = t.noiseAt(o.div(k.mul(0.55)).add(83)).sub(0.5),
        w3 = t.noiseAt(o.div(k.mul(0.23)).add(27)).sub(0.5),
        q = p
          .sub(mid)
          .div(size)
          .add(vec3(w1, w2.add(w3.mul(0.6)), w1.sub(w2)).mul(0.95)),
        r = length(q),
        o2 = o.add(vec3(w1, w2, w3).mul(k.mul(0.35))),
        heap = abs(
          t
            .noiseAt(o2.div(k.mul(0.17)).add(3))
            .mul(2)
            .sub(1),
        ).oneMinus(),
        fine = abs(
          t
            .noiseAt(o2.div(k.mul(0.07)).add(9))
            .mul(2)
            .sub(1),
        ).oneMinus(),
        tiny = t.noiseAt(o2.div(k.mul(0.028)).add(17));
      return smoothstep(
        0,
        0.75,
        float(0.72).sub(r).mul(1.5).add(heap.sub(0.62).mul(0.85)).add(fine.sub(0.62).mul(0.42)).add(tiny.sub(0.5).mul(0.24)),
      ).mul(smoothstep(1, 0.8, length(p.sub(mid).div(size))));
    };
    // The same cloud without its finest curls: enough for the shade it throws on itself, at half the price.
    const rough = p => {
      const o = p.add(vec3(seed.mul(9170), 0, seed.mul(3110))),
        k = size.x,
        w1 = t.noiseAt(o.div(k.mul(0.55)).add(41)).sub(0.5),
        w2 = t.noiseAt(o.div(k.mul(0.55)).add(83)).sub(0.5),
        r = length(
          p
            .sub(mid)
            .div(size)
            .add(vec3(w1, w2, w1.sub(w2)).mul(0.95)),
        ),
        heap = abs(
          t
            .noiseAt(o.add(vec3(w1, w2, 0).mul(k.mul(0.35))).div(k.mul(0.17)).add(3))
            .mul(2)
            .sub(1),
        ).oneMinus();
      return smoothstep(0, 0.75, float(0.72).sub(r).mul(1.5).add(heap.sub(0.62).mul(0.85)));
    };
    const col = Fn(() => {
      const D = normalize(positionWorld.sub(cameraPosition)),
        o = cameraPosition.sub(mid).div(size),
        d = D.div(size),
        a = dot(d, d),
        b = dot(o, d),
        c = dot(o, o).sub(1),
        disc = b.mul(b).sub(a.mul(c)).toVar(),
        out = vec4(0).toVar();
      If(disc.greaterThan(0).and(dense.greaterThan(0)), () => {
        const s = sqrt(disc),
          t0 = max(b.negate().sub(s).div(a), 0).toVar(),
          t1 = b.negate().add(s).div(a),
          N = 11,
          dt = t1.sub(t0).div(N),
          jit = fract(fract(dot(screenCoordinate.xy.add(t.tick.mul(5.588)), vec2(0.06711056, 0.00583715))).mul(52.9829189)),
          lit = pow(max(dot(D, t.sunDir), 0), 6).mul(2.2).add(1).toVar(), // droplets throw light forwards: against the sun a cloud glows
          left = float(1).toVar(),
          sum = vec3(0).toVar();
        Loop(N, ({ i }) => {
          const p = cameraPosition.add(D.mul(t0.add(dt.mul(float(i).add(jit))))).toVar(),
            k = at(p).toVar();
          If(k.greaterThan(0.01), () => {
            const over = rough(p.add(t.sunDir.mul(size.y.mul(0.42)))).mul(2),
              sun = exp(over.mul(-1.25)).mul(0.62).add(0.06),
              low = p.y.sub(mid.y).div(size.y).mul(0.25).add(0.75),
              light = t.sunColor.mul(sun.mul(0.72).mul(lit)).add(t.ambient.mul(low).mul(0.95)),
              gone = exp(k.mul(dt).mul(dense).div(size.y).mul(-3.2));
            sum.addAssign(light.mul(left).mul(gone.oneMinus()));
            left.mulAssign(gone);
          });
          If(left.lessThan(0.04), () => Break());
        });
        const hide = left.oneMinus().toVar();
        out.assign(vec4(t.haze(sum.div(max(hide, 1e-3)), mid), hide));
      });
      return out;
    })();
    m.colorNode = col.rgb;
    m.opacityNode = col.a;
    m.mrtNode = mrt({ velocity: t.velocity(positionWorld) });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }
  place(list) {
    const from = this.terrain.focus.value;
    list = [...list]
      .slice(0, PUFFS)
      .sort((a, b) => Math.hypot(b.x - from.x, b.z - from.y) - Math.hypot(a.x - from.x, a.z - from.y)); // far ones first
    this.pb.array.fill(0);
    list.forEach((p, i) => {
      this.pa.array.set([p.x, p.y, p.z, p.w], i * 4);
      this.pb.array.set([p.h, p.thick ?? 1, p.seed ?? (i * 0.37) % 1, 0], i * 4);
    });
    this.pa.needsUpdate = this.pb.needsUpdate = true;
    this.mesh.geometry.instanceCount = list.length;
    this.mesh.visible = list.length > 0;
  }
}
