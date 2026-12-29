// What does the graphics chip spend a picture on? Its own clock, read at both ends of every pass. ALONE=1 bash tools/turn.sh node tools/check/passes.mjs <port> [x:z:heading:hour] ["js of g, before"] [pictures 60]
// PARTS=1: how long the drawing of the scene takes with one thing hidden after the other.
// Nobody waits for the chip between two pictures, as in play: with pauses this Mac lowers the chip's clock after 17 s, first by a third and then to a quarter, and every number is wrong
// (long believed, 28 Dec). A fixed piece of work is timed beside every picture, and pictures at a lower clock are left out.
// Passes overlap a little on Apple's chips, so the parts add up to somewhat more than the whole; the last line is from the first to the last.
import puppeteer from '../chrome.mjs';
const [, , port, at = '-4231:331:350:13.9', js = '', count = 60] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR ' + e));
  await p.evaluateOnNewDocument(() => {
    window.WebSocket = class { addEventListener() {} close() {} send() {} };
    const of = new WeakMap(), view = GPUTexture.prototype.createView, MOST = 256; GPUTexture.prototype.createView = function (d) { const v = view.call(this, d); of.set(v, this); return v; };
    const clock = (window.clock = { on: false, names: [] });
    const name = (d, kind) => { const v = d?.colorAttachments?.[0]?.view ?? d?.depthStencilAttachment?.view, t = v && (of.get(v) ?? v); return `${kind} ${d?.label || ''} ${t?.width ? `${t.width}x${t.height}x${d.colorAttachments?.length ?? 0} ${t.format} ${t.label ?? ''}` : ''}`.trim(); };
    for (const [f, kind] of [['beginRenderPass', 'draw'], ['beginComputePass', 'sums']]) {
      const own = GPUCommandEncoder.prototype[f];
      GPUCommandEncoder.prototype[f] = function (d) {
        if (!clock.on || d?.timestampWrites || clock.names.length * 2 >= MOST - 2) return own.call(this, d);
        const n = clock.names.push(name(d, kind)) - 1; return own.call(this, { ...d, label: d?.label, colorAttachments: d?.colorAttachments, depthStencilAttachment: d?.depthStencilAttachment, timestampWrites: { querySet: clock.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 } });
      };
    }
    const FIXED = `@group(0) @binding(0) var<storage, read_write> o: array<f32>; @compute @workgroup_size(64) fn main(@builtin(global_invocation_id) i: vec3<u32>) { var a = f32(i.x) * 0.001; for (var k = 0; k < 1500; k++) { a = fract(a * 1.37 + 0.11) + 0.5; } o[i.x] = a; }`;
    clock.make = device => {
      clock.device = device; const U = GPUBufferUsage, buffer = usage => device.createBuffer({ size: MOST * 8, usage });
      clock.free = Array.from({ length: 10 }, () => ({ set: device.createQuerySet({ type: 'timestamp', count: MOST }), buf: buffer(U.QUERY_RESOLVE | U.COPY_SRC), read: buffer(U.COPY_DST | U.MAP_READ) }));
      const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: FIXED }), entryPoint: 'main' } }), out = device.createBuffer({ size: 262144, usage: U.STORAGE }), group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: out } }] });
      clock.fixed = (e, timestampWrites) => { const c = e.beginComputePass({ timestampWrites }); c.setPipeline(pipe); c.setBindGroup(0, group); c.dispatchWorkgroups(1024); c.end(); };
    };
    // One picture: `draw` draws it; its times arrive a little later in `into`, a list of { passes, whole, fixed }.
    clock.time = (draw, into) => {
      const f = clock.free.pop(); if (!f) return draw(); // the chip is behind: this picture goes untimed
      clock.set = f.set; clock.names = []; clock.on = true; draw(); clock.on = false; const names = clock.names, n = names.length; if (!n) return void clock.free.push(f);
      const e = clock.device.createCommandEncoder(); clock.fixed(e, { querySet: f.set, beginningOfPassWriteIndex: n * 2, endOfPassWriteIndex: n * 2 + 1 }); e.resolveQuerySet(f.set, 0, n * 2 + 2, f.buf, 0); e.copyBufferToBuffer(f.buf, 0, f.read, 0, n * 16 + 16); clock.device.queue.submit([e.finish()]);
      const done = f.read.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigInt64Array(f.read.getMappedRange().slice(0)); f.read.unmap(); clock.free.push(f); const passes = {}; let first = Infinity, last = -Infinity;
        for (let i = 0; i < n; i++) { const a = Number(t[i * 2]) / 1e6, z = Number(t[i * 2 + 1]) / 1e6; if (!a || !z || z < a) continue; first = Math.min(first, a); last = Math.max(last, z); passes[names[i]] = (passes[names[i]] ?? 0) + z - a; }
        into.push({ passes, whole: last - first, fixed: Number(t[n * 2 + 1] - t[n * 2]) / 1e6 }); clock.busy.delete(done);
      }); clock.busy.add(done);
    };
    clock.busy = new Set();
    /** Only the pictures at full clock. */
    clock.sound = list => { const own = list.map(l => l.fixed).sort((a, b) => a - b); clock.best = Math.min(clock.best ?? Infinity, own[own.length >> 2] ?? Infinity); return list.filter(l => l.fixed < clock.best * 1.25); };
  });
  await p.goto(`http://localhost:${port}/${process.env.PAGE ?? ''}?test&day=clear&people=0${process.env.QUERY ?? ''}`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  console.log(await p.evaluate(async ([x, z, h, hour], js, count, split) => {
    const g = game, d = g.renderer.backend.device, wait = () => new Promise(requestAnimationFrame); if (!d.features.has('timestamp-query')) return 'no clock on this chip'; clock.make(d);
    g.ui.show('ride'); g.play.manual = true; if (!g.play.first) g.play.toggleView(); g.setHour(hour); g.play.start(x, z, (h * Math.PI) / 180, 14); new Function('g', js)(g); g.resize(); g.sharp(g.size.scene);
    for (let i = 0; i < 40; i++) { await wait(); g.sim(1 / 75); g.frame(); }
    await d.queue.onSubmittedWorkDone();
    const mid = v => v.sort((a, b) => a - b)[v.length >> 1], some = async (n, into) => { for (let i = 0; i < n; i++) { await wait(); clock.time(() => { g.sim(split ? 1e-4 : 1 / 200); g.frame(); }, into); } }, back = () => Promise.all([...clock.busy]);
    if (split) {
      const f = g.resort.forest, root = g.resort.group.parent, hide = (...L) => [() => L.forEach(o => ((o.was = o.visible), (o.visible = false))), () => L.forEach(o => (o.visible = o.was))], sheet = g.terrain.sheet, paint = sheet.material; g.terrain.blank(); const plain = sheet.material; sheet.material = paint;
      const parts = { 'as it is': [() => {}, () => {}], 'ground: paint': [() => (sheet.material = plain), () => (sheet.material = paint)], 'ground: sheet': hide(sheet), 'ground: rest': hide(...(g.terrain.rest ? [g.terrain.rest] : [])), 'tree needles': hide(f.group[0]), 'tree snow, wood': hide(f.group[1]), 'tree pictures': hide(f.group[2]), 'all trees': hide(...f.group), 'he himself': hide(g.play.figure.root) };
      for (const [where, L] of [['scene', root.children.filter(c => c !== g.resort.group)], ['resort', g.resort.group.children.filter(c => !f.group.includes(c))]]) for (let i = 0, n = Math.ceil(L.length / 8); i < L.length; i += n) { const own = L.slice(i, i + n); parts[`${where} ${i}-${i + own.length - 1}: ${own.map(c => c.name || c.type + '(' + c.children.length + ')').join(' ').slice(0, 90)}`] = hide(...own); }
      parts['ground: rings'] = hide(...g.terrain.rings); parts.everything = hide(...root.children);
      const D = Object.fromEntries(Object.keys(parts).map(k => [k, []])), size = l => Object.entries(l.passes).find(([k]) => /x2 rgba16float/.test(k))?.[1] ?? 0;
      const from = performance.now(); const turns = Object.entries(parts).flatMap((p, i) => (i % 6 ? [p] : [['as it is', parts['as it is']], p])); // he stands still, or every part is measured at another place
      for (let r = 0; r < 30; r++) for (const [k, [off, on]] of turns) { if (performance.now() - from > 50e3) break; off(); await some(1, []); await some(5, D[k]); on(); } await back();
      for (const k in D) D[k] = clock.sound(D[k]).map(size); const all0 = mid(D['as it is']); return Object.entries(D).map(([k, v]) => [k, all0 - mid(v)]).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v.toFixed(2).padStart(6)} ms  ${k}`).join('\n') + `\n${all0.toFixed(2).padStart(6)} ms  the scene`;
    }
    const all = []; await some(count, all); await back(); const good = clock.sound(all), sums = new Map(); count = good.length; for (const l of good) for (const [k, v] of Object.entries(l.passes)) (sums.get(k) ?? sums.set(k, []).get(k)).push(v);
    const rows = [...sums].map(([k, v]) => [k, mid(v) * Math.min(v.length / count, 1), v.length / count]).sort((a, b) => b[1] - a[1]);
    return rows.filter(r => r[1] > 0.04).map(([k, v, n]) => `${v.toFixed(2).padStart(6)} ms  ${n < 0.95 ? `(${(n * 100).toFixed(0)} %) ` : ''}${k}`).join('\n') + `\n${rows.reduce((a, r) => a + r[1], 0).toFixed(2).padStart(6)} ms  all of them\n${mid(good.map(l => l.whole)).toFixed(2).padStart(6)} ms  from the first to the last (${good.length} of ${all.length} pictures at full clock)`;
  }, at.split(':').map(Number), js, +count, process.env.PARTS === '1'));
} finally { await Promise.race([b.close(), new Promise(d => setTimeout(d, 4000))]); } process.exit();
