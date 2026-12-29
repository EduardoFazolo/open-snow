import { pellets, crystals } from './replay/snow-pellets.js';
import { CloseSnow, closeMap, refine, patch, snap, span } from './replay/snow-close.js';
import { Traces } from './snow/traces.js';
import { SnowHistory, snowMap, fitted, closeSpan, midSpan, wideSpan } from './replay/snow-history.js';
import { everyday } from './snow/everyday.js';
import * as THREE from 'three/webgpu';
import { If, float, max, mix, smoothstep, texture, vec3, wgslFn as plain } from 'three/tsl';
import { uniform } from './shared.js';
import { glow } from './snow/glow.js';
import { chop, lumpMap } from './snow/chop.js';
import { lightNew } from './snowlight/on.js';
const wgslFn = (code, ...more) => plain(fitted(code), ...more);

const calm = { tracked: 0, lumps: 0, scraped: 0, fresh: 0 };
// Films without a recorded surface get a simple estimate from opening time.
// A clock or weather system can override each part with terrain.snowDay.set().
export function filmSnow(hour, much = 1) {
  const ridden = much * THREE.MathUtils.smoothstep(hour, 8.5, 14);
  return { tracked: ridden, lumps: ridden, scraped: 0.8 * ridden, fresh: 0 };
}

// A brush of crushed clods, sampled in each rider’s own coordinates.
// The large and small fragments leave the blade together.
function clods() {
  const n = 1024,
    h = new Float32Array(n * n);
  let seed = 312937;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296;
  const at = (x, y) => (y & (n - 1)) * n + (x & (n - 1));
  // A 4 m square. Scatter children about each parent, leaving gaps between
  // groups. Keep the top envelope rather than adding overlapping heights.
  for (let i = 0; i < 1750; i++) {
    const cx = rand() * n,
      cy = rand() * n;
    const size = 2.6 + 19 * rand() ** 2.59;
    const count = 4 + size * 1.8;
    for (let child = 0; child < count; child++) {
      const reach = child ? size * 3.6 * rand() : 0;
      const a = rand() * 6.283;
      const x = cx + Math.cos(a) * reach,
        y = cy + Math.sin(a) * reach;
      const r = child ? 1.25 + size * 0.66 * rand() ** 3 : size;
      const k = 1 + rand() * 1.2;
      const c = Math.cos(a) / r,
        s = Math.sin(a) / r;
      const peak = r * (0.022 + 0.03 * rand());
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        for (let l = Math.floor(x - r); l <= x + r; l++) {
          const u = (l - x) * c + (j - y) * s,
            v = ((j - y) * c - (l - x) * s) * k;
          // A flatter, fractured face with a steeper broken side.
          const q = 1 - Math.max(u * u + v * v, (u * 0.87 + v * 0.69) ** 2, 0.74 * v - 0.88 * u);
          if (q > 0) h[at(l, j)] = Math.max(h[at(l, j)], peak * q * (1.85 - 0.85 * q));
        }
      }
    }
  }
  // Independent smooth fields for blade chatter and bank thickness. Both
  // travel with the stroke, so every window paints the same broken edge.
  const data = new Uint8ClampedArray(h.length * 4);
  for (let i = 0; i < h.length; i++) data[4 * i] = h[i] * 255;
  for (const [channel, cell] of [
    [1, 8],
    [2, 32],
    [3, 128],
  ]) {
    const w = n / cell;
    const grid = Float32Array.from({ length: w * w }, () => rand() * 255);
    const value = (x, y) => grid[(y % w) * w + (x % w)],
      soft = t => t * t * t * (t * (6 * t - 15) + 10); // joined by straight lines, a lip of snow 5 m wide breaks into flat squares with hard creases
    for (let j = 0; j < n; j++) {
      const y = Math.floor(j / cell),
        v = soft(j / cell - y);
      for (let i = 0; i < n; i++) {
        const x = Math.floor(i / cell),
          u = soft(i / cell - x);
        data[4 * (j * n + i) + channel] =
          (1 - v) * ((1 - u) * value(x, y) + u * value(x + 1, y)) + v * ((1 - u) * value(x, y + 1) + u * value(x + 1, y + 1));
      }
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), n, n);
  return Object.assign(t, {
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    needsUpdate: true,
  });
}

export class SnowDay {
  state = { ...calm };
  detail = uniform(new THREE.Vector3());
  life = uniform(0); // relief on the slopes beside the runs (src/snow/slopes.js); the films keep theirs as it was measured
  used = uniform(0); // how many have been down today, 0..1: groomers' ribs are fresh and clean, or gone
  chopped = uniform(0);
  filmed = uniform(0); // 1 while any film runs, from outside too: with ?light=new its snow keeps the light it was measured in
  film = uniform(0); // 1 while a film is seen through its own camera, half a metre to two above the snow: that is how its snow was measured. Everybody else sees soft tracks
  closeArgs() {
    return { detail: this.detail, chunks: this.chunks };
  }
  amount = uniform(new THREE.Vector4(0, 0, 0, 0));
  bed = texture(new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1));
  constructor(terrain) {
    this.terrain = terrain;
    this.bed.value.needsUpdate = true;
  }
  /** Two looks of the ground: everyday and ridden. make(ridden) builds one, put(look) wears it. The ridden one is built only once, on the
      first ridden day, and the everyday one is never touched. */
  looks(make, put) {
    Object.assign(this, { make, put }); // tools/feel/snowcost.mjs builds its own
    const plain = make(false);
    let ridden;
    this.switchSurface = busy => put(busy ? (ridden ??= make(true)) : plain);
    put(plain);
    return plain;
  }
  /** firm: how firmly cars and boots have pressed it (src/snow/street.js): there are no old ski tracks and no lumps on it. */
  apply(normal, surface, p, dpx, dpy, cut, bare, crumb, ss, slope, eye, firm = float(0)) {
    const shut = max(bare, firm);
    const changed = overlay({
      p,
      dpx,
      dpy,
      cut,
      bare: shut,
      ...this.closeArgs(),
      eye,
      calm: this.film.oneMinus(),
      ...(lightNew ? { own: this.filmed.oneMinus() } : {}),
      iceMap: this.ice,
      sun: this.terrain.sunDir,
      n: normal,
      slope,
      groomed: surface.y,
      day: this.amount,
      center: this.terrain.focus,
      bed: this.near,
      middle: this.middle,
      distant: this.far,
      crumb,
      ss,
    }).toVar();
    const lumps = (this.lumps = chop({ p, dpx, dpy, eye: this.terrain.focus, groomed: surface.y, day: this.amount, bare: shut, cut: cut.x, slope, sun: this.terrain.sunDir, wide: this.far, middle: this.middle, close: this.near, crumb, map: texture(lumpMap), ss, much: this.chopped, ...(lightNew ? { view: eye } : {}) }).toVar()),
      up = vec3(lumps.x, 0, lumps.y);
    this.glow(normal, slope, bare, changed.xyz.sub(up).add(slope.mul(slope.dot(up))).normalize(), changed.xyz);
    surface.z.mulAssign(changed.w);
    this.tone = changed.w;
  }
  /** Snow lets light through, so what turns away from the sun is never as dark as its slope says. */
  glow(normal, slope, bare, loose = normal, still = normal) {
    if (lightNew) {
      normal.assign(loose);
      If(this.filmed.greaterThan(0), () => void normal.assign(mix(glow({ n: loose, slope, sun: this.terrain.sunDir, bare }), still, this.film)));
    } else normal.assign(mix(glow({ n: loose, slope, sun: this.terrain.sunDir, bare }), still, this.film));
  }
  /** Where the sun does not reach, loose and packed snow are nearly the same white: the light shows the relief, the snow itself is not painted. */
  pale(surface, lit) {
    const keep = this.film.max(lit).mul(0.7).add(0.3);
    if (!this.tone) return surface.z;
    // Dark grooves come from the light alone; what is painted into them only stays in the films.
    const paint = this.tone.sub(1).mul(keep),
      everyday = paint.max(0).add(paint.min(0).mul(0.45));
    return surface.z.mul(mix(everyday, paint, this.film).add(1)).div(this.tone.max(0.2));
  }
  // In shallow grooves some of the light comes from the bright snow
  // across the cut. The open sky alone makes these hollows too blue.
  /** sunHere: how much of the sun gets past the mountains to this spot. Sunlit snow throws warm light on its neighbours, but only where there is sun at all. */
  bounce(light, n, slope, groomed, sun, dist, bare, sunHere) {
    return snowBounce({ here: mix(smoothstep(0.02, 0.4, sunHere), 1, this.film).mul(lightNew ? this.filmed : 1), light, n, slope, groomed, sun, dist, bare, amount: this.amount });
  }
  // Light scattered back from loose snow softens the rider’s shadow.
  occlusion(caster, groomed) {
    return caster.mul(groomed.mul(this.amount.y).mul(this.amount.w.oneMinus()).mul(0.19).oneMinus());
  }
  shadow(p, slope, px, groomed, sun, ss) {
    return snowShadow({
      old: lightNew ? this.filmed : 1,
      ...this.closeArgs(),
      p,
      slope,
      px,
      groomed,
      sun,
      amount: this.amount,
      bed: this.near,
      ss,
      focus: this.terrain.focus,
    });
  }
  /** Free riding: the snow of this hour. New tracks may only appear when nobody sees it happen, after a jump in place or in time. */
  live(p) {
    const hour = this.clock.hour,
      last = (this.shown ??= { hour: 99, x: 1e9, z: 1e9 }),
      cut = Math.hypot(p.x - last.x, p.z - last.z) > 80,
      off = Math.abs(hour - last.hour);
    last.x = p.x;
    last.z = p.z;
    this.calm = this.lastHour === hour || Math.abs(this.lastHour - hour) < 0.001 ? (this.calm ?? 0) + 1 : 0;
    this.lastHour = hour;
    if (!(off > 0.5 && this.calm > 12) && !(cut && off > 0.02) && last.hour !== 99) return;
    last.hour = hour;
    this.set(everyday(hour));
  }
  /** Tab: he goes back to a place he has just left. The tracks there are the ones he saw, nothing is laid anew (that took 0.3 s). */
  back({ x, z }) {
    if (this.shown) Object.assign(this.shown, { x, z });
  }
  follow(p, gently) {
    if (this.clock && !this.player) this.live(p);
    this.outside();
    if (!this.busy && !this.under && !this.terrain.wobble) return this.whose(); // with the snow of wobble-fx they are also the pictures of his own trail, and he may be the first today
    const first = !this.history;
    this.history ??= new SnowHistory(
      this.renderer,
      this.ground,
      this.lanes,
      this.bed.value,
      this.near.value,
      this.middle.value,
      this.far.value,
      this.lifts,
      this.terrain.wobble && { ...this.terrain.wobble.old, lumps: lumpMap },
    );
    if (first && this.terrain.wobble && this.resort) this.history.paths.traces = new Traces(this.ground, { masts: this.resort.masts, boxes: this.resort.boxes, ...this.resort.props?.rule });
    if (first) this.terrain.wobble?.ridden(this.history, ...[this.near, this.middle, this.far].map(t => this.renderer.backend.get(t.value).texture));
    const fences = this.history.paths.setFences(this.player?.ride.props?.things),
      crowd = this.history.paths.crowd(this.player?.ride.film ? null : this.traffic, this.state.tracked);
    const quiet = this.player?.ride.film ? 0 : 1;
    if (fences || crowd || quiet !== this.history.calm) {
      this.history.calm = quiet;
      this.history.again();
    }
    this.whose();
    if (this.history.own?.fresh()) this.history.again(); // the picture of the lumps has come in
    this.history.follow(p, this.state, gently);
    if (this.terrain.wobble) return; // the snow of wobble-fx does the rest (src/wobble/field.js)
    const eye = this.cam.position;
    const clearance = eye.y - this.ground.height(eye.x, eye.z);
    const weight = this.player ? 1 - THREE.MathUtils.smoothstep(clearance, 0.77, 1.08) : 0; // the last centimetres are for the films: he lies in them
    refine(this.terrain, weight > 0);
    this.chopped.value = this.film.value ? 0 : this.life.value;
    if (this.pieces && !weight) this.pieces.mesh.removeFromParent();
    const detail = this.detail.value.set(snap(eye.x), snap(eye.z), weight);
    if (weight > 0) {
      this.pieces ??= pellets(this);
      if (!this.pieces.mesh.parent) this.terrain.sheet.parent.add(this.pieces.mesh);
      this.close ??= new CloseSnow(this.renderer, this.near.value, this.bed.value, this.chunks.value, this.pieces.data);
      this.close.draw(detail, this.state, this.player, this.terrain.sunDir.value);
    }
  }
  /** How far new snow has filled the tracks of earlier riders, in steps of a tenth: each step lays them down anew. */
  bury(state) {
    const x = state ? 1 - Math.exp(-Math.max(state.onSlopes - 0.002, 0) / 0.034) : 0, step = Math.round(x * x * 10) / 10;
    if (!this.history || step === (this.history.buried ?? 0)) return;
    this.history.buried = step;
    this.history.again();
  }
  /** Does he ride himself, or is it a film? */
  whose() {
    this.filmed.value = this.player?.ride.film ? 1 : 0;
    this.film.value = this.player?.ride.film && this.player.game.play.first ? 1 : 0;
    this.life.value = (this.terrain.wobble ? this.filmed.value : this.clock || this.player) && !this.film.value ? 1 : 0; // only a film seen through its own helmet camera keeps the hard, busy snow that lens drew
  }
  /** A film is as cut up as its helmet camera drew it. Seen from outside, from higher up and with softer eyes, the same tracks would be a weave: half of them stay. */
  outside() {
    const film = this.player?.ride.film ? this.player : null,
      out = !!film && !this.player.game.play.first;
    if (this.seen?.film === film && this.seen.out === out) return;
    const own = this.seen?.film === film ? this.seen.own : { ...this.state };
    this.seen = { film, out, own };
    if (film) this.set(out ? { ...own, tracked: own.tracked * 0.5, lumps: own.lumps * 0.6 } : own);
  }
  set(values) {
    const next = { ...this.state };
    const parts = Object.keys(calm).map(key => {
      if (Number.isFinite(values[key])) next[key] = THREE.MathUtils.clamp(values[key], 0, 1);
      return next[key];
    });
    if (parts.every((v, i) => v === this.amount.value.getComponent(i))) return;
    this.state = next;
    this.amount.value.fromArray(parts);
    this.used.value = next.tracked;
    const ridden = next.fresh < 1 && next.tracked > 0, busy = !this.terrain.wobble && ridden;
    this.busy = busy;
    this.under = !busy && ridden; // the tracks of earlier riders lie in the snow of wobble-fx as true shape: only their maps are needed, not this paint
    if (!busy) {
      refine(this.terrain, false);
      this.pieces?.mesh.removeFromParent();
    }
    if (ridden) this.#maps();
    if (ridden && this.history && parts.slice(0, 3).some((v, i) => v !== this.painted[i])) {
      this.history.levels.forEach(level => (level.x = null));
      if (this.history.own) this.history.own.stale = true;
    }
    if (ridden) this.painted = parts;
    this.switchSurface?.(busy);
  }
  /** The maps of a ridden day, made once, when something first asks for them. */
  #maps() {
    if (this.near) return this;
    this.bed.value = clods();
    this.chunks = texture(closeMap());
    this.ice = texture(crystals());
    this.near = texture(snowMap());
    this.middle = texture(snowMap());
    this.far = texture(snowMap());
    return this;
  }
  /** Their pictures of the tracks, for whoever draws them another way (src/wobble/look.js). */
  get old() { const { near, middle, far } = this.#maps(); return { o1: near, o2: middle, o3: far }; }
  height(p, radius, ctl, u, ss) {
    this.#maps(); // the snow in his hands may ask before the first ridden hour, or after a start whose rehearsal broke off: without them its program is broken for good
    return raised({
      ...this.closeArgs(),
      p,
      radius,
      ss,
      ctl: texture(ctl),
      uv: u,
      amount: this.amount,
      bed: this.near,
      middle: this.middle,
    });
  }
}

// The 1.56 cm grid halves its spacing near a low eye. Filter the displacement towards
// the rim, so the same point has the same height on both sides of each join.
const raised =
  wgslFn(`fn raised(detail:vec3f, chunks:texture_2d<f32>,p: vec2<f32>, ctl: texture_2d<f32>, uv: vec2<f32>, amount: vec4<f32>, bed: texture_2d<f32>,middle:texture_2d<f32>, ss: sampler, radius: f32) -> f32 {
  if(radius>35.0){return 0.0;}
  let mask=textureSampleLevel(ctl,ss,uv,0.0).r;

  var profile=vec2f(0.1,0.5);
  if(radius<15.0){profile=textureSampleLevel(bed,ss,p/${closeSpan}.0,clamp(log2(radius*0.41),0.0,3.5)).zw;}
  if(radius>9.0){profile=mix(profile,textureSampleLevel(middle,ss,p/${midSpan}.0,clamp(log2(radius*0.11),0.0,3.0)).zw,smoothstep(9.0,15.0,radius));}
  let h=profile.x;
  let depth=max(0.0,0.498-profile.y);
  ${patch}
  var lift=0.0;
  if(close>0.0){lift=close*(textureSampleLevel(chunks,ss,local,0.0).z-0.60)*0.25;}
  return ((h-0.1)*mix(0.4,0.244,smoothstep(0.65,0.95,mask)*(1.0-smoothstep(0.17,0.32,h)))+lift-0.18*depth)*(1.0-amount.w)*max(smoothstep(0.025,0.24,mask),smoothstep(0.001,0.016,abs(h-0.1)))*(1.0-smoothstep(18.0,35.0,radius));
}`);

// Free riding in the new light: an old track is only a form, its light comes from the one rule. The broken snow it was cut through is laid on top (src/snow/chop.js).
const plainTracks = `  if(own>0.0){
    if(mid<1.0){let level=clamp(log2(pm*96.0),0.4,4.0); grad+=(textureSampleLevel(bed,ss,p/${closeSpan}.0,level).xy-0.502)*(1.15+0.2*level)*(1.0-mid);}
    if(mid>0.0&&far<1.0){let level=clamp(log2(pm*27.4),0.0,4.0); grad+=(textureSampleLevel(middle,ss,p/${midSpan}.0,level).xy-0.502)*mid*(1.0-far)*(1.5+0.4*level);}
    if(far>0.0){let level=clamp(log2(pm*6.0),0.0,4.0); grad+=(textureSampleLevel(distant,ss,p/${wideSpan}.0,level).xy-0.502)*far*(3.4+0.9*level);}
    return vec3f(grad,1.0);
  }
`;
// Both the cached terrain and its direct fallback feed the same live layer.
// Its near/far mix depends on the eye and therefore cannot be cached in paint.
const overlay =
  wgslFn(`fn snowOverlay(calm:f32,${lightNew ? 'own:f32,' : ''}eye:vec3f,iceMap:texture_2d<f32>,sun:vec3f,detail:vec3f, chunks:texture_2d<f32>,p: vec2<f32>, dpx: vec2<f32>, dpy: vec2<f32>, cut: vec3<f32>, bare: f32, n: vec3<f32>, slope: vec3<f32>, groomed: f32, day: vec4<f32>, center: vec2<f32>, bed: texture_2d<f32>, middle: texture_2d<f32>, distant: texture_2d<f32>, crumb: texture_2d<f32>, ss: sampler) -> vec4<f32>{
  let e=abs(p-center);
  let r=max(e.x,e.y);
  if(r>=610.0 || bare>=0.99 || (groomed<0.025 && r>=235.0)){return vec4f(n,1.0);}
  // Limit the influence of a long footprint along the view ray. At
  // grazing angles it can span metres while the groove across it is sharp.
  let pm=clamp(sqrt(max(length(dpx)*length(dpy),1e-8)),0.0001,0.0045*length(e)+0.003);
  // Beyond the grooming mask only depressions and the displaced snow
  // on their edges should disturb the original mountain surface.
  let open=1.0-smoothstep(0.02,0.50,groomed);
  var off=vec4f(n,1.0);
  if (open>0.0) {
    let m=smoothstep(7.0,15.4,r);
    let f=smoothstep(23.0,54.0,r);
    var a=vec4f(0.0);
    if(m<1.0){a+=textureSampleLevel(bed,ss,p/${closeSpan}.0,max(log2(pm*108.0),3.2*calm))*(1.0-m);
      if(calm>0.0){let lump=smoothstep(0.505,0.55,a.w/(1.0-m+0.001)); if(lump>0.0){a=mix(a,textureSampleLevel(bed,ss,p/${closeSpan}.0,max(log2(pm*108.0),0.8))*(1.0-m),lump*calm);}}} // old tracks are rounded, but clods stay crisp and apart
    if(m>0.0&&f<1.0){a+=textureSampleLevel(middle,ss,p/${midSpan}.0,max(log2(pm*25.0),1.4*calm))*m*(1.0-f);}
    if(f>0.0){a+=textureSampleLevel(distant,ss,p/${wideSpan}.0,log2(pm*5.0))*f;}
    let tilt=vec3f(a.x-0.502,0,a.y-0.502)*(1.01+1.6*f)*(1.0+0.5*calm); // everyday: the wind has filled and rounded them, so only broad furrows are left
    let power=(1.0-day.w)*(1.0-bare)*(1.0-smoothstep(150.0,235.0,r))*smoothstep(0.12,0.32,day.x);
    let trough=clamp(0.5-a.w,0.0,0.5);
    off=vec4f(normalize(n-(tilt-slope*dot(slope,tilt))*power),1.0+power*(0.65*(a.z-0.1)-0.59*trough));
    if (groomed<=0.02) {return off;}
  }
  let trail=smoothstep(0.004,0.035,abs(cut.x));
  let strength=smoothstep(0.025,0.24,groomed)*smoothstep(0.0,0.20,day.x)*(1.0-day.w)*(1.0-smoothstep(360.0,610.0,length(e)))*(1.0-bare)*(1.0-mix(0.5,0.92,calm)*trail); // our own fresh track softens the old ones, it does not iron them flat
  // Beyond the last rolling window, individual grooves are subpixel.
  // Keep the changes of albedo across metres of packed and loose snow.
  // Two rotated scales of the same scanned snow break up repeated patches.
  let reach=smoothstep(132.0,${wideSpan / 2 - 9}.0,length(e));
  var drift=vec3f(0.0);
  if(reach<1.0){
    // Filter across the diagonal. Further soften the grooves where grazing
    // rays collect a long stretch of snow in a single pixel.
    let footprint=abs(dpx.x*dpy.y-dpx.y*dpy.x);
    let stretch=(dot(dpx,dpx)+dot(dpy,dpy))/max(footprint,1e-8);
    let graze=smoothstep(5.0,17.0,stretch);
    drift=history(p,r,pm*(1.09+0.78*smoothstep(0.007,0.020,pm)),bed,middle,distant,crumb,day.y*(1.0-0.85*calm),ss,calm${lightNew ? ',own' : ''});
    // Oblique sightlines merge narrow parallel cuts on the exposed face.
    let pitch=smoothstep(0.016,0.052,1.0-slope.y);
    drift=vec3f(drift.xy*(1.0-(0.24+0.30*pitch)*graze),drift.z);
  }
  if(reach>0.0){
    let q=vec2f(p.x*0.8+p.y*0.6,p.y*0.8-p.x*0.6);
    let a=textureSampleLevel(crumb,ss,p/53.0,log2(pm*36.0)).xyz-0.5;
    let b=textureSampleLevel(crumb,ss,q/34.0,log2(pm*58.0)).xyz-0.5;
    let loose=vec3f(0.5*(a.xy+vec2f(b.x*0.8-b.y*0.6,b.y*0.8+b.x*0.6)),0.91*(a.z+b.z));
    drift=mix(drift,vec3f(0.0,0.0,1.0)+loose*day.y,reach);
  }
  ${patch}
  var thin=0.0;
  var flash=0.0;
  var occlusion=0.0;
  if(close>0.0){
    let chip=textureSampleLevel(chunks,ss,local,0.0);
    // Small facets cling to the disturbed surface, down to a millimetre.
    let fine=textureSampleLevel(crumb,ss,p/0.27,log2(pm*3300.0));
    thin=smoothstep(0.55,0.94,chip.w)*day.y;
    occlusion=max(0.0,0.55-chip.w)*1.6;
    let ice=textureSampleLevel(iceMap,ss,p*4.0,log2(pm*1650.0));
    let mirror=normalize(sun+eye);
    let facet=normalize(slope+vec3f(0.502-ice.x,0.0,0.502-ice.y)*2.4);
    flash=day.y*ice.w*(0.57+9.5*smoothstep(0.84,0.998,dot(mirror,facet)));
    let crust=textureSampleLevel(iceMap,ss,p+vec2f(0.34,0.62)*(chip.z-0.6)*0.25,log2(pm*430.0));
    let grit=((fine.xy-0.502)*(0.44+thin*0.64)+(ice.xy-0.502)*0.78+(crust.xy-0.502)*(0.26+0.68*thin))*day.y;
    drift=vec3f(drift.xy*(1.0-0.32*close)+((chip.xy-0.502)*3.0+grit)*close,drift.z*(1.0+close*(0.19-occlusion*0.25+day.y*(0.59*(ice.z-0.29)+0.60*(crust.z-0.28))+0.34*thin)));
  }
  let bank=1.0-smoothstep(0.49,0.87,groomed);
  // Keep isolated facets from dominating a whole footprint as
  // the shaded and sunny sides of each block start to merge.
  let broad=smoothstep(0.007,0.017,pm);
  let tilt=vec3f(drift.x,0.0,drift.y)*strength*(1.0-(0.09+0.39*broad)*bank)*(1.0+mix(-0.12,0.08,bank)*calm); // everyday: shallow, or they look like dark ruts
  // Ridden snow covers the morning corduroy in the underlying ground.
  // Preserve the fresh trail and the surveyed pitch beneath those ribs.
  let worn=mix(n,slope,0.86*strength*mix(day.x,0.12,calm)*(1.0-trail)*(1.0-reach)); // everyday runs have lost their ribs already, and keep their soft rolls
  // Light scattered through small fragments fills the lee side.
  let bent=normalize(worn-tilt+worn*dot(worn,tilt));
  let facing=dot(bent,sun);
  let lee=1.0-smoothstep(-0.36,0.32,facing);
  let scatter=${lightNew ? '(1.0-calm)*' : ''}(close+(1.0-close)*((0.35+0.30*broad)*bank+0.22*(1.0-bank))*day.y*smoothstep(0.21,0.8,day.x))*strength*lee;
  let through=thin*close*strength*max(0.0,dot(worn,sun));
  let crest=smoothstep(0.35,0.76,facing);
  let sunward=0.36*close+0.25*(1.0-close)*(1.0-smoothstep(4.0,13.0,r));
  let light=1.0+0.95*scatter+strength*(sunward*crest${lightNew ? '*(1.0-calm)' : ''}+flash*close*smoothstep(0.12,0.71,facing));
  let looseTone=0.65+0.43*broad+(drift.z-0.95)*(0.62-0.31*broad);
  let tone=mix(drift.z,looseTone,bank)+0.092*(1.0-bank)*day.y*smoothstep(0.21,0.8,day.x);
  return mix(vec4f(normalize(mix(bent,worn,0.48*scatter)+sun*through*0.58),mix(1.0,tone,strength)*light),off,open);
}
fn history(p:vec2<f32>,r:f32,pm:f32,bed:texture_2d<f32>,middle:texture_2d<f32>,distant:texture_2d<f32>,crumb:texture_2d<f32>,lumps:f32,ss:sampler,calm:f32${lightNew ? ',own:f32' : ''}) -> vec3<f32>{
  let mid=smoothstep(6.5,15.5,r);
  let far=smoothstep(23.0,54.0,r);
  var grad=vec2f(0.0);
  var tone=0.0;
${lightNew ? plainTracks : ''}  if (mid<1.0) {
    let level=clamp(max(log2(pm*65.0),0.85*calm),0.0,4.0); // free riding: soft tracks, nothing in them finer than a hand
    let h=textureSampleLevel(bed,ss,p/${closeSpan}.0,level);
    // Everyday snow shows its splinters only on and beside clods. Everywhere else two reads less.
    var chips=vec4f(0.502,0.502,0.5,0.5); var splinters=chips; let torn=calm<0.5||h.w>0.503;
    if(torn){chips=textureSampleLevel(crumb,ss,p/0.39,log2(pm*2200.0));}
    let loose=lumps*smoothstep(0.51,0.690,h.w);
    // Small loose facets catch light even on a shallow, packed bed.
    // Remove this extra contrast once the footprint spans the fragment.
    let freshChip=smoothstep(0.503,0.555,h.w)*lumps*(1.0-smoothstep(0.008,0.019,pm));
    let avg=textureSampleLevel(bed,ss,p/${closeSpan}.0,min(4.0,level+1.35));
    // Preserve the light on broken edges when filtering starts to
    // average the sun-facing side with its own shadow.
    if(torn){splinters=textureSampleLevel(crumb,ss,p/0.96,log2(pm*1080.0));}
    grad+=((h.xy-0.502)*(1.17+0.51*level)*(1.0-0.2*calm*smoothstep(0.503,0.55,h.w))+(chips.xy-0.502)*(0.13+0.34*freshChip+loose*(0.56+2.78*smoothstep(0.003,0.009,pm)))*lumps+(splinters.xy-0.502)*(0.18+loose*0.67)*lumps)*(1.0-mid);
    let lift=clamp(4.0*(h.z-0.1),-0.36,0.21);
    let relief=clamp(4.0*(h.z-avg.z),-0.38,0.38);
    tone+=(freshChip*(0.07+1.9*(splinters.z-0.5)+1.35*(chips.z-0.5))+max(lift-0.078,0.0)*2.68+max(0.0,relief-0.034)*1.2+(chips.z-0.5)*loose*2.48
          +(h.w-avg.w)*(0.58+1.72*level)+relief*smoothstep(0.003,0.014,pm)*2.75)*(1.0-mid);
  }
  if (mid>0.0 && far<1.0) {
    let level=clamp(max(log2(pm*12.0),0.2*calm),0.0,4.0);
    let h=textureSampleLevel(middle,ss,p/${midSpan}.0,level);
    let avg=textureSampleLevel(middle,ss,p/${midSpan}.0,min(level+2.0,4.0)).w;
    grad+=(h.xy-0.502)*mid*(1.0-far)*(2.10+0.60*level);
    tone+=((h.w-avg)*(5.0+2.85*level)+(avg-0.502)*1.3)*mid*(1.0-far);
  }
  if (far>0.0) {
    let level=clamp(log2(pm*3.6),0.0,4.0);
    let h=textureSampleLevel(distant,ss,p/${wideSpan}.0,level);
    let avg=textureSampleLevel(distant,ss,p/${wideSpan}.0,min(4.0,level+2.0)).w;
    grad+=(h.xy-0.502)*far*(6.8+1.8*level);
    tone+=((h.w-avg)*(7.35+4.65*level)+(avg-0.502)*1.0)*far;
  }
  return vec3f(grad,max(0.54,mix(0.59,1.04,mid)+0.108*smoothstep(0.0,1.0,pm*140.0)*(1.0-mid)+tone));
}

`);

const snowBounce =
  wgslFn(`fn snowBounce(here:f32,light:vec3f,n:vec3f,slope:vec3f,groomed:f32,sun:vec3f,dist:f32,bare:f32,amount:vec4f)->vec3f{
  if(here<=0.0){return light;}
  let shade=1.0-smoothstep(-0.04,0.42,dot(n,sun));
  let bright=smoothstep(-0.04,0.16,dot(slope,sun));
  let snow=(1.0-bare)*(1.0-smoothstep(75.0,200.0,dist));
  let weight=here*snow*shade*bright*(0.59+0.41*smoothstep(0.08,0.66,groomed))*amount.x*(1.0-amount.w);
  return mix(light,vec3f(1.13,1.01,0.87)*dot(light,vec3f(0.22,0.7,0.08)),weight*0.91);
}`);

// Short shadows from the live sun, allowing for the pitch under the snow.
const snowShadow =
  wgslFn(`fn snowShadow(old:f32, detail:vec3f, chunks:texture_2d<f32>,p: vec2<f32>, slope: vec2<f32>, px: f32, groomed: f32, sun: vec3<f32>, amount: vec4<f32>, bed: texture_2d<f32>, ss: sampler, focus:vec2<f32>) -> f32 {
  let e=abs(p-focus); let r=max(e.x,e.y);
  if (r>=15.0 || px>0.12 || groomed<=0.025) {return 1.0;}
  let flat=max(0.001,length(sun.xz));
  let dir=sun.xz/flat;
  let rise=sun.y/flat-dot(slope,dir);
  let amp=smoothstep(0.025,0.24,groomed)*(1.0-amount.w);
  let level=clamp(log2(px*51.0),0.0,3.0);
  let h=textureSampleLevel(bed,ss,p/${closeSpan}.0,level).z;
  ${patch}
  var lift=0.0;
  var contact=0.0;
  if(close>0.0){
    let chip=textureSampleLevel(chunks,ss,local,0.0);
    lift=chip.z;
    contact=close*max(0.0,0.55-chip.w);
  }
  var diff=0.0;
  for(var i=0;i<5;i++){
    let d=mix(0.012*exp2(f32(i)*1.19),0.009*exp2(f32(i)*1.02),close);
    let next=textureSampleLevel(bed,ss,(p+d*dir)/${closeSpan}.0,max(level,f32(i)*0.35)).z;
    var delta=(next-h)*0.4;
    if(close>0.0){
      let high=textureSampleLevel(chunks,ss,local+dir*d/${span},0.0).z;
      delta+=(high-lift)*0.25*close;
    }
    diff=max(diff,delta*amp-rise*d);
  }
  return 1.0-max(contact,mix(1.0,0.33+0.13*close,old)*smoothstep(0.0008,0.012+0.014*close,diff))*(1.0-smoothstep(0.05,0.12,px))*(1.0-smoothstep(10.0,15.0,r))*amp;
}`);
