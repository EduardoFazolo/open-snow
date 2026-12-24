// Finds which work causes long frames: same ride, logging what ran in every slow frame. Three interleaved rounds of each case.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { execSync } from 'node:child_process';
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
  console.log(
    JSON.stringify(
      await p.evaluate(async () => {
        const g = game,
          P = g.play,
          R = P.rider,
          q = g.renderer.backend.device.queue,
          rs = g.resort,
          out = {};
        g.ui.show('ride');
        P.manual = true;
        let tag = '';
        const cast = rs.castShadows.bind(rs);
        rs.castShadows = (r, s, c, f) => {
          const was = rs.sat;
          cast(r, s, c, f);
          if (rs.sat !== was) tag += 'S';
        };
        const light = g.terrain.light.bind(g.terrain);
        g.terrain.light = (...a) => {
          if (g.terrain.left) tag += 'M';
          light(...a);
        };
        const ride = async (spin, store) => {
          g.setHour(14);
          const n = g.ground.normal(-5350, -150, new g.THREE.Vector3());
          P.start(-5350, -150, Math.atan2(n.x, -n.z), 12);
          const ring = [];
          let last = 0;
          for (let i = 0; i < 260; i++) {
            const tree = rs.at.x;
            tag = '';
            R.input.steer = Math.sin(i / 70) * 0.8;
            if (spin) g.day.hour += 0.008;
            g.sim(0.01);
            if (rs.at.x !== tree) tag += 'T';
            g.frame();
            const k = tag;
            ring.push(q.onSubmittedWorkDone().then(() => [performance.now(), k]));
            if (ring.length >= 2) {
              const [t, w] = await ring.shift();
              if (last && i > 25) store.push([t - last, w]);
              last = t;
            }
          }
          await Promise.all(ring);
          await new Promise(r => setTimeout(r, 60));
        };
        const A = [],
          B = [];
        for (let r = 0; r < 3; r++) {
          await ride(false, A);
          await ride(true, B);
        }
        const sum = a => {
          const s = a.map(x => x[0]).sort((x, y) => x - y),
            by = {};
          for (const [d, w] of a) (by[w || 'plain'] ??= []).push(d);
          return {
            fps: Math.round((1000 * s.length) / s.reduce((x, y) => x + y)),
            median: +s[s.length >> 1].toFixed(1),
            worst1in50: +s[Math.floor(s.length * 0.98)].toFixed(1),
            byWork: Object.fromEntries(
              Object.entries(by).map(([k, v]) => {
                v.sort((x, y) => x - y);
                return [
                  k,
                  `${v.length} frames, median ${v[v.length >> 1].toFixed(1)}, p95 ${v[Math.floor(v.length * 0.95)].toFixed(1)}`,
                ];
              }),
            ),
          };
        };
        return { steady: sum(A), sunMoving: sum(B) };
      }),
      null,
      1,
    ),
  );
  console.log(
    'S = tree and building shadows, M = mountain shadow strip, T = tree list. load',
    execSync('uptime').toString().split('averages:')[1].trim(),
  );
} finally {
  await b.close();
  await srv.close();
}
process.exit(0);
