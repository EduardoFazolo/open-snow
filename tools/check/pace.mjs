// Old and new in turns of a few frames, so both feel the same load from other programs. node pace.mjs [old port] [new port] ['&query for old'] ['&query for new'] [place,place or name=x:z:heading:hour]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const V = {};
for (const [n, port, query = ''] of [
  ['old', +(process.argv[2] ?? 5173), process.argv[4]],
  ['new', +(process.argv[3] ?? 5199), process.argv[5]],
]) {
  const p = (V[n] = await b.newPage());
  p.on('pageerror', e => console.log(n, 'ERR', String(e).slice(0, 200)));
  await p.goto(`http://localhost:${port}/?test&scale=0.77${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 40000 });
  await p.evaluate(() => {
    game.ui.show('ride');
    game.play.manual = true;
  });
}
const PLACES = {
  cretes: [-4231, 331, 350, 13.9],
  powder: [2440, 40, 200, 14.6],
  forest: [-4700, 900, 270, 13],
  thick: [-5045, -1709, 300, 13],
};
const some = process.argv[6]?.split(',').map(a => (a.includes('=') ? [a.split('=')[0], a.split('=')[1].split(':').map(Number)] : [a, PLACES[a]]));
for (const [n, at] of some ?? Object.entries(PLACES)) {
  const o = { old: [], new: [] };
  for (const v in V) {
    await V[v].bringToFront();
    await V[v].evaluate(async ([x, z, h, hour]) => {
      const g = game;
      g.setHour(hour);
      g.play.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 110; i++) {
        await new Promise(requestAnimationFrame);
        g.sim(1 / 60);
        g.frame();
      }
    }, at);
  }
  const pair = [];
  for (let r = 0; r < 16; r++) {
    const m = {};
    for (const v of r % 2 ? ['new', 'old'] : ['old', 'new']) {
      await V[v].bringToFront();
      const d = await V[v].evaluate(async () => {
        const g = game,
          Q = g.renderer.backend.device.queue,
          D = [];
        for (let i = 0; i < 14; i++) {
          await new Promise(requestAnimationFrame);
          const t = performance.now();
          g.frame();
          await Q.onSubmittedWorkDone();
          if (i > 3) D.push(performance.now() - t);
        }
        return D;
      });
      o[v].push(...d);
      d.sort((a, b) => a - b);
      m[v] = d[2];
    }
    pair.push(m.new / m.old);
  }
  pair.sort((a, b) => a - b);
  const q = (d, f) => d.sort((a, b) => a - b)[(d.length * f) | 0].toFixed(1);
  console.log(
    n.padEnd(8),
    `old ${q(o.old, 0.1)} / ${q(o.old, 0.5)} ms, new ${q(o.new, 0.1)} / ${q(o.new, 0.5)} ms (quietest tenth / middle), new costs ${(pair[8] * 100).toFixed(0)} % of old (middle half ${(pair[4] * 100).toFixed(0)}-${(pair[12] * 100).toFixed(0)})`,
  );
}
await b.close();
process.exit(0);
