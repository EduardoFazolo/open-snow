// How much of the picture is lost while moving. Rides, takes a frame in motion, freezes exactly that view until it is fully sharp, compares, rides on.
//   bash tools/turn.sh node tools/check/motion.mjs <port> <prefix> [fnoon,cretes,wood] ['&query'] ['js to run first']
// Prints for the far part of the picture: fault (0 = same as standing still, in levels of 255) and detail kept (100 % = as sharp as standing still;
// far above 100 % is not sharper but grainy). Writes shots/<prefix>_<place>_<n>_move.png and _still.png.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , port, pre, list = 'fnoon', query = '', js = ''] = process.argv;
const S = {
  fnoon: [-4700, 900, 270, 13],
  cretes: [-4231, 331, 350, 13.9],
  wood: [-5045, -1709, 300, 13],
  powder: [2440, 40, 200, 14.6],
  stones: [7960, 2760, 175, 12.5],
  stones2: [3400, 1640, 180, 13],
  peak: [-2985, -1059, 248, 12.5],
  step: [2385, -11, 270, 13],
  town: [-5200, -700, 262, 21], // at night, the village and its lamps before him
  pillars: [3200, 1232, 290, 13],
};
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 400)));
await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 90000 });
await p.addStyleTag({ content: '#ui{opacity:0!important}' });
if (js) await p.evaluate(js);
for (const n of list.split(',')) {
  const r = await p.evaluate(async ([x, z, h, hour]) => {
    const g = game,
      P = g.play,
      R = P.rider,
      raf = () => new Promise(requestAnimationFrame),
      c = new OffscreenCanvas(1600, 900),
      k = c.getContext('2d', { willReadFrequently: true }),
      grab = () => {
        // at once: the browser empties the picture as soon as this task ends
        k.drawImage(g.renderer.domElement, 0, 0, 1600, 900);
        return k.getImageData(0, 0, 1600, 900);
      },
      png = async d => {
        k.putImageData(d, 0, 0);
        const u = new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
        let s = '';
        for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
        return btoa(s);
      };
    g.ui.show('ride');
    P.manual = true;
    g.setHour(hour);
    g.terrain.light(g.sky, g.renderer, true);
    P.start(x, z, (h * Math.PI) / 180, 9);
    const out = [];
    for (let i = 0; i < 330; i++) {
      R.input.tuck = 1;
      R.input.steer = Math.max(-1, Math.min(1, 1.5 * Math.sin(((i / 60) * 2 * Math.PI) / 3.4)));
      g.sim(1 / 60);
      if (i < 190) continue;
      await raf();
      g.frame();
      if (i % 28 !== 27) continue;
      const m = grab(),
        turn = g.cam.quaternion.clone();
      P.figure.root.visible = false;
      for (let q = 0; q < 48; q++) {
        await raf();
        g.frame();
      }
      const s = grab();
      P.figure.root.visible = true;
      // the far part: above the rider, below the sky, where the still picture has something to show
      let bad = 0,
        a = 0,
        e = 0,
        N = 0;
      const Y = (d, o) => d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11;
      for (let y = 130; y < 420; y++)
        for (let x = 40; x < 1560; x++) {
          if (Math.abs(x - 800) < 170 && y > 330) continue;
          const o = (y * 1600 + x) * 4,
            l = d => Y(d, o) * 4 - Y(d, o - 4) - Y(d, o + 4) - Y(d, o - 6400) - Y(d, o + 6400),
            S = l(s.data),
            M = l(m.data);
          e += S * S;
          a += M * M;
          bad += Math.abs(Y(m.data, o) - Y(s.data, o));
          N++;
        }
      out.push({ i, fault: bad / N, kept: Math.sqrt(a / e), move: await png(m), still: await png(s) });
    }
    return out;
  }, S[n]);
  r.forEach((o, q) => {
    writeFileSync(`shots/${pre}_${n}_${q}_move.png`, Buffer.from(o.move, 'base64'));
    writeFileSync(`shots/${pre}_${n}_${q}_still.png`, Buffer.from(o.still, 'base64'));
  });
  const mean = f => r.reduce((a, o) => a + f(o), 0) / r.length;
  console.log(
    n.padEnd(7),
    `fault ${mean(o => o.fault).toFixed(2)}, detail kept ${(mean(o => o.kept) * 100).toFixed(0)} %   |`,
    r.map(o => `${o.fault.toFixed(1)}/${(o.kept * 100).toFixed(0)}%`).join('  '),
  );
}
await b.close();
process.exit(0);
