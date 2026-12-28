// Several ways of drawing the snow of src/wobble/ in turns of a few pictures in ONE page, so all feel the same load, and never waiting for a picture, or the chip slows its clock down:  ALONE=1 bash tools/turn.sh node tools/wobble/pair.mjs <port> 'now=;;name=js;;name=js' [name=x:z:heading:hour:km/h,...]
// Each is compared with the first. The js gets g (the game) and s (newSnow) and returns what puts it back. GROUND in front of it: the ground's program is built once more, and drawn (only then is it really made), while the js holds (for switches read while it is built).
import puppeteer from '../chrome.mjs';
import { early, ready } from './stamps.mjs';
const [, , port, ways, list = 'ride=-4231:331:350:14.5:110'] = process.argv, rounds = +(process.env.ROUNDS ?? 8),
  parts = [['drawing', 'output'], ['maps', '^(near|wide) '], ['air', 'powder|rgba16float  '], ['glints', 'glints'], ['all', '^= ']]; // the chip's own clock, steadier than the first two numbers
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'], defaultViewport: { width: +(process.env.W ?? 1512), height: +(process.env.H ?? 860), deviceScaleFactor: +(process.env.DPR ?? 2) } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|invalid/i.test(m.text()) && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(early);
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear${process.env.QUERY ?? ''}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  await p.evaluate(ready);
  const names = await p.evaluate(async ways => {
    game.ui.show('ride'); game.play.manual = true;
    const g = game, s = globalThis.newSnow, day = g.terrain.snowDay; let own = null; const put = day.put; day.put = m => put.call(day, (own = m)); own = [g.terrain.rings[0].material, g.terrain.sheet.material, g.terrain.away.material, g.terrain.pierced.material];
    const first = own; globalThis.WAYS = [];
    const names = [];
    for (const one of ways.split(';;')) {
      const i = one.indexOf('='), js = one.slice(i + 1), run = new Function('g', 's', js.replace('GROUND', ''));
      if (!js.startsWith('GROUND')) WAYS.push(() => run(g, s));
      else { const undo = run(g, s), made = day.make(false); put.call(day, made); for (let i = 0; i < 3; i++) { await new Promise(requestAnimationFrame); g.sim(0.001); g.frame(); } undo?.(); put.call(day, first); WAYS.push(() => { put.call(day, made); return () => put.call(day, first); }); }
      names.push(one.slice(0, i));
    }
    return names;
  }, ways);
  for (const item of list.split(',')) {
    const [name, v] = item.split('=');
    const r = await p.evaluate(async ([x, z, h, hour, kmh], rounds, PARTS) => {
      const g = game, P = g.play, r = P.rider, Q = g.renderer.backend.device.queue, v = kmh / 3.6, D = WAYS.map(() => []), off = WAYS.map(() => []), chip = WAYS.map(() => []), mid = (d, f = 0.5) => [...d].sort((a, b) => a - b)[(d.length * f) | 0];
      g.ui.show('ride'); P.manual = true; g.setHour(hour);
      const go = async () => { await new Promise(requestAnimationFrame); const l = r.vel.length(); if (kmh && l > 0.5) r.vel.multiplyScalar(v / l); g.sim(kmh ? 1 / 100 : 1 / 1000); g.frame(); };
      P.start(x, z, (h * Math.PI) / 180, v); for (const w of WAYS) { const undo = w(); for (let i = 0; i < 6; i++) await go(); undo?.(); }
      for (let k = 0; k < rounds; k++) {
        const m = [], start = async () => { if (kmh) { P.start(x, z, (h * Math.PI) / 180, v); for (let i = 0; i < 12; i++) await go(); } };
        for (let q = 0; q < WAYS.length; q++) { const w = k % 2 ? WAYS.length - 1 - q : q; if (q % 3 === 0) await start(); const undo = WAYS[w](); for (let i = 0; i < 3; i++) await go(); await Q.onSubmittedWorkDone(); const t = performance.now(); for (let i = 0; i < 14; i++) { T.on = i > 7; T.nr = i; await go(); } T.on = false; await Q.onSubmittedWorkDone(); m[w] = (performance.now() - t) / 14; chip[w].push(...(await T.read())); undo?.(); D[w].push(m[w]); }
        m.forEach((t, w) => off[w].push(m[0] - t));
      }
      return D.map((d, w) => [mid(d, 0.1), mid(d), mid(off[w]), mid(off[w], 0.25), mid(off[w], 0.75), PARTS.map(part => mid(chip[w].map(by => Object.entries(by).reduce((a, [q, t]) => a + (new RegExp(part).test(q) ? t : 0), 0))))]);
    }, v.split(':').map(Number), rounds, parts.map(q => q[1]));
    r.forEach((q, w) => { const chip = q.pop().map((v, i) => `${parts[i][0]} ${v.toFixed(2)}`).join(', '); q = q.map(v => v.toFixed(1)); console.log(`${name.padEnd(8)} ${names[w].padEnd(14)} ${q[0]} / ${q[1]} ms (quietest tenth / middle)${w ? `, saves ${q[2]} (middle half ${q[3]} to ${q[4]})` : ''} | ${chip}`); });
  }
} finally { await b.close(); }
process.exit(0);
