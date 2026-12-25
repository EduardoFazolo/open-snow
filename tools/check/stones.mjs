// Stones from close and far. node tools/check/stones.mjs <port> <prefix> x,z[,kind[,hour]] ... [far=1,5,20,100,400] [off]
// hour may be `sun` or `shade`: then it is an hour of the day when the stone stands in the sun, or in the shadow of a mountain.
// Takes the nearest stone of that kind (0 boulder, 1 ledge, 2 scree) and looks at it from the sunny side wherever the view is free.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , port, pre, ...rest] = process.argv,
  places = rest.filter(a => /^-?\d/.test(a)).map(a => a.split(',').map(v => (Number.isFinite(+v) ? +v : v))),
  far = (rest.find(a => a.startsWith('far='))?.slice(4) ?? '1,5,20,100,400').split(',').map(Number),
  off = rest.includes('off');
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const p = await b.newPage();
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1500)));
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 700));
  process.exit(1);
});
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 }).catch(() => {
  console.log('never ready');
  process.exit(1);
});
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
for (const [n, at] of places.entries())
  for (const d of far) {
    const said = await p.evaluate(
      async ([x, z, kind = 0, hour = 11], D, off) => {
        const g = game,
          P = g.play,
          G = g.ground,
          F = g.stones.field;
        g.ui.show('ride');
        P.manual = P.paused = true;
        P.figure.root.visible = false;
        g.spray.mesh.visible = false;
        g.stones.group.visible = !off;
        let best = 1e18,
          s = 0;
        for (let i = 0; i < F.n; i++) {
          const q = i * 4,
            e = (F.at[q] - x) ** 2 + (F.at[q + 2] - z) ** 2;
          if (e < best && ((F.form[q + 3] >> 8) & 3) === kind && (kind === 2 || F.form[q] > 2.5) && F.at[q + 1] - G.height(F.at[q], F.at[q + 2]) > (kind === 2 ? 0.3 : 0.8)) {
            best = e;
            s = i;
          }
        }
        const [X, Y, Z] = F.at.subarray(s * 4, s * 4 + 3),
          [L, W] = F.form.subarray(s * 4),
          want = hour === 'sun' ? 1 : hour === 'shade' ? 0 : -1;
        if (want < 0) {
          if (g.day.hour !== hour) g.setHour(hour);
        } else
          for (const h of want ? [12.5, 11.5, 13.5, 10.5, 14.5, 9.7, 15.3] : [11, 12, 10, 13, 14, 9.5, 15]) {
            g.setHour(h);
            const k = g.sky.key,
              l = Math.hypot(k.x, k.z);
            let open = 1;
            for (let t = 12; t < 7000; t *= 1.1) if (G.height(X + (k.x / l) * t, Z + (k.z / l) * t) > Y + (k.y / l) * t) open = 0;
            if (open === want) break;
          }
        const away = D < 40 ? D + (L + W) / 4 : D,
          up = kind === 1 ? 7 : D < 3 ? 1.5 : D < 40 ? 1.8 : 3,
          mid = (Y + G.height(X, Z)) / 2,
          sun = Math.atan2(g.sky.key.x, g.sky.key.z);
        let cam = null,
          least = 1e9;
        for (let k = 0; k < 36; k++)
          for (const lift of [0, 6, 25, 80]) {
            const a = sun + 0.7 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.1745,
              cx = X + Math.sin(a) * away,
              cz = Z + Math.cos(a) * away,
              cy = G.height(cx, cz) + up + lift;
            let clear = true;
            for (let t = 0.05; t < 0.93; t += 0.04) if (G.height(cx + (X - cx) * t, cz + (Z - cz) * t) > cy + (Y - cy) * t - 0.3) clear = false;
            // Look from about the height of the stone, not steeply up or down.
            const cost = k + lift * 2 + Math.abs(cy - Y) / away * 25 + (clear ? 0 : 1000);
            if (cost < least) {
              least = cost;
              cam = [cx, cy, cz];
            }
          }
        g.cam.fov = 71;
        g.cam.updateProjectionMatrix();
        for (let i = 0; i < 24; i++) {
          P.at.set(cam[0], cam[1] - 60, cam[2]);
          g.cam.position.set(...cam);
          g.cam.lookAt(X, mid, Z);
          g.cam.updateMatrixWorld();
          if (!i) {
            g.resort.update(0, g.cam.position);
            g.terrain.follow(g.cam.position);
            g.terrain.light(g.sky, g.renderer, true);
            g.resort.castShadows(g.renderer, g.sky.key, g.cam.position, true);
          }
          await new Promise(requestAnimationFrame);
          g.frame();
        }
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
        return `stone ${s} at ${X.toFixed(0)},${Z.toFixed(0)}: ${L.toFixed(1)} x ${W.toFixed(1)} m, ${(Y - G.height(X, Z)).toFixed(1)} m out of the snow, ${g.day.hour.toFixed(1)} h${least > 999 ? ' (view blocked)' : ''}`;
      },
      at,
      d,
      off,
    );
    await p.screenshot({ path: `shots/${pre}_${n}_${d}m.png` });
    console.log(`${pre}_${n}_${d}m`, said);
  }
await b.close();
process.exit(0);
