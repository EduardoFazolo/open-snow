// The cars of the village (src/people/cars.js, carlook.js). bash tools/turn.sh node tools/check/cars.mjs <port> <prefix> close,street,film [hours 11,17.6,21] [x:z]
// close: one of each kind in a row in the street, from in front, beside and behind; street: the avenue with its traffic from eye height; film: eight pictures in a row, 0.2 s apart, of the car nearest to somebody at the kerb; cost (with ALONE=1): the same street with and without them, in turns.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'cars', what = 'close,street', hours = '11,21', at = '-5903:-729', scale = 1] = process.argv, [X, Z] = at.split(':').map(Number);
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900, deviceScaleFactor: +scale } }), p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 900)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1500)));
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(() => (game.ui.show('ride'), (game.play.manual = true), (game.play.paused = true)));
/** Somebody stands at x, z and looks along a; so many pictures, dt apart. */
await p.evaluate(() => {
  window.raf = () => new Promise(requestAnimationFrame);
  window.look = (x, y, z, a, e = 0, fov = 71) => { const g = game, P = g.play; P.at.set(x, y, z), g.cam.position.set(x, y, z), (g.cam.fov = fov), g.cam.updateProjectionMatrix(), g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)), g.cam.updateMatrixWorld(); };
  window.stand = (x, z, a, hour) => { const g = game; g.setHour(hour), g.terrain.light(g.sky, g.renderer, true), g.play.start(x, z, a, 0), (g.play.figure.root.visible = false), (g.play.paused = true); };
  /** The nearest wide piece of road, and a place in the middle of it. */
  window.road = (x, z) => { const C = game.resort.people.cars; let best = 1e9, on; for (const e of C.roads.pieces) if (e.two && e.long > 40) for (let i = 4; i < e.n - 8; i++) { const d = Math.hypot(e.x[i] - x, e.z[i] - z); if (d < best) (best = d), (on = { e, i, x: e.x[i], z: e.z[i], a: Math.atan2(e.x[i + 1] - e.x[i - 1], e.z[i - 1] - e.z[i + 1]) }); } return on; };
});
for (const hour of hours.split(',').map(Number))
  for (const kind of what.split(',')) {
    if (kind === 'close') {
      for (const [view, along, side, up, turn] of [['front', 6.4, -2.6, 1.35, 2.75], ['side', 0, -4.6, 1.3, 1.57], ['back', -5.6, -3.2, 1.7, 0.5]]) {
        const tiles = [];
        for (const k of [0, 1, 2]) {
          await p.evaluate(async (X, Z, k, along, side, up, turn, hour) => {
            const g = game, C = g.resort.people.cars, r = road(X, Z), s = Math.sin(r.a), c = Math.cos(r.a), H = (x, z) => g.ground.height(x, z), x = r.x + s * along + c * side, z = r.z - c * along + s * side;
            window.rest ??= C.parked;
            C.parked = [];
            stand(x, z, r.a, hour);
            C.many = 0, C.list.length = 0;
            C.from = null;
            const h = (u, w) => H(r.x + s * u + c * w, r.z - c * u + s * w), q = [h(1.3, 0.75), h(1.3, -0.75), h(-1.3, 0.75), h(-1.3, -0.75)];
            C.parked = [{ x: r.x, z: r.z, y: (q[0] + q[1] + q[2] + q[3]) / 4, yaw: r.a, nose: (q[0] + q[1] - q[2] - q[3]) / 5.2, roll: (q[0] + q[2] - q[1] - q[3]) / 3, half: 2, kind: k, look: [13 + 512, 10 + 16 * 1000, 2][k], still: k !== 1, lit: k === 1 ? 1 : 0, vx: 0, vz: 0, clock: 0 }];
            const y = H(x, z) + up;
            for (let i = 0; i < 14; i++) { look(x, y, z, r.a + turn, -0.13, 50); await raf(); g.resort.update(1 / 60, g.cam.position); g.frame(); }
            await g.renderer.backend.device.queue.onSubmittedWorkDone();
          }, X, Z, k, along, side, up, turn, hour);
          tiles.push(`shots/${pre}_${view}${k}_${hour}.png`);
          await p.screenshot({ path: tiles.at(-1) });
        }
      }
      await p.evaluate(() => { const C = game.resort.people.cars; (C.parked = window.rest), (C.many = 14), (C.from = null); });
      continue;
    }
    const film = kind === 'film', cost = kind === 'cost';
    const out = await p.evaluate(async (X, Z, hour, film, cost) => {
      const g = game, C = g.resort.people.cars, r = road(X, Z), s = Math.sin(r.a), c = Math.cos(r.a), off = r.e.wide / 2 + 1.1, x = r.x + c * off, z = r.z + s * off, y = g.ground.height(x, z) + 1.65;
      stand(x, z, r.a, hour);
      C.list.length = 0, (C.from = null);
      look(x, y, z, r.a - 0.12, -0.05);
      const seen = () => false, S = g.resort.people.street;
      for (let i = 0; i < 900; i++) C.update(1 / 30, g.cam.position, null, hour, S?.close ?? [], seen);
      // until one comes into the picture near by
      const near = () => C.list.map(q => [Math.hypot(q.x - x, q.z - z), q]).filter(([d, q]) => (q.x - x) * s - (q.z - z) * c > 4).sort((a, b) => a[0] - b[0])[0];
      for (let i = 0; i < 1800 && !(near()?.[0] < (film ? 26 : 20)); i++) C.update(1 / 30, g.cam.position, null, hour, S?.close ?? [], seen);
      const sheet = film ? Object.assign(document.createElement('canvas'), { width: 1600, height: 1800 }) : null, k = sheet?.getContext('2d');
      for (let i = 0; i < (film ? 8 + 12 * 7 + 1 : 16); i++) {
        look(x, y, z, r.a - 0.12, -0.05);
        g.resort.update(1 / 60, g.cam.position);
        await raf();
        g.frame();
        if (film && i >= 8 && (i - 8) % 12 === 0) { const n = (i - 8) / 12, c = g.renderer.domElement; k.drawImage(c, (n % 2) * 800, Math.floor(n / 2) * 450, 800, 450); }
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      if (cost) {
        const L = g.resort.people.carLook, show = L.show, sums = [[], []];
        for (let n = 0; n < 24; n++) {
          const off = n % 2;
          L.show = off ? () => L.hide() : show;
          for (let i = 0; i < 24; i++) {
            await raf();
            const a = performance.now();
            g.resort.update(1 / 240, g.cam.position), g.frame();
            await g.renderer.backend.device.queue.onSubmittedWorkDone();
            if (i > 5) sums[off].push(performance.now() - a);
          }
        }
        L.show = show;
        const [a, b] = sums.map(v => v.sort((x, y) => x - y)[v.length >> 1]);
        return { cars: C.list.length, near: C.around.length, draws: `${g.renderer.info.render.drawCalls}, ms a picture with ${a.toFixed(2)}, without ${b.toFixed(2)}` };
      }
      return { sheet: sheet?.toDataURL('image/jpeg', 0.92), cars: C.list.length, near: near()?.[0], draws: g.renderer.info.render.drawCalls };
    }, X, Z, hour, film, cost);
    if (film) (await import('node:fs')).writeFileSync(`shots/${pre}_film_${hour}.jpg`, Buffer.from(out.sheet.split(',')[1], 'base64'));
    else if (!cost) await p.screenshot({ path: `shots/${pre}_street_${hour}.png` });
    console.log(kind, hour, 'cars', out.cars, 'nearest', out.near?.toFixed(1), 'draws', out.draws);
  }
await b.close();
