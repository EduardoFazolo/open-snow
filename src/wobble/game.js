import { belt } from '../mountain.js';
import * as THREE from 'three/webgpu';
import { texture, normalize, dot, smoothstep, vec2, length } from 'three/tsl';
import { uniform } from '../shared.js';
import { Rects, picture, store } from './job.js';
import { crystals, clods } from './tiles.js';
import { WobbleSky } from './sky.js';
import { Field } from './field.js';
import { Look, NEAR, MID, WIDE, VAST, PALE, skyColor, haze, streaks } from './look.js';
import { lights, usual, between, daylight, cool, shine, dusk } from './lights.js';
import { Wind } from './wind.js';
import { Flakes } from './flakes.js';
import { Veils } from './veils.js';
import { BOARD } from '../motion/skeleton.js';
import { Glints } from './glints.js';
import { Stars } from './stars.js';
import { Glare } from './glare.js';
import { Powder } from './powder.js';
import { front, lasts, lays } from './slide.js';
import { Throw } from './throw.js';
import { Body } from './body.js';
import { PUSHES, REST, oldMid } from './field.wgsl.js';
import { LOW } from '../replay/snow-history.js';
import { drift, reached, REACH, RUNS } from './drift.js';
import { Bumps } from './bumps.js';
import { Trail, pole, together } from './trail.js';
import { ROW, ROWS, aside, laid } from './shapes.js';
import { marks } from './marks.js';
import { K } from '../surface/kinds.js';
import { Under, under } from '../surface/surface.js';
import { TrailStore } from './trail-store.js';
import { FarTrail } from './trail-far.js';
// The snow of wobble-fx (MIT, see LICENSE) in this game: two maps that travel with him, its light, its sky and its camera. The game gives the mountain, the sun and the board.
const GROOMS = 20.5; // the hour at which the machines have been over the runs (everyday.js)
const foreign = t => texture(Object.assign(new THREE.ExternalTexture(t), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, isArrayTexture: t.depthOrArrayLayers > 1 })), // "nearest": brings no sampler of its own, see terrain-view.js
  lum = (r, g, b) => 0.3 * r + 0.55 * g + 0.15 * b, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** A colour with less of its own (much 1: all of it), as bright as before. */
const paler = (v, much) => { const l = lum(...v); if (!(l > 1e-6)) return [0, 0, 0]; const w = v.map(x => (Math.max(x, 0) / l) ** much), k = l / lum(...w); return w.map(x => x * k); }; // no light at all: with the sun just gone it divided nothing by nothing, and the whole mountain was black
const COLD = [0.84, 1, 1.24], NOSE = new THREE.Vector3(), ACROSS = new THREE.Vector3(1, 0, 0), TIP = new THREE.Quaternion();
/** 1 where only the wind has been, 0 on a groomed run, down to -1 on bare asphalt. Above 1: how hard the wind blows there. */
const wildAt = (ground, x, z) => { const street = ground.firm?.(x, z) ?? 0; const own = (1 - ground.surface(x, z, 0)) * (1 - ground.surface(x, z, 1)) * (1 - street) - street; if (own < 0.9) return own;
  const h = ground.height(x, z), a = ground.height(x + REACH, z), b = ground.height(x - REACH, z), c = ground.height(x, z + REACH), d = ground.height(x, z - REACH), far = Math.min(1, (own - 0.9) * 10); return own + far * far * (3 - 2 * far) * reached(h - belt(0), (a + b + c + d) / 4 - belt(0), Math.hypot(a - b, c - d) / (2 * REACH)); };
/** How high the snow one sees lies over the survey, as the chip has it: by how wild the place is and how ridden out (src/snow/state.js; a film does not say). */
const lies = (ground, x, z, wild = wildAt(ground, x, z)) => drift(x, z, wild, ground.snow ? ground.snow.worn(x, z) : RUNS);
const RISES = new THREE.Vector3();
const FORE = new Under(), BACK = new Under(), LONG = 0.6; // what lies under his tips and under his tails, so far from his middle: where ice begins he runs up onto it, and his groove runs out over the length of what he stands on. Raised all at once it ended like cut off with a knife
const QUICK = 30, FLEX = 0.6; // how quickly a ski follows the snow under it, 1/s; how far it bends into a hollow, 0 a plank .. 1 a ribbon
const alone = [{ shape: 'board', drawn: true, press: 1 }], glidesOn = r => r.craft?.contacts?.(r) ?? alone; // what he stands on (src/crafts/)
export class WobbleSnow {
  share = 1;
  wind = new Wind();
  on = false;
  layers = []; // what flies: see docs/WOBBLE.md
  gust = 0.6; // metres a second, from wind.js
  time = 0;
  exposure = uniform(1); // what the camera makes of the game's light
  balance = uniform(new THREE.Vector3(1, 1, 1)); // and what it takes for white
  tints = [1, 1, 1];
  whiter = 0.35;
  cool = 0.94; // red to blue in sunlit snow, after the camera
  softer = 0.2; // how much of its blue snow in shade loses by day
  steady = 1; // round sunset: what brings the camera onto its curve
  lamplit = 2.2; // his curve against the game's own
  night = uniform(0);
  around = uniform(new THREE.Vector3()); // what the whole sky lights the air with, in the game's brightness
  sunk = uniform(0); // how far the air before the mountains lies in the shade of the earth
  combed = uniform(0); clock = uniform(0); // thin streaks of cloud far up: how much of them, and how long the wind has drawn at them
  disc = uniform(1); // how much of the sun itself is seen: nothing through a closed cloud
  corner = uniform(0.5); // how much darker the corners are
  curve = uniform(new THREE.Vector4(1.25, 0.42, 1.05, 0)); // from light to picture: how steep, where it bends, how high it reaches
  constructor(renderer) {
    const device = renderer.backend.device;
    Object.assign(this, { renderer, device });
    this.rects = new Rects(device);
    this.ice = crystals(device); this.clods = clods(device);
    this.air1 = new WobbleSky(device);
    this.kinds = store(device, 4 * 128 * 128); // what the squares round him are like
    const field = o => new Field(renderer, this.rects, this.clods.heights, { ...o, kinds: this.kinds }), nobody = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: nobody }, new Uint8Array([128, 128, LOW * 637.5, 128]), {}, [1, 1]);
    this.old = { map: picture(device, NEAR.n, 'rgba16float'), n: NEAR.n, span: NEAR.size, move: NEAR.n / 32 }; // the tracks of earlier riders, cell on cell with the near map
    this.wide = field({ size: WIDE.size, n: WIDE.n, m: 1024, every: WIDE.n / 256, move: WIDE.n / 64, snap: WIDE.n / 32, edge: Math.round((16 * WIDE.n) / WIDE.size), tells: 49, old: nobody, older: nobody });
    const m = NEAR.n / 2, lays = MID && { light: picture(device, [m, m, 2], 'rgba16float'), glow: picture(device, [m, m, 2], 'rgba16float') }, cells = MID && MID.n / MID.size;
    // Their picture of 32 m lags a little behind him: this one ends 14 m from its middle.
    this.mid = MID && field({ size: MID.size, n: MID.n, m, every: MID.n / 256, move: MID.n / 64, snap: MID.n / 32, rim: 2 * cells, edge: Math.round(1.4 * cells), hides: 2, outer: this.wide, asks: oldMid, old: nobody, lays: { ...lays, at: 1 } });
    this.near = field({ size: NEAR.size, n: NEAR.n, m, every: NEAR.n / 256, move: NEAR.n / 64, snap: NEAR.n / 32, edge: Math.round((1.5 * NEAR.n) / NEAR.size), fine: true, outer: this.mid ?? this.wide, old: this.old.map, lays: MID && { ...lays, at: 0 } });
    this.vast = field({ size: VAST.size, n: VAST.n, every: VAST.n / 256, move: VAST.n / 64, plain: true });
    this.layers.push((this.powder = new Powder(device, { nearH: this.near.height, wideH: this.wide.height, nearL: this.near.light, wideL: this.wide.light, skies: this.air1.light, crystals: this.ice })));
    this.throws = new Throw(this.powder, this.#height);
    { const { maps } = this.powder; this.layers.push((this.veils = new Veils(device, maps, this.wind)), (this.flakes = new Flakes(device, maps, this.wind))); }
    this.look = new Look({ crystals: foreign(this.ice), clods: foreign(this.clods.slopes), nd: foreign(this.near.detail), nl: foreign(lays?.light ?? this.near.light), ng: foreign(lays?.glow ?? this.near.glow), ...(MID && { md: foreign(this.mid.detail) }), wd: foreign(this.wide.detail), wl: foreign(this.wide.light), wg: foreign(this.wide.glow), sky: foreign(this.air1.light), cast1: foreign(this.powder.T.cast), fd: foreign(this.vast.small) });
    this.look.lumps = foreign(this.clods.heights);
    this.map = foreign(this.air1.map);
    this.stars = new Stars(device, this); this.glints = new Glints(device, this); this.glare = new Glare(device);
    this.layers.unshift(this.stars, this.glints); // on the snow, so under everything that flies
    const none = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.picture = texture(new THREE.ExternalTexture(none)); // what flies, over the finished picture
    this.none = none;
    this.up = device.createBuffer({ size: 256, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    globalThis.newSnow = this;
  }
  /** Somebody has been here before (src/replay/snow-history.js). close, middle, far: their pictures of 32, 112 and 512 m. */
  ridden(history, close, middle, far) {
    this.history = history; this.wide.takes(middle, far); this.mid?.takes(close);
    this.near.earlier = r => history.shape(this.terrain.snowDay.state, r); if (this.keeps) history.his = this.trail;
  }
  /** The colour of the sky, in the game's brightness. */
  skyAt = d => skyColor({ way: d, sun: this.look.sun, t: this.map }).mul(this.look.scale);
  /** The whole sky as the camera sees it, with the glow of ice in the air round the sun, and the sun itself. */
  dome(d) {
    const { look } = this, to = normalize(d).toVar(), sun = look.sunColor;
    return streaks({ color: skyColor({ way: to, sun: look.sun, t: this.map }), way: to, sun: look.sun, sunColor: sun.mul(this.disc), much: this.combed, clock: this.clock }).add(haze({ way: to, sun: look.sun, sunColor: sun.mul(this.disc), night: this.night }))
      .add(sun.mul(this.night.mul(-886).add(900)).mul(smoothstep(0.9999865, 0.9999925, dot(to, look.sun))).mul(this.disc)).mul(look.scale);
  }
  join(o) {
    Object.assign(this, o);
    const { terrain } = this, wild = p => { // as `wildAt`
      const c = terrain.ctlOf(p), street = terrain.firmAt(p).toVar(), own = c.r.oneMinus().mul(c.g.oneMinus()).clamp(0, 1).mul(street.oneMinus()).sub(street).toVar(), at = (x, z) => terrain.groundShape(p.add(vec2(x, z))).x.toVar(), h = at(0, 0), a = at(REACH, 0), b = at(-REACH, 0), d = at(0, REACH), e = at(0, -REACH), steep = length(vec2(a.sub(b), d.sub(e))).div(2 * REACH);
      return own.add(smoothstep(0.9, 1, own).mul(smoothstep(belt(1850), belt(2200), h)).mul(smoothstep(-0.6, 2.2, h.sub(a.add(b).add(d).add(e).div(4)))).mul(smoothstep(0.42, 0.7, steep).oneMinus()));
    };
    for (const f of [this.near, this.mid, this.wide, this.vast]) f?.over(p => terrain.groundShape(p), wild);
    const { ground } = this.play; this.trail = new Trail({ height: (x, z) => ground.height(x, z), groomed: (x, z) => ground.surface(x, z, 0) }); this.shelf = new TrailStore(this.trail);
    const asked = globalThis.location?.search ?? '', stored = !/[?&]test\b/.test(asked) || /[?&]trail=1/.test(asked); // a check begins on clean snow, whatever the page before it left; trail=1: there too it comes back
    if (!/[?&]trail=0/.test(asked)) { // ?trail=0: it goes with the maps as before, to compare
      for (const f of [this.near, this.mid, this.wide]) if (f) f.trail = this.trail;
      if (stored) this.shelf.load().then(have => { if (!have) return; this.wind.due += this.trail.before; this.relaid(); this.rodeOut = NaN; });
      if (stored) globalThis.addEventListener?.('pagehide', () => { this.trail.lift(); this.shelf.save(); });
      this.keeps = true; this.stored = stored; if (this.history) this.history.his = this.trail;
      this.far = new FarTrail(terrain, this.trail, this.renderer); terrain.sheet.parent.add(this.far.mesh);
    }
    this.relight();
  }
  /** His trail is another one than the maps know (read from the store, or the groomer has been out): they take all of it anew. */
  relaid() { for (const f of [this.near, this.mid, this.wide]) f?.reset(); const far = this.history?.levels[2]; if (far) far.x = null; }
  rodeOut = NaN; // how ridden out the runs are in the maps. Not `ridden`: that is the method above, and a number in its place broke the warm start of everybody who had been here before
  /** How far the day was when its tracks were laid, and what the squares round him are like: another hour is another snow on the runs, so all four maps take it anew (src/snowday.js: only after a jump in time or place). */
  #today() {
    const state = this.film ? null : this.play.ground.snow, K = state?.kinds, now = state ? state.ridden : -1, { trail } = this;
    if (K && (K.whole !== this.known || (K.some !== this.some && (this.since = (this.since ?? 0) + 1) > 20))) { this.known = K.whole; this.some = K.some; this.since = 0; this.device.queue.writeBuffer(this.kinds, 0, K.data); }
    const other = !(Math.abs(now - this.rodeOut) < 0.01), day = state ? [other ? now : this.rodeOut, 0] : [0, RUNS]; for (const f of [this.near, this.mid, this.wide, this.vast]) if (f) f.day = day; // a clock that runs on is no jump
    if (!other) return;
    if (this.rodeOut !== undefined) { this.relaid(); this.vast.reset(); this.kept?.fill(NaN); }
    this.rodeOut = now;
    if (state && this.keeps && trail.count) { trail.rode ??= now; if (Math.abs(now - trail.rode) > 0.12) { trail.lift(); trail.wiped = trail.count; } } // hundreds have been over his tracks on a run since, or the groomer: cut into mounds of another hour they were trenches
    if (state && !(trail.count > trail.wiped)) trail.rode = undefined;
  }
  /** He lands. impact: metres per second. */
  land(impact) { this.hit = Math.max(this.hit ?? 0, impact); }
  /** Something of his body strikes the snow. e: { point, force, speed, material }. */
  blow(e) { if (e.material === 'powder' || e.material === 'piste') this.blows.push(e); }
  blows = [];
  /** A snowball or a heap breaks. normal: away from what it struck, size: its radius. */
  burst(at, normal, speed, size) { this.throws.burst(at, normal, speed, size); }
  get flies() { return this.layers.some(l => l.flies); }
  left = 0;
  hovers = 0; // the same while he waits and only the eye flies (the map)
  back = 1;
  faced = 1; // how much less light the camera takes in where the slope faces the sun
  fast = true; // nothing seen yet: at once
  hurry = 0; // how much the light of the sky has just changed: the more, the quicker the camera follows
  follow = 0.6; // how far the camera goes with the light: 0 not at all, 1 all the way
  opens = -0.5; // and in the shade: there it stays as in the sun and rather closes a little. If it opened, the sunlit mountains over there burnt out to cream. What is missing the snow gets back alone (`fill`), as a camera of today does it
  lift = 1.15; // how much of that it gets back
  bright = 0.52; // as a camera out there is set: sunlit snow lies at three quarters of what the picture can show, so its forms and its grain are seen and only its crests glow. Measured beside a real film; at 1 all of it lay close under white
  usual = 0.36; // how much light his level floor throws back at his golden hour
  pass(dt) { this.left += dt; }
  hover(dt) { this.hovers += dt; }
  /** A picture in which the maps of the snow rest (src/vr/light.js): only what is in the air flies on. What he does meanwhile comes with the next step, all at once. */
  glide() {
    this.glides++; const dt = Math.min(this.left, 0.1 * this.glides) - this.flown; if (!this.o || !(dt > 0)) return;
    this.flown += dt; this.time += dt; const e = this.device.createCommandEncoder(), o = { ...this.o, dt, time: this.time }; for (const l of this.layers) l.step?.(e, o); this.device.queue.submit([e.finish()]);
  }
  glides = 0; // such pictures since the last step: a tenth of a second is the most for each
  flown = 0; // seconds of the next step that are done already for what is in the air
  /** The sun, the sky and what the camera makes of them. */
  relight() {
    const { sky, terrain } = this, film = terrain.snowDay.filmed.value > 0; if (film !== this.film) { this.film = film; this.was = null; this.fast = true; }
    const k = sky.key, snowing = terrain.snowing?.value ?? 0, own = sky.ambient, blue = film ? clamp((0.84 - own.r / Math.max(own.b, 1e-6)) / 0.42, 0, 1) : 1, now = [k.x, k.y, k.z, sky.elevation, sky.night, snowing, blue]; // a closed sky in a film: as grey from every side here too
    if (this.found) { this.#take(this.found); this.found = null; }
    const far = (then, much) => !then || now.some((v, i) => Math.abs(v - then[i]) > much * (i === 3 ? 0.08 : i > 3 ? 0.01 : 0.0012));
    this.leap ||= !this.was || far(this.sky0, 30); this.sky0 = now; // another day or hour from one picture to the next: at once, not row by row
    if (!this.asking && (this.leap || (this.air1.row >= 256 && far(this.was, 1)))) {
      this.was = now;
      const day = between(daylight(clamp(sky.elevation, 0.5, 60)), lights.whiteout, snowing), kind = between(film ? { ...day, gray: 1 - blue } : day, lights.moon, sky.night), el = sky.elevation, tint = cool(el), moonlit = k.y !== sky.sun.y;
      // Once the sun is gone the moon takes its place, but what one sees by for half an hour more is the sun's last glow in the sky: as strong beside the moon as in the game.
      const rise = clamp((-5.5 - el) / 6.5, 0, 1), m = rise * rise * (3 - 2 * rise), glow = 0.038 * Math.min(1.3, sky.dusk), side = Math.sign(k.x * sky.sun.x + k.z * sky.sun.z) || 1,
        c = moonlit ? this.air1.update([k.x, k.y, k.z], { ...lights.moon, dust: kind.dust, gray: kind.gray, bright: lights.moon.bright.map(v => v * m), tint }, { along: side * Math.hypot(sky.sun.x, sky.sun.z), up: sky.sun.y, bright: usual.bright.map(v => (v * glow) / shine(el)), snow: [0.7, 0.95, 1.9].map(v => 0.8 * v * glow) }, { hue: [(own.r / Math.max(own.g, 1e-9)) ** 2.1, 1, (own.b / Math.max(own.g, 1e-9)) ** 1.4], much: clamp((-4.5 - el) / 4, 0, 1) })
          : this.air1.update([k.x, k.y, k.z], { ...kind, tint, snow: Math.min(1, shine(el) / 0.06) });
      this.coming = { sun: [k.x, k.y, k.z], color: c, night: sky.night, kind, leap: this.leap };
    }
    if (this.air1.step(this.leap)) { this.leap = false; if (!this.skyUp) this.#take(this.coming); this.#measure(this.coming); } // made row by row, measured, and only then seen
    // Both kinds of light side by side: how bright flat snow is in the game, and how bright here. Trees, rock and people keep the game's light, and one camera sees all of it.
    const [r, g, b] = this.skyUp ?? this.look.sunColor.value.toArray().map(v => v * 0.2 + 1e-3), s = this.look.sunColor.value, flat = Math.max(k.y, 0), flat1 = Math.max(this.look.sun.value.y, 0), S = sky.snowSun, A = this.#ownSky(),
      his = 0.94 * lum(s.x * flat1 + r, s.y * flat1 + g, s.z * flat1 + b), ours = 0.93 * (lum(S.r, S.g, S.b) * flat + lum(A.r, A.g, A.b));
    this.look.scale.value = ours / Math.max(his, 1e-6);
    this.around.value.set(r, g, b).multiplyScalar(this.look.scale.value); this.sunk.value = 0.9 * clamp((1.5 - sky.elevation) / 4, 0, 1);
    // His exposure is chosen for a level floor under a low sun. Here the camera measures the open snow it has before it (nine places, in the sun or in shade): the more light that throws back, the less it takes in,
    // never all the way: noon stays brighter than evening. Without it slopes that face the sun burnt out to a white sheet without grain or glitter.
    if (this.cut?.()) this.fast = true; // set down somewhere else. On the way there from the map the eye flies, and gets used to the new light as it goes: all at once was a flash in the first picture of the flight
    const f = this.falls?.() ?? flat, m = [s.x * f + r, s.y * f + g, s.z * f + b], all = lum(...m), there = 0.94 * all, sunny = clamp((lum(s.x, s.y, s.z) * f) / Math.max(all, 1e-6), 0, 1), day = (1 - sky.night) * clamp((sky.elevation + 3) / 4, 0, 1),
      more = this.usual / Math.max(there, 1e-6), clear = day * (1 - snowing), goal = clamp((more ** (more > 1 ? this.opens : this.follow) * this.bright) / this.kind.exposure, 0.2, Math.max(1, 3.2 / this.kind.exposure)) ** clear, back = (more > 1 ? more ** (0.9 - this.opens) : 1) ** (this.lift * clear),
      white = this.whiter * (1 - sunny) * day * (1 - snowing), // while it snows all light is the same from everywhere, and his own exposure is right as it stands
      gains = m.map(v => clamp(all / Math.max(v, 1e-6), 0.4, 2.5) ** white), full = this.look.filled.value / this.look.scale.value, [r1, g1, b1] = [s.x * f + r * full, s.y * f + g * full, s.z * f + b * full]; // a warm sun and a blue sky, one over the other, are pink: snow in the sun may be warm, never pink
    gains[1] *= clamp(Math.sqrt(r1 * b1) / Math.max(g1, 1e-6), 0.9, 1.2) ** (sunny * clear);
    const warm = (clamp(this.cool / ((this.red = (m[0] * gains[0]) / Math.max(m[2] * gains[2], 1e-6))), 0.6, 1) ** (sunny * clear)) ** 0.5; gains[0] *= warm; gains[2] /= warm; gains[1] *= 0.965 ** (sunny * clear); // a camera out in the snow makes sunlit snow a hair cool, not cream; the colour of a low sun stays seen
    const same = all / Math.max(lum(...m.map((v, i) => v * gains[i])), 1e-6); // filled with shade, it also takes part of the colour of that light for white: blue by day, violet at sunset. As bright as before
    this.tints = gains.map(v => v * same);
    this.there = there; this.his = his;
    const seen = Math.min(this.left + this.hovers, 0.1), near = this.fast ? 1 : 1 - Math.exp(-seen * (1.2 + 50 * this.hurry)); this.hurry *= Math.exp(-seen * 2);
    if (Number.isFinite(goal + back)) { this.faced += (goal - this.faced) * near; this.back += (back - this.back) * near; ['x', 'y', 'z'].forEach((c, i) => (this.balance.value[c] += (this.tints[i] - this.balance.value[c]) * near)); }
    const sky1 = [r, g, b], grey = paler(sky1, 1 - this.softer * clear); // snow in shade: a camera, and the eye that has got used to the snow, see less of the blue than there is
    this.look.fill(clamp(Math.max(1, this.faced ** -this.fills) * this.back, 1, 3.6), film ? undefined : grey.map((v, i) => clamp(v / Math.max(sky1[i], 1e-6), 0.6, 1.6))); this.look.velvet.value.w *= this.disc.value; // under a closed sky no sunny snow lies beside a shaded one: its warm light drew cream patches over the runs
    // Everything that is not snow (rock, houses, cars, people) stands in the same light as the snow beside it. With the light of the game white cars were cream under this sun, and rock in shade shone brown out of blue snow.
    const same1 = film ? 0 : this.shared * day * (1 - snowing), l = this.look.scale.value, up1 = this.look.filled.value;
    terrain.sunColor.value.copy(S).lerp(this.tone.setRGB(...paler([s.x * l, s.y * l, s.z * l], this.calm)), same1); terrain.rockShade.value = 0.8 + (this.rocky - 0.8) * same1; terrain.rockTint.value.set(1.3 - 0.3 * same1, 1, 0.78 + 0.27 * same1); this.lent.copy(terrain.ambient.value.copy(A).lerp(this.tone.setRGB(...[r, g, b].map((v, i) => v * up1 * this.look.tinted.value.getComponent(i) * COLD[i] ** (this.cold * (1 - sunny)))), same1));
    // With the sun down the lamps of the village are the light, and they were set for the camera of the game: hand over to it.
    this.exposure.value = ((this.kind.exposure * this.faced) / this.look.scale.value) ** day * (this.lamplit * (1 - 0.36 * clamp((sky.elevation + 8) / 4.5, 0, 1)) * this.renderer.toneMappingExposure) ** (1 - day);
    // Between the two, for the half hour round sunset, the picture first went grey and then white, brighter than noon. There the camera holds the open snow before it to one curve that only falls (`dusk` in lights.js).
    const lit = this.look.scale.value, open = this.look.filled.value, [held, much] = film ? [1, 0] : dusk(sky.elevation);
    this.seen = 0.94 * this.exposure.value * lum(s.x * f * lit + r * open, s.y * f * lit + g * open, s.z * f * lit + b * open);
    this.steady += ((held / Math.max(this.seen, 1e-6)) ** (much * (1 - sunny)) - this.steady) * near; this.exposure.value *= this.steady;
    this.skyHere = this.skyUp; if (film) this.#filmed(S, A, blue, r, g, b);
  }
  /** A real film knows its own weather, light and camera (src/replay/): there this snow lies in the light of the film, and the picture is drawn as it always was. blue: how blue its sky is; r, g, b: what the sky here throws on flat snow. */
  #filmed(S, A, blue, r, g, b) {
    const { look } = this, sky = [A.r, A.g, A.b], tint = [r, g, b].map((v, i) => clamp((sky[i] * (1 + (this.shady[i] - 1) * blue)) / Math.max(v, 1e-4), 1e-3, 50));
    // His snow is a hair blue in itself and his camera takes that away again; the camera of the film does not.
    look.scale.value = look.filled.value = 1; look.tinted.value.set(tint[0] * 1.01, tint[1], tint[2] * 0.97); look.sunColor.value.set(S.r, S.g, S.b); look.sunHere.value.set(S.r / tint[0], S.g / tint[1], S.b / tint[2]);
    this.around.value.set(...sky); this.sunk.value = 0; this.skyHere = sky;
  }
  shady = [2.4, 1.7, 1.18]; // under a blue sky the camera of the films drew shade on snow lighter and greyer than the sky alone makes it; under a grey one there is nothing to change. Measured beside the films of the game
  /** The air of a day when it snows, near the ground: in wobble-fx one sees 13 m, which nobody can ride in; here some 150, and from high above as far as in the game, or there would be no map. */
  thick(air, up) { return air * (1 + (2 * (this.terrain.snowing?.value ?? 0)) / (1 + up / 25)); }
  /** Another sky: its picture, its sun and how bright it is, all in the same moment. Seen before it was measured, it stood for one picture in the light of the camera from before: a white flash when the moon took over, a flicker of 5 % all through dusk. */
  #take({ sun, color, night, kind, leap, up }) {
    const { look } = this, before = this.skyUp;
    this.air1.show(); this.kind = kind; look.sun.value.set(...sun); look.sunColor.value.set(...color); this.night.value = night; this.disc.value = 1 - kind.gray; this.combed.value = this.disc.value * (this.streaky ?? 1); this.clock.value = this.time ?? 0;
    if (up) this.skyUp = up;
    if (up && (!before || leap)) this.fast = true;
    else if (up) this.hurry = Math.max(this.hurry, ...up.map((v, i) => Math.min(1, Math.abs(v / Math.max(before[i], 1e-6) - 1)))); // another weather, or the sky turned by hand, not the slow way of the sun: the camera follows quickly (in one picture it was a flash), or it kept the white of the blue sky from before and the first seconds of a snowing day were beige
  }
  /** How much light the whole sky throws on flat snow: read back from its picture, a moment later. Then it may be seen. */
  async #measure(next) {
    this.asking = true;
    const e = this.device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: this.air1.light0, origin: [32, 63] }, { buffer: this.up, bytesPerRow: 256 }, [1, 1]);
    this.device.queue.submit([e.finish()]);
    await this.up.mapAsync(GPUMapMode.READ);
    this.found = { ...next, up: [...new Uint16Array(this.up.getMappedRange(), 0, 3)].map(THREE.DataUtils.fromHalfFloat) };
    this.up.unmap();
    this.asking = false;
  }
  #board() {
    const { p, q } = this.play.figure.world[BOARD], v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q), N = v(0, 1, 0), at = p.clone().addScaledVector(N, -0.012);
    return { at, a: at.toArray(), T: v(0, 0, -1).toArray(), S: v(1, 0, 0).toArray(), q: q.clone() };
  }
  /** What he glides on just now, one entry for each thing (`contacts` of his craft): a: the middle of its base, T and S: where it points and its right side, sunk: how deep it lies, down: does it touch the snow. A board lies as it is drawn; everything else says itself where it is, and `carries` has worked out how high. */
  #feet() {
    const { play } = this, r = play.rider, { scratch } = marks(r.under, play.ground, r.pos.x, r.pos.z), { cut, falls } = this.gives, leaves = cut + scratch > 0.02;
    return glidesOn(r).map((c, i) => {
      if (c.drawn) {
        const now = this.#board(), sunk = Math.max(0, (r.sink ?? 0) - this.less); if (cut < 1) (now.a[1] += (1 - cut) * sunk), (now.at.y = now.a[1]), (now.T[1] += falls * sunk); // on ice and stone it does not lie as deep as he sinks elsewhere
        return Object.assign(now, { S: laid(ROW[c.shape], now.T, now.S), row: ROW[c.shape], i, sunk, press: 1, bend: 0, scratch, down: r.grounded && leaves });
      }
      const x = c.at.x + play.at.x - r.pos.x, z = c.at.z + play.at.z - r.pos.z, a = [x, play.ground.height(x, z) + c.lies, z], N = RISES.crossVectors(c.across, c.along), n = [N.x, N.y, N.z], t = [c.along.x, c.along.y, c.along.z], s = [c.across.x, c.across.y, c.across.z], ce = Math.cos(c.edge), se = Math.sin(c.edge), cp = Math.cos(c.tips), sp = Math.sin(c.tips), T = t.map((v, k) => v * cp + n[k] * sp);
      return { at: new THREE.Vector3(...a), a, T, S: laid(ROW[c.shape], T, s.map((v, k) => v * ce - (n[k] * cp - t[k] * sp) * se)), row: ROW[c.shape], i, sunk: c.sunk, press: c.press, bend: c.bend * Math.sign(c.edge), raised: c.raised, scratch, down: r.grounded && leaves && c.press > 0.02 && c.up < 0.02 };
    });
  }
  cold = 1.6; // how blue things in the shade are: snow brings its own blue along, tar and walls beside it turned brown
  calm = 0.45; // how much of the sun's colour things take: snow mixes it with blue light from within and stays white, a white car has nothing to mix it with, and his curve makes every colour stronger
  rocky = 0.22; // rock in shade was lifted, and warmly, for the darker curve of the game (rockShade, rockTint in src/terrain-view.js)
  shared = 1; // how much of the light of the snow everything else gets (0: the light of the game)
  tone = new THREE.Color(); lent = new THREE.Color(-1, -1, -1); mine = new THREE.Color();
  /** The light of the game's own sky: the ground writes it now and then, in between it still holds what was lent to it. */
  #ownSky() { const A = this.terrain.ambient.value; return A.equals(this.lent) ? this.mine : this.mine.copy(A); }
  fills = 0.85; // how much of what the camera closes the shade gets back (1: all)
  glows = 0.8; // his cloud throws more light back than snow does: right in the sun, in the shade it shone like a lamp
  own = 1.7; // how much higher it flies while he looks through his own eyes
  shows = 0.8; // how much thinner the cloud is between the camera and him
  shoves = 1.7; // how much of the snow he shoves before him in a stop is seen: loose it takes more room than where it lay
  remade = []; // how often each of the pictures of earlier riders had been made when the maps last asked them
  running = []; // slides on their way down (slide.js)
  steps = []; // boots that come down, from play.js
  body = new Body(); // his own, while he falls
  step() {
    const { play, sky } = this, r = play.rider, dt = Math.min(this.left, 0.1 * (1 + this.glides)), s = play.strapping, before = this.last, pushes = [];
    this.relight();
    this.left = this.hovers = this.glides = 0; this.fast = false;
    if (!this.film && (this.asked = (this.asked ?? 0) - dt) <= 0) { this.asked = 1; this.wind.reaches(play.ground, r.pos.x, r.pos.z); }
    this.wind.pass(dt, this.film ? 0 : this.kind.wind, this.terrain.snowing.value); this.gust = this.wind.gust;
    if (this.keeps && !this.film) { this.#night(); if (this.stored) this.shelf.step(dt); }
    this.#today();
    this.on = (r.sink != null || r.stance === 'ride' || r.stance === 'still') && !play.walking && !play.flying && !play.ride && !play.falling && !(s && !s.out && s.t < 0.5);
    this.last = null;
    // Slides on their way down: a picture stamps the strips that the two of them have passed that lag the most, so each moves on some thirty times a second. One he leaves behind is finished in one go, and far from it (after a jump) the trail lays it again.
    const eye = play.rider.pos; this.running = this.running.filter(l => { const far = Math.hypot(l.s.x - eye.x, l.s.z - eye.z); const by = (eye.x - l.s.x) * l.s.dx + (eye.z - l.s.z) * l.s.dz, beside = Math.abs((eye.z - l.s.z) * l.s.dx - (eye.x - l.s.x) * l.s.dz), caught = beside < l.s.half + 0.8 && by > l.at - 0.9 - 1.5 * dt * r.vel.length() && by < l.s.reach + 1; if (caught || (far > 45 && far < 250)) pushes.push(lays(l.s, l.at, l.s.reach)); return far <= 45 && !caught; }); // where he catches up with one its end is laid before his board gets there, never behind it into his trail
    const late = []; for (const l of this.running) { l.t += dt; l.to = l.t >= lasts(l.s.reach, l.s.fast) ? l.s.reach : front(l.s.reach, l.t, l.s.fast); const due = l.to - l.at + (l.to === l.s.reach ? 0.12 : 0) + (l.at ? 0 : 1); if (due > 0.06) late.push([due, l]); }
    for (const [, next] of late.sort((p, q) => q[0] - p[0]).slice(0, 2)) { pushes.push(lays(next.s, next.at, next.to)); next.at = next.to; if (next.to === next.s.reach) this.running.splice(this.running.indexOf(next), 1); }
    if (this.on && this.lies) { // what leans out over the edge into the snow: first, so that the board still clears its own way
      const dents = this.body.presses(play.figure.world, this.lies.top, 14, (x, z) => play.ground.surface(x, z, 0)); this.dents = dents;
      for (const q of dents) { q.rides = true; pushes.push(q); if (!this.film) this.trail.dented(q); }
    } else this.dents = null;
    if (this.on) {
      const feet = this.#feet(), n = feet.length, now = n === 1 ? feet[0] : { at: feet.reduce((v, f) => v.add(f.at), new THREE.Vector3()).divideScalar(n), T: feet[0].T.map((_, k) => feet.reduce((v, f) => v + f.T[k] / n, 0)), S: feet[0].S.map((_, k) => feet.reduce((v, f) => v + f.S[k] / n, 0)) }; // now: all he stands on as one
      if (feet.every(f => Number.isFinite(f.a[0] + f.a[1] + f.a[2] + f.T[0] + f.S[0]))) { // a place that is no number keeps the graphics chip counting for ever
        this.last = now; now.feet = feet; now.a ??= now.at.toArray();
        const from = before && before.feet.length === n && before.feet.every((f, i) => f.row === feet[i].row) && before.at.distanceTo(now.at) < Math.min(4, 0.6 + 2.5 * dt * r.vel.length()) ? before : now; // farther than he can have come: he was set down there
        if (from === now) this.trail.lift();
        // What he shoves before him while the board lies across (r.heap, src/rider.js): first the bank, then the board that clears its own place in it. It stays where he comes to rest. Of two skis the one that goes ahead shoves it.
        const S = new THREE.Vector3(...now.S).normalize(), goes = new THREE.Vector3().subVectors(now.at, from.at).dot(S), side = Math.abs(goes) > 0.002 ? Math.sign(goes) : this.bank?.side ?? 0,
          up = play.ground.normal(now.at.x, now.at.z, (this.up5 ??= new THREE.Vector3())), drops = ((up.x * S.x + up.z * S.z) * side) / up.y, rests = clamp(REST - drops, 0.3, 0.95), high = r.grounded ? Math.sqrt(((r.heap ?? 0) * this.shoves) / (0.26 + 0.5 / rests)) * (1 - 0.45 * clamp((drops - 0.15) / 0.45, 0, 1)) : 0; // so much snow, lying as steep as it can; on a steep hill most of it runs away (`slides` in throw.js)
        const ahead = this.leads = feet.reduce((a, f) => (n > 1 && side * (f.at.dot(S) - a.at.dot(S)) > 0 ? f : a)), high1 = f => (f === ahead && high > 0.04 ? high * side : 0);
        if (high > 0.04 && side && goes) { const was = this.bank?.side === side ? this.bank.high : high, f0 = from.feet[ahead.i]; pushes.push({ kind: 6, a: f0.a, aT: f0.T, aS: f0.S, b: ahead.a, bT: ahead.T, bS: ahead.S, much: high, radius: side, was, ...(ahead.row && { row: ahead.row }) }); this.bank = { high, side, rest: 0.8 }; }
        else if (this.bank && (this.bank.rest -= dt) < 0) this.bank = null;
        if (!this.film) { if (r.grounded && feet.some(f => f.down)) this.trail.press(feet.map(f => ({ row: f.row, a: f.a, T: f.T, S: f.S, bank: high1(f), sink: f.sunk, bend: f.bend, scratch: f.scratch, lifted: !f.down })), this.wind.due); else this.trail.lift(); }
        const cuts = [];
        for (const f of feet) {
          const f0 = from.feet[f.i], went = Math.hypot(f.at.x - f0.at.x, f.at.z - f0.at.z), before1 = from === now ? 0 : f0.slip ?? 0; // how much of his way goes to the board's right; it changes over some 30 cm, so the walls of his trail change little by little too
          f.slip = went < 0.002 ? before1 : before1 + (Math.max(-1, Math.min(1, ((f.at.x - f0.at.x) * f.S[0] + (f.at.z - f0.at.z) * f.S[2]) / went)) - before1) * (f0.slip === undefined || from === now ? 1 : 1 - Math.exp(-went / 0.3));
          if (f.down && f0.down && (this.bank || from === now || f0.at.distanceTo(f.at) > 0.0005 || Math.abs(f0.T[0] * f.T[0] + f0.T[1] * f.T[1] + f0.T[2] * f.T[2]) < 0.999999 || Math.abs(f0.S[0] * f.S[0] + f0.S[1] * f.S[1] + f0.S[2] * f.S[2]) < 0.999999))
            cuts.push({ kind: 1, a: f0.a, aT: f0.T, aS: f0.S, b: f.a, bT: f.T, bS: f.S, much: this.bank ? clamp(1 - high / 0.12, 0, 1) : 1, slips: [f0.slip ?? f.slip, f.slip], deep: Math.max(f0.sunk, f.sunk), ...(f.row && { row: f.row, bends: [f0.bend, f.bend], aside: aside(f.row, Math.max(f0.sunk, f.sunk)) }), ...(f.scratch && { scratch: f.scratch }) }); // the bank is what he shoves aside: a rim of the board's own on top of it stood there in ribs
        }
        pushes.push(...together(cuts));
      }
    }
    if (!this.last) this.trail.lift();
    if (play.falling && this.lies) { // he lies in the snow, or tumbles through it
      const world = play.figure.world, now = this.#board(), flat = now.q.w === now.q.w && new THREE.Vector3(0, 1, 0).applyQuaternion(now.q).y > 0.5;
      for (const q of this.body.presses(world, this.lies.top, PUSHES - 9, null, glidesOn(r)[0].drawn)) { pushes.push(q); if (!this.film) this.trail.dented(q); }
      if (flat && glidesOn(r)[0].drawn && Number.isFinite(now.a[0] + now.a[1] + now.a[2])) { const from = this.lay && this.lay.at.distanceTo(now.at) < 4 ? this.lay : now; pushes.push({ kind: 1, a: from.a, aT: from.T, aS: from.S, b: now.a, bT: now.T, bS: now.S }); this.lay = now; } else this.lay = null;
    } else { if (!this.dents) this.body.rest(); this.lay = null; }
    if (this.on) this.#poles(r, pushes);
    for (const b of this.steps.splice(0, 8)) pushes.push(b); // what does not fit waits for the next picture
    const { x, z } = play.at, e = this.device.createCommandEncoder(), pass = e.beginComputePass({ label: 'snow maps' }), sun = sky.key.toArray(), up = play.ground.normal(x, z, (this.up4 ??= new THREE.Vector3())), lean = [-up.x / up.y, -up.z / up.y];
    const h = this.history;
    if (h?.own.stale) { h.own.stale = false; this.near.anew = true; }
    if (h) h.levels.forEach(({ times }, i) => { if (times === this.remade[i]) return; this.remade[i] = times; if (i) this.wide.anew = true; else if (this.mid) this.mid.anew = true; }); // one of their pictures was made anew
    const lay = this.wide.mid.x + this.wide.mid.y + this.vast.mid.x + this.vast.mid.y;
    if (Number.isFinite(x + z)) { this.vast.stepPlain(pass, x, z); this.wide.step(pass, x, z, pushes, sun, dt, this.wind.due, lean); this.mid?.step(pass, x, z, pushes, sun, dt, this.wind.due, lean); this.near.step(pass, x, z, pushes, sun, dt, this.wind.due, lean); }
    this.moves = lay !== this.wide.mid.x + this.wide.mid.y + this.vast.mid.x + this.vast.mid.y; // one of the two wide maps went on: whatever else can wait a picture does (first() in src/main.js)
    pass.end();
    this.rects.send();
    if (Number.isFinite(x + z)) this.#air(e, dt, before, pushes);
    this.device.queue.submit([e.finish()]);
    const day1 = this.terrain.snowDay, state = day1.state; this.look.used.value = this.film ? 0 : clamp((state.tracked - 0.1) / 0.4, 0, 1) * (1 - state.fresh) * (1 - (h?.buried ?? 0));
    if (this.far) { this.far.mesh.visible = !this.film; this.far.step(this.near.mid, this.wind.due); }
    this.look.follow(this.cam.position, this.near.mid, this.mid?.mid, this.wide.mid, this.vast.mid);
    const { corner, size } = this.powder.now;
    this.look.shadeAt.value.set(corner.x - this.cam.position.x, corner.z - this.cam.position.z, 1 / Math.max(size, 1), this.powder.shades && this.powder.started ? 1 : 0);
  }
  /** A pole goes in: the hole of its tip and the dish of its basket. On ice and stone it finds nothing to go into. */
  #poles(r, pushes) {
    r.poles?.forEach((p, i) => {
      const was = this.planted[i] ?? 0; this.planted[i] = p.plant; if (!(p.plant > was + 0.3) || !r.grounded) return;
      const { ground } = this.play, { x, z } = p.at, { cut } = marks(r.under, ground, x, z), much = cut * (0.008 + 0.03 * Math.min(r.under.soft, 1)); if (!(much > 0.001) || !Number.isFinite(x + z)) return;
      const q = pole([x, ground.height(x, z) + lies(ground, x, z), z], much); pushes.push(q); if (!this.film) this.trail.poled(q);
    });
  }
  planted = [];
  /** The groomers go out once in the evening: nothing he left on a run before is there afterwards. Also when the clock is turned by hand past their hour. */
  #night() {
    const hour = this.terrain.snowDay.clock?.hour, was = this.hourWas; this.hourWas = hour; if (hour === undefined || was === undefined) return;
    const on = ((hour - was + 36) % 24) - 12, to = (GROOMS - was + 24) % 24; if (!(on > 0 && to > 0 && to <= on)) return;
    this.trail.lift(); this.trail.wiped = this.trail.count;
    const { x, z } = this.play.at, r = WIDE.size / 2; if (this.trail.touching(x - r, z - r, x + r, z + r, this.wind.due).length || this.trail.count) this.relaid();
  }
  #height = (x, z) => this.play.ground.height(x, z) + this.rise;
  /** Behind the loading screen: the browser learns to throw snow before the first hard stop and the first landing. None of it reaches the graphics chip. */
  rehearse({ x, z }) {
    const { powder } = this, put = this.throws, V = (...a) => new THREE.Vector3(...a), G = V(0, 1, 0), kinds = [powder.handfuls, powder.clots].map(k => [k, k.next, k.last]), S = V(1, 0, 0), T = V(0, 0, -1), N = V(-0.5, 0.86, 0);
    this.rise = 0;
    const at = V(x, this.#height(x, z) - 0.1, z), vel = V(8, 0, 6), was = { at: at.clone().addScaledVector(vel, -1 / 60), T, S };
    for (let i = 0; i < 40; i++) { put.board(was, { at, T, S, N }, vel, G, 1 / 60, 1, i % 2 ? 0.3 : 0); put.plough(at, vel, 0.3, 1 / 60, G); }
    for (let i = 0; i < 3; i++) { put.splash(at, 0.34, 1, 0.2, vel, V(0.6, 0.5, 0.6), G); put.splash(at, 0.34, 1, 0.2, vel, V(0.6, 0.5, 0.6), G, S); put.wave(at, vel, 1, 1, G); }
    for (const [k, next, last] of kinds) { k.next = next; k.last = last; k.fresh = 0; k.s.fill(-1e4); }
  }
  /** Everything that flies, one picture on. */
  #air(e, dt, before, pushes) {
    const { play, look, powder, terrain, sky } = this, { ground } = play, r = play.rider, now = this.last, rag = play.falling ? play.figure.ragdoll : null, at = rag ? rag.center : now ? now.at : play.at, height = this.#height, G = this.up3 ??= new THREE.Vector3();
    ground.normal(at.x, at.z, G);
    this.rise = !Number.isFinite(at.x + at.z) ? 0 : rag ? lies(ground, at.x, at.z) : now ? this.raised : play.walking || (play.flying && at.y - ground.height(at.x, at.z) < 10) ? lies(ground, at.x, at.z) : 0; // the snow he throws lies on the mounds, not on the survey under them: measured from there his board hardly cut in, and a hard stop threw nothing
    const lit = this.lit?.() ?? 1, s = look.scale.value, sun = look.sunColor.value, [a, b, c] = this.skyHere ?? [0.2, 0.25, 0.35], put = this.throws, was = this.wasAt ??= at.clone(), gone = was.distanceTo(at),
      vel = !!rag !== !!this.fell ? r.vel.clone() : dt > 0 && gone < (play.flying ? 9 : 4) ? new THREE.Vector3().subVectors(at, was).divideScalar(dt) : new THREE.Vector3(), today = ground.snow?.at(at.x, at.z), firm = ground.surface(at.x, at.z, 0) * (today ? 1 - today.fresh : 1), under = now && r.under, soft = (today?.bare > 0.5 ? 0 : 1) * (under ? 1 - under.dry : 1) * (1 - 0.45 * firm) * (today ? 1 - 0.6 * today.ice : 1); // from bare stone and grass flies no snow
    put.ground.ice = under ? under.ice : today?.ice ?? 0; put.ground.wet = under ? under.shares[K.slush] : 0;
    was.copy(at); put.high = play.first ? this.own : 1; // (as he begins to fall the point that stands for him jumps from the board to the middle of his body: taken for speed, that threw a fountain of snow over his head)
    vel.addScaledVector(G, -Math.min(0, vel.dot(G))); // the snow stops his fall: what flies up knows only his way along the slope, or it was thrown into the ground
    const flies = Math.max(dt - this.flown, 0); powder.ahead = this.flown; this.flown = 0; this.time += flies;
    if (dt > 0 && Number.isFinite(vel.x + vel.y + vel.z)) {
      const v = a => new THREE.Vector3(...a);
      if (now && before && r.grounded && before.at.distanceTo(now.at) < 4 && before.feet.length === now.feet.length) for (const f of now.feet) { const f0 = before.feet[f.i]; if (f.row !== f0.row || !f.down) continue; const rise = this.rise; this.rise = f.raised ?? rise; put.board({ at: f0.at, T: v(f0.T), S: v(f0.S) }, { at: f.at, T: v(f.T), S: v(f.S), N: v(f.S).cross(v(f.T)) }, vel, G, dt, soft, f === this.leads && this.bank?.rest === 0.8 ? this.bank.high : 0, this.#throws(f, now.feet, vel)); this.rise = rise; }
      if (now && r.grounded) { const s = put.slides({ at: now.at, T: v(now.T) }, vel, G, dt, soft, this.bank?.high ?? 0); if (s) { this.running.push({ s, t: 0, at: 0 }); if (!this.film) this.trail.slid(s); } } else put.loose = 0;
      if (this.hit > 1.5 && (now || rag)) { const p = at.clone(); p.y = height(p.x, p.z); put.splash(p, 0.34, clamp(this.hit / 5, 0.3, 1.5), clamp(this.hit / 14, 0.05, 0.26) * soft, vel, sky.key, G, now && !rag ? v(now.S) : null); }
      if (rag) {
        const p = at.clone(), y = height(p.x, p.z), lies = p.y < y + 0.5; p.y = y; if (!this.fell) this.down = false;
        if (lies && !this.down) { this.down = true; const hard = vel.length(); put.splash(p, 0.36, clamp(0.4 + hard / 16, 0.4, 1.2), 0.24 * soft, vel, sky.key, G); put.wave(p, vel, Math.min(1.4, 0.4 + hard / 12) * soft, soft, G); } // the moment he hits the snow, not the moment he loses his balance
        if (lies) { p.y = Math.min(at.y, y + 0.2); put.plough(p, vel, 0.3, dt, G); }
      }
      if (play.flying || play.aired.length) this.#flown(put, at, vel, G, dt, soft);
      for (const e of this.blows) {
        const hit = Math.min((e.force / 260) ** 0.6, 1.5), p = new THREE.Vector3(e.point.x, height(e.point.x, e.point.z), e.point.z);
        if (hit > 0.35 && Number.isFinite(p.x + p.y + p.z)) put.wave(p, vel, hit * soft, soft, G);
      }
      for (const q of this.dents ?? []) if (q.deep > 0.03) put.plough(v(q.b).lerp(v(q.bT), 0.5), vel, q.radius, dt / this.dents.length, G, 0.5); // a hip or a knee ploughs through it
      for (const t of play.figure.touch) if (t.on > 0.05 && !t.bare && now) put.plough(v([t.p.x, t.p.y + 0.02, t.p.z]), vel, 0.05 + 0.4 * t.deep, dt, G); // a glove in the snow
      for (const p of pushes) if (p.kind === 3 || p.kind === 4) put.kick(p.a[0], height(p.a[0], p.a[2]), p.a[2], Math.PI - p.turn);
    }
    if (this.rolls?.length) { const { a, radius } = this.rolls[0], { b } = this.rolls.at(-1); if (dt > 0) put.plough(new THREE.Vector3(...b), new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).divideScalar(Math.max(dt, 1 / 120)).clampLength(0, 8), radius, dt, G, 0.12); this.rolls.length = 0; }
    const free = clamp((lit - 0.1) / 0.75, 0, 1), full = clamp((lum(sun.x, sun.y, sun.z) * lit) / (4 * lum(a, b, c)), 0, 1) * free * free * (3 - 2 * free); // how much of the light is the sun's. Under a thin cloud little of it is, however strong what is left: the ground there takes the filled light of shade, and snow thrown without it was grey gravel
    this.fell = !!rag; this.hit = 0; this.blows.length = 0;
    this.o = { dt: flies, time: this.time, at, him: at.clone().setY(at.y + (rag ? 0.1 : 0.8)), shows: play.first ? 0 : this.shows, ground: height(at.x, at.z), lean: [-G.x / G.y, -G.z / G.y], vel, sun: sky.key.toArray(), sunC: [sun.x * s * lit, sun.y * s * lit, sun.z * s * lit], skyC: [a, b, c].map(v => v * (look.filled.value + (s - look.filled.value) * full)), dimC: [a, b, c].map((v, i) => v * look.filled.value * look.tinted.value.getComponent(i) * (1 + look.velvet.value.w * PALE[i])), scale: s, sunny: full, glows: this.glows * (1 - full) + 0.82 * full, near: this.near.mid, wide: this.wide.mid, height, gust: this.gust, pale: look.velvet.value.w, snowing: terrain.snowing?.value ?? 0, night: sky.night, home: powder.home };
    powder.gust = this.gust;
    for (const l of this.layers) l.step?.(e, this.o);
  }
  /** What of all he throws comes from this one thing under his feet. Two skis do the work of one board together: the one that carries more throws more, and where they slide sideways the one behind goes over snow the other has just taken away. */
  #throws(f, feet, vel) {
    if (feet.length < 2) return undefined;
    const all = feet.reduce((n, o) => n + o.press, 0) / feet.length || 1, along = Math.abs(f.T[0] * vel.x + f.T[1] * vel.y + f.T[2] * vel.z), skids = f === this.leads ? 0 : clamp(1.6 - (1.8 * along) / (vel.length() + 1e-3), 0, 1), row = ROWS[f.row];
    return { half: row.half * 0.92, edge: row.waist + 0.4 * row.flare, pieces: 5, share: (1.24 / feet.length) * clamp(f.press / all, 0.1, 2) * (1 - 0.5 * skids), i: f.i };
  }
  /** In the air (src/wing/): close over the snow his wake tears it up behind him; what he touches flies, and where his feet come down. */
  #flown(put, at, vel, G, dt, soft) {
    const { play } = this, { ground } = play, stone = clamp(ground.surface(at.x, at.z, 1), 0, 1), loose = soft * (1 - stone), h = this.#height;
    if (play.flying && play.wing.stage !== 'chute') put.wake(at, vel, at.y - h(at.x, at.z), dt, G, loose);
    for (const e of play.aired) {
      const p = new THREE.Vector3().copy(e.point ?? at); p.y = h(p.x, p.z);
      if (e.type === 'graze') put.plough(p.setY(p.y + (e.part === 'hand' ? 0.02 : -0.06)), vel, e.part === 'hand' || e.part === 'foot' ? 0.14 : 0.3, 0.03, G);
      else if (e.type === 'land') { const hard = clamp(e.into / 7 + e.speed / 20, 0, 1); put.splash(p, 0.24, 0.2 + 0.7 * hard, (0.03 + 0.12 * hard) * loose, vel, null, G); }
      else if (e.type === 'leap' && at.y - p.y < 2) put.kick(p.x, p.y, p.z, Math.atan2(vel.x, -vel.z));
    }
  }
  /** How far the snow under his board stands over the survey: he rides over the mounds one sees, the faster the more of them he goes straight through. The board tips over them too (q: how it lies, turned here). Only what is drawn: the ride itself (src/rider.js) knows nothing of it. */
  carries(at, r, dt, q) {
    const { ground } = this.play, wild = wildAt(ground, at.x, at.z), nose = NOSE.set(0, 0, -1).applyQuaternion(q), v = r.vel.length(), dx = nose.x * 0.55, dz = nose.z * 0.55, on = r.grounded && !r.flip;
    const ahead = on ? 1 / (3 + v / 0.7) : 0, x = at.x + r.vel.x * ahead, z = at.z + r.vel.z * ahead; // it follows half a metre late (k, below), so it looks that far ahead: before, the board hung in the foot of every mound and its trail on a run was a trench a hand deep
    let goal = 0, tip = 0; const feet = glidesOn(r), own = !feet[0].drawn;
    if (own) for (const f of feet) { // each ski lies on the mounds under itself; he stands between them
      const a = f.along, fx = x + f.at.x - r.pos.x, fz = z + f.at.z - r.pos.z, fore = on ? lies(ground, fx + a.x * 0.6, fz + a.z * 0.6, wild) : 0, back = on ? lies(ground, fx - a.x * 0.6, fz - a.z * 0.6, wild) : 0; f.goal = (fore + back) / 2; f.tip = Math.atan((fore - back) / 1.2); f.under = back; f.off = Math.hypot(r.vel.x * ahead - a.x * 0.6, r.vel.z * ahead - a.z * 0.6); goal += f.goal / feet.length; tip += (f.tip * (a.x * nose.x + a.z * nose.z)) / feet.length;
    } else { const mid = on ? lies(ground, x, z, wild) : 0, fore = on ? lies(ground, x + dx, z + dz, wild) : 0, back = on ? lies(ground, x - dx, z - dz, wild) : 0; goal = (mid + fore + back) / 3; tip = Math.atan((fore - back) / 1.1); }
    if (on) { const X = nose.x * LONG, Z = nose.z * LONG, f = marks(under(ground, at.x + X, at.z + Z, FORE), ground, at.x + X, at.z + Z).cut, b = marks(under(ground, at.x - X, at.z - Z, BACK), ground, at.x - X, at.z - Z).cut; this.gives.cut = (f + b) / 2; this.gives.falls = (b - f) / (2 * LONG); }
    const far = !this.carried || this.carried.distanceTo(at) > 4, was = this.raised, k = far ? 1 : 1 - Math.exp(-(r.grounded ? 3 + v / 0.7 : 1.5) * dt), k2 = far ? 1 : 1 - Math.exp(-(r.grounded ? 3 + v / 0.7 : 8) * dt);
    this.carried = (this.carried ?? new THREE.Vector3()).copy(at); this.raised += (goal - this.raised) * k; this.tips += (tip - this.tips) * k2;
    q.multiply(TIP.setFromAxisAngle(ACROSS, this.tips)); this.bumps.step(dt, this.raised, far || !r.grounded, r, ground, this.look.used.value);
    // On a groomed run he is drawn less deep than he feels it: real boards cut one to three centimetres into it in a glide and six in a hard stop. And what a day of riders has left there lies a finger high.
    const firm = on ? clamp(-0.25 + 1.25 * ground.surface(at.x, at.z, 0), 0, 1) : 0, less = (r.sink ?? 0) * 0.4 * firm + 0.008 * firm * this.look.used.value; this.less += (less - this.less) * k2;
    if (own) { this.gone += v * dt; const q = r.grounded ? 1 - Math.exp(-(QUICK + 3 * v) * dt) : 0; for (const f of feet) this.#meets(f, v, v * ahead, far || !on); this.#lay(feet, r, k2, q || k, q || k2, far); }
    return this.raised + this.less;
  }
  /** How high the snow lies where a ski is now (`here`), and how it leans (`lean`). `carries` looks ahead of him; what it saw there is kept until the ski has come so far (reach: metres), so the ground is not asked twice. And a ski with a weight on it is no plank: it bends into a hollow, so the snow under its middle (`under`, which at speed is the point just asked for; `off`: how far beside it) counts more than its ends.
   *  Before, each ski followed the mounds as late as he does himself: over every short hollow of a windy crest it hung in the air, and its track had gaps. */
  #meets(f, v, reach, anew) {
    const seen = (f.seen ??= []), at = this.gone + reach, now = this.gone + v / (QUICK + 3 * v); if (anew) return void ((seen.length = 0), (f.here = f.goal), (f.lean = f.tip));
    while (seen.length && seen.at(-1).at >= at) seen.pop();
    seen.push({ at, high: f.goal, tip: f.tip }); while (seen.length > 2 && seen[1].at <= now) seen.shift();
    const a = seen[0], b = seen[1] ?? a, w = b === a ? 0 : clamp((now - a.at) / (b.at - a.at), 0, 1), high = a.high + (b.high - a.high) * w;
    f.here = high + (f.under - high) * FLEX * Math.max(0, 1 - f.off / 0.4); f.lean = a.tip + (b.tip - a.tip) * w;
  }
  gone = 0; // metres he has glided
  /** How deep each ski lies: `sunk`, metres, and `lies`: how high the middle of its base stands over the survey, `tips`: how much further its nose is up than the slope. The snow is cut by these numbers, so whoever draws the skis takes them too (docs/SPORTS.md).
   *  The one that carries more goes deeper, on a hard run most of all where it stands on its edge: a blade a few centimetres long at each point, not a base a hand wide. */
  #lay(feet, r, k2, quick, lean, far) {
    const { firm, ice, dry, soft } = r.under, all = feet.reduce((n, f) => n + f.press, 0) / feet.length, v = Math.min(r.vel.length() / 4, 1), { cut, falls } = this.gives, shown = Math.max(0, (r.sink ?? 0) - this.less);
    for (const f of feet) {
      const p = all > 0.05 ? clamp(f.press / all, 0, 2) : 1, e = Math.abs(Math.sin(f.edge)), goal = f.up > 0.02 ? 0 : Math.max(0.0025 * firm, shown * (0.6 + 0.4 * p) + firm * (1 - ice) * (1 - dry) * 0.017 * e * p * v);
      f.raised = far || f.raised === undefined ? f.here : f.raised + (f.here - f.raised) * quick; f.tips = (far || f.tilts === undefined ? (f.tilts = f.lean) : (f.tilts += (f.lean - f.tilts) * lean)) + 0.07 * Math.min(soft, 1) * v;
      f.sunk = far || f.sunk === undefined ? goal : f.sunk + (goal - f.sunk) * k2; f.lies = f.raised - f.sunk * (0.1 + 0.9 * cut) + 0.04 * e + f.up; f.tips += 0.9 * f.sunk * falls;
    }
  }
  gives = { cut: 1, falls: 0 }; // how much of the ground under him takes a groove, and how much less of it, a metre, towards his tips
  less = 0; raised = 0; rise = 0; tips = 0; bumps = new Bumps();
  /** The ground as somebody on foot meets it: the survey with the drifts of the wind on it, as it is drawn. */
  onFoot(ground) { return Object.assign(Object.create(ground), { wild: (x, z) => wildAt(ground, x, z), height: (x, z) => ground.height(x, z) + lies(ground, x, z) }); }
  /** He stands again: on the same height as he lay, and from there on over the mounds. */
  stood(x, z) { const { ground } = this.play, y = ground.height(x, z); this.raised = this.lies.height(x, z) - y; (this.carried ??= new THREE.Vector3()).set(x, y, z); }
  /** The ground as a body that falls meets it: the snow one sees, and on a run it gives a little. The drifts are dear to work out (7 us), so they are kept, every 10 cm of the six metres round him. */
  lying(ground) {
    const N = 64, CELL = 0.1, kept = new Float32Array(N * N), who = (this.kept = new Float64Array(N * N).fill(NaN)), at = (i, j) => {
      const o = (j & (N - 1)) * N + (i & (N - 1)), k = i * 4194304 + j;
      if (who[o] !== k) { const x = i * CELL, z = j * CELL, wild = wildAt(ground, x, z); who[o] = k; kept[o] = lies(ground, x, z, wild) - 0.04 * ground.surface(x, z, 0) * (1 - ground.surface(x, z, 1)) * clamp(1 + wild, 0, 1); }
      return kept[o];
    }, over = [0, 0, 0], look = (x, z) => {
      const u = x / CELL, w = z / CELL, i = Math.floor(u), j = Math.floor(w), f = u - i, g = w - j, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      over[0] = (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g; over[1] = ((b - a) * (1 - g) + (d - c) * g) / CELL; over[2] = ((c - a) * (1 - f) + (d - b) * f) / CELL; return over;
    };
    return (this.lies = Object.assign(Object.create(ground), {
      sample(x, z) { const s = ground.sample(x, z); if (Number.isFinite(x + z)) { const [y, gx, gz] = look(x, z); s.y += y; s.gx += gx; s.gz += gz; } return s; },
      height: (x, z) => ground.height(x, z) + (Number.isFinite(x + z) ? look(x, z)[0] : 0),
      top: (x, z) => ground.height(x, z) + look(x, z)[0] + 0.04, // the snow itself
    }));
  }
  /** A ball that rolls from a to b, its middle in the world: it presses its groove and throws a little snow. */
  roll(a, b, radius) {
    if (![...a, ...b, radius].every(Number.isFinite)) return;
    this.steps.push({ kind: 2, a, b, radius, much: 0.5 });
    (this.way ??= []).push({ a, b, radius }); if (this.way.length > 90) this.way.shift();
    (this.rolls ??= []).push({ a, b, radius });
  }
  /** Something pressed or dug into the snow: a hollow r wide and deep metres deep, along (ax, az). y: height of the snow. */
  hollow(x, y, z, { ax = 0, az = 0, r = 0.09, depth = 0 }) {
    if (depth < 0.004 || !Number.isFinite(x + y + z + ax + az + r + depth)) return;
    const radius = Math.max((r * r + depth * depth) / (2 * depth), r); // part of a ball of this size
    this.steps.push({ kind: 2, a: [x, y - depth + radius, z], b: [x + ax, y - depth + radius, z + az], radius: Math.min(radius, 0.6) });
  }
  /** A boot that comes down. y: how high its sole ends up. */
  boot(x, y, z, turn, left) { this.steps.push({ kind: left ? 4 : 3, a: [x, y, z], b: [x, y, z], turn });
    // He walks in the groove of the ball he pushes: it comes last, so it stays one groove, and his prints stand beside it.
    const near = this.way?.filter(r => Math.hypot(r.b[0] - x, r.b[2] - z) < 0.34 + r.radius);
    if (near?.length > 1) for (const [i, j] of [[0, near.length >> 1], [near.length >> 1, near.length - 1]]) this.steps.push({ kind: 2, a: near[i].a, b: near[j].b, radius: near[j].radius, much: 0 });
  }
  /** What flies, once the picture and its depth are finished: all layers into one picture that is laid over it.
      on: where it goes and what it is made of, when that is not the whole of it over the game's own picture (src/vr/once.js): `picture`, `layers` (which of them), `light` and `deep` (of another picture), `glare` (with the light that spills over). */
  air(on = this) {
    if (!this.o) return;
    const { cam, renderer, device, view: scene } = this, has = t => renderer.backend.get(t).texture, whole = on === this, light = on.light ?? ((whole || on.glare) && !this.film && this.aa.getTextureNode && has(this.aa.getTextureNode().value));
    const size = renderer.getDrawingBufferSize((this.size2 ??= new THREE.Vector2())).multiplyScalar(this.share).round(), w = Math.max(8, size.x), h = Math.max(8, size.y), m = cam.matrixWorld.elements, P = cam.projectionMatrix.elements, tanY = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
    const flying = this.layers.filter(l => l.flies && (whole || on.layers(l))), depth = on.deep ? on.deep(w, h) : has(scene.deep ?? scene.renderTarget.depthTexture); if (!depth) return;
    const e = device.createCommandEncoder(),
      eye = { eye: cam.position, right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], tanX: tanY * cam.aspect, tanY, w, h, depth, P10: P[10], P14: P[14], mark: has(scene.renderTarget.textures[0]), shutter: this.shutter.value };
    // Off-centre lenses. The flying layers project by taking a dot product with each row.
    if (cam.pictureTime != null) eye.pictureTime = cam.pictureTime;
    if (cam.shiftX || cam.shiftY) for (let i = 0; i < 3; i++) {
      eye.right[i] += eye.back[i] * eye.tanX * cam.shiftX;
      eye.up[i] += eye.back[i] * eye.tanY * cam.shiftY;
    }
    let some = []; // what is to be seen from here: from high up there may be nothing, and then no empty picture is drawn
    if (flying.length) {
      const pass = e.beginComputePass({ label: 'air seen' });
      some = flying.filter(l => l.seen?.(pass, this.o, eye) !== false);
      pass.end();
    }
    if (some.length) {
      if (on.drawn?.width !== w || on.drawn?.height !== h) {
        on.drawn?.destroy(); on.close?.destroy();
        const t = format => device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
        on.drawn = t('rgba16float'); on.close = t('depth32float');
      }
      const r = e.beginRenderPass({ label: 'air drawn', colorAttachments: [{ view: on.drawn.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: on.close.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 0 } });
      for (const l of some) l.paint?.(r, this.o, eye);
      r.end();
    }
    if (light) this.glare.step(e, { light, flying: some.length ? on.drawn : null, sunColor: this.look.sunColor.value, o: this.o, view: eye, sun: (this.clear?.() ?? 1) * this.disc.value, night: this.night.value });
    device.queue.submit([e.finish()]);
    const now = some.length ? on.drawn : null;
    if (on.shown !== now) { on.shown = now; on.picture.value = now ? new THREE.ExternalTexture(now) : (this.blank ??= new THREE.ExternalTexture(this.none)); }
  }
  get bytes() { return this.near.bytes + (this.mid?.bytes ?? 0) + this.wide.bytes + this.vast.bytes + this.glare.bytes + this.layers.reduce((n, l) => n + (l.bytes ?? 0), 0); }
}
