// What pictures in between (src/between.js) really bring: he rides at an even speed through the loop of the game itself (`game.next`), running free, in turns without and with them.
//   ALONE=1 bash tools/turn.sh node tools/wobble/doubled.mjs <port> name=x:z:heading:hour:km/h[:first],... ['&query']      SECONDS=1.5 a turn, ROUNDS=4
// Prints FPS (the middle of the turns), how evenly they come (the slowest tenth, as FPS), and how sharp the scene is drawn.
import puppeteer from '../chrome.mjs';
const [, , port, seats, query = ''] = process.argv;
const b = await puppeteer.launch({
  headless: true, protocolTimeout: 170000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
  defaultViewport: { width: +(process.env.W ?? 1512), height: +(process.env.H ?? 860), deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 600))); p.on('console', m => /invalid|error/i.test(m.text()) && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=${process.env.SCALE ?? 0.77}&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const s of seats.split(',')) {
    const [name, v] = s.split('=');
    const r = await p.evaluate(async ([x, z, h, hour, kmh], first, seconds, rounds) => {
      const g = game, P = g.play, R = P.rider, Q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), mid = (d, f = 0.5) => [...d].sort((a, b) => a - b)[(d.length * f) | 0];
      g.ui.show('ride'); P.manual = true; P.first = first; g.setHour(hour);
      const out = { off: { all: [], gaps: [] }, on: { all: [], gaps: [] } }, sent = []; // two pictures on the way, never more: that is what a browser allows, too
      const turn = async on => {
        g.between.on = on; P.start(x, z, (h * Math.PI) / 180, kmh / 3.6);
        let last = 0, n = 0, t0 = 0;
        for (let i = 0; ; i++) {
          await wait(); const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
          if (i === 24) t0 = now; else if (i > 24) { n++; out[on ? 'on' : 'off'].gaps.push(now - last); if (now - t0 > seconds * 1000) { out[on ? 'on' : 'off'].all.push((n * 1000) / (now - t0)); break; } }
          last = now; R.input.tuck = 1; R.input.steer = Math.sin(i * dt * 1.8); const l = R.vel.length(); if (l > 0.5) R.vel.multiplyScalar(kmh / 3.6 / l);
          g.next(dt); sent.push(Q.onSubmittedWorkDone()); if (sent.length > 2) await sent.shift();
        }
        await Promise.all(sent.splice(0));
      };
      for (let k = 0; k < rounds; k++) { await turn(false); await turn(true); }
      g.between.on = false; await wait(); g.next(0.01); await Q.onSubmittedWorkDone(); await wait(); g.next(0.01); P.first = false;
      return Object.fromEntries(Object.entries(out).map(([q, o]) => [q, [mid(o.all), 1000 / mid(o.gaps, 0.9), o.all.map(a => a.toFixed(0)).join(' ')]]));
    }, v.split(':').slice(0, 5).map(Number), /:first$/.test(v), +(process.env.SECONDS ?? 1.5), +(process.env.ROUNDS ?? 4));
    console.log(`${name.padEnd(8)} drawn one by one ${r.off[0].toFixed(0)} FPS (slowest tenth ${r.off[1].toFixed(0)}; ${r.off[2]})     with pictures in between ${r.on[0].toFixed(0)} FPS (slowest tenth ${r.on[1].toFixed(0)}; ${r.on[2]})`);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
