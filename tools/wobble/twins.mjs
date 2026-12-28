// Is a quicker way of drawing really the same picture? One page, time stands still, the same view drawn both ways and once more the first way (what the drawing itself wavers):
//   bash tools/turn.sh node tools/wobble/twins.mjs <port> <prefix> name=x:z:up:heading:pitch:hour,... 'game.terrain.slim=false' 'game.terrain.slim=true' ['&query']   (the two scripts switch there and back)
// Prints how far they are apart (of 255) and where most; writes shots/<prefix>_<name>_{a,b,off}.jpg where a point is more than 6 off.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, there, back, query = '&day=clear'] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 620);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => /error|invalid|fail/i.test(m.text()) && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1&rest=0${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const one of list.split(',')) {
    const [name, v] = one.split('='), n = v.split(':').map(Number);
    const r = await p.evaluate(async ([x, z, up, head, pitch, hour], there, back) => {
      const g = game, cam = g.cam, a = head * Math.PI / 180, e = pitch * Math.PI / 180, wait = () => new Promise(requestAnimationFrame), Q = g.renderer.backend.device.queue;
      g.ui.show('ride'); g.play.start(x, z, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none';
      const draw = async (times, dt) => { for (let i = 0; i < times; i++) { await wait(); g.sim(dt); const y = g.ground.height(x, z) + up; cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (globalThis.newSnow) newSnow.fast = true; g.terrain.light(g.sky, g.renderer, dt > 0 && i < 2); g.frame(); } };
      const E = g.renderer.domElement, c = new OffscreenCanvas(E.width, E.height), k = c.getContext('2d', { willReadFrequently: true });
      const take = async () => { await draw(32, 0); k.drawImage(E, 0, 0); await Q.onSubmittedWorkDone(); return k.getImageData(0, 0, E.width, E.height).data; };
      await draw(40, 1 / 60); await draw(20, 0);
      const A = await take(); (0, eval)(there); const B = await take(); (0, eval)(back); const C = await take();
      const far = (P, R) => { let sum = 0, top = 0, at = 0, two = 0, six = 0, any = 0; for (let i = 0; i < P.length; i += 4) { const d = Math.max(Math.abs(P[i] - R[i]), Math.abs(P[i + 1] - R[i + 1]), Math.abs(P[i + 2] - R[i + 2])); sum += d; if (d > top) (top = d), (at = i / 4); any += d > 0; two += d > 2; six += d > 6; } const N = P.length / 4; return { mean: sum / N, top, at: [at % E.width, (at / E.width) | 0], any: any / N, two: two / N, six }; };
      const pic = async D => { k.putImageData(new ImageData(D, E.width, E.height), 0, 0); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t); };
      const off = far(A, B), own = far(A, C); let pics = null;
      if (off.six) { const O = new Uint8ClampedArray(A.length); for (let i = 0; i < A.length; i += 4) { for (let q = 0; q < 3; q++) O[i + q] = Math.abs(A[i + q] - B[i + q]) * 12; O[i + 3] = 255; } pics = { a: await pic(A), b: await pic(B), off: await pic(O) }; }
      return { off, own, pics };
    }, n, there, back);
    const line = q => `mean ${q.mean.toFixed(3)}, most ${q.top} at ${q.at}, changed at all ${(q.any * 100).toFixed(1)} %, by more than 2: ${(q.two * 100).toFixed(2)} %, more than 6: ${q.six} points`;
    console.log(`${name.padEnd(8)} apart: ${line(r.off)}\n${''.padEnd(8)} itself: ${line(r.own)}`);
    for (const [q, d] of Object.entries(r.pics ?? {})) writeFileSync(`shots/${pre}_${name}_${q}.jpg`, Buffer.from(d, 'base64'));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit();
