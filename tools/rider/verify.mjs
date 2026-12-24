import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/open-snow-rider-detail';
fs.mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
  defaultViewport: { width: 960, height: 960 },
});
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  page.on('console', m => {
    if (['warn', 'error'].includes(m.type())) console.log(m.text().slice(0, 1200));
  });
  await page.goto('http://localhost:' + server.httpServer.address().port + '/tools/rider/view.html');
  await page.waitForFunction('window.show');
  if (!process.argv.includes('--poses'))
    for (const name of [
      'board',
      'helmet',
      'palm',
      'carveFront',
      'skidFront',
      'airFront',
      'back',
      'side',
      'close',
      'chase',
      'left',
      'right',
      'air',
      'landing',
      'skid',
      'idle',
      'boot',
      'glove',
    ]) {
      await page.evaluate(n => show(n), name);
      await page.screenshot({ path: out + '/' + name + '.jpg', type: 'jpeg', quality: 96 });
    }
  for (const angle of ['rear', 'profile'])
    for (const name of ['idle', 'right', 'skid', 'air', 'landing']) {
      await page.evaluate((n, a) => show(n, a), name, angle);
      await page.screenshot({
        path: out + '/' + angle + '-' + (name === 'right' ? 'carve' : name) + '.jpg',
        type: 'jpeg',
        quality: 96,
      });
    }
  console.log(await page.evaluate(() => verifyHistory()));
} finally {
  await browser.close();
  await server.close();
}
