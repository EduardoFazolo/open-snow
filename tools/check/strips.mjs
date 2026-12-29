// strips.mjs <port> [hour] [x:z:heading:kmh:seconds[:steer],...]: he rides, and the snow maps that travel with him take strip after strip. Then all of it is made anew where he stands: where the two differ, a strip was made
// before what it is made of had come (the pictures of earlier tracks, say). In a low sun such holes throw shades with ruler-straight edges. Near and middle map must agree; the wide one may differ behind him, there it keeps the finer tracks.
import puppeteer from '../chrome.mjs';
const [, , port, hour = 16.4, places = '1572:1120:137:25:4,1572:1120:137:60:3:0.4,-3980:700:200:60:3,-4600:-560:200:80:3'] = process.argv;
const browser = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 700, height: 420 } });
let bad = 0;
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { bad++; console.log(String(e).slice(0, 300)); });
  await page.goto(`http://localhost:${port}/?test&scale=0.5&day=bright&hour=${hour}`);
  await page.waitForFunction('window.game?.ready', { timeout: 100000 });
  for (const place of places.split(',')) {
    const found = await page.evaluate(async ([x, z, heading, kmh, seconds, steer = 0]) => {
      const g = game, P = g.play, W = globalThis.newSnow, device = g.renderer.backend.device, tick = () => new Promise(requestAnimationFrame);
      g.ui.show('ride'); P.manual = true; P.start(x, z, (heading * Math.PI) / 180, kmh / 3.6); g.sim(1 / 60);
      for (let i = 0; i < seconds * 60; i++) { P.rider.input.steer = steer; g.sim(1 / 60); await tick(); g.frame(); if (i % 4 === 3) await device.queue.onSubmittedWorkDone(); }
      const heights = async f => {
        const buffer = device.createBuffer({ size: f.n * f.n * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture: f.height }, { buffer, bytesPerRow: f.n * 4 }, [f.n, f.n]); device.queue.submit([e.finish()]);
        await buffer.mapAsync(GPUMapMode.READ); const all = new Float32Array(buffer.getMappedRange().slice(0)); buffer.destroy(); return all;
      };
      const maps = ['near', 'mid', 'wide'].filter(k => W[k]), was = {}, out = {};
      for (const k of maps) was[k] = await heights(W[k]);
      for (const k of maps) W[k].anew = true;
      for (let i = 0; i < 2; i++) { await tick(); g.frame(); }
      for (const k of maps) {
        const { n, hasShape: [x0, z0, x1, z1] } = W[k], now = await heights(W[k]), at = v => ((v % n) + n) % n; let off = 0;
        for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) if (Math.abs(now[at(j) * n + at(i)] - was[k][at(j) * n + at(i)]) > 0.004) off++;
        out[k] = (100 * off) / ((x1 - x0) * (z1 - z0));
      }
      return out;
    }, place.split(':').map(Number));
    const wrong = found.near > 0.1 || found.mid > 0.1; if (wrong) bad++;
    console.log(place, Object.entries(found).map(([k, v]) => `${k} ${v.toFixed(2)} %`).join('  '), wrong ? ' HOLES' : '');
  }
} finally { await Promise.race([browser.close(), new Promise(r => setTimeout(r, 4000))]); }
console.log(bad ? 'some strips were made too early' : 'every strip is as it would be made now');
process.exit(bad ? 1 : 0);
