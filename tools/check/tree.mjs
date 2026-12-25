// Trees close up. node tree.mjs <prefix> <port> name,name   A name is a kind of tree with a distance: spruce_tall:0.5  or a place from the list.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [, , pre, port, list, hour = '13', up = '1.7', side = '0'] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,1000'],
  defaultViewport: { width: 1600, height: 1000 },
});
const p = await b.newPage();
p.on('console', m => {
  if (m.type() === 'error' || m.type() === 'warn') console.log(m.type(), m.text().slice(0, 1500));
});
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 1500));
  process.exit(1);
});
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 }).catch(() => {
  console.log('never ready');
  process.exit(1);
});
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
for (const n of list.split(',')) {
  const r = await p.evaluate(
    async (n, hour, up, side) => {
      const g = game,
        F = g.resort.forest,
        P = g.play,
        raf = () => new Promise(requestAnimationFrame),
        [name, dist] = n.split(':'),
        lib = await import('/src/trees/library.js'),
        k = lib.kinds.findIndex(q => q.name === name),
        T = F.T,
        I = F.I;
      // the tree of that kind, near its model height, with the most room round it in the direction of the sun
      let best = -1,
        score = -1e9;
      g.setHour(hour);
      const S = g.sky.key,
        H = Math.hypot(S.x, S.z),
        G = g.ground,
        sunny = (x, z) => {
          const y = G.height(x, z) + 1;
          for (let t = 4; t < 6000; t *= 1.15)
            if (G.height(x + (S.x / H) * t, z + (S.z / H) * t) > y + (S.y / H) * t) return false;
          return Math.hypot(G.height(x + 4, z) - G.height(x - 4, z), G.height(x, z + 4) - G.height(x, z - 4)) < 3.4;
        };
      for (const strict of [true, false])
        if (best < 0)
          for (let i = 0; i < F.n; i += strict ? 7 : 1) {
            if (
              (I[i * 4] | 0) !== k ||
              Math.abs(T[i * 4 + 2]) > 7200 ||
              Math.abs(T[i * 4]) > 8200 ||
              T[i * 4 + 1] < (strict ? 1350 : 1100)
            )
              continue;
            const fit = -Math.abs(Math.log(T[i * 4 + 3] / lib.kinds[k].H)) * 8 - Math.abs(I[i * 4 + 1] - 1) * 10;
            if (fit < score - 0.01) continue;
            if (strict && !sunny(T[i * 4], T[i * 4 + 2])) continue;
            let c = 0;
            F.around(T[i * 4], T[i * 4 + 2], 9, () => c++);
            const s = fit - Math.abs(c - 2);
            if (s > score) {
              score = s;
              best = i;
            }
          }
      g.ui.show('ride');
      P.manual = true;
      P.paused = true;
      P.figure.root.visible = false;
      g.spray.mesh.visible = false;
      g.setHour(hour);
      const x = T[best * 4],
        z = T[best * 4 + 2],
        h = T[best * 4 + 3],
        kd = lib.kinds[k],
        R = ((kd.reach * h) / kd.H) * I[best * 4 + 1],
        s = g.sky.key,
        a = Math.atan2(s.x, s.z) + 0.9 + side,
        d = +dist < 0 ? -dist : R + +dist,
        cx = x + Math.sin(a) * d,
        cz = z + Math.cos(a) * d,
        y = g.ground.height(cx, cz) + up;
      g.cam.position.set(cx, y, cz);
      g.cam.fov = 71;
      g.cam.updateProjectionMatrix();
      const ty = g.ground.height(x, z) + Math.min(h * 0.55, up + d * 0.35);
      g.cam.lookAt(x, ty, z);
      g.cam.updateMatrixWorld();
      P.at.set(cx, y, cz);
      g.resort.update(0, g.cam.position);
      g.terrain.light(g.sky, g.renderer, true);
      g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
      for (let i = 0; i < 40; i++) {
        P.time += 1 / 60;
        await raf();
        g.frame();
      }
      window.tree = best;
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      return { x, z, h, R, at: [cx, cz] };
    },
    n,
    +hour,
    +up,
    +side,
  );
  console.log(n, JSON.stringify(r));
  await p.screenshot({ path: `shots/${pre}_${n.replace(':', '_')}.png` });
  // SHAKE=0.8 runs into it and takes a picture every quarter of a second
  if (process.env.SHAKE)
    for (let i = 0; i < 10; i++) {
      await p.evaluate(
        async (i, f) => {
          const g = game;
          if (!i) g.resort.forest.shake(tree, f, 0.7);
          for (let k = 0; k < (i < 5 ? 12 : 30); k++) {
            g.play.time += 1 / 60;
            await new Promise(requestAnimationFrame);
            g.frame();
          }
          await g.renderer.backend.device.queue.onSubmittedWorkDone();
        },
        i,
        +process.env.SHAKE,
      );
      await p.screenshot({ path: `shots/${pre}_shake${i}.png` });
    }
}
await b.close();
process.exit(0);
