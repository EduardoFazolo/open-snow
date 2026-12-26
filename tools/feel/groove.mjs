// The board's own track seen from 1.5 m above, laid by a pretend rider at 15, 40 and 70 km/h (left to right), sun from the side.
// node groove.mjs <port> <prefix> [hours]      rows: a hard run, its softer border, deep snow. Pictures: straight, curve, change of edge.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , port, pre = 'groove', hours = '13.9'] = process.argv,
  CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots/groove', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1400,800'],
  defaultViewport: { width: 1400, height: 800 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => {
    console.log('ERR', String(e.stack ?? e).slice(0, 700));
    process.exit(1);
  });
  await p.goto(`http://localhost:${port}/?test&scale=1&day=clear`);
  await p.waitForFunction('window.game?.ready', { timeout: 40000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  for (const hour of hours.split(','))
    for (const [name, firm] of [
      ['run', 0.97],
      ['border', 0.65],
      ['deep', 0.1],
    ]) {
      await p.evaluate(
        async (hour, firm) => {
          const g = game,
            P = g.play,
            raf = () => new Promise(requestAnimationFrame),
            X = -4231,
            Z = 331,
            tick = async () => {
              await raf();
              g.frame();
            };
          g.ui.show('ride');
          P.manual = P.paused = true;
          g.setHour(+hour);
          g.terrain.light(g.sky, g.renderer, true);
          P.start(X, Z + 60, 0, 0);
          P.figure.root.visible = false;
          for (const k of ['spray']) g[k].mesh.visible = false;
          P.at.set(X, g.ground.height(X, Z), Z);
          await tick();
          const T = P.tracks,
            keep = [T.last, T.trailW, T.trailD, T.tip, T.along, T.firm, T.yaw];
          for (const [k, kmh] of [15, 40, 70].entries()) {
            // 5 m straight on a nearly flat board, 5 m of curve on the edge, then over to the other edge
            const v = kmh / 3.6;
            let way = 0,
              edge = 0.08,
              x = X + (k - 1) * 1.25,
              z = Z + 7;
            T.lift();
            T.trailW = T.trailD = T.tip = T.firm = T.yaw = undefined;
            for (let s = 0; s < 15; s += v / 60) {
              const to = s < 5 ? 0.08 : s < 10 ? 0.85 : -0.85;
              edge += (to - edge) * Math.min(1, v / 60 / 0.5);
              way += ((-edge * v) / 60) * 0.075;
              x += (Math.sin(way) * v) / 60;
              z -= (Math.cos(way) * v) / 60;
              const soft = 1 - firm;
              T.board({
                grounded: true,
                ground: { surface: (a, b, i) => (i ? 0 : firm + 0.03 * Math.sin(s * 2)) },
                pos: { x, z },
                vel: { x: Math.sin(way) * v, z: -Math.cos(way) * v, length: () => v },
                nose: f => f.set(Math.sin(way), 0, -Math.cos(way)),
                edge,
                slip: 0.04,
                sink: soft * 0.17 + firm * (0.006 + 0.012 * Math.abs(Math.sin(edge))),
              });
              if (T.jobs.length > 12) await tick();
            }
            await tick();
          }
          [T.last, T.trailW, T.trailD, T.tip, T.along, T.firm, T.yaw] = keep;
          T.lift();
          window.look = async dz => {
            const x = X + (dz < -3 ? 0.35 : 0),
              z = Z + dz,
              y = g.ground.height(x, z);
            g.cam.position.set(x, y + 1.5, z + 0.75);
            g.cam.fov = 71;
            g.cam.updateProjectionMatrix();
            g.cam.lookAt(x, y, z);
            g.cam.updateMatrixWorld();
            for (let i = 0; i < 14; i++) await tick();
            await g.renderer.backend.device.queue.onSubmittedWorkDone();
          };
        },
        hour,
        firm,
      );
      for (const [part, dz] of [
        ['straight', 4.2],
        ['curve', -1.2],
        ['change', -4],
      ]) {
        await p.evaluate(dz => look(dz), dz);
        await p.screenshot({ path: `shots/groove/${pre}_${name}_${part}_${hour}.png` });
      }
    }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(0);
