// Is the camera ever inside a house, under the snow or in a trunk? Rides away from hundreds of real walls and trees.
//   bash tools/turn.sh node tools/feel/walls.mjs <port> [house|tree]     one half each, so both can run at the same time
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 300000,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=640,360'],
  defaultViewport: { width: 640, height: 360 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
await p.goto(`http://localhost:${process.argv[2] ?? 5317}/?test&scale=0.5`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
console.log(
  await p.evaluate(only => {
    const g = game,
      P = g.play,
      r = P.rider,
      R = g.resort,
      B = R.boxes,
      T = R.trees,
      c = g.cam.position;
    g.ui.show('ride');
    P.manual = true;
    const inside = (q, m = 0) => {
      for (const k of R.bg.get(Math.floor(q.x / 40) * 4096 + Math.floor(q.z / 40)) ?? []) {
        const co = Math.cos(B[k + 2]),
          s = Math.sin(B[k + 2]),
          dx = q.x - B[k],
          dz = q.z - B[k + 1];
        if (Math.abs(dx * co + dz * s) < B[k + 3] + m && Math.abs(dz * co - dx * s) < B[k + 4] + m && q.y < B[k + 5]) return true;
      }
      return false;
    };
    const out = {
      house: { rides: 0, bad: 0, frames: 0, of: 0 },
      tree: { rides: 0, bad: 0, frames: 0, of: 0 },
      under: 0,
      jump: 0,
      nearest: 9,
    };
    const go = (kind, x, z, a, test) => {
      P.start(x, z, a, 2);
      const o = out[kind];
      let hit = 0;
      o.rides++;
      let was = null;
      for (let i = 0; i < 100; i++) {
        r.input.tuck = 1;
        r.input.steer = Math.sin(i / 14 + x) * 0.8;
        P.update(1 / 60);
        o.of++;
        if (test(c)) {
          hit++;
          o.frames++;
        }
        if (c.y < g.ground.height(c.x, c.z) + 0.2) out.under++;
        out.nearest = Math.min(out.nearest, c.distanceTo(P.at));
        const off = c.clone().sub(P.at);
        if (was && i > 3) out.jump = Math.max(out.jump, off.distanceTo(was));
        was = off;
      }
      if (hit) o.bad++;
    };
    const boxes = [];
    for (let k = 0; k < B.length; k += 6) boxes.push([Math.hypot(B[k] + 3966, B[k + 1] - 831), k]);
    boxes.sort((a, b) => a[0] - b[0]);
    for (const [, k] of only === 'tree' ? [] : [...boxes.slice(0, 40), ...boxes.slice(40).filter((_, i) => i % 40 === 0)])
      for (let q = 0; q < 4; q++) {
        const a = B[k + 2] + (q * Math.PI) / 2,
          reach = (q % 2 ? B[k + 4] : B[k + 3]) + 1.2,
          x = B[k] + Math.cos(a) * reach,
          z = B[k + 1] + Math.sin(a) * reach;
        if (!inside({ x, y: g.ground.height(x, z) + 0.5, z }, 0.4))
          go('house', x, z, Math.atan2(Math.cos(a), -Math.sin(a)), v => inside(v));
      }
    for (let k = 0, n = 0; only !== 'house' && k < T.length / 4 && n < 200; k += 977, n++) {
      const x = T[k * 4] + 1.2,
        z = T[k * 4 + 2],
        near = v => {
          const c0 = R.cellAt(v.x, v.z);
          if (!c0) return false;
          for (let j = c0[0]; j < c0[1]; j++)
            if (Math.hypot(T[j * 4] - v.x, T[j * 4 + 2] - v.z) < 0.3 + T[j * 4 + 3] * 0.012 && v.y < T[j * 4 + 1] + T[j * 4 + 3])
              return true;
          return false;
        };
      go('tree', x, z, Math.PI / 2, near);
    }
    return JSON.stringify(out);
  }, process.argv[3]),
);
await b.close();
process.exit(0);
