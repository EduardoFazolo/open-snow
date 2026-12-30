// The same smoothing as in src/smooth.js, written for the chip of a phone. There the squares share what they have read in memory of their own, which a computer's chip reads quicker than any picture; on an Adreno 740
// just that took 14 ms of a picture's 37. Here nothing is shared: three steps, each writes small pictures for the next. First every painted point (how it moved, how far the picture so far was off there), then
// every point beside its neighbours, then the dots of the screen. The sums are those of src/smooth.js: whoever changes one changes the other, and looks at both (`?smooth=plain` on a computer).
import { basics, eye } from './smooth.js';

const at = (n, what) => `@group(1) @binding(${n}) var ${what};`,
  out = (n, name, format) => at(n, `${name}: texture_storage_2d<${format}, write>`);
/** six: the past read from six dots each way, as in src/smooth.js; else five smooth reads, a little softer in full ride. */
const past = six => `
fn pastSmooth(p: vec2<f32>, wide: vec2<f32>) -> vec3<f32> { return pastFar(p, wide).rgb; }
fn pastOf(p: vec2<f32>, wide: vec2<f32>, short: bool) -> vec4<f32> {
  ${!six ? 'return pastFar(p, wide);' : `let most = vec2<i32>(wide) - 1; let known = textureLoad(before, clamp(vec2<i32>(p), vec2<i32>(0), most), 0).a; if (short || known < E.limits.w) { return vec4<f32>(pastFar(p, wide).rgb, known); }
  let c = floor(p - 0.5); let q = vec2<i32>(c) - 2; let f = (p - 0.5 - c) * PHASES; let i = vec2<i32>(f); let t = f - vec2<f32>(i); let j = i * 2;
  let xa = mix(E.curve[j.x], E.curve[j.x + 2], t.x); let xb = mix(E.curve[j.x + 1], E.curve[j.x + 3], t.x).xy; let ya = mix(E.curve[j.y], E.curve[j.y + 2], t.y); let yb = mix(E.curve[j.y + 1], E.curve[j.y + 3], t.y).xy;
  let wx = array<f32, 6>(xa.x, xa.y, xa.z, xa.w, xb.x, xb.y); let wy = array<f32, 6>(ya.x, ya.y, ya.z, ya.w, yb.x, yb.y); var sum = vec3<f32>(0.0);
  for (var y = 0; y < 6; y++) { for (var x = 0; x < 6; x++) { sum += wx[x] * wy[y] * tone(textureLoad(before, clamp(q + vec2<i32>(x, y), vec2<i32>(0), most), 0).rgb); } }
  return vec4<f32>(max(sum, vec3<f32>(0.0)), known);`}
}`;

/** One painted point: its colour pressed together, how far it has moved, how far the picture so far was off there. */
export const points = `${eye}${basics}${past(false)}
${out(0, 'shownTo', 'rgba16float')} ${out(1, 'wrongTo', 'rgba16float')} ${out(2, 'wentTo', 'rg32float')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = textureDimensions(colour); if (any(id.xy >= n)) { return; }
  let size = vec2<f32>(n); let wide = vec2<f32>(textureDimensions(before)); let q = vec2<i32>(id.xy); let uv = (vec2<f32>(q) + 0.5 + E.jitter) / size;
  let c = textureLoad(colour, q, 0); let go = way(q, uv, textureLoad(depth, q, 0), size); let was = uv - go; let rests = c.a <= -0.5; let v = select(tone(sound(c.rgb)), vec3<f32>(0.0), rests); var off = vec4<f32>(0.0);
  if (!rests && all(was >= vec2<f32>(0.0)) && all(was <= vec2<f32>(1.0))) { off = vec4<f32>(v - pastSmooth(was * wide, wide), 1.0); }
  textureStore(shownTo, q, vec4<f32>(v, select(1.0, 0.0, rests))); textureStore(wrongTo, q, off); textureStore(wentTo, q, vec4<f32>(go, 0.0, 0.0));
}`;

const read = `
${at(0, 'shown: texture_2d<f32>')} ${at(1, 'wrong: texture_2d<f32>')} ${at(2, 'went: texture_2d<f32>')}
fn goAt(q: vec2<i32>) -> vec2<f32> { return textureLoad(went, q, 0).xy; }
fn deepAt(q: vec2<i32>) -> f32 { return textureLoad(depth, q, 0); }`;

/** A point and the eight round it (`compare` in src/smooth.js): between which colours it lies, whether it was to be seen a picture ago, whether the light has changed, and which of them stands in front. */
export const beside = `${eye}${basics}${read}
${out(3, 'boundsTo', 'rgba32uint')} ${out(4, 'lightTo', 'rgba16float')}
const NEAR = array<f32, 3>(1.0, 0.607, 0.368);
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let n = textureDimensions(colour); if (any(id.xy >= n)) { return; }
  let size = vec2<f32>(n); let last = vec2<i32>(n) - 1; let q = vec2<i32>(id.xy);
  var near1 = -1.0; var far1 = 2.0; var nearest = q; var farthest = q; var which = 4;
  let own = textureLoad(shown, q, 0).rgb; var one = vec3<f32>(0.0); var two = vec3<f32>(0.0); var lo = vec3<f32>(2.0); var hi = vec3<f32>(-2.0); var taps = 0.0; var off1 = vec3<f32>(0.0); var off2 = vec3<f32>(0.0); var all1 = 0.0; var all2 = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = clamp(q + vec2<i32>(x, y), vec2<i32>(0), last); let d = deepAt(o); if (d > near1) { near1 = d; nearest = o; which = (y + 1) * 3 + x + 1; } if (d < far1) { far1 = d; farthest = o; }
    let c = textureLoad(shown, o, 0); if (c.a > 0.5) { let v = c.rgb - own; one += v; two += v * v; lo = min(lo, c.rgb); hi = max(hi, c.rgb); taps += 1.0; }
    let r = textureLoad(wrong, o, 0); let w = NEAR[abs(x) + abs(y)] * r.a; let v = r.rgb * w; off1 += v; off2 += v * r.rgb; all1 += w; all2 += w * w;
  } }
  let apart = length((goAt(nearest) - goAt(farthest)) * vec2<f32>(textureDimensions(before))); let outline = near1 >= far1 * 1.25 && apart > E.edges.x; let go = goAt(select(q, nearest, outline)); let was = (vec2<f32>(q) + 0.5 + E.jitter) / size - go;
  let sizeWas = vec2<f32>(textureDimensions(depthWas)); let there = vec2<i32>(clamp(floor(was * sizeWas), vec2<f32>(0.0), sizeWas - 1.0));
  let depth1 = textureLoad(depthWas, there, 0); let b = E.seen * vec4<f32>(was.x * 2.0 - 1.0, 1.0 - was.y * 2.0, depth1, 1.0); let z = b.z / b.w;
  let expected = ((E.nearFar.x + z) * E.nearFar.y) / ((E.nearFar.y - E.nearFar.x) * z); let nearer = 1.0 - near1; var hidden = nearer - expected > E.limits.y;
  if (hidden) {
    let e = (vec2<f32>(nearest) + 0.5) / size; let f = E.still * vec4<f32>(e.x * 2.0 - 1.0, 1.0 - e.y * 2.0, near1, 1.0);
    hidden = !(length((e - (f.xy / f.w * vec2<f32>(0.5, -0.5) + 0.5) - go) * size) > 1.5) || nearer - (1.0 - depth1) > max((1.0 - nearer) * 0.04, E.limits.y);
  }
  if (!hidden) { hidden = frontAt(was) > near1 * 1.25; }
  let kept = (near1 - far1 > E.limits.z && length(go * size) < 0.35) || !hidden;
  let many = max(taps, 1.0); let m1 = one / many; let mean = own + m1; let spread = sqrt(max(two / many - m1 * m1, vec3<f32>(0.0))); let uneven = min(spread.g / max(mean.g * (1.0 - most3(mean)), 1e-4), 1.0);
  let give = spread * (E.tune.w * select(1.0, 1.0 - smoothstep(E.edges.x, E.edges.y, apart), outline)) + E.doubt.w; if (taps < 0.5) { lo = vec3<f32>(0.0); hi = vec3<f32>(1.0); }
  var holds = 1.0; if (!outline) { let gx = (goAt(vec2<i32>(min(q.x + 1, last.x), q.y)) - goAt(vec2<i32>(max(q.x - 1, 0), q.y))) * size.x * 0.5; let gy = (goAt(vec2<i32>(q.x, min(q.y + 1, last.y))) - goAt(vec2<i32>(q.x, max(q.y - 1, 0)))) * size.y * 0.5; holds = pow(clamp((1.0 - gx.x) * (1.0 - gy.y) - gx.y * gy.x, 0.3, 1.0), E.limits.x); }
  var other = vec3<f32>(0.0);
  if (all1 > 0.0) {
    let m = off1 / all1; let scatter = max(off2 / all1 - m * m, vec3<f32>(0.0)); let sure = dot(abs(m), vec3<f32>(1.0)) / (sqrt(dot(scatter, vec3<f32>(1.0)) * 3.0 * all2 / (all1 * all1)) + E.doubt.w);
    let changed = smoothstep(E.doubt.x, E.doubt.y, sure); other = m * changed; holds *= 1.0 - changed * E.doubt.z;
  }
  lo -= give; hi += min(give, (1.0 - hi) * 0.1); // brighter than all nine by a tenth of the light at most: pressed together, half a step up from sunny snow is ten times its light, and every crest before a dark mountain was a white wire while one flew
  textureStore(boundsTo, q, vec4<u32>(pack2x16float(lo.rg), pack2x16float(vec2<f32>(lo.b, uneven)), pack2x16float(hi.rg), pack2x16float(vec2<f32>(hi.b, select(0.0, max(holds, 0.001), kept)))));
  textureStore(lightTo, q, vec4<f32>(other, select(-1.0, f32(which), outline)));
}`;

/** One dot of the screen (the last part of `main` in src/smooth.js). draw: as a picture that is drawn, else as a step that writes. */
export const dots = (draw, six) => `${eye}${basics}${past(six)}${read}
${at(3, 'bounds: texture_2d<u32>')} ${at(4, 'light: texture_2d<f32>')} ${draw ? '' : out(5, 'into', 'rgba16float')}
fn beside(o: vec2<i32>, go: vec2<f32>, size: vec2<f32>, wide: vec2<f32>) -> vec4<f32> {
  let was = (vec2<f32>(o) + 0.5 + E.jitter) / size - go; let c = textureLoad(shown, o, 0); if (c.a < 0.5 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) { return vec4<f32>(0.0); }
  return vec4<f32>(c.rgb - pastSmooth(was * wide, wide), 1.0);
}
fn one(id: vec2<i32>) -> vec4<f32> {
  let size = vec2<f32>(textureDimensions(colour)); let wide = vec2<f32>(textureDimensions(before)); let last = vec2<i32>(size) - 1;
  let uv = (vec2<f32>(id) + 0.5) / wide; let at = uv * size; let here = vec2<i32>(round(at - (0.5 + E.jitter))); let mid = clamp(here, vec2<i32>(0), last); let from1 = at - (vec2<f32>(here) + 0.5 + E.jitter);
  let kept = textureLoad(bounds, mid, 0); let kept1 = unpack2x16float(kept.y); let kept2 = unpack2x16float(kept.w); let lo = vec4<f32>(unpack2x16float(kept.x), kept1); let hi = vec4<f32>(unpack2x16float(kept.z), kept2); let new_ = textureLoad(light, mid, 0); let outline = new_.a >= 0.0;
  let sx = select(-1, 1, from1.x > 0.0); let sy = select(-1, 1, from1.y > 0.0); let part = min(abs(from1), vec2<f32>(1.0));
  let p0 = mid; let p1 = clamp(here + vec2<i32>(sx, 0), vec2<i32>(0), last); let p2 = clamp(here + vec2<i32>(0, sy), vec2<i32>(0), last); let p3 = clamp(here + vec2<i32>(sx, sy), vec2<i32>(0), last);
  var go = goAt(mid); var holds = hi.a; var own = vec4<f32>(1.0); var before_ = false; var line = 0.0;
  if (outline) {
    let k = i32(new_.a); let front = clamp(mid + vec2<i32>(k % 3, k / 3) - 1, vec2<i32>(0), last); let deep = vec4<f32>(deepAt(p0), deepAt(p1), deepAt(p2), deepAt(p3)); let nearest = deepAt(front); let ahead = goAt(front);
    line = sqrt(nearest * min(min(deep.x, deep.y), min(min(deep.z, deep.w), nearest * 0.64))); before_ = deep.x >= line; own = select(vec4<f32>(0.0), vec4<f32>(1.0), (deep >= vec4<f32>(line)) == vec4<bool>(before_));
    if (!before_) {
      let stood = depthAt(uv - ahead) >= line; if (stood) { before_ = true; own = 1.0 - own; } else { holds = select(0.0, 1.0, frontAt(uv - go) < line); }
    }
    if (before_) { go = ahead; }
  } else { go = mix(mix(go, goAt(p1), part.x), mix(goAt(p2), goAt(p3), part.x), part.y); }
  let was = uv - go;
  if (holds <= 0.0 || any(was < vec2<f32>(0.0)) || any(was > vec2<f32>(1.0))) {
    var sum = vec3<f32>(0.0); var weight = 0.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = clamp(mid + vec2<i32>(x, y), vec2<i32>(0), last); let c = textureLoad(shown, o, 0); let off = from1 - vec2<f32>(f32(x), f32(y)); let d2 = dot(off, off); let taper = max(1.0 - d2 * 0.25, 0.0); var w = 1.0 - d2; if (outline) { w = select(0.0, taper, (deepAt(o) >= line) == before_); } w *= taper * taper * taper * c.a; sum += c.rgb * w; weight += w; } }
    let c = textureLoad(shown, mid, 0); var now = c.rgb; if (weight <= 0.00001 && c.a < 0.5) { now = pastSmooth(was * wide, wide); } else if (weight > 0.00001) { now = clamp(sum / weight, max(lo.rgb, vec3<f32>(0.0)), hi.rgb); }
    return vec4<f32>(back(now), 1.0 + sqrt(lo.a) * 0.98);
  }
  let old = pastOf(was * wide, wide, outline); let note = max(old.a, 0.0); let unevenWas = fract(note) / 0.98; let uneven = max(lo.a, unevenWas * unevenWas * 0.94);
  let o2 = vec4<f32>(part, 1.0 - part) * (wide / size).xyxy; let w1 = exp(o2 * o2 * -E.tune.y); var r0 = textureLoad(wrong, p0, 0); var r1 = textureLoad(wrong, p1, 0); var r2 = textureLoad(wrong, p2, 0); var r3 = textureLoad(wrong, p3, 0);
  if (outline) {
    if (before_) {
      if (own.x < 0.5) { r0 = beside(p0, go, size, wide); } if (own.y < 0.5) { r1 = beside(p1, go, size, wide); } if (own.z < 0.5) { r2 = beside(p2, go, size, wide); } if (own.w < 0.5) { r3 = beside(p3, go, size, wide); }
    } else { r0 *= own.x; r1 *= own.y; r2 *= own.z; r3 *= own.w; }
  }
  let near2 = vec4<f32>(w1.x * w1.y, w1.z * w1.y, w1.x * w1.w, w1.z * w1.w) * vec4<f32>(r0.a, r1.a, r2.a, r3.a); let close = near2.x + near2.y + near2.z + near2.w;
  let fix = r0.rgb * near2.x + r1.rgb * near2.y + r2.rgb * near2.z + r3.rgb * near2.w - new_.rgb * close;
  let known = min(floor(note) * 0.25 * holds + close, max(E.tune.z, 15.0 / (1.0 + length(go * wide)))); let now = clamp(old.rgb + new_.rgb + fix / max(known, close + 0.0001), lo.rgb, hi.rgb);
  return vec4<f32>(back(clamp(now, vec3<f32>(0.0), vec3<f32>(0.9995))), floor(known * 4.0 + 0.5) + sqrt(uneven) * 0.98);
}
${draw ? `@vertex fn all_(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { return vec4<f32>(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
@fragment fn main(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> { return one(vec2<i32>(p.xy)); }`
  : `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3<u32>) { if (all(id.xy < textureDimensions(before))) { textureStore(into, vec2<i32>(id.xy), one(vec2<i32>(id.xy))); } }`}`;

const BETWEEN = { shown: 'rgba16float', wrong: 'rgba16float', went: 'rg32float', bounds: 'rgba32uint', light: 'rgba16float' };
export class Plain {
  /** draw: the last step as a drawn picture; six: see `past`. */
  constructor(device, { draw = true, six = false } = {}) {
    Object.assign(this, { device, draw, kept: [], size: '' });
    const made = (label, code) => device.createShaderModule({ label, code }), step = (label, code) => device.createComputePipeline({ label, layout: 'auto', compute: { module: made(label, code), entryPoint: 'main' } });
    this.points = step('smoothing points', points); this.beside = step('smoothing beside', beside);
    const label = 'smoothing dots', code = dots(draw, six), module = draw && made(label, code);
    this.dots = draw ? device.createRenderPipeline({ label, layout: 'auto', vertex: { module, entryPoint: 'all_' }, fragment: { module, entryPoint: 'main', targets: [{ format: 'rgba16float' }] }, primitive: { topology: 'triangle-list' } }) : step(label, code);
  }
  /** things: what src/smooth.js reads and writes, in its order. */
  run(numbers, sampler, things) {
    const { device } = this, [moved, depth, colour, depthWas, before, aim] = things, size = [colour.width, colour.height];
    if (this.size !== size.join()) {
      for (const k in this.T) this.T[k].destroy();
      this.T = Object.fromEntries(Object.entries(BETWEEN).map(([k, format]) => [k, device.createTexture({ label: 'smoothing ' + k, size, format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING })]));
      this.size = size.join(); this.kept = [];
    }
    let g = this.kept.find(q => q.things.every((t, i) => t === things[i]));
    if (!g) {
      const only = t => t.createView({ aspect: 'depth-only' }), all = [{ buffer: numbers }, moved.createView(), only(depth), colour.createView(), only(depthWas), before.createView(), sampler], { shown, wrong, went, bounds, light } = this.T,
        group = (pipe, k, list) => device.createBindGroup({ layout: pipe.getBindGroupLayout(k), entries: list.map(([binding, resource]) => ({ binding, resource })) }), some = (...ns) => ns.map(n => [n, all[n]]), views = (...ts) => ts.map((t, i) => [i, t.createView()]);
      g = { things, aim: aim.createView(), points: [group(this.points, 0, some(0, 1, 2, 3, 5, 6)), group(this.points, 1, views(shown, wrong, went))], beside: [group(this.beside, 0, some(0, 2, 3, 4, 5)), group(this.beside, 1, views(shown, wrong, went, bounds, light))],
        dots: [group(this.dots, 0, some(0, 2, 3, 4, 5, 6)), group(this.dots, 1, views(shown, wrong, went, bounds, light, ...(this.draw ? [] : [aim])))] };
      this.kept = [...this.kept.slice(-3), g];
    }
    const e = device.createCommandEncoder({ label: 'smoothing' }), step = (pass, pipe, groups, w, h) => { pass.setPipeline(pipe); groups.forEach((q, i) => pass.setBindGroup(i, q)); if (w) pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); else pass.draw(3); };
    let pass = e.beginComputePass({ label: 'smoothing' });
    step(pass, this.points, g.points, ...size); step(pass, this.beside, g.beside, ...size);
    if (this.draw) { pass.end(); pass = e.beginRenderPass({ label: 'smoothing', colorAttachments: [{ view: g.aim, loadOp: 'clear', storeOp: 'store' }] }); step(pass, this.dots, g.dots); } else step(pass, this.dots, g.dots, aim.width, aim.height);
    pass.end();
    device.queue.submit([e.finish()]);
  }
}
