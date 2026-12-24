// GPU time of every single frame on a ride, read from the graphics chip's own clock. No callback batching, no vsync.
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
  const every = +(process.argv[2] ?? 7);
  const r = await p.evaluate(async every => {
    const g = game,
      P = g.play,
      R = P.rider,
      rs = g.resort,
      q = g.renderer.backend.device.queue,
      out = {};
    g.ui.show('ride');
    P.manual = true;
    for (const [place, x, z, spin] of [
      ['village', -5350, -150, 0],
      ['forest', -4700, 900, 0],
      ['village, sun moving', -5350, -150, 1],
    ]) {
      g.setHour(13);
      const n = g.ground.normal(x, z, new g.THREE.Vector3());
      P.start(x, z, Math.atan2(n.x, -n.z), 12);
      const all = [],
        cpu = [];
      for (let i = 0; i < 420; i++) {
        const cast = rs.sat,
          strip = g.terrain.left,
          c = performance.now();
        R.input.steer = Math.sin(i / 70) * 0.8;
        if (spin) g.day.hour += 0.008;
        g.sim(0.01);
        g.timer.begin();
        g.frame();
        const tag = (rs.sat !== cast ? 'treeShadows ' : '') + (strip ? 'mountainShadows' : '');
        all.push(g.timer.end().then(d => [d?.delta ?? NaN, tag.trim() || 'plain']));
        cpu.push(performance.now() - c);
        if (i % every === every - 1) await q.onSubmittedWorkDone();
      }
      const rec = (await Promise.all(all)).slice(40).filter(a => a[0] > 0),
        s = rec.map(a => a[0]).sort((a, b) => a - b),
        by = {};
      for (const [d, t] of rec) (by[t] ??= []).push(d);
      cpu.sort((a, b) => a - b);
      out[place] =
        `median ${s[s.length >> 1].toFixed(1)}, 1 in 20 ${s[Math.floor(s.length * 0.95)].toFixed(1)}, 1 in 100 ${s[Math.floor(s.length * 0.99)].toFixed(1)}, over 10 ms ${((100 * s.filter(v => v > 10).length) / s.length).toFixed(0)}% | cpu median ${cpu[cpu.length >> 1].toFixed(1)}, 1 in 100 ${cpu[Math.floor(cpu.length * 0.99)].toFixed(1)} | ` +
        Object.entries(by)
          .map(([k, v]) => {
            v.sort((a, b) => a - b);
            return `${k}: ${v.length} x ${v[v.length >> 1].toFixed(1)}`;
          })
          .join(', ');
    }
    return out;
  }, every);
  console.log(`test waits every ${every} frames`);
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(20), v);
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(0);
