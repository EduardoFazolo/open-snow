// What a film's frames cost, old game against new, in turns of a few frames. ALONE=1 bash tools/turn.sh node tools/replay/pace.mjs <old port> <new port> <film id> t,t
import puppeteer from '../chrome.mjs';
const [, , a, c, id, list, js = ''] = process.argv; // js: run on the old side first, to see what one part costs
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const V = {};
for (const [n, port] of Object.entries({ old: a, new: c })) {
  const p = (V[n] = await b.newPage());
  p.on('pageerror', e => console.log(n, 'ERR', String(e).slice(0, 200)));
  await p.goto(`http://localhost:${port}/?test&scale=0.77`);
  await p.waitForFunction('window.game?.ready', { timeout: 40000 });
  await p.evaluate(async id => {
    const { decodeRide } = await import('/src/replay/format.js'),
      r = decodeRide(await (await fetch(`/films/own/${id}.firn`)).arrayBuffer());
    game.ui.show('ride');
    game.play.manual = true;
    window.from = r.source.from_ ?? 0;
    game.replay.start(r);
  }, id);
}
const median = v => v.sort((x, y) => x - y)[v.length >> 1];
for (const t of list.split(',').map(Number)) {
  const ms = { old: [], new: [] };
  for (const n in V) {
    await V[n].bringToFront();
    await V[n].evaluate(async (t, js) => {
      const g = game,
        raf = () => new Promise(requestAnimationFrame),
        q = g.replay.player;
      q.paused = false;
      q.seek(Math.max(t - from, 0));
      for (let i = 0; i < 4000 && q.seeking; i++) {
        await raf();
        g.sim(1 / 60);
      }
      g.terrain.light(g.sky, g.renderer, true);
      q.paused = true;
      if (js) eval(js);
      for (let i = 0; i < 30; i++) {
        await raf();
        g.frame();
      }
    }, t, n === 'old' ? js : '');
  }
  for (let k = 0; k < 10; k++)
    for (const n in V) {
      await V[n].bringToFront();
      ms[n].push(
        ...(await V[n].evaluate(async () => {
          const o = [],
            done = () => game.renderer.backend.device.queue.onSubmittedWorkDone();
          for (let i = 0; i < 14; i++) {
            await new Promise(requestAnimationFrame);
            await done();
            const s = performance.now();
            game.frame();
            await done();
            if (i > 3) o.push(performance.now() - s);
          }
          return o;
        })),
      );
    }
  console.log(`${t} s  old ${median(ms.old).toFixed(2)} ms  new ${median(ms.new).toFixed(2)} ms`);
}
await b.close();
process.exit(0);
