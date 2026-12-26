// The halls of the gondolas: bash tools/turn.sh node tools/check/halls.mjs <port> <prefix> [Jandri\ I:0,Venosc:1] [front,side,in,back,leave] [11,17]
// Pictures from before the opening, from inside, and from the cabin on its way out. 0: the lower station, 1: the upper one.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port, pre, list = 'Jandri I:0,Jandri I:1,Super Venosc:0,Venosc:1', what = 'front,in,leave', hours = '11', query = ''] =
  process.argv;
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--mute-audio', '--window-size=1600,900', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])], ...(process.platform === 'darwin' ? { executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' } : {}), defaultViewport: { width: 1600, height: 900 } }); // prettier-ignore
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 500)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto(`http://localhost:${port}/?test&scale=1&people=0${query}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
for (const hour of hours.split(','))
  for (const one of list.split(','))
    for (const w of what.split(',')) {
      const [name, end] = one.split(':');
      const note = await p.evaluate(
        async (name, end, w, hour) => {
          const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), h = g.resort.halls.find(h => h.lift.name === name && h.end === +end); // prettier-ignore
          if (!h) return 'no hall';
          g.ui.show('ride');
          P.manual = true;
          if (P.ride) P.leaveLift(true);
          if (P.walking) P.toggleWalk();
          g.setHour(+hour);
          const E = g.cam,
            see = (u, y, v, u2, y2, v2, fov = 71) => {
              const [x, z] = h.place(u, v), [x2, z2] = h.place(u2, v2); // prettier-ignore
              E.position.set(x, Math.max(h.floor + y, g.ground.height(x, z) + 1.6), z);
              E.fov = fov;
              E.updateProjectionMatrix();
              E.lookAt(x2, h.floor + y2, z2);
              E.updateMatrixWorld();
            },
            wide = h.ub - h.ua;
          if (w === 'leave') {
            // as he sees it himself, some seconds after getting in
            const [x, z] = [h.lift.pts[0][0], h.lift.pts[0][2]];
            P.paused = false;
            P.start(x, z, 0, 0);
            P.toggleLift();
            const l = P.ride;
            if (+end) l.s = l.room.into - 4;
            else l.s = l.room.from + 3;
            g.terrain.light(g.sky, g.renderer, true);
            for (let i = 0; i < 45; i++) {
              g.sim(1 / 60);
              await raf();
              g.frame();
            }
          } else {
            P.paused = true;
            P.figure.root.visible = false;
            const [x, z] = h.place(h.mid, h.front);
            P.start(x, z, 0, 0);
            const v = { front: [h.mid + 2, 1.7, h.front + wide * 0.95 + 5, h.mid, 2.2, h.wheel], side: [h.ub + wide * 0.35, 3, h.front + wide * 0.9, h.mid, 1.5, h.front - 3], in: [h.ua + 0.9, 1.68, h.front - 1.5, h.mid + 1, 1.9, h.rear], back: [h.ub - 0.8, 1.68, h.rear + 1, h.mid - 1, 1.7, h.front], out: h.exit && [h.exit.u + h.exit.du * (h.exit.run + 6) + h.exit.dv * 3, 1.7, h.exit.v + h.exit.dv * (h.exit.run + 6) + h.exit.du * 3, h.exit.u, 1.2, h.exit.v], stand: h.exit && [h.exit.stand[0], 1.68, h.exit.stand[1], h.exit.u + h.exit.du * h.exit.run, 1.4, h.exit.v + h.exit.dv * h.exit.run] }[w]; // prettier-ignore
            if (!v) return 'no way out';
            see(...v);
            g.resort.update(0, E.position);
            g.terrain.light(g.sky, g.renderer, true);
            g.resort.castShadows(g.renderer, g.sky.sunDirection ?? g.terrain.sunDir.value, E.position, true);
            for (let i = 0; i < 16; i++) {
              P.at.copy(E.position);
              see(...v);
              g.resort.update(1 / 60, E.position);
              await raf();
              g.frame();
            }
          }
          await g.renderer.backend.device.queue.onSubmittedWorkDone();
          return '';
        }, name, end, w, hour); // prettier-ignore
      const file = `shots/${pre}_${name.replace(/ /g, '')}${end}_${w}_${hour}.png`;
      if (note) console.log(file, note);
      else await p.screenshot({ path: file });
    }
await b.close();
process.exit(0);
