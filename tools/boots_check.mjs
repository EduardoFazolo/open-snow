// Walks in the real game and measures which ear each boot reaches first and loudest, facing forward, down and turned round.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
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
    if (['error', 'warn'].includes(m.type()) && bad++ < 6) console.log(m.type(), m.text().slice(0, 300));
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
  await new Promise(r => setTimeout(r, 7000));
  console.log(
    JSON.stringify(
      await p.evaluate(async () => {
        const g = game,
          A = g.sound.audio,
          P = g.play,
          W = P.walker,
          c = A.ctx,
          split = c.createChannelSplitter(2),
          L = c.createAnalyser(),
          R = c.createAnalyser();
        L.fftSize = R.fftSize = 4096;
        L.smoothingTimeConstant = R.smoothingTimeConstant = 0;
        (A.master ?? A.active).connect(split);
        split.connect(L, 0);
        split.connect(R, 1);
        A.setVolume('music', 0);
        P.manual = true;
        P.start(-5480, 60, 0, 0);
        P.dir.set(0, 0, -1);
        P.toggleWalk();
        const l = new Float32Array(4096),
          r = new Float32Array(4096),
          out = { ctx: c.state };
        for (const [name, pitch, turn] of [
          ['forward', -0.1, 0],
          ['looking down', -1.2, 0],
          ['turned round', -0.1, Math.PI],
        ]) {
          const acc = { '-1': [], 1: [] };
          let last = performance.now(),
            waits = [];
          const end = last + 9000;
          let yaw0 = W.yaw;
          W.input.y = turn ? -1 : 1;
          while (performance.now() < end) {
            await new Promise(r => setTimeout(r, 8));
            const t = performance.now();
            W.pitch = pitch;
            W.yaw = yaw0;
            g.sim(Math.min((t - last) / 1000, 0.05));
            last = t;
            for (const e of P.steps) if (e.type === 'step') waits.push([e.side, t + 95]);
            while (waits.length && waits[0][1] < t) {
              const [side] = waits.shift();
              L.getFloatTimeDomainData(l);
              R.getFloatTimeDomainData(r);
              let a = 0,
                d = 0;
              for (let i = 0; i < 4096; i++) {
                a += l[i] * l[i];
                d += r[i] * r[i];
              }
              acc[side].push(10 * Math.log10((d + 1e-12) / (a + 1e-12)));
            }
          }
          const med = a => +a.sort((x, y) => x - y)[a.length >> 1]?.toFixed(2);
          out[name] = { leftBoot_dB: med(acc[-1]), rightBoot_dB: med(acc[1]), steps: acc[-1].length + acc[1].length };
        }
        return out;
      }),
      null,
      0,
    ).replaceAll('},"', '},\n "'),
  );
  console.log('positive = louder in the right ear');
} finally {
  await Promise.race([Promise.allSettled([b.close(), srv.close()]), new Promise(r => setTimeout(r, 3000))]);
}
console.log('console problems:', bad);
process.exit(process.exitCode ?? 0); // the dev server can hold the process open
