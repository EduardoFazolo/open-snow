// Do the clouds stand still? The eye does not move, time does: how much every point of the picture trembles, with the clouds and without.  bash tools/turn.sh node tools/check/calm.mjs <port> <prefix> [heaps,deck] [headings in degrees] [x,z] [metres over the ground] [metres a second it moves on: far things must still stand] [degrees the eye swings to and fro: pictures from the same angle are compared]
// The clouds are looked at 45 times a second only: a check draws slowly and would never see the pictures between, so their clock is told that FPS=100 pictures a second go by (FPS=30: every one is a look, to compare).
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
const [, , port = 5216, pre = 'calm', skies = 'heaps,deck', heads = '20,110,200,290', at = '2440,40', over = 2.5, v = 0, swing = 0] = process.argv;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 850, deviceScaleFactor: 1.5 } });
const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log('ERR', m.text().slice(0, 300)));
await p.goto(`http://localhost:${port}/sky.html?test&scale=0.77&hour=14`); await p.waitForFunction('window.game?.ready && window.game.fly', { timeout: 90000 });
await p.evaluate(fps => {
  const c = game.clouds, draw = c.draw; let t = performance.now();
  c.draw = function (...a) { t += 1000 / fps; performance.now = () => t; try { return draw.apply(this, a); } finally { delete performance.now; } };
}, +(process.env.FPS ?? 100));
for (const sky of skies.split(',')) for (const h of heads.split(',')) for (const none of [0, 1]) {
  const r = await p.evaluate(async (sky, h, none, [x, z], over, v, swing) => {
    const g = game, W = 1134, H = 638; document.getElementById('fly').style.display = 'none';
    if (g.clouds.wanted?.sky !== sky) g.fly.choose(sky); g.clouds.many = 3; g.clouds.none = !!none;
    g.fly.place(x, g.ground.height(x, z) + over, z, (h * Math.PI) / 180, -0.02); g.fly.steady = () => (g.fly.v = [Math.sin((h * Math.PI) / 180) * v, 0, -Math.cos((h * Math.PI) / 180) * v]);
    const c = new OffscreenCanvas(W, H), k = c.getContext('2d', { willReadFrequently: true }); let was = []; const T = swing ? 17 : 1, yaw = (h * Math.PI) / 180; let sum = new Float32Array(W * H), n = 0, pic;
    for (let i = 0; i < 120; i++) { await new Promise(requestAnimationFrame); if (swing) g.fly.yaw = yaw + (swing * Math.PI) / 180 * Math.sin((i / T) * 2 * Math.PI); g.sim(1 / 60); g.frame(); if (i < 84) continue;
      k.drawImage(g.renderer.domElement, 0, 0, W, H); const d = k.getImageData(0, 0, W, H).data, now = new Float32Array(W * H); for (let j = 0; j < now.length; j++) now[j] = d[j * 4 + 1];
      const old = was[i % T]; if (old) { for (let j = 0; j < now.length; j++) sum[j] += Math.abs(now[j] - old[j]); n++; } was[i % T] = now; }
    const s = Float32Array.from(sum, v => v / n), sort = Float32Array.from(s).sort(), url = async () => { const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); };
    pic = await url(); const im = k.createImageData(W, H); for (let j = 0; j < s.length; j++) { im.data[j * 4] = im.data[j * 4 + 1] = im.data[j * 4 + 2] = Math.min(255, s[j] * 40); im.data[j * 4 + 3] = 255; } k.putImageData(im, 0, 0);
    return { pic, map: await url(), mean: s.reduce((a, b) => a + b) / s.length, top: sort[(s.length * 0.995) | 0], bad: s.filter(v => v > 1.5).length / s.length };
  }, sky, h, none, at.split(',').map(Number), +over, +v, +swing);
  const n = `shots/${pre}_${none ? 'none' : sky}_${h}`; writeFileSync(`${n}.jpg`, Buffer.from(r.pic, 'base64')); writeFileSync(`${n}_m.jpg`, Buffer.from(r.map, 'base64'));
  console.log(`${(none ? 'none' : sky).padEnd(5)} ${h.padStart(4)}  trembles ${r.mean.toFixed(3)} of 255 a picture, worst half percent ${r.top.toFixed(2)}, restless ${(r.bad * 100).toFixed(2)} %`);
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit();
