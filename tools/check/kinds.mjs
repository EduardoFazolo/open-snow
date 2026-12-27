// The same place under more and more new snow, and what sun, frost and skis make of it. node kinds.mjs <prefix> <port> name=x:z:up:heading:pitch:hour,… 0,0.4,1.5,4 [query]
// The numbers are hours of snowfall (2.5 cm each); BIG=2: as sharp as his screen. Pictures: shots/<prefix>_<name>_<hours>.png
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , pre, port, seats, falls = '0', query = '&day=clear'] = process.argv;
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900, deviceScaleFactor: +(process.env.BIG ?? 1) } });
const p = await b.newPage();
p.on('console', m => m.type() === 'error' && (console.log(m.text().slice(0, 1500)), setTimeout(() => process.exit(1), 700)));
p.on('pageerror', e => (console.log('ERR', String(e.stack ?? e).slice(0, 700)), process.exit(1)));
await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
let first = true;
for (const one of seats.split(',')) {
  const [name, rest] = one.split('='), s = rest.split(':').map(Number);
  for (const fall of falls.split(',').map(Number)) {
    const said = await p.evaluate(async (s, fall, wait) => {
      const g = game, P = g.play, [x, z, up, head, tilt, hour] = s, a = (head * Math.PI) / 180, e = (tilt * Math.PI) / 180;
      g.ui.show('ride');
      P.manual = true;
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      P.start(x, z, a, 0);
      P.figure.root.visible = g.spray.mesh.visible = false;
      P.paused = true;
      const y = g.ground.height(x, z) + up, S = g.snowState;
      S.begin('clear');
      S.step(0, { hour, x, z });
      for (let left = fall / (0.7 / 60); left > 0; left -= 20) S.step(Math.min(left, 20), { hour, snowing: 1, day: 'snowing', x, z });
      for (let i = 0; i < 700; i++) S.step(0.001, { hour, x, z }); // all squares once round
      g.terrain.ice.follow(S); // he waits, so the game itself does not
      for (let i = 0; i < wait; i++) {
        P.at.set(x, y, z);
        g.cam.position.set(x, y, z);
        g.cam.fov = 55;
        g.cam.updateProjectionMatrix();
        g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
        g.cam.updateMatrixWorld();
        g.resort.update(0, g.cam.position);
        await new Promise(requestAnimationFrame);
        g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      const q = S.at(x + 4 * Math.sin(a), z - 4 * Math.cos(a));
      return Object.entries(q).map(([k, v]) => `${k} ${v.toFixed(3)}`).join('  ') + `  road ${S.onRoads.toFixed(3)}`;
    }, s, fall, first ? 90 : 60);
    first = false;
    console.log(name, fall, said);
    await p.screenshot({ path: `shots/${pre}_${name}_${fall}.png` });
  }
}
await b.close();
process.exit(0);
