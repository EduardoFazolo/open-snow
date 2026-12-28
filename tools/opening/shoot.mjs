// The pieces of the loading screen's picture, taken in the game: the same seat at several hours, and how far everything is from the eye.
//   bash tools/turn.sh node tools/opening/shoot.mjs <port> <dir>/key -1100:1200:8:150:3 8.4,9,10 1280 720 depth        the three pictures, twice as sharp, and depth.u16
//   bash tools/turn.sh node tools/opening/shoot.mjs <port> <dir>/map -1100:1200:8:150:3 9.1,9.2,9.3,9.4,9.5,9.6,9.7,9.8,9.9,10 1280 720 map      when the sun reaches each point: nothing but the hour changes
//   python3 tools/opening/pack.py <dir> public/opening
// seat: x:z:metres above the ground:heading:pitch. It prints where the sun stands in the picture (across, up): SUN in src/opening/worker.js.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, out, at, hours, W = '1280', H = '720', deep = '', keep = ''] = process.argv; mkdirSync(out, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: +W, height: +H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR ' + (e.stack ?? e))); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.exposeFunction('keep', (n, d) => writeFileSync(`${out}/${n}`, Buffer.from(d, 'base64')));
  await p.goto(`http://localhost:${port}/?test&scale=1&day=clear&people=0`); 
  await p.waitForFunction('window.game?.ready', { timeout: 40000 });
  const info = await p.evaluate(async ([x, z, up, head, pitch], hours, deep, all) => {
    const g = game, cam = g.cam, P = g.play, S = newSnow, wait = () => new Promise(requestAnimationFrame), a = head * Math.PI / 180, e = pitch * Math.PI / 180, says = [];
    const b64 = u => { let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(s); };
    g.ui.show('ride'); P.start(x, z, a, 0); g.setHour(hours[0]); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false;
    if (!all) S.layers = S.layers.filter(l => l !== S.flakes && l !== S.veils && l !== S.glints && l !== S.stars);
    const y = g.ground.height(x, z) + up; let keepLight = false; if (deep === 'map') { for (let i = 0; i < 20; i++) { await wait(); g.setHour(10); S.fast = true; cam.position.set(x, y, z); await g.frame(1 / 60, true); } keepLight = true; deep = ''; }
    const one = async (hour, t) => { await wait(); if (t < 3) g.setHour(hour); if (!all) S.disc.value = 0; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (keepLight && t) { S.fast = false; S.left = 0; } else S.fast = true; if (t < 2) g.terrain.light(g.sky, g.renderer, true); if (t < 2) g.resort?.castShadows?.(g.renderer, g.sky.key, cam.position, true); await g.frame(1 / 60, true); };
    for (let i = 0; i < 14; i++) { g.sim(1 / 60); await one(hours[0], i); }
    for (const hour of hours) { for (let i = 0; i < 16; i++) await one(hour, i);
      const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
      await keep(`${hour}.jpg`, b64(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.97 })).arrayBuffer())));
      const s = g.sky.key.clone().multiplyScalar(1e5).add(cam.position).project(cam); says.push([hour, g.sky.elevation.toFixed(2), s.x.toFixed(4), s.y.toFixed(4), S.exposure.value.toFixed(3)].join(' ')); }
    if (deep) { const w = 640, h = 360, D = new Uint16Array(w * h), v = cam.position.clone(), tan = Math.tan(cam.fov * Math.PI / 360);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { v.set((2 * (i + .5) / w - 1) * tan * cam.aspect, (1 - 2 * (j + .5) / h) * tan, -1).normalize().transformDirection(cam.matrixWorld); let t = 1, was = 0, hit = 0;
        for (let k = 0; k < 400 && t < 9000; k++) { const gap = y + v.y * t - g.ground.height(x + v.x * t, z + v.z * t); if (!(gap > 0)) { if (Number.isNaN(gap)) break; hit = 1; break; } was = t; t += Math.max(0.25 + t * 0.004, gap * 0.45); }
        if (hit) { for (let k = 0; k < 8; k++) { const m = (was + t) / 2; if (y + v.y * m > g.ground.height(x + v.x * m, z + v.z * m)) was = m; else t = m; } } D[j * w + i] = hit ? Math.min(65535, Math.round(t * 7)) : 65535; }
      await keep('depth.u16', b64(new Uint8Array(D.buffer))); }
    return says.join('\n') + ` fov ${cam.fov} aspect ${cam.aspect}`;
  }, at.split(':').map(Number), hours.split(',').map(Number), deep, keep);
  console.log(info);
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit();
