import * as THREE from 'three/webgpu';
import { Fn, wgslFn, instancedArray, instanceIndex, int, ivec2, vec2, uniform, texture, sampler, float } from 'three/tsl';
import { RideSnow } from './ride.js';
import { MAP, TEXEL, SPAN, AIR, PUFF } from './ride.wgsl.js';
import { lightNew } from '../snowlight/on.js';
import { BOARD } from '../motion/skeleton.js';
// The snow in the game while he rides free. The mountain gives the ground, the rider's own board does the cutting, the game's ground
// asks here how deep the snow is cut and how it leans, and what flies is laid over the finished picture.
const   ZERO = 2400, // metres above the sea that count as 0, so that small numbers stay exact
  MOST = 24, // steps in one picture
  RIM = MAP < 2048 ? 8 : 20, // metres from him where the coarse far trail begins to take over
  clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  mix = (a, b, t) => a + (b - a) * t;
// How the snow here differs from untouched snow (first number), how that leans (second and third), and how broken it is.
const look = wgslFn(`fn newSnow(p: vec2<f32>, t: texture_2d<f32>, s: sampler, dx: vec2<f32>, dy: vec2<f32>, mid: vec3<f32>) -> vec4<f32> {
  let e = max(abs(p.x - mid.x), abs(p.y - mid.y)); let k = mid.z * (1.0 - smoothstep(${RIM}.0, ${RIM + 3}.0, e)); if (k <= 0.0) { return vec4<f32>(0.0); }
  let v = textureSampleGrad(t, s, p / ${SPAN.toFixed(1)}, dx / ${SPAN.toFixed(1)}, dy / ${SPAN.toFixed(1)}); return k * vec4<f32>(v.w, v.xyz); }`);
const shade = wgslFn(`fn newShade(p: vec2<f32>, t: texture_2d<f32>, s: sampler, dx: vec2<f32>, dy: vec2<f32>, mid: vec3<f32>, dust: texture_2d<f32>, air: vec3<f32>) -> vec2<f32> {
  let e = max(abs(p.x - mid.x), abs(p.y - mid.y)); let k = mid.z * (1.0 - smoothstep(${RIM}.0, ${RIM + 3}.0, e)); if (k <= 0.0) { return vec2<f32>(1.0); }
  let v = textureSampleGrad(t, s, p / ${SPAN.toFixed(1)}, dx / ${SPAN.toFixed(1)}, dy / ${SPAN.toFixed(1)}).xy; 
  let o = abs(p - air.xy); let cloud = select(0.0, textureSampleLevel(dust, s, p / ${(AIR[0] * PUFF).toFixed(5)}, 0.0).x * air.z, max(o.x, o.y) < ${((AIR[0] * PUFF) / 2 - 0.2).toFixed(2)}); // the shadow of the powder in the air
  return mix(vec2<f32>(1.0), vec2<f32>(pow(v.x, 1.9) * (0.2 + 0.8 * exp(-cloud * 1.3)) * (0.5 + 0.5 * v.y), pow(v.y, 1.6) * (0.75 + 0.25 * exp(-cloud))), k); }`);
const foreign = t => Object.assign(new THREE.ExternalTexture(t), { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); // "nearest": brings no sampler of its own, see terrain-view.js
export class GameSnow {
  airy = uniform(new THREE.Vector3()); // middle of the dust, and how strong it is
  mid = uniform(new THREE.Vector3()); // middle of the maps, and 1 once they are filled
  thick = 2.2; // how much a given dust hides
  sunny = 1.8; // how bright the lit side is
  burst = 1.05; // how much of a push goes up (see ride.js)
  up = 2.4; // how much more a landing throws up
  kick = 1.4; // how hard a landing throws the snow out to the sides
  throwAhead = 1; // how much a sideways slide throws ahead of the board
  clear = 0.95; // how much thinner the cloud is between the camera and him
  own = 1.8; // how much higher it flies while he looks through his own eyes: from up there the low part of it is under the picture
  behind = 1.5; // how much of the sky's light its own shaded side keeps while the sun is out
  top = 16; // metres per second; no push throws snow faster
  much = 13; // dust that flying snow sheds (75 in the box, where the snow is deeper)
  hard = 0.8; // how much of that is left on a groomed run
  slide = 0.4; // and in a hard stop, where he would vanish in his own cloud
  landing = 0.45; // how much of it a landing makes: its snow flies in torn pieces, and in a thick fog he would vanish
  dark = 1; // how much more the shaded side of the cloud darkens than in the box
  rim = uniform(RIM); // in a film the drawn trail ends sooner
  farther = 1.3; // how much deeper the far trail lies than in the old snow
  filled = false; // the maps hold something
  on = false; // he rides, and this snow makes his track
  left = 0;
  share = 1; // of the screen's points that the flying snow is drawn with
  idle = 99;
  constructor(renderer) {
    this.renderer = renderer;
    const { backend } = renderer, device = backend.device;
    this.device = device;
    this.base = instancedArray(MAP * MAP, 'float');
    backend.createStorageAttribute(this.base.value);
    this.base.value.array = new Float32Array(0); // the graphics chip has its own now
    const snow = (this.snow = new RideSnow(device, 'rgba16float', { base: backend.get(this.base.value).buffer }));
    Object.assign(snow, { rise0: ZERO, ahead: 0, over: 1.8, clear: 0.72, press: 1.1 });
    this.shape = texture(foreign(snow.Q));
    this.light = texture(foreign(snow.Lit));
    this.dust = texture(foreign(snow.Cast));
    snow.flying();
    globalThis.newSnow = this;
    const none = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
    this.picture = texture(new THREE.ExternalTexture(none));
    this.none = none;
  }
  // ---- for the game's ground (src/terrain-view.js)
  dent(p, by) { return look({ p, t: this.shape, s: sampler(by), dx: vec2(0.05, 0), dy: vec2(0, 0.05), mid: this.mid }).x; }
  cut(p, dx, dy, by) { return look({ p, t: this.shape, s: sampler(by), dx, dy, mid: this.mid }); }
  shade(p, dx, dy, by) { return shade({ p, t: this.light, s: sampler(by), dx, dy, mid: this.mid, dust: this.dust, air: this.airy }); }
  // ----
  /** Everything it needs from the game. */
  join(o) {
    Object.assign(this, o);
    const corner = (this.corner = uniform(new THREE.Vector2())), wide = (this.wide = uniform(64, 'int')),
      write = n => Fn(() => { const i = int(instanceIndex), c = ivec2(corner).add(ivec2(i.mod(wide), i.div(wide))).toVar(), p = vec2(c).add(0.5).mul(TEXEL); this.base.element(c.x.bitAnd(MAP - 1).add(c.y.bitAnd(MAP - 1).mul(MAP))).assign(this.terrain.groundAt(p).sub(float(ZERO))); })().compute(n);
    this.strip = write(64 * MAP); this.whole = write(MAP * MAP);
    this.snow.ground = strips => {
      for (const [x, z, w, h] of strips) {
        if (w === MAP && h === MAP) { corner.value.set(x, z); wide.value = MAP; this.renderer.compute(this.whole); }
        else for (let k = 0; k < Math.min(w, h) / 64; k++) { corner.value.set(x + (w < h ? 64 * k : 0), z + (w < h ? 0 : 64 * k)); wide.value = w < h ? 64 : MAP; this.renderer.compute(this.strip); }
      }
    };
  }
  /** He lands: for a moment the board pushes the snow out harder. impact in metres per second. */
  land(impact) { this.hit = Math.max(this.hit, clamp((impact - 1.5) / 5, 0, 1.6)); }
  hit = 0;
  hangs = 0; // the same, for as long as what it threw is in the air
  /** Time that has passed since the last picture. */
  pass(dt) { this.left += dt; }
  #now() {
    const { p, q } = this.play.figure.world[BOARD], v = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q);
    return { at: p.clone(), q: q.clone(), T: v(0, 0, -1), S: v(1, 0, 0), N: v(0, 1, 0) };
  }
  /** Once a picture, before the ground is drawn. */
  step() {
    const { play, snow, sky } = this, r = play.rider, film = r.sink == null; this.rim.value = film ? 16 : RIM; this.mid.value.z = film ? 0 : +this.filled; const pace = r.vel.length() * 3.6, HZ = (snow.hz = this.rate ?? ((pace > 24 && pace < 85) || !this.on ? 480 : 720)); let steps = Math.min(Math.floor(this.left * HZ), MOST); const dt = steps / HZ; // small cells and very high speed need finer steps
    this.left = Math.min(this.left - dt, 1 / HZ);
    const s = play.strapping, before = this.on; // strapping in, the board first comes down out of his hand
    this.on = r.sink != null && !play.walking && !play.ride && !play.falling && !(s && !s.out && s.t < 0.5);
    if (!this.on && !this.last) return void (this.flies = false);
    const now = this.on ? this.#now() : this.last, from = this.last;
    if (!Number.isFinite(now.at.x + now.at.y + now.at.z + now.q.x + now.q.w)) return void (this.flies = false); // a place that is no number keeps the graphics chip counting for ever, and the whole computer waits with it
    if (this.on && !before && from?.at.distanceTo(now.at) <= 4) this.last = now; // back on the snow near the place where he left it: the way in between was no push through it
    // He is off the board, or stands still: once the last snow has come down there is nothing to work out.
    const stirs = this.on && (!from || pace > 1 || from.at.distanceTo(now.at) > 0.002 || Math.abs(from.q.dot(now.q)) < 0.99999);
    this.idle = stirs ? 0 : this.idle + dt;
    const asleep = this.idle > 5;
    if (!from || from.at.distanceTo(now.at) > 4) { snow.start(now.at.x, now.at.z, now.at.y); this.was = now; this.last = now; }
    const was = this.last;
    this.last = now;
    const V = steps ? now.at.clone().sub(was.at).divideScalar(dt) : new THREE.Vector3(), turn = steps ? 2 * new THREE.Vector3().copy(now.q.clone().multiply(was.q.clone().conjugate())).dot(now.N) / dt * Math.sign(now.q.dot(was.q) || 1) : 0;
    const today = play.ground.snow?.at(now.at.x, now.at.z), way = play.ground.ways?.(now.at.x, now.at.z) ?? 0, tar = today ? today.bare > 0.5 : way === 2, ice = today ? today.ice : 0, firm = (way ? 1 : play.ground.surface(now.at.x, now.at.z, 0)) * (today ? 1 - today.fresh : 1), speed = V.length();
    snow.soft = mix(0.34, 0.1, firm) * (1 - 0.6 * ice); if (s) this.tread = true; else if (pace > 14 || play.falling) this.tread = false; snow.deep = (tar ? 0.02 : mix(0.24, 0.1, firm) * (1 - 0.8 * ice)) * (this.tread ? 0.35 : 1) /* he turns the board under him as he sets off: it stands on the snow and swings over it, a whole shovelful pushed into a heap is not what happens */; const hit = this.hit; this.hit *= Math.exp(-dt * 5); this.hangs = Math.max(this.hangs * Math.exp(-dt * 1.6), hit); snow.dust = tar ? 0 : this.much * mix(1, this.hard, firm) * (1 - 0.6 * ice) * mix(1, this.slide, clamp(Math.max(r.skid, Math.abs(Math.sin(r.slip))) * 1.4, 0, 1)) * mix(1, this.landing * (play.first ? 1 : 0.5), Math.min(2.5 * this.hangs, 1)); snow.dark = this.dark * (lightNew ? 0.65 : 1); snow.thick = this.thick * clamp(5 - this.idle, 0, 1); snow.burst = this.burst * (play.first ? this.own : 1) * (1 + this.up * hit); snow.top = this.top; snow.kick = this.kick * hit; snow.fling = this.throwAhead; snow.margin = 0.17 + 0.22 * Math.min(hit, 1); snow.deep *= 1 + 0.7 * Math.min(hit, 1);
    snow.inside = play.first ? 1 : 0; snow.clear = play.first ? 0 : this.clear;
    const kmh = speed * (r.skid > 0.5 ? 1.5 : 1);
    snow.cell = !this.on ? Math.max(snow.cell, 0.05) : kmh < 3 ? 0.025 : kmh < 21 ? 0.05 : 0.1;
    // the sun moves: old patches get their light anew, a few at a time
    const sun = sky.key.toArray();
    if (!this.sun || (snow.old ?? 0) <= 0) { if (this.sun && this.sun[0] * sun[0] + this.sun[1] * sun[1] + this.sun[2] * sun[2] < 0.99985) snow.old = 1024; this.sun = sun; }
    this.flies = !asleep;
    if (asleep && !(snow.old > 0)) return;
    if (asleep) steps = 0;
    const v3 = a => [a.x, a.y, a.z], off = !this.on || !r.grounded, base = 0.012, e = this.device.createCommandEncoder();
    snow.run(e, steps, i => { const k = steps ? (i + 1) / steps : 1, l = (a, b) => a.clone().lerp(b, k), N = l(was.N, now.N).normalize(), T = l(was.T, now.T).normalize(), S = T.clone().cross(N).normalize(); return (this.board = { at: v3(l(was.at, now.at).addScaledVector(N, -base)), T: v3(T), S: v3(S), N: v3(N), V: v3(V), turn, off, lean: r.normal.dot(S) }); }, sun);
    this.device.queue.submit([e.finish()]);
    this.mid.value.set(now.at.x, now.at.z, 1); this.filled = true;
    this.airy.value.set(snow.sky[0] + snow.home[0], snow.sky[2] + snow.home[1], snow.thick);
  }
  /** What flies, once the game knows how deep its picture is. */
  air() {
    if (!this.flies || !this.board) { if (this.shown) { this.picture.value = this.blank ??= new THREE.ExternalTexture(this.none); this.shown = null; } return; }
    const { cam, view, terrain, renderer, snow } = this, depth = renderer.backend.get(view.deep ?? view.renderTarget.depthTexture).texture; if (!depth) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(this.share).round(), m = cam.matrixWorld.elements, P = cam.projectionMatrix.elements, tanY = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom, onHim = this.lit() * 1.957, c = terrain.sunColor.value, a = terrain.ambient.value;
    snow.sunC = [c.r, c.g, c.b].map(v => mix(v, 0.3 * c.r + 0.52 * c.g + 0.18 * c.b, lightNew ? this.round : 0.55) * onHim * this.sunny); // Light goes round so often between the grains that a cloud in shade is nearly white, never blue smoke.
    const grey = 0.3 * a.r + 0.52 * a.g + 0.18 * a.b, sky = mix(this.shady, this.glow, Math.min(this.lit() * 4, 1)); // even a quarter of the sun is much brighter than the sky
    snow.skyC = [a.r, a.g, a.b].map((v, i) => mix(v, grey * [0.98, 1, 1.08][i], 0.65) * 1.957 * sky);
    if (lightNew) {
      snow.shutter = 1 / 2600; // in bright sun a camera opens for so short a time that every crumb stands still; drawn out they are fur
      snow.sunC = snow.sunC.map(v => v * 0.8); // as bright as the sunlit snow beside it, not brighter
      // The same light the snow on the ground has in the shade, a little more of it because a cloud sees the whole sky, and whiter: light goes round between the grains.
      const s = [c.r, c.g, c.b], w = 0.3 * c.r + 0.5 * c.g + 0.2 * c.b, ground = [a.r, a.g, a.b].map((v, i) => mix(s[i], [0.58, 0.92, 1.4][i] * w, 0.94) * terrain.glowBack.value * 0.75 + v), all = 0.3 * ground[0] + 0.52 * ground[1] + 0.18 * ground[2];
      snow.skyC = ground.map((v, i) => mix(v, all * this.pale[i], 0.8) * mix(this.inShade, this.inShade * this.behind, Math.min(this.lit() * 4, 1)));
    }
    const e = this.device.createCommandEncoder(), t = snow.air2(e, { eye: cam.position.toArray(), right: [m[0], m[1], m[2]], up: [m[4], m[5], m[6]], back: [m[8], m[9], m[10]], w: size.x, h: size.y, tanY }, this.sun, this.board, depth, [P[10], P[14]]);
    this.device.queue.submit([e.finish()]);
    if (this.shown !== t) { this.shown = t; this.picture.value = new THREE.ExternalTexture(t); }
  }
  round = 0.3; // how far the light of the sun loses its warmth between the grains: the eye of the camera is set to sunlit snow, so more of it turned the cloud baby blue
  pale = [0.95, 1, 1.09];
  inShade = 2.2; // ?light=new: 1.79 is the brightness of shaded ground
  shady = 1.35; // the same when he rides in shade
  glow = 0.7; // light of the sky on it
}
