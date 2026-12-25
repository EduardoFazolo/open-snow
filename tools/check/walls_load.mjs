// Do the rock walls arrive in time? Flies past a cliff in real time and tells how near a wall that is still missing ever was.
// node walls_load.mjs <port> [x0:z0:x1:z1] [metres a second]      default: past the cliff of c40a at 28 m/s
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , port, way = '-3400:-1020:-2850:-1020', speed = '28'] = process.argv;
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const p = await b.newPage();
p.on('pageerror', e => {
  console.log('ERR', String(e.stack ?? e).slice(0, 700));
  process.exit(1);
});
let asked = 0,
  bytes = 0;
p.on('response', r => {
  if (!/walls\d+\.bin/.test(r.url())) return;
  asked++;
  bytes += +(r.headers()['content-length'] ?? 0);
  if (r.status() === 200) console.log('not a piece but the whole file');
});
await p.goto(`http://localhost:${port}/?test&scale=0.85`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
const out = await p.evaluate(
  async (way, speed) => {
    const g = game,
      P = g.play,
      W = g.terrain.walls,
      raf = () => new Promise(requestAnimationFrame),
      [x0, z0, x1, z1] = way.split(':').map(Number),
      long = Math.hypot(x1 - x0, z1 - z0);
    if (!W) return 'no walls in this game';
    g.ui.show('ride');
    P.manual = true;
    P.start(x0, z0, 0, 0);
    P.paused = true;
    P.figure.root.visible = false;
    const put = m => {
      const x = x0 + ((x1 - x0) * m) / long,
        z = z0 + ((z1 - z0) * m) / long,
        y = g.ground.height(x, z) + 8;
      P.at.set(x, y, z);
      g.cam.position.set(x, y, z);
      g.cam.lookAt(x + (x1 - x0), y, z + (z1 - z0));
      g.cam.updateMatrixWorld();
      g.resort.update(0, g.cam.position);
    };
    const t0 = performance.now();
    let start = 0; // how long until everything round the first place stands
    for (let i = 0; i < 600; i++) {
      put(0);
      await raf();
      g.frame();
      if (i > 3 && !W.waiting) break;
      start = performance.now() - t0;
    }
    const ride = performance.now(),
      list = [];
    let last = ride;
    for (;;) {
      const m = ((performance.now() - ride) / 1000) * speed;
      if (m > long) break;
      put(m);
      await raf();
      const a = performance.now();
      g.frame();
      const now = performance.now();
      list.push({ m, gap: W.gap ?? Infinity, waiting: W.waiting, sent: W.sent, work: now - a, whole: now - last });
      last = now;
    }
    const col = (k, few = list) => few.map(f => f[k]).sort((a, b) => a - b),
      busy = list.filter((f, i) => f.sent || list[i - 1]?.sent), // the frame a wall goes to the chip, and the one after
      calm = list.filter(f => !busy.includes(f)),
      at = (a, q) => +a[Math.floor((a.length - 1) * q)].toFixed(1);
    return {
      frames: list.length,
      firstPlaceMs: Math.round(start),
      nearestMissingWallM: Math.round(Math.min(...list.map(f => f.gap))),
      framesWithAWallMissingWithin180: list.filter(f => f.waiting).length,
      ...Object.fromEntries(
        Object.entries({ withWallsArriving: busy, otherwise: calm }).map(([n, few]) => [
          n,
          few.length && { frames: few.length, workMs: [0.5, 0.9, 1].map(q => at(col('work', few), q)), frameMs: [0.5, 0.9, 1].map(q => at(col('whole', few), q)) },
        ]),
      ), // middle, slowest tenth, worst
    };
  },
  way,
  +speed,
);
console.log(JSON.stringify(out, null, 1), `\nasked for ${asked} pieces, ${(bytes / 1e6).toFixed(1)} MB`);
await b.close();
process.exit(0);
