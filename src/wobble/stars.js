import * as THREE from 'three/webgpu';
import { NOISE } from './noise.js';
import { PLACES } from './sky.js';
import { EYE, MAPS } from './glints.wgsl.js';
import { Eye, Kept, compute, mapsOf, over } from './glints.js';
// Snow crystals lying on top of the snow: six-armed stars, most of them broken, plates and needles, a few millimetres wide. Port of snow/stars.mjs of wobble-fx (MIT, see LICENSE).
// They fill the ground round the spot the lens looks at, and are only there close up. The shapes are the original's; drawn corner by corner 25 000 of them took ten times the time of everything else,
// so each shape is laid out once as a small picture (which way its faces point, how much of a point it covers), and every crystal is one flat piece with that picture on it.
const KINDS = 6, SIDE = 128, FINE = 4, WIDE1 = 1.08, MIPS = 7, COUNT = 150000, ROOM = 0.0023 * Math.sqrt(KINDS), ACROSS = Math.floor(Math.sqrt(COUNT / KINDS)), MOST = 60000, REACH = 1.6, BU = globalThis.GPUBufferUsage, TU = globalThis.GPUTextureUsage;
function seeded(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Up to six arms, each a thin blade with pairs of side branches that get shorter towards the tip. */
function star(random, arms) {
  const points = [], pairs = 2 + Math.floor(random() * 4), longest = 0.3 + 0.3 * random(), first = 0.22 + 0.2 * random(), thick = 0.035 + 0.03 * random(), core = 0.1 + 0.18 * random();
  const blade = (x0, z0, x1, z1, wide) => {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = (-dz / l) * wide, nz = (dx / l) * wide, mx = x0 + dx * 0.7, mz = z0 + dz * 0.7;
    for (const s of [1, -1]) points.push(x0, 0.012, z0, x0 + nx * s, 0, z0 + nz * s, mx + nx * s * 0.9, 0, mz + nz * s * 0.9, x0, 0.012, z0, mx + nx * s * 0.9, 0, mz + nz * s * 0.9, x1, 0.004, z1); // a ridge runs along the middle
  };
  for (let i = 0; i < arms; i++) {
    const a = (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), b = a + Math.PI / 3;
    blade(0, 0, c, s, thick);
    points.push(0, 0.014, 0, c * core, 0.004, s * core, Math.cos(b) * core, 0.004, Math.sin(b) * core);
    for (let k = 0; k < pairs; k++) {
      const along = first + ((1 - first) * (k + 0.3)) / pairs, long = longest * (1 - along * 0.75) * (0.8 + 0.4 * Math.sin(k * 2.1 + pairs));
      for (const side of [-1, 1]) { const d = a + (side * Math.PI) / 3; blade(c * along, s * along, c * along + Math.cos(d) * long, s * along + Math.sin(d) * long, thick * 0.72); }
    }
  }
  return points;
}
/** A six-sided plate with a raised rim and ribs. */
function plate(random) {
  const points = [], inner = 0.55 + 0.2 * random(), at = (angle, r, y) => [Math.cos(angle) * r, y, Math.sin(angle) * r];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, b = a + Math.PI / 3, A = at(a, inner * 0.72, 0), B = at(b, inner * 0.72, 0), C = at(a, 0.8, 0.09), D = at(b, 0.8, 0.09), E = at(a, 0.92, 0), F = at(b, 0.92, 0);
    points.push(...at(0, 0, 0.02), ...A, ...B, ...A, ...C, ...D, ...A, ...D, ...B, ...C, ...E, ...F, ...C, ...F, ...D);
  }
  return points;
}
const needle = () => [...new THREE.CylinderGeometry(0.055, 0.045, 1.9, 6, 1).rotateZ(Math.PI / 2).toNonIndexed().attributes.position.array];
/** One shape from above, at every size: x and z of its faces (times the cover), nothing, cover. */
function pictures(points) {
  const n = SIDE * FINE, high = new Float32Array(n * n).fill(-9), lean = new Float32Array(n * n * 2), to = v => ((v / WIDE1) * 0.5 + 0.5) * n;
  for (let i = 0; i < points.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = points.slice(i, i + 9), ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1); if (Math.abs(ny) < 1e-9) continue;
    nx /= l; nz /= l;
    const X = [ax, bx, cx].map(to), Z = [az, bz, cz].map(to), area = (X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0]);
    if (Math.abs(area) < 1e-6) continue;
    for (let z = Math.max(0, Math.floor(Math.min(...Z))); z <= Math.min(n - 1, Math.max(...Z)); z++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(n - 1, Math.max(...X)); x++) {
      const px = x + 0.5, pz = z + 0.5, b = ((px - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (pz - Z[0])) / area, c = ((X[1] - X[0]) * (pz - Z[0]) - (px - X[0]) * (Z[1] - Z[0])) / area;
      if (b < 0 || c < 0 || b + c > 1) continue;
      const y = ay + (by - ay) * b + (cy - ay) * c, k = z * n + x;
      if (y > high[k]) { high[k] = y; lean[k * 2] = nx; lean[k * 2 + 1] = nz; }
    }
  }
  const out = [];
  for (let m = 0; m < MIPS; m++) {
    const side = SIDE >> m, step = n / side, d = new Uint8Array(side * side * 4);
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      let sx = 0, sz = 0, all = 0;
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) { const k = (z * step + j) * n + x * step + i; if (high[k] > -8) { all++; sx += lean[k * 2] * 0.5 + 0.5; sz += lean[k * 2 + 1] * 0.5 + 0.5; } }
      d.set([sx, sz, 0, all].map(v => Math.round((v / step ** 2) * 255)), (z * side + x) * 4);
    }
    out.push(d);
  }
  return out;
}
let drawn; // 0.1 s of work: whoever asks first (src/ahead.js) does it, the second takes it along
const shapesOnce = () => {
  const random = seeded(31), all = drawn ?? [() => star(random, 6), () => star(random, 2), () => star(random, 3), () => star(random, 1), () => plate(random), needle].map(make => pictures(make()));
  drawn = drawn ? null : all;
  return all;
};
const STAR = 'struct Star { place: vec4<f32>, side: vec4<f32>, ahead: vec4<f32>, more: vec4<f32> }'; // where, half its width; its two ways, kind and brightness; sun, sharpness, cover
const choose = `${EYE}${NOISE}${MAPS}${STAR}
struct Draw { corners: u32, count: atomic<u32>, first: u32, base: u32 }
@group(0) @binding(12) var<storage, read_write> stars: array<Star>; @group(0) @binding(13) var<storage, read_write> todo: Draw;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let count = ${ACROSS * ACROSS}u; let kind = i32(id.x / count); if (kind >= ${KINDS}) { return; } let index = i32(id.x % count); let L = E.level[0];
  let square = vec2<i32>(index % ${ACROSS}, index / ${ACROSS}) - ${ACROSS / 2}; var seed = wbSeed(L.cell + square + kind * 5167); let px = wbRandom(&seed); let pz = wbRandom(&seed);
  let flat1 = (vec2<f32>(square) + vec2<f32>(px, pz)) * L.size; let p = L.corner + flat1; let whole = L.reach; let room = length(flat1) / ${(ACROSS * ROOM * 0.5).toFixed(5)};
  let luck = wbRandom(&seed); if (whole < 0.01 || luck < smoothstep(0.45, 1.0, room) || ((kind == 0 || kind == 4) && luck > 0.42)) { return; } // they thin out towards the edge, so no border shows
  var size = (0.0007 + 0.0029 * pow(wbRandom(&seed), 4.0)) * whole; if (kind == 4) { size *= 0.62; } if (byNear(p) < 0.5) { return; }
  let slope = textureSampleLevel(nearD, smooth1, nearUv(p), 1.0).xy; let r1 = wbRandom(&seed); let r2 = wbRandom(&seed); let up = normalize(vec3<f32>(-slope.x, 1.0, -slope.y) + (vec3<f32>(r1, 0.5, r2) - 0.5) * 2.3);
  let side0 = normalize(cross(up, vec3<f32>(0.0, 0.1, 1.0))); let ahead0 = cross(side0, up); let turn = wbRandom(&seed) * 6.283; let side = side0 * cos(turn) + ahead0 * sin(turn); let ahead = ahead0 * cos(turn) - side0 * sin(turn);
  let ground = heightAt(p, 1.0, 0.004); let lies = size * (0.25 + 0.5 * wbRandom(&seed)); let place = vec3<f32>(p.x, ground + lies, p.y); let bright = wbRandom(&seed); let far = length(place);
  let b = project(place); let sunny0 = sunOnSnow(b, 0.05); if (sunny0 < 0.0) { return; }
  let shade = textureSampleLevel(nearL, smooth1, nearUv(p), 0.0).b; let soft1 = place.y - heightAt(p, 1.0, 0.02) + 0.010 - shade;
  let sunny = max(smoothstep(-0.001, 0.004, lies - shade), smoothstep(0.62, 0.80, bright) * smoothstep(-0.018, 0.018, soft1)) * sunny0; // where the snow slopes away from the sun, only the ones that stand up catch it
  let sharp = 1.0 - 0.75 * smoothstep(6.0, 22.0, discOf(far)); let points = size * E.back.w / far; let grow = max(1.0, 0.9 / points); // never narrower than the points of the picture: then it covers less instead
  let n = atomicAdd(&todo.count, 1u); if (n >= ${MOST}u) { return; } stars[n] = Star(vec4<f32>(place, size * grow * ${WIDE1}), vec4<f32>(side, f32(kind)), vec4<f32>(ahead, bright), vec4<f32>(sunny, sharp, 1.0 / (grow * grow), 0.0)); }`;
const bound = `struct Draw { corners: u32, count: u32, first: u32, base: u32 }
@group(0) @binding(0) var<storage, read_write> todo: Draw;
@compute @workgroup_size(1) fn main() { todo.count = min(todo.count, ${MOST}u); }`;
const paint = `${EYE}${STAR}
@group(0) @binding(1) var<storage, read> stars: array<Star>; @group(0) @binding(2) var shapes: texture_2d_array<f32>; @group(0) @binding(3) var smooth1: sampler; @group(0) @binding(4) var skies: texture_2d<f32>; @group(0) @binding(5) var skyLight: texture_2d<f32>; @group(0) @binding(6) var mark: texture_2d<f32>;
${PLACES}
struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>, @location(1) near: vec3<f32>, @location(2) @interpolate(flat) k: u32 }
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> V {
  let s = stars[k]; let c = vec2<f32>(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0; var o: V; o.near = s.place.xyz + (s.side.xyz * c.x + s.ahead.xyz * c.y) * s.place.w; let b = project(o.near); let deep = E.view.w / max(b.z, 1e-3) - E.view.z;
  o.pos = vec4<f32>(b.xy, clamp(deep, 0.0, 1.0) * b.z, b.z); o.uv = c * 0.5 + 0.5; o.k = k; return o; }
fn skyAt(way: vec3<f32>) -> vec3<f32> { return textureSampleLevel(skies, smooth1, wbSkyPlace(way, E.sun.xyz), 0.0).rgb; }
@fragment fn frag(v: V) -> @location(0) vec4<f32> {
  let s = stars[v.k]; let t = textureSample(shapes, smooth1, v.uv, i32(s.side.w)); let c = vec2<i32>(v.pos.xy / E.view.xy * vec2<f32>(textureDimensions(mark))); if (t.a < 0.02 || textureLoad(mark, c, 0).a < 1.9) { discard; } // a hand or a boot before it
  let lean = t.xy / t.a * 2.0 - 1.0; var up = normalize(s.side.xyz * lean.x + cross(s.ahead.xyz, s.side.xyz) * sqrt(max(0.05, 1.0 - dot(lean, lean))) + s.ahead.xyz * lean.y); let view = -normalize(v.near); if (dot(up, view) < 0.0) { up = -up; }
  let sun = E.sun.xyz; let sunColor = E.sunC.rgb; let bright = s.ahead.w; var sunny = s.more.x;
  // Clear ice shows what lies under it, mirrors the sky at a slant and flashes when a face lines up with the sun.
  let slant = pow(max(0.0, 1.0 - abs(dot(up, view))), 2.5); let lines = pow(max(0.0, dot(reflect(-view, up), sun)), 180.0); let onward = pow(max(0.0, dot(-view, sun)), 3.0);
  var mirrored = reflect(-view, vec3<f32>(up.x, abs(up.y), up.z)); mirrored.y = max(mirrored.y, 0.75 * (1.0 - sunny)); sunny *= s.more.y; // down in the shade it cannot see the bright sky low round the sun, only the blue above
  var color = sunColor * sunny * (0.06 + 0.72 * abs(dot(up, sun)) + 0.50 * onward) + textureSampleLevel(skyLight, smooth1, wbSkyPlace(up, sun), 0.0).rgb * 1.7 + skyAt(normalize(mirrored)) * (0.15 + 0.9 * slant);
  color += sunColor * sunny * lines * 14.8 * mix(vec3<f32>(1.0), 0.5 + 0.5 * cos(6.283 * (bright * 3.0 + vec3<f32>(0.0, 0.33, 0.67))), 0.35); // the colours of a flash: one of Inigo Quilez's cosine palettes
  let a = clamp(0.34 + 0.5 * slant + lines + 0.3 * bright, 0.0, 1.0) * t.a * s.more.z; return vec4<f32>(color * (0.66 + 0.66 * bright) * E.deep.w * a, a); }`;
export class Stars {
  flies = false;
  focus = 0.6;
  blur = 0;
  /** snow: WobbleSnow */
  constructor(device, snow) {
    Object.assign(this, { device, snow });
    this.eye = new Eye(device); this.middle = new THREE.Vector2();
    this.choose = compute(device, 'stars choose', choose); this.bound = compute(device, 'stars bound', bound);
    const module = device.createShaderModule({ label: 'stars paint', code: paint });
    this.drawn = new Kept(device.createRenderPipeline({ label: 'stars paint', layout: 'auto', vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: 'rgba16float', blend: { color: over, alpha: over } }] }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' } }));
    this.todo = device.createBuffer({ size: 16, usage: BU.STORAGE | BU.INDIRECT | BU.COPY_DST | BU.COPY_SRC });
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.shapes = device.createTexture({ size: [SIDE, SIDE, KINDS], format: 'rgba8unorm', mipLevelCount: MIPS, usage: TU.TEXTURE_BINDING | TU.COPY_DST });
    shapesOnce().forEach((all, z) => all.forEach((d, mipLevel) => device.queue.writeTexture({ texture: this.shapes, mipLevel, origin: [0, 0, z] }, d, { bytesPerRow: (SIDE >> mipLevel) * 4 }, [SIDE >> mipLevel, SIDE >> mipLevel])));
  }
  step(e, o) {
    const { cam } = this.snow; cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements, away = this.#aim(o, { eye: cam.position, back: [m[8], m[9], m[10]] }), k = Math.min(1, Math.max(0, (REACH - away) / 0.5));
    this.reach = k * k * (3 - 2 * k);
    this.flies = this.reach > 0.01;
  }
  /** Where the lens looks at, when that is close enough. */
  #aim(o, { eye, back }) {
    if (!(eye.y - o.height(eye.x, eye.z) < REACH + 0.3)) return Infinity;
    for (let t = 0.05; t < REACH; t += 0.03) { const x = eye.x - back[0] * t, z = eye.z - back[2] * t; if (eye.y - back[1] * t < o.height(x, z)) { this.middle.set(x, z); return t; } }
    return Infinity;
  }
  seen(pass, o, view) {
    const { device, eye, reach } = this;
    this.stars ??= device.createBuffer({ size: MOST * 64, usage: BU.STORAGE }); // only from the first time he looks closely
    eye.look({ ...o, sunC: this.snow.look.sunColor.value }, view, { focus: this.focus, blur: this.blur });
    const { x, y } = this.middle, cx = Math.floor(x / ROOM), cz = Math.floor(y / ROOM), a = 12 * 4;
    eye.i[a] = cx; eye.i[a + 1] = cz; eye.f[a + 2] = cx * ROOM - view.eye.x; eye.f[a + 3] = cz * ROOM - view.eye.z; eye.f[a + 4] = reach; eye.f[a + 5] = ROOM;
    eye.send();
    device.queue.writeBuffer(this.todo, 0, new Uint32Array([4, 0, 0, 0]));
    pass.setPipeline(this.choose.pipe); pass.setBindGroup(0, this.choose.group(device, [eye.buffer, ...mapsOf(this.snow).map((t, i) => (i < 3 || i === 4 ? t : null)), this.smooth, view.depth, view.mark, this.stars, this.todo])); pass.dispatchWorkgroups(Math.ceil((KINDS * ACROSS * ACROSS) / 64));
    pass.setPipeline(this.bound.pipe); pass.setBindGroup(0, this.bound.group(device, [this.todo])); pass.dispatchWorkgroups(1);
  }
  paint(r, o, view) {
    r.setPipeline(this.drawn.pipe); r.setBindGroup(0, this.drawn.group(this.device, [this.eye.buffer, this.stars, this.shapes, this.smooth, this.snow.air1.map, this.snow.air1.light, view.mark])); r.drawIndirect(this.todo, 0);
  }
  get bytes() { return (this.stars ? MOST * 64 : 0) + SIDE * SIDE * 4 * KINDS * 1.34; }
}
