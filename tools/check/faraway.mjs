// Is every cloud there from far away, or does it only turn up as one flies towards it? Every sky from the air (high above, level with the clouds, in the valleys): once as it is, once with twenty times the strides. Both must be the same picture.
// bash tools/turn.sh node tools/check/faraway.mjs <port> [skies] [prefix for pictures]. MOUNTAIN=zermatt. The skies of before lost whole banks on far peaks this way: their looks used up their strides in thin air.
import { writeFileSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port, skies = 'heaps,deck', prefix] = process.argv,
  places = [[-2500, 4200, 3900, 123, 0], [2000, 6500, 2700, 175, 0.02], [0, 0, 6500, 200, -0.25], [-12000, -8000, 4200, 130, 0]], // x, z, height, heading, up
  b = await puppeteer.launch({ headless: true, protocolTimeout: 300000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1200, height: 675, deviceScaleFactor: 1 } }),
  p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
let bad = 0;
try {
  await p.goto(`http://localhost:${port}/sky.html?test&hour=12.3${process.env.MOUNTAIN ? '&mountain=' + process.env.MOUNTAIN : ''}`);
  await p.waitForFunction('window.game?.ready && window.game.fly', { timeout: 60000 });
  await p.evaluate(() => {
    const c = game.clouds, draw = c.draw; let t = performance.now(); // prettier-ignore
    c.draw = function (...a) { t += 1000 / 30; performance.now = () => t; try { return draw.apply(this, a); } finally { delete performance.now; } }; // every picture a look: else the first of the two is not finished yet // prettier-ignore
  });
  for (const s of skies.split(',')) {
    const r = await p.evaluate(async (sky, places) => {
        const g = game, a = g.fly, c = g.clouds, usual = (c.usual ??= c.steps), W = 1200, H = 675, out = [],
          k = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }),
          go = async n => { for (let i = 0, ok = 0; i < 500 && ok < n; i++) { await new Promise(requestAnimationFrame); c.time = 100; g.sim(1 / 60); g.frame(); if (c.seen >= 1 && !c.todo.length && !(c.hurry > 0)) ok++; } };
        document.getElementById('fly').style.display = 'none';
        a.steady = () => (a.v = [0, 0, 0]);
        c.wind = [0, 0];
        a.choose(sky);
        for (const [x, z, y, h, up] of places) {
          a.place(x, y, z, (h * Math.PI) / 180, up);
          await go(12);
          g.terrain.light(g.sky, g.renderer, true);
          const pics = [];
          for (const steps of [usual, usual * 20]) {
            c.steps = steps;
            await go(26);
            k.drawImage(g.renderer.domElement, 0, 0, W, H);
            pics.push(k.getImageData(0, 0, W, H).data);
          }
          c.steps = usual;
          let worst = 0; // squares of 25 points: grain does not count, missing cloud does
          for (let j = 0; j < H; j += 25) for (let i = 0; i < W; i += 25) {
            let d = 0;
            for (let q = 0; q < 625; q++) { const o = ((j + ((q / 25) | 0)) * W + i + (q % 25)) * 4 + 1; d += pics[0][o] - pics[1][o]; }
            worst = Math.max(worst, Math.abs(d / 625));
          }
          out.push(+worst.toFixed(1));
        }
        return out;
      }, s, places);
    const wrong = r.some(v => v > 10);
    bad += wrong;
    console.log(s.padEnd(10), 'worst square at each place', r.join('  '), wrong ? '  CLOUDS ARE MISSING FAR OFF' : '  ok');
    if (prefix) writeFileSync(`shots/${prefix}_${s}.png`, await p.screenshot());
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]);
}
console.log(bad ? 'NOT ok' : 'far clouds ok');
process.exit(bad ? 1 : 0);
