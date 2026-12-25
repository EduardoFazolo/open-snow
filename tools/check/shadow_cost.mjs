// What drawing each of the sun's three pictures costs, processor and graphics chip apart. They are drawn anew every 4.5, 22 and 90 m.
// node shadow_cost.mjs <port> [name=x:z:heading:hour,...]
import puppeteer from 'puppeteer-core';
const [, , port, list = 'cretes=-4231:331:350:13.9,forest=-4700:900:270:13,village=-5901:78:180:12.5,cliff=-3041:-1036:248:12.5,step=2334:22:0:11'] = process.argv;
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const p = await b.newPage();
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 500));
  process.exit(1);
});
await p.goto(`http://localhost:${port}/?test&scale=0.85`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
for (const a of list.split(',')) {
  const [name, at] = a.split('=');
  const out = await p.evaluate(
    async ([x, z, h, hour]) => {
      const g = game,
        R = g.resort,
        Q = g.renderer.backend.device.queue,
        raf = () => new Promise(requestAnimationFrame);
      g.ui.show('ride');
      g.play.manual = true;
      g.setHour(hour);
      g.play.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 40; i++) {
        await raf();
        g.sim(1 / 60);
        g.frame();
      }
      const sun = g.terrain.sunDir.value.clone(),
        cam = g.cam.position.clone(),
        res = {},
        mid = l => l.sort((a, b) => a - b)[l.length >> 1];
      for (const which of ['none', 'sat0', 'sat', 'sat2']) {
        const cpu = [],
          all = [];
        for (let i = 0; i < 14; i++) {
          await raf();
          await Q.onSubmittedWorkDone();
          if (which !== 'none') R[which] = null;
          const t = performance.now();
          R.castShadows(g.renderer, sun, cam);
          cpu.push(performance.now() - t);
          await Q.onSubmittedWorkDone();
          all.push(performance.now() - t);
        }
        res[which] = [mid(cpu), mid(all)];
      }
      return res;
    },
    at.split(':').map(Number),
  );
  const t = k => `${out[k][0].toFixed(1)} + ${Math.max(out[k][1] - out[k][0] - out.none[1], 0).toFixed(1)}`;
  console.log(`${name.padEnd(8)} processor + chip, ms:  near ${t('sat0')}   middle ${t('sat')}   far ${t('sat2')}`);
}
await b.close();
process.exit(0);
