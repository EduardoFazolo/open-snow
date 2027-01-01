// A block without enough readings comes back through the browser as null.
// Dividing that by a good time gives zero, a spurious 100% saving. Drop
// the whole pair and keep the following blocks lined up with one another.
export function pairedRatios(old, now) {
  const valid = t => Number.isFinite(t) && t > 0;
  return now.map((v, i) => valid(v) && valid(old[i]) ? v / old[i] : NaN).filter(Number.isFinite);
}

// The graphics chip's own clock for checks: page.evaluateOnNewDocument(clock) before the game is loaded, then clock.make(device) and clock.time(() => game.frame(), list) for every picture. Used by passes.mjs and price.mjs.
export const clock = () => {
  window.WebSocket = class { addEventListener() {} close() {} send() {} };
  const of = new WeakMap(), view = GPUTexture.prototype.createView, MOST = 1024; GPUTexture.prototype.createView = function (d) { const v = view.call(this, d); of.set(v, this); return v; };
  const clock = (window.clock = { on: false, names: [] });
  const name = (d, kind) => { const v = d?.colorAttachments?.[0]?.view ?? d?.depthStencilAttachment?.view, t = v && (of.get(v) ?? v); return `${kind} ${d?.label || ''} ${t?.width ? `${t.width}x${t.height}x${d.colorAttachments?.length ?? 0} ${t.format} ${t.label ?? ''}` : ''}`.trim(); };
  for (const [f, kind] of [['beginRenderPass', 'draw'], ['beginComputePass', 'sums']]) {
    const own = GPUCommandEncoder.prototype[f];
    GPUCommandEncoder.prototype[f] = function (d) {
      if (!clock.on || d?.timestampWrites || clock.names.length * 2 >= MOST - 2) return own.call(this, d);
      const n = clock.names.push(clock.who ? clock.who(kind, d, name(d, kind)) : name(d, kind)) - 1; return own.call(this, { ...d, label: d?.label, colorAttachments: d?.colorAttachments, depthStencilAttachment: d?.depthStencilAttachment, timestampWrites: { querySet: clock.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 } });
    };
  }
  const FIXED = `@group(0) @binding(0) var<storage, read_write> o: array<f32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3<u32>) { var a = f32(i.x) * 0.001; for (var k = 0; k < 1500; k++) { a = fract(a * 1.37 + 0.11) + 0.5; } o[i.x] = a; }`;
  clock.make = device => {
    clock.device = device; const U = GPUBufferUsage, buffer = usage => device.createBuffer({ size: MOST * 8, usage });
    clock.free = Array.from({ length: 10 }, () => ({ set: device.createQuerySet({ type: 'timestamp', count: MOST }), buf: buffer(U.QUERY_RESOLVE | U.COPY_SRC), read: buffer(U.COPY_DST | U.MAP_READ) }));
    const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: FIXED }), entryPoint: 'main' } }), out = device.createBuffer({ size: 262144, usage: U.STORAGE }), group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] });
    clock.fixed = (e, timestampWrites) => { const c = e.beginComputePass({ timestampWrites }); c.setPipeline(pipe); c.setBindGroup(0, group); c.dispatchWorkgroups(1024); c.end(); };
  };
  // One picture: `draw` draws it; its times arrive a little later in `into`, a list of { passes, each, whole, fixed }; each: every pass as [name, from, to]. clock.who(kind, d, name) may give a pass another name.
  clock.time = (draw, into) => {
    const f = clock.free.pop(); if (!f) return draw(); // the chip is behind: this picture goes untimed
    if (clock.fresh) f.set.destroy(), (f.set = clock.device.createQuerySet({ type: 'timestamp', count: MOST })); // a pass that is begun and then left empty writes no time: in an old set the last picture's would still stand there
    clock.set = f.set; clock.names = []; clock.on = true; draw(); clock.on = false; const names = clock.names, n = names.length; if (!n) return void clock.free.push(f);
    const e = clock.device.createCommandEncoder(); clock.fixed(e, { querySet: f.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 }); e.resolveQuerySet(f.set, 0, n * 2 + 2, f.buf, 0); e.copyBufferToBuffer(f.buf, 0, f.read, 0, n * 16 + 16); clock.device.queue.submit([e.finish()]);
    const done = f.read.mapAsync(GPUMapMode.READ).then(() => {
      const t = new BigInt64Array(f.read.getMappedRange().slice(0)); f.read.unmap(); const passes = {}, each = []; let first = Infinity, last = -Infinity;
      for (let i = 0; i < n; i++) { const a = Number(t[i * 2]) / 1e6, z = Number(t[i * 2 + 1]) / 1e6; if (!a || !z || z < a) continue; first = Math.min(first, a); last = Math.max(last, z); passes[names[i]] = (passes[names[i]] ?? 0) + z - a; each.push([names[i], a, z]); }
      into.push({ passes, each, first, last, whole: last - first, fixed: Number(t[n * 2 + 1] - t[n * 2]) / 1e6 }); clock.free.push(f); clock.busy.delete(done);
    }); clock.busy.add(done);
  };
  clock.busy = new Set();
  /** What each picture added when several are on their way at once: from the end of the one before it, or from its own beginning if the chip stood idle in between. Call it with the whole list in the order drawn. */
  clock.added = list => { let end = 0; for (const l of [...list].sort((a, b) => a.last - b.last)) (l.own = l.last - Math.max(l.first, end)), (end = l.last); return list; };
  /** Only the pictures at full clock. */
  clock.sound = list => { const own = list.map(l => l.fixed).sort((a, b) => a - b); clock.best = Math.min(clock.best ?? Infinity, own[own.length >> 2] ?? Infinity); return list.filter(l => l.fixed < clock.best * 1.25); };
};
