// What costs what on another machine: a minute that plays by itself. tools/online.mjs lays it into the page at /?test&level=low&bench and writes what it says into told.log (`bench`);
// `node tools/online-clock.mjs <dist> bench` prints it. The same ride again and again, each time with one thing hidden or done another way, on the chip's own clock; then a few seconds of what the page itself works on.
(() => {
  const E = GPUCommandEncoder.prototype, make = GPUDevice.prototype.createCommandEncoder, view = GPUTexture.prototype.createView, of = new WeakMap(), ROOM = 2048, { min, max, round } = Math;
  let device, set, out, back, on = false, passes = [], picture = 0;
  GPUDevice.prototype.createCommandEncoder = function (d) { device ??= this; return make.call(this, d); };
  GPUTexture.prototype.createView = function (d) { const v = view.call(this, d); of.set(v, this); return v; };
  for (const k of ['beginComputePass', 'beginRenderPass']) {
    const own = E[k];
    E[k] = function (d) {
      if (!on || d?.timestampWrites || passes.length * 2 + 2 > ROOM) return own.call(this, d);
      const v = d?.colorAttachments?.[0]?.view ?? d?.depthStencilAttachment?.view, t = v && (of.get(v) ?? v), n = passes.length * 2;
      passes.push([picture, `${k === 'beginRenderPass' ? 'draw' : 'sums'} ${d?.label ?? ''} ${t?.width ? `${t.width}x${t.height}x${d.colorAttachments?.length ?? 0} ${t.format}` : ''}`.replace(/renderContext_\d+|compute_\d+/g, '').replace(/ +/g, ' ').trim()]);
      return own.call(this, { ...d, timestampWrites: { querySet: set, beginningOfPassWriteIndex: n, endOfPassWriteIndex: n + 1 } });
    };
  }
  const tell = (what, text) => navigator.sendBeacon('/told', JSON.stringify({ kind: 'bench', t: round(performance.now()), what, text })), mid = v => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0, tick = () => new Promise(requestAnimationFrame);
  const sign = document.createElement('div');
  Object.assign(sign.style, { position: 'fixed', inset: 'auto 0 12% 0', zIndex: 99, textAlign: 'center', font: '600 22px sans-serif', color: '#fff', textShadow: '0 0 12px #003' });
  const say = t => (sign.textContent = t);
  /** Pictures drawn one after the other: the middle one of the chip's work, of every pass, and of the page's. */
  const some = async (n, ride) => {
    const page = [], sims = [];
    passes = []; on = true;
    for (picture = 0; picture < n; picture++) { await tick(); const a = performance.now(); ride(); const b = performance.now(); game.frame(); sims.push(b - a); page.push(performance.now() - b); }
    on = false;
    const mine = passes, count = mine.length * 2, e = make.call(device);
    e.resolveQuerySet(set, 0, count, out, 0); e.copyBufferToBuffer(out, 0, back, 0, count * 8); device.queue.submit([e.finish()]);
    await back.mapAsync(1); const v = new BigUint64Array(back.getMappedRange()).slice(0, count); back.unmap();
    const whole = Array.from({ length: n }, () => []), by = {};
    mine.forEach(([p, name], i) => { const a = Number(v[2 * i] - v[0]) / 1e6, b = Number(v[2 * i + 1] - v[0]) / 1e6; if (b > a) whole[p].push([a, b]), ((by[name] ??= Array(n).fill(0))[p] += b - a); });
    const busy = whole.map(L => { let all = 0, end = -1e9; for (const [a, b] of L.sort((x, y) => x[0] - y[0])) (all += max(0, b - max(a, end))), (end = max(end, b)); return all; });
    return { chip: +mid(busy).toFixed(2), page: +mid(page).toFixed(1), sim: +mid(sims).toFixed(1), by: Object.fromEntries(Object.entries(by).map(([k, L]) => [k, +mid(L).toFixed(2)]).filter(r => r[1] >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 14)) };
  };
  const run = async () => {
    const g = game, P = g.play, f = g.resort.forest, root = g.resort.group.parent, sheet = g.terrain.sheet, ride = () => ((P.rider.input.steer = Math.sin(performance.now() / 700) * 0.5), g.sim(1 / 45)), aa = g.aa;
    document.body.append(sign); say('Measuring …'); navigator.wakeLock?.request('screen').catch(() => {});
    set = device.createQuerySet({ type: 'timestamp', count: ROOM }); out = device.createBuffer({ size: ROOM * 8, usage: 0x200 | 4 }); back = device.createBuffer({ size: ROOM * 8, usage: 9 });
    g.ui.show('ride'); P.manual = true; if (P.first) P.toggleView(); document.querySelector('#ui').style.opacity = 0;
    const c = g.renderer.domElement, set1 = ([x, z, head, kmh, hour]) => { P.start(x, z, (head * Math.PI) / 180, kmh / 3.6); g.setHour(hour); g.terrain.light(g.sky, g.renderer, true); };
    const hide = (...L) => [() => L.forEach(o => o && ((o.was = o.visible), (o.visible = false))), () => L.forEach(o => o && (o.visible = o.was))], smooth = how => [() => ((aa._squares = null), (aa.plain = how)), () => {}], paint = sheet.material; g.terrain.blank(); const plain = sheet.material; sheet.material = paint;
    const first = aa.plain, same = [() => {}, () => {}], usual = g.size.scene, size = s => [() => g.sharp(s), () => g.sharp(usual)];
    const scene = root.children.filter(o => o !== g.resort.group), resort = g.resort.group.children.filter(o => !f.group.includes(o)), group = (where, L, many) => { const n = Math.ceil(L.length / many), all = {}; for (let i = 0; i < L.length; i += n) all[`without ${where} ${i}: ${L.slice(i, i + n).map(o => o.name || o.type).join(' ').slice(0, 80)}`] = hide(...L.slice(i, i + n)); return all; };
    const smoothing = { 'smoothing in squares of 16': smooth(null), 'smoothing in squares of 8': [() => { smooth(null)[0](); }, () => {}], 'smoothing plain, drawn, 5': smooth({ draw: true, six: false }), 'smoothing plain, step, 5': smooth({ draw: false, six: false }), 'smoothing plain, drawn, 6': smooth({ draw: true, six: true }), 'smoothing plain, step, 6': smooth({ draw: false, six: true }) };
    const parts = { 'ground without its paint': [() => (sheet.material = plain), () => (sheet.material = paint)], 'without ground': hide(sheet, g.terrain.rest), 'without rings': hide(...g.terrain.rings), 'without needles': hide(f.group[0]), 'without tree snow, wood': hide(f.group[1]), 'without tree pictures': hide(f.group[2]), 'without trees': hide(...f.group), 'without him': hide(P.figure.root), 'without everything': hide(...root.children), 'scene at 0.4': size(0.4), 'scene at 0.28': size(0.28) };
    const seats = [['run', [-3980, 695, 352, 60, 14], { ...smoothing, 'as it is': [smooth(first)[0], () => {}], ...parts, 'as it is, again': same, ...group('scene', scene, 7), ...group('resort', resort, 7) }], ['again', [-3980, 695, 352, 60, 14], { ...smoothing, 'as it is': [smooth(first)[0], () => {}], ...parts, 'as it is, again': same }], ['forest', [-4700, 900, 270, 45, 13], { 'as it is': same, ...parts }], ['village', [-5901, 78, 180, 18, 12.5], { 'as it is': same, 'ground without its paint': parts['ground without its paint'], 'without trees': parts['without trees'], 'without resort': hide(g.resort.group), 'as it is, again': same }]];
    let done = 0; const all = seats.reduce((n, s) => n + Object.keys(s[2]).length, 0);
    tell('start', { agent: navigator.userAgent, size: `${c.width}x${c.height}`, level: g.graphics.level });
    for (const [where, seat, ways] of seats) {
      set1(seat); for (let i = 0; i < 25; i++) { await tick(); ride(); g.frame(); }
      for (const [name, [off, undo]] of Object.entries(ways)) {
        P.start(seat[0], seat[1], (seat[2] * Math.PI) / 180, seat[3] / 3.6); off();
        if (name.endsWith('of 8')) { await tick(); g.frame(); aa._squares.pipes[0] = false; }
        for (let i = 0; i < 4; i++) { await tick(); ride(); g.frame(); }
        try { tell(where, { name, ...(await some(9, ride)) }); } catch (e) { tell(where, { name, error: String(e) }); }
        undo(); say(`Measuring … ${round((100 * ++done) / (all + 6))} %`);
      }
    }
    if (window.Profiler) {
      set1(seats[0][1]); const p = new Profiler({ sampleInterval: 1, maxBufferSize: 60000 }), t = performance.now(); let n = 0;
      while (performance.now() - t < 9000) { await tick(); ride(); g.frame(); n++; }
      const { frames, resources, samples, stacks } = await p.stop(), own = new Map(), whole = new Map(), name = i => { const q = frames[i]; return `${q.name || '-'} ${q.resourceId === undefined ? '' : `${resources[q.resourceId].split('/').at(-1)}:${q.line}:${q.column}`}`; }, add = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
      let idle = 0;
      for (const s of samples) { if (s.stackId === undefined) { idle++; continue; } const seen = new Set(); for (let k = s.stackId, top = true; k !== undefined; k = stacks[k].parentId, top = false) { const w = name(stacks[k].frameId); if (top) add(own, w); if (!seen.has(w)) seen.add(w), add(whole, w); } }
      const best = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, 90);
      tell('page', { pictures: n, samples: samples.length, idle, every: p.sampleInterval, own: best(own) }); tell('page', { whole: best(whole) });
    } else tell('page', { error: 'no profiler' });
    tell('end', {}); say('Done, thank you! You can close this page.');
  };
  const wait = setInterval(() => { if (window.game?.ready) { clearInterval(wait); run().catch(e => (tell('error', String(e.stack)), say('Something went wrong, I can see it.'))); } }, 300);
})();
