// The real game on its days: title and a few places on the runs, as he sees them.  node tools/check/skies.mjs <port> <prefix> [day,day] [title,top,mid,wood,village] [hour] ['{"real":{"sky":"deck"}}' laid over the day]
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port = 5216, pre = 'day', days = 'misty,clear,bright,sea', spots = 'title,top', hour = 11, more = '{}'] = process.argv,
  AT = { top: [2440, 40, 308], mid: [-3300, 700, 40], wood: [-4700, 900, 270], village: [-5045, -1709, 120], cretes: [-4231, 331, 350], south: [-4231, 331, 170], west: [-4231, 331, 260] };
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--use-angle=metal', '--mute-audio', '--window-size=1512,900'], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: 2 } });
const p = await b.newPage(), seen = new Set(), say = s => { s = String(s).slice(0, 700); if (seen.size < 9 && !seen.has(s)) { seen.add(s); console.log('ERR', s); if (/^clouds /.test(s)) process.exit(1); } };
p.on('pageerror', e => say(e.stack ?? e)); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && say(m.text()));
await p.goto(`http://localhost:${port}/?test&scale=0.85&hour=${hour}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
for (const d of days.split(',')) for (const s of spots.split(',')) {
  const ms = await p.evaluate(async (d, at, hour, more) => {
    const g = game, { days } = await import('/src/weather.js');
    g.weather.set({ ...days[d], ...more }); g.weather.day = d;
    if (at) { g.ui.show('ride'); g.play.start(at[0], at[1], (at[2] * Math.PI) / 180, 8); } else g.ui.show('title');
    g.play.manual = true; g.clouds.clocked = true; g.setHour(hour); const ms = [];
    for (let i = 0, wait = 0; i < 110; i++) { const c = g.clouds; if (i === 60 && c.wanted && (c.seen < 1 || c.now !== c.wanted) && !c.off && wait++ < 300) i--; // the sky is still being made
      await new Promise(requestAnimationFrame); g.sim(1 / 60); if (i === 5) g.terrain.light(g.sky, g.renderer, true); g.frame(); if (i > 80 && g.clouds.now) ms.push(g.clouds.ms); }
    return ms.sort((a, b) => a - b)[ms.length >> 1];
  }, d, AT[s], +hour, JSON.parse(more));
  if (process.env.WHERE) console.log(await p.evaluate(() => game.clouds.cam.position.toArray().map(Math.round).join()));
  await p.screenshot({ path: `shots/${pre}_${d}_${s}.jpg`, type: 'jpeg', quality: 88 });
  console.log(d.padEnd(8), s.padEnd(8), ms == null ? 'no real clouds' : `clouds ${ms.toFixed(2)} ms`);
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(); // closing hung once and kept the turn
