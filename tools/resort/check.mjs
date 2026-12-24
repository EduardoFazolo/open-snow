// Run from the project root. Measure resort-only GPU time with the game’s two color attachments.
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/firn-resort/check';
fs.mkdirSync(out, { recursive: true });
const srv = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'silent' });
await srv.listen();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
  defaultViewport: { width: 1512, height: 982, deviceScaleFactor: 1.5 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', console.error);
  let errors = 0;
  p.on('console', m => {
    if (['error', 'warn'].includes(m.type()) && errors++ < 3) console.log(m.text().slice(0, 1500));
  });
  await p.goto('http://localhost:' + srv.httpServer.address().port + '/?test');
  await p.waitForFunction('window.game?.ready', { timeout: 35000 });
  await p.addStyleTag({ content: '#ui,#load{display:none!important}' });
  if (process.argv.includes('--sweep')) {
    console.log(
      'dense',
      await p.evaluate(() => {
        const { resort: r, cam } = game;
        let peak = { triangles: 0 };
        for (let z = -1750; z <= 600; z += 50)
          for (let x = -6400; x <= -5500; x += 50) {
            cam.position.set(x, r.ground.height(x, z) + 3, z);
            cam.lookAt(x + 350, cam.position.y, z + 580);
            r.update(0, cam.position);
            const active = r.group.children.filter(o => o.visible && o.count !== 0);
            const triangles = active.reduce(
              (sum, o) => sum + (Math.min(o.geometry.drawRange.count, o.geometry.index.count) * (o.count ?? 1)) / 3,
              0,
            );
            if (triangles > peak.triangles) peak = { triangles, x, z, draws: active.length };
          }
        cam.position.set(peak.x, r.ground.height(peak.x, peak.z) + 3, peak.z);
        r.update(0, cam.position);
        const start = performance.now();
        for (let i = 0; i < 500; i++) r.update(1 / 60, cam.position);
        peak.js = (performance.now() - start) / 500;
        return peak;
      }),
    );
  }
  const bench = process.argv.includes('--bench');
  for (const d of bench
    ? [0]
    : [
        'street60',
        'street15',
        'street3',
        'night60',
        'night15',
        'night3',
        'forest',
        'up',
        'tree',
        'tower',
        'station',
        'night',
        60,
        15,
        3,
        0,
      ]) {
    console.log(
      d,
      await p.evaluate(
        async (d, bench) => {
          const g = game,
            r = g.resort;
          if (typeof d === 'string' && /^night[0-9]/.test(d)) {
            g.setHour(21);
            d = d.replace('night', 'street');
          } else if (d === 'forest') g.setHour(10.5);
          if (d === 'street60') g.look(-5918, -559, 1.72, -5909, 1655, -500);
          else if (d === 'street15') g.look(-5921.3, -531.5, 1.72, -5906.77, 1654.5, -527.77);
          else if (d === 'street3') g.look(-5909.68, -528.51, 1.72, -5906.77, 1654.35, -527.77);
          else if (d === 'forest') g.look(-6350, -900, 3, -5500, 1690, -300);
          else if (d === 'up') g.look(-5950, 60, 60, -2000, 2500, 300);
          else if (d === 'tree') g.look(-5782, -433, 2, -5793, 1661, -427);
          else if (d === 'tower') g.look(-5787, 230, 9, -5788, 1669, 247.8);
          else if (d === 'station') g.look(-5824, 227, 3, -5853.7, 1656, 225.7);
          else if (d === 'night') {
            g.look(-5822, -452, 3, -5837, 1659, -456);
            g.setHour(21);
          } else if (d) {
            if (d === 60) g.setHour(10.5);
            const x = -5839.2 + 0.26 * 8.65,
              z = -447.6 - 0.966 * 8.65;
            g.look(x + 0.966 * d, z + 0.26 * d, d === 60 ? 23 : 2, x, 1654 + Math.min(9, d * 0.35), z);
          } else g.look(-5760, -420, 26, -5800, 1665, 300);
          const frame = async () => {
            g.timer.begin();
            g.frame();
            return (await g.timer.end())?.delta;
          };
          for (let i = 0; i < 12; i++) await frame();
          const active = r.group.children.filter(o => o.visible && o.count !== 0);
          const counts = {
            draws: active.length,
            triangles: active.reduce(
              (n, o) => n + (Math.min(o.geometry.drawRange.count, o.geometry.index.count) * (o.count ?? 1)) / 3,
              0,
            ),
          };
          if (!bench) {
            const start = performance.now();
            for (let i = 0; i < 500; i++) r.update(0, g.cam.position);
            counts.js = (performance.now() - start) / 500;
          }
          if (d) return counts;
          const checks = [];
          const tree = (() => {
              let best = null,
                far = 1e9;
              const c = g.cam.position;
              r.forest.around(c.x, c.z, 150, (k, T) => {
                const d = Math.hypot(T[k * 4] - c.x, T[k * 4 + 2] - c.z);
                if (d < far) {
                  far = d;
                  best = T.subarray(k * 4, k * 4 + 4);
                }
              });
              return best ?? r.trees;
            })(),
            wall = r.boxes;
          for (const [x, y, z] of [
            [tree[0] + 0.1, tree[1], tree[2]],
            [wall[0] + 0.01, wall[5] - 1, wall[1] + 0.01],
          ]) {
            const pos = new g.THREE.Vector3(x, y, z),
              start = pos.clone();
            r.collide({ pos, vel: new g.THREE.Vector3(-3, 0, -3) });
            checks.push(pos.distanceTo(start) > 0.01);
          }
          if (!checks.every(Boolean)) throw new Error('Tree or building collision failed');
          if (!bench) return { ...counts, checks };
          const renderer = g.renderer,
            T = g.THREE;
          const { mrt, output, velocity } = await import(
            performance.getEntriesByType('resource').find(e => e.name.includes('/three_tsl.js')).name
          );
          const target = new T.RenderTarget(Math.round(2268 * 0.67), Math.round(1473 * 0.67), {
            count: 2,
            type: T.HalfFloatType,
          });
          target.textures[0].name = 'output';
          target.textures[1].name = 'velocity';
          renderer.setRenderTarget(target);
          renderer.setMRT(mrt({ output, velocity }));
          const samples = [];
          // Render to the same two half-float attachments as the game's scene pass.
          // The timer includes target clear, excludes terrain, post and cached shadow updates.
          for (let i = 0; i < 34; i++) {
            g.timer.begin();
            renderer.render(r.group, g.cam);
            const sample = (await g.timer.end()).delta;
            if (i >= 10) samples.push(sample);
          }
          const costs = [];
          if (bench) {
            const meshes = r.group.children;
            for (let j = 0; j < meshes.length; j++) {
              const o = meshes[j];
              meshes.forEach(m => (m.visible = m === o));
              const times = [];
              for (let i = 0; i < 7; i++) {
                g.timer.begin();
                renderer.render(r.group, g.cam);
                times.push((await g.timer.end()).delta);
              }
              costs.push([j, o.count ?? 1, o.geometry.index?.count / 3, times.sort((a, b) => a - b)[3]]);
            }
            meshes.forEach(m => (m.visible = true));
          }
          renderer.setMRT(null);
          renderer.setRenderTarget(null);
          target.dispose();
          await frame();
          const start = performance.now();
          for (let i = 0; i < 300; i++) r.update(1 / 60, g.cam.position);
          const js = (performance.now() - start) / 300;
          const move = performance.now();
          for (let i = 0; i < 20; i++) r.update(1 / 60, g.cam.position.clone().addScalar((1 - (i % 2)) * 14));
          return {
            costs,
            js,
            checks,
            rebuild: (performance.now() - move) / 20,
            gpu: samples.sort((a, b) => a - b)[12],
            range: [samples[2], samples[21]],
            size: [g.renderer.domElement.width, g.renderer.domElement.height],
            trees: r.trees.length / 4,
          };
        },
        d,
        bench,
      ),
    );
    await p.screenshot({ path: out + '/' + d + '.jpg', quality: 93 });
  }
} finally {
  await b.close();
  await srv.close();
}
