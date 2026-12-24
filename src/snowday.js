import * as THREE from 'three/webgpu';
import { texture, uniform, wgslFn } from 'three/tsl';

const calm = { tracked: 0, lumps: 0, scraped: 0, fresh: 0 };
// Films without a recorded surface get a simple estimate from opening time.
// A clock or weather system can override each part with terrain.snowDay.set().
export function filmSnow(hour) {
  const ridden = THREE.MathUtils.smoothstep(hour, 8.5, 14);
  return { tracked: ridden, lumps: ridden, scraped: 0.8 * ridden, fresh: 0 };
}

// A bed of broken snow in metres. Press irregular, overlapping clods into a
// periodic height field. Use its derivatives for light and the actual heights
// for the mesh and short shadows. The two beds have different sizes and axes.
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
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      data[i * 4] = 128 + (h[at(x + 1, y)] - h[at(x - 1, y)]) * 6400;
      data[i * 4 + 1] = 128 + (h[at(x, y + 1)] - h[at(x, y - 1)]) * 6400;
      data[i * 4 + 2] = h[i] * 2048;
      data[i * 4 + 3] = 255;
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
  shadow(p, slope, px, groomed, sun, ss) {
    return snowShadow({ p, slope, px, groomed, sun, amount: this.amount, bed: this.bed, ss });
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
    const busy = next.fresh < 1 && next.tracked + next.lumps + next.scraped > 0;
    if (busy && this.bed.value.image.width === 1) this.bed.value = clods();
    this.switchSurface?.(busy);
    this.terrain.paint?.level.forEach(level => (level.x = null));
  }
  height(p, radius, ctl, u, ss) {
    return raised({ p, radius, ss, ctl: texture(ctl), uv: u, amount: this.amount, bed: this.bed });
  }
}

// The vertex grid is 1.56 cm at its finest. Only lift it by the broad bed,
// with a continuous fade shared by the two rings at every join.
const raised =
  wgslFn(`fn raised(p: vec2<f32>, ctl: texture_2d<f32>, uv: vec2<f32>, amount: vec4<f32>, bed: texture_2d<f32>, ss: sampler, radius: f32) -> f32 {
  if (amount.y <= 0.0 || radius > 9.0) { return 0.0; }
  let mask = textureSampleLevel(ctl, ss, uv, 0.0).r;
  let h = textureSampleLevel(bed, ss, p / 5.73, clamp(log2(radius * 0.85), 0.8, 3.5)).z;
  return (h * 0.041 - 0.005) * amount.y * (1.0 - amount.w) * smoothstep(0.26, 0.95, mask) * (1.0 - smoothstep(3.5, 9.0, radius));
}`);

// Each family of paths uses a fixed world axis, weighted by the local fall
// line. Turning the coordinate system with the slope would tear the tracks.
// Lateral travel stays inside its strip, including the shoulder on both sides.
export const snowRelief = /* wgsl */ `
fn oldCuts(p: vec2<f32>, fall: vec2<f32>, px: f32, amount: f32, loose: f32) -> vec4<f32> {
  var gradient = vec2<f32>(0.0);
  var packed = 0.0;
  var heaped = 0.0;
  for (var i = 0; i < 10; i++) {
    let id = f32(i);
    let angle = 0.18 + id * 0.942478;
    let along = vec2<f32>(sin(angle), cos(angle));
    let side = vec2<f32>(along.y, -along.x);
    let across = dot(side, p) + id * 13.9;
    let forward = dot(along, p);
    let span = 3.1 + fract(id * 0.618) * 3.7;
    let row = floor(across / span);
    let key = vec2<f32>(row, id * 17.1);
    let a = hash(key + 5.0);
    let b = hash(key + 21.0);
    let c = hash(key + 39.0);
    let freq = 6.283185 / (17.0 + 25.0 * a);
    let amp = (span * 0.5 - 0.55) * (0.46 + 0.53 * b);
    let phase = forward * freq + 13.0 * c + 0.65 * sin(forward * 0.099 + 16.0 * b);
    let delta = across - (row + 0.5) * span - amp * sin(phase);
    if (abs(delta) > 0.74) { continue; }
    let dv = amp * cos(phase) * (freq + 0.06435 * cos(forward * 0.099 + 16.0 * b));
    let scale = inverseSqrt(1.0 + dv * dv);
    let ski = c < 0.59;
    let edge = abs(sin(phase));
    let halfWidth = select(mix(0.115, 0.029, edge * b), 0.035 + 0.01 * b, ski);
    let u = delta * scale;
    let d = select(u, abs(u) - 0.135 - 0.077 * a, ski);
    let width = halfWidth + px * 0.52;
    let q = d / width;
    if (abs(q) > 4.0) { continue; }
    let axis = (side - dv * along) * scale * select(1.0, sign(u), ski);
    let pressure = 0.62 + 0.38 * sin(0.34 * forward + 9.0 * a);
    let flow = abs(dot(along, fall));
    let strength = amount * (0.32 + 0.68 * smoothstep(0.48, 0.92, flow)) * (0.44 + 0.56 * pressure);
    let depth = (0.012 + 0.015 * edge) * strength * halfWidth / width;
    // A pressed bed with soft walls and loose material pushed out of it.
    let edgeQ = abs(q) - 0.89;
    let outQ = abs(q) - 1.62;
    let wall = exp(-12.0 * edgeQ * edgeQ);
    let lip = exp(-1.55 * outQ * outQ);
    let pile = lip * (0.12 + 0.34 * loose);
    gradient += axis * sign(q) * depth / width * (1.72 * wall - 3.1 * outQ * pile);
    packed = max(packed, strength * (1.0 - smoothstep(0.47, 1.16, abs(q))));
    heaped += strength * pile;
  }
  return vec4<f32>(gradient, packed, heaped);
}
fn churn(p: vec2<f32>, slope: vec2<f32>, lane: vec4<f32>, px: f32, day: vec4<f32>, bed: texture_2d<f32>, ss: sampler, nt: texture_3d<f32>, ns: sampler, crumb: texture_2d<f32>) -> vec3<f32> {
  let fall = normalize(-slope + vec2<f32>(0.0001, 0.0001));
  let broad = nz(nt, ns, vec3<f32>(p / 3.5, 1.3)).x;
  let torn = nz(nt, ns, vec3<f32>(p / 0.39, 2.7));
  let centre = 1.0 - smoothstep(7.0, 45.0, abs(lane.x));
  let traffic = mix(0.76, 1.0, max(centre, step(900.0, lane.x)));
  let polish = day.z * smoothstep(0.60, 0.83, broad * 0.52 + torn.x * 0.48);
  var path = vec4<f32>(0.0);
  if (px < 0.32 && day.x > 0.0) {
    path = oldCuts(p, fall, px * 0.62, day.x * traffic * (1.0 - smoothstep(0.14, 0.32, px)), torn.x);
  }
  let r = mat2x2<f32>(0.8, 0.6, -0.6, 0.8);
  let m = textureSampleLevel(bed, ss, p / 5.73, log2(px * 144.0));
  let f = textureSampleLevel(bed, ss, r * p / 1.14, log2(px * 738.0));
  let fragments = textureSampleLevel(crumb, ss, p / 1.38, log2(px * 1140.0));
  // Smooth scraped patches break up the banks of loose snow.
  let bank = smoothstep(0.17, 0.70, torn.x * 0.64 + broad * 0.36);
  let loose = day.y * traffic * (1.0 - polish) * (1.0 - 0.99 * path.z + 0.85 * path.w);
  let cover = loose * (0.58 + 0.63 * bank);
  let large = (m.xy - 0.502) * 0.44;
  let small = transpose(r) * (f.xy - 0.502) * 1.44;
  let crumbs = (fragments.xy - 0.502) * 4.6;
  let pushed = torn.yz * 0.033 * (1.0 - smoothstep(0.04, 0.19, px));
  let grad = (large + small + crumbs + pushed) * cover + path.xy;
  let shade = 1.0 - 0.145 * day.y - 0.33 * path.z - 0.17 * polish + loose * (0.19 * (m.z - 0.13) + 1.30 * (f.z - 0.13) + 3.0 * (fragments.z - 0.50) + 0.085 * (torn.x - 0.5));
  return vec3<f32>(grad, max(shade, 0.42));
}
`;

export const addSnow = /* wgsl */ `
  if (day.x + day.y + day.z > 0.0 && groomed > 0.26 && pm < 1.25) {
    let strength = smoothstep(0.26, 0.95, groomed) * (1.0 - day.w) * (1.0 - smoothstep(0.55, 1.25, pm)) * (1.0 - smoothstep(0.06, 0.20, road));
    let drift = churn(p, g.yz, lane, pm, day, bed, ss, nt, ns, crumbT);
    sg += vec3<f32>(drift.x, 0.0, drift.y) * strength;
    ridden *= mix(1.0, drift.z, strength);
  }
`;

// The sun moves even when the painted snow stays still. March just above
// the bed along the sun ray, allowing for the pitch of the underlying run.
const snowShadow =
  wgslFn(`fn snowShadow(p: vec2<f32>, slope: vec2<f32>, px: f32, groomed: f32, sun: vec3<f32>, amount: vec4<f32>, bed: texture_2d<f32>, ss: sampler) -> f32 {
  if (amount.y <= 0.0 || px >= 0.095 || groomed <= 0.26) { return 1.0; }
  let flat = max(0.001, length(sun.xz));
  let dir = sun.xz / flat;
  let rise = sun.y / flat - dot(slope, dir);
  let amp = smoothstep(0.26, 0.95, groomed) * amount.y * (1.0 - amount.w);
  let level = log2(px * 144.0);
  let h = textureSampleLevel(bed, ss, p / 5.73, level).z;
  var diff = 0.0;
  for (var i = 0; i < 5; i++) {
    let d = 0.012 * exp2(f32(i) * 0.8);
    let next = textureSampleLevel(bed, ss, (p + d * dir) / 5.73, max(level, f32(i) * 0.44)).z;
    diff = max(diff, (next - h) * 0.041 * amp - rise * d);
  }
  return 1.0 - 0.36 * smoothstep(0.0005, 0.008, diff) * (1.0 - smoothstep(0.028, 0.095, px)) * amp;
}`);
