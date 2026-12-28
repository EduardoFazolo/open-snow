// What the page's own thread does for one picture, in milliseconds, over a longer ride; who makes garbage; and the longest pictures of the ride with what ran in them.
//   ALONE=1 [W=1920 H=1080 DPR=1] bash tools/turn.sh node tools/wobble/page.mjs <port> '&level=low' [x:z:heading:hour:km/h,...] [own,all,made,slow]
// own: each function by itself; all: with everything it calls; made: what is made anew (bytes a picture); slow: the longest pictures. N: pictures at each place (400). ONLY=resort: only names with that in them.
import puppeteer from '../chrome.mjs';
const [, , port, query = '&level=low', seats = '-4231:331:350:14.5:110,-4700:900:270:13:60,-6041:-305:199:9.2:60', what = 'own,all,made,slow'] = process.argv, E = process.env, N = +(E.N ?? 400), W = what.split(','), only = new RegExp(E.ONLY ?? '');
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: +(E.W ?? 1920), height: +(E.H ?? 1080), deviceScaleFactor: +(E.DPR ?? 1) } });
const name = f => `${f.functionName || '-'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`, list = (title, o, n, unit = 1, digits = 2) => { console.log(title); Object.entries(o).filter(q => only.test(q[0])).sort((a, b) => b[1] - a[1]).slice(0, n).forEach(([k, v]) => console.log(`   ${(v / unit).toFixed(digits).padStart(7)}  ${k}`)); };
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  // One long way without a jump: whoever is set down somewhere has the ground there laid anew, and that is not riding. `begin` is not counted.
  await p.evaluate(() => {
    const g = game, P = g.play, r = P.rider, Q = g.renderer.backend.device.queue; let k = 0, v = 0, last = 0;
    const one = async () => { await new Promise(requestAnimationFrame); const t = performance.now(), l = r.vel.length(), gap = t - last; last = t; k++; r.input.steer = Math.sin(k / 60) * 0.6; if (l > 0.5) r.vel.multiplyScalar(v / l); g.sim(1 / 100); const m = performance.now(); g.frame(); return [t, m - t, performance.now() - m, gap]; };
    globalThis.begin = async ([x, z, h, hour, kmh]) => { g.ui.show('ride'); P.manual = true; g.setHour(hour); v = kmh / 3.6; k = 0; P.start(x, z, (h * Math.PI) / 180, v); for (let i = 0; i < 80; i++) await one(); await Q.onSubmittedWorkDone(); };
    globalThis.ride = async n => { const out = []; last = performance.now(); for (let i = 0; i < n; i++) out.push(await one()); return out; };
  });
  const c = await p.createCDPSession(), places = seats.split(',').map(s => s.split(':').map(Number)), pictures = N * places.length;
  await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 250 });
  const all = [], own = {}, whole = {}, times = [];
  for (const at of places) {
    await p.evaluate(a => begin(a), at);
    await c.send('Profiler.start'); all.push(await p.evaluate(n => ride(n), N)); const { profile } = await c.send('Profiler.stop');
    const by = new Map(profile.nodes.map(n => [n.id, name(n.callFrame)])), up = new Map(); for (const n of profile.nodes) for (const k of n.children ?? []) up.set(k, n.id);
    const ways = new Map(), way = id => { if (!ways.has(id)) { const o = new Set(); for (let q = id; q; q = up.get(q)) o.add(by.get(q)); ways.set(id, o); } return ways.get(id); };
    let t = profile.startTime; const mine = [];
    profile.samples.forEach((id, i) => { t += profile.timeDeltas[i]; const d = (profile.timeDeltas[i + 1] ?? 0) / 1000; own[by.get(id)] = (own[by.get(id)] ?? 0) + d; for (const a of way(id)) whole[a] = (whole[a] ?? 0) + d; mine.push([t / 1000, way(id), d]); });
    times.push([mine, all.at(-1)[0][0] - (mine.find(q => [...q[1]].some(k => /^sim main/.test(k)))?.[0] ?? 0)]); // the profile has a clock of its own: both begin with the first step of the ride
  }
  all.forEach((d, i) => { const by = k => d.map(q => q[k]).sort((a, b) => a - b), m = k => by(k)[d.length >> 1].toFixed(2), gap = by(3); console.log(`${seats.split(',')[i].padEnd(28)} ride ${m(1)}, drawing ${m(2)}, from picture to picture ${m(3)}, slowest hundredth ${gap[Math.floor(d.length * 0.99)].toFixed(1)}, longest ${gap.at(-1).toFixed(1)}`); });
  if (W.includes('own')) list('ms a picture, each function by itself', own, +(E.TOP ?? 45), pictures, 3);
  if (W.includes('all')) list('ms a picture, with all it calls', whole, +(E.TOP ?? 70), pictures, 3);
  if (W.includes('slow')) {
    const slow = all.flatMap((d, i) => d.slice(1).map(q => [...q, i])).sort((a, b) => b[1] + b[2] - a[1] - a[2]).slice(0, 8); // work of the page itself in one picture
    console.log('the longest pictures of the page (ride + drawing), and what ran in them more than usual');
    for (const [at, r, f, , i] of slow) { const o = {}, [mine, shift] = times[i]; for (const [tt, on, d] of mine) if (tt + shift > at && tt + shift < at + r + f) for (const a of on) o[a] = (o[a] ?? 0) + d;
      console.log(`   ${(r + f).toFixed(1)} ms at place ${i + 1} (ride ${r.toFixed(1)}, drawing ${f.toFixed(1)}): ` + Object.entries(o).map(([k, v]) => [k, v - (whole[k] ?? 0) / pictures]).sort((a, b) => b[1] - a[1]).slice(0, 14).filter(q => q[1] > 0.5 && !/^(\(root|one pptr|globalThis|- pptr|frame main|sim main|second main|first main|picture main|ride |render |_render|updateBefore)/.test(q[0])).map(([k, v]) => `${k} +${v.toFixed(1)}`).join(', ')); }
  }
  if (W.includes('made')) {
    await c.send('HeapProfiler.enable'); const heap = { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }, made = {}, walk = n => { const k = name(n.callFrame); made[k] = (made[k] ?? 0) + n.selfSize; n.children.forEach(walk); };
    for (const at of places) { await p.evaluate(a => begin(a), at); await c.send('HeapProfiler.startSampling', heap); await p.evaluate(n => ride(n).then(() => 0), 200); walk((await c.send('HeapProfiler.stopSampling')).profile.head); }
    console.log(`made anew: ${(Object.values(made).reduce((a, b) => a + b, 0) / 200 / places.length / 1024).toFixed(0)} KB a picture`); list('KB a picture', made, 30, 200 * places.length * 1024, 1);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
