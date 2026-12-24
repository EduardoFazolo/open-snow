// Are the slow frames ours? Same ride with and without the test's own browser pause, plus what the game was doing in each slow frame.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('pageerror', String(e).slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test&scale=0.67`);
  await p.waitForFunction('window.game?.ready', { timeout: 45000 });
  const r = await p.evaluate(async () => {
    const g = game,
      P = g.play,
      R = P.rider,
      q = g.renderer.backend.device.queue,
      rs = g.resort,
      out = {};
    g.ui.show('ride');
    P.manual = true;
    for (const [place, x, z] of [
      ['village', -5350, -150],
      ['forest', -4700, 900],
    ])
      for (const pause of [true, false]) {
        g.setHour(13);
        const n = g.ground.normal(x, z, new g.THREE.Vector3());
        P.start(x, z, Math.atan2(n.x, -n.z), 12);
        const ring = [],
          rec = [];
        let last = 0;
        for (let i = 0; i < 700; i++) {
          const cast = rs.sat,
            c = performance.now(),
            waited = pause && i % 12 === 0;
          if (waited) await new Promise(requestAnimationFrame);
          R.input.steer = Math.sin(i / 70) * 0.8;
          g.sim(0.01);
          g.frame();
          const tag =
              (waited ? 'pause ' : '') + (rs.sat !== cast ? 'treeShadows ' : '') + (g.terrain.left ? 'mountainShadows' : ''),
            cpu = performance.now() - c;
          ring.push(q.onSubmittedWorkDone().then(() => [performance.now(), tag, cpu]));
          if (ring.length >= 2) {
            const [t, k, u] = await ring.shift();
            if (last && i > 60) rec.push([t - last, k, u]);
            last = t;
          }
        }
        await Promise.all(ring);
        const s = rec.map(a => a[0]).sort((a, b) => a - b),
          slow = rec.filter(a => a[0] > 16),
          why = {};
        for (const a of slow) why[a[1].trim() || 'nothing special'] = (why[a[1].trim() || 'nothing special'] ?? 0) + 1;
        out[`${place}, ${pause ? 'with test pause' : 'no pause'}`] =
          `fps ${Math.round((1000 * s.length) / s.reduce((a, b) => a + b))}, median ${s[s.length >> 1].toFixed(1)}, 1 in 50 ${s[Math.floor(s.length * 0.98)].toFixed(1)}, 1 in 200 ${s[Math.floor(s.length * 0.995)].toFixed(1)}, over 16 ms: ${slow.length}/${s.length} ${JSON.stringify(why)}`;
      }
    return out;
  });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(26), v);
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(0);
