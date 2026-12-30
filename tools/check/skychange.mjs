// Does a change of weather while he rides hold the picture up?  bash tools/turn.sh node tools/check/skychange.mjs <port>
// Presses C with the real key through all days and lists the longest wait between two pictures round each press, next to the usual one.
import puppeteer from '../chrome.mjs';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,900'], defaultViewport: { width: 1512, height: 900, deviceScaleFactor: 2 } });
const p = await b.newPage(), wait = ms => new Promise(r => setTimeout(r, ms));
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`http://localhost:${process.argv[2] ?? 5216}/?scale=0.7&hour=11`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.click('#go'); await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 }); await wait(1500);
await p.evaluate(() => { window.gaps = []; let l = performance.now(); const f = t => { gaps.push([t, t - l]); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
await wait(2500);
for (let i = 0; i < 6; i++) {
  const t = await p.evaluate(() => (gaps.length = 0, performance.now()));
  await wait(1200); const calm = await p.evaluate(() => Math.max(...gaps.map(g => g[1]))); await p.evaluate(() => (gaps.length = 0));
  await p.keyboard.press('KeyC'); await wait(3500); // a sky is made in a hundred small steps, one a picture, and comes
  const r = await p.evaluate(() => ({ day: game.weather.day, worst: Math.max(...gaps.map(g => g[1])), mid: gaps.map(g => g[1]).sort((a, b) => a - b)[gaps.length >> 1], seen: game.clouds.seen }));
  console.log(r.day.padEnd(8), `usual ${r.mid.toFixed(0)} ms, longest before ${calm.toFixed(0)}, longest at the change ${r.worst.toFixed(0)}, clouds there ${r.seen.toFixed(2)}${r.worst > 120 ? '   HANGS' : ''}`);
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(); // closing hung once and kept the turn
