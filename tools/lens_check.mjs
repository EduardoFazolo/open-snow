// Rides and skids for 6,000 steps and counts invalid numbers in the thrown-snow data. One is enough to paint a black disc.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--window-size=400,300'],
  defaultViewport: { width: 400, height: 300 },
});
let r = { invalid: -1 };
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log(String(e).slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test`);
  await p.waitForFunction('window.game?.ready', { timeout: 45000 });
  r = await p.evaluate(async () => {
    const g = game,
      P = g.play,
      R = P.rider,
      s = g.spray;
    g.ui.show('ride');
    P.manual = true;
    let invalid = 0,
      frames = 0,
      flakes = 0;
    for (let k = 0; k < 10; k++) {
      const n = g.ground.normal(2440, 40, new g.THREE.Vector3());
      P.start(2440, 40, Math.atan2(n.x, -n.z), 14);
      for (let i = 0; i < 600; i++) {
        Object.assign(R.input, { steer: i < 300 ? 0.8 : -0.5, brake: i < 300 ? 0 : 0.8, tuck: 0, jump: i % 200 > 170 });
        g.sim(1 / 60);
        let bad = 0;
        for (const a of [s.a, s.b, s.vel]) for (let j = 0; j < a.length; j++) if (!Number.isFinite(a[j])) bad++;
        invalid += bad;
        frames += bad > 0;
        flakes = Math.max(flakes, s.mesh.count);
      }
      await new Promise(q => setTimeout(q));
    }
    return { steps: 6000, invalid, framesAffected: frames, mostFlakes: flakes };
  });
  console.log(JSON.stringify(r), r.invalid === 0 ? 'PASS' : 'FAIL');
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(q => setTimeout(q, 3000))]);
}
process.exit(r.invalid === 0 ? 0 : 1);
