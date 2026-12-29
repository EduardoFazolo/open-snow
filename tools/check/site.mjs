// The website with real keys, mouse and thumb, on a phone, a wide and a tall screen side by side: does everything one can do work, and pictures of every state.
//   bash tools/turn.sh node tools/check/site.mjs <port> <prefix> [home,map] [phone,wide,tall]      about half a minute. MORE=5: as if five more mountains were ready. FONT=1: as on a device without Avenir
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
const [, , port, pre = 'site', pages = 'home,map', sizes = 'phone,wide,tall'] = process.argv,
  SIZE = { phone: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, wide: { width: 1512, height: 860, deviceScaleFactor: 2 }, tall: { width: 1080, height: 2560, deviceScaleFactor: 1 } },
  bad = [],
  wait = ms => new Promise(r => setTimeout(r, ms)),
  ready = JSON.parse(readFileSync('site/ready.json', 'utf8')),
  id = ready[0].id;
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({ headless: true, args: ['--mute-audio', '--enable-unsafe-webgpu', '--use-angle=metal'] });
async function page(size, more = {}) {
  const p = await (await b.createBrowserContext()).newPage(),
    note = s => bad.push(`${size}: ${s}`);
  await p.setViewport(SIZE[size]);
  p.on('pageerror', e => note(String(e.stack ?? e).slice(0, 400)));
  p.on('console', m => m.type() === 'error' && !/net::ERR|Failed to load/.test(m.text()) && note(m.text().slice(0, 300)));
  if (process.env.FONT) await p.evaluateOnNewDocument(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'body{font-family:Words,sans-serif!important}' }))));
  if (process.env.MORE || more.stop) {
    await p.setRequestInterception(true);
    p.on('request', r => {
      const u = new URL(r.url());
      if (more.stop?.test(u.pathname) && more.stopped !== false) return r.abort();
      if (process.env.MORE && u.pathname === '/site/ready.json') {
        const names = ['Zermatt', 'Chamonix', 'Les Trois Vallées', 'Grandvalira – Soldeu', 'Whistler Blackcomb', 'Niseko'];
        return r.respond({ contentType: 'text/javascript', body: `export default ${JSON.stringify([...ready, ...names.slice(0, +process.env.MORE).map((name, i) => ({ ...ready[0], name, id: ready[0].id + '?' + i, lat: 10 * i, lon: -140 }))]).replaceAll(/\?\d"/g, '"')}` });
      }
      r.continue();
    });
  }
  return Object.assign(p, {
    shot: n => p.screenshot({ path: `shots/${pre}_${size}_${n}.png` }),
    must: async (what, f, ...a) => (await p.evaluate(f, ...a)) || note(`NOT: ${what}`),
    tap: async q => { const h = await p.waitForSelector(q, { visible: true, timeout: 5000 }); size === 'phone' ? await h.tap() : await h.click(); }, // prettier-ignore
    note,
  });
}
const home = async size => {
  const p = await page(size), at = `http://localhost:${port}/home.html`; // prettier-ignore
  await p.goto(at, { waitUntil: 'load' });
  const quick = await p.evaluate(() => new Promise(r => { new PerformanceObserver(l => r(Math.round(l.getEntries().at(-1).startTime))).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => r(-1), 1500); })); // prettier-ignore
  console.log(`${size}: the largest thing stands after ${quick} ms`);
  await wait(1900);
  await p.shot('front');
  await p.must('nothing is wider than the screen', () => document.documentElement.scrollWidth <= innerWidth);
  await p.evaluate(() => scrollTo(0, 1e5));
  await wait(500);
  await p.shot('cards');
  await p.evaluate(() => scrollTo(0, 0));
  await p.tap('form');
  await wait(900);
  await p.shot('open');
  const type = async (text, ms = 700) => { await p.evaluate(() => { document.querySelector('#q').value = ''; }); await p.type('#q', text, { delay: 12 }); await wait(ms); }; // prettier-ignore
  const names = () => p.evaluate(() => [...document.querySelectorAll('.row>span:not(.num)>b')].map(e => e.textContent));
  await type('val tho');
  if (!/Val Thorens/.test((await names())[0])) p.note('val tho: ' + (await names()).slice(0, 3));
  await p.shot('valtho');
  await p.keyboard.press('Enter');
  await wait(700);
  await p.must('Enter shows what is known', () => !!document.querySelector('.facts .four'));
  await p.shot('facts');
  await type('japan');
  await p.shot('japan');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('ArrowDown');
  await p.must('the arrows go down the list', () => document.querySelectorAll('.row')[2].classList.contains('at') && document.activeElement.id === 'q');
  await type('matterhorn');
  await p.shot('matterhorn');
  await type('grandvalira');
  await type('qqqzz');
  await p.shot('nothing');
  await p.must('it says that there is nothing', () => /Nothing found/.test(document.querySelector('#told')?.textContent));
  await type('2 alp');
  await p.shot('ready');
  await p.must('a mountain with a map is a link to it', i => document.querySelector('.row.has')?.getAttribute('href') === `/map.html?m=${i}`, id);
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await wait(800);
  await p.must('Escape leads back to the front', () => !document.body.classList.contains('finding') && document.querySelector('#q').value === '');
  await p.goto(at + '?q=zermatt');
  await wait(1200);
  await p.must('a search has an address of its own', () => /Zermatt/.test(document.querySelector('.row b')?.textContent));
  await p.browserContext().close();
};
/** No line: the ready mountains are still found, it says what is wrong, and goes on by itself once the line is back. */
const cut = async size => {
  const more = { stop: /world/, stopped: true }, p = await page(size, more); // prettier-ignore
  await p.goto(`http://localhost:${port}/home.html`, { waitUntil: 'load' });
  await p.tap('form');
  await p.type('#q', 'alpes');
  await wait(600);
  await p.shot('cut');
  await p.must('it says that the line is gone and still finds the ready one', () => /connection/.test(document.querySelector('#told')?.textContent) && !!document.querySelector('.row.has'));
  more.stopped = false;
  await p.evaluate(() => dispatchEvent(new Event('online')));
  await wait(1200);
  await p.must('it goes on by itself', () => !document.querySelector('#told') && document.querySelectorAll('.row').length > 1);
  await p.browserContext().close();
};
const jobs = [];
for (const s of sizes.split(',')) if (pages.includes('home')) jobs.push(home(s).catch(e => bad.push(`${s}: ${e.stack}`)));
if (pages.includes('home')) jobs.push(cut('phone').catch(e => bad.push('cut: ' + e.stack)));
await Promise.all(jobs);
console.log(bad.length ? 'SITE FAILED\n' + [...new Set(bad)].join('\n') : 'site ok');
await b.close();
process.exit(bad.length ? 1 : 0);
