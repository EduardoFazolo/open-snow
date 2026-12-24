// The same moment of the same ride, with one suspect switched off at a time. node far.mjs <prefix> [port]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const pre = process.argv[2],
  port = process.argv[3] ?? 5199,
  only = process.argv[4]?.split(',');
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const V = {
  oldlock: '&scale=1&mw=0&lk=1',
  oldnb: '&scale=1&mw=0&lk=1',
  nb0: '&scale=1&mw=0',
  nb2: '&scale=1&mw=0.2',
  nb3: '&scale=1&mw=0.35',
  nb285: '&scale=0.85&mw=0.2',
  m0: '&scale=1&mw=0',
  m1: '&scale=1&mw=0.1',
  m2: '&scale=1&mw=0.2',
  m3: '&scale=1&mw=0.35',
  m185: '&scale=0.85&mw=0.1',
  m285: '&scale=0.85&mw=0.2',
  dbg: '&scale=1&dbg',
  dbg2: '&scale=1&dbg2',
  both: '&scale=1&nolock&nomove',
  show: '&scale=1&show',
  nolock: '&scale=1&nolock',
  soft: '&scale=1&soft',
  nomove: '&scale=1&nomove',
  nohist: '&scale=1&nohist',
  asis: '&scale=1',
  real85: '&scale=0.85',
  real58: '&scale=0.58',
  noblur: '&scale=1',
  noaa: '&scale=1&aa=0',
  still: '&scale=1',
  stillraw: '&scale=1&aa=0',
};
for (const [n, q] of Object.entries(V)) {
  if (only && !only.includes(n)) continue;
  const p = await b.newPage();
  p.on('console', m => m.type() === 'error' && console.log(n, m.text().slice(0, 400)));
  p.on('pageerror', e => console.log(n, 'ERR', String(e).slice(0, 200)));
  await p.goto(`http://localhost:${port}/?test&hour=14.6${q}`);
  await p.waitForFunction('window.game?.ready', { timeout: 25000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  await p.evaluate(async n => {
    const g = game,
      P = g.play,
      R = P.rider,
      Q = g.renderer.backend.device.queue;
    g.ui.show('ride');
    P.manual = true;
    P.start(2440, 40, (200 * Math.PI) / 180, 8);
    let T = 0;
    for (let i = 0; i < 290; i++) {
      T += 1 / 60;
      R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.sin((T * 2 * Math.PI) / 3.4)));
      R.input.tuck = 1;
      g.sim(1 / 60);
      if (n === 'noblur' || n === 'noaa' || n.includes('nb')) g.shutter && (g.shutter.value = 0);
      if (i > 250) {
        await new Promise(requestAnimationFrame);
        g.frame();
      }
      if (i % 8 === 7) await Q.onSubmittedWorkDone();
    }
    if (n.startsWith('still'))
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame);
        g.frame();
        if (i % 8 === 7) await Q.onSubmittedWorkDone();
      }
    await Q.onSubmittedWorkDone();
  }, n);
  await p.screenshot({ path: `shots/${pre}_${n}.png`, clip: { x: 800, y: 130, width: 800, height: 480 } });
  await p.close();
}
await b.close();
process.exit(0);
