import { SnowHistory, snowMap, closeSpan, wideSpan } from './replay/snow-history.js';
import * as THREE from 'three/webgpu';
import { texture, uniform, wgslFn } from 'three/tsl';

const calm = { tracked: 0, lumps: 0, scraped: 0, fresh: 0 };
// Films without a recorded surface get a simple estimate from opening time.
// A clock or weather system can override each part with terrain.snowDay.set().
export function filmSnow(hour) {
  const ridden = THREE.MathUtils.smoothstep(hour, 8.5, 14);
  return { tracked: ridden, lumps: ridden, scraped: 0.8 * ridden, fresh: 0 };
}

// A brush of rounded clods, sampled in each rider’s own coordinates.
// The large and small fragments leave the blade together.
function clods() {
  const n = 1024,
    h = new Float32Array(n * n);
  let seed = 312937;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296;
  const at = (x, y) => (y & (n - 1)) * n + (x & (n - 1));
  for (const [count, size] of [
    [700, 11],
    [5600, 5.2],
    [39000, 2.7],
    [110000, 1.2],
  ]) {
    for (let i = 0; i < count; i++) {
      const x = rand() * n,
        y = rand() * n,
        a = rand() * 6.283;
      const r = size * (0.6 + rand()),
        k = 1 + rand() * 1.4;
      const c = Math.cos(a) / r,
        s = Math.sin(a) / r;
      const peak = r * (0.001 + 0.0036 * rand());
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        for (let l = Math.floor(x - r); l <= x + r; l++) {
          const u = (l - x) * c + (j - y) * s,
            v = ((j - y) * c - (l - x) * s) * k;
          const q = 1 - u * u - v * v;
          if (q > 0) h[at(l, j)] += peak * q * (1.4 - 0.4 * q);
        }
      }
    }
  }
  const data = Uint8ClampedArray.from(h, v => v * 2048);
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), n, n, THREE.RedFormat);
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
  amount = uniform(new THREE.Vector4(0, 0, 0, 0));
  bed = texture(new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1));
  constructor(terrain) {
    this.terrain = terrain;
    this.bed.value.needsUpdate = true;
  }
  // Leave the ordinary game shader alone. Build the second material only
  // once, on the first ridden day, and reuse it across replays.
  material(place, color, velocity) {
    const make = busy => {
      const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
      mat.positionNode = place(busy);
      mat.colorNode = color(busy);
      mat.mrtNode = velocity;
      return mat;
    };
    const plain = make(false);
    let ridden;
    this.switchSurface = busy => {
      const mat = busy ? (ridden ??= make(true)) : plain;
      this.terrain.material = mat;
      for (const tile of this.terrain.group.children) tile.material = mat;
    };
    this.terrain.material = plain;
    return plain;
  }
  apply(normal, surface, p, dpx, dpy, cut, bare, crumb, ss) {
    const changed = overlay({
      p,
      dpx,
      dpy,
      cut,
      bare,
      n: normal,
      groomed: surface.y,
      day: this.amount,
      center: this.terrain.focus,
      bed: this.near,
      distant: this.far,
      crumb,
      ss,
    }).toVar();
    normal.assign(changed.xyz);
    surface.z.mulAssign(changed.w);
  }
  // Light scattered back from loose snow softens the rider’s shadow.
  occlusion(caster, groomed) {
    return caster.mul(groomed.mul(this.amount.y).mul(this.amount.w.oneMinus()).mul(0.235).oneMinus());
  }
  shadow(p, slope, px, groomed, sun, ss) {
    return snowShadow({ p, slope, px, groomed, sun, amount: this.amount, bed: this.near, ss, focus: this.terrain.focus });
  }
  follow(p) {
    this.history ??= new SnowHistory(this.renderer, this.ground, this.lanes, this.bed.value, this.near.value, this.far.value);
    this.history.follow(p, this.state);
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
    const busy = next.fresh < 1 && next.tracked > 0;
    this.busy = busy;
    if (busy && !this.near) {
      this.bed.value = clods();
      this.near = texture(snowMap());
      this.far = texture(snowMap());
    }
    if (busy && this.history && parts.slice(0, 3).some((v, i) => v !== this.painted[i]))
      this.history.levels.forEach(level => (level.x = null));
    if (busy) this.painted = parts;
    this.switchSurface?.(busy);
  }
  height(p, radius, ctl, u, ss) {
    return raised({ p, radius, ss, ctl: texture(ctl), uv: u, amount: this.amount, bed: this.near });
  }
}

// The near grid is 1.56 cm at its finest. Filter the displacement towards
// the rim, so the same point has the same height on both sides of each join.
const raised =
  wgslFn(`fn raised(p: vec2<f32>, ctl: texture_2d<f32>, uv: vec2<f32>, amount: vec4<f32>, bed: texture_2d<f32>, ss: sampler, radius: f32) -> f32 {
  if(radius>10.0){return 0.0;}
  let mask=textureSampleLevel(ctl,ss,uv,0.0).r;
  let h=textureSampleLevel(bed,ss,p/${closeSpan}.0,clamp(log2(radius*0.55),0.0,3.5)).z;
  return (h-0.36)*0.075*(1.0-amount.w)*smoothstep(0.26,0.95,mask)*(1.0-smoothstep(4.0,10.0,radius));
}`);

// Both the cached terrain and its direct fallback feed the same live layer.
// Its near/far mix depends on the eye and therefore cannot be cached in paint.
const overlay =
  wgslFn(`fn snowOverlay(p: vec2<f32>, dpx: vec2<f32>, dpy: vec2<f32>, cut: vec3<f32>, bare: f32, n: vec3<f32>, groomed: f32, day: vec4<f32>, center: vec2<f32>, bed: texture_2d<f32>, distant: texture_2d<f32>, crumb: texture_2d<f32>, ss: sampler) -> vec4<f32>{
  let e=abs(p-center);
  let r=max(e.x,e.y);
  if(groomed<=0.26 || r>=156.0 || bare>=0.99){return vec4f(n,1.0);}
  let pm=sqrt(max(length(dpx)*length(dpy),1e-8));
  let trail=smoothstep(0.004,0.035,abs(cut.x));
  let strength=smoothstep(0.26,0.95,groomed)*smoothstep(0.0,0.20,day.x)*(1.0-day.w)*(1.0-smoothstep(130.0,156.0,r))*(1.0-bare)*(1.0-0.5*trail); // our own fresh track softens the old ones, it does not iron them flat
  let drift=history(p,r,pm,bed,distant,crumb,day.y,ss);
  let tilt=vec3f(drift.x,0.0,drift.y)*strength;
  return vec4f(normalize(n-tilt+n*dot(n,tilt)),mix(1.0,drift.z,strength));
}
fn history(p:vec2<f32>,r:f32,pm:f32,bed:texture_2d<f32>,distant:texture_2d<f32>,crumb:texture_2d<f32>,lumps:f32,ss:sampler) -> vec3<f32>{
  let far=smoothstep(8.0,15.5,r);
  var grad=vec2f(0.0);
  var tone=0.0;
  if (far<1.0) {
    let level=clamp(log2(pm*94.0),0.0,4.0);
    let h=textureSampleLevel(bed,ss,p/${closeSpan}.0,level);
    let chips=textureSampleLevel(crumb,ss,p/0.36,log2(pm*3420.0));
    let loose=lumps*smoothstep(0.29,0.72,h.w)*smoothstep(0.285,0.475,h.z);
    let flakes=textureSampleLevel(crumb,ss,p/0.82,log2(pm*1450.0));
    let clump=smoothstep(0.33,0.70,flakes.z);
    grad+=((h.xy-0.502)*1.12+(chips.xy-0.502)*(1.1+(4.2+4.6*clump)*loose)*lumps+(flakes.xy-0.502)*(0.8+loose*3.6)*lumps)*(1.0-far);
    tone+=((chips.z-0.5)*2.6+(flakes.z-0.5)*1.6+0.05)*(1.0-far)*loose;
    tone+=(h.w-0.5)*(1.0-far)*(0.9+0.4*level);
  }
  if (far>0.0) {
    let level=clamp(log2(pm*3.2),0.0,4.0);
    let h=textureSampleLevel(distant,ss,p/${wideSpan}.0,level);
    grad+=(h.xy-0.502)*far*8.5;
    // Keep the brightness of the ridges that disappear into a pixel.
    // Measure against the surrounding bed so busy areas stay the same colour.
    let avg=textureSampleLevel(distant,ss,p/${wideSpan}.0,min(4.0,level+2.0)).w;
    tone+=((h.w-avg)*(13.0+7.0*level)+(avg-0.6)*2.0)*far;
  }
  return vec3f(grad,max(mix(0.46,0.26,far),mix(0.92,1.2,far)+tone));
}
`);

// Short shadows from the live sun, allowing for the pitch under the snow.
const snowShadow =
  wgslFn(`fn snowShadow(p: vec2<f32>, slope: vec2<f32>, px: f32, groomed: f32, sun: vec3<f32>, amount: vec4<f32>, bed: texture_2d<f32>, ss: sampler, focus:vec2<f32>) -> f32 {
  let e=abs(p-focus); let r=max(e.x,e.y);
  if (r>=15.0 || px>0.12 || groomed<=0.26) {return 1.0;}
  let flat=max(0.001,length(sun.xz));
  let dir=sun.xz/flat;
  let rise=sun.y/flat-dot(slope,dir);
  let amp=smoothstep(0.26,0.95,groomed)*(1.0-amount.w);
  let level=clamp(log2(px*51.0),0.0,3.0);
  let h=textureSampleLevel(bed,ss,p/${closeSpan}.0,level).z;
  var diff=0.0;
  for(var i=0;i<5;i++){
    let d=0.012*exp2(f32(i)*0.8);
    let next=textureSampleLevel(bed,ss,(p+d*dir)/${closeSpan}.0,max(level,f32(i)*0.35)).z;
    diff=max(diff,(next-h)*0.1*amp-rise*d);
  }
  return 1.0-0.5*smoothstep(0.0005,0.012,diff)*(1.0-smoothstep(0.05,0.12,px))*(1.0-smoothstep(10.0,15.0,r))*amp;
}`);
