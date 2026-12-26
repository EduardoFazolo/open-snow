// The thrown cloud from close by, six pictures in a row, sun from the side and from behind.   bash tools/turn.sh node tools/snowlight/cloud.mjs <port> <prefix> ['&light=new&day=clear']
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port, pre, query = '&light=new&day=clear'] = process.argv;
mkdirSync('shots/light', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,640'], defaultViewport: { width: 960, height: 640, deviceScaleFactor: 2 } });
const stop = setTimeout(() => (b.process()?.kill(), process.exit(2)), 150000);
try {
  const p = await b.newPage();
  p.on('pageerror', e => { console.log('ERR', String(e).slice(0, 400)); if (/SyntaxError|is not defined/.test(e)) (b.process().kill(), process.exit(1)); });
  p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=0.85${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  // x, z, compass, speed, hour: powder, the board goes hard into a turn
  for (const [n, at] of Object.entries({ close: [760, -60, 339, 11, 13.6, 1], side: [2440, 40, 280, 15, 12.2], behind: [2440, 40, 20, 15, 12.2], lead: [760, -60, 339, 11, 13.6] })) {
    const url = await p.evaluate(async ([x, z, a, v, hour, near]) => {
      const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), c = new OffscreenCanvas(1920, 1920), k = c.getContext('2d');
      g.ui.show('ride'); P.manual = true; g.setHour(hour); g.terrain.light(g.sky, g.renderer, true); P.start(x, z, (a * Math.PI) / 180, v);
      for (let i = 0, n = 0; i < 135; i++) {
        Object.assign(P.rider.input, { steer: i < 45 ? 0.5 : i < 100 ? -1 : 0.9, tuck: 0, brake: 0 }); g.sim(1 / 60);
        if (x === 760 && a === 339 && hour === 13.6 && near) { const c = g.cam, f = P.rider.vel.clone().setY(0).normalize(), m = P.at; c.position.set(m.x + f.z * 1.7 - f.x * 0.5, m.y + 1, m.z - f.x * 1.7 - f.z * 0.5); c.fov = 46; c.updateProjectionMatrix(); c.lookAt(m.x, m.y + 0.75, m.z); }
        if (i > 95) { await raf(); g.frame(); }
        if (i > 116 && i % 3 === 0 && n < 6) { const w = g.renderer.domElement; k.drawImage(w, ...(near ? [w.width * 0.1, 0, w.width * 0.9, w.height * 0.9] : [w.width * 0.2, w.height * 0.3, w.width * 0.6, w.height * 0.6]), (n % 2) * 960, (n >> 1) * 640, 960, 640); n++; }
      }
      const d = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.9 })).arrayBuffer()); let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(s);
    }, at);
    (await import('node:fs')).writeFileSync(`shots/light/${pre}_cloud_${n}.webp`, Buffer.from(url, 'base64')); console.log(pre, n);
  }
} finally { clearTimeout(stop); await Promise.race([b.close(), new Promise(r => setTimeout(r, 4000))]); }
process.exit(0);
