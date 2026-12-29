// Pictures of dense.html: snow drawn as a dense little cloud beside the present look, the same moment.
//   bash tools/turn.sh node tools/wobble/dense.mjs <port> <prefix> a,b,c eye,low low,middle,against,shade      W=1080 H=720 TIMES=48 JS='look.body.value.x=0.01' (runs before every picture)
//   ALONE=1 bash tools/turn.sh node tools/wobble/dense.mjs <port> speed a,b,c eye,low low                       what painting the ground costs, by turns, at the dots the game paints on 1512 x 860 twice as sharp
import puppeteer from '../chrome.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [, , port, pre, ways = 'a,b,c', cams = 'eye,low', suns = 'low'] = process.argv, { W = 1080, H = 720, TIMES = 48, JS, DIR = 'shots', ROUNDS = 24 } = process.env;
mkdirSync(DIR, { recursive: true });
const b = await puppeteer.launch({ headless: true, protocolTimeout: 100000, args: ['--enable-unsafe-webgpu', '--mute-audio', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization'], defaultViewport: { width: 640, height: 400, deviceScaleFactor: 1 } });
let bad = 0;
try {
  const p = await b.newPage(), seen = new Set(), say = t => { t = t.slice(0, 2500); if (!seen.has(t) && seen.size < 8) { seen.add(t); console.log(t); bad = 1; } };
  p.on('pageerror', e => say('ERR ' + (e.stack ?? e))); p.on('console', m => !/404/.test(m.text()) && (/error|invalid|fail/i.test(m.text()) || m.type() === 'error') && say(m.text()));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/dense.html?still&sun=${suns.split(',')[0]}`); await p.waitForFunction('window.dense?.ready', { timeout: 60000 });
  for (const sun of suns.split(',')) for (const cam of cams.split(',')) {
    if (pre === 'speed') { console.log(sun, cam, JSON.stringify(await p.evaluate(o => dense.speed(o), { sun, cam, ways: ways.split(','), rounds: +ROUNDS }))); continue; }
    for (const way of ways.split(',')) {
      const data = await p.evaluate(async o => { const c = await dense.still(o), u = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let j = 0; j < u.length; j += 32768) t += String.fromCharCode(...u.subarray(j, j + 32768)); return btoa(t); }, { way, cam: cam.includes(':') ? cam.split(':').map(Number) : cam, sun, times: +TIMES, width: +W, height: +H, js: JS });
      const file = `${DIR}/${pre}_${sun.replace(':', '-')}_${cam.replaceAll(':', '_')}_${way}.png`; writeFileSync(file, Buffer.from(data, 'base64')); console.log(file);
    }
  }
} finally { await Promise.race([b.close(), new Promise(done => setTimeout(done, 5000))]); }
process.exit(bad);
