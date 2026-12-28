// Forest seen from across the valley, under the grey sky of a film. node stands.mjs <port> <prefix> x,z,up,tx,tz[,name] ...   (camera, metres above the ground, target)
// Without places: three stands that the reference film shows as closed and nearly black, from 2.8 km.
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, ...views] = process.argv, CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!views.length) views.push('-4109,1097,14,-6540,-160,far');
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,1000'], defaultViewport: { width: 1600, height: 1000 } });
const p = await b.newPage();
p.on('pageerror', e => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exit(1); });
p.on('console', m => m.type() === 'error' && console.log('error', m.text().slice(0, 900)));
await p.goto(`http://localhost:${port}/?test&scale=1`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
await p.evaluate(async () => {
  const { decodeRide } = await import('/src/replay/format.js'), r = decodeRide(await (await fetch('/films/demo.firn')).arrayBuffer()), g = game;
  g.ui.show('ride');
  g.play.manual = true;
  g.replay.start(r);
  g.replay.player.seek(100);
  for (let i = 0; i < 4000 && g.replay.player.seeking; i++) { await new Promise(requestAnimationFrame); g.sim(1 / 60); }
  g.replay.player.paused = true;
});
// TRY='{"name":"js with game"}' runs each piece of code before a round of pictures of its own
for (const [round, code] of Object.entries(JSON.parse(process.env.TRY ?? '{"":""}'))) for (const v of views) {
  if (code) await p.evaluate(code);
  const [x, z, up, tx, tz, name = 'view'] = v.split(',').map((s, i) => (i < 5 ? +s : s));
  console.log(name, await p.evaluate(async (x, z, up, tx, tz) => {
    const g = game, raf = () => new Promise(requestAnimationFrame), c = g.cam;
    g.terrain.weather.trees.value = 0.05; // no snow on the trees that day
    c.position.set(x, g.ground.height(x, z) + up, z);
    c.fov = 71;
    c.updateProjectionMatrix();
    c.lookAt(tx, g.ground.height(tx, tz) + 8, tz);
    c.updateMatrixWorld();
    g.play.at?.copy(c.position);
    for (let i = 0; i < 40; i++) {
      await raf();
      g.resort.update(0, c.position);
      if (!i) { g.terrain.light(g.sky, g.renderer, true); g.resort.castShadows(g.renderer, g.sky.key, c.position, true); }
      g.shutter.value = 0;
      g.frame();
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
    return `${Math.round(Math.hypot(x - tx, z - tz))} m away, snow ${g.terrain.weather.trees.value}`;
  }, x, z, up, tx, tz));
  await p.screenshot({ path: `shots/${pre}${round}_${name}.png` });
}
await b.close();
process.exit(0);
