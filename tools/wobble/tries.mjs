// One start, the same places drawn several ways:  bash tools/turn.sh node tools/wobble/tries.mjs <port> <prefix> name=x:z:up:heading:pitch:hour,... 'now=;;dark=newSnow.bright=0.8' ['&query']   -> shots/<prefix>_<way>_<name>.jpg   (HIDE=1: without him)
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, ways = 'now=', query = '&day=clear'] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 620);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail|No warm/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const one of list.split(',')) {
    const [name, v] = one.split('='), n = v.split(':').map(Number); let first = true;
    for (const way of ways.split(';;')) {
      const cut = way.indexOf('='), called = way.slice(0, cut), js = way.slice(cut + 1);
      const data = await p.evaluate(async ([x, z, up, head, pitch, hour], hide, js, first) => {
        const g = game, cam = g.cam, a = head * Math.PI / 180, e = pitch * Math.PI / 180, wait = () => new Promise(requestAnimationFrame);
        if (first) { g.ui.show('ride'); g.play.start(x, z, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none'; if (hide) g.play.figure.root.visible = false; }
        new Function('newSnow', 'g', js)(globalThis.newSnow, g);
        for (let i = 0; i < (first ? 26 : 12); i++) { await wait(); g.sim(1 / 60); const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (first && i < 2) g.setHour(hour); if (globalThis.newSnow) newSnow.fast = true; g.terrain.light(g.sky, g.renderer, first && i < 2); g.frame(); }
        const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
        const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
        await g.renderer.backend.device.queue.onSubmittedWorkDone(); return [btoa(t), globalThis.newSnow?.exposure ? `exposure ${newSnow.exposure.value.toFixed(3)} light ${newSnow.there?.toFixed(3)} fill ${(newSnow.look.filled.value / newSnow.look.scale.value).toFixed(2)}` : ''];
      }, n, !!process.env.HIDE, js, first); first = false;
      writeFileSync(`shots/${pre}_${called}_${name}.jpg`, Buffer.from(data[0], 'base64')); console.log(called, name, data[1]);
    }
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit();
