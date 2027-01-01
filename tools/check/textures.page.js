// Runs in the page before anything else, for textures.mjs: writes down every picture the graphics chip gets, where it came from, and which program reads it at which drawing.
export function watch(count) {
  Error.stackTraceLimit = 40;
  const ids = new WeakMap(), M = (window.pics = { all: new Map(), programs: [], reads: new Map() }); // reads: 'program:group:binding' -> Set of picture numbers
  let n = 0;
  const wrap = (P, k, after) => { const f = P?.[k]; if (f) P[k] = function (...a) { return after.call(this, f.apply(this, a), a); }; },
    from = () => {
      const all = (new Error().stack ?? '').split('\n').slice(3).map(l => /(?:at (?:async )?([\w.#$<> ]+) \()?(?:https?:\/\/[^/]+)?\/?([^():\s]+\.m?js)[^:]*:(\d+):\d+/.exec(l)).filter(Boolean).map(m => `${m[2].replace(/^.*?(src|node_modules)\//, '$1/')}:${m[3]}`);
      return all.filter(f => /^src\//.test(f) && !/src\/(kept|programs|slices|onesend|lean|warm|load)\.js|src\/wobble\/job\.js/.test(f)).slice(0, 2).join(' < ') || all[0] || '?';
    },
    D = GPUDevice.prototype, make = D.createTexture, NO = globalThis.GPUTextureUsage?.TRANSIENT_ATTACHMENT ?? 0;
  // three.js makes its copy on the chip long after the texture itself: what counts is where that was made. It gives each one a number, and this is the only moment to see it.
  const born = new WeakMap(), define = Object.defineProperty, tell = new EventTarget(), file = new WeakMap();
  Object.defineProperty = function (o, k, v) { if (k === 'id' && o?.isTexture) born.set(o, from()); return define.call(Object, o, k, v); };
  let maker = null;
  tell.addEventListener('observe', e => { const b = e.detail?.backend, make = b?.createTexture; if (make) b.createTexture = function (t, ...a) { maker = t; try { return make.call(this, t, ...a); } finally { maker = null; } }; });
  window.__THREE_DEVTOOLS__ = tell;
  const blob = Response.prototype.blob, bitmap = window.createImageBitmap, short = u => new URL(u, location.href).pathname;
  Response.prototype.blob = async function () { const b = await blob.call(this); file.set(b, short(this.url)); return b; };
  window.createImageBitmap = async (o, ...a) => { const i = await bitmap(o, ...a); if (file.has(o)) file.set(i, file.get(o)); return i; };
  wrap(GPUQueue.prototype, 'copyExternalImageToTexture', (r, [from, to]) => { const o = M.all.get(ids.get(to.texture)), u = file.get(from.source) ?? (from.source.src && short(from.source.src)); if (o && u && /\.\w{2,5}$/.test(u)) o.file = u; return r; });
  D.createTexture = function (d) {
    // it must be possible to look into it: a binding for the one step that counts
    const t = make.call(this, NO && d.usage & NO ? d : { ...d, usage: d.usage | GPUTextureUsage.TEXTURE_BINDING });
    ids.set(t, ++n); M.all.set(n, { t, label: d.label || maker?.name || '', from: born.get(maker) ?? from(), dims: t.dimension, can: !(NO && d.usage & NO), draws: (d.usage & (GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.STORAGE_BINDING)) !== 0 });
    return t;
  };
  wrap(GPUTexture.prototype, 'destroy', function (r) { M.all.delete(ids.get(this)); return r; });
  wrap(GPUTexture.prototype, 'createView', function (v, [d]) { ids.set(v, ids.get(this)); return v; });
  if (count) { const own = D.createShaderModule, asked = new Function('return ' + count)(); M.was = new WeakMap(); D.createShaderModule = function (d) { const c = asked(d.code); if (c === d.code) return own.call(this, d); const e = { ...d, code: c }; M.counting = e; M.was.set(e, d.code); return own.call(this, e); }; }
  const codes = new WeakMap(), pipes = new WeakMap(), groups = new WeakMap();
  wrap(D, 'createShaderModule', function (m, [d]) { codes.set(m, M.programs.push({ code: M.was?.get(d) ?? d.code, label: d.label ?? '' }) - 1); return m; });
  const pipe = d => [...new Set([d.vertex, d.fragment, d.compute].filter(Boolean).map(s => codes.get(s.module)))];
  for (const k of ['createRenderPipeline', 'createComputePipeline']) wrap(D, k, (p, [d]) => (pipes.set(p, pipe(d)), p));
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) wrap(D, k, (w, [d]) => { const own = pipe(d); return w.then(p => (pipes.set(p, own), p)); });
  wrap(D, 'createBindGroup', (g, [d]) => {
    const list = []; for (const e of d.entries) { const id = ids.get(e.resource); if (id) list.push([e.binding, id]); }
    groups.set(g, list); return g;
  });
  const now = new WeakMap(), of = p => now.get(p) ?? (now.set(p, { g: [] }), now.get(p));
  for (const P of [GPURenderPassEncoder, GPUComputePassEncoder, GPURenderBundleEncoder].map(c => c.prototype)) {
    wrap(P, 'setPipeline', function (r, [p]) { of(this).p = p; return r; });
    wrap(P, 'setBindGroup', function (r, [i, g]) { of(this).g[i] = g; return r; });
    for (const k of ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'dispatchWorkgroups', 'dispatchWorkgroupsIndirect'])
      wrap(P, k, function (r) {
        const { p, g } = of(this);
        for (const c of pipes.get(p) ?? []) g.forEach((b, i) => { for (const [at, id] of groups.get(b) ?? []) { const key = `${c}:${i}:${at}`; (M.reads.get(key) ?? M.reads.set(key, new Set()).get(key)).add(id); } });
        return r;
      });
  }
}
/** Least, most and mean of every channel, and how far channels lie apart: worked out on the chip, 64 x 64 dots at a time. */
export async function weigh() {
  const d = game.renderer.backend.device, M = window.pics, out = [], made = new Map();
  const kind = f => (/uint$/.test(f) ? 'u32' : /sint$/.test(f) ? 'i32' : 'f32'), wide = f => (/^(depth|stencil|r\d|r\d+|bc4|eac-r11)/.test(f) && !/^r?rg/.test(f) ? 1 : /^(rg\d|bc5|eac-rg)/.test(f) && !/^(rgb|rg11)/.test(f) ? 2 : /^rg11|^rgb9|^bc6/.test(f) ? 3 : 4);
  const read = async (buf, size) => { const r = d.createBuffer({ size, usage: 9 }), e = d.createCommandEncoder(); e.copyBufferToBuffer(buf, 0, r, 0, size); d.queue.submit([e.finish()]); await r.mapAsync(1); const a = new Float32Array(r.getMappedRange().slice(0)); r.destroy(); return a; };
  for (const [id, o] of M.all) {
    const { t } = o, row = { id, label: o.label, from: o.from, file: o.file, draws: o.draws, format: t.format, w: t.width, h: t.height, deep: t.depthOrArrayLayers, dims: o.dims, mips: t.mipLevelCount, samples: t.sampleCount };
    out.push(row);
    if (!o.can || t.sampleCount > 1 || /stencil/.test(t.format)) continue;
    const depth = /^depth/.test(t.format), k = kind(t.format), n = wide(t.format), box = o.dims === '3d', type = depth ? 'texture_depth_2d' : box ? `texture_3d<${k}>` : `texture_2d_array<${k}>`;
    d.pushErrorScope('validation');
    try {
      const key = type; let P = made.get(key);
      if (!P) made.set(key, (P = d.createComputePipeline({ layout: 'auto', compute: { entryPoint: 'main', module: d.createShaderModule({ code: `
        @group(0) @binding(0) var t: ${type}; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>; @group(0) @binding(2) var<uniform> at: vec4u;
        @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) {
          let s = textureDimensions(t); var lo = vec4f(1e30); var hi = vec4f(-1e30); var sum = vec4f(0); var gap = vec4f(0); var gap2 = vec4f(0);
          for (var j = 0u; j < 64u; j++) { for (var i = 0u; i < 64u; i++) { let p = g.xy * 64u + vec2u(i, j); if (p.x >= s.x || p.y >= s.y) { continue; }
            let v = vec4f(${depth ? 'vec4f(textureLoad(t, p, 0))' : box ? 'textureLoad(t, vec3u(p, at.x), 0)' : 'textureLoad(t, p, at.x, 0)'}); lo = min(lo, v); hi = max(hi, v); sum += v; gap = max(gap, abs(v.xxxy - v.yzwz)); gap2 = max(gap2, abs(v.yzxx - v.wwxx)); } }
          let k = (g.y * at.y + g.x) * 5u; o[k] = lo; o[k + 1u] = hi; o[k + 2u] = sum; o[k + 3u] = gap; o[k + 4u] = gap2; }` }) } })));
      const X = Math.ceil(t.width / 64), Y = Math.ceil(t.height / 64), size = X * Y * 80, o1 = d.createBuffer({ size, usage: 128 | 4 }), lo = Array(4).fill(Infinity), hi = Array(4).fill(-Infinity), sum = Array(4).fill(0), gap = Array(6).fill(0), layers = Math.min(t.depthOrArrayLayers, 64);
      row.one = 0; // squares of 64 x 64 dots that are all one value, weighed for memory nobody uses
      for (let l = 0; l < layers; l++) {
        const u = d.createBuffer({ size: 16, usage: 64 | 8 }); d.queue.writeBuffer(u, 0, new Uint32Array([l, X, 0, 0]));
        const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(P); c.setBindGroup(0, d.createBindGroup({ layout: P.getBindGroupLayout(0), entries: [{ binding: 0, resource: t.createView({ dimension: depth ? '2d' : box ? '3d' : '2d-array', baseMipLevel: 0, mipLevelCount: 1, ...(depth && { arrayLayerCount: 1, aspect: 'depth-only' }) }) }, { binding: 1, resource: { buffer: o1 } }, { binding: 2, resource: { buffer: u } }] })); c.dispatchWorkgroups(X, Y); c.end(); d.queue.submit([e.finish()]);
        const a = await read(o1, size); u.destroy();
        for (let i = 0; i < a.length; i += 20) { let same = true; for (let c = 0; c < 4; c++) { lo[c] = Math.min(lo[c], a[i + c]); hi[c] = Math.max(hi[c], a[i + 4 + c]); sum[c] += a[i + 8 + c]; if (c < n && a[i + c] !== a[i + 4 + c]) same = false; } for (let c = 0; c < 6; c++) gap[c] = Math.max(gap[c], a[i + 12 + c]); if (same) row.one += 1 / (X * Y * layers); }
        if (depth) break;
      }
      o1.destroy(); row.n = n; row.lo = lo.slice(0, n); row.hi = hi.slice(0, n); row.mean = sum.slice(0, n).map(v => v / (t.width * t.height * (depth ? 1 : layers))); row.gap = gap;
    } catch (e) { row.err = String(e).slice(0, 120); }
    const bad = await d.popErrorScope(); if (bad) row.err = bad.message.slice(0, 160);
  }
  return { rows: out, programs: M.programs, reads: [...M.reads].map(([k, s]) => [k, [...s]]) };
}
/** The ground's program writes into the picture how often it read instead of what it saw: red all reads, green those of one map, another one for every dot. Runs in the page, on the text of every program. */
export const counting = code => {
  if (!/fn surface \(/.test(code) || !/@fragment/.test(code) || !/wbLook/.test(code) || !/textureLoad\( \w+, nodeConst1, u32\( 0u \) \)/.test(code)) return code;
  code = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const names = [...new Set([...code.matchAll(/var (nodeUniform\d+) : texture_(?!storage)/g)].map(m => m[1]))], main = code.lastIndexOf('fn main('), SIZE = { textureSampleLevel: 1, textureLoad: 1, textureSampleGrad: 2, textureGather: 2 };
  // a function that is handed its map reads whichever it was given: that is asked by going through the calls
  const args = (s, at, types) => { const out = []; let deep = 0, from = at; for (let i = at; i < s.length; i++) { const c = s[i]; if (c === '(' || c === '[' || (types && c === '<')) deep++; else if (c === ')' || c === ']' || (types && c === '>')) { if (!deep) { out.push([from, i]); return out; } deep--; } else if (c === ',' && !deep) { out.push([from, i]); from = i + 1; } } return out; };
  const fns = [...code.matchAll(/\bfn (\w+)\s*\(/g)].map(m => ({ name: m[1], at: m.index, args: args(code, m.index + m[0].length, true).map(([a, b]) => code.slice(a, b)) })), mapped = new Map(); // function -> places of its maps
  for (const f of fns) mapped.set(f.name, f.args.flatMap((a, i) => (/texture_(2d|3d|depth)/.test(a) ? [[i, /(\w+)\s*:/.exec(a)[1]]] : [])));
  const within = i => fns.findLast(f => f.at < i);
  // every such function also gets the numbers of its maps
  const puts = [], number = (name, i) => { const k = names.indexOf(name); return k >= 0 ? `${k}` : `id_${name}`; };
  for (const f of fns) { const m = mapped.get(f.name); if (m.length) { const a = args(code, code.indexOf('(', f.at) + 1, true).at(-1); puts.push([a[1], ', ' + m.map(([, n]) => `id_${n}: i32`).join(', ')]); } }
  for (const m of code.matchAll(/\b(\w+)\s*\(/g)) {
    if (/\bfn $/.test(code.slice(m.index - 3, m.index))) continue;
    const a = args(code, m.index + m[0].length), name = k => code.slice(...a[k]).trim();
    if (SIZE[m[1]]) { const g = m[1] === 'textureGather', t = name(g ? 1 : 0), last = a.at(-1), two = SIZE[m[1]] === 2, int = m[1] === 'textureLoad'; puts.push([last[0], int ? ' i32(' : ' ('], [last[1], int ? `) + rdI(${number(t)})` : `) + ${two ? 'rd2' : 'rd1'}(${number(t)})`]); }
    else if (mapped.get(m[1])?.length) puts.push([a.at(-1)[1], ', ' + mapped.get(m[1]).map(([i]) => number(name(i))).join(', ')]);
  }
  let out = '', was = 0; for (const [at, t] of puts.sort((a, b) => a[0] - b[0])) (out += code.slice(was, at) + t), (was = at); out += code.slice(was);
  const head = `var<private> rdAll: f32; var<private> rdOne: f32; var<private> rdMine: i32;\nfn rdI(k: i32) -> i32 { rdAll += 1.0; if (k == rdMine) { rdOne += 1.0; } return 0; }\nfn rd1(k: i32) -> f32 { return f32(rdI(k)); }\nfn rd2(k: i32) -> vec2<f32> { return vec2<f32>(f32(rdI(k))); }\n`;
  const end = out.lastIndexOf('return');
  window.rdNames = names;
  out = out.slice(0, end) + `output.m0 = vec4<f32>(rdAll, rdOne, f32(rdMine), 7.0);\n\t` + out.slice(end);
  const at = out.indexOf('{', out.lastIndexOf('fn main(')) + 1;
  out = out.slice(0, at) + `\n\trdMine = (i32(fragCoord.x) + i32(fragCoord.y) * 7) % ${names.length};` + out.slice(at);
  const first = /^(\s*(?:enable|requires|diagnostic)[^;]*;|\s*\/\/[^\n]*\n)*/.exec(out)[0].length;
  return out.slice(0, first) + '\n' + head + out.slice(first);
};
