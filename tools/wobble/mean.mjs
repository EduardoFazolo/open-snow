// What the travelling maps come to on average, against how squarely the sun meets the mountain there: what the snow beyond them must look like (`wbAway`, look.js).
//   bash tools/turn.sh node tools/wobble/mean.mjs <port> x:z,x:z hour,hour [out.json]     one line for each step of `falls` (sun on the bare mountain): direct light, glow r g b, open sky; wide map and near map
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
const [, , port, seats, hours, out] = process.argv, all = [];
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 640, height: 360, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR ' + (e.stack ?? e)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1&day=clear`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const seat of seats.split(',')) for (const hour of hours.split(',').map(Number)) {
    const [x, z] = seat.split(':').map(Number);
    const got = await p.evaluate(async (x, z, hour) => {
      const g = game, S = newSnow, wait = () => new Promise(requestAnimationFrame), D = g.renderer.backend.device, rows = [];
      g.ui.show('ride'); g.setHour(hour); g.play.start(x, z, 0, 0); g.setHour(hour);
      for (let i = 0; i < 16; i++) { await wait(); g.sim(1 / 60); if (i < 2) g.setHour(hour); S.wide.hurry = S.near.hurry = 400; await g.frame(1 / 60, true); }
      const read = async (t, n) => { const buf = D.createBuffer({ size: n * n * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = D.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: buf, bytesPerRow: n * 8 }, [n, n]); D.queue.submit([e.finish()]); await buf.mapAsync(GPUMapMode.READ); const v = new Float16Array(buf.getMappedRange().slice(0)); buf.unmap(); buf.destroy(); return v; };
      const sun = S.look.sun.value.toArray();
      for (const [name, f, wide] of [['wide', S.wide, 4], ['near', S.near, 2]]) {
        const d = await read(f.detail, f.n), l = await read(f.light, f.m), G = await read(f.glow, f.m), per = f.per, [a0, b0, a1, b1] = f.hasLight, k = Math.round(wide / f.cell / per), mod = (v, n) => ((v % n) + n) % n;
        for (let bz = b0; bz + k <= b1; bz += k) for (let bx = a0; bx + k <= a1; bx += k) {
          let sx = 0, sz = 0, lands = 0, open = 0, sky = 0, c = 0, bare = 0; const glow = [0, 0, 0];
          for (let j = 0; j < k; j += 2) for (let i = 0; i < k; i += 2) {
            const u = mod(bx + i, f.m) + mod(bz + j, f.m) * f.m, w = mod((bx + i) * per, f.n) + mod((bz + j) * per, f.n) * f.n, dx = d[w * 4], dz = d[w * 4 + 1], len = 1 / Math.hypot(dx, 1, dz), r = l[u * 4], t = Math.min(1, Math.max(0, (r + 1) / 2)), o = 1 - t * t * (3 - 2 * t), fall = Math.max(0, (sun[1] - dx * sun[0] - dz * sun[2]) * len);
            sx += dx; sz += dz; lands += fall * o * Math.min(1, Math.max(0, (l[u * 4 + 3] - 0.1) / 0.2)); bare += fall; open += o; sky += l[u * 4 + 3]; for (let q = 0; q < 3; q++) glow[q] += G[u * 4 + q]; c++;
          }
          sx /= c; sz /= c; const len = 1 / Math.hypot(sx, 1, sz);
          rows.push([name, (sun[1] - sx * sun[0] - sz * sun[2]) * len, lands / c, bare / c, open / c, sky / c, ...glow.map(v => v / c), sun[1], Math.hypot(sx, sz)]);
        }
      }
      return rows;
    }, x, z, hour);
    all.push(...got.map(r => [seat, hour, ...r]));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
if (out) writeFileSync(out, JSON.stringify(all));
for (const name of ['wide', 'near']) {
  console.log(name + ': falls   n  direct  unshaded  open  sky   glow r g b   (each through falls)');
  for (let a = -0.1; a < 0.9; a += a < 0.4 ? 0.05 : 0.1) { const to = a + (a < 0.4 ? 0.05 : 0.1), r = all.filter(v => v[2] === name && v[3] >= a && v[3] < to && v[6] > 0.02 + 0); if (r.length < 6) continue;
    const m = i => r.reduce((s, v) => s + v[i], 0) / r.length, f = m(3); console.log(`  ${f.toFixed(3)} ${String(r.length).padStart(5)}  ${m(4).toFixed(3)} (${(m(4) / f).toFixed(2)})  ${m(5).toFixed(3)}  ${m(6).toFixed(2)}  ${m(7).toFixed(3)}  ${[8, 9, 10].map(i => `${m(i).toFixed(3)} (${(m(i) / f).toFixed(2)})`).join(' ')}`); }
}
process.exit();
