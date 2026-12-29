import { Job, Rects, RECT, picture, numbers } from './job.js';
// The sky, worked out from how air scatters sunlight (after Sebastien Hillaire 2020; the port of world/sky.mjs of wobble-fx, MIT, see LICENSE).
// Two small pictures: how bright the air is in every direction, and how much light the whole sky throws on a surface that faces any direction.
const GROUND = 6360, TOP = 6460, SMALL = [5.802e-3, 13.558e-3, 33.1e-3], LARGE = 3.996e-3, OZONE = [0.65e-3, 1.881e-3, 0.085e-3], HIGH = 2.4; // HIGH: kilometres above the sea
const air = `
struct Sky { sun: vec4<f32>, strength: vec4<f32>, snow: vec4<f32>, more: vec4<f32>, gone: vec4<f32>, its: vec4<f32> } // sun, dust; strength, grey; light from the snow below; dim; the sun that has set while the moon is the light: along the moon's bearing, up, what green and blue gain on red after sunset; its strength, 1 when it counts
fn cooled(c: vec3<f32>) -> vec3<f32> { let glow = smoothstep(0.15, 0.75, 1.0 - c.b / max(c.r, 1e-9)); return c * mix(vec3<f32>(1.0, S.gone.zw), vec3<f32>(1.0, 1.0 + 0.2 * (S.gone.z - 1.0), 1.0), glow); } // the glow over the horizon stays orange, or far mountains lay in green haze
@group(0) @binding(0) var<uniform> S: Sky;
const PI = 3.14159265; const GROUND = ${GROUND}.0; const TOP = ${TOP}.0;
const SMALL = vec3<f32>(${SMALL}); const OZONE = vec3<f32>(${OZONE});
struct Air { small: vec3<f32>, large: f32, lost: vec3<f32> }
fn airAt(height: f32) -> Air { var a: Air; a.small = SMALL * exp(-height / 8.0); a.large = ${LARGE} * S.sun.w * exp(-height / 1.2); a.lost = a.small + a.large * 1.11 + OZONE * max(0.0, 1.0 - abs(height - 25.0) / 15.0); return a; }
fn toBall(p: vec3<f32>, way: vec3<f32>, radius: f32) -> f32 { let b = dot(p, way); var d = b * b - dot(p, p) + radius * radius; if (d < 0.0) { return -1.0; } d = sqrt(d); return select(-b + d, -b - d, -b - d > 0.0); }
fn through(p: vec3<f32>, way: vec3<f32>) -> vec3<f32> {
  if (toBall(p, way, GROUND) > 0.0 && dot(p, way) < 0.0) { return vec3<f32>(0.0); }
  let far = toBall(p, way, TOP); var sum = vec3<f32>(0.0);
  for (var i = 0; i < 20; i++) { let a = f32(i) / 20.0; let b = f32(i + 1) / 20.0; sum += airAt(length(p + way * far * (a * a + b * b) * 0.5) - GROUND).lost * far * (b * b - a * a); }
  return exp(-sum);
}
fn smallPhase(c: f32) -> f32 { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
fn largePhase(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }`;
/** Where a direction lies in both pictures: the angle round from the sun, and the height over the horizon. */
export const PLACES = `
fn wbSkyPlace(way: vec3<f32>, sun: vec3<f32>) -> vec2<f32> {
  let a = normalize(way.xz + 1e-5); let b = normalize(sun.xz + 1e-5);
  let around = acos(clamp(dot(a, b), -1.0, 1.0)) / 3.14159265; let up = asin(clamp(way.y, -1.0, 1.0)) / 1.5707963;
  return clamp(vec2<f32>(sqrt(around), 0.5 + 0.5 * sign(up) * sqrt(abs(up))), vec2<f32>(0.008), vec2<f32>(0.992));
}`;
const way = `
fn wayOf(at: vec2<f32>) -> vec3<f32> {
  let around = at.x * at.x * PI; var up = at.y * 2.0 - 1.0; up = sign(up) * up * up * PI / 2.0;
  let to = normalize(S.sun.xz + 1e-5); let side = to * cos(around) + vec2<f32>(-to.y, to.x) * sin(around);
  return vec3<f32>(side.x * cos(up), sin(up), side.y * cos(up));
}`;
/** The share of sunlight that comes through all the air, on the processor. */
export function sunlightThrough(up, dust) {
  const from = GROUND + HIGH, rise = from * up, far = Math.sqrt(rise * rise - from * from + TOP * TOP) - rise, sum = [0, 0, 0];
  for (let i = 0; i < 20; i++) {
    const a = i / 20, b = (i + 1) / 20, t = (far * (a * a + b * b)) / 2, height = Math.sqrt(from * from + 2 * rise * t + t * t) - GROUND,
      small = Math.exp(-height / 8), large = LARGE * dust * Math.exp(-height / 1.2), ozone = Math.max(0, 1 - Math.abs(height - 25) / 15);
    for (let c = 0; c < 3; c++) sum[c] += (SMALL[c] * small + large * 1.11 + OZONE[c] * ozone) * far * (b * b - a * a);
  }
  return sum.map(lost => Math.exp(-lost));
}
const ROWS = 64; // of the 256 of the sky are worked out in one picture
export class WobbleSky {
  row = 256; // how many of them are done
  constructor(device) {
    this.device = device;
    this.S = numbers(device, 96);
    this.bounced = picture(device, 32, 'rgba16float');
    [this.map, this.map0] = [0, 1].map(() => picture(device, [256, 256], 'rgba16float')); // what is seen, and what is being worked out: `show` hands it over
    [this.light, this.light0] = [0, 1].map(() => picture(device, 64, 'rgba16float'));
    this.rects = new Rects(device);
    const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const head = `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {`;
    this.bouncing = new Job(device, 'wobble sky bounced', `${air}
      @group(0) @binding(1) var out: texture_storage_2d<rgba16float, write>;
      ${head} let at = (vec2<f32>(id.xy) + 0.5) / 32.0;
        let height = GROUND + 0.02 + at.y * at.y * (TOP - GROUND - 0.04); let c = at.x * 2.0 - 1.0; let p0 = vec3<f32>(0.0, height, 0.0); let sunWay = vec3<f32>(sqrt(1.0 - c * c), c, 0.0);
        var second = vec3<f32>(0.0); var kept = vec3<f32>(0.0);
        for (var i = 0; i < 48; i++) {
          let up = 1.0 - (f32(i) + 0.5) / 24.0; let around = f32(i) * 2.39996; let r = sqrt(1.0 - up * up); let way = vec3<f32>(cos(around) * r, up, sin(around) * r); var left = vec3<f32>(1.0);
          let low = toBall(p0, way, GROUND); let far = select(toBall(p0, way, TOP), low, low > 0.0);
          for (var j = 0; j < 16; j++) {
            let p = p0 + way * far * (f32(j) + 0.5) / 16.0; let a = airAt(length(p) - GROUND);
            let one = exp(-a.lost * far / 16.0); let share = (1.0 - one) / max(a.lost, vec3<f32>(1e-7)) * (a.small + a.large) * left;
            second += share * through(p, sunWay) / (4.0 * PI); kept += share; left *= one;
          }
          if (low > 0.0) { let p = p0 + way * low; second += left * through(p * 1.0001, sunWay) * max(0.0, dot(normalize(p), sunWay)) * 0.5 / PI; }
        }
        textureStore(out, id.xy, vec4<f32>(second / 48.0 / (1.0 - min(vec3<f32>(0.95), kept / 48.0)), 1.0)); }`, [this.S, this.bounced]);
    this.scattering = new Job(device, 'wobble sky', `${air}${way}${RECT}
      @group(0) @binding(1) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(2) var bounced: texture_2d<f32>; @group(0) @binding(3) var smooth1: sampler;
      ${head} let cell = id.xy + vec2<u32>(R.at); let at = (vec2<f32>(cell) + 0.5) / 256.0; let way = wayOf(at); let sun = S.sun.xyz; let p0 = vec3<f32>(0.0, GROUND + ${HIGH}, 0.0); var left = vec3<f32>(1.0); var sum = vec3<f32>(0.0); var late = vec3<f32>(0.0);
        let low = toBall(p0, way, GROUND); let far = select(toBall(p0, way, TOP), low, low > 0.0 && way.y < 0.0); let c = dot(way, sun); let bearing = normalize(S.sun.xz + 1e-5) * S.gone.x; let sunk = vec3<f32>(bearing.x, S.gone.y, bearing.y); let c2 = dot(way, sunk);
        for (var i = 0; i < 40; i++) {
          let a = f32(i) / 40.0; let b = f32(i + 1) / 40.0; let p = p0 + way * far * (a * a + b * b) * 0.5; let long1 = far * (b * b - a * a); let height = length(p) - GROUND; let k = airAt(height);
          let one = exp(-k.lost * long1); let all = textureSampleLevel(bounced, smooth1, vec2<f32>(dot(normalize(p), sun) * 0.5 + 0.5, sqrt(clamp(height / (TOP - GROUND), 0.0, 1.0))), 0.0).rgb;
          let lit = through(p, sun) * (k.small * smallPhase(c) + k.large * mix(largePhase(c, 0.76), largePhase(c, -0.1), 0.15)) + all * (k.small + k.large); let share = left * (1.0 - one) / max(k.lost, vec3<f32>(1e-7));
          sum += share * lit;
          if (S.its.w > 0.0) { let more = textureSampleLevel(bounced, smooth1, vec2<f32>(dot(normalize(p), sunk) * 0.5 + 0.5, sqrt(clamp(height / (TOP - GROUND), 0.0, 1.0))), 0.0).rgb; late += share * (through(p, sunk) * (k.small * smallPhase(c2) + k.large * mix(largePhase(c2, 0.76), largePhase(c2, -0.1), 0.15)) + more * (k.small + k.large)); }
          left *= one;
        }
        let cloudy = S.strength.xyz * vec3<f32>(0.030, 0.0325, 0.0355) * (0.80 + 0.32 * max(0.0, way.y));
        let sum0 = sum; sum *= mix(vec3<f32>(1.05, 0.945, 1.03), vec3<f32>(1.12, 0.86, 1.04), 1.0 - smoothstep(0.03, 0.09, sun.y));
        sum = mix(sum0, sum, smoothstep(0.012, 0.05, sun.y)); // his rosy evening ends with the sun: what comes after it is blue
        textureStore(out, cell, vec4<f32>(mix(cooled(sum) * S.strength.xyz * S.more.x + cooled(late) * S.its.xyz, cloudy, S.strength.w), (1.0 - S.strength.w) * smoothstep(0.04, 0.16, sun.y) * step(9.0, S.strength.x))); }`, [this.S, this.map0, this.bounced, smooth], this.rects); // the last number: how clear a day it is (`skyColor` in look.js)
    this.gathering = new Job(device, 'wobble sky light', `${air}${way}${PLACES}
      @group(0) @binding(1) var out: texture_storage_2d<rgba16float, write>; @group(0) @binding(2) var sky: texture_2d<f32>; @group(0) @binding(3) var smooth1: sampler;
      ${head} let at = (vec2<f32>(id.xy) + 0.5) / 64.0; let facing = wayOf(at); let a = normalize(cross(facing, select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(facing.y) < 0.9))); let b = cross(facing, a); var sum = vec3<f32>(0.0) + S.sun.w * 0.0;
        for (var i = 0; i < 160; i++) {
          let t = (f32(i) + 0.5) / 160.0; let r = sqrt(t); let angle = f32(i) * 2.39996; let way = a * cos(angle) * r + b * sin(angle) * r + facing * sqrt(1.0 - t);
          if (way.y > 0.0) { sum += textureSampleLevel(sky, smooth1, wbSkyPlace(way, S.sun.xyz), 0.0).rgb; } else { sum += S.snow.rgb; }
        }
        let all = sum / 160.0; let l = vec3<f32>(0.2126, 0.7152, 0.0722); let eye = S.more.yzw / max(dot(S.more.yzw, l), 1e-6) * dot(all, l);
        textureStore(out, id.xy, vec4<f32>(mix(all, eye, S.snow.w), 1.0)); }`, [this.S, this.light0, this.map0, smooth]);
  }
  /** The sky worked out last is the one that is seen from now on. */
  show() {
    const e = this.device.createCommandEncoder();
    e.copyTextureToTexture({ texture: this.map0 }, { texture: this.map }, [256, 256]);
    e.copyTextureToTexture({ texture: this.light0 }, { texture: this.light }, [64, 64]);
    this.device.queue.submit([e.finish()]);
  }
  // Long after sunset this sky has next to no red left (4 % of its blue), and snow alone lay petrol green among blue trees and roofs. An eye sees little colour in the dark:
  // with the last light the sky's light on snow takes the hue of the night that everything else stands in (`hue`, `much`), as bright as before and from every side.
  /** sun: direction [x, y, z]; the rest as in lights.js. tint: colour of the sky's own light, snow: how much of it the snow below throws back. gone: the sun that has set while the moon shines: { along: 1 on the moon's side, -1 across, up, bright, snow }. Returns the colour of the sunlight that reaches the snow. The pictures follow in `step`. */
  update(sun, { bright, dust, gray, dim, tint = [1, 1, 1], snow = 1 }, gone, { hue = [1, 1, 1], much = 0 } = {}) {
    const { device } = this, color = sunlightThrough(Math.max(sun[1], -0.012), dust).map((left, i) => ((left * bright[i]) / Math.PI) * (1 - 0.97 * gray) * Math.min(1, Math.max(0, (sun[1] + 0.012) / 0.024))),
      flat = Math.max(0, sun[1]), below = color.map((c, i) => c * flat * 0.2 + bright[i] * [0.0015, 0.0021, 0.0033][i] * dim * (1 + 12 * gray) * snow + (gone?.snow[i] ?? 0));
    device.queue.writeBuffer(this.S, 0, new Float32Array([...sun, dust, ...bright, gray, ...below, much, dim, ...hue, gone?.along ?? 0, gone?.up ?? 0, tint[1], tint[2], ...(gone?.bright ?? [0, 0, 0]), gone ? 1 : 0]));
    this.row = 0; this.dusty = dust !== this.dust; this.dust = dust;
    this.color = color;
    return color;
  }
  /** Once a picture: a quarter of the sky that is not seen yet (in one go it took 3 ms, again and again while the weather changes), with the last quarter how much light it throws. all: the whole of it now. True when it is done: then it can be measured, and shown. */
  step(all) {
    if (this.row >= 256) return false;
    const { device, row } = this, rows = all ? 256 - row : ROWS, e = device.createCommandEncoder(), p = e.beginComputePass({ label: 'sky of the snow' });
    if (this.dusty) { this.dusty = false; this.bouncing.run(p, 4, 4); }
    this.scattering.over(p, [0, row, 256, rows]);
    this.row += rows;
    if (this.row >= 256) this.gathering.run(p, 8, 8);
    p.end();
    this.rects.send();
    device.queue.submit([e.finish()]);
    return this.row >= 256;
  }
}

