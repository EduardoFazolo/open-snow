// What each part of a frame costs on the GPU. Interleaves the variants and reports medians, so other
// programs using the GPU hit every variant alike. node tools/cost.mjs [query]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('pageerror', String(e).slice(0, 400)));
  await p.goto(`http://localhost:${port}/?test&${process.argv[2] ?? ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 45000 });
  console.log(
    JSON.stringify(
      await p.evaluate(async () => {
        const g = game,
          raf = () => new Promise(requestAnimationFrame),
          R = g.resort.group,
          dome = g.terrain.group.parent.children.find(o => o.geometry?.type === 'SphereGeometry');
        const time = async f => {
            g.timer.begin();
            f();
            return (await g.timer.end())?.delta ?? 0;
          },
          med = a => a.sort((x, y) => x - y)[a.length >> 1];
        const view = { village: [-5760, -420, 26, -5800, 1665, 300], glacier: [2440, 40, 6, 5200, 3500, 900] },
          out = {};
        for (const [n, v] of Object.entries(view)) {
          g.look(...v);
          g.setHour(11);
          for (let i = 0; i < 12; i++) {
            g.frame();
            await raf();
          }
          const cases = {
            full: () => g.frame(),
            noResort: () => {
              R.visible = false;
              g.frame();
              R.visible = true;
            },
            noSky: () => {
              dome.visible = false;
              g.frame();
              dome.visible = true;
            },
            noTerrain: () => {
              g.terrain.group.visible = false;
              g.frame();
              g.terrain.group.visible = true;
            },
            skyPass: () => g.renderer.compute(g.sky.pass),
            shadowStrip: () => g.renderer.compute(g.terrain.shadowPass),
            objectShadows: () => g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true),
          };
          const s = Object.fromEntries(Object.keys(cases).map(k => [k, []]));
          for (let i = 0; i < 15; i++)
            for (const k in cases) {
              s[k].push(await time(cases[k]));
              if (i % 3 === 0) await raf();
            }
          out[n] = Object.fromEntries(
            Object.entries(s).map(([k, a]) => [k, { med: +med(a).toFixed(1), best: +a[0].toFixed(1) }]),
          );
        }
        return out;
      }),
      null,
      0,
    ).replaceAll('},"', '},\n "'),
  );
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(process.exitCode ?? 0); // the dev server can hold the process open
