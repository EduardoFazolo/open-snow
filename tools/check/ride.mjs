import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
let bad = 0;
p.on('pageerror', e => {
  bad++;
  console.log('ERR', String(e).slice(0, 300));
});
p.on('console', m => m.type() === 'error' && (bad++, console.log(m.text().slice(0, 300))));
const wait = ms => new Promise(r => setTimeout(r, ms));
await p.goto(`http://localhost:${process.argv[2] ?? 5199}/?at=2440,40,200&hour=14.6`);
await p.waitForFunction('window.game?.ready', { timeout: 25000 });
await p.click('#go');
await p.waitForFunction('!game.ui.sight.on'); // the view comes down to him first
await p.evaluate(() => {
  const r = game.play.rider;
  window.L = { crash: 0, flip: 0, airs: 0, top: 0, slow: 0, n: 0, dt: [], ang: 0 };
  r.onCrash = () => L.crash++;
  let was = true,
    last = performance.now(),
    f = game.cam.quaternion.clone();
  (function tick(t) {
    L.dt.push(t - last);
    last = t;
    L.flip = Math.max(L.flip, Math.abs(r.flip));
    if (was && !r.grounded) L.airs++;
    was = r.grounded;
    const v = r.vel.length() * 3.6;
    L.top = Math.max(L.top, v);
    if (v < 6) L.slow++;
    L.n++;
    requestAnimationFrame(tick);
  })(last);
});
const say = async n =>
  console.log(
    n.padEnd(22),
    await p.evaluate(() => {
      const d = L.dt
          .splice(0)
          .slice(3)
          .sort((a, b) => a - b),
        r = game.play.rider;
      const o = `${(r.vel.length() * 3.6).toFixed()} km/h, top ${L.top.toFixed()}, airs ${L.airs}, crashes ${L.crash}, most flip ${L.flip.toFixed(2)}, below 6 km/h ${((100 * L.slow) / L.n).toFixed()}%, typical frame ${d[d.length >> 1]?.toFixed(1)} ms, 1 in 50 ${d[Math.floor(d.length * 0.98)]?.toFixed(1)} ms`;
      Object.assign(L, { crash: 0, flip: 0, airs: 0, top: 0, slow: 0, n: 0 });
      return o;
    }),
  );
await p.keyboard.down('w');
for (let i = 0; i < 5; i++) {
  const k = i % 2 ? 'a' : 'd';
  await p.keyboard.down(k);
  await wait(1100);
  await p.keyboard.up(k);
  await wait(250);
}
await say('W + turns');
await p.keyboard.down('Space');
await wait(600);
await p.keyboard.up('Space');
await wait(450);
await p.screenshot({ path: 'shots/live_jump.jpg', type: 'jpeg', quality: 88 });
await wait(1800);
await say('jump, W still held');
await p.keyboard.press('v');
await wait(2500);
await p.screenshot({ path: 'shots/live_first.jpg', type: 'jpeg', quality: 88 });
await say('first person');
await p.keyboard.press('v');
await p.keyboard.up('w');
await p.keyboard.down('s');
await wait(4000);
await p.keyboard.up('s');
await say('brake');
await p.evaluate(() => game.play.start(-3966, 831, 5.2, 0));
await wait(300);
await p.keyboard.press('x');
await wait(300);
await p.keyboard.down('w');
await wait(2200);
await p.screenshot({ path: 'shots/live_walk.jpg', type: 'jpeg', quality: 88 });
await p.keyboard.up('w');
console.log('walking:', await p.evaluate(() => game.play.walking));
await p.keyboard.press('x');
await wait(300);
console.log(
  'lift:',
  await p.evaluate(async () => {
    const P = game.play,
      l = game.resort.data.lifts.find(l => l.ride);
    P.start(l.pts[0][0] + 4, l.pts[0][2] + 4, 0, 0);
    await new Promise(r => setTimeout(r, 300));
    P.toggleLift();
    await new Promise(r => setTimeout(r, 1500));
    return l.name + ' riding ' + !!P.ride;
  }),
);
console.log('problems:', bad);
setTimeout(() => process.exit(0), 800);
await b.close();
process.exit(0);
