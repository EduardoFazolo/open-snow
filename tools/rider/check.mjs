import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/firn-rider';
fs.mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const b = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
  defaultViewport: { width: 960, height: 960 },
});
try {
  const p = await b.newPage();
  p.on('pageerror', console.error);
  p.on('console', m => {
    if (['warn', 'error'].includes(m.type())) console.log(m.text().slice(0, 1200));
  });
  await p.goto('http://localhost:' + server.httpServer.address().port + '/tools/rider/view.html');
  await p.waitForFunction('window.show', { timeout: 15000 });
  for (const name of ['front', 'close', 'back', 'left', 'right', 'air', 'landing', 'crash', 'silhouette', 'chase']) {
    await p.evaluate(n => show(n), name);
    await p.screenshot({ path: out + '/' + name + '.jpg', type: 'jpeg', quality: 95 });
  }
  console.log(await p.evaluate(() => bench()));
} finally {
  await b.close();
  await server.close();
}
