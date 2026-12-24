// What the riding costs, frame by frame, and where it stutters. Alone on the machine: ALONE=1 bash tools/turn.sh node tools/feel/cost.mjs <port> [place]
import puppeteer from 'puppeteer-core';
const [, , port = 5317, only] = process.argv;
const PLACES = {
  open: [2440, 40, 200, 14.6, {}],
  brake: [2440, 40, 200, 14.6, { brake: 60 }],
  crash: [2440, 40, 200, 14.6, { crash: 60 }],
  forest: [-4700, 900, 270, 13, {}],
};
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: [
    '--enable-unsafe-webgpu',
    '--use-angle=metal',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1512,982',
  ],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
await p.goto(`http://localhost:${port}/?test&scale=0.77`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.evaluate(() => {
  window.dispatchEvent(new Event('open-snow-start')); // sound on, as in play
  const g = game;
  window.T = {};
  const wrap = (o, k, n) => {
    const f = o[k].bind(o);
    o[k] = (...a) => {
      const t = performance.now(),
        r = f(...a);
      T[n] = (T[n] ?? 0) + performance.now() - t;
      return r;
    };
  };
  wrap(g.play, 'update', 'ride+body');
  wrap(g.sound, 'update', 'sound');
  wrap(g.spray, 'update', 'spray');
  wrap(g.spray, 'burst', 'burst');
  wrap(g.play.chase, 'update', 'camera');
  wrap(g.play.figure, 'update', 'body');
  wrap(g.resort.forest, 'touch', 'boughs');
});
await new Promise(r => setTimeout(r, 1500));
for (const [n, [x, z, h, hour, act]] of Object.entries(PLACES)) {
  if (only && only !== n) continue;
  const r = await p.evaluate(
    async ([x, z, h, hour, act]) => {
      const g = game,
        P = g.play,
        r = P.rider,
        Q = g.renderer.backend.device.queue,
        F = [];
      g.ui.show('ride');
      P.manual = true;
      g.setHour(hour);
      P.start(x, z, (h * Math.PI) / 180, act.brake || act.crash ? 24 : 10);
      for (let i = 0; i < 260; i++) {
        await new Promise(requestAnimationFrame);
        Object.assign(r.input, {
          tuck: act.brake && i > act.brake ? 0 : 1,
          brake: act.brake && i > act.brake ? 1 : 0,
          steer: act.brake || act.crash ? 0 : Math.sin(i / 25),
          jump: false,
          pitch: 0,
        });
        if (i === act.crash) r.fall('landing', r.vel.length());
        T = {};
        const t = performance.now();
        g.sim(1 / 60);
        const s = performance.now();
        g.frame();
        const c = performance.now();
        await Q.onSubmittedWorkDone();
        F.push({ i, all: performance.now() - t, sim: s - t, draw: c - s, gpu: performance.now() - c, ...T });
      }
      return F;
    },
    [x, z, h, hour, act],
  );
  const live = r.slice(20),
    q = (k, f) =>
      live
        .map(e => e[k] ?? 0)
        .sort((a, b) => a - b)
        [Math.floor(live.length * f)].toFixed(2);
  console.log(
    `\n${n}: whole frame middle ${q('all', 0.5)} ms, 1 in 50 ${q('all', 0.98)}, worst ${q('all', 0.999)}   processor ${q('sim', 0.5)} + ${q('draw', 0.5)}, graphics ${q('gpu', 0.5)}`,
  );
  console.log(
    '  ' +
      ['ride+body', 'body', 'camera', 'boughs', 'spray', 'burst', 'sound']
        .map(k => `${k} ${q(k, 0.5)} (worst ${q(k, 0.999)})`)
        .join(', '),
  );
  const bad = r.filter(e => e.all > 2.2 * +q('all', 0.5)).slice(0, 8);
  for (const e of bad)
    console.log(
      `  slow frame ${e.i}: ${e.all.toFixed(1)} ms   ` +
        Object.entries(e)
          .filter(([k, v]) => !['i', 'all'].includes(k) && v > 1)
          .map(([k, v]) => `${k} ${v.toFixed(1)}`)
          .join(', '),
    );
}
await b.close();
process.exit(0);
