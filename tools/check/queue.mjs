// People who wait at the lifts (src/people/queue.js), their gates and signs, from eye height. bash tools/turn.sh node tools/check/queue.mjs <port> <prefix> [Crêtes,Jandri\ I] [from,side,gate,in,film] [9,11,17] ['&queue=0']
// from: skiing up to it; side: from beside; gate: close to the front; in: inside the hall; film: eight pictures, a second apart, on one sheet.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'queue', list = 'Crêtes,Jandri I,Diable,Venosc', what = 'from,side,gate,in', hours = '11', query = ''] = process.argv;
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--mute-audio', '--window-size=1600,900', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])], defaultViewport: { width: 1600, height: 900 } }), p = await b.newPage(); // prettier-ignore
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 700)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 900)));
await p.goto(`http://localhost:${port}/?test&scale=1${query}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(() => (game.ui.show('ride'), (game.play.manual = true)));
for (const name of list.split(','))
  for (const hour of hours.split(',').map(Number))
    for (const w of what.split(',')) {
      const out = await p.evaluate(async (name, hour, w) => {
        const g = game, P = g.play, R = g.resort, raf = () => new Promise(requestAnimationFrame), h = R.halls.find(h => h.lift.name === name && !h.end); // prettier-ignore
        const l = R.lines.find(l => l.name === name), [u0, , z0] = l.lift.pts[0], far = { x: l.lift.pts[1][0], z: l.lift.pts[1][2] }, n = Math.hypot(far.x - u0, far.z - z0), D = [(far.x - u0) / n, (far.z - z0) / n]; // prettier-ignore
        const put = h ? (u, d) => h.place(u, d) : (u, d) => [u0 - D[0] * d - D[1] * u, z0 - D[1] * d + D[0] * u];
        if (!h && w === 'in') return null;
        const k = h?.exit ? (h.exit.du || Math.sign(h.exit.u - h.mid)) : 1, wall = h && (k > 0 ? h.ub : h.ua);
        const V = h
          ? { from: [h.mid + 2, h.front + 20, h.mid, h.wheel, 1.7, 2.6], side: [wall - k * 0.6, h.front - 1, h.mid + k * 4, h.wheel - 2, 1.65, 1.3], gate: [wall - k * 0.5, h.wheel - 1.5, h.mid + k * 3, h.front, 1.65, 1.4], in: [h.mid - k * (h.gauge + h.w + 1), h.front - 1.5, wall, h.wheel + 3, 1.68, 1.5] }
          : { from: [3, 27, 0, 0, 1.7, 1.8], side: [-9, 15, 2, 7, 1.7, 1.3], gate: [7, 13, 1, 8, 1.65, 1.2] };
        const [u, d, u2, d2, y, y2] = V[w === 'film' ? (h ? 'in' : 'side') : w], [x, z] = put(u, d), [x2, z2] = put(u2, d2), E = g.cam, base = h ? h.floor : null; // prettier-ignore
        if (P.ride) P.leaveLift(true);
        g.setHour(hour);
        P.start(x, z, 0, 0);
        P.paused = true;
        P.figure.root.visible = false;
        const look = () => {
          P.at.set(x, y, z);
          E.position.set(x, h ? Math.max(base + y, g.ground.height(x, z) + 1.6) : g.ground.height(x, z) + y, z);
          E.fov = 71, E.updateProjectionMatrix(); // prettier-ignore
          E.lookAt(x2, (h ? base : g.ground.height(x2, z2)) + y2, z2);
          E.updateMatrixWorld();
        };
        look();
        R.update(0, E.position);
        for (let i = 0; i < 400; i++) R.update(1 / 10, E.position); // forty seconds of the lift
        g.terrain.light(g.sky, g.renderer, true);
        R.castShadows(g.renderer, g.sky.sunDirection ?? g.terrain.sunDir.value, E.position, true);
        const film = w === 'film', sheet = film ? Object.assign(document.createElement('canvas'), { width: 1600, height: 1800 }) : null;
        for (let i = 0; i < (film ? 8 * 30 : 20); i++) {
          look();
          R.update(1 / 30, E.position);
          if (film && i % 30 > 1 && i > 16) continue;
          await raf();
          g.frame();
          if (film && i % 30 === 1) sheet.getContext('2d').drawImage(g.renderer.domElement, ((i / 30) & 1) * 800, (i / 60 | 0) * 450, 800, 450); // prettier-ignore
        }
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
        const Q = R.people?.queues?.list.find(q => q.at.name === name);
        return { waiting: Q?.people.length ?? 0, sheet: sheet?.toDataURL('image/jpeg', 0.9) };
      }, name, hour, w); // prettier-ignore
      if (!out) continue;
      const file = `shots/${pre}_${name.replace(/ /g, '')}_${w}_${String(hour).replace('.', '')}`;
      if (out.sheet) writeFileSync(`${file}.jpg`, Buffer.from(out.sheet.split(',')[1], 'base64'));
      else await p.screenshot({ path: `${file}.png` });
      console.log(file, 'waiting', out.waiting);
    }
await b.close();
process.exit(0);
