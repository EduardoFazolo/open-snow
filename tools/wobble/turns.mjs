// Pictures a second of the same ride, several ways in turns within one page: for small gains. Two starts of Chrome differ by some 4 %, this by about 1.
//   ALONE=1 [W=1920 H=1080 DPR=1] [ROUNDS=8] bash tools/turn.sh node tools/wobble/turns.mjs <port> '&level=low' 'now=;;old=js' [name=x:z:heading:hour:km/h,...]
// The js gets g (the game) and is run before each ride of its way: write in every way whatever another one changes.
import puppeteer from '../chrome.mjs';
const [, , port, query = '', ways = 'now=;;again=', list = 'crete=-4231:331:350:14.5:110,forest=-4700:900:270:13:60,street=-6041:-305:199:9.2:60'] = process.argv, E = process.env, rounds = +(E.ROUNDS ?? 8), all = ways.split(';;').map(w => [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)]), mid = d => [...d].sort((a, b) => a - b)[d.length >> 1];
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: +(E.W ?? 1920), height: +(E.H ?? 1080), deviceScaleFactor: +(E.DPR ?? 1) } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|invalid/i.test(m.text()) && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  await p.evaluate(() => {
    const g = game, P = g.play, r = P.rider, Q = g.renderer.backend.device.queue;
    globalThis.ride = async (js, [x, z, h, hour, kmh], n) => {
      new Function('g', js)(g);
      g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, kmh / 3.6);
      const a = [0, 0], one = async i => { await new Promise(requestAnimationFrame); const t = performance.now(), l = r.vel.length(); r.input.steer = 0.5 * Math.sin(i / 25); if (l > 0.5) r.vel.multiplyScalar(kmh / 3.6 / l); g.sim(1 / 100); const m = performance.now(); g.frame(); if (i >= 30) (a[0] += (m - t) / n), (a[1] += (performance.now() - m) / n); };
      for (let i = 0; i < 30; i++) await one(i);
      await Q.onSubmittedWorkDone(); const t = performance.now(); for (let i = 30; i < n + 30; i++) await one(i); await Q.onSubmittedWorkDone();
      return [(performance.now() - t) / n, ...a];
    };
  });
  for (const item of list.split(',')) {
    const [name, v] = item.split('='), at = v.split(':').map(Number), got = all.map(() => []);
    for (let k = 0; k <= rounds; k++) for (const w of k % 2 ? all.map((_, i) => all.length - 1 - i) : all.keys()) { const r = await p.evaluate((js, at, n) => ride(js, at, n), all[w][1], at, 70); if (k) got[w].push(r); } // the first round only warms up
    got.forEach((d, w) => { const f = i => mid(d.map(q => q[i])), gain = d.map((q, k) => (got[0][k][0] / q[0] - 1) * 100); console.log(name.padEnd(7), all[w][0].padEnd(10), `${(1000 / f(0)).toFixed(1).padStart(6)} FPS`, w ? `${mid(gain).toFixed(1).padStart(5)} % against the first (${Math.min(...gain).toFixed(1)} to ${Math.max(...gain).toFixed(1)})` : ''.padEnd(40), `ride ${f(1).toFixed(2)}, drawing ${f(2).toFixed(2)} ms`); });
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
