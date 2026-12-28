// Does one see where the snow maps end? Draws a place with and without them and compares brightness and colour of the same snow:
//   bash tools/turn.sh node tools/wobble/edge.mjs <port> <prefix> name=x:z:up:heading:pitch:hour[:1],... ['&query'] ["js before"]    (:1 = heading counted from the sun)
// Prints, for rings of distance, the mean brightness (0..255) with maps | without | as told apart by colour (r,g,b with / without). Near 1.00 the border cannot show.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, list, query = '&day=clear', before = ''] = process.argv, W = +(process.env.W ?? 1000), H = +(process.env.H ?? 560);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: W, height: H, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 1500); if (!seen.has(t) && seen.size < 12) { seen.add(t); console.log(t); } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => (/error|invalid|fail/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  if (before) await p.evaluate(before);
  for (const one of list.split(',')) {
    const [name, v] = one.split('='), n = v.split(':').map(Number);
    const out = await p.evaluate(async ([x, z, up, head, pitch, hour, by]) => {
      const g = game, cam = g.cam, look = newSnow.look, wait = () => new Promise(requestAnimationFrame); g.setHour(hour);
      if (by) head += Math.atan2(g.sky.key.x, -g.sky.key.z) * 180 / Math.PI;
      const a = head * Math.PI / 180, e = pitch * Math.PI / 180, P = g.play, pics = [], raw = [];
      g.ui.show('ride'); P.start(x, z, a, 0); g.setHour(hour); document.getElementById('tip').style.display = 'none'; P.figure.root.visible = false;
      const y = g.ground.height(x, z) + up, follow = Object.getPrototypeOf(look).follow; let gone = false;
      look.follow = function (...q) { follow.apply(this, q); if (gone) this.mids.value.set(1e6, 1e6, 1e6, 1e6); };
      const one = async t => { await wait(); g.sim(1 / 60); cam.position.set(x, y, z); cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (t < 2) g.setHour(hour); if (t < 1) g.terrain.light(g.sky, g.renderer, true); await g.frame(1 / 60, true); };
      for (const off of [false, true]) { gone = off; for (let i = 0; i < (off ? 12 : 26); i++) await one(i + (off ? 9 : 0));
        const c = new OffscreenCanvas(g.renderer.domElement.width, g.renderer.domElement.height), t = c.getContext('2d'); t.drawImage(g.renderer.domElement, 0, 0); raw.push(t.getImageData(0, 0, c.width, c.height));
        const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); pics.push(btoa(s));
        await g.renderer.backend.device.queue.onSubmittedWorkDone(); }
      // rings of distance: where the ray of each point meets the ground
      const [A, B] = raw, w = A.width, h = A.height, rings = [[4, 6], [7, 12], [12, 20], [20, 32], [32, 43], [52, 80]].map(r => ({ r, n: 0, a: [0, 0, 0], b: [0, 0, 0] })), T = cam.position.clone();
      for (let j = 4; j < h; j += 9) for (let i = 4; i < w; i += 9) { T.set(i / w * 2 - 1, 1 - j / h * 2, 0.5).unproject(cam).sub(cam.position).normalize(); if (T.y > -0.01) continue; let s = 1; while (s < 90 && cam.position.y + T.y * s > g.ground.height(x + T.x * s, z + T.z * s)) s *= 1.02;
        const m = rings.find(q => s >= q.r[0] && s < q.r[1]); if (!m) continue; m.n++; const k = (j * w + i) * 4; for (let c = 0; c < 3; c++) { m.a[c] += A.data[k + c]; m.b[c] += B.data[k + c]; } }
      delete look.follow;
      return { pics, sun: g.sky.elevation, rings: rings.filter(q => q.n > 20).map(q => ({ r: q.r, a: q.a.map(v => v / q.n), b: q.b.map(v => v / q.n) })) };
    }, n);
    ['with', 'without'].forEach((t, i) => writeFileSync(`shots/${pre}_${name}_${t}.jpg`, Buffer.from(out.pics[i], 'base64')));
    console.log(`${name} (sun ${out.sun.toFixed(0)}): ` + out.rings.map(({ r, a, b }) => { const m = q => (q[0] + q[1] + q[2]) / 3; return `${r.join('-')} m ${m(a).toFixed(0)}|${m(b).toFixed(0)} ${a.map((v, i) => (v / b[i]).toFixed(2)).join(',')}`; }).join('   '));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit();
