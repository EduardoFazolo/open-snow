// Pictures of the real clouds (sky.html) from set places, and what they cost.  node tools/check/clouds.mjs <port> <prefix> [sky,sky] [place,place] [hour] [many]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , port = 5216, pre = 'sky', kinds = 'fair', spots = 'over', hour = 11, many = 2, more = ''] = process.argv,
  PLACES = { over: [-2500, 4300, 4200, -0.3, -0.16], ground: [-3300, 2560, 700, 0.6, 0.1], high: [0, 6500, 6000, -0.5, -0.35], inside: [-1500, 3750, 1500, 0.9, 0.02], valley: [-7500, 2790, -1420, 1.9, -0.1], sun: [-2500, 3600, 4200, 2.6, 0.05] };
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--use-angle=metal', '--mute-audio', '--window-size=1512,900'], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: 2 } });
const p = await b.newPage(), seen = new Set(), say = s => { s = String(s).slice(0, 700); if (seen.size < 12 && !seen.has(s)) { seen.add(s); console.log('ERR', s); } };
p.on('pageerror', e => say(e.stack ?? e)); p.on('console', m => (m.type() === 'error' || /WGSL|valid/i.test(m.text())) && say(m.text()));
await p.goto(`http://localhost:${port}/sky.html?scale=0.85&hour=${hour}`);
await p.waitForFunction('window.game?.ready && window.game.fly', { timeout: 60000 }).catch(() => (console.log('never ready'), process.exit(1)));
await p.evaluate(() => (document.getElementById('fly').style.display = 'none'));
for (const k of kinds.split(',')) for (const s of spots.split(',')) {
  const r = await p.evaluate(async (k, at, many, more) => { const { clouds: c, fly } = game; c.many = many; fly.choose(k, more); fly.place(...at); const ms = []; for (let i = 0; i < 130; i++) { await new Promise(requestAnimationFrame); if (i > 90 && c.ms) ms.push(c.ms); } return ms.sort((x, y) => x - y)[ms.length >> 1]?.toFixed(2); }, k, PLACES[s], +many, more ? JSON.parse(more) : {});
  await p.screenshot({ path: `shots/${pre}_${k}_${s}.jpg`, quality: 88, type: 'jpeg' });
  console.log(k.padEnd(8), s.padEnd(8), 'clouds (ms):', r);
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(); // closing hung once and kept the turn
