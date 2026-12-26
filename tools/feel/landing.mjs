// A hard landing in powder, six moments a try. He must stay visible, and the snow must open like two wings of torn pieces, never a fog. No try is like the other: look at three.
//   bash tools/turn.sh node tools/feel/landing.mjs <port> <out.jpg> [hour] ['&query'] ['a=1;;b=1;;c=1'] [sun|deep|run]     each part is a name and a line of code run in the page before it, to compare settings
import puppeteer from '../chrome.mjs'; import { writeFileSync } from 'node:fs';
const [, , port, out, hour = 15, query = '&day=clear', vars = 'a=1;;b=1;;c=1', place = 'sun'] = process.argv;
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=540,720'], defaultViewport: { width: 540, height: 720, deviceScaleFactor: 2 } });
const stop = setTimeout(() => (b.process()?.kill(), process.exit(2)), 108000);
try { const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 300)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&scale=1${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 }); await p.addStyleTag({ content: '#ui,#load{opacity:0!important;transition:none!important}' });
  const V = vars.split(';;').map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; });
  const url = await p.evaluate(async (V, hour, place) => { const g = game, P = g.play, raf = () => new Promise(requestAnimationFrame), M = 6, c = new OffscreenCanvas(480 * M, 480 * V.length), k = c.getContext('2d'); g.ui.show('ride'); P.manual = true; if (P.first) P.toggleView(); g.setHour(hour); 
    const at = { sun: [2352, 733, -141, 16.6, [[0.6, 1.6, 'melon']]], run: [-4231, 331, 350, 15, []], deep: [2440, 40, 200, 16, []] }[place];
    for (const [j, [name, js]] of V.entries()) { (0, eval)(js); g.terrain.light(g.sky, g.renderer, true); P.start(at[0], at[1], at[2] * Math.PI / 180, at[3]); let n = -1, was = false, seen = 0;
      for (let i = 0; i < 300 && seen < M; i++) { const t = i / 60; Object.assign(P.rider.input, { tuck: 1, steer: 0, jump: place === 'sun' ? t > .6 && t < 1.6 : t > .5 && t < 1.2, grab: place === 'sun' && t > .6 && t < 1.6 ? 'melon' : '' }); g.sim(1 / 60); const air = !P.rider.grounded; if (was && !air && t > 1.2 && n < 0) n = 0; was = air; if (t > 0.9) { await raf(); g.frame(); }
        if (n >= 0) { if (n % 5 === 1) { const w = g.renderer.domElement; k.drawImage(w, 0, w.height * .25, w.width, w.width, seen * 480, j * 480, 480, 480); if (!seen) { k.fillStyle = '#000'; k.font = '30px sans-serif'; k.fillText(name, 10, j * 480 + 34); } seen++; } n++; } if (t > 0.9) await g.renderer.backend.device.queue.onSubmittedWorkDone(); } }
    const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); }, V, +hour, place);
  writeFileSync(out, Buffer.from(url, 'base64'));
} finally { clearTimeout(stop); await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); } process.exit(0);
