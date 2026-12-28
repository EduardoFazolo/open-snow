// What the snow of src/wobble/ costs, pass by pass on the graphics chip (they overlap: each counts for the time it adds), standing and riding:  ALONE=1 bash tools/turn.sh node tools/wobble/cost.mjs <port> ['&query;;&other query'] [seat=x:z:heading:hour,...] [km/h 0,40,110]
// The window of a weaker computer: W=1920 H=1080 DPR=1 before it (also for pair, parts and same). FPS=1: only the pictures a second, in seconds. BETWEEN=1: every second picture is worked out from the last (src/between.js).
// For each: pictures a second running free, the processor's part, and every pass with its milliseconds (middle and mean: work that comes only now and then shows in the mean).
import puppeteer from '../chrome.mjs';
import { early, ready } from './stamps.mjs';
const [, , port, queries = '', seats = 'crete=-4231:331:350:14.5', speeds = '0,40,110'] = process.argv;
const b = await puppeteer.launch({
  headless: true, protocolTimeout: 170000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'],
  defaultViewport: { width: +(process.env.W ?? 1512), height: +(process.env.H ?? 860), deviceScaleFactor: +(process.env.DPR ?? 2) }, // what a full window leaves him
});
try {
  const system = await b.target().createCDPSession();
  for (const query of queries.split(';;')) {
    const p = await b.newPage();
    p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
    p.on('console', m => /error|invalid/i.test(m.text()) && console.log(m.text().slice(0, 600)));
    await p.evaluateOnNewDocument(early);
    await p.exposeFunction("chromeWorked", async () => { const { processInfo } = await system.send('SystemInfo.getProcessInfo'), of = t => processInfo.filter(q => q.type === t).reduce((a, q) => Math.max(a, q.cpuTime), 0); return [of('renderer'), of('GPU')]; }); // seconds each process of Chrome has worked
    await p.goto(`http://localhost:${port}/?test&scale=${process.env.SCALE ?? 0.77}&day=clear${query}`);
    await p.waitForFunction('window.game?.ready', { timeout: 80000 });
    console.log(`== ${query || 'as it is'}`);
    await p.evaluate(ready);
    let s0 = null;
    for (const s of seats.split(',')) for (const kmh of speeds.split(',').map(Number)) {
      const [name, v] = s.split('='), at = v.split(':').map(Number);
      const c = process.env.PROFILE && (await p.createCDPSession()); if (c) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); if (!s0) await p.exposeFunction('profile', () => s0.send('Profiler.start')); s0 = c; }
      const r = await p.evaluate(async ([x, z, h, hour], kmh, only, tween) => {
        const g = game, P = g.play, r = P.rider, Q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), v = kmh / 3.6, mid = (d, f = 0.5) => d.sort((a, b) => a - b)[(d.length * f) | 0];
        g.ui.show('ride'); P.manual = true; g.setHour(hour);
        const begin = async () => { P.start(x, z, (h * Math.PI) / 180, v); for (let i = 0; i < 24; i++) await go(); await Q.onSubmittedWorkDone(); },
          go = async () => { await wait(); const s = performance.now(); if (kmh) { const l = r.vel.length(); if (l > 0.5) r.vel.multiplyScalar(v / l); g.sim(1 / 100); } else g.sim(0); const t = performance.now(); shown++; if (tween && shown % 2 === 0) g.between.draw(g.cam, P.at, 0.01, g.shutter); else { g.frame(); if (tween) g.between.took(g.cam, P.at, 0.02, g.shutter.value); } moves.push(t - s); if (last) gaps.push(t - last); last = t; return performance.now() - t; }, moves = [], gaps = [];
        let last = 0, shown = 0;
        const free = [], cpu = [], done = [], parts = {};
        let n = 0, said = '';
        for (let k = 0; k < 1; k++) {
          await begin(); await globalThis.profile?.(); const chrome = await chromeWorked(); moves.length = gaps.length = 0; last = 0;
          const t0 = performance.now(); for (let i = 0; i < 50; i++) cpu.push(await go()); await Q.onSubmittedWorkDone(); free.push((performance.now() - t0) / 50); const later = await chromeWorked(); said = `ride itself ${mid(moves).toFixed(1)}, Chrome's page ${((later[0] - chrome[0]) * 20).toFixed(1)} and its graphics ${((later[1] - chrome[1]) * 20).toFixed(1)}, from picture to picture ${mid(gaps).toFixed(1)} middle ${mid(gaps, 0.9).toFixed(1)} slowest tenth, hangs ${gaps.map((v, i) => [i, v]).filter(q => q[1] > 18).map(q => q[0] + ":" + q[1].toFixed(0)).join(" ") || "none"}`;
          if (only) break; // FPS=1: only how many pictures a second
          await begin(); T.on = true;
          for (let i = 0; i < 22; i++) { const t = performance.now(); await go(); await Q.onSubmittedWorkDone(); if (i > 2) done.push(performance.now() - t); const [by] = await T.read(); for (const q in by) (parts[q] ??= []).push(by[q]); n++; }
          T.on = false;
        }
        return [mid(free), mid(cpu), mid(done), Object.entries(parts).map(([q, d]) => [q, mid(d), d.reduce((a, b) => a + b, 0) / n, mid(d, 0.95)]), g.renderer.domElement.width, g.renderer.domElement.height, r.vel.length() * 3.6, said];
      }, at, kmh, !!process.env.FPS, !!process.env.BETWEEN);
      console.log(`${name} ${kmh} km/h: ${r[0].toFixed(1)} ms a picture running free (${(1000 / r[0]).toFixed(0)} a second), processor ${r[1].toFixed(1)}, ${r[7]}, one at a time ${r[2]?.toFixed(1) ?? '-'}  [${r[4]}x${r[5]}]`);
      if (c) { // what the processor does meanwhile, function by function
        const { profile } = await c.send('Profiler.stop'), own = {}; const by = new Map(profile.nodes.map(n => [n.id, n]));
        profile.samples.forEach((id, i) => { const f = by.get(id).callFrame, k = `${f.functionName || '-'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`; own[k] = (own[k] ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000; });
        const all = {}, walk = (n, over) => { const f = n.callFrame, k = `${f.functionName || '-'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`, mine = times.get(n.id) ?? 0, t = (n.children ?? []).reduce((a, c) => a + walk(by.get(c), over.has(k) ? over : new Set([...over, k])), mine); if (!over.has(k)) all[k] = (all[k] ?? 0) + t; return t; }, times = new Map(); // with everything it calls
        profile.samples.forEach((id, i) => times.set(id, (times.get(id) ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000)); walk(profile.nodes[0], new Set());
        const frames = all[Object.keys(all).find(k => /^frame main/.test(k))]; for (const [k, t] of Object.entries(all).sort((a, b) => b[1] - a[1]).filter(q => !/^\(|pptr/.test(q[0]) && (process.env.PROFILE === '3' || !/three/.test(q[0]))).slice(0, 45)) console.log(`   ${((t / frames) * 100).toFixed(1).padStart(6)} with all it calls, frame = 100: ${k}`);
        const sum = Object.values(own).reduce((a, b) => a + b, 0); for (const [k, t] of Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`   ${((t / sum) * 100).toFixed(1).padStart(5)} %  ${k}`);
      }
      for (const [q, m, a, top] of r[3].sort((a, b) => b[2] - a[2]).filter(q => q[2] > +(process.env.FROM ?? 0.05))) console.log(`   ${q.padEnd(34)} ${m.toFixed(2).padStart(6)} middle ${a.toFixed(2).padStart(6)} mean ${top.toFixed(2).padStart(6)} worst`);
    }
    await p.close();
  }
} finally { await b.close(); }
process.exit(0);
