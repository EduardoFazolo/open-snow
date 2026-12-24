import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/firn-gait';
fs.mkdirSync(out, { recursive: true });
const pistes = JSON.parse(fs.readFileSync('data/baked/resort.json')).pistes;
const run = pistes.filter(p => p.name === 'Jandri' && !p.area).sort((a, b) => b.pts.length - a.pts.length)[0].pts;
const server = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  await page.goto('http://localhost:' + server.httpServer.address().port + '/?test');
  await page.waitForFunction('window.game?.ready', { timeout: 45000 });
  await page.addStyleTag({ content: '#ui{display:none!important}' });
  for (const [name, at] of [
    ['rest', [-3060, 760]],
    ['piste', run[run.length >> 1]],
    ['powder', [-3060, 760]],
  ]) {
    await page.evaluate(
      async ([x, z, repeat]) => {
        const g = game,
          P = g.play,
          W = P.walker;
        g.ui.show('ride');
        P.manual = true;
        if (P.walking) P.toggleWalk();
        P.leaveLift();
        P.start(x, z, 2.2, 0);
        P.dir.set(Math.sin(2.2), 0, -Math.cos(2.2));
        P.toggleWalk();
        g.setHour(11);
        W.input.y = 1;
        if (repeat) {
          for (let j = 0; j < 300; j++) {
            g.sim(1 / 60);
            if (j % 2 === 0) g.frame();
            if (j % 30 === 0) await new Promise(requestAnimationFrame);
          }
          W.input.y = 0;
          W.yaw += Math.PI;
          W.pitch = -0.55;
          for (let j = 0; j < 40; j++) {
            g.sim(1 / 60);
            g.frame();
            await new Promise(requestAnimationFrame);
          }
          P.toggleWalk();
          P.start(x, z, 2.2, 0);
          P.dir.set(Math.sin(2.2), 0, -Math.cos(2.2));
          P.toggleWalk();
          W.input.y = 1;
        }
      },
      [at[0], at[1], name === 'rest'],
    );
    for (let i = 0; i < (name === 'rest' ? 1 : 8); i++) {
      console.log(
        name,
        i,
        await page.evaluate(
          async ([rest, i]) => {
            const g = game,
              W = g.play.walker,
              raf = () => new Promise(requestAnimationFrame);
            if (rest) {
              for (let j = 0; j < 240; j++) {
                g.sim(1 / 60);
                if (j % 2 === 0) g.frame();
                if (j % 30 === 0) await raf();
              }
              W.input.y = 0;
              W.yaw += Math.PI;
              W.pitch = -1.25;
              for (let j = 0; j < 40; j++) {
                g.sim(1 / 60);
                g.frame();
                await raf();
              }
            } else {
              W.pitch = -1.4;
              for (let j = 0; j < 500; j++) {
                g.sim(1 / 120);
                if (j % 6 === 0) {
                  g.frame();
                  await raf();
                }
                if (
                  (i || j > 180) &&
                  W.side === (i < 4 ? 1 : -1) &&
                  W.phase >= (i % 4) * 0.25 &&
                  W.phase < (i % 4) * 0.25 + 0.025
                )
                  break;
              }
              for (let j = 0; j < 6; j++) {
                g.frame();
                await raf();
              }
            }
            return [W.side, W.phase, W.sink];
          },
          [name === 'rest', i],
        ),
      );
      const capture = suffix =>
        page.screenshot({ path: out + '/' + name + suffix + '.png', clip: { x: 410, y: 390, width: 700, height: 580 } });
      await capture(i);
      if (name === 'rest' && process.argv.includes('--debug')) {
        for (const mode of ['snow', 'rider', 'boot', 'cuff']) {
          await page.evaluate(async mode => {
            const g = game,
              f = g.play.figure,
              m = f.mesh,
              geo = m.geometry;
            f.root.visible = mode !== 'snow';
            if (mode === 'rider') f.root.position.y += 0.24;
            if (mode === 'boot' || mode === 'cuff') {
              const start = geo.userData.gearEnd;
              const skin = geo.attributes.skinIndex,
                indices = geo.index.array;
              let end = start;
              // Both boots precede the trousers. Upper rings can use a shin
              // bone too, so locate the start of the first cloth swatch.
              const uv = geo.attributes.uv;
              while (end < indices.length) {
                const id = indices[end];
                if (skin.getX(id) === 3 && uv.getX(id) > 0.25 && uv.getX(id) < 0.5 && uv.getY(id) < 0.25) break;
                end += 3;
              }
              m.onBeforeRender = () =>
                geo.setDrawRange(mode === 'boot' ? start : end, mode === 'boot' ? end - start : geo.userData.bodyEnd - end);
            }
            for (let j = 0; j < 6; j++) {
              g.frame();
              await new Promise(requestAnimationFrame);
            }
          }, mode);
          await capture(mode);
        }
        break;
      }
    }
    if (process.argv.includes('--debug')) break;
  }
} finally {
  await browser.close();
  await server.close();
}
