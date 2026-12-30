// What do the clouds cost, in pictures a second? One page rides by itself, as fast as the chip can (no beat of a screen), and changes what is drawn every third of a second, there and back, so that both feel the same place and the same load of other programs.
// Two figures: pictures a second (the first way as it came, the others against their neighbours in time and place), and what one picture takes on the chip's own clock, from its first pass to its last, only while the chip ran at full speed. The second is the steadier one.
//   ALONE=1 bash tools/turn.sh node tools/check/price.mjs <port> [day,day] [seat,seat] ['name=js;;name=js' run on `c` (game.clouds), by turns] ['&query']
// Seats: slope, forest, village (the stretches of way.mjs, 60 km/h), low (the slope in a low sun), up (standing, the view into the sky). SECS=8 a seat, MOUNTAIN=zermatt, LEVEL=medium. `same`: the first way against itself, what the figures are worth.
import puppeteer from '../chrome.mjs';
import { clock } from './clock.mjs';
import { riding } from './way.mjs';
const [, , port, days = 'bright', seats = 'slope,forest,village,low,up', ways = 'without=c.none=true;;with=c.none=false', query = ''] = process.argv, { env } = process;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization', '--disable-frame-rate-limit', '--disable-gpu-vsync'], defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 } });
let bad = 0;
try {
  const p = await b.newPage();
  p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 300))));
  p.on('console', m => /Uncaptured|Device Lost|invalid/i.test(m.text()) && bad++ < 4 && console.log('ERR', m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(clock);
  await p.evaluateOnNewDocument(() => (window.WebSocket = class { addEventListener() {} close() {} send() {} })); // somebody saves a file: the page stays
  await p.goto(`http://localhost:${port}/?test&level=${env.LEVEL ?? 'ultra'}&scale=${env.SCALE ?? 0.56}&hour=13&day=${days.split(',')[0]}${env.MOUNTAIN ? '&mountain=' + env.MOUNTAIN : ''}${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000, polling: 100 });
  await p.evaluate(riding);
  await p.evaluate(() => (game.ui.show('ride'), WAYS(1000)));
  const names = ways.split(';;').map(w => w.split('=')[0]), wide = t => t.padStart(8);
  console.log(`${'FPS, by pairs'.padEnd(20)}${names.map(wide).join('')}   longest picture (ms)   chip, ms a picture:${names.map(wide).join('')}    costs    same   at that pace costs FPS`);
  for (const day of days.split(',')) for (const seat of seats.split(',')) {
    const r = await p.evaluate(async (day, seat, ways, secs) => {
      const g = game, c = g.clouds, C = window.clock, P = g.play, wait = () => new Promise(requestAnimationFrame), { days } = await import('/src/weather.js'), run = ways.map(w => new Function('c', 'g', w)), q = WAY(seat === 'low' || seat === 'up' ? 'slope' : seat); // prettier-ignore
      g.weather.set(days[day]); g.weather.day = day; g.setHour(seat === 'low' ? 16.6 : 13); P.start(q[0][0], q[0][1], Math.atan2(q[1][0] - q[0][0], q[0][1] - q[1][1]), 14); // prettier-ignore
      if (seat !== 'up') RIDE(seat === 'low' ? 'slope' : seat, 60, 900);
      if (!C.device) C.make(g.renderer.backend.device);
      let into = []; // prettier-ignore
      // Three pictures on their way at most: more only pile up, and the page then stands still for a third of a second now and then. The chip never runs dry.
      const Q = g.renderer.backend.device.queue, sent = [], one = async () => { await wait(); if (sent.length > 2) await sent.shift(); if (seat !== 'up') g.sim(1 / 100); else { c.pass(1 / 100); g.cam.rotation.set(0.45, 0.6, 0, 'YXZ'); g.cam.updateMatrixWorld(); } C.time(() => g.frame(), into); sent.push(Q.onSubmittedWorkDone()); }; // prettier-ignore
      for (const f of run) { f(c, g); for (let i = 0, n = 0; i < 900 && n < 60; i++) { await one(); if (!c.wanted || (c.seen >= 1 && c.now === c.wanted && !c.todo.length)) n++; if (i === 3) g.terrain.light(g.sky, g.renderer, true); } } // prettier-ignore
      const K = run.length, all = run.map(() => []), most = run.map(() => []), chip = run.map(() => []), rest = [], from = performance.now();
      // ABBA BAAB: there and back cancels whatever changes slowly, and the next round begins with the other way, or one of them always gets the same places of the ride (in the forest that alone was worth 2.5 FPS)
      for (let r = 0; performance.now() - from < secs * 1000; r++) for (let k = 0; k < K * 2; k++) {
        const n = k < K ? k : K * 2 - 1 - k, w = r % 2 ? K - 1 - n : n; run[w](c, g); rest.push((into = [])); for (let i = 0; i < 12; i++) await one(); // every turn begins alike, also the one after itself // prettier-ignore
        const d = [], own = (into = []); chip[w].push(own); let t = performance.now(); const t0 = t; // prettier-ignore
        for (let i = 0; i < 24; i++) { await one(); const now = performance.now(); d.push(now - t); t = now; } // prettier-ignore
        all[w].push((t - t0) / 24); most[w].push(Math.max(...d));
      }
      await Promise.all([...C.busy]);
      C.added([...rest.flat(), ...chip.flat(2)]);
      return { all, most, chip: chip.map(l => l.map(own => C.sound(own).map(o => o.own))) };
    }, day, seat, ways.split(';;').map(w => w.slice(w.indexOf('=') + 1)), +(env.SECS ?? 8));
    const q = (v, f) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * f)] : NaN), fps = v => 1000 / q(v, 0.5),
      // every block by the middle of its pictures, then the first way against the last, block by block: they stand side by side in place and time
      block = r.chip.map(l => l.map(own => (own.length > 5 ? q(own, 0.5) : NaN))), apart = (a, b) => q(a.map((v, i) => b[i] - v).filter(Number.isFinite), 0.5),
      costs = apart(block[0], block.at(-1)), ms = block.map(v => q(v.filter(Number.isFinite), 0.5)), odd = block[0].filter((_, i) => i % 2), even = block[0].filter((_, i) => !(i % 2)); // prettier-ignore
    // The first way as it came, the others by what they took more or less than their neighbour: the plain middle of a few blocks only says which stretch of the ride each one got.
    const took = r.all.map(v => q(v, 0.5)), beat = r.all.map((v, i) => 1000 / (took[0] + (i ? apart(r.all[0], v) : 0)));
    console.log(`${(day + ' ' + seat).padEnd(20)}${beat.map(v => wide(v.toFixed(1))).join('')}   ${r.most.map(m => q(m, 0.5).toFixed(1)).join(' / ').padEnd(20)}                      ${ms.map(v => wide(v.toFixed(2))).join('')}  ${costs.toFixed(2).padStart(7)}  ${apart(even, odd).toFixed(2).padStart(6)}   ${(1000 / ms[0] - 1000 / (ms[0] + costs)).toFixed(1).padStart(6)}   (${r.all[0].length} x 24 pictures${Number.isFinite(costs) ? '' : ', none at full clock: the chip was busy elsewhere'})`);
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(bad ? 1 : 0);
