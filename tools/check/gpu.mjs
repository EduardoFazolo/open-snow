// What a frame and each part of it cost, read from the graphics chip's own clock (not the wall clock, which also counts waiting).
//   ALONE=1 bash tools/turn.sh node tools/check/gpu.mjs <port> [cretes,powder,forest,cliff] ['&query'] [frame]
// Every part is measured against the whole picture taken just before and just after it, so other programs hit both alike.
// "frame" as last word: only the whole frame, for comparing two versions quickly.
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [, , port, list = 'cretes,powder,forest', query = '', mode] = process.argv;
export const SPOTS = {
  cretes: [-4231, 331, 350, 13.9],
  powder: [2440, 40, 200, 14.6],
  forest: [-4700, 900, 270, 13],
  cliff: [6000, 1500, 75, 14.5],
};
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,982'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 2 },
});
const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300)));
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 500)));
await p.goto(`http://localhost:${port}/?test&scale=0.77${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
for (const n of list.split(',')) {
  const r = await p.evaluate(
    async ([x, z, h, hour], mode) => {
      const g = game,
        P = g.play,
        R = P.rider,
        Q = g.renderer.backend.device.queue,
        raf = () => new Promise(requestAnimationFrame);
      g.ui.show('ride');
      P.manual = true;
      g.setHour(hour);
      g.terrain.light(g.sky, g.renderer, true);
      P.start(x, z, (h * Math.PI) / 180, 9);
      for (let i = 0; i < 90; i++) {
        await raf();
        g.sim(1 / 60);
        g.frame();
      }
      await Q.onSubmittedWorkDone();
      const f = g.resort.forest,
        T = g.terrain.group,
        kids = g.resort.group.parent.children,
        trees = new Set(f.group),
        hide = L => {
          let was;
          return [
            () => ((was = L.map(o => o.visible)), L.forEach(o => (o.visible = false))),
            () => L.forEach((o, i) => (o.visible = was[i])),
          ];
        },
        full = T.children[0].material,
        flat = new g.THREE.MeshBasicNodeMaterial({ fog: false, color: 0xdddddd });
      flat.positionNode = full.positionNode;
      flat.mrtNode = full.mrtNode;
      const parts = {
        'ground paint': [() => T.children.forEach(m => (m.material = flat)), () => T.children.forEach(m => (m.material = full))],
        ground: hide([T]),
        trees: hide(f.group),
        'buildings, lifts': hide(g.resort.group.children.filter(o => !trees.has(o) && o !== f.caster)),
        rider: hide([P.figure.root]),
        'spray, air, wake': hide([g.spray.mesh, ...kids.filter(o => o.isMesh && o !== g.spray.mesh && o.renderOrder !== 1)]),
        sky: hide(kids.filter(o => o.geometry?.type === 'SphereGeometry')),
        'choosing trees': [() => ((f.keep = f.choose), (f.choose = () => {})), () => (f.choose = f.keep)],
        'everything in the scene': hide(kids),
      };
      const one = async () => {
        const s = [];
        for (let i = 0; i < 4; i++) {
          await raf();
          g.timer.begin();
          g.frame();
          const d = (await g.timer.end())?.delta;
          if (i) s.push(d);
        }
        return Math.min(...s);
      };
      const mid = d => d.sort((a, b) => a - b)[d.length >> 1],
        base = [],
        D = {};
      if (mode === 'frame') for (let i = 0; i < 60; i++) base.push(await one());
      else
        for (let r = 0; r < 9; r++)
          for (const k in parts) {
            const a = await one();
            parts[k][0]();
            const v = await one();
            parts[k][1]();
            const c = await one();
            base.push(a, c);
            (D[k] ??= []).push((a + c) / 2 - v);
          }
      base.sort((a, b) => a - b);
      return {
        quiet: base[(base.length * 0.1) | 0],
        mid: mid(base),
        parts: Object.fromEntries(Object.entries(D).map(([k, d]) => [k, +mid(d).toFixed(2)])),
      };
    },
    SPOTS[n],
    mode,
  );
  console.log(
    n.padEnd(8),
    `${r.quiet.toFixed(2)} ms quiet tenth, ${r.mid.toFixed(2)} ms middle`,
    Object.entries(r.parts)
      .map(([k, v]) => `| ${k} ${v}`)
      .join(' '),
  );
}
await b.close();
process.exit(0);
