// What each part of the ridden snow costs, in alternating short samples inside one page, so other programs weigh on all of them alike.
//   ALONE=1 bash tools/turn.sh node tools/feel/snowcost.mjs <port> [rounds] [place]
import puppeteer from 'puppeteer-core';
const [, , port = 5317, rounds = 14, place = 'cretes'] = process.argv;
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 300000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  const r = await p.evaluate(
    async (rounds, [x, z, h]) => {
      const g = game,
        S = g.terrain.snowDay,
        raf = () => new Promise(requestAnimationFrame),
        Q = g.renderer.backend.device.queue;
      g.ui.show('ride');
      g.play.manual = true;
      g.setHour(13.9);
      g.play.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 100; i++) {
        g.sim(1 / 60);
        await raf();
        g.frame();
      }
      const looks = { plain: S.make(false), all: S.make(true) };
      const none = { apply: () => (S.tone = null), shadow: () => 1, bounce: l => l, height: () => S.film.mul(0) };
      for (const [k, f] of Object.entries(none)) {
        S[k] = f; // stands before the method of the class until it is deleted again
        looks['no ' + k] = S.make(true);
        delete S[k];
      }
      const D = Object.fromEntries(Object.keys(looks).map(k => [k, []]));
      const one = async (k, keep) => {
        S.put(looks[k]);
        const d = [];
        for (let i = 0; i < 8; i++) {
          await raf();
          const t = performance.now();
          g.frame();
          await Q.onSubmittedWorkDone();
          if (i > 1) d.push(performance.now() - t);
        }
        if (keep) D[k].push(d.sort((a, b) => a - b)[1]);
      };
      const names = Object.keys(looks);
      for (const k of names) await one(k);
      if (rounds < 1) return (S.put(looks.plain), await raf(), g.frame(), D);
      for (let r = 0; r < rounds; r++) for (const k of r % 2 ? names : [...names].reverse()) await one(k, true);
      return D;
    },
    +rounds,
    { cretes: [-4231, 331, 350], powder: [2440, 40, 200] }[place],
  );
  const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  for (const [k, d] of Object.entries(r))
    console.log(
      k.padEnd(12),
      `quietest ${Math.min(...d).toFixed(1)} ms, middle ${mid(d).toFixed(1)} ms, against all ${mid(d.map((v, i) => v - r.all[i])).toFixed(2)} ms`,
    );
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(0); // a browser that closes slowly must not hold the turn
