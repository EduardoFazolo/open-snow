// What the forest costs on the graphics chip's own clock, with and without it, in turns. node trees_cost.mjs <port>
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [, , port] = process.argv;
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`http://localhost:${port}/?test&scale=0.77`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
for (const [n, at] of Object.entries({
  forest: [-4700, 900, 270, 13],
  thick: [-5045, -1709, 300, 13],
  stand: [-6041, -1433, 285, 12],
}))
  console.log(
    n.padEnd(8),
    await p.evaluate(async ([x, z, h, hour]) => {
      const g = game,
        F = g.resort.forest,
        D = { off: [], on: [], shadow: [] },
        all = [...F.group],
        choose = F.choose.bind(F);
      g.ui.show('ride');
      g.play.manual = true;
      g.setHour(hour);
      g.play.start(x, z, (h * Math.PI) / 180, 9);
      const one = async () => {
        await new Promise(requestAnimationFrame);
        g.timer.begin();
        g.frame();
        const d = await g.timer.end();
        return d?.delta ?? NaN;
      };
      for (let i = 0; i < 90; i++) {
        await new Promise(requestAnimationFrame);
        g.sim(1 / 60);
        g.frame();
      }
      for (let r = 0; r < 40; r++) {
        for (const k of r % 2 ? ['on', 'off'] : ['off', 'on']) {
          all.forEach(m => {
            m.visible = k === 'on';
          });
          F.choose = k === 'on' ? choose : () => {};
          await one();
          D[k].push(await one());
        }
        if (r % 5 === 0) {
          g.resort.sat = null;
          D.shadow.push(await one());
        }
      }
      all.forEach(m => {
        m.visible = true;
      });
      F.choose = choose;
      const q = (d, f) => d.filter(Number.isFinite).sort((a, b) => a - b)[Math.floor(d.length * f)] ?? NaN,
        s = k => `${q(D[k], 0.1).toFixed(1)} / ${q(D[k], 0.5).toFixed(1)}`;
      return `with ${s('on')} ms, without ${s('off')} ms (quietest tenth / middle): forest ${(q(D.on, 0.1) - q(D.off, 0.1)).toFixed(1)} / ${(q(D.on, 0.5) - q(D.off, 0.5)).toFixed(1)} ms. A frame that also redraws the near tree shadows: ${s('shadow')} ms`;
    }, at),
  );
await b.close();
process.exit(0);
