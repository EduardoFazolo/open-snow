// The website with real keys, mouse and thumb, on a phone, a wide and a tall screen side by side: does everything one can do work, and pictures of every state.
// home: the search. parts: the whole front page from top to bottom, everything on it that can be touched. embed: the map on somebody else's page.
//   bash tools/turn.sh node tools/check/site.mjs <port> <prefix> [home,parts,embed,map,flat,hands] [phone,wide,tall,small,pad]      about half a minute each. MORE=5: as if five more mountains were ready. FONT=1: as on a device without Avenir
import puppeteer from '../chrome.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { card } from '../../site/page.js';
import { Finder } from '../../site/find.js';
const [, , port, pre = 'site', pages = 'home,parts,embed,map', sizes = 'phone,wide,tall'] = process.argv,
  SIZE = { phone: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, wide: { width: 1512, height: 982, deviceScaleFactor: 2 }, tall: { width: 1080, height: 2560, deviceScaleFactor: 1 }, small: { width: 360, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, pad: { width: 768, height: 1024, deviceScaleFactor: 1, hasTouch: true } },
  bad = [],
  wait = ms => new Promise(r => setTimeout(r, ms)),
  ready = JSON.parse(readFileSync('site/ready.json', 'utf8')),
  id = ready[0].id,
  other = new Finder(JSON.parse(readFileSync('public/world/index.json', 'utf8')), ready).known(ready.length + 9).find(h => !h.resort.ready).resort.name; // the first one of the world without a map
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
      if (process.env.MORE && /^\/(site\/ready\.json|home\.html)$/.test(u.pathname)) {
        const names = ['Zermatt', 'Chamonix', 'Les Trois Vallées', 'Grandvalira – Soldeu', 'Whistler Blackcomb', 'Niseko'],
          all = [...ready, ...names.slice(0, +process.env.MORE).map((name, i) => ({ ...ready[0], name, lat: 10 * i, lon: -140 }))];
        if (u.pathname === '/site/ready.json') return r.respond({ contentType: 'text/javascript', body: `export default ${JSON.stringify(all)}` });
        return void fetch(u).then(async f => r.respond({ contentType: 'text/html', body: (await f.text()).replace(/(<section id="ready">.*?<ul>).*?<\/ul>/s, (_, a) => `${a}${all.map(card).join('')}</ul>`) }));
      }
      r.continue();
    });
  }
  return Object.assign(p, {
    shot: n => p.screenshot({ path: `shots/${pre}_${size}_${n}.png` }),
    must: async (what, f, ...a) => { for (let i = 0; i < 20; i++) { if (await p.evaluate(f, ...a)) return; await wait(200); } note(`NOT: ${what}`); }, // prettier-ignore; a busy computer is given 4 s
    tap: async q => { const h = await p.waitForSelector(q, { visible: true, timeout: 15000 }); size === 'phone' ? await h.tap() : await h.click(); }, // prettier-ignore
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
  await p.tap('form');
  await wait(900);
  await p.shot('open');
  const type = async (text, ms = 700) => { await p.evaluate(() => { document.querySelector('#q').value = ''; }); await p.type('#q', text, { delay: 12 }); await wait(ms); }; // prettier-ignore
  const names = () => p.evaluate(() => [...document.querySelectorAll('.row>span:not(.num)')].map(e => e.textContent));
  await type('val tho');
  if (!/Val Thorens/.test((await names())[0])) p.note('val tho: ' + (await names()).slice(0, 3));
  await p.shot('valtho');
  await type(other);
  if (!(await names())[0]?.startsWith(other)) p.note(`${other}: ` + (await names()).slice(0, 3));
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
/** The front page from top to bottom, with the thumb or the mouse: every part is seen, and what it shows can be done there. */
const parts = async size => {
  const p = await page(size), touch = !!SIZE[size].hasTouch, { width: W, height: H } = SIZE[size]; // prettier-ignore
  await p.browserContext().overridePermissions(`http://localhost:${port}`, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']).catch(() => {});
  await p.evaluateOnNewDocument(() => { const c = navigator.clipboard, own = c.writeText.bind(c); c.writeText = t => own(t).then(() => void (window.copied = t)); }); // the pages of this check share one clipboard
  await p.goto(`http://localhost:${port}/home.html`, { waitUntil: 'load' });
  await wait(700);
  await p.shot('first');
  await p.must('nothing is wider than the screen', () => document.documentElement.scrollWidth <= innerWidth);
  await p.must('the search lies on the first screen', () => document.querySelector('form').getBoundingClientRect().bottom < innerHeight);
  await p.waitForFunction(() => document.querySelector('#living .on'), { timeout: 20000 }).catch(async () => {
    const why = await p.evaluate(async () => { let n = 0, on = true; const f = () => on && (n++, requestAnimationFrame(f)); f(); await new Promise(r => setTimeout(r, 2000)); on = false; return `${n / 2} pictures a second, chip taken away: ${[...document.querySelectorAll('#living canvas')].map(c => c.getContext('webgl2')?.isContextLost())}`; }); // prettier-ignore
    throw new Error(`the mountain behind did not come alive in 20 s (${why})`);
  });
  await wait(1300);
  await p.shot('alive');
  const h0 = await p.evaluate(() => window.living.hour);
  /** Down the page as a thumb goes, so that everything on the way comes. low: until the end of it stands at the bottom of the screen. */
  const to = async (q, low, ms = 900) => { await p.evaluate(async (q, low) => { const r = document.querySelector(q).getBoundingClientRect(), a = scrollY, b = a + (low ? r.bottom - innerHeight : r.top); for (let i = 1; i <= 14; i++) scrollTo(0, a + ((b - a) * i) / 14), await new Promise(requestAnimationFrame); }, q, low); await wait(ms); }; // prettier-ignore
  await p.must('the sun comes up', h => window.living.hour > h - 1e-9 && window.living.hour > 8, h0);
  await to('#ready');
  await p.shot('ready');
  await p.must('every mountain with a map has its picture', n => document.querySelectorAll('.card').length === n, ready.length + +(process.env.MORE ?? 0));
  if (size === 'phone' || size === 'small') {
    await p.evaluate(() => document.querySelector('#ready li:last-child').scrollIntoView({ block: 'nearest', inline: 'start', behavior: 'instant' }));
    await wait(700);
    await p.shot('readylast');
  } else {
    await to('#ready', true);
    await p.shot('readylast');
  }
  await to('#quick', true, 3200);
  await p.shot('quick');
  const next = ready.at(-1).id;
  await p.tap(`#quick a[data-id="${next}"]`);
  await p.waitForFunction(() => document.querySelector('#quick em'), { timeout: 20000 }).catch(() => p.note('NOT: another mountain opens on the spot'));
  console.log(`${size}: another mountain stands after ${await p.evaluate(() => document.querySelector('#quick em')?.textContent)}`);
  await wait(1700);
  await p.shot('quickother');
  await p.must('it is the one that was asked for, and the only one that lives', i => window.living.about.id === i && document.querySelectorAll('#living .on canvas').length === 2 && document.querySelector('.onward').getAttribute('href') === `/map.html?m=${i}`, next); // the map and the sheet of its words
  await to('#sun', true, 3500);
  const at = await p.evaluate(() => { const e = document.querySelector('#hour'), r = e.getBoundingClientRect(); return [r.left + 23 + ((e.value - e.min) / (e.max - e.min)) * (r.width - 46), r.top + r.height / 2, r.right - 40]; }); // prettier-ignore
  await p.must('the sun goes its way by itself', () => window.living.hour < 14.9 && +document.querySelector('#hour').value > 8);
  await p.shot('sun');
  if (touch) {
    await p.touchscreen.touchStart(at[0], at[1]);
    for (let i = 1; i <= 12; i++) await p.touchscreen.touchMove(at[0] + ((at[2] - at[0]) * i) / 12, at[1]), await wait(16);
    await p.touchscreen.touchEnd();
  } else {
    await p.mouse.move(at[0], at[1]);
    await p.mouse.down();
    for (let i = 1; i <= 12; i++) await p.mouse.move(at[0] + ((at[2] - at[0]) * i) / 12, at[1]), await wait(16);
    await p.mouse.up();
  }
  await wait(500);
  await p.must('the hour can be dragged', () => window.living.hour > 16.4 && document.querySelector('.day output').textContent.startsWith('1') && Math.abs(+document.querySelector('#hour').value - window.living.hour) < 0.01);
  await p.shot('sundragged');
  const late = await p.evaluate(() => (document.querySelector('#hour').focus({ preventScroll: true }), window.living.hour));
  await p.keyboard.press('ArrowLeft');
  await p.must('and goes by the keys', h => window.living.hour < h && h - window.living.hour < 0.2, late);
  await to('#runs', true, 3600);
  await p.shot('runs');
  await p.must('it tells of one run by itself', () => document.querySelectorAll('.run span').length === 2);
  const spots = (await p.evaluate(() => window.living.about.runs.flatMap(r => { const [x, y, z] = r.pts[r.pts.length >> 1], o = [0, 0], { eye } = window.living; return r.name && eye.put(x, y, z, o) && o.every(Number.isFinite) && eye.sees(x, y + 4, z) && r.name !== document.querySelector('.run b').textContent && document.elementFromPoint(...o)?.id === 'runs' ? [o] : []; }))).filter(([x, y]) => x > 30 && x < W - 30 && y > 110 && y < H * 0.6); // prettier-ignore
  if (!spots.length) p.note('no run lies in the free part of the picture');
  else {
    const told = await p.evaluate(() => document.querySelector('.run').textContent);
    touch ? await p.touchscreen.tap(...spots[0]) : await p.mouse.click(...spots[0]);
    await wait(700);
    await p.must('a tap on a run tells of it', t => document.querySelector('.run').textContent !== t && /\d/.test(document.querySelector('.run').textContent), told);
    await p.shot('runstapped');
  }
  await p.tap('.levels [data-level=red]');
  await p.must('one colour alone', () => document.querySelector('.levels [data-level=red]').ariaPressed === 'true' && document.querySelector('.levels.some'));
  await wait(500);
  await p.shot('runsred');
  await to('#game', false, 1200);
  await p.shot('game');
  await p.must('a picture stands where the film will run', () => [...document.querySelectorAll('.film')].every(f => f.querySelector('img').naturalWidth > 1000 || f.querySelector('video.on')));
  await p.waitForFunction(() => document.querySelector('.film video.on')?.currentTime > 0.2, { timeout: 15000 }).catch(() => p.note('NOT: a film in sight runs'));
  await p.must('and no other one does', () => [...document.querySelectorAll('.film video')].every(v => { const r = v.getBoundingClientRect(); return v.paused || (r.top < innerHeight * 1.3 && r.bottom > -innerHeight * 0.3); }));
  await to('#free', false, 1200);
  await p.shot('free');
  await p.tap('#free .copy button');
  await wait(200);
  await p.must('the line is copied', async () => document.querySelector('#free .copy button').textContent === 'Copied' && window.copied?.startsWith('git clone'));
  await to('#yours', false, 1500);
  if (touch) await p.evaluate(() => document.querySelector('.place').scrollIntoView({ block: 'center' })), await p.tap('.place button');
  else if (size === 'tall') await wait(200);
  await p.waitForFunction(() => document.querySelector('.place iframe.on')?.contentWindow?.living, { timeout: 20000 }).catch(() => p.note('NOT: the map lives on the drawn page'));
  await wait(1900);
  await p.shot('yours');
  await p.must('the letter is begun already', () => { const u = new URL(document.querySelector('#yours .go').href); return u.searchParams.get('title').length > 5 && u.searchParams.get('body').length > 20; }); // prettier-ignore
  await to('#end', true, 2600);
  await p.shot('end');
  await p.must('the first mountain stands there again, at dusk', () => window.living.hour > 16 && document.querySelector('#land img').currentSrc.includes(window.living.about.id));
  await p.must('nothing is wider than the screen, below either', () => document.documentElement.scrollWidth <= innerWidth);
  // the search from down there
  await p.tap('#seek');
  await wait(800);
  await p.must('the line above opens the search from anywhere', () => document.body.classList.contains('finding') && document.activeElement.id === 'q' && document.querySelectorAll('.row.has').length > 3);
  await p.shot('seek');
  const y = await p.evaluate(() => scrollY);
  await p.keyboard.press('Escape');
  await wait(500);
  await p.must('and Escape leads back to the same place', y => !document.body.classList.contains('finding') && Math.abs(scrollY - y) < 40, y);
  await p.browserContext().close();
};
/** The map on a page of somebody else, another address, by the line one copies: their page scrolls over it until it is touched, then it is a map. */
const embed = async size => {
  const p = await page(size), { width: W } = SIZE[size], touch = !!SIZE[size].hasTouch; // prettier-ignore
  // A page with a port of its own: one from outside may not load anything from localhost, and in a frame of another site (127.0.0.1) Chrome forgets which screen it plays.
  const theirs = createServer((_, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0;font:18px Georgia"><h1>A page of somebody else</h1><p style="height:120px">words</p><iframe src="http://localhost:${port}/map.html?m=${id}&embed" width="100%" height="560" style="border:0" allow="geolocation"></iframe><p style="height:2400px">words</p>`));
  await new Promise(r => theirs.listen(0, 'localhost', r));
  theirs.unref();
  await p.goto(`http://localhost:${theirs.address().port}/`);
  const f = await (await p.waitForSelector('iframe')).contentFrame();
  await f.waitForFunction(() => document.body?.classList.contains('living'), { timeout: 20000 });
  await wait(2200);
  await p.shot('embed');
  const seen = await f.evaluate(() => ({ back: getComputedStyle(document.querySelector('#back')).display, by: document.querySelector('#by')?.target || document.querySelector('base').target, away: document.body.classList.contains('away') })); // prettier-ignore
  if (seen.back !== 'none' || seen.by !== '_blank' || !seen.away) p.note(`NOT: no way back, links outside, words put away: ${JSON.stringify(seen)}`);
  const d0 = await f.evaluate(() => window.living.eye.goal.d);
  if (!touch) {
    await p.mouse.move(W / 2, 480);
    await p.mouse.wheel({ deltaY: 200 });
    await wait(500);
    if ((await p.evaluate(() => scrollY)) < 100 || (await f.evaluate(() => window.living.eye.goal.d)) !== d0) p.note('NOT: the wheel goes on moving their page');
    await p.mouse.click(W / 2, 330);
    const y = await p.evaluate(() => scrollY);
    await p.mouse.wheel({ deltaY: -200 });
    await wait(500);
    if ((await p.evaluate(() => scrollY)) !== y || (await f.evaluate(() => window.living.eye.goal.d)) >= d0) p.note('NOT: once touched, the wheel moves the map');
  } else {
    const c = await p.createCDPSession(), g = await f.evaluate(() => window.living.eye.goal.x); // prettier-ignore
    await c.send('Input.synthesizeScrollGesture', { x: W / 2, y: 480, yDistance: -200, gestureSourceType: 'touch' });
    await wait(400);
    if ((await p.evaluate(() => scrollY)) < 100 || (await f.evaluate(() => window.living.eye.goal.x)) !== g) p.note('NOT: a finger goes on moving their page');
    await p.touchscreen.tap(W / 2, 300);
    await wait(700);
    await c.send('Input.synthesizeScrollGesture', { x: W / 2, y: 300, xDistance: -120, yDistance: 0, gestureSourceType: 'touch' });
    await wait(400);
    if ((await f.evaluate(() => window.living.eye.goal.x)) === g) p.note('NOT: once touched, a finger moves the map');
  }
  await (await f.$('#bring')).click();
  await wait(900);
  await p.shot('embedruns');
  if (!(await f.evaluate(() => !document.body.classList.contains('away') && document.querySelectorAll('.run').length > 10))) p.note('NOT: its name brings the runs');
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
/** The page round the map: the numbers, a run by its name, by its colour and by a finger on the map, the hour, the sheet or the column, the way into the game. */
const mapPage = async (size, flat) => {
  const p = await page(size), at = `http://localhost:${port}/map.html?m=${id}`, phone = size !== 'wide', own = p.shot; // prettier-ignore
  if (flat) p.shot = n => own('flat_' + n);
  if (flat) await p.evaluateOnNewDocument(() => { const own = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === 'webgl2' ? null : own.call(this, k, ...a); }; }); // prettier-ignore
  await p.goto(at + '&hour=15', { waitUntil: 'load' });
  const quick = await p.evaluate(() => new Promise(r => { new PerformanceObserver(l => r(Math.round(l.getEntries()[0].startTime))).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => r(-1), 1500); })); // prettier-ignore
  console.log(`${size}: the mountain stands after ${quick} ms`);
  await p.waitForSelector('.run', { timeout: 8000 });
  await wait(1200);
  await p.shot('map');
  await p.must('nothing is wider than the screen', () => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#side').scrollWidth <= innerWidth);
  await p.must('its name and four numbers', () => document.querySelector('h1').textContent.length > 2 && document.querySelectorAll('header .four div').length === 4);
  await p.must('the map is free for a finger', () => document.elementFromPoint(innerWidth * 0.6, innerHeight * 0.3).tagName === 'CANVAS');
  // a run by its place on the map: the living map says itself where it lies, the still picture has its own camera
  const { width: W, height: H } = SIZE[size], free = ([X, Y]) => X > (phone ? 30 : 640) && X < W - 30 && Y > 130 && Y < H * 0.65; // prettier-ignore
  let spots;
  if (flat) {
    const about = JSON.parse(readFileSync(`public/maps/${id}/map.json`, 'utf8')), still = JSON.parse(readFileSync(`public/maps/${id}/still.json`, 'utf8')), kind = size === 'wide' ? 'map' : 'maptall', { m, seen } = still[kind], [pw, ph] = kind === 'map' ? [1440, 900] : [540, 1170], s = Math.max(W / pw, H / ph); // prettier-ignore
    spots = about.runs.flatMap((r, k) => { const i = r.pts.length >> 1, [x, y, z] = r.pts[i], w = m[3] * x + m[7] * y + m[11] * z + m[15], X = W / 2 + ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2) * pw * s, Y = H / 2 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * ph * s; return r.name && r.len > 900 && seen[k]?.[i] === '1' ? [[X, Y, r.name]] : []; }).filter(free); // prettier-ignore
  } else {
    await p.waitForFunction(() => document.body.classList.contains('living'), { timeout: 20000 });
    await wait(2600);
    await p.shot('living');
    spots = (await p.evaluate(() => window.living.about.runs.flatMap(r => { const [x, y, z] = r.pts[r.pts.length >> 1], o = [0, 0], { eye } = window.living; return r.name && r.level !== 'free' && r.len > 900 && eye.put(x, y, z, o) && eye.sees(x, y + 4, z) ? [[...o, r.name]] : []; }))).filter(free); // prettier-ignore
  }
  if (!spots.length) p.note('no run lies in the free part of the picture');
  else {
    const [x, y] = spots[0];
    phone ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y);
    await wait(1500);
    await p.must('a tap on the map tells about a run', () => !document.querySelector('#one').hidden && document.querySelectorAll('#one .four div').length >= 3);
    await p.must('its address names it', () => /run=/.test(location.search));
    await p.shot('tapped');
    await p.goBack();
    await wait(500);
    await p.must('the way back closes it', () => document.querySelector('#one').hidden && !/run=/.test(location.search));
  }
  if (phone) {
    // the sheet is pulled up by a thumb
    await p.touchscreen.touchStart(W / 2, H * 0.94);
    for (let i = 1; i < 12; i++) await p.touchscreen.touchMove(W / 2, H * (0.94 - i * 0.055)), await wait(16);
    await p.touchscreen.touchEnd();
    await wait(900);
    await p.must('a thumb pulls the sheet up', () => document.querySelector('#side').scrollTop > innerHeight * 0.25);
    await p.shot('sheet');
  }
  await p.evaluate(() => document.querySelector('#colours button:last-child').scrollIntoView({ block: 'center' }));
  await wait(400);
  await p.tap('#colours button:last-child');
  await wait(500);
  await p.must('one colour alone', () => { const d = [...document.querySelectorAll('.run .dot')]; return d.length > 0 && d.every(e => e.classList.contains('black')); }); // prettier-ignore
  await p.shot('black');
  await p.tap('#colours button:last-child');
  await p.tap('form input');
  await p.type('#q', 'jandri', { delay: 12 });
  await wait(700);
  await p.must('a run and a lift by name', () => /jandri/i.test(document.querySelector('.run b').textContent) && !!document.querySelector('.run .lift'));
  await p.shot('search');
  await p.keyboard.press('Enter');
  await wait(1300);
  await p.must('Enter opens the first', () => /jandri/i.test(document.querySelector('#one h2').textContent));
  await p.must('it can be ridden from its top', () => /^\/\?mountain=[\w-]+&at=-?\d+,-?\d+,-?\d+/.test(document.querySelector('#one .go')?.getAttribute('href')));
  await p.shot('run');
  await p.keyboard.press('Escape');
  await wait(500);
  await p.must('Escape closes it', () => document.querySelector('#one').hidden);
  await p.evaluate(() => document.querySelector('#side').scrollTo(0, 0));
  await wait(500);
  if (!flat) {
    // a picture has one hour only
    await p.tap('#ring');
    await wait(600);
    await p.keyboard.press('ArrowLeft');
    await p.must('the hour goes back by the key', () => document.querySelector('#ring b').textContent === '14:45');
    await p.shot('hour');
  }
  if (!phone) {
    await p.tap('#put');
    await wait(900);
    await p.shot('away');
    await p.must('the column is put away', () => document.elementFromPoint(120, 500).tagName === 'CANVAS');
    await p.tap('#bring');
    await wait(900);
    await p.must('and comes back', () => document.elementFromPoint(120, 500).tagName !== 'CANVAS');
  }
  await p.goto(at + '&run=' + encodeURIComponent('Jandri'), { waitUntil: 'load' });
  await wait(1500);
  await p.must('a run has an address of its own', () => document.querySelector('#one h2')?.textContent === 'Jandri');
  if (ready.length > 1) {
    // another mountain, without leaving the map; and one step back leads to this one
    await p.goto(at, { waitUntil: 'load' });
    await wait(900);
    await p.tap('#name');
    await wait(900);
    await p.shot('others');
    await p.must('its name opens the other mountains, and only those', () => { const h = [...document.querySelectorAll('.pick a')].map(a => a.href); return h.length > 0 && !h.some(u => u.includes(location.search)); }); // prettier-ignore
    if (size !== 'tall') await p.must('the mountain stays in sight above or beside them', () => document.elementFromPoint(innerWidth * 0.6, innerHeight * 0.3).tagName === 'CANVAS');
    await p.evaluate(() => history.back());
    await wait(400);
    await p.must('the way back closes them', () => document.querySelector('#others').hidden && !document.querySelector('#all').hidden);
    await p.tap('#name');
    await p.tap('.pick input');
    await p.type('.pick input', 'jackson', { delay: 12 });
    await wait(900);
    await p.must('one without a map is found too, and says so', () => /Jackson/.test(document.querySelector('.pick .none')?.textContent) && !!document.querySelector('.pick h2'));
    await p.keyboard.press('Escape');
    await wait(200);
    await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.tap('.pick a')]);
    if (new URL(p.url()).searchParams.get('m') === id) p.note('NOT: another mountain is chosen');
    await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.evaluate(() => history.back())]);
    if (new URL(p.url()).searchParams.get('m') !== id) p.note(`NOT: one step back leads to the first: ${p.url()}`);
  }
  if (size === 'phone' && !flat) {
    // where am I: in the middle of the map, then in Paris
    const { at: [longitude, latitude] } = JSON.parse(readFileSync(`public/maps/${id}/map.json`, 'utf8')).globe; // prettier-ignore
    await p.browserContext().overridePermissions(`http://localhost:${port}`, ['geolocation']);
    await p.setGeolocation({ longitude, latitude, accuracy: 40 });
    await p.goto(at, { waitUntil: 'load' });
    await p.waitForFunction(() => document.body.classList.contains('living'), { timeout: 20000 });
    await p.tap('#me');
    await wait(3500);
    await p.must('it goes to where one stands', () => Math.hypot(window.living.eye.now.x, window.living.eye.now.z) < 30 && window.living.eye.now.d < 3000);
    await p.shot('here');
    await p.setGeolocation({ longitude: 2.35, latitude: 48.85, accuracy: 40 });
    await p.tap('#me');
    await wait(700);
    await p.must('and says so when one is far away', () => /\d+ km/.test(document.querySelector('#note').textContent));
  }
  await p.browserContext().close();
};
/** Hands on the living map: a push, a wheel or two fingers, a turn; it goes where the hand goes, glides out, and every picture comes in time. */
const hands = async size => {
  const p = await page(size), phone = size !== 'wide', { width: W, height: H } = SIZE[size], x0 = phone ? W / 2 : W * 0.65, y0 = H * 0.4; // prettier-ignore
  await p.goto(`http://localhost:${port}/map.html?m=${id}&hour=15`, { waitUntil: 'load' });
  await p.waitForFunction(() => document.body.classList.contains('living'), { timeout: 25000 });
  await wait(2600);
  const eye = () => p.evaluate(() => ({ ...window.living.eye.now })), // prettier-ignore
    watch = () => p.evaluate(() => { const g = (window.gaps = []); let t0 = performance.now(); const f = t => (g.push(t - t0), (t0 = t), window.gaps === g && requestAnimationFrame(f)); requestAnimationFrame(f); }), // prettier-ignore
    told = async what => { const g = await p.evaluate(() => { const g = window.gaps.slice(2); window.gaps = null; return g; }); g.sort((a, b) => a - b); console.log(`${size}: ${what}: ${g.length} pictures, the middle one ${g[g.length >> 1]?.toFixed(1)} ms, the longest ${g.at(-1)?.toFixed(0)} ms`); }, // prettier-ignore
    glide = async () => wait(900);
  const a = await eye();
  await watch();
  if (phone) {
    await p.touchscreen.touchStart(x0, y0);
    for (let i = 1; i <= 20; i++) await p.touchscreen.touchMove(x0 - i * 6, y0 + i * 3), await wait(12);
    await p.touchscreen.touchEnd();
  } else {
    await p.mouse.move(x0, y0);
    await p.mouse.down();
    for (let i = 1; i <= 20; i++) await p.mouse.move(x0 - i * 12, y0 + i * 5), await wait(12);
    await p.mouse.up();
  }
  await glide();
  await told('a push');
  const b = await eye();
  if (Math.hypot(b.x - a.x, b.z - a.z) < 300) p.note('NOT: a push moves the map');
  await watch();
  if (phone) {
    const c = await p.createCDPSession(), two = (type, s, dy = 0, turn = 0) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [-1, 1].map((k, id) => ({ id, x: x0 + Math.cos(turn) * k * s, y: y0 + dy + Math.sin(turn) * k * s })) }); // prettier-ignore
    await two('touchStart', 40);
    for (let i = 1; i <= 24; i++) await two('touchMove', 40 + i * 5), await wait(12);
    await two('touchEnd');
    await glide();
    await told('two fingers apart');
    const z = await eye();
    if (z.d > b.d * 0.6) p.note(`NOT: two fingers bring it near (${b.d.toFixed()} -> ${z.d.toFixed()})`);
    await p.shot('pinched');
    await watch();
    await two('touchStart', 80);
    for (let i = 1; i <= 24; i++) await two('touchMove', 80, 0, i * 0.03), await wait(12);
    await two('touchEnd');
    await glide();
    await told('two fingers turned');
    const t = await eye();
    if (Math.abs(t.a - z.a) < 0.3) p.note(`NOT: two fingers turn it (${z.a.toFixed(2)} -> ${t.a.toFixed(2)})`);
    await two('touchStart', 60);
    for (let i = 1; i <= 24; i++) await two('touchMove', 60, -i * 5), await wait(12);
    await two('touchEnd');
    await glide();
    const l = await eye();
    if (Math.abs(l.p - t.p) < 0.08) p.note(`NOT: two fingers pushed up tilt it (${t.p.toFixed(2)} -> ${l.p.toFixed(2)})`);
    await p.shot('tilted');
    // quickly, with fingers close together: one of the two always moves first, and that must not count as a pinch
    await two('touchStart', 50, -90);
    for (let i = 1; i <= 14; i++) await two('touchMove', 50, -90 + i * 8), await wait(12);
    await two('touchEnd');
    await glide();
    const q = await eye();
    if (q.p - l.p < 0.08 || Math.abs(q.a - l.a) > 0.05 || Math.abs(Math.log(q.d / l.d)) > 0.05) p.note(`NOT: a quick pull with two fingers only tilts (${l.p.toFixed(2)} ${l.a.toFixed(2)} ${l.d.toFixed()} -> ${q.p.toFixed(2)} ${q.a.toFixed(2)} ${q.d.toFixed()})`);
  } else {
    for (let i = 0; i < 14; i++) await p.mouse.wheel({ deltaY: -120 }), await wait(30);
    await glide();
    await told('the wheel');
    const z = await eye();
    if (z.d > b.d * 0.6) p.note(`NOT: the wheel brings it near (${b.d.toFixed()} -> ${z.d.toFixed()})`);
    await wait(1500);
    await p.shot('near');
    await p.mouse.move(x0, y0);
    await p.mouse.down({ button: 'right' });
    for (let i = 1; i <= 20; i++) await p.mouse.move(x0 - i * 12, y0 - i * 5), await wait(12);
    await p.mouse.up({ button: 'right' });
    await glide();
    const t = await eye();
    if (Math.abs(t.a - z.a) < 0.3) p.note(`NOT: the right button turns it (${z.a.toFixed(2)} -> ${t.a.toFixed(2)})`);
    await p.shot('turned');
  }
  await p.browserContext().close();
};
/** A mountain nobody has made, and a line that is gone. */
const mapCut = async () => {
  const more = { stop: /map\.json/, stopped: true }, p = await page('phone', more); // prettier-ignore
  await p.goto(`http://localhost:${port}/map.html?m=${id}`, { waitUntil: 'load' });
  await wait(700);
  await p.shot('mapcut');
  await p.must('it says that the line is gone', () => /connection/.test(document.querySelector('#note')?.textContent) && document.querySelector('#note').getBoundingClientRect().bottom < innerHeight * 0.6);
  more.stopped = false;
  await p.evaluate(() => dispatchEvent(new Event('online')));
  await wait(1500);
  await p.must('it goes on by itself', () => document.querySelectorAll('.run').length > 1);
  await p.goto(`http://localhost:${port}/map.html?m=nowhere`, { waitUntil: 'load' });
  await wait(700);
  await p.shot('missing');
  await p.must('a mountain without a map says so and leads back', () => /no map/.test(document.querySelector('h1').textContent) && document.querySelector('.go').getBoundingClientRect().bottom < innerHeight && document.querySelector('.go').getAttribute('href') === '/home.html');
  await p.browserContext().close();
};
const jobs = [];
for (const s of sizes.split(',')) if (pages.includes('map')) jobs.push(mapPage(s).catch(e => bad.push(`${s}: ${e.stack}`)));
for (const s of sizes.split(',')) if (pages.includes('flat')) jobs.push(mapPage(s, true).catch(e => bad.push(`${s} flat: ${e.stack}`)));
for (const s of sizes.split(',')) if (pages.includes('hands')) await hands(s).catch(e => bad.push(`${s} hands: ${e.stack}`));
if (pages.includes('map')) jobs.push(mapCut().catch(e => bad.push('mapcut: ' + e.stack)));
for (const s of sizes.split(',')) if (pages.includes('home')) jobs.push(home(s).catch(e => bad.push(`${s}: ${e.stack}`)));
for (const [name, f] of Object.entries({ parts, embed })) for (const s of sizes.split(',')) if (pages.includes(name)) jobs.push(f(s).catch(e => bad.push(`${s} ${name}: ${e.stack}`)));
if (pages.includes('home')) jobs.push(cut('phone').catch(e => bad.push('cut: ' + e.stack)));
await Promise.all(jobs);
console.log(bad.length ? 'SITE FAILED\n' + [...new Set(bad)].join('\n') : 'site ok');
await b.close();
process.exit(bad.length ? 1 : 0);
