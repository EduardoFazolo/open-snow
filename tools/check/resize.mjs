// The window gets another size and the level changes while he rides: does a picture still come every time, and is it whole?
//   node tools/check/resize.mjs <port> ['&query']
import puppeteer from '../chrome.mjs';
const [port = '5173', query = ''] = process.argv.slice(2);
const b = await puppeteer.launch({ headless: true, protocolTimeout: 200000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'], defaultViewport: { width: 900, height: 560, deviceScaleFactor: 1 } });
let bad = 0;
try {
  const p = await b.newPage(), said = new Set();
  p.on('pageerror', e => said.add(String(e).slice(0, 200))); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && said.add(m.text().slice(0, 200)));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; });
  await p.goto(`http://localhost:${port}/?test&hour=14.6&day=clear${query}`); await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  await p.evaluate(() => { game.ui.show('ride'); game.play.manual = true; game.play.start(-4231, 331, 6, 8); });
  const look = async name => {
    const [fails, light] = await p.evaluate(async () => {
      let fails = 0; const c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d', { willReadFrequently: true });
      for (let i = 0; i < 12; i++) { await new Promise(requestAnimationFrame); try { game.sim(1 / 60); game.frame(); x.drawImage(game.renderer.domElement, 0, 0, 60, 40); } catch { fails++; } await game.renderer.backend.device.queue.onSubmittedWorkDone(); }
      const d = x.getImageData(0, 0, 60, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i + 1]; return [fails, s / (d.length / 4)];
    });
    const ok = !fails && light > 60 && !said.size; bad += !ok; console.log(`${ok ? 'ok ' : 'BAD'} ${name}: ${fails} of 12 pictures failed, brightness ${light.toFixed(0)}${said.size ? ' | ' + [...said].join(' | ') : ''}`); said.clear();
  };
  await look('start');
  for (const [w, h] of [[1200, 700], [500, 800], [900, 560]]) { await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await new Promise(r => setTimeout(r, 300)); await look(`window ${w}x${h}`); }
  for (const level of ['low', 'medium', 'high', 'ultra']) { await p.evaluate(l => { game.graphics.try(l); }, level); await look('level ' + level); }
} finally { await b.close(); }
process.exit(bad ? 1 : 0);
