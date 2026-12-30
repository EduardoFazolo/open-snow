// Walks through every screen with a real mouse and real keys, takes a picture of each and films the ways between them.
//   node tools/check/screens.mjs <port> <prefix> [query] [title,up,map,down,ride,pause,replays]
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port = 5216, pre = 'ui', query = '&hour=11', list = 'title,up,map,down,ride,pause,replays'] = process.argv,
  want = new Set(list.split(',')),
  CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  bad = [];
if (query && query[0] !== '&') throw new Error(`the third word belongs to the address and starts with &, not "${query}"; the list of screens comes fourth`);
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1512,900', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1512, height: 900 },
});
const p = await b.newPage(),
  wait = ms => new Promise(r => setTimeout(r, ms)),
  shot = n => p.screenshot({ path: `shots/${pre}_${n}.png` }),
  state = () => p.evaluate(() => ({ mode: game.ui.mode, sight: game.ui.sight.mode, paused: game.play.paused, d: Math.round(game.ui.sight.now?.d ?? 0), kmh: +(game.play.rider.vel.length() * 3.6).toFixed(1) })),
  must = async (what, f) => {
    const s = await state();
    if (!f(s)) bad.push(`${what}: ${JSON.stringify(s)}`);
  },
  calm = () => p.waitForFunction('!game.ui.sight.flying', { timeout: 15000 }).catch(() => bad.push('a flight never ends'));
p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 500)));
p.on('console', m => m.type() === 'error' && bad.push(m.text().slice(0, 300)));
await p.goto(`http://localhost:${port}/?at=-3300,700,300${query}`);
await p.waitForFunction('window.game?.ready', { timeout: 60000 });
await p.evaluate(() => {
  // every picture of a flight: how long it took, and how far the camera jumped against its own pace
  window.T = { ms: [], jump: 0, last: 0 };
  let was,
    v = 0;
  (function tick(t) {
    const c = game.cam.position.clone();
    if (game.ui.sight.flying) {
      if (T.last) T.ms.push(t - T.last);
      if (was) {
        const d = c.distanceTo(was);
        if (v > 0.5 && d > 25) T.jump = Math.max(T.jump, d / v);
        v = d;
      }
    } else v = 0;
    was = c;
    T.last = t;
    requestAnimationFrame(tick);
  })(0);
});
const flight = async n => {
    const r = await p.evaluate(() => {
      const m = T.ms.splice(0).sort((a, b) => a - b),
        jump = T.jump;
      T.jump = 0;
      return { pictures: m.length, typical: m[m.length >> 1]?.toFixed(1), worst: m.at(-1)?.toFixed(0), jump: jump.toFixed(1) };
    });
    console.log(n.padEnd(8), JSON.stringify(r));
  },
  film = async (n, ms, every = 330) => {
    for (let i = 0, t = Date.now(); Date.now() - t < ms; i++) {
      if (want.has(n)) await shot(`${n}${i}`);
      await wait(Math.max(0, t + (i + 1) * every - Date.now()));
    }
  };
await wait(1900);
if (want.has('title')) await shot('title');
await p.click('#go');
await film('down', 3000);
await calm();
await flight('to him');
await wait(300);
await must('riding', s => s.mode === 'ride' && !s.sight && !s.paused && s.kmh > 1);
await wait(2600);
if (want.has('ride')) await shot('ride');
await p.keyboard.press('m');
await film('up', 3000);
await calm();
await flight('up');
await must('map', s => s.mode === 'map' && s.paused);
// what the keys do: by itself on the first visit, later only behind the question mark
const told = () => p.evaluate(() => ({ keys: !!document.querySelector('#keys').offsetHeight, drop: !!document.querySelector('#head span').offsetHeight, tip: document.querySelector('#tip').children.length })),
  tells = async (what, f) => { const s = await told(); if (!f(s)) bad.push(`${what}: ${JSON.stringify(s)}`); };
await tells('the first time on the mountain the hints stand there', s => s.keys && s.drop);
await p.keyboard.press('m');
await wait(200);
await calm();
await wait(300);
await p.keyboard.press('m');
await wait(200);
await calm();
await tells('the second time they do not', s => !s.keys && !s.drop);
await p.click('#ask');
await tells('a click on the question mark brings them', s => s.keys);
await must('and sets nobody down', s => s.mode === 'map' && s.paused);
await p.keyboard.press('?');
await tells('the key takes them away', s => !s.keys);
await p.mouse.move(700, 480, { steps: 6 });
await wait(1500);
if (want.has('map')) await shot('map');
// the other mountains: its name in the corner opens them, and what is typed there turns no sky and changes no weather
const others = () => p.evaluate(() => ({ on: !!document.querySelector('#others').offsetHeight, links: [...document.querySelectorAll('.pick a')].map(a => a.getAttribute('href')), none: document.querySelectorAll('.pick .none').length, hour: game.day.hour.toFixed(2), keys: game.play.input.keys.size })),
  lists = async (what, f) => { const s = await others(); if (!f(s)) bad.push(`${what}: ${JSON.stringify(s)}`); return s; }; // prettier-ignore
await p.click('#name');
await wait(900);
const was = await lists('its name opens the other mountains', s => s.on && s.links.length > 0 && s.links.every(l => /^\.\/\?mountain=[\w-]+&map&hour=/.test(l)));
if (want.has('map')) await shot('others');
await p.keyboard.type('jackson hole', { delay: 60 });
await wait(700);
await lists('what he types is searched, nothing else', s => s.on && s.none > 0 && s.hour === was.hour && !s.keys);
await p.keyboard.press('Escape');
await lists('Escape clears the line', s => s.on && !s.none);
await p.keyboard.press('Escape');
await wait(300);
await lists('and then closes them', s => !s.on);
await p.click('#name');
await wait(600);
await p.mouse.click(1100, 480);
await wait(300);
await lists('a click on the mountain closes them too', s => !s.on);
await must('and sets nobody down', s => s.mode === 'map' && s.paused);
await p.mouse.wheel({ deltaY: 900 });
await wait(300);
await p.mouse.wheel({ deltaY: 900 });
await p.mouse.move(820, 520, { steps: 6 });
await wait(1500);
if (want.has('map')) await shot('map_far');
await p.mouse.down();
await p.mouse.move(700, 420, { steps: 8 });
await p.mouse.up();
await wait(900);
await p.mouse.click(700, 520);
await wait(100);
await calm();
await flight('drop in');
await wait(400);
await must('dropped in', s => s.mode === 'ride' && !s.sight && !s.paused && s.kmh > 1);
await p.keyboard.press('Escape');
await wait(1200);
await must('paused', s => s.mode === 'pause' && s.paused);
if (want.has('pause')) await shot('pause');
await p.click('#replays');
await wait(1100);
await must('replays', s => s.mode === 'library');
if (want.has('replays')) await shot('replays');
await p.keyboard.press('Escape');
await wait(200);
await must('back in the pause', s => s.mode === 'pause' && s.paused);
await wait(400);
await p.keyboard.press('Escape');
await wait(1500);
await must('riding on', s => s.mode === 'ride' && !s.paused && !s.sight);
await p.evaluate(() => (game.play.stats.age = 20)); // he has had his time to read
await wait(400);
await tells('the hints of the ride are gone', s => s.tip < 2); // a lift nearby may say its own
await p.keyboard.press('?');
await wait(300);
await tells('and come when he asks', s => s.tip > 9);
if (want.has('ride')) await shot('ride_keys');
await p.keyboard.press('?');
await wait(300);
await tells('and go again', s => s.tip < 2);
await p.keyboard.press('Escape');
await wait(700);
await Promise.all([p.waitForNavigation({ timeout: 20000 }), p.click('#mountains')]).catch(e => bad.push('from the pause to the mountains: ' + e.message));
if (!/home\.html/.test(p.url())) bad.push('the mountains are not there: ' + p.url());
console.log(bad.length ? 'SCREENS FAILED\n' + [...new Set(bad)].slice(0, 8).join('\n') : 'screens ok');
await b.close();
process.exit(bad.length ? 1 : 0);
