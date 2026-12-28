// The rider in a film ride, seen from behind, as one sheet of pictures. node tools/rider/replay.mjs <port> <film id> <out.jpg> <from s> <to s> [step s] [behind|first|side]
import puppeteer from '../chrome.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const [, , port, id, out, from, to, step = 0.5, view = 'behind'] = process.argv, dir = out.replace(/\.\w+$/, '') + '-frames';
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=640,480'], defaultViewport: { width: 640, height: 480 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
  await p.goto(`http://localhost:${port}/?test&scale=1`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  await p.evaluate(async (id, t, view) => {
    const { decodeRide } = await import('/src/replay/format.js'), g = game, raf = () => new Promise(requestAnimationFrame);
    g.ui.show('ride');
    g.play.manual = true;
    g.replay.start(decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer()));
    const q = g.replay.player;
    q.view = view === 'first';
    q.paused = false;
    q.seek(Math.max(t - 0.3, 0));
    for (let i = 0; i < 4000 && q.seeking; i++) { await raf(); g.sim(1 / 60); }
    g.terrain.light(g.sky, g.renderer, true);
    for (let i = 0; i < 14; i++) { await raf(); g.sim(1 / 60); g.frame(); }
  }, id, +from, view);
  const n = Math.round((to - from) / step) + 1;
  for (let k = 0; k < n; k++) {
    await p.evaluate(async (step, first, view) => {
      const g = game, raf = () => new Promise(requestAnimationFrame), m = first ? 0 : Math.round(step * 60);
      for (let i = 0; i < Math.max(m, 1); i++) {
        g.sim(m ? 1 / 60 : 0);
        if (i < m - 3) continue;
        if (view === 'side') {
          const c = g.cam, a = g.play.figure.world[13].p, d = g.play.dir.clone().setY(0).normalize();
          c.position.set(a.x - d.z * 3.2 - d.x * 1.2, a.y + 0.9, a.z + d.x * 3.2 - d.z * 1.2);
          c.position.y = Math.max(c.position.y, g.ground.height(c.position.x, c.position.z) + 0.5);
          c.lookAt(a.x, a.y + 0.1, a.z);
        }
        await raf();
        g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
    }, +step, k === 0, view);
    await p.screenshot({ path: `${dir}/${String(k).padStart(3, '0')}.jpg`, quality: 88 });
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${dir}/%03d.jpg`, '-vf', `scale=480:-1,tile=5x${Math.ceil(n / 5)}`, '-frames:v', '1', '-update', '1', out]);
  console.log(out, n, 'pictures, every', step, 's');
} finally {
  await b.close();
}
