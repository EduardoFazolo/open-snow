// Snow in the real game, always from the same seats: riding (from behind and through his own eyes) and standing beside the run.
//   bash tools/turn.sh node tools/feel/snow.mjs <port> <prefix> <place,place|all> [hour,hour] [clear|misty] ['js run first']
// place@hour gives one place its own hour. `set` is the fixed set that snow and light are judged on, `fresh` the places nothing was tuned on.
// tools/feel/contrast.py then says how strong the forms are at each size, beside the reference film.
// A place may also be written as x:z:heading:speed[:first] or, standing still, x:z:heading:pitch:up:still
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , port = 5317, pre = 'snow', list = 'all', hours = '13.9', days = 'clear', js = ''] = process.argv;
mkdirSync('shots/snow', { recursive: true });
// run: named run, metres down it, seconds ridden before the picture. at: x, z, heading, speed. see: x, z, heading, pitch, eye height (over 100: above the sea)
export const PLACES = {
  start1: { run: 'Petites Crêtes', skip: 60, s: 4, first: true }, // a reference picture was taken here
  start3: { run: 'Petites Crêtes', skip: 60, s: 4 },
  cretes: { at: [-4231, 331, 350, 9], s: 4 },
  bank: { see: [-4231, 331, 40, 6, 1.75] },
  floor: { see: [-4231, 331, 330, -28, 1.7] },
  powder: { at: [2440, 40, 200, 9], s: 4 },
  deep: { see: [2440, 40, 215, -14, 1.7] },
  quiet: { run: 'Vallons du Diable', skip: 300, s: 4 },
  // not tuned on
  u1: { run: 'Signal', skip: 200, s: 4 },
  u2: { run: 'La Roux', skip: 700, s: 4, first: true },
  u3: { see: [-1806, 654, 120, -6, 1.7] },
  village: { see: [-5360, 76, 270, -12, 1.7] }, // the run above the village
  evening: { see: [-5360, 76, 235, -12, 1.7] }, // the same spot towards the low sun
  down: { see: [-4231, 331, 330, -14, 1.7] },
  chair: { see: [-4597.8, -460.5, 153.7, 0, 2151.6] }, // the first second of the reference film: the picture the snow is judged by
  u4: { see: [2900, 900, 150, -10, 1.7] },
  u5: { see: [-3300, -700, 60, -10, 1.7] },
};
const SETS = {
  set: 'chair@13.8,village@8.08,evening@15.6,down@10,down@13.9,down@16,deep@13.9,deep@9.2',
  fresh: 'u3@9.5,u3@14.5,u4@11,u4@15.8,u5@8.8,u5@13',
};
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 300000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 500)));
  p.on('console', m => {
    if (m.type() !== 'error') return;
    console.log(m.text().slice(0, 1200));
    if (/parsing WGSL|line \d+:\d+/.test(m.text())) (console.log('STOPPED: a shader does not compile'), b.process().kill(), process.exit(1));
  });
  await p.evaluateOnNewDocument(() => {
    window.WebSocket = class {
      addEventListener() {}
      close() {}
      send() {}
    };
  });
  await p.goto(`http://localhost:${port}/?test&scale=0.85&day=${days.split(',')[0]}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  // several looks in one go: 'first script || second script', pictures get 1, 2 ... behind the prefix
  for (const [turn, script] of js.split('||').entries()) for (const day of days.split(','))
    for (const spot of list === 'all' ? Object.keys(PLACES) : (SETS[list] ?? list).split(',')) {
      const [n, own] = spot.split('@');
      const q = n.includes(':') ? n.split(':') : null;
      const place = q
        ? q[5] === 'still'
          ? { see: q.slice(0, 5).map(Number) }
          : { at: q.slice(0, 4).map(Number), s: 4, first: q[4] === 'first' }
        : PLACES[n];
      await p.evaluate(day => game.weather.choose(day), day);
      if (script) await p.evaluate(script);
      for (const hour of (own ?? hours).split(',').map(Number)) {
        const said = await p.evaluate(
          async (s, hour, day) => {
            const g = game,
              P = g.play,
              R = P.rider,
              raf = () => new Promise(requestAnimationFrame);
            g.ui.show('ride');
            P.manual = true;
            g.setHour(hour);
            g.terrain.light(g.sky, g.renderer, true);
            if (!!P.first !== !!s.first) P.toggleView();
            let [x, z, a, v] = s.at ?? s.see ?? [];
            let way = null;
            if (s.run) {
              const len = q => q.reduce((n, e, i) => (i ? n + Math.hypot(e[0] - q[i - 1][0], e[1] - q[i - 1][1]) : 0), 0),
                all = g.resort.data.pistes
                  .filter(e => e.name?.includes(s.run) && e.kind === 'downhill')
                  .sort((a, b) => len(b.pts) - len(a.pts));
              if (!all.length) return `no run ${s.run}`;
              way = all[0].pts.map(e => e.slice());
              for (let d = 0; way.length > 3; way.shift()) {
                const l = Math.hypot(way[1][0] - way[0][0], way[1][1] - way[0][1]);
                if (d + l > s.skip) {
                  const t = (s.skip - d) / l;
                  way[0] = way[0].map((e, i) => e + (way[1][i] - e) * t);
                  break;
                }
                d += l;
              }
              [x, z] = way[0];
              a = (Math.atan2(way[1][0] - x, -(way[1][1] - z)) * 180) / Math.PI;
              v = 9;
            }
            P.start(x, z, (a * Math.PI) / 180, s.see ? 0 : v);
            P.figure.root.visible = !s.see;
            g.spray.mesh.visible = !s.see;
            const still = s.see && [x, s.see[4] > 100 ? s.see[4] : g.ground.height(x, z) + s.see[4], z],
              e = s.see && (s.see[3] * Math.PI) / 180,
              h = (a * Math.PI) / 180,
              frames = s.see ? 26 : Math.round(s.s * 60);
            for (let i = 0; i < frames; i++) {
              if (s.see) {
                P.paused = true;
                P.at.set(...still);
                g.cam.position.set(...still);
                g.cam.fov = 71;
                g.cam.updateProjectionMatrix();
                g.cam.lookAt(still[0] + Math.sin(h) * Math.cos(e), still[1] + Math.sin(e), still[2] - Math.cos(h) * Math.cos(e));
                g.cam.updateMatrixWorld();
                g.resort.update(0, g.cam.position);
                if (!i) g.setHour(hour); // only now, on the spot, or the picture keeps the brightness of the place before
              } else {
                P.paused = false;
                Object.assign(R.input, { steer: 0, tuck: 1, brake: 0 });
                if (way) {
                  while (way.length > 2 && Math.hypot(way[0][0] - R.pos.x, way[0][1] - R.pos.z) < 14) way.shift();
                  const w = Math.atan2(way[0][0] - R.pos.x, -(way[0][1] - R.pos.z)) + 0.25 * Math.sin(i / 34) - R.heading;
                  R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.atan2(Math.sin(w), Math.cos(w))));
                } else R.input.steer = Math.max(-1, Math.min(1, 1.3 * Math.sin(i / 32)));
                g.sim(1 / 60);
              }
              if (s.see || i > frames - 40) {
                await raf();
                g.frame();
              }
            }
            await g.renderer.backend.device.queue.onSubmittedWorkDone();
            return `${R.pos.x.toFixed()},${R.pos.z.toFixed()} ${(R.vel.length() * 3.6).toFixed()} km/h`;
          },
          place,
          hour,
          day,
        );
        const f = `shots/snow/${pre}${turn || ''}_${n.replace(/:/g, '_')}_${hour}${day === 'clear' ? '' : '_' + day}.png`;
        await p.screenshot({ path: f });
        console.log(f, said);
      }
    }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(0); // a browser that closes slowly must not hold the turn
