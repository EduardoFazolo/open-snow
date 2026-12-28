// What a difference costs that is made when the page starts (trees and their snow): pages of one browser take turns (queries between ;; and each is compared with the first), on the chip's own clock:  ALONE=1 bash tools/turn.sh node tools/wobble/pages.mjs <port> '&wobtrees=0;;' [name=x:z:up:heading:pitch:hour,...]
import puppeteer from '../chrome.mjs';
import { early, ready } from './stamps.mjs';
const [, , port, ways = '&wobtrees=0;;', list = 'larch=-5045:-1709:1.7:300:-8:14.6,wood=-4760:860:1.7:320:-10:14.6,close=-4749:915:1.7:320:-4:14.6'] = process.argv, queries = ways.split(';;'), rounds = +(process.env.ROUNDS ?? 6);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'], defaultViewport: { width: 1512, height: 860, deviceScaleFactor: 2 } });
try {
  const mid = (d, f = 0.5) => [...d].sort((a, b) => a - b)[(d.length * f) | 0];
  const pages = await Promise.all(queries.map(async query => {
    const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', String(e).slice(0, 300))); p.on('console', m => /error|invalid/i.test(m.text()) && console.log(m.text().slice(0, 600)));
    await p.evaluateOnNewDocument(early); await p.goto(`http://localhost:${port}/?test&scale=0.77&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 80000, polling: 500 }); await p.evaluate(ready); return p;
  }));
  for (const item of list.split(',')) {
    const [name, v] = item.split('='), at = v.split(':').map(Number), all = queries.map(() => []), order = queries.map((_, w) => w);
    for (let k = 0; k < rounds; k++) for (const w of k % 2 ? [...order].reverse() : order) {
      await pages[w].bringToFront();
      all[w].push(...await pages[w].evaluate(async ([x, z, up, head, pitch, hour], first) => {
        const g = game, P = g.play, a = head * Math.PI / 180, e = pitch * Math.PI / 180;
        if (first) { g.ui.show('ride'); P.manual = true; g.setHour(hour); P.start(x, z, a, 0); g.setHour(hour); }
        const y = g.ground.height(x, z) + up;
        for (let i = 0; i < (first ? 30 : 16); i++) { await new Promise(requestAnimationFrame); T.on = i > (first ? 23 : 9); T.nr = i; g.sim(1 / 1000); g.cam.position.set(x, y, z); g.cam.lookAt(x + Math.sin(a) * Math.cos(e), y + Math.sin(e), z - Math.cos(a) * Math.cos(e)); if (first && i < 2) g.terrain.light(g.sky, g.renderer, true); g.frame(); }
        T.on = false; await g.renderer.backend.device.queue.onSubmittedWorkDone(); return T.read();
      }, at, k === 0));
    }
    const total = d => mid(d.map(by => by['= first to last'])), part = (d, q) => mid(d.map(by => by[q] ?? 0)), short = q => q.replace(/ \d+$/, '');
    all.forEach((d, w) => {
      const group = d => d.map(by => { const o = {}; for (const q in by) o[short(q)] = (o[short(q)] ?? 0) + by[q]; return o; }), A = group(all[0]), B = group(d), names = [...new Set([...A, ...B].flatMap(Object.keys))].filter(q => q[0] !== '=');
      console.log(name.padEnd(6), (queries[w] || 'as it is').padEnd(16), total(d).toFixed(2), 'ms', w ? `more: ${(total(d) - total(all[0])).toFixed(2)} | ${names.map(q => [q, part(B, q) - part(A, q)]).filter(q => Math.abs(q[1]) > 0.05).sort((a, b) => b[1] - a[1]).map(([q, t]) => `${q} ${t.toFixed(2)}`).join(', ')}` : '');
    });
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(0);
