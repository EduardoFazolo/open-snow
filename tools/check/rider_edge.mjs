// Is the rider drawn cleanly while moving? Rides, takes pictures of him in motion, then freezes that very pose until it is fully smooth and compares.
//   bash tools/turn.sh node tools/check/rider_edge.mjs <port,port> <prefix> [cretes,powder,fall] [scale]
// Real screen size (1512 x 982 at 1.5). Prints how many of his pixels in motion are stray: darker or lighter by 12 levels than anything within a pixel of that
// spot in the frozen picture. Softness does not count, steps and lone dots do. And how much fine detail he has. Writes shots/<prefix>_<port>_<place>.png: him in the 1st, 5th and 20th picture of the ride, and frozen.
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , ports, pre, list = 'cretes,powder,fall', scale = '0.77'] = process.argv;
const S = { cretes: [-4231, 331, 350, 13.9], powder: [2440, 40, 200, 14.6], fall: [-4231, 331, 350, 13] };
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
for (const port of ports.split(',')) {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  await p.goto(`http://localhost:${port}/?test&scale=${scale}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  for (const n of list.split(',')) {
    const r = await p.evaluate(
      async (n, [x, z, h, hour]) => {
        const g = game,
          P = g.play,
          R = P.rider,
          raf = () => new Promise(requestAnimationFrame),
          size = 420,
          c = new OffscreenCanvas(size, size),
          k = c.getContext('2d', { willReadFrequently: true }),
          all = new OffscreenCanvas(size * 4, size),
          a = all.getContext('2d'),
          at = () => {
            const v = P.figure.root.position.clone().project(g.cam),
              e = g.renderer.domElement;
            return [Math.round((v.x * 0.5 + 0.5) * e.width - size / 2), Math.round((0.5 - v.y * 0.5) * e.height - size / 2)];
          },
          grab = ([l, t]) => {
            k.clearRect(0, 0, size, size);
            k.drawImage(g.renderer.domElement, -l, -t);
            return k.getImageData(0, 0, size, size);
          },
          frozen = async (o, q = 40) => {
            for (let i = 0; i < q; i++) {
              await raf();
              g.frame();
            }
            return grab(o);
          };
        g.ui.show('ride');
        document.querySelector('#ui')?.style.setProperty('opacity', '0');
        P.manual = true;
        g.setHour(hour);
        g.terrain.light(g.sky, g.renderer, true);
        P.start(x, z, (h * Math.PI) / 180, 9);
        let i = 0;
        const step = () => {
          R.input.tuck = 1;
          R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.sin(((i++ / 60) * 2 * Math.PI) / 3.4)));
          g.sim(1 / 60);
        };
        while (i < 180) step();
        if (n === 'fall') {
          const vel = R.vel.clone();
          R.onFall ? R.onFall({ cause: 'edge', vel }) : P.figure.fall({ cause: 'edge', vel });
          for (let q = 0; q < 12; q++) step();
        }
        const middle = [],
          worst = [],
          Y = (d, o) => d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11;
        let speed = 0;
        for (let round = 0; round < 5; round++) {
          let m, o;
          for (let q = 1; q <= 20; q++) {
            step();
            await raf();
            g.frame();
            o = at();
            if (q === 1 || q === 5 || q === 20) m = grab(o);
            const place = [1, 5, 20].indexOf(q);
            if (!round && place >= 0) a.putImageData(m, place * size, 0);
          }
          speed += R.vel.length() / 5;
          const s = await frozen(o);
          if (!round) a.putImageData(s, 3 * size, 0);
          // his own pixels: where the frozen picture changes when he is taken away
          P.figure.root.visible = false;
          const none = await frozen(o, 24);
          P.figure.root.visible = true;
          await frozen(o, 8);
          const d = [];
          let moving = 0,
            still = 0;
          for (let y = 2; y < size - 2; y++)
            for (let x = 2; x < size - 2; x++) {
              const q = (y * size + x) * 4;
              let his = false;
              for (const w of [0, -8, 8, -8 * size, 8 * size]) his ||= Math.abs(Y(s.data, q + w) - Y(none.data, q + w)) > 12;
              if (!his || Math.abs(Y(s.data, q) - Y(none.data, q)) < 12) continue;
              let low = 255,
                high = 0;
              for (let v = -1; v < 2; v++)
                for (let u = -1; u < 2; u++) {
                  const l = Y(s.data, q + (v * size + u) * 4);
                  low = Math.min(low, l);
                  high = Math.max(high, l);
                }
              const l = Y(m.data, q),
                fine = t => Math.abs(Y(t, q) * 4 - Y(t, q - 4) - Y(t, q + 4) - Y(t, q - size * 4) - Y(t, q + size * 4));
              d.push(l < low - 12 || l > high + 12 ? 1 : 0);
              moving += fine(m.data);
              still += fine(s.data);
            }
          middle.push((d.reduce((a, b) => a + b, 0) / d.length) * 100);
          worst.push((moving / still) * 100);
        }
        const u = new Uint8Array(await (await all.convertToBlob()).arrayBuffer());
        let t = '';
        for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192));
        return { middle, worst, speed, png: btoa(t) };
      },
      n,
      S[n],
    );
    writeFileSync(`shots/${pre}_${port}_${n}.png`, Buffer.from(r.png, 'base64'));
    const f = l => l.map(v => v.toFixed(1)).join(' ');
    const mean = l => (l.reduce((a, b) => a + b, 0) / l.length).toFixed(1);
    console.log(`${port} ${n.padEnd(7)} ${r.speed.toFixed(0)} m/s  stray pixels ${mean(r.middle)} % (${f(r.middle)})   fine detail ${mean(r.worst)} % of the frozen picture (over 100: grain)`);
  }
  await p.close();
}
await b.close();
process.exit(0);
