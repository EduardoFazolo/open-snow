// The glitter of the snow of src/wobble/, looked at: towards the sun, away from it, close up, the sun itself, and while riding.   bash tools/turn.sh node tools/wobble/glints.mjs <port> <prefix> [toward,away,sun,close] ['&query']   (toward@-4231:331@b: at another place, with a name of its own)
// STEPS=8: eight pictures one frame apart while the eye moves on at MOVE metres a second. JS="...": run before each picture (g is the game, n the snow).
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list = 'toward,away,sun,close', query = '&day=clear'] = process.argv, { env } = process, W = +(env.W ?? 1000), H = +(env.H ?? 620);
const AT = (env.AT ?? '-4353:364').split(':').map(Number), HOUR = +(env.HOUR ?? 15.6);
// up over the snow, turned from the sun (degrees), pitch
const SEATS = { toward: [1.7, 12, -26], away: [1.7, 180, -30], sun: [1.2, 6, 3], close: [0.3, 25, -52], near: [0.75, 20, -62], side: [1.7, 90, -30] };
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail|No warm/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const one of list.split(',')) {
    const [name, spot, tag = ''] = one.split('@');
    const data = await p.evaluate(async ([x0, z0], [up, off, pitch], hour, js, steps, move) => {
      const g = game, n = newSnow, cam = g.cam, P = g.play, wait = () => new Promise(requestAnimationFrame), out = [], num = async b => { const d = g.renderer.backend.device, c = d.createBuffer({ size: 16, usage: 9 }), e = d.createCommandEncoder(); e.copyBufferToBuffer(b, 0, c, 0, 16); d.queue.submit([e.finish()]); await c.mapAsync(1); const v = new Uint32Array(c.getMappedRange())[1]; c.destroy(); return v; };
      g.ui.show('ride'); g.setHour(hour); const k = g.sky.key, a = Math.atan2(k.x, -k.z) + off * Math.PI / 180, e = pitch * Math.PI / 180;
      P.start(x0, z0, a, 0); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false;
      if (js) new Function('g', 'n', js)(g, n);
      let x = x0 + Math.sin(a) * 1.2, z = z0 - Math.cos(a) * 1.2;
      const shoot = async () => {
        const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
        const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); out.push(btoa(t)); };
      for (let i = 0; i < 14 + steps; i++) { await wait(); g.sim(1 / 60); if (steps > 1) { x += Math.sin(a) * move / 60; z -= Math.cos(a) * move / 60; } const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); g.terrain.light(g.sky, g.renderer, i < 2); g.frame(); if (i >= 14) await shoot(); }
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      return [out, `${(await globalThis.PROBE?.()) ?? ''}sun ${g.sky.elevation.toFixed(1)} scale ${n.look.scale.value.toFixed(3)} exposure ${n.exposure.value.toFixed(3)} glints ${n.glints ? await num(n.glints.todo) : await num(n.layers.find(l => l.dots).todo)} stars ${await num(n.layers.find(l => l.shapes).todo)}`];
    }, spot ? spot.split(':').map(Number) : AT, SEATS[name], HOUR, env.JS, +(env.STEPS ?? 1), +(env.MOVE ?? 28));
    data[0].forEach((d, i) => writeFileSync(`shots/${pre}_${name}${tag}${data[0].length > 1 ? '_' + i : ''}.jpg`, Buffer.from(d, 'base64'))); console.log(name, data[1]);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(); // a finished run must not go on holding its turn
