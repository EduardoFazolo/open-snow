// The sun as the camera sees it. node sun.mjs <port> <prefix> name=x:z:hour[:day[:up[:aside]]],... (x and z left out: where the game starts) ['&query'] ['js to try;;another way']
// The eye looks towards the sun (at night the moon), which stands in the upper third of the picture; aside: degrees it looks past it. Prints how wide the white of the sun is, in points and in shares of the picture's height.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, list, query = '', ways = ''] = process.argv, W = +(process.env.WIDE ?? 1512), H = +(process.env.HIGH ?? 850);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 1 } });
setTimeout(() => { console.log('too slow'); process.exit(2); }, 115000).unref();
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 700)); process.exit(1); });
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto(`http://localhost:${port}/?test${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.addStyleTag({ content: '#ui,#load{display:none!important}' });
for (const item of list.split(',')) {
  const [name, rest] = item.split('='), [x, z, hour, day = 'clear', up = '2', aside = '0'] = rest.split(':');
  for (const [i, js] of ways.split(';;').entries()) {
    const seen = await p.evaluate(async ([x, z, hour, day, up, aside, js]) => {
      const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame);
      g.ui.show('ride'); P.manual = true;
      if (g.weather.day !== day) g.weather.choose(day);
      g.setHour(hour); g.terrain.light(g.sky, g.renderer, true);
      if (js) await eval(js);
      if (x || z) P.start(x, z, 0, 0); else ({ x, z } = P.at); P.figure.root.visible = false;
      const s = g.sky.key, across = Math.atan2(s.x, -s.z) + (aside * Math.PI) / 180, high = Math.asin(s.y), e = high - 0.3, y = g.ground.height(x, z) + up;
      for (let i = 0; i < 26; i++) {
        P.paused = true; P.at.set(x, y, z); g.cam.position.set(x, y, z); g.cam.fov = 71; g.cam.updateProjectionMatrix();
        g.cam.lookAt(x + Math.sin(across) * Math.cos(e), y + Math.sin(e), z - Math.cos(across) * Math.cos(e)); g.cam.updateMatrixWorld();
        g.resort.update(0, g.cam.position); await raf(); g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      const v = g.cam.position.clone().add(s).project(g.cam);
      return [(v.x * 0.5 + 0.5), (0.5 - v.y * 0.5), (high * 180) / Math.PI];
    }, [+x || 0, +z || 0, +hour || 14, day || 'clear', +up || 2, +aside || 0, js]);
    const file = `shots/${pre}_${name}${ways ? '_' + i : ''}.png`;
    await p.screenshot({ path: file });
    const wide = await p.evaluate(async (url, u, v) => {
      const img = await createImageBitmap(await (await fetch(url)).blob()), c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0);
      const row = c.getImageData(0, Math.round(v * img.height), img.width, 1).data, at = Math.round(u * img.width), lum = i => (row[i * 4] + row[i * 4 + 1] + row[i * 4 + 2]) / 3, out = [];
      for (const least of [250, 235, 200]) { let l = at, r = at; while (l > 0 && lum(l) >= least) l--; while (r < img.width - 1 && lum(r) >= least) r++; out.push(r - l); }
      return out;
    }, 'data:image/png;base64,' + (await p.screenshot({ encoding: 'base64' })), seen[0], seen[1]);
    console.log(name, i, `sun ${seen[2].toFixed(1)} degrees high, at ${seen[0].toFixed(2)} ${seen[1].toFixed(2)}; white ${wide[0]}, 235 ${wide[1]}, 200 ${wide[2]} points wide, ${(100 * wide[0] / H).toFixed(1)} % of the height`);
  }
}
await b.close(); process.exit(0);
