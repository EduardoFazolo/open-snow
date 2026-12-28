// Pictures of the snow of src/wobble/ (src/wobble/) from set places, sharp:  bash tools/turn.sh node tools/wobble/seats.mjs <port> <prefix> name=x:z:up:heading:pitch:hour[:1],... ['&query']   (:1 = heading counted from the sun; HIDE=1: without him)
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, query = '&day=clear'] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 620);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail|No warm/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const one of list.split(',')) {
    const [name, v] = one.split('='), n = v.split(':').map(Number);
    const data = await p.evaluate(async ([x, z, up, head, pitch, hour, by], hide) => {
      const g = game, cam = g.cam; g.setHour(hour); if (by) head += Math.atan2(g.sky.key.x, -g.sky.key.z) * 180 / Math.PI; // by = 1: heading counted from the sun
      const a = head * Math.PI / 180, e = pitch * Math.PI / 180, P = g.play, wait = () => new Promise(requestAnimationFrame);
      g.ui.show('ride'); P.start(x, z, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none';
      if (hide) P.figure.root.visible = false;
      for (let i = 0; i < 26; i++) { await wait(); g.sim(1 / 60); const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (i < 2) g.setHour(hour); if (i > 9 && globalThis.newSnow) newSnow.fast = true; g.terrain.light(g.sky, g.renderer, i < 2); g.frame(); }
      const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0);
      const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
      await g.renderer.backend.device.queue.onSubmittedWorkDone();
      return [btoa(t), `groomed ${g.ground.surface(x, z, 0).toFixed(2)} sun ${g.sky.elevation.toFixed(1)} scale ${globalThis.newSnow?.look?.scale.value.toFixed(3)} exposure ${globalThis.newSnow?.exposure?.value.toFixed(3)} gain ${g.sky.exposure.toFixed(2)} light here ${globalThis.newSnow?.there?.toFixed(3)} level ${globalThis.newSnow?.his?.toFixed(3)}`];
    }, n, !!process.env.HIDE);
    writeFileSync(`shots/${pre}_${name}.jpg`, Buffer.from(data[0], 'base64')); console.log(name, data[1]);
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(); // a finished run must not go on holding its turn
