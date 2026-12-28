// Pictures a second, riding, running free: whole pages of the game in turns (queries between ;;, each compared with the first), so all feel the same load. About a minute.
//   ALONE=1 [W=1920 H=1080 DPR=1] [BETWEEN=1] bash tools/turn.sh node tools/wobble/free.mjs <port> ';;&rest=0' [name=x:z:heading:hour:km/h,...]
// A query that begins with @5198 is another version of the game, served at that port.
// Also: what the page's own thread works on one picture (ride and drawing), and Chrome's graphics process.
import puppeteer from '../chrome.mjs';
const [, , port, ways = ';;&rest=0', list = 'crete=-4231:331:350:14.5:110,forest=-4700:900:270:13:60,street=-6041:-305:199:9.2:60'] = process.argv, queries = ways.split(';;'), rounds = +(process.env.ROUNDS ?? 6), E = process.env;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: +(E.W ?? 1512), height: +(E.H ?? 860), deviceScaleFactor: +(E.DPR ?? 2) } });
try {
  const system = await b.target().createCDPSession(), chip = async () => (await system.send('SystemInfo.getProcessInfo')).processInfo.find(q => q.type === 'GPU').cpuTime * 1000, mid = d => [...d].sort((a, b) => a - b)[d.length >> 1];
  const pages = [];
  for (const query of queries) {
    const p = await b.newPage(); pages.push(p); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|invalid/i.test(m.text()) && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
    await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
    const own = /^@(\d+)(.*)/.exec(query); await p.goto(`http://localhost:${own?.[1] ?? port}/?test&scale=${E.SCALE ?? 0.77}&day=clear${own ? own[2] : query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000, polling: 300 });
  }
  for (const item of list.split(',')) {
    const [name, v] = item.split('='), at = v.split(':').map(Number), all = queries.map(() => []), order = queries.map((_, w) => w);
    for (let k = 0; k < rounds; k++) for (const w of k % 2 ? [...order].reverse() : order) {
      const p = pages[w]; await p.bringToFront();
      await p.evaluate(async ([x, z, h, hour, kmh], tween) => {
        const g = game, P = g.play, r = P.rider, v = kmh / 3.6; let n = 0; g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, v);
        globalThis.go = async () => { await new Promise(requestAnimationFrame); const t = performance.now(), l = r.vel.length(); if (l > 0.5) r.vel.multiplyScalar(v / l); g.sim(1 / 100); const m = performance.now(); if (tween && ++n % 2 === 0) g.between.draw(g.cam, P.at, 0.01, g.shutter); else { g.frame(); if (tween) g.between.took(g.cam, P.at, 0.02, g.shutter.value); } return [m - t, performance.now() - m]; };
        for (let i = 0; i < 24; i++) await go();
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
      }, at, !!E.BETWEEN);
      const c = await chip(), r = await p.evaluate(async () => { const t = performance.now(), a = [0, 0]; for (let i = 0; i < 60; i++) (await go()).forEach((q, j) => (a[j] += q / 60)); await game.renderer.backend.device.queue.onSubmittedWorkDone(); return [(performance.now() - t) / 60, ...a]; });
      all[w].push([...r, ((await chip()) - c) / 60]);
    }
    const of = (d, i) => mid(d.map(q => q[i]));
    all.forEach((d, w) => console.log(name.padEnd(7), (queries[w] || 'as it is').padEnd(18), `${(1000 / of(d, 0)).toFixed(1).padStart(6)} FPS`, w ? `(${(((mid(d.map((q, k) => all[0][k][0] / q[0]))) - 1) * 100).toFixed(1)} % faster than the first)`.padEnd(36) : ''.padEnd(36), `ride ${of(d, 1).toFixed(2)} ms, drawing ${of(d, 2).toFixed(2)}, Chrome's graphics process ${of(d, 3).toFixed(2)}`));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
