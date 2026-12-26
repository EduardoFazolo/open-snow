// Plays the real game in Chrome and measures what comes out of the mixer in each situation.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
await srv.listen();
const { port } = srv.httpServer.address();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=640,400'],
  defaultViewport: { width: 640, height: 400 },
});
let bad = 0;
try {
  const p = await b.newPage();
  p.on('console', m => {
    if (['error', 'warn'].includes(m.type())) {
      bad++;
      console.log(m.type(), m.text().slice(0, 300));
    }
  });
  p.on('pageerror', e => {
    bad++;
    console.log('pageerror', String(e).slice(0, 300));
  });
  await p.goto(`http://localhost:${port}/?test&scale=0.4`);
  await p.waitForFunction('window.game?.ready', { timeout: 45000 });
  await p.evaluate(() => game.ui.show('title'));
  await p.click('#go');
  await p.waitForFunction('!game.ui.sight.on'); // the view comes down to him first
  await p.waitForFunction('game.sound.audio.layers.powder && game.sound.audio.samples.soft', { timeout: 20000 });
  console.log(
    JSON.stringify(
      await p.evaluate(async () => {
        const g = game,
          A = g.sound.audio,
          P = g.play,
          R = P.rider,
          an = A.ctx.createAnalyser(),
          buf = new Float32Array((an.fftSize = 8192));
        A.master.connect(an);
        P.manual = true;
        const out = { ctx: A.ctx.state },
          base = { steer: 0, tuck: 0, brake: 0, jump: false, pitch: 0 };
        const run = async (name, sec, setup, each) => {
          Object.assign(R.input, base);
          setup?.();
          let last = performance.now(),
            sum = 0,
            n = 0,
            pk = 0;
          const end = last + sec * 1000;
          while (performance.now() < end) {
            await new Promise(r => setTimeout(r, 16));
            const t = performance.now();
            each?.();
            g.sim(Math.min((t - last) / 1000, 0.05));
            last = t;
            an.getFloatTimeDomainData(buf);
            let e = 0;
            for (const v of buf) {
              e += v * v;
              pk = Math.max(pk, Math.abs(v));
            }
            if (t > end - sec * 600) {
              sum += e / buf.length;
              n++;
            }
          }
          out[name] = { rmsDb: +(10 * Math.log10(sum / n + 1e-12)).toFixed(1), peakDb: +(20 * Math.log10(pk + 1e-9)).toFixed(1) };
        };
        const n = g.ground.normal(2440, 40, new g.THREE.Vector3()),
          h = Math.atan2(n.x, -n.z);
        await run(
          'standing',
          5,
          () => P.start(-5900, 500, 0, 0),
          () => R.vel.set(0, 0, 0),
        );
        await run('carving', 7, () => {
          P.start(2440, 40, h, 14);
          R.input.steer = 0.7;
        });
        await run('skid', 3, () => {
          P.start(2440, 40, h, 18);
          R.input.brake = 0.7;
        });
        await run('jump', 3, () => {
          P.start(2440, 40, h, 14);
          R.input.jump = true;
          setTimeout(() => {
            R.input.jump = false;
          }, 550);
        });
        await run(
          'night standing',
          4,
          () => {
            g.setHour(23);
            P.start(2440, 40, h, 0);
          },
          () => R.vel.set(0, 0, 0),
        );
        await run('paused', 2, () => {
          P.paused = true;
        });
        P.paused = false;
        return out;
      }),
      null,
      0,
    ).replaceAll('},"', '},\n "'),
  );
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
console.log('console problems:', bad);
process.exit(process.exitCode ?? 0); // the dev server can hold the process open
