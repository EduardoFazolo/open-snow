// Straight shadows out of coarse pictures. Seen from the sun (`cast` in src/terrain-view.js) a dot of the picture says yes or no: a roof's edge that runs at a slant is a staircase there, and a low sun stretches its steps to waves half a metre
// long on the snow. More dots only make the steps smaller, at four times the work and memory for half of them.
// But a staircase tells where the straight line behind it ran: a step that is twelve dots long and turns up at one end and down at the other was cut by a line that climbs one dot in twelve. So right after such a picture is drawn, this step
// follows every border along its row to where it turns, and writes down how much of each dot the thing in front really covers, and what lies behind it. Whoever reads the picture weighs the two by that.
// Small and irregular things (needles, twigs) have borders of one or two dots: there nothing changes. docs/HOW.md, "Straight edges out of them".
import { wgslFn } from 'three/tsl';

/** One number of 32 bits: how far towards the sun the nearest thing is (20 bits, cm; 0: nothing), how much of the dot it covers (4 bits, 1 to 16 sixteenths), and how far behind it the next one lies (8 bits, in steps of a sixteenth of an octave from
    25 cm on; 255: nothing). */
const LONG = 24, // so many dots a border is followed each way
  SQUARES = 128;
const code = `
struct Which { jump: f32, tops: f32, a: f32, b: f32 }
@group(0) @binding(0) var raw: texture_2d<f32>; @group(0) @binding(1) var<uniform> which: Which; @group(0) @binding(2) var tops: texture_2d<f32>; @group(0) @binding(3) var exact: sampler;
// The picture in ${SQUARES} x ${SQUARES} squares: where nothing stands, and that is most of it, no square is drawn at all.
@vertex fn vert(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> @builtin(position) vec4<f32> {
  let at = vec2<u32>(n % ${SQUARES}u, n / ${SQUARES}u); let q = vec2<i32>(at * 2u) + vec2<i32>(i32(which.tops), 0);
  let top = max(max(textureLoad(tops, q, 0).r, textureLoad(tops, q + vec2<i32>(1, 0), 0).r), max(textureLoad(tops, q + vec2<i32>(0, 1), 0).r, textureLoad(tops, q + vec2<i32>(1, 1), 0).r));
  let u = vec2<f32>(at + vec2<u32>(i & 1u, i >> 1u)) / ${SQUARES}.0; return select(vec4<f32>(2.0, 2.0, 2.0, 1.0), vec4<f32>(u.x * 2.0 - 1.0, 1.0 - u.y * 2.0, 0.0, 1.0), top > 0.0);
}
fn one(g: vec4<f32>, to: vec2<f32>) -> f32 { return select(select(g.z, g.y, to.y > 0.0), select(g.w, g.x, to.y > 0.0), to.x < 0.0); } // of four dots read at once the one that lies this way from their middle
// The border between the dot at q and the one at q + n, followed along t from where it goes on beside them (a and b): how many dots it goes on, and whether it then turns into the row of q (-1), into the other (1), or neither (0). Four dots at a time.
fn ends(q: vec2<f32>, n: vec2<f32>, t: vec2<f32>, size: f32, mine: f32, other: f32, a1: f32, b1: f32) -> vec2<f32> {
  let way = sign(mine - other); if ((a1 - b1) * way <= which.jump) { return vec2<f32>(0.0, f32(abs(b1 - other) > which.jump) - f32(abs(a1 - mine) > which.jump)); }
  var a = a1; var b = b1;
  for (var i = 2.0; i < ${LONG}.0; i += 2.0) {
    let g = max(textureGather(0, raw, exact, (q + n * 0.5 + t * (i + 0.5)) / size), vec4<f32>(0.0)); let c = one(g, -t - n); let d = one(g, n - t);
    if ((c - d) * way <= which.jump) { return vec2<f32>(i - 1.0, f32(abs(d - b) > which.jump) - f32(abs(c - a) > which.jump)); }
    a = one(g, t - n); b = one(g, t + n);
    if ((a - b) * way <= which.jump) { return vec2<f32>(i, f32(abs(b - d) > which.jump) - f32(abs(a - c) > which.jump)); }
  }
  return vec2<f32>(${LONG}.0, 0.0);
}
fn under(x: f32, long: f32) -> f32 { return 0.5 * (x - x * x / long); } // the line falls from half a dot at the turn to nothing in the middle
// How much of the dot at q lies beyond the straight line that its border with the one at q + n stands for. a and b: the dots beside the two, on both sides.
fn line(q: vec2<f32>, n: vec2<f32>, size: f32, mine: f32, far: f32, a1: f32, b1: f32, a2: f32, b2: f32) -> f32 {
  let way = sign(mine - far); if (abs(mine - far) <= which.jump || ((a1 - b1) * way <= which.jump && (a2 - b2) * way <= which.jump)) { return 0.0; } // the latter: a needle, a twig, no line at all
  let t = vec2<f32>(-n.y, n.x); let r = ends(q, n, t, size, mine, far, a1, b1); let l = ends(q, n, -t, size, mine, far, a2, b2); let long = l.x + r.x + 1.0; let half = long * 0.5; var part = 0.0;
  if (l.y < 0.0 && l.x < half) { part += under(min(l.x + 1.0, half), long) - under(l.x, long); }
  if (r.y < 0.0 && r.x < half) { part += under(min(r.x + 1.0, half), long) - under(r.x, long); }
  return part;
}
@fragment fn frag(@builtin(position) at: vec4<f32>) -> @location(0) u32 {
  // The dot and the eight round it, four at a time.
  let q = at.xy; let size = f32(textureDimensions(raw).x); let c0 = floor(at.xy) / size; let c1 = (floor(at.xy) + 1.0) / size;
  let g0 = max(textureGather(0, raw, exact, c0), vec4<f32>(0.0)); let g1 = max(textureGather(0, raw, exact, vec2<f32>(c1.x, c0.y)), vec4<f32>(0.0));
  let g2 = max(textureGather(0, raw, exact, vec2<f32>(c0.x, c1.y)), vec4<f32>(0.0)); let g3 = max(textureGather(0, raw, exact, c1), vec4<f32>(0.0));
  let mine = g0.y; let next = vec4<f32>(g1.y, g2.y, g0.x, g0.z); let corner = vec4<f32>(g3.y, g2.x, g0.w, g1.z); // to the right, below, left, above; and from each on to the next
  let apart = abs(vec4<f32>(mine) - next) > vec4<f32>(which.jump); var part = 0.0; var most = 0.0; var other = 0.0;
  if (any(apart)) {
    let p = vec4<f32>(line(q, vec2<f32>(1.0, 0.0), size, mine, next.x, next.y, corner.x, next.w, corner.w), line(q, vec2<f32>(0.0, 1.0), size, mine, next.y, next.z, corner.y, next.x, corner.x),
      line(q, vec2<f32>(-1.0, 0.0), size, mine, next.z, next.w, corner.z, next.y, corner.y), line(q, vec2<f32>(0.0, -1.0), size, mine, next.w, next.x, corner.w, next.z, corner.z));
    part = p.x + p.y + p.z + p.w; most = max(max(p.x, p.y), max(p.z, p.w)); other = select(select(select(next.w, next.z, p.z == most), next.y, p.y == most), next.x, p.x == most);
  }
  let share = i32(round(min(part, 1.0) * 16.0));
  if (share == 0) { return (u32(mine * 100.0 + 0.5) << 12u) | (15u << 8u) | 255u; }
  let top = max(mine, other); let low = min(mine, other); let covers = clamp(select(share, 16 - share, mine > other), 1, 16);
  return (u32(top * 100.0 + 0.5) << 12u) | (u32(covers - 1) << 8u) | select(u32(clamp(round(log2((top - low) / 0.25) * 16.0), 0.0, 254.0)), 255u, low <= 0.0);
}`;

/** Draws what a picture of the sun really covers into another of the same size: made of one number of 32 bits a dot, see above. */
export class ShadeEdges {
  constructor(renderer) { this.renderer = renderer; }
  /** from: the picture as it was drawn. to: its better one. jump: from how many metres on two dots side by side belong to two things.
      tops: the highest thing in each of its 256 x 256 squares and right round it, `across` dots from the left (src/terrain-view.js). */
  run(from, to, jump, tops, across) {
    const { renderer } = this, { backend } = renderer, { device } = backend;
    if (!backend.get(to.texture).texture) renderer.initRenderTarget(to);
    const raw = backend.get(from.texture).texture, own = backend.get(to.texture).texture, top = backend.get(tops.texture).texture;
    if (!raw || !own || !top) return;
    this.pipe ??= (() => {
      const module = device.createShaderModule({ label: 'shade edges', code });
      // Numbers of 32 bits are never mixed (phones cannot), and only somebody who says so may still read four of them at once.
      this.layout = device.createBindGroupLayout({ label: 'shade edges', entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }, { binding: 1, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: {} },
        { binding: 2, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'unfilterable-float' } }, { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'non-filtering' } }] });
      this.exact = device.createSampler({ label: 'shade edges' });
      return device.createRenderPipeline({ label: 'shade edges', layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout] }), vertex: { module, entryPoint: 'vert' }, fragment: { module, entryPoint: 'frag', targets: [{ format: 'r32uint' }] }, primitive: { topology: 'triangle-strip' } });
    })();
    const all = (this.groups ??= new Map()); let mine = all.get(to);
    if (mine?.raw !== raw) {
      const number = mine?.number ?? device.createBuffer({ label: 'shade edges', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(number, 0, new Float32Array([jump, across, 0, 0]));
      all.set(to, (mine = { raw, number, group: device.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: raw.createView() }, { binding: 1, resource: { buffer: number } }, { binding: 2, resource: top.createView() }, { binding: 3, resource: this.exact }] }) }));
    }
    const e = device.createCommandEncoder({ label: 'shade edges' }), pass = e.beginRenderPass({ label: 'shade edges', colorAttachments: [{ view: own.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    pass.setPipeline(this.pipe); pass.setBindGroup(0, mine.group); pass.draw(4, SQUARES * SQUARES); pass.end();
    device.queue.submit([e.finish()]);
  }
}

/** Sixteen looks with smooth weights: the edge of a shadow is soft, four dots wide, and lies perfectly still. Gives the shade, and how far away towards the sun the thing is that throws it: every dot counts for that as much as for the shade, so neither ever jumps. */
export const softShadow = wgslFn(`fn softShadow(tex: texture_2d<u32>, sm: sampler, p: vec2<f32>, d: f32) -> vec2<f32> {
  let q = p - 0.5; let i = floor(q); let f = q - i; let wx = swgt(f.x); let wy = swgt(f.y); let n = vec2<f32>(textureDimensions(tex));
  if (any(i < vec2<f32>(1.0)) || any(i > n - 4.0)) { return vec2<f32>(0.0); }
  let a = i / n; let b = (i + 2.0) / n; let y0 = vec4<f32>(wy.yy, wy.xx); let y1 = vec4<f32>(wy.ww, wy.zz); // four dots at a time: left and right below, then right and left above
  let all4 = sfour(textureGather(0, tex, sm, a), wx.xyyx * y0, d) + sfour(textureGather(0, tex, sm, vec2<f32>(b.x, a.y)), wx.zwwz * y0, d)
    + sfour(textureGather(0, tex, sm, vec2<f32>(a.x, b.y)), wx.xyyx * y1, d) + sfour(textureGather(0, tex, sm, b), wx.zwwz * y1, d);
  return vec2<f32>(all4.x, all4.y / max(all4.x, 1e-6));
}
fn sfour(v: vec4<u32>, w: vec4<f32>, d: f32) -> vec2<f32> {
  let h = vec4<f32>(v >> vec4<u32>(12u)) * 0.01 - d; var on = step(vec4<f32>(0.0), h) * w; let covers = (v >> vec4<u32>(8u)) & vec4<u32>(15u);
  if (all(covers == vec4<u32>(15u))) { return vec2<f32>(dot(on, vec4<f32>(1.0)), dot(on, h)); }
  // Where two things meet in a dot: the one in front by how much of it it covers, the one behind for the rest.
  let share = vec4<f32>(covers + 1u) / 16.0; let back = v & vec4<u32>(255u); let low = select(h - 0.25 * exp2(vec4<f32>(back) / 16.0), vec4<f32>(-1.0), back == vec4<u32>(255u));
  let rest = step(vec4<f32>(0.0), low) * w * (1.0 - share); on *= share; return vec2<f32>(dot(on + rest, vec4<f32>(1.0)), dot(on, h) + dot(rest, low));
}
fn swgt(t: f32) -> vec4<f32> { let s = 1.0 - t; return vec4<f32>(s*s*s, 3.0*t*t*t - 6.0*t*t + 4.0, 3.0*s*s*s - 6.0*s*s + 4.0, t*t*t) / 6.0; }`);
