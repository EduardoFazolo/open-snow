// Give a json file instead of js to try several days in one go: { name: { weather numbers } } makes <prefix>-<name>_t.png
// The game through the film's lens at given moments. node tools/replay/shots.mjs <port> <film id> <prefix> t,t,t  (seconds in the original film) [js to run first]
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
const [, , port, id, pre, list, arg = ''] = process.argv;
const days = arg.endsWith('.json') ? JSON.parse(readFileSync(arg)) : { '': null },
  first = arg.endsWith('.json') ? '' : arg;
mkdirSync('shots/replay/game', { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } });
const p = await b.newPage(), bad = m => { console.log('ERR', String(m).slice(0, 900)); setTimeout(() => process.exit(1), 500); };
p.on('pageerror', e => bad(e.stack ?? e)); p.on('console', m => m.type() === 'error' && bad(m.text()));
await p.goto(`http://localhost:${port}/?test&scale=1.4`); await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
const outside = !!process.env.OUTSIDE; // OUTSIDE=1: the same moments seen from behind the rider
const t0 = await p.evaluate(async (id, first) => { const { decodeRide } = await import('/src/replay/format.js'); const r = decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer()); game.ui.show('ride'); game.play.manual = true; if (first) await eval(`(async()=>{${first}})()`); game.replay.start(r); return r.source.from_; }, id, first);
for (const t of list.split(',').map(Number)) {
  await p.evaluate(async (t, outside) => {
    game.replay.player.view = outside ? false : null;
    const g = game, raf = () => new Promise(requestAnimationFrame), q = g.replay.player; q.paused = false; q.seek(Math.max(t - 0.2, 0));
    for (let i = 0; i < 4000 && q.seeking; i++) { await raf(); g.sim(1 / 60); }
    g.terrain.light(g.sky, g.renderer, true); for (let i = 0; i < 12; i++) { await raf(); g.sim(1 / 60); g.frame(); }
    q.paused = true; for (let i = 0; i < 22; i++) { await raf(); g.shutter.value = 0; g.frame(); }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  }, t - t0, outside);
  for (const [n, day] of Object.entries(days)) {
    if (day) await p.evaluate(async day => { const g = game, raf = () => new Promise(requestAnimationFrame), was = g.replay.player.ride.weather[0]; const now = { ...was, ...day, grade: { ...was.grade, ...day.grade } }, q = g.replay.player; g.weather.set(now); g.weather.daylight(now, q.time + (q.ride.source?.from_ ?? 0)); g.setHour(g.day.hour); g.terrain.light(g.sky, g.renderer, true); for (let i = 0; i < 24; i++) { await raf(); g.shutter.value = 0; g.frame(); } await g.renderer.backend.device.queue.onSubmittedWorkDone(); }, day);
    await p.screenshot({ path: `shots/replay/game/${pre}${n && '-' + n}_${t}.png` });
  }
}
await b.close(); process.exit(0);
