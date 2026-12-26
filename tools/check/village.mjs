// The people in the village (src/people/street.js), seen by somebody who stands in the street. bash tools/turn.sh node tools/check/village.mjs <port> <prefix> [hours 9,13,17.5,21] [places] [film]
// Pictures of set streets from eye height at each hour; places: names from below, or name=x:z:heading. film: instead of one picture eight in a row, 0.12 s apart, of the nearest who walk there, on one sheet a place.
// window or cross instead of film: the clock runs on until some stop at a shop or wait at a crossing, then eight pictures of them, 0.8 s apart (cross: 1.1).
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port = 5199, pre = 'village', hours = '9,13,17.5,21', list = 'avenue,north,middle,second', film] = process.argv;
const PLACES = { avenue: [-6041, -305, 199], north: [-5921, -1100, 185], middle: [-5903, -729, 180], second: [-6005, -173, 180], square: [-6000, -27, 330], lifts: [-5850, -345, 90] };
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } }), p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e.stack ?? e).slice(0, 700)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 900)));
await p.goto(`http://localhost:${port}/?test&scale=1${process.env.DAY ? '&day=' + process.env.DAY : ''}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(() => (game.ui.show('ride'), (game.play.manual = true)));
for (const place of list.split(','))
  for (const hour of hours.split(',').map(Number)) {
    const [name, at] = place.includes('=') ? [place.split('=')[0], place.split('=')[1].split(':').map(Number)] : [place, PLACES[place]];
    const out = await p.evaluate(async ([x, z, heading, up = 1.7, pitch = -3], hour, film) => {
      // Onto the nearest street, three steps in from its edge, and along it: near to the heading, or the other way if more people are there.
      const g = game, P = g.play, S = g.resort.people.street;
      let a = (heading * Math.PI) / 180, best = 1e9, on = null;
      for (const l of S.lines) for (let i = 0; i < l.n; i++) { const d = Math.hypot(l.x[i] - x, l.z[i] - z); if (d < best) (best = d), (on = S.spot(l, i * l.step, {})); }
      const way = Math.atan2(on.dx, -on.dz), back = Math.cos(way - a) < 0;
      (x = on.x - 2.6 * on.dz), (z = on.z + 2.6 * on.dx), (a = back ? way + Math.PI : way);
      let y = g.ground.height(x, z) + up;
      const e = (pitch * Math.PI) / 180, raf = () => new Promise(requestAnimationFrame);
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      P.start(x, z, a, 0);
      P.figure.root.visible = false;
      P.paused = true;
      const look = () => {
        P.at.set(x, y, z);
        g.cam.position.set(x, y, z);
        g.cam.fov = 71;
        g.cam.updateProjectionMatrix();
        g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
        g.cam.updateMatrixWorld();
      };
      S.at = null; // the same people whatever was looked at before
      look();
      g.resort.update(0, g.cam.position);
      for (let i = 0; i < 240; i++) S.update(1 / 60, g.cam.position, null, hour, () => true);
      const ahead = a => S.close.filter(p => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz); return d < 80 && (dx * Math.sin(a) - dz * Math.cos(a)) / d > 0.75; }).length;
      if (ahead(a + Math.PI) > ahead(a)) a += Math.PI;
      if (film) {
        // Beside the nearest who walk, seven metres off, to judge their steps.
        const C = g.resort.people.cars, eye = { x, y, z }, what = film === 'window' ? 'look' : 'zebra', is = q => q.g.state === what && q.k === 0 && q.far < 140 && (what === 'look' ? q.aim?.there && q.g.members.length > 1 && q.g.wait > 6 : q.g.stage === 1 || q.g.stage === 0);
        if (film !== 'film') for (let i = 0; i < 9000 && !S.close.some(is); i++) S.update(1 / 30, eye, null, hour, () => false), C.update(1 / 30, eye, null, hour, S.close.concat(S.errands.asks), () => false);
        const p = film !== 'film' ? S.close.find(is) : S.close.filter(p => p.g.state === 'walk' && p.k === 0 && p.v > 0.8).sort((a, b) => a.far - b.far)[0], c = Math.cos(p.yaw), s = Math.sin(p.yaw), k = film === 'cross' ? 7 : [6, -6].find(k => S.free(p.x + 1.2 * s + k * c, p.z - 1.2 * c + k * s)) ?? 6;
        (x = p.x + 0.8 * s + k * c), (z = p.z - 0.8 * c + k * s), (a = Math.atan2(p.x + 0.4 * s - x, -(p.z - 0.4 * c - z)));
        if (film === 'cross') { const { c: q, side } = p.g.end; (x = q.x + q.fx * side * (q.half + 1.5) - q.fz * 8), (z = q.z + q.fz * side * (q.half + 1.5) + q.fx * 8), (a = Math.atan2(q.x - x, -(q.z - z))); }
        if (film === 'window') { const { pane: q } = p.g, k = [4.5, -4.5].find(k => S.free(q.x + 4 * q.dx - k * q.dz, q.z + 4 * q.dz + k * q.dx)) ?? 4.5; (x = q.x + 4 * q.dx - k * q.dz), (z = q.z + 4 * q.dz + k * q.dx), (a = Math.atan2(p.x - x, -(p.z - z))); }
        y = g.ground.height(x, z) + 1.6;
      }
      const sheet = film ? Object.assign(document.createElement('canvas'), { width: 1600, height: 1800 }) : null, k = sheet?.getContext('2d');
      const every = film === 'cross' ? 66 : film === 'window' ? 48 : 7, zoom = film === 'film' ? 2.4 : 1;
      for (let i = 0; i < (film ? 8 + 8 * every : 24); i++) {
        if (film && film !== 'film' && i > 8 && (i - 8) % every && (i - 8) % every < every - 6) { look(); g.resort.update(1 / 60, g.cam.position); continue; }
        look();
        g.resort.update(1 / 60, g.cam.position);
        await raf();
        g.frame();
        if (film && i >= 8 && (i - 8) % every === 0) { const n = (i - 8) / every, c = g.renderer.domElement, w = c.width / zoom, h = c.height / zoom; k.drawImage(c, c.width / 2 - w / 2, zoom > 1 ? c.height * 0.52 - h / 2 : 0, w, h, (n % 2) * 800, Math.floor(n / 2) * 450, 800, 450); }
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      return { all: S.close.length, sheet: sheet?.toDataURL('image/jpeg', 0.9), standing: S.close.filter(p => p.g.state === 'stand').length, loaded: S.close.filter(p => p.load).length, nearest: Math.min(99, ...S.close.map(p => p.far)).toFixed(1) };
    }, at, hour, film);
    const file = `shots/${pre}_${name}_${String(hour).replace('.', '')}`;
    if (out.sheet) (await import('node:fs')).writeFileSync(`${file}_film.jpg`, Buffer.from(out.sheet.split(',')[1], 'base64'));
    else await p.screenshot({ path: `${file}.png` });
    console.log(file, 'people', out.all, 'standing', out.standing, 'with skis or board', out.loaded, 'nearest', out.nearest, 'm');
  }
await b.close();
process.exit(0);
