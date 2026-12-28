// Does a change of speed change the picture? The same places and the same moment of a ride, drawn both ways:  bash tools/turn.sh node tools/wobble/same.mjs <port> <prefix> '&query before' '&query after' [name=x:z:up:heading:pitch:hour or name=ride:x:z:heading:hour:km/h:pictures,...]
// 'keep' in place of '&query after': only lays down the pictures before; 'kept' in place of '&query before': compares with those (one page each, for a change of the code).
// Prints how far apart they are (of 255: mean, share of points more than 8 off) and writes both, and the difference eight times as strong, to shots/.
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const [, , port, pre, one, two, list = 'crete=-4231:331:1.7:350:-28:14.5,deep=-4353:364:1.7:350:-28:14.5,ride=ride:-4231:331:350:14.5:60:70'] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 620), names = [];
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: +(process.env.DPR ?? 2) } });
try {
  const all = [];
  for (const [n, query] of [['before', one], ['after', two]]) {
    if (query === 'keep') break;
    if (query === 'kept') { all.push(Object.fromEntries(list.split(',').map(s => s.split('=')[0]).map(q => [q, readFileSync(`shots/${pre}_${q}_before.png`).toString('base64')]))); continue; }
    const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(n, t); } };
    p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail|No warm/i.test(m.text()) || m.type() === 'error') && say(m.text()));
    await p.evaluateOnNewDocument(() => { let seed = 7; const own = Math.random; Error.stackTraceLimit = 3; Math.random = () => { if (new Error().stack.includes('generateUUID')) return own(); seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; /* names of three.js have dice of their own, or one more mesh changes the whole ride */ window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
    await p.goto(`http://localhost:${port}/?test&scale=1&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
    const shots = {};
    for (const s of list.split(',')) {
      const [name, v] = s.split('='), ride = v.startsWith('ride:'), at = v.replace('ride:', '').split(':').map(Number);
      shots[name] = await p.evaluate(async (at, ride) => {
        const g = game, cam = g.cam, P = g.play, wait = () => new Promise(requestAnimationFrame), Q = g.renderer.backend.device.queue; g.ui.show('ride'); document.getElementById('tip').style.display = 'none'; P.manual = true;
        if (ride) { let seed = 7; const own = Math.random; Math.random = () => { if (new Error().stack.includes('generateUUID')) return own(); seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const [x, z, h, hour, kmh, n] = at; g.setHour(hour); P.start(x, z, h * Math.PI / 180, kmh / 3.6); for (let i = 0; i < n; i++) { await wait(); const v = P.rider.vel, l = v.length(); if (l > 0.5) v.multiplyScalar(kmh / 3.6 / l); g.sim(1 / 60); g.frame(); } }
        else { const [x, z, up, head, pitch, hour] = at, a = head * Math.PI / 180, e = pitch * Math.PI / 180; P.start(x, z, a, 0); g.setHour(hour);
          for (let i = 0; i < 26; i++) { await wait(); g.sim(1 / 60); const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); g.terrain.light(g.sky, g.renderer, i < 2); g.frame(); } }
        const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height); c.getContext('2d').drawImage(g.renderer.domElement, 0, 0); await Q.onSubmittedWorkDone();
        const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t);
      }, at, ride);
      writeFileSync(`shots/${pre}_${name}_${n}.png`, Buffer.from(shots[name], 'base64'));
    }
    all.push(shots); await p.close();
  }
  const p = all[1] && (await b.newPage());
  for (const name in all[1]) {
    const [said, url] = await p.evaluate(async (a, b) => {
      const read = async t => { const m = await createImageBitmap(await (await fetch('data:image/png;base64,' + t)).blob()), c = new OffscreenCanvas(m.width, m.height), k = c.getContext('2d'); k.drawImage(m, 0, 0); return k.getImageData(0, 0, m.width, m.height); };
      const A = await read(a), B = await read(b), n = A.data.length / 4; let sum = 0, off = 0, light = 0;
      for (let i = 0; i < n; i++) { let d = 0; for (let j = 0; j < 3; j++) { const q = B.data[i * 4 + j] - A.data[i * 4 + j]; light += q / 3; d = Math.max(d, Math.abs(q)); A.data[i * 4 + j] = Math.min(255, Math.max(0, 128 + q * 8)); } sum += d; if (d > 8) off++; }
      const c = new OffscreenCanvas(A.width, A.height); c.getContext('2d').putImageData(A, 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768));
      return [`${(sum / n).toFixed(2)} apart, ${((off / n) * 100).toFixed(2)} % of points more than 8 off, ${(light / n).toFixed(2)} brighter`, btoa(t)];
    }, all[0][name], all[1][name]);
    writeFileSync(`shots/${pre}_${name}_apart.jpg`, Buffer.from(url, 'base64')); console.log(name.padEnd(8), said);
  }
} finally { await b.close(); }
process.exit(0);
