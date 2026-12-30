import * as THREE from 'three/webgpu';
import { NOISE } from './noise.js';
import { picture, level } from './job.js';
// Two tiles that repeat over all snow, made once at the start (crystals.mjs of wobble-fx, MIT, see LICENSE).
export const TILE = 0.3; // metres across the crystals
const CELLS = 1024, MIPS = 9;
// A picture of 64 bits a point costs the chip twice as much to read as one of 32, and the snow near the eye reads these two up to twelve times a point. So the crystals keep ten bits a number (a thousandth, less than the picture can show),
// with a nought that comes out as nought; and what clods and calm skin are tipped by lies in two layers of 32 bits, so that snow nobody has touched reads only its skin.
const NOUGHT = '512.0 / 1023.0';
/** What a read of the crystals means: x, y: which way the face leans, z: how high it lies. */
export const FACES = `* vec4<f32>(2.0, 2.0, 1.0, 1.0) - vec4<f32>(vec2<f32>(2.0 * ${NOUGHT}), 0.0, 0.0)`;

function seeded(seed) { // the same numbers as in the original, so it is the same heap
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const WHOLE = '@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }';
/** The same picture with all its smaller copies in another format. how: what becomes of a point v. */
function packed(device, from, format, mips, how) {
  const t = picture(device, from.width, format, { mips, draw: true }),
    module = device.createShaderModule({ code: `@group(0) @binding(0) var from1: texture_2d<f32>;
    ${WHOLE}
    @fragment fn fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> { let v = textureLoad(from1, vec2<i32>(at.xy), 0); return ${how}; }` }),
    pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } }), e = device.createCommandEncoder();
  for (let l = 0; l < mips; l++) {
    const p = e.beginRenderPass({ colorAttachments: [{ view: level(t, l), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    p.setPipeline(pipe);
    p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: level(from, l) }] }));
    p.draw(3);
    p.end();
  }
  device.queue.submit([e.finish()]);
  return t;
}
/** Smaller copies of a picture that was drawn: each point the middle of four. */
function shrink(device, t, format, mips, layer) {
  const code = `@group(0) @binding(0) var from1: texture_2d<f32>;
    ${WHOLE}
    @fragment fn fs(@builtin(position) at: vec4<f32>) -> @location(0) vec4<f32> { let c = vec2<i32>(at.xy) * 2; return 0.25 * (textureLoad(from1, c, 0) + textureLoad(from1, c + vec2<i32>(1, 0), 0) + textureLoad(from1, c + vec2<i32>(0, 1), 0) + textureLoad(from1, c + vec2<i32>(1, 1), 0)); }`,
    module = device.createShaderModule({ code }), pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } }), e = device.createCommandEncoder();
  for (let l = 1; l < mips; l++) {
    const p = e.beginRenderPass({ colorAttachments: [{ view: level(t, l, layer), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    p.setPipeline(pipe);
    p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: level(t, l - 1, layer) }] }));
    p.draw(3);
    p.end();
  }
  device.queue.submit([e.finish()]);
}
const plate = () => new THREE.CylinderGeometry(1, 1, 0.16, 6),
  needle = () => new THREE.CylinderGeometry(0.13, 0.1, 2, 6).rotateZ(Math.PI / 2);
function star() { // six arms, each with two pairs of side branches
  const points = [], bar = (x0, z0, x1, z1, wide) => {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), nx = (-dz / l) * wide, nz = (dx / l) * wide;
    points.push(x0 + nx, 0, z0 + nz, x0 - nx, 0, z0 - nz, x1, 0, z1);
  };
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3, ex = Math.cos(a), ez = Math.sin(a);
    bar(0, 0, ex, ez, 0.13);
    for (const [along, long] of [[0.45, 0.38], [0.7, 0.24]]) for (const side of [-1, 1]) {
      const b = a + (side * Math.PI) / 3;
      bar(ex * along, ez * along, ex * along + Math.cos(b) * long, ez * along + Math.sin(b) * long, 0.07);
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}
/** Thousands of ice plates, stars, needles and splinters dropped on a tile of 30 cm and seen from above: which way every face points, and how high it lies. */
export function crystals(device) {
  const random = seeded(7), t = picture(device, CELLS, 'rgba16float', { mips: MIPS, draw: true }), depth = device.createTexture({ size: [CELLS, CELLS], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT }),
    module = device.createShaderModule({ code: `
      struct Out { @builtin(position) at: vec4<f32>, @location(0) @interpolate(flat, either) face: vec3<f32>, @location(1) high: f32 }
      @vertex fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) a: vec4<f32>, @location(3) b: vec4<f32>, @location(4) c: vec4<f32>, @location(5) d: vec4<f32>) -> Out {
        let m = mat4x4<f32>(a, b, c, d); let w = m * vec4<f32>(p, 1.0); var o: Out; o.at = vec4<f32>(w.x * 2.0, -w.z * 2.0, 0.5 - w.y * 10.0, 1.0); o.face = (m * vec4<f32>(n, 0.0)).xyz; o.high = w.y; return o; }
      @fragment fn fs(o: Out) -> @location(0) vec4<f32> { var n = normalize(o.face); if (n.y < 0.0) { n = -n; } return vec4<f32>(n.xz, clamp(o.high * 16.0 + 0.5, 0.0, 1.0), 1.0); }` }),
    pipe = device.createRenderPipeline({ label: 'crystals', layout: 'auto',
      vertex: { module, entryPoint: 'vs', buffers: [
        { arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] },
        { arrayStride: 64, stepMode: 'instance', attributes: [0, 1, 2, 3].map(i => ({ shaderLocation: 2 + i, offset: 16 * i, format: 'float32x4' })) }] },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } }),
    fill = data => { const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data); return b; },
    e = device.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [{ view: level(t, 0), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0.3, 0.5] }], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' } }),
    place = new THREE.Matrix4(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), at = new THREE.Vector3(), gone = [];
  p.setPipeline(pipe);
  for (const [shape, count, [small, large]] of [[plate(), 2600, [0.0036, 0.01]], [star(), 1900, [0.0055, 0.013]], [needle(), 2400, [0.004, 0.01]], [new THREE.IcosahedronGeometry(1, 0), 5200, [0.0016, 0.0042]]]) {
    const flat = shape.index ? shape.toNonIndexed() : shape;
    flat.computeVertexNormals();
    const P = flat.attributes.position, N = flat.attributes.normal, corners = new Float32Array(P.count * 6), all = new Float32Array(count * 4 * 16);
    for (let i = 0; i < P.count; i++) corners.set([P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i)], i * 6);
    let next = 0;
    for (let i = 0; i < count; i++) {
      const x = random() - 0.5, z = random() - 0.5, y = (random() - 0.5) * 0.022, scale = small + (large - small) * random() ** 2.2;
      turn.setFromEuler(new THREE.Euler((random() - 0.5) * 2.1, random() * 6.283, (random() - 0.5) * 2.1, 'YXZ')); // roughly flat, every one at its own tilt
      size.setScalar(scale);
      for (const dx of [0, x > 0 ? -1 : 1]) for (const dz of [0, z > 0 ? -1 : 1]) place.compose(at.set(x + dx, y, z + dz), turn, size).toArray(all, 16 * next++); // what hangs over an edge comes in on the other side
      random();
    }
    const a = fill(corners), b = fill(all);
    gone.push(a, b);
    p.setVertexBuffer(0, a);
    p.setVertexBuffer(1, b);
    p.draw(P.count, next);
  }
  p.end();
  device.queue.submit([e.finish()]);
  shrink(device, t, 'rgba16float', MIPS);
  const own = packed(device, t, 'rgb10a2unorm', MIPS, `vec4<f32>(v.xy * 0.5 + ${NOUGHT}, v.z, 1.0)`);
  device.queue.onSubmittedWorkDone().then(() => [...gone, depth, t].forEach(x => x.destroy()));
  return own;
}
/** Clumps of a few millimetres to a few centimetres heaped on each other: how high they are, and how they tip the surface (first layer). In the second layer the skin of snow nobody has touched: flakes that have settled into soft round tufts, no block and no crease among them. */
export function clods(device) {
  const heights = picture(device, CELLS, 'r16float', { mips: MIPS, draw: true }), slopes = picture(device, [CELLS, CELLS, 2], 'rg16float', { mips: MIPS, draw: true }),
    module = device.createShaderModule({ code: `${NOISE}
      fn pile(q: vec2<f32>, across: i32, salt: i32) -> f32 {
        let p = q * f32(across); let cell = vec2<i32>(floor(p)); var top = 0.0;
        for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
          let c = cell + vec2<i32>(x, y); var seed = wbSeed((c % across + across) % across + salt); let mx = wbRandom(&seed); let my = wbRandom(&seed); let middle = vec2<f32>(c) + 0.1 + 0.8 * vec2<f32>(mx, my);
          let r0 = wbRandom(&seed); let radius = 0.24 + 0.62 * r0 * r0; let stretch = 0.7 + 0.6 * wbRandom(&seed); let angle = 6.283 * wbRandom(&seed); let d = p - middle;
          var away = vec2<f32>(cos(angle) * d.x + sin(angle) * d.y, -sin(angle) * d.x + cos(angle) * d.y); away.x *= stretch;
          let tall = 0.35 + 0.65 * wbRandom(&seed); let slant = 0.5 * (wbRandom(&seed) - 0.5); let corner = 1.0 - max(abs(away.x), abs(away.y)) / (radius * 0.86);
          let block = smoothstep(0.0, 0.16, corner) * (0.82 + slant * away.x / radius + slant * away.y / radius); let ball = pow(max(0.0, 1.0 - dot(away, away) / (radius * radius)), 0.42);
          top = max(top, tall * radius * select(ball, block, wbRandom(&seed) < 0.7));
        } }
        return top;
      }
      fn heap(p: vec2<f32>) -> f32 { return 0.62 * pile(p, 22, 0) + 0.34 * pile(p + 0.37, 47, 91) + 0.19 * pile(p + 0.11, 103, 517) + 0.10 * pile(p, 219, 41); }
      fn tufts(q: vec2<f32>, across: i32, salt: i32) -> f32 {
        let p = q * f32(across); let cell = vec2<i32>(floor(p)); var free = 1.0;
        for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
          let c = cell + vec2<i32>(x, y); var seed = wbSeed((c % across + across) % across + salt); let mx = wbRandom(&seed); let my = wbRandom(&seed); let r0 = 0.55 + 0.45 * wbRandom(&seed); let d = p - vec2<f32>(c) - vec2<f32>(mx, my); let k = max(0.0, 1.0 - dot(d, d) / (r0 * r0));
          free *= 1.0 - (0.25 + 0.6 * wbRandom(&seed)) * k * k;
        } }
        return (1.0 - free) / f32(across);
      }
      fn skin(p: vec2<f32>) -> f32 { return 0.30 * tufts(p, 17, 7) + 0.60 * tufts(p + 0.21, 41, 29) + 0.95 * tufts(p + 0.43, 83, 311) + 1.05 * tufts(p + 0.67, 167, 733) + 0.80 * tufts(p, 331, 97); }
      struct Three { @location(0) high: vec4<f32>, @location(1) lean: vec4<f32>, @location(2) skin: vec4<f32> }
      ${WHOLE}
      @fragment fn fs(@builtin(position) at: vec4<f32>) -> Three { let p = at.xy / ${CELLS}.0; let gap = 1.0 / ${CELLS}.0; let here = heap(p); var o: Three; o.high = vec4<f32>(here);
        let lean = vec4<f32>(vec2<f32>(heap(p + vec2<f32>(gap, 0.0)), heap(p + vec2<f32>(0.0, gap))) - here, vec2<f32>(skin(p + vec2<f32>(gap, 0.0)), skin(p + vec2<f32>(0.0, gap))) - skin(p)) * ${CELLS}.0 * vec4<f32>(vec2<f32>(0.03 / 1.1), vec2<f32>(1.0)); o.lean = vec4<f32>(lean.xy, 0.0, 1.0); o.skin = vec4<f32>(lean.zw, 0.0, 1.0); return o; }` }),
    pipe = device.createRenderPipeline({ label: 'clods', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'r16float' }, { format: 'rg16float' }, { format: 'rg16float' }] } }),
    e = device.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [level(heights, 0), level(slopes, 0, 0), level(slopes, 0, 1)].map(view => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) });
  p.setPipeline(pipe);
  p.draw(3);
  p.end();
  device.queue.submit([e.finish()]);
  shrink(device, heights, 'r16float', MIPS);
  for (const layer of [0, 1]) shrink(device, slopes, 'rg16float', MIPS, layer);
  return { heights, slopes };
}
