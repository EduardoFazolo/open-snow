// Flicker meter. The camera glides steadily; anything that changes in jerks is flicker. node flick.mjs <port> <prefix> [place]
import fs from 'node:fs';
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , port, pre, only, extra = '', STEP = '0.18', GAIN = '12'] = process.argv;
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
const p = await b.newPage();
p.on('pageerror', e => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
await p.goto(`http://localhost:${port}/?test&scale=0.85${/hour=/.test(extra) ? '' : '&hour=13'}${extra}`);
await p.waitForFunction('window.game?.ready', { timeout: 30000 });
// from x,z to x,z, eye height, look at x,z and height over ground there, metres per frame
const spots = {
  forest: [-4700, 900, -4760, 860, 2.2, -5300, 700, 8],
  trees_side: [-5250, -330, -5290, -300, 3, -5450, -420, 6],
  piste: [-4231, 331, -4236, 270, 2.2, -4330, 40, 2],
  cliff: [3186, 1223, 3166, 1221, 2.2, 3030, 1223, 60],
  far: [-4231, 331, -4236, 270, 40, -5200, 5200, 1500],
  stones: [2303, 1330, 2303, 1300, 2.2, 2320, 1130, 6],
  village: [-5901, 78, -5901, 40, 1.7, -5895, -200, 3],
  town: [-5200, -700, -5230, -704, 2.2, -5900, -780, 0], // the village from the runs above it: at night (`&hour=21`) its lamps
  street: [-5905, -650, -5908, -615, 1.7, -5914, -560, 4], // down the avenue, its lamps coming nearer
  ice: [-4259, 823, -4300, 812, 2.2, -4500, 760, 2], // a steep run scraped down to the ice (`&hour=15&day=clear`; `&snow=0` to compare)
  avenue: [-6044, -303, -6057, -265, 1.7, -6108, -114, 1], // a bare wet road
  bank: [-5907.4, 32.5, -5911.1, 27.8, 1.6, -5914, 21, 0.3], // along the plough's bank with its posts and rope
  // walls built from the laser points: gliding towards them, so the finer pictures take over on the way
  peak: [-2958, -1070, -3041, -1036, 2.2, -3097, -1013, 40],
  step: [2352, -40, 2352, 15, 2.2, 2334, -11, 1],
  pillars: [3215, 1235, 3170, 1223, 2.2, 3070, 1190, 60],
};
if (process.env.JS) await p.evaluate(process.env.JS); // JS='...' to compare with something switched off
for (const [n, s] of Object.entries(spots)) {
  if (only && only !== 'all' && n !== only) continue;
  const r = await p.evaluate(
    async ([[x0, z0, x1, z1, up, tx, tz, th], STEP, GAIN]) => {
      const g = game,
        q = g.renderer.backend.device.queue,
        W = 640,
        H = 360,
        c = new OffscreenCanvas(W, H),
        k = c.getContext('2d', { willReadFrequently: true });
      g.ui.show('ride');
      g.play.paused = true;
      g.play.figure.root.visible = false;
      g.spray.mesh.visible = false;
      document.querySelector('#ui').style.opacity = 0;
      const L = Math.hypot(x1 - x0, z1 - z0),
        N = STEP < 0.1 ? 60 : Math.min(110, Math.round(L / STEP)),
        F = [];
      const ty = g.ground.height(tx, tz) + th;
      for (let i = -30; i < N; i++) {
        const t = (Math.max(i, 0) * STEP) / L,
          x = x0 + (x1 - x0) * t,
          z = z0 + (z1 - z0) * t;
        g.cam.position.set(x, g.ground.height(x, z) + up, z);
        g.cam.lookAt(tx, ty, tz);
        if (Math.abs(g.cam.fov - 60) > 0.01) {
          g.cam.fov = 60;
          g.cam.updateProjectionMatrix();
        }
        g.resort.update(0, g.cam.position);
        g.play.at.copy(g.cam.position);
        g.play.at.y -= 50;
        await new Promise(requestAnimationFrame);
        g.frame();
        if (i >= 0) {
          k.drawImage(g.renderer.domElement, 0, 0, W, H);
          const d = k.getImageData(0, 0, W, H).data,
            o = new Uint8Array(W * H);
          for (let j = 0; j < o.length; j++) o[j] = (d[j * 4] * 3 + d[j * 4 + 1] * 6 + d[j * 4 + 2]) / 10;
          F.push(o);
        }
        await q.onSubmittedWorkDone();
      }
      const heat = new Float32Array(W * H),
        per = [];
      for (let i = 1; i < F.length - 1; i++) {
        let s = 0;
        for (let j = 0; j < W * H; j++) {
          const v = Math.abs(F[i - 1][j] - 2 * F[i][j] + F[i + 1][j]);
          heat[j] += v;
          s += v;
        }
        per.push(s / (W * H));
      }
      const m = Math.max(1, F.length - 2),
        out = k.createImageData(W, H);
      for (let j = 0; j < W * H; j++) {
        const v = (heat[j] / m) * GAIN;
        out.data.set([v, v > 128 ? (v - 128) * 2 : 0, 0, 255], j * 4);
      }
      k.putImageData(out, 0, 0);
      const url = async () => {
        const b = await c.convertToBlob({ type: 'image/png' }),
          a = new Uint8Array(await b.arrayBuffer());
        let s = '';
        for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
        return btoa(s);
      };
      const srt = [...per].sort((a, b) => a - b),
        mid = srt[srt.length >> 1];
      return {
        mid,
        worst: srt.at(-1),
        jumps: per
          .map((v, i) => [i, v])
          .filter(v => v[1] > mid * 1.6 + 0.15)
          .map(v => `${v[0]}:${v[1].toFixed(2)}`),
        n: per.length,
        heat: await url(),
      };
    },
    [s, +STEP, +GAIN],
  );
  fs.writeFileSync(`shots/${pre}_${n}_heat.png`, Buffer.from(r.heat, 'base64'));
  await p.screenshot({ path: `shots/${pre}_${n}.png` });
  console.log(
    n.padEnd(11),
    `steady flicker ${r.mid.toFixed(2)}, worst frame ${r.worst.toFixed(2)}, sudden jumps ${r.jumps.length} of ${r.n}`,
    r.jumps.slice(0, 8).join(' '),
  );
}
setTimeout(() => process.exit(0), 500);
await b.close();
process.exit(0);
