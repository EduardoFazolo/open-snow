// What the rolling snow costs the processor: per frame on a straight, fast glide, and in the one frame after a jump to another place.
//   bash tools/turn.sh node tools/feel/hitch.mjs <port>
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1280,720'],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
  const t0 = Date.now();
  await p.goto(`http://localhost:${process.argv[2] ?? 5317}/?test&scale=0.85&day=clear&hour=13.9`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  console.log('load', ((Date.now() - t0) / 1000).toFixed(1), 's');
  for (const [n, x, z, h, v] of [
    ['cretes', -4177, 512, 350, 25],
    ['village', -5092, -88, 300, 25],
    ['signal', 686, -283, 170, 25],
  ]) {
    console.log(
      n,
      await p.evaluate(
        async ([x, z, h, v]) => {
          const g = game,
            P = g.play,
            S = g.terrain.snowDay;
          g.ui.show('ride');
          P.manual = true;
          const T = [];
          const f = S.follow.bind(S);
          S.follow = q => {
            const t = performance.now();
            f(q);
            T.push(performance.now() - t);
          };
          P.start(x, z, (h * Math.PI) / 180, 0);
          P.paused = true;
          const y = () => P.at;
          let first = 0;
          const D = [];
          for (let i = 0; i < 420; i++) {
            const s = (i * v) / 60;
            const X = x + Math.sin((h * Math.PI) / 180) * s,
              Z = z - Math.cos((h * Math.PI) / 180) * s;
            P.at.set(X, g.ground.height(X, Z), Z);
            g.cam.position.set(X, P.at.y + 2, Z);
            g.cam.updateMatrixWorld();
            await new Promise(requestAnimationFrame);
            const t = performance.now();
            g.frame();
            D.push(performance.now() - t);
            if (i === 0) first = T[0];
          }
          S.follow = f;
          const q = (a, k) => [...a].sort((a, b) => a - b)[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(2);
          const U = T.slice(5);
          return `after a jump ${first.toFixed(0)} ms; riding at ${v * 3.6} km/h: snow per frame middle ${q(U, 0.5)}, 95% ${q(U, 0.95)}, 99% ${q(U, 0.99)}, worst ${q(U, 1)} ms (whole frame on the processor middle ${q(D, 0.5)})`;
        },
        [x, z, h, v],
      ),
    );
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]);
}
process.exit(0); // a browser that closes slowly must not hold the turn
