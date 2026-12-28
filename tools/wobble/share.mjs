// How much of the snow is painted in one picture of a ride, and how much rests (`resting` in src/terrain-view.js)?
//   bash tools/turn.sh node tools/wobble/share.mjs <port> <prefix> name=x:z:heading:hour:km/h,... ['now=;;more=g.aa.rests.calm.value=0.3']
// Writes shots/<prefix>_<name>_<way>.png: dark blue rests, white snow painted, red everything else.
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, seats, ways = 'now='] = process.argv;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 170000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
try {
  const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', String(e).slice(0, 600)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=${process.env.SCALE ?? 0.77}&day=clear`); await p.waitForFunction('window.game?.ready', { timeout: 80000 });
  for (const s of seats.split(',')) for (const way of ways.split(';;')) {
    const [name, v] = s.split('='), cut = way.indexOf('=');
    const r = await p.evaluate(async ([x, z, h, hour, kmh], js) => {
      const g = game, P = g.play, R = P.rider, D = g.renderer.backend.device, Q = D.queue, wait = () => new Promise(requestAnimationFrame);
      g.ui.show('ride'); P.manual = true; new Function('g', 'T', 'S', js)(g, g.terrain, globalThis.newSnow);
      g.setHour(hour); P.start(x, z, (h * Math.PI) / 180, kmh / 3.6); g.terrain.light(g.sky, g.renderer, true);
      const sum = [0, 0, 0], N = 6; let url;
      for (let i = 0; i < 60 + N * 7; i++) {
        const l = R.vel.length(); if (l > 0.5) R.vel.multiplyScalar(kmh / 3.6 / l); await wait(); g.sim(1 / 60); g.frame(); if (i % 3 === 0) await Q.onSubmittedWorkDone();
        if (i < 60 || (i - 60) % 7) continue;
        const t = g.renderer.backend.get(g.aa.beautyNode.value).texture, w = t.width, hh = t.height, row = Math.ceil((w * 8) / 256) * 256, buf = D.createBuffer({ size: row * hh, usage: 9 }), e = D.createCommandEncoder();
        e.copyTextureToBuffer({ texture: t }, { buffer: buf, bytesPerRow: row }, [w, hh]); Q.submit([e.finish()]); await buf.mapAsync(1);
        const d = new Uint16Array(buf.getMappedRange()), c = new OffscreenCanvas(w, hh), k = c.getContext('2d'), I = k.createImageData(w, hh);
        for (let y = 0; y < hh; y++) for (let q = 0; q < w; q++) { const a = d[(y * row) / 2 + q * 4 + 3], o = (y * w + q) * 4, n = a > 0xe000 ? 0 : a >= 0x3e00 && a <= 0x4240 ? 1 : 2; sum[n]++; I.data.set(n === 0 ? [30, 50, 120, 255] : n === 1 ? [255, 255, 255, 255] : [150, 40, 30, 255], o); }
        buf.unmap(); buf.destroy();
        if (i === 60 + (N - 1) * 7) { k.putImageData(I, 0, 0); const u = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 32768) s += String.fromCharCode(...u.subarray(j, j + 32768)); url = btoa(s); }
      }
      return { sum, url };
    }, v.split(':').map(Number), way.slice(cut + 1));
    const all = r.sum.reduce((a, q) => a + q), of = i => `${((r.sum[i] / all) * 100).toFixed(0)} %`;
    console.log(name.padEnd(8), way.slice(0, cut).padEnd(8), 'snow painted', of(1), ' resting', of(0), ' everything else', of(2));
    writeFileSync(`shots/${pre}_${name}_${way.slice(0, cut)}.png`, Buffer.from(r.url, 'base64'));
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
