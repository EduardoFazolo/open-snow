import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/open-snow-r11-motion';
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
  for (const action of process.argv.length > 3 ? process.argv.slice(3) : ['turn', 'stop', 'jump', 'walk', 'powder']) {
    const pair = await page.evaluate(name => sequence(name), action);
    for (const [i, angle] of ['side', 'behind', 'front'].entries())
      fs.writeFileSync(out + '/' + action + '-' + angle + '.jpg', Buffer.from(pair[i].split(',')[1], 'base64'));
  }
  console.log(await page.evaluate(() => verifyHistory()));
} finally {
  await browser.close();
  await server.close();
}
