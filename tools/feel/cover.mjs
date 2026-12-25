// A fall through his own eyes: how much of the picture does flying snow cover, by time since the last hit? Three different falls.
//   bash tools/turn.sh node tools/feel/cover.mjs <port> [prefix]      wanted about 90 % at 0.1 s, 40 at 0.3, 15 at 0.6, 3 at 1.0
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port = 5317, pre = 'cover'] = process.argv,
  FALLS = {
    glacier: [2440, 40, 17, 14.6],
    run: [-4231, 331, 14, 13.9],
    valley: [1500, 520, 11, 12.5],
  };
mkdirSync('shots/cover', { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'],
  defaultViewport: { width: 960, height: 540 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', e => {
    console.log('ERR', String(e.stack ?? e).slice(0, 600));
    process.exit(1);
  });
  await p.goto(`http://localhost:${port}/?test&scale=0.85&day=clear`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  await p.evaluate(() => {
    const g = game,
      raf = () => new Promise(requestAnimationFrame),
      w = g.powder,
      was = w.throwUp;
    window.since = 9;
    window.hits = 0;
    w.throwUp = function (e, ...rest) {
      const snow = e.material === 'powder' || e.material === 'piste' ? 1 : 0.25,
        hit = Math.min((e.force / 260) ** 0.6, 1.5) * snow;
      if (hit > 0.3) {
        if (since > 0.25) hits++;
        since = 0;
      }
      return was.call(this, e, ...rest);
    };
    window.go = async n => {
      for (let i = 0; i < n; i++) {
        g.sim(1 / 60);
        since += 1 / 60;
        await raf();
        g.frame();
      }
    };
    window.show = async (on, n) => {
      for (const o of [w.mesh, g.spray.mesh]) o.visible = on;
      if (!on) w.glass.visible = false;
      for (let i = 0; i < n; i++) {
        await raf();
        g.frame();
      }
    };
  });
  const all = [];
  for (const [name, [x, z, v, hour]] of Object.entries(FALLS)) {
    await p.evaluate(
      async (x, z, v, hour) => {
        const g = game,
          P = g.play,
          n = g.ground.normal(x, z, g.cam.position.clone());
        g.ui.show('ride');
        P.manual = true;
        g.setHour(hour);
        g.terrain.light(g.sky, g.renderer, true);
        if (!P.first) P.toggleView();
        P.start(x, z, Math.atan2(n.x, -n.z), v);
        g.powder.clear();
        window.since = 9;
        window.hits = 0;
        P.rider.input.tuck = 1;
        await go(40);
        P.rider.fall('edge', P.rider.vel.length());
      },
      x,
      z,
      v,
      hour,
    );
    const row = [];
    for (let k = 0; k < 40; k++) {
      const s = await p.evaluate(async () => {
        await go(6);
        return { since, hits, falling: !!game.play.falling };
      });
      if (!s.falling && k > 5 && s.since > 1.2) break;
      if (s.since > 1.3) continue;
      const on = await p.screenshot({ encoding: 'base64' });
      if (k % 2 === 0) writeFileSync(`shots/cover/${pre}_${name}_${String(k).padStart(2, '0')}.png`, Buffer.from(on, 'base64'));
      await p.evaluate(() => show(false, 5));
      const off = await p.screenshot({ encoding: 'base64' });
      const part = await p.evaluate(
        async (a, b) => {
          show(true, 0);
          const px = async d => {
              const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()),
                c = new OffscreenCanvas(240, 135).getContext('2d');
              c.filter = 'blur(1px)';
              c.drawImage(i, 0, 0, 240, 135);
              return c.getImageData(0, 0, 240, 135).data;
            },
            [x, y] = [await px(a), await px(b)];
          let n = 0;
          for (let i = 0; i < x.length; i += 4)
            n += Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 9;
          return (400 * n) / x.length;
        },
        on,
        off,
      );
      row.push([s.since, part]);
      all.push([s.since, part, name]);
    }
    console.log(
      `${name.padEnd(8)} seconds since the last hit : % covered   ${row.map(([t, c]) => `${t.toFixed(1)}:${c.toFixed()}`).join('  ')}`,
    );
  }
  for (const [t0, t1, want] of [
    [0.05, 0.17, 90],
    [0.22, 0.38, 40],
    [0.5, 0.7, 15],
    [0.9, 1.15, 3],
  ]) {
    const a = all.filter(([t]) => t >= t0 && t <= t1).map(r => r[1]);
    a.sort((x, y) => x - y);
    console.log(
      `${((t0 + t1) / 2).toFixed(1)} s   wanted ${want} %   middle ${a[a.length >> 1]?.toFixed()} %   from ${a[0]?.toFixed()} to ${a.at(-1)?.toFixed()}   (${a.length} pictures)`,
    );
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(0);
