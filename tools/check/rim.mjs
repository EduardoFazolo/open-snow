// His outline (src/outline.js) in the moments that are hard for it, on Ultra, cut out at full size, three pictures in a row each. bash tools/turn.sh node tools/check/rim.mjs <port> <prefix> ['&outline=0']; ONLY=fast,stop,eyes,eyestop,trees
import puppeteer from '../chrome.mjs'; import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [, , port, prefix, query = ''] = process.argv, b = await puppeteer.launch({ headless: true, protocolTimeout: 110000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE', String(e).slice(0, 300)));
await p.evaluateOnNewDocument(() => { let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
await p.goto(`http://localhost:${port}/?test&day=clear&people=0${query}`); await p.waitForFunction('window.game?.ready', { timeout: 100000 });
const only = process.env.ONLY?.split(',');
//            name     x     z     h    kmh hour first pictures, what he does, cut x,y,w,h
for (const [name, x, z, h, kmh, hour, first, n, act, cut] of [
  ['fast', -3980, 695, 352, 95, 14.5, 0, 60, 'i.steer=Math.sin(k/10)*0.9', [1150, 700, 700, 800]],
  ['stop', -3980, 695, 352, 60, 14.5, 0, 62, 'if(k>40)i.brake=1', [1150, 700, 700, 800]],
  ['eyes', -3980, 695, 352, 60, 14.5, 1, 62, 'i.steer=k>30?1:0', [600, 700, 1800, 1000]],
  ['eyestop', -3980, 695, 352, 60, 14.5, 1, 62, 'if(k>40)i.brake=1', [600, 700, 1800, 1000]],
  ['trees', -4592, -585, 354, 60, 14, 0, 60, 'i.steer=Math.sin(k/10)*0.9', [1150, 700, 700, 800]],
]) {
  if (only && !only.includes(name)) continue;
  const list = await p.evaluate(async ([x, z, h, kmh, hour, first, n, act, cut]) => {
    const g = game, wait = () => new Promise(r => requestAnimationFrame(r)), out = [], f = new Function('i', 'k', act); let s = 11; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); g.ui.show('ride'); if (!!g.play.first !== !!first) g.play.toggleView(); g.play.manual = true; g.setHour(hour); g.play.start(x, z, h * Math.PI / 180, kmh / 3.6); g.setHour(hour); g.terrain.light(g.sky, g.renderer, true);
    for (const k in g.play.rider.input) if (typeof g.play.rider.input[k] === 'number') g.play.rider.input[k] = 0;
    for (let k = 0; k < n + 3; k++) { await wait(); f(g.play.rider.input, k); g.sim(1 / 60); g.frame(); if (k < n) continue;
      const c = new OffscreenCanvas(cut[2], cut[3]); c.getContext('2d').drawImage(g.renderer.domElement, -cut[0], -cut[1]); const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); out.push(btoa(t)); }
    return out;
  }, [x, z, h, kmh, hour, first, n, act, cut]);
  list.forEach((t, i) => writeFileSync(`shots/${prefix}_${name}${i}.png`, Buffer.from(t, 'base64')));
}
await b.close(); process.exit(0);
