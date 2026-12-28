// What Chrome's graphics process (and the page's own thread, CrRendererMain) does for one picture (it turns the page's orders into those of the chip; on Windows it can be what holds everything up):  ALONE=1 [W= H= DPR=] bash tools/turn.sh node tools/wobble/chrome.mjs <port> ['&query'] [x:z:heading:hour:km/h] ['all=;;name=js;;...']
// For each busy thread: how much of the time it works, then the milliseconds a picture of everything it says about itself (own time, without what it calls; how often). Several ways (the js gets g, R resort, F forest, hide(thing), and undo): only the main thread, in one line each.
import puppeteer from '../chrome.mjs';
const [, , port, query = '', seat = '-4231:331:350:14.5:110', ways = 'all='] = process.argv, E = process.env, N = 60, all1 = ways.split(';;').map(w => [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)]);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: +(E.W ?? 1512), height: +(E.H ?? 860), deviceScaleFactor: +(E.DPR ?? 2) } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  await p.evaluate(async ([x, z, h, hour, kmh]) => { const g = game, P = g.play, r = P.rider, v = kmh / 3.6; g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, v);
    globalThis.go = async n => { for (let i = 0; i < n; i++) { await new Promise(requestAnimationFrame); const l = r.vel.length(); if (l > 0.5) r.vel.multiplyScalar(v / l); g.sim(1 / 100); g.frame(); } }; await go(30); }, seat.split(':').map(Number));
  for (const [name, js] of all1) {
  await p.evaluate(async js => { const g = game, undo = (globalThis.undo = []); new Function('g', 'R', 'F', 'hide', 'undo', js)(g, g.resort, g.resort.forest, o => { if (o) { const was = o.visible; o.visible = false; undo.push(() => (o.visible = was)); } }, undo); await go(12); }, js);
  await p.tracing.start({ categories: ['gpu', 'gpu.dawn', 'toplevel', 'disabled-by-default-gpu.dawn', 'disabled-by-default-gpu.service', '__metadata', 'devtools.timeline', 'blink', 'cc', 'viz', 'v8', 'disabled-by-default-v8.gc'] });
  const took = await p.evaluate(async n => { const t = performance.now(); await go(n); return performance.now() - t; }, N);
  const { traceEvents: all } = JSON.parse(Buffer.from(await p.tracing.stop()).toString()), names = {}, procs = {};
  for (const e of all) if (e.ph === 'M') { if (e.name === 'thread_name') names[e.pid + ':' + e.tid] = e.args.name; if (e.name === 'process_name') procs[e.pid] = e.args.name; }
  if (all1.length < 2) console.log(`${(took / N).toFixed(1)} ms a picture`);
  const page = all.filter(e => e.name === 'FireAnimationFrame').at(-1)?.pid, by = {}; for (const e of all) if (e.ph === 'X' && (/GPU/.test(procs[e.pid] ?? '') || (names[e.pid + ':' + e.tid] === 'CrRendererMain' && e.pid === page))) (by[e.pid + ':' + e.tid] ??= []).push(e);
  for (const [id, list] of Object.entries(by)) {
    list.sort((a, b) => a.ts - b.ts || b.dur - a.dur); const own = {}, stack = []; let busy = 0;
    for (const e of list) { while (stack.length && stack.at(-1).end <= e.ts) stack.pop(); const o = (own[e.name] ??= [0, 0, 0]); o[0] += e.dur; o[1]++; o[2] += e.tdur ?? 0; if (stack.length) own[stack.at(-1).name][0] -= e.dur; else busy += e.dur; stack.push({ name: e.name, end: e.ts + e.dur }); }
    if (busy / 1000 / took < 0.03) continue;
    if (all1.length > 1) { if (names[id] === 'CrGpuMain') console.log(`${name.padEnd(16)} ${(took / N).toFixed(1)} ms a picture, main thread busy ${(busy / 1000 / N).toFixed(1)}, sending ${(own['Queue::Submit'][0] / 1000 / N).toFixed(2)}, really working ${(own['Queue::Submit'][2] / 1000 / N).toFixed(2)} (${(own['Queue::Submit'][1] / N).toFixed(1)} x), reading orders ${((own['WebGPUDecoderImpl::HandleDawnCommands']?.[0] ?? 0) / 1000 / N).toFixed(2)}`); continue; }
    console.log(`== ${names[id]}: ${((busy / 1000 / took) * 100).toFixed(0)} % of the time`);
    for (const [q, [t, n, w]] of Object.entries(own).sort((a, b) => b[1][0] - a[1][0]).slice(0, 25)) if (t / 1000 / N > 0.02) console.log(`   ${(t / 1000 / N).toFixed(2).padStart(6)} ms  ${(n / N).toFixed(1).padStart(6)} x  ${q}${w / t < 0.7 && t / 1000 / N > 0.5 ? ` (really working ${(w / 1000 / N).toFixed(2)}, else waiting)` : ''}`);
  }
  await p.evaluate(() => globalThis.undo.reverse().forEach(f => f()));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
