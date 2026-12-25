// The air of a day against real photographs. bash tools/turn.sh node tools/check/air.mjs <port> <prefix> meije,arves,muzelle [variants.json]
// variants: { name: { weather numbers over the clear day } }, by default misty and clear. `x,z,up,heading,pitch,fov,hour` instead of a photo name is any other view.
// Pictures: shots/air/<prefix>_<photo>_<variant>.png. Then: python3 tools/check/air.py <prefix> meije,arves,muzelle misty,clear
import puppeteer from 'puppeteer-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
const [, , port, pre, list, file] = process.argv,
  REF = process.env.FIRN_REF ?? `${homedir()}/open-snow-reference`;
const variants = file ? JSON.parse(readFileSync(file)) : { misty: 'misty', clear: 'clear' };
mkdirSync('shots/air', { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,800'],
  defaultViewport: { width: 1200, height: 800 },
});
const p = await b.newPage(),
  bad = m => {
    console.log('ERR', String(m).slice(0, 800));
    setTimeout(() => process.exit(1), 400);
  };
p.on('pageerror', e => bad(e.stack ?? e));
p.on('console', m => m.type() === 'error' && bad(m.text()));
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
const places = list.split(',').every(n => /^[a-z]+$/.test(n)) ? list.split(',') : list.split(';');
for (const [k, n] of places.entries()) {
  let c, size, hour;
  if (/^[a-z]+$/.test(n)) ({ camera: c, size, hour } = JSON.parse(readFileSync(`${REF}/solved/sky_${n}.json`)));
  else {
    const [x, z, up, heading, pitch, fov, h] = n.split(',').map(Number);
    c = { x, z, up, heading, pitch, roll: 0, fov };
    size = [1200, 675];
    hour = h;
  }
  await p.setViewport({ width: 1200, height: Math.round((1200 * size[1]) / size[0]) });
  for (const [name, day] of Object.entries(variants)) {
    await p.evaluate(
      async (c, hour, day) => {
        const g = game,
          P = g.play,
          W = g.weather,
          raf = () => new Promise(requestAnimationFrame),
          yaw = (c.heading * Math.PI) / 180,
          e = (c.pitch * Math.PI) / 180,
          y = c.y ?? g.ground.height(c.x, c.z) + c.up;
        g.ui.show('ride');
        P.manual = true;
        dispatchEvent(new Event('resize'));
        if (W?.choose) {
          const { days } = await import('/src/weather.js');
          if (typeof day === 'string') W.choose(day);
          else W.set({ ...days.clear, ...day });
        }
        g.setHour(hour);
        g.terrain.light(g.sky, g.renderer, true);
        P.start(c.x, c.z, yaw, 0);
        P.figure.root.visible = false;
        g.spray.mesh.visible = false;
        P.paused = true;
        for (let i = 0; i < 26; i++) {
          P.at.set(c.x, y, c.z);
          g.cam.position.set(c.x, y, c.z);
          g.cam.fov = c.fov;
          g.cam.updateProjectionMatrix();
          g.cam.lookAt(c.x + Math.sin(yaw) * Math.cos(e), y + Math.sin(e), c.z - Math.cos(yaw) * Math.cos(e));
          g.cam.rotateZ((c.roll * Math.PI) / 180);
          g.cam.updateMatrixWorld();
          g.resort.update(0, g.cam.position);
          await raf();
          g.frame();
        }
        await g.renderer.backend.device.queue.onSubmittedWorkDone();
      },
      c,
      hour,
      day,
    );
    await p.screenshot({ path: `shots/air/${pre}_${/^[a-z]+$/.test(n) ? n : 'view' + k}_${name}.png` });
  }
}
await b.close();
process.exit(0);
