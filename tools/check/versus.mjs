// Two or more versions of the game against each other, on the graphics chip's own clock, under steady load.
//   ALONE=1 bash tools/turn.sh node tools/check/versus.mjs cretes,powder,forest 5173 5210 '5210&cut=noise' ...
// Frames are drawn back to back: a chip that waits between frames slows its clock down and every number lies.
// Every sample also records how much of the chip other programs took meanwhile. Only quiet samples count for the milliseconds;
// the percentages compare neighbours in time and stand up to a busy machine much better.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , list, ...who] = process.argv;
export const SPOTS = {
  cretes: [-4231, 331, 350, 13.9],
  powder: [2440, 40, 200, 14.6],
  forest: [-4700, 900, 270, 13],
  cliff: [6000, 1500, 75, 14.5],
  thick: [-5045, -1709, 300, 13],
  village: [-5350, -150, 270, 13],
  c40a: [-3041, -1036, 248, 12.5], // steep rock from the laser points, near and wide
  c150a: [3170, 1223, 290, 13],
  rocks: [5350, 5850, 45, 12], // most stones in view on the whole map
  rocks2: [5550, 5750, 315, 13],
};
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-unsafe-webgpu',
    '--enable-webgpu-developer-features',
    '--use-angle=metal',
    '--mute-audio',
    '--window-size=1512,982',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
  ],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const mine = new Set([b.process().pid]);
const others = () => {
  // graphics time used so far by every program except this test
  for (const l of execFileSync('ps', ['-axo', 'pid=,ppid=']).toString().trim().split('\n')) {
    const [pid, up] = l.trim().split(/\s+/).map(Number);
    if (mine.has(up)) mine.add(pid);
  }
  let sum = 0;
  for (const c of execFileSync('ioreg', ['-r', '-c', 'AGXDeviceUserClient', '-l', '-w0'], { maxBuffer: 1 << 28 })
    .toString()
    .split('+-o AGXDeviceUserClient')
    .slice(1)) {
    const who = /"IOUserClientCreator" = "pid (\d+)/.exec(c);
    if (who && !mine.has(+who[1])) for (const m of c.matchAll(/"accumulatedGPUTime"=(\d+)/g)) sum += +m[1] / 1e6;
  }
  return sum;
};
const V = [];
for (const w of who) {
  const [addr, js] = w.split('!'), // 5210!game.terrain.x=1 runs a line in the page first
    [port, ...q] = addr.split('&'),
    p = await b.newPage();
  p.on('pageerror', e => console.log(w, 'ERR', String(e).slice(0, 300)));
  p.on('console', m => m.type() === 'error' && console.log(w, m.text().slice(0, 600)));
  await p.goto(`http://localhost:${port}/?test${q.some(s => s.startsWith('scale')) ? '' : '&scale=0.77'}&${q.join('&')}`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  if (js) await p.evaluate(js);
  V.push([w.length > 60 ? w.slice(0, 57) + '...' : w, p]);
}
for (const n of list.split(',')) {
  for (const [, p] of V) {
    await p.bringToFront();
    await p.evaluate(async ([x, z, h, hour]) => {
      const g = game;
      g.ui.show('ride');
      g.play.manual = true;
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      g.play.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 90; i++) {
        await new Promise(requestAnimationFrame);
        g.sim(1 / 60);
        g.frame();
      }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
    }, SPOTS[n]);
  }
  const C = V.map(() => []),
    D = V.map(() => []),
    busy = [];
  for (let r = 0; r < 14; r++) {
    const t0 = performance.now(),
      o0 = others();
    for (let k = 0; k < V.length; k++) {
      const i = r % 2 ? V.length - 1 - k : k;
      await V[i][1].bringToFront();
      const [gpu, cpu] = await V[i][1].evaluate(async () => {
        const g = game,
          A = g.renderer._animation,
          run = async n => {
            const t = performance.now();
            g.timer.begin();
            for (let i = 0; i < n; i++) {
              A.updateFrame();
              g.terrain.light(g.sky, g.renderer);
              g.frame();
            }
            const cpu = (performance.now() - t) / n;
            return [(await g.timer.end()).delta / n, cpu];
          };
        await run(6);
        return run(12);
      });
      D[i].push(gpu);
      C[i].push(cpu);
    }
    busy.push(Math.max(0, others() - o0) / (performance.now() - t0));
  }
  const quiet = busy
      .map((v, i) => [v, i])
      .filter(([v]) => v < 0.08)
      .map(([, i]) => i),
    use = quiet.length >= 4 ? quiet : busy.map((_, i) => i),
    mid = d => d.sort((a, b) => a - b)[d.length >> 1];
  console.log(
    `${n}: others used ${(mid(busy.slice()) * 100).toFixed(0)} % of the chip, ${quiet.length} of ${busy.length} samples quiet${quiet.length < 4 ? ' - TOO BUSY, trust only the percentages' : ''}`,
  );
  V.forEach(([w], i) =>
    console.log(
      '  ' + w.padEnd(34),
      `${mid(use.map(r => D[i][r])).toFixed(2)} ms, ${(mid(use.map(r => D[i][r] / D[0][r])) * 100).toFixed(0)} % of the first | processor, drawing only ${mid(use.map(r => C[i][r])).toFixed(1)} ms`,
    ),
  );
}
await b.close();
process.exit(0);
