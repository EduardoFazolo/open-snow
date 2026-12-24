// Frame rate a player would get in the busiest places, at the laptop's real pixel density. Frames are queued two deep,
// as a browser does, and counted when the GPU has finished them, so neither vsync nor a timer readback distorts it.
// node tools/fps.mjs [query] [scale]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { execSync } from 'node:child_process';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const { port } = srv.httpServer.address(),
  load = () => execSync('uptime').toString().split('averages:')[1].trim();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('pageerror', String(e).slice(0, 300)));
  for (const scale of (process.argv[3] ?? '0.67,0.5').split(',')) {
    await p.goto(`http://localhost:${port}/?test&scale=${scale}&${process.argv[2] ?? ''}`);
    await p.waitForFunction('window.game?.ready', { timeout: 45000 });
    console.log(
      `scale ${scale}, load ${load()}, output`,
      await p.evaluate(() => {
        const s = game.renderer.getDrawingBufferSize(new game.THREE.Vector2());
        return `${s.x} x ${s.y}`;
      }),
    );
    for (const [name, x, z, hour, first, spin] of [
      ['village run', -5350, -150, 14, false, 0],
      ['village first person', -5350, -150, 14, true, 0],
      ['forest', -4700, 900, 11, false, 0],
      ['glacier', 2440, 40, 12, false, 0],
      ['village, sun moving', -5350, -150, 15.5, false, 1],
    ]) {
      const r = await p.evaluate(
        async (x, z, hour, first, spin) => {
          const g = game,
            P = g.play,
            R = P.rider,
            q = g.renderer.backend.device.queue;
          g.ui.show('ride');
          P.manual = true;
          g.setHour(hour);
          const n = g.ground.normal(x, z, new g.THREE.Vector3());
          P.start(x, z, Math.atan2(n.x, -n.z), 12);
          if (P.first !== first) P.toggleView();
          const done = [],
            ms = [],
            cpu = [];
          let i = 0,
            last = 0;
          const t0 = performance.now();
          while (performance.now() - t0 < 3600) {
            const c = performance.now();
            R.input.steer = Math.sin(i / 70) * 0.8;
            if (spin) g.day.hour += 0.008;
            g.sim(1 / 100);
            g.frame();
            cpu.push(performance.now() - c);
            done.push(q.onSubmittedWorkDone().then(() => performance.now()));
            if (done.length >= 2) {
              const t = await done.shift();
              if (last && t - t0 > 700) ms.push(t - last);
              last = t;
            }
            if (++i % 12 === 0) await new Promise(requestAnimationFrame);
          }
          const s = [...ms].sort((a, b) => a - b),
            c = cpu.sort((a, b) => a - b);
          return {
            fps: +((1000 * ms.length) / ms.reduce((a, b) => a + b)).toFixed(),
            median: +s[s.length >> 1].toFixed(1),
            worst1in50: +s[Math.floor(s.length * 0.98)].toFixed(1),
            cpuMs: +c[c.length >> 1].toFixed(1),
          };
        },
        x,
        z,
        hour,
        first,
        spin,
      );
      console.log(' ', name.padEnd(22), JSON.stringify(r));
    }
  }
  console.log('load after', load());
} finally {
  await b.close();
  await srv.close();
}
process.exit(0);
