// The settings page with a real mouse and real keys: from the title and from the pause, one of each kind, a muted channel measured, and everything still there after a reload.
//   bash tools/turn.sh node tools/check/choices.mjs <port> [prefix for pictures]      about a minute
import puppeteer from '../chrome.mjs';
import { mkdirSync } from 'node:fs';
const [, , port = 5312, pre = 'choices'] = process.argv,
  bad = [];
mkdirSync('shots', { recursive: true });
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--window-size=1200,750', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1200, height: 750 },
});
const p = await b.newPage(),
  wait = ms => new Promise(r => setTimeout(r, ms)),
  keys = async (...list) => { for (const k of list) await p.keyboard.press(k), await wait(60); }, // prettier-ignore
  must = (what, ok, more = '') => (console.log(ok ? 'ok  ' : 'BAD ', what, more), ok || bad.push(what)),
  get = (...names) => p.evaluate(async n => { const { settings } = await import('/src/settings.js'); return n.map(k => settings.get(k)); }, names), // prettier-ignore
  put = o => p.evaluate(async o => { const { settings } = await import('/src/settings.js'); for (const k in o) settings.set(k, o[k]); }, o), // prettier-ignore
  tab = name => p.evaluate(n => [...document.querySelectorAll('#settings nav button')].find(e => e.textContent === n).click(), name),
  spot = (label, of = 'input,button', share = 0.5) => p.evaluate((l, of, s) => { const e = document.querySelector(`#settings [aria-label="${l}"]`), t = e.matches(of) ? e : [...e.querySelectorAll('label')].find(x => x.textContent === of), r = t.getBoundingClientRect(); return [r.x + r.width * s, r.y + r.height / 2]; }, label, of, share), // prettier-ignore
  close = (a, c) => Math.abs(a - c) < 0.03,
  /** Loudest in dB at a place in the engine: 'master', or the ways out of a channel. */
  hear = (seconds, own) =>
    p.evaluate(async (seconds, own) => {
      const a = game.sound.audio, from = own ? game.ui.voice.out : a.master, e = a.ctx.createAnalyser(), d = new Float32Array((e.fftSize = 2048)); // prettier-ignore
      from.connect(e);
      let top = 0;
      for (const t = performance.now(); performance.now() - t < seconds * 1000; await new Promise(r => setTimeout(r, 20))) e.getFloatTimeDomainData(d), (top = Math.max(top, ...d.map(Math.abs)));
      from.disconnect(e);
      return Math.round(20 * Math.log10(top + 1e-9));
    }, seconds, own); // prettier-ignore
p.on('pageerror', e => bad.push(String(e.stack ?? e).slice(0, 400)));
p.on('console', m => (m.type() === 'error' || /^Snow Trip Simulator/.test(m.text())) && bad.push(m.text().slice(0, 300)));
await p.evaluateOnNewDocument(() => {
  if (localStorage.getItem('checked')) return;
  localStorage.setItem('checked', 1);
  localStorage.setItem('open-snow-sound', '1');
  localStorage.setItem('open-snow-day', 'clear');
});
const url = `http://localhost:${port}/?at=-3300,700,300&hour=11&scale=0.7`,
  ready = async () => { await p.waitForFunction("window.game?.ready && document.querySelector('#ui.ready')", { timeout: 60000 }); await wait(1800); }; // the words of the title have slid in // prettier-ignore
await p.goto(url);
await ready();
must('the old names are taken over', JSON.stringify(await get('sound.music', 'weather.day')) === '[0,"clear"]' && (await p.evaluate(() => !localStorage.getItem('open-snow-sound') && !localStorage.getItem('open-snow-day') && game.weather.day === 'clear')));
must('nothing is built before it is opened', await p.evaluate(() => !document.querySelector('#settings')));
// ---- from the title, with the mouse
await p.click('#choose');
await wait(900);
await p.mouse.click(...(await spot('Music', 'input', 0.5)));
must('a click on the slider', close((await get('sound.music'))[0], 0.5), await get('sound.music'));
await wait(3000);
must('the title piece is heard while he moves it', (await hear(1.5, true)) > -60);
const [x, y] = await spot('Menu', 'input', 0.97);
await p.mouse.move(x, y);
await p.mouse.down();
await p.mouse.move(x - 40, y, { steps: 4 });
await p.mouse.move((await spot('Menu', 'input', 0))[0] - 30, y, { steps: 6 });
await p.mouse.up();
must('pulled down to nothing', (await get('sound.menu'))[0] === 0);
await p.screenshot({ path: `shots/${pre}_title.png` });
await keys('Escape');
await wait(600);
must('Escape goes back to the title', await p.evaluate(() => game.ui.mode === 'title' && !game.ui.page.on && !document.querySelector('#settings') && document.activeElement.id === 'choose'));
// ---- from the pause, with the keys
await p.click('#go');
await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
await wait(1500);
const ways = {};
await p.keyboard.down('w');
for (const only of ['snow', 'wind', null]) {
  await put(Object.fromEntries(['music', 'snow', 'wind', 'place', 'menu'].map(k => ['sound.' + k, k === only ? 1 : 0])));
  await wait(only ? 700 : 4200); // the last echo dies away
  ways[only] = await hear(1.5);
}
must('board and snow alone', ways.snow > -50, ways.snow + ' dB');
must('wind and nature alone', ways.wind > -50, ways.wind + ' dB');
must('all five at 0: not a trace of the ride slips past', ways.null < -100, ways.null + ' dB');
must('and nothing is worked out for them', await p.evaluate(() => Object.values(game.sound.audio.layers).every(l => l.level === 0)));
await p.keyboard.up('w');
await put({ 'sound.music': 0.5, 'sound.snow': 1, 'sound.wind': 1, 'sound.place': 1 });
await keys('Escape');
await wait(700);
await p.evaluate(() => document.querySelector('#choose').focus());
await keys('Enter');
await wait(700);
await keys('ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowLeft'); // to Board and snow
must('two presses to the left', close((await get('sound.snow'))[0], 0.9), await get('sound.snow'));
await wait(1200);
must('an example is heard in the pause', (await hear(1)) > -60);
await tab('Ride');
await wait(300);
await p.mouse.click(...(await spot('Units', 'mph')));
await p.mouse.click(...(await spot('A ride begins', 'First person')));
await p.mouse.click(...(await spot('Skiers on the runs', 'None')));
await wait(300);
must('first person at once', await p.evaluate(() => game.play.first && game.ui.mode === 'pause' && game.play.paused));
must('nobody on the runs, and no row for queues', await p.evaluate(() => { const P = game.resort.people; return P.flow.people.length === 0 && !P.queues.on && [...document.querySelectorAll('#settings .line')].find(l => /Queues/.test(l.textContent)).hidden; }));
await p.evaluate(() => document.querySelector('#settings [aria-label=Hints]').focus());
await keys('Space');
must('Space turns a switch once', (await get('ride.hints'))[0] === false);
await wait(300);
await p.screenshot({ path: `shots/${pre}_pause.png` });
await keys('p');
must('P stays quiet while the page is open', await p.evaluate(() => game.ui.mode === 'pause'));
await keys('Escape');
await wait(500);
must('back in the pause, not riding', await p.evaluate(() => game.ui.mode === 'pause'));
await keys('Escape');
await p.waitForFunction("game.ui.mode === 'ride' && !game.ui.sight.on", { timeout: 9000 }).catch(() => {});
await wait(300);
const on = await p.evaluate(() => ({ unit: document.querySelector('#unit').textContent, hints: document.querySelector('#tip').offsetHeight, first: !!game.play.first }));
must('riding on in miles, without hints', on.unit === 'mph' && !on.hints && on.first, JSON.stringify(on));
await p.screenshot({ path: `shots/${pre}_ride.png` });
await keys('m');
await wait(2600);
must('the mountain from above, its heights in feet', await p.evaluate(() => game.ui.mode === 'map' && document.querySelector('#map canvas').width > 1000 && / ft$/.test(game.ui.marks.names.find(m => m.kind === 'peak' && m.ele).sub)));
await p.screenshot({ path: `shots/${pre}_map.png` });
await keys('m');
await p.waitForFunction("game.ui.mode === 'ride' && !game.ui.sight.on", { timeout: 9000 }).catch(() => {});
// ---- a film obeys the same two channels
await put({ 'sound.snow': 0, 'sound.wind': 1 });
const film = await p.evaluate(async () => {
  const { decodeRide } = await import('/src/replay/format.js'), list = await (await fetch('/films/index.json')).json();
  if (!list.length) return false;
  game.replay.start(decodeRide(await (await fetch(`/films/${list[0].id}.firn`)).arrayBuffer()));
  return true;
});
if (film) {
  const channel = () => p.evaluate(async () => { const a = game.sound.audio, out = {}; for (const k of ['board', 'air']) { const e = a.ctx.createAnalyser(), d = new Float32Array((e.fftSize = 8192)); a.groups[k].connect(e); let top = 0; for (let i = 0; i < 25; i++) await new Promise(r => setTimeout(r, 60)), e.getFloatTimeDomainData(d), (top = Math.max(top, ...d.map(Math.abs))); a.groups[k].disconnect(e); out[k] = top; } return { ...out, dry: !!a.dry }; }); // prettier-ignore
  await p.waitForFunction('game.sound.audio.dry?.gust', { timeout: 20000 }).catch(() => {});
  await wait(3500);
  const h = await channel();
  must('film: the wind without the snow', h.dry && h.air > 0 && h.board < 1e-5, JSON.stringify(h));
  await put({ 'sound.wind': 0, 'sound.place': 0, 'sound.music': 0 });
  await wait(4200);
  const rest = await hear(1.2);
  must('film: both at 0 is silence', rest < -100, rest + ' dB');
}
// ---- everything is as he left it
await put({ 'sound.music': 0.5, 'sound.snow': 0.9, 'sound.wind': 1, 'sound.place': 1 });
const want = ['sound.music', 'sound.snow', 'sound.menu', 'ride.units', 'ride.view', 'ride.people', 'ride.hints', 'weather.day'],
  before = JSON.stringify(await get(...want));
await p.goto(url);
await ready();
must('all of it is there after loading again', JSON.stringify(await get(...want)) === before && (await p.evaluate(() => game.resort.people.flow.much === 0 && game.sound.audio.levels.menu === 0)), before);
await p.click('#choose');
await wait(500);
await tab('Ride');
await p.evaluate(() => document.querySelector('#settings .standard').click());
must('back to standard: this page, not the other', JSON.stringify(await get('ride.units', 'ride.people', 'sound.menu')) === '["kmh","life",0]');
console.log(bad.length ? 'CHOICES FAILED\n' + [...new Set(bad)].slice(0, 9).join('\n') : 'choices ok');
await b.close();
process.exit(bad.length ? 1 : 0);
