// Two or more versions of the game against each other, on the graphics chip's own clock, under steady load.
//   ALONE=1 bash tools/turn.sh node tools/check/versus.mjs cretes,powder,forest 5173 5210 '5210&cut=noise' ...
// Frames are drawn back to back: a chip that waits between frames slows its clock down and every number lies.
// Every sample also records how much of the chip other programs took meanwhile. Only quiet samples count for the milliseconds;
// the percentages compare neighbours in time and stand up to a busy machine much better. The order runs forwards, then backwards, and starts
// with another version each time, because the place in the row counts. Two such rounds make one pair, the pair gives one ratio, and +- is the standard error over all pairs. Check it now and then with live against itself.
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , list, ...who] = process.argv;
export const SPOTS = {
  cretes: [-4231, 331, 350, 13.9],
  powder: [2440, 40, 200, 14.6],
  turn: [2440, 40, 200, 14.6, 342], // the middle of a hard turn in deep snow, the same thrown snow in every version. '5210!window.bare=/./' draws it without any, /spray|shade/ without those
  stop: [-4231, 331, 350, 13.9, 105, t => (t < 1 ? { tuck: 1, brake: 0, steer: 0 } : { tuck: 0, brake: 1, steer: 0.5 })], // the middle of a hard stop on a run, seeded as well
  carve: [-4231, 331, 350, 13.9, 250, t => ({ tuck: 1, brake: 0, steer: Math.max(-1, Math.min(1, 1.5 * Math.sin((t * 2 * Math.PI) / 3.4))) })], // the middle of an ordinary carve on a run, seeded as well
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
const V = [],
  ROUNDS = 24;
const sample = async i => {
  await V[i][1].bringToFront();
  return V[i][1].evaluate(async () => {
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
};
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
    await p.evaluate(async ([x, z, h, hour, turning, keys]) => {
      const g = game;
      g.ui.show('ride');
      g.play.manual = true;
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      keys &&= (0, eval)(keys);
      g.play.start(x, z, (h * Math.PI) / 180, keys ? 15 : 9);
      const dice = Math.random;
      let seed = 7;
      if (turning) Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      g.powder?.clear();
      for (let i = 0; i < (turning ?? 90); i++) {
        if (keys) Object.assign(g.play.rider.input, keys(i / 60));
        else if (turning) Object.assign(g.play.rider.input, { tuck: 1, brake: 0, steer: Math.max(-1, Math.min(1, 1.3 * Math.sin(i / 32))) });
        if (i > (turning ?? 90) - 91) await new Promise(requestAnimationFrame);
        g.sim(1 / 60);
        if (i > (turning ?? 90) - 91) g.frame();
      }
      Math.random = dice;
      if (window.bare)
        for (const [n, m] of Object.entries({ powder: g.powder.mesh, shade: g.powder.shade, glass: g.powder.glass, spray: g.spray.mesh }))
          if (m && window.bare.test(n)) m.visible = false;
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
    }, SPOTS[n].map(String).map((v, i) => (i < 5 ? +v : v)));
  }
  const C = V.map(() => []),
    D = V.map(() => []),
    busy = [];
  let last = -1;
  for (let r = 0; r < ROUNDS; r++) {
    const t0 = performance.now(),
      o0 = others();
    for (let k = 0; k < V.length; k++) {
      const i = ((r % 2 ? V.length - 1 - k : k) + (r >> 1)) % V.length; // every pair starts with another one: the place in the row alone is worth up to 7 %
      if (i === last) await sample((i + 1) % V.length); // never the same one twice in a row: the second time it starts warm and looks 7 % faster
      const [gpu, cpu] = await sample((last = i));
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
    mid = d => (d.sort((a, b) => a - b), (d[(d.length - 1) >> 1] + d[d.length >> 1]) / 2),
    calm = new Set(use),
    both = busy.map((_, i) => i).filter(i => !(i % 2) && calm.has(i) && calm.has(i + 1)),
    pairs = both.length >= 4 ? both : busy.map((_, i) => i).filter(i => !(i % 2)),
    against = i => {
      const l = pairs.map(r => (Math.log(D[i][r] / D[0][r]) + Math.log(D[i][r + 1] / D[0][r + 1])) / 2).sort((a, b) => a - b), cut = Math.floor(l.length / 5), k = l.slice(cut, l.length - cut), // the wildest fifth at either end does not count
        m = k.reduce((a, b) => a + b, 0) / k.length, off = Math.sqrt(k.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(k.length - 1, 1) / k.length);
      return `${(Math.exp(m) * 100).toFixed(1)} % of the first (+- ${(off * 100).toFixed(1)}, ${pairs.length} pairs)`;
    };
  console.log(
    `${n}: others used ${(mid(busy.slice()) * 100).toFixed(0)} % of the chip, ${quiet.length} of ${busy.length} samples quiet${quiet.length < 4 ? ' - TOO BUSY, trust only the percentages' : ''}`,
  );
  V.forEach(([w], i) =>
    console.log(
      '  ' + w.padEnd(34),
      `${mid(use.map(r => D[i][r])).toFixed(2)} ms, ${against(i)} | processor, drawing only ${mid(use.map(r => C[i][r])).toFixed(1)} ms`,
    ),
  );
}
await b.close();
process.exit(0);
