// The bare mountains through a film's lens, for tools/replay/ridge.py: node tools/replay/ridge.mjs <port> <ride> <folder> t0 t1 step, or <folder> t,t,t
// Writes <folder>/<t>.jpg (ground and sky, nothing built) and far.json: for every second a grid of 80 x 45 cells, 1 where nothing nearer than 900 m is in the way.
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const [, , port, id, dir, t0, t1, step] = process.argv;
mkdirSync(dir, { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    '--enable-unsafe-webgpu',
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
    '--mute-audio',
    '--window-size=1280,720',
  ],
  defaultViewport: { width: 1280, height: 720 },
});
const p = await b.newPage();
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 600));
  process.exit(1);
});
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(
  async (id, t) => {
    const { decodeRide } = await import('/src/replay/format.js');
    const r = decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer()),
      g = game;
    g.play.manual = true;
    g.replay.start(r);
    const q = g.replay.player;
    q.seek(t - (r.source.from_ ?? 0));
    for (let i = 0; i < 4000 && q.seeking; i++) {
      await new Promise(requestAnimationFrame);
      g.sim(1 / 60);
    }
    q.paused = true;
  },
  id,
  parseFloat(t0),
);
const file = `${dir}/far.json`,
  far = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
const times = t1 ? Array.from({ length: Math.ceil((t1 - t0) / step) }, (_, i) => +t0 + i * step) : t0.split(',').map(Number);
for (const t of times) {
  far[t] = await p.evaluate(async t => {
    const g = game,
      raf = () => new Promise(requestAnimationFrame),
      q = g.replay.player,
      L = q.ride.lens,
      { cam, THREE } = g;
    q.time = t - (q.ride.source.from_ ?? 0);
    q.cameraAt();
    for (let i = 0; i < 9; i++) {
      await raf();
      for (const o of [g.resort.group, g.stones.group, g.weather.mesh, g.play.figure.root]) if (o) o.visible = false;
      g.shutter.value = 0;
      g.frame();
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
    const v = new THREE.Vector3(),
      out = [];
    for (let j = 0; j < 45; j++)
      for (let i = 0; i < 80; i++) {
        const x = (i * 16 + 8 - L.cx) / L.F,
          y = -(j * 16 + 8 - L.cy) / L.F,
          r = Math.hypot(x, y),
          a = r * (1 + L.k1 * r * r + L.k2 * r ** 4),
          s = Math.sin(a) / r;
        v.set(x * s, y * s, -Math.cos(a)).applyQuaternion(cam.quaternion);
        let free = 1;
        for (let d = 3; d < 900 && free; d *= 1.06)
          if (cam.position.y + v.y * d < g.ground.height(cam.position.x + v.x * d, cam.position.z + v.z * d)) free = 0;
        out.push(free);
      }
    return out.join('');
  }, t);
  const shot = await p.screenshot({ path: `${dir}/${t}.jpg`, type: 'jpeg', quality: 92 });
  if (shot.length < 20000) throw Error(`the picture at ${t} s is empty`);
}
writeFileSync(file, JSON.stringify(far));
await b.close();
process.exit(0);
