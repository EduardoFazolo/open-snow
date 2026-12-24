// What the forest view spends its time on: each part is switched off in turn, interleaved with the full scene. node tools/cost_ab.mjs [root]
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = path.resolve(process.argv[2] ?? '.'),
  at = m => import(pathToFileURL(path.join(root, 'node_modules', m)).href);
const puppeteer = (await at('puppeteer-core/lib/puppeteer/puppeteer-core.js')).default,
  { createServer } = await at('vite/dist/node/index.js');
const srv = await createServer({ root, server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('pageerror', String(e).slice(0, 200)));
await p.goto(`http://localhost:${port}/?test&scale=${process.argv[3] ?? 0.85}`);
await p.waitForFunction('window.game?.ready', { timeout: 45000 });
console.log(
  await p.evaluate(async only => {
    const g = game,
      P = g.play,
      R = P.rider,
      q = g.renderer.backend.device.queue,
      res = {};
    g.ui.show('ride');
    P.manual = true;
    g.setHour(11);
    const parts = only
      ? { full: [] }
      : {
          full: [],
          'no trees or buildings': [g.resort.group],
          'no rider': [P.figure.root],
          'no spray': [g.spray.mesh],
          'no terrain': [g.terrain.group],
        };
    for (let round = 0; round < 2; round++)
      for (const [k, off] of Object.entries(parts)) {
        off.forEach(o => (o.visible = false));
        const n = g.ground.normal(-4700, 900, new g.THREE.Vector3());
        P.start(-4700, 900, Math.atan2(n.x, -n.z), 12);
        const done = [],
          ms = [];
        let last = 0,
          i = 0;
        const t0 = performance.now();
        while (performance.now() - t0 < 1500) {
          R.input.steer = Math.sin(i++ / 70) * 0.8;
          g.sim(1 / 100);
          g.frame();
          done.push(q.onSubmittedWorkDone().then(() => performance.now()));
          if (done.length >= 2) {
            const t = await done.shift();
            if (last && i > 20) ms.push(t - last);
            last = t;
          }
        }
        await Promise.all(done);
        off.forEach(o => (o.visible = true));
        (res[k] ??= []).push(...ms);
      }
    return Object.entries(res)
      .map(([k, m]) => {
        const s = [...m].sort((a, b) => a - b);
        return (
          k.padEnd(24) +
          ` mean ${(m.reduce((a, b) => a + b) / m.length).toFixed(1)} ms, median ${s[s.length >> 1].toFixed(1)}, worst 1 in 50 ${s[Math.floor(s.length * 0.98)].toFixed(1)}`
        );
      })
      .join('\n');
  }, !!process.argv[4]),
);
await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 2500))]);
process.exit(0);
