// Where does the game drop pictures? Plays its busiest moments by itself, with the game's own loop and real time, and lets the flight recorder (src/flight.js) say why.
//   ALONE=1 bash tools/turn.sh node tools/check/drops.mjs <port> [forest,village,slope,stops,falls,eyes,fly,weather,hour,sharp,walk] ['&query']      half a minute for some three of them
// Pictures come on the beat of the screen, as he sees them; how evenly the chip and the page work stands beside it. FREE=1: as fast as they can (then the page waits for the chip in odd places). PASSES=1: every pass of the chip by itself.
// W, H, DPR: the window (1920 x 1080). WORST=8: so many late pictures told one by one. JSON=<file>: the numbers. KEEP=<prefix>: the flights themselves.
import puppeteer from '../chrome.mjs';
import { writeFileSync } from 'node:fs';
import { blame } from '../../src/flight.js';
import { dear, words } from './flight.mjs';
import { riding } from './way.mjs';
const [, , port, which = 'forest,village,slope,stops,falls,eyes,weather,hour,sharp,walk', query = ''] = process.argv, { env } = process, wait = ms => new Promise(r => setTimeout(r, ms)), told = [];
const b = await puppeteer.launch({ headless: true, protocolTimeout: 120000, args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--disable-dawn-features=timestamp_quantization', ...(!env.FREE ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])], defaultViewport: { width: +(env.W ?? 1920), height: +(env.H ?? 1080), deviceScaleFactor: +(env.DPR ?? 1) } });
let bad = 0;
try {
  const p = await b.newPage(), key = (k, ms = 60) => p.keyboard.press(k, { delay: ms });
  p.on('pageerror', e => (bad++, console.log('ERR', String(e.stack ?? e).slice(0, 400))));
  p.on('console', m => /No warm start|Uncaptured|Device Lost|invalid/i.test(m.text()) && (bad++, console.log('ERR', m.text().slice(0, 400))));
  await p.evaluateOnNewDocument(() => { window.WebSocket = class { addEventListener() {} close() {} send() {} }; }); // somebody saves a file: no new start
  if (env.PASSES) await p.evaluateOnNewDocument(() => { const view = GPUTexture.prototype.createView; GPUTexture.prototype.createView = function (d) { return Object.assign(view.call(this, d), { of: this }); }; });
  await p.goto(`http://localhost:${port}/?level=ultra&scale=${env.SCALE ?? 0.56}&hour=11&day=bright&at=2440,40,200${env.PASSES ? '&flight=passes' : ''}${query}`);
  await p.waitForFunction('window.game?.flight', { timeout: 90000, polling: 100 });
  await wait(2500);
  await p.click('#go');
  await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 });
  await wait(800);
  await p.evaluate(riding);
  await p.evaluate(() => WAYS(1000));
  if (env.JS) console.log(await p.evaluate(env.JS)); // JS='game...': something to try, before the first scene
  // Some scenes jump to the next place: a moment of all snow maps anew that no ride has (the game itself does it behind the curtain). Left out (and the first half second), or it stands there as the worst drop of a fall.
  const ridden = d => { const [t, x, z] = ['t', 'x', 'z'].map(n => d.names.indexOf(n)); let leapt = d.rows[0]?.[t] ?? 0; return { ...d, rows: d.rows.filter((r, i) => { const b = d.rows[i - 1]; if (b && Math.hypot(r[x] - b[x], r[z] - b[z]) > 4) leapt = r[t]; return r[t] - leapt > 500; }) }; };
  const scene = async (name, f) => {
      const from = await p.evaluate(() => performance.now() / 1000);
      await f();
      const d = ridden(await p.evaluate(s => game.flight.all(s), from)), sum = blame(d);
      if (env.KEEP) writeFileSync(`${env.KEEP}${name.replace(/\W+/g, '_')}.json`, JSON.stringify(d));
      told.push({ name, ...sum });
      console.log(`\n== ${name}: ${words(sum, +(env.WORST ?? 5))}\n${dear(d)}`);
    },
    calm = async f => { await f(); await wait(900); },
    drop = async n => { await p.evaluate(async n => { game.play.rewind?.(); DROP(n); }, n); await wait(300); await p.waitForFunction('!game.ui.sight.on', { timeout: 20000 }); await wait(1200); },
    // back to one of the stretches, at a speed, free to ride
    at = (way, metres, v) => p.evaluate(([way, i, v]) => { const q = WAY(way), a = q[i], c = q[i + 2]; game.play.start(a[0], a[1], Math.atan2(c[0] - a[0], a[1] - c[1]), v); }, [way, Math.round(metres / 10), v]);
  const all = {
    forest: async () => { await drop('forest'); await scene('forest, 130 km/h', () => p.evaluate(() => RIDE('forest', 130, 450))); },
    village: async () => { await drop('village'); await scene('village, 130 km/h', () => p.evaluate(() => RIDE('village', 130, 450))); },
    slope: async () => {
      await drop('slope');
      await scene('run, 130 km/h, the view turned round', async () => { const over = p.evaluate(() => RIDE('slope', 130, 450)); for (let i = 0; i < 4; i++) { await wait(3200); await p.evaluate(() => TURN()); } await over; });
    },
    stops: async () => {
      await calm(() => at('slope', 100, 25));
      await scene('hard stops and landings', async () => {
        for (let i = 0; i < 4; i++) { await at('slope', 100 + i * 120, 27); await wait(700); await p.keyboard.down('KeyS'); await wait(1700); await p.keyboard.up('KeyS'); await at('slope', 160 + i * 120, 20); await key('Space', 500); await p.evaluate(() => { const r = game.play.rider; if (!r.grounded) r.vel.y += 6; }); await wait(1900); }
      });
    },
    falls: async () => { await calm(() => at('slope', 100, 17)); await scene('falls', async () => { for (let i = 0; i < 2; i++) { await at('slope', 150 + i * 200, 18); await wait(500); await p.evaluate(() => game.play.rider.fall('edge', 9)); await wait(4500); } }); },
    eyes: async () => {
      await drop('forest'); await p.evaluate(() => game.play.first || game.play.toggleView());
      await scene('his own eyes, forest, 110 km/h', () => p.evaluate(() => RIDE('forest', 110, 500)));
      await p.evaluate(() => game.play.first && game.play.toggleView());
    },
    // The same way through the air: first a few metres over the snow, then high up, from behind and through his own eyes (LINE=x:z:heading, tools/feel/edges.mjs finds them).
    fly: async () => {
      const line = env.LINE ?? '3983:710:180', over = async (name, low, eyes) => {
        await scene(name, () => p.evaluate((l, low, eyes) => FLY(l, 14, low, () => game.play.first !== eyes && game.play.toggleView()), line, low, eyes));
      };
      await over('flying close over the snow', 3, false);
      await over('flying, his own eyes', 3, true);
      await over('flying high', 60, false);
    },
    weather: async () => { await drop('slope'); await scene('weather changes (C), 80 km/h', async () => { const over = p.evaluate(() => RIDE('slope', 80, 400)); for (let i = 0; i < 4; i++) { await wait(2600); await key('KeyC'); } await over; await wait(1500); }); },
    hour: async () => { await drop('slope'); await scene('the hour runs (E), 80 km/h', async () => { const over = p.evaluate(() => RIDE('slope', 80, 300)); await wait(1000); await p.keyboard.down('KeyE'); await wait(5000); await p.keyboard.up('KeyE'); await over; }); await p.evaluate(() => game.setHour(11)); },
    sharp: async () => { await drop('slope'); await scene('sharpness goes down and up, 80 km/h', async () => { const over = p.evaluate(() => RIDE('slope', 80, 200)); for (const s of [0.5, 0.56, 0.6, 0.56, 0.5, 0.56]) { await wait(1100); await p.evaluate(s => requestAnimationFrame(() => game.sharp(s)), s); } await over; }); },
    walk: async () => {
      await p.evaluate(() => { const P = game.play; P.start(-6041, -305, (199 * Math.PI) / 180, 0); if (!P.walking) P.toggleWalk(); P.walker.place(-6041, -305, (199 * Math.PI) / 180); });
      await wait(3000);
      await scene('on foot in the streets', async () => { await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await wait(5000); await p.evaluate(() => TURN()); await wait(4000); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft'); });
    },
  };
  for (const n of which.split(',')) await all[n]();
  if (env.AFTER) console.log(await p.evaluate(env.AFTER));
  const three = o => [o.mid, o.p99, o.most].map(v => v.toFixed(1).padStart(6)).join('') + ` x${(o.most / o.mid).toFixed(2)}`.padEnd(8);
  console.log(`\n${'ms: middle, slowest 1 %, longest'.padEnd(40)}  FPS  ${'between pictures'.padEnd(26)}  ${'chip'.padEnd(26)}  ${'page'.padEnd(26)}  late`);
  for (const s of told) console.log(`${s.name.padEnd(40)}${s.fps.toFixed(0).padStart(5)}  ${[s, s.chip, s.page].map(three).join('  ')}  ${String(s.late.length).padStart(4)} of ${s.pictures}`);
  if (env.JSON) writeFileSync(env.JSON, JSON.stringify(told.map(({ late, ...s }) => ({ ...s, late: late.length }))));
} finally {
  await Promise.race([b.close(), wait(4000)]);
}
process.exit(bad ? 1 : 0);
