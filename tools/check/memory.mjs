// Main memory the running game holds, after cleaning up. bash tools/turn.sh node tools/check/memory.mjs <port> [port2 ...]
// "maps" are the raw buffers (heights, rock, trees, buildings), "objects" everything else in JavaScript. The graphics chip's own memory is not in it.
import puppeteer from 'puppeteer-core';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
for (const port of process.argv.slice(2)) {
  const b = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=960,540'],
    defaultViewport: { width: 960, height: 540 },
  });
  try {
    const p = await b.newPage(),
      bad = [];
    p.on('pageerror', e => bad.push(String(e).slice(0, 300)));
    p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 300)));
    await p.goto(`http://localhost:${port}/?test&scale=0.7`);
    await p.waitForFunction('window.game?.ready', { timeout: 60000 });
    await p.evaluate(async () => {
      game.ui.show('ride');
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame);
        game.sim(1 / 60);
        game.frame();
      }
      await game.renderer.backend.device.queue.onSubmittedWorkDone();
    });
    const c = await p.createCDPSession();
    for (let i = 0; i < 3; i++) await c.send('HeapProfiler.collectGarbage');
    const u = await c.send('Runtime.getHeapUsage'),
      mb = v => (v === undefined ? 'unknown' : (v / 1e6).toFixed(0) + ' MB');
    console.log(port, 'maps', mb(u.backingStorageSize), ', objects', mb(u.usedSize), bad.length ? 'ERRORS ' + bad[0] : '');
  } finally {
    await b.close();
  }
}
process.exit(0);
