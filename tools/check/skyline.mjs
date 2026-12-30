// A photograph against the game: solve where it was taken, take the same picture in the game, lay the skylines over each other.
//   node tools/check/skyline.mjs solve <name> <photo.jpg> '{"east":952312,"north":6438381,"look":[945005,6430535],"f35":293.7,"free":150,"hour":11.6}'   half a minute, no browser
//   bash tools/turn.sh node tools/check/skyline.mjs <port> <name>     the game picture and the overlay
// MOUNTAIN=<id> chooses another mountain. east, north (in the grid of its survey) or lat, lon: the standpoint. free: how many metres it may be wrong. search: try standpoints this far around.
// look: a summit near the middle. f35: 36 mm * focal length / sensor width. skip: [[0.8, 1]] parts of the width hidden by cloud. hour: clock time.
// Writes shots/sky_<name>_photo.jpg, _game.png, _lines.jpg (red photo, yellow heights, blue game) and .json (camera, errors in pixels and metres, 40 pieces along the width).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port, name, photo, spec] = process.argv;
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  out = `shots/sky_${name}`;
const py = (...a) => execFileSync(process.env.PYTHON ?? 'python3', ['tools/check/skyline.py', ...a], { stdio: 'inherit' });
mkdirSync('shots', { recursive: true });
if (port === 'solve') {
  py('solve', photo, out, spec);
  const r = JSON.parse(readFileSync(`${out}.json`));
  r.hour = JSON.parse(spec).hour ?? 13;
  writeFileSync(`${out}.json`, JSON.stringify(r, null, 1));
  py('lay', 'x', out);
  process.exit(0);
}
const { camera: c, size, hour } = JSON.parse(readFileSync(`${out}.json`));
const width = 1600,
  height = Math.round((width * size[1]) / size[0]);
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', `--window-size=${width},${height}`],
  defaultViewport: { width, height },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 700)));
  await p.goto(`http://localhost:${port}/?test&scale=1${process.env.MOUNTAIN ? `&mountain=${process.env.MOUNTAIN}` : ''}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important;transition:none!important}' });
  if (process.env.JS) await p.evaluate(process.env.JS); // for example JS='game.weather.set({ air: 0.4 })'
  await p.evaluate(
    async (c, hour) => {
      const g = game,
        P = g.play,
        raf = () => new Promise(requestAnimationFrame),
        yaw = (c.heading * Math.PI) / 180,
        e = (c.pitch * Math.PI) / 180;
      g.ui.show('ride');
      P.manual = true;
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      P.start(c.x, c.z, yaw, 0);
      P.figure.root.visible = false;
      g.spray.mesh.visible = false;
      g.resort.group.visible = false; // a photographer stands on a terrace: houses, trees and lifts are in the way, and only the crest counts
      for (let i = 0; i < 40; i++) {
        P.paused = true;
        P.at.set(c.x, c.y, c.z);
        g.cam.position.set(c.x, c.y, c.z);
        g.cam.fov = c.fov;
        g.cam.updateProjectionMatrix();
        g.cam.lookAt(c.x + Math.sin(yaw) * Math.cos(e), c.y + Math.sin(e), c.z - Math.cos(yaw) * Math.cos(e));
        g.cam.rotateZ((c.roll * Math.PI) / 180);
        g.cam.updateMatrixWorld();
        g.resort.update(0, g.cam.position);
        await raf();
        g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
    },
    c,
    hour ?? 13,
  );
  await p.screenshot({ path: `${out}_game.png` });
} finally {
  await b.close();
}
py('lay', 'x', out);
