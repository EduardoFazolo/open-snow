import { belt } from './mountain.js';
import * as THREE from 'three/webgpu';
import { Fn, wgslFn, textureStore, instanceIndex, uvec2, vec4 } from 'three/tsl';
import { uniform } from './shared.js';
import { sunAt } from './daytime.js';
// Atmosphere (Rayleigh, Mie, ozone). The panorama is solved on the GPU, cheap enough to redo while the sun
// moves; the few numbers the lights need are solved on the CPU with the same constants.
const RE = 6360e3,
  RA = 6420e3,
  BR = [5.8e-6, 13.5e-6, 33.1e-6],
  BM = 3.0e-6,
  OZ = [0.65e-6, 1.88e-6, 0.085e-6],
  MS = [0.03, 0.046, 0.072],
  TWICE = [0.004, 0.0105, 0.03], // light scattered more than once in clean air: bluer, and much less of it
  DUSK = [0.004, 0.0034, 0.0115], // the clear deep blue over the ridges when the sun stands 6.5 degrees below the horizon (reference film, 17:30)
  ALT = belt(2600),
  S = 20;
export const SKY_W = 256,
  SKY_H = 128;
const radiance = wgslFn(`fn radiance(id: vec2<u32>, sun: vec3<f32>, lift: f32, pure: f32, dusk: f32) -> vec3<f32> {
  let v = (f32(id.y) + 0.5) / ${SKY_H}.0 * 2.0 - 1.0; let el = sign(v) * v * v * 1.5707963; let mu = max(sin(el), -0.02); let cy = sqrt(1.0 - mu * mu); let phi = (f32(id.x) + 0.5) / ${SKY_W}.0 * 6.2831853; let dir = vec3<f32>(sin(phi) * cy, mu, -cos(phi) * cy);
  let c = dot(dir, sun); let r = 6362600.0; let len = -r * mu + sqrt(max(r * r * mu * mu - r * r + 6420000.0 * 6420000.0, 0.0)); let dt = len / 28.0;
  let dust = 1.0 - 0.75 * pure; let extra = 1.0 - pure; let pr = 0.0596831 * (1.0 + c * c) + 0.045 * extra; let pm = 0.1193662 * (0.3916 * (1.0 + c * c)) / (2.6084 * pow(1.6084 - 1.56 * c, 1.5)) + 0.02 * extra; var acc = vec3<f32>(0.0); var view = vec3<f32>(0.0);
  for (var i = 0; i < 28; i++) { let t = (f32(i) + 0.5) * dt; let y = sqrt(r * r + t * t + 2.0 * r * t * mu); let h = y - 6360000.0; let d = dens(h) * dt; view += d; let ms = (r * sun.y + t * c) / y; acc += exp(-tau((view + toSun(h, ms)) * vec3<f32>(1.0, dust, 1.0))) * (d.x * vec3<f32>(5.8e-6, 13.5e-6, 33.1e-6) * pr + d.y * 3.0e-6 * dust * pm); }
  acc += mix(vec3<f32>(0.030, 0.046, 0.072), vec3<f32>(0.004, 0.0105, 0.030), pure) * lift * (1.0 - exp(-tau(view * vec3<f32>(1.0, dust, 1.0))));
  let up = max(dir.y, 0.0); return acc * 20.0 + vec3<f32>(0.0011, 0.0019, 0.0042) * (1.0 - 0.5 * up) + vec3<f32>(${DUSK}) * dusk * (1.0 - 0.12 * up + 0.4 * pow(1.0 - up, 5.0));
}
fn dens(h: f32) -> vec3<f32> { return vec3<f32>(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25000.0) / 15000.0)); }
fn tau(d: vec3<f32>) -> vec3<f32> { return vec3<f32>(5.8e-6, 13.5e-6, 33.1e-6) * d.x + 3.3e-6 * d.y + vec3<f32>(0.65e-6, 1.88e-6, 0.085e-6) * d.z; }
fn toSun(h: f32, mu: f32) -> vec3<f32> { let r = 6360000.0 + h; let dip = r * r * (1.0 - mu * mu); if (mu < 0.0 && dip < 6360000.0 * 6360000.0) { return vec3<f32>(1e9); } let len = -r * mu + sqrt(max(r * r * mu * mu - r * r + 6420000.0 * 6420000.0, 0.0)); let dt = len / 8.0; var o = vec3<f32>(0.0); for (var i = 0; i < 8; i++) { let t = (f32(i) + 0.5) * dt; o += dens(sqrt(r * r + t * t + 2.0 * r * t * mu) - 6360000.0) * dt; } return o; }`);
const exit = (h, mu) => {
  const r = RE + h,
    b = r * mu;
  return -b + Math.sqrt(Math.max(b * b - r * r + RA * RA, 0));
};
function toSun(h, mu, n) {
  const r = RE + h;
  if (mu < 0 && r * r * (1 - mu * mu) < RE * RE) return null;
  const L = exit(h, mu),
    dt = L / n,
    o = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * dt,
      y = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RE;
    o[0] += Math.exp(-y / 8000) * dt;
    o[1] += Math.exp(-y / 1200) * dt;
    o[2] += Math.max(0, 1 - Math.abs(y - 25000) / 15000) * dt;
  }
  return o;
}
const trans = (c, o, dust = 1) => Math.exp(-(BR[c] * o[0] + BM * dust * 1.1 * o[1] + OZ[c] * o[2])),
  ramp = (a, b, x) => {
    const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
    return t * t * (3 - 2 * t);
  };
const V = () => new THREE.Vector3(),
  C = () => new THREE.Color();

export class Sky {
  sun = V();
  moon = V();
  key = V();
  keyColor = C();
  sunColor = C();
  ambient = C();
  exposure = 0.5;
  night = 0;
  dusk = 0; // the last light of the high air, 1 at 6.5 degrees below the horizon: it comes as the sun goes and halves every 1.6 degrees
  elevation = 0;
  uSun = uniform(V());
  uMoon = uniform(V());
  pure = 0; // 1: air without dust and without the added glow (src/weather.js)
  uPure = uniform(0);
  white = 1; // the day's own exposure
  veil = 1; // share of the sun that today's weather lets through
  fill = 1; // and of the sky's light
  passing = 1; // light left in the shade of a passing cloud; the camera does not open up for it
  skylight = [1, 1, 1]; // the day's own colour of the light from the sky
  warmth = [1, 1, 1]; // the day's own colour of sunlight on snow, on top of what the camera balances out
  snowSun = C();
  grey = 0; // share of the sky covered by cloud
  uLift = uniform(1);
  uNight = uniform(0);
  uDusk = uniform(0);
  uStars = uniform(0);
  uSunColor = uniform(C());
  constructor() {
    this.texture = new THREE.StorageTexture(SKY_W, SKY_H);
    Object.assign(this.texture, {
      type: THREE.HalfFloatType,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      generateMipmaps: false,
    });
    this.pass = Fn(() => {
      const id = uvec2(instanceIndex.mod(SKY_W), instanceIndex.div(SKY_W));
      textureStore(this.texture, id, vec4(radiance({ id, sun: this.uSun, lift: this.uLift, pure: this.uPure, dusk: this.uDusk }), 1)).toWriteOnly();
    })().compute(SKY_W * SKY_H);
  }
  at(hour) {
    const s = sunAt(hour, this.date),
      m = sunAt((hour + 11.2) % 24, this.date);
    return this.set(s.elevation, s.azimuth, Math.max(m.elevation + 42, 14), m.azimuth);
  } // near-full winter moon rides high opposite the sun
  set(el, az, mel = 40, maz = 200) {
    const dir = (o, e, a) =>
      o.set(Math.cos((e *= Math.PI / 180)) * Math.sin((a *= Math.PI / 180)), Math.sin(e), -Math.cos(e) * Math.cos(a));
    const dust = 1 - 0.75 * this.pure,
      extra = 1 - this.pure;
    this.uPure.value = this.pure;
    dir(this.sun, el, az);
    dir(this.moon, mel, maz);
    this.elevation = el;
    const o = toSun(ALT, this.sun.y, 40),
      sunK = o ? 1 : 0;
    this.sunColor.setRGB(...[0, 1, 2].map(q => sunK * (o ? trans(q, o, dust) : 0) * S * 0.32));
    // One key light: the sun until it is gone, then the moon. It fades to black before it changes place.
    const useMoon = el < -3.5,
      m = ramp(-5.5, -12, el) * 0.017; // its light shows only when the last blue of the day goes
    this.key.copy(useMoon ? this.moon : this.sun);
    this.keyColor.setRGB(0.62 * m, 0.78 * m, 1.0 * m);
    if (!useMoon) this.keyColor.copy(this.sunColor);
    this.night = ramp(-3, -12, el);
    this.dusk = ramp(0, -5.5, el) * Math.min(2 ** ((el + 6.5) / 1.6), 2);
    // With the sun near or under the horizon most light has been scattered more than once and is blue. Without it dawn turns purple.
    const lift = Math.min(1, Math.max(0, (el + 6) / 20)) * (1 + (1.2 + 2.6 * this.pure) * ramp(5, -2, el) * (1 - this.night)),
      amb = [0, 0, 0];
    let w = 0;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 8; i++) {
        const mu = (j + 0.5) / 4,
          cy = Math.sqrt(1 - mu * mu),
          a = ((i + 0.5) / 4) * Math.PI,
          c = mu * this.sun.y + cy * (Math.sin(a) * this.sun.x - Math.cos(a) * this.sun.z),
          pr = 0.0596831 * (1 + c * c) + 0.045 * extra,
          len = exit(ALT, mu),
          dt = len / 12,
          view = [0, 0, 0],
          r = RE + ALT;
        w += mu;
        for (let k = 0; k < 12; k++) {
          const t = (k + 0.5) * dt,
            y = Math.sqrt(r * r + t * t + 2 * r * t * mu),
            h = y - RE,
            d = [Math.exp(-h / 8000) * dt, Math.exp(-h / 1200) * dt, Math.max(0, 1 - Math.abs(h - 25000) / 15000) * dt];
          view[0] += d[0];
          view[1] += d[1];
          view[2] += d[2];
          const s = toSun(h, (r * this.sun.y + t * c) / y, 5);
          if (s)
            for (let q = 0; q < 3; q++)
              amb[q] += trans(q, [view[0] + s[0], view[1] + s[1], view[2] + s[2]], dust) * d[0] * BR[q] * pr * S * mu;
        }
        for (let q = 0; q < 3; q++) amb[q] += (MS[q] + (TWICE[q] - MS[q]) * this.pure) * lift * (1 - trans(q, view, dust)) * S * mu;
      }
    // Night: what is left when the sun is down, half of it of old: with that the snow beyond the lamps was as bright as the snow among them. Dusk: the snow is as blue as the sky over it.
    const dark = 1 - 0.5 * ramp(-1, -6, el);
    this.ambient.setRGB(...amb.map((a, q) => a / w + [0.0022, 0.0036, 0.007][q] * (0.35 + this.night) * dark + [0.0006, 0.0021, 0.0085][q] * this.dusk));
    this.keyColor.multiplyScalar(this.veil);
    {
      const a = this.ambient,
        y = (a.r * 0.3 + a.g * 0.55 + a.b * 0.15) * (1 + 0.9 * this.grey),
        k = 0.85 * this.grey;
      a.setRGB(a.r + (y - a.r) * k, a.g + (y - a.g) * k, a.b + (y * 1.04 - a.b) * k).multiplyScalar(this.fill);
      const [u, v, w] = this.skylight.map(c => 1 + (c - 1) * (1 - this.night));
      a.setRGB(a.r * u, a.g * v, a.b * w);
    }
    // Eyes adapt: exposure follows the light that actually reaches the snow, but night stays night.
    const L = this.keyColor.g * Math.max(this.key.y, 0.06) + this.ambient.g;
    this.exposure = Math.min(0.53 * Math.pow(L, -0.62), 6.8) * (1 + (this.white - 1) * (1 - this.night));
    const { r, g, b } = this.keyColor,
      [x, y, z] = useMoon ? [1, 1, 1] : this.warmth;
    this.snowSun.setRGB(r * x, g * y, b * z);
    this.uSun.value.copy(this.sun);
    this.uMoon.value.copy(this.moon);
    this.uLift.value = lift;
    this.uNight.value = this.night;
    this.uDusk.value = this.dusk;
    this.uStars.value = ramp(-8, -14, el);
    this.uSunColor.value.copy(this.sunColor);
    return this;
  }
}
