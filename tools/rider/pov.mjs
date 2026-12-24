import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const out = process.argv[2] || '/tmp/firn-pov';
fs.mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
  defaultViewport: { width: 960, height: 600 },
});
try {
  const page = await browser.newPage();
  page.on('pageerror', console.error);
  page.on('console', m => {
    if (['warn', 'error'].includes(m.type())) console.log(m.text().slice(0, 800));
  });
  await page.goto('http://localhost:' + server.httpServer.address().port + '/tools/rider/view.html');
  await page.waitForFunction('window.pov', { timeout: 15000 });
  const shot = async (name, i) => {
    const data = await page.evaluate(([name, i]) => pov(name, i), [name, i]);
    if ((name === 'piste' && i === 4) || (name === 'straight' && i === 3)) {
      const mask = await page.evaluate(() => window.silhouette);
      fs.writeFileSync(out + '/' + name + '-shadow.jpg', Buffer.from(mask.split(',')[1], 'base64'));
    }
    fs.writeFileSync(out + '/' + name + i + '.jpg', Buffer.from(data.split(',')[1], 'base64'));
  };
  for (const name of ['left', 'right', 'skid', 'air', 'straight']) for (let i = 0; i < 6; i++) await shot(name, i);
  if (!process.argv.includes('--ride')) {
    for (const name of ['piste', 'powder']) for (let i = 0; i < 8; i++) await shot(name, i);
    for (const walk of [false, true]) console.log(await page.evaluate(w => povBench(w), walk));
  }
} finally {
  await browser.close();
  await server.close();
}
