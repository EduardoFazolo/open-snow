// What each part of the main picture costs on the graphics chip, by its own clock: the same standing view, one thing hidden or changed at a time, in turns.
// each=R.group.children: every thing in that list hidden by itself.
//   ALONE=1 bash tools/turn.sh node tools/wobble/parts.mjs <port> name=x:z:heading:hour,... 'all=;;noground=T.sheet.visible=false' ['&query']   (g game, T terrain, F forest, R resort, S new snow; `;;back=` is not needed: every way starts from the page as it was, `undo` holds what to put back)
import puppeteer from '../chrome.mjs';
import { early, ready } from './stamps.mjs';
const [, , port, seats, ways, query = ''] = process.argv;
const b = await puppeteer.launch({
  headless: true, protocolTimeout: 170000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'],
  defaultViewport: { width: +(process.env.W ?? 1512), height: +(process.env.H ?? 860), deviceScaleFactor: +(process.env.DPR ?? 2) },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.evaluateOnNewDocument(early);
  await p.goto(`http://localhost:${port}/?test&scale=${process.env.SCALE ?? 0.77}&day=clear${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  await p.evaluate(ready);
  for (const seat of seats.split(',')) {
    const [name, v] = seat.split('=');
    const r = await p.evaluate(async ([x, z, h, hour], ways, TURNS) => {
      const g = game, T1 = g.terrain, F = g.resort.forest, R = g.resort, S = globalThis.newSnow, clock = globalThis.T, Q = g.renderer.backend.device.queue, wait = () => new Promise(requestAnimationFrame), mid = d => d.sort((a, b) => a - b)[d.length >> 2];
      g.ui.show('ride'); g.play.manual = true; g.setHour(hour); g.play.start(x, z, (h * Math.PI) / 180, 8);
      const step = async on => { await wait(); g.sim(on); g.frame(); flying.push(Q.onSubmittedWorkDone()); if (flying.length > 2) await flying.shift(); }, flying = []; // two pictures on the way: the chip never rests, or it slows its clock and nothing can be compared
      for (let i = 0; i < 60; i++) await step(1 / 60);
      const all = ways.split(';;').map(w => { const cut = w.indexOf('='); return { name: w.slice(0, cut), js: w.slice(cut + 1), main: [], whole: [] }; });
      for (const w of all.filter(w => w.name === 'each')) { // each=R.group.children: every thing of that list by itself
        all.splice(all.indexOf(w), 1);
        new Function('g', 'T', 'F', 'R', 'S', 'return ' + w.js)(g, T1, F, R, S).forEach((o, i) => o.visible && o.layers.mask && o.count !== 0 && all.push({ name: `${i} ${o.name || o.material?.name || o.constructor.name} ${o.geometry ? ((o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3) | 0 : '-'} x ${o.count ?? o.geometry?.instanceCount ?? 1}`, js: `hide((${w.js})[${i}])`, main: [], whole: [] }));
      }
      for (let turn = 0; turn < +TURNS; turn++) for (const w of all) {
        const undo = []; const hide = o => { if (o) { const was = o.visible; o.visible = false; undo.push(() => (o.visible = was)); } };
        const set = (o, k, v) => { const was = o[k]; o[k] = v; undo.push(() => (o[k] = was)); };
        new Function('g', 'T', 'F', 'R', 'S', 'hide', 'set', 'undo', w.js)(g, T1, F, R, S, hide, set, undo);
        for (let i = 0; i < 3; i++) await step(0);
        clock.on = true;
        for (let i = 0; i < 6; i++) { clock.nr = i; await step(0); }
        for (const by of await clock.read()) { w.whole.push(by['= first to last']); w.main.push(Math.max(...Object.entries(by).filter(([q]) => /^draw.*rgba16float/.test(q)).map(q => q[1]))); }
        clock.on = false; undo.reverse().forEach(f => f());
      }
      return all.map(w => [w.name, mid(w.main), mid(w.whole)]);
    }, v.split(':').map(Number), ways, process.env.TURNS ?? 8);
    console.log(name); for (const [n, a, c] of r.length > 20 ? r.sort((a, b) => (a[0] === 'all' ? -1 : b[0] === 'all' ? 1 : a[1] - b[1])).slice(0, 24) : r) console.log(`   ${n.padEnd(48)} main ${a.toFixed(2).padStart(6)} (${(a - r[0][1]).toFixed(2).padStart(6)})   all ${c.toFixed(2).padStart(6)} (${(c - r[0][2]).toFixed(2).padStart(6)})`);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
