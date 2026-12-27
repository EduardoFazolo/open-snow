// Pictures of set views. node views.mjs <prefix> <port> name,name      or any place: name=x:z:up:heading:pitch:hour
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , pre, port, list, query = '', js = ''] = process.argv; // js: run in the page first, for example 'game.terrain.snowDay.set({ tracked: 1 })'
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: +(process.env.BIG ?? 1) }, // BIG=2: as sharp as his screen
});
// ride: x z heading hour. view: v x z up heading pitch hour
const S = {
  wood9: ['v', -4700, 900, 7, 270, -5, 9.8],
  tree3: ['v', -4822, 834, 2.4, 240, 6, 13],
  piste: ['v', -4231, 331, 1.8, 300, -14, 13.5],
  trees: ['v', -4830, 830, 1.7, 240, 5, 13],
  wood: ['v', -4700, 900, 7, 270, -4, 11],
  stand: ['v', -4830, 830, 3, 200, 0, 14.5],
  fnoon: [-4700, 900, 270, 13],
  fmorn: [-4700, 900, 270, 10.2],
  cretes: [-4231, 331, 350, 13.9],
  cgold: [-4231, 331, 350, 16.2],
  powder: [2440, 40, 200, 14.6],
  meije: ['v', 6000, 1500, 30, 75, -4, 14.5],
  muzelle: ['v', -4231, 331, 25, 185, -3, 13.5],
  valley: ['v', -4231, 331, 60, 300, -9, 9.6],
  south: ['v', 2440, 40, 40, 160, -5, 15.3],
  arves: ['v', 2440, 40, 60, 20, -3, 10.5],
  sunset: ['v', -4231, 331, 40, 240, -2, 16.6],
  village: ['v', -5901, 78, 1.7, 180, 4, 12.5],
  // cliffs at 12, 40, 150 and 500 m, picked by tools/check/cliff_spots.py
  c12a: ['v', -1806, 654, 1.8, 223, 5, 12.5],
  c12b: ['v', 4653, -2669, 1.8, 216, 39, 11.0],
  c40a: ['v', -3041, -1036, 1.8, 248, 22, 12.5],
  c40b: ['v', 3241, 3367, 1.8, 209, 40, 11.0],
  c150a: ['v', 3186, 1223, 1.8, 270, 37, 15.0],
  c150b: ['v', 1250, 5009, 1.8, 162, 21, 12.5],
  c500a: ['v', 2754, 2707, 1.8, 196, 30, 12.5],
  c500b: ['v', 6668, 2463, 1.8, 324, 34, 12.5],
  f12a: ['v', 5943, -1693, 1.8, 294, 25, 14.0],
  f12b: ['v', 2918, -2686, 1.8, 202, 73, 15.0],
  f40a: ['v', -37, -1612, 1.8, 186, 24, 12.5],
  f40b: ['v', -3087, -1834, 1.8, 178, 23, 11.0],
  f150a: ['v', 5980, -776, 1.8, 275, 28, 12.5],
  f150b: ['v', 5356, 1140, 1.8, 258, 18, 15.0],
  f500a: ['v', 5505, 4087, 1.8, 296, 37, 11.0],
  f500b: ['v', 1992, 2651, 1.8, 138, 20, 15.0],
  g12a: ['v', -3059, 1467, 1.8, 191, 41, 15.0],
  g12b: ['v', 6731, -551, 1.8, 288, 28, 14.0],
  g40a: ['v', 2421, 3112, 1.8, 152, 26, 15.0],
  g40b: ['v', 2969, -346, 1.8, 237, 25, 15.0],
  g150a: ['v', 5974, 4872, 1.8, 324, 53, 14.0],
  g150b: ['v', 5287, 183, 1.8, 183, 29, 11.0],
  g500a: ['v', 2182, 2813, 1.8, 353, 31, 12.5],
  g500b: ['v', 6537, 1136, 1.8, 179, 21, 14.0],
  shards: ['v', -8093, -2531, 1.7, 301, -8, 12], // rock patches among trees without a laser shape: black shards stood here once
  square: ['v', 3171, 1222, 2.2, 292, 6, 13], // a lone bare block with ruler-straight sides stood here once
  h12a: ['v', 3049, 1700, 1.8, 196, -22, 12.5],
  h12b: ['v', 2977, -1209, 1.8, 289, 52, 15.0],
  h40a: ['v', 1887, -1447, 1.8, 230, 31, 15.0],
  h40b: ['v', 2940, -698, 1.8, 277, 29, 12.5],
  h150a: ['v', 5286, 1400, 1.8, 324, 27, 12.5],
  h150b: ['v', 1693, 5940, 1.8, 216, 44, 14.0],
  h500a: ['v', 4878, 4451, 1.8, 150, 8, 11.0],
  h500b: ['v', 5802, -2491, 1.8, 95, 26, 12.5],
  night: ['v', -5901, 78, 1.7, 180, 4, 21],
};
for (const a of list.split(',')) if (a.includes('=')) S[a.split('=')[0]] = ['v', ...a.split('=')[1].split(':').map(Number)];
const p = await b.newPage();
p.on('console', m => {
  if (m.type() === 'error') {
    console.log(m.text().slice(0, 900));
    setTimeout(() => process.exit(1), 700);
  }
});
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 700));
  process.exit(1);
});
await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 40000 }).catch(e => {
  console.log('never ready');
  process.exit(1);
});
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
if (js) await p.evaluate(js);
for (const n of list.split(',').map(a => a.split('=')[0])) {
  await p.evaluate(async s => {
    const g = game,
      P = g.play,
      R = P.rider,
      raf = () => new Promise(requestAnimationFrame),
      view = s[0] === 'v',
      [x, z] = view ? s.slice(1) : s;
    g.ui.show('ride');
    P.manual = true;
    g.setHour(s.at(-1));
    g.terrain.light(g.sky, g.renderer, true);
    P.start(x, z, ((view ? s[4] : s[2]) * Math.PI) / 180, view ? 0 : 9);
    P.figure.root.visible = !view;
    for (const k of ['spray']) g[k].mesh.visible = !view;
    for (let i = 0; i < (view ? 26 : 250); i++) {
      if (view) {
        const a = (s[4] * Math.PI) / 180,
          e = (s[5] * Math.PI) / 180,
          y = g.ground.height(x, z) + s[3];
        P.paused = true;
        P.at.set(x, y, z);
        g.cam.position.set(x, y, z);
        g.cam.fov = 55;
        g.cam.updateProjectionMatrix();
        g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e));
        g.cam.updateMatrixWorld();
        g.resort.update(0, g.cam.position);
      } else {
        P.paused = false;
        R.input.tuck = 1;
        R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.sin(((i / 60) * 2 * Math.PI) / 3.4)));
        g.sim(1 / 60);
      }
      if (view || i > 205) {
        await raf();
        g.frame();
      }
    }
    await g.renderer.backend.device.queue.onSubmittedWorkDone();
  }, S[n]);
  await p.screenshot({ path: `shots/${pre}_${n}.png` });
}
await b.close();
process.exit(0);
