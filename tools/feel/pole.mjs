// He rides straight through a marker pole: does it bend away and stand up again, does he stay on his feet, what does it cost him?
//   bash tools/turn.sh node tools/feel/pole.mjs <port> <prefix>      pictures in shots/pole/, from behind and in first person
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const [, , port = 5317, prefix = 'p'] = process.argv;
mkdirSync('shots/pole', { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'],
  defaultViewport: { width: 1280, height: 720 },
});
try {
  const p = await b.newPage();
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 400)));
  await p.goto(`http://localhost:${port}/?test&day=clear`);
  await p.waitForFunction('window.game?.ready', { timeout: 60000 });
  await p.addStyleTag({ content: '#ui{opacity:0!important}' });
  for (const [name, first, speed] of [
    ['behind', false, 14],
    ['first', true, 14],
    ['side', false, 9],
  ]) {
    const at = await p.evaluate(
      async (first, speed, side) => {
        const g = game,
          P = g.play,
          S = g.resort.props.spot.array,
          near = [];
        g.ui.show('ride');
        P.manual = true;
        if (P.first !== first) P.toggleView();
        // the pole nearest to a well-known run, met straight down the slope
        for (let i = 0; i < g.resort.props.poles.count; i++) near.push([Math.hypot(S[i * 4] + 4231, S[i * 4 + 2] - 331), i]);
        near.sort((a, b) => a[0] - b[0]);
        const [, n] = near.find(([, i]) => {
          const s = g.ground.sample(S[i * 4], S[i * 4 + 2]),
            k = Math.hypot(s.gx, s.gz);
          return k > 0.15 && k < 0.5;
        });
        const x = S[n * 4],
          z = S[n * 4 + 2],
          s = g.ground.sample(x, z),
          k = Math.hypot(s.gx, s.gz),
          dx = -s.gx / k,
          dz = -s.gz / k;
        window.pole = { n, x, z, dx, dz, log: [] };
        g.setHour(13.9);
        P.start(x - dx * speed * 0.7, z - dz * speed * 0.7, Math.atan2(dx, -dz), speed);
        g.terrain.light(g.sky, g.renderer, true);
        window.step = async () => {
          const q = P.rider,
            aim = Math.atan2(x - q.pos.x, -(z - q.pos.z)),
            left = (x - q.pos.x) * dx + (z - q.pos.z) * dz;
          if (left > 1) q.heading = aim; // straight at it
          g.sim(1 / 60);
          if (side) {
            g.cam.position.set(
              x - dz * 4.5 + dx * 0.6,
              g.ground.height(x - dz * 4.5, z + dx * 4.5) + 1.5,
              z + dx * 4.5 + dz * 0.6,
            );
            g.cam.lookAt(x + dx * 0.6, g.ground.height(x, z) + 0.8, z + dz * 0.6);
            g.cam.updateMatrixWorld();
          }
          await new Promise(requestAnimationFrame);
          g.frame();
          const l = g.resort.props.bending.live.get(n);
          pole.log.push([left, Math.hypot(l?.x ?? 0, l?.z ?? 0), q.vel.length(), P.falling]);
          return { left, met: !!l?.met };
        };
        let i = 0;
        while (i++ < 200 && (await step()).left > (first ? 3 : 1.6));
        return { x: +x.toFixed(1), z: +z.toFixed(1), way: +((Math.atan2(dx, -dz) * 180) / Math.PI).toFixed(0), frames: i };
      },
      first,
      speed,
      name === 'side',
    );
    if (first) {
      // is an upright pole there at all? The same picture with and without the poles
      const shot = async on => {
        await p.evaluate(async on => {
          game.resort.props.poles.visible = on;
          for (let k = 0; k < 8; k++) {
            await new Promise(requestAnimationFrame);
            game.frame();
          }
        }, on);
        return p.screenshot({ encoding: 'base64' });
      };
      const off = await shot(false),
        on = await shot(true),
        n = await p.evaluate(
          async (a, b) => {
            const px = async d => {
              const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()),
                c = new OffscreenCanvas(i.width, i.height).getContext('2d');
              c.drawImage(i, 0, 0);
              return c.getImageData(0, 0, i.width, i.height).data;
            };
            const [x, y] = [await px(a), await px(b)];
            let n = 0;
            for (let i = 0; i < x.length; i += 4) n += Math.abs(x[i] - y[i]) > 40;
            return n;
          },
          off,
          on,
        );
      console.log(n > 1500 ? 'the upright pole is there' : 'FAULT: no upright pole in the picture', n, 'dots');
      if (n <= 1500) process.exitCode = 1;
    }
    for (let i = 0; i < 12; i++) {
      await p.screenshot({ path: `shots/pole/${prefix}_${name}_${String(i).padStart(2, '0')}.png` });
      await p.evaluate(
        async n => {
          for (let k = 0; k < n; k++) await step();
        },
        i < 6 ? 1 : 4,
      );
    }
    const log = await p.evaluate(async () => {
      for (let k = 0; k < 150; k++) await step();
      return pole.log;
    });
    const hit = log.findIndex(l => l[1] > 0);
    console.log(
      name.padEnd(7),
      JSON.stringify(at),
      `leans at most ${((Math.max(...log.map(l => l[1])) * 180) / Math.PI).toFixed(0)} deg, stands again after ${((log.findLastIndex(l => l[1] > 0.03) - hit) / 60).toFixed(1)} s,`,
      `speed ${log[hit - 1]?.[2].toFixed(1)} -> ${log[hit + 3]?.[2].toFixed(1)} m/s, fell: ${log.some(l => l[3])}`,
    );
  }
} finally {
  await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(process.exitCode ?? 0);
