// What each part of the picture costs: draw as is, then with one thing hidden. node part.mjs <port> [spot]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync('shots', { recursive: true });
const [, , port, only] = process.argv;
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 300)));
await p.goto(`http://localhost:${port}/?test&scale=0.77`);
await p.waitForFunction('window.game?.ready', { timeout: 40000 });
const S = { cretes: [-4231, 331, 350, 13.9], forest: [-4700, 900, 270, 13], thick: [-5045, -1709, 300, 13] };
for (const [n, at] of Object.entries(S)) {
  if (only && only !== n) continue;
  console.log(
    n.padEnd(8),
    await p.evaluate(async ([x, z, h, hour]) => {
      const g = game,
        P = g.play,
        R = P.rider,
        Q = g.renderer.backend.device.queue;
      g.ui.show('ride');
      P.manual = true;
      g.setHour(hour);
      P.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 90; i++) {
        await new Promise(requestAnimationFrame);
        g.sim(1 / 60);
        g.frame();
      }
      await Q.onSubmittedWorkDone();
      const r = g.resort,
        f = r.forest,
        T = g.terrain.group.children,
        full = T[0].material,
        flat = new g.THREE.MeshBasicNodeMaterial({ fog: false, color: 0xdddddd });
      flat.positionNode = full.positionNode;
      flat.mrtNode = full.mrtNode;
      const hide = L => [
        () =>
          L.forEach(o => {
            o.was = o.visible;
            o.visible = false;
          }),
        () =>
          L.forEach(o => {
            o.visible = o.was;
          }),
      ];
      const parts = {
        'ground paint': [
          () =>
            T.forEach(m => {
              m.material = flat;
            }),
          () =>
            T.forEach(m => {
              m.material = full;
            }),
        ],
        'ground all': hide(T),
        'tree needles': hide([f.group[0]]),
        'tree snow+wood': hide([f.group[1]]),
        'tree pictures': hide([f.group[2]]),
        'all trees': hide(f.group),
        'buildings+lifts': hide(r.group.children.filter(o => !f.group.includes(o) && o !== f.caster)),
        rider: hide([P.figure.root]),
        'tree choosing': [
          () => {
            f.keep = f.choose;
            f.choose = () => {};
          },
          () => {
            f.choose = f.keep;
          },
        ],
        'all things': hide(r.group.parent.children),
      };
      const one = async () => {
        let best = 1e9,
          s = [];
        for (let i = 0; i < 4; i++) {
          await new Promise(requestAnimationFrame);
          const t = performance.now();
          g.frame();
          await Q.onSubmittedWorkDone();
          if (i) s.push(performance.now() - t);
        }
        s.sort((a, b) => a - b);
        return s[0];
      };
      const D = {},
        base = [];
      for (const k in parts) D[k] = [];
      for (let r = 0; r < 12; r++)
        for (const k in parts) {
          const a = await one();
          parts[k][0]();
          const b = await one();
          parts[k][1]();
          const c = await one();
          base.push(a, c);
          D[k].push((a + c) / 2 - b);
        }
      const mid = d => d.sort((a, b) => a - b)[d.length >> 1];
      return (
        `frame ${mid(base).toFixed(1)} ms | ` +
        Object.entries(D)
          .map(([k, d]) => `${k} ${mid(d).toFixed(1)}`)
          .join(', ') +
        ` | triangles ${(g.renderer.info.render.triangles / 1e6).toFixed(1)} M, draws ${g.renderer.info.render.drawCalls}`
      );
    }, at),
  );
}
await b.close();
process.exit(0);
