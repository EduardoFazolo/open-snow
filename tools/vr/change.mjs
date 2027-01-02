// bash tools/turn.sh node tools/vr/change.mjs <port> ['&level=least'] [skis,walk,board,suit,skis,board]
// Real headset clock, the real loop: he changes what he goes by, from the board of choices and while the picture goes on. Does he stay in VR, is every picture there?
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from '../chrome.mjs';
const [, , port, query = '&level=least', gears = 'skis,walk,board,suit,skis,board'] = process.argv;
mkdirSync('shots/vr', { recursive: true });
const browser = await puppeteer.launch({
  headless: true, protocolTimeout: 120000, defaultViewport: { width: 1440, height: 792, deviceScaleFactor: 1 },
  args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--mute-audio'],
});
const errors = [];
try {
  const p = await browser.newPage();
  p.on('pageerror', e => errors.push(String(e.stack ?? e).slice(0, 900)));
  p.on('console', async m => {
    if (m.type() !== 'error' && !/INVALID_|validation error|Could not enter VR|Device Lost/i.test(m.text())) return;
    const all = await Promise.all(m.args().map(a => a.evaluate(v => String(v?.stack ?? v)).catch(() => ''))); // an Error prints as "JSHandle@error"
    errors.push((all.join(' ') || m.text()).slice(0, 900));
    console.log('ERROR', errors.at(-1));
  });
  await p.goto(`http://localhost:${port}/?flight=0&day=clear&vr=pretend${query}`);
  await p.waitForFunction('window.game?.ready', { timeout: 90000 });
  const until = (what, timeout = 30000) => p.waitForFunction(what, { timeout, polling: 50 }); // the window's own clock stands still meanwhile
  await until('game.vr?.ready && game.play.time > 0.5', 60000);
  const state = () => p.evaluate(() => ({ on: !!game.vr?.on, gear: game.play.gear, says: document.querySelector('#vrsays')?.textContent ?? '' }));
  for (const gear of gears.split(',')) {
    await p.evaluate(async gear => {
      const { play } = game, { board } = game.vr.parts[0];
      play.rider.vel.set(0, 0, 0);
      await new Promise(done => setTimeout(done, 700)); // what he did before is over
      window.took = play.wear(gear);
      const at = play.time;
      for (let i = 0; i < 100 && game.vr?.on && play.time < at + 1.5; i++) await new Promise(done => setTimeout(done, 100));
    }, gear);
    const now = await state();
    console.log(gear.padEnd(6), now.on ? 'rides on' : 'THROWN OUT', now.gear, await p.evaluate(() => window.took), now.says);
    await p.screenshot({ path: `shots/vr/change-${gear}.jpg`, quality: 95 });
    if (!now.on) break;
  }
  assert.deepEqual(errors, []);
  assert.ok((await state()).on, 'out of VR');
  console.log('no error');
} catch (e) { console.log(String(e.message ?? e).slice(0, 1200)); process.exitCode = 1; }
finally { await browser.close(); }
process.exit();
